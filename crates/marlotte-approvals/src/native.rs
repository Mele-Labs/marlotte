//! One instance per trusted native window in app main. Drop on window close.
//! The renderer must never receive the prompt, its ticket, or a way to submit
//! a decision. Only a native button callback can finish a prompt.
use crate::{comparison_code, Approvals, Choice, Claim, Outcome};
use std::sync::atomic::{AtomicU64, Ordering};

static NEXT: AtomicU64 = AtomicU64::new(1);

/// Process-local correlation, never authority. No reuse across windows.
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Ticket(u64);

impl Ticket {
    fn new() -> Result<Self, Outcome> {
        NEXT.fetch_update(Ordering::Relaxed, Ordering::Relaxed, |n| n.checked_add(1))
            .map(Self)
            .map_err(|_| Outcome::Storage)
    }
}

pub enum NativeButton {
    Cancel,
    Decline,
    CodesMatch,
}

pub struct Prompt<'a> {
    pub ticket: Ticket,
    pub ship: &'a str,
    pub claim: &'a Claim,
    /// Display as literal text beside an explicit comparison button.
    /// None means decline or cancel only. No text input or default approval.
    pub code: Option<&'a str>,
    pub expires: Option<&'a str>,
}

pub struct Recovery<'a> {
    pub request: &'a str,
    pub outcome: &'a Outcome,
    /// Only a closed result can be acknowledged.
    pub ticket: Option<Ticket>,
}

enum Active {
    Compare(Ticket, Box<Claim>),
    Read(Option<Ticket>, String, Outcome),
}

pub struct Window {
    client: Approvals,
    active: Option<Active>,
}

fn display_code(claim: &Claim) -> Option<&str> {
    let code = claim.0.code.as_deref()?;
    (claim.can_bind() && comparison_code(code).as_deref() == Some(code)).then_some(code)
}

impl Window {
    pub fn new(client: Approvals) -> Self {
        Self {
            client,
            active: None,
        }
    }

    pub fn dismiss(&mut self) {
        self.active = None;
    }

    /// A selection is only a hint. Read all facts from this window's own client.
    pub async fn present(&mut self, request: &str) -> Result<Prompt<'_>, Outcome> {
        self.dismiss();
        let mut rows = self
            .client
            .outside()
            .await?
            .into_iter()
            .filter(|c| c.request() == request);
        let claim = rows.next().ok_or(Outcome::Changed)?;
        if rows.next().is_some() {
            return Err(Outcome::Changed);
        }
        let ticket = Ticket::new()?;
        let Active::Compare(_, claim) =
            self.active.insert(Active::Compare(ticket, Box::new(claim)))
        else {
            unreachable!()
        };
        Ok(Prompt {
            ticket,
            ship: &self.client.ship,
            code: display_code(claim),
            expires: claim.0.not_after.as_deref(),
            claim,
        })
    }

    /// Consume before the first await. Cancellation never submits a decline.
    pub async fn finish(
        &mut self,
        ticket: Ticket,
        button: NativeButton,
    ) -> Result<Option<Outcome>, Outcome> {
        if !matches!(self.active, Some(Active::Compare(id,_)) if id == ticket) {
            return Err(Outcome::Changed);
        }
        let Some(Active::Compare(_, claim)) = self.active.take() else {
            unreachable!()
        };
        let choice = match button {
            NativeButton::Cancel => return Ok(None),
            NativeButton::Decline => Choice::Decline,
            NativeButton::CodesMatch => Choice::Compare(
                display_code(&claim)
                    .ok_or(Outcome::ReviewRequired)?
                    .to_owned(),
            ),
        };
        Ok(Some(self.client.answer(*claim, choice).await))
    }

    pub fn outstanding(&self) -> Result<Vec<String>, Outcome> {
        self.client.outstanding()
    }

    /// Switching to recovery invalidates any pending comparison, even offline.
    pub async fn recover(&mut self, request: &str) -> Result<Recovery<'_>, Outcome> {
        self.dismiss();
        if !self.outstanding()?.iter().any(|id| id == request) {
            return Err(Outcome::Changed);
        }
        let result = self.client.reconcile(request).await;
        let ticket = if matches!(result, Outcome::Closed { .. }) {
            Some(Ticket::new()?)
        } else {
            None
        };
        let Active::Read(_, request, outcome) =
            self.active
                .insert(Active::Read(ticket, request.into(), result))
        else {
            unreachable!()
        };
        Ok(Recovery {
            ticket,
            request,
            outcome,
        })
    }

    pub async fn acknowledge(&mut self, ticket: Ticket) -> Result<(), Outcome> {
        if !matches!(self.active, Some(Active::Read(Some(id),_,_)) if id == ticket) {
            return Err(Outcome::Changed);
        }
        let Some(Active::Read(_, request, outcome)) = self.active.take() else {
            unreachable!()
        };
        self.client.acknowledge(&request, &outcome).await
    }
}
