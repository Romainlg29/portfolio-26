//! What anybody may ask without a socket: `/health` and, under `/v1`, who flies.
use crate::accounts;
use crate::attempts;
use crate::dailies;
use crate::flights::{FlightError, FlightId};
use crate::gallery;
use crate::lobby::{Lobby, Presence};
use crate::records::{PastFight, Pilot, PilotId, RecordsError};
use crate::school;
use crate::sentry;
use crate::session;
use crate::upload::{self, asker, upload};
use axum::body::Body;
use axum::extract::{DefaultBodyLimit, Path, Query, State};
use axum::http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode, header};
use axum::middleware;
use axum::response::{IntoResponse, Response};
use axum::routing::{any, get, post};
use axum::{Json, Router};
use futures_util::stream;
use serde::{Deserialize, Serialize};
use std::io;
use tokio::fs::File;
use tokio::io::AsyncReadExt;
use tower_http::cors::CorsLayer;
use tower_http::set_header::SetResponseHeaderLayer;

const MOST_ON_LEADERBOARD: u32 = 100;
const USUALLY_ON_LEADERBOARD: u32 = 20;
/// Bytes of a flight in memory at a time, for each that is fetched.
const CHUNK: usize = 64 * 1024;
/// For what is not for everybody, or can be taken back.
const NOT_STORED: [(HeaderName, &str); 1] = [(header::CACHE_CONTROL, "no-store")];

pub fn router(lobby: Lobby) -> Router {
    let cors = CorsLayer::new()
        .allow_origin(lobby.guard().origins())
        .allow_methods([Method::GET, Method::POST])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE])
        // For the cookie of whoever is signed in
        .allow_credentials(true);
    let answers = Router::new()
        .route("/status", get(status))
        .route("/leaderboard", get(leaderboard))
        .route("/pilots/{id}", get(pilot))
        .route("/pilots/{id}/flights", get(flights))
        .route("/flights/{id}", get(flight))
        .route("/gallery", get(gallery::gallery))
        .route("/daily/{day}", get(dailies::standings))
        .layer(SetResponseHeaderLayer::if_not_present(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=5"),
        ))
        .route("/flights", post(upload).layer(DefaultBodyLimit::max(upload::LARGEST)))
        .route("/flights/{id}/show", post(gallery::show))
        .route("/flights/{id}/hide", post(gallery::hide))
        .route("/daily/{day}", post(dailies::fly).layer(DefaultBodyLimit::max(upload::LARGEST)))
        .route("/attempts", post(attempts::begin))
        .route("/school", get(school::reached))
        .route("/school/{lesson}", post(school::fly).layer(DefaultBodyLimit::max(upload::LARGEST)))
        .nest("/account", accounts::router())
        .layer(cors);

    Router::new()
        .route("/health", get(|| async { "airborne" }))
        .nest("/v1", answers.route("/play", any(session::connect)))
        .layer(SetResponseHeaderLayer::overriding(
            header::X_CONTENT_TYPE_OPTIONS,
            HeaderValue::from_static("nosniff"),
        ))
        .layer(middleware::from_fn_with_state(
            (lobby.sentry().clone(), lobby.guard().clone()),
            sentry::look_on,
        ))
        .with_state(lobby)
}

impl IntoResponse for RecordsError {
    fn into_response(self) -> Response {
        tracing::error!(error = %self);

        StatusCode::SERVICE_UNAVAILABLE.into_response()
    }
}

impl IntoResponse for FlightError {
    fn into_response(self) -> Response {
        tracing::error!(error = %self);

        match self {
            Self::Full => StatusCode::INSUFFICIENT_STORAGE.into_response(),
            Self::Records(_) | Self::Disk(_) => StatusCode::SERVICE_UNAVAILABLE.into_response(),
        }
    }
}

async fn status(State(lobby): State<Lobby>) -> Json<Presence> {
    Json(lobby.presence())
}

#[derive(Deserialize)]
struct Page {
    limit: Option<u32>,
}

async fn leaderboard(
    State(lobby): State<Lobby>,
    Query(page): Query<Page>,
) -> Result<Json<Vec<Pilot>>, RecordsError> {
    let most = page.limit.unwrap_or(USUALLY_ON_LEADERBOARD).min(MOST_ON_LEADERBOARD);

    Ok(Json(lobby.records().leaderboard(most).await?))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Profile {
    #[serde(flatten)]
    pilot: Pilot,
    recent_fights: Vec<PastFight>,
}

async fn pilot(State(lobby): State<Lobby>, Path(id): Path<PilotId>) -> Result<Response, RecordsError> {
    let Some(pilot) = lobby.records().find(id).await? else {
        return Ok(StatusCode::NOT_FOUND.into_response());
    };
    let recent_fights = lobby.records().recent_fights(id).await?;

    Ok(Json(Profile { pilot, recent_fights }).into_response())
}

/// Only a pilot themselves are told. For all others there is the gallery.
async fn flights(
    State(lobby): State<Lobby>,
    Path(id): Path<PilotId>,
    headers: HeaderMap,
) -> Result<Response, Response> {
    let asker = asker(&lobby, &headers).await?;
    let flights = match asker.filter(|pilot| pilot.id == id) {
        Some(_) => lobby.records().flights_of(id).await.map_err(IntoResponse::into_response)?,
        None => Vec::new(),
    };

    Ok((NOT_STORED, Json(flights)).into_response())
}

/// One that is not for whoever asks is as good as none.
async fn flight(
    State(lobby): State<Lobby>,
    Path(id): Path<FlightId>,
    headers: HeaderMap,
) -> Result<Response, Response> {
    let asker = asker(&lobby, &headers).await?;
    let records = lobby.records();
    let may_see =
        records.may_see(id, asker.map(|pilot| pilot.id)).await.map_err(IntoResponse::into_response)?;
    let file =
        if may_see { records.open_flight(id).await.map_err(IntoResponse::into_response)? } else { None };
    let Some((file, bytes)) = file else {
        return Err((StatusCode::NOT_FOUND, NOT_STORED).into_response());
    };
    let headers = [
        (header::CONTENT_TYPE, HeaderValue::from_static("application/octet-stream")),
        (header::CONTENT_LENGTH, bytes.into()),
    ];

    Ok((NOT_STORED, headers, bit_by_bit(file)).into_response())
}

/// Many who fetch slowly would otherwise fill the memory with whole files.
fn bit_by_bit(file: File) -> Body {
    Body::from_stream(stream::try_unfold(file, async |mut file| {
        let mut chunk = Vec::with_capacity(CHUNK);
        let read = file.read_buf(&mut chunk).await?;

        Ok::<_, io::Error>((read > 0).then_some((chunk, file)))
    }))
}
