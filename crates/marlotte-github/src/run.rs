//! The only place this crate starts a program: `gh` for a listed request, and git for a checkout's `origin`.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use crate::request::listed;

/// Where `gh` is installed. Not looked up on PATH, where a project or a crew session could put another one first.
const GH: [&str; 3] = ["/opt/homebrew/bin/gh", "/usr/local/bin/gh", "/usr/bin/gh"];
/// More than the longest answer the requests can bring.
const LONGEST: u64 = 16 * 1024 * 1024;

pub(crate) struct Done {
    pub code: Option<i32>,
    pub stdout: Vec<u8>,
    /// Used to tell failures apart. Never returned to a caller or logged.
    pub stderr: Vec<u8>,
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum NotRun {
    /// Not one of the listed requests. Nothing was started.
    Refused,
    Missing,
    TimedOut,
    TooLong,
    Failed,
}

pub(crate) fn installed() -> Option<PathBuf> {
    GH.iter().map(PathBuf::from).find(|path| path.is_file())
}

pub(crate) fn gh(program: &Path, args: &[String], patience: Duration) -> Result<Done, NotRun> {
    if !listed(args) {
        return Err(NotRun::Refused);
    }
    let mut command = Command::new(program);
    command.args(args).current_dir("/").env_clear();
    // Only what gh needs to find the sign-in it already has. GH_TOKEN, GH_HOST, GH_REPO and GH_DEBUG don't get through.
    for key in ["HOME", "USER", "LOGNAME", "TMPDIR"] {
        if let Some(value) = std::env::var_os(key) {
            command.env(key, value);
        }
    }
    command.env("PATH", "/usr/bin:/bin").env("GH_PROMPT_DISABLED", "1").env("GH_NO_UPDATE_NOTIFIER", "1").env("GH_TELEMETRY", "false").env("NO_COLOR", "1");
    finish(command, patience)
}

pub(crate) fn origin(checkout: &Path) -> Result<Done, NotRun> {
    let mut command = Command::new("/usr/bin/git");
    // --local reads the checkout's own settings, without the includes and rewrites a wider one could add.
    command.args(["config", "--local", "--get", "remote.origin.url"]).current_dir(checkout).env_clear();
    command.env("PATH", "/usr/bin:/bin").env("GIT_CONFIG_NOSYSTEM", "1");
    if let Some(parent) = checkout.parent() {
        command.env("GIT_CEILING_DIRECTORIES", parent);
    }
    finish(command, Duration::from_secs(10))
}

fn finish(mut command: Command, patience: Duration) -> Result<Done, NotRun> {
    let deadline = Instant::now() + patience;
    let mut child = command.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|error| match error.kind() {
        std::io::ErrorKind::NotFound => NotRun::Missing,
        _ => NotRun::Failed,
    })?;
    let stdout = drain(child.stdout.take());
    let stderr = drain(child.stderr.take());
    // Both pipes close when the program ends. Waiting on them keeps a full pipe from stopping it.
    let read = [stdout, stderr].map(|pipe| pipe.recv_timeout(deadline.saturating_duration_since(Instant::now())));
    let [Ok(stdout), Ok(stderr)] = read else {
        let _ = child.kill();
        let _ = child.wait();
        return Err(NotRun::TimedOut);
    };
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if Instant::now() < deadline => thread::sleep(Duration::from_millis(5)),
            waited => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(if waited.is_ok() { NotRun::TimedOut } else { NotRun::Failed });
            }
        }
    };
    if stdout.len() as u64 > LONGEST || stderr.len() as u64 > LONGEST {
        return Err(NotRun::TooLong);
    }
    Ok(Done { code: status.code(), stdout, stderr })
}

/// Reads a pipe on its own thread, one byte past the limit at most.
fn drain(pipe: Option<impl Read + Send + 'static>) -> mpsc::Receiver<Vec<u8>> {
    let (send, receive) = mpsc::channel();
    thread::spawn(move || {
        let mut bytes = Vec::new();
        if let Some(pipe) = pipe {
            let _ = pipe.take(LONGEST + 1).read_to_end(&mut bytes);
        }
        let _ = send.send(bytes);
    });
    receive
}
