//! The swap: what is written before it, the renames themselves, and what the next launch reads.

use std::cell::Cell;
use std::fs;
use std::io;
use std::path::Path;
use std::os::unix::process::CommandExt;
use std::process::{Command, Stdio};

use rustix::fs::{renameat_with, RenameFlags, CWD};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use crate::feed::{local_number, run_number, Channel};
use crate::log::{Op, Outcome, Record};
use crate::snapshot::sync;

/// One open window, as the app describes it. Both strings are the app's own and opaque here.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WindowState {
    pub kind: String,
    pub id: String,
}

/// The windows to reopen after a switch, written before the swap and read once by the next launch.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Session {
    /// The build that was running.
    pub from: String,
    /// The build being switched to.
    pub to: String,
    pub time: String,
    pub windows: Vec<WindowState>,
}

/// A new build that failed to start and was rolled back, for the UI to show until it is dismissed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Recovery {
    /// The build that did not start, now skipped.
    pub failed: String,
    /// The failed build's channel; none when it was the build a revert went back to.
    pub channel: Option<Channel>,
    /// The build put back.
    pub restored: String,
    pub time: String,
    /// The window has shown it by itself once, and does not again.
    #[serde(default)]
    pub seen: bool,
}

/// Data set aside so that earlier data could take its place.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Aside {
    /// Its name in [`Updater::kept_data`](crate::Updater::kept_data).
    pub kept: String,
    /// The state of the data that took its place, as it was put there.
    pub state: String,
    /// The record of the last Engine started before that. While it is still that very one, none was started since. None when
    /// there was none, or when a build without this set the data aside: then nobody can tell.
    #[serde(default)]
    pub engine: Option<String>,
}

impl Recovery {
    /// `Nightly 61 didn't start`, or `Build 60 didn't start` with no channel.
    pub fn message(&self) -> String {
        let run = run_number(&self.failed).or_else(|| local_number(&self.failed)).map_or_else(|| self.failed.clone(), |run| run.to_string());
        let channel = self.channel.filter(|channel| *channel != Channel::Local);
        format!("{} {run} didn't start", channel.map_or("Build", Channel::label))
    }
}

/// What `on_launch` has before it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Ahead {
    /// Nothing that takes time.
    Clear,
    /// An update didn't start, and the build before it is put back.
    Back,
    /// Going back didn't work: the later build, or its data, is put back.
    Return,
    /// Another program is putting one in place, or back.
    Busy,
}

/// What `on_launch` found.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Launch {
    /// No switch is waiting on this launch.
    Normal,
    /// This is a new build's first launch. Call `confirm_healthy` once it has started properly.
    Pending,
    /// This build was launched before and never confirmed healthy, so the previous build is back in its place and has
    /// been relaunched. The caller quits.
    RolledBack(Recovery),
    /// Another build is installed in this one's place, and opens by itself or already has. The caller quits.
    Replaced,
}

/// The "launch pending" marker, written before a swap and cleared by `confirm_healthy`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Pending {
    pub build: String,
    pub channel: Option<Channel>,
    /// The build in the previous slot, put back if `build` does not start.
    pub previous: String,
    /// Launches of `build` that have seen this marker. A second one means the first never confirmed it was healthy.
    pub launches: u32,
    /// `build` is the one a revert went back to, and the previous slot holds the build reverted from only until
    /// `build` confirms it started.
    #[serde(default)]
    pub revert: bool,
    /// The swap to `build` changes the bundled `marlotte-fleetd`, so the Engine is restarted once `build` is healthy.
    /// Decided while both bundles exist, since the one left may be gone by then.
    #[serde(default, rename = "fleetd_changed")]
    pub engined_changed: bool,
    /// The data a revert sets aside, written before either changes place. It ends with this marker, in one step.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub aside: Option<Aside>,
    /// The bundles of `build` and `previous`, by inode, which moves with them. Which one is installed says how far a kill
    /// let it get: see [`Standing`](crate::standing::Standing).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bundle: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub left: Option<u64>,
    /// [`State::before`] once `build` is installed. None for a revert, which leaves it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<String>,
    /// `previous` is being put back.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub undoing: bool,
}

impl Pending {
    /// `state` once `build` is rolled back: skipped, with nothing kept for Revert.
    pub fn rolled_back(&self, mut state: State) -> State {
        state.skip(&self.build);
        state.previous = None;
        state.before = self.before.clone().or(state.before);
        self.set_aside(state.clone()).unwrap_or(state)
    }

    /// `state` with the data this set aside named in it. None when it set none aside.
    pub fn set_aside(&self, mut state: State) -> Option<State> {
        let aside = self.aside.clone()?;
        state.aside = Some(SetAside { build: self.previous.clone(), aside });
        Some(state)
    }

    pub fn recovery(&self, time: String) -> Recovery {
        Recovery { failed: self.build.clone(), channel: self.channel, restored: self.previous.clone(), time, seen: false }
    }

    /// The log records of a rollback: `build` failed, `previous` recovered.
    pub fn rollback_records(&self, time: &str) -> [Record; 2] {
        let record = |op, build: &str, outcome, cause: Option<&str>| Record {
            op,
            build: Some(build.to_string()),
            time: time.to_string(),
            outcome,
            cause: cause.map(str::to_string),
        };
        [
            record(Op::Failed, &self.build, Outcome::Failed, Some("it never confirmed it started")),
            record(Op::Recovered, &self.previous, Outcome::Ok, None),
        ]
    }
}

