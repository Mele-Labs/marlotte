//! Stopping and restarting the Engine from outside it, for `marlotte engine stop` and `restart`, the updater's restart
//! and `marlotte-fleetd uninstall`. Local only: they signal a process of the same user, so they are no operation, pass no
//! permission check and write no receipt.
//!
//! A restart keeps the Engine supervised the way it was. An Engine launchd started comes back through
//! `launchctl kickstart`; any other comes back the way a client starts one. Which it was is decided by pid: launchd's pid
//! for the login item against the pid `fleet.status` names. A loaded login item alone proves nothing, since a client may
//! have started the Engine that answers while launchd's own copy exited on the held lock.

use std::fs::{OpenOptions, TryLockError};
use std::io;
use std::os::unix::fs::MetadataExt;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant, SystemTime};

use marlotte_engine_api::{Call, EngineStatus, EngineStatusOp, NoInput};

use crate::start::{refused_since, still_starting};
use crate::{is_standard_home, sha256_hex, ClientError, EngineClient, Started, START_WAIT};

/// The login item's launchd label.
pub const LAUNCHD_LABEL: &str = "com.marlotte.fleet";
/// How long a stop waits for the Engine to let go of `fleet.lock` after `SIGTERM`.
pub const STOP_WAIT: Duration = Duration::from_secs(10);
const LOOK_EVERY: Duration = Duration::from_millis(20);
/// How long launchd may take to run a job it was told to start: it holds back one that ran less than 10 seconds ago.
const LAUNCHD_HOLDS: Duration = Duration::from_secs(12);

/// Runs `launchctl`. The real one is [`SystemLaunchctl`]; tests pass their own, so no test reaches launchd.
pub trait Launchctl {
    fn run(&self, args: &[&str]) -> io::Result<LaunchctlOutput>;
}

/// What a `launchctl` run printed, and whether it succeeded.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct LaunchctlOutput {
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
}

/// `/bin/launchctl`.
pub struct SystemLaunchctl;

impl Launchctl for SystemLaunchctl {
    fn run(&self, args: &[&str]) -> io::Result<LaunchctlOutput> {
        let output = Command::new("/bin/launchctl").args(args).stdin(Stdio::null()).output()?;
        Ok(LaunchctlOutput {
            success: output.status.success(),
            stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
            stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
        })
    }
}

/// `gui/<uid>`, the launchd domain of the user who owns the home folder `user_home`.
pub fn launchd_domain(user_home: &Path) -> io::Result<String> {
    Ok(format!("gui/{}", std::fs::metadata(user_home)?.uid()))
}

/// The pid launchd runs `service` (`gui/<uid>/com.marlotte.fleet`) as, from `launchctl print`. `None` when the job is
/// not loaded, is loaded but not running, or `launchctl` could not run.
pub fn launchd_pid(launchctl: &dyn Launchctl, service: &str) -> Option<u32> {
    let output = launchctl.run(&["print", service]).ok().filter(|output| output.success)?;
    output.stdout.lines().find_map(|line| line.trim().strip_prefix("pid = ")?.trim().parse().ok())
}

/// Whether launchd runs `service`, or is about to: a job that ended too soon after its last start is held back as
/// `spawn scheduled`, with no pid.
fn launchd_has_it(launchctl: &dyn Launchctl, service: &str) -> bool {
    launchctl.run(&["print", service]).is_ok_and(|output| {
        let mut lines = output.stdout.lines().map(str::trim);
        output.success && lines.any(|line| line.starts_with("pid = ") || line == "state = spawn scheduled")
    })
}

/// The launchd service of the login item, when `home` is this Mac's own Engine home: the only home the login item runs.
fn login_item(home: &Path) -> Option<String> {
    if !is_standard_home(home) {
        return None;
    }
    let user = std::env::var_os("HOME").filter(|home| !home.is_empty())?;
    launchd_domain(Path::new(&user)).ok().map(|domain| format!("{domain}/{LAUNCHD_LABEL}"))
}

