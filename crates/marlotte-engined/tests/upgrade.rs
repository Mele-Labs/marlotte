//! `marlotte-fleetd upgrade` and `rollback` as built, on disposable homes under /tmp (crew-messaging plan, U1).
//! What each does to a store is tested in marlotte-engine (`store/upgrade/tests.rs`); these hold the wiring: the
//! home's lock, the arguments and the exit codes. The default build has neither command (see `default_build.rs`).
#![allow(unexpected_cfgs)]
#![cfg(crew_messaging)]

use std::collections::BTreeMap;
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

/// Every file under `dir` and its bytes, leaving out the running store's log and shared-memory index, which an
/// Engine changes on its own.
fn snapshot(dir: &Path) -> BTreeMap<PathBuf, Vec<u8>> {
    let mut out = BTreeMap::new();
    let mut stack = vec![dir.to_owned()];
    while let Some(at) = stack.pop() {
        for entry in std::fs::read_dir(&at).unwrap() {
            let path = entry.unwrap().path();
            let name = path.file_name().unwrap().to_string_lossy().into_owned();
            if path.is_dir() {
                stack.push(path);
            } else if !name.ends_with("-wal") && !name.ends_with("-shm") && !path.extension().is_some_and(|e| e == "sock") {
                out.insert(path.strip_prefix(dir).unwrap().to_owned(), std::fs::read(&path).unwrap());
            }
        }
    }
    out
}

/// Asserts two snapshots are byte-identical, naming the files that differ.
#[track_caller]
fn assert_same(after: &BTreeMap<PathBuf, Vec<u8>>, before: &BTreeMap<PathBuf, Vec<u8>>, what: &str) {
    let differ: Vec<_> = before.keys().chain(after.keys()).filter(|p| before.get(*p) != after.get(*p)).collect();
    assert!(differ.is_empty(), "{what}: {differ:?}");
}

/// Kills the Engine with SIGKILL however the test ends.
struct Running(u32);

impl Drop for Running {
    fn drop(&mut self) {
        let _ = Command::new("/bin/kill").args(["-KILL", &self.0.to_string()]).stderr(Stdio::null()).status();
    }
}

