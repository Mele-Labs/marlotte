//! One Engine per home: `fleet.lock`, held while an Engine runs.

use std::fs::{DirBuilder, File, OpenOptions, TryLockError};
use std::io;
use std::os::unix::fs::DirBuilderExt;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

/// How long a held lock is tried again. A client looks whether the lock is free by taking it for an instant, and an
/// Engine that gave up on that would stay down: launchd doesn't run a job again that ended well.
const TRY_FOR: Duration = Duration::from_millis(200);
const TRY_EVERY: Duration = Duration::from_millis(5);

/// The lock on a home's `fleet.lock`. Dropping it lets another Engine start.
#[derive(Debug)]
pub struct Instance {
    home: PathBuf,
    _lock: File,
}

impl Instance {
    /// Takes `<home>/fleet.lock`, making the home (mode 0700) when it is missing. `None` when
    /// another Engine holds it, which it does for longer than [`TRY_FOR`].
    pub fn acquire(home: &Path) -> io::Result<Option<Self>> {
        DirBuilder::new().recursive(true).mode(0o700).create(home)?;
        let lock = OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .open(Self::lock_path(home))?;
        let began = Instant::now();
        loop {
            match lock.try_lock() {
                Ok(()) => {
                    return Ok(Some(Self {
                        home: home.to_owned(),
                        _lock: lock,
                    }))
                }
                Err(TryLockError::WouldBlock) if began.elapsed() < TRY_FOR => std::thread::sleep(TRY_EVERY),
                Err(TryLockError::WouldBlock) => return Ok(None),
                Err(TryLockError::Error(e)) => return Err(e),
            }
        }
    }

    pub fn lock_path(home: &Path) -> PathBuf {
        home.join("fleet.lock")
    }

    pub fn home(&self) -> &Path {
        &self.home
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_second_instance_finds_the_lock_held_until_the_first_ends() {
        let dir = tempfile::tempdir().unwrap();
        let home = dir.path().join("Engine");
        let first = Instance::acquire(&home).unwrap().expect("the first takes the lock");
        assert!(Instance::acquire(&home).unwrap().is_none());
        drop(first);
        assert!(Instance::acquire(&home).unwrap().is_some());
    }

    /// `marlotte engine status` and the like look at the lock by taking it.
    #[test]
    fn something_that_takes_the_lock_again_and_again_stops_no_engine() {
        let dir = tempfile::tempdir().unwrap();
        let home = dir.path().join("Engine");
        drop(Instance::acquire(&home).unwrap());
        let lock = Instance::lock_path(&home);
        let done = std::sync::atomic::AtomicBool::new(false);
        let (lost, looks) = std::thread::scope(|scope| {
            let looking = scope.spawn(|| {
                let mut looks = 0;
                while !done.load(std::sync::atomic::Ordering::Relaxed) {
                    let file = OpenOptions::new().write(true).open(&lock).unwrap();
                    looks += u32::from(file.try_lock().is_ok());
                }
                looks
            });
            let lost = (0..500).filter(|_| Instance::acquire(&home).unwrap().is_none()).count();
            done.store(true, std::sync::atomic::Ordering::Relaxed);
            (lost, looking.join().unwrap())
        });
        assert!(looks > 0, "nothing else took the lock");
        assert_eq!(lost, 0, "of 500 starts");
    }
}
