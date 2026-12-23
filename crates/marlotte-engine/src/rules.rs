//! A Ship's rules, crew build only, over schema 10's tables (`store.rs`). Not approved for real data.
//!
//! The Engine works out whether work is ready from what it holds: the rules as the owner last saved them, the
//! assignment's plan, the exact work presented and the answers given for it. It runs no check and reads no file, so
//! the digests in a piece of work and the report of a run are claims by a proved caller.
//!
//! An answer counts while two digests match. `asks` covers the rule's words and how it is held. `basis` covers the
//! work: for a judgement, each touched item before and after, so work landing elsewhere leaves it standing; for a
//! run, what the work sits on too, since a check can read anything.

use marlotte_engine_api::{
    AnswerRule, Answered, AskReady, Caller, EngineError, Evidence, HeldBy, ListRules, Operation, Outcome, Plan,
    Readiness, RuleCheck, RuleList, RuleSource, RuleState, RulesSave, SavePlan, SaveRule, ShipRule, Standing, SubmitWork,
    Submitted, Work, WorkPart, PLAN_RULE,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde::de::DeserializeOwned;
use serde::Serialize;

use crate::clock::rfc3339;
use crate::engine::Ctx;
use crate::ids::ulid;
use crate::registry::{caller_name, is_owner, owner_only, sha256_hex, slug};
use crate::store::{canonical, Internal};

type Result<T> = std::result::Result<T, EngineError>;

const MAX_AREAS: usize = 64;
const MAX_PARTS: usize = 1000;
const MAX_NAME: usize = 512;
const MAX_TEXT: usize = 4096;
const MAX_FAILING: usize = 200;

/// Before any cached reply: these operations answer only a proved caller, and only the owner saves a rule.
pub(super) fn authorize(caller: &Caller, proved: bool, op: &str) -> Result<()> {
    if !op.starts_with("rules.") {
        return Ok(());
    }
    if !proved || !(is_owner(caller) || caller.binding.is_some()) {
        return Err(EngineError::forbidden(op, "a verified identity in this Ship"));
    }
    if op == RulesSave::NAME && !is_owner(caller) {
        return Err(owner_only(op));
    }
    Ok(())
}

/// The caller's role in `ship`, or `None` for the owner. A role of another Ship sees nothing here.
fn role<'a>(caller: &'a Caller, ship: &str) -> Result<Option<&'a str>> {
    slug("ship", ship)?;
    if is_owner(caller) {
        return Ok(None);
    }
    match caller.id.split_once('@') {
        Some((name, home)) if home == ship => Ok(Some(name)),
        _ => Err(EngineError::forbidden("rules", "a role in this Ship")),
    }
}

fn text(field: &str, value: &str) -> Result<()> {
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

/// A name with one spelling: no empty, `.` or `..` step, so two names never mean one place.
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

/// Whether `area` is `name` or holds it. In any case, as this Mac's files are named.
fn covers(area: &str, name: &str) -> bool {
    let (area, name) = (area.to_lowercase(), name.to_lowercase());
    name.strip_prefix(&area).is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
}

fn digest(value: &impl Serialize) -> Result<String> {
    Ok(sha256_hex(canonical("rules", 1, &serde_json::to_value(value).internal()?).as_bytes()))
}

fn stale(what: &str, base: u32, now: u32) -> EngineError {
    EngineError::refused("stale_revision", format!("{what} is at revision {now}, not {base}. Read it again and make the change there."))
        .with("revision", now)
}

fn read<T: DeserializeOwned>(content: String) -> Result<T> {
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
    .map(read)
    .transpose()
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
    let rules = rows.into_iter().map(read::<ShipRule>).collect::<Result<Vec<_>>>()?;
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
            slug("held_by.role", role)?;
            text("held_by.command", command)?;
            sha("held_by.check", check)?;
        }
        HeldBy::Reviewer { role } => slug("held_by.role", role)?,
        HeldBy::Nothing => {}
    }
    let words = match &source {
        RuleSource::Owner { words } => words.clone(),
        RuleSource::Decision { entry } => decided(ctx.db, entry)?,
    };
    text("source.words", &words)?;
    let now = rule_at(ctx.db, &ship, &rule)?.map_or(0, |r| r.revision);
    if now != base {
        return Err(stale(&format!("The rule {rule}"), base, now));
    }
    let saved = ShipRule { rule, revision: base + 1, statement, words, source, areas: covered, held_by, standing, saved_at: rfc3339(ctx.now_unix()) };
    ctx.db
        .execute(
            "INSERT INTO ship_rule (ship, rule, revision, content, saved_by, saved_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![ship, saved.rule, saved.revision, serde_json::to_string(&saved).internal()?, caller_name(ctx.caller), ctx.now_unix()],
        )
        .internal()?;
    Ok(saved)
}

