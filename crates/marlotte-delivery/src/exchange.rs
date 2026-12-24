//! Exchanging this Mac's data for an earlier or later copy of it. What is there is set aside whole in `Updates/kept/`,
//! never removed, and the copy takes its place. An exchange cut short is finished by the next launch, before anything
//! opens the data.

use std::fs::{self, File, TryLockError};
use std::io;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use serde::{Deserialize, Serialize};

use crate::install::{read_json, remove, write_json};
use crate::log::stamp;
use crate::paths::Layout;
use crate::snapshot::{copy_dir, private_dir, sync};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Step {
    /// The copy is ready. Nothing has moved.
    Ready,
    /// What was there is being set aside. Everything still in the data dir is the old data.
    Aside,
    /// The copy is being moved in. Everything in the data dir is the new data.
    In,
}

/// An exchange under way, as `Updates/exchange.json` holds it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Exchange {
    /// The build that is to open the copy.
    build: String,
    /// The build that wrote what is set aside.
    left: String,
    /// The folder in `Updates/kept/` it is set aside in.
    pub kept: String,
    step: Step,
}

/// What a revert set aside, until the build gone back to confirms it started. If it never does, `left` runs again and
/// takes it back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Returned {
    pub left: String,
    pub kept: String,
}

/// Copies `source` beside the data, ready to take its place under `build`. Moves nothing yet.
pub(crate) fn prepare(layout: &Layout, source: &Path, build: &str, left: &str, now: SystemTime) -> io::Result<Exchange> {
    cancel(layout)?;
    let incoming = layout.incoming();
    private_dir(&incoming)?;
    copy_dir(source, &incoming, &|_| false)?;
    sync(&incoming)?;
    let exchange = Exchange { build: build.into(), left: left.into(), kept: format!("{}-{left}", stamp(now)), step: Step::Ready };
    write(layout, &exchange)?;
    Ok(exchange)
}

/// Forgets an exchange that has moved nothing.
pub(crate) fn cancel(layout: &Layout) -> io::Result<()> {
    if under_way(layout).is_some_and(|exchange| exchange.step != Step::Ready) {
        return Err(io::Error::other("the data is part way through an exchange, which the next launch finishes"));
    }
    remove(&layout.exchange())?;
    match fs::remove_dir_all(layout.incoming()) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

/// Carries a prepared exchange to its end, from wherever it stopped. The Engine must not be running.
pub(crate) fn finish(layout: &Layout, mut exchange: Exchange) -> io::Result<()> {
    let _lock = engine_stopped(layout)?;
    let kept = layout.kept().join(&exchange.kept);
    private_dir(&kept)?;
    if exchange.step == Step::Ready {
        exchange.step = Step::Aside;
        write(layout, &exchange)?;
    }
    if exchange.step == Step::Aside {
        move_all(&layout.data, &kept, &layout.updates)?;
        exchange.step = Step::In;
        write(layout, &exchange)?;
    }
    if layout.incoming().is_dir() {
        move_all(&layout.incoming(), &layout.data, &layout.updates)?;
        fs::remove_dir(layout.incoming())?;
    }
    if exchange.build != exchange.left {
        write_json(&layout.returned(), &Returned { left: exchange.left.clone(), kept: exchange.kept.clone() })?;
    }
    remove(&layout.exchange())
}

/// At launch, before anything opens the data: finishes an exchange cut short, or forgets one whose switch of builds
/// never happened. Then, if `running` was reverted from and the build gone back to never started, takes its data back.
pub(crate) fn resume(layout: &Layout, running: &str, now: SystemTime) -> io::Result<()> {
    if let Some(exchange) = under_way(layout) {
        if exchange.step == Step::Ready && exchange.build != running {
            cancel(layout)?;
        } else {
            finish(layout, exchange)?;
        }
    }
    let Some(returned) = read_json::<Returned>(&layout.returned()).filter(|returned| returned.left == running) else { return Ok(()) };
    let exchange = prepare(layout, &layout.kept().join(&returned.kept), running, running, now)?;
    finish(layout, exchange)?;
    remove(&layout.returned())
}

fn under_way(layout: &Layout) -> Option<Exchange> {
    read_json(&layout.exchange())
}

fn write(layout: &Layout, exchange: &Exchange) -> io::Result<()> {
    write_json(&layout.exchange(), exchange)?;
    sync(&layout.exchange())?;
    sync(&layout.updates)
}

/// The Engine's lock, held so that none starts on this home meanwhile. An error when one is running. None when no Engine
/// has run here.
pub(crate) fn engine_stopped(layout: &Layout) -> io::Result<Option<File>> {
    let lock = match File::open(layout.data.join("Fleet/fleet.lock")) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        opened => opened?,
    };
    match lock.try_lock() {
        Ok(()) => Ok(Some(lock)),
        Err(TryLockError::WouldBlock) => Err(io::Error::other("the Engine is still running")),
        Err(TryLockError::Error(error)) => Err(error),
    }
}