/// `service`, when launchd runs it as `pid`: the Engine that answered is the login item's. A loaded job whose pid is
/// another, or none, did not start it.
fn owned_by(service: Option<String>, launchctl: &dyn Launchctl, pid: u32) -> Option<String> {
    service.filter(|service| launchd_pid(launchctl, service) == Some(pid))
}

/// An Engine this client stopped, and how it had been started.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Stopped {
    pub pid: u32,
    /// The launchd service, when launchd ran the stopped Engine: its pid was the login item's.
    pub launchd: Option<String>,
}

/// The Engine a restart brought back.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Restarted {
    /// The pid `fleet.status` names now.
    pub pid: u32,
    /// Whether launchd started it, through `launchctl kickstart`.
    pub by_launchd: bool,
    /// What does not match: the pid this restart started against the one answering, or the running binary's sha256
    /// against the one it meant to start. `None` when both match. A mismatch is reported, never retried.
    pub mismatch: Option<String>,
}

impl EngineClient {
    /// The running Engine's status, or `Ok(None)` when no Engine answers.
    pub(crate) async fn running_status(&self) -> Result<Option<EngineStatus>, ClientError> {
        if !self.is_running().await {
            return Ok(None);
        }
        let reply = self.call(Call::of::<EngineStatusOp>(&NoInput {})).await?;
        reply.into_result::<EngineStatusOp>().map(Some).map_err(|e| ClientError::Transport(format!("fleet.status: {}", e.message)))
    }

    /// Stops the Engine that answers on this home: `SIGTERM` to the pid `fleet.status` names, then waits up to `wait`
    /// for it to let go of `fleet.lock`. `Ok(None)` when no Engine answers, so nothing was stopped.
    pub async fn stop(&self, launchctl: &dyn Launchctl, wait: Duration) -> Result<Option<Stopped>, ClientError> {
        match self.running_status().await? {
            None => Ok(None),
            Some(status) => self.stop_pid(status.pid, launchctl, wait).await.map(Some),
        }
    }

    /// Stops the Engine whose pid `fleet.status` named as `pid`, as [`EngineClient::stop`] does.
    pub async fn stop_pid(&self, pid: u32, launchctl: &dyn Launchctl, wait: Duration) -> Result<Stopped, ClientError> {
        let failed = |detail: String| ClientError::Unreachable(format!("The Engine did not stop: {detail}"));
        // `kill` reads 0 as this process group and 1 as every process.
        if pid <= 1 {
            return Err(failed(format!("fleet.status named pid {pid}.")));
        }
        let launchd = owned_by(login_item(self.home()), launchctl, pid);
        // An Engine that exited since `fleet.status` is as good as stopped; the wait for the lock finds out either way.
        Command::new("/bin/kill")
            .args(["-TERM", &pid.to_string()])
            .stderr(Stdio::null())
            .status()
            .map_err(|e| failed(format!("/bin/kill did not run ({e}).")))?;
        let lock = self.home().join("fleet.lock");
        let deadline = Instant::now() + wait;
        let mut ask = Instant::now() + Duration::from_secs(1);
        while !lock_is_free(&lock).map_err(|e| failed(format!("{} could not be read ({e}).", lock.display())))? {
            let now = Instant::now();
            if now >= ask.min(deadline) {
                // The lock is another Engine's once this one's process is gone: a start came in between.
                if !alive(pid).map_err(|e| failed(format!("/bin/kill did not run ({e}).")))? {
                    break;
                }
                ask = now + Duration::from_secs(1);
            }
            if now >= deadline {
                return Err(failed(format!(
                    "Engine {pid} still held {} {} seconds after SIGTERM.",
                    lock.display(),
                    wait.as_secs()
                )));
            }
            tokio::time::sleep(LOOK_EVERY).await;
        }
        Ok(Stopped { pid, launchd })
    }

