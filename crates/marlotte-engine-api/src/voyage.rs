//! The Voyage journal (R1): an append-only record of a Voyage's plan, assignments, decisions, handbacks,
//! verification, acceptance and handoffs. The Engine records what callers report; it did not see the work.
//! The design is `docs/fleet/api.md`, "The Voyage journal".

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// The event each recorded entry emits.
pub const VOYAGE_RECORDED: &str = "voyage.recorded";

/// The most a `voyage.record` input may be, as canonical JSON.
pub const ENTRY_MAX_BYTES: usize = 4096;
/// The most a handoff body may be, as JSON.
pub const HANDOFF_MAX_BYTES: usize = 1024;
/// The most `voyage.brief` returns, as JSON.
pub const BRIEF_MAX_BYTES: usize = 8192;

/// How closely Marlotte was involved in what an entry records.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Level {
    /// Coordinated outside Marlotte; the Engine holds a pointer.
    External,
    /// Recorded in the Engine by a caller. The Engine did not launch or watch the work.
    Recorded,
    /// Run by the Engine. Only the Engine may write it; a caller's `voyage.record` with it is refused.
    Supervised,
}

/// Whether the Engine authenticated who wrote an entry. Until crew are authenticated, every entry is `asserted`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum Trust {
    Asserted,
    Authenticated,
}

/// What a ref points at.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum RefKind {
    Commit,
    Branch,
    File,
    Pr,
    Url,
    /// An authority request, `rq_…`, such as the one a Land acceptance answers (A-011).
    #[cfg(crew_messaging)]
    Request,
    /// An Engine receipt, `rc_…`, such as the decision a Land acceptance follows.
    #[cfg(crew_messaging)]
    Receipt,
}

/// Evidence held by reference, never by copy. A file ref is an absolute path, or one under `~/`; the Engine
/// refuses one inside a provider's private store (`~/.claude`, `~/.codex`).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EvidenceRef {
    pub kind: RefKind,
    pub id: String,
    /// The file's SHA-256 when it was recorded, 64 lowercase hex digits. A reader compares it to the file now.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha256: Option<String>,
}

/// An entry's kind, for filtering.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum EntryKind {
    Voyage,
    Plan,
    Assignment,
    Decision,
    Handback,
    Verification,
    Acceptance,
    Handoff,
    /// Added in `voyage.record` version 2.
    Return,
}

impl EntryKind {
    pub fn as_str(self) -> &'static str {
        match self {
            EntryKind::Voyage => "voyage",
            EntryKind::Plan => "plan",
            EntryKind::Assignment => "assignment",
            EntryKind::Decision => "decision",
            EntryKind::Handback => "handback",
            EntryKind::Verification => "verification",
            EntryKind::Acceptance => "acceptance",
            EntryKind::Handoff => "handoff",
            EntryKind::Return => "return",
        }
    }
}

/// An entry's `kind` and its `body`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", content = "body", rename_all = "lowercase", deny_unknown_fields)]
pub enum Body {
    Voyage(VoyageBody),
    Plan(PlanBody),
    Assignment(AssignmentBody),
    Decision(DecisionBody),
    Handback(HandbackBody),
    Verification(VerificationBody),
    Acceptance(AcceptanceBody),
    Handoff(HandoffBody),
    Return(ReturnBody),
}

