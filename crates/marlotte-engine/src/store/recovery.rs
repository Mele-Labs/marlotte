//! Runs the restore in `docs/fleet/recovery.md` as written: every `<!-- runbook: NAME -->` block, in order, in
//! `/bin/sh -eu`, against a home a schema 2 Engine left and this Engine then migrated and wrote to.

use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;

use marlotte_engine_api::{Call, Caller, CallerKind};
use rusqlite::{Connection, OpenFlags};
use serde_json::{json, Value};
use time::macros::datetime;

use super::{BACKUPS, MIGRATIONS};
use crate::{Engine, ManualClock};

const RUNBOOK: &str = include_str!("../../../../docs/fleet/recovery.md");

/// The blocks the test runs, in the order the runbook gives them.
const STEPS: &[&str] = &[
    "find-home",
    "check-stopped",
    "set-aside",
    "pick-backup",
    "verify-backup",
    "restore",
    "report-folders",
    "verify-restored",
    "after-backup-list",
    "after-backup-export",
];

/// Each marked shell block of the runbook, by name, in document order.
fn blocks(doc: &str) -> Vec<(String, String)> {
    let mut found = Vec::new();
    let mut lines = doc.lines();
    while let Some(line) = lines.next() {
        let Some(name) = line.strip_prefix("<!-- runbook: ").and_then(|rest| rest.strip_suffix(" -->")) else {
            continue;
        };
        assert_eq!(lines.next(), Some("```sh"), "the block {name} must follow its marker directly");
        let body: Vec<&str> = lines.by_ref().take_while(|line| *line != "```").collect();
        found.push((name.to_owned(), body.join("\n")));
    }
    found
}

/// A store as an Engine at schema 2 leaves it: one report with its folder, two events, a receipt, a remembered
/// key and a setting.
fn schema_2_home(home: &Path) {
    std::fs::create_dir_all(home.join("reports/1")).unwrap();
    std::fs::write(home.join("reports/1/wire_events.ndjson"), "{\"type\":\"before\"}\n").unwrap();
    let conn = Connection::open(home.join("fleet.sqlite")).unwrap();
    for (to, sql) in MIGRATIONS.iter().take_while(|(to, _)| *to <= 2) {
        conn.execute_batch(sql).unwrap();
        conn.pragma_update(None, "user_version", to).unwrap();
    }
    conn.execute_batch(
        "INSERT INTO reports (created_at, note) VALUES (1797408000, 'Before the backup');
         INSERT INTO attachments (report, kind, media_type, bytes, path)
           VALUES (1, 'wire_events', 'application/x-ndjson', 18, 'reports/1/wire_events.ndjson');
         INSERT INTO events (id, at, type, v, data) VALUES ('ev_before_1', 1797408000, 'report.created', 1, '{}');
         INSERT INTO events (id, at, type, v, data) VALUES ('ev_before_2', 1797408001, 'settings.changed', 1, '{}');
         INSERT INTO receipts (id, at, op, v, caller, outcome) VALUES ('rc_before', 1797408000, 'reports.create', 1, 'person:owner', 'ok');
         INSERT INTO idempotency (caller_kind, caller_id, key, op, v, at, reply, call)
           VALUES ('person', 'owner', 'k-before', 'reports.create', 1, 1797408000, '{}', '{}');
         INSERT INTO settings (key, value) VALUES ('before', '\"kept\"');",
    )
    .unwrap();
}

fn first_mate() -> Caller {
    Caller::socket(CallerKind::Agent, "first-mate", Some(501))
}

fn owner() -> Caller {
    Caller::socket(CallerKind::Person, "owner", Some(501))
}

fn record(engine: &Engine, key: &str, input: Value) -> String {
    let reply = engine.dispatch(Call::new("voyage.record", input).with_idempotency_key(key), &first_mate());
    assert!(reply.ok, "{key}: {:?}", reply.error);
    reply.result.unwrap()["id"].as_str().unwrap().to_owned()
}

fn read_only(path: &Path) -> Connection {
    Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap()
}

fn one<T: rusqlite::types::FromSql>(conn: &Connection, sql: &str) -> T {
    conn.query_row(sql, [], |row| row.get(0)).unwrap()
}

fn sha256(path: &Path) -> Vec<u8> {
    use sha2::{Digest, Sha256};
    Sha256::digest(std::fs::read(path).unwrap()).to_vec()
}

