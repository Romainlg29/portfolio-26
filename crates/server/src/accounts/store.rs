//! Accounts as they are kept, in the file with the pilots. Of a session and a recovery code only
//! the hash is there, and of a passkey only its public half.
use super::usernames::Username;
use crate::records::{PilotId, Records, RecordsError, hash, insert_pilot, unix_seconds};
use rusqlite::{Connection, OptionalExtension, Transaction, TransactionBehavior, params};
use serde::Serialize;
use serde_json::{Value, json};
use uuid::Uuid;
use webauthn_rs::prelude::Passkey;

pub type AccountId = i64;

const SECONDS_A_DAY: i64 = 24 * 60 * 60;
/// A session ends after so long without a visit, and at last in any case.
pub const SESSION_SECONDS: i64 = 30 * SECONDS_A_DAY;
const LONGEST_SESSION_SECONDS: i64 = 180 * SECONDS_A_DAY;
/// For so long after a passkey was shown, what needs one may be done.
const CONFIRMED_SECONDS: i64 = 5 * 60;
/// An account goes with its pilot, after so long without a visit.
const KEPT_SECONDS: i64 = 3 * 365 * SECONDS_A_DAY;
const MOST_ACCOUNTS: u32 = 20_000;
const MOST_PASSKEYS: u32 = 10;
const MOST_SESSIONS: u32 = 20;
const RECOVERY_CODES: usize = 10;
/// Some 99 bits, so nobody ever guesses one.
const CODE_LETTERS: usize = 20;
/// No letters or digits that look like another.
const LETTERS: &[u8] = b"ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/// What is left of whoever deleted their account, in the flights of others.
const NOBODY: &str = "Deleted pilot";

/// Who is signed in.
#[derive(Clone, Debug)]
pub struct Session {
    pub account: AccountId,
    pub pilot: PilotId,
    pub handle: Uuid,
    pub username: String,
    /// Whether a passkey was shown in it just now
    pub is_confirmed: bool,
}

/// What comes of signing in: only the browser is ever told the token.
pub struct SignedIn {
    pub token: String,
    pub username: String,
    pub pilot: PilotId,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnownPasskey {
    pub id: i64,
    pub name: String,
    pub added_at: i64,
    pub used_at: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub username: String,
    pub pilot: PilotId,
    pub created_at: i64,
    pub passkeys: Vec<KnownPasskey>,
    pub recovery_codes: u32,
    pub sessions: u32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Obstacle {
    UsernameTaken,
    /// That pilot has one already
    HasAccount,
    /// There is no room for another account
    Full,
    MostPasskeys,
    /// Nobody could sign in without it
    LastPasskey,
    /// It is not there, or no more
    Gone,
}

type Outcome<T> = Result<Result<T, Obstacle>, RecordsError>;

fn new_token() -> String {
    format!("{:032x}", rand::random::<u128>())
}

pub fn draw_code(letters: usize) -> String {
    (0..letters).map(|_| LETTERS[rand::random_range(0..LETTERS.len())] as char).collect()
}

/// In groups, as it is easier to copy.
fn spaced(code: &str) -> String {
    let groups: Vec<_> = code.as_bytes().chunks(5).map(String::from_utf8_lossy).collect();

    groups.join("-")
}

/// Forgives how a code is written.
pub fn plain_code(text: &str) -> String {
    text.chars().take(100).filter(char::is_ascii_alphanumeric).collect::<String>().to_ascii_uppercase()
}

/// None for what cannot be a recovery code.
pub fn read_code(text: &str) -> Option<String> {
    let code = plain_code(text);

    (code.len() == CODE_LETTERS).then(|| hash(&code))
}

fn credential_of(passkey: &Passkey) -> String {
    hex(passkey.cred_id())
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn written(passkey: &Passkey) -> String {
    serde_json::to_string(passkey).expect("a passkey is plain data")
}

fn read_passkey(text: &str) -> rusqlite::Result<Passkey> {
    serde_json::from_str(text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, error.into())
    })
}

fn read_handle(text: &str) -> rusqlite::Result<Uuid> {
    Uuid::parse_str(text).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, error.into())
    })
}

fn exists(connection: &Connection, question: &str, values: impl rusqlite::Params) -> rusqlite::Result<bool> {
    connection.prepare_cached(question)?.exists(values)
}

