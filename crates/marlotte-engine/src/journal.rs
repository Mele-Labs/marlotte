//! The Voyage journal (R1): `voyage.record`, `voyage.entries`, `voyage.list` and `voyage.brief`. Entries are
//! appended and never changed; a later entry revises an earlier one by naming it in `supersedes`.

use std::collections::{HashMap, HashSet};
use std::os::unix::fs::MetadataExt;
use std::path::{Component, Path, PathBuf};

use marlotte_engine_api::{
    AcceptanceBody, Body, Brief, BriefAssignment, BriefUnderway, BriefV3, PlanBody, PlanStep, StepStatus, UnderwayState,
    VoyageStatus, BriefCheck, BriefDecision, BriefHandback, BriefHandoff, BriefPlan,
    BriefReturn, BriefVoyage, DecisionStatus, Entry, EntryKind, EntryPage, EngineError, EvidenceRef, HandbackBody,
    Level, ListEntries, ListVoyages, Omitted, Recorded, Ref, RefKind, ReturnBody, Trust, WithoutReturn, VoyageList, VoyageRecordedData, VoyageSummary, BRIEF_MAX_BYTES,
    ENTRY_MAX_BYTES, HANDOFF_MAX_BYTES, VOYAGE_RECORDED,
};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::Deserialize;
use serde_json::Value;
use time::format_description::well_known::Rfc3339;
use time::OffsetDateTime;

use crate::clock::rfc3339;
use crate::engine::{decode_at, Ctx};
use crate::ids::ulid;
use crate::store::Internal;

/// `voyage.record`'s input without its body, read first so the body can be read by its kind.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Head {
    voyage: String,
    kind: EntryKind,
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

fn body(kind: EntryKind, value: Value) -> Result<Body, EngineError> {
    let at = "body";
    Ok(match kind {
        EntryKind::Voyage => Body::Voyage(decode_at(at, value)?),
        EntryKind::Plan => Body::Plan(decode_at(at, value)?),
        EntryKind::Assignment => Body::Assignment(decode_at(at, value)?),
        EntryKind::Decision => Body::Decision(decode_at(at, value)?),
        EntryKind::Handback => Body::Handback(decode_at(at, value)?),
        EntryKind::Verification => Body::Verification(decode_at(at, value)?),
        EntryKind::Acceptance => Body::Acceptance(decode_at(at, value)?),
        EntryKind::Handoff => Body::Handoff(decode_at(at, value)?),
        EntryKind::Return => Body::Return(decode_at(at, value)?),
    })
}

/// The longest idempotency key `voyage.record` keeps. The journal holds each key for the Voyage's life.
const KEY_MAX: usize = 128;

/// `voyage.record` version 1: every kind but `return`, which came with version 2.
pub(crate) fn record_v1(ctx: &mut Ctx<'_>, input: Value) -> Result<Recorded, EngineError> {
    record_at(ctx, input, 1)
}

/// `voyage.record` version 2.
pub(crate) fn record(ctx: &mut Ctx<'_>, input: Value) -> Result<Recorded, EngineError> {
    record_at(ctx, input, 2)
}

// A Voyage key identifies its writer even after the dispatch cache expires.
// Use internal kinds no wire caller can assert. Keep the display id and key
// verbatim. Narratives intentionally have a different, role-wide key.
fn writer_kind(caller: &marlotte_engine_api::Caller) -> String {
    #[cfg(crew_messaging)]
    {
        if let Some(binding) = &caller.binding {
            return format!("binding/{binding}");
        }
        if caller.kind.as_str() == "person" && caller.id == "owner" {
            return if caller.authenticated { "authenticated_owner" } else { "asserted_owner" }.to_owned();
        }
    }
    caller.kind.as_str().to_owned()
}

