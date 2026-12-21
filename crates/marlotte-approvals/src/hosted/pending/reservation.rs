//! The pending credential excludes another launch until rename. Install a
//! durable reservation before that rename, so losing app main cannot open a
//! gap. Keep only the immutable IDs, never a credential or executable input.
use super::*;

pub(super) fn reservation_name(ship: &str, role: &str) -> String {
    format!("hosted-v1.{ship}.{role}.ids")
}

fn ids(claim: &str, request: &str) -> Result<String, Outcome> {
    Pending::binding_name(claim)?;
    if !request.strip_prefix("rq_").is_some_and(|s| {
        s.len() == 26
            && s.bytes()
                .all(|b| b"0123456789ABCDEFGHJKMNPQRSTVWXYZ".contains(&b))
    }) {
        return Err(Outcome::Storage);
    }
    Ok(format!("{claim} {request}\n"))
}

pub(super) fn read_reservation(
    dir: &File,
    name: &str,
) -> Result<Option<(String, String)>, Outcome> {
    let flags = OFlags::RDONLY | OFlags::CLOEXEC | OFlags::NOFOLLOW | OFlags::NONBLOCK;
    let file = match openat(dir, name, flags, Mode::empty()) {
        Ok(fd) => File::from(fd),
        Err(Errno::NOENT) => return Ok(None),
        Err(_) => return Err(Outcome::Storage),
    };
    let m = file.metadata().map_err(storage)?;
    if !m.is_file()
        || m.nlink() != 1
        || m.len() != 60
        || m.mode() & 0o7777 != 0o600
        || m.uid() != rustix::process::geteuid().as_raw()
    {
        return Err(Outcome::Storage);
    }
    let mut data = [0; 60];
    file.read_exact_at(&mut data, 0).map_err(storage)?;
    let text = std::str::from_utf8(&data).map_err(storage)?;
    let (claim, request) = text.trim_end().split_once(' ').ok_or(Outcome::Storage)?;
    if ids(claim, request)? != text {
        return Err(Outcome::Storage);
    }
    Ok(Some((claim.into(), request.into())))
}

impl Pending {
    pub(in crate::hosted) fn recorded(
        home: &Path,
        ship: &str,
        role: &str,
    ) -> Result<Option<(String, String)>, Outcome> {
        let Some(dir) = Self::directory(home, ship, role, false)? else {
            return Ok(None);
        };
        read_reservation(&dir, &reservation_name(ship, role))
    }

    pub(in crate::hosted) fn reserve(
        &self,
        ship: &str,
        role: &str,
        claim: &str,
        request: &str,
    ) -> Result<(), Outcome> {
        self.verify()?;
        let data = ids(claim, request)?;
        let name = reservation_name(ship, role);
        let mut nonce = [0; 16];
        getrandom::getrandom(&mut nonce).map_err(storage)?;
        let tmp = format!(".hosted-{:032x}.tmp", u128::from_be_bytes(nonce));
        let mut file = File::from(
            openat(
                &self.dir,
                tmp.as_str(),
                OFlags::WRONLY | OFlags::CREATE | OFlags::EXCL | OFlags::NOFOLLOW | OFlags::CLOEXEC,
                Mode::RUSR | Mode::WUSR,
            )
            .map_err(storage)?,
        );
        file.write_all(data.as_bytes())
            .and_then(|_| file.sync_all())
            .map_err(storage)?;
        renameat_with(
            &self.dir,
            tmp.as_str(),
            &self.dir,
            name.as_str(),
            RenameFlags::NOREPLACE,
        )
        .map_err(storage)?;
        self.dir.sync_all().map_err(storage)?;
        self.require_reservation(ship, role, claim, request)
    }

    pub(in crate::hosted) fn require_reservation(
        &self,
        ship: &str,
        role: &str,
        claim: &str,
        request: &str,
    ) -> Result<(), Outcome> {
        self.verify()?;
        let recorded = read_reservation(&self.dir, &reservation_name(ship, role))?;
        if !recorded.is_some_and(|(c, r)| c == claim && r == request) {
            return Err(Outcome::Changed);
        }
        Ok(())
    }

