//! Where a Page belongs and whether it is archived, crew build only: `pages.arrange`, and version 3 of `pages.read`
//! and `pages.list`, over schema 11 (`store.rs`). Not approved for real data. Handlers run inside dispatch's writer
//! transaction with resolved callers, and [`super::pages`] decides who may call.

use marlotte_engine_api::{
    ArchivedPages, ArrangeChange, ArrangeConflict, Arrangement, EngineError, Operation, PageArrange, PageArranged,
    PageListV3, PageListingV3, PageRead, PageRowV3, PageShown, PageShownV3, PagesArrange, PagesList, Place,
};
use rusqlite::{params, Connection, OptionalExtension, Row};

use super::pages;
use crate::clock::rfc3339;
use crate::engine::Ctx;
use crate::registry;
use crate::store::Internal;

#[path = "places/layouts.rs"]
pub(super) mod layouts;
#[path = "places/looks.rs"]
pub(super) mod looks;

type Result<T> = std::result::Result<T, EngineError>;

/// Refuses all but the owner and the live First mate of `ship`.
fn check_writer(ctx: &Ctx<'_>, ship: &str, op: &str) -> Result<()> {
    registry::slug("ship", ship)?;
    if pages::owner(ctx.caller) || pages::first_mate(ctx.db, ship, ctx.caller)? {
        return Ok(());
    }
    Err(EngineError::forbidden(op, pages::WRITERS))
}

/// Refuses a call without a usable idempotency key. Dispatch answers a repeat of one.
pub(crate) fn keyed(ctx: &Ctx<'_>, op: &str) -> Result<()> {
    match ctx.key {
        Some((key, _)) => registry::check_key(key),
        None => Err(EngineError::bad_input("idempotency_key", format!("{op} needs an idempotency key, so a retry changes nothing twice."))),
    }
}

/// The Page's arrangement at `number`, or now. `None` when there is no such number.
fn arrangement(db: &Connection, ship: &str, page: &str, number: Option<u64>) -> Result<Option<Arrangement>> {
    if number == Some(0) {
        return Ok(Some(unmoved()));
    }
    let found = db
        .query_row(
            "SELECT number, place, place_id, archived, changed_by, changed_at FROM page_arrangement
             WHERE ship = ?1 AND page = ?2 AND (?3 IS NULL OR number = ?3) ORDER BY number DESC LIMIT 1",
            params![ship, page, number],
            |r| arranged(r, 0),
        )
        .optional()
        .internal()?;
    Ok(found.or_else(|| number.is_none().then(unmoved)))
}

/// A Page nobody has moved or archived.
fn unmoved() -> Arrangement {
    Arrangement { number: 0, place: Place::Ship {}, archived: false, by: None, at: None }
}

/// Reads the six columns from `at` on. All null is a Page nobody has moved.
fn arranged(r: &Row<'_>, at: usize) -> rusqlite::Result<Arrangement> {
    let Some(number) = r.get::<_, Option<u64>>(at)? else { return Ok(unmoved()) };
    let kind: String = r.get(at + 1)?;
    let place = match kind.as_str() {
        "mission" => Place::Mission { id: r.get(at + 2)? },
        "voyage" => Place::Voyage { id: r.get(at + 2)? },
        _ => Place::Ship {},
    };
    Ok(Arrangement { number, place, archived: r.get(at + 3)?, by: Some(r.get(at + 4)?), at: Some(rfc3339(r.get(at + 5)?)) })
}

fn parts(place: &Place) -> (&'static str, Option<&str>) {
    match place {
        Place::Ship {} => ("ship", None),
        Place::Mission { id } => ("mission", Some(id)),
        Place::Voyage { id } => ("voyage", Some(id)),
    }
}

/// Refuses a Voyage that does not exist or is another Ship's. The journal gives a Voyage no Ship. What it proves is
/// which Ship a bound crew member who wrote its record belongs to, and which Ship an assignment names. A Voyage with
/// neither, as when the owner alone wrote it, belongs to no Ship the Engine can name, so any may use it.
fn check_voyage(db: &Connection, ship: &str, voyage: &str) -> Result<()> {
    super::journal::exists(db, voyage)?;
    if of_ship(db, ship, voyage)? {
        return Ok(());
    }
    Err(EngineError::refused("other_ship", format!("The Voyage {voyage} belongs to another Ship.")))
}

fn of_ship(db: &Connection, ship: &str, voyage: &str) -> Result<bool> {
    db.query_row(
        "WITH known(ship) AS (
             SELECT r.ship FROM voyage_entries e JOIN crew_binding b ON e.caller_kind = 'binding/' || b.id
                 JOIN crew_role r ON r.id = b.role WHERE e.voyage = ?1 AND e.kind = 'voyage'
             UNION SELECT a.ship FROM voyage_entries e JOIN assignment_ship a ON a.assignment = e.id WHERE e.voyage = ?1)
         SELECT NOT EXISTS (SELECT 1 FROM known) OR EXISTS (SELECT 1 FROM known WHERE ship = ?2)",
        [voyage, ship],
        |r| r.get(0),
    )
    .internal()
}