fn record_at(ctx: &mut Ctx<'_>, mut input: Value, v: u32) -> Result<Recorded, EngineError> {
    let Some((key, call)) = ctx.key else {
        return Err(EngineError::bad_input(
            "idempotency_key",
            "voyage.record needs an idempotency key, so a retry never records an entry twice.",
        ));
    };
    if key.is_empty() || key.len() > KEY_MAX || !key.bytes().all(|b| b.is_ascii_graphic()) {
        return Err(EngineError::bad_input(
            "idempotency_key",
            format!("The idempotency key must be 1 to {KEY_MAX} printable ASCII characters, with no spaces."),
        ));
    }
    let caller = ctx.caller;
    let writer = writer_kind(caller);
    let first: Option<(String, i64, String)> = ctx
        .db
        .query_row(
            "SELECT id, seq, call FROM voyage_entries WHERE caller_kind = ?1 AND caller_id = ?2 AND key = ?3",
            params![writer, caller.id, key],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .internal()?;
    if let Some((id, seq, first)) = first {
        if first != call {
            return Err(EngineError::refused(
                "idempotency_key_reused",
                format!("The idempotency key {key} was already used for another entry, {id}."),
            ));
        }
        // The entry outlives a rollback to a schema without assignments' Ships. This is the call it was checked and
        // recorded for, so its Ship is put back rather than asked for again.
        #[cfg(crew_messaging)]
        let ship_restored = match input.get("ship").and_then(Value::as_str) {
            Some(ship) => {
                // An answer kept before this call began is of a store without the Ship.
                crate::store::forget(ctx.db, caller, key)?;
                let lost = lost_its_ship(ctx.db, &id)?;
                if lost {
                    ctx.db.execute("INSERT INTO assignment_ship (assignment, ship) VALUES (?1, ?2)", [&id, ship]).internal()?;
                }
                lost.then(|| ship.to_owned())
            }
            None => None,
        };
        return Ok(Recorded {
            id,
            seq: seq as u64,
            #[cfg(crew_messaging)]
            ship_restored,
        });
    }

    // Pre-split entries prove only the display label. Never infer that today's
    // holder wrote one, or make a duplicate on an ambiguous retry.
    if writer != caller.kind.as_str() {
        let ambiguous: bool = ctx.db.query_row(
            "SELECT EXISTS(SELECT 1 FROM voyage_entries WHERE caller_kind = ?1 AND caller_id = ?2 AND key = ?3)",
            params![caller.kind.as_str(), caller.id, key],
            |row| row.get(0),
        ).internal()?;
        if ambiguous {
            return Err(EngineError::refused(
                "writer_unverified",
                "An older entry has this key but its writer cannot be verified. Review the Voyage history before recording more work.",
            ));
        }
    }

    let size = serde_json::to_vec(&input).internal()?.len();
    if size > ENTRY_MAX_BYTES {
        return Err(EngineError::too_large(format!(
            "An entry may be at most {ENTRY_MAX_BYTES} bytes; this one is {size}. Refer to longer evidence with refs."
        )));
    }
    let raw = input.as_object_mut().and_then(|object| object.remove("body"));
    let head: Head = decode_at("", input)?;
    if v < 2 && head.kind == EntryKind::Return {
        return Err(EngineError::bad_input("kind", "voyage.record version 1 has no kind return. Use version 2."));
    }
    let body = body(head.kind, raw.ok_or_else(|| EngineError::bad_input("body", "The input needs body."))?)?;
    if head.level == Level::Supervised {
        return Err(EngineError::refused(
            "supervised_is_engine_only",
            "Only the Engine records supervised entries. Record this one as recorded or external.",
        ));
    }
    slug(&head.voyage)?;
    if let Body::Handoff(handoff) = &body {
        let size = serde_json::to_vec(handoff).internal()?.len();
        if size > HANDOFF_MAX_BYTES {
            return Err(EngineError::too_large(format!(
                "A handoff may be at most {HANDOFF_MAX_BYTES} bytes; this one is {size}."
            )));
        }
    }
    check_refs(&head.refs, &Stores::from_env())?;
    if matches!(body, Body::Verification(_)) && !head.refs.iter().any(|r| r.sha256.is_some()) {
        return Err(EngineError::bad_input(
            "refs",
            "A verification entry needs a ref to the run's log with its sha256, so a reader can check the log is the one recorded.",
        ));
    }
    let occurred_at = match &head.occurred_at {
        None => ctx.now_unix(),
        Some(at) => OffsetDateTime::parse(at, &Rfc3339)
            .map_err(|_| EngineError::bad_input("occurred_at", "occurred_at must be an RFC 3339 time, such as 2026-12-16T09:00:00Z."))?
            .unix_timestamp(),
    };

    let db = ctx.db;
    let voyage = &head.voyage;
    let scope = scope_of(db, voyage)?;
    match (&body, &scope) {
        (Body::Voyage(v), None) => {
            check_scope(v.scope.as_deref().unwrap_or("ship"))?;
            if v.title.trim().is_empty() {
                return Err(EngineError::bad_input("body.title", "A Voyage needs a title."));
            }
        }
        (Body::Voyage(v), Some(scope)) => {
            if v.scope.as_deref().is_some_and(|s| s != scope) {
                return Err(EngineError::bad_input(
                    "body.scope",
                    format!("The Voyage {voyage} is in {scope}; its first entry fixed that."),
                ));
            }
        }
        (_, None) => {
            return Err(EngineError::not_found(format!(
                "No Voyage named {voyage}. Record a voyage entry first."
            )))
        }
        _ => {}
    }
    if let Some(earlier) = &head.supersedes {
        let kind: Option<(String, String)> = db
            .query_row(
                "SELECT voyage, kind FROM voyage_entries WHERE id = ?1",
                [earlier],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .internal()?;
        if kind.as_ref().map(|(v, k)| (v.as_str(), k.as_str())) != Some((voyage, head.kind.as_str())) {
            return Err(EngineError::bad_input(
                "supersedes",
                format!("supersedes must name an earlier {} entry of {voyage}.", head.kind.as_str()),
            ));
        }
        // One successor per entry, so a reader never has to pick between two. This runs in the call's
        // BEGIN IMMEDIATE transaction, so of two writers racing, the second sees the first's entry.
        let successor: Option<String> = db
            .query_row(
                "SELECT id FROM voyage_entries WHERE voyage = ?1 AND supersedes = ?2 ORDER BY seq LIMIT 1",
                params![voyage, earlier],
                |row| row.get(0),
            )
            .optional()
            .internal()?;
        if let Some(successor) = successor {
            return Err(EngineError::refused(
                "already_superseded",
                format!("{earlier} is already superseded by {successor}. Supersede {successor} instead."),
            )
            .with("successor", successor));
        }
    }
    let assignment = match &body {
        Body::Handback(b) => Some(&b.assignment),
        Body::Verification(b) => Some(&b.assignment),
        Body::Acceptance(b) => b.assignment.as_ref(),
        Body::Return(b) => Some(&b.assignment),
        _ => None,
    };
    if let Some(assignment) = assignment {
        let found: Option<i64> = db
            .query_row(
                "SELECT 1 FROM voyage_entries WHERE id = ?1 AND voyage = ?2 AND kind = 'assignment'",
                params![assignment, voyage],
                |row| row.get(0),
            )
            .optional()
            .internal()?;
        if found.is_none() {
            return Err(EngineError::bad_input(
                "body.assignment",
                format!("body.assignment must name an assignment entry of {voyage}."),
            ));
        }
    }
    #[cfg(crew_messaging)]
    let ship = ship_of(db, caller, &head)?;
    if let Body::Return(r) = &body {
        if let Some(earlier) = &head.supersedes {
            same_return(db, earlier, r)?;
        }
        check_return(db, voyage, r)?;
    }

    let id = format!("ve_{}", ulid(ctx.now));
    let (_, content) = split(&body)?;
    db.execute(
        "INSERT INTO voyage_entries
             (id, voyage, kind, level, trust, caller_kind, caller_id, occurred_at, recorded_at, supersedes,
              refs, body, key, call)
         VALUES (?1, ?2, ?3, ?4, 'asserted', ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        params![
            id,
            voyage,
            head.kind.as_str(),
            level_str(head.level),
            writer,
            caller.id,
            occurred_at,
            ctx.now_unix(),
            head.supersedes,
            serde_json::to_string(&head.refs).internal()?,
            content,
            key,
            call,
        ],
    )
    .internal()?;
    let seq = db.last_insert_rowid() as u64;
    #[cfg(crew_messaging)]
    if let Some(ship) = &ship {
        db.execute("INSERT INTO assignment_ship (assignment, ship) VALUES (?1, ?2)", params![id, ship]).internal()?;
    }
    let data = VoyageRecordedData {
        entry: id.clone(),
        seq,
        voyage: voyage.clone(),
        kind: head.kind,
        level: head.level,
        caller: caller_label(caller.kind.as_str(), &caller.id),
    };
    let about = Ref {
        kind: "voyage".to_owned(),
        id: voyage.clone(),
        title: None,
    };
    // `kind` is a closed list, so the event for the kind version 2 added is version 2 of `voyage.recorded`.
    let v = if head.kind == EntryKind::Return { 2 } else { 1 };
    ctx.emit_about(VOYAGE_RECORDED, v, Some(&about), &data)?;
    Ok(Recorded {
        id,
        seq,
        #[cfg(crew_messaging)]
        ship_restored: None,
    })
}

/// Whether this assignment has no Ship and nothing replaced it. A replacement may be in another Ship, and putting the
/// first one's back would leave the line in two.
#[cfg(crew_messaging)]
fn lost_its_ship(db: &Connection, assignment: &str) -> Result<bool, EngineError> {
    db.query_row(
        "SELECT NOT EXISTS (SELECT 1 FROM assignment_ship WHERE assignment = ?1)
            AND NOT EXISTS (SELECT 1 FROM voyage_entries WHERE supersedes = ?1)",
        [assignment],
        |r| r.get(0),
    )
    .internal()
}

/// Whether a kept answer is to an assignment whose named Ship a repeat puts back. An Engine at schema 9 keeps such an
/// answer when the call is repeated there.
#[cfg(crew_messaging)]
pub(crate) fn answer_lost_its_ship(db: &Connection, op: &str, input: &Value, reply: &marlotte_engine_api::Reply) -> Result<bool, EngineError> {
    if op != "voyage.record" || !input.get("ship").is_some_and(Value::is_string) {
        return Ok(false);
    }
    match reply.result.as_ref().and_then(|r| r["id"].as_str()) {
        Some(id) => lost_its_ship(db, id),
        None => Ok(false),
    }
}

/// The Ship an assignment belongs to, if anything says. A bound role assigns only in its own, and a replacement stays
/// in the first one's, so no assignment leaves its Ship's rules by naming another.
#[cfg(crew_messaging)]
fn ship_of(db: &Connection, caller: &marlotte_engine_api::Caller, head: &Head) -> Result<Option<String>, EngineError> {
    let mut ship = head.ship.clone();
    if head.kind != EntryKind::Assignment {
        return match ship {
            Some(_) => Err(EngineError::bad_input("ship", "Only an assignment names a Ship.")),
            None => Ok(None),
        };
    }
    let before: Option<String> = db
        .query_row("SELECT ship FROM assignment_ship WHERE assignment = ?1", [&head.supersedes], |r| r.get(0))
        .optional()
        .internal()?;
    let own = caller.binding.as_ref().and_then(|_| caller.id.split_once('@')).map(|(_, ship)| ship.to_owned());
    for known in [before, own].into_iter().flatten() {
        if *ship.get_or_insert_with(|| known.clone()) != known {
            return Err(EngineError::refused("other_ship", format!("This assignment belongs to the Ship {known}.")).with("ship", known));
        }
    }
    if let Some(ship) = &ship {
        crate::registry::slug("ship", ship)?;
    }
    Ok(ship)
}

/// A return that supersedes another changes only its reason: one that names another handback is another return.
fn same_return(db: &Connection, earlier: &str, r: &ReturnBody) -> Result<(), EngineError> {
    let body: String = db
        .query_row("SELECT body FROM voyage_entries WHERE id = ?1", [earlier], |row| row.get(0))
        .internal()?;
    let before: ReturnBody = serde_json::from_str(&body).internal()?;
    for (field, was, is) in [
        ("body.assignment", &before.assignment, &r.assignment),
        ("body.handback", &before.handback, &r.handback),
    ] {
        if was != is {
            return Err(EngineError::bad_input(
                field,
                format!("A return that supersedes {earlier} must name the same {}: {was}.", &field[5..]),
            ));
        }
    }
    Ok(())
}

/// A return names a handback of its assignment that nothing superseded, and an assignment with no live acceptance.
fn check_return(db: &Connection, voyage: &str, r: &ReturnBody) -> Result<(), EngineError> {
    let live = |kind: &str| -> Result<Vec<(String, String)>, EngineError> {
        db.prepare_cached(
            "SELECT id, body FROM voyage_entries AS e WHERE voyage = ?1 AND kind = ?2
               AND NOT EXISTS (SELECT 1 FROM voyage_entries AS s WHERE s.voyage = ?1 AND s.supersedes = e.id)",
        )
        .internal()?
        .query_map(params![voyage, kind], |row| Ok((row.get(0)?, row.get(1)?)))
        .internal()?
        .collect::<Result<_, _>>()
        .internal()
    };
    let handback = live("handback")?.into_iter().find(|(id, _)| *id == r.handback);
    let of_assignment = match handback {
        Some((_, body)) => serde_json::from_str::<HandbackBody>(&body).internal()?.assignment == r.assignment,
        None => false,
    };
    if !of_assignment {
        return Err(EngineError::bad_input(
            "body.handback",
            format!("body.handback must name a handback of {} that nothing superseded.", r.assignment),
        ));
    }
    for (id, body) in live("acceptance")? {
        if serde_json::from_str::<AcceptanceBody>(&body).internal()?.assignment.as_deref() == Some(&r.assignment) {
            return Err(EngineError::refused(
                "already_accepted",
                format!("{} is already accepted by {id}, so it cannot be returned.", r.assignment),
            )
            .with("acceptance", id));
        }
    }
    Ok(())
}

/// `voyage.entries` version 1: every entry but a `return`, a kind version 1 does not know.
pub(crate) fn entries_v1(
    ctx: &mut Ctx<'_>,
    WithoutReturn(input): WithoutReturn<ListEntries>,
) -> Result<WithoutReturn<EntryPage>, EngineError> {
    if input.kind == Some(EntryKind::Return) {
        return Err(EngineError::bad_input("kind", "voyage.entries version 1 has no kind return. Use version 2."));
    }
    entries_at(ctx, input, false).map(WithoutReturn)
}

/// `voyage.entries` version 2.
pub(crate) fn entries(ctx: &mut Ctx<'_>, input: ListEntries) -> Result<EntryPage, EngineError> {
    entries_at(ctx, input, true)
}

fn entries_at(ctx: &mut Ctx<'_>, input: ListEntries, returns: bool) -> Result<EntryPage, EngineError> {
    let limit = match input.limit.unwrap_or(ListEntries::DEFAULT_LIMIT) {
        limit @ 1..=ListEntries::MAX_LIMIT => limit,
        _ => {
            return Err(EngineError::bad_input(
                "limit",
                format!("limit must be from 1 to {}.", ListEntries::MAX_LIMIT),
            ))
        }
    };
    exists(ctx.db, &input.voyage)?;
    let mut stmt = ctx
        .db
        .prepare_cached(&format!(
            "SELECT {COLUMNS} FROM voyage_entries
             WHERE voyage = ?1 AND seq > ?2 AND (?3 IS NULL OR kind = ?3)
               AND (?4 IS NULL OR (key = ?4 AND caller_kind = ?6 AND caller_id = ?7))
               AND (?8 OR kind != 'return')
             ORDER BY seq LIMIT ?5"
        ))
        .internal()?;
    let mut entries = stmt
        .query_map(
            params![
                input.voyage,
                input.after.unwrap_or(0) as i64,
                input.kind.map(EntryKind::as_str),
                input.key,
                limit + 1,
                writer_kind(ctx.caller),
                ctx.caller.id,
                returns,
            ],
            read_row,
        )
        .internal()?
        .collect::<Result<Vec<_>, _>>()
        .internal()?
        .into_iter()
        .collect::<Result<Vec<_>, _>>()?;
    let next_after = (entries.len() > limit as usize).then(|| {
        entries.truncate(limit as usize);
        entries.last().map_or(0, |entry| entry.seq)
    });
    Ok(EntryPage { entries, next_after })
}

pub(crate) fn list(ctx: &mut Ctx<'_>, input: ListVoyages) -> Result<VoyageList, EngineError> {
    let slugs: Vec<String> = ctx
        .db
        .prepare_cached("SELECT voyage FROM voyage_entries GROUP BY voyage ORDER BY max(seq) DESC")
        .internal()?
        .query_map([], |row| row.get(0))
        .internal()?
        .collect::<Result<_, _>>()
        .internal()?;
    let mut voyages = Vec::new();
    for slug in slugs {
        let summary = summary(ctx.db, &slug)?;
        if input.scope.as_ref().is_none_or(|scope| *scope == summary.scope) {
            voyages.push(summary);
        }
    }
    Ok(VoyageList { voyages })
}

/// Text in a brief is cut to these many characters.
const TITLE: usize = 120;
const TEXT: usize = 280;
const LABEL: usize = 80;
/// How many of each a brief starts with, before the cap cuts more.
const ASSIGNMENTS: usize = 8;
const DECISIONS: usize = 8;
const HANDBACKS: usize = 5;
const CHECKS: usize = 3;

/// `voyage.brief` version 1: `last_kind` is never `return`, a kind version 1 does not know.
pub(crate) fn brief_v1(ctx: &mut Ctx<'_>, input: BriefVoyage) -> Result<WithoutReturn<Brief>, EngineError> {
    fold(ctx, input, false, false).map(|(brief, _)| WithoutReturn(brief))
}

/// `voyage.brief` version 2.
pub(crate) fn brief(ctx: &mut Ctx<'_>, input: BriefVoyage) -> Result<Brief, EngineError> {
    fold(ctx, input, true, false).map(|(brief, _)| brief)
}

/// `voyage.brief` version 3: version 2 with what is underway.
pub(crate) fn brief_v3(ctx: &mut Ctx<'_>, input: BriefVoyage) -> Result<BriefV3, EngineError> {
    fold(ctx, input, true, true).map(|(brief, underway)| BriefV3 { brief, underway })
}

fn fold(
    ctx: &mut Ctx<'_>,
    input: BriefVoyage,
    returns: bool,
    with_underway: bool,
) -> Result<(Brief, Vec<BriefUnderway>), EngineError> {
    let voyage = summary(ctx.db, &input.voyage)?;
    let all = all_entries(ctx.db, &input.voyage)?;
    let superseded: HashSet<&str> = all.iter().filter_map(|e| e.supersedes.as_deref()).collect();
    let live: Vec<&Entry> = all.iter().filter(|e| !superseded.contains(e.id.as_str())).collect();
    let mut omitted = Omitted::default();

    let plan = live
        .iter()
        .filter_map(|e| match &e.body {
            Body::Plan(plan) => Some((plan.revision, e.seq, e, plan)),
            _ => None,
        })
        .max_by_key(|(revision, seq, _, _)| (*revision, *seq))
        .map(|(_, _, e, plan)| BriefPlan {
            entry: e.id.clone(),
            revision: plan.revision,
            steps: plan
                .steps
                .iter()
                .cloned()
                .map(|mut step| {
                    step.title = cut(&step.title, TITLE);
                    step.outcome = step.outcome.map(|o| cut(&o, TEXT));
                    step.role = step.role.map(|r| cut(&r, LABEL));
                    step
                })
                .collect(),
        });

    // Newest first throughout.
    let about = |assignment| about(&live, assignment);
    let open: Vec<&&Entry> = live
        .iter()
        .rev()
        .filter(|e| matches!(e.body, Body::Assignment(_)))
        .filter(|e| !about(&e.id).any(|a| matches!(a.body, Body::Acceptance(_))))
        .collect();
    omitted.assignments += open.len().saturating_sub(ASSIGNMENTS) as u32;
    let assignments = open
        .into_iter()
        .take(ASSIGNMENTS)
        .filter_map(|e| {
            let Body::Assignment(a) = &e.body else { return None };
            let last = about(&e.id)
                .find(|a| returns || !matches!(a.body, Body::Return(_)))
                .copied()
                .unwrap_or(e);
            let mut holder = a.holder.clone();
            holder.role = cut(&holder.role, LABEL);
            holder.alias = holder.alias.map(|s| cut(&s, LABEL));
            holder.provider = holder.provider.map(|s| cut(&s, LABEL));
            holder.harness = holder.harness.map(|s| cut(&s, LABEL));
            Some(BriefAssignment {
                entry: e.id.clone(),
                step: cut(&a.step, LABEL),
                holder,
                branch: a.branch.as_ref().map(|s| cut(s, TITLE)),
                baseline: a.baseline.as_ref().map(|s| cut(s, LABEL)),
                level: e.level,
                last_kind: last.body.kind(),
                last_recorded_at: last.recorded_at.clone(),
            })
        })
        .collect();

    let requested: Vec<&&Entry> = live
        .iter()
        .rev()
        .filter(|e| matches!(&e.body, Body::Decision(d) if d.status == DecisionStatus::Requested))
        .collect();
    omitted.decisions += requested.len().saturating_sub(DECISIONS) as u32;
    let decisions = requested
        .into_iter()
        .take(DECISIONS)
        .filter_map(|e| {
            let Body::Decision(d) = &e.body else { return None };
            Some(BriefDecision {
                entry: e.id.clone(),
                question: cut(&d.question, TEXT),
                recommendation: d.recommendation.as_ref().map(|s| cut(s, TEXT)),
                waiting_on: d.waiting_on.as_ref().map(|s| cut(s, LABEL)),
            })
        })
        .collect();

    let returned: Vec<&&Entry> = live.iter().rev().filter(|e| matches!(e.body, Body::Handback(_))).collect();
    omitted.handbacks += returned.len().saturating_sub(HANDBACKS) as u32;
    let handbacks = returned
        .into_iter()
        .take(HANDBACKS)
        .filter_map(|e| {
            let Body::Handback(h) = &e.body else { return None };
            let checks = about(&h.assignment)
                .filter_map(|v| match &v.body {
                    Body::Verification(check) => Some(BriefCheck {
                        entry: v.id.clone(),
                        run_by: cut(&check.run_by, LABEL),
                        exit_code: check.exit_code,
                        independent: check.independent,
                    }),
                    _ => None,
                })
                .take(CHECKS)
                .collect();
            let returned = about(&h.assignment).find_map(|r| match &r.body {
                Body::Return(back) if back.handback == e.id => Some(BriefReturn {
                    entry: r.id.clone(),
                    reason: cut(&back.reason, TEXT),
                }),
                _ => None,
            });
            Some(BriefHandback {
                entry: e.id.clone(),
                assignment: h.assignment.clone(),
                outcome: cut(&h.outcome, TEXT),
                refs: e.refs.iter().take(4).cloned().map(|mut r| {
                    r.id = cut(&r.id, TITLE);
                    r
                }).collect(),
                checks,
                returned,
            })
        })
        .collect();

    let handoff = live.iter().rev().find_map(|e| match &e.body {
        Body::Handoff(h) => Some(BriefHandoff {
            entry: e.id.clone(),
            caller: cut(&e.caller, LABEL),
            recorded_at: e.recorded_at.clone(),
            body: h.clone(),
        }),
        _ => None,
    });

    let active = matches!(voyage.status, VoyageStatus::Open | VoyageStatus::Held);
    let underway: Vec<BriefUnderway> = if with_underway && active {
        let open: Vec<&Entry> = live
            .iter()
            .rev()
            .filter(|e| matches!(e.body, Body::Assignment(_)))
            .filter(|e| !about(&e.id).any(|a| matches!(a.body, Body::Acceptance(_))))
            .take(ASSIGNMENTS)
            .copied()
            .collect();
        open.into_iter().filter_map(|e| underway_row(&live, e, &voyage)).collect()
    } else {
        Vec::new()
    };
    let mut brief = Brief {
        voyage: VoyageSummary {
            title: cut(&voyage.title, TITLE),
            goal: voyage.goal.as_ref().map(|g| cut(g, TEXT)),
            ..voyage
        },
        plan,
        assignments,
        decisions,
        handbacks,
        handoff,
        omitted,
    };
    // The rows ride along outside the brief's own sections, so the brief fits in what they leave. Only the rows
    // whose assignment is still in the brief are reserved for: a trimmed assignment gives its row's room back.
    let mut underway = underway;
    // Version 3 always has the field, so its key and comma are reserved too; versions 1 and 2 reserve nothing.
    fit(&mut brief, |brief| {
        if !with_underway {
            return Ok(0);
        }
        let kept: HashSet<&str> = brief.assignments.iter().map(|a| a.entry.as_str()).collect();
        let rows = bytes_of(&underway.iter().filter(|row| kept.contains(row.assignment.as_str())).collect::<Vec<_>>())?;
        Ok(r#","underway":"#.len() + rows)
    })?;
    let kept: HashSet<&str> = brief.assignments.iter().map(|a| a.entry.as_str()).collect();
    underway.retain(|row| kept.contains(row.assignment.as_str()));
    Ok((brief, underway))
}

fn bytes_of(value: &impl serde::Serialize) -> Result<usize, EngineError> {
    Ok(serde_json::to_vec(value).internal()?.len())
}

/// The plan current at each point: the highest live revision among plans recorded so far.
fn plan_at<'a>(live: &[&'a Entry], through: u64) -> Option<&'a PlanBody> {
    live.iter()
        .filter(|e| e.seq <= through)
        .filter_map(|e| match &e.body {
            Body::Plan(plan) => Some((plan.revision, e.seq, plan)),
            _ => None,
        })
        .max_by_key(|(revision, seq, _)| (*revision, *seq))
        .map(|(_, _, plan)| plan)
}

/// When `holds` last became true, over the points a plan or an acceptance was recorded: the entry that started the
/// unbroken run it is in now. `None` when it does not hold now.
fn run_start<'a>(live: &[&'a Entry], holds: impl Fn(u64) -> bool) -> Option<&'a Entry> {
    let mut since = None;
    for e in live.iter().filter(|e| matches!(e.body, Body::Plan(_) | Body::Acceptance(_))) {
        match (holds(e.seq), &since) {
            (true, None) => since = Some(*e),
            (false, _) => since = None,
            (true, Some(_)) => {}
        }
    }
    since
}

