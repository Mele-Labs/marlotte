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
use marlotte_engine::api::{
    Caller, ControlMessage, Cursor, ErrorCode, Event, EventsPage, EngineError, Permission,
};
use marlotte_engine::{Engine, SubscriptionId};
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
/// The binding this stream was opened with ended: replaced or released (crew-messaging plan §3.13.2).
#[cfg(crew_messaging)]
const POLICY_VIOLATION: u16 = 1008;

#[cfg(crew_messaging)]
use marlotte_engine::registry::Audience;

/// Outside the crew build every reader sees every event, and no stream ends with a binding.
#[cfg(not(crew_messaging))]
struct Audience;

#[cfg(not(crew_messaging))]
impl Audience {
    fn sees(&self, _event: &Event) -> bool {
        true
    }

    fn redacted(&self, _event: &Event) -> Option<Event> {
        None
    }
}

/// Counts this stream as its binding listening while it is open (crew-messaging plan §3.13.4).
#[cfg(crew_messaging)]
struct Listening {
    engine: Arc<Engine>,
    binding: String,
}

#[cfg(crew_messaging)]
impl Drop for Listening {
    fn drop(&mut self) {
        let (engine, binding) = (self.engine.clone(), std::mem::take(&mut self.binding));
        let close = move || {
            if let Err(error) = engine.listening(&binding, false) {
                log(format!("A stream's close was not recorded: {error}"));
            }
        };
        match tokio::runtime::Handle::try_current() {
            Ok(runtime) => drop(runtime.spawn_blocking(close)),
            Err(_) => close(),
        }
    }
}

#[derive(Deserialize)]
pub(crate) struct EventsQuery {
    cursor: Option<String>,
    voyage: Option<String>,
}

/// Removes the listener when the stream ends, however it ends.
struct Subscribed {
    engine: Arc<Engine>,
    id: SubscriptionId,
}

impl Drop for Subscribed {
    fn drop(&mut self) {
        self.engine.unsubscribe(self.id);
    }
}

