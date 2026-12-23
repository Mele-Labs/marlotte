//! U2-U12 of the crew-messaging plan (§5, U table), against disposable homes. U1, the lock, is held by
//! `marlotte-fleetd` and tested there. The tests move a store from 8, the schema before the Pages, rules and places tables, to 11, and
//! `every_schema_upgrade_starts_from_reaches_11_and_rolls_back` moves stores at 4, 5, 6, 7, 9 and 10 there too.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use rusqlite::Connection;
use serde_json::Value;

use super::super::{LATEST, MIGRATIONS};
use super::*;

/// The schema the U-tests upgrade from: 8, the crew structure's. An Engine's start refuses a store below 11 that
/// holds anything, so `upgrade` is the way forward from each of 4 to 10.
fn previous() -> u32 {
    8
}

/// Applies this build's migrations up to `to`, with the ledger rows each writes from 6 on.
fn migrate_to(conn: &Connection, to: u32) {
    for (at, sql) in MIGRATIONS.iter().take_while(|(at, _)| *at <= to) {
        conn.execute_batch(sql).unwrap();
        if *at >= super::super::LEDGER {
            super::super::record_migration(conn, *at).unwrap();
        }
        conn.pragma_update(None, "user_version", at).unwrap();
    }
}

/// A home with a store at [`previous`].
fn home_at_previous() -> (tempfile::TempDir, PathBuf) {
    home_at(previous())
}

/// A home with a store at `from`, as an Engine left it: WAL mode, a record in every table, and from 5 the owner
/// row with its token beside the store.
fn home_at(from: u32) -> (tempfile::TempDir, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let home = dir.path().join("home");
    fs::create_dir(&home).unwrap();
    let conn = Connection::open(home.join(STORE)).unwrap();
    conn.pragma_update(None, "journal_mode", "WAL").unwrap();
    migrate_to(&conn, from);
    conn.execute_batch(
        "INSERT INTO reports (created_at, note) VALUES (1, 'before');
         INSERT INTO attachments (report, kind, media_type, bytes, path) VALUES (1, 'log', 'text/plain', 3, 'a/log');
         INSERT INTO events (id, at, type, v, data) VALUES ('ev_1', 1, 'report.created', 1, '{}');
         INSERT INTO receipts (id, at, op, v, caller, outcome) VALUES ('rc_1', 1, 'reports.create', 1, 'person:owner', 'ok');
         INSERT INTO idempotency (caller_kind, caller_id, key, op, v, at, reply) VALUES ('person', 'owner', 'k1', 'x', 1, 1, '{}');
         INSERT INTO settings (key, value) VALUES ('retention_days', '90');
         INSERT INTO meta (key, value) VALUES ('report_counter', 1);",
    )
    .unwrap();
    if from >= 4 {
        conn.execute_batch(&entry("ve_1", "k1")).unwrap();
    }
    // A crew store at 5 has its owner row and the token beside it, as the Engine's start settled them.
    if from >= 5 {
        let token = crate::registry::new_token().unwrap();
        crate::registry::insert_owner(&conn, &token).unwrap();
        fs::write(home.join("owner.token"), &token).unwrap();
        std::fs::set_permissions(home.join("owner.token"), std::os::unix::fs::PermissionsExt::from_mode(0o600)).unwrap();
    }
    (dir, home)
}

fn entry(id: &str, key: &str) -> String {
    format!(
        "INSERT INTO voyage_entries (id, voyage, kind, level, trust, caller_kind, caller_id, occurred_at, recorded_at,
             refs, body, key, call)
         VALUES ('{id}', 'crew-messaging', 'voyage', 'recorded', 'asserted', 'agent', 'a', 1, 1, '[]', '{{}}', '{key}', '{{}}')"
    )
}

/// Every file under `dir` and its bytes.
fn snapshot(dir: &Path) -> BTreeMap<PathBuf, Vec<u8>> {
    let mut out = BTreeMap::new();
    let mut stack = vec![dir.to_owned()];
    while let Some(at) = stack.pop() {
        for entry in fs::read_dir(&at).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                stack.push(path);
            } else {
                out.insert(path.strip_prefix(dir).unwrap().to_owned(), fs::read(&path).unwrap());
            }
        }
    }
    out
}

/// Asserts the two snapshots are byte-identical, naming the files that differ rather than printing them.
#[track_caller]
fn assert_same(after: &BTreeMap<PathBuf, Vec<u8>>, before: &BTreeMap<PathBuf, Vec<u8>>, what: &str) {
    let differ: Vec<_> = before
        .keys()
        .chain(after.keys())
        .filter(|path| before.get(*path) != after.get(*path))
        .map(|path| format!("{} ({:?} -> {:?} bytes)", path.display(), before.get(path).map(Vec::len), after.get(path).map(Vec::len)))
        .collect();
    assert!(differ.is_empty(), "{what}: {differ:?}");
}

fn version(path: &Path) -> u32 {
    schema(&read_only(path).unwrap()).unwrap()
}

fn upgrades(home: &Path) -> Vec<PathBuf> {
    match fs::read_dir(home.join(UPGRADES)) {
        Ok(entries) => entries.map(|e| e.unwrap().path()).collect(),
        Err(_) => Vec::new(),
    }
}

fn upgraded(home: &Path) -> (PathBuf, Value) {
    let Upgrade::Upgraded { from, to, backup, manifest } = upgrade(home).unwrap() else { panic!("not upgraded") };
    assert_eq!((from, to), (previous(), LATEST));
    (backup, serde_json::from_slice(&fs::read(manifest).unwrap()).unwrap())
}

/// The scratch home a stop names, if it says it was removed.
fn removed_scratch(message: &str) -> Option<PathBuf> {
    let start = message.find("the scratch home ")? + "the scratch home ".len();
    let end = message[start..].find(" was removed")? + start;
    Some(PathBuf::from(&message[start..end]))
}

#[test]
fn the_backup_is_verified_and_recorded_before_the_store_migrates() {
    let (_dir, home) = home_at_previous();
    let (backup, manifest) = upgraded(&home);
    assert_eq!(version(&home.join(STORE)), LATEST);
    assert_eq!(version(&backup), previous());
    assert_eq!(manifest["store_backup_sha256"], sha256_file(&backup).unwrap());
    // 882a95a's rollback goes ahead on a manifest with this key, and refuses one without it.
    assert!(manifest.get("backup_sha256").is_none());
    assert_eq!(manifest["from"], previous());
    assert_eq!(manifest["to"], LATEST);
    assert_eq!(manifest["tables"]["reports"]["rows"], 1);
    assert_eq!(manifest["tables"]["reports"]["max_rowid"], 1);
    assert_eq!(manifest["tables"]["settings"]["rows"], 1);
    let conn = Connection::open(home.join(STORE)).unwrap();
    let note: String = conn.query_row("SELECT note FROM reports", [], |r| r.get(0)).unwrap();
    assert_eq!(note, "before");
}

#[test]
fn u2_a_store_that_fails_its_integrity_check_stops_before_any_backup() {
    let (_dir, home) = home_at_previous();
    Connection::open(home.join(STORE))
        .unwrap()
        .execute_batch(
            "CREATE TABLE t (a, b); CREATE INDEX t_a ON t (a);
             INSERT INTO t VALUES (1, 'x'), (2, 'y'), (3, 'z');
             PRAGMA writable_schema = ON;
             UPDATE sqlite_master SET sql = 'CREATE INDEX t_a ON t (b)' WHERE name = 't_a';
             PRAGMA writable_schema = OFF;",
        )
        .unwrap();
    let before = snapshot(&home);
    let error = upgrade(&home).unwrap_err();
    assert!(error.contains("integrity check") && error.contains("Nothing was changed."), "{error}");
    assert_same(&snapshot(&home), &before, "the home is untouched");
}

#[test]
fn u3_a_backup_whose_write_fails_after_the_copy_is_removed_and_the_home_is_untouched() {
    let (_dir, home) = home_at_previous();
    let before = snapshot(&home);
    let error = upgrade_with(&home, &Faults { backup_write: true, ..Faults::default() }).unwrap_err();
    assert!(error.starts_with(STOPPED) && error.contains("could not write the backup"), "{error}");
    assert_same(&snapshot(&home), &before, "no partial backup, no upgrade folder");
    assert_eq!(version(&home.join(STORE)), previous());
}

#[test]
fn u4_a_backup_that_differs_in_any_table_stops_the_upgrade_and_removes_the_scratch_home() {
    let mut tampers = vec![
        "UPDATE settings SET value = '7'",
        "DELETE FROM idempotency",
        "INSERT INTO meta VALUES ('x', 1)",
        // The schema itself, not only the rows (review S1).
        "DROP INDEX events_at",
    ];
    // The append-only guard on Voyage entries exists from schema 4, the store a crew build upgrades.
    if previous() >= 4 {
        tampers.push("DROP TRIGGER voyage_entries_never_change");
    }
    for tamper in tampers {
        let (_dir, home) = home_at_previous();
        let before = snapshot(&home);
        let error = upgrade_with(&home, &Faults { tamper: Some(tamper), ..Faults::default() }).unwrap_err();
        assert!(error.starts_with(STOPPED), "{tamper}: {error}");
        assert!(error.contains("differs"), "{tamper}: {error}");
        let scratch = removed_scratch(&error).expect("names the scratch home");
        assert!(scratch.starts_with(std::env::temp_dir()), "{tamper}: {}", scratch.display());
        assert!(!scratch.exists(), "{tamper}: no copy of the records is left in {}", scratch.display());
        assert_same(&snapshot(&home), &before, "{tamper}: the home is byte-identical");
    }
}

#[test]
fn u5_a_scratch_restore_that_cannot_open_stops_the_upgrade() {
    let (_dir, home) = home_at_previous();
    let before = snapshot(&home);
    let error = upgrade_with(&home, &Faults { scratch_unreadable: true, ..Faults::default() }).unwrap_err();
    assert!(error.starts_with(STOPPED), "{error}");
    let scratch = removed_scratch(&error).expect("names the scratch home");
    assert!(!scratch.exists(), "no copy of the records is left in {}", scratch.display());
    assert_same(&snapshot(&home), &before, "unchanged");
}

#[test]
fn u6_a_migration_that_fails_inside_its_transaction_leaves_the_old_schema_and_a_rerun_verifies_again() {
    // A failure, not a crash: that a crash mid-migration leaves the old schema is SQLite's atomic commit, which
    // this test does not exercise.
    let (_dir, home) = home_at_previous();
    // A table in the way of the last migration, so it fails inside its transaction.
    let last = MIGRATIONS[MIGRATIONS.len() - 1].1;
    let start = last.find("CREATE TABLE ").unwrap() + "CREATE TABLE ".len();
    let table = last[start..].split_whitespace().next().unwrap();
    let conn = Connection::open(home.join(STORE)).unwrap();
    conn.execute_batch(&format!("CREATE TABLE {table} (x)")).unwrap();
    drop(conn);

    let error = upgrade(&home).unwrap_err();
    assert!(error.contains("Nothing was changed") && error.contains("run upgrade again"), "{error}");
    assert_eq!(version(&home.join(STORE)), previous(), "one transaction: nothing of it stayed");
    assert_eq!(upgrades(&home).len(), 1, "the verified backup and its manifest stay");

    Connection::open(home.join(STORE)).unwrap().execute_batch(&format!("DROP TABLE {table}")).unwrap();
    upgraded(&home);
    assert_eq!(version(&home.join(STORE)), LATEST);
    assert_eq!(upgrades(&home).len(), 2, "the rerun verified a backup of its own");
}

#[test]
fn u7_an_upgrade_rerun_on_an_upgraded_store_says_so_and_backs_up_nothing() {
    let (_dir, home) = home_at_previous();
    upgraded(&home);
    let before = snapshot(&home);
    assert!(matches!(upgrade(&home).unwrap(), Upgrade::Current(v) if v == LATEST));
    assert_same(&snapshot(&home), &before, "no second backup");
}