/// Where one open assignment stands, by the first rule that matches: failed or held, finished, blocked, running.
fn underway_row(live: &[&Entry], e: &Entry, voyage: &VoyageSummary) -> Option<BriefUnderway> {
    let Body::Assignment(a) = &e.body else { return None };
    let through = live.last().map_or(0, |last| last.seq);
    let step_in = |plan: Option<&PlanBody>| plan.and_then(|p| p.steps.iter().find(|s| s.id == a.step)).cloned();
    let step = step_in(plan_at(live, through));
    let about: Vec<&&Entry> = about(live, &e.id).collect();
    let returned = |handback: &str| {
        about.iter().any(|r| matches!(&r.body, Body::Return(back) if back.handback == handback))
    };
    // Each step's first acceptance, read once: a step counts as accepted from that seq on.
    let steps: HashMap<&str, &str> = live
        .iter()
        .filter_map(|y| match &y.body {
            Body::Assignment(b) => Some((y.id.as_str(), b.step.as_str())),
            _ => None,
        })
        .collect();
    let mut accepted: HashMap<&str, u64> = HashMap::new();
    for x in live {
        if let Body::Acceptance(acc) = &x.body {
            if let Some(step) = acc.assignment.as_deref().and_then(|id| steps.get(id)) {
                accepted.entry(step).or_insert(x.seq);
            }
        }
    }
    // The steps that are done and accepted as of `at`.
    let met = |need: &str, at: u64| {
        let done = step_in_id(plan_at(live, at), need).is_some_and(|s| s.status == StepStatus::Done);
        done && accepted.get(need).is_some_and(|seq| *seq <= at)
    };
    // A state's since is when its current run began, but never before this assignment: a step held, failed or
    // blocked before it was assigned has been so for this assignment only since it was made.
    let since_run = |start: Option<&Entry>| match start {
        Some(start) if start.seq > e.seq => start.recorded_at.clone(),
        _ => e.recorded_at.clone(),
    };

    let (state, since, waiting_on) = if let Some(s) = step.as_ref().filter(|s| matches!(s.status, StepStatus::Failed | StepStatus::Held)) {
        let status = s.status;
        let since = since_run(run_start(live, |at| step_in(plan_at(live, at)).is_some_and(|s| s.status == status)));
        (if status == StepStatus::Failed { UnderwayState::Failed } else { UnderwayState::Held }, since, Vec::new())
    } else if let Some(handback) = about.iter().find(|h| matches!(&h.body, Body::Handback(_)) && !returned(&h.id)) {
        (UnderwayState::Finished, handback.recorded_at.clone(), Vec::new())
    } else if let Some(unmet) = step
        .as_ref()
        .map(|s| s.needs.iter().filter(|n| !met(n, through)).cloned().collect::<Vec<_>>())
        .filter(|unmet| !unmet.is_empty())
    {
        let blocked = |at: u64| step_in(plan_at(live, at)).is_some_and(|s| s.needs.iter().any(|n| !met(n, at)));
        let since = since_run(run_start(live, blocked));
        (UnderwayState::Blocked, since, unmet)
    } else {
        let latest = about.iter().find(|r| matches!(r.body, Body::Return(_))).map_or(e, |r| **r);
        (UnderwayState::Running, latest.recorded_at.clone(), Vec::new())
    };
    Some(BriefUnderway {
        assignment: e.id.clone(),
        voyage: voyage.voyage.clone(),
        voyage_title: cut(&voyage.title, TITLE),
        step: cut(&a.step, LABEL),
        step_title: step.map(|s| cut(&s.title, TITLE)),
        role: cut(&a.holder.role, LABEL),
        state,
        since,
        waiting_on: waiting_on.iter().map(|n| cut(n, LABEL)).collect(),
    })
}

