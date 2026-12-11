//! The Voyage slice's state, reduced from one [`Feed`]: the check run's output, the plan steps, the approval and
//! the First mate's presence, each as `docs/design/voyage-slice-scope.md`'s event-to-state map draws it. An event id
//! already seen is dropped, so a replay changes nothing. Nothing here reads a clock or guesses: what Fleet has not
//! said, the slice does not show.

pub mod composition;
pub mod lab;
pub mod live;
pub mod rows;
pub mod shell;
pub mod workspace;

use std::collections::HashSet;

use serde_json::Value;

use crate::fleet::fixture::{Cue, Player};
use crate::fleet::wire::{
    Call, Counts, Envelope, ErrorCode, Event, Gap, Line, Outcome, Presence, PresenceState, PriorDecision, Ref, Reply,
    RunState, RunStatus, Step, Streamed,
};
use crate::fleet::{Connection, Delivery, Feed};

pub const SCRIPT: &str = include_str!("../../design/fixtures/voyage-slice/fleet-events.jsonl");

#[derive(Clone, Debug, PartialEq)]
pub enum Run {
    Queued,
    Executing { started_at: String },
    Unresolved,
    Finished { outcome: Outcome, duration_ms: u64, counts: Counts },
    Cancelled { by: Ref },
}

/// The one check run the Live Verification block shows: the latest Fleet named.
#[derive(Clone, Debug, PartialEq, Default)]
pub struct RunView {
    pub run: Option<Ref>,
    pub status: Option<Run>,
    /// In `seq` order, one per check.
    pub lines: Vec<Line>,
    /// Where a gap's divider sits in `lines`: before this many lines were kept.
    pub gap_at: Option<usize>,
    /// Set by a gap, cleared by the next line: the block shows the gap's divider as the newest thing.
    pub since_gap: bool,
    pub evidence: Option<Ref>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum ApprovalState {
    Requested,
    /// Pressed, and its call not sent yet.
    Pressed,
    /// The call is out, with this key; nothing claims success.
    Sending { key: String },
    Approved { by: Ref, at: String, revision: u32 },
    Stale { current_revision: u32, prior: Option<PriorDecision> },
    Refused { reason: String },
}

#[derive(Clone, Debug, PartialEq)]
pub struct ApprovalView {
    pub approval: Ref,
    pub step: Ref,
    pub sitting: Ref,
    pub revision: u32,
    /// When Fleet asked, the note's time.
    pub requested_at: String,
    pub state: ApprovalState,
    /// How many times it has been sent, so a retry after a refusal is a new call.
    pub attempt: u32,
}

#[derive(Clone, Debug, PartialEq)]
pub struct StepView {
    pub step: Step,
    pub verified: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct PresenceView {
    pub presence: Presence,
    /// When Fleet said it, for "last seen" where Fleet gives none.
    pub at: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Slice {
    seen: HashSet<String>,
    /// The last cursor read, kept to resubscribe from. Opaque.
    pub cursor: Option<String>,
    /// When Fleet sent the latest event read: the last update an interrupted run shows, and the fixture's clock.
    pub at: Option<String>,
    pub connection: Connection,
    pub run: RunView,
    pub steps: Vec<StepView>,
    pub approval: Option<ApprovalView>,
    pub presence: Option<PresenceView>,
}

impl Default for Slice {
    fn default() -> Self {
        Slice {
            seen: HashSet::new(),
            cursor: None,
            at: None,
            connection: Connection::Connected,
            run: RunView::default(),
            steps: Vec::new(),
            approval: None,
            presence: None,
        }
    }
}

impl Slice {
    pub fn online(&self) -> bool {
        matches!(self.connection, Connection::Connected | Connection::Resumed)
    }

    pub fn apply(&mut self, delivery: Delivery) {
        match delivery {
            Delivery::Connection(connection) => self.connection = connection,
            Delivery::Streamed(Streamed::Gap(gap)) => self.gap(gap),
            Delivery::Streamed(Streamed::Event(envelope)) => self.event(envelope),
            Delivery::Reply { key, reply } => self.reply(&key, reply),
        }
    }

    fn event(&mut self, Envelope { id, cursor, at, event, .. }: Envelope) {
        if !self.seen.insert(id) {
            return;
        }
        self.cursor = Some(cursor);
        self.at = Some(at.clone());
        match event {
            Event::RunAccepted { run } => {
                self.run = RunView { run: Some(run), status: Some(Run::Queued), ..RunView::default() };
            }
            Event::RunStarted { run, started_at } => self.for_run(&run, |view| view.status = Some(Run::Executing { started_at })),
            Event::RunOutput { run, line } => self.for_run(&run, |view| {
                view.since_gap = false;
                match view.lines.iter_mut().find(|kept| kept.check == line.check) {
                    Some(kept) => *kept = line,
                    None => view.lines.push(line),
                }
                view.lines.sort_by_key(|line| line.seq);
            }),
            Event::RunUnresolved { run } => self.for_run(&run, |view| view.status = Some(Run::Unresolved)),
            Event::RunFinished { run, outcome, duration_ms, counts } => {
                self.for_run(&run, |view| view.status = Some(Run::Finished { outcome, duration_ms, counts }))
            }
            Event::RunCancelled { run, by } => self.for_run(&run, |view| view.status = Some(Run::Cancelled { by })),
            Event::StepUpdated(step) => match self.steps.iter_mut().find(|kept| kept.step.step.id == step.step.id) {
                Some(kept) => kept.step = step,
                None => self.steps.push(StepView { step, verified: false }),
            },
            Event::EvidenceRecorded { evidence, step, .. } => {
                if let Some(kept) = self.steps.iter_mut().find(|kept| kept.step.step.id == step.id) {
                    kept.verified = true;
                }
                if self.run.status.as_ref().is_some_and(|status| matches!(status, Run::Finished { .. })) {
                    self.run.evidence = Some(evidence);
                }
            }
            Event::ApprovalRequested { approval, step, revision, sitting } => {
                let requested_at = at;
                self.approval = Some(ApprovalView { approval, step, sitting, revision, requested_at, state: ApprovalState::Requested, attempt: 0 });
            }
            Event::ApprovalRecorded { approval, revision, by } => {
                if let Some(view) = self.approval.as_mut().filter(|view| view.approval.id == approval.id) {
                    view.state = ApprovalState::Approved { by, at, revision };
                }
            }
            Event::PlanRevised { revision } => {
                if let Some(view) = self.approval.as_mut()
                    .filter(|view| matches!(view.state, ApprovalState::Requested | ApprovalState::Pressed) && view.revision != revision)
                {
                    view.state = ApprovalState::Stale { current_revision: revision, prior: None };
                }
            }
            Event::CrewPresence(presence) => self.presence = Some(PresenceView { presence, at }),
        }
    }

    /// Applies `change` to the run on show, if `run` is it.
    fn for_run(&mut self, run: &Ref, change: impl FnOnce(&mut RunView)) {
        if self.run.run.as_ref().is_some_and(|shown| shown.id == run.id) {
            change(&mut self.run);
        }
    }

    /// Redraws from the gap's current state. Lines Fleet no longer keeps are not invented.
    fn gap(&mut self, Gap { resume_cursor, state, .. }: Gap) {
        self.cursor = Some(resume_cursor);
        if let Some(RunState { run, status, started_at, output }) = state.runs.into_iter().last() {
            let same = self.run.run.as_ref().is_some_and(|shown| shown.id == run.id);
            let kept = if same { self.run.lines.len() } else { 0 };
            let ended = self.run.status.clone().filter(|status| same && matches!(status, Run::Finished { .. } | Run::Cancelled { .. }));
            let status = match status {
                RunStatus::Queued => Run::Queued,
                RunStatus::Running => Run::Executing { started_at: started_at.unwrap_or_default() },
                RunStatus::Unresolved => Run::Unresolved,
                // A gap's state carries no duration, counts or canceller: an end the slice hasn't read stays
                // unresolved rather than guessed.
                RunStatus::Passed | RunStatus::Failed | RunStatus::Cancelled => ended.unwrap_or(Run::Unresolved),
            };
            let mut lines: Vec<Line> = if same { self.run.lines.clone() } else { Vec::new() };
            for line in output {
                match lines.iter_mut().find(|kept| kept.check == line.check) {
                    Some(kept) => *kept = line,
                    None => lines.push(line),
                }
            }
            lines.sort_by_key(|line| line.seq);
            let evidence = if same { self.run.evidence.take() } else { None };
            self.run = RunView { run: Some(run), status: Some(status), lines, gap_at: Some(kept), since_gap: true, evidence };
        }
        for step in state.steps {
            match self.steps.iter_mut().find(|kept| kept.step.step.id == step.step.id) {
                Some(kept) => kept.step = step,
                None => self.steps.push(StepView { step, verified: false }),
            }
        }
        if let Some(presence) = state.presence {
            let at = self.presence.as_ref().map(|view| view.at.clone()).unwrap_or_default();
            self.presence = Some(PresenceView { presence, at });
        }
    }

    fn reply(&mut self, key: &str, reply: Reply) {
        let Some(view) = self.approval.as_mut() else { return };
        if !matches!(&view.state, ApprovalState::Sending { key: sent } if sent == key) {
            return;
        }
        // An ok reply leaves it sending: approved arrives as `approval.recorded`.
        if let Some(error) = reply.error {
            view.state = match error.code {
                ErrorCode::StaleRevision => ApprovalState::Stale {
                    current_revision: error.current_revision.unwrap_or(view.revision),
                    prior: error.prior_decision,
                },
                _ => ApprovalState::Refused { reason: error.reason.unwrap_or(error.message) },
            };
        }
    }

    /// The person presses Approve, or Retry after a refusal. The press shows at once and locks the card; it does
    /// nothing while offline, or once pressed.
    pub fn press_approve(&mut self) -> bool {
        let online = self.online();
        match self.approval.as_mut() {
            Some(view) if online && matches!(view.state, ApprovalState::Requested | ApprovalState::Refused { .. }) => {
                view.state = ApprovalState::Pressed;
                true
            }
            _ => false,
        }
    }

    /// The call for a press not yet sent, marking it sent.
    pub fn outgoing(&mut self) -> Option<Call> {
        let view = self.approval.as_mut().filter(|view| view.state == ApprovalState::Pressed)?;
        view.attempt += 1;
        let call = Call::approve(&view.approval.id, view.revision, view.attempt);
        view.state = ApprovalState::Sending { key: call.idempotency_key.clone().unwrap_or_default() };
        Some(call)
    }

    /// The Live Verification state, by the event map's names.
    pub fn run_state(&self) -> &'static str {
        let active = matches!(self.run.status, Some(Run::Queued | Run::Executing { .. }));
        match (&self.run.status, self.connection) {
            (None, _) => "none",
            (_, Connection::Interrupted) if active => "interrupted",
            (_, Connection::Reconnecting) if active => "reconnecting",
            (Some(Run::Unresolved), _) => "unresolved",
            (Some(Run::Finished { outcome: Outcome::Passed, .. }), _) => "complete",
            (Some(Run::Finished { outcome: Outcome::Failed, .. }), _) => "failed",
            (Some(Run::Cancelled { .. }), _) => "cancelled",
            _ if self.run.since_gap => "gap",
            (Some(Run::Queued), _) => "queued",
            (Some(Run::Executing { .. }), _) if self.run.lines.is_empty() => "executing",
            (Some(Run::Executing { .. }), _) => "streaming",
        }
    }

    /// The approval card's state, by the event map's names; `none` without a request.
    pub fn approval_state(&self) -> &'static str {
        let Some(view) = &self.approval else { return "none" };
        match &view.state {
            ApprovalState::Requested | ApprovalState::Refused { .. } if !self.online() => "offline",
            ApprovalState::Requested => "requested",
            ApprovalState::Pressed => "pressed",
            ApprovalState::Sending { .. } => "sending",
            ApprovalState::Approved { .. } => "approved",
            ApprovalState::Stale { .. } => "stale",
            ApprovalState::Refused { .. } => "refused",
        }
    }

