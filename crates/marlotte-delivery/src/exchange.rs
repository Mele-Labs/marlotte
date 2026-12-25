//! Putting another store in the place of the live one. Only the store changes places, in one step: at every moment one
//! whole store is there, so an Engine that starts at any point finds the owner's data and never an empty home. Drafts,
//! pictures and settings stay where they are.
//!
//! `Updates/exchange.json` is written before that step and says which file is which. Whoever reads it next can tell from
//! the files themselves whether the step was taken. If it was, the store that came out is put with the kept ones. If not,
//! the copy is dropped, except in the one case the person agreed to and a kill cut short: see [`resume`].

use std::fs;
use std::io;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use serde::{Deserialize, Serialize};

use crate::install::{exchange, read_json, remove, write_json, Aside};
use crate::log::stamp;
use crate::paths::Layout;
use crate::snapshot::{copy_dir, private_dir, sync};
use crate::store::{self, STORE};

/// The store in a folder of `Updates/kept/`.
pub(crate) const KEPT: &str = "fleet.sqlite";
/// What reports attach, beside the store.
const ATTACHED: &str = if crate::paths::THROWAWAY.is_some() { "fixture/reports" } else { "Fleet/reports" };

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Exchange {
    /// The copy that goes in, by its inode, which moves with it.
    copy: u64,
    /// The folder in `Updates/kept/` for the store that comes out.
    kept: String,
    /// The data the copy is from. What its reports attached is put back where it is gone.
    from: PathBuf,
    /// Set when builds change places first.
    then: Option<Then>,
}

/// The exchange is `build`'s, if it is installed, and only of the data in `agreed`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Then {
    pub build: String,
    pub agreed: String,
}

/// Which copy goes in, and what comes out.
pub(crate) struct Copy<'a> {
    pub store: &'a Path,
    /// The data `store` is part of.
    pub from: &'a Path,
    /// The build that wrote what comes out.
    pub label: &'a str,
    pub then: Option<Then>,
}

/// A copy ready to take the live store's place. Until [`swap`](Self::swap) nothing has changed, and dropped without it
/// nothing does, then or later.
pub(crate) struct Ready<'a> {
    layout: &'a Layout,
    /// What the swap sets aside.
    pub aside: Aside,
    /// Keeps every Engine out until this is dropped.
    _lock: store::Lock,
}

/// Makes the copy and records the exchange. `lock` is the Engine's.
pub(crate) fn prepare<'a>(layout: &'a Layout, lock: store::Lock, copy: Copy, now: SystemTime) -> io::Result<Ready<'a>> {
    tidy(layout)?;
    let (live, incoming) = (layout.data.join(STORE), layout.incoming());
    let mut kept = format!("{}-{}", stamp(now), copy.label);
    while layout.kept().join(&kept).exists() {
        kept.push('+');
    }
    let ready = (|| {
        // Now, while failing changes nothing.
        store::settle(&live)?;
        private_dir(&layout.updates)?;
        store::copy(copy.store, &incoming)?;
        store::numbers_after(&incoming, &live)?;
        sync(&incoming)?;
        crate::step();
        let state = store::state(&incoming)?;
        let record = Exchange { copy: fs::metadata(&incoming)?.ino(), kept: kept.clone(), from: copy.from.to_path_buf(), then: copy.then };
        write_json(&layout.exchange(), &record)?;
        sync(&layout.exchange())?;
        sync(&layout.updates)?;
        Ok(state)
    })();
    match ready {
        Ok(state) => Ok(Ready { layout, aside: Aside { kept, state, engine: crate::left::last(layout) }, _lock: lock }),
        Err(error) => {
            let _ = tidy(layout);
            Err(error)
        }
    }
}