    pub(in crate::hosted) fn release(
        &self,
        ship: &str,
        role: &str,
        claim: &str,
        request: &str,
    ) -> Result<(), Outcome> {
        self.require_reservation(ship, role, claim, request)?;
        rustix::fs::unlinkat(
            &self.dir,
            reservation_name(ship, role).as_str(),
            rustix::fs::AtFlags::empty(),
        )
        .map_err(storage)?;
        self.dir.sync_all().map_err(storage)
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
    const CLAIM: &str = "cl_01MACKCQ04NVXESGFTP49H496H";
    const REQUEST: &str = "rq_01MACT9GYVKCJDC88FQSJQ7GS2";

    #[test]
    fn exit_on_both_sides_of_publication_keeps_the_role_reserved() {
        const KEY: &str = "MARLOTTE_TEST_RESERVATION_EXIT";
        if let Some(path) = std::env::var_os(KEY) {
            let base = Path::new(&path);
            let file = Pending::open(base, "ship", "mate", true).unwrap();
            let _guard = file.transition().unwrap();
            file.reserve("ship", "mate", CLAIM, REQUEST).unwrap();
            if std::env::var_os("MARLOTTE_TEST_AFTER_RENAME").is_some() {
                let _published = file.publish(CLAIM).unwrap();
                std::process::exit(32);
            }
            std::process::exit(31);
        }
        for published in [false, true] {
            let tmp = tempfile::tempdir().unwrap();
            let base = tmp.path().canonicalize().unwrap();
            fs::set_permissions(&base, fs::Permissions::from_mode(0o700)).unwrap();
            assert_eq!(Pending::recorded(&base, "ship", "mate").unwrap(), None);
            let mut cmd = Command::new(std::env::current_exe().unwrap());
            cmd.env_clear().env(KEY,&base).args(["--exact","hosted::pending::reservation::tests::exit_on_both_sides_of_publication_keeps_the_role_reserved"]);
            if published {
                cmd.env("MARLOTTE_TEST_AFTER_RENAME", "1");
            }
            assert_eq!(
                cmd.status().unwrap().code(),
                Some(if published { 32 } else { 31 })
            );
            let new = || Pending::open(&base, "ship", "mate", true);
            assert!(matches!(new(), Err(Outcome::Unknown)));
            assert_eq!(
                Pending::recorded(&base, "ship", "mate").unwrap(),
                Some((CLAIM.into(), REQUEST.into()))
            );
            let file = if published {
                Pending::published(&base, "ship", "mate", CLAIM).unwrap()
            } else {
                Pending::open(&base, "ship", "mate", false).unwrap()
            };
            assert!(file.release("ship", "mate", CLAIM, "wrong").is_err());
            assert!(matches!(new(), Err(Outcome::Unknown)));
            Pending::open(&base, "ship", "other", true)
                .unwrap()
                .discard()
                .unwrap();
            Pending::open(&base, "other", "mate", true)
                .unwrap()
                .discard()
                .unwrap();
            let marker = base.join("bindings").join(reservation_name("ship", "mate"));
            assert_eq!(
                fs::read_to_string(&marker).unwrap(),
                format!("{CLAIM} {REQUEST}\n")
            );
            let old = marker.with_extension("saved");
            fs::rename(&marker, &old).unwrap();
            symlink(&old, &marker).unwrap();
            assert!(matches!(new(), Err(Outcome::Storage)));
            assert!(file.release("ship", "mate", CLAIM, REQUEST).is_err());
            fs::remove_file(&marker).unwrap();
            fs::rename(&old, &marker).unwrap();
            file.release("ship", "mate", CLAIM, REQUEST).unwrap();
            if !published {
                file.discard().unwrap();
            }
            new().unwrap().discard().unwrap();
        }
    }
}