impl Body {
    pub fn kind(&self) -> EntryKind {
        match self {
            Body::Voyage(_) => EntryKind::Voyage,
            Body::Plan(_) => EntryKind::Plan,
            Body::Assignment(_) => EntryKind::Assignment,
            Body::Decision(_) => EntryKind::Decision,
            Body::Handback(_) => EntryKind::Handback,
            Body::Verification(_) => EntryKind::Verification,
            Body::Acceptance(_) => EntryKind::Acceptance,
            Body::Handoff(_) => EntryKind::Handoff,
            Body::Return(_) => EntryKind::Return,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum VoyageStatus {
    Open,
    Held,
    Done,
    Archived,
}

/// The Voyage itself. The first entry of a Voyage is one; a later one changes its title, goal or status.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VoyageBody {
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub goal: Option<String>,
    pub status: VoyageStatus,
    /// `ship` or `mission:<slug>`; default `ship`. The first entry fixes it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scope: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum StepStatus {
    Waiting,
    Queued,
    Running,
    Done,
    Failed,
    Held,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PlanStep {
    pub id: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub outcome: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<String>,
    /// Ids of the steps this one waits for.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub needs: Vec<String>,
    pub status: StepStatus,
}

/// One revision of the plan. The brief shows the highest revision.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct PlanBody {
    pub revision: u32,
    pub steps: Vec<PlanStep>,
}

/// Who holds an assignment, as labels. Not an authenticated identity.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Holder {
    pub role: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub alias: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub provider: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub harness: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AssignmentBody {
    /// The plan step's id.
    pub step: String,
    pub holder: Holder,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub worktree: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    /// The commit the work starts from.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub baseline: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum DecisionStatus {
    Requested,
    Resolved,
}

/// A decision asked for or settled. Settle one by recording a `resolved` decision that supersedes it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct DecisionBody {
    pub question: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub options: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recommendation: Option<String>,
    pub status: DecisionStatus,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resolution: Option<String>,
    /// Where the answer came from, such as "owner in chat, reported by First mate".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    /// Who must answer, such as `owner`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub waiting_on: Option<String>,
}

/// What a crew member reports back. Its evidence goes in the entry's `refs`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HandbackBody {
    /// The assignment entry's id.
    pub assignment: String,
    pub outcome: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub commits: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub claims: Vec<String>,
}

/// One check someone ran. Its log goes in the entry's `refs`, with its SHA-256.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VerificationBody {
    /// The assignment entry's id.
    pub assignment: String,
    /// The commit checked.
    pub candidate: String,
    /// The exact command.
    pub command: String,
    pub exit_code: i32,
    pub run_by: String,
    /// Whether whoever ran it is independent of whoever did the work.
    pub independent: bool,
}

/// A judgment that work is accepted. With no `assignment`, it accepts the whole Voyage.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AcceptanceBody {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub assignment: Option<String>,
    pub accepted_by: String,
    pub judgment: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub residual: Vec<String>,
}

/// A handback sent back to its holder without acceptance. The assignment stays open until a later handback
/// is accepted. Only `voyage.record` version 2 records one.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ReturnBody {
    /// The assignment entry's id.
    pub assignment: String,
    /// The id of a handback of that assignment that nothing superseded.
    pub handback: String,
    pub reason: String,
}

/// What the next session needs to carry on. At most [`HANDOFF_MAX_BYTES`].
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct HandoffBody {
    pub from: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub in_flight: Vec<String>,
    pub next: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub questions: Vec<String>,
}

/// `voyage.record` input. The call must carry an `idempotency_key`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, JsonSchema)]
pub struct RecordEntry {
    /// The Voyage's slug: lowercase letters, digits and hyphens, at most 64.
    pub voyage: String,
    #[serde(flatten)]
    pub body: Body,
    pub level: Level,
    /// When it happened, RFC 3339; default now. A backfill keeps the original time.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub occurred_at: Option<String>,
    /// The id of an earlier entry of the same Voyage and kind that this one replaces. An entry is replaced at
    /// most once.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub supersedes: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub refs: Vec<EvidenceRef>,
    /// For an assignment, the Ship whose rules the work follows. The Engine fills it in for a bound role and for a
    /// replacement. It is kept beside the entry and is not part of it.
    #[cfg(crew_messaging)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ship: Option<String>,
}

/// [`RecordEntry`] as read, so a field it does not know is refused: serde cannot refuse one through `flatten`.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RecordWire {
    voyage: String,
    kind: EntryKind,
    body: serde_json::Value,
    level: Level,
    #[serde(default)]
    occurred_at: Option<String>,
    #[serde(default)]
    supersedes: Option<String>,
    #[serde(default)]
    refs: Vec<EvidenceRef>,
    #[cfg(crew_messaging)]
    #[serde(default)]
    ship: Option<String>,
}

impl<'de> Deserialize<'de> for RecordEntry {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let wire = RecordWire::deserialize(deserializer)?;
        let tagged = serde_json::json!({"kind": wire.kind, "body": wire.body});
        let body = serde_json::from_value(tagged).map_err(|e| serde::de::Error::custom(format!("body: {e}")))?;
        Ok(RecordEntry {
            voyage: wire.voyage,
            body,
            level: wire.level,
            occurred_at: wire.occurred_at,
            supersedes: wire.supersedes,
            refs: wire.refs,
            #[cfg(crew_messaging)]
            ship: wire.ship,
        })
    }
}

/// A shape as version 1 of a Voyage operation has it: the same value, with a schema that leaves out the kind
/// `return`, which version 2 added. The Engine refuses or leaves out a `return` at version 1.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct WithoutReturn<T>(pub T);