    /// Stops the Engine `pid` to start it again with [`EngineClient::restart_after`]. When launchd does not run it, a
    /// client must start it again, so if this client could not, it refuses with nothing stopped.
    pub async fn stop_to_restart(
        &self,
        pid: u32,
        launchctl: &dyn Launchctl,
        engined: Option<&Path>,
        wait: Duration,
    ) -> Result<Stopped, ClientError> {
        if owned_by(login_item(self.home()), launchctl, pid).is_none() {
            if let Some(reason) = self.start_refusal(engined) {
                return Err(ClientError::Unreachable(format!(
                    "The Engine was not stopped, because it could not be started again: {reason}"
                )));
            }
        }
        self.stop_pid(pid, launchctl, wait).await
    }

    /// Stops the Engine on this home and starts it again the way it had been started, as
    /// [`EngineClient::stop_to_restart`] and [`EngineClient::restart_after`] do; starts it when none was running.
    pub async fn restart(
        &self,
        launchctl: &dyn Launchctl,
        engined: Option<&Path>,
        wait: Duration,
    ) -> Result<(Option<Stopped>, Restarted), ClientError> {
        let stopped = match self.running_status().await? {
            None => None,
            Some(status) => Some(self.stop_to_restart(status.pid, launchctl, engined, wait).await?),
        };
        let restarted = self.restart_after(stopped.as_ref(), launchctl, engined).await?;
        Ok((stopped, restarted))
    }

    /// Brings back the Engine `stopped` was: through `launchctl kickstart` when launchd ran it, else by starting
    /// `engined` as any client does, as it also does with nothing stopped. Then checks that the Engine answering is the
    /// one started, running `engined`'s bytes.
    pub async fn restart_after(&self, stopped: Option<&Stopped>, launchctl: &dyn Launchctl, engined: Option<&Path>) -> Result<Restarted, ClientError> {
        let launchd = stopped.and_then(|stopped| stopped.launchd.as_ref());
        let started = match launchd {
            Some(service) => {
                let kickstarted_at = SystemTime::now();
                let output = launchctl
                    .run(&["kickstart", service])
                    .map_err(|e| ClientError::Unreachable(format!("The Engine did not restart: launchctl did not run ({e}).")))?;
                if !output.success {
                    return Err(ClientError::Unreachable(format!(
                        "The Engine did not restart: launchctl kickstart {service} failed. {}",
                        output.stderr.trim()
                    )));
                }
                self.wait_for_socket(kickstarted_at, launchctl, service, START_WAIT).await?;
                launchd_pid(launchctl, service)
            }
            None => match self.start_if_missing(engined).await? {
                Started::Spawned { pid } => Some(pid),
                Started::AlreadyRunning => None,
            },
        };
        let status = self
            .running_status()
            .await?
            .ok_or_else(|| ClientError::Unreachable("The Engine stopped again as soon as it started.".to_owned()))?;
        let mut mismatch = Vec::new();
        match started {
            Some(pid) if pid == status.pid => {}
            Some(pid) => mismatch.push(format!("Engine {} answers, not {pid}, the one this restart started.", status.pid)),
            None => mismatch.push(format!("Engine {} answers, which this restart did not start.", status.pid)),
        }
        if let Some(engined) = engined {
            let expected = sha256_hex(engined).ok();
            match (status.fleetd_sha256.as_deref(), expected.as_deref()) {
                (Some(running), Some(expected)) if running == expected => {}
                (Some(running), Some(expected)) => mismatch.push(format!(
                    "Engine {} runs a marlotte-fleetd with sha256 {running}, not {expected} of {}.",
                    status.pid,
                    engined.display()
                )),
                (None, _) => mismatch.push(format!("Engine {} does not say which marlotte-fleetd it runs.", status.pid)),
                (_, None) => mismatch.push(format!("{} could not be read to compare.", engined.display())),
            }
        }
        Ok(Restarted {
            pid: status.pid,
            by_launchd: launchd.is_some(),
            mismatch: (!mismatch.is_empty()).then(|| mismatch.join(" ")),
        })
    }