fn step_in_id<'a>(plan: Option<&'a PlanBody>, id: &str) -> Option<&'a PlanStep> {
    plan.and_then(|p| p.steps.iter().find(|s| s.id == id))
}

/// The entries about an assignment, newest first.
fn about<'a>(live: &'a [&'a Entry], assignment: &'a str) -> impl Iterator<Item = &'a &'a Entry> {
    live.iter().rev().filter(move |e| match &e.body {
        Body::Handback(b) => b.assignment == assignment,
        Body::Verification(b) => b.assignment == assignment,
        Body::Acceptance(b) => b.assignment.as_deref() == Some(assignment),
        Body::Return(b) => b.assignment == assignment,
        _ => false,
    })
}

/// Leaves items out of the brief until it is at most [`BRIEF_MAX_BYTES`]. Each time, it takes one item from the
/// section furthest over its share of the budget (the proportions of the R1 brief), and counts it: the last plan
/// step, or the oldest assignment, decision or handback.
fn fit(brief: &mut Brief, reserved: impl Fn(&Brief) -> Result<usize, EngineError>) -> Result<(), EngineError> {
    fn bytes(value: &impl serde::Serialize) -> Result<f64, EngineError> {
        Ok(serde_json::to_vec(value).internal()?.len() as f64)
    }
    while bytes(&*brief)? + reserved(brief)? as f64 > BRIEF_MAX_BYTES as f64 {
        let steps = brief.plan.as_ref().map_or(0, |p| p.steps.len());
        let over = [
            (steps, bytes(&brief.plan)? / 400.0),
            (brief.assignments.len(), bytes(&brief.assignments)? / 300.0),
            (brief.decisions.len(), bytes(&brief.decisions)? / 250.0),
            (brief.handbacks.len(), bytes(&brief.handbacks)? / 450.0),
        ];
        let section = over
            .iter()
            .enumerate()
            .filter(|(_, (items, _))| *items > 0)
            .max_by(|(_, (_, a)), (_, (_, b))| a.total_cmp(b))
            .map(|(section, _)| section);
        match section {
            Some(0) => {
                brief.plan.as_mut().map(|p| p.steps.pop());
                brief.omitted.steps += 1;
            }
            Some(1) => {
                brief.assignments.pop();
                brief.omitted.assignments += 1;
            }
            Some(2) => {
                brief.decisions.pop();
                brief.omitted.decisions += 1;
            }
            Some(_) => {
                brief.handbacks.pop();
                brief.omitted.handbacks += 1;
            }
            // Only the header and the handoff are left, which the per-field cuts keep well under the cap.
            None => return Err(EngineError::internal("The Engine could not fit the brief within its cap.")),
        }
    }
    Ok(())
}

