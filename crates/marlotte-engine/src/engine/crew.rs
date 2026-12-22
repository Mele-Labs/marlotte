//! One private offline Ship per Engine home. Only the local ticket host
//! constructs Callers. Presence is advisory and never conveys execution rights.
use super::Ctx;
use crate::{ids::ulid, store::Internal};
use marlotte_engine_api::{
    crew::{
        CheckIn, Contact, Delivery, Enrollment, Inbox, ListedMember, Member, Members, Message,
        MessageId, PendingDelivery, PendingWake, SendMessage, TakenWake,
    },
    Caller, CallerKind, EngineError, ErrorCode, Grants, NoInput, Via,
};
use rusqlite::{params, Connection, OptionalExtension, Row};

type Result<T> = std::result::Result<T, EngineError>;

pub(super) fn open(db: &Connection) -> Result<()> {
    // Outside the production migration sequence. Never recycle a ticket alias.
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS crew_alias (session TEXT PRIMARY KEY);
         CREATE TABLE IF NOT EXISTS crew_member (
           scope TEXT NOT NULL, role TEXT NOT NULL, provider TEXT NOT NULL,
           session TEXT NOT NULL, status TEXT NOT NULL, epoch INTEGER NOT NULL,
           refreshed INTEGER NOT NULL, PRIMARY KEY(scope,role));
         CREATE UNIQUE INDEX IF NOT EXISTS crew_session ON crew_member(session) WHERE session <> '';
         CREATE TABLE IF NOT EXISTS crew_mail (
           id TEXT PRIMARY KEY, recipient TEXT NOT NULL, scope TEXT NOT NULL,
           role TEXT NOT NULL, epoch INTEGER NOT NULL, sender_role TEXT NOT NULL,
           sender TEXT NOT NULL, body TEXT NOT NULL);
         CREATE INDEX IF NOT EXISTS crew_unread ON crew_mail(recipient);
         CREATE TABLE IF NOT EXISTS crew_ack (id TEXT PRIMARY KEY, sender TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS crew_wake (
           id TEXT PRIMARY KEY NOT NULL REFERENCES crew_mail(id) ON DELETE CASCADE,
           taken INTEGER NOT NULL DEFAULT 0 CHECK(taken IN (0,1)));",
    )
    .internal()
}

fn slug(s: &str) -> bool {
    (1..=64).contains(&s.len())
        && !s.starts_with('-')
        && !s.ends_with('-')
        && s.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn scope(s: &str) -> bool {
    s == "ship" || matches!(s.split_once(':'), Some(("mission" | "voyage", name)) if slug(name))
}

fn denied() -> EngineError {
    EngineError::new(
        ErrorCode::Forbidden,
        "This local crew identity cannot perform that operation.",
    )
}

pub(super) fn authorize(
    db: &Connection,
    caller: &Caller,
    op: &str,
    mutation: bool,
    key: Option<&str>,
) -> Result<()> {
    if caller.via != Via::Socket || caller.device.is_some() || caller.grants != Grants::all() {
        return Err(denied());
    }
    match (caller.kind, caller.id.as_str(), op) {
        (CallerKind::Service, "owner", "crew.list" | "crew.set")
        | (CallerKind::Service, "observer", "crew.list") => {}
        (
            CallerKind::Agent,
            id,
            "crew.list" | "crew.send" | "crew.inbox" | "crew.ack" | "crew.presence" | "crew.leave"
            | "crew.note" | "crew.delivery" | "crew.wake" | "crew.wakes" | "crew.take_wake",
        ) if slug(id)
            && db
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM crew_member WHERE session=?1)",
                    [id],
                    |row| row.get::<_, bool>(0),
                )
                .internal()? => {}
        _ => return Err(denied()),
    }
    if mutation
        && !key.is_some_and(|k| {
            (1..=128).contains(&k.len()) && k.bytes().all(|b| b.is_ascii_graphic())
        })
    {
        return Err(EngineError::bad_input(
            "idempotency_key",
            "Provide a stable local operation key.",
        ));
    }
    Ok(())
}

fn fresh(member: &Member) -> bool {
    matches!(member.status.as_str(), "available" | "busy")
}

fn member(row: &Row<'_>, now: i64) -> rusqlite::Result<Member> {
    project(row, now, false)
}

fn project(row: &Row<'_>, now: i64, allow_timeout: bool) -> rusqlite::Result<Member> {
    let mut result = Member {
        scope: row.get(0)?,
        role: row.get(1)?,
        provider: row.get(2)?,
        session: row.get(3)?,
        status: row.get(4)?,
        epoch: row.get(5)?,
    };
    let refreshed: i64 = row.get(6)?;
    let age = now.saturating_sub(refreshed);
    if fresh(&result) && (age < 0 || (!allow_timeout && age >= 300)) {
        result.status = "unknown".into();
    }
    Ok(result)
}

