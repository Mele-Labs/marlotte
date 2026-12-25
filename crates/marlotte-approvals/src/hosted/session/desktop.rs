//! Desktop pilot only. The supervisor and native main must agree on one
//! stable private directory before either a new claim or a resume.
mod conversation;
mod left_over;
mod layouts;
mod pages;
mod recipient;
mod release;
mod reports;
mod roots;
mod structure;
use super::{threads::outbox::Store, Approvals, Outcome, Session, Start};
pub use pages::{ListedPages, PageError};
pub use release::HolderError;
pub use reports::{Answer, Answers, Keeps};
use std::{path::Path, sync::Arc};

pub struct DesktopHost {
    enrolled_repo: Option<std::path::PathBuf>,
    app: Arc<Approvals>,
    posts: Arc<Store>,
    review: std::sync::Mutex<Option<release::Review>>,
}

/// Keeps the publication locked while trusted main checks the process group.
/// Dropping the probe leaves the reservation intact.
pub struct Interrupted {
    app: Arc<Approvals>,
    posts: Arc<Store>,
    file: super::super::Pending,
    role: String,
    claim: String,
    request: String,
    group: u32,
}
impl Interrupted {
    pub fn group(&self) -> u32 {
        self.group
    }

    /// Explicit Resume only, after main independently observed ESRCH.
    /// Native checks the group again before and after reading the receipt.
    pub async fn confirm_exit(self) -> Result<String, Outcome> {
        self.posts.verify()?;
        let host = self.app.hosting().await?;
        self.posts.verify()?;
        host.reconcile_locked(
            self.file,
            &self.role,
            &self.claim,
            &self.request,
            None,
            Some(self.group),
        )
        .await
    }
}

// Desktop needs enrollment and bound thread delivery in addition to the
// smaller hosted-launch contract. Do not extend that contract for recovery
// callers that only need to withdraw a stopped launch.
fn desktop_catalogue(ops: &[marlotte_engine_api::OpInfo]) -> bool {
    use marlotte_engine_api::{
        CrewRegister, OpInfo, ThreadsList, ThreadsOpen, ThreadsPost, ThreadsRead,
    };
    super::super::compatible(ops)
        && [
            OpInfo::of::<CrewRegister>(),
            OpInfo::of::<ThreadsOpen>(),
            OpInfo::of::<ThreadsList>(),
            OpInfo::of::<ThreadsRead>(),
            OpInfo::of::<ThreadsPost>(),
        ]
        .iter()
        .all(|required| {
            let mut found = ops
                .iter()
                .filter(|op| op.name == required.name && op.v == required.v);
            found.next() == Some(required) && found.next().is_none()
        })
}

// Exactly the owner conversation's operations, each once at version 1. No
// hosted launch, claim or decision operation is required or implied.
fn owner_catalogue(ops: &[marlotte_engine_api::OpInfo]) -> bool {
    use marlotte_engine_api::{
        AuthorityLimitToMessaging, AuthorityPreviewMessagingLimit, CrewRoles, CrewRoster, OpInfo,
        ThreadsList, ThreadsOpen, ThreadsPostToHolder, ThreadsRead,
    };
    [
        OpInfo::of::<CrewRoles>(),
        OpInfo::of::<CrewRoster>(),
        OpInfo::of::<ThreadsOpen>(),
        OpInfo::of::<ThreadsList>(),
        OpInfo::of::<ThreadsRead>(),
        OpInfo::of::<ThreadsPostToHolder>(),
        OpInfo::of::<AuthorityPreviewMessagingLimit>(),
        OpInfo::of::<AuthorityLimitToMessaging>(),
    ]
    .iter()
    .all(|required| {
        let mut found = ops
            .iter()
            .filter(|op| op.name == required.name && op.v == required.v);
        required.v == 1 && found.next() == Some(required) && found.next().is_none()
    })
}

impl DesktopHost {
    async fn check_dialogue(&self) -> Result<(), Outcome> {
        use marlotte_engine_api::{CatalogueList, NoInput};
        if self.enrolled_repo.is_none() {
            return Err(Outcome::Storage);
        }
        self.verify()?;
        let (catalogue, _) = self.app.call::<CatalogueList>(&NoInput {}, None).await?;
        self.verify()?;
        if !owner_catalogue(&catalogue.operations) {
            return Err(Outcome::ReviewRequired);
        }
        Ok(())
    }

