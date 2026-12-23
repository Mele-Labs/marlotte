//! A Ship's rules, crew build only, over schema 10's tables (`store.rs`). Not approved for real data.
//!
//! The Engine works out whether work is ready from what it holds: the rules as the owner last saved them, the
//! assignment's plan, the exact work presented and the answers given for it. It runs no check and reads no file, so
//! the digests in a piece of work and the report of a run are claims by a proved caller.
//!
//! Three things decide an answer. **Who**: a question goes to the role its rule names, or else to the plan's reviewer,
//! and never to a role that did any of the work (`made`). **Which work**: an answer is about the work, not the
//! assignment, so a "broken" follows the work everywhere until whoever said it takes it back (`Asking::verdict`). **Which
//! plan**: an assignment that replaces another keeps its plan, so only the owner allows more (`plan`).
//!
//! An answer counts while two digests match. `asks` covers the rule's words and how it is held. `basis` covers the
//! work: for a judgement, each touched item before and after, so work landing elsewhere leaves it standing; for a
//! run, what the work sits on too, since a check can read anything.

use marlotte_engine_api::{
    AnswerRule, Answered, AskReady, Caller, DecisionRef, DecisionsConfirm, DecisionsSave, EngineError, EarlierNo,
    ErrorCode, Evidence, HeldBy, ListRules, Operation, Outcome, Plan, Readiness, Reported, RuleCheck, RuleList,
    RuleState, RulesSave, SavePlan, SaveRule, ShipRule, Standing, SubmitWork, Submitted, Work, WorkPart, PLAN_RULE,
};
use std::collections::HashMap;

use rusqlite::{params, Connection, OptionalExtension};
use serde::de::DeserializeOwned;
use serde::Serialize;

use super::decisions::{followed, words};
use crate::clock::rfc3339;
use crate::engine::Ctx;
use crate::ids::ulid;
use crate::registry::{caller_name, is_owner, owner_only, sha256_hex, slug};
use crate::store::{canonical, Internal};

type Result<T> = std::result::Result<T, EngineError>;

const MAX_AREAS: usize = 64;
const MAX_FOLLOWS: usize = 64;
const MAX_PARTS: usize = 10_000;
const MAX_NAME: usize = 512;
const MAX_TEXT: usize = 4096;
const MAX_FAILING: usize = 200;
const MAX_WHY: usize = 500;

/// Before any cached reply: these operations answer only a proved caller, and only the owner saves a rule or a decision.
pub(super) fn authorize(caller: &Caller, proved: bool, op: &str) -> Result<()> {
    if !op.starts_with("rules.") && !op.starts_with("decisions.") {
        return Ok(());
    }
    if !proved || !(is_owner(caller) || caller.binding.is_some()) {
        return Err(EngineError::forbidden(op, "a verified identity in this Ship"));
    }
    if [RulesSave::NAME, DecisionsSave::NAME, DecisionsConfirm::NAME].contains(&op) && !is_owner(caller) {
        return Err(owner_only(op));
    }
    Ok(())
}

/// The caller's role in `ship`, or `None` for the owner. A role of another Ship sees nothing here.
pub(super) fn role<'a>(caller: &'a Caller, ship: &str) -> Result<Option<&'a str>> {
    slug("ship", ship)?;
    if is_owner(caller) {
        return Ok(None);
    }
    match caller.id.split_once('@') {
        Some((name, home)) if home == ship => Ok(Some(name)),
        _ => Err(EngineError::forbidden("rules", "a role in this Ship")),
    }
}

pub(super) fn text(field: &str, value: &str) -> Result<()> {
    if value.trim().is_empty() || value.len() > MAX_TEXT || value.contains('\0') {
        return Err(EngineError::bad_input(field, format!("{field} must be text of 1 to {MAX_TEXT} bytes.")));
    }
    Ok(())
}

fn sha(field: &str, value: &str) -> Result<()> {
    if value.len() != 64 || !value.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) {
        return Err(EngineError::bad_input(field, format!("{field} must be a SHA-256 as 64 lowercase hex digits.")));
    }
    Ok(())
}

/// What a name is compared by: in any case, as this Mac's files are named. A letter such as é can also be written in two
/// ways, which this does not join, so a name outside ASCII brings in every rule (`Reach`).
fn fold(value: &str) -> String {
    value.to_uppercase().to_lowercase()
}

/// A plain name: no empty, `.` or `..` step, so two names never mean one place.
fn name(field: &str, value: &str) -> Result<()> {
    if value.len() > MAX_NAME
        || value.chars().any(char::is_control)
        || value.split('/').any(|step| matches!(step.trim(), "" | "." | ".."))
    {
        return Err(EngineError::bad_input(
            field,
            format!("{field} must be a plain name or path of at most {MAX_NAME} bytes, such as menu/spring."),
        ));
    }
    Ok(())
}

fn areas(list: &[String]) -> Result<()> {
    if list.len() > MAX_AREAS {
        return Err(EngineError::too_large(format!("Name at most {MAX_AREAS} areas.")));
    }
    list.iter().try_for_each(|area| name("areas", area))
}

/// Whether `area` is `name` or holds it, both folded.
fn covers(area: &str, name: &str) -> bool {
    name.strip_prefix(area).is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
}

fn folded(list: &[String]) -> Vec<String> {
    list.iter().map(|n| fold(n)).collect()
}

fn digest(value: &impl Serialize) -> Result<String> {
    Ok(sha256_hex(canonical("rules", 1, &serde_json::to_value(value).internal()?).as_bytes()))
}

pub(super) fn stale(what: &str, base: u32, now: u32) -> EngineError {
    EngineError::refused("stale_revision", format!("{what} is at revision {now}, not {base}. Read it again and make the change there."))
        .with("revision", now)
}

pub(super) fn read<T: DeserializeOwned>(content: String) -> Result<T> {
    serde_json::from_str(&content).internal()
}

