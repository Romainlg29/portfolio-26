//! Takes in a training flight that a page has flown by itself, against its own bot.
//! Nothing it says is believed further than its own list of flights: it rates nobody.
use crate::accounts::session_of;
use crate::flights::{FlightError, FlightId, Flown};
use crate::lobby::Lobby;
use crate::look::{Look, Paint, Rank};
use crate::protocol::Mode;
use crate::rating::Score;
use crate::records::{Pilot, Records, RecordsError};
use crate::school::read_rank;
use crate::session::LONGEST_TOKEN;
use axum::Json;
use axum::body::Bytes;
use axum::extract::{FromRequest, Query, Request, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use combat::fight::STEPS_PER_SECOND;
use combat::recording::{Header, Recording};
use serde::{Deserialize, Serialize};
use std::time::Duration;
use tokio::sync::Semaphore;
use tokio::time::timeout;

pub const LARGEST: usize = 6 * 1024 * 1024;
const LONGEST_CALLSIGN: usize = 24;
/// How long a page may take to send one in, its wait for a place included.
const PATIENCE: Duration = Duration::from_secs(60);
/// A recording ends after 20 minutes of flight, so no honest one is longer than this.
const MOST_SECONDS: u32 = 30 * 60;
/// Together they hold no more than 48 MB.
static RECEIVING: Semaphore = Semaphore::const_new(8);
/// Read back, a recording takes up many times its bytes.
pub static READING: Semaphore = Semaphore::const_new(1);

#[derive(Deserialize)]
pub struct Against {
    #[serde(default)]
    opponent: String,
    /// The pilot's and the bot's, with a comma between them
    #[serde(default)]
    paints: String,
}

#[derive(Serialize)]
struct Kept {
    id: FlightId,
}

pub async fn upload(
    State(lobby): State<Lobby>,
    Query(against): Query<Against>,
    request: Request,
) -> Result<Response, Response> {
    let opponent = read_callsign(&against.opponent);
    let paints = read_paints(&against.paints);
    let keep = move |records: &Records, pilot: Pilot, bytes: &[u8]| -> Result<_, FlightError> {
        let Some(header) = read_header(bytes) else { return Ok(None) };

        let rank = read_rank(&records.connection(), pilot.id).map_err(RecordsError::from)?;
        let paints = earned(&paints, rank);

        records.keep_flight(&flown(pilot, opponent, paints, &header), bytes).map(Some)
    };
    let kept = take_in(&lobby, request, keep);

    match kept.await? {
        Ok(Some(id)) => Ok((StatusCode::CREATED, Json(Kept { id })).into_response()),
        Ok(None) => Err(StatusCode::BAD_REQUEST.into_response()),
        Err(error) => Err(error.into_response()),
    }
}

/// Receives what a pilot sends in, and hands it to `read` on a thread that may take its
/// time. One is read after the other.
pub async fn take_in<T: Send + 'static>(
    lobby: &Lobby,
    request: Request,
    read: impl FnOnce(&Records, Pilot, &[u8]) -> T + Send + 'static,
) -> Result<T, Response> {
    lobby.guard().admit_upload(request.headers()).map_err(IntoResponse::into_response)?;
    let pilot = recognize(lobby, request.headers()).await?;

    let receive = async {
        let place = RECEIVING.acquire().await;
        let bytes = Bytes::from_request(request, &()).await.map_err(IntoResponse::into_response)?;

        Ok::<_, Response>((place, bytes))
    };
    let (place, bytes) =
        timeout(PATIENCE, receive).await.map_err(|_| StatusCode::REQUEST_TIMEOUT.into_response())??;

    let turn = READING.acquire().await;
    let records = lobby.records().clone();
    let answer = tokio::task::spawn_blocking(move || {
        // Until it is done, also when the page has hung up meanwhile
        let _held = (place, turn);

        read(&records, pilot, &bytes)
    })
    .await;

    answer.map_err(|error| {
        tracing::error!(%error, "could not read a flight that was sent in");

        StatusCode::BAD_REQUEST.into_response()
    })
}

