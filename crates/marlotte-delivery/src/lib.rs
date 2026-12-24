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
mod left;
mod log;
mod older;
mod paths;
mod snapshot;
mod stage;
mod standing;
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

use std::cell::RefCell;
use std::fs;
use std::io;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

pub use cli_link::{install_cli_link, CliLink};
pub use error::UpdateError;
pub use feed::{local_number, offer_here, run_number, Build, Change, Channel, Check, Checked, Http, Manifest, Rejected, Ureq};
pub use engine::{Engine, EngineRestart, EngineStart, BUNDLED_ENGINED};
pub use install::{Ahead, Aside, Launch, OpenNew, Recovery, Relaunch, Session, WindowState};
pub use log::{Op, Outcome, Record};
pub use older::{Older, StepDown};
pub use paths::{data_dir, installed_app, offers_dir, BUNDLE_ID, DESKTOP_ID, FEED, SIGNER_SHA1};
pub use store::{Since, Written};
pub use stage::{Codesign, Df, Disk, Downloaded, Staged, Verify};

use install::{read_json, remove, write_json, Pending, SetAside, State};
use exchange::{Copy, Then, KEPT};
use older::Candidate;
use paths::Layout;
use snapshot::Keep;
use standing::Standing;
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
    pub older: Box<dyn Older>,
}

impl Parts {
    /// The real network, `df`, `codesign`, `open -n` and `marlotte-fleetd rollback`.
    pub fn system() -> Self {
        Self { http: Box::new(Ureq), disk: Box::new(Df), verify: Box::new(Codesign), relaunch: Box::new(OpenNew::default()), older: Box::new(StepDown) }
    }
}

/// What going back to the previous build takes, for the person to confirm.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GoingBack {
    /// The build Revert goes back to. None when none is kept.
    pub build: Option<String>,
    /// Set when the data has to go back too: what the older build has no place for, which is set aside.
    pub since: Option<Since>,
}

pub struct Updater {
    config: Config,
    layout: Layout,
    running: String,
    parts: Parts,
    /// The bundle at the app's place when this was made, which is the running one.
    bundle: Option<u64>,
    updating: RefCell<Option<fs::File>>,
    settling: RefCell<Option<fs::File>>,
}

/// A lock this updater holds until this is dropped. None when it held it already.
#[must_use]
pub struct Held<'a>(Option<&'a RefCell<Option<fs::File>>>);

impl Drop for Held<'_> {
    fn drop(&mut self) {
        // By name, as closing it can leave the lock with a program that is just being started: see [`store::Lock`].
        if let Some(lock) = self.0.and_then(RefCell::take) {
            let _ = lock.unlock();
        }
    }
}

impl Updater {
    /// `running` is the running build's release tag, such as `build-60-a681ef3`, or `dev`.
    pub fn new(config: Config, running: impl Into<String>, parts: Parts) -> Self {
        let layout = Layout::new(&config.data_dir, &config.app);
        let bundle = install::inode(&layout.app);
        Self { config, layout, running: running.into(), parts, bundle, updating: RefCell::default(), settling: RefCell::default() }
    }

