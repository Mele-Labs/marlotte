//! The Engine's store, read from outside while an Engine may be writing it: a checked copy, its schema, and what one
//! store holds that an earlier copy of it does not. Nothing here changes what a live store holds.

use std::collections::BTreeSet;
use std::fs::{self, File, OpenOptions, TryLockError};
use std::io;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::time::Duration;

use rusqlite::types::ValueRef;
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// Where the data dir holds the Engine's store.
/// A throwaway home has the one name that a disposable crew bridge opens.
pub(crate) const STORE: &str = if crate::paths::THROWAWAY.is_some() { "fixture/fleet.sqlite" } else { "Fleet/fleet.sqlite" };

/// What was written after a copy was taken, for the person to read before they go back to it. What they agree to is the
/// store's exact state: see [`Since`].
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Written {
    /// Pages with a revision the copy lacks.
    pub pages: u64,
    /// Voyages with an entry the copy lacks.
    pub voyages: u64,
    pub messages: u64,
    pub reports: u64,
    /// The Ship's.
    pub decisions: u64,
    pub rules: u64,
    /// Something else in the store is new or different. The confirmation says so, as the counts above would not.
    pub more: bool,
}

impl Written {
    pub fn is_empty(&self) -> bool {
        *self == Self::default()
    }
}

/// What going back to a copy leaves behind.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Since {
    /// For the person to read.
    pub written: Written,
    /// The store's exact state when it was counted, and whether the older copy goes in. This is what the person agrees to:
    /// anything else is asked about again.
    pub state: String,
    /// Set when the Engine could not take the data back to the older build's schema with everything that one can hold, so
    /// the copy from before the update goes in whole: when that copy was made.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub copied: Option<String>,
}

/// Whether `path` is the store at `live` or one of the files SQLite keeps beside it.
pub(crate) fn is_part_of(path: &Path, live: &Path) -> bool {
    path == live || ["-wal", "-shm", "-journal"].iter().any(|end| {
        let mut beside = live.as_os_str().to_owned();
        beside.push(end);
        path.as_os_str() == beside
    })
}

/// Copies the store at `from` to `to`, whole as of one moment however busy its Engine is. The store is checked before, as
/// a copy is built anew and can hide what was wrong with it, and the copy after. SQLite's check reads the structure and
/// the indexes. It cannot see a changed letter in a text that no index holds.
pub(crate) fn copy(from: &Path, to: &Path) -> io::Result<()> {
    let made = || -> rusqlite::Result<()> {
        let live = read(from)?;
        check(&live)?;
        live.execute("VACUUM INTO ?1", [to.to_string_lossy()])?;
        check(&read(to)?)
    };
    made().map_err(|error| io::Error::other(format!("the store {} could not be copied: {error}", from.display())))?;
    fs::set_permissions(to, fs::Permissions::from_mode(0o600))?;
    crate::snapshot::sync(to)
}

/// Let go of by name, not only by closing the file: a program that is just being started has a copy of every open file
/// for a moment, and would hold the lock that long.
pub(crate) struct Lock(File);

impl Drop for Lock {
    fn drop(&mut self) {
        let _ = self.0.unlock();
    }
}

/// The lock a running Engine holds on its home, taken so that none starts until it is dropped. An error when one runs.
pub(crate) fn lock(live: &Path) -> io::Result<Lock> {
    let lock = OpenOptions::new().create(true).truncate(false).write(true).open(live.with_file_name("fleet.lock"))?;
    match lock.try_lock() {
        Ok(()) => Ok(Lock(lock)),
        Err(TryLockError::WouldBlock) => Err(io::Error::other("the Engine is still running")),
        Err(TryLockError::Error(error)) => Err(error),
    }
}

/// Puts what is only in the store's log into its file, so that the file alone is the store. The Engine's lock is held.
pub(crate) fn settle(live: &Path) -> io::Result<()> {
    let fold = || -> rusqlite::Result<()> {
        let conn = Connection::open_with_flags(live, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))
    };
    fold().map_err(|error| io::Error::other(format!("the store could not be settled: {error}")))?;
    // SQLite removes the files beside it when the last program closes the store.
    for entry in fs::read_dir(live.parent().unwrap_or(Path::new(".")))? {
        let path = entry?.path();
        if path != live && is_part_of(&path, live) {
            return Err(io::Error::other(format!("another program has the store open: {}", path.display())));
        }
    }
    Ok(())
}

