//! `marlotte-fleetd upgrade` and `rollback` (crew-messaging plan §3.13.7, `docs/fleet/recovery.md`).
//!
//! `upgrade` proves a backup restores before it migrates: it copies the store into `upgrade/<at>/store.backup`,
//! restores that copy into a scratch home, compares every table, writes a manifest and only then migrates. On any
//! mismatch it stops and the home is left as it was.
//!
//! `rollback` never loses a record: it exports every row the backup does not hold, and every backup row the store no
//! longer holds, checks the export, stages a copy of the backup, sets the post-upgrade store aside for good, and only
//! then puts the staged copy in its place. Nothing is imported back.
//!
//! The caller holds the home's lock, so no Engine runs on the home meanwhile.

use std::collections::BTreeMap;
use std::fs::{self, DirBuilder, File, OpenOptions};
use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};

use rusqlite::types::ValueRef;
use rusqlite::{Connection, OpenFlags};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use time::OffsetDateTime;

use super::{integrity, known, schema, LATEST};
use crate::ids::ulid;

/// The store's file in a home.
const STORE: &str = "fleet.sqlite";
/// SQLite's files beside the store, which move with it.
const SIDE: &[&str] = &["-wal", "-shm"];
/// The folder in a home that holds one folder per upgrade.
pub const UPGRADES: &str = "upgrade";
const BACKUP: &str = "store.backup";
const MANIFEST: &str = "manifest.json";
const KEPT: &str = "store.post-upgrade";
/// A store an Engine made from nothing while a rollback was stopped in its window, kept beside the upgrade.
const MADE: &str = "made-during-rollback";
const STOPPED: &str = "Upgrade stopped: the backup did not verify. Nothing was changed.";

/// What `upgrade` did.
#[derive(Debug)]
pub enum Upgrade {
    /// The schema was current. The private owner file was still reconciled.
    Current(u32),
    /// The backup verified and the store moved from `from` to `to`.
    Upgraded { from: u32, to: u32, backup: PathBuf, manifest: PathBuf },
}

/// What `rollback` did.
#[derive(Debug)]
pub enum Rollback {
    /// The backup is in place, at `schema`. `returned` backup rows the store no longer held, deleted or changed
    /// since the upgrade, are back as they were; the export lists them. `made` is a store an Engine made while an earlier run was
    /// stopped in its window, kept, and its export.
    RolledBack { schema: u32, export: PathBuf, kept: PathBuf, returned: u64, made: Option<(PathBuf, PathBuf)> },
    /// An earlier run already put the backup back: the store is still the backup, and the export still checks out.
    /// Nothing was done.
    Already { schema: u32, export: PathBuf, kept: PathBuf },
}

/// Faults the tests inject. Production passes none.
#[derive(Default)]
struct Faults {
    /// Fail the backup's write after part of it exists (U3).
    backup_write: bool,
    /// SQL run on the backup after it is written, so it differs from the store (U4).
    tamper: Option<&'static str>,
    /// Fail the manifest's write, after the backup verified.
    manifest_write: bool,
    /// Overwrite the scratch copy, so it cannot open (U5).
    scratch_unreadable: bool,
    /// Change an export file after it is written, so the re-read check fails (U9).
    export_changed: bool,
    /// Stop after the store is set aside and before the backup is put back, as a crash would (U11).
    stop_after_set_aside: bool,
    /// Fail the backup's staged copy, after the export is written and checked (N8).
    staging_fails: bool,
}

pub fn upgrade(home: &Path) -> Result<Upgrade, String> {
    upgrade_reporting(home).map(|(result, _)| result)
}

/// Also return the audited replacement reason, when reconciliation rotated the credential.
pub fn upgrade_reporting(home: &Path) -> Result<(Upgrade, Option<&'static str>), String> {
    upgrade_with(home, &Faults::default())
}

pub fn rollback(home: &Path, backup: &Path, export: &Path) -> Result<Rollback, String> {
    crate::registry::check_home(home).map_err(|e| e.message)?;
    rollback_with(home, backup, export, &Faults::default())
}

