//! How the owner of an account has set the game, to be the same in every browser. The server only
//! keeps it: a page reads its own words with care, wherever they come from.
use super::store::AccountId;
use crate::records::{Records, RecordsError, unix_seconds};
use rusqlite::params;
use serde::Deserialize;
use serde_json::{Map, Value};
use std::collections::HashMap;

/// Of one part, as JSON. The longest there are take up less than half of it.
const LARGEST: usize = 8 * 1024;

/// One of the few things that pages keep. There is no room for anything else.
#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Part {
    /// Keys, mouse and aids to aim
    Controls,
    /// What hangs on the jet
    Loadout,
    /// The cockpit's screens in a fight
    Screens,
    /// Who flies along in a lesson, and whether a coach speaks
    Aids,
    /// The paint that is worn, the colour of the visor, and how its display is laid out
    Look,
}

impl Part {
    fn name(self) -> &'static str {
        match self {
            Self::Controls => "controls",
            Self::Loadout => "loadout",
            Self::Screens => "screens",
            Self::Aids => "aids",
            Self::Look => "look",
        }
    }
}

/// Some of the parts, each as an object.
#[derive(Debug, Deserialize)]
pub struct Changed(HashMap<Part, Map<String, Value>>);

/// None if one of them is too large to be what a page keeps.
fn written(Changed(parts): Changed) -> Option<Vec<(&'static str, String)>> {
    parts
        .into_iter()
        .map(|(part, value)| {
            let text = Value::Object(value).to_string();

            (text.len() <= LARGEST).then(|| (part.name(), text))
        })
        .collect()
}

impl Records {
    pub async fn settings(&self, account: AccountId) -> Result<Map<String, Value>, RecordsError> {
        self.ask(move |connection| {
            let parts = connection
                .prepare_cached("SELECT part, value FROM settings WHERE account = ?1")?
                .query_map([account], |row| Ok((row.get(0)?, row.get::<_, String>(1)?)))?
                .collect::<rusqlite::Result<Vec<_>>>()?;

            Ok(parts
                .into_iter()
                .filter_map(|(part, value)| Some((part, serde_json::from_str(&value).ok()?)))
                .collect())
        })
        .await
    }

    /// Keeps these parts, and leaves the others as they are. False if one is too large.
    pub async fn keep_settings(&self, account: AccountId, changed: Changed) -> Result<bool, RecordsError> {
        let Some(parts) = written(changed) else { return Ok(false) };

        self.ask(move |connection| {
            let transaction = connection.transaction()?;

            for (part, value) in parts {
                transaction.execute(
                    "INSERT INTO settings (account, part, value, changed_at) VALUES (?1, ?2, ?3, ?4)
                    ON CONFLICT (account, part) DO UPDATE SET value = excluded.value, changed_at = excluded.changed_at",
                    params![account, part, value, unix_seconds()],
                )?;
            }

            transaction.commit()
        })
        .await?;

        Ok(true)
    }
}
