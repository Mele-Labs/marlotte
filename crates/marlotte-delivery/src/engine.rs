//! Restarting the Engine after a switch changed its binary. `version` in `fleet.status` is the crate's, which a Nightly does
//! not bump, so "changed" is the bytes of the bundled `marlotte-fleetd`, compared while both bundles exist.

use std::path::Path;

use crate::stage::sha256;
use crate::UpdateError;

/// Where a bundle carries the Engine's service, beside the app's own executable, where `find_engined` looks.
pub const BUNDLED_ENGINED: &str = "Contents/MacOS/marlotte-fleetd";

/// The running Engine, as the app reaches it. The real one is the app's, over the Engine's socket; tests pass their own so
/// they never stop or start an Engine.
pub trait Engine {
    /// The running Engine's process id, from `fleet.status`. `Err` when no Engine answers or its reply names none.
    fn pid(&self) -> Result<u32, String>;
    /// Sends `SIGTERM` to `pid` and returns once that process has exited.
    fn stop(&self, pid: u32) -> Result<(), String>;
    /// Starts the Engine again after [`Engine::stop`], supervised the way the stopped one was: through launchd when launchd
    /// ran it, else the way any client does, from beside this program.
    fn start(&self) -> Result<EngineStart, String>;
}

/// How a start that did not fail ended.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EngineStart {
    /// The new Engine answers.
    Running,
    /// The new Engine is alive and has not answered yet, as when it brings its store to a newer schema. It was left to
    /// finish; the text says so.
    Starting(String),
}

/// What [`Updater::restart_engine`](crate::Updater::restart_engine) did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EngineRestart {
    /// No switch changed `marlotte-fleetd` since the last call, so the Engine was left alone.
    Unchanged,
    /// No Engine could be asked for its pid, so nothing was stopped. With none running, the next
    /// client to start the Engine starts the new one. One that runs and isn't answering is left running; the text says which.
    Unreachable(String),
    /// The old Engine was stopped and the new one started.
    Restarted,
    /// The old Engine was stopped and the new one is still starting: [`EngineStart::Starting`].
    Starting(String),
}

/// Whether switching from `old` to `new` changes the bundled `marlotte-fleetd`. A new bundle that ships none changes
/// nothing; an old one that shipped none, while the new one does, is a change.
pub(crate) fn engined_changed(old: &Path, new: &Path) -> bool {
    let engined = |app: &Path| sha256(&app.join(BUNDLED_ENGINED)).ok();
    match engined(new) {
        None => false,
        new => engined(old) != new,
    }
}

/// Asks the Engine for its pid, stops it, then starts the new one. Stops nothing when the Engine cannot be asked, and starts
/// nothing when the stop failed, as the old Engine still holds the lock.
pub(crate) fn restart(engine: &dyn Engine) -> Result<EngineRestart, UpdateError> {
    let pid = match engine.pid() {
        Ok(pid) => pid,
        Err(cause) => return Ok(EngineRestart::Unreachable(cause)),
    };
    engine.stop(pid).map_err(|cause| UpdateError::EngineRestartFailed { cause: format!("stopping Engine {pid}: {cause}") })?;
    match engine.start().map_err(|cause| UpdateError::EngineRestartFailed { cause: format!("starting the Engine: {cause}") })? {
        EngineStart::Running => Ok(EngineRestart::Restarted),
        EngineStart::Starting(message) => Ok(EngineRestart::Starting(message)),
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use super::*;

    /// A bundle in `dir` named `name`, with `engined` as its `marlotte-fleetd` when given.
    fn bundle(dir: &Path, name: &str, engined: Option<&str>) -> PathBuf {
        let app = dir.join(name).join("Marlotte.app");
        fs::create_dir_all(app.join("Contents/MacOS")).unwrap();
        fs::write(app.join("Contents/MacOS/Marlotte"), name).unwrap();
        if let Some(engined) = engined {
            fs::write(app.join(BUNDLED_ENGINED), engined).unwrap();
        }
        app
    }

    #[test]
    fn the_same_engined_bytes_are_no_change() {
        let dir = tempfile::tempdir().unwrap();
        let (old, new) = (bundle(dir.path(), "old", Some("engined 1")), bundle(dir.path(), "new", Some("engined 1")));
        assert!(!engined_changed(&old, &new));
    }

    #[test]
    fn different_engined_bytes_are_a_change() {
        let dir = tempfile::tempdir().unwrap();
        let (old, new) = (bundle(dir.path(), "old", Some("engined 1")), bundle(dir.path(), "new", Some("engined 2")));
        assert!(engined_changed(&old, &new));
    }

    #[test]
    fn a_engined_the_old_bundle_lacked_is_a_change() {
        let dir = tempfile::tempdir().unwrap();
        let (old, new) = (bundle(dir.path(), "old", None), bundle(dir.path(), "new", Some("engined 1")));
        assert!(engined_changed(&old, &new));
    }

    #[test]
    fn a_new_bundle_with_no_engined_changes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let (old, new) = (bundle(dir.path(), "old", Some("engined 1")), bundle(dir.path(), "new", None));
        assert!(!engined_changed(&old, &new));
        let neither = bundle(dir.path(), "neither", None);
        assert!(!engined_changed(&neither, &new));
    }
}
