//! `marlotte-fleetd upgrade` and `rollback` (crew-messaging plan §3.13.7, `docs/fleet/recovery.md`).
//!
//! `upgrade` proves a backup restores before it migrates: it copies the store into `upgrade/<at>/store.backup`,
//! restores that copy into a scratch home, compares every table, writes a manifest and only then migrates. On any
//! mismatch it stops and the home is left as it was.
//!
//! `rollback` never loses a record: it exports every row the backup does not hold, and every backup row the store no
//! longer holds, checks the export, stages a copy of the backup, moves the folders of reports made after the backup
//! beside the upgrade, keeps the post-upgrade store there for good, and only then puts the staged copy in its place.
//! Nothing is imported back.
//!
//! From [`KEEPS_FROM`] on, each schema only adds tables. A rollback to one of those puts back the upgraded store itself
//! without the added tables, so every record the older schema can hold stays, those made after the upgrade too, and only
//! the added tables' rows are in the export alone. Later reports then keep their numbers and folders. The backup says
//! what schema the result must have. The steps, and what a stopped run leaves, are the same.
//!
//! The restored store hands out the numbers of later reports again, and an Engine clears the folder of a number it is
//! about to use. So the folders move first, and the home has one whole store at every moment: a run stopped anywhere
//! leaves either the upgraded store, or the backup with no later report's folder beside it.
//!
//! Everything a rollback makes before that last rename stays beside its own upgrade. An older build's rollback stages
//! its copy in the home instead ([`super::RESTORING`]), and finding one there it goes on with whatever store the home
//! holds, so this build never makes that file, never uses or deletes one, and never takes a home past it.
//!
//! The caller holds the home's lock, so no Engine runs on the home meanwhile.

use std::collections::BTreeMap;
use std::fs::{self, DirBuilder, File, OpenOptions};
use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt, PermissionsExt};
use std::path::{Component, Path, PathBuf};

use marlotte_engine_api::REPORT_MAX_AGE_DAYS;
use rusqlite::types::ValueRef;
use rusqlite::{Connection, OpenFlags};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use time::OffsetDateTime;

use super::{integrity, keep_log, known, no_unfinished_rollback, schema, unfinished_rollback, LATEST, RESTORING};
use crate::ids::ulid;

/// The store's file in a home.
const STORE: &str = "fleet.sqlite";
/// SQLite's files beside the store, which move with it.
const SIDE: &[&str] = &["-wal", "-shm"];
/// The folder in a home that holds one folder per upgrade.
pub const UPGRADES: &str = "upgrade";
const BACKUP: &str = "store.backup";
const MANIFEST: &str = "manifest.json";
/// The manifest's key for the backup's SHA-256. Builds up to 882a95a wrote and read [`OLD_SHA256`]. Their `rollback`
/// accepts a schema it does not know and loses later reports' files, and without their key it refuses the manifest as
/// incomplete. So this build never writes that key, and reads both.
const SHA256: &str = "store_backup_sha256";
const OLD_SHA256: &str = "backup_sha256";
const KEPT: &str = "store.post-upgrade";
/// The staged copy of the backup, beside its own upgrade.
const STAGED: &str = "store.restoring";
/// The largest report age limit the Engine takes, in days.
const LONGEST_AGE: u64 = 36_500;
/// The home's folder of report attachments, one folder per report number, and its counterpart beside an upgrade.
const REPORTS: &str = "reports";
/// Written beside the upgrade before [`REPORTS`] is made there, so a rerun knows that folder for a rollback's own.
const MOVING: &str = "rollback.json";
/// The first schema a rollback keeps every record for: each later migration only adds tables. One that changes an older
/// table must raise this.
pub(super) const KEEPS_FROM: u64 = 9;
/// The calls whose records are in tables a later schema added, with that schema. A rollback that takes the records out
/// takes the answers kept for these calls' keys too, or a repeat after the next upgrade would be told it is saved.
const ANSWERS: &[(u64, &str)] = &[
    (10, "decisions.save"),
    (10, "decisions.draft"),
    (10, "decisions.confirm"),
    (10, "rules.save"),
    (10, "rules.plan"),
    (10, "rules.submit"),
    (10, "rules.answer"),
    (11, "pages.arrange"),
    (11, "looks.set"),
    (11, "layouts.set"),
    (11, "reports.resolve"),
];