#[test]
fn a_store_from_a_newer_engine_or_no_store_is_refused_untouched() {
    let (_dir, home) = home_at_previous();
    Connection::open(home.join(STORE)).unwrap().pragma_update(None, "user_version", LATEST + 1).unwrap();
    let before = snapshot(&home);
    let error = upgrade(&home).unwrap_err();
    assert!(error.contains("newer than this Engine knows") && error.contains("Nothing was changed."), "{error}");
    assert_same(&snapshot(&home), &before, "unchanged");

    let empty = tempfile::tempdir().unwrap();
    assert!(upgrade(empty.path()).unwrap_err().contains("There is no store"));
    assert!(snapshot(empty.path()).is_empty());
}

/// Writes a record in every table the upgrade left, and changes a setting and an old report. The crew build's
/// owner row is written by the migration itself, so it is changed rather than added.
fn write_after_upgrade(home: &Path) {
    write_up_to_schema_8(home);
    Connection::open(home.join(STORE))
        .unwrap()
        .execute_batch(
            r#"INSERT INTO page_version (ship, page, revision, content, saved_by, saved_at)
                 VALUES ('marlotte', 'pg_1', 1, '{"title":"Kept"}', 'person:owner', 4);
             INSERT INTO page_access (ship, page, revision, binding, epoch, allowed) VALUES ('marlotte', 'pg_1', 1, 'bd_1', 1, 1);
             INSERT INTO page_receipt (key, receipt, recorded_at, writer, call, result)
                 VALUES ('k', 'rc_2', 4, 'person:owner', '{}', '{}');
             INSERT INTO ship_decision (ship, decision, revision, content, saved_by, receipt, saved_at) VALUES ('marlotte', 'd', 1, '{"decision":"d","revision":1}', 'person:owner', 'rc_2', 4);
             INSERT INTO decision_draft (id, ship, decision, base, content, drafted_by, binding, receipt, drafted_at)
                 VALUES ('dd_1', 'marlotte', 'd', 1, '{"decision":"d","base":1}', 'agent:a', 'bd_1', 'rc_2', 4);
             INSERT INTO ship_rule (ship, rule, revision, content, saved_by, saved_at) VALUES ('marlotte', 'r', 1, '{}', 'person:owner', 4);
             INSERT INTO assignment_ship (assignment, ship) VALUES ('ve_2', 'marlotte');
             INSERT INTO rule_plan (ship, assignment, revision, content, saved_by, saved_at) VALUES ('marlotte', 've_2', 1, '{}', 'person:owner', 4);
             INSERT INTO rule_work (ship, assignment, exact, touched, content, submitted_by, binding, submitted_at)
                 VALUES ('marlotte', 've_2', 'e', 't', '{}', 'agent:a', 'bd_1', 4);
             INSERT INTO rule_answer (id, ship, assignment, rule, asks, basis, outcome, content, answered_by, receipt, answered_at)
                 VALUES ('ra_1', 'marlotte', 've_2', 'r', 'q', 'b', 'holds', '{}', 'person:owner', 'rc_2', 4);"#,
        )
        .unwrap();
}

/// A record in every table a store at 8 has, beside those [`home_at`] wrote.
fn write_up_to_schema_8(home: &Path) {
    let conn = Connection::open(home.join(STORE)).unwrap();
    conn.execute_batch(&format!(
        "INSERT INTO reports (created_at, note) VALUES (2, 'after');
         UPDATE reports SET expired_at = 3, expired_note = 'aged' WHERE number = 1;
         INSERT INTO attachments (report, kind, media_type, bytes, path) VALUES (2, 'log', 'text/plain', 3, 'b/log');
         INSERT INTO events (id, at, type, v, data) VALUES ('ev_2', 2, 'report.created', 1, '{{}}');
         INSERT INTO receipts (id, at, op, v, caller, outcome) VALUES ('rc_2', 2, 'reports.create', 1, 'person:owner', 'ok');
         INSERT INTO idempotency (caller_kind, caller_id, key, op, v, at, reply) VALUES ('person', 'owner', 'k2', 'x', 1, 2, '{{}}');
         UPDATE settings SET value = '30' WHERE key = 'retention_days';
         INSERT INTO meta (key, value) VALUES ('later', 2);
         {};",
        entry("ve_2", "k2")
    ))
    .unwrap();
    #[cfg(crew_messaging)]
    conn.execute_batch(&format!(
        "UPDATE crew_owner SET token_sha256 = '{h}', made_at = 2;
         INSERT INTO crew_owner_replaced (at, reason) VALUES (2, 'mismatch');
         INSERT INTO crew_role (id, ship, name, title, registered_by, registered_at)
             VALUES ('cr_1', 'marlotte', 'first-mate', 'First mate', 'person:owner', 2);
         INSERT INTO crew_claim (id, role, provider, harness, label, token_sha256, claimed_by, claimed_at, state, decided_at)
             VALUES ('cl_1', 'cr_1', 'claude', 'claude-code', 's', '{h}', 'agent:s', 2, 'bound', 2);
         INSERT INTO crew_binding (id, role, epoch, claim, token_sha256, provider, harness, label, bound_at)
             VALUES ('bd_1', 'cr_1', 1, 'cl_1', '{h}', 'claude', 'claude-code', 's', 2);
         INSERT INTO crew_thread (id, subject, scope_kind, ship, opened_by, opened_at)
             VALUES ('th_1', 'Hello', 'ship', 'marlotte', 'owner', 2);
         INSERT INTO crew_thread_party (thread, party) VALUES ('th_1', 'owner');
         INSERT INTO crew_message (id, thread, seq, from_party, kind, body, refs, key, canonical, posted_at)
             VALUES ('ms_1', 'th_1', 1, 'owner', 'proposal', 'Go?', '[]', 'k', '{{}}', 2);
         INSERT INTO crew_message_state (message, party) VALUES ('ms_1', 'cr_1');
         INSERT INTO crew_agreement (message, agreed_by, agreed_at) VALUES ('ms_1', 'person:owner', 3);
         INSERT INTO authority_authorization (id, role, capability, scope, mode, kind, source, granted_by, reason, created_at)
             VALUES ('au_1', 'cr_1', 'external.merge', 'ship:marlotte', 'automatic', 'one_time', 'request', 'person:owner', 'r', 3);
         INSERT INTO authority_consumed (authorization, receipt, at) VALUES ('au_1', 'rc_2', 3);
         INSERT INTO authority_request (id, kind, role, capability, scope, reason, not_after, state, decided_by, decided_at, created_at)
             VALUES ('rq_1', 'capability', 'cr_1', 'external.merge', 'ship:marlotte', 'r', 9, 'allowed', 'person:owner', 3, 2);
         INSERT INTO authority_use (id, authorization, role, binding, capability, scope, subject, subject_digest, receipt, created_at)
             VALUES ('us_1', 'au_1', 'cr_1', 'bd_1', 'external.merge', 'ship:marlotte', '{{}}', 'd', 'rc_2', 3);
         INSERT INTO authority_outcome (use_id, outcome, refs, receipt, recorded_at) VALUES ('us_1', 'succeeded', '[]', 'rc_2', 3);
         INSERT INTO authority_usage (authorization, session, amount, unit, source, recorded_at)
             VALUES ('au_1', 's', 1, 'usd_cents', 'host', 3);
         INSERT INTO authority_log (at, kind, role, actor, data) VALUES (3, 'grant', 'cr_1', 'person:owner', '{{}}');
         INSERT INTO authority_consequential_path (ship, path, added_by, added_at) VALUES ('marlotte', 'docs/', 'person:owner', 3);
         INSERT INTO crew_structure (ship, revision, roles, set_by, set_at) VALUES ('marlotte', 1, 1, 'person:owner', 3);
         INSERT INTO crew_structure_role (ship, revision, role, responsibilities) VALUES ('marlotte', 1, 'cr_1', 'Ships');",
        h = "c".repeat(64)
    ))
    .unwrap();
}

#[test]
fn u10_every_record_written_after_the_upgrade_is_in_the_checked_export() {
    for from in [6, 7, previous()] {
        let (dir, home) = home_at(from);
        let Upgrade::Upgraded { backup, .. } = upgrade(&home).unwrap() else { panic!("{from}: not upgraded") };
        write_after_upgrade(&home);
        let export = dir.path().join("export");

        let Rollback::RolledBack { schema: restored, export: at, kept, .. } = rollback(&home, &backup, &export).unwrap() else {
            panic!("not rolled back")
        };
        assert_eq!((restored, at.as_path()), (from, export.as_path()));
        assert_eq!(version(&home.join(STORE)), from);
        assert_eq!(version(&kept), LATEST, "the post-upgrade store is kept");

        let manifest: Value = serde_json::from_slice(&fs::read(export.join(MANIFEST)).unwrap()).unwrap();
        let tables = manifest["tables"].as_object().unwrap();
        let all = super::tables(&read_only(&kept).unwrap()).unwrap();
        assert_eq!(tables.keys().cloned().collect::<Vec<_>>(), all, "a file for every table");
        for (table, entry) in tables {
            let bytes = fs::read(export.join(entry["file"].as_str().unwrap())).unwrap();
            assert_eq!(entry["sha256"], hex(&Sha256::digest(&bytes)), "{table}");
            assert_eq!(entry["rows"], bytes.split(|b| *b == b'\n').filter(|l| !l.is_empty()).count(), "{table}");
        }
        let rows = |table: &str| -> Vec<Value> {
            fs::read_to_string(export.join(format!("{table}.jsonl")))
                .unwrap()
                .lines()
                .map(|l| serde_json::from_str(l).unwrap())
                .collect()
        };
        let notes: Vec<_> = rows("reports").iter().map(|r| r["note"].clone()).collect();
        assert_eq!(notes.len(), 2, "the new report and the old one changed since: {notes:?}");
        assert_eq!(rows("settings")[0]["value"], "30", "the changed setting");
        for table in ["attachments", "events", "idempotency", "meta", "voyage_entries"] {
            assert_eq!(rows(table).len(), 1, "{table}: only what came after");
        }
        // Schema 7 adds columns to receipts, so from 6 the whole table is exported: the old receipt and the new one.
        #[cfg(not(crew_messaging))]
        assert_eq!(rows("receipts").len(), 1, "receipts: only what came after");
        #[cfg(crew_messaging)]
        assert_eq!(rows("receipts").len(), if from < 7 { 2 } else { 1 }, "{from}: receipts, whole where its columns changed");
        #[cfg(crew_messaging)]
        for table in [
            "crew_owner", "crew_owner_replaced", "crew_role", "crew_claim", "crew_binding", "crew_thread", "crew_thread_party", "crew_message",
            "crew_message_state", "crew_agreement", "authority_authorization", "authority_consumed", "authority_request",
            "authority_use", "authority_outcome", "authority_usage", "authority_log", "authority_consequential_path",
            "crew_structure", "crew_structure_role", "page_version", "page_access", "page_receipt",
            "ship_decision", "decision_draft", "ship_rule", "assignment_ship", "rule_plan", "rule_work", "rule_answer",
        ] {
            assert_eq!(rows(table).len(), 1, "{table}");
        }
        // Restored exactly to the backup.
        assert_eq!(summarize(&read_only(&home.join(STORE)).unwrap()), summarize(&read_only(&backup).unwrap()));
    }
}

#[test]
fn u8_a_rollback_with_no_manifest_refuses_and_changes_nothing() {
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    let export = dir.path().join("export");
    fs::remove_file(backup.parent().unwrap().join(MANIFEST)).unwrap();
    let before = snapshot(&home);
    let error = rollback(&home, &backup, &export).unwrap_err();
    assert!(error.contains("No upgrade manifest") && error.contains("Nothing was changed."), "{error}");

    // A file outside the home's upgrade folder is no backup of an upgrade either.
    let elsewhere = dir.path().join("other.sqlite");
    fs::copy(&backup, &elsewhere).unwrap();
    assert!(rollback(&home, &elsewhere, &export).unwrap_err().contains("No upgrade manifest"));
    assert_same(&snapshot(&home), &before, "unchanged");
    assert!(!export.exists());
}

#[test]
fn a_rollback_refuses_a_backup_that_changed_since_the_upgrade() {
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    Connection::open(&backup).unwrap().execute_batch("DELETE FROM settings").unwrap();
    let before = snapshot(&home);
    let error = rollback(&home, &backup, &dir.path().join("export")).unwrap_err();
    assert!(error.contains("not the") && error.contains("Nothing was changed."), "{error}");
    assert_same(&snapshot(&home), &before, "unchanged");
}

