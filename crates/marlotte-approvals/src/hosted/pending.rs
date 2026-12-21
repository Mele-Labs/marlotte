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
        Self::slot(home, ship, role, create, None)
    }

    // Read only the already pinned credential. Never pass a token to the
    // supervisor, renderer, logs or a caller-supplied endpoint.
    pub(super) fn binding_client(
        &self,
        home: &Path,
    ) -> Result<marlotte_engine_client::EngineClient, Outcome> {
        self.verify()?;
        if !self.is_published() || self.path != home.join("bindings") {
            return Err(Outcome::Storage);
        }
        let mut token = [0; 64];
        self.file.read_exact_at(&mut token, 0).map_err(storage)?;
        if format!("{:x}", Sha256::digest(token)) != self.digest {
            return Err(Outcome::Changed);
        }
        Ok(marlotte_engine_client::EngineClient::at(home)
            .with_binding_token(std::str::from_utf8(&token).map_err(storage)?))
    }

    pub(super) fn reserve_resume(
        &self,
        ship: &str,
        role: &str,
        claim: &str,
        request: &str,
    ) -> Result<(), Outcome> {
        let _exclusive = self.transition()?;
        let pending = format!("pending-v1.{ship}.{role}.token");
        if !matches!(
            rustix::fs::statat(
                &self.dir,
                pending.as_str(),
                rustix::fs::AtFlags::SYMLINK_NOFOLLOW
            ),
            Err(Errno::NOENT)
        ) || read_reservation(&self.dir, &reservation_name(ship, role))?.is_some()
        {
            return Err(Outcome::Unknown);
        }
        self.reserve(ship, role, claim, request)
    }

    pub(super) fn is_published(&self) -> bool {
        self.name.starts_with("cl_")
    }

    fn binding_name(claim: &str) -> Result<String, Outcome> {
        if !claim.strip_prefix("cl_").is_some_and(|id| {
            id.len() == 26
                && id
                    .bytes()
                    .all(|c| b"0123456789ABCDEFGHJKMNPQRSTVWXYZ".contains(&c))
        }) {
            return Err(Outcome::Storage);
        }
        Ok(format!("{claim}.token"))
    }

    pub(super) fn published(
        home: &Path,
        ship: &str,
        role: &str,
        claim: &str,
    ) -> Result<Self, Outcome> {
        Self::slot(home, ship, role, false, Some(Self::binding_name(claim)?))
    }

    fn directory(
        home: &Path,
        ship: &str,
        role: &str,
        create: bool,
    ) -> Result<Option<File>, Outcome> {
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
        let dir = match openat(&base, "bindings", flags, Mode::empty()) {
            Ok(fd) => File::from(fd),
            Err(Errno::NOENT) if !create => return Ok(None),
            Err(_) => return Err(Outcome::Storage),
        };
        safe(&dir)?;
        Ok(Some(dir))
    }

    fn slot(
        home: &Path,
        ship: &str,
        role: &str,
        create: bool,
        binding: Option<String>,
    ) -> Result<Self, Outcome> {
        let dir = Self::directory(home, ship, role, create)?.ok_or(Outcome::Storage)?;
        let name = binding.unwrap_or_else(|| format!("pending-v1.{ship}.{role}.token"));
        let path = home.join("bindings");
        if create {
            let slot = reservation_name(ship, role);
            if read_reservation(&dir, &slot)?.is_some() {
                return Err(Outcome::Unknown);
            }
            let mut staged = Self::stage(dir, path)?;
            let _exclusive = match staged.transition() {
                Ok(guard) => guard,
                Err(e) => {
                    staged.discard()?;
                    return Err(e);
                }
            };
            if read_reservation(&staged.dir, &slot)?.is_some() {
                staged.discard()?;
                return Err(Outcome::Unknown);
            }
            if let Err(e) = staged.install(name) {
                if e == Outcome::Unknown {
                    staged.discard()?;
                }
                return Err(e);
            }
            return Ok(staged);
        }
        let file = File::from(
            openat(
                &dir,
                name.as_str(),
                OFlags::RDONLY | OFlags::CLOEXEC | OFlags::NOFOLLOW | OFlags::NONBLOCK,
                Mode::empty(),
            )
            .map_err(storage)?,
        );
        file.try_lock().map_err(|_| Outcome::Unknown)?;
        let digest = hash(&file)?;
        let pending = Self {
            dir,
            path,
            name,
            file,
            digest,
        };
        pending.verify()?;
        Ok(pending)
    }

    // An interrupted write can only leave an inert, uniquely named scratch
    // file. Never consult it during recovery. The permanent slot appears
    // atomically only after the complete credential is locked and synced.
    fn stage(dir: File, path: PathBuf) -> Result<Self, Outcome> {
        let mut nonce = [0u8; 16];
        getrandom::getrandom(&mut nonce).map_err(storage)?;
        let name = format!(".launch-{:032x}.tmp", u128::from_be_bytes(nonce));
        let mut secret = [0u8; 32];
        getrandom::getrandom(&mut secret).map_err(storage)?;
        let mut text = [0u8; 64];
        const HEX: &[u8] = b"0123456789abcdef";
        for (pair, b) in text.as_chunks_mut::<2>().0.iter_mut().zip(secret) {
            pair[0] = HEX[(b >> 4) as usize];
            pair[1] = HEX[(b & 15) as usize];
        }
        let digest = format!("{:x}", Sha256::digest(text));
        let mut file = File::from(
            openat(
                &dir,
                name.as_str(),
                OFlags::RDWR | OFlags::CREATE | OFlags::EXCL | OFlags::CLOEXEC | OFlags::NOFOLLOW,
                Mode::RUSR | Mode::WUSR,
            )
            .map_err(storage)?,
        );
        file.try_lock().map_err(storage)?;
        file.write_all(&text)
            .and_then(|_| file.sync_all())
            .map_err(storage)?;
        Ok(Self {
            dir,
            path,
            name,
            file,
            digest,
        })
    }

    // Serialize just the local namespace transition. Otherwise an interrupted
    // contender could leave a second pending file between checking the
    // reservation and installing its own slot. Never hold this across an RPC.
    pub(super) fn transition(&self) -> Result<File, Outcome> {
        let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
        let guard = File::from(openat(&self.dir, ".", flags, Mode::empty()).map_err(storage)?);
        guard.try_lock().map_err(|_| Outcome::Unknown)?;
        Ok(guard)
    }

    fn install(&mut self, target: String) -> Result<(), Outcome> {
        self.verify()?;
        renameat_with(
            &self.dir,
            self.name.as_str(),
            &self.dir,
            target.as_str(),
            RenameFlags::NOREPLACE,
        )
        .map_err(|e| {
            if e == Errno::EXIST {
                Outcome::Unknown
            } else {
                Outcome::Storage
            }
        })?;
        self.name = target;
        self.dir.sync_all().map_err(storage)?;
        self.verify()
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

    pub(super) fn publish(mut self, claim: &str) -> Result<(PathBuf, Self), Outcome> {
        let name = Self::binding_name(claim)?;
        self.install(name).map_err(storage)?;
        Ok((self.path.join(&self.name), self))
    }
}

