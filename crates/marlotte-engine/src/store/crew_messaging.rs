//! Schema 5, the crew-messaging pilot (plan §3.13.6, §3.14.6). Built and run only under `--cfg crew_messaging`.
//! The migration from a schema 4 store keeps every record, and the store itself refuses to edit or delete
//! messages and agreements (M12) or to move a thread to another scope (M21).

use std::path::{Path, PathBuf};

use rusqlite::{params, Connection};

use super::{migration_digest, open, open_upgrading, schema, BACKUPS, LATEST, MIGRATIONS};

const HASH_A: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const HASH_B: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

const CREW_TABLES: &[&str] = &[
    "crew_owner",
    "crew_owner_replaced",
    "crew_role",
    "crew_claim",
    "crew_binding",
    "crew_thread",
    "crew_thread_party",
    "crew_message",
    "crew_message_state",
    "crew_agreement",
];

/// A schema 4 store as a default build leaves it, with a record in every table.
fn schema_4_fixture(dir: &Path) -> PathBuf {
    let path = dir.join("fleet.sqlite");
    let conn = Connection::open(&path).unwrap();
    for (to, sql) in MIGRATIONS.iter().take_while(|(to, _)| *to <= 4) {
        conn.execute_batch(sql).unwrap();
        conn.pragma_update(None, "user_version", to).unwrap();
    }
    conn.execute_batch(
        "INSERT INTO reports (created_at, note) VALUES (1, 'a report');
         INSERT INTO attachments (report, kind, media_type, bytes, path) VALUES (1, 'log', 'text/plain', 3, 'a/log');
         INSERT INTO events (id, at, type, v, data) VALUES ('ev_1', 1, 'report.created', 1, '{}');
         INSERT INTO receipts (id, at, op, v, caller, outcome) VALUES ('rc_1', 1, 'reports.create', 1, 'person:owner', 'ok');
         INSERT INTO idempotency (caller_kind, caller_id, key, op, v, at, reply, call)
             VALUES ('person', 'owner', 'k1', 'reports.create', 1, 1, '{}', '{}');
         INSERT INTO settings (key, value) VALUES ('retention_days', '90');
         INSERT INTO meta (key, value) VALUES ('report_counter', 1);
         INSERT INTO voyage_entries (id, voyage, kind, level, trust, caller_kind, caller_id, occurred_at,
             recorded_at, refs, body, key, call)
             VALUES ('ve_1', 'crew-messaging', 'voyage', 'recorded', 'asserted', 'agent', 'a', 1, 1, '[]', '{}', 'k', '{}');",
    )
    .unwrap();
    path
}

fn dump(conn: &Connection, table: &str) -> Vec<String> {
    let mut statement = conn.prepare(&format!("SELECT * FROM {table} ORDER BY rowid")).unwrap();
    let columns = statement.column_count();
    statement
        .query_map([], |row| {
            let mut out = Vec::new();
            for n in 0..columns {
                out.push(format!("{:?}", row.get_ref(n)?));
            }
            Ok(out.join("|"))
        })
        .unwrap()
        .map(Result::unwrap)
        .collect()
}

fn tables(conn: &Connection) -> Vec<String> {
    let mut statement = conn.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").unwrap();
    statement.query_map([], |row| row.get(0)).unwrap().map(Result::unwrap).collect()
}

