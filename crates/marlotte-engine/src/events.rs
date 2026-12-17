//! The event log: appending events and reading them after a cursor.

use marlotte_engine_api::{Cursor, Event, EventsPage, EventsSince, EngineError, EngineState, Gap, Ref};
use rusqlite::{params, Connection};
use serde::Serialize;
use time::OffsetDateTime;

use crate::clock::{rfc3339, unix};
use crate::engine::Ctx;
use crate::ids::ulid;
use crate::store::{self, Internal, EVENTS_PRUNED_THROUGH};

/// Appends an event in the caller's transaction, naming the Voyage it is about, if any. Listeners hear of
/// it once that commits.
pub(crate) fn emit(
    conn: &Connection,
    now: OffsetDateTime,
    kind: &str,
    v: u32,
    voyage: Option<&Ref>,
    data: &impl Serialize,
) -> Result<Event, EngineError> {
    let id = format!("ev_{}", ulid(now));
    let at = unix(now);
    let data = serde_json::to_value(data).internal()?;
    let json = serde_json::to_string(&data).internal()?;
    let about = voyage.map(serde_json::to_string).transpose().internal()?;
    conn.prepare_cached(
        "INSERT INTO events (id, at, type, v, voyage, data) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )
    .and_then(|mut stmt| stmt.execute(params![id, at, kind, v, about, json]))
    .internal()?;
    Ok(Event {
        id,
        cursor: Cursor::from_seq(conn.last_insert_rowid() as u64),
        at: rfc3339(at),
        kind: kind.to_owned(),
        v,
        voyage: voyage.cloned(),
        data,
    })
}

/// The cursor of the newest event the Engine has written, kept or removed.
pub(crate) fn head(conn: &Connection) -> Result<Cursor, EngineError> {
    store::last_issued(conn, "events").map(Cursor::from_seq)
}

/// Up to `limit` events after `after`, oldest first. With no cursor, from the oldest kept. A cursor
/// older than what retention kept gives a gap, and the page continues after it.
pub(crate) fn read(
    conn: &Connection,
    after: Option<Cursor>,
    limit: u32,
) -> Result<EventsPage, EngineError> {
    let pruned = Cursor::from_seq(store::meta(conn, EVENTS_PRUNED_THROUGH)? as u64);
    let (start, gap) = match after {
        None => (pruned, None),
        Some(cursor) if cursor > head(conn)? => {
            return Err(EngineError::bad_input(
                "cursor",
                format!("The cursor {cursor} is not one this Engine issued."),
            ));
        }
        Some(cursor) if cursor < pruned => {
            let gap = Gap {
                missed_from: cursor,
                resume_cursor: pruned,
                state: EngineState {
                    reports: store::report_counts(conn)?,
                },
            };
            (pruned, Some(gap))
        }
        Some(cursor) => (cursor, None),
    };
    let mut stmt = conn
        .prepare_cached(
            "SELECT seq, id, at, type, v, voyage, data FROM events
             WHERE seq > ?1 ORDER BY seq LIMIT ?2",
        )
        .internal()?;
    let rows = stmt
        .query_map(params![start.seq() as i64, limit], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, i64>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, u32>(4)?,
                row.get::<_, Option<String>>(5)?,
                row.get::<_, String>(6)?,
            ))
        })
        .internal()?;
    let mut events = Vec::new();
    for row in rows {
        let (seq, id, at, kind, v, voyage, data) = row.internal()?;
        events.push(Event {
            id,
            cursor: Cursor::from_seq(seq as u64),
            at: rfc3339(at),
            kind,
            v,
            voyage: voyage.map(|v| serde_json::from_str(&v)).transpose().internal()?,
            data: serde_json::from_str(&data).internal()?,
        });
    }
    let next_cursor = events.last().map_or(start, |event| event.cursor);
    Ok(EventsPage {
        events,
        next_cursor,
        gap,
    })
}

/// Checks a page size against `events.since`'s bounds.
pub(crate) fn limit(limit: Option<u32>) -> Result<u32, EngineError> {
    match limit.unwrap_or(EventsSince::DEFAULT_LIMIT) {
        limit @ 1..=EventsSince::MAX_LIMIT => Ok(limit),
        _ => Err(EngineError::bad_input(
            "limit",
            format!("limit must be from 1 to {}.", EventsSince::MAX_LIMIT),
        )),
    }
}

/// A page of what the caller may see. Under `crew_messaging` a binding sees thread events of its own threads and an
/// unauthenticated reader none (plan §3.14.5); `next_cursor` stays the last event read, so cursors stay global.
#[allow(unexpected_cfgs)]
pub(crate) fn since(ctx: &mut Ctx<'_>, input: EventsSince) -> Result<EventsPage, EngineError> {
    #[allow(unused_mut)]
    let mut page = read(ctx.db, input.cursor, limit(input.limit)?)?;
    #[cfg(crew_messaging)]
    {
        let audience = crate::registry::Audience::of(ctx.db, ctx.caller)?;
        page.events.retain(|event| audience.sees(event));
        for event in &mut page.events {
            if let Some(shown) = audience.redacted(event) {
                *event = shown;
            }
        }
    }
    Ok(page)
}