fn rule_at(db: &Connection, ship: &str, rule: &str) -> Result<Option<ShipRule>> {
    db.query_row(
        "SELECT content FROM ship_rule WHERE ship = ?1 AND rule = ?2 ORDER BY revision DESC LIMIT 1",
        [ship, rule],
        |r| r.get(0),
    )
    .optional()
    .internal()?
    .map(|content| rule_from(db, ship, content))
    .transpose()
}

/// A stored rule with the owner's words, which only its decision holds.
fn rule_from(db: &Connection, ship: &str, content: String) -> Result<ShipRule> {
    let mut rule: ShipRule = read(content)?;
    rule.words = words(db, ship, &rule.source)?;
    Ok(rule)
}

/// Every rule in force in the Ship, by name.
fn in_force(db: &Connection, ship: &str) -> Result<Vec<ShipRule>> {
    let rows: Vec<String> = db
        .prepare_cached(
            "SELECT content FROM ship_rule r WHERE ship = ?1
               AND revision = (SELECT max(revision) FROM ship_rule WHERE ship = r.ship AND rule = r.rule)
             ORDER BY rule",
        )
        .and_then(|mut q| q.query_map([ship], |r| r.get(0))?.collect())
        .internal()?;
    let rules = rows.into_iter().map(|content| rule_from(db, ship, content)).collect::<Result<Vec<_>>>()?;
    Ok(rules.into_iter().filter(|r| r.standing != Standing::Retired).collect())
}

fn plan_at(db: &Connection, ship: &str, assignment: &str) -> Result<Option<Plan>> {
    db.query_row(
        "SELECT content FROM rule_plan WHERE ship = ?1 AND assignment = ?2 ORDER BY revision DESC LIMIT 1",
        [ship, assignment],
        |r| r.get(0),
    )
    .optional()
    .internal()?
    .map(read)
    .transpose()
}

fn needs_plan() -> EngineError {
    EngineError::refused("needs_plan", "This assignment has no plan in this Ship yet. Someone who isn't doing the work records it with rules.plan.")
}

