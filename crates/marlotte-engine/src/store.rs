//! `fleet.sqlite`: opening it, its schema, and the rows every operation shares.

use std::fmt::Display;
use std::fs::{self, DirBuilder, File};
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::path::{Path, PathBuf};

use marlotte_engine_api::{Caller, EngineError, Receipt, ReportCounts, Reply};
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use serde_json::Value;
use time::OffsetDateTime;

use crate::ids::ulid;

/// Turns a store or file failure into an `internal` error reply.
pub(crate) trait Internal<T> {
    fn internal(self) -> Result<T, EngineError>;
}

impl<T, E: Display> Internal<T> for Result<T, E> {
    fn internal(self) -> Result<T, EngineError> {
        self.map_err(|e| EngineError::internal(format!("The Engine failed: {e}.")))
    }
}

/// Each entry moves the schema up to its `user_version`, in order. Add to the end; never edit one that shipped.
/// The numbers only go up, and skip [`RESERVED`].
const MIGRATIONS: &[(u32, &str)] = SHIPPED;

/// The migrations every build has.
const SHIPPED: &[(u32, &str)] = &[(1, r#"
CREATE TABLE reports (
    number INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at INTEGER NOT NULL,
    sent_by TEXT,
    note TEXT,
    summary TEXT,
    build_version TEXT,
    build_channel TEXT,
    build_commit TEXT,
    part TEXT,
    voyage TEXT,
    attached TEXT,
    expired_at INTEGER,
    expired_note TEXT
);
CREATE INDEX reports_channel ON reports (build_channel, number);
CREATE INDEX reports_age ON reports (created_at) WHERE expired_at IS NULL;

CREATE TABLE attachments (
    report INTEGER NOT NULL REFERENCES reports (number),
    kind TEXT NOT NULL,
    media_type TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    path TEXT NOT NULL,
    pruned_at INTEGER,
    pruned_note TEXT,
    PRIMARY KEY (report, kind)
);

CREATE TABLE events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    at INTEGER NOT NULL,
    type TEXT NOT NULL,
    v INTEGER NOT NULL,
    voyage TEXT,
    data TEXT NOT NULL
);
CREATE INDEX events_at ON events (at);

CREATE TABLE receipts (
    id TEXT PRIMARY KEY,
    at INTEGER NOT NULL,
    op TEXT NOT NULL,
    v INTEGER,
    caller TEXT NOT NULL,
    outcome TEXT NOT NULL
);
CREATE INDEX receipts_at ON receipts (at);

CREATE TABLE idempotency (
    caller_kind TEXT NOT NULL,
    caller_id TEXT NOT NULL,
    key TEXT NOT NULL,
    op TEXT NOT NULL,
    v INTEGER NOT NULL,
    at INTEGER NOT NULL,
    reply TEXT NOT NULL,
    PRIMARY KEY (caller_kind, caller_id, key)
);
CREATE INDEX idempotency_at ON idempotency (at);

CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE meta (
    key TEXT PRIMARY KEY,
    value INTEGER NOT NULL
);
"#), (2, r#"
-- The call a key was first used for, as canonical JSON, so a repeat with other input is refused.
-- Keys remembered before this have none and are matched on op and v alone.
ALTER TABLE idempotency ADD COLUMN call TEXT;
"#), (4, r#"
-- The Voyage journal (R1). Append-only: kept for the life of the Voyage, never swept. Each row keeps the
-- writer's idempotency key and the canonical call, so a retry is recognised long after the 90-day memory of
-- keys in `idempotency` forgets it.
CREATE TABLE voyage_entries (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    voyage TEXT NOT NULL,
    kind TEXT NOT NULL,
    level TEXT NOT NULL,
    trust TEXT NOT NULL,
    caller_kind TEXT NOT NULL,
    caller_id TEXT NOT NULL,
    occurred_at INTEGER NOT NULL,
    recorded_at INTEGER NOT NULL,
    supersedes TEXT REFERENCES voyage_entries (id),
    refs TEXT NOT NULL,
    body TEXT NOT NULL,
    key TEXT NOT NULL,
    call TEXT NOT NULL,
    UNIQUE (caller_kind, caller_id, key)
);
CREATE INDEX voyage_entries_by_voyage ON voyage_entries (voyage, seq);
CREATE TRIGGER voyage_entries_never_change BEFORE UPDATE ON voyage_entries
BEGIN SELECT RAISE(ABORT, 'Voyage entries are append-only.'); END;
CREATE TRIGGER voyage_entries_never_go BEFORE DELETE ON voyage_entries
BEGIN SELECT RAISE(ABORT, 'Voyage entries are append-only.'); END;
-- INSERT OR REPLACE would delete the row it collides with without firing the trigger above.
CREATE TRIGGER voyage_entries_never_replaced BEFORE INSERT ON voyage_entries
WHEN EXISTS (SELECT 1 FROM voyage_entries WHERE seq = NEW.seq OR id = NEW.id
             OR (caller_kind = NEW.caller_kind AND caller_id = NEW.caller_id AND key = NEW.key))
BEGIN SELECT RAISE(ABORT, 'Voyage entries are append-only.'); END;
"#)];

/// The schema this Engine writes.
pub(crate) const LATEST: u32 = MIGRATIONS[MIGRATIONS.len() - 1].0;

/// `user_version` 3 belongs to the isolated qualified-read (Q2) store (A-005). A v1 store never takes it, so a
/// number alone never mixes the two up. 5 belongs to the crew-messaging pilot: a default build never migrates to
/// it, so a store at 5 always holds the pilot's tables, and a default build refuses it.
#[cfg(not(crew_messaging))]
const RESERVED: &[u32] = &[3, 5];
#[cfg(crew_messaging)]
const RESERVED: &[u32] = &[3];

/// What a reserved schema number is kept for, in the refusal.
fn reserved_for(version: u32) -> &'static str {
    match version {
        3 => "the qualified-read store",
        _ => "the crew-messaging pilot",
    }
}

