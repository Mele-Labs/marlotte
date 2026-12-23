//! Crew threads (crew-messaging plan §3.14.2, §3.14.3, §3.14.6): `threads.open`, `threads.post`, `threads.list`,
//! `threads.read` and `threads.mark_read`.
//!
//! A party is `owner` or a role's id. The caller's party comes from its credential: the owner token proves
//! `owner`, a live binding proves its role. Nothing else takes part, so the permissions alone keep asserted callers
//! out. Whoever is not in a thread is told the same thing whether it exists or not (M1). The owner may read any
//! thread, and is told when one does not exist.

use std::collections::HashSet;

use marlotte_engine_api::{
    Caller, EngineError, ErrorCode, EvidenceRef, ListThreads, MarkRead, MarkedRead, MessageKind, MessageRef, MessageShown,
    MessageState, OpenThread, Opened, Participant, PostMessage, Posted, ReadThread, ThreadMessages,
    ThreadOpenedData, ThreadPostedData, ThreadScope, ThreadShown, Threads, With, OWNER_PARTY, THREAD_OPENED,
    THREAD_POSTED,
};
use rusqlite::{params, Connection, OptionalExtension};

use crate::clock::rfc3339;
use crate::engine::Ctx;
use crate::ids::ulid;
use crate::journal;
use crate::store::Internal;

use super::crew::{role_ref, slug, text};

const BODY_MAX: usize = 4096;
const KEY_MAX: usize = 128;
const READ_DEFAULT: u32 = 100;
const READ_MAX: u32 = 500;

/// The caller's party: `owner` for the owner token, the role's id for a live binding.
pub(crate) fn party_of(db: &Connection, caller: &Caller) -> Result<Option<String>, EngineError> {
    if let Some(binding) = &caller.binding {
        return db.query_row("SELECT role FROM crew_binding WHERE id = ?1", [binding], |r| r.get(0)).optional().internal();
    }
    if caller.authenticated {
        return Ok(Some(OWNER_PARTY.to_owned()));
    }
    Ok(None)
}

fn party(ctx: &Ctx<'_>) -> Result<String, EngineError> {
    party_of(ctx.db, ctx.caller)?.ok_or_else(|| {
        EngineError::new(ErrorCode::Forbidden, "Only the owner and a bound role take part in threads.")
            .with("reason", "not_a_party")
    })
}

fn is_owner(party: &str) -> bool {
    party == OWNER_PARTY
}

/// The same refusal for a thread the caller is not in and a thread that does not exist (M1).
fn not_in(thread: &str) -> EngineError {
    EngineError::new(ErrorCode::Forbidden, format!("You are not in a thread {thread}.")).with("reason", "not_participant")
}

fn thread_exists(db: &Connection, thread: &str) -> Result<bool, EngineError> {
    db.query_row("SELECT EXISTS (SELECT 1 FROM crew_thread WHERE id = ?1)", [thread], |r| r.get(0)).internal()
}

fn takes_part(db: &Connection, thread: &str, party: &str) -> Result<bool, EngineError> {
    db.query_row(
        "SELECT EXISTS (SELECT 1 FROM crew_thread_party WHERE thread = ?1 AND party = ?2)",
        [thread, party],
        |r| r.get(0),
    )
    .internal()
}

/// A participant may go on; anyone else learns nothing.
fn participant(db: &Connection, thread: &str, party: &str) -> Result<(), EngineError> {
    if takes_part(db, thread, party)? {
        Ok(())
    } else {
        Err(not_in(thread))
    }
}

fn scope_checked(field: &str, scope: &ThreadScope) -> Result<(), EngineError> {
    slug(&format!("{field}.ship"), &scope.ship)?;
    if let Some(voyage) = &scope.voyage {
        journal::slug(voyage).map_err(|_| {
            EngineError::bad_input(
                &format!("{field}.voyage"),
                format!("{field}.voyage must be lowercase letters, digits and hyphens, at most 64, such as crew-messaging."),
            )
        })?;
    }
    Ok(())
}

