//! Copies of this Mac's data, taken before each switch.

use std::fs;
use std::io;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use crate::log::stamp;
use crate::store::{self, STORE};

/// A snapshot still being copied carries this suffix, so a copy cut short is never counted as one.
const PARTIAL: &str = ".partial";
/// The Engine's lock: it means only that a running Engine holds it, so a copy of it means nothing.
const ENGINE_LOCK: &str = "fleet.lock";

/// Which snapshots stay: the `newest`, and the one in `needed`, by its folder's name, however old it is.
pub(crate) struct Keep<'a> {
    pub newest: usize,
    pub needed: Option<&'a str>,
}

/// Copies everything in `data` except `leave_out`, the Engine's lock and anything that is not a folder, a regular file or
/// a link (such as the Engine's socket) into `into/<stamp>-<label>`, then removes the snapshots that
/// `keep` does not name. Returns the new snapshot's path.
///
/// The Engine may be writing meanwhile. Its store is copied through SQLite and checked, after the files beside it, so a
/// draft that is saved during the copy is in one or the other. Then come the files made since, such as what a report
/// just attached: the store names one only once it is whole. A store that does not check out fails the snapshot.
pub(crate) fn take(data: &Path, leave_out: &Path, into: &Path, label: &str, keep: Keep, now: SystemTime) -> io::Result<PathBuf> {
    private_dir(into)?;
    let name = format!("{}-{label}", stamp(now));
    let partial = into.join(format!("{name}{PARTIAL}"));
    if partial.exists() {
        fs::remove_dir_all(&partial)?;
    }
    private_dir(&partial)?;
    if data.is_dir() {
        let live = data.join(STORE);
        let skip = |path: &Path| path == leave_out || store::is_part_of(path, &live);
        copy_dir(data, &partial, &skip)?;
        if live.symlink_metadata().is_ok() {
            store::copy(&live, &partial.join(STORE))?;
            copy_dir(data, &partial, &skip)?;
        }
    }
    let done = into.join(&name);
    if done.exists() {
        fs::remove_dir_all(&done)?;
    }
    crate::step();
    fs::rename(&partial, &done)?;
    crate::step();
    sync(into)?;
    prune(into, keep)?;
    Ok(done)
}

/// The finished snapshots in `dir`, oldest first.
pub(crate) fn list(dir: &Path) -> io::Result<Vec<PathBuf>> {
    let mut snapshots = Vec::new();
    if !dir.is_dir() {
        return Ok(snapshots);
    }
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        if entry.file_type()?.is_dir() && !entry.file_name().to_string_lossy().ends_with(PARTIAL) {
            snapshots.push(entry.path());
        }
    }
    snapshots.sort();
    Ok(snapshots)
}

/// Removes the snapshots `keep` does not name, and any copy left partial.
fn prune(dir: &Path, keep: Keep) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        if entry.file_name().to_string_lossy().ends_with(PARTIAL) {
            fs::remove_dir_all(entry.path())?;
        }
    }
    let snapshots = list(dir)?;
    for old in &snapshots[..snapshots.len().saturating_sub(keep.newest)] {
        if old.file_name().and_then(|name| name.to_str()) != keep.needed || keep.needed.is_none() {
            fs::remove_dir_all(old)?;
        }
    }
    Ok(())
}

/// Copies what `from` holds into the folder `to`, with each folder's and file's permissions, except what `skip` names,
/// the Engine's lock and what `to` already has. A file removed meanwhile is left out.
pub(crate) fn copy_dir(from: &Path, to: &Path, skip: &dyn Fn(&Path) -> bool) -> io::Result<()> {
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let source = entry.path();
        if skip(&source) {
            continue;
        }
        let target = to.join(entry.file_name());
        let kind = entry.file_type()?;
        if kind.is_dir() {
            if !target.is_dir() {
                private_dir(&target)?;
            }
            if gone(copy_dir(&source, &target, skip), &source)? {
                continue;
            }
            // Last, as the Engine refuses a private folder that others can read.
            let mode = fs::metadata(&source)?.permissions();
            fs::set_permissions(&target, mode)?;
            sync(&target)?;
        } else if target.symlink_metadata().is_ok() {
            continue;
        } else if kind.is_symlink() {
            std::os::unix::fs::symlink(fs::read_link(&source)?, &target)?;
        } else if kind.is_file() && entry.file_name() != ENGINE_LOCK {
            // Only a regular file: a socket, FIFO or device holds no data, and `fs::copy` fails on a socket.
            if !gone(fs::copy(&source, &target).map(drop), &source)? {
                sync(&target)?;
            }
        }
    }
    Ok(())
}