fn lookup(ctx: &Ctx<'_>, scope: &str, role: &str, allow_timeout: bool) -> Result<Option<Member>> {
    ctx.db
        .query_row(
            "SELECT scope,role,provider,session,status,epoch,refreshed
        FROM crew_member WHERE scope=?1 AND role=?2",
            params![scope, role],
            |r| project(r, ctx.now_unix(), allow_timeout),
        )
        .optional()
        .internal()
}

pub(super) fn list(ctx: &mut Ctx<'_>, _: NoInput) -> Result<Members> {
    let filter = (ctx.caller.kind == CallerKind::Agent).then_some(&ctx.caller.id);
    let mut stmt = ctx
        .db
        .prepare(
            "SELECT scope,role,provider,session,status,epoch,refreshed
        FROM crew_member WHERE ?1 IS NULL OR scope=(SELECT scope FROM crew_member WHERE session=?1)
        ORDER BY scope,role",
        )
        .internal()?;
    let now = ctx.now_unix();
    let members = stmt
        .query_map([filter], |row| {
            // Use the same recipient projections as send and leave. An unknown
            // status alone does not distinguish expiry from an explicit hold.
            let member = member(row, now)?;
            let contact = if fresh(&member) {
                Contact::Direct
            } else if member.status == "unknown" && fresh(&project(row, now, true)?) {
                Contact::Deferred
            } else {
                Contact::Held
            };
            Ok(ListedMember { member, contact })
        })
        .internal()?
        .collect::<rusqlite::Result<_>>()
        .internal()?;
    Ok(Members { members })
}

fn stale() -> EngineError {
    EngineError::new(
        ErrorCode::StaleRevision,
        "Read the current crew epoch before making a decision.",
    )
}

pub(super) fn set(ctx: &mut Ctx<'_>, mut m: Member) -> Result<Enrollment> {
    let valid = match m.status.as_str() {
        "vacant" => m.provider == "none" && m.session.is_empty(),
        "available" | "busy" | "paused" | "unknown" => {
            matches!(m.provider.as_str(), "codex" | "claude")
                && slug(&m.session)
                && !matches!(m.session.as_str(), "owner" | "observer")
        }
        _ => false,
    };
    if !valid || !scope(&m.scope) || !slug(&m.role) {
        return Err(EngineError::bad_input(
            "member",
            "Invalid crew slot or session.",
        ));
    }
    let old = lookup(ctx, &m.scope, &m.role, false)?;
    if old.as_ref().map_or(0, |previous| previous.epoch) != m.epoch || m.epoch >= (1 << 53) - 1 {
        return Err(stale());
    }
    if let Some(previous) = &old {
        if previous.session == m.session {
            if previous.provider != m.provider {
                return Err(EngineError::refused(
                    "provider_changed",
                    "Use a fresh session for another provider.",
                ));
            }
        } else if ctx
            .db
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM crew_mail WHERE recipient=?1)",
                [&previous.session],
                |row| row.get::<_, bool>(0),
            )
            .internal()?
        {
            return Err(EngineError::refused(
                "unread",
                "The current recipient still has unread messages.",
            ));
        }
    }
    if !m.session.is_empty()
        && old.as_ref().is_none_or(|p| p.session != m.session)
        && ctx
            .db
            .execute(
                "INSERT OR IGNORE INTO crew_alias(session) VALUES(?1)",
                [&m.session],
            )
            .internal()?
            != 1
    {
        return Err(EngineError::refused(
            "alias_used",
            "Use a new session alias.",
        ));
    }
    m.epoch += 1;
    ctx.db
        .execute(
            "INSERT INTO crew_member(scope,role,provider,session,status,epoch,refreshed)
        VALUES(?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(scope,role) DO UPDATE SET
        provider=excluded.provider,session=excluded.session,status=excluded.status,
        epoch=excluded.epoch,refreshed=excluded.refreshed",
            params![
                m.scope,
                m.role,
                m.provider,
                m.session,
                m.status,
                m.epoch,
                ctx.now_unix()
            ],
        )
        .internal()?;
    Ok(Enrollment { member: m })
}