/// A role, its live binding, a Ship thread, a message, its state and an agreement.
fn crew_rows() -> String {
    format!(
        "INSERT INTO crew_role (id, ship, name, title, registered_by, registered_at)
             VALUES ('cr_1', 'marlotte', 'ux-principal', 'UX Principal', 'person:owner', 1);
         INSERT INTO crew_claim (id, role, provider, harness, label, token_sha256, claimed_by, claimed_at, state, decided_at)
             VALUES ('cl_1', 'cr_1', 'claude', 'claude-code', 'session', '{HASH_A}', 'agent:s', 1, 'bound', 2);
         INSERT INTO crew_binding (id, role, epoch, claim, token_sha256, provider, harness, label, bound_at)
             VALUES ('bd_1', 'cr_1', 1, 'cl_1', '{HASH_A}', 'claude', 'claude-code', 'session', 2);
         INSERT INTO crew_thread (id, subject, scope_kind, ship, voyage, opened_by, opened_at)
             VALUES ('th_1', 'Hello', 'ship', 'marlotte', NULL, 'cr_1', 3);
         INSERT INTO crew_thread_party (thread, party) VALUES ('th_1', 'cr_1'), ('th_1', 'owner');
         INSERT INTO crew_message (id, thread, seq, from_party, from_binding, from_epoch, kind, body, refs, key,
             canonical, posted_at)
             VALUES ('ms_1', 'th_1', 1, 'cr_1', 'bd_1', 1, 'proposal', 'Ship it?', '[]', 'k1', '{{}}', 4);
         INSERT INTO crew_message_state (message, party) VALUES ('ms_1', 'owner');
         INSERT INTO crew_agreement (message, agreed_by, agreed_at, entry) VALUES ('ms_1', 'person:owner', 5, 've_1');"
    )
}

/// A migrated store with a role, its live binding, a Ship thread, a message, its state and an agreement.
fn crew_store(dir: &Path) -> Connection {
    let conn = open_upgrading(&schema_4_fixture(dir)).unwrap();
    conn.execute_batch(&crew_rows()).unwrap();
    conn
}

fn refused(conn: &Connection, sql: &str, says: &str) {
    let error = conn.execute_batch(sql).expect_err(sql).to_string();
    assert!(error.contains(says), "{sql}: {error}");
}

#[test]
fn a_crew_messaging_build_takes_a_schema_4_store_to_6_keeping_every_record() {
    let dir = tempfile::tempdir().unwrap();
    let path = schema_4_fixture(dir.path());
    let before = Connection::open(&path).unwrap();
    let old_tables = tables(&before);
    let old_rows: Vec<Vec<String>> = old_tables.iter().map(|table| dump(&before, table)).collect();
    drop(before);

    assert_eq!(LATEST, 6);
    let conn = open_upgrading(&path).unwrap();
    assert_eq!(schema(&conn).unwrap(), 6);
    for (table, rows) in old_tables.iter().zip(&old_rows) {
        assert_eq!(&dump(&conn, table), rows, "{table} kept as it was");
    }
    let new_tables = tables(&conn);
    for table in CREW_TABLES {
        assert!(new_tables.contains(&table.to_string()), "{table} made");
        if *table == "crew_owner" {
            // The owner's row is written in the migration's commit, and its token beside the store after it.
            let token = std::fs::read(dir.path().join(crate::registry::OWNER_TOKEN)).unwrap();
            let hash: String = conn.query_row("SELECT token_sha256 FROM crew_owner", [], |r| r.get(0)).unwrap();
            assert_eq!(dump(&conn, table).len(), 1, "one owner");
            assert_eq!(hash, crate::registry::sha256_hex(&token), "the row is the file's token");
        } else {
            assert!(dump(&conn, table).is_empty(), "{table} starts empty");
        }
    }
    for table in ["narratives", "schema_migrations"] {
        assert!(new_tables.contains(&table.to_string()), "schema 6 made {table}");
    }
    assert_eq!(new_tables.len(), old_tables.len() + CREW_TABLES.len() + 2, "nothing else added: {new_tables:?}");
    let backups: Vec<_> = std::fs::read_dir(dir.path().join(BACKUPS)).unwrap().collect();
    assert_eq!(backups.len(), 1, "the schema 4 store was backed up before migrating");
}

