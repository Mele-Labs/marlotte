//! One instance per trusted native window in app main. Drop on window close.
//! The renderer must never receive the prompt, its ticket, or a way to submit
//! a decision. Only a native button callback can finish a prompt.
use crate::enrollment::Role;
use crate::{comparison_code, Approvals, Choice, Claim, Outcome};
use marlotte_engine_api::{
    AuthorityDecide, AuthorityRequests, CatalogueList, CrewBind, CrewRoles, NoInput, OpInfo,
    RoleShown,
};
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
    Compare(Ticket, Box<Claim>, Option<Box<(Role, RoleShown)>>),
    Read(Option<Ticket>, String, Outcome),
}

pub struct Window {
    pub(crate) client: std::sync::Arc<Approvals>,
    active: Option<Active>,
}

fn display_code(claim: &Claim) -> Option<&str> {
    let code = claim.0.code.as_deref()?;
    (claim.can_bind() && comparison_code(code).as_deref() == Some(code)).then_some(code)
}

// External approval needs a different set of operations from hosted launch.
// Compare the whole operation description, including version and schemas.
fn comparison_supported(operations: &[OpInfo]) -> bool {
    [
        OpInfo::of::<AuthorityRequests>(),
        OpInfo::of::<AuthorityDecide>(),
        OpInfo::of::<CrewBind>(),
    ]
    .iter()
    .all(|expected| {
        let mut matches = operations
            .iter()
            .filter(|op| op.name == expected.name && op.v == expected.v);
        matches.next() == Some(expected) && matches.next().is_none()
    })
}

pub(crate) const NON_THREAD_DEFAULTS: [&str; 11] = [
    "voyage.read",
    "voyage.write",
    "voyage.close",
    "assignments.manage",
    "crew.bind",
    "crew.roles",
    "authority.delegate",
    "ship.settings",
    "app.settings",
    "external.merge",
    "external.release",
];

// A first connection proposed for messaging may not silently inherit the
// normal Voyage and crew defaults. This tests the pinned standing rules only.
// It never grants permissions, edits a role, or promises future isolation.
fn messaging_preview(claim: &Claim) -> bool {
    use marlotte_engine_api::{Mode, Source};
    let Some(preview) = claim.preview() else {
        return false;
    };
    if claim.0.epoch != Some(0) || claim.holder().is_some() || display_code(claim).is_none() {
        return false;
    }
    let scope = format!("ship:{}", preview.ship);
    // Require the complete first-bind preview, including explicit denials.
    let mut expected = std::collections::HashSet::from(NON_THREAD_DEFAULTS);
    expected.insert("threads");
    if preview.name == Role::FirstMate.name() {
        expected.insert("narrative.write");
    }
    let mut ids = std::collections::HashSet::new();
    for rule in &preview.rules {
        if rule.held
            || rule.expired
            || rule.delegable
            || rule.parent.is_some()
            || rule.conditions.is_some()
            || rule.not_after.is_some()
            || !expected.remove(rule.capability.as_str())
            || rule.scope
                != if rule.capability == "app.settings" {
                    "app"
                } else {
                    &scope
                }
        {
            return false;
        }
        if rule.capability == "threads" {
            if rule.mode != Mode::Automatic || !rule.new || rule.source != Source::Default {
                return false;
            }
        } else if rule.mode != Mode::Prohibited
            || rule.source != Source::Owner
            || rule.new
            || !rule
                .id
                .as_deref()
                .is_some_and(|id| id.starts_with("au_") && id.len() > 3 && ids.insert(id))
        {
            return false;
        }
    }
    expected.is_empty()
}

fn automatic_voyage_writes(claim: &Claim, role: Role) -> bool {
    use marlotte_engine_api::{Mode, Source};
    let Some(preview) = claim.preview() else {
        return false;
    };
    if preview.name != role.name()
        || claim.0.epoch != Some(0)
        || claim.holder().is_some()
        || display_code(claim).is_none()
        || !claim.can_bind()
    {
        return false;
    }
    let mut writes = preview
        .rules
        .iter()
        .filter(|r| r.capability == "voyage.write");
    let Some(rule) = writes.next() else {
        return false;
    };
    writes.next().is_none()
        && rule.new
        && rule.source == Source::Default
        && rule.scope == format!("ship:{}", preview.ship)
        && rule.mode == Mode::Automatic
        && !rule.expired
        && !rule.delegable
        && rule.parent.is_none()
        && rule.not_after.is_none()
        && rule.conditions.is_none()
}

