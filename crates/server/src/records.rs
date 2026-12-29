//! Pilots, their ratings and their last fights, in one SQLite file. Of a pilot's
//! token only its hash is kept, and nothing else tells who somebody is.
use crate::callsign;
use crate::look::Look;
use crate::protocol::Frequency;
use crate::rating::{Rating, Score};
use combat::fight::Ending;
use rusqlite::{Connection, ErrorCode, OptionalExtension, Row, Transaction, params};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

pub type PilotId = i64;

const TABLES: &str = "
    CREATE TABLE IF NOT EXISTS pilots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        token_hash TEXT NOT NULL UNIQUE,
        callsign TEXT NOT NULL UNIQUE,
        rating REAL NOT NULL,
        deviation REAL NOT NULL,
        volatility REAL NOT NULL,
        wins INTEGER NOT NULL DEFAULT 0,
        draws INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        fought_at INTEGER,
        seen_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS fights (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        one INTEGER NOT NULL REFERENCES pilots (id) ON DELETE CASCADE,
        two INTEGER NOT NULL REFERENCES pilots (id) ON DELETE CASCADE,
        -- How it went for the first of the two
        score TEXT NOT NULL,
        ending TEXT NOT NULL,
        seconds INTEGER NOT NULL,
        one_change REAL NOT NULL,
        two_change REAL NOT NULL,
        ended_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS subscribers (
        -- Where the push service of their browser takes a notice for them
        endpoint TEXT PRIMARY KEY,
        pilot INTEGER REFERENCES pilots (id) ON DELETE SET NULL,
        told_at INTEGER NOT NULL DEFAULT 0,
        frequency TEXT NOT NULL DEFAULT 'hourly'
    ) STRICT;
    -- Signs the notices. Browsers take them from this one only
    CREATE TABLE IF NOT EXISTS push_key (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        pkcs8 BLOB NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS flights (
        -- Also the name of the file with its recording
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        mode TEXT NOT NULL,
        -- None for a bot, and for a pilot who has been forgotten
        one INTEGER REFERENCES pilots (id) ON DELETE SET NULL,
        two INTEGER REFERENCES pilots (id) ON DELETE SET NULL,
        one_callsign TEXT NOT NULL,
        two_callsign TEXT NOT NULL,
        -- How it went for the first of the two
        score TEXT NOT NULL,
        -- None for a fight that was cut short
        ending TEXT,
        seconds INTEGER NOT NULL,
        bytes INTEGER NOT NULL,
        is_uploaded INTEGER NOT NULL,
        ended_at INTEGER NOT NULL
    ) STRICT;
    -- Everybody in a flight of many. One between two has both in its own row
    CREATE TABLE IF NOT EXISTS fliers (
        flight INTEGER NOT NULL REFERENCES flights (id) ON DELETE CASCADE,
        -- The number of their side, from 0
        place INTEGER NOT NULL,
        pilot INTEGER REFERENCES pilots (id) ON DELETE SET NULL,
        callsign TEXT NOT NULL,
        score TEXT NOT NULL,
        ending TEXT,
        PRIMARY KEY (flight, place)
    ) STRICT;
    -- The best of each pilot in the task of a day, whose days count from 1970
    CREATE TABLE IF NOT EXISTS dailies (
        day INTEGER NOT NULL,
        pilot INTEGER NOT NULL REFERENCES pilots (id) ON DELETE CASCADE,
        seconds REAL NOT NULL,
        flown_at INTEGER NOT NULL,
        PRIMARY KEY (day, pilot)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS pilots_by_standing ON pilots (rating - 2 * deviation) WHERE fought_at IS NOT NULL;
    CREATE INDEX IF NOT EXISTS fights_of_one ON fights (one, id);
    CREATE INDEX IF NOT EXISTS fights_of_two ON fights (two, id);
    CREATE INDEX IF NOT EXISTS flights_of_one ON flights (one, id);
    CREATE INDEX IF NOT EXISTS flights_of_two ON flights (two, id);
    CREATE INDEX IF NOT EXISTS fliers_of_pilot ON fliers (pilot, flight);
    CREATE INDEX IF NOT EXISTS uploaded_flights ON flights (bytes) WHERE is_uploaded = 1;
";
const PILOT: &str = "id, callsign, rating, deviation, volatility, wins, draws, losses, fought_at";
/// Pages of 4 KB the file may ever have: 256 MB.
const LARGEST: u32 = 64 * 1024;
const SECONDS_A_DAY: i64 = 24 * 60 * 60;
/// Whoever never fought is forgotten after this many days, and everybody after a year.
const KEPT_WITHOUT_A_FIGHT: i64 = 30;
const KEPT_AT_ALL: i64 = 365;
/// How often another callsign is drawn when somebody has the first.
const MOST_DRAWS: u32 = 20;
const RECENT_FIGHTS: u32 = 10;
const MOST_SUBSCRIBERS: u32 = 5000;

#[derive(Debug)]
pub struct RecordsError(rusqlite::Error);

impl std::fmt::Display for RecordsError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "the records do not answer: {}", self.0)
    }
}