/// S1 of the final review: the Engine's own start never migrates a store that holds anything. Only `upgrade`,
/// which proves its backup restores first, takes it to 5.
#[test]
fn a_crew_engine_refuses_a_schema_4_store_and_changes_nothing() {
    let dir = tempfile::tempdir().unwrap();
    let path = schema_4_fixture(dir.path());
    let before = std::fs::read(&path).unwrap();
    for _ in 0..2 {
        let error = open(&path).unwrap_err();
        assert_eq!(error.details["reason"], "upgrade_required", "{}", error.message);
        let want = format!("fleet.sqlite has schema 4; run `marlotte-fleetd upgrade --home {}` first.", dir.path().display());
        assert_eq!(error.message, want);
        assert_eq!(std::fs::read(&path).unwrap(), before, "the store is byte-identical");
    }
    let mut left: Vec<_> = std::fs::read_dir(dir.path()).unwrap().map(|e| e.unwrap().file_name()).collect();
    left.sort();
    assert_eq!(left, ["fleet.sqlite"], "no backup, no owner token, no journal files");
    let mode: String = Connection::open(&path).unwrap().query_row("PRAGMA journal_mode", [], |row| row.get(0)).unwrap();
    assert_eq!(mode, "delete", "not even switched to WAL");
}

/// An empty store has nothing to back up, so a crew Engine makes it at its latest schema directly.
#[test]
fn a_crew_engine_makes_a_new_store_at_schema_6() {
    let dir = tempfile::tempdir().unwrap();
    let conn = open(&dir.path().join("fleet.sqlite")).unwrap();
    assert_eq!(schema(&conn).unwrap(), 6);
    assert!(!dir.path().join(BACKUPS).exists(), "nothing to back up");
    assert!(dir.path().join(crate::registry::OWNER_TOKEN).is_file());
    drop(conn);
    // And a store already at 6 opens as before.
    assert_eq!(schema(&open(&dir.path().join("fleet.sqlite")).unwrap()).unwrap(), 6);
}

#[test]
fn m12_a_message_or_agreement_cannot_be_edited_deleted_or_replaced() {
    let dir = tempfile::tempdir().unwrap();
    let conn = crew_store(dir.path());
    let messages = dump(&conn, "crew_message");
    let agreements = dump(&conn, "crew_agreement");

    refused(&conn, "UPDATE crew_message SET body = 'Changed' WHERE id = 'ms_1'", "Messages are append-only.");
    refused(&conn, "DELETE FROM crew_message WHERE id = 'ms_1'", "Messages are append-only.");
    refused(
        &conn,
        "INSERT OR REPLACE INTO crew_message (id, thread, seq, from_party, from_binding, from_epoch, kind, body,
             refs, key, canonical, posted_at)
             VALUES ('ms_1', 'th_1', 1, 'cr_1', 'bd_1', 1, 'message', 'Changed', '[]', 'k1', '{}', 9)",
        "Messages are append-only.",
    );
    refused(
        &conn,
        "INSERT OR REPLACE INTO crew_message (id, thread, seq, from_party, kind, body, refs, key, canonical, posted_at)
             VALUES ('ms_2', 'th_1', 1, 'owner', 'message', 'Same seq', '[]', 'k9', '{}', 9)",
        "Messages are append-only.",
    );
    refused(&conn, "UPDATE crew_agreement SET entry = NULL", "Agreements are append-only.");
    refused(&conn, "DELETE FROM crew_agreement", "Agreements are append-only.");
    refused(
        &conn,
        "INSERT OR REPLACE INTO crew_agreement (message, agreed_by, agreed_at) VALUES ('ms_1', 'person:owner', 9)",
        "Agreements are append-only.",
    );
    assert_eq!(dump(&conn, "crew_message"), messages, "the original is byte-identical");
    assert_eq!(dump(&conn, "crew_agreement"), agreements);

    // A correction is a new message; the original stays.
    conn.execute_batch(
        "INSERT INTO crew_message (id, thread, seq, from_party, from_binding, from_epoch, kind, body, refs, corrects,
             key, canonical, posted_at)
             VALUES ('ms_2', 'th_1', 2, 'cr_1', 'bd_1', 1, 'message', 'Ship it on Friday?', '[]', 'ms_1', 'k2', '{}', 6)",
    )
    .unwrap();
    assert_eq!(dump(&conn, "crew_message")[0], messages[0]);
}

