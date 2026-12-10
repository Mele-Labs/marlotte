//! `fleet.sqlite`: opening it, its schema, and the rows every operation shares.

use std::fmt::Display;
use std::path::Path;

use marlotte_fleet_api::{Caller, FleetError, Receipt, ReportCounts, Reply};
use rusqlite::{params, Connection, OptionalExtension};

/// Turns a store or file failure into an `internal` error reply.
pub(crate) trait Internal<T> {
    fn internal(self) -> Result<T, FleetError>;
}

impl<T, E: Display> Internal<T> for Result<T, E> {
    fn internal(self) -> Result<T, FleetError> {
        self.map_err(|e| FleetError::internal(format!("Fleet failed: {e}.")))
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
"#];

/// The highest event `seq` retention removed; a cursor before it reads as a gap.
pub(crate) const EVENTS_PRUNED_THROUGH: &str = "events_pruned_through";

pub(crate) fn open(path: &Path) -> Result<Connection, FleetError> {
    let mut conn = Connection::open(path).internal()?;
    conn.pragma_update_and_check(None, "journal_mode", "WAL", |row| row.get::<_, String>(0))
        .internal()?;
    conn.pragma_update(None, "synchronous", "FULL").internal()?;
    conn.pragma_update(None, "foreign_keys", true).internal()?;
    conn.busy_timeout(std::time::Duration::from_secs(5)).internal()?;
    migrate(&mut conn)?;
    Ok(conn)
}

fn migrate(conn: &mut Connection) -> Result<(), FleetError> {
    let version: usize = conn
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .internal()?;
    if version > MIGRATIONS.len() {
        return Err(FleetError::internal(format!(
            "fleet.sqlite has schema {version}, newer than this Fleet knows ({}).",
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

pub(crate) fn meta(conn: &Connection, key: &str) -> Result<i64, FleetError> {
    conn.prepare_cached("SELECT value FROM meta WHERE key = ?1")
        .and_then(|mut stmt| stmt.query_row([key], |row| row.get(0)).optional())
        .map(Option::unwrap_or_default)
        .internal()
}

pub(crate) fn set_meta(conn: &Connection, key: &str, value: i64) -> Result<(), FleetError> {
    conn.prepare_cached(
        "INSERT INTO meta (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    )
    .and_then(|mut stmt| stmt.execute(params![key, value]))
    .map(drop)
    .internal()
}

/// The highest number an AUTOINCREMENT table has handed out, removed rows included.
pub(crate) fn last_issued(conn: &Connection, table: &str) -> Result<u64, FleetError> {
    conn.prepare_cached("SELECT seq FROM sqlite_sequence WHERE name = ?1")
        .and_then(|mut stmt| stmt.query_row([table], |row| row.get::<_, i64>(0)).optional())
        .map(|seq| seq.unwrap_or_default() as u64)
        .internal()
}

pub(crate) fn report_counts(conn: &Connection) -> Result<ReportCounts, FleetError> {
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
pub(crate) fn attachment_bytes(conn: &Connection) -> Result<u64, FleetError> {
    conn.prepare_cached("SELECT coalesce(sum(bytes), 0) FROM attachments WHERE pruned_at IS NULL")
        .and_then(|mut stmt| stmt.query_row([], |row| row.get::<_, i64>(0)))
        .map(|bytes| bytes as u64)
        .internal()
}

pub(crate) fn write_receipt(conn: &Connection, receipt: &Receipt, at: i64) -> Result<(), FleetError> {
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

/// The first reply to a call with this key from this caller, and the operation it was for.
pub(crate) fn remembered(
    conn: &Connection,
    caller: &Caller,
    key: &str,
) -> Result<Option<(String, u32, Reply)>, FleetError> {
    let row = conn
        .prepare_cached(
            "SELECT op, v, reply FROM idempotency
             WHERE caller_kind = ?1 AND caller_id = ?2 AND key = ?3",
        )
        .and_then(|mut stmt| {
            stmt.query_row(params![caller.kind.as_str(), caller.id, key], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, u32>(1)?, row.get::<_, String>(2)?))
            })
            .optional()
        })
        .internal()?;
    row.map(|(op, v, reply)| Ok((op, v, serde_json::from_str(&reply).internal()?)))
        .transpose()
}

pub(crate) fn remember(
    conn: &Connection,
    caller: &Caller,
    key: &str,
    reply: &Reply,
    at: i64,
) -> Result<(), FleetError> {
    let json = serde_json::to_string(reply).internal()?;
    conn.prepare_cached(
        "INSERT INTO idempotency (caller_kind, caller_id, key, op, v, at, reply)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )
    .and_then(|mut stmt| {
        stmt.execute(params![
            caller.kind.as_str(),
            caller.id,
            key,
            reply.receipt.op,
            reply.receipt.v,
            at,
            json
        ])
    })
    .map(drop)
    .internal()
}