impl std::error::Error for RecordsError {}

impl From<rusqlite::Error> for RecordsError {
    fn from(error: rusqlite::Error) -> Self {
        Self(error)
    }
}

type Result<T> = std::result::Result<T, RecordsError>;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pilot {
    pub id: PilotId,
    pub callsign: String,
    #[serde(flatten)]
    pub rating: Rating,
    pub wins: u32,
    pub draws: u32,
    pub losses: u32,
    /// Unix seconds
    pub fought_at: Option<i64>,
    /// As their page has said since it came. It is not kept
    #[serde(skip)]
    pub look: Look,
}

impl Pilot {
    fn read(row: &Row) -> rusqlite::Result<Self> {
        let rating = Rating { rating: row.get(2)?, deviation: row.get(3)?, volatility: row.get(4)? };

        Ok(Self {
            id: row.get(0)?,
            callsign: row.get(1)?,
            rating,
            wins: row.get(5)?,
            draws: row.get(6)?,
            losses: row.get(7)?,
            fought_at: row.get(8)?,
            look: Look::default(),
        })
    }

    /// The rating as of today.
    fn rating_at(&self, now: i64) -> Rating {
        let days = self.fought_at.map_or(0.0, |fought_at| (now - fought_at) as f64 / SECONDS_A_DAY as f64);

        self.rating.after_days(days)
    }
}

/// A fight as one of its pilots remembers it.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PastFight {
    pub opponent: String,
    pub score: String,
    pub ending: String,
    pub seconds: u32,
    pub rating_change: f64,
    pub ended_at: i64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RatingChange {
    pub before: f64,
    pub after: f64,
}

pub struct RankedResult {
    pub pilots: [PilotId; 2],
    /// How it went for the first of the two
    pub score: Score,
    pub ending: Ending,
    pub seconds: u32,
}

#[derive(Clone)]
pub struct Records {
    connection: Arc<Mutex<Connection>>,
    /// The folder with the recordings of flights
    flights: Arc<Path>,
}

pub fn unix_seconds() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_secs() as i64)
}

fn hash(token: &str) -> String {
    Sha256::digest(token).iter().map(|byte| format!("{byte:02x}")).collect()
}

/// An enum as it is written on the wire, for a column of text.
pub fn name(value: impl Serialize) -> String {
    match serde_json::to_value(value) {
        Ok(serde_json::Value::String(name)) => name,
        other => unreachable!("only enums without fields have a name: {other:?}"),
    }
}

/// How it went for one of the two, by how it went for the first.
pub fn seen_by(is_first: bool, score: String) -> String {
    match (is_first, score.as_str()) {
        (false, "won") => "lost".into(),
        (false, "lost") => "won".into(),
        _ => score,
    }
}

impl Records {
    pub fn open(path: &Path) -> std::result::Result<Self, Box<dyn std::error::Error>> {
        let folder = path.parent().unwrap_or(Path::new(""));
        std::fs::create_dir_all(folder)?;

        let connection = Connection::open(path)?;
        connection.pragma_update(None, "journal_mode", "WAL")?;

        Ok(Self::prepare(connection, &folder.join("flights"))?)
    }

    /// Its flights still go to a folder, which is only there once the first is kept.
    #[cfg(test)]
    pub fn in_memory() -> Self {
        let flights = std::env::temp_dir().join(format!("portfolio-flights-{:032x}", rand::random::<u128>()));

        Self::prepare(Connection::open_in_memory().unwrap(), &flights).unwrap()
    }