/// Opening the backup replays a journal beside it: this one is a real hot journal, which would cut it to 0 bytes.
#[test]
fn a_rollback_refuses_a_backup_with_a_journal_beside_it_before_opening_it() {
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    write_after_upgrade(&home);
    let export = dir.path().join("export");
    // A journal's header for a database that was empty when its transaction began: magic, then no pages to restore.
    let mut journal = vec![0u8; 512];
    journal[..8].copy_from_slice(&[0xd9, 0xd5, 0x05, 0xf9, 0x20, 0xa1, 0x63, 0xd7]);
    journal[20..24].copy_from_slice(&512u32.to_be_bytes());
    journal[24..28].copy_from_slice(&4096u32.to_be_bytes());
    let copy = dir.path().join("opened.backup");
    fs::copy(&backup, &copy).unwrap();
    fs::write(dir.path().join("opened.backup-journal"), &journal).unwrap();
    let _ = read_only(&copy).and_then(|c| schema(&c).map_err(|e| e.message));
    assert_eq!(fs::metadata(&copy).unwrap().len(), 0, "the journal is one SQLite replays");

    for kind in ["journal", "wal"] {
        let stray = PathBuf::from(format!("{}-{kind}", backup.display()));
        fs::write(&stray, &journal).unwrap();
        let before = snapshot(&home);
        let why = rollback(&home, &backup, &export).unwrap_err();
        assert!(why.contains(&format!("store.backup-{kind} is beside the backup")), "{why}");
        assert!(why.ends_with("Nothing was changed."), "{why}");
        assert_same(&snapshot(&home), &before, "the refusal left every file as it was");
        assert!(!export.exists());
        // What the message says to do.
        fs::rename(&stray, dir.path().join(format!("aside-{kind}"))).unwrap();
    }
    rollback(&home, &backup, &export).unwrap();
    assert_eq!(version(&home.join(STORE)), previous());
}

#[test]
fn u9_an_export_that_fails_its_check_stops_before_the_restore() {
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    write_after_upgrade(&home);
    let export = dir.path().join("export");
    let before = snapshot(&home);
    let error = rollback_with(&home, &backup, &export, &Faults { export_changed: true, ..Faults::default() }).unwrap_err();
    assert!(error.starts_with("Rollback stopped") && error.contains(&format!("still at schema {LATEST}")), "{error}");
    assert_same(&snapshot(&home), &before, "unchanged");
    assert!(!export.exists(), "the failed export is removed");

    // An export folder that already holds something is never written over.
    fs::create_dir(&export).unwrap();
    fs::write(export.join("mine.txt"), "keep").unwrap();
    assert!(rollback(&home, &backup, &export).unwrap_err().contains("not empty"));
    assert_eq!(fs::read_to_string(export.join("mine.txt")).unwrap(), "keep");
    assert_same(&snapshot(&home), &before, "unchanged");
}

#[test]
fn u12_a_second_rollback_sees_it_was_done_and_changes_nothing() {
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    write_after_upgrade(&home);
    let export = dir.path().join("export");
    rollback(&home, &backup, &export).unwrap();
    let (home_before, export_before) = (snapshot(&home), snapshot(&export));
    let Rollback::Already { schema: at, .. } = rollback(&home, &backup, &export).unwrap() else { panic!("ran again") };
    assert_eq!(at, previous());
    assert_same(&snapshot(&home), &home_before, "unchanged");
    assert_same(&snapshot(&export), &export_before, "unchanged");

    // Pointed at another folder, it refuses rather than exporting the restored store.
    let other = dir.path().join("other");
    assert!(rollback(&home, &backup, &other).unwrap_err().contains("already back at schema"));
    assert!(!other.exists());
    assert_same(&snapshot(&home), &home_before, "unchanged");
}

/// A store at [`previous`] made from nothing, as an Engine of the old build makes when it starts on a home with no
/// store, holding one report of its own.
fn fresh_store_at_previous(path: &Path) {
    let conn = Connection::open(path).unwrap();
    conn.pragma_update(None, "journal_mode", "WAL").unwrap();
    migrate_to(&conn, previous());
    conn.execute_batch("INSERT INTO reports (created_at, note) VALUES (9, 'made in the window')").unwrap();
}

/// The files in `dir` whose names start with `prefix`.
fn named(dir: &Path, prefix: &str) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.file_name().unwrap().to_string_lossy().starts_with(prefix))
        .collect();
    out.sort();
    out
}

#[test]
fn b1_a_rerun_refuses_to_call_a_store_that_is_not_the_backup_rolled_back() {
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    write_after_upgrade(&home);
    let export = dir.path().join("export");
    rollback(&home, &backup, &export).unwrap();
    // Work written after the rollback, by the Engine that matches the backup.
    Connection::open(home.join(STORE)).unwrap().execute_batch("INSERT INTO reports (created_at, note) VALUES (9, 'later')").unwrap();
    let before = snapshot(&home);
    let error = rollback(&home, &backup, &export).unwrap_err();
    assert!(error.contains("is not the backup") && error.contains("reports") && error.contains("Nothing was changed."), "{error}");
    assert_same(&snapshot(&home), &before, "unchanged");
}

#[test]
fn s2_rows_deleted_after_the_upgrade_are_named_in_the_export() {
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    Connection::open(home.join(STORE)).unwrap().execute_batch("DELETE FROM events; DELETE FROM idempotency").unwrap();
    let export = dir.path().join("export");
    rollback(&home, &backup, &export).unwrap();
    for (table, id) in [("events", "ev_1"), ("idempotency", "k1")] {
        let removed = fs::read_to_string(export.join(format!("{table}.removed.jsonl"))).unwrap();
        assert_eq!(removed.lines().count(), 1, "{table}: {removed}");
        assert!(removed.contains(id), "{table}: {removed}");
    }
    assert_eq!(fs::read_to_string(export.join("reports.removed.jsonl")).unwrap(), "", "nothing removed from reports");
    let manifest: Value = serde_json::from_slice(&fs::read(export.join(MANIFEST)).unwrap()).unwrap();
    assert_eq!(manifest["removed"]["events"]["rows"], 1);
    check_export(&export).unwrap();
}

#[test]
fn n7_a_row_changed_after_the_upgrade_is_returned_and_counted_with_the_deleted_ones() {
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    Connection::open(home.join(STORE))
        .unwrap()
        .execute_batch("UPDATE reports SET note = 'after'; DELETE FROM events")
        .unwrap();
    let export = dir.path().join("export");
    let Rollback::RolledBack { returned, .. } = rollback(&home, &backup, &export).unwrap() else { panic!("not rolled back") };
    assert_eq!(returned, 2, "one changed row and one deleted row");
    let removed = fs::read_to_string(export.join("reports.removed.jsonl")).unwrap();
    assert!(removed.contains("before") && !removed.contains("after"), "the backup's row: {removed}");
}

#[test]
fn sqlite_sequence_is_not_counted_as_a_returned_row() {
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    // A new report moves the AUTOINCREMENT counter, so the backup's sqlite_sequence row differs from the store's.
    Connection::open(home.join(STORE)).unwrap().execute_batch("INSERT INTO reports (created_at, note) VALUES (2, 'after')").unwrap();
    let export = dir.path().join("export");
    let Rollback::RolledBack { returned, .. } = rollback(&home, &backup, &export).unwrap() else { panic!("not rolled back") };
    assert_eq!(returned, 0, "nothing the owner recorded was deleted or changed");
    assert!(!export.join("sqlite_sequence.removed.jsonl").exists());
    let manifest: Value = serde_json::from_slice(&fs::read(export.join(MANIFEST)).unwrap()).unwrap();
    assert!(manifest["removed"].get("sqlite_sequence").is_none(), "{manifest}");
    assert_eq!(manifest["removed"]["reports"]["rows"], 0);
    assert_eq!(manifest["tables"]["reports"]["rows"], 1, "the new report is exported");
    check_export(&export).unwrap();

    // Negative: a report deleted after the upgrade is still returned and counted.
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    Connection::open(home.join(STORE)).unwrap().execute_batch("DELETE FROM attachments WHERE report = 1; DELETE FROM reports WHERE number = 1").unwrap();
    let export = dir.path().join("export");
    let Rollback::RolledBack { returned, .. } = rollback(&home, &backup, &export).unwrap() else { panic!("not rolled back") };
    assert_eq!(returned, 2, "the deleted report and its attachment");
}

#[test]
fn n8_a_failed_staging_keeps_the_export_and_says_to_rerun_with_a_new_one() {
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    let export = dir.path().join("export");
    let before = snapshot(&home);
    let error = rollback_with(&home, &backup, &export, &Faults { staging_fails: true, ..Faults::default() }).unwrap_err();
    assert!(error.contains("could not be staged") && error.contains("The store was not moved."), "{error}");
    assert!(error.contains(&format!("The export at {} was kept", export.display())), "{error}");
    assert!(error.contains("with a new, empty --export DIR"), "{error}");
    assert_same(&snapshot(&home), &before, "unchanged");
    check_export(&export).unwrap();
    // As it says: the same folder is refused, and a new one finishes.
    assert!(rollback(&home, &backup, &export).unwrap_err().contains("not empty"));
    assert!(matches!(rollback(&home, &backup, &dir.path().join("export-2")).unwrap(), Rollback::RolledBack { .. }));
}

#[test]
fn the_backup_and_the_restored_store_are_the_owners_alone() {
    use std::os::unix::fs::PermissionsExt;
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    let mode = |p: &Path| fs::metadata(p).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode(&backup), 0o600, "store.backup");
    rollback(&home, &backup, &dir.path().join("export")).unwrap();
    assert_eq!(mode(&home.join(STORE)), 0o600, "the restored store");
}

/// S1 of the final review: a crew Engine's start refuses a store below its schema and changes nothing in the home;
/// `upgrade` is the way forward, and the Engine then starts.
#[test]
fn an_engine_refuses_the_old_store_until_upgrade_runs_and_then_starts() {
    let (_dir, home) = home_at_previous();
    let before = snapshot(&home);
    let refused = crate::Engine::open(&home).err().expect("the Engine refuses a store below its schema");
    assert_eq!(refused.details["reason"], "upgrade_required", "{}", refused.message);
    assert!(refused.message.contains(&format!("run `marlotte-fleetd upgrade --home {}` first", home.display())), "{}", refused.message);
    assert_same(&snapshot(&home), &before, "the refused start left the home byte-identical");
    assert_eq!(version(&home.join(STORE)), previous());

    upgraded(&home);
    let engine = crate::Engine::open(&home).expect("starts after the upgrade");
    drop(engine);
    assert_eq!(version(&home.join(STORE)), LATEST);
}

