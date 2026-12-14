//! The real [`Engine`] the updater restarts: `fleet.status` over the Engine's socket, `SIGTERM` through `/bin/kill`, and a
//! start the way any client starts the Engine, from beside this program. Never `launchctl kickstart`, which would miss an
//! The Engine a client started.

use std::future::Future;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use marlotte_delivery::{Engine, EngineRestart, UpdateError, Updater};
use marlotte_engine_api::{Call, EngineStatusOp, NoInput};
use marlotte_engine_client::{find_engined, EngineClient};

/// How long a stop waits for the old Engine to exit. It holds `fleet.lock` until it does, and an Engine started before
/// then finds the lock held and exits.
const STOP_WAIT: Duration = Duration::from_secs(10);
const LOOK_EVERY: Duration = Duration::from_millis(20);

/// Restarts the Engine when the switch or revert that launched this build changed the bundled `marlotte-fleetd`, and
/// otherwise does nothing. The launch path calls it once `Updater::confirm_healthy` has returned, off the main thread:
/// it can wait up to 15 seconds, for the old Engine to exit and the new one's socket to appear.
pub fn restart_engine_after_update(updater: &Updater) -> Result<EngineRestart, UpdateError> {
    updater.restart_engine(&SocketEngine)
}

/// The Engine in its default home, reached over its socket.
struct SocketEngine;

impl Engine for SocketEngine {
    fn pid(&self) -> Result<u32, String> {
        let client = EngineClient::from_env().map_err(|e| e.to_string())?;
        let reply = block_on(client.call(Call::of::<EngineStatusOp>(&NoInput {})))?.map_err(|e| e.to_string())?;
        let status = reply.into_result::<EngineStatusOp>().map_err(|e| format!("fleet.status: {e}"))?;
        // `kill` reads 0 as this process group.
        match status.pid {
            0 | 1 => Err(format!("fleet.status named pid {}", status.pid)),
            pid => Ok(pid),
        }
    }

    fn stop(&self, pid: u32) -> Result<(), String> {
        // An Engine that exited since `fleet.status` is as good as stopped; the wait finds out either way.
        kill("-TERM", pid)?;
        let deadline = Instant::now() + STOP_WAIT;
        while kill("-0", pid)? {
            if Instant::now() >= deadline {
                return Err(format!("it was still running {} seconds after SIGTERM", STOP_WAIT.as_secs()));
            }
            thread::sleep(LOOK_EVERY);
        }
        Ok(())
    }

    fn start(&self) -> Result<(), String> {
        let client = EngineClient::from_env().map_err(|e| e.to_string())?;
        block_on(client.start_if_missing(find_engined().as_deref()))?.map(drop).map_err(|e| e.to_string())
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
        SocketEngine.stop(pid).unwrap();
        assert!(!kill("-0", pid).unwrap(), "gone once the stop returns");
    }

    #[test]
    fn with_no_engine_there_is_no_pid_to_stop() {
        let home = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let saved = std::env::var_os(marlotte_engine_client::HOME_ENV);
        std::env::set_var(marlotte_engine_client::HOME_ENV, home.path());
        let pid = SocketEngine.pid();
        match saved {
            Some(saved) => std::env::set_var(marlotte_engine_client::HOME_ENV, saved),
            None => std::env::remove_var(marlotte_engine_client::HOME_ENV),
        }
        let error = pid.unwrap_err();
        assert!(error.starts_with("The Engine isn't running: nothing answers on "), "{error}");
    }
}
