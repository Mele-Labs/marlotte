//! The Ship's Pages, crew build only: `pages.read`, `pages.save` and
//! `pages.list` over schema 9's tables (`store.rs`). Not approved for real
//! data. No new grant, profile import or event projection. Handlers run
//! inside dispatch's writer transaction with resolved callers.

use std::collections::HashSet;

use marlotte_engine_api::{
    Caller, CallerKind, EngineError, Operation, PageChange, PageConflict, PageList, PageListing,
    PageListingV2, PageParagraph, PageRead, PageReader, PageReceipt, PageRow, PageRowV2, PageSave,
    LayoutsList, LayoutsSet, LooksList, LooksSet, PageShown, PageVersion, PagesArrange, PagesList,
    PagesRead, PagesSave, ReportsResolve,
};
use rusqlite::{params, Connection, OptionalExtension};

use crate::clock::rfc3339;
use crate::engine::Ctx;
use crate::ids::ulid;
use crate::registry;
use crate::store::Internal;

// Local pilot admission bounds. A conflict holds two stored versions, the
// proposed edit and receipt metadata. Count bytes after JSON escaping.
const PAGE_BYTES: usize = 64 * 1024;
const MAX_PARAGRAPHS: usize = 256;

fn validate(change: &PageChange) -> Result<()> {
    let (title, count, nul) = match change {
        PageChange::Create { title, paragraphs } => (
            title,
            paragraphs.len(),
            paragraphs.iter().any(|s| s.contains('\0')),
        ),
        PageChange::Edit {
            title, paragraphs, ..
        } => (
            title,
            paragraphs.len(),
            paragraphs.iter().any(|p| p.text.contains('\0')),
        ),
        _ => return Ok(()),
    };
    if count > MAX_PARAGRAPHS || title.chars().count() > 256 {
        return Err(EngineError::too_large(
            "Use at most 256 paragraphs and 256 title characters.",
        ));
    }
    if title.trim().is_empty() || title.contains('\0') || nul {
        return Err(EngineError::bad_input(
            "change",
            "Give the Page a title and use text without NUL characters.",
        ));
    }
    Ok(())
}
type Result<T> = std::result::Result<T, EngineError>;

pub(crate) fn owner(caller: &Caller) -> bool {
    registry::is_owner(caller)
        && caller.kind == CallerKind::Person
        && caller.id == "owner"
        && caller.epoch.is_none()
}

fn live(db: &Connection, ship: &str, reader: &PageReader, caller: Option<&str>) -> Result<bool> {
    db.query_row(
        "SELECT EXISTS(SELECT 1 FROM crew_binding b JOIN crew_role r ON b.role=r.id
         WHERE b.id=?1 AND b.epoch=?2 AND b.ended_at IS NULL AND r.ship=?3
           AND (?4 IS NULL OR ?4=r.name||'@'||r.ship))",
        params![reader.binding, reader.epoch, ship, caller],
        |r| r.get(0),
    )
    .internal()
}

/// Who may list, save and arrange.
pub(super) const WRITERS: &str = "the authenticated owner or this Ship's First mate";

fn missing() -> EngineError {
    EngineError::not_found("Page or revision unavailable.")
}

fn version(db: &Connection, ship: &str, page: &str, revision: Option<u64>) -> Result<PageVersion> {
    let data:String=db.query_row(
        "SELECT content FROM page_version WHERE ship=?1 AND page=?2 AND (?3 IS NULL OR revision=?3)
         ORDER BY revision DESC LIMIT 1", params![ship,page,revision], |r|r.get(0)
    ).optional().internal()?.ok_or_else(missing)?;
    let v: PageVersion = serde_json::from_str(&data).internal()?;
    if v.ship != ship || v.page != page || revision.is_some_and(|rev| rev != v.revision) {
        return Err(EngineError::internal("Page identity mismatch."));
    }
    Ok(v)
}

/// Refuses a Page the Ship does not have.
pub(super) fn exists(db: &Connection, ship: &str, page: &str) -> Result<()> {
    version(db, ship, page, None).map(drop)
}

/// The live First mate of `ship`, proved by its binding. Any other role, another Ship's First mate, an ended
/// binding and a caller that only gives the name are not.
pub(crate) fn first_mate(db: &Connection, ship: &str, caller: &Caller) -> Result<bool> {
    let (CallerKind::Agent, Some(binding), Some(epoch)) =
        (caller.kind, &caller.binding, caller.epoch)
    else {
        return Ok(false);
    };
    let reader = PageReader {
        binding: binding.clone(),
        epoch,
    };
    live(db, ship, &reader, Some(&format!("{}@{ship}", registry::FIRST_MATE)))
}