fn check_place(db: &Connection, ship: &str, place: &Place) -> Result<()> {
    match place {
        Place::Ship {} => Ok(()),
        Place::Voyage { id } => check_voyage(db, ship, id),
        // A Mission is only the scope its Voyages name, so it exists when one does.
        Place::Mission { id } => {
            let voyages: Vec<String> = db
                .prepare_cached(
                    "SELECT DISTINCT voyage FROM voyage_entries WHERE kind = 'voyage' AND json_extract(body, '$.scope') = ?1",
                )
                .and_then(|mut stmt| stmt.query_map([format!("mission:{id}")], |r| r.get(0))?.collect())
                .internal()?;
            if voyages.is_empty() {
                return Err(EngineError::not_found(format!("No Voyage names the Mission {id}.")));
            }
            for voyage in &voyages {
                if of_ship(db, ship, voyage)? {
                    return Ok(());
                }
            }
            Err(EngineError::refused("other_ship", format!("The Mission {id} belongs to another Ship.")))
        }
    }
}

pub(crate) fn arrange(ctx: &mut Ctx<'_>, input: PageArrange) -> Result<PageArranged> {
    let PageArrange { ship, page, base, change } = input;
    check_writer(ctx, &ship, PagesArrange::NAME)?;
    keyed(ctx, PagesArrange::NAME)?;
    pages::exists(ctx.db, &ship, &page)?;
    if let ArrangeChange::Move { place } = &change {
        check_place(ctx.db, &ship, place)?;
    }
    let now = arrangement(ctx.db, &ship, &page, None)?.unwrap_or_else(unmoved);
    let answer = |arrangement, conflict| PageArranged { id: ctx.receipt.into(), page: page.clone(), arrangement, conflict };
    if now.number != base {
        let from = arrangement(ctx.db, &ship, &page, Some(base))?
            .ok_or_else(|| EngineError::bad_input("base", format!("This Page has no arrangement {base}; it is at {}.", now.number)))?;
        return Ok(answer(now, Some(ArrangeConflict { base: from, proposed: change })));
    }
    let (place, archived) = match change {
        ArrangeChange::Move { place } => (place, now.archived),
        ArrangeChange::Archive {} => (now.place.clone(), true),
        ArrangeChange::Unarchive {} => (now.place.clone(), false),
    };
    // Already so: nothing to record, and whoever made it so stays named.
    if place == now.place && archived == now.archived {
        return Ok(answer(now, None));
    }
    let (kind, id) = parts(&place);
    let by = registry::caller_name(ctx.caller);
    ctx.db
        .execute(
            "INSERT INTO page_arrangement (ship, page, number, place, place_id, archived, changed_by, changed_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![ship, page, base + 1, kind, id, archived, by, ctx.now_unix()],
        )
        .internal()?;
    let made = Arrangement { number: base + 1, place, archived, by: Some(by), at: Some(rfc3339(ctx.now_unix())) };
    Ok(answer(made, None))
}

/// `pages.read` version 3.
pub(crate) fn read(ctx: &mut Ctx<'_>, input: PageRead) -> Result<PageShownV3> {
    let PageShown { ship, page, revision, title, paragraphs, saved_by, saved_at } = pages::read(ctx, input)?;
    // A reader the owner shared one revision with learns nothing else about the Page.
    let arrangement = if pages::owner(ctx.caller) || pages::first_mate(ctx.db, &ship, ctx.caller)? {
        arrangement(ctx.db, &ship, &page, None)?
    } else {
        None
    };
    Ok(PageShownV3 { ship, page, revision, title, paragraphs, saved_by, saved_at, arrangement })
}

/// `pages.list` version 3, in the order of the other versions. Those keep listing archived Pages, which they have no
/// way to mark or to ask for.
pub(crate) fn list(ctx: &mut Ctx<'_>, input: PageListV3) -> Result<PageListingV3> {
    check_writer(ctx, &input.ship, PagesList::NAME)?;
    let limit = pages::limit(input.limit)?;
    let (kind, id) = input.place.as_ref().map(parts).unzip();
    let archived = match input.archived {
        ArchivedPages::Hide => Some(false),
        ArchivedPages::Only => Some(true),
        ArchivedPages::Include => None,
    };
    let mut stmt = ctx
        .db
        .prepare_cached(
            "SELECT v.page, json_extract(v.content, '$.title'), v.revision, v.saved_by, v.saved_at,
                    a.number, a.place, a.place_id, a.archived, a.changed_by, a.changed_at
             FROM page_version v LEFT JOIN page_arrangement a ON a.ship = v.ship AND a.page = v.page
                 AND a.number = (SELECT max(number) FROM page_arrangement WHERE ship = v.ship AND page = v.page)
             WHERE v.ship = ?1 AND (?2 IS NULL OR v.page < ?2)
               AND v.revision = (SELECT max(revision) FROM page_version WHERE ship = v.ship AND page = v.page)
               AND (?4 IS NULL OR (coalesce(a.place, 'ship') = ?4 AND a.place_id IS ?5))
               AND (?6 IS NULL OR coalesce(a.archived, 0) = ?6)
             ORDER BY v.page DESC LIMIT ?3",
        )
        .internal()?;
    // One more than asked for, to know whether another Page follows.
    let mut rows: Vec<PageRowV3> = stmt
        .query_map(params![input.ship, input.before, limit + 1, kind, id.flatten(), archived], |r| {
            Ok(PageRowV3 {
                page: r.get(0)?,
                title: r.get(1)?,
                revision: r.get(2)?,
                saved_by: r.get(3)?,
                saved_at: rfc3339(r.get(4)?),
                arrangement: arranged(r, 5)?,
            })
        })
        .and_then(Iterator::collect)
        .internal()?;
    let more = rows.len() > limit as usize;
    rows.truncate(limit as usize);
    let next_before = more.then(|| rows.last().map(|p| p.page.clone())).flatten();
    Ok(PageListingV3 { pages: rows, next_before })
}
