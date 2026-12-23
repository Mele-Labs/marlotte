//! A Ship's rules, and whether an assignment's exact work meets the ones that apply. Built only under
//! `--cfg crew_messaging`, and not approved for real data (docs/amendments/draft-ship-rules.md).
//!
//! The Engine runs no check and reads no file. It holds what was reported, by which proved caller, for which exact
//! work, and works out from that whether the work is ready.
use super::DecisionRef;
use super::Operation;
use super::Permission;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// The question every assignment carries: does the work do only what its plan says? No Ship rule may take the name.
pub const PLAN_RULE: &str = "only-the-plan";

/// What can settle a rule.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum HeldBy {
    /// Only a run of this check, reported by `role`. A judgement never counts. `check` is the SHA-256 of the check's
    /// whole definition, so a changed check is a changed rule. A role named here must be registered in the Ship.
    Program { role: String, command: String, check: String },
    /// The judgement of `role`.
    Reviewer { role: String },
    /// Nothing holds it yet, so the assignment's reviewer judges it.
    Nothing,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Standing {
    /// Answered and shown, and blocks nothing: how a new rule is tried before it can stop anyone.
    Watching,
    Enforced,
    Retired,
}

/// `rules.save` input. Owner only.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SaveRule {
    pub ship: String,
    /// The rule's name in the Ship: lowercase letters, digits and hyphens.
    pub rule: String,
    /// The revision this change starts from; 0 for a new rule.
    pub base: u32,
    /// The rule in one plain sentence.
    pub statement: String,
    /// The Ship decision it comes from, at its latest revision, or the one the rule already follows.
    pub source: DecisionRef,
    /// The parts of the Ship's work it covers, such as `menu` or `crates/marlotte-engine`. Empty covers everything.
    pub areas: Vec<String>,
    pub held_by: HeldBy,
    pub standing: Standing,
}

/// A rule at one revision.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct ShipRule {
    pub rule: String,
    pub revision: u32,
    pub statement: String,
    /// The owner's exact words, read from the decision each time. The rule keeps no copy.
    #[serde(default)]
    pub words: String,
    pub source: DecisionRef,
    pub areas: Vec<String>,
    pub held_by: HeldBy,
    pub standing: Standing,
    /// When this revision was saved.
    pub saved_at: String,
}

/// `rules.list` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListRules {
    pub ship: String,
    /// Only the rules that apply to this assignment. It needs a plan.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub assignment: Option<String>,
}

/// `rules.list` result: the rules in force, by name. Retired ones are left out.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RuleList {
    /// The assignment's plan, when one was named.
    pub plan: Option<Plan>,
    pub rules: Vec<ShipRule>,
}

/// `rules.plan` input: what an assignment may do. The first needs `assignments.manage` and never comes from the
/// role doing the work. Changing it is the owner's. An assignment that replaces a planned one keeps its plan: without
/// the owner it may name another reviewer or fewer areas, never other work or other decisions.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SavePlan {
    pub ship: String,
    /// The id of an `assignment` entry in a Voyage's journal that names this Ship and that nothing has replaced.
    pub assignment: String,
    /// The revision this change starts from; 0 for the first.
    pub base: u32,
    /// What the work will do, in plain words.
    pub does: String,
    /// The parts of the Ship's work it may touch. At least one.
    pub areas: Vec<String>,
    /// The role that answers [`PLAN_RULE`]: registered in this Ship, and never the holder.
    pub reviewer: String,
    /// The Ship decisions it follows, each at its latest revision, or one the plan already follows. At most 64.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub follows: Vec<DecisionRef>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Plan {
    pub assignment: String,
    pub revision: u32,
    /// The role doing the work, as the journal's assignment names it.
    pub holder: String,
    pub does: String,
    pub areas: Vec<String>,
    pub reviewer: String,
    /// By name.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub follows: Vec<DecisionRef>,
}

/// How an item may be used, where the work changed that, as six octal digits such as `100755`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ModeChange {
    pub before: String,
    pub after: String,
}

/// One item the work touched, by content.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct WorkPart {
    pub name: String,
    /// Its earlier name, when it moved.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub was: Option<String>,
    /// The SHA-256 before the work; absent for a new item.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before: Option<String>,
    /// The SHA-256 after it; absent for a removed one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub after: Option<String>,
    /// Its mode, when that changed. The content may then be the same.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mode: Option<ModeChange>,
}

/// Exact work: what it sits on, and every item it touched, as its holder reports them.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Work {
    /// The exact state it was made on, such as a whole commit id: lowercase letters, digits and hyphens, so one state
    /// has one spelling.
    pub on: String,
    pub parts: Vec<WorkPart>,
    /// The holder says the work changed nothing. Only then may `parts` be empty.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub changed_nothing: bool,
}

/// `rules.submit` input. Only the assignment's holder.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SubmitWork {
    pub ship: String,
    pub assignment: String,
    pub work: Work,
}