/// Whether the owner shares exactly this revision with the caller's live binding now.
pub(crate) fn shared(db: &Connection, caller: &Caller, input: &PageRead) -> Result<bool> {
    // Require the pinned link. A reader cannot discover the current
    // revision, prior versions or even the existence of a private Page.
    let (CallerKind::Agent, Some(binding), Some(epoch), Some(revision)) =
        (caller.kind, &caller.binding, caller.epoch, input.revision)
    else {
        return Ok(false);
    };
    let reader = PageReader {
        binding: binding.clone(),
        epoch,
    };
    Ok(live(db, &input.ship, &reader, Some(&caller.id))?
        && db
            .query_row(
                "SELECT allowed FROM page_access
                WHERE ship=?1 AND page=?2 AND revision=?3 AND binding=?4 AND epoch=?5
                ORDER BY seq DESC LIMIT 1",
                params![input.ship, input.page, revision, binding, epoch],
                |row| row.get::<_, bool>(0),
            )
            .optional()
            .internal()?
            .unwrap_or(false))
}

/// `pages.read` version 1: the revision, without who saved it.
pub(crate) fn read_v1(ctx: &mut Ctx<'_>, input: PageRead) -> Result<PageVersion> {
    if !owner(ctx.caller)
        && !first_mate(ctx.db, &input.ship, ctx.caller)?
        && !shared(ctx.db, ctx.caller, &input)?
    {
        return Err(missing());
    }
    version(ctx.db, &input.ship, &input.page, input.revision)
}

/// `pages.read` version 2.
pub(crate) fn read(ctx: &mut Ctx<'_>, input: PageRead) -> Result<PageShown> {
    let v = read_v1(ctx, input)?;
    let (saved_by, saved_at) = ctx
        .db
        .query_row(
            "SELECT saved_by, saved_at FROM page_version WHERE ship=?1 AND page=?2 AND revision=?3",
            params![v.ship, v.page, v.revision],
            |r| Ok((r.get(0)?, rfc3339(r.get(1)?))),
        )
        .internal()?;
    Ok(PageShown {
        ship: v.ship,
        page: v.page,
        revision: v.revision,
        title: v.title,
        paragraphs: v.paragraphs,
        saved_by,
        saved_at,
    })
}

/// `pages.list` version 1: rows without who saved them.
pub(crate) fn list_v1(ctx: &mut Ctx<'_>, input: PageList) -> Result<PageListing> {
    let PageListingV2 { pages, next_before } = list(ctx, input)?;
    let pages = pages
        .into_iter()
        .map(|p| PageRow {
            page: p.page,
            title: p.title,
            revision: p.revision,
            saved_at: p.saved_at,
        })
        .collect();
    Ok(PageListing { pages, next_before })
}

pub(super) fn limit(asked: Option<u32>) -> Result<u32> {
    match asked.unwrap_or(PageList::DEFAULT_LIMIT) {
        limit @ 1..=PageList::MAX_LIMIT => Ok(limit),
        _ => Err(EngineError::bad_input(
            "limit",
            format!("limit must be from 1 to {}.", PageList::MAX_LIMIT),
        )),
    }
}

/// The Ship's Pages at their newest revision, newest Page first. The order is
/// the id's, which an edit never moves, so paging skips and repeats nothing.
pub(crate) fn list(ctx: &mut Ctx<'_>, input: PageList) -> Result<PageListingV2> {
    if !owner(ctx.caller) && !first_mate(ctx.db, &input.ship, ctx.caller)? {
        return Err(EngineError::forbidden(PagesList::NAME, WRITERS));
    }
    registry::slug("ship", &input.ship)?;
    let limit = limit(input.limit)?;
    let mut stmt = ctx
        .db
        .prepare_cached(
            "SELECT page, json_extract(content,'$.title'), revision, saved_by, saved_at FROM page_version v
             WHERE ship=?1 AND (?2 IS NULL OR page<?2)
               AND revision=(SELECT max(revision) FROM page_version WHERE ship=v.ship AND page=v.page)
             ORDER BY page DESC LIMIT ?3",
        )
        .internal()?;
    // One more than asked for, to know whether another Page follows.
    let mut pages: Vec<PageRowV2> = stmt
        .query_map(params![input.ship, input.before, limit + 1], |r| {
            Ok(PageRowV2 {
                page: r.get(0)?,
                title: r.get(1)?,
                revision: r.get(2)?,
                saved_by: r.get(3)?,
                saved_at: rfc3339(r.get(4)?),
            })
        })
        .and_then(Iterator::collect)
        .internal()?;
    let more = pages.len() > limit as usize;
    pages.truncate(limit as usize);
    let next_before = more.then(|| pages.last().map(|p| p.page.clone())).flatten();
    Ok(PageListingV2 { pages, next_before })
}