#[test]
fn m21_a_thread_has_one_scope_and_keeps_it() {
    let dir = tempfile::tempdir().unwrap();
    let conn = crew_store(dir.path());
    let threads = dump(&conn, "crew_thread");

    refused(
        &conn,
        "INSERT INTO crew_thread (id, subject, scope_kind, ship, voyage, opened_by, opened_at)
             VALUES ('th_2', 'x', 'ship', 'marlotte', 'crew-messaging', 'owner', 1)",
        "CHECK constraint failed",
    );
    refused(
        &conn,
        "INSERT INTO crew_thread (id, subject, scope_kind, ship, voyage, opened_by, opened_at)
             VALUES ('th_2', 'x', 'voyage', 'marlotte', NULL, 'owner', 1)",
        "CHECK constraint failed",
    );
    refused(
        &conn,
        "INSERT INTO crew_thread (id, subject, scope_kind, ship, voyage, opened_by, opened_at)
             VALUES ('th_2', 'x', 'mission', 'marlotte', NULL, 'owner', 1)",
        "CHECK constraint failed",
    );
    for change in [
        "scope_kind = 'voyage', voyage = 'crew-messaging'",
        "ship = 'elsewhere'",
        "voyage = 'crew-messaging'",
        "subject = 'Changed'",
    ] {
        refused(
            &conn,
            &format!("UPDATE crew_thread SET {change} WHERE id = 'th_1'"),
            "A thread keeps the scope and subject it opened with.",
        );
    }
    refused(&conn, "DELETE FROM crew_thread", "Threads are never deleted.");
    refused(&conn, "DELETE FROM crew_thread_party", "A thread keeps its participants.");
    refused(&conn, "UPDATE crew_thread_party SET party = 'cr_2'", "A thread keeps its participants.");
    assert_eq!(dump(&conn, "crew_thread"), threads);

    conn.execute_batch(
        "INSERT INTO crew_thread (id, subject, scope_kind, ship, voyage, opened_by, opened_at)
             VALUES ('th_2', 'Plan', 'voyage', 'marlotte', 'crew-messaging', 'owner', 1)",
    )
    .unwrap();
}

#[test]
fn a_binding_ends_once_and_one_role_has_one_live_binding() {
    let dir = tempfile::tempdir().unwrap();
    let conn = crew_store(dir.path());
    let claim_b = format!(
        "INSERT INTO crew_claim (id, role, provider, harness, label, token_sha256, claimed_by, claimed_at, state, decided_at)
             VALUES ('cl_2', 'cr_1', 'openai', 'codex', 'session 2', '{HASH_B}', 'agent:t', 7, 'bound', 8)"
    );
    conn.execute_batch(&claim_b).unwrap();
    let bind_b = format!(
        "INSERT INTO crew_binding (id, role, epoch, claim, token_sha256, provider, harness, label, bound_at)
             VALUES ('bd_2', 'cr_1', 2, 'cl_2', '{HASH_B}', 'openai', 'codex', 'session 2', 8)"
    );
    refused(&conn, &bind_b, "Crew bindings are never replaced or deleted.");
    refused(&conn, &bind_b.replace("INSERT", "INSERT OR REPLACE"), "Crew bindings are never replaced or deleted.");
    assert_eq!(dump(&conn, "crew_binding").len(), 1, "epoch 1 still there and live");

    refused(&conn, "UPDATE crew_binding SET ended_at = 8 WHERE id = 'bd_1'", "CHECK constraint failed");
    conn.execute_batch("UPDATE crew_binding SET ended_at = 8, end_reason = 'replaced' WHERE id = 'bd_1'").unwrap();
    conn.execute_batch(&bind_b).unwrap();
    refused(
        &conn,
        "UPDATE crew_binding SET ended_at = 9, end_reason = 'released' WHERE id = 'bd_1'",
        "A crew binding ends once",
    );
    refused(&conn, "UPDATE crew_binding SET ended_at = NULL, end_reason = NULL WHERE id = 'bd_1'", "ends once");
    refused(&conn, "UPDATE crew_binding SET epoch = 3 WHERE id = 'bd_2'", "ends once");
    refused(&conn, "DELETE FROM crew_binding", "Crew bindings are never replaced or deleted.");

    // The ended binding cannot send; the live one can.
    refused(
        &conn,
        "INSERT INTO crew_message (id, thread, seq, from_party, from_binding, from_epoch, kind, body, refs, key,
             canonical, posted_at)
             VALUES ('ms_2', 'th_1', 2, 'cr_1', 'bd_1', 1, 'message', 'Late', '[]', 'k2', '{}', 9)",
        "The binding that sent this message has ended.",
    );
    conn.execute_batch(
        "INSERT INTO crew_message (id, thread, seq, from_party, from_binding, from_epoch, kind, body, refs, key,
             canonical, posted_at)
             VALUES ('ms_2', 'th_1', 2, 'cr_1', 'bd_2', 2, 'message', 'Here', '[]', 'k2', '{}', 9)",
    )
    .unwrap();
}