    /// Waits up to `wait` for launchd's Engine to answer, and stops waiting with its reason if it refuses to start or its
    /// process ends. launchd is asked for the process once a second; until it has shown one, it is given [`LAUNCHD_HOLDS`].
    /// With no process of launchd's, an Engine that holds `fleet.lock` is one something else is starting, and is waited for.
    async fn wait_for_socket(&self, since: SystemTime, launchctl: &dyn Launchctl, service: &str, wait: Duration) -> Result<(), ClientError> {
        let began = Instant::now();
        let deadline = began + wait;
        let mut ask = began + Duration::from_secs(1);
        let mut seen = false;
        while !self.is_running().await {
            if let Some(reason) = refused_since(self.home(), since) {
                return Err(ClientError::Unreachable(format!("The Engine did not restart: {reason}")));
            }
            let now = Instant::now();
            if now >= ask.min(deadline) {
                let alive = launchd_has_it(launchctl, service);
                let ended = !alive && (seen || now >= deadline.min(began + LAUNCHD_HOLDS));
                // Trying the lock can make a start lose, so it is tried only once launchd has nothing.
                if ended && lock_is_free(&self.home().join("fleet.lock")).unwrap_or(true) && !self.is_running().await {
                    let why = if seen { "its process ended before it answered" } else { "launchd did not run it" };
                    return Err(ClientError::Unreachable(format!(
                        "The Engine did not restart: {why}; {} may say why.",
                        self.home().join("fleet.log").display()
                    )));
                }
                seen |= alive;
                if now >= deadline {
                    return Err(still_starting(self.home(), wait));
                }
                ask = now + Duration::from_secs(1);
            }
            tokio::time::sleep(LOOK_EVERY).await;
        }
        Ok(())
    }
}

/// Whether the process `pid` exists.
fn alive(pid: u32) -> io::Result<bool> {
    Ok(Command::new("/bin/kill").args(["-0", &pid.to_string()]).stderr(Stdio::null()).status()?.success())
}

/// Whether no Engine holds `lock`. A missing lock is free. The probe holds it for no longer than the check; an Engine
/// that tries the lock in that instant exits 0 as if another Engine held it, and the client starting it waits out its
/// start.
pub(crate) fn lock_is_free(lock: &Path) -> io::Result<bool> {
    let file = match OpenOptions::new().write(true).open(lock) {
        Ok(file) => file,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(true),
        Err(e) => return Err(e),
    };
    match file.try_lock() {
        Ok(()) => Ok(true),
        Err(TryLockError::WouldBlock) => Ok(false),
        Err(TryLockError::Error(e)) => Err(e),
    }
}

#[cfg(test)]
mod tests {
    use std::cell::Cell;

    use super::*;

    struct Printed(String, bool);

    impl Launchctl for Printed {
        fn run(&self, _args: &[&str]) -> io::Result<LaunchctlOutput> {
            Ok(LaunchctlOutput { success: self.1, stdout: self.0.clone(), stderr: String::new() })
        }
    }

    /// launchd with the Engine's process on the first question, if it holds true, and none after.
    struct Once(Cell<bool>);

    impl Launchctl for Once {
        fn run(&self, _args: &[&str]) -> io::Result<LaunchctlOutput> {
            let stdout = if self.0.replace(false) { "\tpid = 4242\n" } else { "\tstate = not running\n" };
            Ok(LaunchctlOutput { success: true, stdout: stdout.to_owned(), stderr: String::new() })
        }
    }