/// What the updater remembers between launches.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct State {
    /// The tag of the build kept for Revert.
    pub previous: Option<String>,
    /// Builds never offered again: ones reverted from, and ones that did not start.
    pub skipped: Vec<String>,
    /// The newest snapshot that the previous build can open or, when none is kept, the running one: by its folder's name,
    /// which ends in that build's tag. It outlives a rollback, as the build that failed may have upgraded the data first.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<String>,
    /// The data that a way back set aside, when the build gone back to did not start. It is here until that data is in
    /// use again: see [`Updater::aside`](crate::Updater::aside).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub aside: Option<SetAside>,
}

/// What was set aside, and the build that had it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct SetAside {
    pub build: String,
    pub aside: Aside,
}

impl State {
    pub fn skip(&mut self, tag: &str) {
        if !self.skipped.iter().any(|skipped| skipped == tag) {
            self.skipped.push(tag.to_string());
        }
    }
}

/// Starting the installed app again, the watchdog, and quitting this one. `OpenNew` is the real one; tests pass their
/// own so they never launch anything.
pub trait Relaunch {
    /// Starts a new instance of `app`.
    fn relaunch(&self, app: &Path) -> io::Result<()>;
    /// From here on, `relaunch` leaves the app the person is using in front.
    fn behind(&self);
    /// Starts the watchdog `script` detached, so it outlives this process. It does not wait for it.
    fn watch(&self, script: &Path) -> io::Result<()>;
    /// Quits this process. The real one does not return.
    fn exit(&self);
}

/// `open -n <app>`, or `open -g -n <app>` once told to stay behind, the watchdog under `/bin/sh` in its own process group, then exits this process.
#[derive(Default)]
pub struct OpenNew {
    behind: Cell<bool>,
}

impl Relaunch for OpenNew {
    fn relaunch(&self, app: &Path) -> io::Result<()> {
        let how: &[&str] = if self.behind.get() { &["-g", "-n"] } else { &["-n"] };
        let status = Command::new("open").args(how).arg(app).status()?;
        if status.success() {
            Ok(())
        } else {
            Err(io::Error::other(format!("open -n {} exited with {status}", app.display())))
        }
    }

    fn behind(&self) {
        self.behind.set(true);
    }

    fn watch(&self, script: &Path) -> io::Result<()> {
        let mut command = Command::new("/bin/sh");
        command.arg(script).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).process_group(0);
        command.spawn().map(drop)
    }

    fn exit(&self) {
        std::process::exit(0);
    }
}

/// `one` and `other` change places in one step: at every moment there is one of them at each place.
pub(crate) fn exchange(one: &Path, other: &Path) -> io::Result<()> {
    renameat_with(CWD, one, CWD, other, RenameFlags::EXCHANGE)?;
    crate::step();
    Ok(())
}

/// Which folder `app` is, wherever it is moved on its volume.
pub(crate) fn inode(app: &Path) -> Option<u64> {
    fs::metadata(app).ok().map(|dir| std::os::unix::fs::MetadataExt::ino(&dir))
}

pub(crate) fn read_json<T: DeserializeOwned>(path: &Path) -> Option<T> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

/// Writes through a temporary file and a rename, so a reader never sees half a file. It is on disk before what comes next.
pub(crate) fn write_json<T: Serialize>(path: &Path, value: &T) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let temporary = path.with_extension("json.new");
    fs::write(&temporary, serde_json::to_vec_pretty(value).map_err(io::Error::other)?)?;
    sync(&temporary)?;
    fs::rename(temporary, path)?;
    path.parent().map_or(Ok(()), sync)?;
    crate::step();
    Ok(())
}

pub(crate) fn remove(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Ok(()) => {
            crate::step();
            Ok(())
        }
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        failed => failed,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_recovery_names_the_channel_and_run() {
        let mut recovery =
            Recovery { failed: "build-61-abcdef0".into(), channel: Some(Channel::Nightly), restored: "build-60-abcdef0".into(), time: String::new(), seen: false };
        assert_eq!(recovery.message(), "Nightly 61 didn't start");
        recovery.channel = None;
        assert_eq!(recovery.message(), "Build 61 didn't start");
        (recovery.failed, recovery.channel) = ("local-1532-abcdef0".into(), Some(Channel::Local));
        assert_eq!(recovery.message(), "Build 1532 didn't start");
    }

    #[test]
    fn a_failed_exchange_leaves_the_installed_app() {
        let dir = tempfile::tempdir().unwrap();
        let app = dir.path().join("Marlotte.app");
        fs::create_dir_all(&app).unwrap();
        fs::write(app.join("which"), "installed").unwrap();
        assert!(exchange(&app, &dir.path().join("previous/Marlotte.app")).is_err());
        assert_eq!(fs::read_to_string(app.join("which")).unwrap(), "installed");
    }
}

#[test]
fn pending_switch_and_restart_record_keep_their_installed_names() {
    let mut old = serde_json::json!({
        "build": "next", "previous": "prior", "launches": 1,
        "channel": null, "revert": false, "fleetd_changed": true
    });
    let pending: Pending = serde_json::from_value(old.clone()).unwrap();
    assert!(pending.engined_changed);
    assert_eq!(serde_json::to_value(pending).unwrap(), old);
    old.as_object_mut().unwrap().remove("fleetd_changed");
    assert!(!serde_json::from_value::<Pending>(old).unwrap().engined_changed);
    assert_eq!(serde_json::to_value(crate::Op::Engine).unwrap(), "fleet");
    assert_eq!(serde_json::from_str::<crate::Op>(r#""fleet""#).unwrap(), crate::Op::Engine);
}
