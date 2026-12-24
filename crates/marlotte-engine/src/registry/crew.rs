//! Crew registration's owner token, credential checks and operations; see [`super`].

mod owner_files;

use std::collections::HashMap;
use std::path::Path;

use marlotte_engine_api::{
    BindClaim, Bound, BoundData, Caller, CallerKind, ClaimRole, Claimed, ClaimedData, Credential, EngineError,
    ErrorCode, Grants, ListRoles, PendingClaim, Permission, Preset, Ref, RegisterRole, Registered, ReleaseBinding,
    OwnerReplacedData, Released, ReleasedData, RoleHolder, RoleShown, Roles, CREW_BOUND, CREW_CLAIMED,
    CREW_OWNER_REPLACED, CREW_RELEASED, PRESETS,
};
use rusqlite::{params, Connection, OptionalExtension};

use crate::clock::{rfc3339, unix};
use crate::engine::Ctx;
use super::threads::Audience;
use crate::ids::ulid;
use crate::store::Internal;

use super::sha256_hex;

/// Check the selected home before chmod, lock acquisition, or opening the store.
/// Parent aliases such as macOS /tmp are permitted. The selected directory itself must be real.
pub fn check_home(home: &Path) -> Result<(), EngineError> {
    let path: std::path::PathBuf = home.components().collect();
    match std::fs::symlink_metadata(path) {
        Ok(info) if info.is_dir() => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        _ => Err(EngineError::internal("Choose a real Engine home directory, not a link or file.")),
    }
}

/// The owner token's file in the home.
#[cfg(test)]
pub(crate) const OWNER_TOKEN: &str = "private/owner.token";

/// At most this many refusal receipts a minute for one presented token, and for all tokens of one pool together
/// (K5). Counted per clock minute, so up to 120 across a turn. Past either, the call is still refused, without a receipt. Each pool has its own total, so a flood of
/// unknown tokens cannot crowd out the receipt a replaced holder reconciles by, or a wrong owner token's.
const RECEIPTS_PER_TOKEN_PER_MINUTE: u32 = 5;
const RECEIPTS_PER_POOL_PER_MINUTE: u32 = 60;

/// A new owner token: 32 random bytes, as 64 hex digits.
pub(crate) fn new_token() -> Result<String, EngineError> {
    let mut bytes = [0u8; 32];
    getrandom::getrandom(&mut bytes).map_err(|e| EngineError::internal(format!("The system random source failed: {e}.")))?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

fn now_unix() -> i64 {
    time::OffsetDateTime::now_utc().unix_timestamp()
}

/// Writes the owner row for `token`, inside schema 5's migration transaction.
pub(crate) fn insert_owner(tx: &Connection, token: &str) -> rusqlite::Result<()> {
    tx.execute(
        "INSERT INTO crew_owner (singleton, token_sha256, made_at) VALUES (1, ?1, ?2)",
        params![sha256_hex(token.as_bytes()), now_unix()],
    )
    .map(drop)
}

/// After migration, including starts already at schema 7: writes the token the migration made, or, when the owner row is missing
/// (a store upgraded before it existed), `owner.token` is missing, or they disagree (a start that stopped between
/// the commit and the file, or a file someone changed), makes a new token, replaces the row and writes the file.
/// The old hash is gone from that commit on. Without a matching row and file the Engine does not open, so a store
/// is never left without an owner. The file is compared trimmed, so an editor's trailing newline is not a change.
///
/// Every replacement is kept in `crew_owner_replaced` and announced as `crew.owner_replaced` in the same commit,
/// and the reason is returned for marlotte-fleetd to log. This guards against mix-ups, such as a file restored
/// from another home or edited by hand. It does not stop code running as the same macOS user, which can read the
/// token or delete the file and restart the Engine to be given a new one (K6 stays open).
pub(crate) fn settle_owner(conn: &Connection, home: &Path, made: Option<String>) -> Result<Option<&'static str>, EngineError> {
    let files = owner_files::OwnerFiles::open(home)?;
    let private = files.private()?;
    let legacy = files.legacy()?;
    if let Some(token) = made {
        files.install(token.as_bytes())?;
        files.finish()?;
        return Ok(None);
    }
    let row: Option<String> = conn
        .query_row("SELECT token_sha256 FROM crew_owner WHERE singleton = 1", [], |r| r.get(0))
        .optional()
        .internal()?;
    // The database identifies the current owner, including after a rollback.
    // A matching private file wins if a prior move stopped before cleanup.
    if let Some(expected) = &row {
        let matches = |file: &[u8]| sha256_hex(file.trim_ascii()) == *expected;
        if private.as_deref().is_some_and(matches) {
            files.finish()?;
            return Ok(None);
        }
        if let Some(file) = legacy.as_deref().filter(|file| matches(file)) {
            files.install(file.trim_ascii())?;
            files.finish()?;
            return Ok(None);
        }
    }
    let reason = if row.is_none() { "no_row" } else if private.is_none() && legacy.is_none() { "no_file" } else { "mismatch" };
    let token = new_token()?;
    let now = time::OffsetDateTime::now_utc();
    let tx = conn.unchecked_transaction().internal()?;
    tx.execute(
        "INSERT INTO crew_owner (singleton, token_sha256, made_at) VALUES (1, ?1, ?2)
         ON CONFLICT (singleton) DO UPDATE SET token_sha256 = excluded.token_sha256, made_at = excluded.made_at",
        params![sha256_hex(token.as_bytes()), unix(now)],
    )
    .internal()?;
    tx.execute("INSERT INTO crew_owner_replaced (at, reason) VALUES (?1, ?2)", params![unix(now), reason]).internal()?;
    crate::events::emit(&tx, now, CREW_OWNER_REPLACED, 1, None, &OwnerReplacedData { reason: reason.to_owned() })?;
    tx.commit().internal()?;
    files.install(token.as_bytes())?;
    files.finish()?;
    Ok(Some(reason))
}

