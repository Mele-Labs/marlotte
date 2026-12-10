//! The routes every listener serves. Each reads the [`Caller`] its listener resolved from the
//! request's extensions and hands it to Fleet unchanged.

use std::sync::Arc;

use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Extension, Json, Router};
use marlotte_fleet::api::{Call, Caller};
use marlotte_fleet::Fleet;
use serde_json::json;
use tokio::sync::watch;

use crate::stream;

/// The largest call body: a 25 MB attachment after base64, with room for the rest of the call.
pub(crate) const BODY_LIMIT: usize = 40 * 1024 * 1024;

#[derive(Clone)]
pub(crate) struct AppState {
    pub fleet: Arc<Fleet>,
    /// Turns true when Fleet is stopping, so open event streams close.
    pub stopping: watch::Receiver<bool>,
}

pub(crate) fn router(state: AppState) -> Router {
    Router::new()
        .route("/v1/call", post(call))
        .route("/v1/events", get(stream::events))
        .route("/v1/health", get(health))
        .layer(DefaultBodyLimit::max(BODY_LIMIT))
        .with_state(state)
}

/// `POST /v1/call`: HTTP 200 with Fleet's reply, whatever it says; 400 only for a body that is
/// not a call.
async fn call(State(state): State<AppState>, Extension(caller): Extension<Caller>, body: Bytes) -> Response {
    let fleet = state.fleet;
    // A call can be 40 MB: read it off the runtime's thread, as `dispatch` runs.
    let ran = tokio::task::spawn_blocking(move || {
        let call: Call = serde_json::from_slice(&body).map_err(|e| format!("The body is not a Fleet call: {e}."))?;
        Ok::<_, String>(fleet.dispatch(call, &caller))
    })
    .await;
    match ran {
        Ok(Ok(reply)) => Json(reply).into_response(),
        Ok(Err(message)) => (StatusCode::BAD_REQUEST, message).into_response(),
        Err(_) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            "Fleet failed while running the call; fleet.log has more.",
        )
            .into_response(),
    }
}

/// `GET /v1/health`: Fleet is up and answering.
async fn health() -> Json<serde_json::Value> {
    Json(json!({ "ok": true }))
}
