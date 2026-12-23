//! What the owner has decided for a Ship, recorded once, so rules, quizzes and plans point to it by name and revision.
//! Built only under `--cfg crew_messaging`, and not approved for real data (docs/amendments/draft-ship-rules.md).
use super::Operation;
use super::Permission;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// One decision at one revision, in its Ship.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct DecisionRef {
    pub decision: String,
    pub revision: u32,
}

/// Where the owner's words come from.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum DecisionFrom {
    /// The owner decides it here, in these exact words.
    Owner {
        question: String,
        words: String,
        /// The id of the `decision` entry in a Voyage's journal where it was asked.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        asked_in: Option<String>,
    },
    /// A current decision in a Voyage's journal that the owner recorded and resolved with the owner's credential. The
    /// Engine copies its question and resolution.
    Voyage { entry: String },
}

/// `decisions.save` input. Owner only.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SaveDecision {
    pub ship: String,
    /// Its name in the Ship: lowercase letters, digits and hyphens.
    pub decision: String,
    /// The revision this change starts from; 0 for a new decision.
    pub base: u32,
    pub from: DecisionFrom,
    /// Another decision that this one replaces, at the revision that was read. That one can then change no more.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replaces: Option<DecisionRef>,
}

/// `decisions.draft` input. A draft counts for nothing until the owner confirms it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct DraftDecision {
    pub ship: String,
    pub decision: String,
    pub base: u32,
    pub question: String,
    pub words: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub asked_in: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replaces: Option<DecisionRef>,
}

/// A crew member's draft. It is not a decision.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct DecisionDraft {
    pub draft: String,
    pub proposes: DraftDecision,
    pub drafted_by: String,
    pub drafted_at: String,
}

/// `decisions.confirm` input. Owner only. A draft never changes, so what was read is what is confirmed.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ConfirmDecision {
    pub ship: String,
    pub draft: String,
}

/// A decision entry in a Voyage's journal.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct AskedIn {
    pub voyage: String,
    pub entry: String,
}

/// A decision at one revision, as the owner saved or confirmed it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ShipDecision {
    pub decision: String,
    pub revision: u32,
    pub question: String,
    /// The owner's exact words.
    pub words: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub asked_in: Option<AskedIn>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replaces: Option<DecisionRef>,
    /// The draft the owner confirmed, when a crew member wrote the words.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub draft: Option<String>,
    pub decided_at: String,
}

/// `decisions.read` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ReadDecision {
    pub ship: String,
    pub decision: String,
    /// An earlier revision, from 1. The latest when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub revision: Option<u32>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum FollowerKind {
    Rule,
    Plan,
}

/// A rule in force, or the plan of an assignment nothing has replaced, that follows a decision.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Follower {
    pub kind: FollowerKind,
    /// The rule's name, or the plan's assignment.
    pub name: String,
    /// What it follows: this decision, or one that this decision replaced.
    pub follows: DecisionRef,
    /// It follows a revision, or a decision, that has been replaced. The Engine changes neither.
    pub behind: bool,
}

/// `decisions.save`, `decisions.confirm` and `decisions.read` result.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct DecisionRecord {
    /// The revision asked for.
    pub decision: ShipDecision,
    /// The latest revision.
    pub latest: u32,
    /// The decision that replaced this one, when one has.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replaced_by: Option<DecisionRef>,
    /// The rules and plans that follow it at any revision, or follow what it replaced. Those behind come first, at
    /// most 200.
    pub followed_by: Vec<Follower>,
    /// How many there are in all.
    pub followers: u32,
}

/// `decisions.list` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListDecisions {
    pub ship: String,
    /// The `next_after` of the page before.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub after: Option<String>,
}

/// `decisions.list` result: the decisions nothing has replaced, each at its latest revision, by name, 50 at a time.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct DecisionList {
    pub decisions: Vec<ShipDecision>,
    /// Those on this page whose stored record cannot be read. The Engine writes none: something else did.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub unreadable: Vec<DecisionRef>,
    /// Null when nothing follows.
    pub next_after: Option<String>,
}

/// `decisions.drafts` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListDrafts {
    pub ship: String,
    /// The `next_before` of the page before.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<String>,
}

/// `decisions.drafts` result: the drafts waiting for the owner, newest first, 50 at a time. One is no longer listed
/// once its decision has moved on.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct DraftList {
    pub drafts: Vec<DecisionDraft>,
    /// Null when nothing follows.
    pub next_before: Option<String>,
}

// As for the rules, the Engine proves the caller first, then checks the role's authorizations.
operation!(
    /// Owner only: records what the owner decided for a Ship, changes it, or replaces another decision with it.
    DecisionsSave, "decisions.save", 1, None, true, SaveDecision, DecisionRecord
);
operation!(
    /// Owner only: makes a crew member's draft a decision, exactly as drafted.
    DecisionsConfirm, "decisions.confirm", 1, None, true, ConfirmDecision, DecisionRecord
);
operation!(
    /// A crew member proposes a decision for the owner to confirm.
    DecisionsDraft, "decisions.draft", 1, None, true, DraftDecision, DecisionDraft
);
operation!(
    /// What a Ship has decided.
    DecisionsList, "decisions.list", 1, None, false, ListDecisions, DecisionList
);
operation!(
    /// One decision at any revision, and the rules and plans that follow it.
    DecisionsRead, "decisions.read", 1, None, false, ReadDecision, DecisionRecord
);
operation!(
    /// The drafts waiting for the owner.
    DecisionsDrafts, "decisions.drafts", 1, None, false, ListDrafts, DraftList
);
