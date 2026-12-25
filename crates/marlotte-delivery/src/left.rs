//! The Engine that a build started and left running. A build gone back to can start its Engine and still never open a
//! window. That Engine lives on, holds the data, and is older than the build that is put back.
//!
//! The app has each Engine it starts written down, in `Updates/engine.json`: its process, when that started, and its
//! program. Only the process that is still exactly that is ever stopped, with the Engine's own normal stop. A process
//! number that something else has by now has another start or another program.

use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::engine::BUNDLED_ENGINED;
use crate::install::{read_json, write_json};
use crate::paths::Layout;
use crate::store;
use crate::UpdateError;

/// How long an Engine has to end. One that is bringing the store up to date finishes that first.
const WAIT: Duration = if cfg!(test) { Duration::from_secs(2) } else { Duration::from_secs(60) };

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Started {
    pid: u32,
    /// As `ps` writes it, to the second.
    started: String,
    program: PathBuf,
    build: String,
}

/// What process `pid` is, when it runs `program`.
fn process(pid: u32, program: &Path) -> Option<String> {
    let ps = |what: &str| {
        let output = Command::new("/bin/ps").env_clear().env("LC_ALL", "C").env("TZ", "UTC").args(["-ww", "-o", what, "-p", &pid.to_string()]).output().ok()?;
        let line = String::from_utf8_lossy(&output.stdout).trim().to_string();
        (output.status.success() && !line.is_empty()).then_some(line)
    };
    let (started, command) = (ps("lstart=")?, ps("args=")?);
    let runs = command.strip_prefix(&*program.to_string_lossy()).is_some_and(|rest| rest.is_empty() || rest.starts_with(' '));
    runs.then_some(started)
}

/// Writes down the Engine that `build`, the app at its place, has just started.
pub(crate) fn record(layout: &Layout, build: &str, pid: u32) -> Result<(), UpdateError> {
    let program = layout.app.join(BUNDLED_ENGINED);
    let started = process(pid, &program).ok_or_else(|| UpdateError::Io { cause: format!("process {pid} is not {}", program.display()) })?;
    Ok(write_json(&layout.engine(), &Started { pid, started, program, build: build.to_string() })?)
}

/// The record of the last Engine that was started, as it is on disk. None when there is none: the app removes it just before
/// it starts one, so that an Engine that could not be written down is never taken for none.
pub(crate) fn last(layout: &Layout) -> Option<String> {
    std::fs::read_to_string(layout.engine()).ok()
}

/// The lock on the store at `live`, after stopping the Engine that this Marlotte started, if that has it. An error, with
/// the data as it was, when it does not stop or when another program has it.
pub(crate) fn lock(layout: &Layout, live: &Path) -> Result<store::Lock, UpdateError> {
    let busy = match store::lock(live) {
        Ok(lock) => return Ok(lock),
        Err(busy) => busy,
    };
    let ours = read_json::<Started>(&layout.engine()).filter(|ours| process(ours.pid, &ours.program).as_ref() == Some(&ours.started));
    if let Some(ours) = &ours {
        let _ = Command::new("/bin/kill").args(["-TERM", &ours.pid.to_string()]).status();
        let since = Instant::now();
        while since.elapsed() < WAIT {
            if let Ok(lock) = store::lock(live) {
                return Ok(lock);
            }
            thread::sleep(Duration::from_millis(50));
        }
    }
    let who = holder(live).unwrap_or_else(|| "another program".into());
    let why = if ours.is_some() { "did not stop when Marlotte asked it to" } else { "was not started by this Marlotte" };
    Err(UpdateError::EngineBusy { cause: format!("Marlotte's data is in use by {who}, which {why} ({busy}). Nothing was changed. Quit that program, or restart this Mac, then open Marlotte again") })
}

/// The program that has the lock's file open, for the person to find.
fn holder(live: &Path) -> Option<String> {
    let output = Command::new("/usr/sbin/lsof").args(["-w", "-F", "pc"]).arg(live.with_file_name("fleet.lock")).output().ok()?;
    let text = String::from_utf8_lossy(&output.stdout).to_string();
    let field = |of: char| text.lines().find_map(|line| line.strip_prefix(of)).map(str::to_string);
    Some(format!("{} (process {})", field('c')?, field('p')?))
}
