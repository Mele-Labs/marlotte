//! Only trusted native installation may provision storage. Launch and resume
//! compare with that enrollment, even before a new Sitting has its own pins.
mod install;
use super::{Approvals, DesktopHost, Outcome, Store};
use marlotte_engine_client::EngineClient;
use rustix::fs::{open, openat, Mode, OFlags};
use serde_json::{json, Value};
use std::{
    fs::{self, File},
    io::{Read, Write},
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
    sync::Arc,
};

const MARKER: &str = "desktop-roots-v2";
/// No record is longer: two paths, and less than 400 bytes beside them.
const LONGEST: u64 = 16384;
fn storage<T>(_: T) -> Outcome {
    Outcome::Storage
}
fn require(ok: bool) -> Result<(), Outcome> {
    ok.then_some(()).ok_or(Outcome::Storage)
}

/// A directory at a real path: the disk's number, and the file's.
///
/// Both are written down, and only the file's is ever compared. macOS hands the disk's out anew at each
/// start of the Mac, so after one the same folder would look replaced.
#[derive(Clone)]
struct Id {
    disk: String,
    file: String,
}
impl Id {
    fn of(m: &fs::Metadata) -> Self {
        Self {
            disk: m.dev().to_string(),
            file: m.ino().to_string(),
        }
    }
}
impl PartialEq for Id {
    fn eq(&self, other: &Self) -> bool {
        self.file == other.file
    }
}

fn identity(path: &Path, private: bool) -> Result<Id, Outcome> {
    require(path.canonicalize().map_err(storage)?.as_os_str() == path.as_os_str())?;
    let m = path.symlink_metadata().map_err(storage)?;
    require(
        m.is_dir()
            && m.uid() == rustix::process::geteuid().as_raw()
            && (!private || m.mode() & 0o7777 == 0o700),
    )?;
    Ok(Id::of(&m))
}

struct Layout {
    host: PathBuf,
    trees: PathBuf,
    ids: Vec<Id>,
}
impl Layout {
    fn read(home: &Path, ship: &str, repo: &Path) -> Result<Self, Outcome> {
        install::target(home, ship, repo)?;
        let name = home.to_str().ok_or(Outcome::Storage)?;
        let hosts = PathBuf::from(format!("{name}.crew-hosts"));
        let work = PathBuf::from(format!("{name}.crew-worktrees"));
        let roots = [home, hosts.as_path(), work.as_path(), repo];
        for a in roots {
            require(roots.iter().filter(|b| a.starts_with(b)).count() == 1)?;
        }
        let host = hosts.join(ship);
        let trees = work.join(ship);
        let mut ids = Vec::new();
        for path in [home, &hosts, &host, &work, &trees] {
            ids.push(identity(path, true)?);
        }
        ids.push(identity(repo, false)?);
        Ok(Self { host, trees, ids })
    }
    fn directory(&self) -> Result<File, Outcome> {
        let dir = File::from(
            open(
                &self.host,
                OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC,
                Mode::empty(),
            )
            .map_err(storage)?,
        );
        let m = dir.metadata().map_err(storage)?;
        require(self.ids[2] == Id::of(&m))?;
        Ok(dir)
    }
    /// The record of these folders. `kept` is one already there, whose disk numbers are taken as they are.
    fn bytes(
        &self,
        app: &Approvals,
        repo: &Path,
        kept: Option<&[Value]>,
    ) -> Result<Vec<u8>, Outcome> {
        let mut ids = self.ids.clone();
        for prefix in ["claim-attempts-v1-", "thread-posts-v1-"] {
            ids.push(identity(
                &self.host.join(format!("{prefix}{}", app.ship)),
                true,
            )?);
        }
        if let Some(kept) = kept {
            for (n, id) in ids.iter_mut().enumerate() {
                let disk = kept
                    .get(n)
                    .and_then(|pair| pair.get(0))
                    .and_then(Value::as_str)
                    .filter(|disk| {
                        (1..=20).contains(&disk.len()) && disk.bytes().all(|b| b.is_ascii_digit())
                    });
                id.disk = disk.ok_or(Outcome::Storage)?.to_owned();
            }
        }
        let mut record: Vec<Value> = ids
            .into_iter()
            .map(|id| json!([id.disk, id.file]))
            .collect();
        record.extend([
            json!(app.ship),
            json!(app.client.home().to_str().ok_or(Outcome::Storage)?),
            json!(repo.to_str().ok_or(Outcome::Storage)?),
        ]);
        serde_json::to_vec(&record).map_err(storage)
    }
    fn verify(&self, app: &Approvals, repo: &Path) -> Result<(), Outcome> {
        let dir = self.directory()?;
        let mut f = File::from(
            openat(
                &dir,
                MARKER,
                OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::CLOEXEC | OFlags::NONBLOCK,
                Mode::empty(),
            )
            .map_err(storage)?,
        );
        let m = f.metadata().map_err(storage)?;
        require(
            m.is_file()
                && m.uid() == rustix::process::geteuid().as_raw()
                && m.mode() & 0o7777 == 0o600
                && m.nlink() == 1
                && m.len() <= LONGEST,
        )?;
        let mut actual = vec![];
        (&mut f)
            .take(LONGEST + 1)
            .read_to_end(&mut actual)
            .map_err(storage)?;
        // Whole, byte for byte, but for the disk numbers.
        let kept: Vec<Value> = serde_json::from_slice(&actual).map_err(storage)?;
        require(actual == self.bytes(app, repo, Some(&kept))?)
    }
}