    /// Resolve the selected Ship role without exporting claims or credentials.
    /// This snapshot is not a grant. Posts must still check the exact holder.
    pub async fn dialogue_recipient(
        &self,
        role: crate::enrollment::Role,
    ) -> Result<(String, String, u32, String), Outcome> {
        self.check_dialogue().await?;
        use marlotte_engine_api::{CrewRoster, ListRoster};
        let (roster, _) = self
            .app
            .call::<CrewRoster>(
                &ListRoster {
                    ship: Some(self.app.ship.clone()),
                },
                None,
            )
            .await?;
        self.verify()?;
        recipient::recipient(&self.app.ship, role, &roster)
    }

    /// Trusted native main only. One conversation with the role's current
    /// holder in this host's own Ship, over the existing authenticated
    /// client. The renderer never receives the client or chooses the Ship.
    pub async fn owner_dialogue(
        &self,
        voyage: &str,
        role: &str,
        binding: &str,
        epoch: u32,
    ) -> Result<marlotte_engine_client::owner_dialogue::OwnerDialogue, Outcome> {
        use crate::enrollment::Role;
        use marlotte_engine_client::owner_dialogue::OwnerDialogue;
        let selected = [Role::FirstMate, Role::Engineer]
            .into_iter()
            .find(|candidate| candidate.name() == role)
            .ok_or(Outcome::Refused)?;
        let (_, current, generation, _) = self.dialogue_recipient(selected).await?;
        if current != binding || generation != epoch {
            return Err(Outcome::Changed);
        }
        OwnerDialogue::new(
            self.app.client.clone(),
            &self.app.ship,
            voyage,
            role,
            binding,
            epoch,
        )
        .ok_or(Outcome::Refused)
    }

    /// Authenticated, read-only preflight. No credentials, catalogue or
    /// diagnostic strings cross the native boundary. Recheck per launch.
    ///
    /// `Ok(false)` when no answer came: nothing was decided, and it may be asked again. Any answer
    /// but the right one is an error, and stays one.
    pub async fn check_desktop(&self) -> Result<bool, Outcome> {
        use marlotte_engine_api::{Call, CatalogueList, NoInput};
        use marlotte_engine_client::ClientError::{NotAnswering, Starting, Unreachable};
        self.verify()?;
        // The client has a limit of its own.
        let asked = Call::of::<CatalogueList>(&NoInput {});
        let reply = match self.app.client.call(asked).await {
            Err(NotAnswering(_) | Starting(_) | Unreachable(_)) => return Ok(false),
            reply => reply.map_err(|_| Outcome::Offline)?,
        };
        let (catalogue, _) = Approvals::decode::<CatalogueList>(reply)?;
        self.verify()?;
        if !desktop_catalogue(&catalogue.operations) {
            return Err(Outcome::ReviewRequired);
        }
        Ok(true)
    }

