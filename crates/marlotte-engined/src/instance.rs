//! One Engine per home: `fleet.lock`, held while an Engine runs.

use std::fs::{DirBuilder, File, OpenOptions, TryLockError};
use std::io;
use std::os::unix::fs::DirBuilderExt;
use std::path::{Path, PathBuf};

/// The lock on a home's `fleet.lock`. Dropping it lets another Engine start.
#[derive(Debug)]
pub struct Instance {
    home: PathBuf,
    _lock: File,
}

impl Instance {
    /// Takes `<home>/fleet.lock`, making the home (mode 0700) when it is missing. `None` when
    /// another Engine holds it.
    pub fn acquire(home: &Path) -> io::Result<Option<Self>> {
        DirBuilder::new().recursive(true).mode(0o700).create(home)?;
        let lock = OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .open(Self::lock_path(home))?;
        match lock.try_lock() {
            Ok(()) => Ok(Some(Self {
                home: home.to_owned(),
                _lock: lock,
            })),
            Err(TryLockError::WouldBlock) => Ok(None),
            Err(TryLockError::Error(e)) => Err(e),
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
}