/// `rules.submit` result.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Submitted {
    /// Names this exact work in `rules.answer`.
    pub work: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Outcome {
    Holds,
    Broken,
    /// The check crashed, timed out or could not start. It settles nothing.
    NotRun,
    /// From the plan's reviewer, for a rule marked uncertain: it is not about this work.
    DoesNotApply,
    /// Takes back, or argues against, a [`Outcome::DoesNotApply`].
    Applies,
}

/// How an answer was reached.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Evidence {
    /// Someone looked. `note` says what they saw.
    Judged { note: String },
    /// A check ran.
    Ran {
        /// The SHA-256 of the definition that ran, which must be the rule's.
        check: String,
        /// How many things it checked. A run that checked nothing holds nothing.
        checked: u32,
        /// The name of each one that failed.
        failing: Vec<String>,
        /// The SHA-256 of the run's log.
        log: String,
    },
}

/// `rules.answer` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AnswerRule {
    pub ship: String,
    pub assignment: String,
    /// The rule's name, or [`PLAN_RULE`].
    pub rule: String,
    /// The revision that was read: the rule's, or the plan's for [`PLAN_RULE`].
    pub revision: u32,
    /// The exact work looked at, from `rules.submit`.
    pub work: String,
    pub outcome: Outcome,
    pub evidence: Evidence,
}

/// `rules.answer` result.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Answered {
    pub answer: String,
}

/// `rules.ready` input.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct AskReady {
    pub ship: String,
    pub assignment: String,
    /// The work about to be used. When it is not the work last submitted, it is not ready.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub work: Option<Work>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum RuleState {
    Holds,
    Broken,
    /// Answered before, for other work or another wording of the rule.
    Stale,
    Unanswered,
    /// The reviewer looked at a rule the Engine could not place, and it is not about this work.
    DoesNotApply,
}

/// Someone's "broken" to the same question, beside the answer that decides: the work changed since, a later run passed,
/// it was taken back or overruled, or another one decides.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct EarlierNo {
    pub answer: String,
    pub answered_by: String,
    pub answered_at: String,
    /// What they saw, or what failed.
    pub why: String,
}

/// One rule that applies to the work.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct RuleCheck {
    pub rule: String,
    pub revision: u32,
    pub statement: String,
    pub held_by: HeldBy,
    /// The role that answers it for this work. Never one that did any of it, and none when everyone named did.
    pub answerer: Option<String>,
    pub state: RuleState,
    /// False for a rule still being tried: its state is shown and stops nothing.
    pub blocks: bool,
    /// The work has a new or moved item, so the Engine cannot tell whether the rule covers it and includes it.
    pub uncertain: bool,
    /// Who gave the answer that decides, as the Engine proved them. Their report of a run is not itself proved.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub answered_by: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub answered_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub answer: Option<String>,
    /// What they saw, or what failed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
    /// Every other "broken", newest first, at most 20: about this work, or about earlier work under
    /// this assignment and those it replaced.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub earlier: Vec<EarlierNo>,
}

/// Something `ready` rests on that the Engine has only been told.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Reported {
    /// `items`, `base`, or `run of` and the rule's name.
    pub what: String,
    /// The role, or `owner`.
    pub reported_by: String,
}

/// `rules.ready` result. Ready is not accepted: acceptance is a separate judgement.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Readiness {
    pub ready: bool,
    /// Why it is not ready, one plain sentence each, naming the rule. Empty when ready.
    pub needs: Vec<String>,
    pub plan_revision: Option<u32>,
    /// The work judged: the last submitted.
    pub work: Option<String>,
    /// What the Engine has not checked, and who reported it. Show it wherever `ready` is shown.
    pub reported: Vec<Reported>,
    pub rules: Vec<RuleCheck>,
}

// No static permission is enough for any of these. The Engine proves the caller first, then checks the role's
// authorizations and its part in the assignment.
operation!(
    /// Owner only: adds a rule to a Ship, or changes, enforces or retires one.
    RulesSave, "rules.save", 1, None, true, SaveRule, ShipRule
);
operation!(
    /// A Ship's rules, or those that apply to one assignment, with its plan.
    RulesList, "rules.list", 1, None, false, ListRules, RuleList
);
operation!(
    /// Fixes what an assignment may do and who checks that.
    RulesPlan, "rules.plan", 1, None, true, SavePlan, Plan
);
operation!(
    /// The holder presents the assignment's exact work.
    RulesSubmit, "rules.submit", 1, None, true, SubmitWork, Submitted
);
operation!(
    /// Answers one rule for one exact piece of work.
    RulesAnswer, "rules.answer", 1, None, true, AnswerRule, Answered
);
operation!(
    /// Whether an assignment's work meets every rule that applies, and which ones it does not.
    RulesReady, "rules.ready", 1, None, false, AskReady, Readiness
);