/// The folder beside `fleet.sqlite` where the Engine keeps a copy of the store before each migration.
pub(crate) const BACKUPS: &str = "backups";

/// The highest event `seq` retention removed; a cursor before it reads as a gap.
pub(crate) const EVENTS_PRUNED_THROUGH: &str = "events_pruned_through";

pub(crate) fn open(path: &Path) -> Result<Connection, EngineError> {
    let mut conn = Connection::open(path).internal()?;
    // Before anything else, so a store this Engine refuses is left exactly as it was, even its journal mode.
    let version = known(&conn)?;
    conn.pragma_update_and_check(None, "journal_mode", "WAL", |row| row.get::<_, String>(0))
        .internal()?;
    conn.pragma_update(None, "synchronous", "FULL").internal()?;
    // On macOS fsync leaves a commit in the drive's cache, where a power loss can drop it after the Engine
    // acknowledged it (K3, F-ENG-05). F_FULLFSYNC asks the drive to write it through, at commit and at checkpoint.
    conn.pragma_update(None, "fullfsync", true).internal()?;
    conn.pragma_update(None, "checkpoint_fullfsync", true).internal()?;
    conn.pragma_update(None, "foreign_keys", true).internal()?;
    conn.busy_timeout(std::time::Duration::from_secs(5)).internal()?;
    migrate(&mut conn, path, version)?;
    Ok(conn)
}

/// The store's schema, if this Engine may open it: not newer than [`LATEST`] and not [`RESERVED`].
fn known(conn: &Connection) -> Result<u32, EngineError> {
    let version = schema(conn)?;
    // Newer first: a store at a reserved number above LATEST was written by a newer Engine.
    if version > LATEST {
        return Err(EngineError::refused("schema_newer", format!(
            "fleet.sqlite has schema {version}, newer than this Engine knows ({LATEST})."
        )));
    }
    if RESERVED.contains(&version) {
        return Err(EngineError::refused("schema_reserved", format!(
            "fleet.sqlite has schema {version}, the number Marlotte keeps for {}, so this Engine does not open it.",
            reserved_for(version)
        )));
    }
    Ok(version)
}

