//! Main-process recovery markers. Exclusive creation before dispatch excludes
//! a second window or process. A crash at any point leaves at most a request
//! id, never the answer, comparison code, labels, credentials or sendable input.
use super::Outcome;
use rustix::fs::{mkdirat, open, openat, unlinkat, AtFlags, Dir, Mode, OFlags};
use rustix::io::Errno;
use std::{
    collections::BTreeSet,
    fs::File,
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
};

pub(super) struct Attempts {
    dir: File,
    path: PathBuf,
}

fn request(id: &str) -> bool {
    id.strip_prefix("rq_").is_some_and(|raw| {
        raw.len() == 26
            && raw
                .bytes()
                .all(|b| b"0123456789ABCDEFGHJKMNPQRSTVWXYZ".contains(&b))
    })
}

pub(crate) fn checked(file: &File, directory: bool) -> Result<(), Outcome> {
    let m = file.metadata().map_err(|_| Outcome::Storage)?;
    if m.uid() != rustix::process::geteuid().as_raw()
        || (if directory {
            !m.is_dir() || m.mode() & 0o7777 != 0o700
        } else {
            !m.is_file() || m.nlink() != 1 || m.mode() & 0o7777 != 0o600 || m.len() != 0
        })
    {
        return Err(Outcome::Storage);
    }
    Ok(())
}

impl Attempts {
    /// A private directory enrolled by app main for this Engine instance.
    /// No default home and no path derived from a renderer or session.
    pub(super) fn open(base: &Path, ship: &str, enroll: bool) -> Result<Self, Outcome> {
        if !base.is_absolute()
            || base.canonicalize().ok().as_deref() != Some(base)
            || ship.is_empty()
            || ship.len() > 64
            || !ship
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        {
            return Err(Outcome::Storage);
        }
        let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::CLOEXEC | OFlags::NOFOLLOW;
        let parent = File::from(open(base, flags, Mode::empty()).map_err(|_| Outcome::Storage)?);
        checked(&parent, true)?;
        let name = format!("claim-attempts-v1-{ship}");
        if enroll {
            mkdirat(&parent, name.as_str(), Mode::RWXU).map_err(|_| Outcome::Storage)?;
            parent.sync_all().map_err(|_| Outcome::Storage)?;
        }
        let dir = File::from(
            openat(&parent, name.as_str(), flags, Mode::empty()).map_err(|_| Outcome::Storage)?,
        );
        checked(&dir, true)?;
        let result = Self {
            dir,
            path: base.join(name),
        };
        result.pending()?;
        Ok(result)
    }

    pub(crate) fn parent(&self) -> Result<&Path, Outcome> {
        self.verify()?;
        self.path.parent().ok_or(Outcome::Storage)
    }

    fn verify(&self) -> Result<(), Outcome> {
        checked(&self.dir, true)?;
        let current = self.path.symlink_metadata().map_err(|_| Outcome::Storage)?;
        let pinned = self.dir.metadata().map_err(|_| Outcome::Storage)?;
        if (current.dev(), current.ino()) != (pinned.dev(), pinned.ino()) {
            return Err(Outcome::Storage);
        }
        Ok(())
    }

    pub(super) fn pending(&self) -> Result<BTreeSet<String>, Outcome> {
        self.verify()?;
        let mut ids = BTreeSet::new();
        for row in Dir::read_from(&self.dir).map_err(|_| Outcome::Storage)? {
            let row = row.map_err(|_| Outcome::Storage)?;
            let name = row.file_name().to_str().map_err(|_| Outcome::Storage)?;
            if matches!(name, "." | "..") {
                continue;
            }
            if !request(name) {
                return Err(Outcome::Storage);
            }
            self.marker(name)?;
            ids.insert(name.to_owned());
        }
        Ok(ids)
    }

    pub(super) fn reserve(&self, id: &str) -> Result<File, Outcome> {
        if !request(id) {
            return Err(Outcome::Storage);
        }
        self.verify()?;
        let flags =
            OFlags::WRONLY | OFlags::CREATE | OFlags::EXCL | OFlags::CLOEXEC | OFlags::NOFOLLOW;
        let file = File::from(
            openat(&self.dir, id, flags, Mode::RUSR | Mode::WUSR).map_err(|e| {
                if e == Errno::EXIST {
                    Outcome::Unknown
                } else {
                    Outcome::Storage
                }
            })?,
        );
        checked(&file, false)?;
        file.sync_all()
            .and_then(|_| self.dir.sync_all())
            .map_err(|_| Outcome::Storage)?;
        self.verify()?;
        Ok(file)
    }

