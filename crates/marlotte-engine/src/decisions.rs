//! What the owner has decided for a Ship, crew build only, over schema 10's tables (`store.rs`). Not approved for real
//! data.
//!
//! A decision is written only with the owner's credential. A crew member's draft lives in a table of its own, which
//! nothing here reads as a decision. A decision changes by a new revision, or ends when another names it in `replaces`.
//! Rules and plans hold only its name and revision (`followed`), and the Engine never moves one to another revision.

use marlotte_engine_api::{
    AskedIn, ConfirmDecision, DecisionBody, DecisionDraft, DecisionFrom, DecisionList, DecisionRecord, DecisionRef, DecisionStatus,
    DecisionsConfirm, DecisionsSave, DraftDecision, DraftList, EngineError, Follower, FollowerKind, ListDecisions, ListDrafts, Operation,
    ReadDecision, SaveDecision, ShipDecision,
};
use rusqlite::{params, Connection, OptionalExtension};

use super::rules::{read as parse, role, stale, text};
use crate::clock::rfc3339;
use crate::engine::Ctx;
use crate::ids::ulid;
use crate::registry::{caller_name, is_owner, owner_only, slug};
use crate::store::Internal;

type Result<T> = std::result::Result<T, EngineError>;

const PAGE: usize = 50;
const MAX_FOLLOWERS: usize = 200;

/// A decision's latest revision, and the decision that replaced it.
struct Head {
    latest: u32,
    replaced_by: Option<DecisionRef>,
}

fn head(db: &Connection, ship: &str, decision: &str) -> Result<Option<Head>> {
    let latest: Option<u32> = db
        .query_row("SELECT max(revision) FROM ship_decision WHERE ship = ?1 AND decision = ?2", [ship, decision], |r| r.get(0))
        .internal()?;
    let Some(latest) = latest else { return Ok(None) };
    let replaced_by = db
        .query_row("SELECT decision, revision FROM ship_decision WHERE ship = ?1 AND replaces = ?2", [ship, decision], |r| {
            Ok(DecisionRef { decision: r.get(0)?, revision: r.get(1)? })
        })
        .optional()
        .internal()?;
    Ok(Some(Head { latest, replaced_by }))
}

fn at(db: &Connection, ship: &str, decision: &str, revision: u32) -> Result<Option<ShipDecision>> {
    db.query_row(
        "SELECT content FROM ship_decision WHERE ship = ?1 AND decision = ?2 AND revision = ?3",
        params![ship, decision, revision],
        |r| r.get(0),
    )
    .optional()
    .internal()?
    .map(parse)
    .transpose()
}

/// The owner's words at a revision a rule already follows. A decision's rows never change or go.
pub(super) fn words(db: &Connection, ship: &str, source: &DecisionRef) -> Result<String> {
    Ok(at(db, ship, &source.decision, source.revision)?.ok_or_else(|| missing(&source.decision))?.words)
}

fn missing(decision: &str) -> EngineError {
    EngineError::not_found(format!("No decision {decision} in this Ship."))
}

/// Refuses unless `decision` is at `base` and nothing has replaced it.
fn current(db: &Connection, ship: &str, decision: &str, base: u32) -> Result<()> {
    let head = head(db, ship, decision)?;
    if let Some(by) = head.as_ref().and_then(|h| h.replaced_by.as_ref()) {
        return Err(EngineError::refused("replaced", format!("The decision {decision} was replaced by {}. Continue there.", by.decision))
            .with("successor", by.decision.as_str()));
    }
    let latest = head.map_or(0, |h| h.latest);
    if latest != base {
        return Err(stale(&format!("The decision {decision}"), base, latest));
    }
    Ok(())
}

/// Checks that a rule or plan may follow a decision: it is this Ship's and current, or among those `kept` from before,
/// so a rule or plan can change in other ways while it is behind.
pub(super) fn followed(db: &Connection, ship: &str, wanted: &DecisionRef, kept: &[DecisionRef]) -> Result<()> {
    slug("decision", &wanted.decision)?;
    if kept.contains(wanted) {
        return Ok(());
    }
    if head(db, ship, &wanted.decision)?.is_none() {
        return Err(missing(&wanted.decision));
    }
    current(db, ship, &wanted.decision, wanted.revision)
}

