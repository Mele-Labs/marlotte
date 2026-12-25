//! Data that a failed way back set aside, taken back at the next start. `src/standing.rs` has the table.

use std::io;
use std::path::Path;
use std::time::SystemTime;

use rusqlite::ErrorCode;

use crate::exchange::{self, Copy, KEPT};
use crate::install::{Aside, SetAside};
use crate::log::{stamp, Op};
use crate::store::{self, STORE};
use crate::{left, Held, UpdateError, Updater};

/// Whether the store at `path` is damaged, gone or empty. An error when that cannot be told: one that only cannot be read
/// now is neither.
fn hurt(path: &Path) -> io::Result<bool> {
    if let Err(error) = path.symlink_metadata() {
        return if error.kind() == io::ErrorKind::NotFound { Ok(true) } else { Err(error) };
    }
    let empty = || {
        let conn = store::read(path)?;
        store::check(&conn)?;
        Ok(store::tables(&conn, "main")?.is_empty())
    };
    match empty() {
        Err(error) if damaged(&error) => Ok(true),
        other => other.map_err(io::Error::other),
    }
}

fn damaged(error: &rusqlite::Error) -> bool {
    matches!(error.sqlite_error_code(), Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase))
}

/// What becomes of the data that was set aside.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Fate {
    /// What took its place is as it was put there, so the two change places.
    Exchanged,
    /// What took its place is damaged or gone, and nobody wrote in it.
    Replaces,
    /// It is in use already.
    Used,
    /// Something may have been written since, so the person decides.
    Stays,
}

impl Updater {
    /// Whether [`take_data_back`](Self::take_data_back) has anything to put back.
    pub(crate) fn data_comes_back(&self) -> bool {
        self.set_aside().is_some_and(|aside| matches!(self.fate(&aside), Ok(Fate::Exchanged | Fate::Replaces)))
    }