/// The resolution of a decision the owner recorded with the owner's credential, word for word. One that a crew
/// member recorded on the owner's behalf does not count, whatever it says.
fn decided(db: &Connection, entry: &str) -> Result<String> {
    db.query_row(
        "SELECT json_extract(body, '$.resolution') FROM voyage_entries e
         WHERE id = ?1 AND kind = 'decision' AND caller_kind = 'authenticated_owner'
           AND json_extract(body, '$.status') = 'resolved'
           AND NOT EXISTS (SELECT 1 FROM voyage_entries WHERE supersedes = e.id)",
        [entry],
        |r| r.get::<_, Option<String>>(0),
    )
    .optional()
    .internal()?
    .flatten()
    .ok_or_else(|| {
        EngineError::refused("not_the_owners_decision", "That is not a current decision the owner recorded and resolved.").with("entry", entry)
    })
}

pub(crate) fn list(ctx: &mut Ctx<'_>, input: ListRules) -> Result<RuleList> {
    role(ctx.caller, &input.ship)?;
    let mut rules = in_force(ctx.db, &input.ship)?;
    let Some(assignment) = input.assignment else { return Ok(RuleList { plan: None, rules }) };
    let plan = plan_at(ctx.db, &input.ship, &assignment)?.ok_or_else(needs_plan)?;
    let work = presented(ctx.db, &input.ship, &assignment)?;
    rules.retain(|rule| applies(rule, &plan, work.as_ref().map_or(&[], |w| &w.work.parts)).is_some());
    Ok(RuleList { plan: Some(plan), rules })
}

/// Whether a rule applies to planned or presented work, and if so whether that is certain. The plan can only add
/// rules, so a narrow plan never hides one that the work reaches. A new or moved item may be the thing a rule is
/// about under a name the rule does not know, so it brings in every rule.
fn applies(rule: &ShipRule, plan: &Plan, parts: &[WorkPart]) -> Option<bool> {
    let certain = rule.areas.is_empty()
        || rule.areas.iter().any(|area| {
            plan.areas.iter().any(|planned| covers(area, planned) || covers(planned, area))
                || parts.iter().flat_map(names).any(|name| covers(area, name))
        });
    if certain {
        return Some(true);
    }
    parts.iter().any(|part| part.before.is_none() || part.was.is_some()).then_some(false)
}

fn names(part: &WorkPart) -> impl Iterator<Item = &str> {
    std::iter::once(part.name.as_str()).chain(part.was.as_deref())
}

pub(crate) fn plan(ctx: &mut Ctx<'_>, input: SavePlan) -> Result<Plan> {
    let me = role(ctx.caller, &input.ship)?;
    let SavePlan { ship, assignment, base, does, areas: planned, reviewer } = input;
    text("does", &does)?;
    areas(&planned)?;
    if planned.is_empty() {
        return Err(EngineError::bad_input("areas", "Name at least one area the work may touch."));
    }
    slug("reviewer", &reviewer)?;
    let holder: String = ctx
        .db
        .query_row(
            "SELECT json_extract(body, '$.holder.role') FROM voyage_entries WHERE id = ?1 AND kind = 'assignment'",
            [&assignment],
            |r| r.get(0),
        )
        .optional()
        .internal()?
        .ok_or_else(|| EngineError::not_found(format!("No assignment {assignment}.")))?;
    let registered: bool = ctx
        .db
        .query_row("SELECT EXISTS (SELECT 1 FROM crew_role WHERE ship = ?1 AND name = ?2)", [&ship, &holder], |r| r.get(0))
        .internal()?;
    if !registered {
        return Err(EngineError::refused(
            "holder_unregistered",
            "The assignment's holder is not a role registered in this Ship, so nothing could prove whose work it is.",
        )
        .with("holder", holder));
    }
    if me == Some(holder.as_str()) || reviewer == holder {
        return Err(EngineError::refused("own_work", "Whoever does the work neither plans it nor checks it against the plan."));
    }
    let now = plan_at(ctx.db, &ship, &assignment)?.map_or(0, |p| p.revision);
    if now > 0 && me.is_some() {
        return Err(EngineError::refused("escalation_requires_owner", "Only the owner changes a plan once it is recorded."));
    }
    if now != base {
        return Err(stale("The plan", base, now));
    }
    let plan = Plan { assignment, revision: base + 1, holder, does, areas: planned, reviewer };
    ctx.db
        .execute(
            "INSERT INTO rule_plan (ship, assignment, revision, content, saved_by, saved_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![ship, plan.assignment, plan.revision, serde_json::to_string(&plan).internal()?, caller_name(ctx.caller), ctx.now_unix()],
        )
        .internal()?;
    Ok(plan)
}