    /// Keeps every other helper from replacing the app or its data until the answer is dropped. Take it before a download:
    /// two helpers would unpack into one folder. An error when another has it, or when the last update is not settled.
    pub fn begin(&self) -> Result<Held<'_>, UpdateError> {
        self.sound()?;
        let held = self.hold(&self.updating, &self.layout.updating(), false)?;
        self.settled()?;
        Ok(held)
    }

    /// [`begin`](Self::begin), and the lock that a launch waits for. Take it before the app is asked to quit: one that is
    /// opened again meanwhile then sees what became of it.
    pub fn take_over(&self) -> Result<(Held<'_>, Held<'_>), UpdateError> {
        let held = (self.begin()?, self.settling()?);
        self.settled()?;
        Ok(held)
    }

    /// An error unless the running build is the installed one, with no update to settle.
    fn settled(&self) -> Result<(), UpdateError> {
        if self.layout.pending().exists() || self.bundle != install::inode(&self.layout.app) {
            return Err(UpdateError::UnderWay);
        }
        Ok(())
    }

    fn settling(&self) -> Result<Held<'_>, UpdateError> {
        self.hold(&self.settling, &self.layout.settling(), true)
    }

    fn hold<'a>(&self, held: &'a RefCell<Option<fs::File>>, path: &Path, wait: bool) -> Result<Held<'a>, UpdateError> {
        if held.borrow().is_some() {
            return Ok(Held(None));
        }
        fs::create_dir_all(&self.layout.updates)?;
        let lock = fs::OpenOptions::new().create(true).truncate(false).write(true).open(path)?;
        if wait {
            lock.lock()?;
        } else {
            match lock.try_lock() {
                Ok(()) => {}
                Err(fs::TryLockError::WouldBlock) => return Err(UpdateError::UnderWay),
                Err(fs::TryLockError::Error(error)) => return Err(error.into()),
            }
        }
        *held.borrow_mut() = Some(lock);
        Ok(Held(Some(held)))
    }

    /// An error when the store cannot change places with a copy in one step, said before anyone is asked anything.
    fn sound(&self) -> Result<(), UpdateError> {
        let refuse = |path: &Path, why: &str| Err(UpdateError::Io { cause: format!("{} {why}; nothing was changed", path.display()) });
        let (live, updates) = (self.live(), &self.layout.updates);
        let home = live.parent().unwrap_or(&self.layout.data).to_path_buf();
        for path in [updates, &home, &live] {
            if path.symlink_metadata().is_ok_and(|meta| meta.is_symlink()) {
                return refuse(path, "is a link, and Marlotte's data has to be there itself");
            }
        }
        let disk = |path: &Path| fs::metadata(path).ok().map(|meta| meta.dev());
        // One that is not there yet is made on the disk of the folder it goes in.
        match (disk(updates).or_else(|| disk(&self.layout.data)), disk(&live).or_else(|| disk(&home))) {
            (Some(one), Some(other)) if one != other => refuse(updates, "is on another disk than Marlotte's data"),
            _ => self.one_name(),
        }
    }

    /// An error while an Engine rollback that somebody ran on this home is only half done.
    fn one_name(&self) -> Result<(), UpdateError> {
        let live = self.live();
        if fs::metadata(&live).is_ok_and(|meta| meta.nlink() > 1) {
            let cause = format!("a rollback of Marlotte's data was stopped halfway: {} has a second name. Nothing is lost. Run the same marlotte-fleetd rollback again to finish it, then open Marlotte", live.display());
            return Err(UpdateError::Io { cause });
        }
        Ok(())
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
        let held = self.take_over();
        let result = held.as_ref().map_err(Clone::clone).and_then(|_| self.install(staged, windows));
        self.note(Op::Install, Some(&staged.build.tag), &result);
        result?;
        self.restart(Op::Install, &staged.build.tag, true)
    }

    /// What going back would take. The Engine of the previous build cannot open data that a later one upgraded, so then
    /// the data goes back too. This makes the store that would go in, to count what it lacks: ask when the person does.
    pub fn going_back(&self) -> Result<GoingBack, UpdateError> {
        let build = self.previous_build();
        let since = match self.earlier_data(build.as_deref().unwrap_or(&self.running))? {
            Some(copy) => {
                let _alone = self.begin()?;
                let since = self.candidate(&copy).map(|candidate| candidate.since);
                let _ = older::clear(&self.layout);
                Some(since?)
            }
            None => None,
        };
        Ok(GoingBack { build, since })
    }

    /// Whether the data has to go back before the previous build or, after a failed update, this one can open it. It reads
    /// two numbers. [`going_back`](Self::going_back) says what that leaves.
    pub fn data_goes_back(&self) -> Result<bool, UpdateError> {
        Ok(self.earlier_data(self.previous_build().as_deref().unwrap_or(&self.running))?.is_some())
    }

    /// The store that goes in for `copy`'s build. The Engine that wrote the data makes it: the running build's or, after
    /// that one failed and was rolled back, the failed build's, which is kept for this.
    fn candidate(&self, copy: &Path) -> Result<Candidate, UpdateError> {
        let bundle = if self.previous_build().is_some() { self.layout.app.clone() } else { self.layout.previous() };
        older::candidate(&self.layout, &*self.parts.older, &bundle.join(BUNDLED_ENGINED), copy)
    }

    /// As [`revert`](Self::revert), with the data taken back too. `agreed` is the
    /// [`state`](Since::state) in which [`going_back`](Self::going_back) counted what was written since, which the person
    /// agreed to leave. It is set aside, never removed, and [`kept_data`](Self::kept_data) lists it. The Engine is
    /// stopped, and the build gone back to starts its own.
    pub fn revert_with_data(&self, windows: Vec<WindowState>, engine: &dyn Engine, agreed: &str) -> Result<(), UpdateError> {
        let held = self.take_over();
        let result = held.as_ref().map_err(Clone::clone).and_then(|_| self.go_back_with_data(windows, engine, agreed));
        self.note(Op::Revert, Some(&self.running), &result);
        let previous = result?;
        self.restart(Op::Revert, &previous, true)
    }

    /// After a build that upgraded the data failed to start and was rolled back: takes the data back to what this build
    /// opens, as [`revert_with_data`](Self::revert_with_data) does. Then starts the Engine.
    pub fn return_data(&self, engine: &dyn Engine, agreed: &str) -> Result<(), UpdateError> {
        let _held = self.take_over()?;
        let copy = self.earlier_data(&self.running)?.ok_or_else(|| UpdateError::Io { cause: "the data is not from a later build".into() })?;
        let ask = || Ok(self.candidate(&copy)?.since);
        self.with_engine_stopped(engine, agreed, &ask, |lock| {
            let candidate = self.agreed(&copy, agreed)?;
            self.exchange_data(&candidate.store, &candidate.from, lock)
        })?;
        let _ = older::clear(&self.layout);
        // Kept for its Engine, which has done its work.
        if self.state().previous.is_none() {
            let _ = fs::remove_dir_all(self.layout.previous());
        }
        started(engine)
    }

    /// The store that goes in, if it leaves what was `agreed` to.
    fn agreed(&self, copy: &Path, agreed: &str) -> Result<Candidate, UpdateError> {
        let candidate = self.candidate(copy)?;
        if candidate.since.state != agreed {
            return Err(UpdateError::WrittenSince(candidate.since));
        }
        if let Some(why) = &candidate.why {
            self.append(Record::now(Op::Revert, Some(&self.running), Outcome::Ok, Some(format!("the copy from before the update goes in whole: {why}"))));
        }
        Ok(candidate)
    }

    /// The data set aside, by name, oldest first.
    pub fn kept_data(&self) -> Vec<String> {
        let kept = snapshot::list(&self.layout.kept()).unwrap_or_default();
        kept.iter().filter_map(|path| Some(path.file_name()?.to_str()?.to_string())).collect()
    }

    /// Whether the running build can open the kept data `name`: it wrote it, or it is no later than the data it has now.
    pub fn opens(&self, name: &str) -> Result<bool, UpdateError> {
        Ok(self.aside().as_deref() == Some(name) || store::schema(&self.kept_named(name)?.join(KEPT))? <= store::schema(&self.live())?)
    }

    /// What is in the data now and not in the kept data `name`.
    pub fn written_beside(&self, name: &str) -> Result<Since, UpdateError> {
        Ok(store::since(&self.kept_named(name)?.join(KEPT), &self.live())?)
    }

    /// Puts the kept data `name` back, setting aside what is there now, then starts the Engine. `agreed` is the state in
    /// which [`written_beside`](Self::written_beside) counted. Data from a later build than the running one is refused.
    pub fn bring_back(&self, name: &str, engine: &dyn Engine, agreed: &str) -> Result<(), UpdateError> {
        let _held = self.take_over()?;
        let folder = self.kept_named(name)?;
        let copy = folder.join(KEPT);
        if !self.opens(name)? {
            return Err(UpdateError::Io { cause: format!("{name} is from a later build; update first") });
        }
        self.with_engine_stopped(engine, agreed, &|| self.written_beside(name), |lock| self.exchange_data(&copy, &folder, lock))?;
        if self.aside().as_deref() == Some(name) {
            self.nothing_aside()?;
        }
        started(engine)
    }

    /// The data that a way back set aside, when the build gone back to did not start, by its name in
    /// [`kept_data`](Self::kept_data). It is named until it is in use again, whether or not the message is dismissed.
    pub fn aside(&self) -> Option<String> {
        let aside = self.state().aside.filter(|aside| aside.build == self.running)?.aside.kept;
        self.layout.kept().join(&aside).join(KEPT).is_file().then_some(aside)
    }

    fn nothing_aside(&self) -> Result<(), UpdateError> {
        let state = State { aside: None, ..self.state() };
        Ok(write_json(&self.layout.state(), &state)?)
    }

    /// Goes back to the kept previous build, and skips the one being left so it is never offered again. The build left
    /// is kept until the one gone back to confirms it started, so a rollback can still put it back. When the data has to go
    /// back too, this does nothing and says what was written since: see [`revert_with_data`](Self::revert_with_data).
    pub fn revert(&self, windows: Vec<WindowState>) -> Result<(), UpdateError> {
        let held = self.take_over();
        let result = held.as_ref().map_err(Clone::clone).and_then(|_| self.going_back()).and_then(|back| match back.since {
            Some(since) => Err(UpdateError::WrittenSince(since)),
            None => self.go_back(windows, None),
        });
        self.note(Op::Revert, Some(&self.running), &result);
        let previous = result?;
        self.restart(Op::Revert, &previous, true)
    }

    /// What [`on_launch`](Self::on_launch) has before it, without doing any of it or waiting for anyone. The app asks first, so
    /// that it can say so in a window: putting a build or its data back can take a minute.
    pub fn ahead(&self) -> Result<Ahead, UpdateError> {
        let back = |revert| if revert { Ahead::Return } else { Ahead::Back };
        let _settling = match self.hold(&self.settling, &self.layout.settling(), false) {
            Err(UpdateError::UnderWay) => return Ok(Ahead::Busy),
            held => held?,
        };
        if self.bundle != install::inode(&self.layout.app) {
            return Ok(Ahead::Clear);
        }
        if let Some(pending) = read_json::<Pending>(&self.layout.pending()) {
            return Ok(match Standing::of(&pending, &self.layout, &self.running) {
                Standing::Opened | Standing::Undoing if self.running != pending.previous => back(pending.revert),
                Standing::Undone => back(pending.revert),
                _ => Ahead::Clear,
            });
        }
        // Data that goes back at this start. Once anything was written it stays aside, and no start takes long over it.
        let goes = match (self.aside(), self.state().aside) {
            (Some(_), Some(SetAside { aside, .. })) => store::state(&self.live())? == aside.state,
            _ => false,
        };
        Ok(if goes { Ahead::Return } else { Ahead::Clear })
    }

    /// Call first thing at launch, before any window opens. A new build's second launch without
    /// [`confirm_healthy`](Self::confirm_healthy) means its first did not start properly: the previous build is put
    /// back and relaunched, and the new one is skipped.
    ///
    /// It first ends what a kill cut short, state by state as the table in `src/standing.rs` has it, and gives a build put
    /// back by a rollback the data it had. After an error, open no data and start no Engine.
    pub fn on_launch(&self) -> Result<Launch, UpdateError> {
        let _settling = self.settling()?;
        if self.bundle != install::inode(&self.layout.app) {
            // Another program settled it while this one waited.
            return Ok(self.recovery().filter(|recovery| recovery.failed == self.running).map_or(Launch::Replaced, Launch::RolledBack));
        }
        let launch = self.settle()?;
        if matches!(launch, Launch::RolledBack(_) | Launch::Replaced) {
            return Ok(launch);
        }
        if let Err(error) = exchange::resume(&self.layout, &self.running) {
            // The live store is whole either way, and what came out stays where it is until this works.
            self.note::<()>(Op::Revert, Some(&self.running), &Err(error.into()));
        }
        let _ = older::clear(&self.layout);
        self.one_name()?;
        self.take_data_back()?;
        Ok(launch)
    }

    /// One row of the table each.
    fn settle(&self) -> Result<Launch, UpdateError> {
        let layout = &self.layout;
        let Some(mut pending) = read_json::<Pending>(&layout.pending()) else { return Ok(Launch::Normal) };
        match Standing::of(&pending, layout, &self.running) {
            Standing::Waiting => {
                let _ = remove(&layout.session());
                let _ = fs::remove_dir_all(layout.staging(&pending.build));
                remove(&layout.pending())?;
            }
            Standing::Placed | Standing::Opened | Standing::Undoing if self.running == pending.previous => return Ok(Launch::Replaced),
            Standing::Placed => {
                self.placed(&pending)?;
                pending.launches = 1;
                write_json(&layout.pending(), &pending)?;
                return Ok(Launch::Pending);
            }
            Standing::Opened | Standing::Undoing => {
                let previous = pending.previous.clone();
                let result = self.roll_back(pending);
                if let Err(error) = &result {
                    self.note::<()>(Op::Recovered, Some(&previous), &Err(error.clone()));
                }
                let recovery = result?;
                self.restart(Op::Recovered, &recovery.restored, false)?;
                return Ok(Launch::RolledBack(recovery));
            }
            Standing::Undone => {
                self.rolled_back(&pending)?;
            }
            Standing::Another => {
                if let Some(state) = pending.set_aside(self.state()) {
                    write_json(&layout.state(), &state)?;
                }
                remove(&layout.pending())?;
            }
        }
        Ok(Launch::Normal)
    }

    /// What follows the exchange that installed `pending.build`, as often as it is asked: the build that was running goes in
    /// the previous slot, and the state says so.
    fn placed(&self, pending: &Pending) -> Result<(), UpdateError> {
        let layout = &self.layout;
        let (staged, previous) = (layout.staged(&pending.build), layout.previous());
        if pending.left.is_some() && install::inode(&staged) == pending.left {
            if previous.exists() {
                install::exchange(&staged, &previous)?;
            } else {
                previous.parent().map_or(Ok(()), fs::create_dir_all)?;
                fs::rename(&staged, &previous)?;
                step();
            }
        }
        let was = self.state();
        let mut state = was.clone();
        if pending.revert {
            state.skip(&pending.previous);
            state.previous = None;
        } else {
            state.previous = Some(pending.previous.clone());
            state.before = pending.before.clone().or(state.before);
        }
        if state != was {
            write_json(&layout.state(), &state)?;
        }
        // Empty by now, or it holds a build that is no longer kept.
        let _ = fs::remove_dir_all(layout.staging(&pending.build));
        Ok(())
    }

    /// The running build has started and is healthy: clears its launch-pending marker, after a revert removes the
    /// build reverted from, and leaves [`restart_engine`](Self::restart_engine) to act when the switch changed Engine.
    pub fn confirm_healthy(&self) -> Result<(), UpdateError> {
        if !self.layout.pending().exists() {
            return Ok(());
        }
        let _settling = self.settling()?;
        let Some(pending) = read_json::<Pending>(&self.layout.pending()).filter(|pending| pending.build == self.running) else {
            return Ok(());
        };
        if !matches!(Standing::of(&pending, &self.layout, &self.running), Standing::Placed | Standing::Opened) {
            return Ok(());
        }
        self.placed(&pending)?;
        if pending.engined_changed {
            fs::write(self.layout.engined_changed(), "")?;
            step();
        }
        // The one step that settles it. What the marker says was set aside is from here on only kept.
        remove(&self.layout.pending())?;
        // While the data is still the later build's, its Engine is the one that can take it back: see `candidate`.
        if pending.revert && self.earlier_data(&self.running).is_ok_and(|copy| copy.is_none()) {
            let _ = fs::remove_dir_all(self.layout.previous());
            step();
        }
        Ok(())
    }

    /// Writes down that this build has just started its Engine as process `pid`, for a later build to know it by.
    pub fn engine_started(&self, pid: u32) -> Result<(), UpdateError> {
        left::record(&self.layout, &self.running, pid)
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

    /// What the watchdog runs, from the previous build's own bundle, once a new build has stopped without confirming that it
    /// started: puts the previous build, which is this one, back and opens it. Nothing when that was settled meanwhile.
    pub fn roll_back_unconfirmed(&self) -> Result<Option<Recovery>, UpdateError> {
        let _settling = self.settling()?;
        let layout = &self.layout;
        let Some(pending) = read_json::<Pending>(&layout.pending()).filter(|pending| pending.previous == self.running) else { return Ok(None) };
        // This runs beside the installed build, which is taken to be the new one unless the inodes say otherwise.
        let result = match Standing::of(&pending, layout, &pending.build) {
            Standing::Placed | Standing::Opened | Standing::Undoing => self.roll_back(pending),
            Standing::Undone => self.rolled_back(&pending),
            Standing::Waiting | Standing::Another => return Ok(None),
        };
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

    /// The window has opened for this recovery by itself. It is told until it is dismissed, and the next one starts anew.
    pub fn recovery_seen(&self) -> Result<(), UpdateError> {
        match self.recovery() {
            Some(recovery) if !recovery.seen => Ok(write_json(&self.layout.recovery(), &Recovery { seen: true, ..recovery })?),
            _ => Ok(()),
        }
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
            left: self.bundle,
            before: before.file_name().and_then(|name| name.to_str()).map(str::to_string),
            undoing: false,
        };
        self.exchange_builds(&pending, &staged.app)?;
        let _ = fs::remove_file(layout.downloads().join(&staged.build.manifest.zip));
        Ok(())
    }

    /// Puts the bundle at `with` in the app's place, with `pending` written before it.
    fn exchange_builds(&self, pending: &Pending, with: &Path) -> Result<(), UpdateError> {
        let layout = &self.layout;
        write_json(&layout.pending(), pending)?;
        if let Err(error) = install::exchange(&layout.app, with) {
            let _ = remove(&layout.pending());
            let _ = remove(&layout.session());
            return Err(error.into());
        }
        // The new build is installed whatever comes of this, and its launch does it again.
        if let Err(error) = self.placed(pending) {
            self.note::<()>(Op::Install, Some(&pending.build), &Err(error));
        }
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
        let ask = || Ok(self.candidate(&from)?.since);
        self.with_engine_stopped(engine, agreed, &ask, |lock| {
            let candidate = self.agreed(&from, agreed)?;
            let then = Some(Then { build: previous.clone(), agreed: older::live_state(agreed).to_string() });
            let copy = Copy { store: &candidate.store, from: &candidate.from, label: &self.running, then };
            let ready = exchange::prepare(&self.layout, lock, copy, SystemTime::now())?;
            // The builds first: the earlier one refuses later data, where the later one would upgrade earlier data.
            self.go_back(windows, Some(ready.aside.clone()))?;
            // If this fails, the earlier build opens, cannot use the data, and asks: see `return_data`.
            if let Err(error) = ready.swap() {
                self.note::<()>(Op::Revert, Some(&previous), &Err(error.into()));
            }
            Ok(())
        })?;
        let _ = older::clear(&self.layout);
        Ok(previous)
    }

    fn exchange_data(&self, copy: &Path, from: &Path, lock: store::Lock) -> Result<(), UpdateError> {
        let copy = Copy { store: copy, from, label: &self.running, then: None };
        Ok(exchange::prepare(&self.layout, lock, copy, SystemTime::now())?.swap()?)
    }

    /// Stops the Engine and runs `then` with its lock, if the data is still in the state that was `agreed` to. If it is not,
    /// the error is what to `ask` now. When any of it fails, the Engine is started again.
    fn with_engine_stopped(&self, engine: &dyn Engine, agreed: &str, ask: &dyn Fn() -> Result<Since, UpdateError>, then: impl FnOnce(store::Lock) -> Result<(), UpdateError>) -> Result<(), UpdateError> {
        let live = self.live();
        let unchanged = || match store::state(&live)? {
            now if now == older::live_state(agreed) => Ok(()),
            _ => Err(UpdateError::WrittenSince(ask()?)),
        };
        unchanged()?;
        if let Ok(pid) = engine.pid() {
            engine.stop(pid).map_err(|cause| UpdateError::EngineBusy { cause: format!("stopping Engine {pid}: {cause}") })?;
        }
        // One that did not answer may still be there, and nothing is started beside it.
        let lock = store::lock(&live).map_err(|error| UpdateError::EngineBusy { cause: error.to_string() })?;
        // Something may have been written up to the moment it stopped.
        let result = unchanged().and_then(|()| then(lock));
        if result.is_err() {
            let _ = engine.start();
        }
        result
    }

    /// Once the build gone back to never started and this one is back: takes back the data it had, if what took its place
    /// is still as it was put there. If anything changed meanwhile, [`aside`](Self::aside) names it and the person decides.
    /// The Engine that build may have left running is stopped first. One that stays, or is not ours, is an error: opening
    /// beside it would put what is written next in the wrong data.
    fn take_data_back(&self) -> Result<(), UpdateError> {
        let Some(name) = self.aside() else { return Ok(()) };
        let Some(SetAside { aside, .. }) = self.state().aside else { return Ok(()) };
        let folder = self.layout.kept().join(&name);
        let (copy, live) = (folder.join(KEPT), self.live());
        let now = store::state(&live)?;
        if now == aside.state {
            let lock = left::lock(&self.layout, &live)?;
            // The Engine that was stopped for it may have written up to that moment.
            if store::state(&live)? != aside.state {
                return Ok(());
            }
            self.exchange_data(&copy, &folder, lock)?;
        } else if now != store::state(&copy)? {
            return Ok(());
        }
        self.nothing_aside()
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
            left: self.bundle,
            before: None,
            undoing: false,
        };
        self.exchange_builds(&pending, &layout.previous())?;
        Ok(previous)
    }

    /// Puts `pending.previous` back in place of `pending.build`, which is installed.
    fn roll_back(&self, mut pending: Pending) -> Result<Recovery, UpdateError> {
        let layout = &self.layout;
        self.placed(&pending)?;
        let previous = install::inode(&layout.previous());
        if previous.is_none() || (pending.left.is_some() && previous != pending.left) {
            remove(&layout.pending())?;
            return Err(UpdateError::NoPreviousBuild);
        }
        if !pending.undoing {
            pending.undoing = true;
            write_json(&layout.pending(), &pending)?;
        }
        install::exchange(&layout.app, &layout.previous())?;
        self.rolled_back(&pending)
    }

    /// What follows once the builds have changed places back, as often as it is asked.
    fn rolled_back(&self, pending: &Pending) -> Result<Recovery, UpdateError> {
        let layout = &self.layout;
        write_json(&layout.state(), &pending.rolled_back(self.state()))?;
        let now = log::utc(SystemTime::now());
        let recovery = pending.recovery(now.clone());
        write_json(&layout.recovery(), &recovery)?;
        remove(&layout.engined_changed())?;
        // While the data is the failed build's, its Engine is the one that can take it back: see `candidate`.
        if self.earlier_data(&pending.previous).is_ok_and(|copy| copy.is_none()) {
            let _ = fs::remove_dir_all(layout.previous());
        }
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

fn started(engine: &dyn Engine) -> Result<(), UpdateError> {
    engine.start().map(drop).map_err(|cause| UpdateError::EngineRestartFailed { cause: format!("starting the Engine: {cause}") })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_lock_let_go_of_is_free_though_a_program_being_started_has_a_copy_of_it() {
        let dir = tempfile::tempdir().unwrap();
        let open = || fs::File::create(dir.path().join("settling.lock")).unwrap();
        let lock = open();
        lock.lock().unwrap();
        let _copy = lock.try_clone().unwrap();
        let cell = RefCell::new(Some(lock));
        let held = Held(Some(&cell));
        assert!(open().try_lock().is_err());
        drop(held);
        open().try_lock().unwrap();
    }
}
