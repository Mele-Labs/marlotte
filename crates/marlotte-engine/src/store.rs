//! `fleet.sqlite`: opening it, its schema, and the rows every operation shares.

use std::fmt::Display;
use std::path::Path;

use marlotte_engine_api::{Caller, EngineError, Receipt, ReportCounts, Reply};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;

/// Turns a store or file failure into an `internal` error reply.
pub(crate) trait Internal<T> {
    fn internal(self) -> Result<T, EngineError>;
}

impl<T, E: Display> Internal<T> for Result<T, E> {
    fn internal(self) -> Result<T, EngineError> {
        self.map_err(|e| EngineError::internal(format!("The Engine failed: {e}.")))
    }
}

/// Each entry moves the schema up one `user_version`. Add to the end; never edit one that shipped.
const MIGRATIONS: &[&str] = &[r#"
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
"#, r#"
-- The call a key was first used for, as canonical JSON, so a repeat with other input is refused.
-- Keys remembered before this have none and are matched on op and v alone.
ALTER TABLE idempotency ADD COLUMN call TEXT;
"#];

/// The highest event `seq` retention removed; a cursor before it reads as a gap.
pub(crate) const EVENTS_PRUNED_THROUGH: &str = "events_pruned_through";

pub(crate) fn open(path: &Path) -> Result<Connection, EngineError> {
    let mut conn = Connection::open(path).internal()?;
    conn.pragma_update_and_check(None, "journal_mode", "WAL", |row| row.get::<_, String>(0))
        .internal()?;
    conn.pragma_update(None, "synchronous", "FULL").internal()?;
    conn.pragma_update(None, "foreign_keys", true).internal()?;
    conn.busy_timeout(std::time::Duration::from_secs(5)).internal()?;
    migrate(&mut conn)?;
    Ok(conn)
}

fn migrate(conn: &mut Connection) -> Result<(), EngineError> {
    let version: usize = conn
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .internal()?;
    if version > MIGRATIONS.len() {
        return Err(EngineError::internal(format!(
            "fleet.sqlite has schema {version}, newer than this Engine knows ({}).",
            MIGRATIONS.len()
        )));
    }
    for (done, sql) in MIGRATIONS.iter().enumerate().skip(version) {
        let tx = conn.transaction().internal()?;
        tx.execute_batch(sql).internal()?;
        tx.pragma_update(None, "user_version", done + 1).internal()?;
        tx.commit().internal()?;
    }
    Ok(())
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

    #[test]
    fn schema_1_moves_to_schema_2_keeping_remembered_keys_without_their_call() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(MIGRATIONS[0]).unwrap();
        conn.pragma_update(None, "user_version", 1).unwrap();
        conn.execute(
            "INSERT INTO idempotency (caller_kind, caller_id, key, op, v, at, reply)
             VALUES ('person', 'owner', 'k', 'settings.set', 1, 0, '{}')",
            [],
        )
        .unwrap();
        migrate(&mut conn).unwrap();
        let version: usize = conn.pragma_query_value(None, "user_version", |row| row.get(0)).unwrap();
        assert_eq!(version, 2);
        let call: Option<String> = conn.query_row("SELECT call FROM idempotency", [], |row| row.get(0)).unwrap();
        assert_eq!(call, None);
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
