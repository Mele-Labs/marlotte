//! The routes every listener serves. Each reads the [`Caller`] its listener resolved from the
//! request's extensions and hands it to the Engine unchanged.
//!
//! A request refused before `dispatch` gets the same error shape as a reply, with no receipt
//! since nothing ran: `{"ok": false, "error": {"code", "message", …}}`, under an HTTP status
//! other than 200.

use std::sync::Arc;

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::{DefaultBodyLimit, State};
use axum::http::{Method, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Extension, Json, Router};
use marlotte_engine::api::{Call, Caller, ErrorCode, EngineError};
use marlotte_engine::Engine;
use serde_json::json;
use tokio::sync::watch;

use crate::stream;

/// The largest call body: a 25 MB attachment after base64, with room for the rest of the call.
pub(crate) const BODY_LIMIT: usize = 40 * 1024 * 1024;

#[derive(Clone)]
pub(crate) struct AppState {
    pub engine: Arc<Engine>,
    /// Turns true when the Engine is stopping, so open event streams close.
    pub stopping: watch::Receiver<bool>,
}

pub(crate) fn router(state: AppState) -> Router {
    Router::new()
        .route("/v1/call", post(call))
        .route("/v1/events", get(stream::events))
        .route("/v1/health", get(health))
        .fallback(no_route)
        .method_not_allowed_fallback(no_route)
        .layer(DefaultBodyLimit::max(BODY_LIMIT))
        .with_state(state)
}

/// `POST /v1/call`: HTTP 200 with the Engine's reply, whatever it says; 400 only for a body that is
/// not a call.
async fn call(
    State(state): State<AppState>,
    Extension(caller): Extension<Caller>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let body = match body {
        Ok(body) => body,
        Err(rejection) if rejection.status() == StatusCode::PAYLOAD_TOO_LARGE => {
            return refuse(
                StatusCode::PAYLOAD_TOO_LARGE,
                EngineError::too_large(format!("A call can be at most {} MB.", BODY_LIMIT / (1024 * 1024))),
            );
        }
        Err(rejection) => {
            return refuse(
                rejection.status(),
                EngineError::new(ErrorCode::BadInput, format!("The body could not be read: {}.", rejection.body_text())),
            );
        }
    };
    let engine = state.engine;
    // A call can be 40 MB: read it off the runtime's thread, as `dispatch` runs.
    let ran = tokio::task::spawn_blocking(move || {
        let call: Call = serde_json::from_slice(&body).map_err(|e| format!("The body is not an Engine call: {e}."))?;
        Ok::<_, String>(engine.dispatch(call, &caller))
    })
    .await;
    match ran {
        Ok(Ok(reply)) => Json(reply).into_response(),
        Ok(Err(message)) => refuse(StatusCode::BAD_REQUEST, EngineError::new(ErrorCode::BadInput, message)),
        Err(_) => refuse(
            StatusCode::INTERNAL_SERVER_ERROR,
            EngineError::internal("The Engine failed while running the call; fleet.log has more."),
        ),
    }
}

/// A request Engine refused before `dispatch`: `status`, and `error` in a reply's shape.
pub(crate) fn refuse(status: StatusCode, error: EngineError) -> Response {
    (status, Json(json!({ "ok": false, "error": error }))).into_response()
}

async fn no_route(method: Method, uri: Uri) -> Response {
    refuse(
        StatusCode::NOT_FOUND,
        EngineError::new(
            ErrorCode::BadInput,
            format!("The Engine has no route {method} {}; it serves POST /v1/call, GET /v1/events and GET /v1/health.", uri.path()),
        ),
    )
}

/// `GET /v1/health`: Engine is up and answering.
async fn health() -> Json<serde_json::Value> {
    Json(json!({ "ok": true }))
}

/// A-005 host-owned, authenticated, one-request socket pair only. This
/// deliberately has no binding path, discovery, upgrade or v1 fallback.
/// Strict HTTP/1.1 subset: canonical headers and write EOF on every request.
pub fn serve_qualified_once(
    port: &marlotte_engine::qualified::Port<'_>,
    mut peer: std::os::unix::net::UnixStream,
) -> marlotte_engine::api::qualified::Check<()> {
    use marlotte_engine::api::qualified::{Failure::*, *};
    use std::io::{Read, Write};
    let timeout = Some(std::time::Duration::from_secs(3));
    peer.set_read_timeout(timeout).map_err(|_| Interrupted)?;
    peer.set_write_timeout(timeout).map_err(|_| Interrupted)?;
    let mut bytes = Vec::new();
    (&mut peer)
        .take(8193)
        .read_to_end(&mut bytes)
        .map_err(|_| Interrupted)?;
    let mut reply = |status: &str, body: &[u8]| {
        write!(
            peer,
            "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            body.len()
        )
        .and_then(|_| peer.write_all(body))
        .map_err(|_| Interrupted)
    };
    if bytes == b"GET /q2/profile HTTP/1.1\r\nHost: localhost\r\n\r\n" {
        return reply("200 OK", b"Q2");
    }
    let body = bytes
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .and_then(|i| {
            let (header, body) = bytes.split_at(i + 4);
            let expected = format!(
                "POST /q2/call HTTP/1.1\r\nHost: localhost\r\nContent-Length: {}\r\n\r\n",
                body.len()
            );
            (header == expected.as_bytes() && bytes.len() <= 8192).then_some(body)
        })
        .unwrap_or_default();
    port.dispatch(body, |outcome| match outcome {
        Ok(a) => reply("200 OK", &encode(&a)?),
        Err(Denied) => reply("403 Forbidden", br#"{"error":"Denied"}"#),
        Err(error) => reply("409 Conflict", &encode(&ErrorBody { error })?),
    })
}