#[test]
fn roles_and_claims_are_never_deleted_and_a_claim_is_decided_once() {
    let dir = tempfile::tempdir().unwrap();
    let conn = crew_store(dir.path());
    refused(&conn, "DELETE FROM crew_role", "Crew roles are never changed or deleted.");
    refused(&conn, "UPDATE crew_role SET name = 'first-mate'", "Crew roles are never changed or deleted.");
    for bad in ["UX", "ux principal", "-ux", "ux-", ""] {
        let error = conn
            .execute(
                "INSERT INTO crew_role (id, ship, name, title, registered_by, registered_at)
                 VALUES ('cr_9', 'marlotte', ?1, 'x', 'person:owner', 1)",
                params![bad],
            )
            .expect_err(bad)
            .to_string();
        assert!(error.contains("CHECK constraint failed"), "{bad:?}: {error}");
    }
    refused(
        &conn,
        "INSERT OR REPLACE INTO crew_role (id, ship, name, title, registered_by, registered_at)
             VALUES ('cr_2', 'marlotte', 'ux-principal', 'Taken', 'person:owner', 1)",
        "Crew roles are never changed or deleted.",
    );
    refused(&conn, "DELETE FROM crew_claim", "Crew claims are never deleted.");
    refused(&conn, "UPDATE crew_claim SET state = 'declined', decided_at = 9", "decided once");
    conn.execute_batch("UPDATE crew_message_state SET delivered_at = 1 WHERE party = 'owner'").unwrap();
    refused(&conn, "UPDATE crew_message_state SET delivered_at = 2", "A message state is set once.");
    refused(&conn, "DELETE FROM crew_message_state", "A message state is set once.");
}

/// A store at 5 as the dogfood Engine leaves it: schema 4's records, the owner and every crew table with a row.
fn schema_5_fixture(dir: &Path) -> PathBuf {
    let path = schema_4_fixture(dir);
    let conn = Connection::open(&path).unwrap();
    let (_, sql) = MIGRATIONS.iter().find(|(to, _)| *to == 5).unwrap();
    conn.execute_batch(sql).unwrap();
    let token = crate::registry::new_token().unwrap();
    crate::registry::insert_owner(&conn, &token).unwrap();
    std::fs::write(dir.join(crate::registry::OWNER_TOKEN), &token).unwrap();
    conn.pragma_update(None, "user_version", 5).unwrap();
    conn.execute_batch(&crew_rows()).unwrap();
    path
}

fn ledger(conn: &Connection) -> Vec<(u32, String, String)> {
    let mut q = conn.prepare("SELECT id, name, digest FROM schema_migrations ORDER BY id").unwrap();
    q.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap().map(Result::unwrap).collect()
}