/// The holder of an assignment that is this Ship's and still in force.
fn holder(db: &Connection, ship: &str, assignment: &str) -> Result<String> {
    let (holder, home, replaced): (String, Option<String>, Option<String>) = db
        .query_row(
            "SELECT json_extract(body, '$.holder.role'), (SELECT ship FROM assignment_ship WHERE assignment = e.id),
                    (SELECT id FROM voyage_entries WHERE supersedes = e.id LIMIT 1)
             FROM voyage_entries e WHERE id = ?1 AND kind = 'assignment'",
            [assignment],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .internal()?
        .ok_or_else(|| EngineError::not_found(format!("No assignment {assignment}.")))?;
    if let Some(by) = replaced {
        return Err(EngineError::refused("replaced", format!("This assignment was replaced by {by}. Continue there.")).with("successor", by));
    }
    match home {
        Some(home) if home == ship => Ok(holder),
        Some(_) => Err(EngineError::refused("other_ship", "This assignment belongs to another Ship.")),
        None => Err(no_ship(db, assignment)?),
    }
}

/// Why an assignment without a Ship can't be planned, and what helps. Replacing one that was handed back would detach
/// the finished work, so that is never the advice.
fn no_ship(db: &Connection, assignment: &str) -> Result<EngineError> {
    // A released crew member's call can't be sent again, by them or anyone else.
    let (can_restore, handed_back): (bool, bool) = db
        .query_row(
            "SELECT coalesce(json_type(e.call, '$.input.ship') = 'text', 0)
                        AND NOT EXISTS (SELECT 1 FROM crew_binding b WHERE e.caller_kind = 'binding/' || b.id AND b.ended_at IS NOT NULL),
                    EXISTS (SELECT 1 FROM voyage_entries h WHERE h.voyage = e.voyage AND h.kind = 'handback' AND json_extract(h.body, '$.assignment') = e.id)
             FROM voyage_entries e WHERE id = ?1",
            [assignment],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .internal()?;
    Ok(EngineError::refused(
        "needs_ship",
        match (can_restore, handed_back) {
            (true, _) => "This assignment lost the Ship it named when the store went back to an older schema. Send the call that recorded it again, unchanged and with its key, to put it back.",
            (false, true) => "This assignment names no Ship and its work is handed back, so it can't be planned. Leave it as it is.",
            (false, false) => "This assignment names no Ship. Record one that replaces it and names this Ship.",
        },
    ))
}

/// An assignment and every one it replaced, newest first, as the table `line`.
const LINE: &str = "WITH RECURSIVE line(id, back) AS (
    SELECT ?1, 0 UNION ALL SELECT e.supersedes, back + 1 FROM line JOIN voyage_entries e ON e.id = line.id WHERE e.supersedes IS NOT NULL)";

/// The plan this assignment took over from the ones it replaced.
fn inherited(db: &Connection, ship: &str, assignment: &str) -> Result<Option<Plan>> {
    db.query_row(
        &format!("{LINE} SELECT content FROM line JOIN rule_plan ON assignment = line.id WHERE ship = ?2 AND back > 0 ORDER BY back, revision DESC LIMIT 1"),
        [assignment, ship],
        |r| r.get(0),
    )
    .optional()
    .internal()?
    .map(read)
    .transpose()
}

fn registered(db: &Connection, ship: &str, role: &str) -> Result<bool> {
    db.query_row("SELECT EXISTS (SELECT 1 FROM crew_role WHERE ship = ?1 AND name = ?2)", [ship, role], |r| r.get(0)).internal()
}

fn known_role(db: &Connection, ship: &str, field: &str, role: &str) -> Result<()> {
    slug(field, role)?;
    if !registered(db, ship, role)? {
        return Err(EngineError::refused("role_unregistered", format!("No role {role} is registered in this Ship, so nobody could answer.")).with("role", role));
    }
    Ok(())
}

struct Presented {
    exact: String,
    touched: String,
    work: Work,
}

fn presented(db: &Connection, ship: &str, assignment: &str) -> Result<Option<Presented>> {
    let row: Option<(String, String, String)> = db
        .query_row(
            "SELECT exact, touched, content FROM rule_work WHERE ship = ?1 AND assignment = ?2 ORDER BY seq DESC LIMIT 1",
            [ship, assignment],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .internal()?;
    row.map(|(exact, touched, content)| Ok(Presented { exact, touched, work: read(content)? })).transpose()
}

/// Whether two pieces of work made the same change to an item they both name.
fn same_change(a: &WorkPart, b: &WorkPart) -> bool {
    let content = |p: &WorkPart| p.before != p.after || p.was.is_some();
    let modes = |p: &WorkPart| p.mode.as_ref().map(|m| m.after.clone());
    (content(a) && content(b) && a.after == b.after) || (a.mode.is_some() && modes(a) == modes(b))
}

/// Whether a role did any of this work: it presented one of these changes under any assignment, or presented work
/// under this assignment or one it replaced.
fn made(db: &Connection, ship: &str, assignment: &str, role: &str, parts: &[WorkPart]) -> Result<bool> {
    let mut rows = db
        .prepare_cached(&format!(
            "{LINE} SELECT content, assignment IN (SELECT id FROM line) FROM rule_work WHERE ship = ?2 AND submitted_by = ?3"
        ))
        .internal()?;
    let rows = rows
        .query_map([assignment, ship, &format!("agent:{role}@{ship}")], |r| Ok((r.get::<_, String>(0)?, r.get::<_, bool>(1)?)))
        .internal()?;
    // A name outside ASCII may be respelled, so there the same content is enough too. A removed item has none left, so
    // only its name can match. No name holds a line break.
    let items = |p: &WorkPart| {
        let content = p.after.as_ref().filter(|_| !p.name.is_ascii()).map(|after| format!("\n{after}"));
        std::iter::once(fold(&p.name)).chain(content)
    };
    let mut by_item: HashMap<String, Vec<&WorkPart>> = HashMap::new();
    for part in parts {
        items(part).for_each(|item| by_item.entry(item).or_default().push(part));
    }
    let same = |p: &WorkPart| items(p).any(|item| by_item.get(&item).is_some_and(|mine| mine.iter().any(|mine| same_change(mine, p))));
    for row in rows {
        let (content, here) = row.internal()?;
        if here || read::<Work>(content)?.parts.iter().any(same) {
            return Ok(true);
        }
    }
    Ok(false)
}

pub(crate) fn save(ctx: &mut Ctx<'_>, input: SaveRule) -> Result<ShipRule> {
    if !is_owner(ctx.caller) {
        return Err(owner_only(RulesSave::NAME));
    }
    let SaveRule { ship, rule, base, statement, source, areas: covered, held_by, standing } = input;
    slug("ship", &ship)?;
    slug("rule", &rule)?;
    if rule == PLAN_RULE {
        return Err(EngineError::bad_input("rule", format!("{PLAN_RULE} is the question every assignment already carries.")));
    }
    text("statement", &statement)?;
    areas(&covered)?;
    match &held_by {
        HeldBy::Program { role, command, check } => {
            known_role(ctx.db, &ship, "held_by.role", role)?;
            text("held_by.command", command)?;
            sha("held_by.check", check)?;
        }
        HeldBy::Reviewer { role } => known_role(ctx.db, &ship, "held_by.role", role)?,
        HeldBy::Nothing => {}
    }
    let before = rule_at(ctx.db, &ship, &rule)?;
    let now = before.as_ref().map_or(0, |r| r.revision);
    if now != base {
        return Err(stale(&format!("The rule {rule}"), base, now));
    }
    followed(ctx.db, &ship, &source, before.map(|r| r.source).as_slice())?;
    let words = words(ctx.db, &ship, &source)?;
    let saved = ShipRule { rule, revision: base + 1, statement, words, source, areas: covered, held_by, standing, saved_at: rfc3339(ctx.now_unix()) };
    let mut content = serde_json::to_value(&saved).internal()?;
    content.as_object_mut().map(|rule| rule.remove("words"));
    ctx.db
        .execute(
            "INSERT INTO ship_rule (ship, rule, revision, content, saved_by, saved_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![ship, saved.rule, saved.revision, content.to_string(), caller_name(ctx.caller), ctx.now_unix()],
        )
        .internal()?;
    Ok(saved)
}

pub(crate) fn list(ctx: &mut Ctx<'_>, input: ListRules) -> Result<RuleList> {
    role(ctx.caller, &input.ship)?;
    let mut rules = in_force(ctx.db, &input.ship)?;
    let Some(assignment) = input.assignment else { return Ok(RuleList { plan: None, rules }) };
    let plan = plan_at(ctx.db, &input.ship, &assignment)?.ok_or_else(needs_plan)?;
    let work = presented(ctx.db, &input.ship, &assignment)?;
    let reach = Reach::of(&plan, work.as_ref());
    rules.retain(|rule| reach.applies(rule).is_some());
    Ok(RuleList { plan: Some(plan), rules })
}

/// What the planned and the presented work reach, with names folded once.
struct Reach {
    planned: Vec<String>,
    touched: Vec<String>,
    /// It has a new or moved item, or a name that may be spelled another way.
    unknown: bool,
}

impl Reach {
    fn of(plan: &Plan, work: Option<&Presented>) -> Self {
        let parts = work.map_or(&[][..], |w| &w.work.parts);
        Reach {
            planned: folded(&plan.areas),
            touched: parts.iter().flat_map(names).map(fold).collect(),
            unknown: parts.iter().any(|part| part.before.is_none() || part.was.is_some())
                || !parts.iter().flat_map(names).chain(plan.areas.iter().map(String::as_str)).all(str::is_ascii),
        }
    }

    /// Whether a rule applies, and if so whether that is certain. The plan can only add rules, so a narrow plan never
    /// hides one that the work reaches. A new, moved or oddly spelled item may be what a rule is about under a name
    /// the rule does not know, so it brings in every rule, and the plan's reviewer may say one is not about this work.
    fn applies(&self, rule: &ShipRule) -> Option<bool> {
        let certain = rule.areas.is_empty()
            || folded(&rule.areas).iter().any(|area| {
                self.planned.iter().any(|planned| covers(area, planned) || covers(planned, area))
                    || self.touched.iter().any(|name| covers(area, name))
            });
        if certain {
            return Some(true);
        }
        self.unknown.then_some(false)
    }
}

fn names(part: &WorkPart) -> impl Iterator<Item = &str> {
    std::iter::once(part.name.as_str()).chain(part.was.as_deref())
}

pub(crate) fn plan(ctx: &mut Ctx<'_>, input: SavePlan) -> Result<Plan> {
    let me = role(ctx.caller, &input.ship)?;
    let SavePlan { ship, assignment, base, does, areas: planned, reviewer, mut follows } = input;
    text("does", &does)?;
    areas(&planned)?;
    if planned.is_empty() {
        return Err(EngineError::bad_input("areas", "Name at least one area the work may touch."));
    }
    if follows.len() > MAX_FOLLOWS {
        return Err(EngineError::too_large(format!("A plan follows at most {MAX_FOLLOWS} decisions.")));
    }
    follows.sort_by(|a, b| a.decision.cmp(&b.decision));
    if follows.windows(2).any(|pair| pair[0].decision == pair[1].decision) {
        return Err(EngineError::bad_input("follows", "Name each decision once."));
    }
    known_role(ctx.db, &ship, "reviewer", &reviewer)?;
    let holder = holder(ctx.db, &ship, &assignment)?;
    if !registered(ctx.db, &ship, &holder)? {
        return Err(EngineError::refused(
            "holder_unregistered",
            "The assignment's holder is not a role registered in this Ship, so nothing could prove whose work it is.",
        )
        .with("holder", holder));
    }
    if me == Some(holder.as_str()) || reviewer == holder {
        return Err(EngineError::refused("own_work", "Whoever does the work neither plans it nor checks it against the plan."));
    }
    let before = plan_at(ctx.db, &ship, &assignment)?;
    let now = before.as_ref().map_or(0, |p| p.revision);
    let before = match before {
        Some(plan) => Some(plan),
        None => inherited(ctx.db, &ship, &assignment)?,
    };
    if me.is_some() {
        if now > 0 {
            return Err(EngineError::refused(
                "escalation_requires_owner",
                "Only the owner changes a plan once it is recorded. To change who does or checks the same work, replace the assignment.",
            ));
        }
        if let Some(earlier) = &before {
            let allowed = folded(&earlier.areas);
            if does != earlier.does || follows != earlier.follows || !folded(&planned).iter().all(|area| allowed.iter().any(|a| covers(a, area))) {
                return Err(EngineError::refused(
                    "escalation_requires_owner",
                    "This assignment replaces one with a plan. Keep what that plan says and follows and stay inside its areas, or the owner records the new one.",
                )
                .with("does", earlier.does.as_str())
                .with("areas", earlier.areas.clone())
                .with("follows", serde_json::to_value(&earlier.follows).internal()?));
            }
        }
    }
    if now != base {
        return Err(stale("The plan", base, now));
    }
    let kept: &[DecisionRef] = before.as_ref().map_or(&[], |p| &p.follows);
    follows.iter().try_for_each(|decision| followed(ctx.db, &ship, decision, kept))?;
    let plan = Plan { assignment, revision: base + 1, holder, does, areas: planned, reviewer, follows };
    ctx.db
        .execute(
            "INSERT INTO rule_plan (ship, assignment, revision, content, saved_by, saved_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![ship, plan.assignment, plan.revision, serde_json::to_string(&plan).internal()?, caller_name(ctx.caller), ctx.now_unix()],
        )
        .internal()?;
    Ok(plan)
}

/// Checks a piece of work and gives its digests: all of it, and its items alone. The
/// digests are over folded names, so respelling a name is not other work.
fn digests(assignment: &str, work: &mut Work) -> Result<(String, String)> {
    slug("work.on", &work.on)?;
    if work.parts.is_empty() != work.changed_nothing {
        return Err(EngineError::bad_input("work.parts", "Name every item the work touched, or say changed_nothing when it touched none."));
    }
    if work.parts.len() > MAX_PARTS {
        return Err(EngineError::too_large(format!("Work may touch at most {MAX_PARTS} items. Split it over several assignments.")));
    }
    for part in &work.parts {
        names(part).try_for_each(|n| name("work.parts.name", n))?;
        for hash in [&part.before, &part.after].into_iter().flatten() {
            sha("work.parts", hash)?;
        }
        if let Some(mode) = &part.mode {
            let octal = |m: &str| m.len() == 6 && m.bytes().all(|b| (b'0'..=b'7').contains(&b));
            if !octal(&mode.before) || !octal(&mode.after) || mode.before == mode.after {
                return Err(EngineError::bad_input("work.parts.mode", "mode is two different modes of six octal digits, such as 100755."));
            }
        }
        if part.was.is_none() && part.mode.is_none() && part.before == part.after {
            return Err(EngineError::bad_input("work.parts", format!("{} is the same before and after.", part.name)));
        }
        if (part.was.is_some() || part.mode.is_some()) && (part.before.is_none() || part.after.is_none()) {
            return Err(EngineError::bad_input("work.parts", format!("{} moved or changed mode, so it needs both before and after.", part.name)));
        }
    }
    work.parts.sort_by_cached_key(|part| fold(&part.name));
    let mut key = work.clone();
    for part in &mut key.parts {
        part.name = fold(&part.name);
        part.was = part.was.as_deref().map(fold);
    }
    if key.parts.windows(2).any(|pair| pair[0].name == pair[1].name) {
        return Err(EngineError::bad_input("work.parts", "Name each item once."));
    }
    // Two assignments that changed nothing did not do the same work.
    let touched = if key.parts.is_empty() { digest(&assignment)? } else { digest(&key.parts)? };
    Ok((digest(&key)?, touched))
}

/// Whether the assignment's handback names commits, so its work did change something.
fn handed_back_commits(db: &Connection, assignment: &str) -> Result<bool> {
    db.query_row(
        "SELECT EXISTS (SELECT 1 FROM voyage_entries h
             WHERE voyage = (SELECT voyage FROM voyage_entries WHERE id = ?1) AND kind = 'handback'
               AND json_extract(body, '$.assignment') = ?1 AND json_array_length(body, '$.commits') > 0
               AND NOT EXISTS (SELECT 1 FROM voyage_entries WHERE supersedes = h.id))",
        [assignment],
        |r| r.get(0),
    )
    .internal()
}

const NOT_NOTHING: &str = "The work is said to change nothing, but its handback names commits. Present the items they touched.";

pub(crate) fn submit(ctx: &mut Ctx<'_>, input: SubmitWork) -> Result<Submitted> {
    let me = role(ctx.caller, &input.ship)?;
    let SubmitWork { ship, assignment, mut work } = input;
    holder(ctx.db, &ship, &assignment)?;
    let plan = plan_at(ctx.db, &ship, &assignment)?.ok_or_else(needs_plan)?;
    if me != Some(plan.holder.as_str()) {
        return Err(EngineError::refused("not_the_holder", format!("Only {} presents this assignment's work.", plan.holder)));
    }
    let (exact, touched) = digests(&assignment, &mut work)?;
    if work.changed_nothing && handed_back_commits(ctx.db, &assignment)? {
        return Err(EngineError::refused("changed_something", NOT_NOTHING));
    }
    if presented(ctx.db, &ship, &assignment)?.is_none_or(|last| last.exact != exact) {
        ctx.db
            .execute(
                "INSERT INTO rule_work (ship, assignment, exact, touched, content, submitted_by, binding, submitted_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    ship,
                    assignment,
                    exact,
                    touched,
                    serde_json::to_string(&work).internal()?,
                    caller_name(ctx.caller),
                    ctx.caller.binding,
                    ctx.now_unix()
                ],
            )
            .internal()?;
    }
    Ok(Submitted { work: exact })
}