/// `voyage.record` version 1 input.
pub type RecordEntryV1 = WithoutReturn<RecordEntry>;

impl<T: JsonSchema> JsonSchema for WithoutReturn<T> {
    fn schema_name() -> std::borrow::Cow<'static, str> {
        format!("{}V1", T::schema_name()).into()
    }

    fn json_schema(generator: &mut schemars::SchemaGenerator) -> schemars::Schema {
        // Inline every subschema, so the kinds in shared definitions are left out too.
        let mut inline = generator.settings().clone().with(|s| s.inline_subschemas = true).into_generator();
        let mut schema = T::json_schema(&mut inline).to_value();
        leave_out_return(&mut schema);
        schema.try_into().expect("a schema without return is still a schema")
    }
}

fn leave_out_return(value: &mut serde_json::Value) {
    let is_return = |v: &serde_json::Value| {
        v == "return" || v["const"] == "return" || v["properties"]["kind"]["const"] == "return"
    };
    match value {
        serde_json::Value::Object(map) => {
            for key in ["enum", "oneOf", "anyOf"] {
                if let Some(serde_json::Value::Array(items)) = map.get_mut(key) {
                    items.retain(|item| !is_return(item));
                }
            }
            map.values_mut().for_each(leave_out_return);
        }
        serde_json::Value::Array(items) => items.iter_mut().for_each(leave_out_return),
        _ => {}
    }
}

/// `voyage.record` result. A repeated call with the same key returns the first entry's.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Recorded {
    pub id: String,
    pub seq: u64,
    /// The Ship this repeat put back on the assignment, which had lost it when the store went back to an older schema.
    #[cfg(crew_messaging)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ship_restored: Option<String>,
}

/// One journal entry as the Engine holds it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Entry {
    /// `ve_…`, never reused.
    pub id: String,
    /// Its place in the Engine's journal, increasing across all Voyages.
    pub seq: u64,
    pub voyage: String,
    #[serde(flatten)]
    pub body: Body,
    pub level: Level,
    /// Set by the Engine from the caller, never by the writer.
    pub trust: Trust,
    /// `kind:id`, as dispatched.
    pub caller: String,
    /// Whether the store proves who wrote it: a role's own binding, or the owner's credential. False when the name
    /// was only given. Missing from an Engine too old to say.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub caller_checked: Option<bool>,
    pub occurred_at: String,
    pub recorded_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub supersedes: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub refs: Vec<EvidenceRef>,
    /// The writer's idempotency key; read entries by it to settle an unknown outcome.
    pub key: String,
}

/// `voyage.entries` input.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListEntries {
    pub voyage: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<EntryKind>,
    /// Only the entry the calling caller wrote with this idempotency key. Keys are per caller, as in `voyage.record`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub key: Option<String>,
    /// Only entries after this `seq`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub after: Option<u64>,
    /// At most this many; default 100, at most 500.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<u32>,
}

impl ListEntries {
    pub const DEFAULT_LIMIT: u32 = 100;
    pub const MAX_LIMIT: u32 = 500;
}

/// `voyage.entries` result, oldest first.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct EntryPage {
    pub entries: Vec<Entry>,
    /// Pass as `after` for the next page; absent when this page reached the end.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub next_after: Option<u64>,
}

/// `voyage.list` input.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListVoyages {
    /// Only Voyages in this scope, such as `ship`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scope: Option<String>,
}

/// One Voyage, from its latest `voyage` entry.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct VoyageSummary {
    pub voyage: String,
    pub scope: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub goal: Option<String>,
    pub status: VoyageStatus,
    /// The lowest level of any of its entries, so a summary never reads stronger than its weakest part.
    pub level: Level,
    pub entries: u64,
    /// The `seq` of its newest entry.
    pub through: u64,
    pub last_recorded_at: String,
    /// Whether any assignment has been recorded in it. `None` from an Engine before it: unknown, never false.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub started: Option<bool>,
    /// How many live decisions are requested and waiting on the owner. `None` from an Engine before it: unknown,
    /// never 0.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub waiting: Option<u32>,
}

/// `voyage.list` result, most recently recorded first.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct VoyageList {
    pub voyages: Vec<VoyageSummary>,
}

/// `voyage.brief` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct BriefVoyage {
    pub voyage: String,
}