/// What the stream task starts with.
struct Start {
    subscribed: Subscribed,
    head: Cursor,
    first: EventsPage,
    live: mpsc::Receiver<Event>,
    overflowed: Arc<AtomicBool>,
    audience: Audience,
    #[cfg(crew_messaging)]
    _listening: Option<Listening>,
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
            EngineError::bad_input(
                "voyage",
                "The Engine cannot stream one Voyage yet; leave out ?voyage= to follow all of the Engine.",
            ),
        );
    }
    // A presented credential is checked first. A live binding follows only what it may see (plan §3.14.5).
    #[cfg(crew_messaging)]
    let presented = caller.clone();
    #[cfg(crew_messaging)]
    let caller = match state.engine.authenticate(&caller) {
        Ok(caller) => caller,
        Err(error) => return refuse(StatusCode::FORBIDDEN, error),
    };
    if !caller.grants.allows(Permission::EventsRead) {
        return refuse(StatusCode::FORBIDDEN, EngineError::forbidden("The event stream", Permission::EventsRead.as_str()));
    }
    let upgrade = match upgrade {
        Ok(upgrade) => upgrade,
        Err(rejection) => {
            return refuse(
                rejection.status(),
                EngineError::new(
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
                EngineError::bad_input("cursor", format!("{text} is not an Engine cursor; send back one the Engine gave you.")),
            );
        }
    };

    // Subscribe, then read the first page, before upgrading, so a cursor Engine never issued is
    // a plain 400.
    let engine = state.engine.clone();
    let started = tokio::task::spawn_blocking(move || {
        let (sender, live) = mpsc::channel(BUFFERED_EVENTS);
        let overflowed = Arc::new(AtomicBool::new(false));
        let full = overflowed.clone();
        // Runs under Engine's store lock: it only hands the event over, never waits.
        let subscription = engine.subscribe(move |event| {
            if sender.try_send(event.clone()).is_err() {
                full.store(true, Ordering::Relaxed);
            }
        })?;
        let subscribed = Subscribed {
            engine: engine.clone(),
            id: subscription.id,
        };
        // Checked again once subscribed: a replacement that committed since the first check is refused here, and
        // one after it reaches the listener and closes the stream.
        #[cfg(crew_messaging)]
        let audience = engine.audience(&engine.authenticate(&presented)?)?;
        #[cfg(not(crew_messaging))]
        let audience = Audience;
        #[cfg(all(test, crew_messaging, not(crew_rehearsal)))]
        tests::before_first_page();
        let first = engine.read_events(cursor, None)?;
        #[cfg(crew_messaging)]
        let _listening = match audience.binding() {
            Some(binding) => {
                engine.listening(binding, true)?;
                Some(Listening { engine: engine.clone(), binding: binding.to_owned() })
            }
            None => None,
        };
        Ok::<_, EngineError>(Start {
            subscribed,
            head: subscription.head,
            first,
            live,
            overflowed,
            audience,
            #[cfg(crew_messaging)]
            _listening,
        })
    })
    .await;
    let start = match started {
        Ok(Ok(start)) => start,
        Ok(Err(error)) if error.code == ErrorCode::BadInput => return refuse(StatusCode::BAD_REQUEST, error),
        Ok(Err(error)) if error.code == ErrorCode::Forbidden => return refuse(StatusCode::FORBIDDEN, error),
        Ok(Err(error)) => {
            log(format!("An event stream did not start: {error}"));
            return refuse(StatusCode::INTERNAL_SERVER_ERROR, error);
        }
        Err(_) => {
            return refuse(
                StatusCode::INTERNAL_SERVER_ERROR,
                EngineError::internal("The Engine failed while opening the stream."),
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
        audience,
        #[cfg(crew_messaging)]
        _listening,
    } = start;
    let engine = subscribed.engine.clone();
    // The newest event sent; anything at or before it is not sent again.
    let mut sent = Cursor::START;

    let mut page = first;
    loop {
        if send_page(&mut socket, &page, &audience, &mut sent).await.is_err() {
            return;
        }
        if page.events.is_empty() || page.next_cursor >= head {
            break;
        }
        let engine = engine.clone();
        let after = page.next_cursor;
        page = match tokio::task::spawn_blocking(move || engine.read_events(Some(after), None)).await {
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
                close(&mut socket, GOING_AWAY, "The Engine is stopping; resume from your last cursor.").await;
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
                #[cfg(crew_messaging)]
                if audience.ended_by(&event) {
                    close(&mut socket, POLICY_VIOLATION, "binding_ended").await;
                    return;
                }
                sent = event.cursor;
                if !audience.sees(&event) {
                    continue;
                }
                if send(&mut socket, audience.redacted(&event).as_ref().unwrap_or(&event)).await.is_err() {
                    return;
                }
            }
        }
    }
}

/// Sends a page's gap, if it has one, then its events.
async fn send_page(socket: &mut WebSocket, page: &EventsPage, audience: &Audience, sent: &mut Cursor) -> Result<(), axum::Error> {
    if let Some(gap) = &page.gap {
        send(socket, &ControlMessage::Gap(gap.clone())).await?;
    }
    for event in &page.events {
        if event.cursor > *sent {
            // A replacement that committed after the stream's re-check is in the catch-up pages, and the live loop
            // skips what a page sent, so it is checked here too (R16).
            #[cfg(crew_messaging)]
            if audience.ended_by(event) {
                close(socket, POLICY_VIOLATION, "binding_ended").await;
                return Err(axum::Error::new(std::io::Error::other("binding_ended")));
            }
            if audience.sees(event) {
                send(socket, audience.redacted(event).as_ref().unwrap_or(event)).await?;
            }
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

#[cfg(all(test, crew_messaging, not(crew_rehearsal)))]
mod tests {
    use std::path::PathBuf;
    use std::sync::mpsc as std_mpsc;
    use std::sync::{Arc, Mutex};
    use std::time::Duration;

    use marlotte_engine::api::Call;
    use marlotte_engine::Engine;
    use marlotte_engine_client::{ClientError, EngineClient, StreamItem};
    use serde_json::{json, Value};
    use tokio::sync::oneshot;

    use crate::{Instance, Server};

    /// The seam: a stream opening calls this after its re-check and before it reads its first page.
    type Hold = Box<dyn FnOnce() + Send>;
    static BEFORE_FIRST_PAGE: Mutex<Option<Hold>> = Mutex::new(None);

    pub(super) fn before_first_page() {
        let hold = BEFORE_FIRST_PAGE.lock().unwrap().take();
        if let Some(hold) = hold {
            hold();
        }
    }

    async fn ok(client: &EngineClient, op: &str, input: Value, key: &str) -> Value {
        let reply = client.call(Call::new(op, input).with_idempotency_key(key)).await.unwrap();
        assert!(reply.ok, "{op}: {:?}", reply.error);
        reply.result.unwrap()
    }

    async fn bind(at: &EngineClient, owner: &EngineClient, token: &str) {
        let scope = json!({ "ship": "marlotte" });
        ok(owner, "crew.register", json!({ "scope": scope, "role": "engineer", "title": "Engineer" }), "register").await;
        let claim = json!({
            "scope": scope, "role": "engineer", "provider": "Anthropic", "harness": "Claude Code", "label": "test session",
            "token_sha256": marlotte_engine::registry::sha256_hex(token.as_bytes()),
        });
        let claimed = ok(at, "crew.claim", claim, &format!("claim-{token}")).await;
        ok(owner, "crew.bind", json!({ "claim": claimed["claim"], "code": claimed["code"] }), &format!("bind-{token}")).await;
    }

    /// R16 (review F1): a rebind that commits after a stream's re-check and before its first page is read reaches
    /// the stream only through that page. The stream still closes with 1008 and sends nothing after it.
    #[tokio::test]
    async fn a_rebind_that_lands_before_the_first_page_closes_the_stream_with_1008() {
        let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let home: PathBuf = dir.path().join("h");
        let instance = Instance::acquire(&home).unwrap().expect("a fresh home is unlocked");
        let engine = Arc::new(Engine::open(&home).unwrap());
        let server = Server::bind(engine.clone(), instance).unwrap();
        let (stop, stopped) = oneshot::channel::<()>();
        let served = tokio::spawn(server.run(async {
            let _ = stopped.await;
        }));
        let at = EngineClient::at(&home);
        let owner = at.clone().with_owner_token(std::fs::read_to_string(home.join("private/owner.token")).unwrap());
        bind(&at, &owner, "token-old").await;
        let head = engine.read_events(None, Some(5000)).unwrap().next_cursor;

        // Hold the opening stream inside the window until the rebind has committed.
        let (reached, in_window) = std_mpsc::channel::<()>();
        let (go, released) = std_mpsc::channel::<()>();
        *BEFORE_FIRST_PAGE.lock().unwrap() = Some(Box::new(move || {
            reached.send(()).unwrap();
            released.recv().unwrap();
        }));
        let old = at.clone().with_binding_token("token-old");
        let opening = tokio::spawn(async move { old.events(Some(head)).await });
        tokio::task::spawn_blocking(move || in_window.recv_timeout(Duration::from_secs(5)))
            .await
            .unwrap()
            .expect("the stream reached the window");
        bind(&at, &owner, "token-new").await;
        go.send(()).unwrap();

        let mut stream = opening.await.unwrap().expect("the stream passed its re-check before the rebind");
        let mut seen = Vec::new();
        loop {
            match tokio::time::timeout(Duration::from_secs(5), stream.next()).await {
                Err(_) => panic!("the replaced holder's stream stayed open for 5 s; it was sent {seen:?}"),
                Ok(Some(Ok(StreamItem::Event(event)))) => seen.push(event.kind),
                Ok(Some(Ok(other))) => seen.push(format!("{other:?}")),
                Ok(Some(Err(ClientError::Closed { code, reason }))) => {
                    assert_eq!((code, reason.as_str()), (1008, "binding_ended"), "{seen:?}");
                    break;
                }
                Ok(other) => panic!("expected 1008, got {other:?} after {seen:?}"),
            }
        }
        assert!(!seen.iter().any(|kind| kind == "crew.bound"), "the replacing bind is not sent to the old holder: {seen:?}");
        let _ = stop.send(());
        served.await.unwrap().unwrap();
    }
}
