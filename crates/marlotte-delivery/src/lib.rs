//! The engine half of Marlotte's in-app updater: read the Releases feed for a channel, download and verify a build,
//! snapshot this Mac's data, swap the app and relaunch, revert, and roll back a build that does not start. Each step is
//! appended to an operation log. No UI lives here.
//!
//! The network, the disk-space probe, the signature check and the relaunch are [`Parts`], so tests pass fakes and
//! never touch /Applications, the network or a window.

mod cli_link;
mod error;
mod feed;
mod engine;
mod install;
mod log;
mod paths;
mod snapshot;
mod stage;
mod watchdog;

use std::fs;
use std::io;
use std::path::PathBuf;
use std::time::SystemTime;

pub use cli_link::{install_cli_link, CliLink};
pub use error::UpdateError;
pub use feed::{offer_here, run_number, Build, Channel, Check, Http, Manifest, Rejected, Ureq};
pub use engine::{Engine, EngineRestart, EngineStart, BUNDLED_ENGINED};
pub use install::{Launch, OpenNew, Recovery, Relaunch, Session, WindowState};
pub use log::{Op, Outcome, Record};
pub use paths::{data_dir, installed_app, offers_dir, BUNDLE_ID, FEED, SIGNER_SHA1};
pub use stage::{Codesign, Df, Disk, Downloaded, Staged, Verify};

use install::{read_json, remove, write_json, Pending, State};
use paths::Layout;

/// Where the updater reads and writes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Config {
    /// The Releases API URL, without a query.
    pub feed: String,
    /// This Mac's data: [`data_dir`] in the app.
    pub data_dir: PathBuf,
    /// The installed app, such as `/Applications/Marlotte.app`: [`installed_app`] of the running executable.
    pub app: PathBuf,
    /// Snapshots kept; older ones are removed after each new one.
    pub keep_snapshots: usize,
}

impl Config {
    /// The real feed, keeping five snapshots.
    pub fn new(data_dir: PathBuf, app: PathBuf) -> Self {
        Self { feed: FEED.to_string(), data_dir, app, keep_snapshots: 5 }
    }
}

/// What the updater does to the world outside its files.
pub struct Parts {
    pub http: Box<dyn Http>,
    pub disk: Box<dyn Disk>,
    pub verify: Box<dyn Verify>,
    pub relaunch: Box<dyn Relaunch>,
}

impl Parts {
    /// The real network, `df`, `codesign` and `open -n`.
    pub fn system() -> Self {
        Self { http: Box::new(Ureq), disk: Box::new(Df), verify: Box::new(Codesign), relaunch: Box::new(OpenNew) }
    }
}

pub struct Updater {
    config: Config,
    layout: Layout,
    running: String,
    parts: Parts,
}

impl Updater {
    /// `running` is the running build's release tag, such as `build-60-a681ef3`, or `dev`.
    pub fn new(config: Config, running: impl Into<String>, parts: Parts) -> Self {
        let layout = Layout::new(&config.data_dir, &config.app);
        Self { config, layout, running: running.into(), parts }
    }

    /// The ready builds on `channel` that pass the running build and are not skipped. A channel change offers
    /// nothing until the new channel passes the running build, so it never downgrades. A dev build is offered nothing.
    /// Preview has no order to pass: it offers every preview build other than the running one, those handed to this Mac
    /// and those published.
    pub fn check(&self, channel: Channel) -> Result<Check, UpdateError> {
        let result = match run_number(&self.running) {
            _ if channel == Channel::Preview && self.running != "dev" => self.previews(),
            Some(running) => feed::check(&*self.parts.http, &self.config.feed, channel, running, &self.state().skipped),
            None => Ok(Check { channel, builds: Vec::new(), rejected: Vec::new() }),
        };
        let offer = result.as_ref().ok().and_then(Check::offer).map(|build| build.tag.clone());
        self.note(Op::Check, offer.as_deref(), &result);
        result
    }

    /// Downloads `build`'s zip, resuming the part an interrupted download left. `progress` gets bytes so far and the
    /// total.
    pub fn download(&self, build: &Build, progress: &mut dyn FnMut(u64, u64)) -> Result<Downloaded, UpdateError> {
        let result = stage::download(&self.layout, &*self.parts.http, &*self.parts.disk, build, progress);
        self.note(Op::Download, Some(&build.tag), &result);
        result
    }