/// Whether a kept answer is to a call whose records schema `from` does not have, in SQL over `idempotency`.
fn undone(from: u64) -> String {
    let ops: Vec<String> = ANSWERS.iter().filter(|(added, _)| *added > from).map(|(_, op)| format!("'{op}'")).collect();
    let mut sql = format!("op IN ({})", ops.join(", "));
    if from < 10 {
        // The entry stays, and the Ship it named for its assignment goes. The journal then puts it back on the repeat.
        sql.push_str(" OR (op = 'voyage.record' AND call IS NOT NULL AND json_extract(call, '$.input.ship') IS NOT NULL)");
    }
    format!("({sql})")
}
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
    /// since the upgrade, are back as they were; the export lists them. `earlier` is the export of a stopped run, kept
    /// because the store changed after it.
    RolledBack {
        schema: u32,
        export: PathBuf,
        kept: PathBuf,
        returned: u64,
        earlier: Option<PathBuf>,
        reports: Option<LaterReports>,
        records: Records,
    },
    /// An earlier run already put the backup back: the store is still the backup, and the export still checks out.
    /// Nothing was done, unless `moved`: an older build rolled back and left later reports' folders in the
    /// home, and this run moved them.
    Already {
        schema: u32,
        export: PathBuf,
        kept: PathBuf,
        reports: Option<LaterReports>,
        moved: bool,
        records: Records,
    },
}

/// Which records the store a rollback put in place holds.
#[derive(Debug, PartialEq)]
pub enum Records {
    /// Those of the backup. Later ones are in the export and the kept store.
    Backup,
    /// Every one the older schema can hold. `age_was` is the report age limit, in days, when the rollback raised it so
    /// that the older Engine, which has no open reports, removes none of them.
    Kept { age_was: Option<u64> },
}

/// The folders of reports made after the backup, which a rollback moved out of the home.
#[derive(Debug, PartialEq)]
pub struct LaterReports {
    pub at: PathBuf,
    pub numbers: Vec<u64>,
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
    /// Stop at the named step of an upgrade or a rollback, as a kill would.
    stop_at: Option<&'static str>,
    /// Take the reports for ones on another disk than the upgrade's folder.
    other_disk: bool,
    /// Take the upgrade's folder for one on another disk than the home.
    upgrade_elsewhere: bool,
    /// Fail the backup's staged copy, after the export is written and checked (N8).
    staging_fails: bool,
}

impl Faults {
    /// Unwinds at the named step of an upgrade, past every cleanup, as a kill would.
    fn kill(&self, at: &str) {
        assert!(self.stop_at != Some(at), "killed at {at}");
    }

    fn stop(&self, at: &str) -> Result<(), String> {
        if self.stop_at == Some(at) { Err(format!("stopped at {at}")) } else { Ok(()) }
    }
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
    no_unfinished_rollback(&store).map_err(|e| e.message)?;
    if !store.is_file() {
        return Err(format!("There is no store at {}. Nothing was changed.", store.display()));
    }
    let from = {
        let conn = read_unfolded(&store)?;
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
        faults.kill("backed up");
        let sha256 = sha256_file(&backup).map_err(|e| format!("could not read the backup ({e})"))?;
        let tables = verify_in_scratch(&store, &backup, faults)?;
        faults.kill("verified");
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
        SHA256: sha256,
        "tables": tables,
    });
    let written = if faults.manifest_write {
        Err("the disk refused the write".to_owned())
    } else {
        write_file(&manifest, serde_json::to_string_pretty(&body).expect("JSON").as_bytes()).map_err(|e| e.to_string())
    };
    written
        .map_err(|e| format!("Upgrade stopped: the manifest could not be written ({e}). The store was not changed."))?;
    faults.kill("manifest");

    // The store may not move until the names of the backup and its manifest are as durable as their content.
    [dir.as_path(), &upgrades, home].into_iter().try_for_each(sync_dir).map_err(|e| {
        format!("Upgrade stopped: the backup in {} could not be made durable ({e}). The store was not changed.", dir.display())
    })?;

    faults.kill("durable");
    // 7. The migration, under the Engine's own rules: one transaction, refused on any failure.
    let (_, reason) = super::open_with(&store, true).map_err(|e| {
        // The Engine's own backup folds a log into the store first: the same records, but not the same files.
        let said = e.message.replace("Nothing was changed.", "Nothing was changed in its records.");
        format!("{said} The verified backup and its manifest are in {}; run upgrade again once the cause is fixed.", dir.display())
    })?;
    faults.kill("migrated");
    Ok((Upgrade::Upgraded { from, to: LATEST, backup, manifest }, reason))
}

/// The stores that rollbacks in this home kept, oldest first, to name to the owner. None is opened, so it cannot say
/// whether one holds records the home's store lacks. What cannot be checked is named with the reason. A store still in
/// place under its kept name too, from a rollback stopped partway, is left out.
pub fn kept_stores(home: &Path) -> Vec<String> {
    let unchecked = |path: &Path, e: std::io::Error| format!("{} (could not be checked: {e})", path.display());
    let missing = |e: &std::io::Error| matches!(e.kind(), std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory);
    let upgrades = home.join(UPGRADES);
    let mut dirs: Vec<PathBuf> = match fs::read_dir(&upgrades) {
        Ok(entries) => entries.flatten().map(|entry| entry.path()).collect(),
        Err(e) if missing(&e) => return Vec::new(),
        Err(e) => return vec![unchecked(&upgrades, e)],
    };
    dirs.sort();
    let live = fs::metadata(home.join(STORE)).ok().map(|m| (m.dev(), m.ino()));
    let name = |dir: PathBuf| {
        let kept = dir.join(KEPT);
        match fs::metadata(&kept) {
            Ok(m) => (m.is_file() && live != Some((m.dev(), m.ino()))).then(|| kept.display().to_string()),
            Err(e) if missing(&e) => None,
            Err(e) => Some(unchecked(&kept, e)),
        }
    };
    dirs.into_iter().filter_map(name).collect()
}

