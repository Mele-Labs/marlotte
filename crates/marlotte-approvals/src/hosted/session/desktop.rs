//! Desktop pilot only. The supervisor and native main must agree on one
//! stable private directory before either a new claim or a resume.
use super::{threads::outbox::Store, Approvals, Outcome, Session, Start};
use std::{path::Path, sync::Arc};

pub struct DesktopHost {
    app: Arc<Approvals>,
    posts: Arc<Store>,
}

impl DesktopHost {
    /// All paths come from trusted main. Use the supervisor's canonical
    /// hostDir, repository and existing worktree root, never renderer input.
    /// Enrollment is separate. Missing state must not be silently recreated.
    pub fn open(
        app: Arc<Approvals>,
        host_dir: &Path,
        repo: &Path,
        worktrees: &Path,
    ) -> Result<Self, Outcome> {
        fn canonical(p: &Path) -> Result<(), Outcome> {
            if p.is_dir()
                && p.canonicalize().map_err(|_| Outcome::Storage)?.as_os_str() == p.as_os_str()
            {
                Ok(())
            } else {
                Err(Outcome::Storage)
            }
        }
        canonical(host_dir)?;
        if app.attempts.parent()?.as_os_str() != host_dir.as_os_str() {
            return Err(Outcome::Storage);
        }
        for other in [repo, worktrees, app.client.home()] {
            canonical(other)?;
            if host_dir.starts_with(other) || other.starts_with(host_dir) {
                return Err(Outcome::Storage);
            }
        }
        let posts = Arc::new(Store::open(&app, false)?);
        Ok(Self { app, posts })
    }

    pub fn scope(&self) -> (&str, &Path) {
        (&self.app.ship, self.app.client.home())
    }

    pub fn verify(&self) -> Result<(), Outcome> {
        self.app.attempts.parent()?;
        self.posts.verify()
    }

    /// Hold for the lifetime of the single main-process opening registry.
    pub fn opening_lease(&self) -> Result<std::fs::File, Outcome> {
        self.verify()?;
        self.posts.opening_lease()
    }

    pub async fn prepare(&self, role: String, start: Start) -> Result<Session, Outcome> {
        self.verify()?;
        Session::prepare_inner(self.app.clone(), role, start, Some(self.posts.clone())).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use marlotte_engine_client::EngineClient;
    use std::{
        fs,
        os::unix::fs::{symlink, PermissionsExt},
    };

    #[tokio::test]
    async fn require_enrolled_supervisor_root_before_engine_access() {
        let tmp = tempfile::tempdir().unwrap();
        let base = tmp.path().canonicalize().unwrap();
        let dir = |name: &str| {
            let p = base.join(name);
            fs::create_dir(&p).unwrap();
            fs::set_permissions(&p, fs::Permissions::from_mode(0o700)).unwrap();
            p
        };
        let root = dir("host");
        let repo = dir("project");
        let work = dir("work");
        let engine = dir("engine");
        let wrong = dir("spare");
        let inside = dir("host/work");
        let alias = base.join("alias");
        symlink(&root, &alias).unwrap();
        Approvals::enroll(&root, "fixture").unwrap();
        let app_for = |home: &Path| {
            Arc::new(Approvals::open(EngineClient::at(home), "fixture".into(), &root).unwrap())
        };
        let app = app_for(&engine);
        let open = || DesktopHost::open(app.clone(), &root, &repo, &work);
        assert!(open().is_err());
        let posts = root.join("thread-posts-v1-fixture");
        assert!(!posts.exists());
        app.enroll_posts().unwrap();
        for other in [&wrong, &alias, &repo] {
            assert!(DesktopHost::open(app.clone(), other, &repo, &work).is_err());
        }
        for other in [&inside, &base, &root] {
            assert!(DesktopHost::open(app.clone(), &root, other, &work).is_err());
            assert!(DesktopHost::open(app.clone(), &root, &repo, other).is_err());
            assert!(DesktopHost::open(app_for(other), &root, &repo, &work).is_err());
        }
        let host = open().unwrap();
        let lease = host.opening_lease().unwrap();
        let other = open().unwrap();
        assert!(other.opening_lease().is_err());
        drop(lease);
        drop(other.opening_lease().unwrap());
        fs::rename(&posts, root.join("saved")).unwrap();
        assert!(open().is_err());
        assert!(!posts.exists());
        dir("host/thread-posts-v1-fixture");
        let fresh = Start::Fresh {
            provider: "fixture".into(),
            harness: "fake".into(),
            label: "test".into(),
        };
        assert!(matches!(
            host.prepare("engineer".into(), fresh).await,
            Err(Outcome::Storage)
        ));
        assert_eq!(fs::read_dir(engine).unwrap().count(), 0);
    }
}