/// Has the store `copy` go on from the last report number `live` gave, so that no new report takes the folder of one that
/// only `live` has. The Engine empties a folder that is in a new report's way.
pub(crate) fn numbers_after(copy: &Path, live: &Path) -> io::Result<()> {
    let last = |conn: &Connection| conn.query_row("SELECT coalesce(max(seq), 0) FROM sqlite_sequence WHERE name = 'reports'", [], |row| row.get::<_, i64>(0));
    let counts = |conn: &Connection| conn.query_row("SELECT count(*) = 2 FROM sqlite_schema WHERE name IN ('reports', 'sqlite_sequence')", [], |row| row.get::<_, bool>(0));
    let number = || -> rusqlite::Result<()> {
        let live = read(live)?;
        let conn = Connection::open_with_flags(copy, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        if !counts(&live)? || !counts(&conn)? {
            return Ok(());
        }
        let gave = last(&live)?;
        if gave > last(&conn)? && conn.execute("UPDATE sqlite_sequence SET seq = ?1 WHERE name = 'reports'", [gave])? == 0 {
            conn.execute("INSERT INTO sqlite_sequence (name, seq) VALUES ('reports', ?1)", [gave])?;
        }
        Ok(())
    };
    number().map_err(io::Error::other)
}

/// The store's exact state in one digest: its schema number and every row of every table but [`PASSING`]. The order of
/// rows does not count, so a copy has the state of its store.
pub(crate) fn state(path: &Path) -> io::Result<String> {
    let digest = || -> rusqlite::Result<String> {
        let mut conn = read(path)?;
        let conn = conn.transaction()?;
        let mut whole = Sha256::new();
        whole.update(conn.pragma_query_value(None, "user_version", |row| row.get::<_, i64>(0))?.to_le_bytes());
        for table in tables(&conn, "main")? {
            if PASSING.contains(&table.as_str()) {
                continue;
            }
            let mut every = conn.prepare(&format!("SELECT * FROM \"{table}\""))?;
            let columns = every.column_names().join("\0");
            let count = every.column_count();
            let mut found = every.query([])?;
            let mut rows: Vec<[u8; 32]> = Vec::new();
            while let Some(row) = found.next()? {
                let mut hash = Sha256::new();
                for column in 0..count {
                    // A type and a length before each value, so that no two different rows read the same.
                    let (kind, bytes) = match row.get_ref(column)? {
                        ValueRef::Null => (0u8, Vec::new()),
                        ValueRef::Integer(n) => (1, n.to_le_bytes().to_vec()),
                        ValueRef::Real(n) => (2, n.to_bits().to_le_bytes().to_vec()),
                        ValueRef::Text(text) => (3, text.to_vec()),
                        ValueRef::Blob(blob) => (4, blob.to_vec()),
                    };
                    hash.update([kind]);
                    hash.update((bytes.len() as u64).to_le_bytes());
                    hash.update(bytes);
                }
                rows.push(hash.finalize().into());
            }
            rows.sort_unstable();
            for part in [table.as_bytes(), columns.as_bytes(), &(rows.len() as u64).to_le_bytes()] {
                whole.update((part.len() as u64).to_le_bytes());
                whole.update(part);
            }
            for row in rows {
                whole.update(row);
            }
        }
        Ok(whole.finalize().iter().map(|byte| format!("{byte:02x}")).collect())
    };
    digest().map_err(|error| io::Error::other(format!("the store {} could not be read: {error}", path.display())))
}

/// What `now` holds beyond its copy `was`, and the state it was counted in.
pub(crate) fn since(was: &Path, now: &Path) -> io::Result<Since> {
    // The state first: something written between the two is then asked about again, never passed over.
    let state = state(now)?;
    Ok(Since { written: written(was, now)?, state, copied: None })
}

pub(crate) fn check(conn: &Connection) -> rusqlite::Result<()> {
    let first: String = conn.query_row("PRAGMA integrity_check(1)", [], |row| row.get(0))?;
    if first == "ok" {
        Ok(())
    } else {
        Err(rusqlite::Error::SqliteFailure(rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CORRUPT), Some(first)))
    }
}

