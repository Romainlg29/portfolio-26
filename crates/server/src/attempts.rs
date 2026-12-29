//! What counts for a pilot is begun with the server. It draws the seed of each attempt, which is
//! good for one flight of one pilot: whoever gets hold of a recording cannot send it in as theirs,
//! nor send their own twice.
use crate::lobby::Lobby;
use crate::records::{PilotId, Records, RecordsError, unix_seconds};
use crate::upload::recognize;
use axum::Json;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use combat::fight::STEPS_PER_SECOND;
use combat::recording::Recording;
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::ops::Range;

/// Apart from those of the days and from those that a page draws. A page's numbers can hold them.
const SEEDS: Range<u64> = 1 << 41..1 << 42;
/// A page that is off the net brings some of them back later.
const MOST_OPEN: u32 = 30;
const GOOD_FOR_SECONDS: i64 = 3 * 24 * 60 * 60;
/// Clocks are read in whole seconds.
const SLACK_SECONDS: i64 = 2;

#[derive(Debug, Serialize)]
pub struct Attempt {
    pub id: String,
    pub seed: u64,
}

/// What an address says of the attempt that a recording is of. A page from before there were any
/// says nothing, and none is called that.
#[derive(Deserialize)]
pub struct Of {
    #[serde(default)]
    pub attempt: String,
}

/// Whether a flight was begun with that seed by an attempt, so it is of a lesson.
pub fn is_of_attempt(seed: u64) -> bool {
    SEEDS.contains(&seed)
}

pub async fn begin(State(lobby): State<Lobby>, headers: HeaderMap) -> Result<Response, Response> {
    lobby.guard().admit_account(&headers).map_err(IntoResponse::into_response)?;
    let pilot = recognize(&lobby, &headers).await?;
    let attempt = lobby.records().give_attempt(pilot.id).await.map_err(IntoResponse::into_response)?;

    Ok((StatusCode::CREATED, [(header::CACHE_CONTROL, "no-store")], Json(attempt)).into_response())
}

impl Records {
    async fn give_attempt(&self, pilot: PilotId) -> Result<Attempt, RecordsError> {
        let attempt =
            Attempt { id: format!("{:032x}", rand::random::<u128>()), seed: rand::random_range(SEEDS) };
        let (id, seed) = (attempt.id.clone(), attempt.seed);

        self.ask(move |connection| {
            let now = unix_seconds();
            connection.execute(
                "INSERT INTO attempts (id, pilot, seed, given_at) VALUES (?1, ?2, ?3, ?4)",
                params![id, pilot, seed.to_string(), now],
            )?;
            // The oldest make room
            connection.execute(
                "DELETE FROM attempts WHERE pilot = ?1 AND (given_at < ?2 OR rowid NOT IN (
                    SELECT rowid FROM attempts WHERE pilot = ?1 ORDER BY given_at DESC, rowid DESC LIMIT ?3))",
                params![pilot, now - GOOD_FOR_SECONDS, MOST_OPEN],
            )
        })
        .await?;

        Ok(attempt)
    }

    /// Uses up an attempt, whatever comes of it. Returns its seed, if it is that pilot's and the
    /// recording can have been flown since it was given.
    pub fn use_attempt(
        &self,
        pilot: PilotId,
        attempt: &str,
        recording: &Recording,
    ) -> Result<Option<u64>, RecordsError> {
        let now = unix_seconds();
        let given: Option<(String, i64)> = self
            .connection()
            .query_row(
                "DELETE FROM attempts WHERE id = ?1 AND pilot = ?2 RETURNING seed, given_at",
                params![attempt, pilot],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()?;
        let flown_seconds = i64::from(recording.header.steps / STEPS_PER_SECOND);

        Ok(given
            .filter(|(_, given_at)| {
                let age = now - given_at;

                age <= GOOD_FOR_SECONDS && flown_seconds <= age + SLACK_SECONDS
            })
            .and_then(|(seed, _)| seed.parse().ok()))
    }

    /// One that was given some time ago, for tests of what is done with it.
    #[cfg(test)]
    pub fn attempt_from(&self, pilot: PilotId, seed: u64, seconds_ago: i64) -> String {
        let id = format!("{:032x}", rand::random::<u128>());
        self.connection()
            .execute(
                "INSERT INTO attempts (id, pilot, seed, given_at) VALUES (?1, ?2, ?3, ?4)",
                params![id, pilot, seed.to_string(), unix_seconds() - seconds_ago],
            )
            .unwrap();

        id
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use combat::fight::{Fight, Side};

    /// Of ten seconds.
    fn recording() -> Recording {
        let mut fight = Fight::new(Default::default(), 7).recorded();
        fight.be_ready(Side::One);
        fight.be_ready(Side::Two);

        for _ in 0..600 {
            fight.step();
        }

        Recording::read(&fight.recording().unwrap()).unwrap()
    }

    #[tokio::test]
    async fn an_attempt_is_good_once_for_one_pilot_and_not_before_its_time() {
        let records = Records::in_memory();
        let (one, _) = records.enlist().await.unwrap();
        let (two, _) = records.enlist().await.unwrap();
        let flown = recording();
        let uses = |pilot, id: &str| records.use_attempt(pilot, id, &flown).unwrap();

        let id = records.attempt_from(one.id, 7, 10);
        assert_eq!(uses(two.id, &id), None, "it is another pilot's");
        assert_eq!(uses(one.id, &id), Some(7));
        assert_eq!(uses(one.id, &id), None, "it is used up");
        assert_eq!(uses(one.id, ""), None);

        let fresh = records.give_attempt(one.id).await.unwrap();
        assert!(is_of_attempt(fresh.seed));
        assert_eq!(uses(one.id, &fresh.id), None, "nobody flies ten seconds in none");
        let old = records.attempt_from(one.id, 7, GOOD_FOR_SECONDS + 5);
        assert_eq!(uses(one.id, &old), None);
    }

    #[tokio::test]
    async fn keeps_the_last_attempts_of_each_pilot() {
        let records = Records::in_memory();
        let (one, _) = records.enlist().await.unwrap();
        let (two, _) = records.enlist().await.unwrap();
        let of_two = records.attempt_from(two.id, 7, 60);

        for _ in 0..MOST_OPEN + 5 {
            records.give_attempt(one.id).await.unwrap();
        }

        let question = "SELECT count(*) FROM attempts WHERE pilot = ?1";
        let count: u32 = records.connection().query_row(question, [one.id], |row| row.get(0)).unwrap();
        assert_eq!(count, MOST_OPEN);
        assert_eq!(records.use_attempt(two.id, &of_two, &recording()).unwrap(), Some(7));
    }
}