/// Moves the store forward to [`LATEST`], never back. A store that holds anything is first checked and copied
/// into [`BACKUPS`]; if either fails, the store is left as it was and the Engine refuses to open it.
fn migrate(conn: &mut Connection, path: &Path, version: u32) -> Result<(), EngineError> {
    let pending: Vec<&(u32, &str)> = MIGRATIONS.iter().filter(|(to, _)| *to > version).collect();
    if pending.is_empty() {
        return Ok(());
    }
    let tables: i64 = conn
        .query_row("SELECT count(*) FROM sqlite_master", [], |row| row.get(0))
        .internal()?;
    let backup = if tables > 0 { Some(back_up(conn, path, version)?) } else { None };
    // Every pending migration in one transaction, so a failure leaves the store as it was.
    let applied = (|| {
        let tx = conn.transaction()?;
        for (to, sql) in pending {
            tx.execute_batch(sql)?;
            tx.pragma_update(None, "user_version", to)?;
        }
        tx.commit()
    })();
    applied.map_err(|e| {
        let kept = backup.map(|b| format!(" The backup {} is kept.", b.display())).unwrap_or_default();
        not_moved(version, format!("its migration failed ({}).{kept}", sqlite_message(&e)))
    })
}

/// The Engine's refusal to migrate. It changed nothing, so it stays down until a person acts, rather than retrying.
fn not_moved(version: u32, why: String) -> EngineError {
    EngineError::refused(
        "migration_refused",
        format!("The Engine did not move fleet.sqlite from schema {version} to {LATEST}: {why} Nothing was changed."),
    )
}

/// SQLite's own words for a failure, without the SQL it was running.
fn sqlite_message(e: &rusqlite::Error) -> String {
    match e {
        rusqlite::Error::SqlInputError { msg, .. } | rusqlite::Error::SqliteFailure(_, Some(msg)) => msg.clone(),
        other => other.to_string(),
    }
}

/// Checks the store, copies it consistently into [`BACKUPS`] and checks the copy. The copy is named for the
/// store's content, `fleet-schema<version>-<sha256 prefix>.sqlite`, so a start that is refused again on the same
/// store finds its copy and checks it rather than making another. The store is checked first, so a store the
/// Engine refuses leaves no copy behind.
fn back_up(conn: &Connection, path: &Path, version: u32) -> Result<PathBuf, EngineError> {
    let refuse = |why: String| not_moved(version, why);
    if let Some(problem) = integrity(conn).map_err(|e| refuse(format!("its integrity check could not run ({e}).")))? {
        return Err(refuse(format!("it failed its integrity check ({problem}).")));
    }
    let dir = path.parent().unwrap_or(Path::new(".")).join(BACKUPS);
    // Everything committed into the file, so its bytes are its content. If a reader holds the log open the
    // content is not all in the file, and the copy takes a name of its own instead.
    let settled = conn
        .query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |row| row.get::<_, i64>(0))
        .is_ok_and(|busy| busy == 0);
    let name = match settled.then(|| fingerprint(path)).transpose() {
        Ok(Some(print)) => print,
        Ok(None) => ulid(OffsetDateTime::now_utc()),
        Err(e) => return Err(refuse(format!("it could not read the store to back it up ({e})."))),
    };
    let copy = dir.join(format!("fleet-schema{version}-{name}.sqlite"));
    if copy.exists() {
        // The same store was backed up before. Never replace or remove that copy; use it only if it still holds.
        return match verify(&copy, version) {
            Ok(()) => Ok(copy),
            Err(e) => Err(refuse(format!("its backup {} no longer checks out ({e}). It is kept as it is.", copy.display()))),
        };
    }
    let made = (|| -> Result<(), String> {
        DirBuilder::new().recursive(true).mode(0o700).create(&dir).map_err(|e| e.to_string())?;
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).map_err(|e| e.to_string())?;
        // VACUUM INTO writes a consistent copy and refuses to overwrite a file that exists.
        conn.execute("VACUUM INTO ?1", [copy.to_string_lossy()]).map_err(|e| e.to_string())?;
        fs::set_permissions(&copy, fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
        File::open(&copy).and_then(|f| f.sync_all()).map_err(|e| e.to_string())?;
        File::open(&dir).and_then(|f| f.sync_all()).map_err(|e| e.to_string())?;
        verify(&copy, version)
    })();
    match made {
        Ok(()) => Ok(copy),
        Err(e) => {
            let _ = fs::remove_file(&copy);
            Err(refuse(format!("it could not back up the store to {} ({e}).", dir.display())))
        }
    }
}

