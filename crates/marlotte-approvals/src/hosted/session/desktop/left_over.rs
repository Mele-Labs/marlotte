//! A launch the app stopped without settling, whose claim may never have been answered. Its own app
//! would have withdrawn it at the process's end, so the next one does the same. A binding the owner
//! did give is never released here.
use super::{DesktopHost, Interrupted, Outcome};
use crate::hosted::{pending::Pending, HostedExit};
use crate::Approvals;
use marlotte_engine_api::{CrewLookupHosted, FindHostedLaunch, Scope, WithdrawHosted};

// Withdraws what nobody answered and frees the role. Checks again that nothing of it still runs.
async fn free(
    app: &Approvals,
    file: Pending,
    role: String,
    claim: String,
    request: String,
) -> Result<String, Outcome> {
    let guard = HostedExit {
        app,
        input: WithdrawHosted {
            scope: Scope {
                ship: app.ship.clone(),
            },
            role,
            claim,
            request,
        },
        lock: Some(file.into()),
        resumed: false,
    };
    match guard.confirmed_exit().await {
        Outcome::Closed {
            receipt: Some(id), ..
        } => Ok(id),
        other => Err(other),
    }
}

impl DesktopHost {
    /// Only for a launch whose program trusted main holds back until its process is recorded and its
    /// role is held, so that one with no process on record never ran. Main says so for its own
    /// interrupted start alone, never for hosted crew. The app that made it is gone, or its files
    /// would still be locked. One whose process is on record must have ended.
    pub async fn never_ran(&self, role: &str) -> Result<(), Outcome> {
        self.verify()?;
        let (app, home, ship) = (&*self.app, self.app.client.home(), &self.app.ship);
        let host = app.hosting().await?;
        match Pending::open(home, ship, role, false) {
            // Stopped before the claim was published, or before the Engine even had it.
            Ok(file) => {
                let query = FindHostedLaunch {
                    scope: Scope { ship: ship.clone() },
                    role: role.into(),
                    token_sha256: file.digest.clone(),
                };
                match app.call::<CrewLookupHosted>(&query, None).await {
                    Ok(_) => drop(file),
                    Err(Outcome::Refused) if host.reservation(role)?.is_none() => {
                        return file.discard()
                    }
                    Err(e) => return Err(e),
                }
                let shown = match host.recover_launch(role).await {
                    Ok(launch) => launch.confirmed_exit().await,
                    Err(e) => e,
                };
                return app.hosting().await?.clear_unpublished(role, &shown).await;
            }
            // None is there. An unsafe one still stops the next launch.
            Err(Outcome::Storage) => {}
            Err(e) => return Err(e),
        }
        let Some((claim, request)) = host.reservation(role)? else {
            return Ok(());
        };
        let file = Pending::published(home, ship, role, &claim)?;
        match file.record_process(ship, role, &claim, &request, None) {
            Ok(()) | Err(Outcome::Changed) => {}
            Err(e) => return Err(e),
        }
        free(app, file, role.into(), claim, request).await.map(drop)
    }
}

impl Interrupted {
    /// Only after main independently observed that the process group is gone. Native checks that
    /// again. Resolves to the receipt the claim ended with, once the role can be started again.
    pub async fn settle(self) -> Result<String, Outcome> {
        self.posts.verify()?;
        self.app.hosting().await?;
        self.posts.verify()?;
        if self
            .file
            .recorded_group(&self.app.ship, &self.role, &self.claim, &self.request)?
            != self.group
        {
            return Err(Outcome::Changed);
        }
        free(&self.app, self.file, self.role, self.claim, self.request).await
    }
}

#[cfg(test)]
mod tests {
    use super::super::{
        structure::tests::{daemon, role, Base, SHIP},
        DesktopHost,
    };

    use crate::{hosted::session::Start, Approvals};
    use std::os::unix::process::CommandExt;

    fn fresh() -> Start {
        Start::Fresh {
            provider: "Anthropic".into(),
            harness: "Claude Code".into(),
            label: "Test".into(),
        }
    }