/// Puts `copy` where the store is gone or damaged. Nothing can be read from what is there, so it takes no exchange: it is
/// moved to `aside`, with what SQLite kept beside it, and only then does the copy go in. After a kill at any step there is
/// still no whole store, and the same is done again. The lock is the Engine's.
pub(crate) fn instead(layout: &Layout, _lock: store::Lock, copy: Copy, aside: &Path) -> io::Result<()> {
    tidy(layout)?;
    let (live, incoming) = (layout.data.join(STORE), layout.incoming());
    store::copy(copy.store, &incoming)?;
    crate::step();
    // First, as nothing looks for them any more once the store is in place.
    attachments(copy.from, &layout.data)?;
    crate::step();
    // The store last: as long as it is there, what is beside it belongs to it.
    for end in ["-wal", "-shm", "-journal", ""] {
        let from = PathBuf::from(format!("{}{end}", live.display()));
        if from.symlink_metadata().is_ok() {
            private_dir(aside)?;
            fs::rename(&from, aside.join(format!("{KEPT}{end}")))?;
            crate::step();
        }
    }
    fs::rename(&incoming, &live)?;
    crate::step();
    live.parent().map_or(Ok(()), sync)
}

impl Ready<'_> {
    pub fn swap(self) -> io::Result<()> {
        // What is left after it is tidying, which dropping this does, or else the next launch.
        take_step(self.layout)
    }
}

impl Drop for Ready<'_> {
    fn drop(&mut self) {
        let _ = tidy(self.layout);
    }
}

fn take_step(layout: &Layout) -> io::Result<()> {
    let live = layout.data.join(STORE);
    // Again, as even a read since then has put files beside it, and they must not meet another store.
    store::settle(&live)?;
    exchange(&layout.incoming(), &live)?;
    let _ = live.parent().map(sync);
    let _ = sync(&layout.updates);
    Ok(())
}

/// First thing at launch, by `running`: ends the exchange a kill cut short. When the person agreed to go back to
/// `running` with this copy, and it was killed after the builds changed places and before the stores did, the step is
/// taken now. It is not if anything was written since they agreed, or while an Engine runs.
pub(crate) fn resume(layout: &Layout, running: &str) -> io::Result<()> {
    let record = read_json::<Exchange>(&layout.exchange());
    if let Some(Exchange { copy, then: Some(then), .. }) = &record {
        let live = layout.data.join(STORE);
        if then.build == running && is(&layout.incoming(), *copy) {
            if let Ok(_lock) = store::lock(&live) {
                if store::state(&live).is_ok_and(|now| now == then.agreed) {
                    // If it cannot be taken, `running` says that it cannot open the data, and asks.
                    let _ = take_step(layout);
                }
                return tidy(layout);
            }
        }
    }
    tidy(layout)
}

fn is(path: &Path, inode: u64) -> bool {
    fs::metadata(path).is_ok_and(|file| file.ino() == inode)
}

/// Ends the exchange on record, whichever side of its one step it stopped on, without touching the live store.
fn tidy(layout: &Layout) -> io::Result<()> {
    let incoming = layout.incoming();
    if !layout.exchange().exists() {
        // The record outlives a store that came out, so what is there now is a copy that was never finished.
        for end in ["", "-journal", "-wal", "-shm"] {
            remove(&PathBuf::from(format!("{}{end}", incoming.display())))?;
        }
        return Ok(());
    }
    // A store may have come out, so nothing is removed on a guess.
    let record: Exchange = read_json(&layout.exchange()).ok_or_else(|| io::Error::other(format!("{} cannot be read", layout.exchange().display())))?;
    let folder = layout.kept().join(&record.kept);
    if is(&incoming, record.copy) {
        remove(&incoming)?;
    } else if incoming.exists() {
        private_dir(&folder)?;
        if folder.join(KEPT).exists() {
            return Err(io::Error::other(format!("{} is already there", folder.join(KEPT).display())));
        }
        fs::rename(&incoming, folder.join(KEPT))?;
        crate::step();
        sync(&folder)?;
        sync(&layout.kept())?;
    }
    if folder.join(KEPT).exists() {
        attachments(&record.from, &layout.data)?;
    }
    remove(&layout.exchange())?;
    sync(&layout.updates)
}