/// A presented credential that proves nothing, and the receipt's caller.
pub(crate) struct Refusal {
    pub error: EngineError,
    pub caller: Caller,
    /// The presented token's hash, for the receipt bound.
    pub token_sha256: String,
    /// The bound's pool: the refusal's reason.
    pub pool: &'static str,
}

fn refused(reason: &'static str, message: String, caller: Caller, token_sha256: &str) -> Refusal {
    Refusal {
        error: EngineError::new(ErrorCode::Forbidden, message).with("reason", reason),
        caller: Caller { credential: None, ..caller },
        token_sha256: token_sha256.to_owned(),
        pool: reason,
    }
}

/// The caller a presented credential proves, checked against the store: the owner with every grant,
/// `crew.roles` and `crew.bind` among them, or a live binding as `<role>@<ship>` with a binding's grants. `None` when nothing was presented.
pub(crate) fn resolve(conn: &Connection, caller: &Caller) -> Result<Option<Caller>, Refusal> {
    let Some(credential) = &caller.credential else { return Ok(None) };
    let internal = |e: EngineError, hash: &str| Refusal {
        error: e,
        caller: Caller { credential: None, ..caller.clone() },
        token_sha256: hash.to_owned(),
        pool: "internal",
    };
    match credential {
        Credential::Owner { token_sha256 } => {
            let row: Option<String> = conn
                .query_row("SELECT token_sha256 FROM crew_owner WHERE singleton = 1", [], |r| r.get(0))
                .optional()
                .internal()
                .map_err(|e| internal(e, token_sha256))?;
            if row.as_ref() != Some(token_sha256) {
                // The receipt names no one: a token that failed to prove the owner is not the owner.
                return Err(refused(
                    "unknown_owner_token",
                    "That owner token is not this Engine's. Reopen the app to reconnect.".to_owned(),
                    Caller { id: "unauthenticated".to_owned(), ..caller.clone() },
                    token_sha256,
                ));
            }
            Ok(Some(Caller {
                kind: CallerKind::Person,
                id: "owner".to_owned(),
                authenticated: true,
                grants: Grants::owner(),
                credential: None,
                ..caller.clone()
            }))
        }
        Credential::Binding { token_sha256 } => {
            let row: Option<(String, u32, Option<i64>, String, String)> = conn
                .query_row(
                    "SELECT b.id, b.epoch, b.ended_at, r.name, r.ship FROM crew_binding b JOIN crew_role r ON r.id = b.role
                     WHERE b.token_sha256 = ?1",
                    [token_sha256],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
                )
                .optional()
                .internal()
                .map_err(|e| internal(e, token_sha256))?;
            let Some((binding, epoch, ended_at, name, ship)) = row else {
                return Err(refused(
                    "unknown_binding",
                    "That binding token matches no binding. Claim the role with crew.claim and ask the owner to bind it.".to_owned(),
                    caller.clone(),
                    token_sha256,
                ));
            };
            let mut bound = Caller {
                kind: CallerKind::Agent,
                id: format!("{name}@{ship}"),
                binding: Some(binding),
                epoch: Some(epoch),
                grants: Grants::binding(),
                credential: None,
                ..caller.clone()
            };
            // Only First mate reads what the owner reports. Its role's authorization decides past this gate.
            if super::is_first_mate(&bound) {
                bound.grants = bound.grants.iter().chain([Permission::ReportsRead]).collect();
            }
            if ended_at.is_some() {
                return Err(refused("binding_ended", ended_message(&bound), Caller { grants: Grants::none(), ..bound }, token_sha256));
            }
            Ok(Some(bound))
        }
    }
}