/// A-011: migration, rollback and upgrading again from 4 to 9. From 6 a First mate is bound. At 6 its
/// authorizations come up held, and the rollback puts the store back without them. From 7 the authority store is
/// already there, and the crew structure's migration adds nothing to it.
#[test]
fn every_schema_upgrade_starts_from_reaches_11_and_rolls_back() {
    for from in [4, 5, 6, 7, 8, 9, 10] {
        let (dir, home) = home_at(from);
        if from >= 6 {
            Connection::open(home.join(STORE))
                .unwrap()
                .execute_batch(&format!(
                    "INSERT INTO crew_role (id, ship, name, title, registered_by, registered_at)
                         VALUES ('cr_fm', 'marlotte', 'first-mate', 'First mate', 'person:owner', 1);
                     INSERT INTO crew_claim (id, role, provider, harness, label, token_sha256, claimed_by, claimed_at, state, decided_at)
                         VALUES ('cl_fm', 'cr_fm', 'claude', 'claude-code', 'fm', '{h}', 'agent:s', 1, 'bound', 2);
                     INSERT INTO crew_binding (id, role, epoch, claim, token_sha256, provider, harness, label, bound_at)
                         VALUES ('bd_fm', 'cr_fm', 1, 'cl_fm', '{h}', 'claude', 'claude-code', 'fm', 2);",
                    h = "d".repeat(64)
                ))
                .unwrap();
        }
        let Upgrade::Upgraded { from: was, to, backup, manifest } = upgrade(&home).unwrap() else { panic!("{from}: not upgraded") };
        assert_eq!((was, to), (from, LATEST));
        let manifest: Value = serde_json::from_slice(&fs::read(manifest).unwrap()).unwrap();
        assert_eq!(manifest["from"], from);
        let conn = Connection::open(home.join(STORE)).unwrap();
        let ledger: Vec<u32> =
            conn.prepare("SELECT id FROM schema_migrations ORDER BY id").unwrap().query_map([], |r| r.get(0)).unwrap().map(Result::unwrap).collect();
        assert_eq!(ledger, [1, 2, 4, 5, 6, 7, 8, 9, 10, 11], "{from}");
        let (held, live): (i64, i64) = conn
            .query_row("SELECT count(*) FILTER (WHERE held = 1), count(*) FILTER (WHERE held = 0) FROM authority_authorization", [], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .unwrap();
        assert_eq!(live, 0, "{from}: nothing the migration made is released");
        assert_eq!(held > 0, from == 6, "{from}: only a role bound before 7 gets authorizations");
        drop(conn);

        let export = dir.path().join("export");
        let Rollback::RolledBack { schema: restored, .. } = rollback(&home, &backup, &export).unwrap() else {
            panic!("{from}: not rolled back")
        };
        assert_eq!(restored, from);
        assert_eq!(version(&home.join(STORE)), from);
        let tables = super::tables(&read_only(&home.join(STORE)).unwrap()).unwrap();
        assert_eq!(tables.iter().any(|t| t.starts_with("authority_")), from >= 7, "{from}: {tables:?}");
        assert_eq!(tables.iter().any(|t| t.starts_with("crew_structure")), from >= 8, "{from}: {tables:?}");
        assert_eq!(tables.iter().any(|t| t.starts_with("page_")), from >= 9, "{from}: {tables:?}");
        assert_eq!(tables.iter().any(|t| t.starts_with("rule_") || t == "ship_rule" || t == "ship_decision" || t == "assignment_ship"), from >= 10, "{from}: {tables:?}");
        assert!(!tables.iter().any(|t| ["page_arrangement", "report_state", "ship_look", "voyage_layout"].contains(&&**t)), "{from}: {tables:?}");

        // Simulate the restored schema-6 Engine making a new legacy file because
        // the old one is gone. The private file belongs to the pre-rollback store.
        let private = home.join("private/owner.token");
        let legacy = home.join("owner.token");
        assert!(!legacy.exists());
        assert!(private.is_file());
        let mut restored_hash = None;
        if from == 6 {
            let token = crate::registry::new_token().unwrap();
            let hash = crate::registry::sha256_hex(token.as_bytes());
            let restored = Connection::open(home.join(STORE)).unwrap();
            restored.execute("UPDATE crew_owner SET token_sha256=?1 WHERE singleton=1", [&hash]).unwrap();
            std::fs::write(&legacy, token).unwrap();
            std::fs::set_permissions(&legacy, std::os::unix::fs::PermissionsExt::from_mode(0o600)).unwrap();
            restored_hash = Some(hash);
        }
        assert!(matches!(upgrade(&home).unwrap(), Upgrade::Upgraded { from: f, to: LATEST, .. } if f == from), "{from}");
        assert_eq!(version(&home.join(STORE)), LATEST);
        assert!(!legacy.exists());
        if let Some(expected) = restored_hash {
            assert!(crate::registry::sha256_hex(&std::fs::read(&private).unwrap()) == expected);
            let db = read_only(&home.join(STORE)).unwrap();
            let live: i64 = db.query_row("SELECT count(*) FROM authority_authorization WHERE held=0", [], |r|r.get(0)).unwrap();
            assert_eq!(live, 0, "re-upgrade must not silently reactivate grants");
        }
    }
}

#[test]
fn chart_upgrade_and_rollback_preserve_both_live_and_held_authorizations() {
    let (dir, home) = home_at(7);
    let path = home.join(STORE);
    Connection::open(&path).unwrap().execute_batch(
        "INSERT INTO crew_role (id, ship, name, title, registered_by, registered_at)
             VALUES ('cr_fm', 'marlotte', 'first-mate', 'First mate', 'person:owner', 1);
         INSERT INTO authority_authorization
             (id, role, capability, scope, mode, kind, source, granted_by, held, reason, created_at)
             VALUES ('au_live', 'cr_fm', 'voyage.read', 'ship:marlotte', 'automatic', 'standing', 'owner', 'person:owner', 0, 'read', 2),
                    ('au_held', 'cr_fm', 'voyage.write', 'ship:marlotte', 'automatic', 'standing', 'migrated', 'engine', 1, 'held', 2);"
    ).unwrap();
    let rows = || {
        let db = read_only(&path).unwrap();
        let mut stmt = db.prepare("SELECT * FROM authority_authorization ORDER BY id").unwrap();
        let columns = stmt.column_count();
        let result = stmt.query_map([], |row| {
            (0..columns).map(|i| row.get::<_, rusqlite::types::Value>(i)).collect::<rusqlite::Result<Vec<_>>>()
        }).unwrap().collect::<rusqlite::Result<Vec<_>>>().unwrap();
        result
    };
    let before = rows();
    assert_eq!(before.len(), 2);
    let Upgrade::Upgraded { from: 7, to: 11, backup, .. } = upgrade(&home).unwrap() else { panic!("expected 7 to 11") };
    assert_eq!(rows(), before);
    assert!(matches!(rollback(&home, &backup, &dir.path().join("export")).unwrap(), Rollback::RolledBack { schema: 7, .. }));
    assert_eq!(rows(), before);
    assert!(matches!(upgrade(&home).unwrap(), Upgrade::Upgraded { from: 7, to: 11, .. }));
    assert_eq!(rows(), before);
}

/// A schema 8 store holding rows in every table goes to 11 with each of them as it was, and the Pages, rules and places tables empty.
#[test]
fn a_schema_8_store_with_rows_in_every_table_reaches_11_unchanged() {
    let (_dir, home) = home_at(8);
    write_up_to_schema_8(&home);
    Connection::open(home.join(STORE))
        .unwrap()
        .execute_batch(
            "INSERT INTO narratives (id, subject, caller_kind, caller_id, binding, recorded_at, basis_seq, body, key, call)
             VALUES ('nr_1', 'ship', 'agent', 'first-mate@marlotte', 'bd_1', 3, 1, '{}', 'k1', '{}')",
        )
        .unwrap();
    // The rows above left the owner's row unlike the token beside the store, which an upgrade settles by replacing
    // the owner. Put them back in step, so only the migration can change a row.
    let token = fs::read(home.join("owner.token")).unwrap();
    Connection::open(home.join(STORE))
        .unwrap()
        .execute("UPDATE crew_owner SET token_sha256 = ?1", [crate::registry::sha256_hex(&token)])
        .unwrap();
    let before = summarize(&read_only(&home.join(STORE)).unwrap()).unwrap();
    for (table, summary) in &before {
        assert!(summary["rows"].as_u64().unwrap() > 0, "{table} holds a row");
    }

    upgraded(&home);
    let conn = read_only(&home.join(STORE)).unwrap();
    let after = summarize(&conn).unwrap();
    for (table, summary) in &before {
        if table != "schema_migrations" {
            assert_eq!(&after[table], summary, "{table} kept as it was");
        }
    }
    let new: Vec<_> = after.keys().filter(|t| !before.contains_key(*t)).collect();
    assert_eq!(new, ["assignment_ship", "decision_draft", "page_access", "page_arrangement", "page_receipt", "page_version", "report_state", "rule_answer", "rule_plan", "rule_work", "ship_decision", "ship_look", "ship_rule", "voyage_layout"]);
    for table in new {
        assert_eq!(after[table]["rows"], 0, "{table}");
    }
    let mut stmt = conn.prepare("SELECT id FROM schema_migrations ORDER BY id").unwrap();
    let ledger: Vec<u32> = stmt.query_map([], |r| r.get(0)).unwrap().map(Result::unwrap).collect();
    assert_eq!(ledger, [1, 2, 4, 5, 6, 7, 8, 9, 10, 11]);
}

/// A stop at the backup or the manifest leaves the store at 8 as it was, and a rerun finishes. `u6` covers the
/// migration itself.
#[test]
fn an_upgrade_stopped_at_the_backup_or_the_manifest_leaves_8_and_a_rerun_finishes() {
    for faults in [
        Faults { backup_write: true, ..Faults::default() },
        Faults { manifest_write: true, ..Faults::default() },
    ] {
        let (_dir, home) = home_at(8);
        write_up_to_schema_8(&home);
        let before = summarize(&read_only(&home.join(STORE)).unwrap()).unwrap();
        let error = upgrade_with(&home, &faults).unwrap_err();
        assert!(error.contains("Nothing was changed") || error.contains("The store was not changed"), "{error}");
        assert_eq!(version(&home.join(STORE)), 8);
        assert_eq!(summarize(&read_only(&home.join(STORE)).unwrap()).unwrap(), before);
        upgraded(&home);
        assert_eq!(version(&home.join(STORE)), 11);
    }
}

/// Pages saved through the Engine after the upgrade: the rollback exports them, checked, and puts 8 back without
/// them. Upgrading again works, and starts with no Pages.
#[test]
fn pages_saved_after_the_upgrade_are_in_the_checked_export_and_8_is_restored() {
    use marlotte_engine_api::{Call, Caller, Credential};
    use serde_json::json;
    let (dir, home) = home_at(8);
    let (backup, _) = upgraded(&home);
    let engine = crate::Engine::open(&home).unwrap();
    let token = fs::read(home.join("private/owner.token")).unwrap();
    let owner = Caller::presenting(Credential::Owner { token_sha256: crate::registry::sha256_hex(&token) }, Some(501));
    let change = json!({"kind": "create", "title": "Kept", "paragraphs": ["Written after the upgrade"]});
    let saved = engine.dispatch(
        Call::new("pages.save", json!({"ship": "marlotte", "change": change})).with_idempotency_key("save"),
        &owner,
    );
    assert!(saved.ok, "{:?}", saved.error);
    drop(engine);

    let export = dir.path().join("export");
    assert!(matches!(rollback(&home, &backup, &export).unwrap(), Rollback::RolledBack { schema: 8, .. }));
    let manifest: Value = serde_json::from_slice(&fs::read(export.join(MANIFEST)).unwrap()).unwrap();
    for (table, holds) in [("page_version", "Written after the upgrade"), ("page_receipt", "Written after the upgrade")] {
        let bytes = fs::read(export.join(format!("{table}.jsonl"))).unwrap();
        assert_eq!(manifest["tables"][table]["rows"], 1, "{table}");
        assert_eq!(manifest["tables"][table]["sha256"], hex(&Sha256::digest(&bytes)), "{table}");
        assert!(String::from_utf8(bytes).unwrap().contains(holds), "{table}");
    }
    let restored = read_only(&home.join(STORE)).unwrap();
    assert_eq!(version(&home.join(STORE)), 8);
    assert_eq!(summarize(&restored), summarize(&read_only(&backup).unwrap()));
    assert!(!super::tables(&restored).unwrap().iter().any(|t| t.starts_with("page_")));
    drop(restored);

    upgraded(&home);
    assert_eq!(version(&home.join(STORE)), 11);
    assert_eq!(summarize(&read_only(&home.join(STORE)).unwrap()).unwrap()["page_version"]["rows"], 0);
    drop(crate::Engine::open(&home).expect("starts after upgrading again"));
}

/// A home upgraded from 8 with report 1's files from before and reports 2 and 3 made after, plus a folder that is
/// not a report's.
fn home_with_later_reports() -> (tempfile::TempDir, PathBuf, PathBuf) {
    let (dir, home) = home_at(8);
    let (backup, _) = upgraded(&home);
    let conn = Connection::open(home.join(STORE)).unwrap();
    // Made now, so an Engine's start does not take them for reports old enough to remove.
    conn.execute_batch(
        "UPDATE reports SET created_at = unixepoch() * 1000;
         INSERT INTO reports (created_at, note) VALUES (unixepoch() * 1000, 'two'), (unixepoch() * 1000, 'three')",
    )
    .unwrap();
    for name in ["1", "2", "3", "notes"] {
        let folder = home.join(REPORTS).join(name);
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("screenshot.png"), format!("files of {name}")).unwrap();
    }
    (dir, home, backup)
}

fn report_folders(at: &Path) -> Vec<String> {
    let mut names: Vec<_> =
        fs::read_dir(at).map(|e| e.map(|e| e.unwrap().file_name().into_string().unwrap()).collect()).unwrap_or_default();
    names.sort();
    names
}

