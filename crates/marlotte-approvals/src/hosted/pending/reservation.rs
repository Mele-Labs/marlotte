//! The pending credential excludes another launch until rename. Install a
//! durable reservation before that rename, so losing app main cannot open a
//! gap. App main alone can record the spawned group or a known failed spawn.
//! No credential or executable input goes into the reservation.
use super::*;
use rustix::process::{getpgid, getpgrp, test_kill_process_group, Pid};

struct Record {
    claim: String,
    request: String,
    process: Process,
}

#[derive(Clone, Copy, PartialEq)]
enum Process {
    Unrecorded,
    Unused,
    Group(Pid),
}

impl Process {
    fn parse(line: &str) -> Result<Self, Outcome> {
        match line {
            "" => Ok(Self::Unrecorded),
            "unused\n" => Ok(Self::Unused),
            _ => {
                let raw = line
                    .strip_prefix("group ")
                    .and_then(|s| s.strip_suffix('\n'))
                    .and_then(|s| s.parse::<i32>().ok())
                    .filter(|&i| i > 1)
                    .ok_or(Outcome::Storage)?;
                if format!("group {raw}\n") != line {
                    return Err(Outcome::Storage);
                }
                Ok(Self::Group(Pid::from_raw(raw).ok_or(Outcome::Storage)?))
            }
        }
    }

    fn stopped(self) -> Result<(), Outcome> {
        match self {
            Self::Unused => Ok(()),
            Self::Group(pid) if test_kill_process_group(pid) == Err(Errno::SRCH) => Ok(()),
            _ => Err(Outcome::Unknown),
        }
    }
}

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
    Ok(record(dir, name)?.map(|v| (v.claim, v.request)))
}