pub(crate) fn read(path: &Path) -> rusqlite::Result<Connection> {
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

/// What the Engine writes about its own calls, which a read alone adds to, and its counters and who is connected, which
/// change as an app closes. Nobody wrote any of it.
const PASSING: [&str; 4] = ["receipts", "events", "idempotency", "meta"];
/// Its records of upgrades and of the owner's token file. They are part of a store's state, but not worth telling.
const BOOKS: [&str; 3] = ["schema_migrations", "crew_owner", "crew_owner_replaced"];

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
        let (count, thing) = match table.as_str() {
            "page_version" => (&mut written.pages, "ship, page"),
            "voyage_entries" => (&mut written.voyages, "voyage"),
            "crew_message" => (&mut written.messages, "id"),
            "reports" => (&mut written.reports, "number"),
            "ship_decision" => (&mut written.decisions, "ship, decision"),
            "ship_rule" => (&mut written.rules, "ship, rule"),
            _ => {
                if !written.more && !PASSING.contains(&table.as_str()) && !BOOKS.contains(&table.as_str()) {
                    written.more = if known { differs(&conn, table)? } else { exists(&conn, &format!("SELECT 1 FROM main.\"{table}\""))? };
                }
                continue;
            }
        };
        // Whole rows: two builds can each have written revision 2 of one Page, in other words.
        let (row, earlier) = if known {
            let shared = shared(&conn, table)?.join(", ");
            (shared.clone(), format!("EXCEPT SELECT {shared} FROM was.{table}"))
        } else {
            (thing.to_string(), String::new())
        };
        let sql = format!("SELECT count(*) FROM (SELECT DISTINCT {thing} FROM (SELECT {row} FROM main.{table} {earlier}))");
        *count = conn.query_row(&sql, [], |row| row.get(0))?;
    }
    Ok(written)
}

/// The columns of `table` that both stores have.
fn shared(conn: &Connection, table: &str) -> rusqlite::Result<Vec<String>> {
    let columns = |of: &str| -> rusqlite::Result<BTreeSet<String>> {
        conn.prepare("SELECT name FROM pragma_table_info(?1, ?2)")?.query_map([table, of], |row| row.get(0))?.collect()
    };
    Ok(columns("main")?.intersection(&columns("was")?).map(|name| format!("\"{name}\"")).collect())
}

/// Whether `table` has a row, in the columns both stores have, on one side only.
fn differs(conn: &Connection, table: &str) -> rusqlite::Result<bool> {
    let shared = shared(conn, table)?;
    if shared.is_empty() {
        return Ok(true);
    }
    // The Engine raises this limit in a store it takes back, so that the older one removes no report. Nobody loses by it.
    let raised = table == "settings" && ["\"key\"", "\"value\""].iter().all(|name| shared.iter().any(|shared| shared == name));
    let but = if raised { "WHERE key IS NOT 'retention.report_max_age_days' OR (SELECT value FROM was.settings WHERE key = 'retention.report_max_age_days') IS NOT '36500'" } else { "" };
    let rows = |of: &str| format!("SELECT {} FROM {of}.\"{table}\" {but}", shared.join(", "));
    let (now, was) = (rows("main"), rows("was"));
    Ok(exists(conn, &format!("{now} EXCEPT {was}"))? || exists(conn, &format!("{was} EXCEPT {now}"))?)
}

fn exists(conn: &Connection, rows: &str) -> rusqlite::Result<bool> {
    conn.query_row(&format!("SELECT EXISTS ({rows})"), [], |row| row.get(0))
}