impl Approvals {
    /// Resolve the sealed layout before reading any claim or recovery records.
    pub fn reopen_desktop(
        client: EngineClient,
        ship: String,
        repo: &Path,
    ) -> Result<Self, Outcome> {
        let layout = Layout::read(client.home(), &ship, repo)?;
        Self::open(client, ship, &layout.host)
    }

    /// Offline one-shot setup for a trusted, preselected non-daily Engine.
    /// The caller provides empty private Ship storage. Partial installs need
    /// explicit review. Never adopt an earlier pilot's unpinned recovery data.
    fn enroll_desktop(
        client: EngineClient,
        ship: String,
        repo: &Path,
    ) -> Result<Arc<Self>, Outcome> {
        let layout = Layout::read(client.home(), &ship, repo)?;
        let dir = layout.directory()?;
        require(
            fs::read_dir(&layout.host)
                .map_err(storage)?
                .next()
                .is_none(),
        )?;
        let attempts = crate::attempts::Attempts::open(&layout.host, &ship, true)?;
        let app = Arc::new(Self {
            attempts,
            client,
            ship,
        });
        let posts = Store::open(&app, true)?;
        let bytes = layout.bytes(&app, repo, None)?;
        require(Layout::read(app.client.home(), &app.ship, repo)?.ids == layout.ids)?;
        app.attempts.parent()?;
        posts.verify()?;
        let mut f = File::from(
            openat(
                &dir,
                MARKER,
                OFlags::WRONLY | OFlags::CREATE | OFlags::EXCL | OFlags::NOFOLLOW | OFlags::CLOEXEC,
                Mode::RUSR | Mode::WUSR,
            )
            .map_err(storage)?,
        );
        f.write_all(&bytes).map_err(storage)?;
        f.sync_all().map_err(storage)?;
        dir.sync_all().map_err(storage)?;
        layout.verify(&app, repo)?;
        Ok(app)
    }
}