    /// Checks the zip's sha256 against the manifest, unpacks it beside the installed app and verifies its signature.
    pub fn stage(&self, downloaded: &Downloaded) -> Result<Staged, UpdateError> {
        let result = stage::stage(&self.layout, &*self.parts.disk, &*self.parts.verify, downloaded);
        self.note(Op::Verify, Some(&downloaded.build.tag), &result);
        result
    }

    /// Switches to a staged build: snapshots the data, writes the session to restore and the launch-pending marker,
    /// keeps the installed app as the previous build, moves the staged one in, relaunches it, leaves the watchdog
    /// running and exits.
    pub fn switch(&self, staged: &Staged, windows: Vec<WindowState>) -> Result<(), UpdateError> {
        let result = self.install(staged, windows);
        self.note(Op::Install, Some(&staged.build.tag), &result);
        result?;
        self.restart(Op::Install, &staged.build.tag, true)
    }

    /// Goes back to the kept previous build, and skips the one being left so it is never offered again. The build left
    /// is kept until the one gone back to confirms it started, so a rollback can still put it back.
    pub fn revert(&self, windows: Vec<WindowState>) -> Result<(), UpdateError> {
        let result = self.go_back(windows);
        self.note(Op::Revert, Some(&self.running), &result);
        let previous = result?;
        self.restart(Op::Revert, &previous, true)
    }

    /// Call first thing at launch, before any window opens. A new build's second launch without
    /// [`confirm_healthy`](Self::confirm_healthy) means its first did not start properly: the previous build is put
    /// back and relaunched, and the new one is skipped.
    pub fn on_launch(&self) -> Result<Launch, UpdateError> {
        let Some(mut pending) = read_json::<Pending>(&self.layout.pending()) else { return Ok(Launch::Normal) };
        if pending.build != self.running {
            return Ok(Launch::Normal);
        }
        if pending.launches == 0 {
            pending.launches = 1;
            write_json(&self.layout.pending(), &pending)?;
            return Ok(Launch::Pending);
        }
        let result = self.roll_back(&pending);
        if let Err(error) = &result {
            self.note::<()>(Op::Recovered, Some(&pending.previous), &Err(error.clone()));
        }
        let recovery = result?;
        self.restart(Op::Recovered, &recovery.restored, false)?;
        Ok(Launch::RolledBack(recovery))
    }

    /// The running build has started and is healthy: clears its launch-pending marker, after a revert removes the
    /// build reverted from, and leaves [`restart_engine`](Self::restart_engine) to act when the switch changed Engine.
    pub fn confirm_healthy(&self) -> Result<(), UpdateError> {
        let Some(pending) = read_json::<Pending>(&self.layout.pending()).filter(|pending| pending.build == self.running) else {
            return Ok(());
        };
        remove(&self.layout.pending())?;
        if pending.engined_changed {
            fs::write(self.layout.engined_changed(), "")?;
        }
        if pending.revert {
            let _ = fs::remove_dir_all(self.layout.previous());
        }
        Ok(())
    }

    /// Call after [`confirm_healthy`](Self::confirm_healthy), off the main thread, as it can wait
    /// for the old Engine to exit and the new one to answer.
    /// When the switch or revert that launched this build changed the bundled `marlotte-fleetd`, asks `engine` for the
    /// running Engine's pid, stops it, and starts the one beside this build. When no Engine answers, it stops nothing.
    /// It acts once per switch, whatever the outcome.
    pub fn restart_engine(&self, engine: &dyn Engine) -> Result<EngineRestart, UpdateError> {
        let marker = self.layout.engined_changed();
        if !marker.exists() {
            return Ok(EngineRestart::Unchanged);
        }
        remove(&marker)?;
        let result = engine::restart(engine);
        match &result {
            Ok(EngineRestart::Unreachable(cause)) => {
                self.append(Record::now(Op::Engine, Some(&self.running), Outcome::Ok, Some(format!("nothing stopped: {cause}"))));
            }
            Ok(EngineRestart::Starting(message)) => {
                self.append(Record::now(Op::Engine, Some(&self.running), Outcome::Ok, Some(message.clone())));
            }
            _ => self.note(Op::Engine, Some(&self.running), &result),
        }
        result
    }