/// Whether `source` was removed while it was copied. Any other failure is returned.
fn gone(copied: io::Result<()>, source: &Path) -> io::Result<bool> {
    match copied {
        Err(error) if error.kind() == io::ErrorKind::NotFound && source.symlink_metadata().is_err() => Ok(true),
        other => other.map(|()| false),
    }
}

/// Makes a folder only this user can open, if it is not there.
pub(crate) fn private_dir(dir: &Path) -> io::Result<()> {
    if dir.is_dir() {
        return Ok(());
    }
    fs::create_dir_all(dir)?;
    fs::set_permissions(dir, fs::Permissions::from_mode(0o700))
}

pub(crate) fn sync(path: &Path) -> io::Result<()> {
    fs::File::open(path)?.sync_all()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    const NEWEST_3: Keep = Keep { newest: 3, needed: None };

    #[test]
    fn a_snapshot_copies_the_data_but_not_the_updaters_own() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path().join("Marlotte");
        let updates = data.join("Updates");
        fs::create_dir_all(data.join("voyages")).unwrap();
        fs::create_dir_all(&updates).unwrap();
        fs::write(data.join("settings.json"), "{}").unwrap();
        fs::write(data.join("voyages/one.json"), "1").unwrap();
        std::os::unix::fs::symlink("settings.json", data.join("link")).unwrap();
        fs::write(updates.join("log.jsonl"), "").unwrap();

        let snapshot = take(&data, &updates, &updates.join("snapshots"), "build-60-abcdef0", NEWEST_3, SystemTime::now()).unwrap();
        assert_eq!(fs::read_to_string(snapshot.join("voyages/one.json")).unwrap(), "1");
        assert_eq!(fs::read_to_string(snapshot.join("settings.json")).unwrap(), "{}");
        assert_eq!(fs::read_link(snapshot.join("link")).unwrap(), Path::new("settings.json"));
        assert!(!snapshot.join("Updates").exists());
        assert!(snapshot.file_name().unwrap().to_string_lossy().ends_with("-build-60-abcdef0"));
    }

    #[test]
    fn a_file_nobody_knows_is_copied_and_one_that_cannot_be_read_fails_the_snapshot() {
        let dir = tempfile::tempdir().unwrap();
        let (data, into) = (dir.path().join("Marlotte"), dir.path().join("snapshots"));
        let odd = data.join("Fleet.crew-hosts/marlotte/new-v1/words.bin");
        fs::create_dir_all(odd.parent().unwrap()).unwrap();
        fs::write(&odd, [0u8, 255, 10]).unwrap();
        let snapshot = take(&data, &data.join("Updates"), &into, "one", NEWEST_3, SystemTime::now()).unwrap();
        assert_eq!(fs::read(snapshot.join("Fleet.crew-hosts/marlotte/new-v1/words.bin")).unwrap(), [0u8, 255, 10]);
        fs::set_permissions(&odd, fs::Permissions::from_mode(0o000)).unwrap();
        assert!(take(&data, &data.join("Updates"), &into, "two", NEWEST_3, SystemTime::now()).is_err());
        assert_eq!(list(&into).unwrap(), [snapshot], "only the whole one is there");
    }

    #[test]
    fn only_the_newest_snapshots_are_kept() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path().join("Marlotte");
        let snapshots = data.join("Updates/snapshots");
        fs::create_dir_all(&data).unwrap();
        fs::create_dir_all(snapshots.join("20261201T000000.000Z-build-1-abcdef0.partial")).unwrap();
        let start = SystemTime::now();
        for n in 0..5u64 {
            fs::write(data.join("n"), n.to_string()).unwrap();
            take(&data, &data.join("Updates"), &snapshots, &format!("build-{n}-abcdef0"), NEWEST_3, start + Duration::from_secs(n)).unwrap();
        }
        let kept = list(&snapshots).unwrap();
        let contents: Vec<String> = kept.iter().map(|path| fs::read_to_string(path.join("n")).unwrap()).collect();
        assert_eq!(contents, ["2", "3", "4"]);
        assert_eq!(fs::read_dir(&snapshots).unwrap().count(), 3, "the partial copy is cleared too");

        let needed = kept[0].file_name().unwrap().to_str().unwrap();
        let keep = Keep { newest: 1, needed: Some(needed) };
        let last = take(&data, &data.join("Updates"), &snapshots, "build-9-abcdef0", keep, start + Duration::from_secs(9)).unwrap();
        assert_eq!(list(&snapshots).unwrap(), [kept[0].clone(), last], "the one to go back to stays");
    }

    #[test]
    fn a_running_engines_socket_and_lock_are_left_out_and_its_files_copied() {
        // A short folder under /tmp: a socket path must fit in 104 bytes.
        let dir = tempfile::Builder::new().prefix("ms-").tempdir_in("/tmp").unwrap();
        let data = dir.path().join("M");
        let fleet = data.join("Fleet");
        fs::create_dir_all(&fleet).unwrap();
        let engine = store::tests::engine_writing(&fleet.join("fleet.sqlite"));
        fs::write(fleet.join("fleet.lock"), "").unwrap();
        let _bound = std::os::unix::net::UnixListener::bind(fleet.join("fleet.sock")).unwrap();
        assert!(fs::symlink_metadata(fleet.join("fleet.sock")).is_ok(), "the socket is bound");

        let snapshot = take(&data, &data.join("Updates"), &dir.path().join("s"), "dev", NEWEST_3, SystemTime::now()).unwrap();
        assert_eq!(store::tests::pages(&snapshot.join("Fleet/fleet.sqlite")), 3, "with what is only in the write-ahead log");
        assert!(!snapshot.join("Fleet/fleet.sqlite-wal").exists() && !snapshot.join("Fleet/fleet.sqlite-shm").exists());
        drop(engine);
        assert!(fs::symlink_metadata(snapshot.join("Fleet/fleet.sock")).is_err(), "no socket in the copy");
        assert!(fs::symlink_metadata(snapshot.join("Fleet/fleet.lock")).is_err(), "no lock in the copy");
    }

    #[test]
    fn a_damaged_store_fails_the_snapshot_and_leaves_none() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path().join("Marlotte");
        fs::create_dir_all(data.join("Fleet")).unwrap();
        fs::write(data.join(STORE), "not a store").unwrap();
        let into = dir.path().join("snapshots");
        assert!(take(&data, &data.join("Updates"), &into, "dev", NEWEST_3, SystemTime::now()).is_err());
        assert!(list(&into).unwrap().is_empty());
        assert_eq!(fs::read_to_string(data.join(STORE)).unwrap(), "not a store");
    }

    #[test]
    fn a_private_folder_stays_private_in_the_copy() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path().join("Marlotte");
        let private = data.join("Fleet/private");
        private_dir(&private).unwrap();
        fs::write(private.join("owner.token"), "a stand-in").unwrap();
        fs::set_permissions(private.join("owner.token"), fs::Permissions::from_mode(0o600)).unwrap();
        let snapshot = take(&data, &data.join("Updates"), &dir.path().join("snapshots"), "dev", NEWEST_3, SystemTime::now()).unwrap();
        let mode = |path: &str| fs::metadata(snapshot.join(path)).unwrap().permissions().mode() & 0o777;
        assert_eq!((mode(""), mode("Fleet/private"), mode("Fleet/private/owner.token")), (0o700, 0o700, 0o600));
    }

    #[test]
    fn a_mac_with_no_data_yet_gets_an_empty_snapshot() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path().join("Marlotte");
        let snapshot = take(&data, &data.join("Updates"), &dir.path().join("snapshots"), "dev", NEWEST_3, SystemTime::now()).unwrap();
        assert_eq!(fs::read_dir(snapshot).unwrap().count(), 0);
    }
}