impl DesktopHost {
    pub fn open_enrolled(
        app: Arc<Approvals>,
        host: &Path,
        repo: &Path,
        worktrees: &Path,
    ) -> Result<Self, Outcome> {
        let layout = Layout::read(app.client.home(), &app.ship, repo)?;
        require(
            layout.host.as_os_str() == host.as_os_str()
                && layout.trees.as_os_str() == worktrees.as_os_str(),
        )?;
        let mut service = Self::open(app, host, repo, worktrees)?;
        service.enrolled_repo = Some(repo.to_owned());
        service.verify()?;
        Ok(service)
    }
    pub(super) fn verify_roots(&self, repo: &Path) -> Result<(), Outcome> {
        Layout::read(self.app.client.home(), &self.app.ship, repo)?.verify(&self.app, repo)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::{symlink, PermissionsExt};
    #[test]
    fn only_original_recovery_directories_reopen() {
        let tmp = tempfile::Builder::new()
            .prefix("d21-crew-")
            .permissions(fs::Permissions::from_mode(0o700))
            .tempdir_in(install::TEMP)
            .unwrap();
        let base = tmp.path().canonicalize().unwrap();
        let dir = |p: &str| {
            let path = base.join(p);
            fs::create_dir(&path).unwrap();
            fs::set_permissions(&path, fs::Permissions::from_mode(0o700)).unwrap();
            path
        };
        let home = dir("fixture");
        dir("fixture.crew-hosts");
        dir("fixture.crew-worktrees");
        let host = dir("fixture.crew-hosts/demo");
        let work = dir("fixture.crew-worktrees/demo");
        let repo = dir("repo");
        let other = dir("other");
        let install = || Approvals::enroll_desktop(EngineClient::at(&home), "demo".into(), &repo);
        let old = host.join("desktop-roots-v1");
        fs::write(&old, b"legacy").unwrap();
        assert!(install().is_err());
        fs::remove_file(old).unwrap();
        let app = install().unwrap();
        assert!(install().is_err());
        let reopen = || {
            let fresh = Approvals::open(EngineClient::at(&home), "demo".into(), &host)?;
            DesktopHost::open_enrolled(Arc::new(fresh), &host, &repo, &work)
        };
        let service = reopen().unwrap();
        assert!(DesktopHost::open_enrolled(app, &host, &other, &work).is_err());
        for name in ["claim-attempts-v1-demo", "thread-posts-v1-demo"] {
            let path = host.join(name);
            let saved = host.join("saved");
            fs::rename(&path, &saved).unwrap();
            dir(&format!("fixture.crew-hosts/demo/{name}"));
            assert!(reopen().is_err());
            assert!(service.verify().is_err());
            fs::remove_dir(&path).unwrap();
            symlink(&saved, &path).unwrap();
            assert!(reopen().is_err());
            fs::remove_file(&path).unwrap();
            fs::rename(&saved, &path).unwrap();
            reopen().unwrap();
        }
        let file = host.join(MARKER);
        fs::hard_link(&file, host.join("copy")).unwrap();
        assert!(reopen().is_err());
        fs::remove_file(host.join("copy")).unwrap();
        // As a record is after the Mac was started again: the same folders, on a disk with another number.
        // It opens, and is left as it was.
        let written = fs::read(&file).unwrap();
        let record: Vec<Value> = serde_json::from_slice(&written).unwrap();
        let with = |change: &dyn Fn(&mut Vec<Value>)| {
            let mut other = record.clone();
            change(&mut other);
            fs::write(&file, serde_json::to_vec(&other).unwrap()).unwrap();
            reopen().is_ok()
        };
        for n in 0..8 {
            assert!(with(&|r| r[n][0] = json!("7")), "{n}");
            assert!(!with(&|r| r[n][1] = json!("7")), "{n}");
            assert!(!with(&|r| r[n][0] = json!("7 ")), "{n}");
            assert!(!with(&|r| r[n][0] = json!(7)), "{n}");
        }
        assert!(with(&|r| (0..8).for_each(|n| r[n][0] = json!("7"))));
        let other = fs::read(&file).unwrap();
        service.verify().unwrap();
        assert_eq!(fs::read(&file).unwrap(), other);
        assert!(!with(&|r| r[8] = json!("other")));
        assert!(!with(&|r| r.push(json!("more"))));
        assert!(with(&|_| ()));
        // A folder given an old date is the same folder. macOS moves its creation time back with it.
        for old in [&home, &host, &work, &repo] {
            let done = std::process::Command::new("/usr/bin/touch")
                .args(["-t", "200101010000"])
                .arg(old)
                .status();
            assert!(done.unwrap().success());
        }
        reopen().unwrap();
        // One that was replaced by a copy is not.
        let saved = base.join("saved");
        fs::rename(&home, &saved).unwrap();
        let copied = std::process::Command::new("/bin/cp")
            .arg("-Rp")
            .args([&saved, &home])
            .status();
        assert!(copied.unwrap().success());
        assert!(reopen().is_err());
        fs::remove_dir_all(&home).unwrap();
        fs::rename(&saved, &home).unwrap();
        reopen().unwrap();
        fs::write(&file, b"short").unwrap();
        assert!(reopen().is_err());
        fs::remove_file(file).unwrap();
        assert!(reopen().is_err());
        assert!(install().is_err());
    }

    /// macOS numbers a disk as it is attached, so attaching another one first does what a restart does.
    #[cfg(target_os = "macos")]
    #[test]
    fn the_same_disk_under_another_number_reopens() {
        struct Disk(tempfile::TempDir, PathBuf);
        fn hdiutil(args: &[&str], at: &Path) -> bool {
            let mut run = std::process::Command::new("/usr/bin/hdiutil");
            run.args(args).arg(at).arg("-quiet");
            run.status().unwrap().success()
        }
        impl Disk {
            fn new() -> Self {
                let tmp = tempfile::Builder::new()
                    .prefix("d21-crew-")
                    .permissions(fs::Permissions::from_mode(0o700))
                    .tempdir_in(install::TEMP)
                    .unwrap();
                let image = tmp.path().with_extension("dmg");
                let made = Self(tmp, image);
                let args = ["create", "-size", "20m", "-fs", "APFS"];
                assert!(hdiutil(&args, &made.1));
                made
            }
            fn attach(&self) {
                let image = self.1.to_str().unwrap();
                let args = ["attach", image, "-nobrowse", "-mountpoint"];
                assert!(hdiutil(&args, self.0.path()));
            }
            fn detach(&self) -> bool {
                hdiutil(&["detach", "-force"], self.0.path())
            }
        }
        impl Drop for Disk {
            fn drop(&mut self) {
                self.detach();
                let _ = fs::remove_file(&self.1);
            }
        }
        let (one, two) = (Disk::new(), Disk::new());
        one.attach();
        let base = one.0.path();
        let (home, repo) = (base.join("fixture"), base.join("repo"));
        for path in [&home, &repo] {
            fs::create_dir(path).unwrap();
        }
        // The disk's own folder is open to others when it is made.
        for path in [base, &home, &repo] {
            fs::set_permissions(path, fs::Permissions::from_mode(0o700)).unwrap();
        }
        let client = || EngineClient::at(&home);
        drop(Approvals::install_desktop(client(), "demo".into(), &repo).unwrap());
        let host = base.join("fixture.crew-hosts/demo");
        let was = (home.metadata().unwrap().dev(), fs::read(host.join(MARKER)).unwrap());
        assert!(one.detach());
        two.attach();
        one.attach();
        assert_ne!(home.metadata().unwrap().dev(), was.0);
        let app = Approvals::reopen_desktop(client(), "demo".into(), &repo).unwrap();
        let trees = base.join("fixture.crew-worktrees/demo");
        let service = DesktopHost::open_enrolled(Arc::new(app), &host, &repo, &trees).unwrap();
        service.verify().unwrap();
        assert_eq!(fs::read(host.join(MARKER)).unwrap(), was.1);
    }
}
