//! Starting `marlotte-fleetd` when no Engine answers.

use std::fs::{DirBuilder, File, OpenOptions};
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant, SystemTime};

use crate::lifecycle::lock_is_free;
use crate::{installed_app, is_standard_home, ClientError, EngineClient, HOME_ENV, REFUSED_FILE, SOCKET_PATH_MAX};

/// The service's program name.
pub const ENGINED: &str = "marlotte-fleetd";
/// How long a start waits for the Engine to answer. It waits less when the Engine's process ends first.
pub const START_WAIT: Duration = Duration::from_secs(30);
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
    /// process group with its output appended to `fleet.log`, and waits until it answers or its process
    /// ends, up to [`START_WAIT`]. One still alive then is left alone, and the error is
    /// [`ClientError::Starting`]. Two starts at once are safe: the second Engine finds the lock held and exits. When the
    /// one that held it was only on its way out, `engined` is started once more.
    ///
    /// Starts nothing, and says why, when the socket path is too long for macOS, or when the home is this Mac's own
    /// ([`crate::standard_home`]) and `engined` is not inside an installed `Marlotte.app`: a binary `cargo build` made
    /// runs only on a disposable home.
    pub async fn start_if_missing(&self, engined: Option<&Path>) -> Result<Started, ClientError> {
        self.start_within(engined, START_WAIT).await
    }

    async fn start_within(&self, engined: Option<&Path>, wait: Duration) -> Result<Started, ClientError> {
        let failed = |detail: String| ClientError::Unreachable(format!("The Engine isn't running and can't start: {detail}"));
        if let Some(too_long) = self.socket_too_long() {
            return Err(failed(too_long));
        }
        if let Some(reason) = self.linked_home() {
            return Err(failed(reason));
        }
        if self.is_running().await {
            return Ok(Started::AlreadyRunning);
        }
        if let Some(refusal) = self.start_refusal(engined) {
            return Err(failed(refusal));
        }
        let Some(engined) = engined else {
            return Err(failed(ENGINED_NOT_FOUND.to_owned()));
        };
        let log_path = self.home.join("fleet.log");
        let log = open_log(&self.home, &log_path)
            .map_err(|e| failed(format!("{} could not be opened ({e}).", log_path.display())))?;
        let stderr = log
            .try_clone()
            .map_err(|e| failed(format!("{} could not be opened ({e}).", log_path.display())))?;
        let mut command = Command::new(engined);
        command.env(HOME_ENV, &self.home).stdin(Stdio::null()).stdout(log).stderr(stderr).process_group(0);
        let mut spawn = || {
            let mut child = command.spawn().map_err(|e| failed(format!("{} did not run ({e}).", engined.display())))?;
            let pid = child.id();
            let (exited, exit) = std::sync::mpsc::channel();
            // Reaps Engine whenever it exits, so a long-lived client leaves no zombie behind.
            std::thread::spawn(move || {
                let _ = exited.send(child.wait());
            });
            Ok::<_, ClientError>((pid, exit))
        };
        let spawned_at = SystemTime::now();
        let (mut pid, mut exit) = spawn()?;

        let deadline = Instant::now() + wait;
        let mut lost_race = false;
        let mut again = false;
        let mut ask = Instant::now() + Duration::from_secs(1);
        loop {
            if self.is_running().await {
                // Another start may have won while this one's Engine is still finding the lock held: only an Engine
                // that names this pid is this start's.
                let answering = match self.running_status().await {
                    Err(silent @ ClientError::NotAnswering(_)) => return Err(silent),
                    status => status.ok().flatten().map(|status| status.pid),
                };
                return Ok(if !lost_race && answering == Some(pid) { Started::Spawned { pid } } else { Started::AlreadyRunning });
            }
            if !lost_race {
                match exit.try_recv() {
                    // An Engine that refused its store exits 0 so it is not restarted, and leaves its reason.
                    Ok(Ok(status)) if status.success() && refused_since(&self.home, spawned_at).is_some() => {
                        let reason = refused_since(&self.home, spawned_at).unwrap_or_default();
                        return Err(failed(format!("{reason} ({} exited with {status}.)", engined.display())));
                    }
                    // Another Engine holds the lock; wait for its socket.
                    Ok(Ok(status)) if status.success() => lost_race = true,
                    Ok(Ok(status)) => {
                        return Err(failed(match refused_since(&self.home, spawned_at) {
                            Some(reason) => format!("{reason} ({} exited with {status}.)", engined.display()),
                            None => format!("{} exited with {status}; {} says why.", engined.display(), log_path.display()),
                        }));
                    }
                    Ok(Err(_)) | Err(_) => {}
                }
            }
            let now = Instant::now();
            // The Engine it lost to holds the lock while it lives. Trying the lock can make a third start lose, so it is
            // tried once a second.
            if lost_race && now >= ask.min(deadline) {
                if lock_is_free(&self.home.join("fleet.lock")).unwrap_or(false) && !self.is_running().await {
                    if let Some(reason) = refused_since(&self.home, spawned_at) {
                        return Err(failed(reason));
                    }
                    if again || now >= deadline {
                        return Err(failed(format!("another Engine was starting and stopped; {} may say why.", log_path.display())));
                    }
                    // It may have been one on its way out, which leaves nothing running.
                    again = true;
                    lost_race = false;
                    (pid, exit) = spawn()?;
                }
                ask = now + Duration::from_secs(1);
            }
            if now >= deadline {
                return Err(still_starting(&self.home, wait));
            }
            tokio::time::sleep(LOOK_EVERY).await;
        }
    }
}