    /// The windows to reopen, once: reading it removes it.
    pub fn take_session(&self) -> Option<Session> {
        let session = read_json(&self.layout.session());
        let _ = remove(&self.layout.session());
        session
    }

    /// A build that did not start and was rolled back, until [`dismiss_recovery`](Self::dismiss_recovery).
    pub fn recovery(&self) -> Option<Recovery> {
        read_json(&self.layout.recovery())
    }

    pub fn dismiss_recovery(&self) -> Result<(), UpdateError> {
        Ok(remove(&self.layout.recovery())?)
    }

    /// The tag of the build Revert goes back to.
    pub fn previous_build(&self) -> Option<String> {
        self.state().previous.filter(|_| self.layout.previous().is_dir())
    }

    /// Builds never offered again.
    pub fn skipped(&self) -> Vec<String> {
        self.state().skipped
    }

    /// The operation log, oldest first.
    pub fn records(&self) -> Vec<Record> {
        log::read(&self.layout.log())
    }

    /// The data snapshots kept, oldest first.
    pub fn snapshots(&self) -> Vec<PathBuf> {
        snapshot::list(&self.layout.snapshots()).unwrap_or_default()
    }

    /// The previews handed to this Mac, then the published ones it does not have, oldest built first. When the feed
    /// cannot be read, the ones on this Mac are still offered and the failure is logged; with none, it is the error.
    fn previews(&self) -> Result<Check, UpdateError> {
        let skipped = self.state().skipped;
        let mut found = feed::local_offers(&self.layout.offers(), &self.running, &skipped);
        let passed: Vec<String> = skipped.into_iter().chain(found.builds.iter().map(|build| build.tag.clone())).collect();
        match feed::previews(&*self.parts.http, &self.config.feed, &self.running, &passed) {
            Ok(published) => {
                found.builds.extend(published.builds);
                found.rejected.extend(published.rejected);
            }
            Err(error) if found.builds.is_empty() => return Err(error),
            Err(error) => self.note::<()>(Op::Check, None, &Err(error)),
        }
        found.builds.sort_by(|a, b| (&a.manifest.built_at, &a.tag).cmp(&(&b.manifest.built_at, &b.tag)));
        Ok(found)
    }

    fn install(&self, staged: &Staged, windows: Vec<WindowState>) -> Result<(), UpdateError> {
        let layout = &self.layout;
        let to = &staged.build.tag;
        self.snapshot()?;
        write_json(&layout.session(), &self.session(to, windows))?;
        let pending = Pending {
            build: to.clone(),
            channel: Some(staged.build.channel),
            previous: self.running.clone(),
            launches: 0,
            revert: false,
            engined_changed: engine::engined_changed(&layout.app, &staged.app),
        };
        write_json(&layout.pending(), &pending)?;
        if let Err(error) = install::swap(&layout.app, &staged.app, &layout.previous()) {
            let _ = remove(&layout.pending());
            let _ = remove(&layout.session());
            return Err(error.into());
        }
        let mut state = self.state();
        state.previous = Some(self.running.clone());
        write_json(&layout.state(), &state)?;
        // The staged dir is empty now and the zip is installed; neither is needed again.
        let _ = staged.app.parent().map(fs::remove_dir_all);
        let _ = fs::remove_file(layout.downloads().join(&staged.build.manifest.zip));
        Ok(())
    }

