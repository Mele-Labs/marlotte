//! The Engine's store, read from outside while an Engine may be writing it: a checked copy, its schema, and what one
//! store holds that an earlier copy of it does not. Nothing here writes to a live store.

use std::collections::BTreeSet;
use std::fs;
use std::io;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::time::Duration;

use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};

/// Where the data dir holds the Engine's store.
pub(crate) const STORE: &str = "Fleet/fleet.sqlite";

/// What was written after a copy was taken, for the person to read before they go back to it.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Written {
    /// Pages with a revision the copy lacks.
    pub pages: u64,
    /// Voyages with an entry the copy lacks.
    pub voyages: u64,
    pub messages: u64,
    pub reports: u64,
    /// Something else in the store is new or different. The confirmation says so, as the counts above would not.
    pub more: bool,
}

impl Written {
    pub fn is_empty(&self) -> bool {
        *self == Self::default()
    }
}

/// Whether `path` is the store at `live` or one of the files SQLite keeps beside it.
pub(crate) fn is_part_of(path: &Path, live: &Path) -> bool {
    path == live || ["-wal", "-shm", "-journal"].iter().any(|end| {
        let mut beside = live.as_os_str().to_owned();
        beside.push(end);
        path.as_os_str() == beside
    })
}

/// Copies the store at `from` to `to`, whole as of one moment however busy its Engine is, and checks the copy.
pub(crate) fn copy(from: &Path, to: &Path) -> io::Result<()> {
    let made = || -> rusqlite::Result<()> {
        read(from)?.execute("VACUUM INTO ?1", [to.to_string_lossy()])?;
        check(&read(to)?)
    };
    made().map_err(|error| io::Error::other(format!("the store {} could not be copied: {error}", from.display())))?;
    fs::set_permissions(to, fs::Permissions::from_mode(0o600))?;
    crate::snapshot::sync(to)
}

fn check(conn: &Connection) -> rusqlite::Result<()> {
    let first: String = conn.query_row("PRAGMA integrity_check(1)", [], |row| row.get(0))?;
    if first == "ok" {
        Ok(())
    } else {
        Err(rusqlite::Error::SqliteFailure(rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CORRUPT), Some(first)))
    }
}

fn read(path: &Path) -> rusqlite::Result<Connection> {
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
    conn.busy_timeout(Duration::from_secs(5))?;
    Ok(conn)
}

/// The schema of the store at `path`. `None` when there is no store there.
pub(crate) fn schema(path: &Path) -> io::Result<Option<u32>> {
    if path.symlink_metadata().is_err() {
        return Ok(None);
    }
    read(path).and_then(|conn| conn.pragma_query_value(None, "user_version", |row| row.get(0))).map(Some).map_err(io::Error::other)
}

/// What the Engine writes about its own calls, which a read alone adds to, and its bookkeeping, which an upgrade adds
/// to. The owner's rows follow a token file, not anything a person wrote.
const ENGINES_OWN: [&str; 7] = ["receipts", "events", "idempotency", "meta", "schema_migrations", "crew_owner", "crew_owner_replaced"];

/// What the store at `now` holds that its earlier copy at `was` does not. The two can have different schemas.
pub(crate) fn written(was: &Path, now: &Path) -> io::Result<Written> {
    compare(was, now).map_err(|error| io::Error::other(format!("what was written since could not be counted: {error}")))
}

fn compare(was: &Path, now: &Path) -> rusqlite::Result<Written> {
    let conn = read(now)?;
    conn.execute("ATTACH DATABASE ?1 AS was", [was.to_string_lossy()])?;
    let (old, new) = (tables(&conn, "was")?, tables(&conn, "main")?);
    let mut written = Written::default();
    for table in &new {
        let known = old.contains(table);
        let (count, thing, key) = match table.as_str() {
            "page_version" => (&mut written.pages, "ship, page", "ship, page, revision"),
            "voyage_entries" => (&mut written.voyages, "voyage", "voyage, id"),
            "crew_message" => (&mut written.messages, "id", "id"),
            "reports" => (&mut written.reports, "number", "number"),
            _ => {
                if !written.more && !ENGINES_OWN.contains(&table.as_str()) {
                    written.more = if known { differs(&conn, table)? } else { exists(&conn, &format!("SELECT 1 FROM main.\"{table}\""))? };
                }
                continue;
            }
        };
        let earlier = if known { format!("EXCEPT SELECT {key} FROM was.{table}") } else { String::new() };
        let sql = format!("SELECT count(*) FROM (SELECT DISTINCT {thing} FROM (SELECT {key} FROM main.{table} {earlier}))");
        *count = conn.query_row(&sql, [], |row| row.get(0))?;
    }
    Ok(written)
}

/// Whether `table` has a row, in the columns both stores have, on one side only.
fn differs(conn: &Connection, table: &str) -> rusqlite::Result<bool> {
    let columns = |of: &str| -> rusqlite::Result<BTreeSet<String>> {
        conn.prepare("SELECT name FROM pragma_table_info(?1, ?2)")?.query_map([table, of], |row| row.get(0))?.collect()
    };
    let shared: Vec<String> = columns("main")?.intersection(&columns("was")?).map(|name| format!("\"{name}\"")).collect();
    if shared.is_empty() {
        return Ok(true);
    }
    let rows = |of: &str| format!("SELECT {} FROM {of}.\"{table}\"", shared.join(", "));
    let (now, was) = (rows("main"), rows("was"));
    Ok(exists(conn, &format!("{now} EXCEPT {was}"))? || exists(conn, &format!("{was} EXCEPT {now}"))?)
}