pub(crate) fn check_key(key: &str) -> Result<(), EngineError> {
    if key.is_empty() || key.len() > KEY_MAX || !key.bytes().all(|b| b.is_ascii_graphic()) {
        return Err(EngineError::bad_input(
            "idempotency_key",
            format!("The idempotency key must be 1 to {KEY_MAX} printable ASCII characters, with no spaces."),
        ));
    }
    Ok(())
}

pub(crate) fn open(ctx: &mut Ctx<'_>, input: OpenThread) -> Result<Opened, EngineError> {
    let me = party(ctx)?;
    text("subject", &input.subject)?;
    scope_checked("scope", &input.scope)?;
    if input.with.is_empty() {
        return Err(EngineError::bad_input("with", "with must name at least one role, or \"owner\"."));
    }
    // A role opens only within its own Ship (M2).
    let my_ship: Option<String> = if is_owner(&me) {
        None
    } else {
        Some(ctx.db.query_row("SELECT ship FROM crew_role WHERE id = ?1", [&me], |r| r.get(0)).internal()?)
    };
    let out_of_scope = |what: String| {
        EngineError::new(ErrorCode::Forbidden, format!("A role opens threads only within its own Ship; {what}."))
            .with("reason", "out_of_scope")
    };
    if let Some(ship) = &my_ship {
        if *ship != input.scope.ship {
            return Err(out_of_scope(format!("this role is in {ship}, not {}", input.scope.ship)));
        }
    }
    let mut parties = vec![me.clone()];
    for (n, with) in input.with.iter().enumerate() {
        let field = format!("with[{n}]");
        let party = match with {
            With::Named(name) if name == OWNER_PARTY => OWNER_PARTY.to_owned(),
            With::Named(_) => {
                return Err(EngineError::bad_input(&field, format!("{field} must be a role, {{ship, role}}, or \"owner\".")))
            }
            With::Role(role) => {
                slug(&format!("{field}.ship"), &role.ship)?;
                slug(&format!("{field}.role"), &role.role)?;
                if let Some(ship) = &my_ship {
                    if *ship != role.ship {
                        return Err(out_of_scope(format!("{} is in {}", role.role, role.ship)));
                    }
                }
                ctx.db
                    .query_row("SELECT id FROM crew_role WHERE ship = ?1 AND name = ?2", [&role.ship, &role.role], |r| r.get(0))
                    .optional()
                    .internal()?
                    .ok_or_else(|| EngineError::not_found(format!("{} has no role called {}.", role.ship, role.role)))?
            }
        };
        if parties.contains(&party) {
            return Err(EngineError::bad_input(&field, format!("{field} is already in the thread.")));
        }
        parties.push(party);
    }
    if let Some(voyage) = &input.scope.voyage {
        journal::exists(ctx.db, voyage).map_err(|e| match e.code {
            ErrorCode::NotFound => EngineError::refused("unknown_voyage", format!("There is no Voyage named {voyage}.")),
            _ => e,
        })?;
    }
    let id = format!("th_{}", ulid(ctx.now));
    let (kind, voyage) = match &input.scope.voyage {
        Some(voyage) => ("voyage", Some(voyage)),
        None => ("ship", None),
    };
    ctx.db
        .execute(
            "INSERT INTO crew_thread (id, subject, scope_kind, ship, voyage, opened_by, opened_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![id, input.subject, kind, input.scope.ship, voyage, me, ctx.now_unix()],
        )
        .internal()?;
    for party in &parties {
        ctx.db.execute("INSERT INTO crew_thread_party (thread, party) VALUES (?1, ?2)", params![id, party]).internal()?;
    }
    ctx.emit(THREAD_OPENED, &ThreadOpenedData { thread: id.clone(), subject: input.subject, with: parties })?;
    Ok(Opened { thread: id })
}

fn message_in(db: &Connection, thread: &str, message: &str) -> Result<Option<(i64, String)>, EngineError> {
    db.query_row("SELECT seq, from_party FROM crew_message WHERE id = ?1 AND thread = ?2", [message, thread], |r| {
        Ok((r.get(0)?, r.get(1)?))
    })
    .optional()
    .internal()
}