    pub fn interrupted(
        &self,
        role: String,
        claim: String,
        request: String,
    ) -> Result<Option<Interrupted>, Outcome> {
        use super::super::Pending;
        self.verify()?;
        let home = self.app.client.home();
        let ship = &self.app.ship;
        if Pending::recorded(home, ship, &role)?.is_none() {
            return Ok(None);
        }
        let file = Pending::published(home, ship, &role, &claim)?;
        let group = file.recorded_group(ship, &role, &claim, &request)?;
        Ok(Some(Interrupted {
            app: self.app.clone(),
            posts: self.posts.clone(),
            file,
            role,
            claim,
            request,
            group,
        }))
    }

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
        Ok(Self {
            app,
            posts,
            enrolled_repo: None,
            review: Default::default(),
        })
    }

    pub fn scope(&self) -> (&str, &Path) {
        (&self.app.ship, self.app.client.home())
    }

    pub fn verify(&self) -> Result<(), Outcome> {
        if let Some(repo) = &self.enrolled_repo {
            self.verify_roots(repo)?;
        }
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

#[cfg(test)]
mod desktop_tests {
    use super::{desktop_catalogue, owner_catalogue};

    #[test]
    fn external_messages_require_all_guarded_operations_once() {
        let mut all = marlotte_engine_api::catalogue().operations;
        all.retain(|op| op.name != "threads.post" && op.name != "crew.claim_hosted");
        assert!(owner_catalogue(&all));
        for name in [
            "crew.roles",
            "crew.roster",
            "threads.open",
            "threads.list",
            "threads.read",
            "threads.post_to_holder",
            "authority.preview_messaging_limit",
            "authority.limit_to_messaging",
        ] {
            let mut ops = all.clone();
            let index = ops
                .iter()
                .position(|op| op.name == name && op.v == 1)
                .unwrap();
            let original = ops.remove(index);
            assert!(!owner_catalogue(&ops));
            ops.push(original.clone());
            ops.push(original);
            assert!(!owner_catalogue(&ops));
            ops.pop();
            ops.last_mut().unwrap().result_schema = serde_json::Value::Null;
            assert!(!owner_catalogue(&ops));
        }
    }

    #[test]
    fn desktop_requires_unambiguous_hosting_enrollment_and_delivery() {
        let all = marlotte_engine_api::catalogue().operations;
        assert!(desktop_catalogue(&all));
        for name in [
            "crew.roles",
            "crew.register",
            "crew.claim_hosted",
            "crew.lookup_hosted",
            "crew.withdraw_hosted",
            "authority.requests",
            "authority.decide",
            "threads.open",
            "threads.list",
            "threads.read",
            "threads.post",
        ] {
            let mut ops = all.clone();
            let i = ops
                .iter()
                .position(|op| op.name == name && op.v == 1)
                .unwrap_or_else(|| panic!("{name}"));
            let required = ops.remove(i);
            assert!(!desktop_catalogue(&ops), "missing {name}");
            let mut wrong = required.clone();
            wrong.v += 1;
            ops.push(wrong);
            assert!(!desktop_catalogue(&ops), "wrong version {name}");
            ops.push(required.clone());
            assert!(desktop_catalogue(&ops), "additional version {name}");
            ops.push(required);
            assert!(!desktop_catalogue(&ops), "duplicate {name}");
            ops.pop();
            ops.last_mut().unwrap().result_schema = serde_json::Value::Null;
            assert!(!desktop_catalogue(&ops), "wrong result {name}");
        }
    }
}

/// Slow is no answer, and an answer that says no is never asked for again.
#[cfg(test)]
mod check_tests {
    use super::structure::tests::{stand_in, Base, TOKEN};
    use super::Outcome;
    use marlotte_engine_api::catalogue;
    use serde_json::{json, Value};
    use std::{io::Read, os::unix::net::UnixListener};

    fn reply(result: Value, id: &str) -> Value {
        json!({ "ok": true, "result": result, "receipt": {
            "id": "rc_1", "op": "catalogue.list", "v": 1, "at": "2026-12-24T00:00:00Z", "outcome": "ok", "owner_channel": "file",
            "caller": { "kind": "person", "id": id, "via": "socket", "authenticated": true },
        } })
    }
    async fn check(base: &Base) -> Result<bool, Outcome> {
        let host = base.host(base.client().with_owner_token(TOKEN));
        host.check_desktop().await
    }

    #[tokio::test]
    async fn an_engine_that_is_not_there_or_says_nothing_has_not_answered() {
        let base = Base::new();
        assert_eq!(check(&base).await, Ok(false), "no Engine");
        let base = Base::new();
        let listener = UnixListener::bind(base.home().join("fleet.sock")).unwrap();
        std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            // Reads until the client gives up.
            let _ = stream.read_to_end(&mut Vec::new());
        });
        assert_eq!(check(&base).await, Ok(false), "a silent Engine");
    }

    #[tokio::test]
    async fn an_engine_that_answers_wrongly_is_refused() {
        let less = json!({ "operations": [] });
        for (what, said) in [
            ("an older Engine", reply(less, "owner")),
            ("another caller", reply(json!(catalogue()), "someone")),
            ("no reply of an Engine", json!({ "hello": "there" })),
        ] {
            let base = Base::new();
            stand_in(&base.home(), move || said.clone());
            assert!(check(&base).await.is_err(), "{what}");
        }
        let base = Base::new();
        stand_in(&base.home(), || reply(json!(catalogue()), "owner"));
        assert_eq!(check(&base).await, Ok(true));
    }
}