fn count(connection: &Connection, question: &str, values: impl rusqlite::Params) -> rusqlite::Result<u32> {
    connection.query_row(question, values, |row| row.get(0))
}

fn add_passkey(
    transaction: &Transaction,
    account: AccountId,
    passkey: &Passkey,
    name: &str,
    now: i64,
) -> rusqlite::Result<()> {
    transaction
        .execute(
            "INSERT INTO passkeys (account, credential, passkey, name, added_at, used_at)
            VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
            params![account, credential_of(passkey), written(passkey), name, now],
        )
        .map(|_| ())
}

/// New ones, in place of all that there were.
fn draw_codes(transaction: &Transaction, account: AccountId) -> rusqlite::Result<Vec<String>> {
    transaction.execute("DELETE FROM recovery_codes WHERE account = ?1", [account])?;

    let codes: Vec<String> = (0..RECOVERY_CODES).map(|_| draw_code(CODE_LETTERS)).collect();

    for code in &codes {
        transaction.execute(
            "INSERT INTO recovery_codes (code_hash, account) VALUES (?1, ?2)",
            params![hash(code), account],
        )?;
    }

    Ok(codes.iter().map(|code| spaced(code)).collect())
}

/// It may not do what needs a passkey until one is shown for that, also if one has just signed in.
fn open_session(transaction: &Transaction, account: AccountId, now: i64) -> rusqlite::Result<SignedIn> {
    let token = new_token();
    transaction.execute(
        "INSERT INTO sessions (token_hash, account, created_at, seen_at, confirmed_at)
        VALUES (?1, ?2, ?3, ?3, 0)",
        params![hash(&token), account, now],
    )?;
    // The oldest make room
    transaction.execute(
        "DELETE FROM sessions WHERE account = ?1 AND token_hash NOT IN (
            SELECT token_hash FROM sessions WHERE account = ?1 ORDER BY seen_at DESC, rowid DESC LIMIT ?2)",
        params![account, MOST_SESSIONS],
    )?;

    transaction.query_row("SELECT username, pilot FROM accounts WHERE id = ?1", [account], |row| {
        Ok(SignedIn { token, username: row.get(0)?, pilot: row.get(1)? })
    })
}

/// What others see of a pilot, also in the flights that are over.
fn call(transaction: &Transaction, pilot: PilotId, callsign: &str) -> rusqlite::Result<()> {
    for order in [
        "UPDATE flights SET one_callsign = ?2 WHERE one = ?1",
        "UPDATE flights SET two_callsign = ?2 WHERE two = ?1",
        "UPDATE fliers SET callsign = ?2 WHERE pilot = ?1",
    ] {
        transaction.execute(order, params![pilot, callsign])?;
    }

    Ok(())
}

