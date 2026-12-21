//! One temporary binding file per Engine, Ship and role. Only the original
//! host call can publish it for a child. Recovery can read it but never spawn.
use crate::Outcome;
use rustix::fs::{mkdirat, open, openat, renameat_with, Mode, OFlags, RenameFlags};
use rustix::io::Errno;
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    io::Write,
    os::unix::fs::{FileExt, MetadataExt},
    path::{Path, PathBuf},
};

pub(super) struct Pending {
    dir: File,
    path: PathBuf,
    name: String,
    file: File,
    pub(super) digest: String,
}

fn storage<T>(_: T) -> Outcome {
    Outcome::Storage
}

fn slug(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && !value.starts_with('-')
        && !value.ends_with('-')
        && value
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn hash(file: &File) -> Result<String, Outcome> {
    let m = file.metadata().map_err(storage)?;
    if !m.is_file()
        || m.nlink() != 1
        || m.len() != 64
        || m.mode() & 0o7777 != 0o600
        || m.uid() != rustix::process::geteuid().as_raw()
    {
        return Err(Outcome::Storage);
    }
    let mut bytes = [0; 64];
    file.read_exact_at(&mut bytes, 0).map_err(storage)?;
    if !bytes
        .iter()
        .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(c))
    {
        return Err(Outcome::Storage);
    }
    Ok(format!("{:x}", Sha256::digest(bytes)))
}

impl Pending {
    pub(super) fn open(home: &Path, ship: &str, role: &str, create: bool) -> Result<Self, Outcome> {
        if !slug(ship)
            || !slug(role)
            || !home.is_absolute()
            || home.canonicalize().map_err(storage)? != home
        {
            return Err(Outcome::Storage);
        }
        let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
        let base = File::from(open(home, flags, Mode::empty()).map_err(storage)?);
        let safe = |d: &File| -> Result<(), Outcome> {
            let m = d.metadata().map_err(storage)?;
            if m.uid() != rustix::process::geteuid().as_raw() || m.mode() & 0o7777 != 0o700 {
                return Err(Outcome::Storage);
            }
            Ok(())
        };
        safe(&base)?;
        if create {
            match mkdirat(&base, "bindings", Mode::RWXU) {
                Ok(()) => base.sync_all().map_err(storage)?,
                Err(Errno::EXIST) => {}
                Err(_) => return Err(Outcome::Storage),
            }
        }
        let dir = File::from(openat(&base, "bindings", flags, Mode::empty()).map_err(storage)?);
        safe(&dir)?;
        let name = format!("pending-v1.{ship}.{role}.token");
        let mode = if create {
            OFlags::RDWR | OFlags::CREATE | OFlags::EXCL
        } else {
            OFlags::RDONLY
        };
        let mut file = File::from(
            openat(
                &dir,
                name.as_str(),
                mode | OFlags::CLOEXEC | OFlags::NOFOLLOW | OFlags::NONBLOCK,
                Mode::RUSR | Mode::WUSR,
            )
            .map_err(|e| {
                if e == Errno::EXIST {
                    Outcome::Unknown
                } else {
                    Outcome::Storage
                }
            })?,
        );
        file.try_lock().map_err(|_| Outcome::Unknown)?;
        if create {
            let mut secret = [0u8; 32];
            getrandom::getrandom(&mut secret).map_err(storage)?;
            let mut text = [0u8; 64];
            const HEX: &[u8] = b"0123456789abcdef";
            for (pair, b) in text.as_chunks_mut::<2>().0.iter_mut().zip(secret) {
                pair[0] = HEX[(b >> 4) as usize];
                pair[1] = HEX[(b & 15) as usize];
            }
            file.write_all(&text)
                .and_then(|_| file.sync_all())
                .and_then(|_| dir.sync_all())
                .map_err(storage)?;
        }
        let digest = hash(&file)?;
        let pending = Self {
            dir,
            path: home.join("bindings"),
            name,
            file,
            digest,
        };
        pending.verify()?;
        Ok(pending)
    }