    pub(super) fn still_reserved(&self, id: &str, file: &File) -> Result<(), Outcome> {
        self.verify()?;
        checked(file, false)?;
        let pinned = file.metadata().map_err(|_| Outcome::Storage)?;
        let current = self
            .path
            .join(id)
            .symlink_metadata()
            .map_err(|_| Outcome::Storage)?;
        if (current.dev(), current.ino()) != (pinned.dev(), pinned.ino()) {
            return Err(Outcome::Storage);
        }
        Ok(())
    }

    pub(super) fn marker(&self, id: &str) -> Result<File, Outcome> {
        if !request(id) {
            return Err(Outcome::Storage);
        }
        self.verify()?;
        let file = File::from(
            openat(
                &self.dir,
                id,
                OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::NONBLOCK | OFlags::CLOEXEC,
                Mode::empty(),
            )
            .map_err(|_| Outcome::Storage)?,
        );
        checked(&file, false)?;
        Ok(file)
    }

    pub(super) fn clear(&self, id: &str, marker: &File) -> Result<(), Outcome> {
        if !request(id) {
            return Err(Outcome::Storage);
        }
        // Each client holds an independent descriptor. Serialize the final
        // identity check and removal even if both windows saw the same receipt.
        marker.try_lock().map_err(|_| Outcome::Storage)?;
        self.still_reserved(id, marker)?;
        unlinkat(&self.dir, id, AtFlags::empty()).map_err(|_| Outcome::Storage)?;
        self.dir.sync_all().map_err(|_| Outcome::Storage)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        fs,
        os::unix::fs::{symlink, PermissionsExt},
        process::Command,
    };
    const ID: &str = "rq_01MACT9GYVKCJDC88FQSJQ7GS2";
    const SHIP: &str = "fixture";
    fn base() -> (tempfile::TempDir, PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().canonicalize().unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o700)).unwrap();
        (tmp, path)
    }

    #[test]
    fn process_exit_keeps_only_the_id_and_reopen_cannot_send_again() {
        const FIXTURE: &str = "MARLOTTE_TEST_EXIT_MARKER";
        if let Some(path) = std::env::var_os(FIXTURE) {
            let a = Attempts::open(Path::new(&path), SHIP, false).unwrap();
            let _held = a.reserve(ID).unwrap();
            std::process::exit(19);
        }
        let (_tmp, path) = base();
        let a = Attempts::open(&path, SHIP, true).unwrap();
        let status = Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "attempts::tests::process_exit_keeps_only_the_id_and_reopen_cannot_send_again",
            ])
            .env(FIXTURE, &path)
            .status()
            .unwrap();
        assert_eq!(status.code(), Some(19));
        assert_eq!(fs::read(a.path.join(ID)).unwrap(), Vec::<u8>::new());
        let b = Attempts::open(&path, SHIP, false).unwrap();
        assert_eq!(b.pending().unwrap(), BTreeSet::from([ID.to_string()]));
        assert_eq!(b.reserve(ID).unwrap_err(), Outcome::Unknown);
        assert!(Attempts::open(&path, SHIP, true).is_err());
    }

    #[test]
    fn missing_replaced_linked_or_shared_storage_fails_closed() {
        let (_tmp, path) = base();
        assert!(Attempts::open(&path, SHIP, false).is_err());
        let a = Attempts::open(&path, SHIP, true).unwrap();
        assert_eq!(a.reserve("../wrong").unwrap_err(), Outcome::Storage);
        let held = a.reserve(ID).unwrap();
        let old = path.join("old");
        fs::rename(&a.path, &old).unwrap();
        symlink(&old, &a.path).unwrap();
        assert!(Attempts::open(&path, SHIP, false).is_err());
        assert!(a.still_reserved(ID, &held).is_err());
        assert!(a.clear(ID, &held).is_err());
        assert!(old.join(ID).exists());
        fs::remove_file(&a.path).unwrap();
        fs::rename(&old, &a.path).unwrap();
        fs::hard_link(a.path.join(ID), path.join("other")).unwrap();
        assert!(a.pending().is_err());
        assert!(a.still_reserved(ID, &held).is_err());
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
        assert!(Attempts::open(&path, SHIP, false).is_err());
    }
}