pub(crate) fn tables(conn: &Connection, of: &str) -> rusqlite::Result<BTreeSet<String>> {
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
    fn the_same_revision_with_other_words_is_counted() {
        let dir = tempfile::tempdir().unwrap();
        let (live, was) = (dir.path().join("fleet.sqlite"), dir.path().join("was.sqlite"));
        let engine = engine_writing(&live);
        engine
            .execute_batch(
                "CREATE TABLE crew_message (id, body); CREATE TABLE reports (number, note); CREATE TABLE ship_decision (ship, decision, revision, content);
                 CREATE TABLE ship_rule (ship, rule, revision, content); ALTER TABLE voyage_entries ADD COLUMN body;
                 INSERT INTO crew_message VALUES (1, 'one'), (2, 'two'); INSERT INTO reports VALUES (1, 'one');
                 INSERT INTO ship_decision VALUES ('cafe', 'd', 1, 'one'); INSERT INTO ship_rule VALUES ('cafe', 'r', 1, 'one');",
            )
            .unwrap();
        copy(&live, &was).unwrap();
        assert!(written(&was, &live).unwrap().is_empty());
        engine
            .execute_batch(
                "UPDATE page_version SET content = 'other' WHERE page = 'a'; UPDATE voyage_entries SET body = 'other'; UPDATE crew_message SET body = 'other' WHERE id = 1;
                 UPDATE reports SET note = 'other'; UPDATE ship_decision SET content = 'other'; UPDATE ship_rule SET content = 'other';",
            )
            .unwrap();
        assert_eq!(written(&was, &live).unwrap(), Written { pages: 1, voyages: 1, messages: 1, reports: 1, decisions: 1, rules: 1, more: false });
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

    #[test]
    fn the_state_is_the_same_in_a_copy_and_other_after_any_change() {
        let dir = tempfile::tempdir().unwrap();
        let (live, to) = (dir.path().join("fleet.sqlite"), dir.path().join("copy.sqlite"));
        let engine = engine_writing(&live);
        let first = state(&live).unwrap();
        copy(&live, &to).unwrap();
        assert_eq!(state(&to).unwrap(), first);
        engine.execute("INSERT INTO receipts VALUES (1)", []).unwrap();
        assert_eq!(state(&live).unwrap(), first, "a read leaves a receipt");
        let mut seen = vec![first];
        for change in [
            "INSERT INTO page_version VALUES ('cafe', 'a', 2, 'A2')",
            "INSERT INTO page_version VALUES ('cafe', 'a', 3, 'A3')",
            "UPDATE page_version SET content = 'a' WHERE page = 'a' AND revision = 1",
            "UPDATE page_version SET content = NULL WHERE page = 'a' AND revision = 1",
            "INSERT INTO settings VALUES ('theme', 'midnight')",
            "INSERT INTO settings VALUES ('theme', 'midnight')",
            "INSERT INTO settings VALUES ('them', 'emidnight')",
            "DELETE FROM page_version WHERE page = 'b'",
            "PRAGMA user_version = 11",
        ] {
            engine.execute_batch(change).unwrap();
            let now = state(&live).unwrap();
            assert!(!seen.contains(&now), "{change}");
            seen.push(now);
        }
    }

    #[test]
    fn a_settled_store_is_its_file_alone() {
        let dir = tempfile::tempdir().unwrap();
        let live = dir.path().join("fleet.sqlite");
        let engine = engine_writing(&live);
        assert!(settle(&live).unwrap_err().to_string().contains("another program"));
        drop(engine);
        settle(&live).unwrap();
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
        assert_eq!(pages(&live), 3);
    }

    #[test]
    fn a_copy_goes_on_from_the_last_report_number() {
        let dir = tempfile::tempdir().unwrap();
        let (live, to) = (dir.path().join("fleet.sqlite"), dir.path().join("copy.sqlite"));
        let conn = Connection::open(&live).unwrap();
        conn.execute_batch("CREATE TABLE reports (number INTEGER PRIMARY KEY AUTOINCREMENT, note);").unwrap();
        copy(&live, &to).unwrap();
        conn.execute_batch("INSERT INTO reports (note) VALUES ('1'), ('2'), ('3');").unwrap();
        numbers_after(&to, &live).unwrap();
        let copy = Connection::open(&to).unwrap();
        copy.execute("INSERT INTO reports (note) VALUES ('next')", []).unwrap();
        assert_eq!(copy.last_insert_rowid(), 4);
    }

    /// The review of 24b7e112 found 76 of 400 damaged stores copied. One page of a good store is zeroed, or has a bit
    /// flipped in its head, or a byte inverted anywhere. What the check cannot see is a changed value no index holds.
    #[test]
    fn a_store_that_fails_its_check_is_never_copied() {
        let dir = tempfile::tempdir().unwrap();
        let (source, to) = (dir.path().join("fleet.sqlite"), dir.path().join("copy.sqlite"));
        let conn = Connection::open(&source).unwrap();
        conn.execute_batch(
            "CREATE TABLE page_version (ship, page, revision, content, PRIMARY KEY (ship, page, revision));
             WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 3000)
             INSERT INTO page_version SELECT 's', 'p' || i, 1, hex(randomblob(60)) FROM n;",
        )
        .unwrap();
        drop(conn);
        let good = fs::read(&source).unwrap();
        let (mut seed, mut refused) = (7u64, 0);
        for round in 0..400 {
            let mut bytes = good.clone();
            seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
            let start = (1 + (seed >> 33) as usize % (bytes.len() / 4096 - 1)) * 4096;
            let at = (seed >> 50) as usize;
            match round % 3 {
                0 => bytes[start..start + 4096].fill(0),
                1 => bytes[start + at % 12] ^= 1 << (round % 8),
                _ => bytes[start + at % 4096] ^= 0xff,
            }
            fs::write(&source, &bytes).unwrap();
            let _ = fs::remove_file(&to);
            match copy(&source, &to) {
                Ok(()) => {
                    check(&read(&source).unwrap()).unwrap();
                    assert_eq!(pages(&to), 3000);
                }
                Err(_) => refused += 1,
            }
        }
        assert!(refused >= 290, "{refused} refused");
    }
}