pub(crate) fn save(ctx: &mut Ctx<'_>, input: PageSave) -> Result<PageReceipt> {
    if !owner(ctx.caller) {
        if !first_mate(ctx.db, &input.ship, ctx.caller)? {
            return Err(EngineError::forbidden(PagesSave::NAME, WRITERS));
        }
        // Who else may read a Page is the owner's choice alone.
        if matches!(input.change, PageChange::Share { .. }) {
            return Err(registry::owner_only("pages.save with a share"));
        }
    }
    let writer = registry::caller_name(ctx.caller);
    registry::slug("ship", &input.ship)?;
    let (key, call) = ctx
        .key
        .filter(|(k, _)| (1..=128).contains(&k.len()) && k.bytes().all(|b| b.is_ascii_graphic()))
        .ok_or_else(|| {
            EngineError::bad_input(
                "idempotency_key",
                "Supply a stable key of 1 to 128 printable ASCII bytes without spaces.",
            )
        })?;
    let first: Option<(String, String, String)> = ctx
        .db
        .query_row(
            "SELECT call,result,writer FROM page_receipt WHERE key=?1",
            [key],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .internal()?;
    if let Some((prior, result, by)) = first {
        // One writer's key never answers another with its reply.
        if call != prior || by != writer {
            return Err(EngineError::refused(
                "idempotency_key_reused",
                "This key identifies a different Page change.",
            ));
        }
        return serde_json::from_str(&result).internal();
    }
    if call.len() > PAGE_BYTES {
        return Err(EngineError::too_large("Keep the Page call within 64 KiB."));
    }
    validate(&input.change)?;
    let result = apply(ctx, &input.ship, input.change)?;
    let encoded = serde_json::to_string(&result).internal()?;
    if encoded.len() > 4 * PAGE_BYTES {
        return Err(EngineError::too_large("Page receipt exceeds 256 KiB."));
    }
    ctx.db
        .execute(
            "INSERT INTO page_receipt(key,receipt,recorded_at,writer,call,result)
        VALUES(?1,?2,?3,?4,?5,?6)",
            params![key, ctx.receipt, ctx.now_unix(), writer, call, encoded],
        )
        .internal()?;
    Ok(result)
}

fn apply(ctx: &Ctx<'_>, ship: &str, change: PageChange) -> Result<PageReceipt> {
    let fresh = || format!("para_{}", ulid(ctx.now));
    let receipt = |v: &PageVersion| PageReceipt {
        id: ctx.receipt.into(),
        page: v.page.clone(),
        revision: v.revision,
        conflict: None,
    };
    let next = match change {
        PageChange::Create { title, paragraphs } => PageVersion {
            ship: ship.into(),
            page: format!("pg_{}", ulid(ctx.now)),
            revision: 1,
            title,
            paragraphs: paragraphs
                .into_iter()
                .map(|text| PageParagraph { id: fresh(), text })
                .collect(),
        },
        PageChange::Share {
            page,
            base,
            reader,
            allow,
        } => {
            // Grant the exact version seen, never a following edit or restore.
            // The owner can still withdraw that link after a later edit.
            let pinned = version(ctx.db, ship, &page, Some(base))?;
            if allow && !live(ctx.db, ship, &reader, None)? {
                return Err(EngineError::refused(
                    "reader_unavailable",
                    "Select an active reader in this Ship.",
                ));
            }
            if !allow && !ctx.db.query_row("SELECT EXISTS(SELECT 1 FROM page_access WHERE ship=?1 AND page=?2 AND revision=?3 AND binding=?4 AND epoch=?5)",
                params![ship,page,base,reader.binding,reader.epoch], |r|r.get::<_,bool>(0)).internal()? {
                return Err(missing())
            }
            ctx.db.execute("INSERT INTO page_access(ship,page,revision,binding,epoch,allowed) VALUES(?1,?2,?3,?4,?5,?6)",
                params![ship,page,base,reader.binding,reader.epoch,allow]).internal()?;
            return Ok(receipt(&pinned));
        }
        proposed => {
            let (page, base) = match &proposed {
                PageChange::Edit { page, base, .. } | PageChange::Restore { page, base, .. } => {
                    (page, *base)
                }
                _ => unreachable!(),
            };
            let original = version(ctx.db, ship, page, Some(base))?;
            let current = version(ctx.db, ship, page, None)?;
            let mut next = match &proposed {
                PageChange::Restore { revision, .. } => {
                    version(ctx.db, ship, page, Some(*revision))?
                }
                PageChange::Edit {
                    title, paragraphs, ..
                } => {
                    let mut ids: HashSet<_> =
                        original.paragraphs.iter().map(|p| p.id.as_str()).collect();
                    let mut edited = PageVersion {
                        title: title.clone(),
                        paragraphs: vec![],
                        ..original.clone()
                    };
                    for part in paragraphs {
                        let id = match &part.id {
                            None => fresh(),
                            Some(id) if ids.remove(id.as_str()) => id.clone(),
                            Some(_) => return Err(EngineError::bad_input(
                                "paragraphs",
                                "Each retained paragraph must occur once and belong to the base.",
                            )),
                        };
                        edited.paragraphs.push(PageParagraph {
                            id,
                            text: part.text.clone(),
                        })
                    }
                    edited
                }
                _ => unreachable!(),
            };
            if serde_json::to_vec(&next).internal()?.len() > PAGE_BYTES {
                return Err(EngineError::too_large(
                    "Page with paragraph identities exceeds 64 KiB.",
                ));
            }
            if current.revision != base {
                // The private receipt keeps both exact texts for recovery.
                // A conflict never creates an alternative head.
                let mut result = receipt(&current);
                result.conflict = Some(PageConflict {
                    base: original,
                    current,
                    proposed,
                });
                return Ok(result);
            }
            next.revision = base.checked_add(1).ok_or_else(missing)?;
            next
        }
    };
    let content = serde_json::to_string(&next).internal()?;
    if content.len() > PAGE_BYTES {
        return Err(EngineError::too_large(
            "Page with paragraph identities exceeds 64 KiB.",
        ));
    }
    ctx.db
        .execute(
            "INSERT INTO page_version(ship,page,revision,content,saved_by,saved_at) VALUES(?1,?2,?3,?4,?5,?6)",
            params![ship, next.page, next.revision, content, registry::caller_name(ctx.caller), ctx.now_unix()],
        )
        .internal()?;
    Ok(receipt(&next))
}

/// The operations only the owner and First mate have, apart from a shared read. Dispatch answers a repeat of one inside
/// its transaction, once the caller is proved again.
pub(super) fn private(op: &str) -> bool {
    matches!(
        op,
        PagesSave::NAME | PagesRead::NAME | PagesList::NAME | PagesArrange::NAME | LooksSet::NAME | LooksList::NAME
            | LayoutsSet::NAME | LayoutsList::NAME | ReportsResolve::NAME
    )
}

/// Refuses, before any replay, a caller that no Page call could admit. The Ship a call names is checked in its
/// transaction.
pub(super) fn authorize(caller: &Caller, proved: bool, op: &str) -> Result<()> {
    if !private(op) {
        return Ok(());
    }
    let crew = caller.binding.is_some()
        && caller.kind == CallerKind::Agent
        && (op == PagesRead::NAME || registry::is_first_mate(caller));
    if proved && (owner(caller) || crew) {
        return Ok(());
    }
    Err(EngineError::forbidden(op, "a verified Page identity"))
}

#[cfg(test)]
#[path = "pages/tests.rs"]
mod tests;

// A second desktop may finish the same Save between dispatch and the
// transaction. Recheck both identity and replay under the SQLite writer.
pub(super) fn replay(
    db: &Connection,
    presented: &Caller,
    caller: &Caller,
    op: &str,
    key: Option<(&str, &str)>,
) -> Result<Option<marlotte_engine_api::Reply>> {
    let verified = registry::resolve(db, presented)
        .map_err(|e| e.error)?
        .ok_or_else(|| EngineError::forbidden(op, "a verified Page identity"))?;
    if verified != *caller {
        return Err(EngineError::refused(
            "caller_changed",
            "Reopen this Page to confirm your identity.",
        ));
    }
    if let Some((id, canonical)) = key {
        if let Some(first) = crate::store::remembered(db, caller, id)? {
            // Each of these writes has one version.
            if first.op != op || first.v != PagesSave::V || first.call.as_deref() != Some(canonical)
            {
                return Err(EngineError::refused(
                    "idempotency_key_reused",
                    "This key identifies a different call.",
                ));
            }
            return Ok(Some(first.reply));
        }
    }
    Ok(None)
}