    /// Returns the tag of the build gone back to.
    fn go_back(&self, windows: Vec<WindowState>) -> Result<String, UpdateError> {
        let layout = &self.layout;
        let previous = self.previous_build().ok_or(UpdateError::NoPreviousBuild)?;
        self.snapshot()?;
        write_json(&layout.session(), &self.session(&previous, windows))?;
        let pending = Pending {
            build: previous.clone(),
            channel: None,
            previous: self.running.clone(),
            launches: 0,
            revert: true,
            engined_changed: engine::engined_changed(&layout.app, &layout.previous()),
        };
        write_json(&layout.pending(), &pending)?;
        // The previous build steps aside so the one left can take its slot.
        let returning = layout.returning();
        let moved = returning.parent().map_or(Ok(()), fs::create_dir_all).and_then(|()| fs::rename(layout.previous(), &returning));
        if let Err(error) = moved.and_then(|()| install::swap(&layout.app, &returning, &layout.previous())) {
            if returning.is_dir() {
                let _ = fs::rename(&returning, layout.previous());
            }
            let _ = remove(&layout.pending());
            let _ = remove(&layout.session());
            return Err(error.into());
        }
        let mut state = self.state();
        state.skip(&self.running);
        state.previous = None;
        write_json(&layout.state(), &state)?;
        Ok(previous)
    }

    fn roll_back(&self, pending: &Pending) -> Result<Recovery, UpdateError> {
        let layout = &self.layout;
        if !layout.previous().is_dir() {
            remove(&layout.pending())?;
            return Err(UpdateError::NoPreviousBuild);
        }
        install::swap(&layout.app, &layout.previous(), &layout.leaving())?;
        let _ = fs::remove_dir_all(layout.leaving());
        write_json(&layout.state(), &pending.rolled_back(self.state()))?;
        let now = log::utc(SystemTime::now());
        let recovery = pending.recovery(now.clone());
        write_json(&layout.recovery(), &recovery)?;
        remove(&layout.pending())?;
        for record in pending.rollback_records(&now) {
            self.append(record);
        }
        Ok(recovery)
    }

    /// Relaunches the installed app, starts the watchdog if `watch`, and exits. A relaunch that fails is logged against
    /// `op` and returned, with no watchdog: this process is still running.
    fn restart(&self, op: Op, build: &str, watch: bool) -> Result<(), UpdateError> {
        if let Err(error) = self.parts.relaunch.relaunch(&self.layout.app) {
            let error = UpdateError::Io { cause: format!("relaunch: {error}") };
            self.note::<()>(op, Some(build), &Err(error.clone()));
            return Err(error);
        }
        // The next launch still rolls back a build that never confirms, so a watchdog that fails is only logged.
        if watch {
            if let Err(error) = self.watch() {
                self.note::<()>(op, Some(build), &Err(UpdateError::Io { cause: format!("watchdog: {error}") }));
            }
        }
        self.parts.relaunch.exit();
        Ok(())
    }

    /// Writes the watchdog for the launch-pending marker and starts it.
    fn watch(&self) -> io::Result<()> {
        let layout = &self.layout;
        let pending: Pending = read_json(&layout.pending()).ok_or_else(|| io::Error::other("no launch-pending marker"))?;
        let rolled_back = pending.rolled_back(self.state());
        let relaunch = watchdog::open_new(&layout.app);
        let script = watchdog::script(layout, &pending, &rolled_back, std::process::id(), watchdog::LIMIT_SECS, &relaunch)?;
        fs::write(layout.watchdog(), script)?;
        self.parts.relaunch.watch(&layout.watchdog())
    }

    fn snapshot(&self) -> Result<PathBuf, UpdateError> {
        let layout = &self.layout;
        Ok(snapshot::take(&layout.data, &layout.updates, &layout.snapshots(), &self.running, self.config.keep_snapshots, SystemTime::now())?)
    }

    fn session(&self, to: &str, windows: Vec<WindowState>) -> Session {
        Session { from: self.running.clone(), to: to.to_string(), time: log::utc(SystemTime::now()), windows }
    }

    fn state(&self) -> State {
        read_json(&self.layout.state()).unwrap_or_default()
    }

    fn note<T>(&self, op: Op, build: Option<&str>, result: &Result<T, UpdateError>) {
        let record = match result {
            Ok(_) => Record::now(op, build, Outcome::Ok, None),
            Err(error) => Record::now(op, build, Outcome::Failed, Some(error.cause())),
        };
        self.append(record);
    }

    /// A log that cannot be written must not stop an update, so its error is dropped here, on purpose.
    fn append(&self, record: Record) {
        let _ = log::append(&self.layout.log(), &record);
    }
}