/// At most `n` characters, ending in `…` when cut.
fn cut(text: &str, n: usize) -> String {
    match text.char_indices().nth(n) {
        None => text.to_owned(),
        Some(_) => {
            let mut short: String = text.chars().take(n - 1).collect();
            short.push('…');
            short
        }
    }
}

fn summary(db: &Connection, slug: &str) -> Result<VoyageSummary, EngineError> {
    let (count, through, last, external, recorded): (i64, i64, i64, bool, bool) = db
        .query_row(
            "SELECT count(*), coalesce(max(seq), 0), coalesce(max(recorded_at), 0),
                    coalesce(max(level = 'external'), 0), coalesce(max(level = 'recorded'), 0)
             FROM voyage_entries WHERE voyage = ?1",
            [slug],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
        )
        .internal()?;
    if count == 0 {
        return Err(EngineError::not_found(format!("No Voyage named {slug}.")));
    }
    let latest: String = db
        .query_row(
            "SELECT body FROM voyage_entries WHERE voyage = ?1 AND kind = 'voyage' ORDER BY seq DESC LIMIT 1",
            [slug],
            |row| row.get(0),
        )
        .internal()?;
    let latest: marlotte_engine_api::VoyageBody = serde_json::from_str(&latest).internal()?;
    let scope = scope_of(db, slug)?.unwrap_or_else(|| "ship".to_owned());
    let (started, waiting) = progress(db, slug)?;
    Ok(VoyageSummary {
        voyage: slug.to_owned(),
        scope,
        title: latest.title,
        goal: latest.goal,
        status: latest.status,
        level: match (external, recorded) {
            (true, _) => Level::External,
            (false, true) => Level::Recorded,
            (false, false) => Level::Supervised,
        },
        entries: count as u64,
        through: through as u64,
        last_recorded_at: rfc3339(last),
        started: Some(started),
        waiting: Some(waiting),
    })
}