pub(crate) fn post(ctx: &mut Ctx<'_>, input: PostMessage) -> Result<Posted, EngineError> {
    let Some((key, canonical)) = ctx.key else {
        return Err(EngineError::bad_input(
            "idempotency_key",
            "threads.post needs an idempotency key, so a retry never posts a message twice.",
        ));
    };
    check_key(key)?;
    let me = party(ctx)?;
    participant(ctx.db, &input.thread, &me)?;
    // The same key again: the first message, or a refusal if it named another (M3).
    let first: Option<(String, i64, String)> = ctx
        .db
        .query_row("SELECT id, seq, canonical FROM crew_message WHERE from_party = ?1 AND key = ?2", [&me, key], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })
        .optional()
        .internal()?;
    if let Some((message, seq, first)) = first {
        if first != canonical {
            return Err(EngineError::refused(
                "idempotency_key_reused",
                format!("The idempotency key {key} was already used for another message, {message}."),
            ));
        }
        return Ok(Posted { message, seq: seq as u64 });
    }
    if input.body.trim().is_empty() || input.body.len() > BODY_MAX {
        return Err(EngineError::bad_input("body", format!("body must be text of 1 to {BODY_MAX} bytes.")));
    }
    let evidence: Vec<EvidenceRef> =
        input.refs.iter().map(|r| EvidenceRef { kind: r.kind, id: r.id.clone(), sha256: r.sha256.clone() }).collect();
    journal::check_refs(&evidence, &journal::Stores::from_env())?;
    for (n, r) in input.refs.iter().enumerate() {
        if let Some(title) = &r.title {
            text(&format!("refs[{n}].title"), title)?;
        }
    }
    if let Some(reply_to) = &input.reply_to {
        if message_in(ctx.db, &input.thread, reply_to)?.is_none() {
            return Err(EngineError::bad_input("reply_to", format!("reply_to must be a message in this thread; {reply_to} is not.")));
        }
    }
    if let Some(corrects) = &input.corrects {
        match message_in(ctx.db, &input.thread, corrects)? {
            None => {
                return Err(EngineError::bad_input("corrects", format!("corrects must be a message in this thread; {corrects} is not.")))
            }
            Some((_, from)) if from != me => {
                return Err(EngineError::new(ErrorCode::Forbidden, "Only a message's author can correct it.").with("reason", "not_author"))
            }
            Some(_) => {}
        }
    }
    let seq: i64 = ctx
        .db
        .query_row("SELECT COALESCE(MAX(seq), 0) + 1 FROM crew_message WHERE thread = ?1", [&input.thread], |r| r.get(0))
        .internal()?;
    let id = format!("ms_{}", ulid(ctx.now));
    let refs = serde_json::to_string(&input.refs).internal()?;
    let now = ctx.now_unix();
    ctx.db
        .execute(
            "INSERT INTO crew_message (id, thread, seq, from_party, from_binding, from_epoch, kind, body, refs, reply_to,
                                       corrects, key, canonical, posted_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
            params![
                id,
                input.thread,
                seq,
                me,
                ctx.caller.binding,
                ctx.caller.binding.as_ref().and(ctx.caller.epoch),
                input.kind.as_str(),
                input.body,
                refs,
                input.reply_to,
                input.corrects,
                key,
                canonical,
                now
            ],
        )
        .internal()?;
    let to: Vec<String> = ctx
        .db
        .prepare("SELECT party FROM crew_thread_party WHERE thread = ?1 AND party != ?2 ORDER BY party")
        .and_then(|mut stmt| stmt.query_map([&input.thread, &me], |r| r.get(0))?.collect())
        .internal()?;
    for party in &to {
        ctx.db.execute("INSERT INTO crew_message_state (message, party) VALUES (?1, ?2)", params![id, party]).internal()?;
    }
    ctx.emit(
        THREAD_POSTED,
        &ThreadPostedData { thread: input.thread, message: id.clone(), seq: seq as u64, kind: input.kind, from: me, to },
    )?;
    Ok(Posted { message: id, seq: seq as u64 })
}