// The stored status, not the expired projection, determines renewal rights.
// Neither the target nor the provider comes from the agent.
pub(super) fn presence(ctx: &mut Ctx<'_>, input: CheckIn) -> Result<Enrollment> {
    if !matches!(input.status.as_str(), "available" | "busy" | "paused") {
        return Err(EngineError::bad_input(
            "status",
            "Expected available, busy or paused.",
        ));
    }
    if input.epoch == 0 || input.epoch >= (1 << 53) - 1 {
        return Err(stale());
    }
    let updated = ctx
        .db
        .query_row(
            "UPDATE crew_member SET status=?1, refreshed=?2, epoch=epoch+1
         WHERE session=?3 AND epoch=?4 AND status IN ('available','busy')
         RETURNING scope,role,provider,session,status,epoch,refreshed",
            params![input.status, ctx.now_unix(), ctx.caller.id, input.epoch],
            |row| member(row, ctx.now_unix()),
        )
        .optional()
        .internal()?;
    match updated {
        Some(member) => Ok(Enrollment { member }),
        None => Err(EngineError::refused(
            "presence_held",
            "Check the current epoch and owner status.",
        )),
    }
}

pub(super) fn send(ctx: &mut Ctx<'_>, msg: SendMessage) -> Result<MessageId> {
    queue(ctx, msg, false)
}

pub(super) fn leave(ctx: &mut Ctx<'_>, msg: SendMessage) -> Result<MessageId> {
    queue(ctx, msg, true)
}

// Only the recipient lease can lapse for a deferred note. Neither operation
// refreshes a session, grants work or changes the recipient of a prior note.
fn queue(ctx: &mut Ctx<'_>, msg: SendMessage, allow_timeout: bool) -> Result<MessageId> {
    if msg.body.trim().is_empty() || msg.body.len() > 4096 || msg.body.contains('\0') {
        return Err(EngineError::bad_input(
            "body",
            "Provide up to 4096 bytes of message text.",
        ));
    }
    let sender = ctx
        .db
        .query_row(
            "SELECT scope,role,provider,session,status,epoch,refreshed
        FROM crew_member WHERE session=?1",
            [&ctx.caller.id],
            |row| member(row, ctx.now_unix()),
        )
        .optional()
        .internal()?
        .ok_or_else(denied)?;
    if sender.scope != msg.scope {
        return Err(denied());
    }
    let target = lookup(ctx, &msg.scope, &msg.role, allow_timeout)?.ok_or_else(stale)?;
    if target.epoch != msg.epoch {
        return Err(stale());
    }
    if !fresh(&sender) || !fresh(&target) {
        return Err(EngineError::refused(
            "unavailable",
            "The sender or recipient is unavailable for this operation.",
        ));
    }
    let id = format!("msg_{}", ulid(ctx.now));
    ctx.db
        .execute(
            "INSERT INTO crew_mail(id,recipient,scope,role,epoch,sender_role,sender,body)
        VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
            params![
                id,
                target.session,
                target.scope,
                target.role,
                target.epoch,
                sender.role,
                sender.session,
                msg.body
            ],
        )
        .internal()?;
    Ok(MessageId { id })
}

fn incoming(r: &Row<'_>) -> rusqlite::Result<Message> {
    Ok(Message {
        id: r.get(0)?,
        scope: r.get(1)?,
        role: r.get(2)?,
        epoch: r.get(3)?,
        from: r.get(4)?,
        session: r.get(5)?,
        body: r.get(6)?,
    })
}

// A signal can identify a note beyond the oldest inbox page. Resolve it
// under the same recipient identity without advancing or acknowledging mail.
pub(super) fn note(ctx: &mut Ctx<'_>, msg: MessageId) -> Result<Message> {
    ctx.db
        .query_row(
            "SELECT id,scope,role,epoch,sender_role,sender,body
             FROM crew_mail WHERE recipient=?1 AND id=?2",
            params![ctx.caller.id, msg.id],
            incoming,
        )
        .optional()
        .internal()?
        .ok_or_else(|| EngineError::not_found("No such pending note."))
}

