//! What anybody may ask without a socket: `/health` and, under `/v1`, who flies.
use crate::lobby::{Lobby, Presence};
use crate::records::{PastFight, Pilot, PilotId, RecordsError};
use crate::session;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderValue, Method, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{any, get};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use tower_http::cors::CorsLayer;
use tower_http::set_header::SetResponseHeaderLayer;

const MOST_ON_LEADERBOARD: u32 = 100;
const USUALLY_ON_LEADERBOARD: u32 = 20;

pub fn router(lobby: Lobby) -> Router {
    let cors = CorsLayer::new().allow_origin(lobby.guard().origins()).allow_methods([Method::GET]);
    let answers = Router::new()
        .route("/status", get(status))
        .route("/leaderboard", get(leaderboard))
        .route("/pilots/{id}", get(pilot))
        .layer(cors)
        .layer(SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=5"),
        ));

    Router::new()
        .route("/health", get(|| async { "airborne" }))
        .nest("/v1", answers.route("/play", any(session::connect)))
        .layer(SetResponseHeaderLayer::overriding(
            header::X_CONTENT_TYPE_OPTIONS,
            HeaderValue::from_static("nosniff"),
        ))
        .with_state(lobby)
}

impl IntoResponse for RecordsError {
    fn into_response(self) -> Response {
        tracing::error!(error = %self);

        StatusCode::SERVICE_UNAVAILABLE.into_response()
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
