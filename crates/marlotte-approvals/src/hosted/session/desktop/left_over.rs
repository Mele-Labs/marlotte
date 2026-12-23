//! A launch the app stopped without settling, whose claim may never have been answered. Its own app
//! would have withdrawn it at the process's end, so the next one does the same. A binding the owner
//! did give is never released here.
use super::{Interrupted, Outcome};
use crate::hosted::HostedExit;
use marlotte_engine_api::{Scope, WithdrawHosted};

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
        let guard = HostedExit {
            app: &self.app,
            input: WithdrawHosted {
                scope: Scope {
                    ship: self.app.ship.clone(),
                },
                role: self.role,
                claim: self.claim,
                request: self.request,
            },
            lock: Some(self.file.into()),
            resumed: false,
        };
        match guard.confirmed_exit().await {
            Outcome::Closed {
                receipt: Some(id), ..
            } => Ok(id),
            other => Err(other),
        }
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
}
