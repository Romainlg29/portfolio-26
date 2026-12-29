//! The task of each day, and who was the fastest at it. A page sends its recording, which is
//! flown again here: nobody is taken at their word.
use crate::attempts::Of;
use crate::lobby::Lobby;
use crate::records::{Pilot, PilotId, Records, RecordsError, unix_seconds};
use crate::upload::take_in;
use axum::Json;
use axum::extract::{Path, Query, Request, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use combat::daily::Daily;
use combat::recording::Recording;
use rusqlite::params;
use serde::Serialize;

const SECONDS_A_DAY: i64 = 24 * 60 * 60;
const MOST_LISTED: u32 = 10;

/// Somebody's best at a day's task.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Standing {
    /// From 1. Who was as fast before is ahead
    pub place: u32,
    pub callsign: String,
    pub seconds: f64,
}

/// What a pilot is told of a flight they sent in.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Flown {
    /// Of this flight
    seconds: f64,
    /// Where their best of the day has them
    standing: Standing,
}

enum Refused {
    /// It is no longer flown, or not yet
    OtherDay,
    /// It is no recording, or the task was not done in it
    NotDone,
    /// It was not begun with the server, or was sent in before, or is somebody else's
    NoAttempt,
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
            Self::OtherDay => StatusCode::GONE.into_response(),
            Self::NotDone => StatusCode::UNPROCESSABLE_ENTITY.into_response(),
            Self::NoAttempt => StatusCode::FORBIDDEN.into_response(),
            Self::Records(error) => error.into_response(),
        }
    }
}

pub async fn standings(
    State(lobby): State<Lobby>,
    Path(day): Path<u32>,
) -> Result<Json<Vec<Standing>>, RecordsError> {
    Ok(Json(lobby.records().best_of_day(day).await?))
}

pub async fn fly(
    State(lobby): State<Lobby>,
    Path(day): Path<u32>,
    Query(Of { attempt }): Query<Of>,
    request: Request,
) -> Result<Response, Response> {
    let today = unix_seconds() / SECONDS_A_DAY;
    let flown = take_in(&lobby, request, move |records, pilot, bytes| {
        judge(records, &pilot, (day, today), &attempt, bytes)
    });

    flown.await?.map(|flown| Json(flown).into_response()).map_err(IntoResponse::into_response)
}

fn judge(
    records: &Records,
    pilot: &Pilot,
    (day, today): (u32, i64),
    attempt: &str,
    bytes: &[u8],
) -> Result<Flown, Refused> {
    // One that was begun before midnight still counts for that day
    if !(today - 1..=today).contains(&i64::from(day)) {
        return Err(Refused::OtherDay);
    }

    let recording = Recording::read(bytes).ok_or(Refused::NotDone)?;

    // The seed is the day's, the same for everybody
    if records.use_attempt(pilot.id, attempt, &recording)?.is_none() {
        return Err(Refused::NoAttempt);
    }

    let seconds = Daily::of(day).seconds_in(&recording).ok_or(Refused::NotDone)?;
    let seconds = f64::from(seconds);
    let standing = records.keep_daily(day, pilot.id, seconds)?;

    Ok(Flown { seconds, standing })
}

/// The best of a day, the fastest first.
const RANKED: &str = "
    SELECT rank, callsign, seconds, pilot FROM (
        SELECT row_number() OVER (ORDER BY seconds, flown_at, pilot) AS rank, seconds, pilot
        FROM dailies WHERE day = ?1
    ) JOIN pilots ON pilots.id = pilot";

fn read_standing(row: &rusqlite::Row) -> rusqlite::Result<Standing> {
    Ok(Standing { place: row.get(0)?, callsign: row.get(1)?, seconds: row.get(2)? })
}

impl Records {
    async fn best_of_day(&self, day: u32) -> Result<Vec<Standing>, RecordsError> {
        self.ask(move |connection| {
            connection
                .prepare_cached(&format!("{RANKED} ORDER BY rank LIMIT ?2"))?
                .query_map(params![day, MOST_LISTED], read_standing)?
                .collect()
        })
        .await
    }