/// Moves everything in `from` except `leave` into `to`, which is on the same volume.
fn move_all(from: &Path, to: &Path, leave: &Path) -> io::Result<()> {
    let entries: Vec<PathBuf> = fs::read_dir(from)?.map(|entry| entry.map(|entry| entry.path())).collect::<io::Result<_>>()?;
    for entry in entries {
        if entry == leave {
            continue;
        }
        let Some(name) = entry.file_name() else { continue };
        let target = to.join(name);
        if target.symlink_metadata().is_ok() {
            return Err(io::Error::other(format!("{} is already there", target.display())));
        }
        fs::rename(&entry, target)?;
    }
    sync(to)?;
    sync(from)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn world(dir: &Path) -> (Layout, PathBuf) {
        let layout = Layout::new(&dir.join("data"), &dir.join("Marlotte.app"));
        let source = dir.join("source");
        for (root, words) in [(&layout.data, "new"), (&source, "old")] {
            fs::create_dir_all(root.join("Fleet")).unwrap();
            fs::write(root.join("Fleet/fleet.sqlite"), words).unwrap();
            fs::write(root.join("settings.json"), words).unwrap();
        }
        fs::write(layout.data.join("only-new"), "new").unwrap();
        fs::create_dir_all(&layout.updates).unwrap();
        (layout, source)
    }

    fn read(path: PathBuf) -> String {
        fs::read_to_string(path).unwrap()
    }

    /// The old data is in place and the new is whole in `kept`.
    fn exchanged(layout: &Layout, kept: &str) {
        let kept = layout.kept().join(kept);
        for (root, words) in [(&layout.data, "old"), (&kept, "new")] {
            assert_eq!(read(root.join("Fleet/fleet.sqlite")), words);
            assert_eq!(read(root.join("settings.json")), words);
        }
        assert!(!layout.data.join("only-new").exists() && kept.join("only-new").exists());
        assert!(!layout.exchange().exists() && !layout.incoming().exists());
    }

    #[test]
    fn an_exchange_cut_short_anywhere_is_finished_at_the_next_launch() {
        // How many renames were done before the app was killed, and which step the journal had reached.
        for (step, moved) in [(Step::Ready, 0), (Step::Aside, 0), (Step::Aside, 1), (Step::Aside, 3), (Step::In, 0), (Step::In, 1), (Step::In, 2)] {
            let dir = tempfile::tempdir().unwrap();
            let (layout, source) = world(dir.path());
            let mut exchange = prepare(&layout, &source, "60", "61", SystemTime::now()).unwrap();
            exchange.step = step;
            write(&layout, &exchange).unwrap();
            let kept = layout.kept().join(&exchange.kept);
            fs::create_dir_all(&kept).unwrap();
            let names = ["Fleet", "settings.json", "only-new"];
            let aside = if step == Step::In { 3 } else { moved };
            for name in &names[..aside] {
                fs::rename(layout.data.join(name), kept.join(name)).unwrap();
            }
            if step == Step::In {
                for name in &names[..moved] {
                    fs::rename(layout.incoming().join(name), layout.data.join(name)).unwrap();
                }
            }
            resume(&layout, "60", SystemTime::now()).unwrap();
            exchanged(&layout, &exchange.kept);
        }
    }

    #[test]
    fn an_exchange_whose_builds_were_never_switched_is_forgotten() {
        let dir = tempfile::tempdir().unwrap();
        let (layout, source) = world(dir.path());
        prepare(&layout, &source, "60", "61", SystemTime::now()).unwrap();
        resume(&layout, "61", SystemTime::now()).unwrap();
        assert_eq!(read(layout.data.join("settings.json")), "new");
        assert!(!layout.exchange().exists() && !layout.incoming().exists() && !layout.kept().exists());
    }

    #[test]
    fn data_an_engine_has_open_is_not_moved() {
        let dir = tempfile::tempdir().unwrap();
        let (layout, source) = world(dir.path());
        let lock = File::create(layout.data.join("Fleet/fleet.lock")).unwrap();
        lock.try_lock().unwrap();
        let exchange = prepare(&layout, &source, "60", "61", SystemTime::now()).unwrap();
        assert!(finish(&layout, exchange.clone()).unwrap_err().to_string().contains("still running"));
        assert_eq!(read(layout.data.join("settings.json")), "new");
        drop(lock);
        finish(&layout, exchange.clone()).unwrap();
        exchanged(&layout, &exchange.kept);
    }
}
