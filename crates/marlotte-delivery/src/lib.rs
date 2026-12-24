//! The engine half of Marlotte's in-app updater: read the Releases feed for a channel, download and verify a build,
//! snapshot this Mac's data, swap the app and relaunch, revert, and roll back a build that does not start. Each step is
//! appended to an operation log. No UI lives here.
//!
//! The network, the disk-space probe, the signature check and the relaunch are [`Parts`], so tests pass fakes and
//! never touch /Applications, the network or a window.

mod cli_link;
mod error;
mod exchange;
mod feed;
mod engine;
pub mod helper;
mod install;
mod log;
mod paths;
mod snapshot;
mod stage;
mod store;
mod watchdog;

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

pub use cli_link::{install_cli_link, CliLink};
pub use error::UpdateError;
pub use feed::{local_number, offer_here, run_number, Build, Channel, Check, Checked, Http, Manifest, Rejected, Ureq};
pub use engine::{Engine, EngineRestart, BUNDLED_ENGINED};
pub use install::{Launch, OpenNew, Recovery, Relaunch, Session, WindowState};
pub use log::{Op, Outcome, Record};
pub use paths::{data_dir, installed_app, offers_dir, BUNDLE_ID, FEED, SIGNER_SHA1};
pub use store::Written;
pub use stage::{Codesign, Df, Disk, Downloaded, Staged, Verify};

use install::{read_json, remove, write_json, Pending, State};
use paths::Layout;
use snapshot::Keep;
use store::STORE;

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