/// The entry where a decision was asked. One entry asks one question, so it becomes at most one decision, and a second
/// record of it is refused with the name of the first.
fn asked(db: &Connection, ship: &str, decision: &str, replaces: Option<&DecisionRef>, entry: String) -> Result<AskedIn> {
    let voyage: Option<String> = db
        .query_row("SELECT voyage FROM voyage_entries WHERE id = ?1 AND kind = 'decision'", [&entry], |r| r.get(0))
        .optional()
        .internal()?;
    let voyage = voyage.ok_or_else(|| EngineError::not_found(format!("No decision entry {entry} in any Voyage.")))?;
    let already: Option<String> = db
        .query_row(
            "SELECT decision FROM ship_decision d WHERE ship = ?1 AND decision <> ?2 AND decision IS NOT ?3
               AND json_extract(content, '$.asked_in.entry') = ?4
               AND NOT EXISTS (SELECT 1 FROM ship_decision WHERE ship = d.ship AND replaces = d.decision) LIMIT 1",
            params![ship, decision, replaces.map(|r| &r.decision), entry],
            |r| r.get(0),
        )
        .optional()
        .internal()?;
    if let Some(already) = already {
        return Err(EngineError::refused("already_recorded", format!("That question is already answered by the decision {already}. Change it there."))
            .with("decision", already));
    }
    Ok(AskedIn { voyage, entry })
}

/// The question and resolution of a Voyage's decision, word for word. One that a crew member recorded on the owner's
/// behalf does not count, whatever it says.
fn resolved(db: &Connection, entry: &str) -> Result<(String, String)> {
    let body: Option<String> = db
        .query_row(
            "SELECT body FROM voyage_entries e WHERE id = ?1 AND kind = 'decision' AND caller_kind = 'authenticated_owner'
               AND NOT EXISTS (SELECT 1 FROM voyage_entries WHERE supersedes = e.id)",
            [entry],
            |r| r.get(0),
        )
        .optional()
        .internal()?;
    match body.map(parse::<DecisionBody>).transpose()? {
        Some(DecisionBody { status: DecisionStatus::Resolved, resolution: Some(words), question, .. }) => Ok((question, words)),
        _ => Err(EngineError::refused(
            "not_the_owners_decision",
            "That is not a current decision the owner recorded and resolved. The owner can save it in their own words, with this entry as asked_in.",
        )
        .with("entry", entry)),
    }
}

struct New {
    ship: String,
    decision: String,
    base: u32,
    question: String,
    words: String,
    asked_in: Option<String>,
    replaces: Option<DecisionRef>,
}

impl New {
    /// Everything a decision must meet, which a draft meets too, so a draft is refused when it is written.
    fn check(&self, db: &Connection) -> Result<Option<AskedIn>> {
        slug("ship", &self.ship)?;
        slug("decision", &self.decision)?;
        text("question", &self.question)?;
        text("words", &self.words)?;
        current(db, &self.ship, &self.decision, self.base)?;
        if let Some(other) = &self.replaces {
            slug("replaces.decision", &other.decision)?;
            if other.decision == self.decision {
                return Err(EngineError::bad_input("replaces", "A decision replaces another one. To change this one, save its next revision."));
            }
            followed(db, &self.ship, other, &[])?;
        }
        self.asked_in.clone().map(|entry| asked(db, &self.ship, &self.decision, self.replaces.as_ref(), entry)).transpose()
    }
}

impl From<DraftDecision> for New {
    fn from(d: DraftDecision) -> Self {
        let DraftDecision { ship, decision, base, question, words, asked_in, replaces } = d;
        New { ship, decision, base, question, words, asked_in, replaces }
    }
}

fn write(ctx: &mut Ctx<'_>, new: New, draft: Option<String>) -> Result<DecisionRecord> {
    let asked_in = new.check(ctx.db)?;
    let New { ship, decision, base, question, words, replaces, .. } = new;
    let saved = ShipDecision { decision, revision: base + 1, question, words, asked_in, replaces, draft, decided_at: rfc3339(ctx.now_unix()) };
    ctx.db
        .execute(
            "INSERT INTO ship_decision (ship, decision, revision, content, replaces, replaces_revision, saved_by, receipt, saved_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                ship,
                saved.decision,
                saved.revision,
                serde_json::to_string(&saved).internal()?,
                saved.replaces.as_ref().map(|r| &r.decision),
                saved.replaces.as_ref().map(|r| r.revision),
                caller_name(ctx.caller),
                ctx.receipt,
                ctx.now_unix()
            ],
        )
        .internal()?;
    record(ctx.db, &ship, saved)
}