/// A question to answer about the work: a Ship rule, whether that rule is about it at all, or whether it does only what
/// its plan says.
struct Question {
    rule: String,
    revision: u32,
    statement: String,
    held_by: HeldBy,
    /// Whose question it is: the role the rule names, or the plan's reviewer.
    first: String,
    /// Who can answer it now: `first`, or the reviewer when `first` did some of the work.
    answerer: Option<String>,
    /// What the answer is to. Changing a rule's areas or standing changes neither its words nor its answers.
    asks: String,
    blocks: bool,
    uncertain: bool,
}

/// One assignment's work, and whom its questions go to.
struct Asking<'a> {
    db: &'a Connection,
    ship: &'a str,
    plan: &'a Plan,
    work: Option<&'a Presented>,
}

impl Asking<'_> {
    fn made(&self, role: &str) -> Result<bool> {
        let parts = self.work.map_or(&[][..], |w| &w.work.parts);
        Ok(role == self.plan.holder || made(self.db, self.ship, &self.plan.assignment, role, parts)?)
    }

    /// Whom a question goes to. Where the rule names nobody, or someone who did the work, that is the plan's reviewer,
    /// so the owner is never needed to check work.
    fn to(&self, held_by: &HeldBy) -> Result<(String, Option<String>)> {
        let reviewer = &self.plan.reviewer;
        let first = match held_by {
            HeldBy::Program { role, .. } | HeldBy::Reviewer { role } if *role != self.plan.holder => role,
            _ => reviewer,
        };
        for role in [first, reviewer] {
            if !self.made(role)? {
                return Ok((first.clone(), Some(role.clone())));
            }
        }
        Ok((first.clone(), None))
    }

    /// The same words are the same question, whichever assignment asks it. The Engine itself checks the areas, so
    /// listing them again does not ask anew. What the plan follows is not part of it either, or following one more
    /// decision would leave a "broken" behind. A yes counts only while the plan follows the same (`same_follows`).
    fn plan_question(&self) -> Result<Question> {
        let held_by = HeldBy::Reviewer { role: self.plan.reviewer.clone() };
        let (first, answerer) = self.to(&held_by)?;
        let Plan { does, follows, .. } = self.plan;
        let mut statement = format!("The work does only what its plan says: {does}");
        if !follows.is_empty() {
            let names: Vec<String> = follows.iter().map(|d| format!("{} (revision {})", d.decision, d.revision)).collect();
            statement.push_str(&format!(" It follows {}.", names.join(", ")));
        }
        Ok(Question {
            rule: PLAN_RULE.to_owned(),
            revision: self.plan.revision,
            statement,
            asks: digest(does)?,
            held_by,
            first,
            answerer,
            blocks: true,
            uncertain: false,
        })
    }

    fn question(&self, rule: &ShipRule, certain: bool) -> Result<Question> {
        let (first, answerer) = self.to(&rule.held_by)?;
        Ok(Question {
            first,
            answerer,
            asks: digest(&(&rule.statement, &rule.words, &rule.held_by))?,
            blocks: rule.standing == Standing::Enforced,
            uncertain: !certain,
            rule: rule.rule.clone(),
            revision: rule.revision,
            statement: rule.statement.clone(),
            held_by: rule.held_by.clone(),
        })
    }

    /// Whether a rule the Engine could not place is not about this work. The plan's reviewer judges it, even for a
    /// rule a program holds. It is kept as an answer that this claim holds, or is broken when the rule does apply.
    fn scope_question(&self, rule: &ShipRule) -> Result<Question> {
        let (first, answerer) = self.to(&HeldBy::Nothing)?;
        Ok(Question {
            first,
            answerer,
            held_by: HeldBy::Nothing,
            asks: digest(&("does not apply", &rule.statement, &rule.words, &rule.held_by, folded(&rule.areas)))?,
            ..self.question(rule, false)?
        })
    }
}