/// Deletes all that is known of a pilot. Returns the flights whose files are to go as well:
/// those that nobody else flew in.
pub fn erase(transaction: &Transaction, pilot: PilotId) -> rusqlite::Result<Vec<i64>> {
    call(transaction, pilot, NOBODY)?;
    transaction.execute("DELETE FROM subscribers WHERE pilot = ?1", [pilot])?;

    let alone = transaction
        .prepare("DELETE FROM flights WHERE mode = 'training' AND (one = ?1 OR two = ?1) RETURNING id")?
        .query_map([pilot], |row| row.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    transaction.execute("DELETE FROM pilots WHERE id = ?1", [pilot])?;

    Ok(alone)
}

impl Records {
    /// The same, but that others may write at the same time from another process.
    async fn change<T: Send + 'static>(
        &self,
        act: impl FnOnce(&Transaction) -> rusqlite::Result<Result<T, Obstacle>> + Send + 'static,
    ) -> Outcome<T> {
        self.ask(move |connection| {
            let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
            let outcome = act(&transaction)?;

            if outcome.is_ok() {
                transaction.commit()?;
            }

            Ok(outcome)
        })
        .await
    }

    pub async fn is_taken(&self, username: &Username) -> Result<bool, RecordsError> {
        let likeness = username.likeness();

        self.ask(move |connection| {
            exists(connection, "SELECT 1 FROM accounts WHERE likeness = ?1", [likeness])
        })
        .await
    }

    /// Makes an account for the pilot of that token, or for a new one. The token is worth
    /// nothing from then on. Returns the recovery codes as well, which nobody is told again.
    pub async fn create_account(
        &self,
        pilot_token: Option<String>,
        username: Username,
        handle: Uuid,
        passkey: Passkey,
        passkey_name: String,
    ) -> Outcome<(SignedIn, Vec<String>)> {
        self.change(move |transaction| {
            let now = unix_seconds();
            let likeness = username.likeness();

            if exists(transaction, "SELECT 1 FROM accounts WHERE likeness = ?1", [&likeness])? {
                return Ok(Err(Obstacle::UsernameTaken));
            }
            if count(transaction, "SELECT count(*) FROM accounts", [])? >= MOST_ACCOUNTS {
                return Ok(Err(Obstacle::Full));
            }

            let known = match pilot_token {
                Some(token) => transaction
                    .query_row("SELECT id FROM pilots WHERE token_hash = ?1", [hash(&token)], |row| row.get(0))
                    .optional()?,
                None => None,
            };
            let pilot: PilotId = match known {
                Some(pilot) => pilot,
                None => insert_pilot(transaction, &hash(&new_token()))?.id,
            };

            if exists(transaction, "SELECT 1 FROM accounts WHERE pilot = ?1", [pilot])? {
                return Ok(Err(Obstacle::HasAccount));
            }

            // Whoever finds the old token in a browser could else do without a passkey
            transaction.execute(
                "UPDATE pilots SET callsign = ?2, token_hash = ?3, seen_at = ?4 WHERE id = ?1",
                params![pilot, username.as_str(), hash(&new_token()), now],
            )?;
            transaction.execute(
                "INSERT INTO accounts (handle, pilot, username, likeness, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![handle.to_string(), pilot, username.as_str(), likeness, now],
            )?;

            let account = transaction.last_insert_rowid();
            add_passkey(transaction, account, &passkey, &passkey_name, now)?;
            let codes = draw_codes(transaction, account)?;

            Ok(Ok((open_session(transaction, account, now)?, codes)))
        })
        .await
    }

    /// The passkey of that account with that number, for whoever says they are that.
    pub async fn passkey_of(
        &self,
        handle: Uuid,
        credential: &[u8],
    ) -> Result<Option<(AccountId, Passkey)>, RecordsError> {
        let credential = hex(credential);

        self.ask(move |connection| {
            let question = "SELECT account, passkey FROM passkeys JOIN accounts ON accounts.id = account
                WHERE credential = ?1 AND handle = ?2";

            connection
                .query_row(question, params![credential, handle.to_string()], |row| {
                    Ok((row.get(0)?, read_passkey(&row.get::<_, String>(1)?)?))
                })
                .optional()
        })
        .await
    }

    pub async fn passkeys_of(&self, account: AccountId) -> Result<Vec<Passkey>, RecordsError> {
        self.ask(move |connection| {
            connection
                .prepare_cached("SELECT passkey FROM passkeys WHERE account = ?1")?
                .query_map([account], |row| read_passkey(&row.get::<_, String>(0)?))?
                .collect()
        })
        .await
    }

    /// Signs in whoever has just shown that passkey, which is kept as it is now.
    pub async fn sign_in(&self, account: AccountId, passkey: Passkey) -> Outcome<SignedIn> {
        self.change(move |transaction| {
            let now = unix_seconds();

            if !keep_used(transaction, account, &passkey, now)? {
                return Ok(Err(Obstacle::Gone));
            }

            open_session(transaction, account, now).map(Ok)
        })
        .await
    }

    /// Signs in a browser that its owner has let in from another one.
    pub async fn sign_in_by_link(&self, account: AccountId) -> Outcome<SignedIn> {
        self.change(move |transaction| {
            if !exists(transaction, "SELECT 1 FROM accounts WHERE id = ?1", [account])? {
                return Ok(Err(Obstacle::Gone));
            }

            open_session(transaction, account, unix_seconds()).map(Ok)
        })
        .await
    }

    /// The session may do what needs a passkey from now on, for a while.
    pub async fn confirm(&self, token: &str, account: AccountId, passkey: Passkey) -> Outcome<()> {
        let token_hash = hash(token);

        self.change(move |transaction| {
            let now = unix_seconds();
            let order = "UPDATE sessions SET confirmed_at = ?3 WHERE token_hash = ?1 AND account = ?2";

            if !keep_used(transaction, account, &passkey, now)?
                || transaction.execute(order, params![token_hash, account, now])? == 0
            {
                return Ok(Err(Obstacle::Gone));
            }

            Ok(Ok(()))
        })
        .await
    }

    /// A passkey was shown for one thing, which is done.
    pub async fn use_up(&self, token: &str) -> Result<(), RecordsError> {
        let token_hash = hash(token);

        self.ask(move |connection| {
            connection
                .execute("UPDATE sessions SET confirmed_at = 0 WHERE token_hash = ?1", [token_hash])
                .map(|_| ())
        })
        .await
    }

    /// Who is signed in with that token, if it still counts.
    pub async fn session(&self, token: &str) -> Result<Option<Session>, RecordsError> {
        let token_hash = hash(token);

        self.ask(move |connection| {
            let now = unix_seconds();
            let order = "UPDATE sessions SET seen_at = ?2
                WHERE token_hash = ?1 AND seen_at > ?2 - ?3 AND created_at > ?2 - ?4
                RETURNING account, confirmed_at";
            let known: Option<(AccountId, i64)> = connection
                .query_row(order, params![token_hash, now, SESSION_SECONDS, LONGEST_SESSION_SECONDS], |row| {
                    Ok((row.get(0)?, row.get(1)?))
                })
                .optional()?;
            let Some((account, confirmed_at)) = known else { return Ok(None) };

            connection.execute(
                "UPDATE pilots SET seen_at = ?2 WHERE id = (SELECT pilot FROM accounts WHERE id = ?1)",
                [account, now],
            )?;
            connection
                .query_row("SELECT pilot, handle, username FROM accounts WHERE id = ?1", [account], |row| {
                    Ok(Session {
                        account,
                        pilot: row.get(0)?,
                        handle: read_handle(&row.get::<_, String>(1)?)?,
                        username: row.get(2)?,
                        is_confirmed: (0..CONFIRMED_SECONDS).contains(&(now - confirmed_at)),
                    })
                })
                .map(Some)
        })
        .await
    }

    pub async fn sign_out(&self, token: &str) -> Result<(), RecordsError> {
        let token_hash = hash(token);

        self.ask(move |connection| {
            connection.execute("DELETE FROM sessions WHERE token_hash = ?1", [token_hash]).map(|_| ())
        })
        .await
    }

    pub async fn sign_out_everywhere(&self, account: AccountId) -> Result<(), RecordsError> {
        self.ask(move |connection| {
            connection.execute("DELETE FROM sessions WHERE account = ?1", [account]).map(|_| ())
        })
        .await
    }

    pub async fn overview(&self, account: AccountId) -> Result<Option<Overview>, RecordsError> {
        self.ask(move |connection| read_overview(connection, account).optional()).await
    }

    pub async fn add_passkey(&self, account: AccountId, passkey: Passkey, name: String) -> Outcome<()> {
        self.change(move |transaction| {
            if count(transaction, "SELECT count(*) FROM passkeys WHERE account = ?1", [account])?
                >= MOST_PASSKEYS
            {
                return Ok(Err(Obstacle::MostPasskeys));
            }

            add_passkey(transaction, account, &passkey, &name, unix_seconds()).map(Ok)
        })
        .await
    }

    /// Whoever was signed in with it may not be the owner, so all others are signed out.
    pub async fn remove_passkey(&self, session_token: &str, account: AccountId, id: i64) -> Outcome<()> {
        let token_hash = hash(session_token);

        self.change(move |transaction| {
            if transaction.execute("DELETE FROM passkeys WHERE id = ?1 AND account = ?2", [id, account])? == 0
            {
                return Ok(Err(Obstacle::Gone));
            }
            if !exists(transaction, "SELECT 1 FROM passkeys WHERE account = ?1", [account])? {
                return Ok(Err(Obstacle::LastPasskey));
            }

            transaction.execute(
                "DELETE FROM sessions WHERE account = ?1 AND token_hash <> ?2",
                params![account, token_hash],
            )?;

            Ok(Ok(()))
        })
        .await
    }

    pub async fn renew_codes(&self, account: AccountId) -> Outcome<Vec<String>> {
        self.change(move |transaction| draw_codes(transaction, account).map(Ok)).await
    }

    /// Whose code it is. It counts until it is used.
    pub async fn owner_of_code(
        &self,
        code_hash: String,
    ) -> Result<Option<(AccountId, Uuid, String)>, RecordsError> {
        self.ask(move |connection| {
            let question = "SELECT accounts.id, handle, username FROM recovery_codes
                JOIN accounts ON accounts.id = account WHERE code_hash = ?1";

            connection
                .query_row(question, [code_hash], |row| {
                    Ok((row.get(0)?, read_handle(&row.get::<_, String>(1)?)?, row.get(2)?))
                })
                .optional()
        })
        .await
    }

    /// Uses up the code for a new passkey. Everybody else is signed out.
    pub async fn recover(
        &self,
        account: AccountId,
        code_hash: String,
        passkey: Passkey,
        name: String,
    ) -> Outcome<SignedIn> {
        self.change(move |transaction| {
            let now = unix_seconds();
            let order = "DELETE FROM recovery_codes WHERE code_hash = ?1 AND account = ?2";

            if transaction.execute(order, params![code_hash, account])? == 0 {
                return Ok(Err(Obstacle::Gone));
            }

            // Whoever has lost many must not be kept out by them
            transaction.execute(
                "DELETE FROM passkeys WHERE account = ?1 AND id NOT IN (
                    SELECT id FROM passkeys WHERE account = ?1 ORDER BY used_at DESC, id DESC LIMIT ?2)",
                params![account, MOST_PASSKEYS - 1],
            )?;
            add_passkey(transaction, account, &passkey, &name, now)?;
            transaction.execute("DELETE FROM sessions WHERE account = ?1", [account])?;

            open_session(transaction, account, now).map(Ok)
        })
        .await
    }

    pub async fn change_username(&self, account: AccountId, username: Username) -> Outcome<()> {
        self.change(move |transaction| {
            let likeness = username.likeness();
            let question = "SELECT 1 FROM accounts WHERE likeness = ?1 AND id <> ?2";

            if exists(transaction, question, params![likeness, account])? {
                return Ok(Err(Obstacle::UsernameTaken));
            }

            let order = "UPDATE accounts SET username = ?2, likeness = ?3 WHERE id = ?1 RETURNING pilot";
            let pilot: Option<PilotId> = transaction
                .query_row(order, params![account, username.as_str(), likeness], |row| row.get(0))
                .optional()?;
            let Some(pilot) = pilot else { return Ok(Err(Obstacle::Gone)) };

            transaction.execute(
                "UPDATE pilots SET callsign = ?2 WHERE id = ?1",
                params![pilot, username.as_str()],
            )?;
            call(transaction, pilot, username.as_str())?;

            Ok(Ok(()))
        })
        .await
    }

    pub async fn account_called(&self, username: &str) -> Result<Option<AccountId>, RecordsError> {
        let username = username.to_owned();

        self.ask(move |connection| {
            connection
                .query_row("SELECT id FROM accounts WHERE username = ?1", [username], |row| row.get(0))
                .optional()
        })
        .await
    }

    /// Deletes the account and its pilot, with all that is known of them.
    pub async fn delete_account(&self, account: AccountId) -> Outcome<()> {
        let erased = self
            .change(move |transaction| {
                let question = "SELECT pilot FROM accounts WHERE id = ?1";
                let pilot = transaction.query_row(question, [account], |row| row.get(0)).optional()?;

                match pilot {
                    Some(pilot) => erase(transaction, pilot).map(Ok),
                    None => Ok(Err(Obstacle::Gone)),
                }
            })
            .await?;

        match erased {
            Ok(alone) => {
                self.remove_files(alone).await;

                Ok(Ok(()))
            }
            Err(obstacle) => Ok(Err(obstacle)),
        }
    }

    /// Forgets sessions that are over, and accounts that nobody has come back to for years.
    pub async fn forget_accounts(&self) -> Result<usize, RecordsError> {
        let erased = self
            .change(|transaction| {
                let now = unix_seconds();
                transaction.execute(
                    "DELETE FROM sessions WHERE seen_at <= ?1 OR created_at <= ?2",
                    [now - SESSION_SECONDS, now - LONGEST_SESSION_SECONDS],
                )?;

                let old: Vec<PilotId> = transaction
                    .prepare(
                        "SELECT pilot FROM accounts JOIN pilots ON pilots.id = pilot WHERE seen_at < ?1",
                    )?
                    .query_map([now - KEPT_SECONDS], |row| row.get(0))?
                    .collect::<rusqlite::Result<_>>()?;
                let mut alone = Vec::new();

                for pilot in &old {
                    alone.extend(erase(transaction, *pilot)?);
                }

                Ok(Ok((old.len(), alone)))
            })
            .await?;
        let Ok((forgotten, alone)) = erased else { return Ok(0) };
        self.remove_files(alone).await;

        Ok(forgotten)
    }

    /// All that is kept of an account, for its owner to take away.
    pub async fn export(&self, account: AccountId) -> Result<Option<Value>, RecordsError> {
        self.ask(move |connection| {
            let Some(overview) = read_overview(connection, account).optional()? else { return Ok(None) };
            let pilot = overview.pilot;
            let of_pilot = |question: &str| rows(connection, question, pilot);

            Ok(Some(json!({
                "account": overview,
                "settings": rows(
                    connection,
                    "SELECT part, value, changed_at FROM settings WHERE account = ?1",
                    account
                )?,
                "sessions": rows(connection, "SELECT created_at, seen_at FROM sessions WHERE account = ?1", account)?,
                "pilot": of_pilot(
                    "SELECT callsign, rating, deviation, volatility, wins, draws, losses, fought_at, seen_at
                    FROM pilots WHERE id = ?1"
                )?,
                "rankedFights": of_pilot(
                    "SELECT ended_at, iif(one = ?1, 'first', 'second') AS side, score AS score_of_first, ending,
                    seconds, iif(one = ?1, one_change, two_change) AS rating_change
                    FROM fights WHERE one = ?1 OR two = ?1"
                )?,
                "lessons": of_pilot("SELECT lesson, points, stars, flown_at FROM lessons WHERE pilot = ?1")?,
                "dailyChallenges": of_pilot("SELECT day, seconds, flown_at FROM dailies WHERE pilot = ?1")?,
                "flights": of_pilot(
                    "SELECT id, mode, ended_at, seconds, score AS score_of_first, ending,
                    EXISTS (SELECT 1 FROM shares WHERE flight = flights.id AND is_shown = 1) AS is_shared FROM flights
                    WHERE one = ?1 OR two = ?1 OR id IN (SELECT flight FROM fliers WHERE pilot = ?1)"
                )?,
                "notices": of_pilot("SELECT endpoint, frequency FROM subscribers WHERE pilot = ?1")?,
            })))
        })
        .await
    }
}

