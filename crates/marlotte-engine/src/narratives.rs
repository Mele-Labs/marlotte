//! First mate's narratives: `narratives.record` and `narratives.latest`. A narrative is one line about the Ship or
//! one Voyage, kept in its own append-only table; the journal stays the record of the work. Whether the line is out
//! of date is folded from the journal on read, from the first milestone after its `basis_seq`.

use std::collections::HashSet;

use marlotte_engine_api::{
    Body, DecisionStatus, Entry, EngineError, ErrorCode, LatestNarrative, Narrative, NarrativeLatest,
    NarrativeRecordedData, NextStep, PlanStep, RecordNarrative, Recorded, Ref, Stale, StepStatus, LINE_MAX_CHARS,
    NARRATIVE_RECORDED, TITLE_MAX_CHARS,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::clock::rfc3339;
use crate::engine::Ctx;
use crate::ids::ulid;
use crate::journal::{self, caller_label};
use crate::store::Internal;

/// The longest idempotency key a narrative keeps, as for journal entries.
const KEY_MAX: usize = 128;

/// What a narrative is about.
enum Subject {
    Ship,
    Voyage(String),
}

impl Subject {
    fn parse(db: &Connection, subject: &str) -> Result<Self, EngineError> {
        if subject == "ship" {
            return Ok(Subject::Ship);
        }
        let Some(slug) = subject.strip_prefix("voyage:") else {
            return Err(EngineError::bad_input("subject", "subject must be ship or voyage:<slug>."));
        };
        journal::slug(slug).map_err(|_| {
            EngineError::bad_input("subject", "The Voyage in subject must be a slug: lowercase letters, digits and hyphens.")
        })?;
        journal::exists(db, slug)?;
        Ok(Subject::Voyage(slug.to_owned()))
    }

    fn voyage(&self) -> Option<&str> {
        match self {
            Subject::Ship => None,
            Subject::Voyage(slug) => Some(slug),
        }
    }
}

/// The stored body: what the writer said, without what the Engine sets.
#[derive(Serialize, Deserialize)]
struct Stored {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    title: Option<String>,
    line: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    next: Option<NextStep>,
}

pub(crate) fn record(ctx: &mut Ctx<'_>, input: RecordNarrative) -> Result<Recorded, EngineError> {
    let Some((key, call)) = ctx.key else {
        return Err(EngineError::bad_input(
            "idempotency_key",
            "narratives.record needs an idempotency key, so a retry never records a narrative twice.",
        ));
    };
    if key.is_empty() || key.len() > KEY_MAX || !key.bytes().all(|b| b.is_ascii_graphic()) {
        return Err(EngineError::bad_input(
            "idempotency_key",
            format!("The idempotency key must be 1 to {KEY_MAX} printable ASCII characters, with no spaces."),
        ));
    }
    let (db, caller) = (ctx.db, ctx.caller);
    // The table keeps each key for as long as the narrative exists, past the 90 days `dispatch` remembers it.
    let first: Option<(String, i64, String)> = db
        .query_row(
            "SELECT id, seq, call FROM narratives WHERE caller_kind = ?1 AND caller_id = ?2 AND key = ?3",
            params![caller.kind.as_str(), caller.id, key],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .internal()?;
    if let Some((id, seq, first)) = first {
        if first != call {
            return Err(EngineError::refused(
                "idempotency_key_reused",
                format!("The idempotency key {key} was already used for another narrative, {id}."),
            ));
        }
        return Ok(Recorded {
            id,
            seq: seq as u64,
            #[cfg(crew_messaging)]
            ship_restored: None,
        });
    }

    let subject = Subject::parse(db, &input.subject)?;
    check_shape(&input, &subject)?;
    if matches!(subject, Subject::Ship) && input.title.is_none() && title_through(db, u64::MAX)?.is_none() {
        return Err(EngineError::bad_input("title", "The Ship's first narrative needs a title."));
    }

    // Never older than what is already there, and never ahead of the journal.
    let through = journal_through(db)?;
    if input.basis_seq > through {
        return Err(stale_revision(format!("basis_seq {} is past the journal, which ends at {through}.", input.basis_seq), through));
    }
    if let Some(newest) = newest(db, &input.subject)? {
        if input.basis_seq < newest.basis_seq {
            return Err(stale_revision(
                format!(
                    "basis_seq {} is older than the newest narrative's, {}. Read the journal again.",
                    input.basis_seq, newest.basis_seq
                ),
                through,
            ));
        }
    }
    if let Some(voyage) = subject.voyage() {
        let live = live(journal::all_entries(db, voyage)?);
        let Some((current, _)) = plan_of(&live) else {
            return Err(EngineError::bad_input("plan_revision", format!("{voyage} has no plan yet, so it has no narrative yet.")));
        };
        let Some(revision) = input.plan_revision else {
            return Err(EngineError::bad_input("plan_revision", "A Voyage narrative needs plan_revision."));
        };
        if revision != current {
            return Err(stale_revision(format!("plan_revision {revision} is not the plan's current revision, {current}."), current));
        }
    }
    if let Some(next) = &input.next {
        check_next(db, &subject, next)?;
    }

    let id = format!("nr_{}", ulid(ctx.now));
    let stored = Stored { title: input.title, line: input.line, next: input.next };
    db.execute(
        "INSERT INTO narratives
             (id, subject, caller_kind, caller_id, binding, recorded_at, basis_seq, plan_revision, body, key, call)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            id,
            input.subject,
            caller.kind.as_str(),
            caller.id,
            caller.binding,
            ctx.now_unix(),
            input.basis_seq as i64,
            input.plan_revision,
            serde_json::to_string(&stored).internal()?,
            key,
            call,
        ],
    )
    .internal()?;
    let seq = db.last_insert_rowid() as u64;
    let data = NarrativeRecordedData {
        narrative: id.clone(),
        seq,
        subject: input.subject,
        basis_seq: input.basis_seq,
        caller: caller_label(caller.kind.as_str(), &caller.id),
    };
    let about = subject.voyage().map(|voyage| Ref { kind: "voyage".to_owned(), id: voyage.to_owned(), title: None });
    ctx.emit_about(NARRATIVE_RECORDED, 1, about.as_ref(), &data)?;
    Ok(Recorded {
        id,
        seq,
        #[cfg(crew_messaging)]
        ship_restored: None,
    })
}

pub(crate) fn latest(ctx: &mut Ctx<'_>, input: LatestNarrative) -> Result<NarrativeLatest, EngineError> {
    let db = ctx.db;
    let subject = Subject::parse(db, &input.subject)?;
    let Some((mut narrative, next)) = newest_with_next(db, &input.subject)? else {
        return Ok(NarrativeLatest { narrative: None, stale: None, next: None });
    };
    if matches!(subject, Subject::Ship) && narrative.title.is_none() {
        narrative.title = title_through(db, narrative.seq)?;
    }
    let stale = stale(db, &subject, &narrative)?;
    let next = match next {
        Some(next) if still_next(db, &next)? => Some(next),
        _ => None,
    };
    Ok(NarrativeLatest { narrative: Some(narrative), stale, next })
}

fn stale_revision(message: String, current: impl Into<u64>) -> EngineError {
    EngineError::new(ErrorCode::StaleRevision, message).with("current_revision", current.into())
}

/// The limits that need nothing from the store.
fn check_shape(input: &RecordNarrative, subject: &Subject) -> Result<(), EngineError> {
    let within = |field: &str, text: &str, max: usize| {
        let n = text.chars().count();
        if text.trim().is_empty() || n > max {
            Err(EngineError::bad_input(field, format!("{field} must be 1 to {max} characters; it is {n}.")))
        } else {
            Ok(())
        }
    };
    match (&input.title, subject) {
        (Some(_), Subject::Voyage(_)) => return Err(EngineError::bad_input("title", "Only the Ship's narrative has a title.")),
        (Some(title), Subject::Ship) => within("title", title, TITLE_MAX_CHARS)?,
        (None, _) => {}
    }
    if matches!(subject, Subject::Ship) && input.plan_revision.is_some() {
        return Err(EngineError::bad_input("plan_revision", "Only a Voyage narrative names a plan revision."));
    }
    within("line", &input.line, LINE_MAX_CHARS)
}

/// `next` names a step of its Voyage's current plan; a Voyage narrative's `next` is in that Voyage.
fn check_next(db: &Connection, subject: &Subject, next: &NextStep) -> Result<(), EngineError> {
    if subject.voyage().is_some_and(|voyage| voyage != next.voyage) {
        return Err(EngineError::bad_input("next.voyage", "A Voyage narrative's next step is in that Voyage."));
    }
    if journal::slug(&next.voyage).is_err() || journal::exists(db, &next.voyage).is_err() {
        return Err(EngineError::bad_input("next.voyage", format!("No Voyage named {}.", next.voyage)));
    }
    let live = live(journal::all_entries(db, &next.voyage)?);
    if !plan_of(&live).is_some_and(|(_, steps)| steps.iter().any(|s| s.id == next.step)) {
        return Err(EngineError::bad_input(
            "next.step",
            format!("{} has no step {} in its current plan.", next.voyage, next.step),
        ));
    }
    Ok(())
}

/// Whether `next` is still to come: `waiting` or `queued` in the current plan, and no live assignment for it.
fn still_next(db: &Connection, next: &NextStep) -> Result<bool, EngineError> {
    let live = live(journal::all_entries(db, &next.voyage)?);
    let pending = plan_of(&live).is_some_and(|(_, steps)| {
        steps.iter().any(|s| s.id == next.step && matches!(s.status, StepStatus::Waiting | StepStatus::Queued))
    });
    let assigned = live.iter().any(|e| matches!(&e.body, Body::Assignment(a) if a.step == next.step));
    Ok(pending && !assigned)
}

/// The entries nothing supersedes, in order.
fn live(all: Vec<Entry>) -> Vec<Entry> {
    let superseded: HashSet<String> = all.iter().filter_map(|e| e.supersedes.clone()).collect();
    all.into_iter().filter(|e| !superseded.contains(&e.id)).collect()
}

/// The highest live plan's revision and steps, as `voyage.brief` picks it.
fn plan_of(live: &[Entry]) -> Option<(u32, &[PlanStep])> {
    live.iter()
        .filter_map(|e| match &e.body {
            Body::Plan(plan) => Some((plan.revision, e.seq, plan)),
            _ => None,
        })
        .max_by_key(|(revision, seq, _)| (*revision, *seq))
        .map(|(revision, _, plan)| (revision, plan.steps.as_slice()))
}

/// The first live milestone after the narrative's `basis_seq`, in its Voyage, or in any Voyage for the Ship.
fn stale(db: &Connection, subject: &Subject, narrative: &Narrative) -> Result<Option<Stale>, EngineError> {
    let all = match subject.voyage() {
        Some(voyage) => journal::all_entries(db, voyage)?,
        None => journal::every_entry(db)?,
    };
    let superseded: HashSet<&str> = all.iter().filter_map(|e| e.supersedes.as_deref()).collect();
    let milestone = all.iter().filter(|e| e.seq > narrative.basis_seq && !superseded.contains(e.id.as_str())).find_map(|e| {
        let step = match &e.body {
            // The Ship: any new plan. A Voyage: a higher revision than the one its narrative read.
            Body::Plan(plan) if narrative.plan_revision.is_none_or(|read| plan.revision > read) => None,
            Body::Acceptance(a) => a.assignment.as_deref().and_then(|id| step_of(&all, id)),
            Body::Return(r) => step_of(&all, &r.assignment),
            // A decision put to the owner, or any decision resolved; one requested of anyone else is not news.
            Body::Decision(d)
                if matches!(
                    (&d.status, d.waiting_on.as_deref()),
                    (DecisionStatus::Requested, Some("owner")) | (DecisionStatus::Resolved, _)
                ) =>
            {
                None
            }
            _ => return None,
        };
        Some(Stale { kind: e.body.kind(), entry: e.id.clone(), step, voyage: e.voyage.clone(), recorded_at: e.recorded_at.clone() })
    });
    Ok(milestone)
}

/// The step an assignment entry is for.
fn step_of(all: &[Entry], assignment: &str) -> Option<String> {
    all.iter().find(|e| e.id == assignment).and_then(|e| match &e.body {
        Body::Assignment(a) => Some(a.step.clone()),
        _ => None,
    })
}

/// The highest journal `seq` there is, 0 for an empty journal.
fn journal_through(db: &Connection) -> Result<u64, EngineError> {
    let max: i64 = db.query_row("SELECT coalesce(max(seq), 0) FROM voyage_entries", [], |row| row.get(0)).internal()?;
    Ok(max as u64)
}

/// The newest title the Ship's narratives stated, up to and including `seq`.
fn title_through(db: &Connection, seq: u64) -> Result<Option<String>, EngineError> {
    db.query_row(
        "SELECT json_extract(body, '$.title') FROM narratives WHERE subject = 'ship' AND seq <= ?1
             AND json_extract(body, '$.title') IS NOT NULL ORDER BY seq DESC LIMIT 1",
        [seq.min(i64::MAX as u64) as i64],
        |row| row.get(0),
    )
    .optional()
    .internal()
}

fn newest(db: &Connection, subject: &str) -> Result<Option<Narrative>, EngineError> {
    Ok(newest_with_next(db, subject)?.map(|(narrative, _)| narrative))
}

/// The subject's newest narrative, as written.
fn newest_with_next(db: &Connection, subject: &str) -> Result<Option<(Narrative, Option<NextStep>)>, EngineError> {
    let row: Option<(String, i64, String, String, i64, i64, Option<u32>, String)> = db
        .query_row(
            "SELECT id, seq, caller_kind, caller_id, recorded_at, basis_seq, plan_revision, body
             FROM narratives WHERE subject = ?1 ORDER BY seq DESC LIMIT 1",
            [subject],
            |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?, row.get(7)?))
            },
        )
        .optional()
        .internal()?;
    row.map(|(id, seq, caller_kind, caller_id, recorded_at, basis_seq, plan_revision, body)| {
        let stored: Stored = serde_json::from_str(&body).internal()?;
        let narrative = Narrative {
            id,
            seq: seq as u64,
            subject: subject.to_owned(),
            title: stored.title,
            line: stored.line,
            basis_seq: basis_seq as u64,
            plan_revision,
            caller: caller_label(&caller_kind, &caller_id),
            recorded_at: rfc3339(recorded_at),
        };
        Ok((narrative, stored.next))
    })
    .transpose()
}
