//! Flights that their pilots show to everybody. A recording is for those who flew it, until one
//! of them shows it here, and each of them can take it out again.
use crate::attempts::is_of_attempt;
use crate::checks::is_true;
use crate::flights::{FlightError, FlightId, PastFlight, SEEN, read_past};
use crate::lobby::Lobby;
use crate::records::{PilotId, Records, RecordsError, unix_seconds};
use crate::upload::{READING, recognize};
use axum::Json;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use combat::daily::Daily;
use combat::recording::Recording;
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use std::fs;
use std::io;

const SECONDS_A_DAY: i64 = 24 * 60 * 60;
const MOST_LISTED: u32 = 60;
/// Of one pilot, so that nobody has the gallery to themselves.
const MOST_OF_ONE: u32 = 6;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Shown {
    /// As the pilot who shows it has it
    #[serde(flatten)]
    flight: PastFlight,
    pilot: String,
}

#[derive(Debug)]
pub enum Refused {
    /// There is none, or somebody else flew it
    Unknown,
    /// Another who flew it, or the site, has hidden it
    Hidden,
    /// Whoever had it could still send it in as their own for the challenge of the day
    StillCounts,
    /// It is of a lesson, or somebody else's, or did not go as it says
    NotTrue,
    Flight(FlightError),
}

impl<E: Into<FlightError>> From<E> for Refused {
    fn from(error: E) -> Self {
        Self::Flight(error.into())
    }
}

impl IntoResponse for Refused {
    fn into_response(self) -> Response {
        match self {
            Self::Unknown => StatusCode::NOT_FOUND.into_response(),
            Self::Hidden => StatusCode::FORBIDDEN.into_response(),
            Self::StillCounts => StatusCode::CONFLICT.into_response(),
            Self::NotTrue => StatusCode::UNPROCESSABLE_ENTITY.into_response(),
            Self::Flight(error) => error.into_response(),
        }
    }
}

pub async fn gallery(State(lobby): State<Lobby>) -> Result<Response, RecordsError> {
    Ok(Json(lobby.records().shown_flights().await?).into_response())
}

pub async fn show(
    State(lobby): State<Lobby>,
    Path(flight): Path<FlightId>,
    headers: HeaderMap,
) -> Result<StatusCode, Response> {
    change(&lobby, &headers, move |records, pilot| {
        records.show_flight(flight, pilot, unix_seconds() / SECONDS_A_DAY)
    })
    .await
}

pub async fn hide(
    State(lobby): State<Lobby>,
    Path(flight): Path<FlightId>,
    headers: HeaderMap,
) -> Result<StatusCode, Response> {
    change(&lobby, &headers, move |records, pilot| records.hide_flight(flight, pilot)).await
}

async fn change(
    lobby: &Lobby,
    headers: &HeaderMap,
    act: impl FnOnce(&Records, PilotId) -> Result<(), Refused> + Send + 'static,
) -> Result<StatusCode, Response> {
    lobby.guard().admit_account(headers).map_err(IntoResponse::into_response)?;
    let pilot = recognize(lobby, headers).await?;
    let turn = READING.acquire().await;
    let records = lobby.records().clone();
    let changed = tokio::task::spawn_blocking(move || {
        // Until it is done, also when the page has hung up meanwhile
        let _held = turn;

        act(&records, pilot.id)
    })
    .await;

    match changed {
        Ok(changed) => changed.map(|()| StatusCode::NO_CONTENT).map_err(IntoResponse::into_response),
        Err(error) => {
            tracing::error!(%error, "could not read a flight that is to be shown");

            Err(StatusCode::INTERNAL_SERVER_ERROR.into_response())
        }
    }
}