fn files_of(at: &Path, name: &str) -> String {
    fs::read_to_string(at.join(name).join("screenshot.png")).unwrap()
}

#[test]
fn a_rollback_moves_later_reports_files_beside_the_upgrade_and_leaves_the_rest() {
    let (dir, home, backup) = home_with_later_reports();
    let export = dir.path().join("export");
    let Rollback::RolledBack { reports: Some(moved), .. } = rollback(&home, &backup, &export).unwrap() else { panic!("not rolled back") };
    let at = backup.parent().unwrap().join(REPORTS);
    assert_eq!(moved, LaterReports { at: at.clone(), numbers: vec![2, 3] });
    assert_eq!(report_folders(&home.join(REPORTS)), ["1", "notes"]);
    assert_eq!(files_of(&home.join(REPORTS), "1"), "files of 1");
    assert_eq!((files_of(&at, "2"), files_of(&at, "3")), ("files of 2".to_owned(), "files of 3".to_owned()));

    // A finished rollback says the same again and moves nothing.
    let before = snapshot(dir.path());
    let Rollback::Already { reports: Some(again), moved: false, .. } = rollback(&home, &backup, &export).unwrap() else {
        panic!("not already")
    };
    assert_eq!(again, moved);
    assert_same(&snapshot(dir.path()), &before, "unchanged");
}

/// Stopped at every step, with and without an Engine started and a report made before the rerun: the restored store
/// is never in the home beside a later report's folder, the home always has a store, and the same command finishes.
#[test]
fn a_rollback_stopped_at_any_step_never_leaves_the_old_store_beside_later_reports_and_finishes_on_a_rerun() {
    use marlotte_engine_api::{Call, Caller, CallerKind};
    use serde_json::json;
    for step in ["exported", "staged", "published", "marked", "one moved", "all moved", "linked", "in place"] {
        for engine_between in [false, true] {
            let what = format!("{step}, Engine between: {engine_between}");
            let (dir, home, backup) = home_with_later_reports();
            let (export, at) = (dir.path().join("export"), backup.parent().unwrap().join(REPORTS));
            let error = rollback_with(&home, &backup, &export, &Faults { stop_at: Some(step), ..Faults::default() }).unwrap_err();
            assert!(error.contains(&format!("stopped at {step}")), "{what}: {error}");

            assert!(!home.join(RESTORING).exists(), "{what}: nothing an older build's rollback would go on from");
            let restored = version(&home.join(STORE)) == 8;
            assert_eq!(restored, step == "in place", "{what}");
            if restored {
                assert_eq!(report_folders(&home.join(REPORTS)), ["1", "notes"], "{what}");
            }
            let mut later = 3;
            if engine_between && !restored {
                let engine = crate::Engine::open(&home).unwrap();
                let made = engine.dispatch(
                    Call::new("reports.create", json!({"note": "between", "screenshot": {"data": "iVBORw0KGgo=", "media_type": "image/png"}}))
                        .with_idempotency_key("between"),
                    &Caller::socket(CallerKind::Person, "owner", Some(501)),
                );
                assert!(made.ok, "{what}: {:?}", made.error);
                later = 4;
            }

            let reports = match rollback(&home, &backup, &export).unwrap_or_else(|e| panic!("{what}: {e}")) {
                Rollback::RolledBack { reports, earlier, .. } => {
                    // The store changed after a whole export was published, so both exports stay.
                    let published = matches!(step, "published" | "marked" | "one moved" | "all moved" | "linked");
                    assert_eq!(earlier.is_some(), engine_between && published, "{what}");
                    if let Some(earlier) = earlier {
                        check_export(&earlier).unwrap();
                    }
                    reports
                }
                Rollback::Already { reports, moved: false, .. } if restored => reports,
                other => panic!("{what}: {other:?}"),
            };
            assert_eq!(reports, Some(LaterReports { at: at.clone(), numbers: (2..=later).collect() }), "{what}");
            assert_eq!(version(&home.join(STORE)), 8, "{what}");
            assert_eq!(version(&backup.with_file_name(KEPT)), 11, "{what}");
            assert_eq!(report_folders(&home.join(REPORTS)), ["1", "notes"], "{what}");
            assert_eq!(files_of(&home.join(REPORTS), "1"), "files of 1", "{what}");
            assert_eq!((files_of(&at, "2"), files_of(&at, "3")), ("files of 2".to_owned(), "files of 3".to_owned()), "{what}");
            if later == 4 {
                assert_eq!(fs::read(at.join("4/screenshot.png")).unwrap(), b"\x89PNG\r\n\x1a\n", "{what}");
            }
            check_export(&export).unwrap();
            let manifest: Value = serde_json::from_slice(&fs::read(export.join(MANIFEST)).unwrap()).unwrap();
            assert_eq!(manifest["tables"]["reports"]["rows"], later, "{what}: every report made or changed since the upgrade");
            assert!(named(dir.path(), "export.partial").is_empty() && named(&home, "fleet.sqlite.").is_empty(), "{what}");
        }
    }
}

#[test]
fn a_rollback_that_cannot_move_later_reports_safely_refuses_and_changes_nothing() {
    use std::os::unix::fs::symlink;
    type Arrange = fn(&Path, &Path, &Path);
    let cases: [(&str, Arrange, &str); 7] = [
        ("the place exists", |_, at, _| fs::create_dir(at).unwrap(), "already exists and no rollback made it"),
        ("the place is a link", |_, at, else_| symlink(else_, at).unwrap(), "already exists and no rollback made it"),
        ("a folder is a link", |home, _, else_| {
            fs::rename(home.join("reports/3"), else_.join("3")).unwrap();
            symlink(else_.join("3"), home.join("reports/3")).unwrap();
        }, "reports/3 is a symbolic link"),
        ("reports is a link", |home, _, else_| {
            fs::rename(home.join("reports"), else_.join("reports")).unwrap();
            symlink(else_.join("reports"), home.join("reports")).unwrap();
        }, "home/reports is a symbolic link"),
        ("our place holds a folder", |home, at, _| {
            fs::write(at.with_file_name(MOVING), b"{}").unwrap();
            fs::create_dir_all(at.join("3")).unwrap();
            assert!(home.join("reports/3").exists());
        }, "neither is written over"),
        ("our place became a link", |_, at, else_| {
            fs::write(at.with_file_name(MOVING), b"{}").unwrap();
            symlink(else_, at).unwrap();
        }, "is a symbolic link"),
        ("another disk", |_, _, _| {}, "is on another disk"),
    ];
    for (what, arrange, says) in cases {
        let (dir, home, backup) = home_with_later_reports();
        let elsewhere = dir.path().join("elsewhere");
        fs::create_dir(&elsewhere).unwrap();
        arrange(&home, &backup.with_file_name(REPORTS), &elsewhere);
        drop(read_only(&home.join(STORE)).unwrap());
        let before = snapshot(dir.path());
        let faults = Faults { other_disk: what == "another disk", ..Faults::default() };
        let error = rollback_with(&home, &backup, &dir.path().join("export"), &faults).unwrap_err();
        assert!(error.contains(says) && error.contains("Nothing was changed"), "{what}: {error}");
        assert_same(&snapshot(dir.path()), &before, what);
    }
}

/// With no later report's folder there is nothing to move, so nothing about folders can stop a rollback.
#[test]
fn a_rollback_with_no_later_report_files_moves_nothing_and_makes_no_place() {
    let (dir, home) = home_at(8);
    let (backup, _) = upgraded(&home);
    assert!(matches!(rollback(&home, &backup, &dir.path().join("export")).unwrap(), Rollback::RolledBack { reports: None, .. }));
    assert!(!backup.with_file_name(REPORTS).exists() && !backup.with_file_name(MOVING).exists());
}

/// A build before this one put the backup back and left later reports' folders: running it again moves them.
#[test]
fn a_rollback_an_older_build_finished_has_its_later_reports_moved_on_the_next_run() {
    let (dir, home, backup) = home_with_later_reports();
    let export = dir.path().join("export");
    rollback(&home, &backup, &export).unwrap();
    let at = backup.with_file_name(REPORTS);
    for name in ["2", "3"] {
        fs::rename(at.join(name), home.join(REPORTS).join(name)).unwrap();
    }
    fs::remove_dir(&at).unwrap();
    fs::remove_file(at.with_file_name(MOVING)).unwrap();
    let Rollback::Already { reports: Some(moved), moved: true, .. } = rollback(&home, &backup, &export).unwrap() else {
        panic!("not moved")
    };
    assert_eq!(moved.numbers, [2, 3]);
    assert_eq!(report_folders(&home.join(REPORTS)), ["1", "notes"]);
    assert_eq!(files_of(&at, "2"), "files of 2");
}

#[test]
fn a_rollback_refuses_an_export_inside_a_folder_of_report_files() {
    let (dir, home, backup) = home_with_later_reports();
    let link = dir.path().join("link");
    std::os::unix::fs::symlink(home.join(REPORTS), &link).unwrap();
    let before = snapshot(dir.path());
    for export in [
        home.join("reports/9"),
        home.join("reports"),
        home.join("none/../reports/9"),
        link.join("new/9"),
        backup.with_file_name("reports").join("export"),
    ] {
        let error = rollback(&home, &backup, &export).unwrap_err();
        assert!(error.contains("where a rollback moves report files") && error.contains("Nothing was changed."), "{error}");
        assert_same(&snapshot(dir.path()), &before, &export.display().to_string());
    }
    rollback(&home, &backup, &home.join("reports-export")).unwrap();
}

/// Runs `sql` on the store and leaves its files as a kill does, the change still in the log.
fn leave_a_log(store: &Path, sql: &str) {
    let conn = Connection::open(store).unwrap();
    conn.pragma_update(None, "journal_mode", "wal").unwrap();
    conn.execute_batch(sql).unwrap();
    // Copied while the store is open, then put back once it has closed.
    let held = ["", "-wal", "-shm"].map(|side| {
        let at = PathBuf::from(format!("{}{side}", store.display()));
        let bytes = fs::read(&at).unwrap();
        (at, bytes)
    });
    drop(conn);
    for (at, bytes) in held {
        fs::write(at, bytes).unwrap();
    }
}

/// [`snapshot`] without `-shm`, SQLite's index of the log, which any reader rebuilds.
fn files(dir: &Path) -> BTreeMap<PathBuf, Vec<u8>> {
    let mut all = snapshot(dir);
    all.retain(|path, _| !path.to_string_lossy().ends_with("-shm"));
    all
}

/// A killed Engine leaves its log beside the store. A refusal leaves both as they are, and a rollback then keeps
/// what the log held.
#[test]
fn a_refusal_after_a_killed_engine_leaves_its_log_and_a_rollback_keeps_what_it_held() {
    let (dir, home, backup) = home_with_later_reports();
    let store = home.join(STORE);
    leave_a_log(&store, "INSERT INTO reports (created_at, note) VALUES (9, 'in the log')");
    let before = files(dir.path());
    assert!(before.keys().any(|path| path.to_string_lossy().ends_with("sqlite-wal")));

    let full = dir.path().join("full");
    fs::create_dir(&full).unwrap();
    fs::write(full.join("mine"), b"x").unwrap();
    let before_full = files(dir.path());
    assert!(rollback(&home, &backup, &full).unwrap_err().contains("is not empty"));
    assert_same(&files(dir.path()), &before_full, "the export is not empty");

    let at = backup.with_file_name(REPORTS);
    fs::create_dir(&at).unwrap();
    assert!(rollback(&home, &backup, &dir.path().join("export")).unwrap_err().contains("no rollback made it"));
    fs::remove_dir(&at).unwrap();
    let faults = Faults { export_changed: true, ..Faults::default() };
    assert!(rollback_with(&home, &backup, &dir.path().join("export"), &faults).unwrap_err().contains("Nothing was changed."));
    assert_same(&files(dir.path()), &before_full, "a folder in the way, and an export that fails its check");

    rollback(&home, &backup, &dir.path().join("export")).unwrap();
    let kept = read_only(&backup.with_file_name(KEPT)).unwrap();
    let count: i64 = kept.query_row("SELECT count(*) FROM reports WHERE note = 'in the log'", [], |r| r.get(0)).unwrap();
    assert_eq!(count, 1);
    assert!(!home.join("fleet.sqlite-wal").exists());
}