    /// The presence card's state: what Fleet last said, offline while the feed is, or none.
    pub fn presence_state(&self) -> &'static str {
        match self.presence.as_ref().map(|view| view.presence.state) {
            _ if !self.online() && self.presence.is_some() => "offline",
            None => "none",
            Some(PresenceState::Idle) => "idle",
            Some(PresenceState::Working) => "working",
            Some(PresenceState::WaitingForYou) => "waiting-for-you",
            Some(PresenceState::Offline) => "offline",
        }
    }
}

/// A state of the slice named by a script mark, and what the mark expects there.
pub struct Marked {
    pub name: String,
    pub expect: Value,
    pub slice: Slice,
}

/// Plays `script` into a slice, the way the slice window drives it: each delivery is applied in order, a press shows
/// at once, and its call goes out once the script moves past the next mark, before anything else is applied. So
/// "pressed" and "sending" each show at their own mark.
pub fn replay(script: &str) -> Result<Vec<Marked>, String> {
    let mut player = Player::new(script)?;
    let mut slice = Slice::default();
    let mut marked = Vec::new();
    loop {
        let cue = player.advance()?;
        while let Some(delivery) = player.poll() {
            slice.apply(delivery);
        }
        match cue {
            None => return Ok(marked),
            Some(Cue::Press) => {
                if !slice.press_approve() {
                    return Err(format!("a press after mark {:?} found nothing to press", marked.last().map(|mark: &Marked| &mark.name)));
                }
            }
            Some(Cue::Mark { name, expect }) => {
                marked.push(Marked { name, expect, slice: slice.clone() });
                if let Some(call) = slice.outgoing() {
                    player.call(call);
                }
            }
        }
    }
}

/// The slice at the script's mark `name`.
pub fn at_mark(name: &str) -> Slice {
    replay(SCRIPT).expect("the fixture script plays")
        .into_iter().find(|marked| marked.name == name)
        .unwrap_or_else(|| panic!("the fixture script has no mark {name}"))
        .slice
}

#[cfg(test)]
mod tests;