fn ended_message(caller: &Caller) -> String {
    format!(
        "The binding {} for {} has ended, so its token no longer works. Claim the role again with crew.claim.",
        caller.binding.as_deref().unwrap_or_default(),
        caller.id
    )
}

/// Inside every call's write transaction: a binding caller's binding must still be live, so a call that commits
/// after a replacing bind is refused, and one that commits before it is not (plan §3.13.2).
pub(crate) fn still_live(tx: &Connection, caller: &Caller) -> Result<(), EngineError> {
    let Some(binding) = &caller.binding else { return Ok(()) };
    let live: bool = tx
        .query_row("SELECT ended_at IS NULL FROM crew_binding WHERE id = ?1 AND epoch = ?2", params![binding, caller.epoch], |r| r.get(0))
        .optional()
        .internal()?
        .unwrap_or(false);
    if live {
        Ok(())
    } else {
        Err(EngineError::new(ErrorCode::Forbidden, ended_message(caller)).with("reason", "binding_ended"))
    }
}

/// Refuses an asserted caller whose id, `name@ship`, names a role registered in that Ship: only a binding speaks
/// for a registered role (plan C1, applied to every operation in the crew build). `crew.roles` and `crew.claim`
/// stay open, since they are how a session gets a binding. Checked in the write transaction, so a role registered
/// while the call waited counts. Asserted ids that name no registered role work as before.
pub(crate) fn not_a_registered_role(tx: &Connection, caller: &Caller, op: &str) -> Result<(), EngineError> {
    if caller.authenticated || caller.binding.is_some() || op == "crew.roles" || op == "crew.claim" {
        return Ok(());
    }
    let Some((name, ship)) = caller.id.split_once('@') else { return Ok(()) };
    let registered: bool = tx
        // In any case: `First-Mate@Marlotte` reads as the role to a person, so it is refused like the slug.
        .query_row(
            "SELECT EXISTS (SELECT 1 FROM crew_role WHERE ship = ?1 COLLATE NOCASE AND name = ?2 COLLATE NOCASE)",
            params![ship, name],
            |r| r.get(0),
        )
        .internal()?;
    if !registered {
        return Ok(());
    }
    Err(EngineError::new(
        ErrorCode::Forbidden,
        format!(
            "{} is the {name} role registered in Ship {ship}, so a caller cannot just name it. Claim the role with \
             crew.claim, have the owner bind the claim, then call with the binding token.",
            caller.id
        ),
    )
    .with("reason", "role_registered"))
}

/// Counts refusal receipts per minute, so a flood of bad tokens cannot fill the store (K5).
#[derive(Default)]
pub(crate) struct RefusalBound {
    minute: i64,
    per_pool: HashMap<&'static str, u32>,
    per_token: HashMap<String, u32>,
}

/// Which cap stopped a refusal's receipt, in words for the error's `receipt` detail.
pub(crate) struct Capped(String);