pub(crate) fn list(ctx: &mut Ctx<'_>, input: ListThreads) -> Result<Threads, EngineError> {
    let me = party(ctx)?;
    if let Some(scope) = &input.scope {
        scope_checked("scope", scope)?;
    }
    let (ship, voyage) = match &input.scope {
        Some(scope) => (Some(scope.ship.clone()), scope.voyage.clone()),
        None => (None, None),
    };
    type Row = (String, String, String, Option<String>, i64, Option<i64>, i64);
    let rows: Vec<Row> = ctx
        .db
        .prepare(
            "SELECT t.id, t.subject, t.ship, t.voyage, t.opened_at,
                    (SELECT MAX(posted_at) FROM crew_message m WHERE m.thread = t.id),
                    (SELECT COUNT(*) FROM crew_message_state s JOIN crew_message m ON m.id = s.message
                      WHERE m.thread = t.id AND s.party = ?1 AND s.read_at IS NULL)
             FROM crew_thread t JOIN crew_thread_party p ON p.thread = t.id AND p.party = ?1
             WHERE (?2 IS NULL OR (t.ship = ?2 AND t.voyage IS ?3))
             ORDER BY COALESCE((SELECT MAX(posted_at) FROM crew_message m WHERE m.thread = t.id), t.opened_at) DESC, t.id DESC",
        )
        .and_then(|mut stmt| {
            stmt.query_map(params![me, ship, voyage], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?)))?
                .collect()
        })
        .internal()?;
    let mut threads = Vec::new();
    for (thread, subject, ship, voyage, opened_at, last, unread) in rows {
        if input.unread == Some(true) && unread == 0 {
            continue;
        }
        let participants = ctx
            .db
            .prepare(
                "SELECT p.party, r.title FROM crew_thread_party p LEFT JOIN crew_role r ON r.id = p.party
                 WHERE p.thread = ?1 ORDER BY p.party",
            )
            .and_then(|mut stmt| {
                stmt.query_map([&thread], |r| {
                    let party: String = r.get(0)?;
                    let title: Option<String> = r.get(1)?;
                    Ok(Participant { role: title.map(|title| role_ref(&party, &title)), party })
                })?
                .collect()
            })
            .internal()?;
        let unread_from = ctx
            .db
            .prepare(
                "SELECT m.from_party FROM crew_message_state s JOIN crew_message m ON m.id = s.message
                 WHERE m.thread = ?1 AND s.party = ?2 AND s.read_at IS NULL GROUP BY m.from_party ORDER BY MIN(m.seq)",
            )
            .and_then(|mut stmt| stmt.query_map([&thread, &me], |r| r.get(0))?.collect())
            .internal()?;
        threads.push(ThreadShown {
            thread,
            subject,
            scope: ThreadScope { ship, voyage },
            participants,
            opened_at: rfc3339(opened_at),
            last_message_at: last.map(rfc3339),
            unread: unread as u64,
            unread_from,
        });
    }
    Ok(Threads { threads })
}