/// Every refusal of `upgrade` that says nothing was changed leaves a killed Engine's log unfolded.
#[test]
fn an_upgrade_refused_after_a_killed_engine_leaves_its_log_and_a_rerun_keeps_what_it_held() {
    let cases: [(&str, &str, Faults); 5] = [
        ("a newer store", "PRAGMA user_version = 99", Faults::default()),
        ("the backup's write", "", Faults { backup_write: true, ..Faults::default() }),
        ("a backup that differs", "", Faults { tamper: Some("DELETE FROM idempotency"), ..Faults::default() }),
        ("the scratch copy", "", Faults { scratch_unreadable: true, ..Faults::default() }),
        ("the migration", "CREATE TABLE page_version (x)", Faults::default()),
    ];
    for (what, sql, faults) in cases {
        let (_dir, home) = home_at_previous();
        let store = home.join(STORE);
        leave_a_log(&store, &format!("INSERT INTO reports (created_at, note) VALUES (9, 'in the log'); {sql}"));
        let before = files(&home);
        let error = upgrade_with(&home, &faults).unwrap_err();
        if what == "the migration" {
            // The Engine's own backup folds the log in first, and the message claims only the records.
            assert!(error.contains("Nothing was changed in its records."), "{error}");
            assert_eq!(version(&store), previous());
            assert_eq!(in_the_log(&store), 1);
            continue;
        }
        assert!(error.contains("Nothing was changed."), "{what}: {error}");
        assert_same(&files(&home), &before, what);
        if sql.is_empty() {
            upgraded(&home);
            assert_eq!(in_the_log(&store), 1, "{what}");
        }
    }
}

fn in_the_log(store: &Path) -> i64 {
    let conn = read_only(store).unwrap();
    conn.query_row("SELECT count(*) FROM reports WHERE note = 'in the log'", [], |r| r.get(0)).unwrap()
}

fn edit_manifest(backup: &Path, edit: impl FnOnce(&mut Value)) {
    let at = backup.with_file_name(MANIFEST);
    let mut manifest = serde_json::from_slice(&fs::read(&at).unwrap()).unwrap();
    edit(&mut manifest);
    fs::write(at, manifest.to_string()).unwrap();
}

#[test]
fn a_rollback_reads_the_older_builds_key_and_refuses_two_that_differ() {
    let (dir, home) = home_at_previous();
    let (backup, manifest) = upgraded(&home);
    let hash = manifest[SHA256].clone();
    edit_manifest(&backup, |m| m[OLD_SHA256] = json!("0".repeat(64)));
    let before = snapshot(dir.path());
    let error = rollback(&home, &backup, &dir.path().join("export")).unwrap_err();
    assert!(error.contains("two different SHA-256s") && error.contains("Nothing was changed."), "{error}");
    assert_same(&snapshot(dir.path()), &before, "unchanged");

    edit_manifest(&backup, |m| drop(m.as_object_mut().unwrap().remove(SHA256)));
    let error = rollback(&home, &backup, &dir.path().join("export")).unwrap_err();
    assert!(error.contains("its manifest recorded"), "the old key alone is still checked: {error}");
    edit_manifest(&backup, |m| m[OLD_SHA256] = hash);
    assert!(matches!(rollback(&home, &backup, &dir.path().join("export")).unwrap(), Rollback::RolledBack { .. }));
    assert_eq!(version(&home.join(STORE)), previous());
}

/// A home an older build upgraded from 4 to 8, rolled back once and upgraded again, then this build took to 11: its
/// older upgrade has a kept store beside it, and is not the one that made this store.
#[test]
fn a_rollback_never_takes_an_older_upgrade_with_a_kept_store_for_its_own() {
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    let older = home.join(UPGRADES).join("20260101T000000Z-OLDER1");
    fs::create_dir(&older).unwrap();
    let (_four, from_4) = home_at(4);
    fs::copy(from_4.join(STORE), older.join(BACKUP)).unwrap();
    fs::write(older.join(KEPT), b"kept by the older build").unwrap();
    let sha = sha256_file(&older.join(BACKUP)).unwrap();
    fs::write(older.join(MANIFEST), json!({ "from": 4, "to": 8, "backup": BACKUP, OLD_SHA256: sha, "tables": {} }).to_string()).unwrap();
    let export = dir.path().join("export");

    let before = snapshot(dir.path());
    let error = rollback(&home, &older.join(BACKUP), &export).unwrap_err();
    assert!(error.contains("The store is at schema 11") && error.contains("Nothing was changed."), "{error}");
    assert_same(&snapshot(dir.path()), &before, "at 11");

    // This build's own rollback, stopped and finished, touches nothing beside the older upgrade.
    let theirs = snapshot(&older);
    rollback_with(&home, &backup, &export, &Faults { stop_at: Some("linked"), ..Faults::default() }).unwrap_err();
    assert!(rollback(&home, &older.join(BACKUP), &export).unwrap_err().contains("The store is at schema 11"));
    rollback(&home, &backup, &export).unwrap();
    assert_same(&snapshot(&older), &theirs, "the older upgrade's folder");
    let before = snapshot(dir.path());
    let error = rollback(&home, &older.join(BACKUP), &export).unwrap_err();
    assert!(error.contains("The store is at schema 8") && error.contains("already kept at"), "{error}");
    assert_same(&snapshot(dir.path()), &before, "at 8");
}

/// An older build's rollback stopped, whatever store it left in the home: this build makes no store there, moves none
/// to 11 and rolls none back, and changes nothing, even a killed Engine's log. Only with a
/// store there does it say the rollback can be given up, and when not to.
#[test]
fn a_home_with_an_older_builds_unfinished_rollback_is_refused_untouched() {
    let stores: [(&str, fn(&Path)); 4] = [
        ("the store, with a killed Engine's log", |store| leave_a_log(store, "INSERT INTO reports (created_at, note) VALUES (9, 'x')")),
        ("no store", |store| fs::remove_file(store).unwrap()),
        ("an empty store", |store| fs::write(store, b"").unwrap()),
        ("a store its Engine made", |store| {
            fs::remove_file(store).unwrap();
            fresh_store_at_previous(store);
        }),
    ];
    for (what, arrange) in stores {
        let (_dir, home) = home_at_previous();
        let store = home.join(STORE);
        arrange(&store);
        fs::write(home.join(RESTORING), b"theirs").unwrap();
        let before = files(&home);
        let said = upgrade(&home).unwrap_err();
        assert!(said.contains("fleet.sqlite.restoring is from an older build's rollback that did not finish"), "{what}: {said}");
        assert!(said.contains("run that rollback again with the build that started it"), "{what}: {said}");
        if matches!(what, "the store, with a killed Engine's log" | "a store its Engine made") {
            assert!(said.contains("only if the folder its --to backup is in holds no store.post-upgrade"), "{what}: {said}");
            assert!(said.contains("Move fleet.sqlite.restoring to a folder where you will keep it, do not delete it"), "{what}: {said}");
        } else {
            assert!(said.ends_with("out of the way. Then run this again."), "{what}: {said}");
        }
        assert_same(&files(&home), &before, what);
        let refused = super::super::open(&store).unwrap_err();
        assert_eq!((refused.message, refused.code), (said, marlotte_engine_api::ErrorCode::Refused), "{what}");
        assert!(crate::Engine::open(&home).is_err(), "{what}");
        assert_same(&files(&home), &before, what);
    }
}