impl std::fmt::Display for Capped {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl RefusalBound {
    /// Whether a refusal in `pool` for `token_sha256` at `now` (unix seconds) may leave a receipt, counting it if
    /// so; if not, the cap that was reached.
    pub(crate) fn admit(&mut self, pool: &'static str, token_sha256: &str, now: i64) -> Result<(), Capped> {
        let minute = now.div_euclid(60);
        if minute != self.minute {
            *self = Self { minute, ..Self::default() };
        }
        let count = self.per_token.entry(token_sha256.to_owned()).or_default();
        if *count >= RECEIPTS_PER_TOKEN_PER_MINUTE {
            return Err(Capped(format!("capped at {RECEIPTS_PER_TOKEN_PER_MINUTE} refusals a minute for this token")));
        }
        let total = self.per_pool.entry(pool).or_default();
        if *total >= RECEIPTS_PER_POOL_PER_MINUTE {
            return Err(Capped(format!("capped at {RECEIPTS_PER_POOL_PER_MINUTE} {pool} refusals a minute")));
        }
        *count += 1;
        *total += 1;
        Ok(())
    }
}

// ---- Operations ----

const TEXT_MAX: usize = 200;

/// A Ship or role name: a lowercase slug of letters, digits and hyphens, at most 64, not starting or ending with
/// a hyphen. The store holds the same rule.
pub(crate) fn slug(field: &str, value: &str) -> Result<(), EngineError> {
    let ok = (1..=64).contains(&value.len())
        && value.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        && !value.starts_with('-')
        && !value.ends_with('-');
    if ok {
        Ok(())
    } else {
        Err(EngineError::bad_input(
            field,
            format!("{field} must be a lowercase name of letters, digits and hyphens, at most 64, such as first-mate."),
        ))
    }
}

pub(crate) fn text(field: &str, value: &str) -> Result<(), EngineError> {
    if value.trim().is_empty() || value.chars().count() > TEXT_MAX || value.chars().any(char::is_control) {
        return Err(EngineError::bad_input(field, format!("{field} must be text of 1 to {TEXT_MAX} characters on one line.")));
    }
    Ok(())
}

fn token_hash(field: &str, value: &str) -> Result<(), EngineError> {
    if value.len() == 64 && value.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) {
        Ok(())
    } else {
        Err(EngineError::bad_input(field, format!("{field} must be the sha256 of your token, as 64 lowercase hex digits.")))
    }
}

/// The code a person compares: the first 8 hex digits of the token's hash, as `7F3A-91C2`.
pub(crate) fn code(token_sha256: &str) -> String {
    let upper = token_sha256[..8].to_ascii_uppercase();
    format!("{}-{}", &upper[..4], &upper[4..])
}

pub(crate) fn caller_name(caller: &Caller) -> String {
    format!("{}:{}", caller.kind.as_str(), caller.id)
}

pub(crate) fn role_ref(id: &str, title: &str) -> Ref {
    Ref { kind: "role".to_owned(), id: id.to_owned(), title: Some(title.to_owned()) }
}