/// What going back to the previous build takes, for the person to confirm.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GoingBack {
    /// The build Revert goes back to. None when none is kept.
    pub build: Option<String>,
    /// Set when the data has to go back too: what was written since, which is set aside.
    pub written: Option<Written>,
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
    /// and those published. Local reads only this Mac, and compares only builds made on it.
    pub fn check(&self, channel: Channel) -> Result<Check, UpdateError> {
        let result = match run_number(&self.running) {
            _ if channel == Channel::Preview && self.running != "dev" => self.previews(),
            _ if channel == Channel::Local => Ok(feed::local_builds(&self.layout.offers(), &self.running, &self.state().skipped)),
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

    /// What going back would take. The Engine of the previous build cannot open data that the running one upgraded, so
    /// then the copy from before the switch comes back too.
    pub fn going_back(&self) -> Result<GoingBack, UpdateError> {
        let written = match self.earlier_data()? {
            Some(copy) => Some(store::written(&copy.join(STORE), &self.layout.data.join(STORE))?),
            None => None,
        };
        Ok(GoingBack { build: self.previous_build(), written })
    }

    /// As [`revert`](Self::revert), with the data from before the switch. `agreed` is what
    /// [`going_back`](Self::going_back) said was written since and the person agreed to leave. It is set aside, never
    /// removed, and [`kept_data`](Self::kept_data) lists it. The Engine is stopped, and the build gone back to starts its
    /// own.
    pub fn revert_with_data(&self, windows: Vec<WindowState>, engine: &dyn Engine, agreed: Written) -> Result<(), UpdateError> {
        let result = self.go_back_with_data(windows, engine, agreed);
        self.note(Op::Revert, Some(&self.running), &result);
        let previous = result?;
        self.restart(Op::Revert, &previous, true)
    }

    /// After a build that upgraded the data failed to start and was rolled back: brings back the data from before it, as
    /// [`revert_with_data`](Self::revert_with_data) does. Then starts the Engine.
    pub fn return_data(&self, engine: &dyn Engine, agreed: Written) -> Result<(), UpdateError> {
        let copy = self.earlier_data()?.ok_or_else(|| UpdateError::Io { cause: "the data is not from a later build".into() })?;
        self.exchange_data(&copy, engine, agreed)?;
        let mut state = self.state();
        state.before = None;
        Ok(write_json(&self.layout.state(), &state)?)
    }

    /// The data set aside, by name, oldest first.
    pub fn kept_data(&self) -> Vec<String> {
        let kept = snapshot::list(&self.layout.kept()).unwrap_or_default();
        kept.iter().filter_map(|path| Some(path.file_name()?.to_str()?.to_string())).collect()
    }

    /// What is in the data now and not in the kept data `name`.
    pub fn written_beside(&self, name: &str) -> Result<Written, UpdateError> {
        Ok(store::written(&self.kept_named(name)?.join(STORE), &self.layout.data.join(STORE))?)
    }

    /// Puts the kept data `name` back, setting aside what is there now, then starts the Engine. `agreed` is what
    /// [`written_beside`](Self::written_beside) said. Data from a later build than the running one is refused.
    pub fn bring_back(&self, name: &str, engine: &dyn Engine, agreed: Written) -> Result<(), UpdateError> {
        let copy = self.kept_named(name)?;
        if store::schema(&copy.join(STORE))? > store::schema(&self.layout.data.join(STORE))? {
            return Err(UpdateError::Io { cause: format!("{name} is from a later build; update first") });
        }
        self.exchange_data(&copy, engine, agreed)
    }

    /// Goes back to the kept previous build, and skips the one being left so it is never offered again. The build left
    /// is kept until the one gone back to confirms it started, so a rollback can still put it back. When the data has to go
    /// back too, this does nothing and says what was written since: see [`revert_with_data`](Self::revert_with_data).
    pub fn revert(&self, windows: Vec<WindowState>) -> Result<(), UpdateError> {
        let result = self.going_back().and_then(|back| match back.written {
            Some(written) => Err(UpdateError::WrittenSince(written)),
            None => self.go_back(windows),
        });
        self.note(Op::Revert, Some(&self.running), &result);
        let previous = result?;
        self.restart(Op::Revert, &previous, true)
    }

    /// Call first thing at launch, before any window opens. A new build's second launch without
    /// [`confirm_healthy`](Self::confirm_healthy) means its first did not start properly: the previous build is put
    /// back and relaunched, and the new one is skipped.
    ///
    /// It first finishes an exchange of the data that was cut short. After an error, open no data: some may be aside.
    pub fn on_launch(&self) -> Result<Launch, UpdateError> {
        exchange::resume(&self.layout, &self.running, SystemTime::now())?;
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
        remove(&self.layout.returned())?;
        if pending.engined_changed {
            fs::write(self.layout.engined_changed(), "")?;
        }
        if pending.revert {
            let _ = fs::remove_dir_all(self.layout.previous());
        }
        Ok(())
    }

    /// Call after [`confirm_healthy`](Self::confirm_healthy), off the main thread, as it can wait several seconds.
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
        let mut found = feed::local_offers(&self.layout.offers(), Channel::Preview, &self.running, &skipped);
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
        let before = self.snapshot()?;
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
        state.before = before.file_name().and_then(|name| name.to_str()).map(str::to_string);
        write_json(&layout.state(), &state)?;
        // The staged dir is empty now and the zip is installed; neither is needed again.
        let _ = staged.app.parent().map(fs::remove_dir_all);
        let _ = fs::remove_file(layout.downloads().join(&staged.build.manifest.zip));
        Ok(())
    }

    /// The snapshot from before the switch, when the data now has another schema than it.
    fn earlier_data(&self) -> Result<Option<PathBuf>, UpdateError> {
        let Some(before) = self.state().before else { return Ok(None) };
        let now = store::schema(&self.layout.data.join(STORE))?;
        let copy = self.layout.snapshots().join(&before);
        if !copy.is_dir() {
            return Err(UpdateError::Io { cause: format!("the copy {before} from before the update is gone") });
        }
        let was = store::schema(&copy.join(STORE))?;
        // With no store from before, the Engine of that build made none, and a new one is not in its way.
        Ok((was.is_some() && now.is_some() && was != now).then_some(copy))
    }

    fn kept_named(&self, name: &str) -> Result<PathBuf, UpdateError> {
        if self.kept_data().iter().any(|kept| kept == name) {
            Ok(self.layout.kept().join(name))
        } else {
            Err(UpdateError::Io { cause: format!("no data named {name} is kept") })
        }
    }

    fn go_back_with_data(&self, windows: Vec<WindowState>, engine: &dyn Engine, agreed: Written) -> Result<String, UpdateError> {
        let layout = &self.layout;
        let previous = self.previous_build().ok_or(UpdateError::NoPreviousBuild)?;
        let copy = self.earlier_data()?.ok_or_else(|| UpdateError::Io { cause: "the data does not have to go back".into() })?;
        self.with_engine_stopped(&copy, engine, agreed, || {
            // Written down before the builds change places, so whichever is there after a crash knows what to do.
            let exchange = exchange::prepare(layout, &copy, &previous, &self.running, SystemTime::now())?;
            if let Err(error) = self.go_back(windows) {
                exchange::cancel(layout)?;
                return Err(error);
            }
            // The next launch finishes what fails here, before it opens any data.
            let finished = exchange::finish(layout, exchange).map_err(UpdateError::from);
            if finished.is_err() {
                self.note(Op::Revert, Some(&previous), &finished);
            }
            Ok(())
        })?;
        Ok(previous)
    }

    fn exchange_data(&self, copy: &Path, engine: &dyn Engine, agreed: Written) -> Result<(), UpdateError> {
        self.with_engine_stopped(copy, engine, agreed, || {
            let exchange = exchange::prepare(&self.layout, copy, &self.running, &self.running, SystemTime::now())?;
            Ok(exchange::finish(&self.layout, exchange)?)
        })?;
        engine.start().map_err(|cause| UpdateError::EngineRestartFailed { cause: format!("starting the Engine: {cause}") })
    }

    /// Stops the Engine and runs `then`, if what the data holds beyond `copy` is still what was `agreed`. When any of it
    /// fails, the Engine is started again.
    fn with_engine_stopped(&self, copy: &Path, engine: &dyn Engine, agreed: Written, then: impl FnOnce() -> Result<(), UpdateError>) -> Result<(), UpdateError> {
        let unchanged = || match store::written(&copy.join(STORE), &self.layout.data.join(STORE))? {
            now if now == agreed => Ok(()),
            now => Err(UpdateError::WrittenSince(now)),
        };
        unchanged()?;
        if let Ok(pid) = engine.pid() {
            engine.stop(pid).map_err(|cause| UpdateError::EngineRestartFailed { cause: format!("stopping Engine {pid}: {cause}") })?;
        }
        // One that did not answer may still be there, and nothing is started beside it.
        exchange::engine_stopped(&self.layout)?;
        // Something may have been written up to the moment it stopped.
        let result = unchanged().and_then(|()| then());
        if result.is_err() {
            let _ = engine.start();
        }
        result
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
        state.before = None;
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
        let before = self.state().before;
        let keep = Keep { newest: self.config.keep_snapshots, needed: before.as_deref() };
        Ok(snapshot::take(&layout.data, &layout.updates, &layout.snapshots(), &self.running, keep, SystemTime::now())?)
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
