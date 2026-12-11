//! Restarting Fleet after a switch changed its binary. `version` in `fleet.status` is the crate's, which a Nightly does
//! not bump, so "changed" is the bytes of the bundled `marlotte-fleetd`, compared while both bundles exist.

use std::path::Path;

use crate::stage::sha256;
use crate::UpdateError;

/// Where a bundle carries Fleet's service, beside the app's own executable, where `find_fleetd` looks.
pub const BUNDLED_FLEETD: &str = "Contents/MacOS/marlotte-fleetd";

/// The running Fleet, as the app reaches it. The real one is the app's, over Fleet's socket; tests pass their own so
/// they never stop or start a Fleet.
pub trait Fleet {
    /// The running Fleet's process id, from `fleet.status`. `Err` when no Fleet answers or its reply names none.
    fn pid(&self) -> Result<u32, String>;
    /// Sends `SIGTERM` to `pid` and returns once that process has exited.
    fn stop(&self, pid: u32) -> Result<(), String>;
    /// Starts Fleet the way any client does, from beside this program.
    fn start(&self) -> Result<(), String>;
}

/// What [`Updater::restart_fleet`](crate::Updater::restart_fleet) did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FleetRestart {
    /// No switch changed `marlotte-fleetd` since the last call, so Fleet was left alone.
    Unchanged,
    /// No Fleet could be asked for its pid, so nothing was stopped. The next client to start Fleet starts the new one.
    Unreachable(String),
    /// The old Fleet was stopped and the new one started.
    Restarted,
}

/// Whether switching from `old` to `new` changes the bundled `marlotte-fleetd`. A new bundle that ships none changes
/// nothing; an old one that shipped none, while the new one does, is a change.
pub(crate) fn fleetd_changed(old: &Path, new: &Path) -> bool {
    let fleetd = |app: &Path| sha256(&app.join(BUNDLED_FLEETD)).ok();
    match fleetd(new) {
        None => false,
        new => fleetd(old) != new,
    }
}

/// Asks Fleet for its pid, stops it, then starts the new one. Stops nothing when Fleet cannot be asked, and starts
/// nothing when the stop failed, as the old Fleet still holds the lock.
pub(crate) fn restart(fleet: &dyn Fleet) -> Result<FleetRestart, UpdateError> {
    let pid = match fleet.pid() {
        Ok(pid) => pid,
        Err(cause) => return Ok(FleetRestart::Unreachable(cause)),
    };
    fleet.stop(pid).map_err(|cause| UpdateError::FleetRestartFailed { cause: format!("stopping Fleet {pid}: {cause}") })?;
    fleet.start().map_err(|cause| UpdateError::FleetRestartFailed { cause: format!("starting Fleet: {cause}") })?;
    Ok(FleetRestart::Restarted)
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use super::*;

    /// A bundle in `dir` named `name`, with `fleetd` as its `marlotte-fleetd` when given.
    fn bundle(dir: &Path, name: &str, fleetd: Option<&str>) -> PathBuf {
        let app = dir.join(name).join("Marlotte.app");
        fs::create_dir_all(app.join("Contents/MacOS")).unwrap();
        fs::write(app.join("Contents/MacOS/Marlotte"), name).unwrap();
        if let Some(fleetd) = fleetd {
            fs::write(app.join(BUNDLED_FLEETD), fleetd).unwrap();
        }
        app
    }

    #[test]
    fn the_same_fleetd_bytes_are_no_change() {
        let dir = tempfile::tempdir().unwrap();
        let (old, new) = (bundle(dir.path(), "old", Some("fleetd 1")), bundle(dir.path(), "new", Some("fleetd 1")));
        assert!(!fleetd_changed(&old, &new));
    }

    #[test]
    fn different_fleetd_bytes_are_a_change() {
        let dir = tempfile::tempdir().unwrap();
        let (old, new) = (bundle(dir.path(), "old", Some("fleetd 1")), bundle(dir.path(), "new", Some("fleetd 2")));
        assert!(fleetd_changed(&old, &new));
    }

    #[test]
    fn a_fleetd_the_old_bundle_lacked_is_a_change() {
        let dir = tempfile::tempdir().unwrap();
        let (old, new) = (bundle(dir.path(), "old", None), bundle(dir.path(), "new", Some("fleetd 1")));
        assert!(fleetd_changed(&old, &new));
    }

    #[test]
    fn a_new_bundle_with_no_fleetd_changes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let (old, new) = (bundle(dir.path(), "old", Some("fleetd 1")), bundle(dir.path(), "new", None));
        assert!(!fleetd_changed(&old, &new));
        let neither = bundle(dir.path(), "neither", None);
        assert!(!fleetd_changed(&neither, &new));
    }
}