pub(crate) fn roles(ctx: &mut Ctx<'_>, input: ListRoles) -> Result<Roles, EngineError> {
    if let Some(scope) = &input.scope {
        slug("scope.ship", &scope.ship)?;
    }
    let ship = input.scope.map(|s| s.ship);
    // A pending claim's code is the one check the owner makes by eye, so no one else is shown it (review F2).
    let owner = Audience::of(ctx.db, ctx.caller)? == Audience::Owner;
    let found: Vec<(String, String, String, String)> = ctx
        .db
        .prepare("SELECT id, ship, name, title FROM crew_role WHERE ?1 IS NULL OR ship = ?1 ORDER BY ship, name")
        .and_then(|mut stmt| stmt.query_map([&ship], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?.collect())
        .internal()?;
    let mut roles = Vec::with_capacity(found.len());
    for (id, ship, name, title) in found {
        let holder = ctx
            .db
            .query_row(
                "SELECT id, epoch, provider, harness, label, bound_at FROM crew_binding WHERE role = ?1 AND ended_at IS NULL",
                [&id],
                |r| {
                    Ok(RoleHolder {
                        binding: r.get(0)?,
                        epoch: r.get(1)?,
                        provider: r.get(2)?,
                        harness: r.get(3)?,
                        label: r.get(4)?,
                        since: rfc3339(r.get(5)?),
                    })
                },
            )
            .optional()
            .internal()?;
        let candidates: Vec<PendingClaim> = ctx
            .db
            .prepare(&format!(
                "SELECT id, token_sha256, provider, harness, label, claimed_at FROM crew_claim
                 WHERE role = ?1 AND state = 'pending' AND EXISTS (
                     SELECT 1 FROM authority_request q WHERE q.kind='bind' AND q.claim=crew_claim.id
                       AND q.role=crew_claim.role AND q.state='pending' AND (q.not_after IS NULL OR q.not_after>?2)
                       AND {}
                 ) ORDER BY claimed_at, id",
                super::authority::CURRENT_HOLDER,
            ))
            .and_then(|mut stmt| {
                stmt.query_map(rusqlite::params![id, ctx.now_unix()], |r| {
                    Ok(PendingClaim {
                        claim: r.get(0)?,
                        code: if owner { Some(code(&r.get::<_, String>(1)?)) } else { None },
                        provider: r.get(2)?,
                        harness: r.get(3)?,
                        label: r.get(4)?,
                        claimed_at: rfc3339(r.get(5)?),
                    })
                })?
                .collect()
            })
            .internal()?;
        let mut claims = Vec::new();
        for candidate in candidates {
            if super::authority::preview::visible(ctx.db, &candidate.claim, &id, ctx.now_unix())? {
                claims.push(candidate);
            }
        }
        roles.push(RoleShown { role: role_ref(&id, &title), ship, name, holder, claims });
    }
    let presets = input.presets.filter(|p| *p).map(|_| {
        PRESETS.iter().map(|(name, title)| Preset { name: (*name).to_owned(), title: (*title).to_owned() }).collect()
    });
    Ok(Roles { roles, presets })
}

pub(crate) fn register(ctx: &mut Ctx<'_>, input: RegisterRole) -> Result<Registered, EngineError> {
    slug("scope.ship", &input.scope.ship)?;
    slug("role", &input.role)?;
    text("title", &input.title)?;
    let exists: bool = ctx
        .db
        .query_row("SELECT EXISTS (SELECT 1 FROM crew_role WHERE ship = ?1 AND name = ?2)", [&input.scope.ship, &input.role], |r| r.get(0))
        .internal()?;
    if exists {
        return Err(EngineError::refused(
            "role_exists",
            format!("{} already has a role called {}. Roles are kept for the Ship's life.", input.scope.ship, input.role),
        ));
    }
    let id = format!("cr_{}", ulid(ctx.now));
    ctx.db
        .execute(
            "INSERT INTO crew_role (id, ship, name, title, registered_by, registered_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![id, input.scope.ship, input.role, input.title, caller_name(ctx.caller), ctx.now_unix()],
        )
        .internal()?;
    Ok(Registered { role: id })
}

pub(crate) fn claim(ctx: &mut Ctx<'_>, input: ClaimRole) -> Result<Claimed, EngineError> {
    record_claim(ctx, input, false)
}

/// Only app main on an explicit owner launch may attest its own generated credential.
/// An ordinary claim, even one submitted by the owner, has no launch attestation.
pub(crate) fn claim_hosted(ctx: &mut Ctx<'_>, input: ClaimRole) -> Result<Claimed, EngineError> {
    if !super::authority::is_owner(ctx.caller) {
        return Err(super::authority::owner_only("crew.claim_hosted"));
    }
    record_claim(ctx, input, true)
}

/// A lookup is never a second attempt. Resolve the original launch even after
/// retirement, then read its effective outcome through authority.requests.
pub(crate) fn lookup_hosted(
    ctx: &mut Ctx<'_>,
    input: marlotte_engine_api::FindHostedLaunch,
) -> Result<marlotte_engine_api::HostedLaunch, EngineError> {
    if !super::authority::is_owner(ctx.caller) {
        return Err(super::authority::owner_only("crew.lookup_hosted"));
    }
    slug("scope.ship", &input.scope.ship)?;
    slug("role", &input.role)?;
    token_hash("token_sha256", &input.token_sha256)?;
    let mut stmt = ctx.db.prepare(
        "SELECT c.id,q.id,json_type(q.facts,'$.hosted') IS 'true'
         FROM crew_claim c JOIN crew_role r ON r.id=c.role
         JOIN authority_request q ON q.claim=c.id
         WHERE r.ship=?1 AND r.name=?2 AND c.token_sha256=?3
           AND q.kind='bind' AND q.role=c.role LIMIT 2"
    ).internal()?;
    let mut rows = stmt.query(params![input.scope.ship, input.role, input.token_sha256]).internal()?;
    let missing = || EngineError::not_found("No unique hosted launch was found. The launch outcome remains unknown.");
    let row = rows.next().internal()?.ok_or_else(missing)?;
    if !row.get::<_,bool>(2).internal()? {
        return Err(missing());
    }
    let ids = marlotte_engine_api::HostedLaunch {
        claim: row.get(0).internal()?,
        request: row.get(1).internal()?,
    };
    if rows.next().internal()?.is_some() {
        return Err(missing());
    }
    Ok(ids)
}

fn record_claim(ctx: &mut Ctx<'_>, input: ClaimRole, hosted: bool) -> Result<Claimed, EngineError> {
    slug("scope.ship", &input.scope.ship)?;
    slug("role", &input.role)?;
    text("provider", &input.provider)?;
    text("harness", &input.harness)?;
    text("label", &input.label)?;
    token_hash("token_sha256", &input.token_sha256)?;
    let role: Option<(String, String)> = ctx
        .db
        .query_row("SELECT id, title FROM crew_role WHERE ship = ?1 AND name = ?2", [&input.scope.ship, &input.role], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .optional()
        .internal()?;
    let Some((role, title)) = role else {
        return Err(EngineError::not_found(format!(
            "{} has no role called {}. The owner registers roles with crew.register.",
            input.scope.ship, input.role
        )));
    };
    let used: bool = ctx
        .db
        .query_row(
            "SELECT EXISTS (SELECT 1 FROM crew_claim WHERE token_sha256 = ?1)
                 OR EXISTS (SELECT 1 FROM crew_binding WHERE token_sha256 = ?1)",
            [&input.token_sha256],
            |r| r.get(0),
        )
        .internal()?;
    if used {
        return Err(EngineError::refused("token_used", "That token was already used. Make a new token for each claim."));
    }
    let now = ctx.now_unix();
    // A pending claim expires at the next claim for the same role (plan §3.13.2).
    ctx.db
        .execute("UPDATE crew_claim SET state = 'expired', decided_at = ?2 WHERE role = ?1 AND state = 'pending'", params![role, now])
        .internal()?;
    let id = format!("cl_{}", ulid(ctx.now));
    ctx.db
        .execute(
            "INSERT INTO crew_claim (id, role, provider, harness, label, token_sha256, claimed_by, claimed_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![id, role, input.provider, input.harness, input.label, input.token_sha256, caller_name(ctx.caller), now],
        )
        .internal()?;
    let code = code(&input.token_sha256);
    let session = serde_json::json!({ "provider": input.provider, "harness": input.harness, "label": input.label });
    ctx.emit(
        CREW_CLAIMED,
        &ClaimedData { claim: id.clone(), role: role_ref(&role, &title), code: code.clone(), provider: input.provider, label: input.label },
    )?;
    // The claim is also a `bind` request for the owner to answer (A-011).
    super::authority::on_claim(ctx, &role, &id, &session, hosted)?;
    Ok(Claimed { claim: id, code })
}

pub(crate) fn bind(ctx: &mut Ctx<'_>, input: BindClaim) -> Result<Bound, EngineError> {
    bind_claim(ctx, &input.claim, Some(&input.code))
}

/// Binds a pending claim: from `crew.bind`, which checks the code the session showed, or from the owner's yes to
/// an attested launch request, which needs none. A role's first binding creates its default authorizations.
pub(crate) fn bind_claim(ctx: &mut Ctx<'_>, claim: &str, code: Option<&str>) -> Result<Bound, EngineError> {
    let input = (claim, code);
    let found: Option<(String, String, String, String, String, String, String)> = ctx
        .db
        .query_row(
            "SELECT c.role, c.provider, c.harness, c.label, c.token_sha256, c.state, r.title
             FROM crew_claim c JOIN crew_role r ON r.id = c.role WHERE c.id = ?1",
            [claim],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?)),
        )
        .optional()
        .internal()?;
    let Some((role, provider, harness, label, token_sha256, state, title)) = found else {
        return Err(EngineError::not_found(format!("There is no claim {claim}.")));
    };
    match state.as_str() {
        "pending" => {}
        "declined" => return Err(EngineError::refused("claim_declined", format!("The claim {claim} was declined."))),
        _ => {
            return Err(EngineError::refused(
                "stale_epoch",
                format!("The claim {claim} was already {state}, so the role has moved on. Ask the session to claim again."),
            ))
        }
    }
    if let Some(given) = input.1 {
        let given: String = given.chars().filter(|c| *c != '-').collect::<String>().to_ascii_uppercase();
        if given != token_sha256[..8].to_ascii_uppercase() {
            return Err(EngineError::refused(
                "code_mismatch",
                format!("That code does not match the claim {claim}. Compare it with the code the session shows."),
            ));
        }
    }
    // A role binding another can't give it more than it holds itself (A-011, Delegation).
    super::authority::check_binder(ctx, &role)?;
    super::authority::check_claim(ctx, claim, &role, code.is_some())?;
    let now = ctx.now_unix();
    let live: Option<String> = ctx
        .db
        .query_row("SELECT id FROM crew_binding WHERE role = ?1 AND ended_at IS NULL", [&role], |r| r.get(0))
        .optional()
        .internal()?;
    // The old binding ends, and its token stops working, in the commit that makes the new one.
    if let Some(old) = &live {
        ctx.db
            .execute("UPDATE crew_binding SET ended_at = ?2, end_reason = 'replaced' WHERE id = ?1", params![old, now])
            .internal()?;
    }
    let epoch: u32 = ctx
        .db
        .query_row("SELECT COALESCE(MAX(epoch), 0) + 1 FROM crew_binding WHERE role = ?1", [&role], |r| r.get(0))
        .internal()?;
    let id = format!("bd_{}", ulid(ctx.now));
    ctx.db
        .execute(
            "INSERT INTO crew_binding (id, role, epoch, claim, token_sha256, provider, harness, label, bound_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, role, epoch, claim, token_sha256, provider, harness, label, now],
        )
        .internal()?;
    ctx.db
        .execute("UPDATE crew_claim SET state = 'bound', decided_at = ?2 WHERE id = ?1", params![claim, now])
        .internal()?;
    crate::store::set_meta(ctx.db, &format!("crew.{id}.changed"), now)?;
    super::authority::on_bound(ctx, &role, claim, live.as_deref())?;
    ctx.emit(CREW_BOUND, &BoundData { role: role_ref(&role, &title), binding: id.clone(), epoch, replaced: live.clone() })?;
    Ok(Bound { binding: id, epoch, replaced: live })
}

