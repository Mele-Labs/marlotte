//! Copies of this Mac's data, taken before each switch.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use crate::log::stamp;

/// A snapshot still being copied carries this suffix, so a copy cut short is never counted as one.
const PARTIAL: &str = ".partial";
/// The Engine's lock: it means only that a running Engine holds it, so a copy of it means nothing.
const ENGINE_LOCK: &str = "fleet.lock";

/// Copies everything in `data` except `leave_out`, the Engine's lock and anything that is not a folder, a regular file or
/// a link (such as the Engine's socket) into `into/<stamp>-<label>`, then keeps only the newest `keep`
/// snapshots. Returns the new snapshot's path.
pub(crate) fn take(data: &Path, leave_out: &Path, into: &Path, label: &str, keep: usize, now: SystemTime) -> io::Result<PathBuf> {
    fs::create_dir_all(into)?;
    let name = format!("{}-{label}", stamp(now));
    let partial = into.join(format!("{name}{PARTIAL}"));
    if partial.exists() {
        fs::remove_dir_all(&partial)?;
    }
    fs::create_dir_all(&partial)?;
    if data.is_dir() {
        copy_dir(data, &partial, leave_out)?;
    }
    let done = into.join(&name);
    if done.exists() {
        fs::remove_dir_all(&done)?;
    }
    fs::rename(&partial, &done)?;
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

/// Removes all but the newest `keep` snapshots, and any copy left partial.
fn prune(dir: &Path, keep: usize) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        if entry.file_name().to_string_lossy().ends_with(PARTIAL) {
            fs::remove_dir_all(entry.path())?;
        }
    }
    let snapshots = list(dir)?;
    for old in &snapshots[..snapshots.len().saturating_sub(keep)] {
        fs::remove_dir_all(old)?;
    }
    Ok(())
}

fn copy_dir(from: &Path, to: &Path, leave_out: &Path) -> io::Result<()> {
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let source = entry.path();
        if source == leave_out {
            continue;
        }
        let target = to.join(entry.file_name());
        let kind = entry.file_type()?;
        if kind.is_dir() {
            fs::create_dir(&target)?;
            copy_dir(&source, &target, leave_out)?;
        } else if kind.is_symlink() {
            std::os::unix::fs::symlink(fs::read_link(&source)?, &target)?;
        } else if kind.is_file() && entry.file_name() != ENGINE_LOCK {
            // Only a regular file: a socket, FIFO or device holds no data, and `fs::copy` fails on a socket.
            fs::copy(&source, &target)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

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

        let snapshot = take(&data, &updates, &updates.join("snapshots"), "build-60-abcdef0", 3, SystemTime::now()).unwrap();
        assert_eq!(fs::read_to_string(snapshot.join("voyages/one.json")).unwrap(), "1");
        assert_eq!(fs::read_to_string(snapshot.join("settings.json")).unwrap(), "{}");
        assert_eq!(fs::read_link(snapshot.join("link")).unwrap(), Path::new("settings.json"));
        assert!(!snapshot.join("Updates").exists());
        assert!(snapshot.file_name().unwrap().to_string_lossy().ends_with("-build-60-abcdef0"));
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
            take(&data, &data.join("Updates"), &snapshots, &format!("build-{n}-abcdef0"), 3, start + Duration::from_secs(n)).unwrap();
        }
        let kept = list(&snapshots).unwrap();
        let contents: Vec<String> = kept.iter().map(|path| fs::read_to_string(path.join("n")).unwrap()).collect();
        assert_eq!(contents, ["2", "3", "4"]);
        assert_eq!(fs::read_dir(&snapshots).unwrap().count(), 3, "the partial copy is cleared too");
    }

    #[test]
    fn a_running_engines_socket_and_lock_are_left_out_and_its_files_copied() {
        // A short folder under /tmp: a socket path must fit in 104 bytes.
        let dir = tempfile::Builder::new().prefix("ms-").tempdir_in("/tmp").unwrap();
        let data = dir.path().join("M");
        let fleet = data.join("Fleet");
        fs::create_dir_all(&fleet).unwrap();
        fs::write(fleet.join("fleet.sqlite"), "store").unwrap();
        fs::write(fleet.join("fleet.lock"), "").unwrap();
        let _bound = std::os::unix::net::UnixListener::bind(fleet.join("fleet.sock")).unwrap();
        assert!(fs::symlink_metadata(fleet.join("fleet.sock")).is_ok(), "the socket is bound");

        let snapshot = take(&data, &data.join("Updates"), &dir.path().join("s"), "dev", 5, SystemTime::now()).unwrap();
        assert_eq!(fs::read_to_string(snapshot.join("Fleet/fleet.sqlite")).unwrap(), "store");
        assert!(fs::symlink_metadata(snapshot.join("Fleet/fleet.sock")).is_err(), "no socket in the copy");
        assert!(fs::symlink_metadata(snapshot.join("Fleet/fleet.lock")).is_err(), "no lock in the copy");
    }

    #[test]
    fn a_mac_with_no_data_yet_gets_an_empty_snapshot() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path().join("Marlotte");
        let snapshot = take(&data, &data.join("Updates"), &dir.path().join("snapshots"), "dev", 5, SystemTime::now()).unwrap();
        assert_eq!(fs::read_dir(snapshot).unwrap().count(), 0);
    }
}