/// The first 16 hex digits of the SHA-256 of the store's file.
fn fingerprint(path: &Path) -> std::io::Result<String> {
    use sha2::{Digest, Sha256};
    use std::io::Read;
    let mut file = File::open(path)?;
    let mut hash = Sha256::new();
    let mut buf = vec![0; 64 * 1024];
    loop {
        match file.read(&mut buf)? {
            0 => break,
            n => hash.update(&buf[..n]),
        }
    }
    Ok(hash.finalize()[..8].iter().map(|b| format!("{b:02x}")).collect())
}

/// Whether a backup opens, passes its integrity check and holds `version`.
fn verify(copy: &Path, version: u32) -> Result<(), String> {
    let check = Connection::open_with_flags(copy, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|e| e.to_string())?;
    if let Some(problem) = integrity(&check).map_err(|e| e.to_string())? {
        return Err(format!("the copy failed its integrity check ({problem})"));
    }
    match schema(&check) {
        Ok(copied) if copied == version => Ok(()),
        Ok(copied) => Err(format!("the copy has schema {copied}")),
        Err(e) => Err(e.message),
    }
}

/// `None` when SQLite's `integrity_check` finds nothing wrong, else its first finding.
fn integrity(conn: &Connection) -> rusqlite::Result<Option<String>> {
    let first: String = conn.query_row("PRAGMA integrity_check(1)", [], |row| row.get(0))?;
    Ok((first != "ok").then_some(first))
}

/// The store's schema version, its `user_version`.
pub(crate) fn schema(conn: &Connection) -> Result<u32, EngineError> {
    conn.pragma_query_value(None, "user_version", |row| row.get(0)).internal()
}

pub(crate) fn meta(conn: &Connection, key: &str) -> Result<i64, EngineError> {
    conn.prepare_cached("SELECT value FROM meta WHERE key = ?1")
        .and_then(|mut stmt| stmt.query_row([key], |row| row.get(0)).optional())
        .map(Option::unwrap_or_default)
        .internal()
}