fn upgrade_with(home: &Path, faults: &Faults) -> Result<(Upgrade, Option<&'static str>), String> {
    crate::registry::check_home(home).map_err(|e| e.message)?;
    let store = home.join(STORE);
    if !store.is_file() {
        return Err(format!("There is no store at {}. Nothing was changed.", store.display()));
    }
    let from = {
        let conn = read_only(&store)?;
        let version = known(&conn).map_err(|e| format!("{} Nothing was changed.", e.message))?;
        if version == LATEST {
            // A schema-7 store can still have the credential in the legacy location.
            drop(conn);
            let (_, reason) = super::open_with(&store, true).map_err(|e| e.message)?;
            return Ok((Upgrade::Current(version), reason));
        }
        // 1. The store's own integrity check, before anything is written.
        match integrity(&conn) {
            Ok(None) => {}
            Ok(Some(problem)) => {
                return Err(format!("The store failed its integrity check ({problem}). Nothing was changed."))
            }
            Err(e) => return Err(format!("The store's integrity check could not run ({e}). Nothing was changed.")),
        }
        version
    };

    // 2-5. Back up, restore into a scratch home, compare. Any failure removes what this run wrote in the home.
    let upgrades = home.join(UPGRADES);
    let upgrades_existed = upgrades.exists();
    let dir = upgrades.join(stamp());
    let verified = (|| {
        make_dir(&upgrades)?;
        DirBuilder::new().mode(0o700).create(&dir).map_err(|e| format!("could not make {} ({e})", dir.display()))?;
        let backup = dir.join(BACKUP);
        write_backup(&store, &backup, faults)?;
        let sha256 = sha256_file(&backup).map_err(|e| format!("could not read the backup ({e})"))?;
        let tables = verify_in_scratch(&store, &backup, faults)?;
        Ok::<_, String>((backup, sha256, tables))
    })();
    let (backup, sha256, tables) = match verified {
        Ok(done) => done,
        Err(why) => {
            let _ = fs::remove_dir_all(&dir);
            if !upgrades_existed {
                let _ = fs::remove_dir(&upgrades);
            }
            return Err(format!("{STOPPED} ({why})"));
        }
    };

    // 6. The manifest: the backup's hash and each table's rows and high-water mark.
    let manifest = dir.join(MANIFEST);
    let body = json!({
        "from": from,
        "to": LATEST,
        "backup": BACKUP,
        "backup_sha256": sha256,
        "tables": tables,
    });
    let written = if faults.manifest_write {
        Err("the disk refused the write".to_owned())
    } else {
        write_file(&manifest, serde_json::to_string_pretty(&body).expect("JSON").as_bytes()).map_err(|e| e.to_string())
    };
    written
        .map_err(|e| format!("Upgrade stopped: the manifest could not be written ({e}). The store was not changed."))?;

    // The store may not move until the names of the backup and its manifest are as durable as their content.
    [dir.as_path(), &upgrades, home].into_iter().try_for_each(sync_dir).map_err(|e| {
        format!("Upgrade stopped: the backup in {} could not be made durable ({e}). The store was not changed.", dir.display())
    })?;

    // 7. The migration, under the Engine's own rules: one transaction, refused on any failure.
    let (_, reason) = super::open_with(&store, true).map_err(|e| {
        format!("{} The verified backup and its manifest are in {}; run upgrade again once the cause is fixed.", e.message, dir.display())
    })?;
    Ok((Upgrade::Upgraded { from, to: LATEST, backup, manifest }, reason))
}

