//! How far each pilot got in the dogfight's school, and in the challenges of the days. A page
//! sends its recording of a lesson, which is flown again here: nobody is taken at their word.
use crate::lobby::Lobby;
use crate::look::Rank;
use crate::pilot;
use crate::records::{PilotId, Records, RecordsError, name, unix_seconds};
use crate::upload::{recognize, take_in};
use axum::Json;
use axum::extract::{Path, Request, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use combat::bot::Network;
use combat::recording::{RULES, Recording};
use combat::school::{LessonId, Score};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use std::collections::BTreeMap;
use std::sync::{Arc, LazyLock};

/// What the bot of the last lesson flies by. Pages have this one, also where the server's own
/// bot flies by another.
static NETWORK: LazyLock<Option<Arc<Network>>> = LazyLock::new(pilot::built_in);

/// All that a pilot has reached, for their page to show.
#[derive(Debug, PartialEq, Serialize)]
pub struct Reached {
    /// The best of each lesson that was passed
    lessons: BTreeMap<String, Score>,
    /// The last day whose challenge was done
    daily: Option<FlownDay>,
}

#[derive(Debug, PartialEq, Serialize)]
struct FlownDay {
    day: i64,
    /// The best of that day
    seconds: f64,
    /// How many days in a row, that one among them
    streak: i64,
}

/// What a pilot is told of a lesson they sent in.
#[derive(Debug, Serialize)]
struct Flown {
    score: Score,
    best: Score,
}

#[derive(Debug)]
enum Refused {
    /// Its page flies by other rules than this server
    OtherRules,
    /// It is no recording, or the lesson was not passed in it
    NotPassed,
    /// Somebody else has flown it, and shown it to everybody
    Copy,
    Records(RecordsError),
}

impl From<RecordsError> for Refused {
    fn from(error: RecordsError) -> Self {
        Self::Records(error)
    }
}

impl IntoResponse for Refused {
    fn into_response(self) -> Response {
        match self {
            Self::OtherRules => StatusCode::CONFLICT.into_response(),
            Self::NotPassed | Self::Copy => StatusCode::UNPROCESSABLE_ENTITY.into_response(),
            Self::Records(error) => error.into_response(),
        }
    }
}

/// Only the pilot themselves are told.
pub async fn reached(State(lobby): State<Lobby>, headers: HeaderMap) -> Result<Response, Response> {
    let pilot = recognize(&lobby, &headers).await?;
    let reached = lobby.records().reached(pilot.id).await.map_err(IntoResponse::into_response)?;

    Ok(([(header::CACHE_CONTROL, "no-store")], Json(reached)).into_response())
}

pub async fn fly(
    State(lobby): State<Lobby>,
    Path(lesson): Path<LessonId>,
    request: Request,
) -> Result<Response, Response> {
    let flown =
        take_in(&lobby, request, move |records, pilot, bytes| judge(records, pilot.id, lesson, bytes));

    flown.await?.map(|flown| Json(flown).into_response()).map_err(IntoResponse::into_response)
}

fn judge(records: &Records, pilot: PilotId, lesson: LessonId, bytes: &[u8]) -> Result<Flown, Refused> {
    let recording = Recording::read(bytes).ok_or(Refused::NotPassed)?;

    if recording.header.rules != RULES {
        return Err(Refused::OtherRules);
    }

    if records.is_copy(&recording, pilot)? {
        return Err(Refused::Copy);
    }

    let score = lesson.score_in(&recording, NETWORK.as_ref()).ok_or(Refused::NotPassed)?;
    let best = records.keep_lesson(pilot, lesson, score)?;

    Ok(Flown { score, best })
}

impl Records {
    /// Keeps how a lesson went if it never went better. Returns the pilot's best.
    fn keep_lesson(&self, pilot: PilotId, lesson: LessonId, score: Score) -> Result<Score, RecordsError> {
        let connection = self.connection();
        let lesson = name(lesson);
        connection.execute(
            "INSERT INTO lessons (pilot, lesson, points, stars, flown_at) VALUES (?1, ?2, ?3, ?4, ?5)
            ON CONFLICT (pilot, lesson) DO UPDATE SET
            points = excluded.points, stars = excluded.stars, flown_at = excluded.flown_at
            WHERE excluded.points > points",
            params![pilot, lesson, score.points, score.stars, unix_seconds()],
        )?;

        Ok(connection.query_row(
            "SELECT points, stars FROM lessons WHERE pilot = ?1 AND lesson = ?2",
            params![pilot, lesson],
            |row| Ok(Score { points: row.get(0)?, stars: row.get(1)? }),
        )?)
    }

    pub async fn reached(&self, pilot: PilotId) -> Result<Reached, RecordsError> {
        self.ask(move |connection| {
            let lessons = connection
                .prepare_cached("SELECT lesson, points, stars FROM lessons WHERE pilot = ?1")?
                .query_map([pilot], |row| {
                    Ok((row.get(0)?, Score { points: row.get(1)?, stars: row.get(2)? }))
                })?
                .collect::<Result<_, _>>()?;

            Ok(Reached { lessons, daily: last_day_of(connection, pilot)? })
        })
        .await
    }

    /// What the school calls a pilot.
    pub async fn rank_of(&self, pilot: PilotId) -> Result<Rank, RecordsError> {
        let question = "SELECT coalesce(sum(stars), 0) FROM lessons WHERE pilot = ?1";
        let stars = self.ask(move |connection| connection.query_row(question, [pilot], |row| row.get(0)));

        Ok(Rank::of(stars.await?))
    }
}

fn last_day_of(connection: &Connection, pilot: PilotId) -> rusqlite::Result<Option<FlownDay>> {
    // Days in a row differ by as much as their places in the list do
    let question = "
        SELECT day, seconds, (SELECT count(*) FROM (
            SELECT day + row_number() OVER (ORDER BY day DESC) AS run FROM dailies WHERE pilot = ?1
        ) WHERE run = last.day + 1)
        FROM dailies AS last WHERE pilot = ?1 ORDER BY day DESC LIMIT 1";
    let read =
        |row: &rusqlite::Row| Ok(FlownDay { day: row.get(0)?, seconds: row.get(1)?, streak: row.get(2)? });

    connection.prepare_cached(question)?.query_row([pilot], read).optional()
}

#[cfg(test)]
mod tests {
    use super::*;
    use combat::fight::{STEP_SECONDS, Side};
    use combat::jet::Controls;

    /// On edge and pulling, and easing off for the third goal: that is all it takes.
    fn turn_hard() -> Vec<u8> {
        let mut training = LessonId::HardTurn.begin(7, None);
        training.fight.be_ready(Side::One);

        for step in 0.. {
            let run = training.run().unwrap();
            let (seconds, goals) = (step as f32 * STEP_SECONDS, run.marks().len());

            if run.is_passed() {
                break;
            }

            assert!(seconds < 200.0, "{:?}", run.marks());
            let controls = Controls {
                roll: if (5.0..5.6).contains(&seconds) { 1.0 } else { 0.0 },
                pitch: if seconds < 6.0 || goals == 2 { 0.0 } else { 1.0 },
                throttle: 1.1,
                ..Controls::default()
            };
            training.fight.control(Side::One, step, controls);
            training.step();
        }

        training.fight.recording().unwrap()
    }

    #[tokio::test]
    async fn gives_the_stars_that_were_flown_and_no_others() {
        let records = Records::in_memory();
        let (pilot, _) = records.enlist().await.unwrap();
        let bytes = turn_hard();

        let Flown { score, best } = judge(&records, pilot.id, LessonId::HardTurn, &bytes).unwrap();
        assert!(score.stars >= 1 && score.points >= 1_200, "{score:?}");
        assert_eq!(score, best);
        let reached = records.reached(pilot.id).await.unwrap();
        assert_eq!(reached, Reached { lessons: BTreeMap::from([("hard-turn".into(), best)]), daily: None });

        for (lesson, sent) in [(LessonId::Gates, &bytes[..]), (LessonId::HardTurn, b"garbage")] {
            assert!(matches!(judge(&records, pilot.id, lesson, sent), Err(Refused::NotPassed)));
        }

        // One that everybody could see is worth nothing to others
        let (other, _) = records.enlist().await.unwrap();
        let order = "INSERT INTO flights (mode, one, one_callsign, two_callsign, score, seconds, bytes, is_uploaded, ended_at)
            VALUES ('training', ?1, '', '', 'won', 60, 5, 1, 1)";
        records.connection().execute(order, [pilot.id]).unwrap();
        let order = "INSERT INTO shares VALUES (1, ?1, 1, '7', 0)";
        records.connection().execute(order, [pilot.id]).unwrap();
        assert!(matches!(judge(&records, other.id, LessonId::HardTurn, &bytes), Err(Refused::Copy)));
        assert!(judge(&records, pilot.id, LessonId::HardTurn, &bytes).is_ok());

        // The same flight, as a page with other rules would have it
        let mut other = bytes;
        let at = other.windows(RULES.len()).position(|part| part == RULES.as_bytes()).unwrap();
        other[at] = if other[at] == b'0' { b'1' } else { b'0' };
        assert!(matches!(judge(&records, pilot.id, LessonId::HardTurn, &other), Err(Refused::OtherRules)));
    }

    #[tokio::test]
    async fn keeps_the_best_of_each_lesson_and_counts_its_stars() {
        let records = Records::in_memory();
        let (pilot, _) = records.enlist().await.unwrap();
        let (other, _) = records.enlist().await.unwrap();
        let score = |points, stars| Score { points, stars };
        let keep = |lesson, flown| records.keep_lesson(pilot.id, lesson, flown).unwrap();

        assert_eq!(keep(LessonId::Gates, score(2_000, 2)), score(2_000, 2));
        assert_eq!(keep(LessonId::Gates, score(1_000, 1)), score(2_000, 2), "the better one stays");
        assert_eq!(keep(LessonId::Gates, score(3_000, 3)), score(3_000, 3));
        assert_eq!(records.rank_of(pilot.id).await.unwrap(), Rank::Cadet);

        keep(LessonId::HardTurn, score(3_000, 3));
        keep(LessonId::YoYos, score(2_000, 2));
        assert_eq!(records.rank_of(pilot.id).await.unwrap(), Rank::Wingman);
        assert_eq!(records.rank_of(other.id).await.unwrap(), Rank::Cadet);
    }

    #[tokio::test]
    async fn counts_the_days_in_a_row() {
        let records = Records::in_memory();
        let (pilot, _) = records.enlist().await.unwrap();
        let streak = async |days: &[i64]| {
            for day in days {
                let order = "INSERT INTO dailies VALUES (?1, ?2, 60.5, 0)";
                records.connection().execute(order, params![day, pilot.id]).unwrap();
            }

            records.reached(pilot.id).await.unwrap().daily.unwrap()
        };

        assert_eq!(streak(&[100]).await, FlownDay { day: 100, seconds: 60.5, streak: 1 });
        assert_eq!(streak(&[102, 103, 104]).await.streak, 3);
        assert_eq!(streak(&[101]).await.streak, 5);
    }
}