/// `VACUUM INTO` a fresh file, synced. A failure removes whatever part of it was written.
fn write_backup(store: &Path, backup: &Path, faults: &Faults) -> Result<(), String> {
    let made = (|| {
        // `query_only` refuses VACUUM INTO, which writes only the new file; this connection runs nothing else.
        let conn = Connection::open_with_flags(store, OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX)
            .map_err(|e| e.to_string())?;
        keep_log(&conn, store, true).map_err(|e| e.to_string())?;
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
        let original = read_unfolded(store)?;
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
    same_schema(want, want_is, got, got_is)?;
    let (w, g) = (summarize(want)?, summarize(got)?);
    for (table, summary) in &w {
        same_rows(table, summary, want_is, g.get(table), got_is)?;
    }
    Ok(w)
}

fn same_rows(table: &str, want: &Value, want_is: &str, got: Option<&Value>, got_is: &str) -> Result<(), String> {
    if got == Some(want) {
        return Ok(());
    }
    Err(format!("table {table} differs: {want_is} has {want}, {got_is} {}", got.unwrap_or(&Value::Null)))
}

/// Proves `got` has the schema number and every table, index, trigger and view of `want`, and no other.
fn same_schema(want: &Connection, want_is: &str, got: &Connection, got_is: &str) -> Result<(), String> {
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
    Ok(())
}

/// Proves `got` is the upgraded store at the backup's schema: the backup's tables, indexes and triggers, each holding
/// what the upgraded store holds, but for the kept answers that are [`undone`]. Its ledger is the backup's. The report age limit alone may differ, raised to its
/// largest. Returns what it was, if so.
fn compare_kept(upgraded: &Connection, backup: &Connection, got: &Connection, got_is: &str) -> Result<Option<u64>, String> {
    same_schema(backup, "the backup", got, got_is)?;
    let (ledger, w, g) = (summarize(backup)?, summarize(upgraded)?, summarize(got)?);
    for (table, summary) in &g {
        match table.as_str() {
            "settings" => {}
            "schema_migrations" => same_rows(table, &ledger[table], "the backup", Some(summary), got_is)?,
            "idempotency" => {
                let left = format!("NOT {}", undone(u64::from(schema(backup).map_err(|e| e.message)?)));
                same_rows(table, &summary_of(upgraded, table, &left)?, "the upgraded store", Some(summary), got_is)?;
            }
            _ => same_rows(table, w.get(table).unwrap_or(&Value::Null), "the upgraded store", Some(summary), got_is)?,
        }
    }
    let limit = |conn| crate::settings::read(conn, REPORT_MAX_AGE_DAYS).map_err(|e| e.message);
    let (was, is) = (limit(upgraded)?, limit(got)?);
    if other_settings(upgraded)? != other_settings(got)? || (was != is && is != LONGEST_AGE) {
        return Err(format!("table settings differs between the upgraded store and {got_is}"));
    }
    Ok((was != is).then_some(was))
}

/// Every setting but the report age limit.
fn other_settings(conn: &Connection) -> Result<Vec<(String, String)>, String> {
    conn.prepare("SELECT key, value FROM settings WHERE key <> ?1 ORDER BY key")
        .and_then(|mut s| s.query_map([REPORT_MAX_AGE_DAYS], |r| Ok((r.get(0)?, r.get(1)?)))?.collect())
        .map_err(|e| e.to_string())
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
    tables(conn)?.into_iter().map(|table| Ok((table.clone(), summary_of(conn, &table, "1")?))).collect()
}

/// [`summarize`] for the rows of one table that `condition` holds for, in SQL.
fn summary_of(conn: &Connection, table: &str, condition: &str) -> Result<Value, String> {
    let order = order_by(conn, table)?;
    let mut statement =
        conn.prepare(&format!("SELECT * FROM \"{table}\" WHERE {condition} ORDER BY {order}")).map_err(|e| e.to_string())?;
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
        .query_row(&format!("SELECT max(rowid) FROM \"{table}\" WHERE {condition}"), [], |row| row.get(0))
        .unwrap_or(None);
    Ok(json!({ "rows": count, "max_rowid": max, "sha256": hex(&hash.finalize()) }))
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
    let want = match (manifest.get(SHA256), manifest.get(OLD_SHA256)) {
        (Some(new), Some(old)) if new != old => {
            return Err(format!("The manifest {} records two different SHA-256s for the backup. {unchanged}", manifest_path.display()))
        }
        (new, old) => new.or(old).and_then(Value::as_str),
    };
    let (Some(from), Some(to), Some(want)) = (from, to, want) else {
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

    on_one_disk(home, dir, faults).map_err(|e| format!("{e}. {unchanged}"))?;

    // Report folders move in a rollback, and an export among them would move too, away from the path it is given.
    for reports in [home.join(REPORTS), dir.join(REPORTS)] {
        if resolved(export)?.starts_with(resolved(&reports)?) {
            return Err(format!(
                "The export folder {} is inside {}, where a rollback moves report files. Give an --export DIR outside it. {unchanged}",
                export.display(),
                reports.display()
            ));
        }
    }

    let store = home.join(STORE);
    let kept = dir.join(KEPT);
    let staged = dir.join(STAGED);
    let store_schema = if store.is_file() { Some(schema(&read_unfolded(&store)?).map_err(|e| e.message)?) } else { None };
    // Not this command's own copy, so not its to use or delete. An older build's rollback goes on from it whatever
    // the store's schema, so with a store at this build's schema it must not run again: moving the file away stops it.
    let foreign = home.join(RESTORING);
    if foreign.symlink_metadata().is_ok() {
        return Err(if store_schema == Some(LATEST) {
            format!(
                "{} is from an older build's rollback or a restore by hand, not from this rollback, and is neither used nor deleted. Move it to a folder where you will keep it, then run this again. Do not run the older build's rollback on this home. {unchanged}",
                foreign.display()
            )
        } else {
            unfinished_rollback(&foreign, store_schema)
        });
    }
    // An earlier run stopped after it gave the store its kept name and before the backup took its place: one file
    // under two names, and still the home's store.
    let linked = match (fs::metadata(&store), fs::metadata(&kept)) {
        (Ok(a), Ok(b)) => (a.dev(), a.ino()) == (b.dev(), b.ino()),
        _ => false,
    };
    // Checked before anything is written, and again when they move.
    let keeps = from >= KEEPS_FROM;
    let movable = || {
        if keeps {
            return Ok(Vec::new());
        }
        later_reports(home, dir, backup, faults).map_err(|e| format!("Rollback stopped: {e}. {unchanged}"))
    };
    let stage = || if keeps { stage_kept(dir, &store, backup, &staged, faults) } else { stage_backup(dir, backup, want, &staged, faults) };
    let (returned, earlier) = match store_schema {
        // The normal case: the store is the upgraded one. 2-4. Export, check the export, and stage the backup.
        Some(version) if u64::from(version) == to && (!kept.exists() || linked) => {
            movable()?;
            let still = |e: String| format!("Rollback stopped: {e}. The store is still at schema {version}. {unchanged}");
            let (place, partial) = export_places(export, dir).map_err(still)?;
            // The export takes its name only once the backup is staged, so a staged copy beside a whole export of
            // this backup means an earlier run of this command stopped.
            let resumed = staged.exists() && is_export_of(&place, backup);
            if !resumed && !is_empty(&place).map_err(still)? {
                return Err(still(format!("the export folder {} is not empty, and nothing is written over", export.display())));
            }
            if linked {
                fs::remove_file(&kept).map_err(|e| e.to_string()).and_then(|()| sync_dir(dir)).map_err(still)?;
            }
            clear_partial(&partial).map_err(still)?;
            let returned = write_export(&store, backup, &partial, keeps, faults).map_err(still)?;
            faults.stop("exported")?;
            let is_staged = stage();
            faults.stop("staged")?;
            let earlier = publish_export(&partial, &place, resumed)
                .map_err(|e| format!("Rollback stopped: the export could not be put at {} ({e}). The store was not moved. Run it again, with another --export DIR if this repeats.", export.display()))?;
            faults.stop("published")?;
            is_staged.map_err(|e| {
                // N8: the export this run wrote stays, and with no staged copy a rerun refuses a folder that is not
                // empty, so say which to use.
                let next = if staged.exists() { "the same --export" } else { "a new, empty --export DIR" };
                format!("Rollback stopped: the backup could not be staged ({e}). The store was not moved. The export at {} was kept. Run the rollback again with {next}.", export.display())
            })?;
            (returned, earlier)
        }
        // U12: an earlier run finished. The store must still be the backup, and its export must still check out.
        Some(version) if u64::from(version) == from && kept.is_file() => {
            check_export(export).map_err(|e| {
                format!("The store is already back at schema {version} and the post-upgrade store is kept at {}, but the export at {} does not check out ({e}). {unchanged}", kept.display(), export.display())
            })?;
            let conn = read_unfolded(&store)?;
            let same = match integrity(&conn) {
                Ok(None) => check_restored(keeps, &kept, backup, &conn, "the store"),
                Ok(Some(problem)) => Err(format!("the store failed its integrity check ({problem})")),
                Err(e) => Err(format!("the store's integrity check could not run ({e})")),
            };
            let records = same.map_err(|why| {
                format!("The store is at schema {version} and the post-upgrade store is kept at {}, but the store is not the backup: {why}. It changed after the rollback, or another store took its place. {unchanged}", kept.display())
            })?;
            drop(conn);
            let moved = !movable()?.is_empty();
            if moved {
                move_later_reports(home, dir, backup, faults)?;
            }
            return Ok(Rollback::Already { schema: version, export: export.to_owned(), kept, reports: moved_reports(dir), moved, records });
        }
        Some(version) => {
            return Err(format!(
                "The store is at schema {version}, and the upgrade in {} went from {from} to {to}{}. {unchanged}",
                dir.display(),
                if kept.exists() { format!(", with a post-upgrade store already kept at {}", kept.display()) } else { String::new() }
            ))
        }
        // This build always leaves a store in the home. An older build's rollback does not, and only it can finish.
        None => {
            return Err(if kept.is_file() {
                format!("There is no store at {}. An older build's rollback set it aside at {} and stopped. Run that rollback again with the build that started it. {unchanged}", store.display(), kept.display())
            } else {
                format!("There is no store at {} and no kept store at {}. {unchanged}", store.display(), kept.display())
            })
        }
    };

    // 5. Move the folders of reports made after the backup, while the store that names them is still in place.
    if !keeps {
        move_later_reports(home, dir, backup, faults)?;
    }

    // 6. Give the store its kept name beside the upgrade, for good, then put the staged backup in its place. The
    // rename replaces the store's name in the home in one step, so there is never none for an Engine to make anew.
    // Every read before this left a killed Engine's log beside the store, so a refusal changes nothing. Fold it in now:
    // closing the last connection does.
    read_only(&store)
        .and_then(|conn| schema(&conn).map_err(|e| e.message))
        .map_err(|e| format!("Rollback stopped: {e}. The store was not replaced. Run it again to finish."))?;
    keep_store(home, dir, &kept)?;
    faults.stop("linked")?;
    fs::rename(&staged, &store).map_err(|e| e.to_string()).and_then(|()| sync_dir(home)).and_then(|()| sync_dir(dir)).map_err(|e| {
        format!("Rollback stopped: the backup could not be put in place ({e}). The post-upgrade store is kept at {}. Run it again to finish.", kept.display())
    })?;
    faults.stop("in place")?;

    // 7. Check it is the backup, as an Engine at schema `from` would open it.
    let conn = read_only(&store)?;
    if let Some(problem) = integrity(&conn).map_err(|e| e.to_string())? {
        return Err(format!("The restored store failed its integrity check ({problem}). The post-upgrade store is kept at {}.", kept.display()));
    }
    let records = check_restored(keeps, &kept, backup, &conn, "the restored store")
        .map_err(|why| format!("The restored store is not the backup: {why}. The post-upgrade store is kept at {}.", kept.display()))?;
    let version = schema(&conn).map_err(|e| e.message)?;
    if u64::from(version) != from {
        return Err(format!("The restored store has schema {version}, not {from}. The post-upgrade store is kept at {}.", kept.display()));
    }
    Ok(Rollback::RolledBack { schema: version, export: export.to_owned(), kept, returned, earlier, reports: moved_reports(dir), records })
}

/// Proves the store a rollback put in place: the backup, or the upgraded store at the backup's schema.
fn check_restored(keeps: bool, kept: &Path, backup: &Path, got: &Connection, got_is: &str) -> Result<Records, String> {
    let backup = read_only(backup)?;
    if !keeps {
        return compare(&backup, "the backup", got, got_is).map(|_| Records::Backup);
    }
    compare_kept(&read_only(kept)?, &backup, got, got_is).map(|age_was| Records::Kept { age_was })
}

/// Copies the upgraded store beside its upgrade, takes out what the backup's schema does not have, and checks that
/// everything else is as it was. It takes the name `staged` whole, over an earlier run's.
fn stage_kept(dir: &Path, store: &Path, backup: &Path, staged: &Path, faults: &Faults) -> Result<(), String> {
    if faults.staging_fails {
        return Err("injected".to_owned());
    }
    let partial = PathBuf::from(format!("{}.partial", staged.display()));
    let clear = || {
        for suffix in ["", "-journal"] {
            let _ = fs::remove_file(format!("{}{suffix}", partial.display()));
        }
    };
    clear();
    let made = (|| {
        write_backup(store, &partial, &Faults::default())?;
        let (upgraded, backup) = (read_unfolded(store)?, read_only(backup)?);
        let mut conn = Connection::open(&partial).map_err(|e| e.to_string())?;
        match integrity(&conn) {
            Ok(None) => {}
            Ok(Some(problem)) => return Err(format!("the copy failed its integrity check ({problem})")),
            Err(e) => return Err(format!("the copy's integrity check could not run ({e})")),
        }
        let (from, had) = (schema(&backup).map_err(|e| e.message)?, tables(&backup)?);
        step_down(&mut conn, from, &had).map_err(|e| e.to_string())?;
        compare_kept(&upgraded, &backup, &conn, "the staged copy")?;
        if ages_out(&upgraded)? {
            conn.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
                [REPORT_MAX_AGE_DAYS, &LONGEST_AGE.to_string()],
            )
            .map_err(|e| e.to_string())?;
        }
        conn.close().map_err(|(_, e)| e.to_string())?;
        File::open(&partial).and_then(|f| f.sync_all()).map_err(|e| e.to_string())?;
        fs::rename(&partial, staged).map_err(|e| e.to_string())?;
        sync_dir(dir)
    })();
    made.inspect_err(|_| clear())
}

/// Takes every table but `had`, the kept answers that are [`undone`], and the ledger rows after `from`, out of a copy.
fn step_down(conn: &mut Connection, from: u32, had: &[String]) -> rusqlite::Result<()> {
    // A dropped table's own references would otherwise be checked row by row.
    conn.pragma_update(None, "foreign_keys", false)?;
    let tx = conn.transaction()?;
    let now: Vec<String> =
        tx.prepare("SELECT name FROM sqlite_master WHERE type = 'table'")?.query_map([], |r| r.get(0))?.collect::<Result<_, _>>()?;
    for table in now.iter().filter(|t| !had.contains(t)) {
        tx.execute_batch(&format!("DROP TABLE \"{table}\""))?;
    }
    tx.execute(&format!("DELETE FROM idempotency WHERE {}", undone(from.into())), [])?;
    tx.execute("DELETE FROM schema_migrations WHERE id > ?1", [from])?;
    tx.pragma_update(None, "user_version", from)?;
    tx.commit()
}

/// Whether the store keeps any report. An older Engine removes one at the age limit, resolved or open, so any there is
/// goes sooner or later, however new it is now.
fn ages_out(upgraded: &Connection) -> Result<bool, String> {
    upgraded
        .query_row("SELECT EXISTS (SELECT 1 FROM reports WHERE expired_at IS NULL)", [], |r| r.get(0))
        .map_err(|e| e.to_string())
}

/// Copies the backup beside its upgrade and checks the copy. It takes the name `staged` whole, over an earlier run's.
fn stage_backup(dir: &Path, backup: &Path, want: &str, staged: &Path, faults: &Faults) -> Result<(), String> {
    if faults.staging_fails {
        return Err("injected".to_owned());
    }
    let partial = PathBuf::from(format!("{}.partial", staged.display()));
    let _ = fs::remove_file(&partial);
    let copied = (|| {
        fs::copy(backup, &partial).map_err(|e| e.to_string())?;
        fs::set_permissions(&partial, fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
        File::open(&partial).and_then(|f| f.sync_all()).map_err(|e| e.to_string())?;
        match sha256_file(&partial).map_err(|e| e.to_string())? {
            got if got == want => {}
            got => return Err(format!("the staged copy has SHA-256 {got}, not {want}")),
        }
        fs::rename(&partial, staged).map_err(|e| e.to_string())?;
        sync_dir(dir)
    })();
    copied.inspect_err(|_| drop(fs::remove_file(&partial)))
}

/// Where the export goes, any symbolic link resolved, and the name beside it that it is written under first.
fn export_places(export: &Path, dir: &Path) -> Result<(PathBuf, PathBuf), String> {
    let place = if export.exists() { fs::canonicalize(export).map_err(|e| e.to_string())? } else { export.to_owned() };
    let (Some(name), Some(upgrade)) = (place.file_name(), dir.file_name()) else {
        return Err(format!("{} does not name a folder", export.display()));
    };
    let partial = place.with_file_name(format!("{}.partial-{}", name.to_string_lossy(), upgrade.to_string_lossy()));
    Ok((place, partial))
}

fn is_empty(dir: &Path) -> Result<bool, String> {
    Ok(!dir.exists() || fs::read_dir(dir).map_err(|e| e.to_string())?.next().is_none())
}

/// Whether `export` is a whole export made against `backup`.
fn is_export_of(export: &Path, backup: &Path) -> bool {
    let manifest = fs::read(export.join(MANIFEST)).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok());
    manifest.is_some_and(|m| m["backup"] == backup.display().to_string()) && check_export(export).is_ok()
}

/// Removes the unfinished export an earlier run of this command left. The store it was made from has not moved.
fn clear_partial(partial: &Path) -> Result<(), String> {
    match partial.symlink_metadata() {
        Err(_) => Ok(()),
        Ok(m) if m.is_dir() => fs::remove_dir_all(partial).map_err(|e| format!("could not clear {} ({e})", partial.display())),
        Ok(_) => Err(format!("{} is in the way and is not a folder", partial.display())),
    }
}

/// Gives the checked export its name. A stopped run's export already there stays if it says the same. If the store
/// changed since, that one is kept under a new name, which is returned.
fn publish_export(partial: &Path, place: &Path, resumed: bool) -> Result<Option<PathBuf>, String> {
    let mut earlier = None;
    if resumed {
        let read = |dir: &Path| fs::read(dir.join(MANIFEST)).map_err(|e| e.to_string());
        if read(partial)? == read(place)? {
            return clear_partial(partial).map(|()| None);
        }
        let mut name = place.as_os_str().to_owned();
        name.push(format!(".earlier-{}", stamp()));
        let aside = PathBuf::from(name);
        fs::rename(place, &aside).map_err(|e| e.to_string())?;
        earlier = Some(aside);
    }
    fs::rename(partial, place).map_err(|e| e.to_string())?;
    let parent = place.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new("."));
    sync_dir(parent).map(|()| earlier)
}

/// The numbered folders in `reports`.
fn numbered(reports: &Path) -> Result<Vec<(u64, String)>, String> {
    let entries = match fs::read_dir(reports) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(format!("{} could not be read ({e})", reports.display())),
    };
    let mut out = Vec::new();
    for entry in entries {
        let name = entry.map_err(|e| format!("{} could not be read ({e})", reports.display()))?.file_name();
        let name = name.to_string_lossy();
        if name.bytes().all(|b| b.is_ascii_digit()) {
            out.extend(name.parse().ok().map(|n: u64| (n, name.into_owned())));
        }
    }
    out.sort();
    Ok(out)
}