pub(crate) fn read(ctx: &mut Ctx<'_>, input: ReadThread) -> Result<ThreadMessages, EngineError> {
    let me = party(ctx)?;
    if !takes_part(ctx.db, &input.thread, &me)? {
        // The owner may read any thread; a role learns nothing about one it is not in.
        if !is_owner(&me) {
            return Err(not_in(&input.thread));
        }
        if !thread_exists(ctx.db, &input.thread)? {
            return Err(EngineError::not_found(format!("There is no thread {}.", input.thread)));
        }
    }
    let limit = input.limit.unwrap_or(READ_DEFAULT);
    if !(1..=READ_MAX).contains(&limit) {
        return Err(EngineError::bad_input("limit", format!("limit must be from 1 to {READ_MAX}.")));
    }
    type Row = (String, i64, String, Option<String>, Option<u32>, String, String, String, Option<String>, Option<String>, i64);
    let map = |r: &rusqlite::Row<'_>| -> rusqlite::Result<Row> {
        Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?, r.get(10)?))
    };
    const COLUMNS: &str = "id, seq, from_party, from_binding, from_epoch, kind, body, refs, reply_to, corrects, posted_at";
    let (mut rows, more): (Vec<Row>, bool) = match &input.key {
        // The caller's own message by its key, after an unknown outcome (M3).
        Some(key) => {
            let found = ctx
                .db
                .query_row(
                    &format!("SELECT {COLUMNS} FROM crew_message WHERE thread = ?1 AND from_party = ?2 AND key = ?3"),
                    params![input.thread, me, key],
                    map,
                )
                .optional()
                .internal()?;
            (found.into_iter().collect(), false)
        }
        None => {
            let mut rows: Vec<Row> = ctx
                .db
                .prepare(&format!("SELECT {COLUMNS} FROM crew_message WHERE thread = ?1 AND seq > ?2 ORDER BY seq LIMIT ?3"))
                .and_then(|mut stmt| {
                    stmt.query_map(params![input.thread, input.after.unwrap_or(0) as i64, i64::from(limit) + 1], map)?.collect()
                })
                .internal()?;
            let more = rows.len() > limit as usize;
            rows.truncate(limit as usize);
            (rows, more)
        }
    };
    // Delivered: the first read that returns a message to its recipient, with the binding that fetched it.
    let now = ctx.now_unix();
    for row in &rows {
        ctx.db
            .execute(
                "UPDATE crew_message_state SET delivered_at = ?3, delivered_binding = ?4
                 WHERE message = ?1 AND party = ?2 AND delivered_at IS NULL",
                params![row.0, me, now, ctx.caller.binding],
            )
            .internal()?;
    }
    let next_after = more.then(|| rows.last().map(|row| row.1 as u64)).flatten();
    let mut messages = Vec::with_capacity(rows.len());
    for (message, seq, from, from_binding, from_epoch, kind, body, refs, reply_to, corrects, posted_at) in rows.drain(..) {
        let states = ctx
            .db
            .prepare(
                "SELECT party, delivered_at, delivered_binding, read_at FROM crew_message_state WHERE message = ?1 ORDER BY party",
            )
            .and_then(|mut stmt| {
                stmt.query_map([&message], |r| {
                    Ok(MessageState {
                        party: r.get(0)?,
                        delivered_at: r.get::<_, Option<i64>>(1)?.map(rfc3339),
                        delivered_binding: r.get(2)?,
                        read_at: r.get::<_, Option<i64>>(3)?.map(rfc3339),
                    })
                })?
                .collect()
            })
            .internal()?;
        let kind: MessageKind = serde_json::from_value(serde_json::Value::String(kind)).internal()?;
        let refs: Vec<MessageRef> = serde_json::from_str(&refs).internal()?;
        messages.push(MessageShown {
            message,
            seq: seq as u64,
            from,
            from_binding,
            from_epoch,
            kind,
            body,
            refs,
            reply_to,
            corrects,
            posted_at: rfc3339(posted_at),
            states,
        });
    }
    Ok(ThreadMessages { thread: input.thread, messages, next_after })
}

pub(crate) fn mark_read(ctx: &mut Ctx<'_>, input: MarkRead) -> Result<MarkedRead, EngineError> {
    let me = party(ctx)?;
    participant(ctx.db, &input.thread, &me)?;
    let Some((through, _)) = message_in(ctx.db, &input.thread, &input.through)? else {
        return Err(EngineError::bad_input("through", format!("through must be a message in this thread; {} is not.", input.through)));
    };
    // Every unread message to the caller up to `through`; one already read stays as it was (M11).
    let moved = ctx
        .db
        .execute(
            "UPDATE crew_message_state SET read_at = ?4 WHERE party = ?2 AND read_at IS NULL
               AND message IN (SELECT id FROM crew_message WHERE thread = ?1 AND seq <= ?3)",
            params![input.thread, me, through, ctx.now_unix()],
        )
        .internal()?;
    let read_through: i64 = ctx
        .db
        .query_row(
            "SELECT COALESCE(MAX(m.seq), 0) FROM crew_message_state s JOIN crew_message m ON m.id = s.message
             WHERE m.thread = ?1 AND s.party = ?2 AND s.read_at IS NOT NULL",
            params![input.thread, me],
            |r| r.get(0),
        )
        .internal()?;
    Ok(MarkedRead { read_through: read_through as u64, moved: moved > 0 })
}