fn exists(conn: &Connection, rows: &str) -> rusqlite::Result<bool> {
    conn.query_row(&format!("SELECT EXISTS ({rows})"), [], |row| row.get(0))
}

fn tables(conn: &Connection, of: &str) -> rusqlite::Result<BTreeSet<String>> {
    conn.prepare(&format!("SELECT name FROM {of}.sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"))?
        .query_map([], |row| row.get(0))?
        .collect()
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// A store of three Pages as a running Engine has it: in WAL mode, with the last Page only in the log. It stays that
    /// way until the connection is dropped.
    pub(crate) fn engine_writing(path: &Path) -> Connection {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        let conn = Connection::open(path).unwrap();
        conn.pragma_update_and_check(None, "journal_mode", "WAL", |_| Ok(())).unwrap();
        conn.execute_batch(
            "CREATE TABLE page_version (ship, page, revision, content);
             CREATE TABLE voyage_entries (seq INTEGER PRIMARY KEY, id, voyage);
             CREATE TABLE settings (key, value);
             CREATE TABLE receipts (id);
             PRAGMA user_version = 9;
             INSERT INTO page_version VALUES ('cafe', 'a', 1, 'A'), ('cafe', 'b', 1, 'B');
             INSERT INTO voyage_entries VALUES (1, 'e1', 'v1');",
        )
        .unwrap();
        conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(())).unwrap();
        conn.execute("INSERT INTO page_version VALUES ('cafe', 'c', 1, 'C')", []).unwrap();
        conn
    }

    pub(crate) fn pages(path: &Path) -> i64 {
        read(path).unwrap().query_row("SELECT count(*) FROM page_version", [], |row| row.get(0)).unwrap()
    }

    #[test]
    fn a_copy_holds_what_is_only_in_the_log_and_the_file_alone_does_not() {
        let dir = tempfile::tempdir().unwrap();
        let (live, to) = (dir.path().join("fleet.sqlite"), dir.path().join("copy.sqlite"));
        let _engine = engine_writing(&live);
        fs::copy(&live, dir.path().join("bytes.sqlite")).unwrap();
        assert_eq!(pages(&dir.path().join("bytes.sqlite")), 2, "what a copy of the bytes loses");
        copy(&live, &to).unwrap();
        assert_eq!((pages(&to), schema(&to).unwrap()), (3, Some(9)));
    }

    #[test]
    fn a_copy_is_whole_while_an_engine_writes() {
        let dir = tempfile::tempdir().unwrap();
        let live = dir.path().join("fleet.sqlite");
        let engine = engine_writing(&live);
        // Each commit adds a Page and a Voyage together, so a copy that has one without the other was torn.
        let (stop, stopped) = std::sync::mpsc::channel::<()>();
        let writer = std::thread::spawn(move || {
            let mut n = 0;
            while stopped.try_recv().is_err() {
                n += 1;
                engine.execute_batch(&format!("BEGIN; INSERT INTO page_version VALUES ('cafe', 'p{n}', 1, hex(randomblob(4000))); INSERT INTO voyage_entries (id, voyage) VALUES ('n{n}', 'v'); COMMIT;")).unwrap();
            }
            n
        });
        for n in 0..20 {
            let to = dir.path().join(format!("copy-{n}.sqlite"));
            copy(&live, &to).unwrap();
            let entries: i64 = read(&to).unwrap().query_row("SELECT count(*) FROM voyage_entries", [], |row| row.get(0)).unwrap();
            assert_eq!(pages(&to), entries + 2);
        }
        stop.send(()).unwrap();
        assert!(writer.join().unwrap() > 0);
    }

    #[test]
    fn what_was_written_since_is_counted_across_schemas() {
        let dir = tempfile::tempdir().unwrap();
        let (live, was) = (dir.path().join("fleet.sqlite"), dir.path().join("was.sqlite"));
        let engine = engine_writing(&live);
        copy(&live, &was).unwrap();
        assert!(written(&was, &live).unwrap().is_empty());

        // An upgrade, and a read, are nothing that anybody wrote.
        engine.execute_batch("PRAGMA user_version = 11; ALTER TABLE settings ADD COLUMN more; CREATE TABLE voyage_layout (voyage); INSERT INTO receipts VALUES (1);").unwrap();
        assert!(written(&was, &live).unwrap().is_empty());

        engine.execute_batch("INSERT INTO page_version VALUES ('cafe', 'a', 2, 'A2'), ('cafe', 'a', 3, 'A3'), ('cafe', 'd', 1, 'D');
             INSERT INTO voyage_entries (id, voyage) VALUES ('e2', 'v1'), ('e3', 'v1');").unwrap();
        assert_eq!(written(&was, &live).unwrap(), Written { pages: 2, voyages: 1, ..Written::default() });

        engine.execute("INSERT INTO voyage_layout VALUES ('v1')", []).unwrap();
        assert!(written(&was, &live).unwrap().more, "a table the copy never had");
    }

    #[test]
    fn a_changed_or_removed_row_is_not_passed_over() {
        let dir = tempfile::tempdir().unwrap();
        let (live, was) = (dir.path().join("fleet.sqlite"), dir.path().join("was.sqlite"));
        let engine = engine_writing(&live);
        engine.execute("INSERT INTO settings VALUES ('theme', 'midnight')", []).unwrap();
        copy(&live, &was).unwrap();
        engine.execute("DELETE FROM settings", []).unwrap();
        assert_eq!(written(&was, &live).unwrap(), Written { more: true, ..Written::default() });
    }
}
