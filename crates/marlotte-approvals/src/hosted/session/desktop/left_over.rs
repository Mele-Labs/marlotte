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