impl EngineClient {
    /// Why this client would not start `engined` on its home, before anything runs: the socket path is too long, there
    /// is no `marlotte-fleetd` to start, or it is not an installed app's and the home is this Mac's own.
    pub(crate) fn start_refusal(&self, engined: Option<&Path>) -> Option<String> {
        if let Some(too_long) = self.socket_too_long() {
            return Some(too_long);
        }
        let Some(engined) = engined else {
            return Some(ENGINED_NOT_FOUND.to_owned());
        };
        self.linked_home().or_else(|| refusal(&self.home, is_standard_home(&self.home), engined))
    }

    // Reject the same linked homes as the crew daemon before opening fleet.log.
    #[allow(unexpected_cfgs)]
    fn linked_home(&self) -> Option<String> {
        #[cfg(crew_messaging)]
        {
            let path: PathBuf = self.home.components().collect();
            match std::fs::symlink_metadata(path) {
                Ok(info) if info.is_dir() => (),
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => (),
                _ => return Some("Choose a real Engine home directory, not a link or file.".into()),
            }
        }
        None
    }

    fn socket_too_long(&self) -> Option<String> {
        let socket = self.socket_path();
        let length = socket.as_os_str().len();
        (length > SOCKET_PATH_MAX).then(|| {
            format!(
                "its socket {} would be {length} bytes, longer than the {SOCKET_PATH_MAX} macOS allows. Set {HOME_ENV} to a shorter folder, such as /tmp/mf-try.",
                socket.display()
            )
        })
    }
}

/// The Engine's process is alive and has not answered yet.
pub(crate) fn still_starting(home: &Path, waited: Duration) -> ClientError {
    ClientError::Starting(format!(
        "The Engine is still starting after {} seconds, so it was left to finish. Try again in a moment. {} says what it is doing.",
        waited.as_secs(),
        home.join("fleet.log").display()
    ))
}

/// Why `engined` may not start on `home`: only a `marlotte-fleetd` inside an installed `Marlotte.app` is started by a
/// client on this Mac's own home, so a client never starts a development build on the daily store.
fn refusal(home: &Path, standard: bool, engined: &Path) -> Option<String> {
    (standard && installed_app(engined).is_none()).then(|| {
        format!(
            "{} is not inside an installed Marlotte.app, so it does not run on this Mac's own Engine home {}. Set {HOME_ENV} to a disposable folder, such as /tmp/mf-try.",
            engined.display(),
            home.display()
        )
    })
}

/// The reason in `fleet.refused`, when an Engine wrote it at or after `since`, so a reason left by an earlier start is
/// not taken for this one's.
pub(crate) fn refused_since(home: &Path, since: SystemTime) -> Option<String> {
    let path = home.join(REFUSED_FILE);
    // A file system's clock can be coarser than this one's; a second's slack still excludes an earlier start's file.
    let written = path.metadata().and_then(|meta| meta.modified()).ok()?;
    if written + Duration::from_secs(1) < since {
        return None;
    }
    let reason = std::fs::read_to_string(path).ok()?;
    Some(reason.trim().to_owned()).filter(|reason| !reason.is_empty())
}