/// Whether any assignment has been recorded, and how many live decisions are requested of the owner.
fn progress(db: &Connection, slug: &str) -> Result<(bool, u32), EngineError> {
    let all = all_entries(db, slug)?;
    let superseded: HashSet<&str> = all.iter().filter_map(|e| e.supersedes.as_deref()).collect();
    let started = all.iter().any(|e| matches!(e.body, Body::Assignment(_)));
    let waiting = all
        .iter()
        .filter(|e| !superseded.contains(e.id.as_str()))
        .filter(|e| {
            matches!(&e.body, Body::Decision(d)
                if d.status == DecisionStatus::Requested && d.waiting_on.as_deref() == Some("owner"))
        })
        .count();
    Ok((started, waiting as u32))
}

/// The scope the Voyage's first entry fixed, or `None` when there is no such Voyage.
fn scope_of(db: &Connection, slug: &str) -> Result<Option<String>, EngineError> {
    let first: Option<String> = db
        .query_row(
            "SELECT body FROM voyage_entries WHERE voyage = ?1 AND kind = 'voyage' ORDER BY seq LIMIT 1",
            [slug],
            |row| row.get(0),
        )
        .optional()
        .internal()?;
    first
        .map(|body| {
            let body: marlotte_engine_api::VoyageBody = serde_json::from_str(&body).internal()?;
            Ok(body.scope.unwrap_or_else(|| "ship".to_owned()))
        })
        .transpose()
}

pub(crate) fn exists(db: &Connection, slug: &str) -> Result<(), EngineError> {
    scope_of(db, slug)?
        .map(|_| ())
        .ok_or_else(|| EngineError::not_found(format!("No Voyage named {slug}.")))
}

const COLUMNS: &str =
    "id, seq, voyage, kind, level, trust, caller_kind, caller_id, occurred_at, recorded_at, supersedes, refs, body, key";

pub(crate) fn all_entries(db: &Connection, slug: &str) -> Result<Vec<Entry>, EngineError> {
    db.prepare_cached(&format!("SELECT {COLUMNS} FROM voyage_entries WHERE voyage = ?1 ORDER BY seq"))
        .internal()?
        .query_map([slug], read_row)
        .internal()?
        .collect::<Result<Vec<_>, _>>()
        .internal()?
        .into_iter()
        .collect()
}

/// Every Voyage's entries, in journal order.
#[cfg(crew_messaging)]
pub(crate) fn every_entry(db: &Connection) -> Result<Vec<Entry>, EngineError> {
    db.prepare_cached(&format!("SELECT {COLUMNS} FROM voyage_entries ORDER BY seq"))
        .internal()?
        .query_map([], read_row)
        .internal()?
        .collect::<Result<Vec<_>, _>>()
        .internal()?
        .into_iter()
        .collect()
}

/// One row as an entry. The outer result is SQLite's; the inner one is the stored JSON's.
fn read_row(row: &Row<'_>) -> rusqlite::Result<Result<Entry, EngineError>> {
    let kind: String = row.get(3)?;
    let level: String = row.get(4)?;
    let trust: String = row.get(5)?;
    let caller_kind: String = row.get(6)?;
    let caller_id: String = row.get(7)?;
    let refs: String = row.get(11)?;
    let body: String = row.get(12)?;
    let (id, seq, voyage, occurred_at, recorded_at, supersedes, key) = (
        row.get::<_, String>(0)?,
        row.get::<_, i64>(1)?,
        row.get::<_, String>(2)?,
        row.get::<_, i64>(8)?,
        row.get::<_, i64>(9)?,
        row.get::<_, Option<String>>(10)?,
        row.get::<_, String>(13)?,
    );
    Ok((|| {
        let body: Value = serde_json::from_str(&body).internal()?;
        Ok(Entry {
            id,
            seq: seq as u64,
            voyage,
            body: serde_json::from_value(serde_json::json!({ "kind": kind, "body": body })).internal()?,
            level: serde_json::from_value(Value::String(level)).internal()?,
            trust: serde_json::from_value::<Trust>(Value::String(trust)).internal()?,
            caller: caller_label(&caller_kind, &caller_id),
            caller_checked: Some(caller_kind.starts_with("binding/") || caller_kind == "authenticated_owner"),
            occurred_at: rfc3339(occurred_at),
            recorded_at: rfc3339(recorded_at),
            supersedes,
            refs: serde_json::from_str(&refs).internal()?,
            key,
        })
    })())
}