pub(super) fn inbox(ctx: &mut Ctx<'_>, _: NoInput) -> Result<Inbox> {
    let mut stmt = ctx
        .db
        .prepare(
            "SELECT id,scope,role,epoch,sender_role,sender,body
        FROM crew_mail WHERE recipient=?1 ORDER BY rowid LIMIT 32",
        )
        .internal()?;
    let messages = stmt
        .query_map([&ctx.caller.id], incoming)
        .internal()?
        .collect::<rusqlite::Result<_>>()
        .internal()?;
    // Dispatch keeps both pages and the unpaged counts in one transaction.
    // Bind to the original session, never to the current occupant of its role.
    let (incoming_count, outgoing_count) = ctx
        .db
        .query_row(
            "SELECT (SELECT count(*) FROM crew_mail WHERE recipient=?1),
                (SELECT count(*) FROM crew_mail WHERE sender=?1)",
            [&ctx.caller.id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .internal()?;
    let mut sent = ctx
        .db
        .prepare(
            "SELECT id,scope,role,epoch FROM crew_mail WHERE sender=?1 ORDER BY rowid LIMIT 32",
        )
        .internal()?;
    let outgoing = sent
        .query_map([&ctx.caller.id], |row| {
            Ok(PendingDelivery {
                id: row.get(0)?,
                scope: row.get(1)?,
                role: row.get(2)?,
                epoch: row.get(3)?,
            })
        })
        .internal()?
        .collect::<rusqlite::Result<_>>()
        .internal()?;
    Ok(Inbox {
        messages,
        incoming_count,
        outgoing_count,
        outgoing,
    })
}

pub(super) fn ack(ctx: &mut Ctx<'_>, msg: MessageId) -> Result<MessageId> {
    let sender: String = ctx
        .db
        .query_row(
            "DELETE FROM crew_mail WHERE recipient=?1 AND id=?2 RETURNING sender",
            params![ctx.caller.id, msg.id],
            |row| row.get(0),
        )
        .optional()
        .internal()?
        .ok_or_else(|| EngineError::not_found("No such unread message for this recipient."))?;
    ctx.db
        .execute(
            "INSERT INTO crew_ack(id,sender) VALUES(?1,?2)",
            params![msg.id, sender],
        )
        .internal()?;
    Ok(msg)
}

pub(super) fn delivery(ctx: &mut Ctx<'_>, msg: MessageId) -> Result<Delivery> {
    let (status, wake) = ctx
        .db
        .query_row(
            "SELECT 'pending', CASE w.taken WHEN 0 THEN 'requested' WHEN 1 THEN 'taken' END
             FROM crew_mail m LEFT JOIN crew_wake w ON w.id=m.id
             WHERE m.sender=?1 AND m.id=?2
         UNION ALL SELECT 'acknowledged', NULL FROM crew_ack WHERE sender=?1 AND id=?2",
            params![ctx.caller.id, msg.id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .internal()?
        .ok_or_else(|| EngineError::not_found("No such message for this sender."))?;
    Ok(Delivery {
        id: msg.id,
        status,
        wake,
    })
}

// The pending note owns the signal. A consumed row prevents a second request
// under another key until acknowledgement removes both. No copy of the body.
// Check both live bindings on request, poll and take inside dispatch's writer
// transaction. Only an elapsed recipient lease is permitted, never clock rollback.
fn eligible_wake(ctx: &Ctx<'_>, request: Option<&str>) -> Result<Option<String>> {
    ctx.db
        .query_row(
            "SELECT m.id FROM crew_mail m
         JOIN crew_member s ON s.scope=m.scope AND s.role=m.sender_role AND s.session=m.sender
         JOIN crew_member r ON r.scope=m.scope AND r.role=m.role AND r.session=m.recipient
         LEFT JOIN crew_wake w ON w.id=m.id
         WHERE s.role='first-mate' AND s.status IN ('available','busy')
           AND ?1-s.refreshed BETWEEN 0 AND 299
           AND r.provider='codex' AND r.status='available' AND r.refreshed<=?1
           AND r.epoch=m.epoch AND m.sender<>m.recipient
           AND ((?3 IS NOT NULL AND m.id=?3 AND m.sender=?2 AND w.id IS NULL)
             OR (?3 IS NULL AND m.recipient=?2 AND w.taken=0))
         ORDER BY w.rowid LIMIT 1",
            params![ctx.now_unix(), ctx.caller.id, request],
            |row| row.get(0),
        )
        .optional()
        .internal()
}

pub(super) fn wake(ctx: &mut Ctx<'_>, note: MessageId) -> Result<MessageId> {
    if eligible_wake(ctx, Some(&note.id))?.is_none() {
        return Err(EngineError::refused(
            "wake_held",
            "No eligible pending note for a new signal.",
        ));
    }
    ctx.db
        .execute("INSERT INTO crew_wake(id) VALUES(?1)", [&note.id])
        .internal()?;
    Ok(note)
}

pub(super) fn wakes(ctx: &mut Ctx<'_>, _: NoInput) -> Result<PendingWake> {
    Ok(PendingWake {
        pending: eligible_wake(ctx, None)?.is_some(),
    })
}

pub(super) fn take_wake(ctx: &mut Ctx<'_>, _: NoInput) -> Result<TakenWake> {
    let id = eligible_wake(ctx, None)?;
    if let Some(note) = &id {
        if ctx
            .db
            .execute(
                "UPDATE crew_wake SET taken=1 WHERE id=?1 AND taken=0",
                [note],
            )
            .internal()?
            != 1
        {
            return Err(EngineError::refused(
                "wake_held",
                "The signal could not be consumed.",
            ));
        }
    }
    Ok(TakenWake { id })
}