fn basis<'a>(held_by: &HeldBy, work: &'a Presented) -> &'a str {
    match held_by {
        HeldBy::Program { .. } => &work.exact,
        HeldBy::Reviewer { .. } | HeldBy::Nothing => &work.touched,
    }
}

pub(crate) fn answer(ctx: &mut Ctx<'_>, input: AnswerRule) -> Result<Answered> {
    let me = role(ctx.caller, &input.ship)?;
    let db = ctx.db;
    holder(db, &input.ship, &input.assignment)?;
    let plan = plan_at(db, &input.ship, &input.assignment)?.ok_or_else(needs_plan)?;
    let work = presented(db, &input.ship, &input.assignment)?
        .filter(|w| w.exact == input.work)
        .ok_or_else(|| EngineError::refused("work_changed", "That is not the work last presented for this assignment."))?;
    let asking = Asking { db, ship: &input.ship, plan: &plan, work: Some(&work) };
    let scope = matches!(input.outcome, Outcome::DoesNotApply | Outcome::Applies);
    let asked = if input.rule == PLAN_RULE {
        if scope {
            return Err(EngineError::bad_input("outcome", format!("{PLAN_RULE} applies to all work.")));
        }
        asking.plan_question()?
    } else {
        let rule = rule_at(db, &input.ship, &input.rule)?
            .filter(|r| r.standing != Standing::Retired)
            .ok_or_else(|| EngineError::not_found(format!("No rule {} in this Ship.", input.rule)))?;
        if scope {
            if Reach::of(&plan, Some(&work)).applies(&rule) != Some(false) {
                return Err(EngineError::refused("scope_is_settled", format!("The areas of {} already say whether it covers this work.", rule.rule)));
            }
            asking.scope_question(&rule)?
        } else {
            asking.question(&rule, true)?
        }
    };
    if asked.revision != input.revision {
        return Err(stale(&asked.rule, input.revision, asked.revision));
    }
    if let Some(me) = me {
        if asking.made(me)? {
            return Err(EngineError::refused("own_work", "Whoever did any of the work does not answer for it."));
        }
        // Whoever called this work broken may always take that back, whoever is asked now.
        let mine = caller_name(ctx.caller);
        if asked.answerer.as_deref() != Some(me) && !asking.verdict(&asked)?.against.iter().any(|a| a.by == mine) {
            let who = asked.answerer.as_deref().unwrap_or("a reviewer who did none of the work");
            return Err(EngineError::refused("not_yours_to_answer", format!("{} is answered by {who}.", asked.rule)));
        }
    }
    match (&asked.held_by, &input.evidence) {
        (HeldBy::Program { check: held, .. }, Evidence::Ran { check, checked, failing, log }) => {
            sha("evidence.log", log)?;
            if check != held {
                return Err(EngineError::refused("check_changed", "The check that ran is not the one this rule names."));
            }
            if failing.len() > MAX_FAILING {
                return Err(EngineError::too_large(format!("Name at most {MAX_FAILING} failures; the log holds the rest.")));
            }
            failing.iter().try_for_each(|f| text("evidence.failing", f))?;
            if input.outcome == Outcome::Holds && (*checked == 0 || !failing.is_empty()) {
                return Err(EngineError::refused("nothing_proved", "A run that checked nothing, or had a failure, does not hold."));
            }
        }
        (HeldBy::Program { .. }, Evidence::Judged { .. }) => {
            return Err(EngineError::refused("needs_the_program", format!("Only a run of its check answers {}.", asked.rule)));
        }
        (_, Evidence::Judged { note }) => text("evidence.note", note)?,
        (_, Evidence::Ran { .. }) => {
            return Err(EngineError::bad_input("evidence", format!("{} is judged. Say what you saw in a note.", asked.rule)));
        }
    }
    let id = format!("ra_{}", ulid(ctx.now));
    db.execute(
        "INSERT INTO rule_answer (id, ship, assignment, rule, asks, basis, outcome, content, answered_by, binding, receipt, answered_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![
            id,
            input.ship,
            input.assignment,
            asked.rule,
            asked.asks,
            basis(&asked.held_by, &work),
            match input.outcome {
                Outcome::Holds | Outcome::DoesNotApply => "holds",
                Outcome::Broken | Outcome::Applies => "broken",
                Outcome::NotRun => "not_run",
            },
            serde_json::to_string(&input).internal()?,
            caller_name(ctx.caller),
            ctx.caller.binding,
            ctx.receipt,
            ctx.now_unix()
        ],
    )
    .internal()?;
    Ok(Answered { answer: id })
}