/// The kind and the body's own JSON, as the store keeps them apart.
fn split(body: &Body) -> Result<(EntryKind, String), EngineError> {
    let tagged = serde_json::to_value(body).internal()?;
    Ok((body.kind(), serde_json::to_string(&tagged["body"]).internal()?))
}

fn level_str(level: Level) -> &'static str {
    match level {
        Level::External => "external",
        Level::Recorded => "recorded",
        Level::Supervised => "supervised",
    }
}

pub(crate) fn caller_label(kind: &str, id: &str) -> String {
    let display = match kind {
        "authenticated_owner" | "asserted_owner" => "person",
        k if k.starts_with("binding/") => "agent",
        _ => kind,
    };
    format!("{display}:{id}")
}

/// A Voyage's slug: lowercase letters, digits and hyphens, at most 64, starting with a letter or digit.
pub(crate) fn slug(slug: &str) -> Result<(), EngineError> {
    let ok = (1..=64).contains(&slug.len())
        && slug.starts_with(|c: char| c.is_ascii_lowercase() || c.is_ascii_digit())
        && slug.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    if ok {
        Ok(())
    } else {
        Err(EngineError::bad_input(
            "voyage",
            "voyage must be lowercase letters, digits and hyphens, at most 64, such as r1-voyage-journal.",
        ))
    }
}

fn check_scope(scope: &str) -> Result<(), EngineError> {
    let ok = scope == "ship" || scope.strip_prefix("mission:").is_some_and(|m| slug(m).is_ok());
    if ok {
        Ok(())
    } else {
        Err(EngineError::bad_input("body.scope", "scope must be ship or mission:<slug>, such as mission:dogfood."))
    }
}

/// Where providers keep their private stores: their transcripts, sessions and settings.
pub(crate) struct Stores {
    home: Option<PathBuf>,
    roots: Vec<PathBuf>,
}

impl Stores {
    pub(crate) fn from_env() -> Self {
        let var = |name: &str| std::env::var_os(name).filter(|v| !v.is_empty()).map(PathBuf::from);
        Self::new(var("HOME"), [var("CLAUDE_CONFIG_DIR"), var("CODEX_HOME")].into_iter().flatten())
    }

    fn new(home: Option<PathBuf>, more: impl IntoIterator<Item = PathBuf>) -> Self {
        let mut roots: Vec<PathBuf> = home.iter().flat_map(|h| [h.join(".claude"), h.join(".codex")]).collect();
        roots.extend(more);
        // Also as the file system resolves them, so a symlinked store is still found.
        let resolved: Vec<PathBuf> = roots.iter().filter_map(|r| r.canonicalize().ok()).collect();
        roots.extend(resolved);
        Self { home, roots }
    }

    /// The store `path` is inside, if any: by its name, compared without case as macOS does, then by the identity
    /// of each folder it is in, which also finds a store reached through a firmlink or a mount. A hard link to a
    /// single file inside a store is not found; nothing about the link shows where else the file is.
    fn holding(&self, path: &Path) -> Option<&Path> {
        // Symlinks are followed before `..` is worked out, as the file system does.
        let real = normal(&real(path));
        let seen = [normal(path), real.clone()];
        let named = self.roots.iter().map(PathBuf::as_path).find(|root| {
            let root = normal(root);
            seen.iter().any(|path| starts_with_folded(path, &root))
        });
        if named.is_some() {
            return named;
        }
        let identity = |p: &Path| std::fs::metadata(p).ok().map(|m| (m.dev(), m.ino()));
        let roots: Vec<((u64, u64), &Path)> =
            self.roots.iter().filter_map(|r| Some((identity(r)?, r.as_path()))).collect();
        real.ancestors().find_map(|folder| {
            let id = identity(folder)?;
            roots.iter().find(|(root, _)| *root == id).map(|(_, root)| *root)
        })
    }
}

pub(crate) fn check_refs(refs: &[EvidenceRef], stores: &Stores) -> Result<(), EngineError> {
    if refs.len() > 32 {
        return Err(EngineError::bad_input("refs", "An entry may carry at most 32 refs."));
    }
    for (n, r) in refs.iter().enumerate() {
        let field = |name: &str| format!("refs[{n}].{name}");
        if r.id.trim().is_empty() || r.id.len() > 1024 {
            return Err(EngineError::bad_input(&field("id"), format!("{} must be 1 to 1024 characters.", field("id"))));
        }
        if let Some(sha) = &r.sha256 {
            if sha.len() != 64 || !sha.chars().all(|c| c.is_ascii_digit() || ('a'..='f').contains(&c)) {
                return Err(EngineError::bad_input(
                    &field("sha256"),
                    format!("{} must be 64 lowercase hexadecimal digits.", field("sha256")),
                ));
            }
        }
        if r.id.trim() != r.id || r.id.chars().any(char::is_control) {
            return Err(EngineError::bad_input(
                &field("id"),
                format!("{} may not start or end with a space or hold control characters.", field("id")),
            ));
        }
        let path = local_path(r.kind, &r.id, stores.home.as_deref()).map_err(|why| EngineError::bad_input(&field("id"), why))?;
        if let Some(path) = path {
            if let Some(root) = stores.holding(&path) {
                return Err(EngineError::refused(
                    "provider_store",
                    format!(
                        "{} points into a provider's private store, {}. Refer to evidence in the checkout or an evidence folder instead.",
                        r.id,
                        root.display()
                    ),
                ));
            }
        }
    }
    Ok(())
}

/// The absolute path on this Mac that a ref names, or `None` when it names none: a commit, a branch, a pull
/// request, a web URL, or a file relative to the project. A file ref is a path and a `file:` URL holds one. Any
/// other ref that starts like a path, with `/`, `~` or `$`, is read as one too, so a path cannot pass as a name.
fn local_path(kind: RefKind, id: &str, home: Option<&Path>) -> Result<Option<PathBuf>, String> {
    let scheme = |name: &str| id.get(..name.len()).is_some_and(|s| s.eq_ignore_ascii_case(name));
    match kind {
        _ if scheme("file:") => resolve(&file_url_path(&id[5..])?, home),
        RefKind::File => resolve(id, home),
        _ if id.starts_with(['/', '~', '$']) => resolve(id, home),
        _ => Ok(None),
    }
}