    /// [`begin`](Self::begin), for an update. Refused while the data is gone: the update would keep a copy of nothing, and the
    /// way back would then leave later data in place for a build that cannot open it.
    pub fn begin_install(&self) -> Result<Held<'_>, UpdateError> {
        let held = self.begin()?;
        self.data_is_there()?;
        Ok(held)
    }

    /// An error when there is no data though there has been. Before a first open there is none, and that is fine.
    pub(crate) fn data_is_there(&self) -> Result<(), UpdateError> {
        // One that is damaged can't be copied, which stops the update by itself.
        if !matches!(store::schema(&self.live()), Ok(None | Some(0))) {
            return Ok(());
        }
        let copied = |copy: &Path| !matches!(store::schema(&copy.join(STORE)), Ok(None | Some(0)));
        let had = left::last(&self.layout).is_some() || !self.kept_data().is_empty() || self.snapshots().iter().any(|copy| copied(copy));
        if had { Err(UpdateError::DataGone) } else { Ok(()) }
    }

    fn set_aside(&self) -> Option<Aside> {
        self.aside()?;
        self.state().aside.map(|SetAside { aside, .. }| aside)
    }

    fn fate(&self, aside: &Aside) -> io::Result<Fate> {
        let (copy, live) = (self.layout.kept().join(&aside.kept).join(KEPT), self.live());
        let now = store::state(&live);
        let fate = match &now {
            Ok(now) if *now == aside.state => Fate::Exchanged,
            _ if hurt(&live)? => {
                // The app writes down each Engine as it starts it, and nothing else writes here. A clock can't be asked: it can
                // have been set back since.
                if aside.engine.is_none() || left::last(&self.layout) != aside.engine {
                    return Ok(Fate::Stays);
                }
                Fate::Replaces
            }
            _ => return Ok(if now? == store::state(&copy)? { Fate::Used } else { Fate::Stays }),
        };
        // Nothing damaged takes the place of anything.
        Ok(if hurt(&copy)? { Fate::Stays } else { fate })
    }

    /// Once the build gone back to never started and this one is back: takes back the data it had, if what took its place
    /// is still as it was put there. If anything changed meanwhile, [`aside`](Self::aside) names it and the person decides.
    /// The Engine that build may have left running is stopped first. One that stays, or is not ours, is an error: opening
    /// beside it would put what is written next in the wrong data. Data that cannot be read is none: the app's keeper is next.
    pub(crate) fn take_data_back(&self) -> Result<(), UpdateError> {
        let Some(aside) = self.set_aside() else { return Ok(()) };
        let read = || {
            let fate = self.fate(&aside);
            if let Err(error) = &fate {
                let cause = format!("the data set aside stays there: {error}");
                self.note::<()>(Op::Revert, Some(&self.running), &Err(UpdateError::Io { cause }));
            }
            fate.unwrap_or(Fate::Stays)
        };
        let fate = read();
        match fate {
            Fate::Stays => return Ok(()),
            Fate::Used => return self.nothing_aside(),
            Fate::Exchanged | Fate::Replaces => {}
        }
        let live = self.live();
        live.parent().map_or(Ok(()), crate::snapshot::private_dir)?;
        let lock = left::lock(&self.layout, &live)?;
        // The Engine that was stopped for it may have written up to that moment.
        if read() != fate {
            return Ok(());
        }
        let folder = self.layout.kept().join(&aside.kept);
        if fate == Fate::Exchanged {
            self.exchange_data(&folder.join(KEPT), &folder, lock)?;
        } else {
            // Where the app's keeper puts what it finds damaged too.
            let damaged = self.layout.data.join("Set aside").join(stamp(SystemTime::now()));
            let copy = Copy { store: &folder.join(KEPT), from: &folder, label: &self.running, then: None };
            exchange::instead(&self.layout, lock, copy, &damaged)?;
        }
        self.nothing_aside()
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::process::{Command, Stdio};

    use crate::common::{Dir, World};
    use crate::kill::{self, pages_in, Doing, B61, STORE};
    use crate::Launch;

    /// 61 is in its place again after 60, gone back to, was never opened, and what 60 was given is damaged.
    fn world(dir: Dir) -> World {
        let world = kill::before(Doing::NeverOpened, false, dir);
        world.updater(B61).roll_back_unconfirmed().unwrap().unwrap();
        let kept = world.data().join("Updates/kept").join(world.updater(B61).aside().unwrap()).join("Fleet/reports/1");
        fs::create_dir_all(&kept).unwrap();
        fs::write(kept.join("picture.png"), "a picture").unwrap();
        let live = world.data().join(STORE);
        fs::write(format!("{}-wal", live.display()), "nor a log").unwrap();
        fs::write(live, "no store at all").unwrap();
        world
    }

    /// The process that is killed. It does nothing unless the test below starts it.
    #[test]
    fn child() {
        let Ok(asked) = std::env::var("MARLOTTE_KILL_BACK") else { return };
        let (steps, dir) = asked.split_once(' ').unwrap();
        let world = world(Dir::Given(dir.into()));
        kill::after(Some(steps.parse().unwrap()));
        world.updater(B61).on_launch().unwrap();
        kill::after(None);
    }

    #[test]
    fn damaged_data_makes_way_killed_anywhere() {
        for steps in 1..60 {
            let dir = tempfile::tempdir().unwrap();
            let child = Command::new(std::env::current_exe().unwrap()).args(["--exact", "back::tests::child"]).env("MARLOTTE_KILL_BACK", format!("{steps} {}", dir.path().display())).stdout(Stdio::null()).status().unwrap();
            assert!(child.success() || std::os::unix::process::ExitStatusExt::signal(&child) == Some(9), "{steps}: {child}");
            let world = World::at(Dir::Given(dir.path().to_path_buf()));
            for _ in 0..2 {
                let updater = world.updater(B61);
                assert_eq!(updater.on_launch().unwrap(), Launch::Normal, "{steps}");
                assert_eq!(pages_in(&world.data().join(STORE)), ["a", "b", "d"], "{steps}");
                assert_eq!((updater.aside(), updater.kept_data().len()), (None, 1), "{steps}");
                assert_eq!(fs::read(world.data().join("Fleet/reports/1/picture.png")).unwrap(), b"a picture", "{steps}");
                assert!(!world.data().join("Updates/incoming.sqlite").exists(), "{steps}");
            }
            // Both files of the damaged one are still there, wherever it stopped between them.
            let aside = fs::read_dir(world.data().join("Set aside")).unwrap().flat_map(|entry| fs::read_dir(entry.unwrap().path()).unwrap());
            let mut found: Vec<Vec<u8>> = aside.map(|file| fs::read(file.unwrap().path()).unwrap()).filter(|bytes| bytes.starts_with(b"no")).collect();
            found.sort();
            assert_eq!(found, [b"no store at all".to_vec(), b"nor a log".to_vec()], "{steps}");
            if child.success() {
                assert!(steps > 4, "there was nothing to kill");
                return;
            }
        }
        panic!("it never ends");
    }
}