    #[tokio::test]
    #[ignore = "requires the sibling crew daemon built from the same source"]
    async fn a_claim_nobody_answered_frees_the_role_once_its_process_is_gone() {
        let base = Base::new();
        let (_server, token) = daemon(&base, &base.home()).await;
        let client = base.client().with_owner_token(&token);
        role(&client, SHIP, "first-mate").await;
        let mut child = std::process::Command::new("/bin/sleep")
            .arg("60")
            .process_group(0)
            .spawn()
            .unwrap();
        // The app that made it stops, and its worker with it, before anyone answers.
        let (host, pid) = (base.host(client.clone()), child.id());
        let (claim, request) = tokio::task::spawn_blocking(move || {
            let app = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .unwrap();
            app.block_on(async {
                let session = host.prepare("first-mate".into(), fresh()).await.unwrap();
                session.record_process(Some(pid)).await.unwrap();
                (session.claim().to_owned(), session.request().to_owned())
            })
        })
        .await
        .unwrap();

        let at = |name: &str| base.0.path().join(name);
        let app = Approvals::reopen_desktop(client, SHIP.into(), &at("project")).unwrap();
        let (hosts, trees) = (
            at("fixture.crew-hosts/fixture"),
            at("fixture.crew-worktrees/fixture"),
        );
        let host = DesktopHost::open_enrolled(app.into(), &hosts, &at("project"), &trees).unwrap();
        let left =
            |claim: &str| host.interrupted("first-mate".into(), claim.into(), request.clone());
        assert!(host.prepare("first-mate".into(), fresh()).await.is_err());
        assert!(left("cl_other").is_err());
        assert!(
            left(&claim).unwrap().unwrap().settle().await.is_err(),
            "still running"
        );
        child.kill().unwrap();
        child.wait().unwrap();
        left(&claim).unwrap().unwrap().settle().await.unwrap();
        assert!(left(&claim).unwrap().is_none());
        let next = host.prepare("first-mate".into(), fresh()).await.unwrap();
        assert_ne!(next.claim(), claim.as_str());
        next.record_process(None).await.unwrap();
        next.confirmed_exit().await;
    }

    #[tokio::test]
    #[ignore = "requires the sibling crew daemon built from the same source"]
    async fn a_start_cut_short_anywhere_leaves_the_role_free() {
        use super::Pending;
        let base = Base::new();
        let (_server, token) = daemon(&base, &base.home()).await;
        let client = base.client().with_owner_token(&token);
        role(&client, SHIP, "first-mate").await;
        let host = base.host(client);
        let app = &*host.app;
        let mate = || "first-mate".to_owned();
        let labels = ("Anthropic", "Claude Code", "Test");
        let open = || Pending::open(app.client.home(), &app.ship, "first-mate", true);
        let launch = || async {
            let host = app.hosting().await.unwrap();
            host.launch("first-mate", labels.0, labels.1, labels.2)
                .await
                .unwrap()
        };
        // Nothing to free.
        host.never_ran("first-mate").await.unwrap();
        // Before the Engine had the claim, before it was published, and before its process was recorded.
        for stage in 0..3 {
            match stage {
                0 => drop(open().unwrap()),
                1 => drop(launch().await),
                _ => drop(launch().await.publish().await.unwrap()),
            }
            assert!(host.prepare(mate(), fresh()).await.is_err(), "{stage}");
            host.never_ran("first-mate").await.unwrap();
            assert!(app
                .requests(None)
                .await
                .unwrap()
                .iter()
                .all(|r| r.state != marlotte_engine_api::RequestState::Pending));
        }
        // One still being started, and one whose process runs, are left alone.
        let session = host.prepare(mate(), fresh()).await.unwrap();
        assert!(host.never_ran("first-mate").await.is_err());
        let mut child = std::process::Command::new("/bin/sleep")
            .arg("60")
            .process_group(0)
            .spawn()
            .unwrap();
        session.record_process(Some(child.id())).await.unwrap();
        assert!(host.never_ran("first-mate").await.is_err());
        drop(session);
        for _ in 0..100 {
            tokio::task::yield_now().await;
        }
        assert!(host.never_ran("first-mate").await.is_err(), "still running");
        child.kill().unwrap();
        child.wait().unwrap();
        host.never_ran("first-mate").await.unwrap();
        let next = host.prepare(mate(), fresh()).await.unwrap();
        next.record_process(None).await.unwrap();
        next.confirmed_exit().await;
    }
}
