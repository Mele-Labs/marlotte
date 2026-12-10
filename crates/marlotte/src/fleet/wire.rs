//! What Fleet sends and takes, as `docs/fleet/api.md` (branch `armada/session-8b03ffe6`, commit `4b62476`) fixes
//! it: event envelopes, the subscription gap, calls, replies and receipts. Times are RFC 3339 UTC strings, durations
//! whole milliseconds. Ids (`ev_…`, `rc_…`) and cursors (`c_…`) are opaque: kept and sent back, never parsed or
//! compared.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// A reference to anything in event data or a result.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Ref {
    pub kind: String,
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
}

impl Ref {
    /// What a person reads: the title, or the kind and id without one.
    pub fn label(&self) -> String {
        self.title.clone().unwrap_or_else(|| format!("{} {}", self.kind, self.id))
    }
}

/// One event of Fleet's ordered log.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Envelope {
    pub id: String,
    pub cursor: String,
    pub at: String,
    pub v: u32,
    pub voyage: Option<String>,
    #[serde(flatten)]
    pub event: Event,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum LineResult {
    Running,
    Ok,
    Failed,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Outcome {
    Passed,
    Failed,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum StepStatus {
    Waiting,
    Queued,
    Running,
    Done,
    Failed,
    Held,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum PresenceState {
    Idle,
    Working,
    WaitingForYou,
    Offline,
}

/// A run's status in a gap's state.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum RunStatus {
    Queued,
    Running,
    Unresolved,
    Passed,
    Failed,
    Cancelled,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct Counts {
    pub passed: u32,
    pub failed: u32,
    pub skipped: u32,
}

/// One line of a run's output. A later line for the same `check` replaces the earlier one.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Line {
    pub seq: u64,
    pub check: String,
    pub result: LineResult,
    pub text: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Step {
    pub step: Ref,
    pub status: StepStatus,
    #[serde(default)]
    pub assignee: Option<Ref>,
    #[serde(default)]
    pub depends_on: Vec<Ref>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Presence {
    /// A crew role from the registry, such as `first-mate`.
    pub role: String,
    pub state: PresenceState,
    #[serde(default)]
    pub tracking: Vec<Ref>,
    #[serde(default)]
    pub on: Option<Ref>,
    #[serde(default)]
    pub last_seen: Option<String>,
}

/// The event types the Voyage slice reads, by their `type` and `data`.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "type", content = "data")]
pub enum Event {
    #[serde(rename = "run.accepted")]
    RunAccepted { run: Ref },
    #[serde(rename = "run.started")]
    RunStarted { run: Ref, started_at: String },
    #[serde(rename = "run.output")]
    RunOutput {
        run: Ref,
        #[serde(flatten)]
        line: Line,
    },
    #[serde(rename = "run.unresolved")]
    RunUnresolved { run: Ref },
    #[serde(rename = "run.finished")]
    RunFinished { run: Ref, outcome: Outcome, duration_ms: u64, counts: Counts },
    #[serde(rename = "run.cancelled")]
    RunCancelled { run: Ref, by: Ref },
    #[serde(rename = "step.updated")]
    StepUpdated(Step),
    #[serde(rename = "evidence.recorded")]
    EvidenceRecorded { evidence: Ref, step: Ref, revision: u32 },
    #[serde(rename = "approval.requested")]
    ApprovalRequested { approval: Ref, step: Ref, revision: u32, sitting: Ref },
    #[serde(rename = "approval.recorded")]
    ApprovalRecorded { approval: Ref, revision: u32, by: Ref },
    #[serde(rename = "plan.revised")]
    PlanRevised { revision: u32 },
    #[serde(rename = "crew.presence")]
    CrewPresence(Presence),
}

/// A run as a gap's state holds it: `output` is only the lines Fleet still keeps.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct RunState {
    pub run: Ref,
    pub status: RunStatus,
    #[serde(default)]
    pub started_at: Option<String>,
    #[serde(default)]
    pub output: Vec<Line>,
}

/// The current state of one Voyage's subscription.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct VoyageState {
    #[serde(default)]
    pub runs: Vec<RunState>,
    #[serde(default)]
    pub steps: Vec<Step>,
    #[serde(default)]
    pub presence: Option<Presence>,
}

/// Retention removed events after the cursor. A control message: it has no id and is never replayed or deduped.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Gap {
    pub missed_from: String,
    pub resume_cursor: String,
    pub state: VoyageState,
}

/// One message of the event stream.
#[derive(Clone, Debug, PartialEq)]
pub enum Streamed {
    Event(Envelope),
    Gap(Gap),
}

impl Streamed {
    pub fn decode(text: &str) -> Result<Streamed, serde_json::Error> {
        let value: Value = serde_json::from_str(text)?;
        Self::from_value(value)
    }

    pub fn from_value(mut value: Value) -> Result<Streamed, serde_json::Error> {
        if value["type"] == "subscription.gap" {
            return serde_json::from_value(value["data"].take()).map(Streamed::Gap);
        }
        serde_json::from_value(value).map(Streamed::Event)
    }
}

/// One call of `POST /v1/call`.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Call {
    pub op: String,
    pub v: u32,
    pub input: Value,
    pub idempotency_key: Option<String>,
}