/// Puts back the files that reports attached and the Engine has removed since. It replaces none.
fn attachments(from: &Path, data: &Path) -> io::Result<()> {
    let (from, to) = (from.join(ATTACHED), data.join(ATTACHED));
    if !from.is_dir() {
        return Ok(());
    }
    private_dir(&to)?;
    copy_dir(&from, &to, &|_| false)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::tests::{engine_writing, pages};

    /// A live store of 3 Pages and an earlier copy of 2.
    fn world(dir: &Path) -> (Layout, PathBuf) {
        let layout = Layout::new(&dir.join("data"), &dir.join("Marlotte.app"));
        let from = dir.join("snapshot");
        drop(engine_writing(&layout.data.join(STORE)));
        fs::create_dir_all(from.join("Fleet/reports/1")).unwrap();
        fs::write(from.join("Fleet/reports/1/screenshot.png"), "old").unwrap();
        store::copy(&layout.data.join(STORE), &from.join(STORE)).unwrap();
        rusqlite::Connection::open(from.join(STORE)).unwrap().execute("DELETE FROM page_version WHERE page = 'c'", []).unwrap();
        (layout, from)
    }

    fn ready<'a>(layout: &'a Layout, from: &Path) -> io::Result<Ready<'a>> {
        let copy = Copy { store: &from.join(STORE), from, label: "61", then: None };
        prepare(layout, store::lock(&layout.data.join(STORE))?, copy, SystemTime::now())
    }

    #[test]
    fn the_folders_stay_the_same_ones_and_removed_pictures_come_back() {
        let dir = tempfile::tempdir().unwrap();
        let (layout, from) = world(dir.path());
        fs::create_dir_all(layout.data.join("Fleet/reports/2")).unwrap();
        fs::write(layout.data.join("Fleet/reports/2/screenshot.png"), "new").unwrap();
        // The crew bridge is enrolled to this very folder.
        let folder = || fs::metadata(layout.data.join("Fleet")).unwrap().ino();
        let before = folder();
        let ready = ready(&layout, &from).unwrap();
        let kept = layout.kept().join(&ready.aside.kept).join(KEPT);
        ready.swap().unwrap();
        assert_eq!(folder(), before);
        let picture = |report: u8| fs::read_to_string(layout.data.join(format!("Fleet/reports/{report}/screenshot.png"))).unwrap();
        assert_eq!((picture(1), picture(2)), ("old".into(), "new".into()));
        assert_eq!((pages(&layout.data.join(STORE)), pages(&kept)), (2, 3));
        assert!(!layout.incoming().exists() && !layout.exchange().exists());
    }

    #[test]
    fn a_copy_that_cannot_be_made_leaves_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let (layout, from) = world(dir.path());
        fs::write(from.join(STORE), "damaged").unwrap();
        assert!(ready(&layout, &from).is_err());
        assert!(!layout.incoming().exists() && !layout.exchange().exists());
        assert_eq!(pages(&layout.data.join(STORE)), 3);
    }

    #[test]
    fn no_engine_starts_while_the_copy_is_ready_and_one_not_used_is_dropped() {
        let dir = tempfile::tempdir().unwrap();
        let (layout, from) = world(dir.path());
        let ready = ready(&layout, &from).unwrap();
        assert!(store::lock(&layout.data.join(STORE)).is_err());
        drop(ready);
        store::lock(&layout.data.join(STORE)).unwrap();
        assert!(!layout.incoming().exists() && !layout.exchange().exists());
    }

    #[test]
    fn a_record_that_cannot_be_read_removes_no_store() {
        let dir = tempfile::tempdir().unwrap();
        let (layout, from) = world(dir.path());
        fs::create_dir_all(&layout.updates).unwrap();
        fs::write(layout.exchange(), "{").unwrap();
        fs::copy(from.join(STORE), layout.incoming()).unwrap();
        assert!(resume(&layout, "60").is_err());
        assert!(ready(&layout, &from).is_err());
        assert_eq!(pages(&layout.incoming()), 2);
    }
}