pub(crate) fn release(ctx: &mut Ctx<'_>, input: ReleaseBinding) -> Result<Released, EngineError> {
    text("reason", &input.reason)?;
    // Another role's binding is released only with crew.bind on that role, which the authority gate checks.
    if !ctx.caller.grants.allows(Permission::CrewBind) && ctx.caller.binding.as_deref() != Some(input.binding.as_str()) {
        return Err(EngineError::new(
            ErrorCode::Forbidden,
            "Only the binding's holder or the owner can release it.",
        )
        .with("permission", Permission::CrewBind.as_str()));
    }
    let found: Option<(String, String, Option<i64>)> = ctx
        .db
        .query_row(
            "SELECT b.role, r.title, b.ended_at FROM crew_binding b JOIN crew_role r ON r.id = b.role WHERE b.id = ?1",
            [&input.binding],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .internal()?;
    let Some((role, title, ended_at)) = found else {
        return Err(EngineError::not_found(format!("There is no binding {}.", input.binding)));
    };
    if ended_at.is_some() {
        return Err(EngineError::refused("binding_ended", format!("The binding {} has already ended.", input.binding)));
    }
    // A card already superseded before the release must retain that outcome.
    super::authority::preview::retire_changed(ctx)?;
    let now = ctx.now_unix();
    ctx.db
        .execute("UPDATE crew_binding SET ended_at = ?2, end_reason = 'released' WHERE id = ?1", params![input.binding, now])
        .internal()?;
    super::authority::on_binding_ended(ctx, &input.binding)?;
    ctx.emit(CREW_RELEASED, &ReleasedData { role: role_ref(&role, &title), binding: input.binding.clone(), reason: input.reason })?;
    Ok(Released { binding: input.binding, ended_at: rfc3339(now) })
}