fn record(dir: &File, name: &str) -> Result<Option<Record>, Outcome> {
    let flags = OFlags::RDONLY | OFlags::CLOEXEC | OFlags::NOFOLLOW | OFlags::NONBLOCK;
    let file = match openat(dir, name, flags, Mode::empty()) {
        Ok(fd) => File::from(fd),
        Err(Errno::NOENT) => return Ok(None),
        Err(_) => return Err(Outcome::Storage),
    };
    let m = file.metadata().map_err(storage)?;
    if !m.is_file()
        || m.nlink() != 1
        || !(60..=77).contains(&m.len())
        || m.mode() & 0o7777 != 0o600
        || m.uid() != rustix::process::geteuid().as_raw()
    {
        return Err(Outcome::Storage);
    }
    let mut data = vec![0; m.len() as usize];
    file.read_exact_at(&mut data, 0).map_err(storage)?;
    let text = std::str::from_utf8(&data).map_err(storage)?;
    let (text, detail) = text.split_at_checked(60).ok_or(Outcome::Storage)?;
    let (claim, request) = text.trim_end().split_once(' ').ok_or(Outcome::Storage)?;
    if ids(claim, request)? != text {
        return Err(Outcome::Storage);
    }
    Ok(Some(Record {
        claim: claim.into(),
        request: request.into(),
        process: Process::parse(detail)?,
    }))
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
        self.write_record(&name, &data, RenameFlags::NOREPLACE)?;
        self.require_reservation(ship, role, claim, request)
    }

    fn write_record(&self, name: &str, data: &str, flags: RenameFlags) -> Result<(), Outcome> {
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
        renameat_with(&self.dir, tmp.as_str(), &self.dir, name, flags).map_err(storage)?;
        self.dir.sync_all().map_err(storage)?;
        Ok(())
    }

    fn process(
        &self,
        ship: &str,
        role: &str,
        claim: &str,
        request: &str,
    ) -> Result<Process, Outcome> {
        self.verify()?;
        let row = record(&self.dir, &reservation_name(ship, role))?.ok_or(Outcome::Changed)?;
        if row.claim != claim || row.request != request {
            return Err(Outcome::Changed);
        }
        Ok(row.process)
    }

    pub(in crate::hosted) fn record_process(
        &self,
        ship: &str,
        role: &str,
        claim: &str,
        request: &str,
        child: Option<u32>,
    ) -> Result<(), Outcome> {
        if !self.is_published() || self.process(ship, role, claim, request)? != Process::Unrecorded
        {
            return Err(Outcome::Changed);
        }
        let mut data = ids(claim, request)?;
        let expected = if let Some(raw) = child {
            let pid = i32::try_from(raw)
                .ok()
                .filter(|&v| v > 1)
                .and_then(Pid::from_raw)
                .ok_or(Outcome::Unknown)?;
            if pid == getpgrp() || getpgid(Some(pid)) != Ok(pid) {
                return Err(Outcome::Unknown);
            }
            data.push_str(&format!("group {raw}\n"));
            Process::Group(pid)
        } else {
            data.push_str("unused\n");
            Process::Unused
        };
        // The original published handle still holds the credential lock.
        self.write_record(&reservation_name(ship, role), &data, RenameFlags::empty())?;
        if self.process(ship, role, claim, request)? != expected {
            return Err(Outcome::Changed);
        }
        Ok(())
    }

    pub(in crate::hosted) fn require_leader(
        &self,
        ship: &str,
        role: &str,
        claim: &str,
        request: &str,
        child: u32,
    ) -> Result<(), Outcome> {
        let Process::Group(pid) = self.process(ship, role, claim, request)? else {
            return Err(Outcome::Changed);
        };
        if pid.as_raw_pid() as u32 != child || pid == getpgrp() || getpgid(Some(pid)) != Ok(pid) {
            return Err(Outcome::Changed);
        }
        Ok(())
    }

    pub(in crate::hosted) fn recorded_group(
        &self,
        ship: &str,
        role: &str,
        claim: &str,
        request: &str,
    ) -> Result<u32, Outcome> {
        match self.process(ship, role, claim, request)? {
            Process::Group(pid) => Ok(pid.as_raw_pid() as u32),
            _ => Err(Outcome::Unknown),
        }
    }

    pub(in crate::hosted) fn require_stopped(
        &self,
        ship: &str,
        role: &str,
        claim: &str,
        request: &str,
    ) -> Result<(), Outcome> {
        self.process(ship, role, claim, request)?.stopped()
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
        if self.is_published() {
            self.require_stopped(ship, role, claim, request)?;
        } else {
            self.require_reservation(ship, role, claim, request)?;
        }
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
    fn host_loss_does_not_prove_the_group_is_gone() {
        use std::os::unix::process::CommandExt;
        use std::process::Stdio;
        const KEY: &str = "MARLOTTE_TEST_HOST_LOSS";
        if let Some(path) = std::env::var_os(KEY) {
            let file = Pending::open(Path::new(&path), "ship", "mate", true).unwrap();
            file.reserve("ship", "mate", CLAIM, REQUEST).unwrap();
            let (_, file) = file.publish(CLAIM).unwrap();
            // Intentionally outlives this test host. Its only input is a pipe
            // held by the parent test, whose exit also closes the pipe.
            let child = Command::new("/bin/cat")
                .env_clear()
                .process_group(0)
                .stdin(Stdio::inherit())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .unwrap();
            file.record_process("ship", "mate", CLAIM, REQUEST, Some(child.id()))
                .unwrap();
            std::process::exit(37);
        }
        let tmp = tempfile::tempdir().unwrap();
        let base = tmp.path().canonicalize().unwrap();
        fs::set_permissions(&base, fs::Permissions::from_mode(0o700)).unwrap();
        let mut host = Command::new(std::env::current_exe().unwrap())
            .env_clear()
            .env(KEY, &base)
            .args([
                "--exact",
                "hosted::pending::reservation::tests::host_loss_does_not_prove_the_group_is_gone",
            ])
            .stdin(Stdio::piped())
            .spawn()
            .unwrap();
        let pipe = host.stdin.take().unwrap();
        assert_eq!(host.wait().unwrap().code(), Some(37));
        let file = Pending::published(&base, "ship", "mate", CLAIM).unwrap();
        let stopped = || file.require_stopped("ship", "mate", CLAIM, REQUEST);
        assert_eq!(stopped(), Err(Outcome::Unknown));
        assert_eq!(
            file.release("ship", "mate", CLAIM, REQUEST),
            Err(Outcome::Unknown)
        );
        assert!(matches!(
            Pending::open(&base, "ship", "mate", true),
            Err(Outcome::Unknown)
        ));
        drop(pipe);
        for _ in 0..250 {
            if stopped().is_ok() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        file.release("ship", "mate", CLAIM, REQUEST).unwrap();
        Pending::open(&base, "ship", "mate", true)
            .unwrap()
            .discard()
            .unwrap();
    }

    #[test]
    fn unknown_process_is_not_a_failed_spawn() {
        let tmp = tempfile::tempdir().unwrap();
        let base = tmp.path().canonicalize().unwrap();
        fs::set_permissions(&base, fs::Permissions::from_mode(0o700)).unwrap();
        let file = Pending::open(&base, "ship", "mate", true).unwrap();
        file.reserve("ship", "mate", CLAIM, REQUEST).unwrap();
        let (_, file) = file.publish(CLAIM).unwrap();
        let write = |pid| file.record_process("ship", "mate", CLAIM, REQUEST, pid);
        for pid in [0, 1, u32::MAX, std::process::id()] {
            assert_eq!(write(Some(pid)), Err(Outcome::Unknown));
        }
        for line in [
            "group 0\n",
            "group 1\n",
            "group 02\n",
            "group -3\n",
            "group 2147483648\n",
            "unused",
            "unused\nextra",
        ] {
            assert!(Process::parse(line).is_err());
        }
        assert_eq!(
            file.require_stopped("ship", "mate", CLAIM, REQUEST),
            Err(Outcome::Unknown)
        );
        write(None).unwrap();
        assert_eq!(write(None), Err(Outcome::Changed));
        file.release("ship", "mate", CLAIM, REQUEST).unwrap();
    }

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
            if published {
                assert_eq!(
                    file.release("ship", "mate", CLAIM, REQUEST),
                    Err(Outcome::Unknown)
                );
                assert!(matches!(new(), Err(Outcome::Unknown)));
                continue;
            }
            file.release("ship", "mate", CLAIM, REQUEST).unwrap();
            if !published {
                file.discard().unwrap();
            }
            new().unwrap().discard().unwrap();
        }
    }
}
