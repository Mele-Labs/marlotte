//! The Engine served on its socket, in-process and as the built binary, driven through
//! `marlotte-engine-client`.

use std::io;
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::time::{Duration, Instant};

use marlotte_engine::api::{Call, Caller, CallerKind, ControlMessage, Cursor, Event, EngineError, Reply};
use marlotte_engine::{Engine, ManualClock};
use marlotte_engine_client::{ClientError, EventStream, EngineClient, Started, StreamItem, START_WAIT};
use marlotte_engined::{Instance, Server};
use serde_json::{json, Value};
use tempfile::TempDir;
use time::macros::datetime;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::UnixStream;
use tokio::sync::oneshot;
use tokio::task::JoinHandle;

const ENGINED: &str = env!("CARGO_BIN_EXE_marlotte-fleetd");
/// A tiny PNG's first bytes, base64.
const PNG_BASE64: &str = "iVBORw0KGgoAAAANSUhEUiBmYWtlIHBpeGVscw==";
const WAIT: Duration = Duration::from_secs(5);

/// A short home under /tmp: a socket path must fit in 104 bytes.
fn short_home() -> (TempDir, PathBuf) {
    let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
    let home = dir.path().join("h");
    (dir, home)
}

/// The Engine served in this process on a short home, with a clock the test moves.
struct Running {
    _dir: TempDir,
    home: PathBuf,
    clock: Arc<ManualClock>,
    engine: Arc<Engine>,
    stop: Option<oneshot::Sender<()>>,
    served: JoinHandle<io::Result<()>>,
}

impl Running {
    fn start() -> Self {
        let (dir, home) = short_home();
        let clock = Arc::new(ManualClock::new(datetime!(2026-12-10 21:04:11 UTC)));
        let instance = Instance::acquire(&home).unwrap().expect("a fresh home is unlocked");
        let engine = Arc::new(Engine::open_with_clock(&home, clock.clone()).unwrap());
        let server = Server::bind(engine.clone(), instance).unwrap();
        let (stop, stopped) = oneshot::channel::<()>();
        let served = tokio::spawn(server.run(async {
            let _ = stopped.await;
        }));
        Self {
            _dir: dir,
            home,
            clock,
            engine,
            stop: Some(stop),
            served,
        }
    }

    fn client(&self) -> EngineClient {
        EngineClient::at(&self.home)
    }

    fn uid(&self) -> u32 {
        std::fs::metadata(&self.home).unwrap().uid()
    }

    fn socket(&self) -> PathBuf {
        self.home.join("fleet.sock")
    }

    async fn stop(mut self) {
        let socket = self.socket();
        let _ = self.stop.take().unwrap().send(());
        self.served.await.unwrap().unwrap();
        assert!(!socket.exists(), "the socket is removed on stop");
    }
}

fn build() -> Value {
    json!({ "version": "0.1.0", "channel": "dev", "commit": "b0c6c44" })
}

async fn create(client: &EngineClient) -> u64 {
    let reply = client
        .call(Call::new("reports.create", json!({ "note": "A report", "build": build() })))
        .await
        .unwrap();
    assert!(reply.ok, "{:?}", reply.error);
    reply.result.unwrap()["report"].as_u64().unwrap()
}

/// A reply as JSON with its receipt id checked and blanked, the one field two calls never share.
fn comparable(reply: Reply) -> Value {
    assert!(reply.receipt.id.starts_with("rc_"), "{}", reply.receipt.id);
    let mut value = serde_json::to_value(reply).unwrap();
    value["receipt"]["id"] = json!("rc_");
    value
}

async fn next(stream: &mut EventStream) -> Result<StreamItem, ClientError> {
    tokio::time::timeout(WAIT, stream.next())
        .await
        .expect("a stream message within 5 s")
        .expect("the stream is open")
}

async fn next_event(stream: &mut EventStream) -> Event {
    match next(stream).await.unwrap() {
        StreamItem::Event(event) => event,
        other => panic!("expected an event, got {other:?}"),
    }
}