/// The last report number a store gave out.
fn last_report(conn: &Connection) -> Result<u64, String> {
    conn.query_row(
        "SELECT max(coalesce((SELECT seq FROM sqlite_sequence WHERE name = 'reports'), 0),
                    coalesce((SELECT max(number) FROM reports), 0))",
        [],
        |row| row.get::<_, i64>(0),
    )
    .map(|last| last as u64)
    .map_err(|e| format!("the last report number could not be read ({e})"))
}

/// Report numbers in words.
pub fn list(numbers: &[u64]) -> String {
    numbers.iter().map(u64::to_string).collect::<Vec<_>>().join(", ")
}

/// The disk a real file or folder is on; `None` when there is none at `path`.
fn disk(path: &Path) -> Result<Option<u64>, String> {
    match path.symlink_metadata() {
        Ok(m) if m.file_type().is_symlink() => Err(format!(
            "{} is a symbolic link, and a rollback moves files only between real folders. Put the folder itself there, then run this again",
            path.display()
        )),
        Ok(m) => Ok(Some(m.dev())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("{} could not be read ({e})", path.display())),
    }
}

/// Refuses an upgrade's folder that is not on the home's disk: the store is replaced, and kept, by one rename and one
/// hard link between the two.
fn on_one_disk(home: &Path, dir: &Path, faults: &Faults) -> Result<(), String> {
    let here = fs::metadata(home).map_err(|e| format!("{} could not be read ({e})", home.display()))?.dev();
    for path in [&home.join(UPGRADES), dir] {
        if disk(path)? != Some(if faults.upgrade_elsewhere { !here } else { here }) {
            return Err(format!(
                "{} is on another disk than {}, so the store cannot be replaced in one step. Put both on one disk, then run this again",
                path.display(),
                home.display()
            ));
        }
    }
    Ok(())
}