    fn prepare(connection: Connection, flights: &Path) -> Result<Self> {
        connection.query_row(&format!("PRAGMA max_page_count = {LARGEST}"), [], |_| Ok(()))?;
        connection.pragma_update(None, "foreign_keys", true)?;
        // Nothing but its own folder may be written to
        connection.pragma_update(None, "temp_store", "MEMORY")?;
        connection.execute_batch(TABLES)?;
        add_columns(&connection)?;

        Ok(Self { connection: Arc::new(Mutex::new(connection)), flights: flights.into() })
    }

    pub fn flights(&self) -> &Path {
        &self.flights
    }

    /// Whatever a panic interrupted has been rolled back.
    pub fn connection(&self) -> MutexGuard<'_, Connection> {
        self.connection.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Asks the file on a thread that may wait for a disk.
    pub async fn ask<T: Send + 'static>(
        &self,
        act: impl FnOnce(&mut Connection) -> rusqlite::Result<T> + Send + 'static,
    ) -> Result<T> {
        let records = self.clone();
        let answer = tokio::task::spawn_blocking(move || act(&mut records.connection()));

        Ok(answer.await.expect("no question to the records panics")?)
    }

    /// The pilot who holds that token.
    pub async fn recognize(&self, token: &str) -> Result<Option<Pilot>> {
        let token_hash = hash(token);

        self.ask(move |connection| {
            let question = format!("UPDATE pilots SET seen_at = ?2 WHERE token_hash = ?1 RETURNING {PILOT}");
            connection.query_row(&question, params![token_hash, unix_seconds()], Pilot::read).optional()
        })
        .await
    }

    /// A new pilot, and the token that only they are ever told.
    pub async fn enlist(&self) -> Result<(Pilot, String)> {
        let token = format!("{:032x}", rand::random::<u128>());
        let token_hash = hash(&token);
        let pilot = self
            .ask(move |connection| {
                let Rating { rating, deviation, volatility } = Rating::default();
                let order = format!(
                    "INSERT INTO pilots (token_hash, callsign, rating, deviation, volatility, seen_at)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING {PILOT}"
                );

                with_free_callsign(|callsign| {
                    let values = params![token_hash, callsign, rating, deviation, volatility, unix_seconds()];
                    connection.query_row(&order, values, Pilot::read)
                })
            })
            .await?;

        Ok((pilot, token))
    }

    /// Draws another callsign.
    pub async fn rename(&self, id: PilotId) -> Result<Pilot> {
        self.ask(move |connection| {
            let order = format!("UPDATE pilots SET callsign = ?2 WHERE id = ?1 RETURNING {PILOT}");
            with_free_callsign(|callsign| connection.query_row(&order, params![id, callsign], Pilot::read))
        })
        .await
    }

    pub async fn find(&self, id: PilotId) -> Result<Option<Pilot>> {
        self.ask(move |connection| read_pilot(connection, id).optional()).await
    }

    /// The best first. A rating that is not sure yet counts for less.
    pub async fn leaderboard(&self, most: u32) -> Result<Vec<Pilot>> {
        self.ask(move |connection| {
            let question = format!(
                "SELECT {PILOT} FROM pilots WHERE fought_at IS NOT NULL ORDER BY rating - 2 * deviation DESC LIMIT ?1"
            );
            connection.prepare_cached(&question)?.query_map([most], Pilot::read)?.collect()
        })
        .await
    }

    pub async fn recent_fights(&self, id: PilotId) -> Result<Vec<PastFight>> {
        self.ask(move |connection| {
            let question = "
                SELECT pilots.callsign, score, ending, seconds, iif(one = ?1, one_change, two_change), ended_at, one = ?1
                FROM fights JOIN pilots ON pilots.id = iif(one = ?1, two, one)
                WHERE one = ?1 OR two = ?1 ORDER BY fights.id DESC LIMIT ?2";

            connection
                .prepare_cached(question)?
                .query_map(params![id, RECENT_FIGHTS], |row| {
                    Ok(PastFight {
                        opponent: row.get(0)?,
                        score: seen_by(row.get(6)?, row.get(1)?),
                        ending: row.get(2)?,
                        seconds: row.get(3)?,
                        rating_change: row.get(4)?,
                        ended_at: row.get(5)?,
                    })
                })?
                .collect()
        })
        .await
    }

    /// Rates both pilots anew, and keeps the fight. All of it or nothing.
    pub async fn settle(&self, result: RankedResult) -> Result<[RatingChange; 2]> {
        self.ask(move |connection| {
            let transaction = connection.transaction()?;
            let changes = settle(&transaction, &result, unix_seconds())?;
            transaction.commit()?;

            Ok(changes)
        })
        .await
    }

    /// The key that signs notices: the one given, unless there is one.
    pub fn push_key(&self, new: &[u8]) -> Result<Vec<u8>> {
        let connection = self.connection();
        connection.execute("INSERT OR IGNORE INTO push_key (id, pkcs8) VALUES (1, ?1)", [new])?;

        Ok(connection.query_row("SELECT pkcs8 FROM push_key", [], |row| row.get(0))?)
    }

    /// How often they are told from now on, or none when there are too many. Whoever is
    /// one already may be another pilot by now.
    pub async fn subscribe(
        &self,
        pilot: PilotId,
        endpoint: String,
        frequency: Option<Frequency>,
    ) -> Result<Option<Frequency>> {
        let wanted = frequency.map(name);

        self.ask(move |connection| {
            let order = "
                INSERT INTO subscribers (endpoint, pilot, frequency) SELECT ?1, ?2, coalesce(?4, 'hourly')
                WHERE (SELECT count(*) FROM subscribers WHERE endpoint <> ?1) < ?3
                ON CONFLICT (endpoint) DO UPDATE SET pilot = excluded.pilot, frequency = coalesce(?4, frequency)
                RETURNING frequency";

            connection
                .query_row(order, params![endpoint, pilot, MOST_SUBSCRIBERS, wanted], |row| {
                    let kept: String = row.get(0)?;

                    Ok(serde_json::from_value(kept.into()).expect("only names of it are kept"))
                })
                .optional()
        })
        .await
    }

    pub async fn unsubscribe(&self, endpoint: String) -> Result<()> {
        self.ask(move |connection| {
            connection.execute("DELETE FROM subscribers WHERE endpoint = ?1", [endpoint]).map(|_| ())
        })
        .await
    }

    /// Where to send the news to all but those pilots and whoever had some lately. From
    /// then on they have had it.
    pub async fn take_whom_to_tell(&self, busy: Vec<PilotId>) -> Result<Vec<String>> {
        self.ask(move |connection| {
            let busy = serde_json::to_string(&busy).expect("numbers are plain data");
            let order = "
                UPDATE subscribers SET told_at = ?1 WHERE told_at <= ?1 - CASE frequency
                    WHEN 'eachTime' THEN 0 WHEN 'daily' THEN 24 * 60 * 60 ELSE 60 * 60 END
                AND (pilot IS NULL OR pilot NOT IN (SELECT value FROM json_each(?2)))
                RETURNING endpoint";

            connection
                .prepare_cached(order)?
                .query_map(params![unix_seconds(), busy], |row| row.get(0))?
                .collect()
        })
        .await
    }

    pub async fn forget_old(&self) -> Result<usize> {
        self.ask(|connection| {
            let now = unix_seconds();

            connection.execute(
                "DELETE FROM pilots WHERE seen_at < ?1 OR (fought_at IS NULL AND seen_at < ?2)",
                [now - KEPT_AT_ALL * SECONDS_A_DAY, now - KEPT_WITHOUT_A_FIGHT * SECONDS_A_DAY],
            )
        })
        .await
    }
}