/// `VACUUM INTO` a fresh file, synced. A failure removes whatever part of it was written.
fn write_backup(store: &Path, backup: &Path, faults: &Faults) -> Result<(), String> {
    let made = (|| {
        // `query_only` refuses VACUUM INTO, which writes only the new file; this connection runs nothing else.
        let conn = Connection::open_with_flags(store, OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX)
            .map_err(|e| e.to_string())?;
        conn.execute("VACUUM INTO ?1", [backup.to_string_lossy()]).map_err(|e| e.to_string())?;
        // The owner's alone, like the Engine's own copies in `backups/`.
        fs::set_permissions(backup, fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
        if faults.backup_write {
            return Err("the disk refused the write".to_owned());
        }
        if let Some(sql) = faults.tamper {
            Connection::open(backup).and_then(|c| c.execute_batch(sql)).map_err(|e| e.to_string())?;
        }
        File::open(backup).and_then(|f| f.sync_all()).map_err(|e| e.to_string())
    })();
    made.map_err(|e| {
        let _ = fs::remove_file(backup);
        format!("could not write the backup ({e})")
    })
}

/// Copies the backup into a fresh scratch home, opens it read-only and compares it with the store table by
/// table. Returns each table's rows, high-water mark and canonical hash. The scratch home is a copy of the owner's
/// records outside the home, so it is removed either way; a stop names where it was.
fn verify_in_scratch(store: &Path, backup: &Path, faults: &Faults) -> Result<BTreeMap<String, Value>, String> {
    let scratch = std::env::temp_dir().join(format!("marlotte-upgrade-{}", ulid(OffsetDateTime::now_utc())));
    DirBuilder::new().mode(0o700).create(&scratch).map_err(|e| format!("could not make a scratch home ({e})"))?;
    let compared = (|| {
        let copy = scratch.join(STORE);
        fs::copy(backup, &copy).map_err(|e| format!("could not copy the backup into the scratch home ({e})"))?;
        if faults.scratch_unreadable {
            fs::write(&copy, b"not a database").map_err(|e| e.to_string())?;
        }
        let restored = read_only(&copy).map_err(|e| format!("the restored copy did not open ({e})"))?;
        match integrity(&restored) {
            Ok(None) => {}
            Ok(Some(problem)) => return Err(format!("the restored copy failed its integrity check ({problem})")),
            Err(e) => return Err(format!("the restored copy did not open ({e})")),
        }
        let original = read_only(store)?;
        compare(&original, "the store", &restored, "the restored copy")
    })();
    match compared {
        Ok(tables) => {
            let _ = fs::remove_dir_all(&scratch);
            Ok(tables)
        }
        Err(why) => match fs::remove_dir_all(&scratch) {
            Ok(()) => Err(format!("{why}; the scratch home {} was removed", scratch.display())),
            Err(e) => Err(format!("{why}; the scratch home {} could not be removed ({e}), remove it by hand", scratch.display())),
        },
    }
}

/// Proves `got` holds what `want` holds: the same schema number, the same schema (every table, index, trigger and
/// view, as `sqlite_master` records it) and the same rows in every table. Returns `want`'s summary, or the first
/// difference, in words.
fn compare(want: &Connection, want_is: &str, got: &Connection, got_is: &str) -> Result<BTreeMap<String, Value>, String> {
    let (w, g) = (schema(want).map_err(|e| e.message)?, schema(got).map_err(|e| e.message)?);
    if w != g {
        return Err(format!("{got_is} has schema {g}, {want_is} {w}"));
    }
    let (w, g) = (master(want)?, master(got)?);
    if let Some(missing) = w.iter().find(|entry| !g.contains(entry)) {
        return Err(format!("{got_is} differs from {want_is} in its schema: it lacks {} {} as {want_is} has it", missing.0, missing.1));
    }
    if let Some(extra) = g.iter().find(|entry| !w.contains(entry)) {
        return Err(format!("{got_is} differs from {want_is} in its schema: it has {} {}, which {want_is} lacks", extra.0, extra.1));
    }
    let (w, g) = (summarize(want)?, summarize(got)?);
    for (table, summary) in &w {
        if g.get(table) != Some(summary) {
            return Err(format!("table {table} differs: {want_is} has {summary}, {got_is} {}", g.get(table).unwrap_or(&Value::Null)));
        }
    }
    Ok(w)
}

/// Every entry of `sqlite_master`: type, name, table and SQL, in order.
fn master(conn: &Connection) -> Result<Vec<(String, String, String, Option<String>)>, String> {
    let mut statement = conn
        .prepare("SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name")
        .map_err(|e| e.to_string())?;
    statement
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)))
        .and_then(|rows| rows.collect())
        .map_err(|e| e.to_string())
}