/// The home's report folders above the last number the backup gave out, if each can be moved beside the upgrade by a
/// rename that replaces nothing. The runbook's manual restore picks the same ones (`docs/fleet/recovery.md`, step 5).
fn later_reports(home: &Path, dir: &Path, backup: &Path, faults: &Faults) -> Result<Vec<(u64, String)>, String> {
    let last = last_report(&read_only(backup)?)?;
    let (from, to) = (home.join(REPORTS), dir.join(REPORTS));
    let mut later = numbered(&from)?;
    later.retain(|(number, _)| *number > last);
    if later.is_empty() {
        return Ok(later);
    }
    if to.symlink_metadata().is_ok() && !dir.join(MOVING).is_file() {
        return Err(format!(
            "{} already exists and no rollback made it. The files of reports made after the upgrade go there. Move it to a folder where you will keep it, then run this again",
            to.display()
        ));
    }
    let here = disk(dir)?.map(|dev| if faults.other_disk { !dev } else { dev });
    let folders = later.iter().map(|(_, name)| from.join(name));
    for path in [from.clone()].into_iter().chain(folders) {
        if disk(&path)? != here {
            return Err(format!(
                "{} is on another disk than {}, so it cannot be moved in one step. Put both on one disk, then run this again",
                path.display(),
                dir.display()
            ));
        }
    }
    disk(&to)?;
    for (_, name) in &later {
        if to.join(name).symlink_metadata().is_ok() {
            return Err(format!("both {} and {} exist, and neither is written over", from.join(name).display(), to.join(name).display()));
        }
    }
    Ok(later)
}

