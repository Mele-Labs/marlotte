//! Stopping, restarting and recovering the built `marlotte-fleetd` through `marlotte-engine-client`, each on a
//! disposable home under /tmp. No test asks the real launchd anything: every `launchctl` call goes to [`Recorded`].

// `crew_messaging` builds the crew-messaging pilot (marlotte-engine, store.rs).
#![allow(unexpected_cfgs)]

use std::cell::RefCell;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;

use marlotte_engine::api::{Call, Cursor, EngineStatus, Event};
use marlotte_engine_client::{sha256_hex, EngineClient, Launchctl, LaunchctlOutput, Started, StreamItem, REFUSED_FILE};
use serde_json::json;
use tempfile::TempDir;

const ENGINED: &str = env!("CARGO_BIN_EXE_marlotte-fleetd");
const WAIT: Duration = Duration::from_secs(10);

/// Every `launchctl` call, none of them run. `print` finds no job, as on a Mac with no login item.
#[derive(Default)]
struct Recorded(RefCell<Vec<String>>);

impl Launchctl for Recorded {
    fn run(&self, args: &[&str]) -> io::Result<LaunchctlOutput> {
        self.0.borrow_mut().push(args.join(" "));
        Ok(LaunchctlOutput { success: args.first() != Some(&"print"), ..LaunchctlOutput::default() })
    }
}

impl Recorded {
    fn calls(&self) -> Vec<String> {
        self.0.borrow().clone()
    }
}

/// Kills, with SIGKILL, every Engine pid the test saw, however it ends. The client that spawned one reaps it.
#[derive(Default)]
struct Engines(RefCell<Vec<u32>>);

impl Engines {
    fn add(&self, pid: u32) -> u32 {
        self.0.borrow_mut().push(pid);
        pid
    }
}

impl Drop for Engines {
    fn drop(&mut self) {
        for pid in self.0.borrow().iter() {
            let _ = Command::new("/bin/kill").args(["-KILL", &pid.to_string()]).stderr(Stdio::null()).status();
        }
    }
}

/// A short home under /tmp: a socket path must fit in 104 bytes.
fn short_home() -> (TempDir, PathBuf) {
    let dir = tempfile::Builder::new().prefix("mv2-").tempdir_in("/tmp").unwrap();
    let home = dir.path().join("h");
    (dir, home)
}

async fn status(client: &EngineClient) -> EngineStatus {
    let reply = client.call(Call::new("fleet.status", json!({}))).await.unwrap();
    assert!(reply.ok, "{:?}", reply.error);
    serde_json::from_value(reply.result.unwrap()).unwrap()
}

async fn start(client: &EngineClient, engines: &Engines) -> u32 {
    match client.start_if_missing(Some(Path::new(ENGINED))).await.unwrap() {
        Started::Spawned { pid } => engines.add(pid),
        Started::AlreadyRunning => panic!("an Engine was already running on {}", client.home().display()),
    }
}

async fn create(client: &EngineClient, note: &str) -> u64 {
    let reply = client
        .call(Call::new("reports.create", json!({ "note": note, "build": { "version": "0.1.0", "channel": "dev", "commit": "46c643e" } })))
        .await
        .unwrap();
    assert!(reply.ok, "{:?}", reply.error);
    reply.result.unwrap()["report"].as_u64().unwrap()
}

async fn events_after(client: &EngineClient, cursor: Option<Cursor>, count: usize) -> Vec<Event> {
    let mut stream = client.events(cursor).await.unwrap();
    let mut events = Vec::new();
    while events.len() < count {
        match tokio::time::timeout(WAIT, stream.next()).await.expect("an event within 10 s").expect("the stream is open").unwrap() {
            StreamItem::Event(event) => events.push(event),
            other => panic!("expected an event, got {other:?}"),
        }
    }
    events
}

/// Whether `pid` is still a process.
fn alive(pid: u32) -> bool {
    Command::new("/bin/kill").args(["-0", &pid.to_string()]).stderr(Stdio::null()).status().unwrap().success()
}