    pub(super) fn verify(&self) -> Result<(), Outcome> {
        let d = self.dir.metadata().map_err(storage)?;
        if self.path.canonicalize().map_err(storage)? != self.path
            || d.mode() & 0o7777 != 0o700
            || d.uid() != rustix::process::geteuid().as_raw()
        {
            return Err(Outcome::Storage);
        }
        for (file, path) in [
            (&self.dir, self.path.clone()),
            (&self.file, self.path.join(&self.name)),
        ] {
            let m = file.metadata().map_err(storage)?;
            let named = path.symlink_metadata().map_err(storage)?;
            if (m.dev(), m.ino()) != (named.dev(), named.ino()) {
                return Err(Outcome::Storage);
            }
        }
        if hash(&self.file)? != self.digest {
            return Err(Outcome::Storage);
        }
        Ok(())
    }

    /// Only after a definite refusal or an exact terminal unbound result.
    pub(super) fn discard(self) -> Result<(), Outcome> {
        self.verify()?;
        rustix::fs::unlinkat(&self.dir, self.name.as_str(), rustix::fs::AtFlags::empty())
            .map_err(storage)?;
        self.dir.sync_all().map_err(storage)
    }

    pub(super) fn publish(mut self, claim: &str) -> Result<PathBuf, Outcome> {
        if !claim.strip_prefix("cl_").is_some_and(|id| {
            id.len() == 26
                && id
                    .bytes()
                    .all(|c| b"0123456789ABCDEFGHJKMNPQRSTVWXYZ".contains(&c))
        }) {
            return Err(Outcome::Storage);
        }
        self.verify()?;
        let target = format!("{claim}.token");
        renameat_with(
            &self.dir,
            self.name.as_str(),
            &self.dir,
            target.as_str(),
            RenameFlags::NOREPLACE,
        )
        .map_err(storage)?;
        self.dir.sync_all().map_err(storage)?;
        self.name = target;
        self.verify()?;
        Ok(self.path.join(&self.name))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::{symlink, PermissionsExt};
    const ID: &str = "cl_01MACKCQ04NVXESGFTP49H496H";
    fn fixture() -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let base = dir.path().canonicalize().unwrap();
        std::fs::set_permissions(&base, std::fs::Permissions::from_mode(0o700)).unwrap();
        (dir, base)
    }
    #[test]
    fn no_overwrite_or_second_publisher() {
        let (_dir, base) = fixture();
        let file = Pending::open(&base, "my-ship", "mate", true).unwrap();
        assert!(Pending::open(&base, "my-ship", "mate", true).is_err());
        assert!(Pending::open(&base, "my-ship", "mate", false).is_err());
        let target = file.path.join(format!("{ID}.token"));
        std::fs::write(&target, b"existing").unwrap();
        assert!(file.publish(ID).is_err());
        assert_eq!(std::fs::read(target).unwrap(), b"existing");
    }
    #[test]
    fn replacement_links_and_unsafe_names_fail_closed() {
        let (_dir, base) = fixture();
        assert!(Pending::open(&base, "ship", "../outside", true).is_err());
        let file = Pending::open(&base, "ship", "one", true).unwrap();
        let original = file.path.join(&file.name);
        let old = original.with_extension("old");
        std::fs::rename(&original, &old).unwrap();
        symlink(&old, &original).unwrap();
        assert!(file.publish(ID).is_err());
        assert!(Pending::open(&base, "ship", "one", false).is_err());
        let file = Pending::open(&base, "ship", "two", true).unwrap();
        std::fs::hard_link(file.path.join(&file.name), base.join("extra")).unwrap();
        assert!(file.publish(ID).is_err());
        let file = Pending::open(&base, "ship", "three", true).unwrap();
        std::fs::set_permissions(
            file.path.join(&file.name),
            std::fs::Permissions::from_mode(0o644),
        )
        .unwrap();
        assert!(file.publish(ID).is_err());
        let file = Pending::open(&base, "ship", "four", true).unwrap();
        std::fs::rename(&file.path, base.join("old")).unwrap();
        assert!(file.publish(ID).is_err());
    }
}