fn sole_candidate<'a>(row: &RoleShown, claims: &'a [Claim]) -> Result<&'a Claim, Outcome> {
    let [pending] = row.claims.as_slice() else {
        return Err(Outcome::Changed);
    };
    if !pending.claim.starts_with("cl_") || pending.claim.len() <= 3 || pending.code.is_none() {
        return Err(Outcome::Changed);
    }

    let mut candidates = claims
        .iter()
        .filter(|c| c.0.role.id == row.role.id || c.0.claim.as_ref() == Some(&pending.claim));
    let candidate = candidates.next().ok_or(Outcome::Changed)?;
    if candidates.next().is_some()
        || candidate.0.claim.as_ref() != Some(&pending.claim)
        || candidate.0.code != pending.code
        || candidate.labels()
            != (
                pending.provider.as_str(),
                pending.harness.as_str(),
                pending.label.as_str(),
            )
    {
        return Err(Outcome::Changed);
    }

    if candidate.0.role != row.role
        || claims
            .iter()
            .filter(|c| c.request() == candidate.request())
            .count()
            != 1
    {
        return Err(Outcome::Changed);
    }
    Ok(candidate)
}

/// Main-only snapshot. No session labels, codes, identifiers, or decision handles.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Connection {
    Missing,
    Vacant,
    Held,
    Multiple,
    Unverified,
    AutomaticVoyageWrites,
    Reviewable,
}

impl Approvals {
    /// One roster for both seats. A snapshot is never accepted as a decision.
    pub async fn messaging_connections(&self) -> Result<([Connection; 2], bool), Outcome> {
        let (catalogue, _) = self.call::<CatalogueList>(&NoInput {}, None).await?;
        let expected = OpInfo::of::<CrewRoles>();
        let mut ops = catalogue
            .operations
            .iter()
            .filter(|op| op.name == expected.name && op.v == expected.v);
        if ops.next() != Some(&expected) || ops.next().is_some() {
            return Err(Outcome::ReviewRequired);
        }
        let supported = comparison_supported(&catalogue.operations);
        let roster = self.ship_roster().await?;
        let roles = [Role::FirstMate, Role::Engineer];
        let mut states = [Connection::Missing; 2];
        let mut claims = None;
        for (index, role) in roles.into_iter().enumerate() {
            let Some(row) = Self::role_in(&roster, role)? else {
                continue;
            };
            states[index] = match (row.holder.is_some(), row.claims.len()) {
                (true, _) => Connection::Held,
                (false, 0) => Connection::Vacant,
                (false, 1) if supported => {
                    if claims.is_none() {
                        claims = Some(self.outside().await?)
                    }
                    match sole_candidate(row, claims.as_deref().unwrap_or_default()) {
                        Ok(c)
                            if c.preview().is_some_and(|p| p.name == role.name())
                                && messaging_preview(c) =>
                        {
                            Connection::Reviewable
                        }
                        // Explain the common first-claim refusal without making a broader
                        // request selectable or treating other failures as verified defaults.
                        Ok(c) if automatic_voyage_writes(c, role) => {
                            Connection::AutomaticVoyageWrites
                        }
                        _ => Connection::Unverified,
                    }
                }
                (false, 1) => Connection::Unverified,
                _ => Connection::Multiple,
            };
        }
        Ok((states, supported))
    }
}

impl Window {
    pub fn new(client: Approvals) -> Self {
        Self::enrolled(std::sync::Arc::new(client))
    }

    /// Share only the enrolled client. Each window retains its own selection and tickets.
    pub fn enrolled(client: std::sync::Arc<Approvals>) -> Self {
        Self {
            client,
            active: None,
        }
    }

    pub fn dismiss(&mut self) {
        self.active = None;
    }