pub(crate) fn save(ctx: &mut Ctx<'_>, input: SaveDecision) -> Result<DecisionRecord> {
    if !is_owner(ctx.caller) {
        return Err(owner_only(DecisionsSave::NAME));
    }
    let SaveDecision { ship, decision, base, from, replaces } = input;
    let (question, words, asked_in) = match from {
        DecisionFrom::Owner { question, words, asked_in } => (question, words, asked_in),
        DecisionFrom::Voyage { entry } => {
            let (question, words) = resolved(ctx.db, &entry)?;
            (question, words, Some(entry))
        }
    };
    write(ctx, New { ship, decision, base, question, words, asked_in, replaces }, None)
}

pub(crate) fn confirm(ctx: &mut Ctx<'_>, input: ConfirmDecision) -> Result<DecisionRecord> {
    if !is_owner(ctx.caller) {
        return Err(owner_only(DecisionsConfirm::NAME));
    }
    slug("ship", &input.ship)?;
    let content: Option<String> = ctx
        .db
        .query_row("SELECT content FROM decision_draft WHERE ship = ?1 AND id = ?2", [&input.ship, &input.draft], |r| r.get(0))
        .optional()
        .internal()?;
    let proposed: DraftDecision = parse(content.ok_or_else(|| EngineError::not_found(format!("No draft {} in this Ship.", input.draft)))?)?;
    write(ctx, proposed.into(), Some(input.draft))
}

pub(crate) fn draft(ctx: &mut Ctx<'_>, input: DraftDecision) -> Result<DecisionDraft> {
    if role(ctx.caller, &input.ship)?.is_none() {
        return Err(EngineError::refused("not_a_draft", "The owner saves a decision with decisions.save. A draft is a crew member's."));
    }
    New::from(input.clone()).check(ctx.db)?;
    let by = caller_name(ctx.caller);
    let content = serde_json::to_string(&input).internal()?;
    // The same draft again, after its first reply was lost and the key forgotten, is the one already waiting.
    let last: Option<(String, String, i64)> = ctx
        .db
        .query_row(
            "SELECT id, content, drafted_at FROM decision_draft WHERE ship = ?1 AND decision = ?2 AND drafted_by = ?3 ORDER BY seq DESC LIMIT 1",
            [&input.ship, &input.decision, &by],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .internal()?;
    if let Some((draft, _, drafted_at)) = last.filter(|(_, same, _)| *same == content) {
        return Ok(DecisionDraft { draft, proposes: input, drafted_by: by, drafted_at: rfc3339(drafted_at) });
    }
    let draft = format!("dd_{}", ulid(ctx.now));
    ctx.db
        .execute(
            "INSERT INTO decision_draft (id, ship, decision, base, content, drafted_by, binding, receipt, drafted_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![draft, input.ship, input.decision, input.base, content, by, ctx.caller.binding, ctx.receipt, ctx.now_unix()],
        )
        .internal()?;
    Ok(DecisionDraft { draft, proposes: input, drafted_by: by, drafted_at: rfc3339(ctx.now_unix()) })
}

/// Every rule in force and live plan that follows `decision`, or a decision it replaced, those behind first.
fn followers(db: &Connection, ship: &str, decision: &str, head: &Head) -> Result<Vec<Follower>> {
    let mut rows = db
        .prepare_cached(
            "WITH RECURSIVE chain(name) AS (
                 SELECT ?2 UNION SELECT replaces FROM ship_decision JOIN chain ON decision = name WHERE ship = ?1 AND replaces IS NOT NULL)
             SELECT 'rule', rule, json_extract(content, '$.source.decision'), json_extract(content, '$.source.revision') FROM ship_rule r
             WHERE ship = ?1 AND revision = (SELECT max(revision) FROM ship_rule WHERE ship = r.ship AND rule = r.rule)
               AND json_extract(content, '$.standing') <> 'retired' AND json_extract(content, '$.source.decision') IN (SELECT name FROM chain)
             UNION ALL
             SELECT 'plan', assignment, json_extract(f.value, '$.decision'), json_extract(f.value, '$.revision')
             FROM rule_plan p, json_each(p.content, '$.follows') f
             WHERE ship = ?1 AND revision = (SELECT max(revision) FROM rule_plan WHERE ship = p.ship AND assignment = p.assignment)
               AND json_extract(f.value, '$.decision') IN (SELECT name FROM chain)
               AND NOT EXISTS (SELECT 1 FROM voyage_entries WHERE supersedes = p.assignment)
             ORDER BY 1 DESC, 2, 3",
        )
        .internal()?;
    let rows = rows
        .query_map([ship, decision], |r| {
            let kind = if r.get::<_, String>(0)? == "rule" { FollowerKind::Rule } else { FollowerKind::Plan };
            let follows = DecisionRef { decision: r.get(2)?, revision: r.get(3)? };
            let behind = head.replaced_by.is_some() || follows.decision != decision || follows.revision != head.latest;
            Ok(Follower { kind, name: r.get(1)?, follows, behind })
        })
        .internal()?;
    let mut list = rows.collect::<rusqlite::Result<Vec<_>>>().internal()?;
    list.sort_by_key(|f| !f.behind);
    Ok(list)
}

