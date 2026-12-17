//! `marlotte-fleetd upgrade` and `rollback` as built, on disposable homes under /tmp (crew-messaging plan, U1).
//! What each does to a store is tested in marlotte-engine (`store/upgrade/tests.rs`); these hold the wiring: the
//! home's lock, the arguments and the exit codes.

use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::time::{Duration, Instant};

use marlotte_engine::api::Call;
use marlotte_engine_client::{EngineClient, Started};
use marlotte_engined::Instance;
use serde_json::json;
use tempfile::TempDir;

const ENGINED: &str = env!("CARGO_BIN_EXE_marlotte-fleetd");

/// A short home under /tmp: a socket path must fit in 104 bytes.
fn short_home() -> (TempDir, PathBuf) {
    let dir = tempfile::Builder::new().prefix("mvu-").tempdir_in("/tmp").unwrap();
    let home = dir.path().join("h");
    (dir, home)
}

fn fleetd(args: &[&str]) -> Output {
    Command::new(ENGINED).args(args).stdin(Stdio::null()).output().unwrap()
}

fn text(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).into_owned()
}

/// Kills the Engine with SIGKILL however the test ends.
struct Running(u32);

impl Drop for Running {
    fn drop(&mut self) {
        let _ = Command::new("/bin/kill").args(["-KILL", &self.0.to_string()]).stderr(Stdio::null()).status();
    }
}

/// Stops the Engine with SIGTERM and waits until its lock on the home is free.
fn stop(engine: &Running, home: &Path) {
    assert!(Command::new("/bin/kill").args(["-TERM", &engine.0.to_string()]).status().unwrap().success());
    let since = Instant::now();
    while Instance::acquire(home).unwrap().is_none() {
        assert!(since.elapsed() < Duration::from_secs(10), "the Engine did not stop within 10 s");
        std::thread::sleep(Duration::from_millis(50));
    }
}

#[tokio::test]
async fn u1_upgrade_and_rollback_refuse_while_an_engine_runs_and_change_nothing() {
    let (dir, home) = short_home();
    let client = EngineClient::at(&home);
    let engine = match client.start_if_missing(Some(Path::new(ENGINED))).await.unwrap() {
        Started::Spawned { pid } => Running(pid),
        Started::AlreadyRunning => panic!("an Engine was already running on {}", home.display()),
    };
    let home_arg = home.to_str().unwrap();

    let refused = fleetd(&["upgrade", "--home", home_arg]);
    assert!(!refused.status.success(), "{:?}", refused.status);
    let said = text(&refused.stderr);
    assert!(said.contains("An Engine is running") && said.contains("Nothing was changed."), "{said}");
    assert!(!home.join("upgrade").exists(), "no backup was started");

    let backup = home.join("upgrade/x/store.backup");
    let export = dir.path().join("export");
    let refused = fleetd(&["rollback", "--home", home_arg, "--to", backup.to_str().unwrap(), "--export", export.to_str().unwrap()]);
    assert!(!refused.status.success());
    assert!(text(&refused.stderr).contains("An Engine is running"), "{}", text(&refused.stderr));
    assert!(!export.exists());

    // The Engine was not disturbed.
    let reply = client.call(Call::new("fleet.status", json!({}))).await.unwrap();
    assert!(reply.ok, "{:?}", reply.error);

    // Stopped, the same home is at this build's schema already, so upgrade says so and backs nothing up.
    stop(&engine, &home);
    let current = fleetd(&["upgrade", "--home", home_arg]);
    assert!(current.status.success(), "{}", text(&current.stderr));
    assert!(text(&current.stdout).contains("already at schema"), "{}", text(&current.stdout));
    assert!(!home.join("upgrade").exists());
}

#[test]
fn a_folder_that_is_not_a_home_or_a_backup_without_its_manifest_is_refused() {
    let (dir, home) = short_home();
    let missing = fleetd(&["upgrade", "--home", home.to_str().unwrap()]);
    assert!(!missing.status.success());
    assert!(text(&missing.stderr).contains("is not a Marlotte home"), "{}", text(&missing.stderr));
    assert!(!home.exists(), "nothing made the home");

    std::fs::create_dir(&home).unwrap();
    let stray = dir.path().join("store.backup");
    std::fs::write(&stray, b"").unwrap();
    let export = dir.path().join("export");
    let refused = fleetd(&[
        "rollback", "--home", home.to_str().unwrap(), "--to", stray.to_str().unwrap(), "--export", export.to_str().unwrap(),
    ]);
    assert!(!refused.status.success());
    assert!(text(&refused.stderr).contains("No upgrade manifest"), "{}", text(&refused.stderr));
    assert!(!export.exists());

    let usage = fleetd(&["upgrade"]);
    assert_eq!(usage.status.code(), Some(64), "--home is required");
}