/// Sends a raw HTTP request on the socket and reads the status line, headers and body.
async fn raw(socket: &Path, request: &str) -> String {
    let mut stream = UnixStream::connect(socket).await.unwrap();
    stream.write_all(request.as_bytes()).await.unwrap();
    let mut response = Vec::new();
    let mut chunk = [0u8; 4096];
    let deadline = Instant::now() + WAIT;
    loop {
        let read = tokio::time::timeout_at(deadline.into(), stream.read(&mut chunk))
            .await
            .expect("a response within 5 s")
            .unwrap();
        response.extend_from_slice(&chunk[..read]);
        let text = String::from_utf8_lossy(&response).into_owned();
        let Some((head, body)) = text.split_once("\r\n\r\n") else {
            assert!(read > 0, "the connection closed mid-response: {text}");
            continue;
        };
        let length = head
            .lines()
            .find_map(|line| line.to_ascii_lowercase().strip_prefix("content-length: ").map(str::to_owned))
            .and_then(|length| length.trim().parse::<usize>().ok())
            .unwrap_or(0);
        if body.len() >= length || read == 0 {
            return text;
        }
    }
}

/// A raw response's HTTP status and its body as JSON.
fn status_and_body(response: &str) -> (u16, Value) {
    let (head, body) = response.split_once("\r\n\r\n").unwrap();
    let status = head.split(' ').nth(1).unwrap().parse().unwrap();
    (status, serde_json::from_str(body).unwrap_or_else(|e| panic!("{e}: {response}")))
}

#[tokio::test]
async fn a_call_over_the_socket_equals_the_same_call_through_dispatch() {
    let running = Running::start();
    let client = running.client().with_caller("job:8b03ffe6");
    let caller = Caller::socket(CallerKind::LegacyJob, "8b03ffe6", Some(running.uid()));
    create(&client).await;

    let calls = [
        Call::new("reports.show", json!({ "report": 1 })),
        Call::new("reports.list", json!({})),
        Call::new("reports.show", json!({ "report": 99 })),
        Call::new("reports.show", json!({ "report": "one" })),
        Call::new("no.such", json!({})),
        Call::new("fleet.status", json!({})),
    ];
    for call in calls {
        let over_socket = client.call(call.clone()).await.unwrap();
        let direct = running.engine.dispatch(call.clone(), &caller);
        let mut over_socket = comparable(over_socket);
        let mut direct = comparable(direct);
        if call.op == "fleet.status" {
            // Each call writes a receipt, so the store grows between the two.
            over_socket["result"]["database_bytes"] = json!(0);
            direct["result"]["database_bytes"] = json!(0);
        }
        assert_eq!(over_socket, direct, "{}", call.op);
        assert_eq!(
            over_socket["receipt"]["caller"],
            json!({ "kind": "job", "id": "8b03ffe6", "via": "socket", "uid": running.uid() })
        );
    }
    running.stop().await;
}

#[tokio::test]
async fn a_report_created_over_the_socket_shows_over_the_socket() {
    let running = Running::start();
    let client = running.client().with_caller("agent:crew-8b03ffe6");
    let created = client
        .call(Call::new(
            "reports.create",
            json!({
                "note": "The Voyage row clips its title\nSecond line",
                "build": build(),
                "screenshot": { "media_type": "image/png", "data": PNG_BASE64 },
            }),
        ))
        .await
        .unwrap();
    assert_eq!(
        created.result,
        Some(json!({ "report": 1, "message": "Saved as report 1 in Marlotte's Engine." }))
    );

    let shown = client
        .call(Call::new("reports.show", json!({ "report": 1 })))
        .await
        .unwrap();
    assert!(shown.ok, "{:?}", shown.error);
    let shown = shown.result.unwrap();
    assert_eq!(shown["note"], "The Voyage row clips its title\nSecond line");
    assert_eq!(
        shown["sent_by"],
        json!({ "kind": "agent", "id": "crew-8b03ffe6", "via": "socket", "uid": running.uid() })
    );
    let path = shown["attachments"][0]["path"].as_str().unwrap();
    assert_eq!(std::fs::read(path).unwrap()[..8], *b"\x89PNG\r\n\x1a\n");

    // With no header, the caller is the owner.
    let owner = running.client().call(Call::new("reports.list", json!({}))).await.unwrap();
    assert_eq!(owner.receipt.caller.id, "owner");
    running.stop().await;
}