mod reservation;
use reservation::{read_reservation, reservation_name};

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
    fn abrupt_exit_after_rename_releases_only_the_file_lock() {
        const KEY: &str = "MARLOTTE_TEST_PUBLISH_THEN_EXIT";
        if let Some(path) = std::env::var_os(KEY) {
            let candidate = Pending::open(Path::new(&path), "ship", "mate", true).unwrap();
            let (_path, _locked) = candidate.publish(ID).unwrap();
            std::process::exit(23);
        }
        let (_tmp, base) = fixture();
        let status = std::process::Command::new(std::env::current_exe().unwrap())
            .env_clear()
            .env(KEY, &base)
            .args([
                "--exact",
                "hosted::pending::tests::abrupt_exit_after_rename_releases_only_the_file_lock",
            ])
            .status()
            .unwrap();
        assert_eq!(status.code(), Some(23));
        assert!(Pending::open(&base, "ship", "mate", false).is_err());
        let open = || Pending::published(&base, "ship", "mate", ID);
        let recovered = open().unwrap();
        assert!(matches!(open(), Err(Outcome::Unknown)));
        let digest = recovered.digest.clone();
        drop(recovered);
        assert_eq!(open().unwrap().digest, digest);
        let file = base.join("bindings").join(format!("{ID}.token"));
        let old = file.with_extension("old");
        std::fs::rename(&file, &old).unwrap();
        symlink(&old, &file).unwrap();
        assert!(matches!(open(), Err(Outcome::Storage)));
    }

    #[test]
    fn interrupted_stage_or_changed_bytes_cannot_occupy_the_role() {
        let (_dir, base) = fixture();
        let bindings = base.join("bindings");
        std::fs::create_dir(&bindings).unwrap();
        std::fs::set_permissions(&bindings, std::fs::Permissions::from_mode(0o700)).unwrap();
        let stage = || Pending::stage(File::open(&bindings).unwrap(), bindings.clone()).unwrap();
        let crash = stage();
        crash.file.set_len(17).unwrap();
        drop(crash);
        let mut altered = stage();
        let mut first = [0];
        altered.file.read_exact_at(&mut first, 0).unwrap();
        altered
            .file
            .write_all_at(if first[0] == b'a' { b"b" } else { b"a" }, 0)
            .unwrap();
        let slot = "pending-v1.ship.mate.token";
        assert_eq!(altered.install(slot.into()), Err(Outcome::Storage));
        assert!(!bindings.join(slot).exists());
        let winner = Pending::open(&base, "ship", "mate", true).unwrap();
        assert_eq!(winner.file.metadata().unwrap().len(), 64);
        assert!(Pending::open(&base, "ship", "mate", false).is_err());
        let mut other = stage();
        assert_eq!(other.install(slot.into()), Err(Outcome::Unknown));
        winner.verify().unwrap();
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
