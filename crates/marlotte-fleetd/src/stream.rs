//! `GET /v1/events`: a WebSocket that replays every event after the client's cursor, in order,
//! then sends live ones, with nothing sent twice or skipped.
//!
//! The handoff: subscribe first, so the listener buffers every event after `head` in a bounded
//! channel; page the log from the cursor up to `head`; then drain the channel, skipping what the
//! replay already sent. If the channel fills, the stream closes with a reason and the client
//! resumes from its last cursor, so a slow client costs bounded memory.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use axum::extract::ws::rejection::WebSocketUpgradeRejection;
use axum::extract::ws::{CloseFrame, Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::response::Response;
use axum::Extension;
use marlotte_fleet::api::{
    Caller, ControlMessage, Cursor, ErrorCode, Event, EventsPage, FleetError, Permission,
};
use marlotte_fleet::{Fleet, SubscriptionId};
use serde::Deserialize;
use serde::Serialize;
use tokio::sync::mpsc;

use crate::log::log;
use crate::routes::{refuse, AppState};

/// Live events one subscriber may have waiting before its stream is closed.
pub(crate) const BUFFERED_EVENTS: usize = 256;

/// WebSocket close codes: the server is going away, or the client should try again later.
const GOING_AWAY: u16 = 1001;
const TRY_AGAIN_LATER: u16 = 1013;

#[derive(Deserialize)]
pub(crate) struct EventsQuery {
    cursor: Option<String>,
    voyage: Option<String>,
}

/// Removes the listener when the stream ends, however it ends.
struct Subscribed {
    fleet: Arc<Fleet>,
    id: SubscriptionId,
}

impl Drop for Subscribed {
    fn drop(&mut self) {
        self.fleet.unsubscribe(self.id);
    }
}

/// What the stream task starts with.
struct Start {
    subscribed: Subscribed,
    head: Cursor,
    first: EventsPage,
    live: mpsc::Receiver<Event>,
    overflowed: Arc<AtomicBool>,
}

pub(crate) async fn events(
    State(state): State<AppState>,
    Extension(caller): Extension<Caller>,
    Query(query): Query<EventsQuery>,
    upgrade: Result<WebSocketUpgrade, WebSocketUpgradeRejection>,
) -> Response {
    if query.voyage.is_some() {
        return refuse(
            StatusCode::BAD_REQUEST,
            FleetError::bad_input(
                "voyage",
                "Fleet cannot stream one Voyage yet; leave out ?voyage= to follow all of Fleet.",
            ),
        );
    }
    if !caller.grants.allows(Permission::EventsRead) {
        return refuse(StatusCode::FORBIDDEN, FleetError::forbidden("The event stream", Permission::EventsRead.as_str()));
    }
    let upgrade = match upgrade {
        Ok(upgrade) => upgrade,
        Err(rejection) => {
            return refuse(
                rejection.status(),
                FleetError::new(
                    ErrorCode::BadInput,
                    format!("/v1/events is a WebSocket: {}.", rejection.body_text()),
                ),
            );
        }
    };
    let cursor = match query.cursor.as_deref().map(|text| Cursor::parse(text).ok_or(text)) {
        None => None,
        Some(Ok(cursor)) => Some(cursor),
        Some(Err(text)) => {
            return refuse(
                StatusCode::BAD_REQUEST,
                FleetError::bad_input("cursor", format!("`{text}` is not a Fleet cursor; send back one Fleet gave you.")),
            );
        }
    };

    // Subscribe, then read the first page, before upgrading, so a cursor Fleet never issued is
    // a plain 400.
    let fleet = state.fleet.clone();
    let started = tokio::task::spawn_blocking(move || {
        let (sender, live) = mpsc::channel(BUFFERED_EVENTS);
        let overflowed = Arc::new(AtomicBool::new(false));
        let full = overflowed.clone();
        // Runs under Fleet's store lock: it only hands the event over, never waits.
        let subscription = fleet.subscribe(move |event| {
            if sender.try_send(event.clone()).is_err() {
                full.store(true, Ordering::Relaxed);
            }
        })?;
        let subscribed = Subscribed {
            fleet: fleet.clone(),
            id: subscription.id,
        };
        let first = fleet.read_events(cursor, None)?;
        Ok::<_, FleetError>(Start {
            subscribed,
            head: subscription.head,
            first,
            live,
            overflowed,
        })
    })
    .await;
    let start = match started {
        Ok(Ok(start)) => start,
        Ok(Err(error)) if error.code == ErrorCode::BadInput => return refuse(StatusCode::BAD_REQUEST, error),
        Ok(Err(error)) => {
            log(format!("An event stream did not start: {error}"));
            return refuse(StatusCode::INTERNAL_SERVER_ERROR, error);
        }
        Err(_) => {
            return refuse(
                StatusCode::INTERNAL_SERVER_ERROR,
                FleetError::internal("Fleet failed while opening the stream."),
            );
        }
    };
    let stopping = state.stopping;
    upgrade.on_upgrade(move |socket| stream(socket, start, stopping))
}

async fn stream(mut socket: WebSocket, start: Start, mut stopping: tokio::sync::watch::Receiver<bool>) {
    let Start {
        subscribed,
        head,
        first,
        mut live,
        overflowed,
    } = start;
    let fleet = subscribed.fleet.clone();
    // The newest event sent; anything at or before it is not sent again.
    let mut sent = Cursor::START;

    let mut page = first;
    loop {
        if send_page(&mut socket, &page, &mut sent).await.is_err() {
            return;
        }
        if page.events.is_empty() || page.next_cursor >= head {
            break;
        }
        let fleet = fleet.clone();
        let after = page.next_cursor;
        page = match tokio::task::spawn_blocking(move || fleet.read_events(Some(after), None)).await {
            Ok(Ok(page)) => page,
            Ok(Err(error)) => {
                log(format!("An event stream's replay failed: {error}"));
                return;
            }
            Err(_) => return,
        };
    }

    loop {
        tokio::select! {
            _ = stopping.changed() => {
                close(&mut socket, GOING_AWAY, "Fleet is stopping; resume from your last cursor.").await;
                return;
            }
            message = socket.recv() => match message {
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => return,
                Some(Ok(_)) => {}
            },
            event = live.recv() => {
                let Some(event) = event else { return };
                if overflowed.load(Ordering::Relaxed) {
                    close(&mut socket, TRY_AGAIN_LATER, "This stream fell behind; resume from your last cursor.").await;
                    return;
                }
                if event.cursor <= sent {
                    continue;
                }
                sent = event.cursor;
                if send(&mut socket, &event).await.is_err() {
                    return;
                }
            }
        }
    }
}

/// Sends a page's gap, if it has one, then its events.
async fn send_page(socket: &mut WebSocket, page: &EventsPage, sent: &mut Cursor) -> Result<(), axum::Error> {
    if let Some(gap) = &page.gap {
        send(socket, &ControlMessage::Gap(gap.clone())).await?;
    }
    for event in &page.events {
        if event.cursor > *sent {
            send(socket, event).await?;
            *sent = event.cursor;
        }
    }
    Ok(())
}

async fn send(socket: &mut WebSocket, message: &impl Serialize) -> Result<(), axum::Error> {
    let text = serde_json::to_string(message).map_err(axum::Error::new)?;
    socket.send(Message::Text(text.into())).await
}

async fn close(socket: &mut WebSocket, code: u16, reason: &str) {
    let frame = CloseFrame {
        code,
        reason: reason.into(),
    };
    let _ = socket.send(Message::Close(Some(frame))).await;
}
