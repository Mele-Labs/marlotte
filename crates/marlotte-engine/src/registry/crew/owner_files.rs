//! A-011 owner file migration. All file operations are relative to open directories.
//! No path failure is treated as a lost credential except an absent file.
use crate::store::Internal;
use marlotte_engine_api::EngineError;
use rustix::fs::{mkdirat, open, openat, renameat, unlinkat, AtFlags, Mode, OFlags};
use rustix::io::Errno;
use std::{
    fs::File,
    io::{Read, Write},
    os::unix::fs::MetadataExt,
    path::Path,
};

const NAME: &str = "owner.token";
pub(super) struct OwnerFiles {
    home: File,
    private: File,
}

fn unsafe_path() -> EngineError {
    EngineError::internal(
        "Check the private directory and owner.token ownership, permissions and file type.",
    )
}

impl OwnerFiles {
    pub(super) fn open(path: &Path) -> Result<Self, EngineError> {
        let flags = OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC;
        let home = File::from(open(path, flags, Mode::empty()).internal()?);
        let uid = rustix::process::geteuid().as_raw();
        if home.metadata().internal()?.uid() != uid {
            return Err(unsafe_path());
        }
        match mkdirat(&home, "private", Mode::RWXU) {
            Ok(()) => home.sync_all().internal()?,
            Err(Errno::EXIST) => {}
            Err(e) => {
                return Err(EngineError::internal(format!(
                    "Cannot create private directory: {e}"
                )))
            }
        }
        let private = File::from(openat(&home, "private", flags, Mode::empty()).internal()?);
        let info = private.metadata().internal()?;
        if info.uid() != uid || info.mode() & 0o7777 != 0o700 {
            return Err(unsafe_path());
        }
        Ok(Self { home, private })
    }

    fn read(dir: &File) -> Result<Option<Vec<u8>>, EngineError> {
        let flags = OFlags::RDONLY | OFlags::NONBLOCK | OFlags::NOFOLLOW | OFlags::CLOEXEC;
        let file = match openat(dir, NAME, flags, Mode::empty()) {
            Ok(fd) => File::from(fd),
            Err(Errno::NOENT) => return Ok(None),
            Err(_) => return Err(unsafe_path()),
        };
        let info = file.metadata().internal()?;
        if !info.is_file()
            || info.nlink() != 1
            || info.uid() != rustix::process::geteuid().as_raw()
            || info.mode() & 0o7777 != 0o600
        {
            return Err(unsafe_path());
        }
        let mut bytes = Vec::new();
        file.take(4097).read_to_end(&mut bytes).internal()?;
        if bytes.len() > 4096 {
            return Err(unsafe_path());
        }
        Ok(Some(bytes))
    }

    pub(super) fn private(&self) -> Result<Option<Vec<u8>>, EngineError> {
        Self::read(&self.private)
    }
    pub(super) fn legacy(&self) -> Result<Option<Vec<u8>>, EngineError> {
        Self::read(&self.home)
    }

    pub(super) fn install(&self, token: &[u8]) -> Result<(), EngineError> {
        let staged = format!(
            "owner.token.{}",
            crate::ids::ulid(time::OffsetDateTime::now_utc())
        );
        let flags =
            OFlags::WRONLY | OFlags::CREATE | OFlags::EXCL | OFlags::NOFOLLOW | OFlags::CLOEXEC;
        let mut file = File::from(
            openat(
                &self.private,
                staged.as_str(),
                flags,
                Mode::RUSR | Mode::WUSR,
            )
            .internal()?,
        );
        let result = (|| {
            rustix::fs::fchmod(&file, Mode::RUSR | Mode::WUSR).internal()?;
            file.write_all(token).internal()?;
            file.sync_all().internal()?;
            renameat(&self.private, staged.as_str(), &self.private, NAME).internal()?;
            Ok(())
        })();
        if result.is_err() {
            let _ = unlinkat(&self.private, staged.as_str(), AtFlags::empty());
        }
        result
    }

    pub(super) fn finish(&self) -> Result<(), EngineError> {
        // Repeat both syncs on recovery even when the previous rename is already visible.
        self.private.sync_all().internal()?;
        self.home.sync_all().internal()?;
        match unlinkat(&self.home, NAME, AtFlags::empty()) {
            Ok(()) => self.home.sync_all().internal(),
            Err(Errno::NOENT) => Ok(()),
            Err(e) => Err(EngineError::internal(format!(
                "Cannot retire legacy owner.token: {e}"
            ))),
        }
    }
}