/// Checks a piece of work and gives its digests: all of it, and its items alone.
fn digests(work: &mut Work) -> Result<(String, String)> {
    text("work.on", &work.on)?;
    if work.parts.is_empty() {
        return Err(EngineError::bad_input("work.parts", "Name every item the work touched."));
    }
    if work.parts.len() > MAX_PARTS {
        return Err(EngineError::too_large(format!("Work may touch at most {MAX_PARTS} items.")));
    }
    for part in &work.parts {
        names(part).try_for_each(|n| name("work.parts.name", n))?;
        for hash in [&part.before, &part.after].into_iter().flatten() {
            sha("work.parts", hash)?;
        }
        if part.was.is_none() && part.before == part.after {
            return Err(EngineError::bad_input("work.parts", format!("{} is the same before and after.", part.name)));
        }
        if part.was.is_some() && (part.before.is_none() || part.after.is_none()) {
            return Err(EngineError::bad_input("work.parts", format!("{} moved, so it needs both before and after.", part.name)));
        }
    }
    work.parts.sort_by(|a, b| a.name.cmp(&b.name));
    if work.parts.windows(2).any(|pair| pair[0].name == pair[1].name) {
        return Err(EngineError::bad_input("work.parts", "Name each item once."));
    }
    Ok((digest(work)?, digest(&work.parts)?))
}

pub(crate) fn submit(ctx: &mut Ctx<'_>, input: SubmitWork) -> Result<Submitted> {
    let me = role(ctx.caller, &input.ship)?;
    let SubmitWork { ship, assignment, mut work } = input;
    let plan = plan_at(ctx.db, &ship, &assignment)?.ok_or_else(needs_plan)?;
    if me != Some(plan.holder.as_str()) {
        return Err(EngineError::refused("not_the_holder", format!("Only {} presents this assignment's work.", plan.holder)));
    }
    let (exact, touched) = digests(&mut work)?;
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

/// A question to answer about the work: a Ship rule, or whether it does only what its plan says.
struct Question {
    rule: String,
    revision: u32,
    statement: String,
    held_by: HeldBy,
    answerer: String,
    /// What the answer is to. Changing a rule's areas or standing changes neither its words nor its answers.
    asks: String,
    blocks: bool,
    uncertain: bool,
}

fn plan_question(plan: &Plan) -> Result<Question> {
    Ok(Question {
        rule: PLAN_RULE.to_owned(),
        revision: plan.revision,
        statement: format!("The work does only what its plan says: {}", plan.does),
        held_by: HeldBy::Reviewer { role: plan.reviewer.clone() },
        answerer: plan.reviewer.clone(),
        asks: digest(plan)?,
        blocks: true,
        uncertain: false,
    })
}

/// The rule as a question about one assignment. Where the rule names nobody, or the one doing this work, the plan's
/// reviewer answers, so the owner is never needed to check work.
fn question(rule: ShipRule, plan: &Plan, certain: bool) -> Result<Question> {
    let named = match &rule.held_by {
        HeldBy::Program { role, .. } | HeldBy::Reviewer { role } if *role != plan.holder => role,
        _ => &plan.reviewer,
    };
    Ok(Question {
        answerer: named.clone(),
        asks: digest(&(&rule.statement, &rule.words, &rule.held_by))?,
        blocks: rule.standing == Standing::Enforced,
        uncertain: !certain,
        rule: rule.rule,
        revision: rule.revision,
        statement: rule.statement,
        held_by: rule.held_by,
    })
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
    let plan = plan_at(db, &input.ship, &input.assignment)?.ok_or_else(needs_plan)?;
    let asked = if input.rule == PLAN_RULE {
        plan_question(&plan)?
    } else {
        let rule = rule_at(db, &input.ship, &input.rule)?
            .filter(|r| r.standing != Standing::Retired)
            .ok_or_else(|| EngineError::not_found(format!("No rule {} in this Ship.", input.rule)))?;
        question(rule, &plan, true)?
    };
    if asked.revision != input.revision {
        return Err(stale(&asked.rule, input.revision, asked.revision));
    }
    let work = presented(db, &input.ship, &input.assignment)?
        .filter(|w| w.exact == input.work)
        .ok_or_else(|| EngineError::refused("work_changed", "That is not the work last presented for this assignment."))?;
    if me == Some(plan.holder.as_str()) {
        return Err(EngineError::refused("own_work", "Whoever did the work does not answer for it."));
    }
    if me.is_some_and(|me| me != asked.answerer) {
        return Err(EngineError::refused("not_yours_to_answer", format!("{} is answered by {}.", asked.rule, asked.answerer)));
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
                Outcome::Holds => "holds",
                Outcome::Broken => "broken",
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

/// What the answers to a question about this work come to. A failed run stands against any later pass for the same
/// work, so running it until it passes gets nowhere. A judgement is its giver's to correct, so the last one counts and
/// every earlier one stays on record. An answer given for the same work under another assignment counts, unless this one's holder gave it.
fn settle(db: &Connection, ship: &str, plan: &Plan, asked: Question, work: Option<&Presented>) -> Result<RuleCheck> {
    let mut state: Option<(RuleState, String, String, i64)> = None;
    if let Some(work) = work {
        let sticks = matches!(asked.held_by, HeldBy::Program { .. });
        let holder = format!("agent:{}@{ship}", plan.holder);
        let mut rows = db
            .prepare_cached(
                "SELECT id, outcome, answered_by, answered_at FROM rule_answer
                 WHERE ship = ?1 AND rule = ?2 AND asks = ?3 AND basis = ?4 AND answered_by <> ?5 AND outcome <> 'not_run' ORDER BY seq",
            )
            .internal()?;
        let answers = rows
            .query_map(params![ship, asked.rule, asked.asks, basis(&asked.held_by, work), holder], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?))
            })
            .internal()?;
        for row in answers {
            let (id, outcome, by, at) = row.internal()?;
            let found = if outcome == "holds" { RuleState::Holds } else { RuleState::Broken };
            if !sticks || !matches!(state, Some((RuleState::Broken, ..))) {
                state = Some((found, id, by, at));
            }
        }
    }
    let (state, answer, answered_by, answered_at) = match state {
        Some((state, id, by, at)) => (state, Some(id), Some(by), Some(rfc3339(at))),
        None => {
            let before: bool = db
                .query_row(
                    "SELECT EXISTS (SELECT 1 FROM rule_answer WHERE ship = ?1 AND assignment = ?2 AND rule = ?3 AND outcome <> 'not_run')",
                    [ship, &plan.assignment, &asked.rule],
                    |r| r.get(0),
                )
                .internal()?;
            (if before { RuleState::Stale } else { RuleState::Unanswered }, None, None, None)
        }
    };
    Ok(RuleCheck {
        rule: asked.rule,
        revision: asked.revision,
        statement: asked.statement,
        held_by: asked.held_by,
        answerer: asked.answerer,
        state,
        blocks: asked.blocks,
        uncertain: asked.uncertain,
        answered_by,
        answered_at,
        answer,
    })
}

