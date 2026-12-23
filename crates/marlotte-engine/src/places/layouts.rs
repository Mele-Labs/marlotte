//! `layouts.set` and `layouts.list`: how someone arranged a Voyage's overview, and what new Voyages in a Ship start
//! from. The Engine checks a layout's shape and size and never reads a name or value in it, so a block may name
//! something gone or unreadable. A layout gives no access: each block's contents come from the usual reads.

use std::collections::BTreeSet;

use marlotte_engine_api::{
    EngineError, Layout, LayoutConflict, LayoutSet, LayoutShows, Layouts, LayoutsList, LayoutsSet, ListLayouts, Operation,
    SavedLayout, SetLayout, LAYOUT_MAX_BLOCKS, LAYOUT_MAX_BYTES, LAYOUT_MAX_CELL,
};
use rusqlite::{params, Connection, OptionalExtension, Row};

use super::{check_voyage, check_writer, keyed, Result};
use crate::clock::rfc3339;
use crate::engine::Ctx;
use crate::registry;
use crate::store::Internal;

/// The longest id, kind or name, in bytes.
const NAME_MAX: usize = 64;
/// The longest value a block shows, in bytes.
const VALUE_MAX: usize = 256;

/// What `voyage_layout.voyage` holds for the one new Voyages start from. No slug is empty.
const OWN: &str = "";

fn none(voyage: &str) -> SavedLayout {
    SavedLayout { voyage: named(voyage), number: 0, layout: None, by: None, at: None }
}

fn named(voyage: &str) -> Option<String> {
    (voyage != OWN).then(|| voyage.to_owned())
}

fn row(r: &Row<'_>) -> rusqlite::Result<SavedLayout> {
    let layout = r
        .get::<_, Option<String>>(2)?
        .map(|text| serde_json::from_str(&text))
        .transpose()
        .map_err(|e| rusqlite::Error::FromSqlConversionFailure(2, rusqlite::types::Type::Text, Box::new(e)))?;
    Ok(SavedLayout { voyage: named(&r.get::<_, String>(0)?), number: r.get(1)?, layout, by: Some(r.get(3)?), at: Some(rfc3339(r.get(4)?)) })
}

/// The layout at `number`, or now. `None` when there is no such number.
fn saved(db: &Connection, ship: &str, voyage: &str, number: Option<u64>) -> Result<Option<SavedLayout>> {
    if number == Some(0) {
        return Ok(Some(none(voyage)));
    }
    let found = db
        .query_row(
            "SELECT voyage, number, content, set_by, set_at FROM voyage_layout
             WHERE ship = ?1 AND voyage = ?2 AND (?3 IS NULL OR number = ?3) ORDER BY number DESC LIMIT 1",
            params![ship, voyage, number],
            row,
        )
        .optional()
        .internal()?;
    Ok(found.or_else(|| number.is_none().then(|| none(voyage))))
}

fn check(layout: &Layout) -> Result<()> {
    let bad = |field: &str, message: String| Err(EngineError::bad_input(&format!("layout.{field}"), message));
    let name = |s: &str| !s.is_empty() && s.len() <= NAME_MAX && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    let value = |s: &String| !s.is_empty() && s.len() <= VALUE_MAX && !s.chars().any(char::is_control);
    if layout.v == 0 {
        return bad("v", "v counts from 1.".to_owned());
    }
    if layout.blocks.len() > LAYOUT_MAX_BLOCKS {
        return bad("blocks", format!("A layout has at most {LAYOUT_MAX_BLOCKS} blocks; this one has {}.", layout.blocks.len()));
    }
    let mut ids = BTreeSet::new();
    for (n, block) in layout.blocks.iter().enumerate() {
        if !name(&block.id) || !name(&block.kind) || !block.shows.keys().all(|k| name(k)) {
            return bad(
                &format!("blocks.{n}"),
                format!("Give each id, kind and name 1 to {NAME_MAX} letters, digits, hyphens or underscores."),
            );
        }
        if !ids.insert(&block.id) {
            return bad(&format!("blocks.{n}.id"), format!("Two blocks have the id {}.", block.id));
        }
        let fits = |shown: &LayoutShows| match shown {
            LayoutShows::One(text) => value(text),
            LayoutShows::Each(list) => list.iter().all(value),
        };
        if block.shows.len() > LAYOUT_MAX_BLOCKS || !block.shows.values().all(fits) {
            return bad(
                &format!("blocks.{n}.shows"),
                format!("A block names at most {LAYOUT_MAX_BLOCKS} things, each value 1 to {VALUE_MAX} bytes with no control characters."),
            );
        }
        if [block.column, block.order, block.width, block.height].iter().any(|cell| *cell > LAYOUT_MAX_CELL) {
            return bad(&format!("blocks.{n}"), format!("column, order, width and height are 0 to {LAYOUT_MAX_CELL}."));
        }
    }
    Ok(())
}