/// What a file from before has not. Each goes to a table that `TABLES` has made.
const ADDED: [(&str, &str, &str); 2] = [
    ("subscribers", "frequency", "TEXT NOT NULL DEFAULT 'hourly'"),
    // Of all jets by the numbers of their sides, with commas between them
    ("flights", "paints", "TEXT NOT NULL DEFAULT ''"),
];

fn add_columns(connection: &Connection) -> rusqlite::Result<()> {
    for (table, column, kind) in ADDED {
        let question = "SELECT count(*) FROM pragma_table_info(?1) WHERE name = ?2";

        if connection.query_row(question, [table, column], |row| row.get::<_, u32>(0))? == 0 {
            connection.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {column} {kind}"))?;
        }
    }

    Ok(())
}

fn read_pilot(connection: &Connection, id: PilotId) -> rusqlite::Result<Pilot> {
    connection.query_row(&format!("SELECT {PILOT} FROM pilots WHERE id = ?1"), [id], Pilot::read)
}

/// Tries callsigns until nobody else has the one that was drawn.
fn with_free_callsign<T>(mut act: impl FnMut(&str) -> rusqlite::Result<T>) -> rusqlite::Result<T> {
    let is_taken =
        |error: &rusqlite::Error| error.sqlite_error_code() == Some(ErrorCode::ConstraintViolation);

    for _ in 1..MOST_DRAWS {
        match act(&callsign::draw()) {
            Err(error) if is_taken(&error) => {}
            done => return done,
        }
    }

    act(&format!("{} {}", callsign::draw(), rand::random_range(1000..10_000)))
}