pub(crate) fn ready(ctx: &mut Ctx<'_>, input: AskReady) -> Result<Readiness> {
    role(ctx.caller, &input.ship)?;
    let AskReady { ship, assignment, work: offered } = input;
    let Some(plan) = plan_at(ctx.db, &ship, &assignment)? else {
        return Ok(Readiness { ready: false, needs: vec![needs_plan().message], plan_revision: None, work: None, rules: Vec::new() });
    };
    let work = presented(ctx.db, &ship, &assignment)?;
    let mut needs = Vec::new();
    match &work {
        None => needs.push(format!("{} has not presented any work.", plan.holder)),
        Some(work) => {
            for part in &work.work.parts {
                if let Some(outside) = names(part).find(|n| !plan.areas.iter().any(|area| covers(area, n))) {
                    needs.push(format!("{outside} is outside the plan. The owner can add it to the plan, or it comes out of the work."));
                }
            }
        }
    }
    if let Some(mut offered) = offered {
        let (exact, _) = digests(&mut offered)?;
        if work.as_ref().is_some_and(|w| w.exact != exact) {
            needs.push("The work changed after it was presented. Present it again.".to_owned());
        }
    }
    let parts = work.as_ref().map_or(&[][..], |w| &w.work.parts);
    let mut asked = vec![plan_question(&plan)?];
    for rule in in_force(ctx.db, &ship)? {
        if let Some(certain) = applies(&rule, &plan, parts) {
            asked.push(question(rule, &plan, certain)?);
        }
    }
    let rules = asked.into_iter().map(|q| settle(ctx.db, &ship, &plan, q, work.as_ref())).collect::<Result<Vec<_>>>()?;
    for check in rules.iter().filter(|c| c.blocks) {
        let who = match &check.held_by {
            HeldBy::Program { command, .. } => format!("{} runs {command}", check.answerer),
            HeldBy::Reviewer { .. } | HeldBy::Nothing => format!("{} answers it", check.answerer),
        };
        let why = match check.state {
            RuleState::Holds => continue,
            RuleState::Broken => "is broken".to_owned(),
            RuleState::Stale => format!("was answered for something that has since changed: {who}"),
            RuleState::Unanswered => format!("has no answer: {who}"),
        };
        needs.push(format!("{} {why}. {}", check.rule, check.statement));
    }
    Ok(Readiness { ready: needs.is_empty(), needs, plan_revision: Some(plan.revision), work: work.map(|w| w.exact), rules })
}

#[cfg(test)]
#[path = "rules/tests.rs"]
mod tests;