impl Call {
    pub const APPROVE: &'static str = "approvals.approve";

    /// Approves `approval` at `revision`. A press sent again keeps its key; a retry after a refusal is the next
    /// `attempt`, so it is a new call.
    pub fn approve(approval: &str, revision: u32, attempt: u32) -> Call {
        Call {
            op: Self::APPROVE.into(),
            v: 1,
            input: serde_json::json!({ "approval": approval, "revision": revision }),
            idempotency_key: Some(format!("approve:{approval}:{revision}:{attempt}")),
        }
    }
}

/// What Fleet did with a call, whatever happened.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Reply {
    pub ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<CallError>,
    pub receipt: Receipt,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Receipt {
    pub id: String,
    pub op: String,
    pub v: u32,
    pub caller: Value,
    pub at: String,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ErrorCode {
    UnknownOp,
    BadInput,
    Forbidden,
    NotFound,
    StaleRevision,
    Refused,
    TooLarge,
    Internal,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct CallError {
    pub code: ErrorCode,
    #[serde(default)]
    pub message: String,
    /// `stale_revision`: the revision that is current now.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current_revision: Option<u32>,
    /// `stale_revision`: the decision already made, when there was one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prior_decision: Option<PriorDecision>,
    /// `refused`: why.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Decision {
    Approved,
    Declined,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct PriorDecision {
    pub decision: Decision,
    pub revision: u32,
    pub by: Ref,
    pub at: String,
}

/// The `HH:MM` of an RFC 3339 UTC time, as the slice shows times until it has a time zone. Provisional.
pub fn clock(at: &str) -> &str {
    at.get(11..16).unwrap_or(at)
}

/// The `HH:MM:SS` of an RFC 3339 UTC time, for a last update read to the second. Provisional, as [`clock`] is.
pub fn clock_seconds(at: &str) -> &str {
    at.get(11..19).unwrap_or(at)
}

/// The seconds between the Unix epoch and an RFC 3339 UTC time (`2026-12-10T14:22:01Z`), so the slice can count
/// from one of Fleet's times to another. Fractions are dropped; a time it can't read is `None`.
pub fn seconds(at: &str) -> Option<i64> {
    let number = |range: std::ops::Range<usize>| -> Option<i64> { at.get(range)?.parse().ok() };
    let (year, month, day) = (number(0..4)?, number(5..7)?, number(8..10)?);
    let (hour, minute, second) = (number(11..13)?, number(14..16)?, number(17..19)?);
    // Days from the civil date, Howard Hinnant's `days_from_civil`.
    let year = if month <= 2 { year - 1 } else { year };
    let era = year.div_euclid(400);
    let of_era = year - era * 400;
    let of_year = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    let days = era * 146_097 + of_era * 365 + of_era / 4 - of_era / 100 + of_year - 719_468;
    Some(days * 86_400 + hour * 3_600 + minute * 60 + second)
}