/// Each table's row count, largest rowid and the SHA-256 of its rows in primary-key order.
fn summarize(conn: &Connection) -> Result<BTreeMap<String, Value>, String> {
    let mut out = BTreeMap::new();
    for table in tables(conn)? {
        let order = order_by(conn, &table)?;
        let mut statement = conn.prepare(&format!("SELECT * FROM \"{table}\" ORDER BY {order}")).map_err(|e| e.to_string())?;
        let width = statement.column_count();
        let mut rows = statement.query([]).map_err(|e| e.to_string())?;
        let (mut count, mut hash) = (0u64, Sha256::new());
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let values = (0..width).map(|n| row.get_ref(n).map(json_value)).collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
            hash.update(Value::Array(values).to_string());
            hash.update(b"\n");
            count += 1;
        }
        let max: Option<i64> = conn
            .query_row(&format!("SELECT max(rowid) FROM \"{table}\""), [], |row| row.get(0))
            .unwrap_or(None);
        out.insert(table, json!({ "rows": count, "max_rowid": max, "sha256": hex(&hash.finalize()) }));
    }
    Ok(out)
}

/// The primary key's columns first, then every other column, so the order is total and the same on both sides.
fn order_by(conn: &Connection, table: &str) -> Result<String, String> {
    let mut statement = conn
        .prepare("SELECT name, pk FROM pragma_table_info(?1) ORDER BY pk = 0, pk, cid")
        .map_err(|e| e.to_string())?;
    let columns: Vec<String> = statement
        .query_map([table], |row| row.get::<_, String>(0))
        .and_then(|rows| rows.collect())
        .map_err(|e| e.to_string())?;
    Ok(columns.iter().map(|c| format!("\"{c}\"")).collect::<Vec<_>>().join(", "))
}

fn tables(conn: &Connection) -> Result<Vec<String>, String> {
    let mut statement = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .map_err(|e| e.to_string())?;
    statement.query_map([], |row| row.get(0)).and_then(|rows| rows.collect()).map_err(|e| e.to_string())
}

fn json_value(value: ValueRef<'_>) -> Value {
    match value {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(n) => json!(n),
        ValueRef::Real(x) => json!(x),
        ValueRef::Text(t) => match std::str::from_utf8(t) {
            Ok(s) => json!(s),
            Err(_) => json!({ "text_hex": hex(t) }),
        },
        ValueRef::Blob(b) => json!({ "blob_hex": hex(b) }),
    }
}