fn expected_ledger() -> Vec<(u32, String, String)> {
    let names = ["reports", "idempotency_call", "voyage_journal", "crew_messaging", "narratives"];
    MIGRATIONS.iter().zip(names).map(|((id, sql), name)| (*id, name.to_owned(), migration_digest(sql))).collect()
}

/// Architecture's schema ruling: 5 to 6 is additive, so the Engine's own start takes the dogfood store there, after
/// a backup at 5, keeping every row. Migration 6 backfills the ledger for 1, 2, 4 and 5, then writes its own row.
#[test]
fn a_crew_store_at_5_moves_to_6_on_start_keeping_every_row_and_backfilling_the_ledger() {
    let dir = tempfile::tempdir().unwrap();
    let path = schema_5_fixture(dir.path());
    let before = Connection::open(&path).unwrap();
    let old_tables = tables(&before);
    let old_rows: Vec<Vec<String>> = old_tables.iter().map(|table| dump(&before, table)).collect();
    drop(before);

    let (conn, replaced) = super::open_reporting(&path).unwrap();
    assert_eq!(replaced, None, "the owner token is kept");
    assert_eq!(schema(&conn).unwrap(), 6);
    for (table, rows) in old_tables.iter().zip(&old_rows) {
        assert_eq!(&dump(&conn, table), rows, "{table} kept as it was");
    }
    assert_eq!(ledger(&conn), expected_ledger());
    let backups: Vec<String> = std::fs::read_dir(dir.path().join(BACKUPS))
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .collect();
    assert!(matches!(&backups[..], [one] if one.starts_with("fleet-schema5-")), "{backups:?}");

    // Narratives are append-only from the start.
    conn.execute(
        "INSERT INTO narratives (id, subject, caller_kind, caller_id, binding, recorded_at, basis_seq, body, key, call)
         VALUES ('nr_1', 'ship', 'agent', 'first-mate@marlotte', 'bd_1', 1, 1, '{}', 'k', '{}')",
        [],
    )
    .unwrap();
    refused(&conn, "UPDATE narratives SET body = '{\"x\":1}'", "Narratives are append-only.");
    refused(&conn, "DELETE FROM narratives", "Narratives are append-only.");
    refused(
        &conn,
        "INSERT OR REPLACE INTO narratives (id, subject, caller_kind, caller_id, recorded_at, basis_seq, body, key, call)
         VALUES ('nr_1', 'ship', 'agent', 'a', 2, 2, '{}', 'k2', '{}')",
        "Narratives are append-only.",
    );
    drop(conn);
    // And it opens again at 6 with nothing more to do.
    assert_eq!(ledger(&open(&path).unwrap()), expected_ledger());
}

/// The crew path from schema 1 through 2, 4, 5 and 6 keeps every row, and the ledger names each migration.
#[test]
fn the_crew_path_from_1_to_6_keeps_every_row_and_records_each_migration() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("fleet.sqlite");
    let conn = Connection::open(&path).unwrap();
    conn.execute_batch(MIGRATIONS[0].1).unwrap();
    conn.pragma_update(None, "user_version", 1).unwrap();
    conn.execute_batch(
        "INSERT INTO reports (created_at, note) VALUES (1, 'a report');
         INSERT INTO idempotency (caller_kind, caller_id, key, op, v, at, reply)
             VALUES ('person', 'owner', 'k1', 'reports.create', 1, 1, '{}');",
    )
    .unwrap();
    let old: Vec<(String, Vec<String>)> = ["reports", "idempotency"].iter().map(|t| (t.to_string(), dump(&conn, t))).collect();
    drop(conn);

    let conn = open_upgrading(&path).unwrap();
    assert_eq!(schema(&conn).unwrap(), 6);
    assert_eq!(ledger(&conn), expected_ledger());
    for (table, rows) in &old {
        let trim = |rows: Vec<String>| -> Vec<String> { rows.iter().map(|row| row.trim_end_matches("|Null").to_owned()).collect() };
        assert_eq!(trim(dump(&conn, table)), trim(rows.clone()), "{table} kept; later columns are added empty");
    }
}

