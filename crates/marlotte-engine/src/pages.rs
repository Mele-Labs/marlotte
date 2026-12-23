//! Local Pages pilot. Only an explicitly prepared disposable store has these
//! tables. No startup migration, new grant, profile import or event projection.
//! Handlers run inside dispatch's writer transaction with resolved callers.

use std::collections::HashSet;

use marlotte_engine_api::{
    Caller, CallerKind, EngineError, PageChange, PageConflict, PageParagraph, PageRead, PageReader,
    PageReceipt, PageSave, PageVersion,
};
use rusqlite::{params, Connection, OptionalExtension};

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

/// Explicit setup on a fresh disposable database only. Never repair a partial
/// installation by silently creating missing tables.
#[allow(dead_code)]
pub(crate) fn install(db: &mut Connection) -> Result<()> {
    let tx = db.transaction().internal()?;
    tx.execute_batch(
        "CREATE TABLE page_version (
            ship TEXT NOT NULL, page TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision > 0),
            content TEXT NOT NULL, PRIMARY KEY(ship,page,revision)
         ) STRICT;
         CREATE TABLE page_access (
            seq INTEGER PRIMARY KEY, ship TEXT NOT NULL, page TEXT NOT NULL, revision INTEGER NOT NULL,
            binding TEXT NOT NULL, epoch INTEGER NOT NULL, allowed INTEGER NOT NULL CHECK(allowed IN (0,1)),
            FOREIGN KEY(ship,page,revision) REFERENCES page_version(ship,page,revision),
            FOREIGN KEY(binding) REFERENCES crew_binding(id)
         ) STRICT;
         CREATE INDEX page_audience ON page_access(ship,page,revision,binding,epoch,seq);
         CREATE TABLE page_receipt (
            key TEXT PRIMARY KEY, receipt TEXT UNIQUE NOT NULL, recorded_at INTEGER NOT NULL,
            writer TEXT NOT NULL, call TEXT NOT NULL, result TEXT NOT NULL
         ) STRICT;"
    ).internal()?;
    tx.commit().internal()
}

fn owner(caller: &Caller) -> bool {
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

pub(crate) fn read(ctx: &mut Ctx<'_>, input: PageRead) -> Result<PageVersion> {
    let PageRead {
        ship,
        page,
        revision,
    } = input;
    if !owner(ctx.caller) {
        // Require the pinned link. A reader cannot discover the current
        // revision, prior versions or even the existence of a private Page.
        let (Some(binding), Some(epoch), Some(rev)) =
            (&ctx.caller.binding, ctx.caller.epoch, revision)
        else {
            return Err(missing());
        };
        let reader = PageReader {
            binding: binding.clone(),
            epoch,
        };
        if ctx.caller.kind != CallerKind::Agent
            || !live(ctx.db, &ship, &reader, Some(&ctx.caller.id))?
            || !ctx
                .db
                .query_row(
                    "SELECT allowed FROM page_access
                WHERE ship=?1 AND page=?2 AND revision=?3 AND binding=?4 AND epoch=?5
                ORDER BY seq DESC LIMIT 1",
                    params![ship, page, rev, binding, epoch],
                    |row| row.get::<_, bool>(0),
                )
                .optional()
                .internal()?
                .unwrap_or(false)
        {
            return Err(missing());
        }
    }
    version(ctx.db, &ship, &page, revision)
}

pub(crate) fn save(ctx: &mut Ctx<'_>, input: PageSave) -> Result<PageReceipt> {
    if !owner(ctx.caller) {
        return Err(EngineError::forbidden("pages.save", "authenticated owner"));
    }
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
    let first: Option<(String, String)> = ctx
        .db
        .query_row(
            "SELECT call,result FROM page_receipt WHERE key=?1",
            [key],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .internal()?;
    if let Some((prior, result)) = first {
        if call != prior {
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
        VALUES(?1,?2,?3,'person:owner',?4,?5)",
            params![key, ctx.receipt, ctx.now_unix(), call, encoded],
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
            "INSERT INTO page_version(ship,page,revision,content) VALUES(?1,?2,?3,?4)",
            params![ship, next.page, next.revision, content],
        )
        .internal()?;
    Ok(receipt(&next))
}

use super::{op, Engine};
use marlotte_engine_api::{OpInfo, Operation, PagesRead, PagesSave};

impl Engine {
    /// The disposable runner explicitly opts in after preparing the extension.
    /// Normal opening, including a restart, never activates these operations.
    #[allow(dead_code)]
    pub(crate) fn with_local_pages(mut self) -> Result<Self> {
        self.lock_db()
            .prepare(
                "SELECT content,result,allowed FROM page_version,page_receipt,page_access LIMIT 0",
            )
            .internal()?;
        let mut catalogue = self.catalogue().clone();
        if self.ops.iter().any(|op| op.name.starts_with("pages.")) {
            return Err(EngineError::internal("Pages already enrolled."));
        }
        self.ops
            .extend([op::<PagesRead>(read), op::<PagesSave>(save)]);
        catalogue
            .operations
            .extend([OpInfo::of::<PagesRead>(), OpInfo::of::<PagesSave>()]);
        self.catalogue = std::sync::OnceLock::from(catalogue);
        Ok(self)
    }
}

pub(super) fn authorize(caller: &Caller, proved: bool, op: &str) -> Result<()> {
    if matches!(op, PagesSave::NAME | PagesRead::NAME)
        && (!proved
            || !(owner(caller)
                || op == PagesRead::NAME
                    && caller.binding.is_some()
                    && caller.kind == CallerKind::Agent))
    {
        return Err(EngineError::forbidden(op, "a verified Page identity"));
    }
    Ok(())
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