    #[test]
    fn launchds_pid_is_read_from_print_and_absent_when_not_running_or_not_loaded() {
        let running = "gui/501/com.marlotte.fleet = {\n\tactive count = 1\n\tstate = running\n\tpid = 4242\n\tendpoints = {\n\t}\n}\n";
        assert_eq!(launchd_pid(&Printed(running.into(), true), "gui/501/com.marlotte.fleet"), Some(4242));
        let waiting = "gui/501/com.marlotte.fleet = {\n\tstate = not running\n\tlast exit code = 0\n}\n";
        assert_eq!(launchd_pid(&Printed(waiting.into(), true), "gui/501/com.marlotte.fleet"), None);
        assert_eq!(launchd_pid(&Printed(String::new(), false), "gui/501/com.marlotte.fleet"), None, "not loaded");
    }

    const SERVICE: &str = "gui/501/com.marlotte.fleet";

    #[test]
    fn an_engine_launchd_runs_restarts_through_launchd_and_any_other_through_a_client_start() {
        let loaded_as = |pid: &str| format!("{SERVICE} = {{\n\tstate = running\n\tpid = {pid}\n}}\n");
        let launchd_owned = Printed(loaded_as("4242"), true);
        assert_eq!(owned_by(Some(SERVICE.into()), &launchd_owned, 4242).as_deref(), Some(SERVICE), "kickstart");

        // The job is loaded, but the Engine that answers is one a client started: launchd's copy is another process.
        let client_started = Printed(loaded_as("4243"), true);
        assert_eq!(owned_by(Some(SERVICE.into()), &client_started, 4242), None, "spawn");
        let loaded_not_running = Printed("gui/501/com.marlotte.fleet = {\n\tstate = not running\n}\n".into(), true);
        assert_eq!(owned_by(Some(SERVICE.into()), &loaded_not_running, 4242), None, "spawn");
        assert_eq!(owned_by(Some(SERVICE.into()), &Printed(String::new(), false), 4242), None, "not loaded: spawn");
        assert_eq!(owned_by(None, &launchd_owned, 4242), None, "a home the login item does not run: spawn");
    }

    #[tokio::test]
    async fn an_engine_launchd_is_still_starting_is_not_called_stopped_and_one_that_ended_is() {
        let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let client = EngineClient::at(dir.path());
        let alive = Printed(format!("{SERVICE} = {{\n\tstate = running\n\tpid = 4242\n}}\n"), true);
        let error = client.wait_for_socket(SystemTime::now(), &alive, SERVICE, Duration::from_millis(1500)).await.unwrap_err();
        assert!(matches!(error, ClientError::Starting(_)), "{error:?}");
        // Shown once by launchd, then gone.
        let began = Instant::now();
        let error = client.wait_for_socket(SystemTime::now(), &Once(Cell::new(true)), SERVICE, START_WAIT).await.unwrap_err();
        assert!(began.elapsed() < LAUNCHD_HOLDS, "it does not wait for a process that has ended");
        assert!(error.to_string().contains("its process ended before it answered"), "{error}");
        let never = Once(Cell::new(false));
        let error = client.wait_for_socket(SystemTime::now(), &never, SERVICE, Duration::from_millis(500)).await.unwrap_err();
        assert!(error.is_unreachable());
        assert!(error.to_string().contains("launchd did not run it"), "{error}");
    }

    #[tokio::test]
    async fn an_engine_launchd_is_about_to_run_again_did_not_fail_to_restart() {
        let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let client = EngineClient::at(dir.path());
        // As launchd prints a job that crashed within 10 seconds of its start.
        let held_back = Printed(format!("{SERVICE} = {{\n\tactive count = 0\n\tstate = spawn scheduled\n\tlast exit code = 1\n}}\n"), true);
        let error = client.wait_for_socket(SystemTime::now(), &held_back, SERVICE, Duration::from_millis(2500)).await.unwrap_err();
        assert!(matches!(error, ClientError::Starting(_)), "{error:?}");
        assert!(!launchd_has_it(&Printed(format!("{SERVICE} = {{\n\tstate = not running\n}}\n"), true), SERVICE));
        assert!(!launchd_has_it(&Printed(String::new(), false), SERVICE), "not loaded");
    }