#[tokio::test]
async fn the_socket_and_home_are_private_and_only_a_call_is_a_call() {
    let running = Running::start();
    let mode = |path: &Path| std::fs::metadata(path).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode(&running.socket()), 0o600);
    assert_eq!(mode(&running.home), 0o700);

    let health = raw(&running.socket(), "GET /v1/health HTTP/1.1\r\nHost: fleet\r\n\r\n").await;
    assert_eq!(status_and_body(&health), (200, json!({ "ok": true })));

    // Refused before dispatch: the error in a reply's shape, with no receipt.
    let refused = |response: &str, status: u16, code: &str| {
        let (got, body) = status_and_body(response);
        assert_eq!(got, status, "{response}");
        assert_eq!(body["ok"], false, "{response}");
        assert_eq!(body["error"]["code"], code, "{response}");
        assert!(body.get("receipt").is_none(), "{response}");
        body["error"]["message"].as_str().unwrap().to_owned()
    };
    let not_json = raw(
        &running.socket(),
        "POST /v1/call HTTP/1.1\r\nHost: fleet\r\nContent-Length: 5\r\n\r\nhello",
    )
    .await;
    assert!(refused(&not_json, 400, "bad_input").starts_with("The body is not an Engine call: "));

    let not_a_call = raw(
        &running.socket(),
        "POST /v1/call HTTP/1.1\r\nHost: fleet\r\nContent-Length: 11\r\n\r\n{\"op\": 42 }",
    )
    .await;
    assert!(refused(&not_a_call, 400, "bad_input").starts_with("The body is not an Engine call: "));

    let bad_caller = raw(
        &running.socket(),
        "POST /v1/call HTTP/1.1\r\nHost: fleet\r\nMarlotte-Caller: robot:x\r\nContent-Length: 2\r\n\r\n{}",
    )
    .await;
    assert!(refused(&bad_caller, 400, "bad_input").contains("not a caller kind"));

    // An Engine error is still HTTP 200, with the reply.
    let unknown = raw(
        &running.socket(),
        "POST /v1/call HTTP/1.1\r\nHost: fleet\r\nContent-Length: 14\r\n\r\n{\"op\":\"no.op\"}",
    )
    .await;
    let (status, body) = status_and_body(&unknown);
    assert_eq!((status, &body["error"]["code"]), (200, &json!("unknown_op")));
    assert!(body["receipt"]["id"].is_string());

    let voyage = raw(
        &running.socket(),
        "GET /v1/events?voyage=voy-7 HTTP/1.1\r\nHost: fleet\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\
         Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n",
    )
    .await;
    assert_eq!(
        refused(&voyage, 400, "bad_input"),
        "The Engine cannot stream one Voyage yet; leave out ?voyage= to follow all of the Engine."
    );

    let not_upgraded = raw(&running.socket(), "GET /v1/events HTTP/1.1\r\nHost: fleet\r\n\r\n").await;
    assert!(refused(&not_upgraded, 400, "bad_input").starts_with("/v1/events is a WebSocket: "));

    let no_route = raw(&running.socket(), "GET /v2/call HTTP/1.1\r\nHost: fleet\r\n\r\n").await;
    assert_eq!(
        refused(&no_route, 404, "bad_input"),
        "The Engine has no route GET /v2/call; it serves POST /v1/call, GET /v1/events and GET /v1/health."
    );
    let wrong_method = raw(&running.socket(), "GET /v1/call HTTP/1.1\r\nHost: fleet\r\n\r\n").await;
    assert!(refused(&wrong_method, 404, "bad_input").starts_with("The Engine has no route GET /v1/call;"));
    running.stop().await;
}

#[tokio::test]
async fn the_stream_replays_from_a_cursor_in_order_with_stable_ids_then_goes_live() {
    let running = Running::start();
    let client = running.client();
    for _ in 0..3 {
        create(&client).await;
    }
    let logged = running.engine.read_events(None, None).unwrap().events;
    assert_eq!(logged.len(), 3);

    let mut stream = client.events(Some(logged[0].cursor)).await.unwrap();
    assert_eq!(next_event(&mut stream).await, logged[1]);
    assert_eq!(next_event(&mut stream).await, logged[2]);

    assert_eq!(create(&client).await, 4);
    let live = next_event(&mut stream).await;
    assert_eq!(live.kind, "report.created");
    assert_eq!(live.data["report"], 4);
    assert_eq!(running.engine.read_events(Some(logged[2].cursor), None).unwrap().events, std::slice::from_ref(&live));

    // From the start, a new stream sees the same events with the same ids.
    let mut from_start = client.events(None).await.unwrap();
    let mut replayed = Vec::new();
    for _ in 0..4 {
        replayed.push(next_event(&mut from_start).await);
    }
    assert_eq!(replayed[..3], logged[..]);
    assert_eq!(replayed[3], live);

    let beyond = client.events(Some(Cursor::from_seq(99))).await.err().unwrap();
    assert_eq!(
        beyond,
        ClientError::Rejected {
            status: 400,
            error: EngineError::bad_input("cursor", "The cursor c_0000000000000063 is not one this Engine issued."),
        }
    );
    assert_eq!(beyond.to_string(), "The cursor c_0000000000000063 is not one this Engine issued.");
    running.stop().await;
}