/// One answer that counts.
#[derive(Clone)]
struct Given {
    seq: i64,
    id: String,
    by: String,
    at: i64,
    why: String,
    /// The assignment it was given under, and the revision of the rule or plan that was read.
    under: (String, u32),
}

/// What the answers to a question about this work come to, under whichever assignments they were given.
#[derive(Default)]
struct Verdict {
    holds: Option<Given>,
    /// The "broken" answers that still stand.
    against: Vec<Given>,
}

/// What an answer's giver saw, or what failed, in a few words.
fn why(evidence: Evidence) -> String {
    let text = match evidence {
        Evidence::Judged { note } => note,
        Evidence::Ran { checked, failing, .. } if failing.is_empty() => format!("The run checked {checked}."),
        Evidence::Ran { checked, failing, .. } => format!("{} of {checked} failed: {}", failing.len(), failing.join(", ")),
    };
    match text.char_indices().nth(MAX_WHY) {
        Some((cut, _)) => format!("{}…", &text[..cut]),
        None => text,
    }
}

const ANSWER: &str = "seq, id, answered_by, answered_at, content";

fn answers(rows: &mut rusqlite::CachedStatement<'_>, with: impl rusqlite::Params) -> Result<Vec<(Given, bool, bool)>> {
    let rows = rows
        .query_map(with, |r| {
            let given = Given { seq: r.get(0)?, id: r.get(1)?, by: r.get(2)?, at: r.get(3)?, why: String::new(), under: Default::default() };
            Ok((given, r.get::<_, String>(4)?, r.get::<_, bool>(5)?, r.get::<_, bool>(6)?))
        })
        .internal()?;
    rows.map(|row| {
        let (mut given, content, holds, owner) = row.internal()?;
        let answer: AnswerRule = read(content)?;
        given.why = why(answer.evidence);
        given.under = (answer.assignment, answer.revision);
        Ok((given, holds, owner))
    })
    .collect()
}