fn rollback_with(home: &Path, backup: &Path, export: &Path, faults: &Faults) -> Result<Rollback, String> {
    let unchanged = "Nothing was changed.";
    // 1. The upgrade's manifest, beside the backup.
    let dir = backup.parent().unwrap_or(Path::new("."));
    let upgrades = home.join(UPGRADES);
    let inside = fs::canonicalize(dir.parent().unwrap_or(Path::new(""))).ok() == fs::canonicalize(&upgrades).ok();
    let manifest_path = dir.join(MANIFEST);
    if !inside || !manifest_path.is_file() {
        return Err(format!(
            "No upgrade manifest beside {}. A rollback starts from a backup that marlotte-fleetd upgrade made in {}. {unchanged}",
            backup.display(),
            upgrades.display()
        ));
    }
    let manifest: Value = fs::read(&manifest_path)
        .map_err(|e| e.to_string())
        .and_then(|bytes| serde_json::from_slice(&bytes).map_err(|e| e.to_string()))
        .map_err(|e| format!("The manifest {} could not be read ({e}). {unchanged}", manifest_path.display()))?;
    let (from, to) = (manifest["from"].as_u64(), manifest["to"].as_u64());
    let (Some(from), Some(to), Some(want)) = (from, to, manifest["backup_sha256"].as_str()) else {
        return Err(format!("The manifest {} is incomplete. {unchanged}", manifest_path.display()));
    };
    match sha256_file(backup) {
        Ok(got) if got == want => {}
        Ok(got) => {
            return Err(format!("The backup {} has SHA-256 {got}, not the {want} its manifest recorded. {unchanged}", backup.display()))
        }
        Err(e) => return Err(format!("The backup {} could not be read ({e}). {unchanged}", backup.display())),
    }

    // Opening the backup would have SQLite replay a journal left beside it into it, and could empty it.
    for kind in ["journal", "wal"] {
        let stray = PathBuf::from(format!("{}-{kind}", backup.display()));
        if stray.symlink_metadata().is_ok() {
            return Err(format!(
                "{} is beside the backup and would damage it. Both are kept as they are. Move it to a folder where you \
                 will keep it, then run this again. {unchanged}",
                stray.display()
            ));
        }
    }

    let store = home.join(STORE);
    let kept = dir.join(KEPT);
    let staged = home.join(format!("{STORE}.restoring"));
    // The backup is staged before the store is set aside and consumed when it is put back, so a staged copy beside a
    // kept store means an earlier run stopped between the two.
    let in_window = kept.exists() && staged.exists();
    let store_schema = if store.is_file() { Some(schema(&read_only(&store)?).map_err(|e| e.message)?) } else { None };
    let (mut returned, mut made, mut wrote_export) = (0, None, false);
    match store_schema {
        // The normal case: the store is the upgraded one. 2-4. Export, then check the export.
        Some(version) if u64::from(version) == to && !kept.exists() => {
            returned = write_export(&store, backup, export, faults)
                .map_err(|e| format!("Rollback stopped: {e}. The store is still at schema {version}. {unchanged}"))?;
            wrote_export = true;
        }
        // An earlier run stopped in its window, and an Engine then started on the home and made a store from nothing.
        // It is not the backup and not the upgraded store. Keep it, export what it holds, then finish.
        Some(version) if in_window => {
            check_export(export).map_err(|e| {
                format!("The store was set aside at {} but the export at {} does not check out ({e}). The backup was not put back. {unchanged}", kept.display(), export.display())
            })?;
            let at = stamp();
            let (aside, its_export) = (dir.join(format!("store.{MADE}-{at}")), export.join(format!("{MADE}-{at}")));
            write_export(&store, backup, &its_export, faults).map_err(|e| {
                format!("Rollback stopped: a store at schema {version} was made in {} after an earlier run set the upgraded store aside, and it could not be exported ({e}). The backup was not put back. {unchanged}", home.display())
            })?;
            set_aside(home, dir, &aside)?;
            made = Some((aside, its_export));
        }
        // U12: an earlier run finished. The store must still be the backup, and its export must still check out.
        Some(version) if u64::from(version) == from && kept.is_file() => {
            check_export(export).map_err(|e| {
                format!("The store is already back at schema {version} and the post-upgrade store is kept at {}, but the export at {} does not check out ({e}). {unchanged}", kept.display(), export.display())
            })?;
            let conn = read_only(&store)?;
            let same = match integrity(&conn) {
                Ok(None) => compare(&read_only(backup)?, "the backup", &conn, "the store").map(drop),
                Ok(Some(problem)) => Err(format!("the store failed its integrity check ({problem})")),
                Err(e) => Err(format!("the store's integrity check could not run ({e})")),
            };
            same.map_err(|why| {
                format!("The store is at schema {version} and the post-upgrade store is kept at {}, but the store is not the backup: {why}. It changed after the rollback, or another store took its place. {unchanged}", kept.display())
            })?;
            return Ok(Rollback::Already { schema: version, export: export.to_owned(), kept });
        }
        // U11: an earlier run stopped after setting the store aside. Its export was checked before that.
        None if kept.is_file() => {
            check_export(export).map_err(|e| {
                format!("The store was set aside at {} but the export at {} does not check out ({e}). The backup was not put back. {unchanged}", kept.display(), export.display())
            })?;
        }
        Some(version) => {
            return Err(format!(
                "The store is at schema {version}, and the upgrade in {} went from {from} to {to}{}. {unchanged}",
                dir.display(),
                if kept.exists() { format!(", with a post-upgrade store already kept at {}", kept.display()) } else { String::new() }
            ))
        }
        None => return Err(format!("There is no store at {} and no kept store at {}. {unchanged}", store.display(), kept.display())),
    }

    // 5. Stage a copy of the backup beside the store, so setting the store aside and putting the backup in its place
    // are two adjacent renames.
    let _ = fs::remove_file(&staged);
    let staging = (|| {
        if faults.staging_fails {
            return Err("injected".to_owned());
        }
        fs::copy(backup, &staged).map_err(|e| e.to_string())?;
        fs::set_permissions(&staged, fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
        File::open(&staged).and_then(|f| f.sync_all()).map_err(|e| e.to_string())?;
        match sha256_file(&staged).map_err(|e| e.to_string())? {
            got if got == want => sync_dir(home),
            got => Err(format!("the staged copy has SHA-256 {got}, not {want}")),
        }
    })();
    staging.map_err(|e| {
        let _ = fs::remove_file(&staged);
        // N8: the export this run wrote stays, and a rerun refuses a folder that is not empty, so say which to use.
        let next = if wrote_export {
            format!("The export at {} was kept. Run the rollback again with a new, empty --export DIR.", export.display())
        } else {
            format!("The export at {} was kept. Run the rollback again with the same --export.", export.display())
        };
        format!("Rollback stopped: the backup could not be staged ({e}). The store was not moved. {next}")
    })?;

    // 6. Set the post-upgrade store aside, with its log, for good. Renames only; resumable.
    set_aside(home, dir, &kept)?;
    if faults.stop_after_set_aside {
        return Err("Rollback stopped after setting the store aside. Run it again to finish.".to_owned());
    }

    // 7. Put the staged backup in place, then check it is the backup, as an Engine at schema `from` would open it.
    fs::rename(&staged, &store).map_err(|e| e.to_string()).and_then(|()| sync_dir(home)).map_err(|e| {
        format!("Rollback stopped: the backup could not be put in place ({e}). The post-upgrade store is kept at {}. Run it again to finish.", kept.display())
    })?;
    let conn = read_only(&store)?;
    if let Some(problem) = integrity(&conn).map_err(|e| e.to_string())? {
        return Err(format!("The restored store failed its integrity check ({problem}). The post-upgrade store is kept at {}.", kept.display()));
    }
    compare(&read_only(backup)?, "the backup", &conn, "the restored store")
        .map_err(|why| format!("The restored store is not the backup: {why}. The post-upgrade store is kept at {}.", kept.display()))?;
    let version = schema(&conn).map_err(|e| e.message)?;
    if u64::from(version) != from {
        return Err(format!("The restored store has schema {version}, not {from}. The post-upgrade store is kept at {}.", kept.display()));
    }
    Ok(Rollback::RolledBack { schema: version, export: export.to_owned(), kept, returned, made })
}

/// Moves the home's store and its log to `aside`, never over a file. Renames only; resumable.
fn set_aside(home: &Path, dir: &Path, aside: &Path) -> Result<(), String> {
    for suffix in std::iter::once(&"").chain(SIDE) {
        let at = home.join(format!("{STORE}{suffix}"));
        let to = PathBuf::from(format!("{}{suffix}", aside.display()));
        if at.exists() {
            if to.exists() {
                return Err(format!("Rollback stopped: both {} and {} exist. Neither was changed.", at.display(), to.display()));
            }
            fs::rename(&at, &to).map_err(|e| format!("Rollback stopped: {} could not be moved to {} ({e}).", at.display(), to.display()))?;
        }
    }
    sync_dir(home).and_then(|()| sync_dir(dir)).map_err(|e| format!("Rollback stopped after setting the store aside ({e}). Run it again to finish."))
}

/// Every row the backup does not hold, one `<table>.jsonl` per table. A table the backup lacks, and `settings`, go
/// whole. Then every row of the backup the store no longer holds, one `<table>.removed.jsonl` per table both hold
/// other than `sqlite_sequence`, SQLite's own counters rather than a record: those rows come back with the backup,
/// and the export names them. `manifest.json` records each file's rows and
/// SHA-256. Then the export is read back and checked; a failure removes what this run wrote. Returns how many rows
/// come back.
fn write_export(store: &Path, backup: &Path, export: &Path, faults: &Faults) -> Result<u64, String> {
    if export.exists() && fs::read_dir(export).map_err(|e| e.to_string())?.next().is_some() {
        return Err(format!("the export folder {} is not empty, and nothing is written over", export.display()));
    }
    let made_dir = !export.exists();
    let written = (|| {
        make_dir(export)?;
        let conn = read_only(store)?;
        // Attached under the connection's `query_only`, so nothing is written to it either.
        conn.execute("ATTACH DATABASE ?1 AS backup", [backup.to_string_lossy()])
            .map_err(|e| format!("could not open the backup ({e})"))?;
        let before: Vec<String> = {
            let mut s = conn.prepare("SELECT name FROM backup.sqlite_master WHERE type = 'table'").map_err(|e| e.to_string())?;
            s.query_map([], |row| row.get(0)).and_then(|rows| rows.collect()).map_err(|e| e.to_string())?
        };
        let (mut files, mut removed, mut returned) = (BTreeMap::new(), BTreeMap::new(), 0);
        for table in tables(&conn)? {
            let same_columns = before.contains(&table) && columns(&conn, "main", &table)? == columns(&conn, "backup", &table)?;
            let sql = if table == "settings" || !same_columns {
                format!("SELECT * FROM main.\"{table}\"")
            } else {
                format!("SELECT * FROM main.\"{table}\" EXCEPT SELECT * FROM backup.\"{table}\"")
            };
            files.insert(table.clone(), export_rows(&conn, &sql, export, &format!("{table}.jsonl"))?);
            if same_columns && table != "sqlite_sequence" {
                let sql = format!("SELECT * FROM backup.\"{table}\" EXCEPT SELECT * FROM main.\"{table}\"");
                let entry = export_rows(&conn, &sql, export, &format!("{table}.removed.jsonl"))?;
                returned += entry["rows"].as_u64().unwrap_or_default();
                removed.insert(table, entry);
            }
        }
        let body = json!({
            "store": store.display().to_string(),
            "backup": backup.display().to_string(),
            "tables": files,
            "removed": removed,
        });
        write_file(&export.join(MANIFEST), serde_json::to_string_pretty(&body).expect("JSON").as_bytes())
            .map_err(|e| format!("could not write the export manifest ({e})"))?;
        sync_dir(export).map_err(|e| e.to_string())?;
        if faults.export_changed {
            if let Some(first) = files.values().next() {
                let path = export.join(first["file"].as_str().unwrap_or_default());
                OpenOptions::new().append(true).open(path).and_then(|mut f| f.write_all(b"{}\n")).map_err(|e| e.to_string())?;
            }
        }
        check_export(export).map_err(|e| format!("the export did not check out when read back ({e})"))?;
        Ok(returned)
    })();
    written.inspect_err(|_| {
        if made_dir {
            let _ = fs::remove_dir_all(export);
        } else if let Ok(entries) = fs::read_dir(export) {
            entries.flatten().for_each(|entry| drop(fs::remove_file(entry.path())));
        }
    })
}

/// Writes the rows `sql` selects to `export/<file>`, one JSON object a line. Returns its manifest entry.
fn export_rows(conn: &Connection, sql: &str, export: &Path, file: &str) -> Result<Value, String> {
    let mut statement = conn.prepare(sql).map_err(|e| e.to_string())?;
    let names: Vec<String> = statement.column_names().into_iter().map(str::to_owned).collect();
    let mut rows = statement.query([]).map_err(|e| e.to_string())?;
    let (mut text, mut count) = (String::new(), 0u64);
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let mut object = serde_json::Map::new();
        for (n, name) in names.iter().enumerate() {
            object.insert(name.clone(), json_value(row.get_ref(n).map_err(|e| e.to_string())?));
        }
        text.push_str(&Value::Object(object).to_string());
        text.push('\n');
        count += 1;
    }
    write_file(&export.join(file), text.as_bytes()).map_err(|e| format!("could not write {file} ({e})"))?;
    Ok(json!({ "file": file, "rows": count, "sha256": hex(&Sha256::digest(text.as_bytes())) }))
}

