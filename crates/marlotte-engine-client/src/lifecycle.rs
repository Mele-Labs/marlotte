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

/// What launchd says of a job's processes, from `launchctl print`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
struct Job {
    pid: Option<u32>,
    /// launchd holds back a start: `spawn scheduled`.
    scheduled: bool,
    /// Its last process ended well, or it has had none. launchd also schedules a job again after a crash.
    ended_well: bool,
    /// How many times launchd has run it.
    runs: u64,
}

/// `None` when the job is not loaded, or `launchctl` could not run.
fn launchd_job(launchctl: &dyn Launchctl, service: &str) -> Option<Job> {
    let output = launchctl.run(&["print", service]).ok().filter(|output| output.success)?;
    // The job's own lines are one tab in; what is nested in it is deeper and may use the same names.
    let field = |name: &str| {
        output.stdout.lines().find_map(|line| line.strip_prefix('\t')?.strip_prefix(name)?.strip_prefix(" = ")).map(str::trim)
    };
    Some(Job {
        pid: field("pid").and_then(|pid| pid.parse().ok()),
        scheduled: field("state") == Some("spawn scheduled"),
        ended_well: matches!(field("last exit code"), Some("0" | "(never exited)")),
        runs: field("runs").and_then(|runs| runs.parse().ok()).unwrap_or(0),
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
    /// The running Engine's status, or `Ok(None)` when there is none. One that accepts connections and gives no status
    /// is [`ClientError::NotAnswering`], and one that doesn't accept any and holds `fleet.lock` is
    /// [`ClientError::Starting`]: with no pid for either, nothing is stopped or started.
    pub async fn running_status(&self) -> Result<Option<EngineStatus>, ClientError> {
        if !self.is_running().await {
            let free = lock_is_free(&self.home().join("fleet.lock")).unwrap_or(true);
            // It may have come up since.
            if !self.is_running().await {
                return if free { Ok(None) } else { Err(self.not_ready()) };
            }
        }
        let reply = self.call(Call::of::<EngineStatusOp>(&NoInput {})).await?;
        reply.into_result::<EngineStatusOp>().map(Some).map_err(|e| ClientError::Transport(format!("fleet.status: {}", e.message)))
    }

    /// An Engine holds `fleet.lock` and accepts no connection: it is starting, or on its way out.
    fn not_ready(&self) -> ClientError {
        ClientError::Starting(format!(
            "The Engine isn't ready: it is still starting, or stopping. It was left as it is. Try again in a moment. {} says what it is doing.",
            self.home().join("fleet.log").display()
        ))
    }

    /// Stops the Engine on this home: `SIGTERM` to the pid `fleet.status` names, then waits up to `wait` for it to let
    /// go of `fleet.lock`. One that is starting or stopping is first given `wait` to answer or to go. `Ok(None)` when
    /// there is no Engine, so nothing was stopped.
    pub async fn stop(&self, launchctl: &dyn Launchctl, wait: Duration) -> Result<Option<Stopped>, ClientError> {
        let deadline = Instant::now() + wait;
        loop {
            match self.running_status().await {
                Ok(None) => return Ok(None),
                Ok(Some(status)) => return self.stop_pid(status.pid, launchctl, wait).await.map(Some),
                // Looking at the lock takes it for an instant, so that is done only now and then.
                Err(ClientError::Starting(_)) if Instant::now() < deadline => tokio::time::sleep(LOOK_EVERY * 25).await,
                Err(e) => return Err(e),
            }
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
                let ran = launchd_job(launchctl, service).map(|job| job.runs);
                let output = launchctl
                    .run(&["kickstart", service])
                    .map_err(|e| ClientError::Unreachable(format!("The Engine did not restart: launchctl did not run ({e}).")))?;
                if !output.success {
                    return Err(ClientError::Unreachable(format!(
                        "The Engine did not restart: launchctl kickstart {service} failed. {}",
                        output.stderr.trim()
                    )));
                }
                self.wait_for_socket(kickstarted_at, launchctl, service, ran, START_WAIT).await?;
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
    /// process ends. launchd is asked for the process once a second; until it has shown one, or counted more runs than the
    /// `ran` before the restart, it is given [`LAUNCHD_HOLDS`]. A process that ended is not waited for again, though launchd
    /// may run the job once more: one that crashes each time would never be said to have failed.
    /// With no process of launchd's, an Engine that holds `fleet.lock` is one something else is starting, and is waited for.
    async fn wait_for_socket(&self, since: SystemTime, launchctl: &dyn Launchctl, service: &str, ran: Option<u64>, wait: Duration) -> Result<(), ClientError> {
        let began = Instant::now();
        let deadline = began + wait;
        let mut ask = began + Duration::from_secs(1);
        let (mut first, mut runs, mut seen) = (None, 0, false);
        while !self.is_running().await {
            if let Some(reason) = refused_since(self.home(), since) {
                return Err(ClientError::Unreachable(format!("The Engine did not restart: {reason}")));
            }
            let now = Instant::now();
            if now >= ask.min(deadline) {
                let job = launchd_job(launchctl, service).unwrap_or_default();
                runs = runs.max(ran.map_or(0, |ran| job.runs.saturating_sub(ran)));
                // Another process than the first is there only because that one ended.
                let another = job.pid.is_some() && first.is_some() && first != job.pid;
                let alive = job.pid.is_some() && !another && runs < 2;
                first = first.or(job.pid);
                seen |= first.is_some() || runs > 0;
                let pending = !seen && job.scheduled && job.ended_well;
                let ended = !alive && !pending && (seen || now >= deadline.min(began + LAUNCHD_HOLDS));
                // Launchd may be running the job again by now. Looking at the lock takes it for an instant, which an
                // Engine that is starting waits out.
                if ended && lock_is_free(&self.home().join("fleet.lock")).unwrap_or(true) && !self.is_running().await {
                    let why = match runs {
                        2.. => format!("it ran and stopped {runs} times without answering"),
                        _ if another => "it ran and stopped more than once without answering".to_owned(),
                        _ if seen => "it ran and stopped before it answered".to_owned(),
                        _ => "launchd did not run it".to_owned(),
                    };
                    let again = if job.scheduled || job.pid.is_some() { ", and launchd is trying it again" } else { "" };
                    return Err(ClientError::Unreachable(format!(
                        "The Engine did not restart: {why}{again}. {} may say why.",
                        self.home().join("fleet.log").display()
                    )));
                }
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

/// Whether no Engine holds `lock`. A missing lock is free. The probe holds it for no longer than the check, and an
/// Engine that is starting tries for the lock again for longer than that.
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
        let error = client.wait_for_socket(SystemTime::now(), &alive, SERVICE, None, Duration::from_millis(1500)).await.unwrap_err();
        assert!(matches!(error, ClientError::Starting(_)), "{error:?}");
        // Shown once by launchd, then gone.
        let began = Instant::now();
        let error = client.wait_for_socket(SystemTime::now(), &Once(Cell::new(true)), SERVICE, None, START_WAIT).await.unwrap_err();
        assert!(began.elapsed() < LAUNCHD_HOLDS, "it does not wait for a process that has ended");
        assert!(error.to_string().contains("it ran and stopped before it answered"), "{error}");
        let never = Once(Cell::new(false));
        let error = client.wait_for_socket(SystemTime::now(), &never, SERVICE, None, Duration::from_millis(500)).await.unwrap_err();
        assert!(error.is_unreachable());
        assert!(error.to_string().contains("launchd did not run it"), "{error}");
    }

    #[tokio::test]
    async fn an_engine_launchd_is_about_to_run_again_did_not_fail_to_restart() {
        let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let client = EngineClient::at(dir.path());
        // As launchd prints a job that was stopped within 10 seconds of its start and told to start again.
        let held_back = Printed(scheduled(0, 4), true);
        let error = client.wait_for_socket(SystemTime::now(), &held_back, SERVICE, Some(4), Duration::from_millis(2500)).await.unwrap_err();
        assert!(matches!(error, ClientError::Starting(_)), "{error:?}");
        assert_eq!(launchd_job(&Printed(String::new(), false), SERVICE), None, "not loaded");
    }

    fn scheduled(exit: u8, runs: u64) -> String {
        format!("{SERVICE} = {{\n\tactive count = 0\n\tstate = spawn scheduled\n\truns = {runs}\n\tlast exit code = {exit}\n\tspawn type = {{\n\t\tstate = active\n\t}}\n}}\n")
    }

    /// launchd with a job that crashes each time: each question finds the next of these.
    struct Crashing(Cell<usize>, Vec<String>);

    impl Launchctl for Crashing {
        fn run(&self, _args: &[&str]) -> io::Result<LaunchctlOutput> {
            let at = self.0.replace(self.0.get() + 1).min(self.1.len() - 1);
            Ok(LaunchctlOutput { success: true, stdout: self.1[at].clone(), stderr: String::new() })
        }
    }

    #[tokio::test]
    async fn an_engine_that_crashes_each_time_launchd_runs_it_failed_to_restart() {
        let running = |pid: u32, runs: u64| format!("{SERVICE} = {{\n\tstate = running\n\truns = {runs}\n\tpid = {pid}\n\tlast exit code = 1\n}}\n");
        for (seen, why) in [
            // Shown running, then held back between two crashes.
            (vec![running(4242, 5), scheduled(1, 5)], "it ran and stopped before it answered, and launchd is trying it again."),
            // Never shown running: launchd counted the run.
            (vec![scheduled(1, 5)], "it ran and stopped before it answered, and launchd is trying it again."),
            (vec![scheduled(1, 7)], "it ran and stopped 3 times without answering, and launchd is trying it again."),
            // A launchd that doesn't count, running another process each time.
            (vec![running(4242, 0), running(4243, 0)], "it ran and stopped more than once without answering, and launchd is trying it again."),
            // The last one ended well, as one that refuses to run does.
            (vec![scheduled(0, 5)], "it ran and stopped before it answered, and launchd is trying it again."),
        ] {
            let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
            let client = EngineClient::at(dir.path());
            let began = Instant::now();
            let error = client.wait_for_socket(SystemTime::now(), &Crashing(Cell::new(0), seen), SERVICE, Some(4), START_WAIT).await.unwrap_err();
            assert!(error.is_unreachable(), "{error:?}");
            assert!(error.to_string().contains(why), "{error}");
            assert!(began.elapsed() < LAUNCHD_HOLDS);
        }
    }

    #[tokio::test]
    async fn an_engine_that_holds_the_lock_and_does_not_answer_yet_is_not_called_stopped() {
        let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let client = EngineClient::at(dir.path());
        assert_eq!(client.running_status().await, Ok(None), "no Engine");
        let held = OpenOptions::new().create(true).truncate(false).write(true).open(dir.path().join("fleet.lock")).unwrap();
        held.try_lock().unwrap();
        let launchctl = Printed(String::new(), false);
        let wait = Duration::from_millis(100);
        for error in [
            client.running_status().await.unwrap_err(),
            client.stop(&launchctl, wait).await.unwrap_err(),
            client.restart(&launchctl, None, wait).await.unwrap_err(),
        ] {
            assert!(matches!(error, ClientError::Starting(_)), "{error:?}");
            assert!(error.to_string().starts_with("The Engine isn't ready: it is still starting, or stopping."), "{error}");
        }
        // One on its way out is waited for.
        let gone = tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(300)).await;
            drop(held);
        });
        assert_eq!(client.stop(&launchctl, STOP_WAIT).await, Ok(None));
        gone.await.unwrap();
    }

    #[tokio::test]
    async fn launchds_copy_that_lost_the_lock_leaves_the_engine_that_holds_it_starting() {
        let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        let client = EngineClient::at(dir.path());
        let held = OpenOptions::new().create(true).truncate(false).write(true).open(dir.path().join("fleet.lock")).unwrap();
        held.try_lock().unwrap();
        let shown_once = Once(Cell::new(true));
        let error = client.wait_for_socket(SystemTime::now(), &shown_once, SERVICE, None, Duration::from_millis(2500)).await.unwrap_err();
        assert!(matches!(error, ClientError::Starting(_)), "{error:?}");
        // Once that one is gone too, it has ended.
        drop(held);
        let error = client.wait_for_socket(SystemTime::now(), &Once(Cell::new(true)), SERVICE, None, START_WAIT).await.unwrap_err();
        assert!(error.to_string().contains("it ran and stopped before it answered"), "{error}");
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

    /// An Engine that accepts every connection and never replies.
    fn silent(home: &Path) {
        let socket = std::os::unix::net::UnixListener::bind(home.join("fleet.sock")).unwrap();
        std::thread::spawn(move || std::iter::repeat_with(|| socket.accept()).map(std::mem::forget).for_each(drop));
    }

    // The clock is paused, so the 10 seconds pass at once.
    #[tokio::test(start_paused = true)]
    async fn an_engine_that_accepts_and_never_replies_is_said_to_be_running_and_is_left_alone() {
        let dir = tempfile::Builder::new().prefix("mf-").tempdir_in("/tmp").unwrap();
        silent(dir.path());
        let client = EngineClient::at(dir.path());
        // A second Engine would leave this behind.
        let engined = dir.path().join("engined");
        std::fs::write(&engined, "#!/bin/sh\n: > \"$MARLOTTE_FLEET_HOME/ran\"\n").unwrap();
        std::fs::set_permissions(&engined, std::os::unix::fs::PermissionsExt::from_mode(0o700)).unwrap();
        let launchctl = Printed(String::new(), false);
        let began = tokio::time::Instant::now();
        let stop = client.stop(&launchctl, STOP_WAIT).await.unwrap_err();
        assert_eq!(began.elapsed().as_secs(), 10);
        let restart = client.restart(&launchctl, Some(&engined), STOP_WAIT).await.unwrap_err();
        let read = client.call(Call::new("reports.list", serde_json::json!({}))).await.unwrap_err();
        let stream = client.events(None).await.err().unwrap();
        for error in [stop, restart, read, stream] {
            assert!(matches!(error, ClientError::NotAnswering(_)), "{error:?}");
            assert!(error.to_string().starts_with("The Engine is running but isn't answering"), "{error}");
        }
        // What may have been changed is not said to have failed, nor what this client can't tell from that.
        for op in ["reports.create", "threads.mark_read", "an.operation_of_another_build"] {
            let error = client.call(Call::new(op, serde_json::json!({}))).await.unwrap_err();
            assert!(matches!(error, ClientError::OutcomeUnknown(_)), "{error:?}");
            assert!(error.to_string().contains("whether it was done isn't known"), "{error}");
        }
        // No header can carry this caller, so nothing is sent.
        let unsent = client.clone().with_caller("agent:a\nb").call(Call::new("reports.create", serde_json::json!({}))).await.unwrap_err();
        assert!(matches!(unsent, ClientError::Transport(_)), "{unsent:?}");
        assert_eq!(client.start_if_missing(Some(&engined)).await.unwrap(), Started::AlreadyRunning);
        assert!(!dir.path().join("ran").exists());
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
