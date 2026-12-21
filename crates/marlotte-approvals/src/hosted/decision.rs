//! Main only. The owner reviews an app-launched child, never a renderer claim.
//! An OS window owns the prompt by value and drops it on dismissal. The host
//! retains Stop separately from the worker awaiting the Engine.
use super::{HostedExit, Published};
use crate::{Claim, Outcome, Submission};
use marlotte_engine_api::Answer;
use std::sync::{
    atomic::{AtomicU8, Ordering::SeqCst},
    Arc,
};

const REGISTERED: u8 = 3;
const OPEN: u8 = 0;
const STOPPED: u8 = 1;
const SENT: u8 = 2;

fn activate(gate: &AtomicU8) -> Result<(), Outcome> {
    gate.compare_exchange(REGISTERED, OPEN, SeqCst, SeqCst)
        .map(|_| ())
        .map_err(|_| Outcome::Changed)
}

/// Dropping the host's sole stop handle is also a stop.
pub struct Stop(Arc<AtomicU8>);
impl Stop {
    pub(super) fn activate(&self) -> Result<(), Outcome> {
        activate(&self.0)
    }

    /// False means dispatch already won. Reconcile by reading the receipt.
    pub fn invalidate(&self) -> bool {
        self.0
            .fetch_update(SeqCst, SeqCst, |state| (state != SENT).then_some(STOPPED))
            .is_ok()
    }
}
impl Drop for Stop {
    fn drop(&mut self) {
        self.invalidate();
    }
}

/// Only fresh registered launches can enter owner review. No recovery,
/// never-spawned or Resume path constructs this capability.
pub struct Registered<'a> {
    guard: HostedExit<'a>,
    pid: u32,
    gate: Arc<AtomicU8>,
}

impl<'a> Published<'a> {
    /// Use at the trusted detached spawn callback. Keep the Stop handle
    /// with this exact launch. Main must invalidate on Stop, Quit and exit.
    pub fn register_for_review(self, pid: u32) -> Result<(Registered<'a>, Stop), Outcome> {
        if self.0.resumed {
            return Err(Outcome::Changed);
        }
        let guard = self.spawned(pid)?;
        let gate = Arc::new(AtomicU8::new(REGISTERED));
        Ok((
            Registered {
                guard,
                pid,
                gate: gate.clone(),
            },
            Stop(gate),
        ))
    }
}

pub enum Button {
    Cancel,
    Decline,
    Bind,
}

/// The prompt is the ticket. A second prompt cannot borrow the same launch
/// until the first native callback has finished or been dropped.
pub struct Prompt<'window, 'app> {
    live: &'window mut Registered<'app>,
    claim: Claim,
}
impl<'a> Registered<'a> {
    /// Main calls this once, only after the host has accepted registration.
    pub fn activate(&self) -> Result<(), Outcome> {
        activate(&self.gate)
    }
    fn check(&self) -> Result<(), Outcome> {
        if self.gate.load(SeqCst) != OPEN {
            return Err(Outcome::Changed);
        }
        let g = &self.guard;
        let i = &g.input;
        g.lock.as_ref().ok_or(Outcome::Changed)?.require_leader(
            &g.app.ship,
            &i.role,
            &i.claim,
            &i.request,
            self.pid,
        )
    }
    /// Only after main confirms activation. A stopped launch cannot reopen.
    pub async fn present(&mut self) -> Result<Prompt<'_, 'a>, Outcome> {
        self.check()?;
        let g = &self.guard;
        let i = &g.input;
        if g.app.outstanding()?.contains(&i.request) {
            return Err(Outcome::Unknown);
        }
        let (_, row) = g
            .app
            .hosting()
            .await?
            .resolve(
                &i.role,
                g.lock.as_ref().ok_or(Outcome::Changed)?,
                Some((&i.claim, &i.request)),
            )
            .await?;
        self.check()?;
        if row.epoch.is_none()
            || row.not_after.is_none()
            || row.capability.as_deref() != Some("crew.bind")
            || !row
                .facts
                .as_ref()
                .is_some_and(|f| f["vacant"].as_bool() == Some(row.binding.is_none()))
            || !row.session.as_ref().is_some_and(|s| {
                ["provider", "harness", "label"]
                    .iter()
                    .all(|k| s[*k].is_string())
            })
        {
            return Err(Outcome::Changed);
        }
        let preview = crate::Preview::read(&row).ok_or(Outcome::ReviewRequired)?;
        Ok(Prompt {
            live: self,
            claim: Claim(row, Some(preview)),
        })
    }
    pub async fn confirmed_exit(self) -> Outcome {
        let _ = self.gate.compare_exchange(OPEN, STOPPED, SeqCst, SeqCst);
        self.guard.confirmed_exit().await
    }
}
impl Prompt<'_, '_> {
    pub fn ship(&self) -> &str {
        &self.live.guard.app.ship
    }
    pub fn claim(&self) -> &Claim {
        &self.claim
    }
    pub fn expires(&self) -> &str {
        self.claim.0.not_after.as_deref().expect("validated")
    }
    /// For the trusted main-process dialog only. Never serialize RequestShown
    /// or accept the display copy back as authority. finish consumes the original.
    pub fn display_facts(&self) -> serde_json::Value {
        use serde_json::json;
        let claim = self.claim();
        let (provider, harness, label) = claim.labels();
        let (id, title) = claim.role();
        let holder = claim.holder().map(|binding| {
            json!({
                "binding": binding, "epoch": claim.0.epoch
            })
        });
        let preview = claim.preview().map(|p| {
            let rules: Vec<_> = p.rules.iter().map(|r| {
                let conditions = r.conditions.as_ref().map(|c| json!({
                    "provider": c.provider, "account": c.account,
                    "budget": { "unit": c.budget.unit, "limit": c.budget.limit, "period": c.budget.period }
                }));
                json!({
                    "id": r.id, "capability": r.capability, "scope": r.scope,
                    "mode": r.mode, "source": r.source, "parent": r.parent,
                    "delegable": r.delegable, "held": r.held, "expired": r.expired,
                    "not_after": r.not_after, "conditions": conditions,
                    "known": r.known, "new": r.new
                })
            }).collect();
            json!({"version": p.version, "role": p.role, "ship": p.ship, "name": p.name, "rules": rules})
        });
        json!({
            "ship": self.ship(), "role": {"id": id, "title": title},
            "labels": {"provider": provider, "harness": harness, "label": label},
            "holder": holder, "expires": self.expires(),
            "canBind": claim.can_bind(), "preview": preview
        })
    }
    /// Only native button callbacks may consume this prompt. No default yes.
    pub async fn finish(self, button: Button) -> Option<Outcome> {
        self.finish_checked(button, || Ok(())).await
    }

    pub(super) async fn finish_checked(
        self,
        button: Button,
        check: impl FnOnce() -> Result<(), Outcome>,
    ) -> Option<Outcome> {
        let answer = match button {
            Button::Cancel => return None,
            Button::Decline => Answer::Declined,
            Button::Bind if self.claim.can_bind() => Answer::Allowed,
            Button::Bind => return Some(Outcome::ReviewRequired),
        };
        let live = self.live;
        let app = live.guard.app;
        Some(
            app.submit(self.claim.0, Submission::Decide(answer), || {
                live.check()?;
                check()?;
                live.gate
                    .compare_exchange(OPEN, SENT, SeqCst, SeqCst)
                    .map(|_| ())
                    .map_err(|_| Outcome::Changed)
            })
            .await,
        )
    }
}