/// Moves the folders [`later_reports`] names beside the upgrade, one rename each. A rerun moves the rest.
fn move_later_reports(home: &Path, dir: &Path, backup: &Path, faults: &Faults) -> Result<(), String> {
    let moved = (|| {
        let later = later_reports(home, dir, backup, faults)?;
        if later.is_empty() {
            return Ok(());
        }
        let (from, to, marker) = (home.join(REPORTS), dir.join(REPORTS), dir.join(MOVING));
        if !marker.exists() {
            let body = json!({ "reports": "The folders of reports made after this upgrade, moved here by a rollback." });
            write_file(&marker, body.to_string().as_bytes()).map_err(|e| format!("could not write {} ({e})", marker.display()))?;
            sync_dir(dir)?;
        }
        faults.stop("marked")?;
        make_dir(&to)?;
        for (_, name) in &later {
            fs::rename(from.join(name), to.join(name))
                .map_err(|e| format!("{} could not be moved to {} ({e})", from.join(name).display(), to.display()))?;
            faults.stop("one moved")?;
        }
        sync_dir(&to)?;
        sync_dir(dir)?;
        sync_dir(&from)
    })();
    moved.map_err(|e| format!("Rollback stopped while moving the files of reports made after the upgrade: {e}. Nothing was deleted, and the store was not replaced. Run it again to finish."))?;
    faults.stop("all moved")
}