/// Resolves a report in the crew build, whose sweep leaves open ones alone. The default build has no states.
#[allow(unexpected_cfgs)]
fn settle(#[allow(unused_variables)] engine: &Engine, #[allow(unused_variables)] report: u64) {
    #[cfg(crew_messaging)]
    {
        let token = std::fs::read(engine.home().join("private/owner.token")).unwrap();
        let token_sha256 = marlotte_engine::registry::sha256_hex(&token);
        let owner = Caller::presenting(marlotte_engine::api::Credential::Owner { token_sha256 }, Some(501));
        let call = Call::new("reports.resolve", json!({ "report": report, "resolved": true }));
        assert!(engine.dispatch(call.with_idempotency_key(format!("resolve-{report}")), &owner).ok);
    }
}

#[tokio::test]
async fn a_gap_comes_first_when_retention_cut_the_events_after_the_cursor() {
    let running = Running::start();
    let client = running.client();
    create(&client).await;
    let after_first = running.engine.read_events(None, None).unwrap().next_cursor;
    create(&client).await;
    let after_second = running.engine.read_events(None, None).unwrap().next_cursor;

    settle(&running.engine, 1);
    settle(&running.engine, 2);

    running.clock.advance(time::Duration::days(91));
    // Its sweep expires reports 1 and 2 and removes their report.created events.
    create(&client).await;

    let mut stream = client.events(Some(after_first)).await.unwrap();
    let StreamItem::Control(ControlMessage::Gap(gap)) = next(&mut stream).await.unwrap() else {
        panic!("the gap comes first");
    };
    assert_eq!(gap.missed_from, after_first);
    assert_eq!(gap.resume_cursor, after_second);
    assert_eq!(
        serde_json::to_value(&gap.state).unwrap(),
        json!({ "reports": { "latest": 3, "count": 1 } })
    );
    let mut kinds = Vec::new();
    for _ in 0..3 {
        kinds.push(next_event(&mut stream).await.kind);
    }
    assert_eq!(kinds, ["report.created", "report.expired", "report.expired"]);

    // A stream that missed nothing gets no gap.
    let mut caught_up = client.events(Some(after_second)).await.unwrap();
    assert_eq!(next_event(&mut caught_up).await.kind, "report.created");
    running.stop().await;
}

#[tokio::test]
async fn a_stream_that_falls_behind_is_closed_and_resumes_from_its_cursor() {
    let running = Running::start();
    let owner = Caller::socket(CallerKind::Person, "owner", Some(running.uid()));
    let set = |value: u32| {
        let reply = running.engine.dispatch(
            Call::new("settings.set", json!({ "key": "retention.report_max_age_days", "value": value })),
            &owner,
        );
        assert!(reply.ok, "{:?}", reply.error);
    };
    let mut stream = running.client().events(None).await.unwrap();
    set(30);
    let seen = next_event(&mut stream).await;

    // Without yielding, so the stream cannot drain: more events than its buffer holds.
    for n in 0..300 {
        set(31 + n % 2);
    }
    match next(&mut stream).await {
        Err(ClientError::Closed { code, reason }) => {
            assert_eq!(code, 1013);
            assert_eq!(reason, "This stream fell behind; resume from your last cursor.");
        }
        other => panic!("expected the stream closed, got {other:?}"),
    }

    let mut resumed = running.client().events(Some(seen.cursor)).await.unwrap();
    let mut last = seen.cursor;
    for _ in 0..300 {
        let event = next_event(&mut resumed).await;
        assert!(event.cursor > last);
        last = event.cursor;
    }
    assert_eq!(last, running.engine.read_events(Some(seen.cursor), Some(5000)).unwrap().next_cursor);
    running.stop().await;
}