#[tokio::test]
async fn the_status_names_the_build_the_binary_and_the_schema() {
    let (_dir, home) = short_home();
    let engines = Engines::default();
    let client = EngineClient::at(&home);
    let pid = start(&client, &engines).await;

    let status = status(&client).await;
    assert_eq!(status.pid, pid);
    let build = status.build.expect("a build");
    assert_eq!((build.build.as_str(), build.channel.as_str()), ("dev", "dev"), "a binary outside Marlotte.app is a dev build");
    assert_eq!(status.fleetd_sha256.as_deref(), Some(sha256_hex(Path::new(ENGINED)).unwrap().as_str()));
    assert_eq!(status.schema, Some(6), "every build reaches schema 6, the narratives");
}

#[tokio::test]
async fn after_a_kill_9_the_next_call_starts_an_engine_on_the_same_home_and_events_replay_from_the_cursor() {
    let (_dir, home) = short_home();
    let engines = Engines::default();
    let client = EngineClient::at(&home);
    let first = start(&client, &engines).await;
    for note in ["One", "Two", "Three"] {
        create(&client, note).await;
    }
    let before = events_after(&client, None, 3).await;

    // No write is in flight: the kill lands between calls.
    assert!(Command::new("/bin/kill").args(["-KILL", &first.to_string()]).status().unwrap().success());
    while alive(first) {
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    assert!(home.join("fleet.sock").exists(), "SIGKILL leaves the socket behind");
    assert!(!client.is_running().await);

    let second = start(&client, &engines).await;
    assert_ne!(second, first);
    let status = status(&client).await;
    assert_eq!(status.pid, second);
    assert_eq!(Path::new(&status.home).canonicalize().unwrap(), home.canonicalize().unwrap(), "the same home");
    assert_eq!(status.reports.count, 3);
    assert_eq!(events_after(&client, Some(before[0].cursor), 2).await, before[1..]);
}

#[tokio::test]
async fn stop_frees_the_lock_and_a_restart_spawns_the_same_binary_again() {
    let (_dir, home) = short_home();
    let engines = Engines::default();
    let launchctl = Recorded::default();
    let client = EngineClient::at(&home);
    let first = start(&client, &engines).await;
    create(&client, "Kept across the restart").await;

    let stopped = client.stop(&launchctl, WAIT).await.unwrap().expect("an Engine was running");
    assert_eq!((stopped.pid, stopped.launchd.as_deref()), (first, None), "a client-started Engine is not launchd's");
    assert!(!client.is_running().await);
    assert!(!home.join("fleet.sock").exists(), "SIGTERM takes the socket with it");

    let restarted = client.restart_after(Some(&stopped), &launchctl, Some(Path::new(ENGINED))).await.unwrap();
    engines.add(restarted.pid);
    assert_ne!(restarted.pid, first);
    assert!(!restarted.by_launchd);
    assert_eq!(restarted.mismatch, None);
    assert_eq!(status(&client).await.reports.count, 1);

    // Nothing to stop is not an error.
    client.stop(&launchctl, WAIT).await.unwrap().expect("the restarted Engine");
    assert_eq!(client.stop(&launchctl, WAIT).await.unwrap(), None);
    assert_eq!(launchctl.calls(), Vec::<String>::new(), "launchd is never asked about a disposable home");
}

#[tokio::test]
async fn a_restart_that_finds_another_engine_or_another_binary_says_so() {
    let (_dir, home) = short_home();
    let engines = Engines::default();
    let launchctl = Recorded::default();
    let client = EngineClient::at(&home);
    let running = start(&client, &engines).await;

    // Nothing stopped and an Engine already answering: this restart started nothing, from bytes that are not /bin/sleep.
    let restarted = client.restart_after(None, &launchctl, Some(Path::new("/bin/sleep"))).await.unwrap();
    assert_eq!(restarted.pid, running);
    let mismatch = restarted.mismatch.expect("a mismatch");
    assert!(mismatch.contains(&format!("Engine {running} answers, which this restart did not start.")), "{mismatch}");
    assert!(mismatch.contains("runs a marlotte-fleetd with sha256"), "{mismatch}");
    assert!(mismatch.contains("/bin/sleep"), "{mismatch}");

    // The client's own comparison says the same, and the call it made still answered.
    let status = status(&client).await;
    assert!(marlotte_engine_client::build_mismatch(&status, Path::new("/bin/sleep")).is_some());
    assert_eq!(marlotte_engine_client::build_mismatch(&status, Path::new(ENGINED)), None);
}

#[tokio::test]
async fn a_home_too_long_for_a_socket_is_refused_before_anything_runs() {
    let dir = tempfile::Builder::new().prefix("mv2-").tempdir_in("/tmp").unwrap();
    let home = dir.path().join("a-folder-name-long-enough-that-the-socket-path-inside-it-passes-the-macos-limit-of-104");
    let client = EngineClient::at(&home);
    let error = client.start_if_missing(Some(Path::new(ENGINED))).await.unwrap_err().to_string();
    assert!(error.contains("longer than the 103 macOS allows"), "{error}");
    assert!(error.contains("MARLOTTE_FLEET_HOME"), "{error}");
    assert!(!home.exists(), "nothing ran, so nothing made the home");

    // Run directly, the Engine refuses too, and leaves its reason.
    let status = Command::new(ENGINED)
        .env("MARLOTTE_FLEET_HOME", &home)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .unwrap();
    assert!(!status.success());
    let reason = std::fs::read_to_string(home.join(REFUSED_FILE)).unwrap();
    assert!(reason.contains("socket"), "{reason}");
    assert!(!home.join("fleet.sock").exists());
}

#[tokio::test]
async fn a_store_from_a_newer_engine_is_refused_and_the_client_says_why() {
    let (_dir, home) = short_home();
    std::fs::create_dir_all(&home).unwrap();
    rusqlite::Connection::open(home.join("fleet.sqlite")).unwrap().pragma_update(None, "user_version", 99).unwrap();
    let client = EngineClient::at(&home);

    let error = client.start_if_missing(Some(Path::new(ENGINED))).await.unwrap_err().to_string();
    assert!(error.contains("newer than this Engine knows"), "{error}");
    assert!(!error.contains("did not appear within"), "not a vague timeout: {error}");
    assert!(home.join(REFUSED_FILE).exists());
}

#[test]
fn an_engine_that_refuses_its_store_stays_down_instead_of_restarting() {
    let (_dir, home) = short_home();
    std::fs::create_dir_all(&home).unwrap();
    rusqlite::Connection::open(home.join("fleet.sqlite")).unwrap().pragma_update(None, "user_version", 99).unwrap();
    let status = Command::new(ENGINED)
        .env("MARLOTTE_FLEET_HOME", &home)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .unwrap();
    // The login item restarts only an Engine that exits with a failure, so a refusal exits 0 and says why instead.
    assert!(status.success(), "{status}");
    let reason = std::fs::read_to_string(home.join(REFUSED_FILE)).unwrap();
    assert!(reason.contains("newer than this Engine knows"), "{reason}");
    assert!(!home.join("fleet.sock").exists());
}

/// R12: a default build stays down on a store the crew-messaging build left at schema 5, and says why. Since schema
/// 6 that number is reserved rather than newer.
#[cfg(not(crew_messaging))]
#[test]
fn a_default_build_stays_down_on_a_crew_messaging_store() {
    let (_dir, home) = short_home();
    std::fs::create_dir_all(&home).unwrap();
    rusqlite::Connection::open(home.join("fleet.sqlite")).unwrap().pragma_update(None, "user_version", 5).unwrap();
    let status = Command::new(ENGINED)
        .env("MARLOTTE_FLEET_HOME", &home)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .unwrap();
    assert!(status.success(), "a refusal exits 0 so the login item does not restart it: {status}");
    let reason = std::fs::read_to_string(home.join(REFUSED_FILE)).unwrap();
    assert!(reason.contains("schema 5, the number Marlotte keeps for the crew-messaging pilot"), "{reason}");
    assert!(!home.join("fleet.sock").exists());
    let version: u32 = rusqlite::Connection::open(home.join("fleet.sqlite"))
        .unwrap()
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap();
    assert_eq!(version, 5);
}

/// S1 of the final review: a crew-messaging build's Engine never migrates a store that holds anything by itself. It
/// stays down, says to run `upgrade`, and leaves the store byte-identical.
#[cfg(crew_messaging)]
#[tokio::test]
async fn a_crew_build_stays_down_on_an_older_store_until_it_is_upgraded() {
    let (_dir, home) = short_home();
    std::fs::create_dir_all(&home).unwrap();
    let conn = rusqlite::Connection::open(home.join("fleet.sqlite")).unwrap();
    conn.execute_batch("CREATE TABLE meta (key TEXT PRIMARY KEY, value); INSERT INTO meta VALUES ('report_counter', 1);").unwrap();
    conn.pragma_update(None, "user_version", 4).unwrap();
    drop(conn);
    let before = std::fs::read(home.join("fleet.sqlite")).unwrap();
    let status = Command::new(ENGINED)
        .env("MARLOTTE_FLEET_HOME", &home)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .unwrap();
    assert!(status.success(), "a refusal exits 0 so the login item does not restart it: {status}");
    let reason = std::fs::read_to_string(home.join(REFUSED_FILE)).unwrap();
    let want = format!("run `marlotte-fleetd upgrade --home {}` first", home.display());
    assert!(reason.contains("schema 4") && reason.contains(&want), "{reason}");
    assert_eq!(std::fs::read(home.join("fleet.sqlite")).unwrap(), before, "the store is byte-identical");
    for made in ["fleet.sock", "fleet.sqlite-wal", "backups", "upgrade", "owner.token"] {
        assert!(!home.join(made).exists(), "{made}");
    }
    // A client start reports the same reason, and the store is still as it was.
    let error = EngineClient::at(&home).start_if_missing(Some(Path::new(ENGINED))).await.unwrap_err().to_string();
    assert!(error.contains(&want), "{error}");
    assert_eq!(std::fs::read(home.join("fleet.sqlite")).unwrap(), before);
}

#[tokio::test]
async fn a_successful_start_removes_an_earlier_refusal() {
    let (_dir, home) = short_home();
    std::fs::create_dir_all(&home).unwrap();
    std::fs::write(home.join(REFUSED_FILE), "An earlier refusal.\n").unwrap();
    let engines = Engines::default();
    let client = EngineClient::at(&home);
    start(&client, &engines).await;
    assert!(!home.join(REFUSED_FILE).exists());
}

#[test]
fn uninstall_also_stops_an_engine_a_client_started() {
    let (_dir, home) = short_home();
    let user = tempfile::Builder::new().prefix("mv2-u-").tempdir_in("/tmp").unwrap();
    let engines = Engines::default();
    let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
    let client = EngineClient::at(&home);
    let pid = runtime.block_on(start(&client, &engines));
    drop(runtime);

    let launchctl = Recorded::default();
    let plist = marlotte_engined::uninstall_as(user.path(), &home, &launchctl, WAIT).unwrap();
    assert!(plist.starts_with(user.path()), "{}", plist.display());
    let calls = launchctl.calls();
    assert_eq!(calls.len(), 1, "{calls:?}");
    assert!(calls[0].starts_with("bootout gui/") && calls[0].ends_with("/com.marlotte.fleet"), "{calls:?}");
    let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
    assert!(!runtime.block_on(client.is_running()));
    let deadline = std::time::Instant::now() + WAIT;
    while alive(pid) {
        assert!(std::time::Instant::now() < deadline, "Engine {pid} still running");
        std::thread::sleep(Duration::from_millis(20));
    }
}
