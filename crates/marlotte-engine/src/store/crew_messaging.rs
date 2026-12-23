//! Schema 5, the crew-messaging pilot (plan §3.13.6, §3.14.6). Built and run only under `--cfg crew_messaging`.
//! The migration from a schema 4 store keeps every record, and the store itself refuses to edit or delete
//! messages and agreements (M12) or to move a thread to another scope (M21).

use std::path::{Path, PathBuf};

use rusqlite::{params, Connection};

use super::{migration_digest, open, open_upgrading, schema, BACKUPS, LATEST, MIGRATIONS};

const HASH_A: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const HASH_B: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

const STRUCTURE_TABLES: &[&str] = &["crew_structure", "crew_structure_role"];

const PAGE_TABLES: &[&str] = &["page_version", "page_access", "page_receipt"];

const RULE_TABLES: &[&str] = &["ship_decision", "decision_draft", "ship_rule", "assignment_ship", "rule_plan", "rule_work", "rule_answer"];

const PLACE_TABLES: &[&str] = &["page_arrangement", "report_state", "ship_look", "voyage_layout"];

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

const AUTHORITY_TABLES: &[&str] = &[
    "authority_authorization",
    "authority_consumed",
    "authority_request",
    "authority_use",
    "authority_outcome",
    "authority_usage",
    "authority_log",
    "authority_consequential_path",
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
    let mut statement = conn.prepare(&format!("SELECT * FROM {table}")).unwrap();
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
fn a_crew_messaging_build_takes_a_schema_4_store_to_11_keeping_every_record() {
    let dir = tempfile::tempdir().unwrap();
    let path = schema_4_fixture(dir.path());
    let before = Connection::open(&path).unwrap();
    let old_tables = tables(&before);
    let old_rows: Vec<Vec<String>> = old_tables.iter().map(|table| dump(&before, table)).collect();
    drop(before);

    assert_eq!(LATEST, 11);
    let conn = open_upgrading(&path).unwrap();
    assert_eq!(schema(&conn).unwrap(), 11);
    for (table, rows) in old_tables.iter().zip(&old_rows) {
        // Schema 7 adds three receipt columns, all empty on the rows before it.
        let rows: Vec<String> =
            if table == "receipts" { rows.iter().map(|r| format!("{r}|Null|Null|Null")).collect() } else { rows.clone() };
        assert_eq!(dump(&conn, table), rows, "{table} kept as it was");
    }
    for table in AUTHORITY_TABLES.iter().chain(STRUCTURE_TABLES).chain(PAGE_TABLES).chain(RULE_TABLES).chain(PLACE_TABLES) {
        assert!(dump(&conn, table).is_empty(), "{table} starts empty: no role was bound or placed, no Page or rule saved");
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
    assert_eq!(
        new_tables.len(),
        old_tables.len() + CREW_TABLES.len() + AUTHORITY_TABLES.len() + STRUCTURE_TABLES.len() + PAGE_TABLES.len() + RULE_TABLES.len() + PLACE_TABLES.len() + 2,
        "nothing else added: {new_tables:?}"
    );
    let backups: Vec<_> = std::fs::read_dir(dir.path().join(BACKUPS)).unwrap().collect();
    assert_eq!(backups.len(), 1, "the schema 4 store was backed up before migrating");
}

/// S1 of the final review: the Engine's own start never migrates a store that holds anything. Only `upgrade`,
/// which proves its backup restores first, takes it to 11.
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

/// An empty store has nothing to back up, so a crew Engine makes it at schema 11 directly.
#[test]
fn a_crew_engine_makes_a_new_store_at_schema_11() {
    let dir = tempfile::tempdir().unwrap();
    let conn = open(&dir.path().join("fleet.sqlite")).unwrap();
    assert_eq!(schema(&conn).unwrap(), 11);
    assert!(!dir.path().join(BACKUPS).exists(), "nothing to back up");
    assert!(dir.path().join(crate::registry::OWNER_TOKEN).is_file());
    drop(conn);
    // And a store already at 11 opens as before.
    assert_eq!(schema(&open(&dir.path().join("fleet.sqlite")).unwrap()).unwrap(), 11);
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

/// A schema 5 store as a crew Engine left it: First mate bound, a second role bound, a third with a pending
/// claim, a declined claim and an ended binding, and a thread with a message.
fn schema_5_fixture(dir: &Path) -> PathBuf {
    let path = schema_4_fixture(dir);
    let conn = Connection::open(&path).unwrap();
    for (to, sql) in MIGRATIONS.iter().filter(|(to, _)| *to == 5) {
        conn.execute_batch(sql).unwrap();
        conn.pragma_update(None, "user_version", to).unwrap();
    }
    let h = |c: char| c.to_string().repeat(64);
    // The owner row and its token beside the store, as the Engine's start settled them.
    let token = crate::registry::new_token().unwrap();
    std::fs::write(dir.join("owner.token"), &token).unwrap();
    std::fs::set_permissions(dir.join("owner.token"), std::os::unix::fs::PermissionsExt::from_mode(0o600)).unwrap();
    conn.execute_batch(&format!(
        "INSERT INTO crew_owner (singleton, token_sha256, made_at) VALUES (1, '{o}', 1);
         INSERT INTO crew_role (id, ship, name, title, registered_by, registered_at)
             VALUES ('cr_fm', 'marlotte', 'first-mate', 'First mate', 'person:owner', 1),
                    ('cr_ux', 'marlotte', 'ux-principal', 'UX Principal', 'person:owner', 1),
                    ('cr_ar', 'marlotte', 'architecture', 'Architecture', 'person:owner', 1);
         INSERT INTO crew_claim (id, role, provider, harness, label, token_sha256, claimed_by, claimed_at, state, decided_at)
             VALUES ('cl_old', 'cr_fm', 'claude', 'claude-code', 'old', '{h1}', 'agent:s', 1, 'bound', 2),
                    ('cl_fm', 'cr_fm', 'claude', 'claude-code', 'fm', '{h2}', 'agent:s', 3, 'bound', 4),
                    ('cl_ux', 'cr_ux', 'codex', 'codex', 'ux', '{h3}', 'agent:t', 3, 'bound', 4),
                    ('cl_no', 'cr_ar', 'claude', 'claude-code', 'no', '{h4}', 'agent:u', 5, 'declined', 6),
                    ('cl_ar', 'cr_ar', 'claude', 'claude-code', 'ar', '{h5}', 'agent:u', 7, 'pending', NULL);
         INSERT INTO crew_binding (id, role, epoch, claim, token_sha256, provider, harness, label, bound_at, ended_at, end_reason)
             VALUES ('bd_old', 'cr_fm', 1, 'cl_old', '{h1}', 'claude', 'claude-code', 'old', 2, 4, 'replaced');
         INSERT INTO crew_binding (id, role, epoch, claim, token_sha256, provider, harness, label, bound_at)
             VALUES ('bd_fm', 'cr_fm', 2, 'cl_fm', '{h2}', 'claude', 'claude-code', 'fm', 4),
                    ('bd_ux', 'cr_ux', 1, 'cl_ux', '{h3}', 'codex', 'codex', 'ux', 4);
         INSERT INTO crew_thread (id, subject, scope_kind, ship, voyage, opened_by, opened_at)
             VALUES ('th_1', 'Hello', 'ship', 'marlotte', NULL, 'cr_fm', 5);
         INSERT INTO crew_thread_party (thread, party) VALUES ('th_1', 'cr_fm'), ('th_1', 'owner');
         INSERT INTO crew_message (id, thread, seq, from_party, from_binding, from_epoch, kind, body, refs, key,
             canonical, posted_at)
             VALUES ('ms_1', 'th_1', 1, 'cr_fm', 'bd_fm', 2, 'message', 'Hi', '[]', 'k1', '{{}}', 5);",
        o = crate::registry::sha256_hex(token.as_bytes()), h1 = h('1'), h2 = h('2'), h3 = h('3'), h4 = h('4'), h5 = h('5')
    ))
    .unwrap();
    path
}

/// A store at 6 as the dogfood Engine leaves it: the schema 5 fixture moved through migration 6 and its ledger.
fn schema_6_fixture(dir: &Path) -> PathBuf {
    let path = schema_5_fixture(dir);
    let mut conn = Connection::open(&path).unwrap();
    let tx = conn.transaction().unwrap();
    let (_, sql) = MIGRATIONS.iter().find(|(to, _)| *to == super::LEDGER).unwrap();
    tx.execute_batch(sql).unwrap();
    super::record_migration(&tx, super::LEDGER).unwrap();
    tx.pragma_update(None, "user_version", super::LEDGER).unwrap();
    tx.commit().unwrap();
    path
}

/// A store at 7, as the crew build before the structure leaves it: the schema 6 fixture moved through migration 7
/// and what that migration writes.
fn schema_7_fixture(dir: &Path) -> PathBuf {
    let path = schema_6_fixture(dir);
    let mut conn = Connection::open(&path).unwrap();
    let tx = conn.transaction().unwrap();
    let (_, sql) = MIGRATIONS.iter().find(|(to, _)| *to == 7).unwrap();
    tx.execute_batch(sql).unwrap();
    crate::registry::migrate_authority(&tx).unwrap();
    super::record_migration(&tx, 7).unwrap();
    tx.pragma_update(None, "user_version", 7).unwrap();
    tx.commit().unwrap();
    path
}

/// A store at 8, as the crew build before Pages leaves it: the schema 7 fixture with the structure's tables and a
/// saved structure.
fn schema_8_fixture(dir: &Path) -> PathBuf {
    let path = schema_7_fixture(dir);
    let mut conn = Connection::open(&path).unwrap();
    let tx = conn.transaction().unwrap();
    let (_, sql) = MIGRATIONS.iter().find(|(to, _)| *to == 8).unwrap();
    tx.execute_batch(sql).unwrap();
    super::record_migration(&tx, 8).unwrap();
    tx.pragma_update(None, "user_version", 8).unwrap();
    tx.execute_batch(
        "INSERT INTO crew_structure (ship, revision, roles, set_by, set_at) VALUES ('marlotte', 1, 1, 'person:owner', 8);
         INSERT INTO crew_structure_role (ship, revision, role, responsibilities) VALUES ('marlotte', 1, 'cr_fm', 'Ships');",
    )
    .unwrap();
    tx.commit().unwrap();
    path
}

/// The store itself keeps every Page revision, every access decision and every save's result, whoever writes to it.
#[test]
fn page_rows_cannot_be_edited_deleted_replaced_or_saved_out_of_order() {
    let dir = tempfile::tempdir().unwrap();
    let conn = crew_store(dir.path());
    let version = |verb: &str, page: &str, revision: u32| {
        format!(
            "{verb} INTO page_version (ship, page, revision, content, saved_by, saved_at)
             VALUES ('marlotte', '{page}', {revision}, '{{}}', 'person:owner', 1)"
        )
    };
    refused(&conn, &version("INSERT", "pg_1", 2), "A Page revision follows the last one.");
    conn.execute_batch(&version("INSERT", "pg_1", 1)).unwrap();
    conn.execute_batch(&version("INSERT", "pg_1", 2)).unwrap();
    conn.execute_batch(&version("INSERT", "pg_2", 1)).unwrap();
    refused(&conn, &version("INSERT", "pg_1", 4), "A Page revision follows the last one.");
    refused(&conn, &version("INSERT OR REPLACE", "pg_1", 1), "A Page revision follows the last one.");
    let access = |verb: &str, seq: &str, page: &str, binding: &str| {
        format!(
            "{verb} INTO page_access (seq, ship, page, revision, binding, epoch, allowed)
             VALUES ({seq}, 'marlotte', '{page}', 1, '{binding}', 1, 1)"
        )
    };
    refused(&conn, &access("INSERT", "NULL", "pg_none", "bd_1"), "FOREIGN KEY");
    refused(&conn, &access("INSERT", "NULL", "pg_1", "bd_none"), "FOREIGN KEY");
    conn.execute_batch(&access("INSERT", "NULL", "pg_1", "bd_1")).unwrap();
    conn.execute_batch(&access("INSERT", "NULL", "pg_2", "bd_1")).unwrap();
    refused(&conn, &access("INSERT OR REPLACE", "1", "pg_2", "bd_1"), "Page access is append-only.");
    let receipt = |verb: &str, key: &str, receipt: &str| {
        format!(
            "{verb} INTO page_receipt (key, receipt, recorded_at, writer, call, result)
             VALUES ('{key}', '{receipt}', 1, 'person:owner', '{{}}', '{{}}')"
        )
    };
    conn.execute_batch(&receipt("INSERT", "k1", "rc_1")).unwrap();
    refused(&conn, &receipt("INSERT OR REPLACE", "k1", "rc_2"), "Page receipts are append-only.");
    refused(&conn, &receipt("INSERT OR REPLACE", "k2", "rc_1"), "Page receipts are append-only.");
    for (table, column, says) in [
        ("page_version", "content = 'x'", "Page revisions are append-only."),
        ("page_access", "allowed = 0", "Page access is append-only."),
        ("page_receipt", "result = 'x'", "Page receipts are append-only."),
    ] {
        let before = dump(&conn, table);
        refused(&conn, &format!("UPDATE {table} SET {column}"), says);
        refused(&conn, &format!("DELETE FROM {table}"), says);
        assert_eq!(dump(&conn, table), before);
    }
}

/// The store itself keeps every rule, plan, piece of work and answer, whoever writes to it.
#[test]
fn rule_rows_cannot_be_edited_deleted_replaced_or_saved_out_of_order() {
    let dir = tempfile::tempdir().unwrap();
    let conn = crew_store(dir.path());
    for (table, named, says) in [
        ("ship_rule", "rule", "A rule revision follows the last one."),
        ("rule_plan", "assignment", "A plan revision follows the last one."),
    ] {
        let row = |verb: &str, revision: u32| {
            format!("{verb} INTO {table} (ship, {named}, revision, content, saved_by, saved_at) VALUES ('marlotte', 'a', {revision}, '{{}}', 'x', 1)")
        };
        refused(&conn, &row("INSERT", 2), says);
        conn.execute_batch(&row("INSERT", 1)).unwrap();
        refused(&conn, &row("INSERT OR REPLACE", 1), says);
        let by_rowid = row("INSERT OR REPLACE", 1).replace("(ship,", "(rowid, ship,").replace("('marlotte', 'a'", "(1, 'marlotte', 'b'");
        refused(&conn, &by_rowid, "no column named rowid");
    }
    let decision = |verb: &str, decision: &str, revision: u32, replaces: &str| {
        format!(
            "{verb} INTO ship_decision (ship, decision, revision, content, replaces, replaces_revision, saved_by, receipt, saved_at)
             VALUES ('marlotte', '{decision}', {revision}, '{{\"decision\":\"{decision}\",\"revision\":{revision}}}', {replaces}, 'x', 'rc_1', 1)"
        )
    };
    let none = "NULL, NULL";
    let follows = "A decision revision follows the last one.";
    let once = "A decision is replaced once, at its last revision, by another.";
    refused(&conn, &decision("INSERT", "a", 2, none), follows);
    conn.execute_batch(&decision("INSERT", "a", 1, none)).unwrap();
    refused(&conn, &decision("INSERT OR REPLACE", "a", 1, none), follows);
    refused(&conn, &decision("INSERT", "a", 1, none).replace("(ship,", "(rowid, ship,").replace("('marlotte'", "(1, 'marlotte'"), "no column named rowid");
    conn.execute_batch(&decision("INSERT", "a", 2, none)).unwrap();
    for (name, revision, replaces) in [("a", 3, "'a', 2"), ("b", 1, "'a', 1"), ("b", 1, "'a', 3"), ("b", 1, "'nothing', 1")] {
        refused(&conn, &decision("INSERT", name, revision, replaces), once);
    }
    for half in ["'a', NULL", "NULL, 2"] {
        assert!(conn.execute_batch(&decision("INSERT", "b", 1, half)).is_err(), "{half}");
    }
    let elsewhere = decision("INSERT", "b", 1, "'a', 2").replace("'marlotte'", "'other'");
    refused(&conn, &elsewhere, once);
    conn.execute_batch(&decision("INSERT", "b", 1, "'a', 2")).unwrap();
    refused(&conn, &decision("INSERT OR REPLACE", "c", 1, "'a', 2"), once);
    refused(&conn, &decision("INSERT", "a", 3, none), once);
    let draft = |verb: &str, seq: i32, id: &str| {
        format!(
            "{verb} INTO decision_draft (seq, id, ship, decision, base, content, drafted_by, binding, receipt, drafted_at)
             VALUES ({seq}, '{id}', 'marlotte', 'a', 0, '{{\"decision\":\"a\",\"base\":0}}', 'x', 'bd_1', 'rc_1', 1)"
        )
    };
    conn.execute_batch(&draft("INSERT", 1, "dd_1")).unwrap();
    refused(&conn, &draft("INSERT OR REPLACE", 1, "dd_2"), "Decision drafts are append-only.");
    refused(&conn, &draft("INSERT OR REPLACE", 2, "dd_1"), "Decision drafts are append-only.");
    let entry: String = conn.query_row("SELECT id FROM voyage_entries LIMIT 1", [], |r| r.get(0)).unwrap();
    let ship = |verb: &str| format!("{verb} INTO assignment_ship (assignment, ship) VALUES ('{entry}', 'marlotte')");
    conn.execute_batch(&ship("INSERT")).unwrap();
    refused(&conn, "INSERT OR REPLACE INTO assignment_ship (rowid, assignment, ship) VALUES (1, 'x', 'y')", "no column named rowid");
    for sql in [&*ship("INSERT OR REPLACE"), "UPDATE assignment_ship SET ship = 'x'", "DELETE FROM assignment_ship"] {
        refused(&conn, sql, "An assignment keeps its Ship.");
    }
    let work = |verb: &str| {
        format!(
            "{verb} INTO rule_work (seq, ship, assignment, exact, touched, content, submitted_by, binding, submitted_at)
             VALUES (1, 'marlotte', 'a', 'e', 't', '{{}}', 'x', 'bd_1', 1)"
        )
    };
    let answer = |verb: &str, seq: i32, id: &str| {
        format!(
            "{verb} INTO rule_answer (seq, id, ship, assignment, rule, asks, basis, outcome, content, answered_by, receipt, answered_at)
             VALUES ({seq}, '{id}', 'marlotte', 'a', 'r', 'q', 'b', 'holds', '{{}}', 'x', 'rc_1', 1)"
        )
    };
    conn.execute_batch(&work("INSERT")).unwrap();
    refused(&conn, &work("INSERT OR REPLACE"), "Presented work is append-only.");
    // A row at -1, which is what a trigger sees before a number is given, would refuse every later one.
    for seq in [-1, 0] {
        refused(&conn, &work("INSERT").replace("(1, 'marlotte'", &format!("({seq}, 'marlotte'")), "CHECK constraint failed");
        refused(&conn, &answer("INSERT", seq, "ra_0"), "CHECK constraint failed");
        refused(&conn, &draft("INSERT", seq, "dd_0"), "CHECK constraint failed");
    }
    conn.execute_batch(&work("INSERT").replace("(seq, ", "(").replace("(1, 'marlotte'", "('marlotte'")).unwrap();
    conn.execute_batch(&answer("INSERT", 1, "ra_1")).unwrap();
    // A high number would leave SQLite to number the next rows at random, and their order for good.
    for seq in ["3", "9223372036854775807"] {
        refused(&conn, &answer("INSERT", 2, "ra_3").replace("(2, ", &format!("({seq}, ")), "Rule answers are numbered with no gaps.");
        refused(&conn, &draft("INSERT", 2, "dd_3").replace("(2, ", &format!("({seq}, ")), "Decision drafts are numbered with no gaps.");
    }
    refused(&conn, &work("INSERT").replace("(1, 'marlotte'", "(4, 'marlotte'"), "Presented work is numbered with no gaps.");
    // Content that no reader could parse, or that names another row, would stay for good.
    let row = |table: &str, named: &str, content: &str| {
        format!("INSERT INTO {table} (ship, {named}, revision, content, saved_by, saved_at) VALUES ('marlotte', 'bad', 1, '{content}', 'x', 1)")
    };
    for sql in [
        row("ship_rule", "rule", "{"),
        row("rule_plan", "assignment", "{"),
        work("INSERT").replace("(1, 'marlotte'", "(3, 'marlotte'").replace("'{}'", "'{'"),
        answer("INSERT", 2, "ra_4").replace("'{}'", "'{'"),
        decision("INSERT", "bad", 1, none).replace("\"revision\"", "\"revision"),
        decision("INSERT", "bad", 1, none).replace("\"bad\"", "\"other\""),
        draft("INSERT", 2, "dd_4").replace("{", "[").replace("}", "]"),
        draft("INSERT", 2, "dd_4").replace("\"base\":0", "\"base\":1"),
    ] {
        assert!(conn.execute_batch(&sql).unwrap_err().to_string().contains("CHECK constraint failed"), "{sql}");
    }
    refused(&conn, &answer("INSERT OR REPLACE", 1, "ra_2"), "Rule answers are append-only.");
    refused(&conn, &answer("INSERT OR REPLACE", 2, "ra_1"), "Rule answers are append-only.");
    for (table, says) in [
        ("ship_decision", "Decision revisions are append-only."),
        ("decision_draft", "Decision drafts are append-only."),
        ("ship_rule", "Rule revisions are append-only."),
        ("rule_plan", "Plan revisions are append-only."),
        ("rule_work", "Presented work is append-only."),
        ("rule_answer", "Rule answers are append-only."),
    ] {
        let before = dump(&conn, table);
        refused(&conn, &format!("UPDATE {table} SET content = 'x'"), says);
        refused(&conn, &format!("DELETE FROM {table}"), says);
        assert_eq!(dump(&conn, table), before);
    }
}

fn ledger(conn: &Connection) -> Vec<(u32, String, String)> {
    let mut q = conn.prepare("SELECT id, name, digest FROM schema_migrations ORDER BY id").unwrap();
    q.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap().map(Result::unwrap).collect()
}

fn expected_ledger() -> Vec<(u32, String, String)> {
    let names = ["reports", "idempotency_call", "voyage_journal", "crew_messaging", "narratives", "authority", "crew_structure", "pages", "ship_rules", "page_places"];
    MIGRATIONS.iter().zip(names).map(|((id, sql), name)| (*id, name.to_owned(), migration_digest(sql))).collect()
}

/// Schema 11's three histories keep every row, in order, whatever the statement.
#[test]
fn places_states_and_looks_are_kept_in_order_and_never_changed() {
    let dir = tempfile::tempdir().unwrap();
    let conn = open(&dir.path().join("fleet.sqlite")).unwrap();
    conn.execute_batch(
        "INSERT INTO page_version VALUES ('marlotte', 'pg_1', 1, '{}', 'person:owner', 1);
         INSERT INTO reports (created_at, note) VALUES (1, 'a');",
    )
    .unwrap();
    let place = |how: &str, page: &str, number: u32| {
        format!("{how} INTO page_arrangement VALUES ('marlotte', '{page}', {number}, 'voyage', 'sail', 0, 'person:owner', 1)")
    };
    let state = |how: &str, number: u32| format!("{how} INTO report_state VALUES (1, {number}, 1, 'person:owner', 1)");
    let look = |how: &str, number: u32| format!("{how} INTO ship_look VALUES ('marlotte', '', {number}, '{{}}', 'person:owner', 1)");
    let layout = |how: &str, number: u32| format!("{how} INTO voyage_layout VALUES ('marlotte', 'sail', {number}, '{{}}', 'person:owner', 1)");
    refused(&conn, &place("INSERT", "pg_2", 1), "A Page arrangement needs its Page.");
    for (insert, order) in [
        (&(|how: &str, n| place(how, "pg_1", n)) as &dyn Fn(&str, u32) -> String, "A Page arrangement follows the last one."),
        (&state, "A report state follows the last one."),
        (&look, "A look follows the last one."),
        (&layout, "A layout follows the last one."),
    ] {
        refused(&conn, &insert("INSERT", 2), order);
        conn.execute_batch(&insert("INSERT", 1)).unwrap();
        refused(&conn, &insert("INSERT OR REPLACE", 1), order);
    }
    for (table, column, message) in [
        ("page_arrangement", "changed_by", "Page arrangements are append-only."),
        ("report_state", "set_by", "Report states are append-only."),
        ("ship_look", "set_by", "Looks are append-only."),
        ("voyage_layout", "set_by", "Layouts are append-only."),
    ] {
        refused(&conn, &format!("UPDATE {table} SET {column} = 'x'"), message);
        refused(&conn, &format!("DELETE FROM {table}"), message);
    }
}

/// A store records the digest of the SQL that made it, comments included, and is refused by a build whose SQL differs.
#[test]
fn schema_10_is_frozen() {
    let (_, sql) = MIGRATIONS.iter().find(|(id, _)| *id == 10).unwrap();
    assert_eq!(
        migration_digest(sql),
        "c972c78e8abf6889adea0be45dc7b7846fc0825fb93e8bd748ce966c39667894",
        "schema 10's SQL is frozen, comments included: every store at 10 would be refused. Restore it, and add a new migration instead"
    );
}

/// Architecture's ruling on the first upgrade to 7: every migrated authorization and every default is created
/// held, each claim becomes a `bind` request, and nothing is rebound, removed or changed.
#[test]
fn a_crew_messaging_build_takes_a_schema_5_store_to_11_holding_every_authorization_and_keeping_every_record() {
    let dir = tempfile::tempdir().unwrap();
    let path = schema_5_fixture(dir.path());
    let before = Connection::open(&path).unwrap();
    let old_tables = tables(&before);
    let old_rows: Vec<Vec<String>> = old_tables.iter().map(|table| dump(&before, table)).collect();
    drop(before);

    let conn = open_upgrading(&path).unwrap();
    assert_eq!(schema(&conn).unwrap(), 11);
    for (table, rows) in old_tables.iter().zip(&old_rows) {
        let rows: Vec<String> =
            if table == "receipts" { rows.iter().map(|r| format!("{r}|Null|Null|Null")).collect() } else { rows.clone() };
        assert_eq!(dump(&conn, table), rows, "{table} kept as it was: nothing rebound, ended or removed");
    }
    let new_tables = tables(&conn);
    assert_eq!(new_tables.len(), old_tables.len() + AUTHORITY_TABLES.len() + STRUCTURE_TABLES.len() + PAGE_TABLES.len() + RULE_TABLES.len() + PLACE_TABLES.len() + 2, "{new_tables:?}");
    assert_eq!(ledger(&conn), expected_ledger());

    let rows = |role: &str| -> Vec<(String, String, String, String, i64)> {
        let mut statement = conn
            .prepare(
                "SELECT capability, scope, mode, source, held FROM authority_authorization
                 WHERE role = ?1 AND revoked_at IS NULL ORDER BY capability",
            )
            .unwrap();
        statement
            .query_map([role], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))
            .unwrap()
            .map(Result::unwrap)
            .collect()
    };
    let all: i64 = conn.query_row("SELECT count(*) FROM authority_authorization WHERE held = 0", [], |r| r.get(0)).unwrap();
    assert_eq!(all, 0, "every authorization the migration made is held");

    // First mate: the three migrated capabilities at its default modes, and its other defaults, all held.
    let fm = rows("cr_fm");
    let migrated: Vec<_> = fm.iter().filter(|r| r.3 == "migrated").map(|r| (r.0.as_str(), r.1.as_str(), r.2.as_str())).collect();
    assert_eq!(
        migrated,
        [("threads", "ship:marlotte", "automatic"), ("voyage.read", "ship:marlotte", "automatic"), ("voyage.write", "ship:marlotte", "automatic")]
    );
    let default = |rows: &[(String, String, String, String, i64)], capability: &str| -> String {
        let found: Vec<_> = rows.iter().filter(|r| r.0 == capability).collect();
        assert_eq!(found.len(), 1, "{capability}: {rows:?}");
        assert_eq!(found[0].3, "default", "{capability}");
        found[0].2.clone()
    };
    for (capability, mode) in [
        ("voyage.close", "notify"),
        ("crew.bind", "notify"),
        ("crew.roles", "notify"),
        ("authority.delegate", "notify"),
        ("ship.settings", "notify"),
        ("external.merge", "notify"),
        ("app.settings", "approval_required"),
        ("external.release", "approval_required"),
    ] {
        assert_eq!(default(&fm, capability), mode, "{capability}");
    }
    assert!(fm.iter().all(|r| r.0 != "assignments.manage" || r.3 == "default"), "{fm:?}");
    assert!(fm.iter().all(|r| r.0 != "external.paid_runs"), "paid runs are never a default: {fm:?}");

    // Another bound role: its migrated rows and its defaults, held too.
    let ux = rows("cr_ux");
    assert_eq!(ux.iter().filter(|r| r.3 == "migrated").count(), 3, "{ux:?}");
    assert_eq!(default(&ux, "external.release"), "approval_required");
    assert_eq!(default(&ux, "crew.bind"), "prohibited");
    assert!(ux.iter().all(|r| r.0 != "external.paid_runs"), "{ux:?}");

    // A role with no live binding gets nothing.
    assert!(rows("cr_ar").is_empty(), "no live binding, no authorization");

    // Every claim is a bind request, in the state its claim had.
    let mut statement = conn
        .prepare("SELECT claim, kind, role, capability, state, decided_by FROM authority_request ORDER BY claim")
        .unwrap();
    let requests: Vec<(String, String, String, String, String, Option<String>)> = statement
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    let want = |claim: &str, role: &str, state: &str, by: Option<&str>| {
        (claim.to_owned(), "bind".to_owned(), role.to_owned(), "crew.bind".to_owned(), state.to_owned(), by.map(str::to_owned))
    };
    assert_eq!(
        requests,
        [
            want("cl_ar", "cr_ar", "pending", None),
            want("cl_fm", "cr_fm", "allowed", Some("migration")),
            want("cl_no", "cr_ar", "declined", Some("migration")),
            want("cl_old", "cr_fm", "allowed", Some("migration")),
            want("cl_ux", "cr_ux", "allowed", Some("migration")),
        ]
    );
}

/// Architecture's ruling for 7: the authority migration makes every authorization, so a crew store at 5 or 6 that
/// holds anything moves on only through `upgrade`, which proves its backup restores first. The Engine's own start
/// refuses it and changes nothing. Through `upgrade` every row is kept and the ledger reads 1, 2, 4 and on to 11.
/// A store at 8 is held to the same rule, so no start of this build moves the dogfood store.
#[test]
fn a_crew_store_at_5_to_8_reaches_11_only_through_upgrade_keeping_every_row_and_the_whole_ledger() {
    for (at, fixture) in [(5, schema_5_fixture as fn(&Path) -> PathBuf), (6, schema_6_fixture), (7, schema_7_fixture), (8, schema_8_fixture)] {
        let dir = tempfile::tempdir().unwrap();
        let path = fixture(dir.path());
        let before = std::fs::read(&path).unwrap();
        let error = open(&path).unwrap_err();
        assert_eq!(error.details["reason"], "upgrade_required", "{at}: {}", error.message);
        assert!(error.message.contains(&format!("fleet.sqlite has schema {at};")), "{}", error.message);
        assert_eq!(std::fs::read(&path).unwrap(), before, "{at}: the store is byte-identical");
        assert!(!dir.path().join(BACKUPS).exists(), "{at}: no backup on a refused start");

        let conn = Connection::open(&path).unwrap();
        let old_tables = tables(&conn);
        let old_rows: Vec<Vec<String>> = old_tables.iter().map(|table| dump(&conn, table)).collect();
        drop(conn);
        let conn = open_upgrading(&path).unwrap();
        assert_eq!(schema(&conn).unwrap(), 11);
        assert_eq!(ledger(&conn).iter().map(|r| r.0).collect::<Vec<_>>(), [1, 2, 4, 5, 6, 7, 8, 9, 10, 11]);
        assert_eq!(ledger(&conn), expected_ledger());
        for (table, rows) in old_tables.iter().zip(&old_rows) {
            // Schema 7 adds the receipt columns, so a store already there has them.
            let rows: Vec<String> =
                if table == "receipts" && at < 7 { rows.iter().map(|r| format!("{r}|Null|Null|Null")).collect() } else { rows.clone() };
            if table == "schema_migrations" {
                assert_eq!(dump(&conn, table)[..rows.len()], rows[..], "{at}: the earlier ledger rows are kept");
            } else {
                assert_eq!(dump(&conn, table), rows, "{at}: {table} kept as it was");
            }
        }
        let backups: Vec<String> = std::fs::read_dir(dir.path().join(BACKUPS))
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        assert!(matches!(&backups[..], [one] if one.starts_with(&format!("fleet-schema{at}-"))), "{backups:?}");

        // Narratives are append-only.
        conn.execute(
            "INSERT INTO narratives (id, subject, caller_kind, caller_id, binding, recorded_at, basis_seq, body, key, call)
             VALUES ('nr_9', 'ship', 'agent', 'first-mate@marlotte', 'bd_fm', 1, 1, '{}', 'k9', '{}')",
            [],
        )
        .unwrap();
        refused(&conn, "UPDATE narratives SET body = '{\"x\":1}'", "Narratives are append-only.");
        refused(&conn, "DELETE FROM narratives", "Narratives are append-only.");
        drop(conn);
        // And the Engine's start opens it at 11 with nothing more to do.
        let (conn, replaced) = super::open_reporting(&path).unwrap();
        assert_eq!(replaced, None, "the owner token is kept");
        assert_eq!(ledger(&conn), expected_ledger());
    }
}

/// Review 1's confusing rollback: a store at 6 holding narratives but no crew tables and no ledger, as a default
/// build that took 6 would leave it, is not a crew store at 6. The crew build refuses it as a mismatch, on start and
/// on `upgrade`, before the authority migration could run, and leaves it as it was.
#[test]
fn a_store_at_6_without_crew_tables_or_a_ledger_is_refused_before_the_authority_migration() {
    let dir = tempfile::tempdir().unwrap();
    let path = schema_4_fixture(dir.path());
    let conn = Connection::open(&path).unwrap();
    let (_, sql) = MIGRATIONS.iter().find(|(to, _)| *to == super::LEDGER).unwrap();
    conn.execute_batch(sql).unwrap();
    conn.execute_batch("DROP TABLE schema_migrations").unwrap();
    conn.pragma_update(None, "user_version", 6).unwrap();
    assert!(!tables(&conn).iter().any(|t| t.starts_with("crew_")));
    drop(conn);
    let before = std::fs::read(&path).unwrap();
    for error in [open(&path).unwrap_err(), open_upgrading(&path).unwrap_err()] {
        assert_eq!(error.details["reason"], "schema_mismatch", "{}", error.message);
        assert!(error.message.contains("it has no ledger"), "{}", error.message);
        assert_eq!(std::fs::read(&path).unwrap(), before, "the store is left exactly as it was");
    }
    assert!(!dir.path().join(BACKUPS).exists());
    let conn = Connection::open(&path).unwrap();
    assert!(!tables(&conn).iter().any(|t| t.starts_with("authority_")), "the authority migration never ran");
}

/// The crew path from schema 1 through 2, 4 and on to 11 keeps every row, and the ledger names each migration.
#[test]
fn the_crew_path_from_1_to_11_keeps_every_row_and_records_each_migration() {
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
    assert_eq!(schema(&conn).unwrap(), 11);
    assert_eq!(ledger(&conn), expected_ledger());
    for (table, rows) in &old {
        let trim = |rows: Vec<String>| -> Vec<String> { rows.iter().map(|row| row.trim_end_matches("|Null").to_owned()).collect() };
        assert_eq!(trim(dump(&conn, table)), trim(rows.clone()), "{table} kept; later columns are added empty");
    }
}

/// A store at 11 as this build makes it, its ledger changed by `change`, refused with `reason` and left as it was.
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
        "INSERT INTO schema_migrations (id, name, digest, applied_at) VALUES (12, 'later', 'x', '2026-12-17T00:00:00Z');
         PRAGMA user_version = 12;",
        "schema_newer",
    );
    assert!(error.message.contains("schema 12, newer than this Engine knows (11)"), "{}", error.message);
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
/// the migration, and so is a known row past the store's schema.
#[test]
fn a_ledger_missing_a_migration_or_past_the_schema_is_a_mismatch() {
    let error = refused_ledger("DELETE FROM schema_migrations WHERE id = 5", "schema_mismatch");
    assert_eq!(error.details["migration"], 5);
    assert!(error.message.contains("migration 5 is not this Engine's: the ledger has no row for it"), "{}", error.message);
    assert!(error.message.contains("It was changed outside this Engine or made by another branch"), "{}", error.message);

    let error = refused_ledger("DELETE FROM schema_migrations WHERE id = 6", "schema_mismatch");
    assert_eq!(error.details["migration"], 6);

    let error = refused_ledger("PRAGMA user_version = 6", "schema_mismatch");
    assert_eq!(error.details["migration"], 7);
    assert!(error.message.contains("the ledger records it, but the store is at schema 6"), "{}", error.message);
}

/// B of the ledger ruling: a migration this build has, applied with other SQL, as a diverging branch would leave
/// it, is refused as a mismatch naming the migration; so is a store at 7 with no ledger at all.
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

/// The ruling's negative case: after the first upgrade to 7, First mate's calls are refused with
/// `authorization_held` until the owner releases its rows in one action, and then they run.
#[test]
fn after_the_upgrade_first_mates_calls_are_refused_as_held_until_the_owner_releases_them() {
    use crate::api::{Call, Caller, Credential, ErrorCode};
    let dir = tempfile::tempdir().unwrap();
    let path = schema_5_fixture(dir.path());
    drop(open_upgrading(&path).unwrap());
    let engine = crate::Engine::open(dir.path()).unwrap();
    let token = std::fs::read_to_string(dir.path().join(crate::registry::OWNER_TOKEN)).unwrap();
    let owner = Caller::presenting(Credential::Owner { token_sha256: crate::registry::sha256_hex(token.as_bytes()) }, Some(501));
    let first_mate = Caller::presenting(Credential::Binding { token_sha256: "2".repeat(64) }, Some(501));
    let record = |key: &str| {
        let input = serde_json::json!({
            "voyage": "held-test", "kind": "voyage", "level": "recorded",
            "body": { "title": "Held", "goal": "Prove the hold", "status": "open" },
        });
        engine.dispatch(Call::new("voyage.record", input).with_idempotency_key(key), &first_mate)
    };

    let reply = record("before");
    let error = reply.error.as_ref().unwrap_or_else(|| panic!("not refused: {:?}", reply.result));
    assert_eq!(error.code, ErrorCode::Refused, "{error:?}");
    assert_eq!(error.details["reason"], serde_json::json!("authorization_held"), "{error:?}");
    let reply = engine.dispatch(Call::new("threads.list", serde_json::json!({})), &first_mate);
    assert_eq!(reply.error.as_ref().map(|e| e.details["reason"].clone()), Some(serde_json::json!("authorization_held")), "{reply:?}");
    let conn = open(&path).unwrap();
    let held: i64 = conn.query_row("SELECT count(*) FROM authority_authorization WHERE role = 'cr_fm' AND held = 1 AND revoked_at IS NULL", [], |r| r.get(0)).unwrap();
    assert!(held > 0);
    drop(conn);

    // Only the owner releases, and one action releases every held row of the role.
    let release = serde_json::json!({ "role": "cr_fm", "reason": "Reviewed on the first-binding card." });
    let reply = engine.dispatch(Call::new("authority.release_hold", release.clone()).with_idempotency_key("rel-fm"), &first_mate);
    assert_eq!(reply.error.as_ref().map(|e| e.code), Some(ErrorCode::Forbidden), "{reply:?}");
    let reply = engine.dispatch(Call::new("authority.release_hold", release).with_idempotency_key("rel"), &owner);
    assert!(reply.ok, "{:?}", reply.error);
    let result = reply.result.unwrap();
    assert_eq!(result["released"].as_array().unwrap().len(), held as usize, "{result}");

    let conn = open(&path).unwrap();
    let (live_held, replaced): (i64, i64) = conn
        .query_row(
            "SELECT (SELECT count(*) FROM authority_authorization WHERE role = 'cr_fm' AND held = 1 AND revoked_at IS NULL),
                    (SELECT count(*) FROM authority_authorization WHERE role = 'cr_fm' AND held = 1 AND revoked_at IS NOT NULL)",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!((live_held, replaced), (0, held), "held rows are replaced, never deleted");
    // Other roles stay held: the release is per role.
    let ux: i64 = conn.query_row("SELECT count(*) FROM authority_authorization WHERE role = 'cr_ux' AND held = 1 AND revoked_at IS NULL", [], |r| r.get(0)).unwrap();
    assert!(ux > 0);
    drop(conn);

    let reply = record("after");
    assert!(reply.ok, "{:?}", reply.error);
}

/// Review N3: the authority migration makes one set of rows per role. A second live binding on a role is refused by
/// the store itself, so the migration never sees one, and each role's rows name each capability and scope once.
#[test]
fn a_role_has_one_live_binding_so_the_migration_makes_one_set_of_rows_per_role() {
    let dir = tempfile::tempdir().unwrap();
    let path = schema_5_fixture(dir.path());
    let conn = Connection::open(&path).unwrap();
    let error = conn
        .execute_batch(&format!(
            "INSERT INTO crew_claim (id, role, provider, harness, label, token_sha256, claimed_by, claimed_at, state, decided_at)
                 VALUES ('cl_two', 'cr_fm', 'claude', 'claude-code', 'two', '{h}', 'agent:s', 8, 'bound', 9);
             INSERT INTO crew_binding (id, role, epoch, claim, token_sha256, provider, harness, label, bound_at)
                 VALUES ('bd_two', 'cr_fm', 3, 'cl_two', '{h}', 'claude', 'claude-code', 'two', 9);",
            h = "9".repeat(64)
        ))
        .expect_err("a second live binding")
        .to_string();
    // The insert trigger refuses it first; the `crew_binding_one_live` index stands behind it.
    assert!(error.contains("Crew bindings are never replaced or deleted."), "{error}");
    drop(conn);

    let conn = open_upgrading(&path).unwrap();
    let twice: i64 = conn
        .query_row(
            "SELECT count(*) FROM (SELECT role, capability, scope FROM authority_authorization
             GROUP BY role, capability, scope HAVING count(*) > 1)",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(twice, 0, "one row per role, capability and scope");
}
