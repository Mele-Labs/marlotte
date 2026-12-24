//! The real [`Engine`] the updater restarts: `fleet.status` over the Engine's socket, `SIGTERM` through `/bin/kill`, and a
//! start that keeps the Engine supervised the way it was. An Engine launchd ran (its pid is the login item's) comes back
//! through `launchctl kickstart`; any other is started from beside this program, as a client starts one. A loaded login
//! item alone does not mean launchd ran the Engine that answers, so it is never kickstarted on that alone.

use std::cell::RefCell;
use std::future::Future;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use marlotte_delivery::{Engine, EngineRestart, EngineStart, UpdateError, Updater};
use marlotte_engine_client::{find_engined, ClientError, EngineClient, Stopped, SystemLaunchctl};

/// How long a stop waits for the old Engine to exit. It holds `fleet.lock` until it does, and an Engine started before
/// then finds the lock held and exits.
const STOP_WAIT: Duration = Duration::from_secs(10);
const LOOK_EVERY: Duration = Duration::from_millis(20);

/// Restarts the Engine when the switch or revert that launched this build changed the bundled `marlotte-fleetd`, and
/// otherwise does nothing. The launch path calls it once `Updater::confirm_healthy` has returned, off the main thread:
/// it can wait up to 10 seconds for the old Engine to exit, then up to 30 for the new one to answer.
pub fn restart_engine_after_update(updater: &Updater) -> Result<EngineRestart, UpdateError> {
    match EngineClient::from_env() {
        Ok(client) => updater.restart_engine(&SocketEngine::at(client)),
        Err(e) => updater.restart_engine(&Unreachable(e.to_string())),
    }
}

/// The Engine in its default home, reached over its socket.
struct SocketEngine {
    client: EngineClient,
    /// The `marlotte-fleetd` a client start runs: the one beside this app.
    engined: Option<PathBuf>,
    /// The Engine [`Engine::stop`] stopped, and how it had been started, for [`Engine::start`].
    stopped: RefCell<Option<Stopped>>,
}

impl SocketEngine {
    fn at(client: EngineClient) -> Self {
        Self { client, engined: find_engined(), stopped: RefCell::new(None) }
    }
}

impl Engine for SocketEngine {
    fn pid(&self) -> Result<u32, String> {
        let status = block_on(self.client.running_status())?
            .map_err(|e| e.to_string())?
            .ok_or_else(|| format!("The Engine isn't running: nothing answers on {}.", self.client.socket_path().display()))?;
        // `kill` reads 0 as this process group.
        match status.pid {
            0 | 1 => Err(format!("fleet.status named pid {}", status.pid)),
            pid => Ok(pid),
        }
    }

    fn stop(&self, pid: u32) -> Result<(), String> {
        let started = Instant::now();
        let stopped = block_on(self.client.stop_to_restart(pid, &SystemLaunchctl, self.engined.as_deref(), STOP_WAIT))?
            .map_err(|e| e.to_string())?;
        *self.stopped.borrow_mut() = Some(stopped);
        // `fleet.lock` is free; the process may still be on its way out.
        let deadline = started + STOP_WAIT;
        while kill("-0", pid)? {
            if Instant::now() >= deadline {
                return Err(format!("it was still running {} seconds after SIGTERM", STOP_WAIT.as_secs()));
            }
            thread::sleep(LOOK_EVERY);
        }
        Ok(())
    }

    fn start(&self) -> Result<EngineStart, String> {
        let stopped = self.stopped.borrow().clone().ok_or("no Engine was stopped to start again")?;
        let restarted = match block_on(self.client.restart_after(Some(&stopped), &SystemLaunchctl, self.engined.as_deref()))? {
            Err(ClientError::Starting(message)) => return Ok(EngineStart::Starting(message)),
            restarted => restarted.map_err(|e| e.to_string())?,
        };
        match restarted.mismatch {
            None => Ok(EngineStart::Running),
            Some(mismatch) => Err(mismatch),
        }
    }
}

/// No Engine to ask, as no home could be found: [`Updater::restart_engine`] records why and stops nothing.
struct Unreachable(String);

impl Engine for Unreachable {
    fn pid(&self) -> Result<u32, String> {
        Err(self.0.clone())
    }

    fn stop(&self, _pid: u32) -> Result<(), String> {
        Err(self.0.clone())
    }

    fn start(&self) -> Result<EngineStart, String> {
        Err(self.0.clone())
    }
}

/// `/bin/kill <signal> <pid>`: whether the signal reached the process. `Err` when `kill` could not run.
fn kill(signal: &str, pid: u32) -> Result<bool, String> {
    let status = Command::new("/bin/kill").arg(signal).arg(pid.to_string()).stderr(Stdio::null()).status();
    status.map(|status| status.success()).map_err(|e| format!("/bin/kill did not run ({e})"))
}

/// Runs one Engine client call to the end on a runtime of its own.
fn block_on<F: Future>(future: F) -> Result<F::Output, String> {
    let runtime = tokio::runtime::Builder::new_current_thread().enable_io().enable_time().build();
    Ok(runtime.map_err(|e| format!("no runtime to reach the Engine ({e})"))?.block_on(future))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A `sleep` whose parent has already exited, so launchd reaps it, as it does an Engine whose starter is gone.
    fn orphan() -> u32 {
        let output = Command::new("/bin/sh").args(["-c", "sleep 30 >/dev/null 2>&1 & echo $!"]).output().unwrap();
        String::from_utf8(output.stdout).unwrap().trim().parse().unwrap()
    }

    #[test]
    fn a_stop_returns_once_the_process_has_exited() {
        let pid = orphan();
        assert!(kill("-0", pid).unwrap(), "running before the stop");
        let home = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        // Any file stands in for the `marlotte-fleetd` a restart would start; the stop runs none.
        let engine = SocketEngine { engined: Some(std::env::current_exe().unwrap()), ..SocketEngine::at(EngineClient::at(home.path())) };
        engine.stop(pid).unwrap();
        assert!(!kill("-0", pid).unwrap(), "gone once the stop returns");
    }

    #[test]
    fn an_engine_that_could_not_be_started_again_is_not_stopped() {
        let pid = orphan();
        let home = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let engine = SocketEngine { engined: None, ..SocketEngine::at(EngineClient::at(home.path())) };
        let error = engine.stop(pid).unwrap_err();
        assert!(kill("-0", pid).unwrap(), "still running after the refusal");
        let _ = kill("-KILL", pid);
        assert_eq!(
            error,
            "The Engine was not stopped, because it could not be started again: marlotte-fleetd is neither beside marlotte nor on PATH."
        );
    }

    #[test]
    fn with_no_engine_there_is_no_pid_to_stop() {
        let home = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let error = SocketEngine::at(EngineClient::at(home.path())).pid().unwrap_err();
        assert!(error.starts_with("The Engine isn't running: nothing answers on "), "{error}");
    }

    #[test]
    fn an_engine_that_never_replies_is_not_called_stopped() {
        let home = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let socket = std::os::unix::net::UnixListener::bind(home.path().join("fleet.sock")).unwrap();
        thread::spawn(move || std::iter::repeat_with(|| socket.accept()).map(std::mem::forget).for_each(drop));
        let error = SocketEngine::at(EngineClient::at(home.path())).pid().unwrap_err();
        assert!(error.starts_with("The Engine is running but isn't answering"), "{error}");
    }

    #[test]
    fn with_nothing_stopped_there_is_nothing_to_start() {
        let home = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let error = SocketEngine::at(EngineClient::at(home.path())).start().unwrap_err();
        assert_eq!(error, "no Engine was stopped to start again");
    }
}