/// A store at 6 as this build makes it, its ledger changed by `change`, refused with `reason` and left as it was.
fn refused_ledger(change: &str, reason: &str) -> marlotte_engine_api::EngineError {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("fleet.sqlite");
    drop(open(&path).unwrap());
    Connection::open(&path).unwrap().execute_batch(change).unwrap();
    let before = std::fs::read(&path).unwrap();
    let error = open(&path).unwrap_err();
    assert_eq!(error.details["reason"], reason, "{}", error.message);
    assert_eq!(std::fs::read(&path).unwrap(), before, "the store is left exactly as it was");
    error
}

/// Architecture's check order: a store above this build's newest schema is a descendant, refused `schema_newer`
/// before its ledger is read, even when the ledger holds a migration this build lacks.
#[test]
fn a_store_past_this_build_is_newer_whatever_its_ledger_holds() {
    let error = refused_ledger(
        "INSERT INTO schema_migrations (id, name, digest, applied_at) VALUES (7, 'authority', 'x', '2026-12-17T00:00:00Z');
         PRAGMA user_version = 7;",
        "schema_newer",
    );
    assert!(error.message.contains("schema 7, newer than this Engine knows (6)"), "{}", error.message);
}

/// At or below this build's newest schema, a ledger holding a migration this build does not have came from
/// another branch: refused by name.
#[test]
fn a_store_holding_a_migration_this_build_lacks_is_refused_by_name() {
    let error = refused_ledger(
        "INSERT INTO schema_migrations (id, name, digest, applied_at) VALUES (3, 'qualified_reads', 'x', '2026-12-17T00:00:00Z')",
        "schema_unknown_migration",
    );
    assert_eq!(error.details["migrations"], serde_json::json!([3]));
    assert!(error.message.contains("holds migration 3, which this Engine does not have"), "{}", error.message);
}

/// Review 2: the ledger must record every migration up to the store's schema. A missing row is a mismatch naming
/// the migration. (A known row past the schema needs a migration above 6 to reach; P1 brings one.)
#[test]
fn a_ledger_missing_a_migration_or_past_the_schema_is_a_mismatch() {
    let error = refused_ledger("DELETE FROM schema_migrations WHERE id = 5", "schema_mismatch");
    assert_eq!(error.details["migration"], 5);
    assert!(error.message.contains("migration 5 is not this Engine's: the ledger has no row for it"), "{}", error.message);
    assert!(error.message.contains("It was changed outside this Engine or made by another branch"), "{}", error.message);

    let error = refused_ledger("DELETE FROM schema_migrations WHERE id = 6", "schema_mismatch");
    assert_eq!(error.details["migration"], 6);
}

/// B of the ledger ruling: a migration this build has, applied with other SQL, as a diverging branch would leave
/// it, is refused as a mismatch naming the migration; so is a store at 6 with no ledger at all.
#[test]
fn a_store_whose_migration_differs_from_this_builds_is_refused_as_a_mismatch() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("fleet.sqlite");
    drop(open(&path).unwrap());
    let conn = Connection::open(&path).unwrap();
    conn.execute("UPDATE schema_migrations SET digest = 'other' WHERE id = 5", []).unwrap();
    drop(conn);
    let before = std::fs::read(&path).unwrap();
    let error = open(&path).unwrap_err();
    assert_eq!(error.details["reason"], "schema_mismatch", "{}", error.message);
    assert_eq!(error.details["migration"], 5);
    assert!(error.message.contains("migration 5 is not this Engine's: its SQL differs"), "{}", error.message);
    assert_eq!(std::fs::read(&path).unwrap(), before);

    Connection::open(&path).unwrap().execute_batch("DROP TABLE schema_migrations").unwrap();
    let error = open(&path).unwrap_err();
    assert_eq!(error.details["reason"], "schema_mismatch", "{}", error.message);
    assert_eq!(error.details["migration"], 6);
    assert!(error.message.contains("it has no ledger"), "{}", error.message);
}