/// Waits for a child to exit, killing it after 10 s.
fn exit_of(mut child: Child) -> (std::process::ExitStatus, String) {
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        if let Some(status) = child.try_wait().unwrap() {
            let mut stderr = String::new();
            io::Read::read_to_string(&mut child.stderr.take().unwrap(), &mut stderr).unwrap();
            return (status, stderr);
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            panic!("marlotte-fleetd did not exit within 10 s");
        }
        std::thread::sleep(Duration::from_millis(20));
    }
}

#[tokio::test]
async fn a_second_engine_on_the_same_home_exits_because_of_the_lock() {
    let running = Running::start();
    let second = Command::new(ENGINED)
        .env("MARLOTTE_FLEET_HOME", &running.home)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let (status, stderr) = exit_of(second);
    assert!(status.success(), "{status}: {stderr}");
    assert!(stderr.contains("Another Engine holds"), "{stderr}");
    assert!(stderr.contains("fleet.lock, so this one exits."), "{stderr}");

    // The first is untouched.
    assert!(running.socket().exists());
    assert_eq!(create(&running.client()).await, 1);
    running.stop().await;
}

#[tokio::test]
async fn two_starts_at_once_on_an_empty_home_leave_one_engine_and_the_loser_exits_0() {
    // Two clients, each starting the Engine.
    let (_dir, home) = short_home();
    let (first, second) = (EngineClient::at(&home), EngineClient::at(&home));
    let (a, b) = tokio::join!(
        first.start_if_missing(Some(Path::new(ENGINED))),
        second.start_if_missing(Some(Path::new(ENGINED)))
    );
    let (a, b) = (a.unwrap(), b.unwrap());
    let pid_of = |reply: Reply| reply.result.unwrap()["pid"].as_u64().unwrap() as u32;
    let first_pid = pid_of(first.call(Call::new("fleet.status", json!({}))).await.unwrap());
    let second_pid = pid_of(second.call(Call::new("fleet.status", json!({}))).await.unwrap());
    let _daemon = Daemon(first_pid);
    assert_eq!(first_pid, second_pid, "both clients reach one Engine");
    let spawned: Vec<u32> = [a, b].into_iter().filter_map(|started| match started {
        Started::Spawned { pid } => Some(pid),
        Started::AlreadyRunning => None,
    }).collect();
    assert_eq!(spawned, vec![first_pid], "only the start whose Engine answers says it spawned it");

    // Two Engines started at once on another empty home: one serves, the other exits 0.
    let (_dir, home) = short_home();
    let spawn = || {
        Command::new(ENGINED)
            .env("MARLOTTE_FLEET_HOME", &home)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap()
    };
    let mut engines = vec![spawn(), spawn()];
    let client = EngineClient::at(&home);
    let deadline = Instant::now() + START_WAIT;
    let loser = loop {
        if let Some(index) = engines.iter_mut().position(|engine| engine.try_wait().unwrap().is_some()) {
            break engines.remove(index);
        }
        assert!(Instant::now() < deadline, "neither Engine exited");
        tokio::time::sleep(Duration::from_millis(20)).await;
    };
    let (status, stderr) = exit_of(loser);
    assert!(status.success(), "{status}: {stderr}");
    assert!(stderr.contains("fleet.lock, so this one exits."), "{stderr}");
    let mut winner = engines.remove(0);
    while !client.is_running().await {
        assert!(Instant::now() < deadline, "the winner's socket did not appear");
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    assert_eq!(pid_of(client.call(Call::new("fleet.status", json!({}))).await.unwrap()), winner.id());
    let _ = winner.kill();
    let _ = winner.wait();
}

#[tokio::test]
async fn an_engine_that_answers_seven_seconds_late_is_waited_for() {
    let (dir, home) = short_home();
    let late = dir.path().join("late");
    std::fs::write(&late, format!("#!/bin/sh\n/bin/sleep 7\nexec '{ENGINED}'\n")).unwrap();
    std::fs::set_permissions(&late, std::fs::Permissions::from_mode(0o700)).unwrap();
    let client = EngineClient::at(&home);
    let began = Instant::now();
    let started = client.start_if_missing(Some(&late)).await.unwrap();
    let Started::Spawned { pid } = started else { panic!("{started:?}") };
    let _daemon = Daemon(pid);
    assert!(began.elapsed() >= Duration::from_secs(7));
    let reply = client.call(Call::new("fleet.status", json!({}))).await.unwrap();
    assert_eq!(reply.result.unwrap()["pid"], json!(pid), "the Engine it waited for, not a second one");
}

/// Kills an Engine the test started, however the test ends.
struct Daemon(u32);

impl Drop for Daemon {
    fn drop(&mut self) {
        let _ = Command::new("kill").args(["-KILL", &self.0.to_string()]).status();
    }
}

#[tokio::test]
async fn start_if_missing_starts_the_built_binary_which_stops_cleanly_on_sigterm() {
    let (_dir, home) = short_home();
    let client = EngineClient::at(&home).with_caller("job:8b03ffe6");
    assert!(client.call(Call::new("fleet.status", json!({}))).await.unwrap_err().is_unreachable());

    let started = client.start_if_missing(Some(Path::new(ENGINED))).await.unwrap();
    let Started::Spawned { pid } = started else {
        panic!("expected Engine started, got {started:?}");
    };
    let _daemon = Daemon(pid);
    let status = client.call(Call::new("fleet.status", json!({}))).await.unwrap();
    assert!(status.ok, "{:?}", status.error);
    assert_eq!(status.result.unwrap()["home"], json!(home.to_string_lossy()));
    assert_eq!(client.start_if_missing(Some(Path::new(ENGINED))).await.unwrap(), Started::AlreadyRunning);

    Command::new("kill").args(["-TERM", &pid.to_string()]).status().unwrap();
    let deadline = Instant::now() + WAIT;
    while home.join("fleet.sock").exists() {
        assert!(Instant::now() < deadline, "the socket outlived SIGTERM");
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    let deadline = Instant::now() + WAIT;
    loop {
        let log = std::fs::read_to_string(home.join("fleet.log")).unwrap();
        if log.contains("The Engine stopped.") {
            assert!(log.contains("The Engine is listening on"), "{log}");
            break;
        }
        assert!(Instant::now() < deadline, "no stop in the log: {log}");
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    assert!(client.call(Call::new("fleet.status", json!({}))).await.unwrap_err().is_unreachable());

    // The client reaped it: no zombie is left in the process table.
    let deadline = Instant::now() + WAIT;
    loop {
        let ps = Command::new("ps").args(["-o", "stat=", "-p", &pid.to_string()]).output().unwrap();
        if !ps.status.success() {
            break;
        }
        assert!(Instant::now() < deadline, "Engine was left as {}", String::from_utf8_lossy(&ps.stdout).trim());
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

#[allow(unexpected_cfgs)]
mod gated {
    #[cfg(crew_messaging)]
    mod crew {
        use super::super::*;

        #[tokio::test]
        async fn s4_a_start_that_replaces_the_owner_token_says_so_in_fleet_log_without_the_token() {
            let (_dir, home) = short_home();
            drop(Engine::open(&home).unwrap());
            let old = std::fs::read_to_string(home.join("private/owner.token")).unwrap();
            std::fs::remove_file(home.join("private/owner.token")).unwrap();

            let client = EngineClient::at(&home);
            let Started::Spawned { pid } = client.start_if_missing(Some(Path::new(ENGINED))).await.unwrap() else {
                panic!("nothing else runs on this home");
            };
            let _daemon = Daemon(pid);
            let log = std::fs::read_to_string(home.join("fleet.log")).unwrap();
            let new = std::fs::read_to_string(home.join("private/owner.token")).unwrap();
            assert!(new != old, "a new token");
            assert!(log.contains("was replaced (no_file)."), "the reason is logged");
            let hashes = [old.as_str(), new.as_str()].map(|t| marlotte_engine::registry::sha256_hex(t.as_bytes()));
            for secret in [&old, &new, &hashes[0], &hashes[1]] {
                assert!(!log.contains(secret.as_str()), "no token or hash in fleet.log");
            }
        }

        /// N5: the credential headers end to end over the socket, one at a time and both at once.
        #[tokio::test]
        async fn the_owner_and_binding_headers_reach_dispatch_over_the_socket_and_both_at_once_are_refused() {
            let running = Running::start();
            let token = std::fs::read_to_string(running.home.join("private/owner.token")).unwrap();
            let post = |headers: String, body: &str| {
                format!(
                    "POST /v1/call HTTP/1.1\r\nHost: fleet\r\n{headers}Content-Length: {}\r\n\r\n{body}",
                    body.len()
                )
            };
            let register = r#"{"op":"crew.register","input":{"scope":{"ship":"marlotte"},"role":"first-mate","title":"First mate"},"idempotency_key":"n5"}"#;

            // The owner's token, with the newline a file read leaves, proves the owner.
            let owned = raw(&running.socket(), &post(format!("Marlotte-Owner: {token}\r\n"), register)).await;
            let (status, body) = status_and_body(&owned);
            assert_eq!((status, &body["ok"]), (200, &json!(true)), "{}", body["error"]);
            let caller = &body["receipt"]["caller"];
            assert_eq!((&caller["id"], &caller["authenticated"]), (&json!("owner"), &json!(true)));

            // A binding token that matches nothing is checked by dispatch, refused, and receipted.
            let roles = r#"{"op":"crew.roles","input":{}}"#;
            let unknown = raw(&running.socket(), &post("Marlotte-Binding: not-a-binding\r\n".to_owned(), roles)).await;
            let (status, body) = status_and_body(&unknown);
            assert_eq!((status, &body["error"]["code"], &body["error"]["reason"]), (200, &json!("forbidden"), &json!("unknown_binding")));
            assert!(body["receipt"]["id"].as_str().unwrap().starts_with("rc_"));

            // Both at once: refused before dispatch, with no receipt.
            let both = raw(
                &running.socket(),
                &post(format!("Marlotte-Owner: {token}\r\nMarlotte-Binding: not-a-binding\r\n"), roles),
            )
            .await;
            let (status, body) = status_and_body(&both);
            assert_eq!((status, &body["error"]["code"]), (400, &json!("bad_input")), "{body}");
            assert!(body["error"]["message"].as_str().unwrap().starts_with("Send one of Marlotte-Caller, Marlotte-Owner or Marlotte-Binding"));
            assert!(body.get("receipt").is_none());
            assert!(!both.contains(token.trim()), "the token is not echoed");
            running.stop().await;
        }

        /// Calls as `client`, expecting success.
        async fn ok(client: &EngineClient, op: &str, input: Value, key: &str) -> Value {
            let reply = client.call(Call::new(op, input).with_idempotency_key(key)).await.unwrap();
            assert!(reply.ok, "{op}: {:?}", reply.error);
            reply.result.unwrap()
        }

        /// Registers, claims and binds `role` on Ship `marlotte`, returning a client holding its binding token.
        async fn bound(running: &Running, owner: &EngineClient, role: &str, token: &str) -> EngineClient {
            let scope = json!({ "ship": "marlotte" });
            ok(owner, "crew.register", json!({ "scope": scope, "role": role, "title": "Crew" }), &format!("register-{role}")).await;
            let claim = json!({
                "scope": scope, "role": role, "provider": "Anthropic", "harness": "Claude Code", "label": "test session",
                "token_sha256": marlotte_engine::registry::sha256_hex(token.as_bytes()),
            });
            let claimed = ok(&running.client(), "crew.claim", claim, &format!("claim-{role}-{token}")).await;
            ok(owner, "crew.bind", json!({ "claim": claimed["claim"], "code": claimed["code"] }), &format!("bind-{role}-{token}")).await;
            running.client().with_binding_token(token)
        }

        fn owner(running: &Running) -> EngineClient {
            running.client().with_owner_token(std::fs::read_to_string(running.home.join("private/owner.token")).unwrap())
        }

        async fn listening(running: &Running) -> Vec<Value> {
            let page = running.engine.read_events(None, Some(5000)).unwrap();
            page.events.into_iter().filter(|e| e.kind == "crew.listening").map(|e| e.data).collect()
        }

        /// M10 and crew.listening over the socket: a binding's stream carries thread events of its own threads only,
        /// and opening and closing it records listening.
        #[tokio::test]
        async fn a_binding_stream_carries_only_its_own_threads_and_records_listening() {
            let running = Running::start();
            let owner = owner(&running);
            let mate = bound(&running, &owner, "first-mate", "token-mate").await;
            let engineer = bound(&running, &owner, "engineer", "token-engineer").await;
            let _stranger = bound(&running, &owner, "stranger", "token-stranger").await;
            let head = running.engine.read_events(None, Some(5000)).unwrap().next_cursor;

            let mut theirs = engineer.events(Some(head)).await.unwrap();
            let mut strangers = running.client().with_binding_token("token-stranger").events(Some(head)).await.unwrap();
            let mut watching = running.client().events(Some(head)).await.unwrap();
            let with = json!([{ "ship": "marlotte", "role": "engineer" }]);
            let opened = ok(&mate, "threads.open", json!({ "with": with, "subject": "Stream", "scope": { "ship": "marlotte" } }), "open").await;
            let thread = opened["thread"].as_str().unwrap();
            ok(&mate, "threads.post", json!({ "thread": thread, "kind": "message", "body": "Hello." }), "post").await;
            ok(&owner, "settings.set", json!({ "key": "retention.report_max_age_days", "value": 31 }), "marker").await;

            // Each reader opened listening first; then the engineer sees both thread events, the others neither.
            let mut kinds = Vec::new();
            while kinds.last().map(String::as_str) != Some("settings.changed") {
                kinds.push(next_event(&mut theirs).await.kind);
            }
            assert_eq!(kinds.iter().filter(|k| k.starts_with("thread.")).collect::<Vec<_>>(), ["thread.opened", "thread.posted"]);
            for stream in [&mut strangers, &mut watching] {
                let mut kinds = Vec::new();
                while kinds.last().map(String::as_str) != Some("settings.changed") {
                    kinds.push(next_event(stream).await.kind);
                }
                assert!(kinds.iter().all(|k| !k.starts_with("thread.")), "{kinds:?}");
            }

            let open = listening(&running).await;
            assert_eq!(open.len(), 2, "one each for the engineer and the stranger, none for the observer: {open:?}");
            assert!(open.iter().all(|d| d["listening"] == json!(true)));
            drop(theirs);
            let deadline = Instant::now() + WAIT;
            while listening(&running).await.len() < 3 {
                assert!(Instant::now() < deadline, "the closed stream recorded no false");
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
            let after = listening(&running).await;
            // The engineer's stream opened first, so its binding is the first recorded listening.
            assert_eq!((&after[2]["binding"], &after[2]["listening"]), (&open[0]["binding"], &json!(false)));
            assert_eq!(after[2]["role"]["title"], json!("Crew"));
            running.stop().await;
        }

        /// Review F2 on the stream: an unauthenticated reader is told a claim waits, without its code; the owner gets
        /// the code.
        #[tokio::test]
        async fn a_streamed_claim_carries_its_code_to_the_owner_only() {
            let running = Running::start();
            let owner = owner(&running);
            ok(&owner, "crew.register", json!({ "scope": { "ship": "marlotte" }, "role": "engineer", "title": "Crew" }), "register").await;
            let head = running.engine.read_events(None, Some(5000)).unwrap().next_cursor;
            let mut owners = owner.events(Some(head.clone())).await.unwrap();
            let mut watching = running.client().events(Some(head)).await.unwrap();
            let claim = json!({
                "scope": { "ship": "marlotte" }, "role": "engineer", "provider": "Anthropic", "harness": "Claude Code",
                "label": "test session", "token_sha256": marlotte_engine::registry::sha256_hex(b"token-pending"),
            });
            let claimed = ok(&running.client(), "crew.claim", claim, "claim").await;

            let seen = next_event(&mut owners).await;
            assert_eq!((seen.kind.as_str(), &seen.data["code"]), ("crew.claimed", &claimed["code"]));
            let seen = next_event(&mut watching).await;
            assert_eq!((seen.kind.as_str(), &seen.data["claim"]), ("crew.claimed", &claimed["claim"]));
            assert!(seen.data.get("code").is_none(), "{:?}", seen.data);
            running.stop().await;
        }

        /// R16: a stream opened with a binding closes with 1008 when the owner gives the role to another session.
        #[tokio::test]
        async fn a_binding_stream_closes_with_1008_when_its_role_is_rebound() {
            let running = Running::start();
            let owner = owner(&running);
            let engineer = bound(&running, &owner, "engineer", "token-old").await;
            let mut stream = engineer.events(None).await.unwrap();
            bound(&running, &owner, "engineer", "token-new").await;
            loop {
                match next(&mut stream).await {
                    Ok(_) => continue,
                    Err(ClientError::Closed { code, reason }) => {
                        assert_eq!((code, reason.as_str()), (1008, "binding_ended"));
                        break;
                    }
                    Err(other) => panic!("expected the stream closed, got {other:?}"),
                }
            }
            // The ended token opens no new stream.
            assert!(engineer.events(None).await.is_err(), "a replaced binding cannot reconnect");
            running.stop().await;
        }
    }
}