/// The parties an event about a thread names, for the stream's filter: `with` for `thread.opened`, `from` and
/// `to` for `thread.posted`.
pub(crate) fn thread_parties(data: &serde_json::Value) -> HashSet<&str> {
    let mut parties = HashSet::new();
    for field in ["with", "to"] {
        if let Some(list) = data.get(field).and_then(|v| v.as_array()) {
            parties.extend(list.iter().filter_map(|v| v.as_str()));
        }
    }
    if let Some(from) = data.get("from").and_then(|v| v.as_str()) {
        parties.insert(from);
    }
    parties
}

/// Who reads the event log, for what it may see (plan §3.14.5). Cursors stay global: a filtered page skips events.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Audience {
    /// The owner: every event.
    Owner,
    /// A live binding: thread events of its own threads, authority events about its own role, and no claim codes.
    Binding { binding: String, party: String },
    /// A caller that presented no credential, such as `app:observer`: no thread or authority events, and no claim codes.
    Unauthenticated,
}

impl Audience {
    pub(crate) fn of(db: &Connection, caller: &Caller) -> Result<Self, EngineError> {
        Ok(match (&caller.binding, party_of(db, caller)?) {
            (Some(binding), Some(party)) => Audience::Binding { binding: binding.clone(), party },
            (None, Some(_)) => Audience::Owner,
            _ => Audience::Unauthenticated,
        })
    }

    /// Whether this reader is shown `event`.
    pub fn sees(&self, event: &marlotte_engine_api::Event) -> bool {
        let thread = event.kind.starts_with("thread.");
        // Authority events name the role they are about: a binding sees its own role's (A-011).
        let authority = event.kind.starts_with("authority.");
        match self {
            Audience::Owner => true,
            Audience::Unauthenticated => !thread && !authority,
            Audience::Binding { party, .. } if thread => thread_parties(&event.data).contains(party.as_str()),
            Audience::Binding { party, .. } if authority => event.data["role"]["id"].as_str() == Some(party.as_str()),
            Audience::Binding { .. } => event.kind != "crew.claimed",
        }
    }

    /// `event` as this reader is shown it, when that differs: a pending claim's code goes to the owner only
    /// (review F2). A binding is not shown `crew.claimed` at all.
    pub fn redacted(&self, event: &marlotte_engine_api::Event) -> Option<marlotte_engine_api::Event> {
        if *self != Audience::Owner && event.kind == "authority.used" && event.data.pointer("/subject/input/code").is_some() {
            let mut redacted = event.clone();
            super::authority::hide_bind_code(&mut redacted.data["subject"]);
            return Some(redacted);
        }
        if *self == Audience::Owner || event.kind != "crew.claimed" {
            return None;
        }
        let mut event = event.clone();
        if let Some(data) = event.data.as_object_mut() {
            data.remove("code");
        }
        Some(event)
    }

    /// Whether `event` ends this reader's binding: it was replaced or released.
    pub fn ended_by(&self, event: &marlotte_engine_api::Event) -> bool {
        let Audience::Binding { binding, .. } = self else { return false };
        let named = |field: &str| event.data.get(field).and_then(|v| v.as_str()) == Some(binding.as_str());
        (event.kind == "crew.bound" && named("replaced")) || (event.kind == "crew.released" && named("binding"))
    }

    /// The binding this reader holds, if it is one.
    pub fn binding(&self) -> Option<&str> {
        match self {
            Audience::Binding { binding, .. } => Some(binding),
            _ => None,
        }
    }
}

