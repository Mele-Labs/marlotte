//! The owner-facing narrative: a short briefing First mate writes at milestones, about the Ship or one Voyage.
//! It is kept apart from the Voyage journal, which stays the record of the work; staleness is folded from the
//! journal on read. The design is `docs/fleet/api.md`, "Narratives".

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::voyage::EntryKind;

/// The event each recorded narrative emits.
pub const NARRATIVE_RECORDED: &str = "narrative.recorded";

/// The most characters in the Ship's title.
pub const TITLE_MAX_CHARS: usize = 80;
/// The most characters in a narrative's line.
pub const LINE_MAX_CHARS: usize = 200;

/// A pointer to the step that comes next. The app shows the plan's own step title.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct NextStep {
    pub voyage: String,
    pub step: String,
}

/// `narratives.record` input. The call must carry an `idempotency_key`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RecordNarrative {
    /// `ship`, or `voyage:<slug>` for one Voyage.
    pub subject: String,
    /// Ship only, at most 80 characters. Required on the Ship's first narrative; when left out, the newest one
    /// stated carries forward.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// The one line of prose, at most 200 characters.
    pub line: String,
    /// The step that comes next: a step of that Voyage's current plan.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub next: Option<NextStep>,
    /// The highest journal `seq` the writer read.
    pub basis_seq: u64,
    /// Voyage subject only, and required there: the plan revision the writer read.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plan_revision: Option<u32>,
}

/// `narratives.latest` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct LatestNarrative {
    /// `ship`, or `voyage:<slug>`.
    pub subject: String,
}

/// One narrative as the Engine holds it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Narrative {
    /// `nr_…`, never reused.
    pub id: String,
    /// Its place among narratives, increasing across subjects.
    pub seq: u64,
    pub subject: String,
    /// For the Ship, the title this narrative stated or the newest one before it that did.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub line: String,
    pub basis_seq: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plan_revision: Option<u32>,
    /// `kind:id` of who wrote it, as asserted: authorship is not authenticated until the authority store lands.
    pub caller: String,
    pub recorded_at: String,
}

/// The first journal entry after a narrative's `basis_seq` that outdates its line.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Stale {
    pub kind: EntryKind,
    pub entry: String,
    /// The accepted or returned assignment's step.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub step: Option<String>,
    pub voyage: String,
    pub recorded_at: String,
}

/// `narratives.latest` result: the subject's newest narrative, if any; what outdates its line, if anything; and its
/// `next` step, only while that step is still `waiting` or `queued` with no assignment.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct NarrativeLatest {
    pub narrative: Option<Narrative>,
    pub stale: Option<Stale>,
    pub next: Option<NextStep>,
}

/// `narrative.recorded` data.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct NarrativeRecordedData {
    pub narrative: String,
    pub seq: u64,
    pub subject: String,
    pub basis_seq: u64,
    pub caller: String,
}