/// The runbook's blocks, run as one recovery shell with nothing but the system's own tools on `PATH`.
fn run_runbook(user_home: &Path, home: &Path) -> String {
    let found = blocks(RUNBOOK);
    let names: Vec<&str> = found.iter().map(|(name, _)| name.as_str()).collect();
    assert_eq!(names, STEPS, "the runbook's marked blocks, in order");
    let script: String = found.iter().map(|(_, body)| format!("{body}\n")).collect();
    let out = Command::new("/bin/sh")
        .args(["-eu", "-c", &script])
        .env_clear()
        .env("PATH", "/usr/bin:/bin")
        .env("HOME", user_home)
        .env("MARLOTTE_FLEET_HOME", home)
        .output()
        .unwrap();
    let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
    assert!(out.status.success(), "the runbook failed:\n{text}");
    text
}

#[test]
fn the_runbook_puts_back_the_backup_and_exports_what_came_after() {
    let dir = tempfile::tempdir().unwrap();
    let home = dir.path().join("h");
    schema_2_home(&home);

    // This Engine backs the store up, migrates it to the journal, and records work after the backup. A crew build's
    // Engine refuses the old store, changing nothing, and its migration runs as `upgrade`'s last step instead.
    // The migrating connection stays open, without a checkpoint on close, so the migration stays in the log as the
    // Engine's own would.
    #[cfg(crew_messaging)]
    let migrated = {
        let before = std::fs::read(home.join("fleet.sqlite")).unwrap();
        let refused = Engine::open(&home).err().expect("a crew Engine refuses a schema 2 store");
        assert_eq!(refused.details["reason"], "upgrade_required", "{}", refused.message);
        assert_eq!(std::fs::read(home.join("fleet.sqlite")).unwrap(), before);
        let conn = super::open_upgrading(&home.join("fleet.sqlite")).unwrap();
        conn.set_db_config(rusqlite::config::DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, true).unwrap();
        conn
    };
    let clock = Arc::new(ManualClock::new(datetime!(2026-12-16 09:00:00 UTC)));
    let engine = Engine::open_with_clock(&home, clock.clone()).unwrap();
    let voyage = json!({
        "voyage": "r1", "kind": "voyage", "level": "recorded", "occurred_at": "2026-12-16T08:30:00Z",
        "body": { "title": "Voyage journal", "goal": "Record the dogfood Voyage", "status": "open" },
    });
    let assignment = json!({
        "voyage": "r1", "kind": "assignment", "level": "recorded",
        "body": {
            "step": "R1", "branch": "engine/r1-voyage-journal", "baseline": "73a1da8",
            "holder": { "role": "engine", "alias": "engine-r1", "provider": "Claude", "harness": "Claude Code" },
        },
    });
    let ids = [record(&engine, "k-voyage", voyage), record(&engine, "k-assignment", assignment)];
    let report = engine.dispatch(
        Call::new("reports.create", json!({
            "build": { "version": "0.1.0", "channel": "dev", "commit": "b0c6c44" },
            "note": "After the backup", "wire_events": "{\"type\":\"after\"}\n",
        }))
        .with_idempotency_key("k-after"),
        &owner(),
    );
    assert!(report.ok, "{:?}", report.error);
    assert_eq!(report.result.unwrap()["report"], 2);
    assert!(home.join("reports/2").is_dir());
    // The Engine stops the way a killed one does: the work after the backup is still only in the write-ahead log.
    let holder = Connection::open(home.join("fleet.sqlite")).unwrap();
    holder.set_db_config(rusqlite::config::DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, true).unwrap();
    assert_eq!(one::<i64>(&holder, "SELECT count(*) FROM voyage_entries"), 2);
    drop(engine);
    drop(holder);
    #[cfg(crew_messaging)]
    drop(migrated);
    assert!(home.join("fleet.sqlite-wal").is_file());

    let made: Vec<PathBuf> = std::fs::read_dir(home.join(BACKUPS)).unwrap().map(|e| e.unwrap().path()).collect();
    assert_eq!(made.len(), 1, "{made:?}");
    let backup = &made[0];
    assert!(backup.file_name().unwrap().to_str().unwrap().starts_with("fleet-schema2-"));

    let output = run_runbook(dir.path(), &home);

    // The restored store is the backup, byte for byte, at schema 2, whole, with the work from before it.
    let restored = home.join("fleet.sqlite");
    assert_eq!(sha256(&restored), sha256(backup));
    assert!(!home.join("fleet.sqlite-wal").exists());
    let conn = read_only(&restored);
    assert_eq!(one::<u32>(&conn, "PRAGMA user_version"), 2);
    assert_eq!(one::<String>(&conn, "PRAGMA integrity_check"), "ok");
    assert_eq!(one::<String>(&conn, "SELECT group_concat(number) FROM reports"), "1");
    assert_eq!(one::<String>(&conn, "SELECT group_concat(id) FROM (SELECT id FROM events ORDER BY seq)"), "ev_before_1,ev_before_2");
    assert_eq!(one::<String>(&conn, "SELECT group_concat(key) FROM idempotency"), "k-before");
    assert_eq!(one::<String>(&conn, "SELECT value FROM settings WHERE key = 'before'"), "\"kept\"");
    // Nothing from after the backup.
    assert_eq!(one::<i64>(&conn, "SELECT count(*) FROM sqlite_master WHERE name = 'voyage_entries'"), 0);
    assert_eq!(one::<i64>(&conn, "SELECT count(*) FROM receipts WHERE id <> 'rc_before'"), 0);
    drop(conn);

    // The set-aside store kept everything, and the report folder after the backup moved beside it.
    let aside: Vec<PathBuf> = std::fs::read_dir(&home)
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.file_name().unwrap().to_str().unwrap().starts_with("set-aside-"))
        .collect();
    assert_eq!(aside.len(), 1, "{aside:?}");
    let aside = &aside[0];
    assert!(home.join("reports/1/wire_events.ndjson").is_file());
    assert!(!home.join("reports/2").exists());
    assert!(aside.join("reports/2").is_dir());
    assert!(aside.join("fleet.sqlite-wal").is_file());
    assert_eq!(one::<u32>(&read_only(&aside.join("fleet.sqlite")), "PRAGMA user_version"), super::LATEST);
    // The journal entries are in the log alone, so the export below can only find them by reading it.
    let main_file_alone = Connection::open_with_flags(
        format!("file:{}?immutable=1", aside.join("fleet.sqlite").display()),
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_URI,
    )
    .unwrap();
    assert_eq!(one::<i64>(&main_file_alone, "SELECT count(*) FROM sqlite_master WHERE name = 'voyage_entries'"), 0);
    drop(main_file_alone);

    // The runbook's list counts the work after the backup, and its export holds every journal entry with its key.
    for line in ["voyage_entries|2", "reports|1", "idempotency|3", "settings|0"] {
        assert!(output.lines().any(|l| l == line), "{line} missing from:\n{output}");
    }
    assert!(output.lines().any(|l| l.starts_with("key|agent:first-mate|k-voyage|voyage.record|")), "{output}");
    let exported: Vec<Value> =
        serde_json::from_str(&std::fs::read_to_string(aside.join("after-backup-entries.json")).unwrap()).unwrap();
    let got: Vec<(&str, &str, &str)> = exported
        .iter()
        .map(|e| (e["id"].as_str().unwrap(), e["idempotency_key"].as_str().unwrap(), e["caller"].as_str().unwrap()))
        .collect();
    assert_eq!(got, [(ids[0].as_str(), "k-voyage", "agent:first-mate"), (ids[1].as_str(), "k-assignment", "agent:first-mate")]);
    assert_eq!(exported[0]["occurred_at"], "2026-12-16T08:30:00Z");
    assert_eq!(exported[0]["call"]["op"], "voyage.record");
    assert_eq!(exported[0]["body"]["title"], "Voyage journal");

    // Moving forward again, each entry is recorded again from its export, with its caller and key, under a new id.
    // A crew build refuses the restored store too, until it is migrated as `upgrade` does.
    #[cfg(crew_messaging)]
    {
        assert_eq!(Engine::open(&home).err().expect("refused").details["reason"], "upgrade_required");
        super::open_upgrading(&home.join("fleet.sqlite")).unwrap();
    }
    let engine = Engine::open_with_clock(&home, clock).unwrap();
    for entry in &exported {
        let mut input = entry["call"]["input"].clone();
        input["occurred_at"] = entry["occurred_at"].clone();
        let id = record(&engine, entry["idempotency_key"].as_str().unwrap(), input);
        assert_ne!(id, entry["id"].as_str().unwrap());
    }
}
