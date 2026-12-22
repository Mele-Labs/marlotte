//! The owner's credential, where the Engine keeps it (docs/fleet/recovery.md). It goes from here to
//! the Engine client and nowhere else. An older Engine's `<home>/owner.token` is not looked for:
//! the Engine itself moves that file.
use rustix::fs::{open, openat, Mode, OFlags};
use std::{
    fs::{File, Metadata},
    io::{Error, ErrorKind, Read, Result},
    os::unix::fs::MetadataExt,
    path::Path,
};

/// 32 random bytes in hex, with no newline.
const LENGTH: u64 = 64;

fn require(ok: bool) -> Result<()> {
    ok.then_some(())
        .ok_or_else(|| ErrorKind::PermissionDenied.into())
}

fn private(m: &Metadata, mode: u32) -> bool {
    m.uid() == rustix::process::geteuid().as_raw() && m.mode() & 0o7777 == mode
}

pub(crate) fn owner(home: &Path) -> Result<String> {
    let file = OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::CLOEXEC | OFlags::NONBLOCK;
    let dir = file | OFlags::DIRECTORY;
    let home = open(home, dir, Mode::empty())?;
    let folder = File::from(openat(&home, "private", dir, Mode::empty())?);
    require(private(&folder.metadata()?, 0o700))?;
    let token = File::from(openat(&folder, "owner.token", file, Mode::empty())?);
    let m = token.metadata()?;
    require(m.is_file() && m.nlink() == 1 && private(&m, 0o600))?;
    let mut text = String::new();
    token.take(LENGTH + 1).read_to_string(&mut text)?;
    let hex = |b: u8| b.is_ascii_digit() || (b'a'..=b'f').contains(&b);
    if text.len() as u64 != LENGTH || !text.bytes().all(hex) {
        return Err(Error::from(ErrorKind::InvalidData));
    }
    Ok(text)
}