impl Records {
    /// What everybody may see, the last that was shown first.
    async fn shown_flights(&self) -> Result<Vec<Shown>, RecordsError> {
        self.ask(|connection| {
            let question = format!(
                "WITH ranked AS (
                    SELECT flight, pilot, changed_at,
                    row_number() OVER (PARTITION BY pilot ORDER BY changed_at DESC, flight DESC) AS place
                    FROM shares WHERE is_shown = 1
                ), seen AS (SELECT flight, pilot, changed_at FROM ranked WHERE place <= ?1)
                {SEEN} ORDER BY seen.changed_at DESC, flights.id DESC LIMIT ?2"
            );
            let mut shown = connection
                .prepare_cached(&question)?
                .query_map([MOST_OF_ONE, MOST_LISTED], |row| {
                    Ok(Shown { flight: read_past(row)?, pilot: row.get("callsign")? })
                })?
                .collect::<Result<Vec<_>, _>>()?;

            for Shown { flight, .. } in &mut shown {
                flight.name_players(connection)?;
            }

            Ok(shown)
        })
        .await
    }

    /// Reads the recording, so it is not for a thread that others wait for.
    pub fn show_flight(&self, flight: FlightId, pilot: PilotId, today: i64) -> Result<(), Refused> {
        if !has_flown(&self.connection(), flight, pilot)? {
            return Err(Refused::Unknown);
        }

        let bytes = match fs::read(self.flight_path(flight)) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Err(Refused::Unknown),
            read => read?,
        };
        let recording = Recording::read(&bytes).ok_or(Refused::Unknown)?;
        let seed = recording.header.seed;

        if is_of_attempt(seed) || self.is_copy(seed, pilot)? {
            return Err(Refused::NotTrue);
        }

        // As long as `dailies.rs` takes them
        let still_counts = (today - 1..=today)
            .filter_map(|day| u32::try_from(day).ok())
            .any(|day| Daily::of(day).seconds_in(&recording).is_some());

        if still_counts {
            return Err(Refused::StillCounts);
        }

        // What the server has flown itself is as it says
        if let Some(opponent) = self.uploaded_against(flight)?
            && !is_true(&opponent, &recording, &bytes)
        {
            return Err(Refused::NotTrue);
        }

        let connection = self.connection();
        connection.execute(
            "INSERT INTO shares (flight, pilot, is_shown, seed, changed_at) VALUES (?1, ?2, 1, ?3, ?4)
            ON CONFLICT (flight) DO UPDATE SET is_shown = 1, changed_at = excluded.changed_at
            WHERE is_shown = 0 AND pilot = excluded.pilot",
            params![flight, pilot, seed.to_string(), unix_seconds()],
        )?;
        let is_shown =
            connection
                .query_row("SELECT is_shown FROM shares WHERE flight = ?1", [flight], |row| row.get(0))?;

        if is_shown { Ok(()) } else { Err(Refused::Hidden) }
    }

    /// Whom a page says it was against, or none for a flight of the server's own.
    fn uploaded_against(&self, flight: FlightId) -> Result<Option<String>, RecordsError> {
        let question = "SELECT two_callsign FROM flights WHERE id = ?1 AND is_uploaded = 1";

        Ok(self.connection().query_row(question, [flight], |row| row.get(0)).optional()?)
    }

    /// Whoever hides it is the only one who can show it again.
    fn hide_flight(&self, flight: FlightId, pilot: PilotId) -> Result<(), Refused> {
        let connection = self.connection();

        if !has_flown(&connection, flight, pilot)? {
            return Err(Refused::Unknown);
        }

        connection.execute(
            "UPDATE shares SET is_shown = 0, pilot = ?2, changed_at = ?3 WHERE flight = ?1 AND is_shown = 1",
            params![flight, pilot, unix_seconds()],
        )?;

        Ok(())
    }

    /// For what should not be there. Nobody can show it again. False if it never was.
    pub async fn hide_for_good(&self, flight: FlightId) -> Result<bool, RecordsError> {
        let order = "UPDATE shares SET is_shown = 0, pilot = NULL WHERE flight = ?1";

        self.ask(move |connection| Ok(connection.execute(order, [flight])? > 0)).await
    }

    /// Whether another pilot has shown a flight from the same seed to everybody. Seeds are drawn, so
    /// this one is a copy of it.
    fn is_copy(&self, seed: u64, pilot: PilotId) -> Result<bool, RecordsError> {
        let question = "SELECT 1 FROM shares JOIN flights ON flights.id = flight
            WHERE seed = ?1 AND one IS NOT ?2 AND two IS NOT ?2";
        let connection = self.connection();
        let is_copy = connection.prepare_cached(question)?.exists(params![seed.to_string(), pilot])?;

        Ok(is_copy)
    }
}

