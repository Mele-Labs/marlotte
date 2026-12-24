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

#[cfg(test)]
extern crate self as marlotte_delivery;
#[cfg(test)]
#[path = "../tests/common/mod.rs"]
mod common;
#[cfg(test)]
mod kill;

/// After each step that changes something on disk. The kill tests end the process here.
#[cfg(not(test))]
pub(crate) fn step() {}
#[cfg(test)]
pub(crate) use kill::step;

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

pub use cli_link::{install_cli_link, CliLink};
pub use error::UpdateError;
pub use feed::{local_number, offer_here, run_number, Build, Change, Channel, Check, Checked, Http, Manifest, Rejected, Ureq};
pub use engine::{Engine, EngineRestart, BUNDLED_ENGINED};
pub use install::{Aside, Launch, OpenNew, Recovery, Relaunch, Session, WindowState};
pub use log::{Op, Outcome, Record};
pub use paths::{data_dir, installed_app, offers_dir, BUNDLE_ID, FEED, SIGNER_SHA1};
pub use store::{Since, Written};
pub use stage::{Codesign, Df, Disk, Downloaded, Staged, Verify};

use install::{read_json, remove, write_json, Pending, State};
use exchange::{Copy, Then, KEPT};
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
    pub since: Option<Since>,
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

    /// What going back would take. The Engine of the previous build cannot open data that a later one upgraded, so then
    /// the copy from before that comes back too.
    pub fn going_back(&self) -> Result<GoingBack, UpdateError> {
        let build = self.previous_build();
        let since = match self.earlier_data(build.as_deref().unwrap_or(&self.running))? {
            Some(copy) => Some(store::since(&copy.join(STORE), &self.live())?),
            None => None,
        };
        Ok(GoingBack { build, since })
    }

    /// As [`revert`](Self::revert), with the data from before the upgrade. `agreed` is the
    /// [`state`](Since::state) in which [`going_back`](Self::going_back) counted what was written since, which the person
    /// agreed to leave. It is set aside, never removed, and [`kept_data`](Self::kept_data) lists it. The Engine is
    /// stopped, and the build gone back to starts its own.
    pub fn revert_with_data(&self, windows: Vec<WindowState>, engine: &dyn Engine, agreed: &str) -> Result<(), UpdateError> {
        let result = self.go_back_with_data(windows, engine, agreed);
        self.note(Op::Revert, Some(&self.running), &result);
        let previous = result?;
        self.restart(Op::Revert, &previous, true)
    }

    /// After a build that upgraded the data failed to start and was rolled back: brings back the data from before it, as
    /// [`revert_with_data`](Self::revert_with_data) does. Then starts the Engine.
    pub fn return_data(&self, engine: &dyn Engine, agreed: &str) -> Result<(), UpdateError> {
        let copy = self.earlier_data(&self.running)?.ok_or_else(|| UpdateError::Io { cause: "the data is not from a later build".into() })?;
        self.exchange_data(&copy.join(STORE), &copy, engine, agreed)
    }

    /// The data set aside, by name, oldest first.
    pub fn kept_data(&self) -> Vec<String> {
        let kept = snapshot::list(&self.layout.kept()).unwrap_or_default();
        kept.iter().filter_map(|path| Some(path.file_name()?.to_str()?.to_string())).collect()
    }

    /// What is in the data now and not in the kept data `name`.
    pub fn written_beside(&self, name: &str) -> Result<Since, UpdateError> {
        Ok(store::since(&self.kept_named(name)?.join(KEPT), &self.live())?)
    }

    /// Puts the kept data `name` back, setting aside what is there now, then starts the Engine. `agreed` is the state in
    /// which [`written_beside`](Self::written_beside) counted. Data from a later build than the running one is refused.
    pub fn bring_back(&self, name: &str, engine: &dyn Engine, agreed: &str) -> Result<(), UpdateError> {
        let folder = self.kept_named(name)?;
        let copy = folder.join(KEPT);
        if store::schema(&copy)? > store::schema(&self.live())? {
            return Err(UpdateError::Io { cause: format!("{name} is from a later build; update first") });
        }
        self.exchange_data(&copy, &folder, engine, agreed)
    }

    /// Goes back to the kept previous build, and skips the one being left so it is never offered again. The build left
    /// is kept until the one gone back to confirms it started, so a rollback can still put it back. When the data has to go
    /// back too, this does nothing and says what was written since: see [`revert_with_data`](Self::revert_with_data).
    pub fn revert(&self, windows: Vec<WindowState>) -> Result<(), UpdateError> {
        let result = self.going_back().and_then(|back| match back.since {
            Some(since) => Err(UpdateError::WrittenSince(since)),
            None => self.go_back(windows, None),
        });
        self.note(Op::Revert, Some(&self.running), &result);
        let previous = result?;
        self.restart(Op::Revert, &previous, true)
    }

    /// Call first thing at launch, before any window opens. A new build's second launch without
    /// [`confirm_healthy`](Self::confirm_healthy) means its first did not start properly: the previous build is put
    /// back and relaunched, and the new one is skipped.
    ///
    /// It first ends what a kill cut short, and gives a build put back by a rollback the data it had. After an error, open
    /// no data and start no Engine.
    pub fn on_launch(&self) -> Result<Launch, UpdateError> {
        if let Err(error) = exchange::resume(&self.layout, &self.running) {
            // The live store is whole either way, and what came out stays where it is until this works.
            self.note::<()>(Op::Revert, Some(&self.running), &Err(error.into()));
        }
        let pending = read_json::<Pending>(&self.layout.pending());
        if let Some(pending) = pending.as_ref().filter(|pending| pending.build != self.running && pending.previous == self.running && pending.launches > 0) {
            // The rollback to this build was cut short once the builds had changed places.
            self.rolled_back(pending)?;
        }
        self.take_data_back()?;
        let Some(mut pending) = pending.filter(|pending| pending.build == self.running) else { return Ok(Launch::Normal) };
        if pending.launches == 0 {
            pending.launches = 1;
            write_json(&self.layout.pending(), &pending)?;
            return Ok(Launch::Pending);
        }
        let result = self.roll_back(&pending.previous);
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
        let _settling = self.settling()?;
        let Some(pending) = read_json::<Pending>(&self.layout.pending()).filter(|pending| pending.build == self.running) else {
            return Ok(());
        };
        if pending.revert {
            self.left(&pending.previous)?;
        }
        // The one step that settles it. What the marker says was set aside is from here on only kept.
        remove(&self.layout.pending())?;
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

    /// What the watchdog runs, from the previous build's own bundle, once a new build has stopped without confirming that it
    /// started: puts the previous build, which is this one, back and opens it. Nothing when that was settled meanwhile.
    pub fn roll_back_unconfirmed(&self) -> Result<Option<Recovery>, UpdateError> {
        if read_json::<Pending>(&self.layout.pending()).is_none_or(|pending| pending.previous != self.running) {
            return Ok(None);
        }
        let result = self.roll_back(&self.running);
        if let Err(error) = &result {
            self.note::<()>(Op::Recovered, Some(&self.running), &Err(error.clone()));
        }
        let recovery = result?;
        self.restart(Op::Recovered, &self.running, false)?;
        Ok(Some(recovery))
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
        self.state().previous.filter(|previous| *previous != self.running && self.layout.previous().is_dir())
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
        // When a build that failed upgraded the data, the running one cannot open it either, and the copy it can open stays.
        let before = self.earlier_data(&self.running)?.unwrap_or(before);
        write_json(&layout.session(), &self.session(to, windows))?;
        let pending = Pending {
            build: to.clone(),
            channel: Some(staged.build.channel),
            previous: self.running.clone(),
            launches: 0,
            revert: false,
            engined_changed: engine::engined_changed(&layout.app, &staged.app),
            aside: None,
            bundle: install::inode(&staged.app),
        };
        write_json(&layout.pending(), &pending)?;
        // True on both sides of the step below: until then the previous build is the running one, which is none.
        let mut state = self.state();
        state.previous = Some(self.running.clone());
        state.before = before.file_name().and_then(|name| name.to_str()).map(str::to_string);
        write_json(&layout.state(), &state)?;
        let previous = layout.previous();
        let moved = (|| {
            if previous.exists() {
                fs::remove_dir_all(&previous)?;
            }
            previous.parent().map_or(Ok(()), fs::create_dir_all)?;
            fs::rename(&staged.app, &previous)?;
            step();
            install::exchange(&layout.app, &previous).inspect_err(|_| {
                let _ = fs::rename(&previous, &staged.app);
            })
        })();
        if let Err(error) = moved {
            let _ = remove(&layout.pending());
            let _ = remove(&layout.session());
            return Err(error.into());
        }
        // The staged dir is empty now and the zip is installed; neither is needed again.
        let _ = staged.app.parent().map(fs::remove_dir_all);
        let _ = fs::remove_file(layout.downloads().join(&staged.build.manifest.zip));
        Ok(())
    }

    fn live(&self) -> PathBuf {
        self.layout.data.join(STORE)
    }

    /// The snapshot that `build` can open, when the data now has a later schema than it.
    fn earlier_data(&self, build: &str) -> Result<Option<PathBuf>, UpdateError> {
        let Some(before) = self.state().before.filter(|before| before.ends_with(&format!("-{build}"))) else { return Ok(None) };
        let now = store::schema(&self.live())?;
        let copy = self.layout.snapshots().join(&before);
        if !copy.is_dir() {
            return Err(UpdateError::Io { cause: format!("the copy {before} from before the update is gone") });
        }
        let was = store::schema(&copy.join(STORE))?;
        // With no store from before, the Engine of that build made none, and a new one is not in its way.
        Ok((was.is_some() && now > was).then_some(copy))
    }

    fn kept_named(&self, name: &str) -> Result<PathBuf, UpdateError> {
        if self.kept_data().iter().any(|kept| kept == name) {
            Ok(self.layout.kept().join(name))
        } else {
            Err(UpdateError::Io { cause: format!("no data named {name} is kept") })
        }
    }

    fn go_back_with_data(&self, windows: Vec<WindowState>, engine: &dyn Engine, agreed: &str) -> Result<String, UpdateError> {
        let previous = self.previous_build().ok_or(UpdateError::NoPreviousBuild)?;
        let from = self.earlier_data(&previous)?.ok_or_else(|| UpdateError::Io { cause: "the data does not have to go back".into() })?;
        let copy = from.join(STORE);
        self.with_engine_stopped(&copy, engine, agreed, |lock| {
            let then = Some(Then { build: previous.clone(), agreed: agreed.to_string() });
            let copy = Copy { store: &copy, from: &from, label: &self.running, then };
            let ready = exchange::prepare(&self.layout, lock, copy, SystemTime::now())?;
            // The builds first: the earlier one refuses later data, where the later one would upgrade earlier data.
            self.go_back(windows, Some(ready.aside.clone()))?;
            // If this fails, the earlier build opens, cannot use the data, and asks: see `return_data`.
            if let Err(error) = ready.swap() {
                self.note::<()>(Op::Revert, Some(&previous), &Err(error.into()));
            }
            Ok(())
        })?;
        Ok(previous)
    }

    fn exchange_data(&self, copy: &Path, from: &Path, engine: &dyn Engine, agreed: &str) -> Result<(), UpdateError> {
        self.with_engine_stopped(copy, engine, agreed, |lock| {
            let copy = Copy { store: copy, from, label: &self.running, then: None };
            Ok(exchange::prepare(&self.layout, lock, copy, SystemTime::now())?.swap()?)
        })?;
        engine.start().map_err(|cause| UpdateError::EngineRestartFailed { cause: format!("starting the Engine: {cause}") })
    }

    /// Stops the Engine and runs `then` with its lock, if the data is still in the state that was `agreed` to. When any of
    /// it fails, the Engine is started again.
    fn with_engine_stopped(&self, copy: &Path, engine: &dyn Engine, agreed: &str, then: impl FnOnce(fs::File) -> Result<(), UpdateError>) -> Result<(), UpdateError> {
        let live = self.live();
        let unchanged = || match store::state(&live)? {
            now if now == agreed => Ok(()),
            _ => Err(UpdateError::WrittenSince(store::since(copy, &live)?)),
        };
        unchanged()?;
        if let Ok(pid) = engine.pid() {
            engine.stop(pid).map_err(|cause| UpdateError::EngineRestartFailed { cause: format!("stopping Engine {pid}: {cause}") })?;
        }
        // One that did not answer may still be there, and nothing is started beside it.
        let lock = store::lock(&live)?;
        // Something may have been written up to the moment it stopped.
        let result = unchanged().and_then(|()| then(lock));
        if result.is_err() {
            let _ = engine.start();
        }
        result
    }

    /// Once the build gone back to never started and this one is back: takes back the data it had, if what took its place
    /// is still as it was put there. If something was written meanwhile, [`Recovery::aside`] stays and the person decides.
    fn take_data_back(&self) -> Result<(), UpdateError> {
        let Some(mut recovery) = self.recovery().filter(|recovery| recovery.restored == self.running) else { return Ok(()) };
        let Some(aside) = recovery.aside.take() else { return Ok(()) };
        let folder = self.layout.kept().join(&aside.kept);
        let (copy, live) = (folder.join(KEPT), self.live());
        // With nothing kept, the stores never changed places.
        if copy.exists() {
            let now = store::state(&live)?;
            if now == aside.state {
                let lock = store::lock(&live)?;
                let copy = Copy { store: &copy, from: &folder, label: &recovery.failed, then: None };
                exchange::prepare(&self.layout, lock, copy, SystemTime::now())?.swap()?;
            } else if now != store::state(&copy)? {
                return Ok(());
            }
        }
        Ok(write_json(&self.layout.recovery(), &recovery)?)
    }

    /// Returns the tag of the build gone back to.
    fn go_back(&self, windows: Vec<WindowState>, aside: Option<Aside>) -> Result<String, UpdateError> {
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
            aside,
            bundle: install::inode(&layout.previous()),
        };
        write_json(&layout.pending(), &pending)?;
        if let Err(error) = install::exchange(&layout.app, &layout.previous()) {
            let _ = remove(&layout.pending());
            let _ = remove(&layout.session());
            return Err(error.into());
        }
        // Confirming the build gone back to does this again, if it fails here.
        let _ = self.left(&self.running);
        Ok(previous)
    }

    /// `build` was reverted from: it is skipped, and nothing is kept for Revert.
    fn left(&self, build: &str) -> Result<(), UpdateError> {
        let mut state = self.state();
        state.skip(build);
        state.previous = None;
        Ok(write_json(&self.layout.state(), &state)?)
    }

    /// Puts `previous` back, whoever asks first: the watchdog and the new build's next launch can both.
    fn roll_back(&self, previous: &str) -> Result<Recovery, UpdateError> {
        let layout = &self.layout;
        let _settling = self.settling()?;
        let Some(mut pending) = read_json::<Pending>(&layout.pending()).filter(|pending| pending.previous == previous) else {
            // The other one has done it, or the new build confirmed after all.
            return self.recovery().filter(|recovery| recovery.restored == previous).ok_or(UpdateError::NoPreviousBuild);
        };
        let installed = pending.installed(&layout.app);
        if installed && !layout.previous().is_dir() {
            remove(&layout.pending())?;
            return Err(UpdateError::NoPreviousBuild);
        }
        if pending.launches == 0 {
            // Seen by the build put back, if this is cut short: see `on_launch`.
            pending.launches = 1;
            write_json(&layout.pending(), &pending)?;
        }
        if installed {
            install::exchange(&layout.app, &layout.previous())?;
        }
        self.rolled_back(&pending)
    }

    fn settling(&self) -> Result<fs::File, UpdateError> {
        fs::create_dir_all(&self.layout.updates)?;
        let lock = fs::OpenOptions::new().create(true).truncate(false).write(true).open(self.layout.settling())?;
        lock.lock()?;
        Ok(lock)
    }

    /// What follows once the builds have changed places.
    fn rolled_back(&self, pending: &Pending) -> Result<Recovery, UpdateError> {
        let layout = &self.layout;
        write_json(&layout.state(), &pending.rolled_back(self.state()))?;
        let now = log::utc(SystemTime::now());
        let recovery = pending.recovery(now.clone());
        write_json(&layout.recovery(), &recovery)?;
        let _ = fs::remove_dir_all(layout.previous());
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
        let script = watchdog::script(layout, std::process::id(), watchdog::LIMIT_SECS);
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