/// The path in a `file:` URL after its scheme: `///path`, `//localhost/path` or `/path`, percent-decoded.
fn file_url_path(rest: &str) -> Result<String, String> {
    let path = match rest.strip_prefix("//") {
        Some(after) => {
            let (host, path) = after.split_at(after.find('/').unwrap_or(after.len()));
            if !host.is_empty() && !host.eq_ignore_ascii_case("localhost") {
                return Err("A file URL must name a file on this Mac, as file:///path.".to_owned());
            }
            path
        }
        None => rest,
    };
    let path = path.split(['?', '#']).next().unwrap_or_default();
    if !path.starts_with('/') {
        return Err("A file URL needs an absolute path, as file:///path.".to_owned());
    }
    let bad = || "A file URL's percent-encoding must spell UTF-8 text.".to_owned();
    let mut bytes = Vec::with_capacity(path.len());
    let mut rest = path.as_bytes();
    while let Some((&byte, after)) = rest.split_first() {
        if byte == b'%' {
            let hex = after.get(..2).filter(|h| h.iter().all(u8::is_ascii_hexdigit)).ok_or_else(bad)?;
            let hex = std::str::from_utf8(hex).map_err(|_| bad())?;
            bytes.push(u8::from_str_radix(hex, 16).map_err(|_| bad())?);
            rest = &after[2..];
        } else {
            bytes.push(byte);
            rest = after;
        }
    }
    String::from_utf8(bytes).map_err(|_| bad())
}

/// The absolute path a file ref names, or `None` for one relative to the project, which cannot climb out.
fn resolve(path: &str, home: Option<&Path>) -> Result<Option<PathBuf>, String> {
    if path.starts_with('$') {
        return Err("Give the full path; the Engine does not expand variables such as $HOME.".to_owned());
    }
    if let Some(rest) = path.strip_prefix('~') {
        let rest = match rest {
            "" => "",
            rest if rest.starts_with('/') => &rest[1..],
            _ => return Err("A ref may start with ~/ for your own home, never ~name.".to_owned()),
        };
        let home = home.ok_or("The Engine cannot resolve ~/ because HOME is not set. Give the full path.")?;
        return Ok(Some(home.join(rest)));
    }
    let path = Path::new(path);
    if path.is_absolute() {
        return Ok(Some(path.to_owned()));
    }
    if path.components().any(|c| c == Component::ParentDir) {
        return Err("A relative file ref is inside the project and may not use ..".to_owned());
    }
    Ok(None)
}

/// `path` as the file system resolves it: its longest part that exists, with symlinks followed, then the rest.
fn real(path: &Path) -> PathBuf {
    for base in path.ancestors() {
        if let Ok(resolved) = base.canonicalize() {
            return resolved.join(path.strip_prefix(base).unwrap_or(Path::new("")));
        }
    }
    path.to_owned()
}

/// `path` with `.` and `..` worked out, without touching the file system.
fn normal(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            Component::ParentDir => {
                out.pop();
            }
            Component::CurDir => {}
            other => out.push(other),
        }
    }
    out
}

fn starts_with_folded(path: &Path, root: &Path) -> bool {
    let mut path = path.components();
    root.components().all(|r| {
        path.next()
            .is_some_and(|p| p.as_os_str().to_string_lossy().to_lowercase() == r.as_os_str().to_string_lossy().to_lowercase())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn provider_stores_are_found_however_the_path_is_written() {
        let dir = tempfile::tempdir().unwrap();
        let home = dir.path().join("me");
        std::fs::create_dir_all(home.join(".claude/projects")).unwrap();
        std::fs::create_dir_all(home.join("work")).unwrap();
        std::os::unix::fs::symlink(home.join(".claude/projects"), home.join("work/link")).unwrap();
        let stores = Stores::new(Some(home.clone()), [dir.path().join("codex-elsewhere")]);
        let held = |p: &str| {
            let path = resolve(p, Some(&home)).unwrap().unwrap();
            stores.holding(&path).is_some()
        };
        assert!(held("~/.claude/projects/a.jsonl"));
        assert!(held("~/.Claude/x"));
        assert!(held("~/work/../.codex/sessions/x"));
        assert!(held(&format!("{}/work/link/a.jsonl", home.display())), "a symlink into the store");
        assert!(held(&format!("{}/codex-elsewhere/s.jsonl", dir.path().display())), "CODEX_HOME moved");
        assert!(!held("~/work/.claude/agents/x.md"));
        assert!(!held("~/.claude-notes/x"));
        assert!(resolve("docs/x.md", Some(&home)).unwrap().is_none());
        assert!(resolve("docs/../../x", Some(&home)).is_err());
        assert!(resolve("~root/x", Some(&home)).is_err());
        assert!(resolve("~/x", None).is_err());
    }

    #[test]
    fn every_way_of_naming_a_path_in_a_ref_is_checked() {
        let dir = tempfile::tempdir().unwrap();
        let home = dir.path().join("me");
        std::fs::create_dir_all(home.join(".claude/projects")).unwrap();
        std::fs::create_dir_all(home.join("work")).unwrap();
        std::os::unix::fs::symlink(home.join(".claude/projects"), home.join("work/link")).unwrap();
        let stores = Stores::new(Some(home.clone()), []);
        let h = home.display();
        let path = |kind: RefKind, id: &str| local_path(kind, id, Some(&home));
        let held = |kind: RefKind, id: &str| {
            let path = path(kind, id).unwrap().unwrap_or_else(|| panic!("{id} names a path"));
            stores.holding(&path).is_some()
        };
        // `..` is worked out after the symlink before it, as the file system does.
        assert!(held(RefKind::File, "~/work/link/../projects/x.jsonl"));
        for url in [
            format!("file://{h}/.claude/x"),
            format!("FILE://localhost{h}/.claude/x"),
            format!("file:{h}/.claude/x"),
            format!("file://{h}/%2Eclaude/x"),
            format!("file://{h}/%2eclaude/x?y#z"),
        ] {
            assert!(held(RefKind::Url, &url), "{url}");
        }
        // A path given as another kind of ref is still a path.
        assert!(held(RefKind::Url, &format!("{h}/.claude/x")));
        assert!(held(RefKind::Commit, "~/.claude/x"));
        assert!(held(RefKind::Branch, &format!("{h}/.claude/x")));
        assert!(held(RefKind::Pr, "~/.claude/x"));
        assert_eq!(path(RefKind::Branch, "engine/r1-voyage-journal").unwrap(), None);
        assert_eq!(path(RefKind::Commit, "e4824cf").unwrap(), None);
        assert_eq!(path(RefKind::Url, "https://example.com/.claude/x").unwrap(), None);
        for (kind, id) in [
            (RefKind::File, "$HOME/.claude/x"),
            (RefKind::Commit, "$HOME/.claude/x"),
            (RefKind::Url, "file://example.com/x"),
            (RefKind::Url, "file:relative/x"),
            (RefKind::Url, "file:///x/%zz"),
            (RefKind::Url, "file:///x/%ff"),
        ] {
            assert!(path(kind, id).is_err(), "{id}");
        }
        // The same folder reached by another name the file system gives it, such as the firmlink macOS keeps
        // from /System/Volumes/Data. A symlink would not show this; only the folder's identity does.
        let data = Path::new("/System/Volumes/Data");
        let real_home = home.canonicalize().unwrap();
        let firmlinked = data.join(real_home.strip_prefix("/").unwrap()).join(".claude/projects/a.jsonl");
        if data.is_dir() && firmlinked.parent().unwrap().is_dir() {
            assert!(stores.holding(&firmlinked).is_some(), "{}", firmlinked.display());
        }
    }

    #[test]
    fn cut_text_ends_with_an_ellipsis_and_counts_characters() {
        assert_eq!(cut("short", 10), "short");
        assert_eq!(cut("ééééé", 3), "éé…");
        assert_eq!(cut("abc", 3), "abc");
    }
}
