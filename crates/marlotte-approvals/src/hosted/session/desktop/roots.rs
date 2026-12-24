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
fn storage<T>(_: T) -> Outcome {
    Outcome::Storage
}
fn require(ok: bool) -> Result<(), Outcome> {
    ok.then_some(()).ok_or(Outcome::Storage)
}

fn identity(path: &Path, private: bool) -> Result<Value, Outcome> {
    require(path.canonicalize().map_err(storage)?.as_os_str() == path.as_os_str())?;
    let m = path.symlink_metadata().map_err(storage)?;
    require(
        m.is_dir()
            && m.uid() == rustix::process::geteuid().as_raw()
            && (!private || m.mode() & 0o7777 == 0o700),
    )?;
    Ok(json!([m.dev().to_string(), m.ino().to_string()]))
}

struct Layout {
    host: PathBuf,
    trees: PathBuf,
    ids: Vec<Value>,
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
        require(self.ids[2] == json!([m.dev().to_string(), m.ino().to_string()]))?;
        Ok(dir)
    }
    fn bytes(&self, app: &Approvals, repo: &Path) -> Result<Vec<u8>, Outcome> {
        let mut ids = self.ids.clone();
        for prefix in ["claim-attempts-v1-", "thread-posts-v1-"] {
            ids.push(identity(
                &self.host.join(format!("{prefix}{}", app.ship)),
                true,
            )?);
        }
        ids.extend([
            json!(app.ship),
            json!(app.client.home().to_str().ok_or(Outcome::Storage)?),
            json!(repo.to_str().ok_or(Outcome::Storage)?),
        ]);
        serde_json::to_vec(&ids).map_err(storage)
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
        let expected = self.bytes(app, repo)?;
        require(
            m.is_file()
                && m.uid() == rustix::process::geteuid().as_raw()
                && m.mode() & 0o7777 == 0o600
                && m.nlink() == 1
                && m.len() == expected.len() as u64,
        )?;
        let mut actual = vec![];
        (&mut f)
            .take(m.len() + 1)
            .read_to_end(&mut actual)
            .map_err(storage)?;
        require(actual == expected)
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
        let bytes = layout.bytes(&app, repo)?;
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
        fs::write(&file, b"short").unwrap();
        assert!(reopen().is_err());
        fs::remove_file(file).unwrap();
        assert!(reopen().is_err());
        assert!(install().is_err());
    }
}