/// Reads every file the export's manifest names and checks its SHA-256 and its row count.
fn check_export(export: &Path) -> Result<(), String> {
    let manifest: Value = fs::read(export.join(MANIFEST))
        .map_err(|e| format!("no manifest.json ({e})"))
        .and_then(|bytes| serde_json::from_slice(&bytes).map_err(|e| format!("manifest.json does not parse ({e})")))?;
    let Some(tables) = manifest["tables"].as_object() else {
        return Err("manifest.json names no tables".to_owned());
    };
    let removed = manifest["removed"].as_object().into_iter().flatten();
    for (table, entry) in tables.iter().chain(removed) {
        let file = export.join(entry["file"].as_str().ok_or(format!("no file for {table}"))?);
        let mut bytes = Vec::new();
        File::open(&file).and_then(|mut f| f.read_to_end(&mut bytes)).map_err(|e| format!("{} ({e})", file.display()))?;
        let rows = BufReader::new(bytes.as_slice()).lines().count() as u64;
        if hex(&Sha256::digest(&bytes)) != entry["sha256"].as_str().unwrap_or_default() || Some(rows) != entry["rows"].as_u64() {
            return Err(format!("{} does not match its SHA-256 or row count", file.display()));
        }
    }
    Ok(())
}

fn columns(conn: &Connection, schema: &str, table: &str) -> Result<Vec<String>, String> {
    let mut statement = conn
        .prepare(&format!("SELECT name FROM pragma_table_info(?1, '{schema}') ORDER BY cid"))
        .map_err(|e| e.to_string())?;
    statement.query_map([table], |row| row.get(0)).and_then(|rows| rows.collect()).map_err(|e| e.to_string())
}