/// The report folders a rollback moved beside this upgrade, in this run or one before.
fn moved_reports(dir: &Path) -> Option<LaterReports> {
    let at = dir.join(REPORTS);
    let numbers: Vec<u64> = numbered(&at).ok()?.into_iter().map(|(number, _)| number).collect();
    (dir.join(MOVING).is_file() && !numbers.is_empty()).then_some(LaterReports { at, numbers })
}

/// Gives the home's store a second name, `aside`, never over a file. Its log must be folded in already: this run's
/// own reads did that when they closed, unless another program holds the store open.
fn keep_store(home: &Path, dir: &Path, aside: &Path) -> Result<(), String> {
    for suffix in SIDE {
        let side = home.join(format!("{STORE}{suffix}"));
        if side.exists() {
            return Err(format!(
                "Rollback stopped: {} is still there, so another program may have the store open. The store was not moved. Close that program, then run it again.",
                side.display()
            ));
        }
    }
    fs::hard_link(home.join(STORE), aside)
        .map_err(|e| e.to_string())
        .and_then(|()| sync_dir(dir))
        .map_err(|e| format!("Rollback stopped: the store could not be kept at {} ({e}). It is still in place. Run it again to finish.", aside.display()))
}

/// Every row the backup does not hold, one `<table>.jsonl` per table. A table the backup lacks, and `settings`, go
/// whole. Then every row of the backup the store no longer holds, one `<table>.removed.jsonl` per table both hold
/// other than `sqlite_sequence`, SQLite's own counters rather than a record: those rows come back with the backup,
/// and the export names them. `manifest.json` records each file's rows and
/// SHA-256. Then the export is read back and checked; a failure removes what this run wrote. Returns how many rows
/// come back. When the rollback `keeps` the store's records, only the added tables go, with `settings` and the kept
/// answers that are [`undone`], and no row comes back.
fn write_export(store: &Path, backup: &Path, export: &Path, keeps: bool, faults: &Faults) -> Result<u64, String> {
    if export.exists() && fs::read_dir(export).map_err(|e| e.to_string())?.next().is_some() {
        return Err(format!("the export folder {} is not empty, and nothing is written over", export.display()));
    }
    let made_dir = !export.exists();
    let written = (|| {
        make_dir(export)?;
        let conn = read_unfolded(store)?;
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
            if keeps && same_columns && table != "settings" && table != "idempotency" {
                continue;
            }
            let sql = if keeps && table == "idempotency" {
                let from: u64 = conn.query_row("PRAGMA backup.user_version", [], |r| r.get(0)).map_err(|e| e.to_string())?;
                format!("SELECT * FROM main.idempotency WHERE {}", undone(from))
            } else if table == "settings" || !same_columns {
                format!("SELECT * FROM main.\"{table}\"")
            } else {
                format!("SELECT * FROM main.\"{table}\" EXCEPT SELECT * FROM backup.\"{table}\"")
            };
            files.insert(table.clone(), export_rows(&conn, &sql, export, &format!("{table}.jsonl"))?);
            if same_columns && !keeps && table != "sqlite_sequence" {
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

/// [`read_only`], but a log a killed Engine left stays beside the store when this closes, byte for byte. With no log
/// it closes as usual, or SQLite would leave the empty one it makes.
pub(super) fn read_unfolded(path: &Path) -> Result<Connection, String> {
    let conn = read_only(path)?;
    keep_log(&conn, path, true).map_err(|e| format!("{} did not open ({e})", path.display()))?;
    Ok(conn)
}

/// `path` with every link in the part of it that exists resolved.
fn resolved(path: &Path) -> Result<PathBuf, String> {
    let whole = std::path::absolute(path).map_err(|e| format!("{} is not a path ({e}). Nothing was changed.", path.display()))?;
    let Some((at, mut real)) = whole.ancestors().find_map(|at| Some((at, fs::canonicalize(at).ok()?))) else { return Ok(whole) };
    for part in whole.strip_prefix(at).unwrap_or(Path::new("")).components() {
        match part {
            Component::ParentDir => drop(real.pop()),
            part => real.push(part),
        }
    }
    Ok(real)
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