/// Who asks, by the session of their account or else by the token of their browser.
pub async fn recognize(lobby: &Lobby, headers: &HeaderMap) -> Result<Pilot, Response> {
    let records = lobby.records();
    let unknown = || StatusCode::UNAUTHORIZED.into_response();

    // The cookie comes along from the pages of this site only, which have to say so
    if lobby.accounts().is_some()
        && lobby.guard().is_from_page(headers)
        && let Some(session) = session_of(records, headers).await.map_err(IntoResponse::into_response)?
    {
        return records.find(session.pilot).await.map_err(IntoResponse::into_response)?.ok_or_else(unknown);
    }

    let token = headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok()?.strip_prefix("Bearer "))
        .filter(|token| token.len() <= LONGEST_TOKEN)
        .ok_or_else(unknown)?;

    records.recognize(token).await.map_err(IntoResponse::into_response)?.ok_or_else(unknown)
}

/// The same for what others may ask as well. None for whoever does not say who they are.
pub async fn asker(lobby: &Lobby, headers: &HeaderMap) -> Result<Option<Pilot>, Response> {
    match recognize(lobby, headers).await {
        Ok(pilot) => Ok(Some(pilot)),
        Err(refused) if refused.status() == StatusCode::UNAUTHORIZED => Ok(None),
        Err(refused) => Err(refused),
    }
}

fn flown(pilot: Pilot, opponent: String, paints: Vec<Paint>, header: &Header) -> Flown {
    Flown {
        mode: Mode::Training,
        pilots: [Some(pilot.id), None],
        callsigns: [pilot.callsign, opponent],
        fliers: Vec::new(),
        paints,
        score: Score::of_first(header.winner),
        ending: header.ending,
        seconds: header.steps / STEPS_PER_SECOND,
        is_uploaded: true,
    }
}

/// Whoever flies it again goes by the steps in the header, so those have to be the ones
/// that its frames show.
fn read_header(bytes: &[u8]) -> Option<Header> {
    let recording = Recording::read(bytes)?;

    // A page alone flies against one bot at most
    if !recording.header.teams.is_empty() {
        return None;
    }

    let last = recording.step_of(recording.frames().checked_sub(1)?)?;
    let steps = recording.header.steps;
    let is_likely = steps <= MOST_SECONDS * STEPS_PER_SECOND && steps.abs_diff(last) < STEPS_PER_SECOND;

    is_likely.then_some(recording.header)
}

/// The bot's, as its page calls it.
fn read_callsign(text: &str) -> String {
    let plain: String = text.chars().filter(|letter| !letter.is_control()).collect();
    let short: String = plain.trim().chars().take(LONGEST_CALLSIGN).collect();

    match short.trim_end() {
        "" => "Simulator".into(),
        callsign => callsign.into(),
    }
}

/// Of both jets, or of none: a page from before it says nothing.
fn read_paints(text: &str) -> Vec<Paint> {
    let paints: Option<Vec<_>> = text.split(',').take(3).map(Paint::read).collect();

    paints.filter(|paints| paints.len() == 2).unwrap_or_default()
}

/// The pilot's as far as they have earned it, and the bot's, of which only the enemy's is not plain.
fn earned(paints: &[Paint], rank: Rank) -> Vec<Paint> {
    match *paints {
        [own, Paint::Aggressor] => vec![Look::earned(own, rank).paint, Paint::Aggressor],
        [own, _] => vec![Look::earned(own, rank).paint, Paint::Grey],
        _ => Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn makes_a_callsign_of_anything() {
        assert_eq!(read_callsign("  Simulator,\n Ace\u{0} "), "Simulator, Ace");
        assert_eq!(read_callsign(&"é".repeat(100)), "é".repeat(LONGEST_CALLSIGN));
        assert_eq!(read_callsign(" \t"), "Simulator");
    }

    #[test]
    fn reads_the_paints_of_both_or_of_none() {
        assert_eq!(read_paints("gold,aggressor"), [Paint::Gold, Paint::Aggressor]);
        assert_eq!(earned(&[Paint::Gold, Paint::Aggressor], Rank::Ace), [Paint::Grey, Paint::Aggressor]);
        assert_eq!(earned(&[Paint::Ocean, Paint::Gold], Rank::Ace), [Paint::Ocean, Paint::Grey]);

        for odd in ["", "gold", "gold,invisible", "gold,grey,grey", "gold,grey,grey,grey"] {
            assert!(read_paints(odd).is_empty(), "{odd}");
        }
    }
}