/// The older rollback stopped before it set the store aside, and is given up as the refusal says: every record and
/// report file is there at 11, and the older build's copy is kept.
#[test]
fn an_older_builds_rollback_that_never_set_the_store_aside_can_be_given_up() {
    let (dir, home) = home_at_previous();
    let store = home.join(STORE);
    leave_a_log(&store, "INSERT INTO reports (created_at, note) VALUES (9, 'later')");
    for n in ["1", "2"] {
        fs::create_dir_all(home.join(REPORTS).join(n)).unwrap();
        fs::write(home.join(REPORTS).join(n).join("screenshot.png"), format!("files of {n}")).unwrap();
    }
    fs::write(home.join(RESTORING), b"theirs").unwrap();
    assert!(upgrade(&home).unwrap_err().contains("Or give that rollback up"));

    let aside = dir.path().join("theirs");
    fs::rename(home.join(RESTORING), &aside).unwrap();
    upgraded(&home);
    drop(crate::Engine::open(&home).expect("the home opens"));
    assert_eq!(version(&store), LATEST);
    let notes: Vec<String> = Connection::open(&store)
        .unwrap()
        .prepare("SELECT note FROM reports ORDER BY rowid")
        .unwrap()
        .query_map([], |row| row.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(notes, ["before", "later"]);
    assert_eq!((files_of(&home.join(REPORTS), "1"), files_of(&home.join(REPORTS), "2")), ("files of 1".to_owned(), "files of 2".to_owned()));
    assert_eq!(fs::read(&aside).unwrap(), b"theirs");
}

/// With the store already at 11 the stray file locks nobody out. A rollback neither uses nor deletes it.
#[test]
fn a_stray_restoring_file_at_this_schema_stops_only_a_rollback_until_it_is_moved() {
    let (dir, home) = home_at_previous();
    let (backup, _) = upgraded(&home);
    fs::write(home.join(RESTORING), b"theirs").unwrap();
    assert!(matches!(upgrade(&home).unwrap(), Upgrade::Current(11)));
    drop(crate::Engine::open(&home).expect("the home still opens"));
    let export = dir.path().join("export");
    let before = snapshot(dir.path());
    let error = rollback(&home, &backup, &export).unwrap_err();
    assert!(error.contains("neither used nor deleted") && error.contains("Nothing was changed."), "{error}");
    assert_same(&snapshot(dir.path()), &before, "unchanged");
    fs::rename(home.join(RESTORING), dir.path().join("theirs")).unwrap();
    rollback(&home, &backup, &export).unwrap();
    assert_eq!(version(&home.join(STORE)), previous());
}

/// Every store a rollback kept is named, oldest first, without opening one. What cannot be checked is named as such,
/// and a store still in place under both names, from a rollback stopped partway, is not one.
#[test]
fn the_stores_that_rollbacks_kept_are_named_without_opening_them() {
    let dir = tempfile::tempdir().unwrap();
    let home = dir.path();
    fs::write(home.join(STORE), b"live").unwrap();
    assert!(kept_stores(home).is_empty(), "no upgrades");
    let kept = |at: &str| {
        fs::create_dir_all(home.join(UPGRADES).join(at)).unwrap();
        home.join(UPGRADES).join(at).join(KEPT)
    };
    kept("1-no-rollback");
    fs::write(home.join(UPGRADES).join("a-file"), b"").unwrap();
    fs::create_dir(kept("2-a-folder")).unwrap();
    fs::hard_link(home.join(STORE), kept("3-stopped")).unwrap();
    assert!(kept_stores(home).is_empty(), "none kept");

    let (odd, unreadable, closed) = (kept("4-odd"), kept("5-unreadable"), kept("6-closed"));
    fs::write(&odd, b"not a database").unwrap();
    assert_eq!(kept_stores(home), [odd.display().to_string()]);
    fs::write(&unreadable, b"").unwrap();
    fs::set_permissions(&unreadable, fs::Permissions::from_mode(0o000)).unwrap();
    fs::write(&closed, b"").unwrap();
    let before = snapshot_names(home);
    fs::set_permissions(closed.parent().unwrap(), fs::Permissions::from_mode(0o000)).unwrap();
    let named = kept_stores(home);
    fs::set_permissions(closed.parent().unwrap(), fs::Permissions::from_mode(0o700)).unwrap();
    assert_eq!(named[..2], [odd.display().to_string(), unreadable.display().to_string()]);
    assert!(named.len() == 3 && named[2].starts_with(&format!("{} (could not be checked: ", closed.display())), "{named:?}");
    assert_eq!(snapshot_names(home), before, "nothing was made beside them");

    fs::set_permissions(home.join(UPGRADES), fs::Permissions::from_mode(0o000)).unwrap();
    let named = kept_stores(home);
    fs::set_permissions(home.join(UPGRADES), fs::Permissions::from_mode(0o700)).unwrap();
    assert!(named.len() == 1 && named[0].starts_with(&format!("{} (could not be checked: ", home.join(UPGRADES).display())), "{named:?}");
}

/// The path of every file and folder two levels into the home's upgrades.
fn snapshot_names(home: &Path) -> Vec<PathBuf> {
    let mut all: Vec<PathBuf> = fs::read_dir(home.join(UPGRADES)).unwrap().map(|e| e.unwrap().path()).collect();
    all.extend(all.clone().iter().filter(|p| p.is_dir()).flat_map(|p| fs::read_dir(p).unwrap().map(|e| e.unwrap().path())));
    all.sort();
    all
}

/// The store is kept and replaced across the home and the upgrade's folder, so both must be one disk's real folders,
/// with or without later reports to move.
#[test]
fn a_rollback_refuses_an_upgrade_folder_that_is_a_link_or_on_another_disk() {
    use std::os::unix::fs::symlink;
    for what in ["upgrade is a link", "the upgrade's folder is a link", "another disk"] {
        let (dir, home) = home_at_previous();
        let (backup, _) = upgraded(&home);
        let moved = match what {
            "upgrade is a link" => Some(home.join(UPGRADES)),
            "the upgrade's folder is a link" => Some(backup.parent().unwrap().to_owned()),
            _ => None,
        };
        if let Some(from) = moved {
            fs::rename(&from, dir.path().join("elsewhere")).unwrap();
            symlink(dir.path().join("elsewhere"), &from).unwrap();
        }
        let before = snapshot(dir.path());
        let faults = Faults { upgrade_elsewhere: what == "another disk", ..Faults::default() };
        let error = rollback_with(&home, &backup, &dir.path().join("export"), &faults).unwrap_err();
        let says = if what == "another disk" { "is on another disk than" } else { "is a symbolic link" };
        assert!(error.contains(says) && error.contains("Nothing was changed."), "{what}: {error}");
        assert_same(&snapshot(dir.path()), &before, what);
    }
}

// ---------------------------------------------------------------------------------------------------------------
// From 9 on a rollback keeps the store's records (`KEEPS_FROM`)

fn owner_of(home: &Path) -> marlotte_engine_api::Caller {
    let token = fs::read(home.join("private/owner.token")).unwrap();
    let credential = marlotte_engine_api::Credential::Owner { token_sha256: crate::registry::sha256_hex(&token) };
    marlotte_engine_api::Caller::presenting(credential, Some(501))
}

/// Makes `calls` as the owner, keyed by `label` and their place, and returns each result.
fn calls(home: &Path, label: &str, calls: Vec<(&str, Value)>) -> Vec<Value> {
    let engine = crate::Engine::open(home).unwrap();
    let owner = owner_of(home);
    let mut out = Vec::new();
    for (n, (op, input)) in calls.into_iter().enumerate() {
        let reply = engine.dispatch(marlotte_engine_api::Call::new(op, input).with_idempotency_key(format!("{label}-{n}")), &owner);
        assert!(reply.ok, "{op}: {:?}", reply.error);
        out.push(reply.result.unwrap());
    }
    out
}

fn note(text: &str) -> (&'static str, Value) {
    ("reports.create", json!({"note": text, "screenshot": {"data": "iVBORw0KGgo=", "media_type": "image/png"}}))
}

fn new_page(title: &str) -> (&'static str, Value) {
    ("pages.save", json!({"ship": "marlotte", "change": {"kind": "create", "title": title, "paragraphs": ["text"]}}))
}

/// Upgrades a home at 9 and returns its backup.
fn upgraded_from_9(home: &Path) -> PathBuf {
    let Upgrade::Upgraded { from: 9, to: 11, backup, .. } = upgrade(home).unwrap() else { panic!("expected 9 to 11") };
    backup
}

/// The calls [`used_home_from_9`] makes: five whose records 9 can hold, and then those that make each kind it can't.
fn uses() -> Vec<(&'static str, Value)> {
    let entry = |kind: &str, body: Value| json!({"voyage": "after", "kind": kind, "level": "recorded", "body": body});
    let place = json!({"kind": "voyage", "id": "after"});
    let look = json!({"v": 1, "parts": {"world": {"choice": "space", "locked": true}}});
    vec![
        new_page("After"),
        ("voyage.record", entry("voyage", json!({"title": "After", "status": "open", "scope": "mission:m"}))),
        ("voyage.record", entry("assignment", json!({"step": "s", "holder": {"role": "builder"}}))),
        note("after"),
        ("crew.register", json!({"scope": {"ship": "marlotte"}, "role": "checker", "title": "Checker"})),
        ("pages.arrange", json!({"ship": "marlotte", "page": "pg_0", "base": 0, "change": {"kind": "move", "place": place}})),
        ("pages.arrange", json!({"ship": "marlotte", "page": "pg_0", "base": 1, "change": {"kind": "archive"}})),
        ("reports.resolve", json!({"report": 1, "resolved": true})),
        ("looks.set", json!({"ship": "marlotte", "voyage": "after", "base": 0, "look": look})),
        ("layouts.set", json!({"ship": "marlotte", "voyage": "after", "base": 0, "layout": {"v": 1, "blocks": [
            {"id": "b1", "kind": "page", "shows": {"page": "pg_0"}, "column": 0, "order": 0, "width": 1, "height": 1}]}})),
        ("decisions.save", json!({"ship": "marlotte", "decision": "house", "base": 0,
            "from": {"kind": "owner", "question": "How?", "words": "Plainly."}})),
        ("rules.save", json!({"ship": "marlotte", "rule": "plain", "base": 0, "statement": "Write plainly.",
            "source": {"decision": "house", "revision": 1}, "areas": ["words"],
            "held_by": {"kind": "reviewer", "role": "checker"}, "standing": "watching"})),
    ]
}

/// A home at 9 with a Page, taken to this schema, then used through the Engine: a Page, a Voyage and a report made
/// after the upgrade, and something in each of the new places. Returns its folder, itself and the backup.
fn used_home_from_9() -> (tempfile::TempDir, PathBuf, PathBuf) {
    let (dir, home) = home_at(9);
    fs::create_dir_all(home.join("reports/1")).unwrap();
    fs::write(home.join("reports/1/log"), "files of 1").unwrap();
    let content = r#"{"ship":"marlotte","page":"pg_0","revision":1,"title":"Before","paragraphs":[]}"#;
    let conn = Connection::open(home.join(STORE)).unwrap();
    conn.execute("INSERT INTO page_version VALUES ('marlotte', 'pg_0', 1, ?1, 'person:owner', 1)", [content]).unwrap();
    // The report as an Engine writes one, so an Engine can read it.
    conn.execute_batch(
        r#"UPDATE reports SET sent_by = '{"kind":"person","id":"owner","via":"socket","uid":501}';
           UPDATE attachments SET kind = 'fleet_log';"#,
    )
    .unwrap();
    drop(conn);
    let backup = upgraded_from_9(&home);
    calls(&home, "use", uses());
    (dir, home, backup)
}

fn rows_in(path: &Path) -> BTreeMap<String, Value> {
    let conn = read_only(path).unwrap();
    let mut rows = summarize(&conn).unwrap();
    rows.insert("answers 9 keeps".to_owned(), summary_of(&conn, "idempotency", &format!("NOT {}", undone(9))).unwrap());
    rows
}

/// Asserts `home`'s store is at 9 with every row of `before` that 9 can hold, those made after the upgrade included.
#[track_caller]
fn assert_kept(home: &Path, before: &BTreeMap<String, Value>, backup: &Path, what: &str) {
    let store = read_only(&home.join(STORE)).unwrap();
    assert_eq!(schema(&store).unwrap(), 9, "{what}");
    assert_eq!(master(&store).unwrap(), master(&read_only(backup).unwrap()).unwrap(), "{what}");
    for (table, summary) in summarize(&store).unwrap() {
        if !["settings", "schema_migrations"].contains(&&*table) {
            let kept = if table == "idempotency" { "answers 9 keeps" } else { &table };
            assert_eq!(&summary, &before[kept], "{what}: {table}");
        }
    }
    assert_eq!(report_folders(&home.join(REPORTS)), ["1", "2"], "{what}: later reports keep their files");
}

/// Every migration after [`KEEPS_FROM`] must leave the tables before it as they were, or a rollback that keeps the
/// store's records would put back a store the older Engine does not know.
#[test]
fn every_schema_after_9_only_adds_tables() {
    let at = |to: u32| {
        let conn = Connection::open_in_memory().unwrap();
        migrate_to(&conn, to);
        master(&conn).unwrap()
    };
    let (nine, latest) = (at(KEEPS_FROM as u32), at(LATEST));
    assert!(nine.iter().all(|entry| latest.contains(entry)));
    let old: Vec<_> = nine.iter().filter(|e| e.0 == "table").map(|e| &e.1).collect();
    for added in latest.iter().filter(|entry| !nine.contains(entry)) {
        assert!(!old.contains(&&added.2), "{} {} is on an older table", added.0, added.1);
    }
}

#[test]
fn going_back_to_9_keeps_every_record_9_can_hold_and_exports_the_rest() {
    let (dir, home, backup) = used_home_from_9();
    let before = rows_in(&home.join(STORE));
    let export = dir.path().join("export");
    let done = rollback(&home, &backup, &export).unwrap();
    let Rollback::RolledBack { schema: 9, kept, returned: 0, earlier: None, reports: None, records, .. } = done else { panic!("{done:?}") };
    // Report 2 is open, and an Engine at 9 would remove it in 90 days.
    assert_eq!(records, Records::Kept { age_was: Some(90) });
    assert_kept(&home, &before, &backup, "rolled back");
    assert_eq!(rows_in(&kept), before, "the upgraded store is kept whole");

    check_export(&export).unwrap();
    let manifest: Value = serde_json::from_slice(&fs::read(export.join(MANIFEST)).unwrap()).unwrap();
    let exported: Vec<&String> = manifest["tables"].as_object().unwrap().keys().collect();
    let held = rows_in(&backup);
    let added: Vec<&String> = before.keys().filter(|t| ["idempotency", "settings"].contains(&t.as_str()) || !held.contains_key(*t)).collect();
    assert_eq!(exported, added);
    for (table, holds) in [("page_arrangement", "\"place_id\":\"after\""), ("report_state", "person:owner"), ("ship_look", "space"), ("voyage_layout", "pg_0"), ("ship_decision", "Plainly."), ("idempotency", "decisions.save")] {
        let text = fs::read_to_string(export.join(format!("{table}.jsonl"))).unwrap();
        assert!(text.contains(holds), "{table}: {text}");
    }

    // Run again it says so and changes nothing.
    let still = snapshot(dir.path());
    let again = rollback(&home, &backup, &export).unwrap();
    assert!(matches!(again, Rollback::Already { schema: 9, moved: false, records: Records::Kept { age_was: Some(90) }, .. }), "{again:?}");
    assert_same(&snapshot(dir.path()), &still, "again");

    // Upgraded again, the Pages, Voyage and reports are there, no place or state is, and all of it works.
    let second = upgraded_from_9(&home);
    let listed = calls(&home, "again", vec![
        ("pages.list", json!({"ship": "marlotte"})),
        ("reports.list", json!({})),
        ("looks.list", json!({"ship": "marlotte"})),
        ("voyage.brief", json!({"voyage": "after"})),
        ("pages.arrange", json!({"ship": "marlotte", "page": "pg_0", "base": 0, "change": {"kind": "archive"}})),
        ("layouts.list", json!({"ship": "marlotte"})),
    ]);
    let pages = listed[0]["pages"].as_array().unwrap();
    assert_eq!((pages.len(), pages.iter().all(|p| p["arrangement"]["number"] == 0)), (2, true));
    assert!(listed[1]["reports"].as_array().unwrap().iter().all(|r| r["state"] == "open"));
    assert_eq!((&listed[2]["looks"], &listed[5]["layouts"]), (&json!([]), &json!([])));
    assert!(listed[3].to_string().contains("After"));
    assert_eq!(listed[4]["arrangement"]["number"], 1);
    let before = rows_in(&home.join(STORE));
    rollback(&home, &second, &dir.path().join("second")).unwrap();
    assert_kept(&home, &before, &second, "the second time");
}

/// Stopped at every step, with and without an Engine used before the rerun: the home always has a whole store that one
/// of the two Engines opens, and the same command finishes with every record.
#[test]
fn going_back_to_9_stopped_at_any_step_loses_nothing_and_finishes_on_a_rerun() {
    for step in ["exported", "staged", "published", "linked", "in place"] {
        for engine_between in [false, true] {
            let what = format!("{step}, Engine between: {engine_between}");
            let (dir, home, backup) = used_home_from_9();
            let export = dir.path().join("export");
            let mut before = rows_in(&home.join(STORE));
            let error = rollback_with(&home, &backup, &export, &Faults { stop_at: Some(step), ..Faults::default() }).unwrap_err();
            assert!(error.contains(&format!("stopped at {step}")), "{what}: {error}");
            let restored = step == "in place";
            assert_eq!(version(&home.join(STORE)), if restored { 9 } else { LATEST }, "{what}");
            if !restored {
                assert_eq!(rows_in(&home.join(STORE)), before, "{what}");
                if engine_between {
                    calls(&home, "between", vec![new_page("Between")]);
                    before = rows_in(&home.join(STORE));
                }
            }
            match rollback(&home, &backup, &export).unwrap_or_else(|e| panic!("{what}: {e}")) {
                Rollback::RolledBack { returned: 0, .. } if !restored => {}
                Rollback::Already { moved: false, .. } if restored => {}
                other => panic!("{what}: {other:?}"),
            }
            assert_kept(&home, &before, &backup, &what);
            assert_eq!(rows_in(&backup.with_file_name(KEPT)), before, "{what}");
            check_export(&export).unwrap();
            assert!(named(backup.parent().unwrap(), "store.restoring").is_empty(), "{what}");
        }
    }
}

/// A kill at each step of an upgrade: the store is whole at the old schema or the new one, and a rerun finishes.
#[test]
fn an_upgrade_killed_at_any_step_leaves_9_or_the_new_schema_whole_and_a_rerun_finishes() {
    for step in ["backed up", "verified", "manifest", "durable", "migrated"] {
        let (_dir, home) = home_at(9);
        let before = rows_in(&home.join(STORE));
        let faults = Faults { stop_at: Some(step), ..Faults::default() };
        let killed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| upgrade_with(&home, &faults)));
        assert!(killed.is_err(), "{step}");
        let migrated = step == "migrated";
        assert_eq!(version(&home.join(STORE)), if migrated { LATEST } else { 9 }, "{step}");
        let same = |now: BTreeMap<String, Value>| {
            before.iter().all(|(table, rows)| table == "schema_migrations" || &now[table] == rows)
        };
        assert!(same(rows_in(&home.join(STORE))), "{step}");
        assert_eq!(matches!(upgrade(&home).unwrap(), Upgrade::Current(_)), migrated, "{step}");
        assert_eq!(version(&home.join(STORE)), LATEST, "{step}");
        assert!(same(rows_in(&home.join(STORE))), "{step}");
        drop(crate::Engine::open(&home).unwrap());
    }
}