/// `agent:checker@cafe` as `checker`, and `person:owner` as `owner`.
fn short(by: &str) -> &str {
    let id = by.split_once(':').map_or(by, |(_, id)| id);
    id.split_once('@').map_or(id, |(role, _)| role)
}

impl Asking<'_> {
    /// Whether an answer about a plan was given when it followed the decisions this one does. Rules have none.
    fn same_follows(&self, asked: &Question, given: &Given) -> Result<bool> {
        if asked.rule != PLAN_RULE {
            return Ok(true);
        }
        let (assignment, revision) = &given.under;
        let content: String = self
            .db
            .query_row(
                "SELECT content FROM rule_plan WHERE ship = ?1 AND assignment = ?2 AND revision = ?3",
                params![self.ship, assignment, revision],
                |r| r.get(0),
            )
            .internal()?;
        Ok(read::<Plan>(content)?.follows == self.plan.follows)
    }

    /// A yes counts from whoever this assignment asks. A judged no counts from everyone who was asked about this work
    /// anywhere, so asking someone friendlier gets nowhere. It ends when they take it back or the owner answers. Where
    /// its giver did some of the work and so can answer no more, a later yes from the one asked now ends it too: that
    /// takes the giver's own proved act, so First mate cannot bring it about alone. A role with nobody in it can be
    /// filled again, so its no stands. A failed run ends only with a later run that passes. Every answer stays on record.
    fn verdict(&self, asked: &Question) -> Result<Verdict> {
        let Some(work) = self.work else { return Ok(Verdict::default()) };
        let ran = matches!(asked.held_by, HeldBy::Program { .. });
        let agent = |role: &String| format!("agent:{role}@{}", self.ship);
        let asks_now: Vec<String> = std::iter::once(&asked.first).chain(&asked.answerer).map(agent).collect();
        let mut rows = self
            .db
            .prepare_cached(&format!(
                "SELECT {ANSWER}, outcome = 'holds', binding IS NULL FROM rule_answer
                 WHERE ship = ?1 AND rule = ?2 AND asks = ?3 AND basis = ?4 AND outcome <> 'not_run' ORDER BY seq"
            ))
            .internal()?;
        let mut found = Verdict::default();
        let mut now_asked = None;
        for (given, holds, owner) in answers(&mut rows, [self.ship, &asked.rule, &asked.asks, basis(&asked.held_by, work)])? {
            // A yes to a plan that follows other decisions answers that plan, and leaves the yes to this one standing.
            let elsewhere = holds && !self.same_follows(asked, &given)?;
            let ends = |other: &Given| owner || other.by == given.by || (ran && holds);
            found.against.retain(|no| !ends(no));
            found.holds = found.holds.filter(|yes| elsewhere || !(ends(yes) || (ran && !holds)));
            if asked.answerer.as_ref().map(agent).as_ref() == Some(&given.by) {
                now_asked = holds.then_some(given.seq);
            }
            if !holds {
                found.against.push(given);
            } else if !elsewhere && (owner || asks_now.contains(&given.by)) {
                found.holds = Some(given);
            }
        }
        if let (false, Some(yes)) = (ran, now_asked) {
            let mut standing = Vec::new();
            for no in found.against {
                if no.seq > yes || !no.by.starts_with("agent:") || !self.made(short(&no.by))? {
                    standing.push(no);
                }
            }
            found.against = standing;
        }
        Ok(found)
    }

    /// Every "broken" to a question about this work, or about earlier work under this assignment and those it
    /// replaced, but the one that decides now.
    fn earlier(&self, asked: &Question, decides: Option<&str>) -> Result<Vec<EarlierNo>> {
        let basis = self.work.map_or("", |work| basis(&asked.held_by, work));
        let mut rows = self
            .db
            .prepare_cached(&format!(
                "{LINE} SELECT {ANSWER}, 0, 0 FROM rule_answer
                 WHERE ship = ?2 AND rule = ?3 AND asks = ?4 AND outcome = 'broken' AND id IS NOT ?6
                   AND (basis = ?5 OR assignment IN (SELECT id FROM line)) ORDER BY seq DESC LIMIT 20"
            ))
            .internal()?;
        let rows = answers(&mut rows, params![self.plan.assignment, self.ship, asked.rule, asked.asks, basis, decides])?;
        Ok(rows
            .into_iter()
            .map(|(no, ..)| EarlierNo { answer: no.id, answered_by: no.by, answered_at: rfc3339(no.at), why: no.why })
            .collect())
    }

    /// Where a question stands for this work.
    fn settle(&self, asked: Question) -> Result<RuleCheck> {
        let mut found = self.verdict(&asked)?;
        let (state, given) = match (found.against.pop(), found.holds) {
            (Some(no), _) => (RuleState::Broken, Some(no)),
            (None, Some(yes)) => (RuleState::Holds, Some(yes)),
            (None, None) => {
                let before: bool = self
                    .db
                    .query_row(
                        "SELECT EXISTS (SELECT 1 FROM rule_answer WHERE ship = ?1 AND assignment = ?2 AND rule = ?3
                                        AND json_extract(content, '$.outcome') IN ('holds', 'broken'))",
                        [self.ship, &self.plan.assignment, &asked.rule],
                        |r| r.get(0),
                    )
                    .internal()?;
                (if before { RuleState::Stale } else { RuleState::Unanswered }, None)
            }
        };
        Ok(RuleCheck {
            earlier: self.earlier(&asked, given.as_ref().map(|g| g.id.as_str()))?,
            rule: asked.rule,
            revision: asked.revision,
            statement: asked.statement,
            held_by: asked.held_by,
            answerer: asked.answerer,
            state,
            blocks: asked.blocks,
            uncertain: asked.uncertain,
            answered_at: given.as_ref().map(|g| rfc3339(g.at)),
            answered_by: given.as_ref().map(|g| g.by.clone()),
            answer: given.as_ref().map(|g| g.id.clone()),
            why: given.map(|g| g.why),
        })
    }

    /// Where a rule stands. The reviewer may settle one the Engine could not place by saying it is not about this work,
    /// but not over a failed run or a "broken".
    fn settle_rule(&self, rule: &ShipRule, certain: bool) -> Result<RuleCheck> {
        let check = self.settle(self.question(rule, certain)?)?;
        if certain || matches!(check.state, RuleState::Broken | RuleState::Holds) {
            return Ok(check);
        }
        let scope = self.settle(self.scope_question(rule)?)?;
        if scope.state != RuleState::Holds {
            return Ok(check);
        }
        let earlier = check.earlier.into_iter().chain(scope.earlier).collect();
        Ok(RuleCheck { held_by: check.held_by, state: RuleState::DoesNotApply, earlier, ..scope })
    }
}