pub(crate) fn set_meta(conn: &Connection, key: &str, value: i64) -> Result<(), EngineError> {
    conn.prepare_cached(
        "INSERT INTO meta (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    )
    .and_then(|mut stmt| stmt.execute(params![key, value]))
    .map(drop)
    .internal()
}

/// The highest number an AUTOINCREMENT table has handed out, removed rows included.
pub(crate) fn last_issued(conn: &Connection, table: &str) -> Result<u64, EngineError> {
    conn.prepare_cached("SELECT seq FROM sqlite_sequence WHERE name = ?1")
        .and_then(|mut stmt| stmt.query_row([table], |row| row.get::<_, i64>(0)).optional())
        .map(|seq| seq.unwrap_or_default() as u64)
        .internal()
}

pub(crate) fn report_counts(conn: &Connection) -> Result<ReportCounts, EngineError> {
    let latest = last_issued(conn, "reports")?;
    let count: i64 = conn
        .prepare_cached("SELECT count(*) FROM reports WHERE expired_at IS NULL")
        .and_then(|mut stmt| stmt.query_row([], |row| row.get(0)))
        .internal()?;
    Ok(ReportCounts {
        latest: (latest > 0).then_some(latest),
        count: count as u64,
    })
}

/// Bytes of screenshots and logs still on disk.
pub(crate) fn attachment_bytes(conn: &Connection) -> Result<u64, EngineError> {
    conn.prepare_cached("SELECT coalesce(sum(bytes), 0) FROM attachments WHERE pruned_at IS NULL")
        .and_then(|mut stmt| stmt.query_row([], |row| row.get::<_, i64>(0)))
        .map(|bytes| bytes as u64)
        .internal()
}

pub(crate) fn write_receipt(conn: &Connection, receipt: &Receipt, at: i64) -> Result<(), EngineError> {
    let caller = serde_json::to_string(&receipt.caller).internal()?;
    conn.prepare_cached(
        "INSERT INTO receipts (id, at, op, v, caller, outcome) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )
    .and_then(|mut stmt| {
        stmt.execute(params![receipt.id, at, receipt.op, receipt.v, caller, receipt.outcome])
    })
    .map(drop)
    .internal()
}

/// A call a key was first used for, and its reply.
pub(crate) struct Remembered {
    pub op: String,
    pub v: u32,
    /// The call as [`canonical`] JSON; `None` for a key remembered before the Engine kept it.
    pub call: Option<String>,
    pub reply: Reply,
}

/// The first reply to a call with this key from this caller, and the call it was for.
pub(crate) fn remembered(
    conn: &Connection,
    caller: &Caller,
    key: &str,
) -> Result<Option<Remembered>, EngineError> {
    let row = conn
        .prepare_cached(
            "SELECT op, v, call, reply FROM idempotency
             WHERE caller_kind = ?1 AND caller_id = ?2 AND key = ?3",
        )
        .and_then(|mut stmt| {
            stmt.query_row(params![caller.kind.as_str(), caller.id, key], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, u32>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, String>(3)?,
                ))
            })
            .optional()
        })
        .internal()?;
    row.map(|(op, v, call, reply)| {
        Ok(Remembered {
            op,
            v,
            call,
            reply: serde_json::from_str(&reply).internal()?,
        })
    })
    .transpose()
}

pub(crate) fn remember(
    conn: &Connection,
    caller: &Caller,
    key: &str,
    call: &str,
    reply: &Reply,
    at: i64,
) -> Result<(), EngineError> {
    let json = serde_json::to_string(reply).internal()?;
    conn.prepare_cached(
        "INSERT INTO idempotency (caller_kind, caller_id, key, op, v, at, reply, call)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
    )
    .and_then(|mut stmt| {
        stmt.execute(params![
            caller.kind.as_str(),
            caller.id,
            key,
            reply.receipt.op,
            reply.receipt.v,
            at,
            json,
            call
        ])
    })
    .map(drop)
    .internal()
}

/// `{op, v, input}` as JSON with every object's keys in order, the same in every run of the Engine
/// whatever order the caller sent them in.
pub(crate) fn canonical(op: &str, v: u32, input: &Value) -> String {
    fn write(value: &Value, out: &mut String) {
        match value {
            Value::Object(map) => {
                let mut entries: Vec<_> = map.iter().collect();
                entries.sort_by(|a, b| a.0.cmp(b.0));
                out.push('{');
                for (n, (key, value)) in entries.into_iter().enumerate() {
                    if n > 0 {
                        out.push(',');
                    }
                    out.push_str(&Value::String(key.clone()).to_string());
                    out.push(':');
                    write(value, out);
                }
                out.push('}');
            }
            Value::Array(items) => {
                out.push('[');
                for (n, item) in items.iter().enumerate() {
                    if n > 0 {
                        out.push(',');
                    }
                    write(item, out);
                }
                out.push(']');
            }
            scalar => out.push_str(&scalar.to_string()),
        }
    }
    let mut out = String::new();
    write(&serde_json::json!({ "input": input, "op": op, "v": v }), &mut out);
    out
}