/// Opens `fleet.log` for appending, making Engine's home (mode 0700) if it is missing.
fn open_log(home: &Path, log: &Path) -> std::io::Result<File> {
    DirBuilder::new().recursive(true).mode(0o700).create(home)?;
    OpenOptions::new().create(true).append(true).open(log)
}

#[cfg(test)]
#[allow(unexpected_cfgs)]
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

    #[cfg(crew_messaging)]
    #[tokio::test]
    async fn crew_autostart_refuses_a_linked_home_before_opening_the_log() {
        let dir = short_home();
        let link = dir.path().join("h");
        let target = dir.path().join("target");
        std::fs::create_dir(&target).unwrap();
        std::os::unix::fs::symlink(&target, &link).unwrap();
        let error = EngineClient::at(&link).start_if_missing(Some(&dir.path().join("absent"))).await.unwrap_err();
        assert!(error.to_string().contains("real Engine home"));
        assert!(!target.join("fleet.log").exists());
    }

    #[test]
    fn only_a_bundled_engine_starts_on_this_macs_own_home() {
        let dir = tempfile::tempdir().unwrap();
        let home = Path::new("/Users/someone/Library/Application Support/Marlotte/Fleet");
        let loose = dir.path().join("target/debug/marlotte-fleetd");
        std::fs::create_dir_all(loose.parent().unwrap()).unwrap();
        std::fs::write(&loose, "").unwrap();
        let app = dir.path().join("Marlotte.app");
        std::fs::create_dir_all(app.join("Contents/MacOS")).unwrap();
        std::fs::create_dir_all(app.join("Contents/Resources")).unwrap();
        std::fs::write(app.join("Contents/Resources/build.json"), "{}").unwrap();
        let bundled = app.join("Contents/MacOS/marlotte-fleetd");
        std::fs::write(&bundled, "").unwrap();

        let refused = refusal(home, true, &loose).expect("a loose binary is refused on the standard home");
        assert_eq!(
            refused,
            format!(
                "{} is not inside an installed Marlotte.app, so it does not run on this Mac's own Engine home {}. Set MARLOTTE_FLEET_HOME to a disposable folder, such as /tmp/mf-try.",
                loose.display(),
                home.display()
            )
        );
        assert_eq!(refusal(home, true, &bundled), None, "the bundled one starts");
        assert_eq!(refusal(Path::new("/tmp/mf-x/h"), false, &loose), None, "anything starts on a disposable home");
    }

    #[tokio::test]
    async fn a_socket_path_too_long_for_macos_is_refused_before_anything_runs() {
        let dir = short_home();
        let home = dir.path().join("h".repeat(SOCKET_PATH_MAX));
        let error = EngineClient::at(&home).start_if_missing(Some(Path::new("/usr/bin/false"))).await.unwrap_err();
        assert!(error.is_unreachable());
        let message = error.to_string();
        let socket = home.join("fleet.sock");
        assert_eq!(
            message,
            format!(
                "The Engine isn't running and can't start: its socket {} would be {} bytes, longer than the 103 macOS allows. Set MARLOTTE_FLEET_HOME to a shorter folder, such as /tmp/mf-try.",
                socket.display(),
                socket.as_os_str().len()
            )
        );
        assert!(!home.exists(), "nothing was made or run");
    }

    #[test]
    fn a_refusal_left_by_an_earlier_start_is_not_this_ones() {
        let dir = short_home();
        std::fs::write(dir.path().join(REFUSED_FILE), "fleet.sqlite has schema 9, newer than this Engine knows (2).\n").unwrap();
        let now = SystemTime::now();
        assert_eq!(
            refused_since(dir.path(), now).as_deref(),
            Some("fleet.sqlite has schema 9, newer than this Engine knows (2).")
        );
        assert_eq!(refused_since(dir.path(), now + Duration::from_secs(5)), None);
        assert_eq!(refused_since(&dir.path().join("none"), now), None);
    }

    /// A stand-in for `marlotte-fleetd` that never answers. It writes its process id into the home.
    fn stand_in(dir: &Path, script: &str) -> PathBuf {
        let path = dir.join("engined");
        std::fs::write(&path, format!("#!/bin/sh\necho $$ > \"$MARLOTTE_FLEET_HOME/pid\"\n{script}\n")).unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
        path
    }

    fn signal(name: &str, home: &Path) -> bool {
        let pid = std::fs::read_to_string(home.join("pid")).unwrap();
        Command::new("/bin/kill").args([name, pid.trim()]).stderr(Stdio::null()).status().unwrap().success()
    }

    #[tokio::test]
    async fn an_engine_still_alive_past_the_wait_is_still_starting_and_is_left_alone() {
        let dir = short_home();
        let home = dir.path().join("h");
        let engined = stand_in(dir.path(), "exec /bin/sleep 60");
        let error = EngineClient::at(&home).start_within(Some(&engined), Duration::from_secs(2)).await.unwrap_err();
        assert!(signal("-0", &home), "it was not stopped");
        assert!(signal("-KILL", &home));
        assert!(matches!(error, ClientError::Starting(_)), "{error:?}");
        assert!(!error.is_unreachable());
        let message = error.to_string();
        assert!(message.starts_with("The Engine is still starting after 2 seconds"), "{message}");
        assert!(!message.contains("can't start"), "{message}");
    }

    #[tokio::test]
    async fn an_engine_another_start_is_bringing_up_is_still_starting_too() {
        let dir = short_home();
        let home = dir.path().join("h");
        std::fs::create_dir(&home).unwrap();
        let lock = OpenOptions::new().create(true).truncate(false).write(true).open(home.join("fleet.lock")).unwrap();
        lock.try_lock().unwrap();
        // This start's Engine finds the lock held and exits 0.
        let engined = stand_in(dir.path(), "exit 0");
        let client = EngineClient::at(&home);
        let error = client.start_within(Some(&engined), Duration::from_millis(500)).await.unwrap_err();
        assert!(matches!(error, ClientError::Starting(_)), "{error:?}");
        drop(lock);
        let began = Instant::now();
        let error = client.start_within(Some(&engined), START_WAIT).await.unwrap_err();
        assert!(began.elapsed() < START_WAIT, "it does not wait for an Engine that has ended");
        assert!(error.is_unreachable(), "{error:?}");
        assert!(error.to_string().contains("another Engine was starting and stopped"), "{error}");
    }

    #[tokio::test]
    async fn a_start_that_finds_the_old_engine_letting_go_starts_again_by_itself() {
        let dir = short_home();
        let home = dir.path().join("h");
        std::fs::create_dir(&home).unwrap();
        let lock = OpenOptions::new().create(true).truncate(false).write(true).open(home.join("fleet.lock")).unwrap();
        lock.try_lock().unwrap();
        // The first finds the lock held and exits 0. The second stays.
        let engined = stand_in(dir.path(), "cd \"$MARLOTTE_FLEET_HOME\"; [ -e lost ] || { : > lost; exit 0; }\nexec /bin/sleep 60");
        let old = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            drop(lock);
        });
        let error = EngineClient::at(&home).start_within(Some(&engined), Duration::from_secs(4)).await.unwrap_err();
        old.join().unwrap();
        assert!(home.join("lost").exists());
        assert!(signal("-0", &home), "the second one runs");
        assert!(signal("-KILL", &home));
        assert!(matches!(error, ClientError::Starting(_)), "{error:?}");
    }

    #[tokio::test(start_paused = true)]
    async fn an_engine_that_starts_and_never_replies_is_said_to_be_running() {
        let dir = short_home();
        let home = dir.path().join("h");
        let engined = stand_in(dir.path(), "exec /bin/sleep 60");
        let socket = home.join("fleet.sock");
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            let socket = std::os::unix::net::UnixListener::bind(socket).unwrap();
            std::iter::repeat_with(|| socket.accept()).map(std::mem::forget).for_each(drop)
        });
        let error = EngineClient::at(&home).start_within(Some(&engined), Duration::from_secs(20)).await.unwrap_err();
        assert!(signal("-0", &home), "it is left running");
        assert!(signal("-KILL", &home));
        assert!(matches!(error, ClientError::NotAnswering(_)), "{error:?}");
    }

    #[tokio::test]
    async fn a_program_that_fails_is_reported_with_the_log_that_says_why() {
        let dir = short_home();
        let home = dir.path().join("h");
        let began = Instant::now();
        let error = EngineClient::at(&home).start_if_missing(Some(Path::new("/usr/bin/false"))).await.unwrap_err();
        assert!(began.elapsed() < START_WAIT, "it does not wait for a process that has ended");
        assert!(error.is_unreachable());
        let message = error.to_string();
        assert!(message.starts_with("The Engine isn't running and can't start: /usr/bin/false exited with"), "{message}");
        assert!(message.ends_with(&format!("{} says why.", home.join("fleet.log").display())), "{message}");
    }
}
