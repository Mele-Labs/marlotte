//! Starting `marlotte-fleetd` when no Engine answers.

use std::fs::{DirBuilder, File, OpenOptions};
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use crate::{ClientError, EngineClient, HOME_ENV};

/// The service's program name.
pub const ENGINED: &str = "marlotte-fleetd";
/// How long a start waits for the Engine's socket.
pub const START_WAIT: Duration = Duration::from_secs(5);
/// How often a start looks for the socket while it waits.
const LOOK_EVERY: Duration = Duration::from_millis(20);

/// What [`EngineClient::start_if_missing`] found or did.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Started {
    /// An Engine was already answering, or another start won the race.
    AlreadyRunning,
    /// This client started the Engine, as this process.
    Spawned { pid: u32 },
}

/// Why the Engine cannot be started when [`find_engined`] finds nothing.
pub const ENGINED_NOT_FOUND: &str = "marlotte-fleetd is neither beside marlotte nor on PATH.";

/// `marlotte-fleetd` beside the running program, else the first on `PATH`.
pub fn find_engined() -> Option<PathBuf> {
    let beside = std::env::current_exe().ok().and_then(|exe| engined_beside(&exe));
    let on_path: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|path| std::env::split_paths(&path).map(|dir| dir.join(ENGINED)).collect())
        .unwrap_or_default();
    beside.into_iter().chain(on_path).find(|candidate| is_executable(candidate))
}

/// `marlotte-fleetd` in the directory `exe` is really in. `current_exe` names a symlink as it was run, and the CLI runs
/// from `~/.local/bin/marlotte`, a link into the app bundle where the Engine's service is.
fn engined_beside(exe: &Path) -> Option<PathBuf> {
    let exe = exe.canonicalize().unwrap_or_else(|_| exe.to_path_buf());
    exe.parent().map(|dir| dir.join(ENGINED))
}

fn is_executable(path: &Path) -> bool {
    path.metadata()
        .is_ok_and(|meta| meta.is_file() && meta.permissions().mode() & 0o111 != 0)
}

impl EngineClient {
    /// Starts `engined` for this client's home unless an Engine already answers, detached in its own
    /// process group with its output appended to `fleet.log`, and waits up to [`START_WAIT`] for
    /// its socket. Two starts at once are safe: the second Engine finds the lock held and exits.
    pub async fn start_if_missing(&self, engined: Option<&Path>) -> Result<Started, ClientError> {
        if self.is_running().await {
            return Ok(Started::AlreadyRunning);
        }
        let failed = |detail: String| ClientError::Unreachable(format!("The Engine isn't running and can't start: {detail}"));
        let Some(engined) = engined else {
            return Err(failed(ENGINED_NOT_FOUND.to_owned()));
        };
        let log_path = self.home.join("fleet.log");
        let log = open_log(&self.home, &log_path)
            .map_err(|e| failed(format!("{} could not be opened ({e}).", log_path.display())))?;
        let stderr = log
            .try_clone()
            .map_err(|e| failed(format!("{} could not be opened ({e}).", log_path.display())))?;
        let mut child = Command::new(engined)
            .env(HOME_ENV, &self.home)
            .stdin(Stdio::null())
            .stdout(log)
            .stderr(stderr)
            .process_group(0)
            .spawn()
            .map_err(|e| failed(format!("{} did not run ({e}).", engined.display())))?;
        let pid = child.id();
        let (exited, exit) = std::sync::mpsc::channel();
        // Reaps Engine whenever it exits, so a long-lived client leaves no zombie behind.
        std::thread::spawn(move || {
            let _ = exited.send(child.wait());
        });

        let deadline = Instant::now() + START_WAIT;
        let mut lost_race = false;
        loop {
            if self.is_running().await {
                return Ok(if lost_race { Started::AlreadyRunning } else { Started::Spawned { pid } });
            }
            if !lost_race {
                match exit.try_recv() {
                    // Another Engine holds the lock; wait for its socket.
                    Ok(Ok(status)) if status.success() => lost_race = true,
                    Ok(Ok(status)) => {
                        return Err(failed(format!(
                            "{} exited with {status}; {} says why.",
                            engined.display(),
                            log_path.display()
                        )));
                    }
                    Ok(Err(_)) | Err(_) => {}
                }
            }
            if Instant::now() >= deadline {
                return Err(failed(format!(
                    "its socket did not appear within {} seconds; {} says why.",
                    START_WAIT.as_secs(),
                    log_path.display()
                )));
            }
            tokio::time::sleep(LOOK_EVERY).await;
        }
    }
}

/// Opens `fleet.log` for appending, making Engine's home (mode 0700) if it is missing.
fn open_log(home: &Path, log: &Path) -> std::io::Result<File> {
    DirBuilder::new().recursive(true).mode(0o700).create(home)?;
    OpenOptions::new().create(true).append(true).open(log)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn short_home() -> tempfile::TempDir {
        tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap()
    }

    #[test]
    fn engined_is_looked_for_beside_the_real_program_not_its_link() {
        let dir = tempfile::tempdir().unwrap();
        let bundle = dir.path().join("Marlotte.app/Contents/MacOS");
        std::fs::create_dir_all(&bundle).unwrap();
        std::fs::write(bundle.join("marlotte-cli"), "").unwrap();
        let link = dir.path().join("marlotte");
        std::os::unix::fs::symlink(bundle.join("marlotte-cli"), &link).unwrap();
        let beside = engined_beside(&link).unwrap();
        assert_eq!(beside, bundle.canonicalize().unwrap().join(ENGINED));
    }

    #[tokio::test]
    async fn with_no_engine_a_call_says_engine_is_not_running() {
        let dir = short_home();
        let error = EngineClient::at(dir.path().join("h")).call(marlotte_engine_api::Call::new("fleet.status", serde_json::json!({}))).await.unwrap_err();
        assert!(error.is_unreachable(), "{error}");
        assert!(error.to_string().starts_with("The Engine isn't running: nothing answers on "), "{error}");
    }

    #[tokio::test]
    async fn with_no_program_to_run_engine_could_not_be_started() {
        let dir = short_home();
        let error = EngineClient::at(dir.path().join("h")).start_if_missing(None).await.unwrap_err();
        assert!(error.is_unreachable());
        assert_eq!(
            error.to_string(),
            "The Engine isn't running and can't start: marlotte-fleetd is neither beside marlotte nor on PATH."
        );
    }

    #[tokio::test]
    async fn a_program_that_fails_is_reported_with_the_log_that_says_why() {
        let dir = short_home();
        let home = dir.path().join("h");
        let error = EngineClient::at(&home).start_if_missing(Some(Path::new("/usr/bin/false"))).await.unwrap_err();
        assert!(error.is_unreachable());
        let message = error.to_string();
        assert!(message.starts_with("The Engine isn't running and can't start: /usr/bin/false exited with"), "{message}");
        assert!(message.ends_with(&format!("{} says why.", home.join("fleet.log").display())), "{message}");
    }
}