    /// For a native entry point opened from one specific enrolled role.
    /// Both the role and ID must come from the trusted host's roster read.
    /// A failed or interrupted lookup must also invalidate any older prompt.
    pub async fn present_for_role(
        &mut self,
        role: Role,
        role_id: &str,
        request: &str,
    ) -> Result<Prompt<'_>, Outcome> {
        self.checked_role(role, role_id, request, false).await
    }

    /// Narrower first-connection review. Keep the ordinary role flow separate.
    /// Never fall back to a broader prompt when this lookup fails.
    pub async fn present_first_messaging(
        &mut self,
        role: Role,
        role_id: &str,
        request: &str,
    ) -> Result<Prompt<'_>, Outcome> {
        self.checked_role(role, role_id, request, true).await
    }

    /// Select solely by trusted menu role. Refuse ambiguous claims rather
    /// than choosing by label or list order. Never fall back to general review.
    pub async fn pending_messaging(&mut self, role: Role) -> Result<Prompt<'_>, Outcome> {
        self.dismiss();
        let (catalogue, _) = self.client.call::<CatalogueList>(&NoInput {}, None).await?;
        let expected = OpInfo::of::<CrewRoles>();
        let mut roster_ops = catalogue
            .operations
            .iter()
            .filter(|op| op.name == expected.name && op.v == expected.v);
        if !comparison_supported(&catalogue.operations)
            || roster_ops.next() != Some(&expected)
            || roster_ops.next().is_some()
        {
            return Err(Outcome::ReviewRequired);
        }
        let row = self
            .client
            .roster_role(role)
            .await?
            .ok_or(Outcome::Changed)?;
        if row.holder.is_some() {
            return Err(Outcome::ReviewRequired);
        }
        if row.claims.len() != 1 || row.claims[0].code.is_none() {
            return Err(Outcome::Changed);
        }
        let claims = self.client.outside().await?;
        let candidate = sole_candidate(&row, &claims)?;
        let request = candidate.request().to_owned();
        let id = row.role.id.clone();
        self.choose(
            claims,
            &request,
            Some((role, &id, true)),
            Some(Box::new((role, row))),
        )
    }

    async fn checked_role(
        &mut self,
        role: Role,
        role_id: &str,
        request: &str,
        messaging: bool,
    ) -> Result<Prompt<'_>, Outcome> {
        self.dismiss();
        let (catalogue, _) = self.client.call::<CatalogueList>(&NoInput {}, None).await?;
        if !comparison_supported(&catalogue.operations) {
            return Err(Outcome::ReviewRequired);
        }
        self.select(request, Some((role, role_id, messaging))).await
    }

    /// A selection is only a hint. Read all facts from this window's own client.
    pub async fn present(&mut self, request: &str) -> Result<Prompt<'_>, Outcome> {
        self.dismiss();
        self.select(request, None).await
    }

    async fn select(
        &mut self,
        request: &str,
        selected: Option<(Role, &str, bool)>,
    ) -> Result<Prompt<'_>, Outcome> {
        let claims = self.client.outside().await?;
        self.choose(claims, request, selected, None)
    }

    fn choose(
        &mut self,
        claims: Vec<Claim>,
        request: &str,
        selected: Option<(Role, &str, bool)>,
        roster: Option<Box<(Role, RoleShown)>>,
    ) -> Result<Prompt<'_>, Outcome> {
        let mut rows = claims.into_iter().filter(|c| c.request() == request);
        let claim = rows.next().ok_or(Outcome::Changed)?;
        if rows.next().is_some() {
            return Err(Outcome::Changed);
        }
        if let Some((role, id, messaging)) = selected {
            if claim.0.role.kind != "role"
                || claim.role() != (id, role.title())
                || !id.starts_with("cr_")
                || id.len() <= 3
            {
                return Err(Outcome::Changed);
            }
            if (messaging && !messaging_preview(&claim))
                || claim
                    .preview()
                    .is_none_or(|preview| preview.name != role.name())
            {
                return Err(Outcome::ReviewRequired);
            }
        }
        let ticket = Ticket::new()?;
        let Active::Compare(_, claim, _) =
            self.active
                .insert(Active::Compare(ticket, Box::new(claim), roster))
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
        self.finish_guarded(ticket, button, || Ok(())).await
    }

    /// Recheck the enrolled desktop after all async reads and just before sending.
    pub async fn finish_guarded(
        &mut self,
        ticket: Ticket,
        button: NativeButton,
        dispatch: impl FnOnce() -> Result<(), Outcome>,
    ) -> Result<Option<Outcome>, Outcome> {
        if !matches!(self.active, Some(Active::Compare(id,_,_)) if id == ticket) {
            return Err(Outcome::Changed);
        }
        let Some(Active::Compare(_, claim, roster)) = self.active.take() else {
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
        // A competing claim need not alter the first request. Check the
        // original roster selection as well as the request before submitting.
        if let Some(selection) = roster {
            let (role, shown) = *selection;
            if self.client.roster_role(role).await?.as_ref() != Some(&shown) {
                return Err(Outcome::Changed);
            }
        }
        Ok(Some(
            self.client.answer_guarded(*claim, choice, dispatch).await,
        ))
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

#[cfg(test)]
mod comparison_tests {
    use super::*;

    #[test]
    fn require_exact_external_operations_even_when_hosting_is_present() {
        let full = marlotte_engine_api::catalogue().operations;
        assert!(comparison_supported(&full));
        for item in [
            OpInfo::of::<CrewBind>(),
            OpInfo::of::<AuthorityRequests>(),
            OpInfo::of::<AuthorityDecide>(),
        ] {
            let mut ops = full.clone();
            ops.retain(|op| op != &item);
            assert!(!comparison_supported(&ops));
            let mut altered = item.clone();
            altered.mutating = !altered.mutating;
            ops.push(altered);
            assert!(!comparison_supported(&ops));
            ops.push(item);
            assert!(!comparison_supported(&ops));
        }
    }
}