/// Stops the Engine with SIGTERM and waits until its lock on the home is free and it has exited.
fn stop(engine: &Running, home: &Path) {
    assert!(Command::new("/bin/kill").args(["-TERM", &engine.0.to_string()]).status().unwrap().success());
    let since = Instant::now();
    while Instance::acquire(home).unwrap().is_none() {
        assert!(since.elapsed() < Duration::from_secs(10), "the Engine did not stop within 10 s");
        std::thread::sleep(Duration::from_millis(50));
    }
    // And until the process is gone, so it writes nothing more to the home (its last log line, its store's close).
    while Command::new("/bin/kill").args(["-0", &engine.0.to_string()]).stderr(Stdio::null()).status().unwrap().success() {
        assert!(since.elapsed() < Duration::from_secs(10), "the Engine did not exit within 10 s");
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
    let before = snapshot(&home);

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
    assert_same(&snapshot(&home), &before, "both refusals left the home as it was");

    // The Engine was not disturbed.
    let reply = client.call(Call::new("fleet.status", json!({}))).await.unwrap();
    assert!(reply.ok, "{:?}", reply.error);

    // Stopped, the same home is at this build's schema already, so upgrade says so and backs nothing up.
    stop(&engine, &home);
    let stopped = snapshot(&home);
    let current = fleetd(&["upgrade", "--home", home_arg]);
    assert!(current.status.success(), "{}", text(&current.stderr));
    assert!(text(&current.stdout).contains("already at schema"), "{}", text(&current.stdout));
    assert!(!home.join("upgrade").exists());
    assert_same(&snapshot(&home), &stopped, "an upgrade with nothing to do left the home as it was");
}

#[test]
fn a_folder_that_is_not_a_home_or_a_backup_without_its_manifest_is_refused() {
    let (dir, home) = short_home();
    let missing = fleetd(&["upgrade", "--home", home.to_str().unwrap()]);
    assert!(!missing.status.success());
    assert!(text(&missing.stderr).contains("is not a Marlotte home"), "{}", text(&missing.stderr));
    assert!(!home.exists(), "nothing made the home");

    // A folder that holds neither a store nor the lock is not a home either, and is left as it was.
    std::fs::create_dir(&home).unwrap();
    let empty = fleetd(&["upgrade", "--home", home.to_str().unwrap()]);
    assert!(!empty.status.success());
    assert!(text(&empty.stderr).contains("is not a Marlotte home"), "{}", text(&empty.stderr));
    assert!(snapshot(&home).is_empty(), "no fleet.lock made in a folder that is not a home");

    std::fs::write(home.join("fleet.lock"), b"").unwrap();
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

#[test]
fn a_refusal_that_had_to_make_the_lock_says_so() {
    let (dir, home) = short_home();
    std::fs::create_dir(&home).unwrap();
    // A home with a store and no lock yet: the command makes the lock to hold the home.
    std::fs::write(home.join("fleet.sqlite"), b"").unwrap();
    let stray = dir.path().join("store.backup");
    std::fs::write(&stray, b"").unwrap();
    let refused = fleetd(&[
        "rollback", "--home", home.to_str().unwrap(), "--to", stray.to_str().unwrap(), "--export",
        dir.path().join("export").to_str().unwrap(),
    ]);
    assert!(!refused.status.success());
    let said = text(&refused.stderr);
    assert!(home.join("fleet.lock").exists());
    assert!(!said.contains("Nothing was changed."), "{said}");
    assert!(said.contains("fleet.lock") && said.contains("Nothing else was changed;"), "{said}");
}

#[test]
fn current_schema_reports_private_reconciliation_and_credential_replacement() {
    let (_dir, home) = short_home();
    drop(marlotte_engine::Engine::open(&home).unwrap());
    let file = home.join("private/owner.token");
    let legacy = home.join("owner.token");
    std::fs::rename(&file, &legacy).unwrap();
    let upgrade = || fleetd(&["upgrade", "--home", home.to_str().unwrap()]);
    let moved = upgrade();
    assert!(moved.status.success());
    assert!(text(&moved.stdout).contains("private directory"));
    assert!(!text(&moved.stdout).contains("Nothing was changed"));
    assert!(!legacy.exists() && file.is_file());
    std::fs::write(&file, "0".repeat(64)).unwrap();
    let replaced = upgrade();
    assert!(replaced.status.success());
    for output in [&replaced.stdout, &replaced.stderr] {
        assert!(text(output).contains("replaced (mismatch)"));
        assert!(!text(output).contains(&"0".repeat(64)));
    }
}

#[test]
fn a_linked_home_is_rejected_before_lock_chmod_or_store_open() {
    use std::os::unix::fs::PermissionsExt;
    let (dir, home) = short_home();
    let target = dir.path().join("target");
    std::fs::create_dir(&target).unwrap();
    std::fs::set_permissions(&target, std::fs::Permissions::from_mode(0o755)).unwrap();
    std::fs::write(target.join("fleet.sqlite"), b"untouched").unwrap();
    std::os::unix::fs::symlink(&target, &home).unwrap();
    let before = snapshot(&target);
    assert!(marlotte_engine::Engine::open(&home).is_err());
    assert!(marlotte_engine::upgrade::upgrade(&home).is_err());
    assert!(!fleetd(&["upgrade","--home",home.to_str().unwrap()]).status.success());
    assert_eq!(std::fs::metadata(&target).unwrap().permissions().mode() & 0o777, 0o755);
    assert_same(&snapshot(&target), &before, "linked home untouched");
}

/// A home this build's Engine made, taken back to schema 8 and upgraded with the built command: reports 1 and 2 from
/// before the upgrade and 3 to 42 from after, each with a file. Returns the backup.
async fn home_with_later_reports(home: &Path) -> PathBuf {
    let client = EngineClient::at(home);
    let engine = match client.start_if_missing(Some(Path::new(ENGINED))).await.unwrap() {
        Started::Spawned { pid } => Running(pid),
        Started::AlreadyRunning => panic!("an Engine was already running on {}", home.display()),
    };
    stop(&engine, home);
    let reports = |from: u32, to: u32| {
        let conn = rusqlite::Connection::open(home.join("fleet.sqlite")).unwrap();
        for n in from..=to {
            conn.execute("INSERT INTO reports (created_at, note) VALUES (unixepoch() * 1000, 'made up')", []).unwrap();
            std::fs::create_dir_all(home.join(format!("reports/{n}"))).unwrap();
            std::fs::write(home.join(format!("reports/{n}/fleet-log.txt")), format!("files of {n}")).unwrap();
        }
        conn
    };
    reports(1, 2)
        .execute_batch(
            "DROP TABLE page_arrangement; DROP TABLE report_state; DROP TABLE ship_look; DROP TABLE voyage_layout;
             DROP TABLE rule_answer; DROP TABLE rule_work; DROP TABLE rule_plan; DROP TABLE assignment_ship; DROP TABLE ship_rule;
             DROP TABLE decision_draft; DROP TABLE ship_decision;
             DROP TABLE page_access; DROP TABLE page_receipt; DROP TABLE page_version;
             DELETE FROM schema_migrations WHERE id >= 9; PRAGMA user_version = 8;",
        )
        .unwrap();
    let upgraded = fleetd(&["upgrade", "--home", home.to_str().unwrap()]);
    assert!(upgraded.status.success(), "{}", text(&upgraded.stderr));
    drop(reports(3, 42));
    let made = std::fs::read_dir(home.join("upgrade")).unwrap().next().unwrap().unwrap().path();
    made.join("store.backup")
}

fn copy_tree(from: &Path, to: &Path) {
    assert!(Command::new("/bin/cp").arg("-R").arg(from).arg(to).status().unwrap().success());
}

/// The numbers of the report folders at `at`, each checked to hold its own file.
fn report_files(at: &Path) -> Vec<u32> {
    let Ok(entries) = std::fs::read_dir(at) else { return Vec::new() };
    let mut out: Vec<u32> = entries.map(|e| e.unwrap().file_name().to_str().unwrap().parse().unwrap()).collect();
    out.sort();
    for n in &out {
        assert_eq!(std::fs::read_to_string(at.join(format!("{n}/fleet-log.txt"))).unwrap(), format!("files of {n}"));
    }
    out
}

/// SIGKILL at 24 moments spread over a whole rollback. After each, the home has a store, and if it is the old one no
/// later report's folder is beside it. The same command then finishes, with every file in one place or the other.
#[tokio::test]
async fn a_rollback_killed_at_any_moment_is_safe_for_the_old_engine_and_finishes_on_a_rerun() {
    let (dir, home) = short_home();
    let backup = home_with_later_reports(&home).await;
    let at = backup.parent().unwrap().strip_prefix(&home).unwrap().to_owned();
    let run = |home: &Path, export: &Path| {
        let mut command = Command::new(ENGINED);
        command.args(["rollback", "--home"]).arg(home).arg("--to").arg(home.join(&at).join("store.backup"));
        command.arg("--export").arg(export).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        command
    };
    let whole = dir.path().join("whole");
    copy_tree(&home, &whole);
    let since = Instant::now();
    let done = run(&whole, &dir.path().join("whole-export")).output().unwrap();
    let takes = since.elapsed();
    assert!(done.status.success(), "{}", text(&done.stderr));
    let said = text(&done.stdout);
    assert!(said.contains(&format!("were moved to: {}", whole.join(&at).join("reports").display())), "{said}");
    assert!(said.contains("Report numbers: 3, 4, 5"), "{said}");

    for i in 1..=24u32 {
        let (killed, export) = (dir.path().join(format!("k{i}")), dir.path().join(format!("e{i}")));
        copy_tree(&home, &killed);
        let mut child = run(&killed, &export).spawn().unwrap();
        std::thread::sleep(takes * i / 24);
        let _ = child.kill();
        child.wait().unwrap();

        let store = killed.join("fleet.sqlite");
        assert!(store.is_file(), "kill {i}: the home has a store");
        let schema: u32 =
            rusqlite::Connection::open(&store).unwrap().query_row("PRAGMA user_version", [], |row| row.get(0)).unwrap();
        let mut all = report_files(&killed.join("reports"));
        assert!(schema == 11 || all == [1, 2], "kill {i}: schema {schema} beside the folders of {all:?}");
        all.extend(report_files(&killed.join(&at).join("reports")));
        all.sort();
        assert_eq!(all, (1..=42).collect::<Vec<_>>(), "kill {i}: every file is in one place or the other");

        let finished = run(&killed, &export).output().unwrap();
        assert!(finished.status.success(), "kill {i}: {}", text(&finished.stderr));
        assert_eq!(report_files(&killed.join("reports")), [1, 2], "kill {i}");
        assert_eq!(report_files(&killed.join(&at).join("reports")), (3..=42).collect::<Vec<_>>(), "kill {i}");
    }
}

/// `upgrade` prints a command that goes back as it stands, from any folder, on a home whose path needs quoting.
#[tokio::test]
async fn the_rollback_command_an_upgrade_prints_runs_as_printed() {
    let (dir, made) = short_home();
    home_with_later_reports(&made).await;
    let home = dir.path().join("the owner's home");
    copy_tree(&made, &home);
    std::fs::remove_dir_all(home.join("upgrade")).unwrap();
    rusqlite::Connection::open(home.join("fleet.sqlite"))
        .unwrap()
        .execute_batch(
            "DROP TABLE page_arrangement; DROP TABLE report_state; DROP TABLE ship_look; DROP TABLE voyage_layout;
             DROP TABLE rule_answer; DROP TABLE rule_work; DROP TABLE rule_plan; DROP TABLE assignment_ship; DROP TABLE ship_rule;
             DROP TABLE decision_draft; DROP TABLE ship_decision;
             DROP TABLE page_access; DROP TABLE page_receipt; DROP TABLE page_version;
             DELETE FROM schema_migrations WHERE id >= 9; PRAGMA user_version = 8;",
        )
        .unwrap();
    // A home given by a relative path is printed whole.
    let upgraded = Command::new(ENGINED).current_dir(dir.path()).args(["upgrade", "--home", "the owner's home"]).output().unwrap();
    let said = text(&upgraded.stdout);
    assert!(upgraded.status.success(), "{}", text(&upgraded.stderr));
    assert!(said.contains("Do not use the older build's rollback"), "{said}");
    let command = said.lines().find(|line| line.contains(" rollback --home ")).unwrap();
    let back = Command::new("/bin/sh").current_dir("/").args(["-c", command]).output().unwrap();
    assert!(back.status.success(), "{command}\n{}", text(&back.stderr));
    assert!(text(&back.stdout).contains("Rolled the store back to schema 8. Run"), "{}", text(&back.stdout));
    assert!(!text(&back.stdout).contains("WARNING"), "{}", text(&back.stdout));
    let conn = rusqlite::Connection::open(home.join("fleet.sqlite")).unwrap();
    assert_eq!(conn.query_row("PRAGMA user_version", [], |row| row.get::<_, u32>(0)).unwrap(), 8);
}

/// Upgrading again after a rollback says that what was recorded between the two may be missing, and names every store
/// a rollback kept. It reads none of them, so one that cannot be read changes nothing.
#[tokio::test]
async fn an_upgrade_after_a_rollback_names_the_stores_that_rollbacks_kept() {
    use std::os::unix::fs::PermissionsExt;
    const SAYS: &str = "Records made after an earlier upgrade and before its rollback, such as Pages, messages and reports, may not be in the store now. Nothing imports them back. Rollbacks kept the stores they replaced:";
    let (dir, home) = short_home();
    let first = home_with_later_reports(&home).await;
    let upgrade = || {
        let done = fleetd(&["upgrade", "--home", home.to_str().unwrap()]);
        assert!(done.status.success(), "{}", text(&done.stderr));
        text(&done.stdout)
    };
    let rollback = |backup: &Path, export: &str| {
        let (kept, export) = (backup.with_file_name("store.post-upgrade"), dir.path().join(export));
        let done = fleetd(&[
            "rollback", "--home", home.to_str().unwrap(), "--to", backup.to_str().unwrap(), "--export", export.to_str().unwrap(),
        ]);
        assert!(done.status.success(), "{}", text(&done.stderr));
        let said = text(&done.stdout);
        assert!(said.contains(&format!("Export: {}\nUpgraded store kept: {}", export.display(), kept.display())), "{said}");
        kept
    };
    let said = upgrade();
    assert!(!said.contains("may not be in the store now"), "nothing was rolled back: {said}");

    let one = rollback(&first, "e1");
    let said = upgrade();
    assert!(said.starts_with("Upgraded the store from schema 8 to 11.\nBackup: "), "{said}");
    assert!(said.ends_with(&format!("\n{SAYS}\n  {}\n", one.display())), "{said}");
    let second = PathBuf::from(said.lines().find_map(|line| line.strip_prefix("Backup: ")).unwrap());

    let two = rollback(&second, "e2");
    let held = std::fs::read(&one).unwrap();
    std::fs::set_permissions(&one, std::fs::Permissions::from_mode(0o000)).unwrap();
    // Oldest first, to the second: these two can be from the same one.
    let (a, b) = if one < two { (&one, &two) } else { (&two, &one) };
    let both = format!("\n{SAYS}\n  {}\n  {}\n", a.display(), b.display());
    let said = upgrade();
    assert!(said.starts_with("Upgraded the store from schema 8 to 11.") && said.ends_with(&both), "{said}");
    let said = upgrade();
    assert!(said.starts_with("The store is already at schema 11.") && said.ends_with(&both), "{said}");
    std::fs::set_permissions(&one, std::fs::Permissions::from_mode(0o600)).unwrap();
    assert!(std::fs::read(&one).unwrap() == held, "the kept store is as it was");
}