pub(crate) fn set(ctx: &mut Ctx<'_>, input: SetLayout) -> Result<LayoutSet> {
    let SetLayout { ship, voyage, base, layout } = input;
    check_writer(ctx, &ship, LayoutsSet::NAME)?;
    keyed(ctx, LayoutsSet::NAME)?;
    if let Some(voyage) = &voyage {
        check_voyage(ctx.db, &ship, voyage)?;
    }
    let voyage = voyage.as_deref().unwrap_or(OWN);
    let content = match &layout {
        Some(layout) => {
            check(layout)?;
            let text = serde_json::to_string(layout).internal()?;
            if text.len() > LAYOUT_MAX_BYTES {
                return Err(EngineError::too_large(format!("A layout may be at most {LAYOUT_MAX_BYTES} bytes; this one is {}.", text.len())));
            }
            Some(text)
        }
        None => None,
    };
    let now = saved(ctx.db, &ship, voyage, None)?.unwrap_or_else(|| none(voyage));
    let answer = |saved, conflict| LayoutSet { id: ctx.receipt.into(), saved, conflict };
    if now.number != base {
        let from = saved(ctx.db, &ship, voyage, Some(base))?
            .ok_or_else(|| EngineError::bad_input("base", format!("There is no saved layout {base}; it is at {}.", now.number)))?;
        return Ok(answer(now, Some(LayoutConflict { base: from, proposed: layout })));
    }
    if layout == now.layout {
        return Ok(answer(now, None));
    }
    let by = registry::caller_name(ctx.caller);
    ctx.db
        .execute(
            "INSERT INTO voyage_layout (ship, voyage, number, content, set_by, set_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![ship, voyage, base + 1, content, by, ctx.now_unix()],
        )
        .internal()?;
    let made = SavedLayout { voyage: named(voyage), number: base + 1, layout, by: Some(by), at: Some(rfc3339(ctx.now_unix())) };
    Ok(answer(made, None))
}

pub(crate) fn list(ctx: &mut Ctx<'_>, input: ListLayouts) -> Result<Layouts> {
    check_writer(ctx, &input.ship, LayoutsList::NAME)?;
    if let Some(voyage) = &input.voyage {
        check_voyage(ctx.db, &input.ship, voyage)?;
    }
    let limit = match input.limit.unwrap_or(ListLayouts::DEFAULT_LIMIT) {
        limit @ 1..=ListLayouts::MAX_LIMIT => limit,
        _ => return Err(EngineError::bad_input("limit", format!("limit must be from 1 to {}.", ListLayouts::MAX_LIMIT))),
    };
    let mut layouts: Vec<SavedLayout> = ctx
        .db
        .prepare_cached(
            "SELECT voyage, number, content, set_by, set_at FROM voyage_layout l
             WHERE ship = ?1 AND (?2 IS NULL OR voyage > ?2) AND (?3 IS NULL OR voyage IN ('', ?3))
               AND number = (SELECT max(number) FROM voyage_layout WHERE ship = l.ship AND voyage = l.voyage)
             ORDER BY voyage LIMIT ?4",
        )
        .and_then(|mut stmt| stmt.query_map(params![input.ship, input.after, input.voyage, limit + 1], row)?.collect())
        .internal()?;
    let more = layouts.len() > limit as usize;
    layouts.truncate(limit as usize);
    let next_after = more.then(|| layouts.last().map(|l| l.voyage.clone().unwrap_or_default())).flatten();
    Ok(Layouts { layouts, next_after })
}