    /// Keeps a time if the pilot had none better on that day. Returns where they stand.
    fn keep_daily(&self, day: u32, pilot: PilotId, seconds: f64) -> Result<Standing, RecordsError> {
        let connection = self.connection();
        connection.execute(
            "INSERT INTO dailies (day, pilot, seconds, flown_at) VALUES (?1, ?2, ?3, ?4)
            ON CONFLICT (day, pilot) DO UPDATE SET seconds = excluded.seconds, flown_at = excluded.flown_at
            WHERE excluded.seconds < seconds",
            params![day, pilot, seconds, unix_seconds()],
        )?;

        Ok(connection.query_row(&format!("{RANKED} WHERE pilot = ?2"), params![day, pilot], read_standing)?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gallery;
    use combat::daily::Task;
    use combat::fight::{STEPS_PER_SECOND, Side};
    use combat::jet::Controls;
    use glam::Vec3;

    /// A day with a course high up, and the one after it is low.
    const DAY: u32 = 20_451;

    /// Flies a course as anybody would: it rolls to have the next ring above it, and pulls.
    fn fly_through(day: u32) -> Vec<u8> {
        let daily = Daily::of(day);
        let Task::Rings { places, radius_meters, .. } = &daily.task else { panic!("no course") };
        let mut fight = daily.begin().fight;
        let mut ahead = places.iter().copied().peekable();
        fight.be_ready(Side::One);

        for step in 0..300 * STEPS_PER_SECOND {
            let own = fight.view(Side::One).you.motion;
            if ahead.next_if(|place| place.distance(own.position) < radius_meters * 0.9).is_some() {
                continue;
            }
            let Some(place) = ahead.peek() else { break };

            let way = own.attitude.inverse() * (*place - own.position).normalize();
            let off = way.x.hypot(way.y);
            let level = own.attitude.inverse() * Vec3::Y;
            let up = if off > 0.05 { way } else { level };
            let controls = Controls {
                roll: (up.x.atan2(up.y) * 1.5).clamp(-1.0, 1.0),
                pitch: (way.y * 3.0).clamp(-0.2, 1.0),
                throttle: 0.8,
                ..Controls::default()
            };
            fight.control(Side::One, step, controls);
            fight.step();
        }

        fight.recording().unwrap()
    }

    #[tokio::test]
    async fn times_what_was_flown_and_nothing_else() {
        let records = Records::in_memory();
        let (pilot, _) = records.enlist().await.unwrap();
        let bytes = fly_through(DAY);
        let today = i64::from(DAY);

        let sends = |day, now, bytes: &[u8]| {
            let attempt = records.attempt_from(pilot.id, 7, 600);

            judge(&records, &pilot, (day, now), &attempt, bytes)
        };
        assert!(matches!(judge(&records, &pilot, (DAY, today), "", &bytes), Err(Refused::NoAttempt)));

        let flown = sends(DAY, today, &bytes).ok().expect("it went through all rings");
        assert!((60.0..240.0).contains(&flown.seconds), "{flown:?}");
        assert_eq!((flown.standing.place, &flown.standing.callsign), (1, &pilot.callsign));
        assert!(sends(DAY, today + 1, &bytes).is_ok(), "a little after midnight");

        for (day, now, sent) in [(DAY, today + 2, &bytes[..]), (DAY + 1, today, &bytes)] {
            assert!(matches!(sends(day, now, sent), Err(Refused::OtherDay)));
        }
        assert!(matches!(sends(DAY + 1, today + 1, &bytes), Err(Refused::NotDone)));
        assert!(matches!(sends(DAY, today, b"garbage"), Err(Refused::NotDone)));
    }

    #[tokio::test]
    async fn nobody_shows_how_it_is_done_while_it_counts() {
        let records = Records::in_memory();
        let (pilot, _) = records.enlist().await.unwrap();
        let flown = crate::flights::Flown {
            mode: crate::protocol::Mode::Training,
            pilots: [Some(pilot.id), None],
            callsigns: [pilot.callsign, "Daily challenge".into()],
            fliers: Vec::new(),
            paints: Vec::new(),
            score: crate::rating::Score::Drawn,
            ending: None,
            seconds: 90,
            is_uploaded: true,
        };
        let id = records.keep_flight(&flown, &fly_through(DAY)).unwrap();
        let today = i64::from(DAY);

        for now in [today, today + 1] {
            assert!(matches!(records.show_flight(id, pilot.id, now), Err(gallery::Refused::StillCounts)));
        }
        records.show_flight(id, pilot.id, today + 2).unwrap();
        std::fs::remove_dir_all(records.flights()).unwrap();
    }

    #[tokio::test]
    async fn keeps_the_best_of_each_and_ranks_them() {
        let records = Records::in_memory();
        let (one, _) = records.enlist().await.unwrap();
        let (two, _) = records.enlist().await.unwrap();

        assert_eq!(records.keep_daily(DAY, one.id, 60.0).unwrap().place, 1);
        assert_eq!(records.keep_daily(DAY, two.id, 50.0).unwrap().place, 1);
        assert_eq!(records.keep_daily(DAY, one.id, 70.0).unwrap().seconds, 60.0, "the better one stays");
        assert_eq!(records.keep_daily(DAY, one.id, 40.0).unwrap().place, 1);

        let best = records.best_of_day(DAY).await.unwrap();
        assert_eq!(
            best.iter().map(|standing| (&standing.callsign, standing.seconds)).collect::<Vec<_>>(),
            [(&one.callsign, 40.0), (&two.callsign, 50.0)]
        );
        assert!(records.best_of_day(DAY + 1).await.unwrap().is_empty());
    }
}