fn record(db: &Connection, ship: &str, decision: ShipDecision) -> Result<DecisionRecord> {
    let head = head(db, ship, &decision.decision)?.ok_or_else(|| missing(&decision.decision))?;
    let mut followed_by = followers(db, ship, &decision.decision, &head)?;
    let count = followed_by.len() as u32;
    followed_by.truncate(MAX_FOLLOWERS);
    Ok(DecisionRecord { decision, latest: head.latest, replaced_by: head.replaced_by, followed_by, followers: count })
}

pub(crate) fn read(ctx: &mut Ctx<'_>, input: ReadDecision) -> Result<DecisionRecord> {
    role(ctx.caller, &input.ship)?;
    slug("decision", &input.decision)?;
    let latest = head(ctx.db, &input.ship, &input.decision)?.ok_or_else(|| missing(&input.decision))?.latest;
    let wanted = input.revision.unwrap_or(latest);
    let decision = at(ctx.db, &input.ship, &input.decision, wanted)?
        .ok_or_else(|| EngineError::not_found(format!("The decision {} has no revision {wanted}. The latest is {latest}.", input.decision)))?;
    record(ctx.db, &input.ship, decision)
}

pub(crate) fn list(ctx: &mut Ctx<'_>, input: ListDecisions) -> Result<DecisionList> {
    role(ctx.caller, &input.ship)?;
    let rows: Vec<String> = ctx
        .db
        .prepare_cached(
            "SELECT content FROM ship_decision d WHERE ship = ?1 AND decision > ?2
               AND revision = (SELECT max(revision) FROM ship_decision WHERE ship = d.ship AND decision = d.decision)
               AND NOT EXISTS (SELECT 1 FROM ship_decision WHERE ship = d.ship AND replaces = d.decision)
             ORDER BY decision LIMIT ?3",
        )
        .and_then(|mut q| q.query_map(params![input.ship, input.after.unwrap_or_default(), PAGE as i64 + 1], |r| r.get(0))?.collect())
        .internal()?;
    let mut decisions = rows.into_iter().map(parse::<ShipDecision>).collect::<Result<Vec<_>>>()?;
    let more = decisions.len() > PAGE;
    decisions.truncate(PAGE);
    Ok(DecisionList { next_after: decisions.last().filter(|_| more).map(|d| d.decision.clone()), decisions })
}

pub(crate) fn drafts(ctx: &mut Ctx<'_>, input: ListDrafts) -> Result<DraftList> {
    role(ctx.caller, &input.ship)?;
    let before: i64 = match &input.before {
        None => i64::MAX,
        Some(id) => ctx
            .db
            .query_row("SELECT seq FROM decision_draft WHERE ship = ?1 AND id = ?2", [&input.ship, id], |r| r.get(0))
            .optional()
            .internal()?
            .ok_or_else(|| EngineError::not_found(format!("No draft {id} in this Ship.")))?,
    };
    let rows: Vec<(String, String, String, i64)> = ctx
        .db
        .prepare_cached(
            "SELECT id, content, drafted_by, drafted_at FROM decision_draft d WHERE ship = ?1 AND seq < ?2
               AND base = (SELECT coalesce(max(revision), 0) FROM ship_decision WHERE ship = d.ship AND decision = d.decision)
               AND NOT EXISTS (SELECT 1 FROM ship_decision WHERE ship = d.ship AND replaces = d.decision)
             ORDER BY seq DESC LIMIT ?3",
        )
        .and_then(|mut q| {
            q.query_map(params![input.ship, before, PAGE as i64 + 1], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?.collect()
        })
        .internal()?;
    let more = rows.len() > PAGE;
    let drafts = rows
        .into_iter()
        .take(PAGE)
        .map(|(draft, content, drafted_by, at)| Ok(DecisionDraft { draft, proposes: parse(content)?, drafted_by, drafted_at: rfc3339(at) }))
        .collect::<Result<Vec<_>>>()?;
    Ok(DraftList { next_before: drafts.last().filter(|_| more).map(|d| d.draft.clone()), drafts })
}

#[cfg(test)]
#[path = "decisions/tests.rs"]
mod tests;