/// `voyage.brief` result: what a session starting on the Voyage needs, folded from entries that nothing
/// superseded, at most [`BRIEF_MAX_BYTES`]. Long text is cut with `…`; whole items left out are counted in
/// `omitted`, and `voyage.entries` has them all.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Brief {
    pub voyage: VoyageSummary,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plan: Option<BriefPlan>,
    /// Assignments with no acceptance yet, newest first.
    pub assignments: Vec<BriefAssignment>,
    /// Decisions requested and not yet resolved, newest first.
    pub decisions: Vec<BriefDecision>,
    /// The latest handbacks, newest first, with the checks recorded against their assignment.
    pub handbacks: Vec<BriefHandback>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub handoff: Option<BriefHandoff>,
    pub omitted: Omitted,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct BriefPlan {
    pub entry: String,
    pub revision: u32,
    pub steps: Vec<PlanStep>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct BriefAssignment {
    pub entry: String,
    pub step: String,
    pub holder: Holder,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub baseline: Option<String>,
    pub level: Level,
    /// The newest entry about it: the assignment itself, a handback, a verification, or, from `voyage.brief`
    /// version 2, a return.
    pub last_kind: EntryKind,
    pub last_recorded_at: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct BriefDecision {
    pub entry: String,
    pub question: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recommendation: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub waiting_on: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct BriefHandback {
    pub entry: String,
    pub assignment: String,
    pub outcome: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub refs: Vec<EvidenceRef>,
    /// Checks recorded against the assignment, newest first.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub checks: Vec<BriefCheck>,
    /// The newest return of this handback that nothing superseded.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub returned: Option<BriefReturn>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct BriefReturn {
    pub entry: String,
    pub reason: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct BriefCheck {
    pub entry: String,
    pub run_by: String,
    pub exit_code: i32,
    pub independent: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct BriefHandoff {
    pub entry: String,
    pub caller: String,
    pub recorded_at: String,
    #[serde(flatten)]
    pub body: HandoffBody,
}

/// `voyage.brief` version 3: version 2's brief and what is underway, one row per open assignment while the
/// Voyage is open or held. Still at most [`BRIEF_MAX_BYTES`] in all.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct BriefV3 {
    #[serde(flatten)]
    pub brief: Brief,
    /// In the order of `assignments`, newest first, and only those `assignments` kept.
    pub underway: Vec<BriefUnderway>,
}

/// One open assignment, folded to where it stands.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct BriefUnderway {
    pub assignment: String,
    pub voyage: String,
    pub voyage_title: String,
    pub step: String,
    /// The current plan's title for the step, when the plan has it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub step_title: Option<String>,
    pub role: String,
    pub state: UnderwayState,
    /// An Engine `recorded_at`, never a client's time: when the assignment entered this state.
    pub since: String,
    /// For `blocked`, the ids of the steps it needs that are not yet done and accepted.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub waiting_on: Vec<String>,
}

/// Where an open assignment stands: the first that matches, in this order.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum UnderwayState {
    /// The plan has its step failed.
    Failed,
    /// The plan has its step held.
    Held,
    /// A live handback that was not returned.
    Finished,
    /// A step it needs is not both done and accepted.
    Blocked,
    Running,
}

/// How many items each section left out to stay within the cap.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Omitted {
    pub steps: u32,
    pub assignments: u32,
    pub decisions: u32,
    pub handbacks: u32,
}

/// `voyage.recorded` data.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct VoyageRecordedData {
    pub entry: String,
    pub seq: u64,
    pub voyage: String,
    pub kind: EntryKind,
    pub level: Level,
    pub caller: String,
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn an_entry_reads_kind_and_body_beside_its_other_fields_and_refuses_unknown_ones() {
        let input = json!({
            "voyage": "r1", "kind": "handoff", "level": "recorded",
            "body": {"from": "first-mate", "next": "review"},
        });
        let entry: RecordEntry = serde_json::from_value(input.clone()).unwrap();
        assert_eq!(entry.body.kind(), EntryKind::Handoff);
        assert_eq!(serde_json::to_value(&entry).unwrap(), input);
        let mut extra = input.clone();
        extra["colour"] = json!("red");
        assert!(serde_json::from_value::<RecordEntry>(extra).is_err());
        let mut wrong = input;
        wrong["kind"] = json!("plan");
        assert!(serde_json::from_value::<RecordEntry>(wrong).is_err(), "a handoff body is not a plan");
    }
}