/// Records `crew.listening` for `binding` in its own transaction.
pub(crate) fn record_listening(
    conn: &mut Connection,
    now: time::OffsetDateTime,
    binding: &str,
    listening: bool,
) -> Result<marlotte_engine_api::Event, EngineError> {
    let (role, title): (String, String) = conn
        .query_row(
            "SELECT r.id, r.title FROM crew_binding b JOIN crew_role r ON r.id = b.role WHERE b.id = ?1",
            [binding],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .internal()?;
    let tx = conn.transaction().internal()?;
    // The event log is swept. Keep transition times with the same commit as
    // the event so a quiet binding survives retention and an unclean restart.
    let key = |field: &str| format!("crew.{binding}.{field}");
    let at = crate::clock::unix(now);
    if listening && crate::store::meta(&tx, &key("opened"))? == 1 {
        crate::store::set_meta(&tx, &key("reconnect"), at)?;
    }
    // A close, including startup repair of a legacy stream, proves a prior open.
    crate::store::set_meta(&tx, &key("opened"), 1)?;
    crate::store::set_meta(&tx, &key("listening"), i64::from(listening))?;
    crate::store::set_meta(&tx, &key("changed"), at)?;
    let data = marlotte_engine_api::ListeningData { role: role_ref(&role, &title), binding: binding.to_owned(), listening };
    let event = crate::events::emit(&tx, now, marlotte_engine_api::CREW_LISTENING, 1, None, &data)?;
    tx.commit().internal()?;
    Ok(event)
}

/// On start, no stream is open: records `listening: false` once for each binding last recorded as listening.
pub(crate) fn nobody_listening(conn: &mut Connection, now: time::OffsetDateTime) -> Result<(), EngineError> {
    // Older builds kept only events. A close proves an earlier open even
    // if its matching open was swept. Never infer an unavailable timestamp.
    let tx = conn.transaction().internal()?;
    tx.execute_batch(
        "WITH legacy AS (
             SELECT b.id AS binding, e.seq, e.at, json_extract(e.data,'$.listening') AS opened,
                    row_number() OVER (PARTITION BY b.id ORDER BY e.seq) AS position
             FROM events e JOIN crew_binding b ON b.id=json_extract(e.data,'$.binding')
             WHERE e.type='crew.listening' AND b.ended_at IS NULL
               AND NOT EXISTS (SELECT 1 FROM meta WHERE key='crew.'||b.id||'.opened')
         ), latest AS (
             SELECT binding, max(seq) AS last_seq,
                    max(CASE WHEN opened=1 AND position>1 THEN seq END) AS reconnect_seq
             FROM legacy GROUP BY binding
         )
         INSERT OR IGNORE INTO meta(key,value)
         SELECT 'crew.'||binding||'.opened',1 FROM latest
         UNION ALL SELECT 'crew.'||binding||'.changed',at FROM latest JOIN events ON seq=last_seq
         UNION ALL SELECT 'crew.'||binding||'.reconnect',at FROM latest JOIN events ON seq=reconnect_seq;"
    ).internal()?;
    tx.commit().internal()?;
    let mut listening: Vec<String> = conn
        .prepare(
            "SELECT json_extract(data, '$.binding') FROM events
             WHERE seq IN (SELECT MAX(seq) FROM events WHERE type = 'crew.listening' GROUP BY json_extract(data, '$.binding'))
               AND json_extract(data, '$.listening') = 1
             ORDER BY seq",
        )
        .and_then(|mut stmt| stmt.query_map([], |r| r.get(0))?.collect())
        .internal()?;
    // Include streams whose last event was swept. Retain event order for older stores.
    let swept: Vec<String> = conn.prepare(
        "SELECT b.id FROM crew_binding b JOIN meta m ON m.key='crew.' || b.id || '.listening'
         WHERE m.value=1 ORDER BY b.rowid"
    ).and_then(|mut stmt| stmt.query_map([], |r| r.get(0))?.collect()).internal()?;
    for binding in swept {
        if !listening.contains(&binding) {
            listening.push(binding);
        }
    }
    for binding in listening {
        record_listening(conn, now, &binding, false)?;
    }
    Ok(())
}

mod holder;
pub(crate) use holder::post_to_holder;

#[cfg(test)]
mod guarded_post;