/// False if the account has no such passkey any more.
fn keep_used(
    transaction: &Transaction,
    account: AccountId,
    passkey: &Passkey,
    now: i64,
) -> rusqlite::Result<bool> {
    let order = "UPDATE passkeys SET passkey = ?3, used_at = ?4 WHERE credential = ?1 AND account = ?2";
    let kept = transaction.execute(order, params![credential_of(passkey), account, written(passkey), now])?;

    Ok(kept > 0)
}

fn read_overview(connection: &Connection, account: AccountId) -> rusqlite::Result<Overview> {
    let (username, pilot, created_at) = connection.query_row(
        "SELECT username, pilot, created_at FROM accounts WHERE id = ?1",
        [account],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )?;
    let passkeys = connection
        .prepare_cached("SELECT id, name, added_at, used_at FROM passkeys WHERE account = ?1 ORDER BY id")?
        .query_map([account], |row| {
            Ok(KnownPasskey {
                id: row.get(0)?,
                name: row.get(1)?,
                added_at: row.get(2)?,
                used_at: row.get(3)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;

    Ok(Overview {
        username,
        pilot,
        created_at,
        passkeys,
        recovery_codes: count(
            connection,
            "SELECT count(*) FROM recovery_codes WHERE account = ?1",
            [account],
        )?,
        sessions: count(connection, "SELECT count(*) FROM sessions WHERE account = ?1", [account])?,
    })
}

/// Each row as an object, by the names of its columns.
fn rows(connection: &Connection, question: &str, id: i64) -> rusqlite::Result<Vec<Value>> {
    let mut statement = connection.prepare(question)?;
    let names: Vec<String> = statement.column_names().map(str::to_owned).collect();

    statement
        .query_map([id], |row| {
            names
                .iter()
                .enumerate()
                .map(|(index, name)| {
                    let value = match row.get::<_, rusqlite::types::Value>(index)? {
                        rusqlite::types::Value::Integer(number) => number.into(),
                        rusqlite::types::Value::Real(number) => number.into(),
                        rusqlite::types::Value::Text(text) => text.into(),
                        _ => Value::Null,
                    };

                    Ok((name.clone(), value))
                })
                .collect::<rusqlite::Result<serde_json::Map<_, _>>>()
                .map(Value::Object)
        })?
        .collect()
}