pub fn has_flown(connection: &Connection, flight: FlightId, pilot: PilotId) -> rusqlite::Result<bool> {
    let question = "
        SELECT 1 FROM flights WHERE id = ?1 AND (one = ?2 OR two = ?2)
        UNION ALL SELECT 1 FROM fliers WHERE flight = ?1 AND pilot = ?2";

    connection.prepare_cached(question)?.exists([flight, pilot])
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::checks::fly;
    use crate::flights::{Flier, Flown};
    use crate::protocol::Mode;
    use crate::rating::Score;
    use crate::records::Pilot;
    use combat::fight::{Fight, Side};

    fn recording(seed: u64) -> Vec<u8> {
        let mut fight = Fight::new(Default::default(), seed).recorded();
        fight.be_ready(Side::One);
        fight.be_ready(Side::Two);

        for _ in 0..300 {
            fight.step();
        }

        fight.recording().unwrap()
    }

    fn keep(records: &Records, pilots: [Option<&Pilot>; 2], (opponent, seed): (&str, u64)) -> FlightId {
        let flown = Flown {
            mode: if pilots[1].is_some() { Mode::Friendly } else { Mode::Training },
            pilots: pilots.map(|pilot| pilot.map(|pilot| pilot.id)),
            callsigns: pilots.map(|pilot| pilot.map_or(opponent.into(), |pilot| pilot.callsign.clone())),
            fliers: Vec::new(),
            paints: Vec::new(),
            score: Score::Won,
            ending: None,
            seconds: 5,
            is_uploaded: pilots[1].is_none(),
        };

        records
            .keep_flight(&flown, &if pilots[1].is_some() { recording(7) } else { fly(opponent, seed) })
            .unwrap()
    }

    async fn listed(records: &Records) -> Vec<FlightId> {
        records.shown_flights().await.unwrap().iter().map(|shown| shown.flight.id).collect()
    }

    #[tokio::test]
    async fn a_flight_is_seen_by_all_only_while_it_is_shown() {
        let records = Records::in_memory();
        let (one, _) = records.enlist().await.unwrap();
        let (two, _) = records.enlist().await.unwrap();
        let (three, _) = records.enlist().await.unwrap();
        let id = keep(&records, [Some(&one), Some(&two)], ("", 7));
        let sees =
            async |pilot: Option<&Pilot>| records.may_see(id, pilot.map(|pilot| pilot.id)).await.unwrap();

        assert!(sees(Some(&one)).await && sees(Some(&two)).await);
        assert!(!sees(Some(&three)).await && !sees(None).await);
        assert!(matches!(records.show_flight(id, three.id, 0), Err(Refused::Unknown)));
        assert!(matches!(records.hide_flight(id, three.id), Err(Refused::Unknown)));
        assert!(matches!(records.show_flight(id + 1, one.id, 0), Err(Refused::Unknown)));

        records.show_flight(id, two.id, 0).unwrap();
        records.show_flight(id, one.id, 0).unwrap();
        assert!(sees(None).await && records.flights_of(one.id).await.unwrap()[0].is_shared);
        let shown = &records.shown_flights().await.unwrap()[0];
        assert_eq!((&shown.pilot, &shown.flight.opponent), (&two.callsign, &one.callsign));
        assert_eq!((shown.flight.side.as_str(), shown.flight.score.as_str()), ("two", "lost"));

        // Each of them has a say, and the last word is with who hid it
        records.hide_flight(id, one.id).unwrap();
        assert!(!sees(None).await && listed(&records).await.is_empty());
        assert!(matches!(records.show_flight(id, two.id, 0), Err(Refused::Hidden)));
        records.show_flight(id, one.id, 0).unwrap();
        assert_eq!(listed(&records).await, [id]);

        assert!(records.hide_for_good(id).await.unwrap());
        assert!(matches!(records.show_flight(id, one.id, 0), Err(Refused::Hidden)));
        assert!(!records.hide_for_good(id + 1).await.unwrap());
        fs::remove_dir_all(records.flights()).unwrap();
    }

    #[tokio::test]
    async fn one_of_many_shows_it_for_all_of_them() {
        let records = Records::in_memory();
        let (one, _) = records.enlist().await.unwrap();
        let flier = |pilot: Option<&Pilot>, callsign: &str| Flier {
            pilot: pilot.map(|pilot| pilot.id),
            callsign: callsign.into(),
            score: Score::Won,
            ending: None,
        };
        let flown = Flown {
            mode: Mode::Room,
            pilots: [None, None],
            callsigns: [String::new(), String::new()],
            fliers: vec![flier(None, "Ace 1"), flier(Some(&one), "Lynx"), flier(None, "Ace 2")],
            paints: Vec::new(),
            score: Score::Drawn,
            ending: None,
            seconds: 5,
            is_uploaded: false,
        };
        let id = records.keep_flight(&flown, &recording(7)).unwrap();
        records.show_flight(id, one.id, 0).unwrap();

        let shown = &records.shown_flights().await.unwrap()[0];
        assert_eq!((shown.flight.side.as_str(), shown.flight.opponent.as_str()), ("two", "2 others"));
        assert_eq!(shown.flight.players, ["Ace 1", "Lynx", "Ace 2"]);
        fs::remove_dir_all(records.flights()).unwrap();
    }

    #[tokio::test]
    async fn nobody_shows_what_another_has_flown() {
        let records = Records::in_memory();
        let (one, _) = records.enlist().await.unwrap();
        let (two, _) = records.enlist().await.unwrap();
        let id = keep(&records, [Some(&one), None], ("Rookie", 7));
        records.show_flight(id, one.id, 0).unwrap();
        records.hide_flight(id, one.id).unwrap();

        let copy = keep(&records, [Some(&two), None], ("Rookie", 7));
        assert!(matches!(records.show_flight(copy, two.id, 0), Err(Refused::NotTrue)));
        let own = keep(&records, [Some(&two), None], ("Rookie", 8));
        records.show_flight(own, two.id, 0).unwrap();
        fs::remove_dir_all(records.flights()).unwrap();
    }

    #[tokio::test]
    async fn nobody_shows_what_did_not_happen() {
        let records = Records::in_memory();
        let (one, _) = records.enlist().await.unwrap();
        let of_lesson = keep(&records, [Some(&one), None], ("Rookie", (1 << 41) + 5));
        assert!(matches!(records.show_flight(of_lesson, one.id, 0), Err(Refused::NotTrue)));

        // Flown against a weaker one, and called another
        let id = keep(&records, [Some(&one), None], ("Rookie", 7));
        records.connection().execute("UPDATE flights SET two_callsign = 'Ace' WHERE id = ?1", [id]).unwrap();
        assert!(matches!(records.show_flight(id, one.id, 0), Err(Refused::NotTrue)));
        fs::remove_dir_all(records.flights()).unwrap();
    }

    #[tokio::test]
    async fn nobody_has_the_gallery_to_themselves() {
        let records = Records::in_memory();
        let (one, _) = records.enlist().await.unwrap();
        let (two, _) = records.enlist().await.unwrap();
        let show = |pilot: &Pilot, seed| {
            let id = keep(&records, [Some(pilot), None], ("Bandit", seed));
            records.show_flight(id, pilot.id, 0).unwrap();

            id
        };
        let of_two = show(&two, 100);
        let ids: Vec<_> = (0..=u64::from(MOST_OF_ONE)).map(|seed| show(&one, seed)).collect();

        let listed = listed(&records).await;
        assert!(listed.iter().eq(ids[1..].iter().rev().chain([&of_two])), "{listed:?}");
        fs::remove_dir_all(records.flights()).unwrap();
    }
}