fn settle(transaction: &Transaction, result: &RankedResult, now: i64) -> rusqlite::Result<[RatingChange; 2]> {
    let pilots = [read_pilot(transaction, result.pilots[0])?, read_pilot(transaction, result.pilots[1])?];
    let ratings = [pilots[0].rating_at(now), pilots[1].rating_at(now)];
    let scores = [result.score, result.score.reversed()];
    let mut changes = [RatingChange { before: 0.0, after: 0.0 }; 2];

    for (index, pilot) in pilots.iter().enumerate() {
        let after = ratings[index].after_fight(ratings[1 - index], scores[index]);
        let count = |score| u32::from(scores[index] == score);
        changes[index] = RatingChange { before: pilot.rating.rating, after: after.rating };

        transaction.execute(
            "UPDATE pilots SET rating = ?2, deviation = ?3, volatility = ?4, wins = wins + ?5, draws = draws + ?6,
            losses = losses + ?7, fought_at = ?8 WHERE id = ?1",
            params![
                pilot.id,
                after.rating,
                after.deviation,
                after.volatility,
                count(Score::Won),
                count(Score::Drawn),
                count(Score::Lost),
                now
            ],
        )?;
    }

    let [one, two] = changes.map(|change| change.after - change.before);
    transaction.execute(
        "INSERT INTO fights (one, two, score, ending, seconds, one_change, two_change, ended_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            pilots[0].id,
            pilots[1].id,
            name(result.score),
            name(result.ending),
            result.seconds,
            one,
            two,
            now
        ],
    )?;

    Ok(changes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn knows_a_pilot_by_their_token_only() {
        let records = Records::in_memory();
        let (pilot, token) = records.enlist().await.unwrap();
        assert_eq!(records.recognize(&token).await.unwrap(), Some(pilot.clone()));
        assert_eq!(records.recognize("made up").await.unwrap(), None);

        let renamed = records.rename(pilot.id).await.unwrap();
        assert_ne!(renamed.callsign, pilot.callsign);

        let kept: String = records
            .ask(|connection| connection.query_row("SELECT token_hash FROM pilots", [], |row| row.get(0)))
            .await
            .unwrap();
        assert_ne!(kept, token);
    }

    #[tokio::test]
    async fn a_fight_counts_for_both() {
        let records = Records::in_memory();
        let (one, _) = records.enlist().await.unwrap();
        let (two, _) = records.enlist().await.unwrap();
        assert!(records.leaderboard(10).await.unwrap().is_empty(), "nobody has fought");

        let result = RankedResult {
            pilots: [one.id, two.id],
            score: Score::Lost,
            ending: Ending::ShotDown,
            seconds: 61,
        };
        let changes = records.settle(result).await.unwrap();
        assert!(changes[0].after < 1500.0 && changes[1].after > 1500.0);

        let board = records.leaderboard(10).await.unwrap();
        assert_eq!(board.iter().map(|pilot| pilot.id).collect::<Vec<_>>(), [two.id, one.id]);
        assert_eq!((board[0].wins, board[0].losses, board[1].losses), (1, 0, 1));

        let past = records.recent_fights(two.id).await.unwrap();
        assert_eq!((past.len(), past[0].score.as_str(), past[0].ending.as_str()), (1, "won", "shotDown"));
        assert_eq!(past[0].opponent, one.callsign);
        assert!(past[0].rating_change > 0.0);
        assert_eq!(records.recent_fights(one.id).await.unwrap()[0].score, "lost");
    }

    #[tokio::test]
    async fn tells_each_subscriber_once_in_a_while() {
        let records = Records::in_memory();
        let (one, _) = records.enlist().await.unwrap();
        let (two, _) = records.enlist().await.unwrap();
        assert_eq!(records.subscribe(one.id, "one".into(), None).await.unwrap(), Some(Frequency::Hourly));
        records.subscribe(two.id, "two".into(), None).await.unwrap();

        assert_eq!(records.take_whom_to_tell(vec![one.id]).await.unwrap(), ["two"], "one is busy");
        assert_eq!(records.take_whom_to_tell(vec![]).await.unwrap(), ["one"], "two has just been told");

        // Subscribing again is no way round that
        records.subscribe(one.id, "two".into(), None).await.unwrap();
        assert!(records.take_whom_to_tell(vec![]).await.unwrap().is_empty());

        let wait = "UPDATE subscribers SET told_at = told_at - 3600";
        records.ask(move |connection| connection.execute(wait, [])).await.unwrap();
        records.unsubscribe("one".into()).await.unwrap();
        records.ask(|connection| connection.execute("DELETE FROM pilots", [])).await.unwrap();
        assert_eq!(records.take_whom_to_tell(vec![one.id]).await.unwrap(), ["two"], "outlives its pilot");
    }

    #[tokio::test]
    async fn tells_each_as_often_as_they_like() {
        let records = Records::in_memory();
        let (pilot, _) = records.enlist().await.unwrap();

        for frequency in [Frequency::EachTime, Frequency::Hourly, Frequency::Daily] {
            let kept = records.subscribe(pilot.id, name(frequency), Some(frequency)).await.unwrap();
            assert_eq!(kept, Some(frequency));
            // As a page says it at the next visit
            assert_eq!(records.subscribe(pilot.id, name(frequency), None).await.unwrap(), Some(frequency));
        }

        let told = async || records.take_whom_to_tell(vec![]).await.unwrap().len();
        assert_eq!(told().await, 3);
        assert_eq!(told().await, 1);

        for (seconds, expected) in [(3600, 2), (24 * 3600, 3)] {
            let wait = format!("UPDATE subscribers SET told_at = told_at - {seconds}");
            records.ask(move |connection| connection.execute(&wait, [])).await.unwrap();
            assert_eq!(told().await, expected);
        }
    }

    #[test]
    fn opens_a_file_from_before_one_could_choose() {
        let connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(
                "CREATE TABLE subscribers (endpoint TEXT PRIMARY KEY, pilot INTEGER, told_at INTEGER NOT NULL
                DEFAULT 0) STRICT; INSERT INTO subscribers (endpoint) VALUES ('one')",
            )
            .unwrap();
        let records = Records::prepare(connection, Path::new("nowhere")).unwrap();
        let question = "SELECT frequency FROM subscribers";
        let kept: String = records.connection().query_row(question, [], |row| row.get(0)).unwrap();
        assert_eq!(kept, "hourly");
    }

    #[test]
    fn opens_a_file_from_before_flights_had_paints() {
        let connection = Connection::open_in_memory().unwrap();
        connection.execute_batch(TABLES).unwrap();
        connection
            .execute_batch(
                "INSERT INTO flights (mode, one_callsign, two_callsign, score, seconds, bytes, is_uploaded, ended_at)
                VALUES ('ranked', 'Lynx', 'Heron', 'won', 60, 5, 0, 0)",
            )
            .unwrap();
        let records = Records::prepare(connection, Path::new("nowhere")).unwrap();
        let question = "SELECT paints FROM flights";
        let kept: String = records.connection().query_row(question, [], |row| row.get(0)).unwrap();
        assert_eq!(kept, "");
    }

    #[tokio::test]
    async fn outlives_a_restart_and_forgets_who_never_came_back() {
        let folder = std::env::temp_dir().join(format!("portfolio-records-{}", std::process::id()));
        let path = folder.join("pilots.db");
        let (_, token) = Records::open(&path).unwrap().enlist().await.unwrap();

        let records = Records::open(&path).unwrap();
        assert!(records.recognize(&token).await.unwrap().is_some());
        assert_eq!(records.forget_old().await.unwrap(), 0);

        records.ask(|connection| connection.execute("UPDATE pilots SET seen_at = 0", [])).await.unwrap();
        assert_eq!(records.forget_old().await.unwrap(), 1);
        std::fs::remove_dir_all(folder).unwrap();
    }
}