    #[tokio::test]
    async fn launchds_copy_that_lost_the_lock_leaves_the_engine_that_holds_it_starting() {
        let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let client = EngineClient::at(dir.path());
        let held = OpenOptions::new().create(true).truncate(false).write(true).open(dir.path().join("fleet.lock")).unwrap();
        held.try_lock().unwrap();
        let shown_once = Once(Cell::new(true));
        let error = client.wait_for_socket(SystemTime::now(), &shown_once, SERVICE, Duration::from_millis(2500)).await.unwrap_err();
        assert!(matches!(error, ClientError::Starting(_)), "{error:?}");
        // Once that one is gone too, it has ended.
        drop(held);
        let error = client.wait_for_socket(SystemTime::now(), &Once(Cell::new(true)), SERVICE, START_WAIT).await.unwrap_err();
        assert!(error.to_string().contains("its process ended before it answered"), "{error}");
    }

    #[tokio::test]
    async fn a_start_that_comes_in_during_a_stop_is_not_the_engine_that_would_not_stop() {
        let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        // The lock is another Engine's by the time the stopped one's is gone.
        let held = OpenOptions::new().create(true).truncate(false).write(true).open(dir.path().join("fleet.lock")).unwrap();
        held.try_lock().unwrap();
        let mut stand_in = Command::new("/bin/sleep").arg("30").spawn().unwrap();
        let pid = stand_in.id();
        let reaped = std::thread::spawn(move || stand_in.wait());
        let stopped = EngineClient::at(dir.path()).stop_pid(pid, &Printed(String::new(), false), STOP_WAIT).await.unwrap();
        assert_eq!(stopped, Stopped { pid, launchd: None });
        reaped.join().unwrap().unwrap();
    }

    #[tokio::test]
    async fn a_lock_that_never_frees_is_a_plain_error_not_a_second_engine() {
        let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let held = OpenOptions::new().create(true).truncate(false).write(true).open(dir.path().join("fleet.lock")).unwrap();
        held.try_lock().unwrap();
        // A stand-in for the Engine, which SIGTERM does not end.
        let mut stand_in = Command::new("/bin/sh").args(["-c", "trap '' TERM; echo; exec /bin/sleep 30"]).stdout(Stdio::piped()).spawn().unwrap();
        std::io::Read::read_exact(stand_in.stdout.as_mut().unwrap(), &mut [0]).unwrap();
        let client = EngineClient::at(dir.path());
        let error = client.stop_pid(stand_in.id(), &Printed(String::new(), false), Duration::from_millis(200)).await.unwrap_err();
        let _ = stand_in.kill();
        let _ = stand_in.wait();
        assert!(error.is_unreachable());
        assert_eq!(
            error.to_string(),
            format!(
                "The Engine did not stop: Engine {} still held {} 0 seconds after SIGTERM.",
                stand_in.id(),
                dir.path().join("fleet.lock").display()
            )
        );
        let refused = client.stop_pid(1, &Printed(String::new(), false), Duration::from_millis(200)).await.unwrap_err();
        assert_eq!(refused.to_string(), "The Engine did not stop: fleet.status named pid 1.");
    }

    #[test]
    fn a_lock_nobody_holds_is_free_and_a_held_one_is_not() {
        let dir = tempfile::tempdir().unwrap();
        let lock = dir.path().join("fleet.lock");
        assert!(lock_is_free(&lock).unwrap(), "a missing lock is free");
        let held = OpenOptions::new().create(true).truncate(false).write(true).open(&lock).unwrap();
        held.try_lock().unwrap();
        assert!(!lock_is_free(&lock).unwrap());
        drop(held);
        assert!(lock_is_free(&lock).unwrap());
    }
}