/// Up, back and up again, then every call sent again under its first key. One whose record is still there gets its first
/// reply. One whose record went is made again, so a success always means it is stored.
#[test]
fn a_call_repeated_after_going_back_is_saved_again_or_answered_from_a_record_that_is_there() {
    let (dir, home, backup) = used_home_from_9();
    let count = |table: &str| {
        let store = read_only(&home.join(STORE)).unwrap();
        store.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get::<_, u32>(0)).unwrap()
    };
    let old = ["page_version", "voyage_entries", "reports"];
    let new = ["page_arrangement", "report_state", "ship_look", "voyage_layout", "ship_decision", "ship_rule"];
    let made = (old.map(count), new.map(count));
    assert_eq!(made.1, [2, 1, 1, 1, 1, 1]);
    rollback(&home, &backup, &dir.path().join("export")).unwrap();
    upgraded_from_9(&home);
    assert_eq!((old.map(count), new.map(count)), (made.0, [0; 6]));
    let again = calls(&home, "use", uses());
    assert_eq!((old.map(count), new.map(count)), made);
    // And once more, now from the kept answers.
    assert_eq!(calls(&home, "use", uses()), again);
    assert_eq!((old.map(count), new.map(count)), made);
}

/// From 10 the decisions and rules stay, and so do their answers. Only what 11 added is made again.
#[test]
fn going_back_to_10_keeps_the_answers_to_the_decisions_it_keeps() {
    let (dir, home) = home_at(10);
    let content = r#"{"ship":"marlotte","page":"pg_0","revision":1,"title":"Before","paragraphs":[]}"#;
    Connection::open(home.join(STORE))
        .unwrap()
        .execute("INSERT INTO page_version VALUES ('marlotte', 'pg_0', 1, ?1, 'person:owner', 1)", [content])
        .unwrap();
    let Upgrade::Upgraded { from: 10, backup, .. } = upgrade(&home).unwrap() else { panic!("expected 10") };
    let some = || vec![
        ("decisions.save", json!({"ship": "marlotte", "decision": "house", "base": 0,
            "from": {"kind": "owner", "question": "How?", "words": "Plainly."}})),
        ("pages.arrange", json!({"ship": "marlotte", "page": "pg_0", "base": 0, "change": {"kind": "archive"}})),
    ];
    let first = calls(&home, "some", some());
    rollback(&home, &backup, &dir.path().join("export")).unwrap();
    upgrade(&home).unwrap();
    let again = calls(&home, "some", some());
    assert_eq!(again[0], first[0], "the decision is there, and so is its first reply");
    assert_ne!(again[1]["id"], first[1]["id"], "the Page was archived again");
}

/// An assignment outlives a rollback to 9, and the Ship it named does not. Its repeat puts the Ship back and says so,
/// whether or not the work is handed back, and whether or not the Engine at 9 kept an answer to a repeat of its own.
#[test]
fn a_repeated_assignment_gets_the_ship_that_was_not_kept_back() {
    for (handed_back, answered_at_9) in [(false, false), (true, false), (false, true), (true, true)] {
        let at = format!("handed back {handed_back}, answered at 9 {answered_at_9}");
        let (dir, home, backup) = used_home_from_9();
        let send = |op: &str, key: &str, input: Value| {
            let call = marlotte_engine_api::Call::new(op, input).with_idempotency_key(key);
            crate::Engine::open(&home).unwrap().dispatch(call, &owner_of(&home))
        };
        let input = json!({"voyage": "after", "kind": "assignment", "level": "recorded", "ship": "marlotte",
            "body": {"step": "t", "holder": {"role": "builder"}}});
        let repeat = || send("voyage.record", "assign", input.clone());
        let first = repeat().result.unwrap();
        assert_eq!(repeat().result.unwrap(), first, "{at}");
        assert!(first.get("ship_restored").is_none(), "{at}");
        let id = first["id"].as_str().unwrap();
        if handed_back {
            let done = json!({"voyage": "after", "kind": "handback", "level": "recorded", "body": {"assignment": id, "outcome": "done"}});
            assert!(send("voyage.record", "done", done).ok, "{at}");
        }
        // The kept answer, as an Engine at 9 writes it again when the call is repeated there.
        let store = home.join(STORE);
        let columns = "caller_kind, caller_id, key, op, v, at, reply, call";
        let answer = "key = 'assign'";
        let conn = Connection::open(&store).unwrap();
        conn.execute_batch(&format!("ATTACH '{}' AS aside; CREATE TABLE aside.kept AS SELECT {columns} FROM idempotency WHERE {answer};",
            dir.path().join("aside").display())).unwrap();
        drop(conn);
        rollback(&home, &backup, &dir.path().join("export")).unwrap();
        if answered_at_9 {
            let conn = Connection::open(&store).unwrap();
            conn.execute_batch(&format!("ATTACH '{}' AS aside; INSERT INTO idempotency ({columns}) SELECT {columns} FROM aside.kept;",
                dir.path().join("aside").display())).unwrap();
        }
        upgraded_from_9(&home);

        // Until then a plan is refused, and nothing says to replace the assignment.
        let plan = json!({"ship": "marlotte", "assignment": id, "base": 0, "does": "t", "areas": ["a"], "reviewer": "checker"});
        let error = send("rules.plan", "plan-1", plan.clone()).error.unwrap();
        assert_eq!(error.details["reason"], "needs_ship", "{at}: {}", error.message);
        assert!(error.message.contains("again, unchanged") && !error.message.contains("replaces"), "{at}: {}", error.message);

        // Another call under the key puts nothing back.
        let mut other = input.clone();
        other["ship"] = json!("elsewhere");
        assert_eq!(send("voyage.record", "assign", other).error.unwrap().details["reason"], "idempotency_key_reused", "{at}");

        let count = || read_only(&store).unwrap().query_row("SELECT count(*) FROM voyage_entries", [], |r| r.get::<_, u32>(0)).unwrap();
        let entries = count();
        let again = repeat();
        assert!(again.ok, "{at}: {:?}", again.error);
        let again = again.result.unwrap();
        assert_eq!((&again["id"], &again["seq"], &again["ship_restored"]), (&first["id"], &first["seq"], &json!("marlotte")), "{at}");
        assert_eq!(repeat().result.unwrap(), again, "{at}: the kept answer is the new one");
        assert_eq!(count(), entries, "{at}: no second entry");
        let ship: String = read_only(&store).unwrap().query_row("SELECT ship FROM assignment_ship WHERE assignment = ?1", [id], |r| r.get(0)).unwrap();
        assert_eq!(ship, "marlotte", "{at}");
        let planned = send("rules.plan", "plan-2", plan);
        assert!(planned.error.as_ref().is_none_or(|e| e.details["reason"] != "needs_ship"), "{at}: {:?}", planned.error);
    }
}

/// Every call that changes something is either one 9 can hold the record of, or in [`ANSWERS`]. A new one must choose.
#[test]
fn every_call_whose_record_a_rollback_drops_is_known() {
    let known: std::collections::BTreeSet<&str> = ANSWERS.iter().map(|(_, op)| *op).collect();
    let nine = [
        "authority.", "crew.", "narratives.record", "pages.save", "reports.create", "settings.set", "threads.", "voyage.record",
    ];
    let rest: Vec<_> = crate::engine::mutating().into_iter().filter(|op| !nine.iter().any(|n| op.starts_with(n))).collect();
    assert_eq!(rest, known.into_iter().collect::<Vec<_>>());
}

/// An older Engine removes a report 90 days after it was made, so a rollback raises its limit while any is kept: one
/// resolved and just short of 90 days would go within seconds, and one of 84 days within the week.
#[test]
fn going_back_raises_the_age_limit_while_any_report_is_kept() {
    const DAY: i64 = 86_400;
    for (age, later) in [(90 * DAY - 5, 60), (84 * DAY, 7 * DAY), (0, 400 * DAY)] {
        let (dir, home, backup) = used_home_from_9();
        calls(&home, "resolve", vec![("reports.resolve", json!({"report": 2, "resolved": true}))]);
        let now = OffsetDateTime::now_utc().unix_timestamp();
        Connection::open(home.join(STORE)).unwrap().execute("UPDATE reports SET created_at = ?1", [now - age]).unwrap();
        let done = rollback(&home, &backup, &dir.path().join("export")).unwrap();
        assert!(matches!(done, Rollback::RolledBack { records: Records::Kept { age_was: Some(90) }, .. }), "{age}: {done:?}");
        // What the older Engine's sweep asks.
        let conn = read_only(&home.join(STORE)).unwrap();
        let days = crate::settings::read(&conn, REPORT_MAX_AGE_DAYS).unwrap() as i64;
        let goes = |days: i64| -> u32 {
            let cutoff = now + later - days * DAY;
            conn.query_row("SELECT count(*) FROM reports WHERE expired_at IS NULL AND created_at < ?1", [cutoff], |r| r.get(0)).unwrap()
        };
        assert_eq!((goes(90), goes(days)), (2, 0), "{age}");
    }
}

#[test]
fn going_back_leaves_the_age_limit_alone_when_no_report_is_kept() {
    let (dir, home, backup) = used_home_from_9();
    Connection::open(home.join(STORE)).unwrap().execute("UPDATE reports SET expired_at = 1, expired_note = 'gone'", []).unwrap();
    let done = rollback(&home, &backup, &dir.path().join("export")).unwrap();
    assert!(matches!(done, Rollback::RolledBack { records: Records::Kept { age_was: None }, .. }), "{done:?}");
}