/// What the Engine was only told: the items and base from the holder, and each run from whoever answered.
fn reported(plan: &Plan, work: Option<&Presented>, rules: &[RuleCheck]) -> Vec<Reported> {
    let told = |what: String, by: &str| Reported { what, reported_by: by.to_owned() };
    let mut list = Vec::new();
    if work.is_some() {
        list.extend(["items", "base"].map(|what| told(what.to_owned(), &plan.holder)));
    }
    for check in rules.iter().filter(|c| matches!(c.held_by, HeldBy::Program { .. }) && c.state != RuleState::DoesNotApply) {
        list.extend(check.answered_by.iter().map(|by| told(format!("run of {}", check.rule), short(by))));
    }
    list
}

pub(crate) fn ready(ctx: &mut Ctx<'_>, input: AskReady) -> Result<Readiness> {
    role(ctx.caller, &input.ship)?;
    let AskReady { ship, assignment, work: offered } = input;
    let plan = holder(ctx.db, &ship, &assignment).and_then(|_| plan_at(ctx.db, &ship, &assignment)?.ok_or_else(needs_plan));
    let plan = match plan {
        Ok(plan) => plan,
        Err(e) if matches!(e.code, ErrorCode::Refused | ErrorCode::NotFound) => {
            return Ok(Readiness { ready: false, needs: vec![e.message], plan_revision: None, work: None, reported: Vec::new(), rules: Vec::new() });
        }
        Err(e) => return Err(e),
    };
    let work = presented(ctx.db, &ship, &assignment)?;
    let mut needs = Vec::new();
    match &work {
        None => needs.push(format!("{} has not presented any work.", plan.holder)),
        Some(work) => {
            let planned = folded(&plan.areas);
            for part in &work.work.parts {
                if let Some(outside) = names(part).find(|n| !planned.iter().any(|area| covers(area, &fold(n)))) {
                    needs.push(format!("{outside} is outside the plan. The owner can add it to the plan, or it comes out of the work."));
                }
            }
        }
    }
    if work.as_ref().is_some_and(|w| w.work.changed_nothing) && handed_back_commits(ctx.db, &assignment)? {
        needs.push(NOT_NOTHING.to_owned());
    }
    if let Some(mut offered) = offered {
        let (exact, _) = digests(&assignment, &mut offered)?;
        if work.as_ref().is_some_and(|w| w.exact != exact) {
            needs.push("The work changed after it was presented. Present it again.".to_owned());
        }
    }
    let asking = Asking { db: ctx.db, ship: &ship, plan: &plan, work: work.as_ref() };
    let reach = Reach::of(&plan, work.as_ref());
    let mut rules = vec![asking.settle(asking.plan_question()?)?];
    for rule in in_force(ctx.db, &ship)? {
        if let Some(certain) = reach.applies(&rule) {
            rules.push(asking.settle_rule(&rule, certain)?);
        }
    }
    for check in rules.iter().filter(|c| c.blocks) {
        let mut who = match (&check.answerer, &check.held_by) {
            (None, _) => "everyone it goes to did some of this work. Replace the assignment and name another reviewer".to_owned(),
            (Some(role), HeldBy::Program { command, .. }) => format!("{role} runs {command}"),
            (Some(role), _) => format!("{role} answers it"),
        };
        if check.uncertain && check.answerer.is_some() {
            who.push_str(&format!(", or {} says it does not apply", plan.reviewer));
        }
        let why = match check.state {
            RuleState::Holds | RuleState::DoesNotApply => continue,
            RuleState::Broken => format!(
                "is broken, says {}: {}",
                check.answered_by.as_deref().map_or("nobody", short),
                check.why.as_deref().unwrap_or_default().trim_end_matches('.')
            ),
            RuleState::Stale => format!("was answered for something that has since changed: {who}"),
            RuleState::Unanswered => format!("has no answer: {who}"),
        };
        needs.push(format!("{} {why}. {}", check.rule, check.statement));
    }
    let reported = reported(&plan, work.as_ref(), &rules);
    Ok(Readiness { ready: needs.is_empty(), needs, plan_revision: Some(plan.revision), work: work.map(|w| w.exact), reported, rules })
}

#[cfg(test)]
#[path = "rules/tests.rs"]
pub(super) mod tests;
