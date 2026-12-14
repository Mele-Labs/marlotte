//! Restarting the built `marlotte-fleetd` on the same home keeps every report, number, event
//! and remembered reply, driven through `marlotte-engine-client`.

use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use marlotte_engine::api::{Call, Cursor, Event};
use marlotte_engine_client::{EventStream, EngineClient, StreamItem};
use serde_json::{json, Value};
use tempfile::TempDir;

const ENGINED: &str = env!("CARGO_BIN_EXE_marlotte-fleetd");
/// A tiny PNG's first bytes, base64.
const PNG_BASE64: &str = "iVBORw0KGgoAAAANSUhEUiBmYWtlIHBpeGVscw==";
const WAIT: Duration = Duration::from_secs(10);

/// A running Engine process, killed however the test ends, before its home is deleted.
struct Daemon {
    child: Option<Child>,
}

impl Daemon {
    /// Starts the built binary on `home` and waits for its socket to accept a connection.
    async fn start(home: &Path) -> Self {
        let child = Command::new(ENGINED)
            .env("MARLOTTE_FLEET_HOME", home)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let mut daemon = Self { child: Some(child) };
        let client = EngineClient::at(home);
        let deadline = Instant::now() + WAIT;
        while !client.is_running().await {
            assert!(Instant::now() < deadline, "no socket on {} within 10 s", home.display());
            if let Some(status) = daemon.child.as_mut().unwrap().try_wait().unwrap_or(None) {
                panic!("marlotte-fleetd exited at start: {status}");
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        daemon
    }

    /// SIGTERM, then waits for the process to exit.
    fn terminate(mut self) {
        let mut child = self.child.take().unwrap();
        let sent = Command::new("kill").args(["-TERM", &child.id().to_string()]).status().unwrap();
        assert!(sent.success(), "kill -TERM failed: {sent}");
        let deadline = Instant::now() + WAIT;
        loop {
            if let Some(status) = child.try_wait().unwrap() {
                assert!(status.success(), "Engine exited with {status} on SIGTERM");
                return;
            }
            if Instant::now() >= deadline {
                let _ = child.kill();
                let _ = child.wait();
                panic!("marlotte-fleetd did not exit within 10 s of SIGTERM");
            }
            std::thread::sleep(Duration::from_millis(20));
        }
    }
}

impl Drop for Daemon {
    fn drop(&mut self) {
        if let Some(mut child) = self.child.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

/// A short home under /tmp: a socket path must fit in 104 bytes.
fn short_home() -> TempDir {
    tempfile::Builder::new().prefix("mr-").tempdir_in("/tmp").unwrap()
}

fn build() -> Value {
    json!({ "version": "0.1.0", "channel": "dev", "commit": "b0c6c44" })
}

fn create_call(note: &str, with_screenshot: bool) -> Call {
    let mut input = json!({ "note": note, "build": build() });
    if with_screenshot {
        input["screenshot"] = json!({ "media_type": "image/png", "data": PNG_BASE64 });
    }
    Call::new("reports.create", input)
}

/// The result of a call that succeeded.
async fn result_of(client: &EngineClient, call: Call) -> Value {
    let reply = client.call(call).await.unwrap();
    assert!(reply.ok, "{:?}", reply.error);
    reply.result.unwrap()
}

async fn next_event(stream: &mut EventStream) -> Event {
    let item = tokio::time::timeout(WAIT, stream.next())
        .await
        .expect("an event within 10 s")
        .expect("the stream is open")
        .unwrap();
    match item {
        StreamItem::Event(event) => event,
        other => panic!("expected an event, got {other:?}"),
    }
}

/// The first `count` events after `cursor`.
async fn events_after(client: &EngineClient, cursor: Option<Cursor>, count: usize) -> Vec<Event> {
    let mut stream = client.events(cursor).await.unwrap();
    let mut events = Vec::new();
    for _ in 0..count {
        events.push(next_event(&mut stream).await);
    }
    events
}

/// The screenshot path a shown report carries.
fn screenshot_path(shown: &Value) -> PathBuf {
    PathBuf::from(shown["attachments"][0]["path"].as_str().unwrap())
}

#[tokio::test]
async fn a_restarted_engine_keeps_reports_numbers_events_and_remembered_replies() {
    // Declared first, so it is deleted last: after the Engine on it is killed.
    let dir = short_home();
    let home = dir.path().to_owned();
    let client = EngineClient::at(&home).with_caller("job:8b03ffe6");

    let first_engine = Daemon::start(&home).await;

    // 1. Three reports, the second with a screenshot.
    let first_call = create_call("The Voyage row clips its title", false).with_idempotency_key("restart-1");
    let first_reply = client.call(first_call.clone()).await.unwrap();
    assert!(first_reply.ok, "{:?}", first_reply.error);
    for (note, screenshot) in [("Second, with a picture", true), ("Third", false)] {
        result_of(&client, create_call(note, screenshot)).await;
    }
    let listed = result_of(&client, Call::new("reports.list", json!({}))).await;
    let numbers: Vec<u64> = listed["reports"]
        .as_array()
        .unwrap_or_else(|| panic!("a list of reports: {listed}"))
        .iter()
        .map(|report| report["report"].as_u64().unwrap())
        .collect();
    let mut sorted = numbers.clone();
    sorted.sort_unstable();
    assert_eq!(sorted, [1, 2, 3], "{listed}");
    let mut shown_before = Vec::new();
    for report in 1..=3 {
        shown_before.push(result_of(&client, Call::new("reports.show", json!({ "report": report }))).await);
    }
    let screenshot = screenshot_path(&shown_before[1]);
    let screenshot_bytes = std::fs::read(&screenshot).unwrap();
    assert_eq!(screenshot_bytes[..8], *b"\x89PNG\r\n\x1a\n");

    // 2. The event stream: one event per report, each with its id and cursor.
    let events_before = events_after(&client, None, 3).await;
    for (event, report) in events_before.iter().zip(1u64..) {
        assert_eq!(event.kind, "report.created");
        assert_eq!(event.data["report"], json!(report));
    }
    assert!(events_before[0].cursor < events_before[1].cursor);
    assert!(events_before[1].cursor < events_before[2].cursor);

    // 3. SIGTERM: the process exits and takes its socket with it.
    first_engine.terminate();
    assert!(!home.join("fleet.sock").exists(), "the socket is removed on exit");
    assert!(client.call(Call::new("fleet.status", json!({}))).await.unwrap_err().is_unreachable());

    // 4. A new process on the same home.
    let _second_engine = Daemon::start(&home).await;

    // 5. The same reports, numbers and fields, and the same screenshot bytes.
    let listed_after = result_of(&client, Call::new("reports.list", json!({}))).await;
    assert_eq!(listed_after, listed);
    for (report, before) in (1..=3).zip(&shown_before) {
        let after = result_of(&client, Call::new("reports.show", json!({ "report": report }))).await;
        assert_eq!(&after, before, "report {report}");
    }
    assert_eq!(screenshot_path(&shown_before[1]), screenshot);
    assert_eq!(std::fs::read(&screenshot).unwrap(), screenshot_bytes);

    // 6. From the cursor after event 1, events 2 and 3 replay with the same ids and cursors.
    let replayed = events_after(&client, Some(events_before[0].cursor), 2).await;
    assert_eq!(replayed, events_before[1..]);
    let all = events_after(&client, None, 3).await;
    assert_eq!(all, events_before);

    // 7. A new report is number 4: no number is reused.
    let fourth = result_of(&client, create_call("Fourth, after the restart", false)).await;
    assert_eq!(fourth["report"], json!(4));

    // 8. The same key and input return the first reply and receipt, and make no report.
    let repeat = client.call(first_call).await.unwrap();
    assert_eq!(repeat, first_reply);
    let listed_last = result_of(&client, Call::new("reports.list", json!({}))).await;
    assert_eq!(listed_last["reports"].as_array().unwrap().len(), 4, "{listed_last}");
}
