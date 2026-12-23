//! `looks.set` and `looks.list`: the look someone chose for a Ship or one of its Voyages. The Engine checks a look's
//! shape and size and never reads a name or value in it. With none saved the app draws from the id.

use std::collections::BTreeMap;

use marlotte_engine_api::{
    EngineError, ListLooks, Look, LookChoice, LookConflict, LookSet, Looks, LooksList, LooksSet, Operation, SavedLook,
    SetLook, LOOK_MAX_BYTES, LOOK_MAX_ITEMS,
};
use rusqlite::{params, Connection, OptionalExtension, Row};

use super::{check_voyage, check_writer, keyed, Result};
use crate::clock::rfc3339;
use crate::engine::Ctx;
use crate::registry;
use crate::store::Internal;

/// The longest name or value in a look, in bytes.
const TEXT_MAX: usize = 64;

/// What `ship_look.voyage` holds for the Ship's own look. No slug is empty.
const OWN: &str = "";

fn none(voyage: &str) -> SavedLook {
    SavedLook { voyage: named(voyage), number: 0, look: None, by: None, at: None }
}

fn named(voyage: &str) -> Option<String> {
    (voyage != OWN).then(|| voyage.to_owned())
}

fn row(r: &Row<'_>) -> rusqlite::Result<SavedLook> {
    let look = r
        .get::<_, Option<String>>(2)?
        .map(|text| serde_json::from_str(&text))
        .transpose()
        .map_err(|e| rusqlite::Error::FromSqlConversionFailure(2, rusqlite::types::Type::Text, Box::new(e)))?;
    Ok(SavedLook { voyage: named(&r.get::<_, String>(0)?), number: r.get(1)?, look, by: Some(r.get(3)?), at: Some(rfc3339(r.get(4)?)) })
}

/// The look at `number`, or now. `None` when there is no such number.
fn saved(db: &Connection, ship: &str, voyage: &str, number: Option<u64>) -> Result<Option<SavedLook>> {
    if number == Some(0) {
        return Ok(Some(none(voyage)));
    }
    let found = db
        .query_row(
            "SELECT voyage, number, content, set_by, set_at FROM ship_look
             WHERE ship = ?1 AND voyage = ?2 AND (?3 IS NULL OR number = ?3) ORDER BY number DESC LIMIT 1",
            params![ship, voyage, number],
            row,
        )
        .optional()
        .internal()?;
    Ok(found.or_else(|| number.is_none().then(|| none(voyage))))
}

fn check(look: &Look) -> Result<()> {
    let bad = |field: &str, message: String| Err(EngineError::bad_input(&format!("look.{field}"), message));
    let name = |s: &str| !s.is_empty() && s.len() <= TEXT_MAX && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    let value = |s: &str| !s.is_empty() && s.len() <= TEXT_MAX && !s.chars().any(char::is_control);
    let traits = |t: &BTreeMap<String, String>| t.len() <= LOOK_MAX_ITEMS && t.iter().all(|(k, v)| name(k) && value(v));
    if look.v == 0 {
        return bad("v", "v counts from 1.".to_owned());
    }
    if look.parts.is_empty() || look.parts.len() > LOOK_MAX_ITEMS {
        return bad("parts", format!("A look has 1 to {LOOK_MAX_ITEMS} parts. Send null to clear it."));
    }
    for (part, held) in &look.parts {
        let fits = match &held.choice {
            LookChoice::One(text) => value(text),
            LookChoice::Traits(t) => traits(t),
            LookChoice::Each(list) => list.len() <= LOOK_MAX_ITEMS && list.iter().all(traits),
        };
        if !name(part) || !fits {
            return bad(
                "parts",
                format!(
                    "Name each part and trait with 1 to {TEXT_MAX} letters, digits, hyphens or underscores, give each value 1 \
                     to {TEXT_MAX} bytes with no control characters, and give a choice at most {LOOK_MAX_ITEMS} entries."
                ),
            );
        }
    }
    Ok(())
}

pub(crate) fn set(ctx: &mut Ctx<'_>, input: SetLook) -> Result<LookSet> {
    let SetLook { ship, voyage, base, look } = input;
    check_writer(ctx, &ship, LooksSet::NAME)?;
    keyed(ctx, LooksSet::NAME)?;
    if let Some(voyage) = &voyage {
        check_voyage(ctx.db, &ship, voyage)?;
    }
    let voyage = voyage.as_deref().unwrap_or(OWN);
    let content = match &look {
        Some(look) => {
            check(look)?;
            let text = serde_json::to_string(look).internal()?;
            if text.len() > LOOK_MAX_BYTES {
                return Err(EngineError::too_large(format!("A look may be at most {LOOK_MAX_BYTES} bytes; this one is {}.", text.len())));
            }
            Some(text)
        }
        None => None,
    };
    let now = saved(ctx.db, &ship, voyage, None)?.unwrap_or_else(|| none(voyage));
    let answer = |saved, conflict| LookSet { id: ctx.receipt.into(), saved, conflict };
    if now.number != base {
        let from = saved(ctx.db, &ship, voyage, Some(base))?
            .ok_or_else(|| EngineError::bad_input("base", format!("There is no saved look {base}; it is at {}.", now.number)))?;
        return Ok(answer(now, Some(LookConflict { base: from, proposed: look })));
    }
    if look == now.look {
        return Ok(answer(now, None));
    }
    let by = registry::caller_name(ctx.caller);
    ctx.db
        .execute(
            "INSERT INTO ship_look (ship, voyage, number, content, set_by, set_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![ship, voyage, base + 1, content, by, ctx.now_unix()],
        )
        .internal()?;
    let made = SavedLook { voyage: named(voyage), number: base + 1, look, by: Some(by), at: Some(rfc3339(ctx.now_unix())) };
    Ok(answer(made, None))
}

pub(crate) fn list(ctx: &mut Ctx<'_>, input: ListLooks) -> Result<Looks> {
    check_writer(ctx, &input.ship, LooksList::NAME)?;
    let limit = match input.limit.unwrap_or(ListLooks::DEFAULT_LIMIT) {
        limit @ 1..=ListLooks::MAX_LIMIT => limit,
        _ => return Err(EngineError::bad_input("limit", format!("limit must be from 1 to {}.", ListLooks::MAX_LIMIT))),
    };
    let mut looks: Vec<SavedLook> = ctx
        .db
        .prepare_cached(
            "SELECT voyage, number, content, set_by, set_at FROM ship_look l
             WHERE ship = ?1 AND (?2 IS NULL OR voyage > ?2)
               AND number = (SELECT max(number) FROM ship_look WHERE ship = l.ship AND voyage = l.voyage)
             ORDER BY voyage LIMIT ?3",
        )
        .and_then(|mut stmt| stmt.query_map(params![input.ship, input.after, limit + 1], row)?.collect())
        .internal()?;
    let more = looks.len() > limit as usize;
    looks.truncate(limit as usize);
    let next_after = more.then(|| looks.last().map(|l| l.voyage.clone().unwrap_or_default())).flatten();
    Ok(Looks { looks, next_after })
}