#[cfg(test)]
mod recovery;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn canonical_json_puts_every_objects_keys_in_order() {
        let input = serde_json::json!({ "z": [{ "b": 2, "a": "x" }], "m": null, "k": 1.5 });
        assert_eq!(
            canonical("reports.create", 1, &input),
            r#"{"input":{"k":1.5,"m":null,"z":[{"a":"x","b":2}]},"op":"reports.create","v":1}"#
        );
    }

    /// A store left at `version` by an older Engine, holding one remembered key.
    fn store_at(dir: &Path, version: u32) -> std::path::PathBuf {
        let path = dir.join("fleet.sqlite");
        let conn = Connection::open(&path).unwrap();
        for (to, sql) in MIGRATIONS.iter().take_while(|(to, _)| *to <= version) {
            conn.execute_batch(sql).unwrap();
            conn.pragma_update(None, "user_version", to).unwrap();
        }
        conn.execute(
            "INSERT INTO idempotency (caller_kind, caller_id, key, op, v, at, reply)
             VALUES ('person', 'owner', 'k', 'settings.set', 1, 0, '{}')",
            [],
        )
        .unwrap();
        path
    }

    fn version_of(path: &Path) -> u32 {
        Connection::open(path).unwrap().pragma_query_value(None, "user_version", |row| row.get(0)).unwrap()
    }

    fn backups(dir: &Path) -> Vec<std::path::PathBuf> {
        match std::fs::read_dir(dir.join(BACKUPS)) {
            Ok(entries) => entries.map(|entry| entry.unwrap().path()).collect(),
            Err(_) => Vec::new(),
        }
    }

    #[test]
    fn schema_1_moves_to_the_latest_keeping_remembered_keys_without_their_call() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        let conn = open(&path).unwrap();
        assert_eq!(schema(&conn).unwrap(), LATEST);
        let call: Option<String> = conn.query_row("SELECT call FROM idempotency", [], |row| row.get(0)).unwrap();
        assert_eq!(call, None);
    }

    #[test]
    fn a_new_store_is_made_at_the_latest_schema_with_no_backup() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open(&dir.path().join("fleet.sqlite")).unwrap();
        assert_eq!(schema(&conn).unwrap(), LATEST);
        assert!(backups(dir.path()).is_empty());
    }

    #[test]
    fn a_store_with_data_is_backed_up_and_checked_before_it_migrates() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        open(&path).unwrap();
        let made = backups(dir.path());
        assert_eq!(made.len(), 1, "{made:?}");
        let name = made[0].file_name().unwrap().to_string_lossy().into_owned();
        let print = name.strip_prefix("fleet-schema1-").and_then(|n| n.strip_suffix(".sqlite")).unwrap_or_default();
        assert!(print.len() == 16 && print.bytes().all(|b| b.is_ascii_hexdigit()), "named for its content: {name}");
        assert_eq!(version_of(&made[0]), 1, "the backup is the store as it was");
        let kept: i64 = Connection::open(&made[0])
            .unwrap()
            .query_row("SELECT count(*) FROM idempotency", [], |row| row.get(0))
            .unwrap();
        assert_eq!(kept, 1);
        let mode = |p: &Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode(&dir.path().join(BACKUPS)), 0o700);
        assert_eq!(mode(&made[0]), 0o600);
        // Opening again at the latest schema migrates nothing, so it backs up nothing.
        open(&path).unwrap();
        assert_eq!(backups(dir.path()).len(), 1);
    }

    #[test]
    fn a_failed_backup_refuses_the_migration_and_changes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        // Something other than a folder where the backups go.
        std::fs::write(dir.path().join(BACKUPS), "in the way").unwrap();
        let error = open(&path).unwrap_err();
        assert_eq!(error.details["reason"], "migration_refused");
        assert!(error.message.contains("could not back up"), "{}", error.message);
        assert!(error.message.contains("Nothing was changed"), "{}", error.message);
        assert_eq!(version_of(&path), 1);
    }

    #[test]
    fn a_store_that_fails_its_integrity_check_is_not_migrated_or_backed_up() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        {
            // An index whose recorded definition no longer matches its entries.
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch(
                "CREATE TABLE t (a, b); CREATE INDEX t_a ON t (a);
                 INSERT INTO t VALUES (1, 'x'), (2, 'y'), (3, 'z');
                 PRAGMA writable_schema = ON;
                 UPDATE sqlite_master SET sql = 'CREATE INDEX t_a ON t (b)' WHERE name = 't_a';
                 PRAGMA writable_schema = OFF;",
            )
            .unwrap();
        }
        let error = open(&path).unwrap_err();
        assert!(error.message.contains("integrity check"), "{}", error.message);
        assert!(error.message.contains("Nothing was changed"), "{}", error.message);
        assert_eq!(version_of(&path), 1);
        assert!(backups(dir.path()).is_empty(), "a refused start leaves no backup to pile up");
    }

    #[test]
    fn a_store_from_a_newer_engine_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), LATEST);
        Connection::open(&path).unwrap().pragma_update(None, "user_version", 99).unwrap();
        let error = open(&path).unwrap_err();
        assert!(error.message.contains("newer than this Engine knows"), "{}", error.message);
        assert_eq!(error.details["reason"], "schema_newer");
        assert_eq!(version_of(&path), 99);
        assert!(backups(dir.path()).is_empty());
        let mode: String = Connection::open(&path).unwrap().query_row("PRAGMA journal_mode", [], |row| row.get(0)).unwrap();
        assert_eq!(mode, "delete", "a refused store is not even switched to WAL");
    }

    #[test]
    fn a_migration_that_fails_partway_changes_nothing_and_keeps_its_backup() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        // A table in the way of a later migration, so the earlier ones would already have run.
        Connection::open(&path).unwrap().execute_batch("CREATE TABLE voyage_entries (x)").unwrap();
        let error = open(&path).unwrap_err();
        assert_eq!(error.details["reason"], "migration_refused", "{}", error.message);
        assert!(error.message.contains("Nothing was changed"), "{}", error.message);
        assert!(error.message.contains(BACKUPS), "names the backup it kept: {}", error.message);
        assert_eq!(version_of(&path), 1);
        let conn = Connection::open(&path).unwrap();
        let call: Option<i64> = conn
            .query_row("SELECT count(*) FROM pragma_table_info('idempotency') WHERE name = 'call'", [], |row| row.get(0))
            .ok();
        assert_eq!(call, Some(0), "schema 2's column was rolled back with the rest");
        assert_eq!(backups(dir.path()).len(), 1);
        assert!(!error.message.contains("CREATE"), "SQLite's message, not the migration's SQL: {}", error.message);
    }

    #[test]
    fn a_start_refused_again_on_the_same_store_reuses_its_backup() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        Connection::open(&path).unwrap().execute_batch("CREATE TABLE voyage_entries (x)").unwrap();
        for _ in 0..3 {
            assert_eq!(open(&path).unwrap_err().details["reason"], "migration_refused");
        }
        let made = backups(dir.path());
        assert_eq!(made.len(), 1, "one copy however often a client starts the Engine: {made:?}");

        // A copy that no longer checks out is never replaced or removed, and the migration is refused.
        std::fs::write(&made[0], "not a store").unwrap();
        let error = open(&path).unwrap_err();
        assert!(error.message.contains("no longer checks out"), "{}", error.message);
        assert!(error.message.contains(&*made[0].to_string_lossy()), "{}", error.message);
        assert_eq!(std::fs::read(&made[0]).unwrap(), b"not a store");
        assert_eq!(version_of(&path), 1);

        // A store that changed is a new backup.
        Connection::open(&path)
            .unwrap()
            .execute(
                "INSERT INTO idempotency (caller_kind, caller_id, key, op, v, at, reply)
                 VALUES ('person', 'owner', 'k2', 'settings.set', 1, 0, '{}')",
                [],
            )
            .unwrap();
        open(&path).unwrap_err();
        assert_eq!(backups(dir.path()).len(), 2);
    }

    #[test]
    fn the_schema_number_kept_for_the_qualified_read_store_is_never_used_or_opened() {
        assert!(MIGRATIONS.iter().all(|(to, _)| !RESERVED.contains(to)));
        assert!(MIGRATIONS.windows(2).all(|pair| pair[0].0 < pair[1].0), "versions only go up");
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 2);
        Connection::open(&path).unwrap().pragma_update(None, "user_version", 3).unwrap();
        let error = open(&path).unwrap_err();
        assert!(error.message.contains("schema 3"), "{}", error.message);
        assert_eq!(error.details["reason"], "schema_reserved");
        assert_eq!(version_of(&path), 3);
    }

    #[test]
    fn no_shipped_migration_takes_a_reserved_number() {
        assert!(SHIPPED.iter().all(|(to, _)| *to != 3 && *to != 5), "3 is A-005's, 5 the crew-messaging pilot's");
        assert!(MIGRATIONS.starts_with(SHIPPED), "every build runs the shipped migrations first, unchanged");
    }

    /// R12: a default build stays at 4 and refuses a store the crew-messaging build moved to 5, before it changes
    /// anything in it, and says why.
    #[cfg(not(crew_messaging))]
    #[test]
    fn a_default_build_refuses_a_crew_messaging_store_as_newer() {
        assert_eq!(LATEST, 4);
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), LATEST);
        Connection::open(&path).unwrap().pragma_update(None, "user_version", 5).unwrap();
        let before = std::fs::read(&path).unwrap();
        let error = open(&path).unwrap_err();
        assert_eq!(error.details["reason"], "schema_newer", "{}", error.message);
        assert!(error.message.contains("schema 5, newer than this Engine knows (4)"), "{}", error.message);
        assert_eq!(std::fs::read(&path).unwrap(), before, "the store is left exactly as it was");
        assert!(backups(dir.path()).is_empty());
    }

    #[test]
    fn every_commit_asks_the_drive_to_flush_its_cache() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open(&dir.path().join("fleet.sqlite")).unwrap();
        let on = |name: &str| conn.pragma_query_value(None, name, |row| row.get::<_, i64>(0)).unwrap();
        assert_eq!(on("fullfsync"), 1);
        assert_eq!(on("checkpoint_fullfsync"), 1);
        assert_eq!(on("synchronous"), 2, "FULL");
    }
}

// The disposable interaction profile has no access to open(), legacy migration
// or Q2. A single bounded canonical value keeps decision, reservation, ordered
// facts and private audit together under the same SQLite transaction.
pub(crate) fn interaction_db(path: &Path, fresh: bool) -> rusqlite::Result<Connection> {
    use rusqlite::OpenFlags;
    if fresh {
        std::fs::File::create_new(path).map_err(|_| rusqlite::Error::InvalidPath(path.to_owned()))?;
    }
    let db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    db.pragma_update(None, "synchronous", "FULL")?;
    if fresh {
        db.execute_batch("CREATE TABLE interaction(singleton INTEGER PRIMARY KEY CHECK(singleton=1), body BLOB NOT NULL); INSERT INTO interaction VALUES(1,x'');")?;
    }
    Ok(db)
}