/// A connection that changes no record. It is opened for writing with `query_only` on, not read-only: a
/// read-only connection to a WAL store leaves a `-wal` and `-shm` beside it, where the last writable connection
/// to close removes them, so a stopped home is left byte for byte as it was. A log left by an Engine that did not
/// stop cleanly is folded into the store on close, which changes its bytes and none of its records.
fn read_only(path: &Path) -> Result<Connection, String> {
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX)
        .map_err(|e| format!("{} did not open ({e})", path.display()))?;
    conn.pragma_update(None, "query_only", true).map_err(|e| format!("{} did not open ({e})", path.display()))?;
    Ok(conn)
}

/// The time of the upgrade, sortable, with a random tail so two in one second never share a folder.
fn stamp() -> String {
    let now = OffsetDateTime::now_utc();
    let format = time::macros::format_description!("[year][month][day]T[hour][minute][second]Z");
    format!("{}-{}", now.format(&format).expect("a UTC time formats"), &ulid(now)[22..])
}

fn make_dir(dir: &Path) -> Result<(), String> {
    DirBuilder::new().recursive(true).mode(0o700).create(dir).map_err(|e| format!("could not make {} ({e})", dir.display()))
}

/// A new file (never one that exists), mode 0600, synced.
fn write_file(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut file = OpenOptions::new().write(true).create_new(true).mode(0o600).open(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

fn sync_dir(dir: &Path) -> Result<(), String> {
    File::open(dir).and_then(|f| f.sync_all()).map_err(|e| format!("could not sync {} ({e})", dir.display()))
}

fn sha256_file(path: &Path) -> std::io::Result<String> {
    let mut hash = Sha256::new();
    let mut file = File::open(path)?;
    let mut buf = vec![0; 64 * 1024];
    loop {
        match file.read(&mut buf)? {
            0 => return Ok(hex(&hash.finalize())),
            n => hash.update(&buf[..n]),
        }
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(test)]
mod tests;
