//! `fleet.sqlite`: opening it, its schema, and the rows every operation shares.

use std::fmt::Display;
use std::fs::{self, DirBuilder, File};
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::path::{Path, PathBuf};

use marlotte_engine_api::{Caller, EngineError, Receipt, ReportCounts, Reply};
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use serde_json::Value;
use time::OffsetDateTime;

use crate::ids::ulid;

/// Turns a store or file failure into an `internal` error reply.
pub(crate) trait Internal<T> {
    fn internal(self) -> Result<T, EngineError>;
}

impl<T, E: Display> Internal<T> for Result<T, E> {
    fn internal(self) -> Result<T, EngineError> {
        self.map_err(|e| EngineError::internal(format!("The Engine failed: {e}.")))
    }
}

/// Each entry moves the schema up to its `user_version`, in order. Add to the end; never edit one that shipped.
/// The numbers only go up, and skip [`RESERVED`]. Each migration's SQL is byte-frozen once shipped: the crew
/// build's ledger records the SHA-256 of these exact bytes, so even a whitespace edit refuses every store that ran
/// it as `schema_mismatch`.
#[cfg(not(crew_messaging))]
const MIGRATIONS: &[(u32, &str)] = SHIPPED;

/// The shipped migrations, then the crew-messaging pilot's schema 5, its narratives and ledger at 6, the authority
/// store at 7 (A-011), the crew structure at 8, the Ship's Pages at 9, its rules at 10, and where Pages belong at 11 (all four
/// experimental, their numbers provisional). Only a `crew_messaging` build, for the dogfood Engine and disposable homes, takes a store past 4; a
/// default build stays at 4 and refuses a store at 5 or above. One lineage: each number means the same tables in every build, and when the pilot is
/// promoted the default build takes these same migrations in this order.
#[cfg(crew_messaging)]
const MIGRATIONS: &[(u32, &str)] = &[
    SHIPPED[0],
    SHIPPED[1],
    SHIPPED[2],
    (5, CREW_MESSAGING),
    (LEDGER, NARRATIVES),
    (7, AUTHORITY),
    (8, STRUCTURE),
    (9, PAGES),
    (10, RULES),
    (11, PLACES),
];

/// The migrations every build has.
const SHIPPED: &[(u32, &str)] = &[(1, r#"
CREATE TABLE reports (
    number INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at INTEGER NOT NULL,
    sent_by TEXT,
    note TEXT,
    summary TEXT,
    build_version TEXT,
    build_channel TEXT,
    build_commit TEXT,
    part TEXT,
    voyage TEXT,
    attached TEXT,
    expired_at INTEGER,
    expired_note TEXT
);
CREATE INDEX reports_channel ON reports (build_channel, number);
CREATE INDEX reports_age ON reports (created_at) WHERE expired_at IS NULL;

CREATE TABLE attachments (
    report INTEGER NOT NULL REFERENCES reports (number),
    kind TEXT NOT NULL,
    media_type TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    path TEXT NOT NULL,
    pruned_at INTEGER,
    pruned_note TEXT,
    PRIMARY KEY (report, kind)
);

CREATE TABLE events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    at INTEGER NOT NULL,
    type TEXT NOT NULL,
    v INTEGER NOT NULL,
    voyage TEXT,
    data TEXT NOT NULL
);
CREATE INDEX events_at ON events (at);

CREATE TABLE receipts (
    id TEXT PRIMARY KEY,
    at INTEGER NOT NULL,
    op TEXT NOT NULL,
    v INTEGER,
    caller TEXT NOT NULL,
    outcome TEXT NOT NULL
);
CREATE INDEX receipts_at ON receipts (at);

CREATE TABLE idempotency (
    caller_kind TEXT NOT NULL,
    caller_id TEXT NOT NULL,
    key TEXT NOT NULL,
    op TEXT NOT NULL,
    v INTEGER NOT NULL,
    at INTEGER NOT NULL,
    reply TEXT NOT NULL,
    PRIMARY KEY (caller_kind, caller_id, key)
);
CREATE INDEX idempotency_at ON idempotency (at);

CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE meta (
    key TEXT PRIMARY KEY,
    value INTEGER NOT NULL
);
"#), (2, r#"
-- The call a key was first used for, as canonical JSON, so a repeat with other input is refused.
-- Keys remembered before this have none and are matched on op and v alone.
ALTER TABLE idempotency ADD COLUMN call TEXT;
"#), (4, r#"
-- The Voyage journal (R1). Append-only: kept for the life of the Voyage, never swept. Each row keeps the
-- writer's idempotency key and the canonical call, so a retry is recognised long after the 90-day memory of
-- keys in `idempotency` forgets it.
CREATE TABLE voyage_entries (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    voyage TEXT NOT NULL,
    kind TEXT NOT NULL,
    level TEXT NOT NULL,
    trust TEXT NOT NULL,
    caller_kind TEXT NOT NULL,
    caller_id TEXT NOT NULL,
    occurred_at INTEGER NOT NULL,
    recorded_at INTEGER NOT NULL,
    supersedes TEXT REFERENCES voyage_entries (id),
    refs TEXT NOT NULL,
    body TEXT NOT NULL,
    key TEXT NOT NULL,
    call TEXT NOT NULL,
    UNIQUE (caller_kind, caller_id, key)
);
CREATE INDEX voyage_entries_by_voyage ON voyage_entries (voyage, seq);
CREATE TRIGGER voyage_entries_never_change BEFORE UPDATE ON voyage_entries
BEGIN SELECT RAISE(ABORT, 'Voyage entries are append-only.'); END;
CREATE TRIGGER voyage_entries_never_go BEFORE DELETE ON voyage_entries
BEGIN SELECT RAISE(ABORT, 'Voyage entries are append-only.'); END;
-- INSERT OR REPLACE would delete the row it collides with without firing the trigger above.
CREATE TRIGGER voyage_entries_never_replaced BEFORE INSERT ON voyage_entries
WHEN EXISTS (SELECT 1 FROM voyage_entries WHERE seq = NEW.seq OR id = NEW.id
             OR (caller_kind = NEW.caller_kind AND caller_id = NEW.caller_id AND key = NEW.key))
BEGIN SELECT RAISE(ABORT, 'Voyage entries are append-only.'); END;
"#)];

/// The migration that makes `schema_migrations`, the ledger of what a store holds. From it on, each migration
/// writes its own row in the commit that applies it, and a store's ledger is checked against this build's
/// [`MIGRATIONS`] before anything else (see [`ledger`]). It records what a store holds, never which build made it.
#[cfg(crew_messaging)]
const LEDGER: u32 = 6;

/// Schema 6: the migration ledger, and First mate's narratives about the Ship or a Voyage. Additive; the authority
/// store follows at 7. Narratives are append-only like `voyage_entries`: the newest per subject wins, and each
/// keeps the writer's key and canonical call so a retry is recognised for as long as it exists, and the binding it
/// was written under. The writer is the role (`caller_id`), so a handoff to a new binding changes no lookup.
#[cfg(crew_messaging)]
const NARRATIVES: &str = r#"
CREATE TABLE schema_migrations (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    digest TEXT NOT NULL,
    applied_at TEXT NOT NULL
);
CREATE TABLE narratives (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    subject TEXT NOT NULL,
    caller_kind TEXT NOT NULL,
    caller_id TEXT NOT NULL,
    binding TEXT,
    recorded_at INTEGER NOT NULL,
    basis_seq INTEGER NOT NULL,
    plan_revision INTEGER,
    body TEXT NOT NULL,
    key TEXT NOT NULL,
    call TEXT NOT NULL,
    UNIQUE (caller_kind, caller_id, key)
);
CREATE INDEX narratives_by_subject ON narratives (subject, seq);
CREATE TRIGGER narratives_never_change BEFORE UPDATE ON narratives
BEGIN SELECT RAISE(ABORT, 'Narratives are append-only.'); END;
CREATE TRIGGER narratives_never_go BEFORE DELETE ON narratives
BEGIN SELECT RAISE(ABORT, 'Narratives are append-only.'); END;
CREATE TRIGGER narratives_never_replaced BEFORE INSERT ON narratives
WHEN EXISTS (SELECT 1 FROM narratives WHERE seq = NEW.seq OR id = NEW.id
             OR (caller_kind = NEW.caller_kind AND caller_id = NEW.caller_id AND key = NEW.key))
BEGIN SELECT RAISE(ABORT, 'Narratives are append-only.'); END;
"#;

/// Schema 5, the crew-messaging pilot (crew-messaging plan, §3.13.6 and §3.14.6). Additive: no table before it
/// changes. Roles, claims and bindings are never deleted; ending a binding sets `ended_at` once. Threads, messages
/// and agreements are append-only like `voyage_entries`, and a thread's scope never changes. Tokens are never
/// stored, only their SHA-256.
#[cfg(crew_messaging)]
const CREW_MESSAGING: &str = r#"
-- The owner's credential: one row, its token's hash. marlotte-fleetd writes it when it applies this migration,
-- and replaces it on a start where the row or owner.token is missing or they disagree (plan §3.13.6).
CREATE TABLE crew_owner (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    token_sha256 TEXT NOT NULL CHECK (length(token_sha256) = 64),
    made_at INTEGER NOT NULL
);

-- Each start that replaced the owner token: when and why, never the token or its hash. Kept for good.
CREATE TABLE crew_owner_replaced (
    at INTEGER NOT NULL,
    reason TEXT NOT NULL CHECK (reason IN ('no_row', 'no_file', 'mismatch'))
);
CREATE TRIGGER crew_owner_replaced_never_changes BEFORE UPDATE ON crew_owner_replaced
BEGIN SELECT RAISE(ABORT, 'Owner token replacements are kept as they were written.'); END;
CREATE TRIGGER crew_owner_replaced_never_goes BEFORE DELETE ON crew_owner_replaced
BEGIN SELECT RAISE(ABORT, 'Owner token replacements are kept as they were written.'); END;

-- A role is a slot in a Ship, not a caller: a lowercase slug, unique in the Ship. Kept for the Ship's life.
CREATE TABLE crew_role (
    id TEXT PRIMARY KEY,
    ship TEXT NOT NULL,
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 64 AND name NOT GLOB '*[^a-z0-9-]*'
                              AND name NOT GLOB '-*' AND name NOT GLOB '*-'),
    title TEXT NOT NULL,
    registered_by TEXT NOT NULL,
    registered_at INTEGER NOT NULL,
    UNIQUE (ship, name)
);
CREATE TRIGGER crew_role_never_changes BEFORE UPDATE ON crew_role
BEGIN SELECT RAISE(ABORT, 'Crew roles are never changed or deleted.'); END;
CREATE TRIGGER crew_role_never_goes BEFORE DELETE ON crew_role
BEGIN SELECT RAISE(ABORT, 'Crew roles are never changed or deleted.'); END;
-- INSERT OR REPLACE would delete the row it collides with without firing the triggers above.
CREATE TRIGGER crew_role_never_replaced BEFORE INSERT ON crew_role
WHEN EXISTS (SELECT 1 FROM crew_role WHERE id = NEW.id OR (ship = NEW.ship AND name = NEW.name))
BEGIN SELECT RAISE(ABORT, 'Crew roles are never changed or deleted.'); END;

-- A session's request to hold a role. Grants nothing until the owner binds it. Decided once; never deleted.
-- Its code is the first 8 hex digits of token_sha256, so it is not stored.
CREATE TABLE crew_claim (
    id TEXT PRIMARY KEY,
    role TEXT NOT NULL REFERENCES crew_role (id),
    provider TEXT NOT NULL,
    harness TEXT NOT NULL,
    label TEXT NOT NULL,
    token_sha256 TEXT NOT NULL UNIQUE CHECK (length(token_sha256) = 64),
    claimed_by TEXT NOT NULL,
    claimed_at INTEGER NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'bound', 'declined', 'expired')),
    decided_at INTEGER,
    CHECK ((state = 'pending') = (decided_at IS NULL))
);
CREATE INDEX crew_claim_by_role ON crew_claim (role, state);
CREATE TRIGGER crew_claim_decided_once BEFORE UPDATE ON crew_claim
WHEN OLD.state <> 'pending'
  OR NEW.id IS NOT OLD.id OR NEW.role IS NOT OLD.role OR NEW.provider IS NOT OLD.provider
  OR NEW.harness IS NOT OLD.harness OR NEW.label IS NOT OLD.label OR NEW.token_sha256 IS NOT OLD.token_sha256
  OR NEW.claimed_by IS NOT OLD.claimed_by OR NEW.claimed_at IS NOT OLD.claimed_at
BEGIN SELECT RAISE(ABORT, 'A crew claim is decided once, and nothing else in it changes.'); END;
CREATE TRIGGER crew_claim_never_goes BEFORE DELETE ON crew_claim
BEGIN SELECT RAISE(ABORT, 'Crew claims are never deleted.'); END;
CREATE TRIGGER crew_claim_never_replaced BEFORE INSERT ON crew_claim
WHEN EXISTS (SELECT 1 FROM crew_claim WHERE id = NEW.id OR token_sha256 = NEW.token_sha256)
BEGIN SELECT RAISE(ABORT, 'Crew claims are never deleted.'); END;

-- One holder of one role at one epoch, with the session it declared. At most one live binding per role.
-- Ended once (released or replaced), kept after it ends, never deleted.
CREATE TABLE crew_binding (
    id TEXT PRIMARY KEY,
    role TEXT NOT NULL REFERENCES crew_role (id),
    epoch INTEGER NOT NULL CHECK (epoch >= 1),
    claim TEXT NOT NULL UNIQUE REFERENCES crew_claim (id),
    token_sha256 TEXT NOT NULL UNIQUE CHECK (length(token_sha256) = 64),
    provider TEXT NOT NULL,
    harness TEXT NOT NULL,
    label TEXT NOT NULL,
    bound_at INTEGER NOT NULL,
    ended_at INTEGER,
    end_reason TEXT CHECK (end_reason IN ('released', 'replaced')),
    CHECK ((ended_at IS NULL) = (end_reason IS NULL)),
    UNIQUE (role, epoch)
);
CREATE UNIQUE INDEX crew_binding_one_live ON crew_binding (role) WHERE ended_at IS NULL;
CREATE TRIGGER crew_binding_ends_once BEFORE UPDATE ON crew_binding
WHEN OLD.ended_at IS NOT NULL
  OR NEW.id IS NOT OLD.id OR NEW.role IS NOT OLD.role OR NEW.epoch IS NOT OLD.epoch OR NEW.claim IS NOT OLD.claim
  OR NEW.token_sha256 IS NOT OLD.token_sha256 OR NEW.provider IS NOT OLD.provider OR NEW.harness IS NOT OLD.harness
  OR NEW.label IS NOT OLD.label OR NEW.bound_at IS NOT OLD.bound_at
BEGIN SELECT RAISE(ABORT, 'A crew binding ends once, and nothing else in it changes.'); END;
CREATE TRIGGER crew_binding_never_goes BEFORE DELETE ON crew_binding
BEGIN SELECT RAISE(ABORT, 'Crew bindings are never replaced or deleted.'); END;
CREATE TRIGGER crew_binding_never_replaced BEFORE INSERT ON crew_binding
WHEN EXISTS (SELECT 1 FROM crew_binding WHERE id = NEW.id OR claim = NEW.claim OR token_sha256 = NEW.token_sha256
             OR (role = NEW.role AND (epoch = NEW.epoch OR (ended_at IS NULL AND NEW.ended_at IS NULL))))
BEGIN SELECT RAISE(ABORT, 'Crew bindings are never replaced or deleted.'); END;

-- A conversation, scoped to a Ship or to a Voyage of it. The scope is fixed when it opens.
CREATE TABLE crew_thread (
    id TEXT PRIMARY KEY,
    subject TEXT NOT NULL,
    scope_kind TEXT NOT NULL CHECK (scope_kind IN ('ship', 'voyage')),
    ship TEXT NOT NULL,
    voyage TEXT,
    opened_by TEXT NOT NULL,
    opened_at INTEGER NOT NULL,
    CHECK ((scope_kind = 'voyage') = (voyage IS NOT NULL))
);
CREATE TRIGGER crew_thread_never_changes BEFORE UPDATE ON crew_thread
BEGIN SELECT RAISE(ABORT, 'A thread keeps the scope and subject it opened with.'); END;
CREATE TRIGGER crew_thread_never_goes BEFORE DELETE ON crew_thread
BEGIN SELECT RAISE(ABORT, 'Threads are never deleted.'); END;
CREATE TRIGGER crew_thread_never_replaced BEFORE INSERT ON crew_thread
WHEN EXISTS (SELECT 1 FROM crew_thread WHERE id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'Threads are never deleted.'); END;

-- Who is in a thread: `owner` or a role's id. Fixed when it opens.
CREATE TABLE crew_thread_party (
    thread TEXT NOT NULL REFERENCES crew_thread (id),
    party TEXT NOT NULL,
    PRIMARY KEY (thread, party)
);
CREATE INDEX crew_thread_party_by_party ON crew_thread_party (party, thread);
CREATE TRIGGER crew_thread_party_never_changes BEFORE UPDATE ON crew_thread_party
BEGIN SELECT RAISE(ABORT, 'A thread keeps its participants.'); END;
CREATE TRIGGER crew_thread_party_never_goes BEFORE DELETE ON crew_thread_party
BEGIN SELECT RAISE(ABORT, 'A thread keeps its participants.'); END;
CREATE TRIGGER crew_thread_party_never_replaced BEFORE INSERT ON crew_thread_party
WHEN EXISTS (SELECT 1 FROM crew_thread_party WHERE thread = NEW.thread AND party = NEW.party)
BEGIN SELECT RAISE(ABORT, 'A thread keeps its participants.'); END;

-- Append-only, like voyage_entries. A role's message carries the binding and epoch that sent it, which must be
-- live in the inserting transaction. A correction is a new message with `corrects`.
CREATE TABLE crew_message (
    id TEXT PRIMARY KEY,
    thread TEXT NOT NULL REFERENCES crew_thread (id),
    seq INTEGER NOT NULL CHECK (seq >= 1),
    from_party TEXT NOT NULL,
    from_binding TEXT REFERENCES crew_binding (id),
    from_epoch INTEGER,
    kind TEXT NOT NULL CHECK (kind IN ('message', 'request', 'proposal')),
    body TEXT NOT NULL,
    refs TEXT NOT NULL,
    reply_to TEXT REFERENCES crew_message (id),
    corrects TEXT REFERENCES crew_message (id),
    key TEXT NOT NULL,
    canonical TEXT NOT NULL,
    posted_at INTEGER NOT NULL,
    CHECK ((from_binding IS NULL) = (from_epoch IS NULL)),
    UNIQUE (from_party, key),
    UNIQUE (thread, seq)
);
CREATE TRIGGER crew_message_from_a_live_binding BEFORE INSERT ON crew_message
WHEN NEW.from_binding IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM crew_binding WHERE id = NEW.from_binding AND epoch = NEW.from_epoch AND ended_at IS NULL)
BEGIN SELECT RAISE(ABORT, 'The binding that sent this message has ended.'); END;
CREATE TRIGGER crew_message_never_changes BEFORE UPDATE ON crew_message
BEGIN SELECT RAISE(ABORT, 'Messages are append-only.'); END;
CREATE TRIGGER crew_message_never_goes BEFORE DELETE ON crew_message
BEGIN SELECT RAISE(ABORT, 'Messages are append-only.'); END;
CREATE TRIGGER crew_message_never_replaced BEFORE INSERT ON crew_message
WHEN EXISTS (SELECT 1 FROM crew_message WHERE id = NEW.id OR (thread = NEW.thread AND seq = NEW.seq)
             OR (from_party = NEW.from_party AND key = NEW.key))
BEGIN SELECT RAISE(ABORT, 'Messages are append-only.'); END;

-- Per message and recipient party. Each state is set once: never cleared, moved or deleted.
CREATE TABLE crew_message_state (
    message TEXT NOT NULL REFERENCES crew_message (id),
    party TEXT NOT NULL,
    delivered_at INTEGER,
    delivered_binding TEXT REFERENCES crew_binding (id),
    read_at INTEGER,
    ack TEXT,
    resolve TEXT,
    PRIMARY KEY (message, party)
);
CREATE INDEX crew_message_state_unread ON crew_message_state (party, message) WHERE read_at IS NULL;
CREATE TRIGGER crew_message_state_set_once BEFORE UPDATE ON crew_message_state
WHEN NEW.message IS NOT OLD.message OR NEW.party IS NOT OLD.party
  OR (OLD.delivered_at IS NOT NULL AND NEW.delivered_at IS NOT OLD.delivered_at)
  OR (OLD.delivered_binding IS NOT NULL AND NEW.delivered_binding IS NOT OLD.delivered_binding)
  OR (OLD.read_at IS NOT NULL AND NEW.read_at IS NOT OLD.read_at)
  OR (OLD.ack IS NOT NULL AND NEW.ack IS NOT OLD.ack)
  OR (OLD.resolve IS NOT NULL AND NEW.resolve IS NOT OLD.resolve)
BEGIN SELECT RAISE(ABORT, 'A message state is set once.'); END;
CREATE TRIGGER crew_message_state_never_goes BEFORE DELETE ON crew_message_state
BEGIN SELECT RAISE(ABORT, 'A message state is set once.'); END;
CREATE TRIGGER crew_message_state_never_replaced BEFORE INSERT ON crew_message_state
WHEN EXISTS (SELECT 1 FROM crew_message_state WHERE message = NEW.message AND party = NEW.party)
BEGIN SELECT RAISE(ABORT, 'A message state is set once.'); END;

-- The owner's agreement to a proposal, and the Voyage decision entry it wrote, if any. Append-only.
CREATE TABLE crew_agreement (
    message TEXT PRIMARY KEY REFERENCES crew_message (id),
    agreed_by TEXT NOT NULL,
    agreed_at INTEGER NOT NULL,
    entry TEXT REFERENCES voyage_entries (id)
);
CREATE TRIGGER crew_agreement_never_changes BEFORE UPDATE ON crew_agreement
BEGIN SELECT RAISE(ABORT, 'Agreements are append-only.'); END;
CREATE TRIGGER crew_agreement_never_goes BEFORE DELETE ON crew_agreement
BEGIN SELECT RAISE(ABORT, 'Agreements are append-only.'); END;
CREATE TRIGGER crew_agreement_never_replaced BEFORE INSERT ON crew_agreement
WHEN EXISTS (SELECT 1 FROM crew_agreement WHERE message = NEW.message)
BEGIN SELECT RAISE(ABORT, 'Agreements are append-only.'); END;
"#;

/// Schema 7, the authority store (A-011): authorizations, requests, uses, outcomes, usage, the authority log and
/// each Ship's consequential paths, all additive over 5. Nothing here is deleted. An authorization row changes only
/// by its revocation, once; a mode change, a clamp or a release from hold revokes it and adds a successor that
/// `replaces` it. A request is decided once. Migrating from 5 turns each live binding's permission set into
/// standing authorizations and each claim into a request of kind `bind`, and holds every migrated row, with First
/// mate's defaults beside them, until the owner releases them ([`crate::registry::migrate_authority`]).
#[cfg(crew_messaging)]
const AUTHORITY: &str = r#"
ALTER TABLE receipts ADD COLUMN authorization TEXT;
ALTER TABLE receipts ADD COLUMN rule TEXT;
ALTER TABLE receipts ADD COLUMN owner_channel TEXT;

CREATE TABLE authority_authorization (
    id TEXT PRIMARY KEY,
    role TEXT NOT NULL REFERENCES crew_role (id),
    capability TEXT NOT NULL,
    scope TEXT NOT NULL,
    mode TEXT NOT NULL,
    kind TEXT NOT NULL,
    source TEXT NOT NULL,
    granted_by TEXT NOT NULL,
    parent TEXT REFERENCES authority_authorization (id),
    delegable INTEGER NOT NULL DEFAULT 0 CHECK (delegable IN (0, 1)),
    request TEXT,
    subject_digest TEXT,
    binding TEXT REFERENCES crew_binding (id),
    conditions TEXT,
    not_after INTEGER,
    held INTEGER NOT NULL DEFAULT 0 CHECK (held IN (0, 1)),
    replaces TEXT REFERENCES authority_authorization (id),
    reason TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    revoked_at INTEGER,
    revoked_by TEXT,
    CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
);
CREATE INDEX authority_authorization_by_role ON authority_authorization (role, capability);
CREATE INDEX authority_authorization_by_parent ON authority_authorization (parent);
-- A row's only change is its revocation, once. A mode change, a clamp or a release from hold revokes the row and
-- adds a successor that `replaces` it. Mode, kind and source are checked against the Engine's registry, not here,
-- so a value a later Engine wrote is kept and grants nothing.
CREATE TRIGGER authority_authorization_kept BEFORE UPDATE ON authority_authorization
WHEN OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
  OR NEW.id IS NOT OLD.id OR NEW.role IS NOT OLD.role OR NEW.capability IS NOT OLD.capability
  OR NEW.scope IS NOT OLD.scope OR NEW.mode IS NOT OLD.mode OR NEW.kind IS NOT OLD.kind OR NEW.source IS NOT OLD.source
  OR NEW.granted_by IS NOT OLD.granted_by OR NEW.parent IS NOT OLD.parent OR NEW.delegable IS NOT OLD.delegable
  OR NEW.request IS NOT OLD.request OR NEW.subject_digest IS NOT OLD.subject_digest OR NEW.binding IS NOT OLD.binding
  OR NEW.conditions IS NOT OLD.conditions OR NEW.not_after IS NOT OLD.not_after OR NEW.held IS NOT OLD.held
  OR NEW.replaces IS NOT OLD.replaces OR NEW.reason IS NOT OLD.reason OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'An authorization changes only by its revocation, once.'); END;
CREATE TRIGGER authority_authorization_never_goes BEFORE DELETE ON authority_authorization
BEGIN SELECT RAISE(ABORT, 'Authorizations are never deleted.'); END;

-- A one-time authorization's single use: the primary key refuses a second.
CREATE TABLE authority_consumed (
    authorization TEXT PRIMARY KEY REFERENCES authority_authorization (id),
    receipt TEXT NOT NULL,
    at INTEGER NOT NULL
);
CREATE TRIGGER authority_consumed_never_changes BEFORE UPDATE ON authority_consumed
BEGIN SELECT RAISE(ABORT, 'A use is never undone.'); END;
CREATE TRIGGER authority_consumed_never_goes BEFORE DELETE ON authority_consumed
BEGIN SELECT RAISE(ABORT, 'A use is never undone.'); END;

CREATE TABLE authority_request (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    role TEXT NOT NULL REFERENCES crew_role (id),
    capability TEXT,
    scope TEXT,
    mode TEXT,
    authorization TEXT REFERENCES authority_authorization (id),
    rule TEXT,
    binding TEXT REFERENCES crew_binding (id),
    epoch INTEGER,
    claim TEXT REFERENCES crew_claim (id),
    session TEXT,
    facts TEXT,
    conditions TEXT,
    subject TEXT,
    subject_digest TEXT,
    reason TEXT,
    not_after INTEGER,
    state TEXT NOT NULL DEFAULT 'pending',
    decided_by TEXT,
    decided_at INTEGER,
    receipt TEXT,
    created_at INTEGER NOT NULL,
    CHECK ((state = 'pending') = (decided_at IS NULL))
);
CREATE INDEX authority_request_by_role ON authority_request (role, state);
CREATE TRIGGER authority_request_decided_once BEFORE UPDATE ON authority_request
WHEN OLD.state <> 'pending'
  OR NEW.id IS NOT OLD.id OR NEW.kind IS NOT OLD.kind OR NEW.role IS NOT OLD.role
  OR NEW.capability IS NOT OLD.capability OR NEW.scope IS NOT OLD.scope OR NEW.mode IS NOT OLD.mode
  OR NEW.authorization IS NOT OLD.authorization OR NEW.rule IS NOT OLD.rule OR NEW.binding IS NOT OLD.binding
  OR NEW.epoch IS NOT OLD.epoch OR NEW.claim IS NOT OLD.claim OR NEW.session IS NOT OLD.session
  OR NEW.facts IS NOT OLD.facts OR NEW.conditions IS NOT OLD.conditions OR NEW.subject IS NOT OLD.subject
  OR NEW.subject_digest IS NOT OLD.subject_digest OR NEW.reason IS NOT OLD.reason OR NEW.not_after IS NOT OLD.not_after
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'A request is decided once, and nothing else in it changes.'); END;
CREATE TRIGGER authority_request_never_goes BEFORE DELETE ON authority_request
BEGIN SELECT RAISE(ABORT, 'Requests are never deleted.'); END;

-- An external action's use, recorded and allowed before the host acts, and its outcomes after.
CREATE TABLE authority_use (
    id TEXT PRIMARY KEY,
    authorization TEXT NOT NULL REFERENCES authority_authorization (id),
    role TEXT NOT NULL REFERENCES crew_role (id),
    binding TEXT NOT NULL REFERENCES crew_binding (id),
    capability TEXT NOT NULL,
    scope TEXT NOT NULL,
    subject TEXT NOT NULL,
    subject_digest TEXT NOT NULL,
    facts TEXT,
    receipt TEXT NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE TRIGGER authority_use_never_changes BEFORE UPDATE ON authority_use
BEGIN SELECT RAISE(ABORT, 'Uses are append-only.'); END;
CREATE TRIGGER authority_use_never_goes BEFORE DELETE ON authority_use
BEGIN SELECT RAISE(ABORT, 'Uses are append-only.'); END;
CREATE TABLE authority_outcome (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    use_id TEXT NOT NULL REFERENCES authority_use (id),
    outcome TEXT NOT NULL CHECK (outcome IN ('succeeded', 'failed', 'unknown')),
    refs TEXT NOT NULL,
    reconciles INTEGER REFERENCES authority_outcome (seq),
    receipt TEXT NOT NULL,
    recorded_at INTEGER NOT NULL
);
CREATE TRIGGER authority_outcome_never_changes BEFORE UPDATE ON authority_outcome
BEGIN SELECT RAISE(ABORT, 'Outcomes are append-only.'); END;
CREATE TRIGGER authority_outcome_never_goes BEFORE DELETE ON authority_outcome
BEGIN SELECT RAISE(ABORT, 'Outcomes are append-only.'); END;

-- A paid session's reported usage. The counted total is the sum for the current period.
CREATE TABLE authority_usage (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    authorization TEXT NOT NULL REFERENCES authority_authorization (id),
    session TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK (amount >= 0),
    unit TEXT NOT NULL,
    source TEXT NOT NULL,
    recorded_at INTEGER NOT NULL
);
CREATE INDEX authority_usage_by_authorization ON authority_usage (authorization, recorded_at);
CREATE TRIGGER authority_usage_never_changes BEFORE UPDATE ON authority_usage
BEGIN SELECT RAISE(ABORT, 'Usage is append-only.'); END;
CREATE TRIGGER authority_usage_never_goes BEFORE DELETE ON authority_usage
BEGIN SELECT RAISE(ABORT, 'Usage is append-only.'); END;

-- Every grant, mode change, revocation, use, refusal, request and decision, in order: what `authority.history`
-- reads by cursor.
CREATE TABLE authority_log (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,
    kind TEXT NOT NULL,
    role TEXT,
    capability TEXT,
    authorization TEXT,
    request TEXT,
    receipt TEXT,
    actor TEXT NOT NULL,
    data TEXT NOT NULL
);
CREATE TRIGGER authority_log_never_changes BEFORE UPDATE ON authority_log
BEGIN SELECT RAISE(ABORT, 'The authority log is append-only.'); END;
CREATE TRIGGER authority_log_never_goes BEFORE DELETE ON authority_log
BEGIN SELECT RAISE(ABORT, 'The authority log is append-only.'); END;

-- A Ship's consequential paths: a merge touching one is never routine. Ship data, so the check doesn't depend on
-- the host. Shortening the list is an escalation, so nothing here removes a path.
CREATE TABLE authority_consequential_path (
    ship TEXT NOT NULL,
    path TEXT NOT NULL,
    added_by TEXT NOT NULL,
    added_at INTEGER NOT NULL,
    PRIMARY KEY (ship, path)
);
CREATE TRIGGER authority_consequential_path_never_changes BEFORE UPDATE ON authority_consequential_path
BEGIN SELECT RAISE(ABORT, 'Shortening the consequential list needs the owner.'); END;
CREATE TRIGGER authority_consequential_path_never_goes BEFORE DELETE ON authority_consequential_path
BEGIN SELECT RAISE(ABORT, 'Shortening the consequential list needs the owner.'); END;
"#;

/// Schema 8, the crew structure: who each role reports to and what it answers for, as the owner last set it. Each
/// change is a whole new snapshot of the Ship's roles, so an earlier one stays readable and none is edited. It
/// records an arrangement and decides nothing: no authorization, binding or refusal reads these tables.
#[cfg(crew_messaging)]
const STRUCTURE: &str = r#"
-- One row per change, numbered from 1 in each Ship with no gaps. `roles` is how many roles the snapshot holds, so
-- none can be added to it later.
CREATE TABLE crew_structure (
    ship TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision >= 1),
    roles INTEGER NOT NULL CHECK (roles >= 1),
    set_by TEXT NOT NULL,
    set_at INTEGER NOT NULL,
    PRIMARY KEY (ship, revision)
);
CREATE TRIGGER crew_structure_in_order BEFORE INSERT ON crew_structure
WHEN NEW.revision <> 1 + (SELECT coalesce(max(revision), 0) FROM crew_structure WHERE ship = NEW.ship)
BEGIN SELECT RAISE(ABORT, 'A crew structure revision follows the last one.'); END;
CREATE TRIGGER crew_structure_never_changes BEFORE UPDATE ON crew_structure
BEGIN SELECT RAISE(ABORT, 'Crew structure is append-only.'); END;
CREATE TRIGGER crew_structure_never_goes BEFORE DELETE ON crew_structure
BEGIN SELECT RAISE(ABORT, 'Crew structure is append-only.'); END;

-- A role in a snapshot. The parent is a role of the same Ship; the Engine refuses a cycle before it writes.
CREATE TABLE crew_structure_role (
    ship TEXT NOT NULL,
    revision INTEGER NOT NULL,
    role TEXT NOT NULL REFERENCES crew_role(id),
    reports_to TEXT REFERENCES crew_role(id) CHECK (reports_to <> role),
    responsibilities TEXT CHECK (length(CAST(responsibilities AS BLOB)) BETWEEN 1 AND 1024),
    PRIMARY KEY (ship, revision, role),
    FOREIGN KEY (ship, revision) REFERENCES crew_structure(ship, revision)
);
CREATE TRIGGER crew_structure_role_same_ship BEFORE INSERT ON crew_structure_role
WHEN EXISTS (SELECT 1 FROM crew_role WHERE id IN (NEW.role, NEW.reports_to) AND ship <> NEW.ship)
BEGIN SELECT RAISE(ABORT, 'A crew structure holds one Ship''s roles.'); END;
CREATE TRIGGER crew_structure_role_sealed BEFORE INSERT ON crew_structure_role
WHEN (SELECT count(*) FROM crew_structure_role WHERE ship = NEW.ship AND revision = NEW.revision)
     >= (SELECT roles FROM crew_structure WHERE ship = NEW.ship AND revision = NEW.revision)
BEGIN SELECT RAISE(ABORT, 'Crew structure is append-only.'); END;
CREATE TRIGGER crew_structure_role_never_changes BEFORE UPDATE ON crew_structure_role
BEGIN SELECT RAISE(ABORT, 'Crew structure is append-only.'); END;
CREATE TRIGGER crew_structure_role_never_goes BEFORE DELETE ON crew_structure_role
BEGIN SELECT RAISE(ABORT, 'Crew structure is append-only.'); END;
"#;

/// Schema 9, the Ship's Pages: every saved revision whole, who may read which one, and each save's result, kept so
/// a retry finds it. A revision is never edited or removed; restoring an earlier one adds the next.
#[cfg(crew_messaging)]
const PAGES: &str = r#"
-- One row per save, numbered from 1 in each Page with no gaps. `content` is the whole Page as JSON. `saved_by` is
-- the caller, such as `person:owner`.
CREATE TABLE page_version (
    ship TEXT NOT NULL,
    page TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision > 0),
    content TEXT NOT NULL,
    saved_by TEXT NOT NULL,
    saved_at INTEGER NOT NULL,
    PRIMARY KEY (ship, page, revision)
) STRICT;
CREATE TRIGGER page_version_in_order BEFORE INSERT ON page_version
WHEN NEW.revision <> 1 + (SELECT coalesce(max(revision), 0) FROM page_version WHERE ship = NEW.ship AND page = NEW.page)
BEGIN SELECT RAISE(ABORT, 'A Page revision follows the last one.'); END;
CREATE TRIGGER page_version_never_changes BEFORE UPDATE ON page_version
BEGIN SELECT RAISE(ABORT, 'Page revisions are append-only.'); END;
CREATE TRIGGER page_version_never_goes BEFORE DELETE ON page_version
BEGIN SELECT RAISE(ABORT, 'Page revisions are append-only.'); END;

-- Each time the owner let one binding read one revision, or withdrew it. The latest row decides.
CREATE TABLE page_access (
    seq INTEGER PRIMARY KEY,
    ship TEXT NOT NULL,
    page TEXT NOT NULL,
    revision INTEGER NOT NULL,
    binding TEXT NOT NULL REFERENCES crew_binding(id),
    epoch INTEGER NOT NULL,
    allowed INTEGER NOT NULL CHECK (allowed IN (0, 1)),
    FOREIGN KEY (ship, page, revision) REFERENCES page_version(ship, page, revision)
) STRICT;
CREATE INDEX page_audience ON page_access (ship, page, revision, binding, epoch, seq);
CREATE TRIGGER page_access_never_replaced BEFORE INSERT ON page_access
WHEN EXISTS (SELECT 1 FROM page_access WHERE seq = NEW.seq)
BEGIN SELECT RAISE(ABORT, 'Page access is append-only.'); END;
CREATE TRIGGER page_access_never_changes BEFORE UPDATE ON page_access
BEGIN SELECT RAISE(ABORT, 'Page access is append-only.'); END;
CREATE TRIGGER page_access_never_goes BEFORE DELETE ON page_access
BEGIN SELECT RAISE(ABORT, 'Page access is append-only.'); END;

-- A save's own result under its idempotency key, conflicts and both their texts included.
CREATE TABLE page_receipt (
    key TEXT PRIMARY KEY,
    receipt TEXT UNIQUE NOT NULL,
    recorded_at INTEGER NOT NULL,
    writer TEXT NOT NULL,
    call TEXT NOT NULL,
    result TEXT NOT NULL
) STRICT;
CREATE TRIGGER page_receipt_never_replaced BEFORE INSERT ON page_receipt
WHEN EXISTS (SELECT 1 FROM page_receipt WHERE key = NEW.key OR receipt = NEW.receipt)
BEGIN SELECT RAISE(ABORT, 'Page receipts are append-only.'); END;
CREATE TRIGGER page_receipt_never_changes BEFORE UPDATE ON page_receipt
BEGIN SELECT RAISE(ABORT, 'Page receipts are append-only.'); END;
CREATE TRIGGER page_receipt_never_goes BEFORE DELETE ON page_receipt
BEGIN SELECT RAISE(ABORT, 'Page receipts are append-only.'); END;
"#;

/// Schema 10, what a Ship has decided and its rules: every revision of each decision, each draft of one, every revision
/// of each rule and of each assignment's plan, each exact piece of work presented, and each answer. Nothing here is
/// edited or removed, so what a result answered stays readable.
///
/// Frozen from the first upgrade of a home anyone uses. The store records this text's digest, comments included, and an
/// Engine with any other text refuses to open it. A later change is then schema 11
/// (docs/amendments/draft-ship-rules.md).
#[cfg(crew_messaging)]
const RULES: &str = r#"
-- WITHOUT ROWID, so nothing replaces a row by a number no trigger sees.
-- One row per change to a decision, numbered from 1 with no gaps. `content` is the decision as JSON, with the owner's
-- exact words. `replaces` names another decision of the Ship, at its last revision. That one then changes no more.
-- Rules and plans name a decision and revision in their own content.
CREATE TABLE ship_decision (
    ship TEXT NOT NULL,
    decision TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision > 0),
    content TEXT NOT NULL CHECK (json_valid(content)),
    replaces TEXT,
    replaces_revision INTEGER,
    saved_by TEXT NOT NULL,
    receipt TEXT NOT NULL,
    saved_at INTEGER NOT NULL,
    PRIMARY KEY (ship, decision, revision),
    CHECK ((replaces IS NULL) = (replaces_revision IS NULL)),
    CHECK (json_extract(content, '$.decision') IS decision AND json_extract(content, '$.revision') IS revision)
) STRICT, WITHOUT ROWID;
CREATE INDEX ship_decision_replaces ON ship_decision (ship, replaces);
CREATE TRIGGER ship_decision_in_order BEFORE INSERT ON ship_decision
WHEN NEW.revision <> 1 + (SELECT coalesce(max(revision), 0) FROM ship_decision WHERE ship = NEW.ship AND decision = NEW.decision)
BEGIN SELECT RAISE(ABORT, 'A decision revision follows the last one.'); END;
CREATE TRIGGER ship_decision_replaced_once BEFORE INSERT ON ship_decision
WHEN EXISTS (SELECT 1 FROM ship_decision WHERE ship = NEW.ship AND replaces IN (NEW.decision, NEW.replaces))
  OR NEW.replaces = NEW.decision
  OR (NEW.replaces IS NOT NULL AND NEW.replaces_revision IS NOT
      (SELECT max(revision) FROM ship_decision WHERE ship = NEW.ship AND decision = NEW.replaces))
BEGIN SELECT RAISE(ABORT, 'A decision is replaced once, at its last revision, by another.'); END;
CREATE TRIGGER ship_decision_never_changes BEFORE UPDATE ON ship_decision
BEGIN SELECT RAISE(ABORT, 'Decision revisions are append-only.'); END;
CREATE TRIGGER ship_decision_never_goes BEFORE DELETE ON ship_decision
BEGIN SELECT RAISE(ABORT, 'Decision revisions are append-only.'); END;

-- What crew members propose. Not a decision: only a row in ship_decision is one. `base` is the revision it would follow.
CREATE TABLE decision_draft (
    seq INTEGER PRIMARY KEY CHECK (seq > 0),
    id TEXT UNIQUE NOT NULL,
    ship TEXT NOT NULL,
    decision TEXT NOT NULL,
    base INTEGER NOT NULL CHECK (base >= 0),
    content TEXT NOT NULL CHECK (json_valid(content)),
    drafted_by TEXT NOT NULL,
    binding TEXT NOT NULL REFERENCES crew_binding(id),
    receipt TEXT NOT NULL,
    drafted_at INTEGER NOT NULL,
    CHECK (json_extract(content, '$.decision') IS decision AND json_extract(content, '$.base') IS base)
) STRICT;
CREATE INDEX decision_draft_latest ON decision_draft (ship, decision, seq);
CREATE TRIGGER decision_draft_never_replaced BEFORE INSERT ON decision_draft
WHEN EXISTS (SELECT 1 FROM decision_draft WHERE seq = NEW.seq OR id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'Decision drafts are append-only.'); END;
CREATE TRIGGER decision_draft_leaves_no_gap AFTER INSERT ON decision_draft
WHEN NEW.seq > 1 AND NOT EXISTS (SELECT 1 FROM decision_draft WHERE seq = NEW.seq - 1)
BEGIN SELECT RAISE(ABORT, 'Decision drafts are numbered with no gaps.'); END;
CREATE TRIGGER decision_draft_never_changes BEFORE UPDATE ON decision_draft
BEGIN SELECT RAISE(ABORT, 'Decision drafts are append-only.'); END;
CREATE TRIGGER decision_draft_never_goes BEFORE DELETE ON decision_draft
BEGIN SELECT RAISE(ABORT, 'Decision drafts are append-only.'); END;

-- One row per change to a rule, numbered from 1 with no gaps. `content` is the rule as JSON.
CREATE TABLE ship_rule (
    ship TEXT NOT NULL,
    rule TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision > 0),
    content TEXT NOT NULL CHECK (json_valid(content)),
    saved_by TEXT NOT NULL,
    saved_at INTEGER NOT NULL,
    PRIMARY KEY (ship, rule, revision)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER ship_rule_in_order BEFORE INSERT ON ship_rule
WHEN NEW.revision <> 1 + (SELECT coalesce(max(revision), 0) FROM ship_rule WHERE ship = NEW.ship AND rule = NEW.rule)
BEGIN SELECT RAISE(ABORT, 'A rule revision follows the last one.'); END;
CREATE TRIGGER ship_rule_never_changes BEFORE UPDATE ON ship_rule
BEGIN SELECT RAISE(ABORT, 'Rule revisions are append-only.'); END;
CREATE TRIGGER ship_rule_never_goes BEFORE DELETE ON ship_rule
BEGIN SELECT RAISE(ABORT, 'Rule revisions are append-only.'); END;

-- The Ship whose rules an assignment follows, kept beside its journal entry and set once with it.
CREATE TABLE assignment_ship (
    assignment TEXT PRIMARY KEY NOT NULL REFERENCES voyage_entries (id),
    ship TEXT NOT NULL
) STRICT, WITHOUT ROWID;
CREATE TRIGGER assignment_ship_never_replaced BEFORE INSERT ON assignment_ship
WHEN EXISTS (SELECT 1 FROM assignment_ship WHERE assignment = NEW.assignment)
BEGIN SELECT RAISE(ABORT, 'An assignment keeps its Ship.'); END;
CREATE TRIGGER assignment_ship_never_changes BEFORE UPDATE ON assignment_ship
BEGIN SELECT RAISE(ABORT, 'An assignment keeps its Ship.'); END;
CREATE TRIGGER assignment_ship_never_goes BEFORE DELETE ON assignment_ship
BEGIN SELECT RAISE(ABORT, 'An assignment keeps its Ship.'); END;

-- What an assignment may do, the same way. `assignment` is a voyage_entries id.
CREATE TABLE rule_plan (
    ship TEXT NOT NULL,
    assignment TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision > 0),
    content TEXT NOT NULL CHECK (json_valid(content)),
    saved_by TEXT NOT NULL,
    saved_at INTEGER NOT NULL,
    PRIMARY KEY (ship, assignment, revision)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER rule_plan_in_order BEFORE INSERT ON rule_plan
WHEN NEW.revision <> 1 + (SELECT coalesce(max(revision), 0) FROM rule_plan WHERE ship = NEW.ship AND assignment = NEW.assignment)
BEGIN SELECT RAISE(ABORT, 'A plan revision follows the last one.'); END;
CREATE TRIGGER rule_plan_never_changes BEFORE UPDATE ON rule_plan
BEGIN SELECT RAISE(ABORT, 'Plan revisions are append-only.'); END;
CREATE TRIGGER rule_plan_never_goes BEFORE DELETE ON rule_plan
BEGIN SELECT RAISE(ABORT, 'Plan revisions are append-only.'); END;

-- Each piece of work presented. `exact` is the digest of all of it, `touched` of its items alone.
CREATE TABLE rule_work (
    seq INTEGER PRIMARY KEY CHECK (seq > 0),
    ship TEXT NOT NULL,
    assignment TEXT NOT NULL,
    exact TEXT NOT NULL,
    touched TEXT NOT NULL,
    content TEXT NOT NULL CHECK (json_valid(content)),
    submitted_by TEXT NOT NULL,
    binding TEXT NOT NULL REFERENCES crew_binding(id),
    submitted_at INTEGER NOT NULL
) STRICT;
CREATE INDEX rule_work_latest ON rule_work (ship, assignment, seq);
CREATE TRIGGER rule_work_never_replaced BEFORE INSERT ON rule_work
WHEN EXISTS (SELECT 1 FROM rule_work WHERE seq = NEW.seq)
BEGIN SELECT RAISE(ABORT, 'Presented work is append-only.'); END;
CREATE TRIGGER rule_work_leaves_no_gap AFTER INSERT ON rule_work
WHEN NEW.seq > 1 AND NOT EXISTS (SELECT 1 FROM rule_work WHERE seq = NEW.seq - 1)
BEGIN SELECT RAISE(ABORT, 'Presented work is numbered with no gaps.'); END;
CREATE TRIGGER rule_work_never_changes BEFORE UPDATE ON rule_work
BEGIN SELECT RAISE(ABORT, 'Presented work is append-only.'); END;
CREATE TRIGGER rule_work_never_goes BEFORE DELETE ON rule_work
BEGIN SELECT RAISE(ABORT, 'Presented work is append-only.'); END;

-- Each answer. It counts only where both digests match: `asks`, what the rule said and how it is held, and
-- `basis`, the work it was given for. `binding` is null for the owner.
CREATE TABLE rule_answer (
    seq INTEGER PRIMARY KEY CHECK (seq > 0),
    id TEXT UNIQUE NOT NULL,
    ship TEXT NOT NULL,
    assignment TEXT NOT NULL,
    rule TEXT NOT NULL,
    asks TEXT NOT NULL,
    basis TEXT NOT NULL,
    outcome TEXT NOT NULL CHECK (outcome IN ('holds', 'broken', 'not_run')),
    content TEXT NOT NULL CHECK (json_valid(content)),
    answered_by TEXT NOT NULL,
    binding TEXT REFERENCES crew_binding(id),
    receipt TEXT NOT NULL,
    answered_at INTEGER NOT NULL
) STRICT;
CREATE INDEX rule_answer_for ON rule_answer (ship, rule, asks, basis, seq);
CREATE TRIGGER rule_answer_never_replaced BEFORE INSERT ON rule_answer
WHEN EXISTS (SELECT 1 FROM rule_answer WHERE seq = NEW.seq OR id = NEW.id)
BEGIN SELECT RAISE(ABORT, 'Rule answers are append-only.'); END;
CREATE TRIGGER rule_answer_leaves_no_gap AFTER INSERT ON rule_answer
WHEN NEW.seq > 1 AND NOT EXISTS (SELECT 1 FROM rule_answer WHERE seq = NEW.seq - 1)
BEGIN SELECT RAISE(ABORT, 'Rule answers are numbered with no gaps.'); END;
CREATE TRIGGER rule_answer_never_changes BEFORE UPDATE ON rule_answer
BEGIN SELECT RAISE(ABORT, 'Rule answers are append-only.'); END;
CREATE TRIGGER rule_answer_never_goes BEFORE DELETE ON rule_answer
BEGIN SELECT RAISE(ABORT, 'Rule answers are append-only.'); END;
"#;

/// Schema 11, over the records of 1 to 10: where each Page belongs and whether it is archived, whether each report is
/// open, the chosen look of a Ship or Voyage, and how each Voyage's overview is arranged. Each is a history of numbered changes, and the last one holds. It only
/// adds tables, so a rollback to 9 or 10 can keep every other record in the store ([`upgrade::KEEPS_FROM`]).
///
/// Frozen from the first upgrade of a home anyone uses, as [`RULES`] is.
#[cfg(crew_messaging)]
const PLACES: &str = r#"
-- A Page with no row belongs to its Ship and is not archived. `place_id` is a Mission's or Voyage's slug.
CREATE TABLE page_arrangement (
    ship TEXT NOT NULL,
    page TEXT NOT NULL,
    number INTEGER NOT NULL CHECK (number > 0),
    place TEXT NOT NULL CHECK (place IN ('ship', 'mission', 'voyage')),
    place_id TEXT CHECK ((place = 'ship') = (place_id IS NULL)),
    archived INTEGER NOT NULL CHECK (archived IN (0, 1)),
    changed_by TEXT NOT NULL,
    changed_at INTEGER NOT NULL,
    PRIMARY KEY (ship, page, number)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER page_arrangement_in_order BEFORE INSERT ON page_arrangement
WHEN NEW.number <> 1 + (SELECT coalesce(max(number), 0) FROM page_arrangement WHERE ship = NEW.ship AND page = NEW.page)
BEGIN SELECT RAISE(ABORT, 'A Page arrangement follows the last one.'); END;
CREATE TRIGGER page_arrangement_has_a_page BEFORE INSERT ON page_arrangement
WHEN NOT EXISTS (SELECT 1 FROM page_version WHERE ship = NEW.ship AND page = NEW.page)
BEGIN SELECT RAISE(ABORT, 'A Page arrangement needs its Page.'); END;
CREATE TRIGGER page_arrangement_never_changes BEFORE UPDATE ON page_arrangement
BEGIN SELECT RAISE(ABORT, 'Page arrangements are append-only.'); END;
CREATE TRIGGER page_arrangement_never_goes BEFORE DELETE ON page_arrangement
BEGIN SELECT RAISE(ABORT, 'Page arrangements are append-only.'); END;

-- A report with no row is open.
CREATE TABLE report_state (
    report INTEGER NOT NULL REFERENCES reports(number),
    number INTEGER NOT NULL CHECK (number > 0),
    resolved INTEGER NOT NULL CHECK (resolved IN (0, 1)),
    set_by TEXT NOT NULL,
    set_at INTEGER NOT NULL,
    PRIMARY KEY (report, number)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER report_state_in_order BEFORE INSERT ON report_state
WHEN NEW.number <> 1 + (SELECT coalesce(max(number), 0) FROM report_state WHERE report = NEW.report)
BEGIN SELECT RAISE(ABORT, 'A report state follows the last one.'); END;
CREATE TRIGGER report_state_never_changes BEFORE UPDATE ON report_state
BEGIN SELECT RAISE(ABORT, 'Report states are append-only.'); END;
CREATE TRIGGER report_state_never_goes BEFORE DELETE ON report_state
BEGIN SELECT RAISE(ABORT, 'Report states are append-only.'); END;

-- `voyage` is empty for the Ship's own look. `content` is the look as JSON, and null once the choice was cleared.
CREATE TABLE ship_look (
    ship TEXT NOT NULL,
    voyage TEXT NOT NULL,
    number INTEGER NOT NULL CHECK (number > 0),
    content TEXT CHECK (content IS NULL OR (json_valid(content) AND length(content) <= 4096)),
    set_by TEXT NOT NULL,
    set_at INTEGER NOT NULL,
    PRIMARY KEY (ship, voyage, number)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER ship_look_in_order BEFORE INSERT ON ship_look
WHEN NEW.number <> 1 + (SELECT coalesce(max(number), 0) FROM ship_look WHERE ship = NEW.ship AND voyage = NEW.voyage)
BEGIN SELECT RAISE(ABORT, 'A look follows the last one.'); END;
CREATE TRIGGER ship_look_never_changes BEFORE UPDATE ON ship_look
BEGIN SELECT RAISE(ABORT, 'Looks are append-only.'); END;
CREATE TRIGGER ship_look_never_goes BEFORE DELETE ON ship_look
BEGIN SELECT RAISE(ABORT, 'Looks are append-only.'); END;

-- `voyage` is empty for the layout new Voyages in the Ship start from. `content` is the layout as JSON, and null once
-- it went back to the default.
CREATE TABLE voyage_layout (
    ship TEXT NOT NULL,
    voyage TEXT NOT NULL,
    number INTEGER NOT NULL CHECK (number > 0),
    content TEXT CHECK (content IS NULL OR (json_valid(content) AND length(content) <= 16384)),
    set_by TEXT NOT NULL,
    set_at INTEGER NOT NULL,
    PRIMARY KEY (ship, voyage, number)
) STRICT, WITHOUT ROWID;
CREATE TRIGGER voyage_layout_in_order BEFORE INSERT ON voyage_layout
WHEN NEW.number <> 1 + (SELECT coalesce(max(number), 0) FROM voyage_layout WHERE ship = NEW.ship AND voyage = NEW.voyage)
BEGIN SELECT RAISE(ABORT, 'A layout follows the last one.'); END;
CREATE TRIGGER voyage_layout_never_changes BEFORE UPDATE ON voyage_layout
BEGIN SELECT RAISE(ABORT, 'Layouts are append-only.'); END;
CREATE TRIGGER voyage_layout_never_goes BEFORE DELETE ON voyage_layout
BEGIN SELECT RAISE(ABORT, 'Layouts are append-only.'); END;
"#;

/// The schema this Engine writes.
pub(crate) const LATEST: u32 = MIGRATIONS[MIGRATIONS.len() - 1].0;

/// `user_version` 3 belongs to the isolated qualified-read (Q2) store (A-005). A v1 store never takes it, so a
/// number alone never mixes the two up. Until the crew-messaging pilot is promoted, a default build never migrates
/// past 4, so a store at 5 to 11 was made by the crew build, and a default build refuses it by name.
#[cfg(not(crew_messaging))]
const RESERVED: &[u32] = &[3, 5, 6, 7, 8, 9, 10, 11];
#[cfg(crew_messaging)]
const RESERVED: &[u32] = &[3];

/// What a reserved schema number is kept for, in the refusal.
fn reserved_for(version: u32) -> &'static str {
    match version {
        3 => "the qualified-read store",
        6 => "the narratives table",
        7 => "the authority store",
        8 => "the crew structure",
        9 => "the Pages tables",
        10 => "the Ship rules tables",
        11 => "the Page places tables",
        _ => "the crew-messaging pilot",
    }
}

/// The folder beside `fleet.sqlite` where the Engine keeps a copy of the store before each migration.
pub(crate) const BACKUPS: &str = "backups";

/// The highest event `seq` retention removed; a cursor before it reads as a gap.
pub(crate) const EVENTS_PRUNED_THROUGH: &str = "events_pruned_through";

#[cfg(test)]
pub(crate) fn open(path: &Path) -> Result<Connection, EngineError> {
    open_reporting(path).map(|(conn, _)| conn)
}

/// As [`open`], also saying why this start replaced the owner token, if it did (schema 5; `None` otherwise).
pub(crate) fn open_reporting(path: &Path) -> Result<(Connection, Option<&'static str>), EngineError> {
    open_with(path, false)
}

/// The migration step of `marlotte-fleetd upgrade`, once its backup has verified: the one way a store that holds
/// anything moves past 4 to [`LATEST`] (plan §3.13.7, A-011).
#[cfg(all(test, crew_messaging))]
pub(crate) fn open_upgrading(path: &Path) -> Result<Connection, EngineError> {
    open_with(path, true).map(|(conn, _)| conn)
}

/// The copy of a backup that an older crew build's rollback stages in the home, as the runbook's restore by hand does
/// (`docs/fleet/recovery.md`, step 5). One left by that rollback means it stopped, and run again it finishes over
/// whatever store the home holds, at any schema, leaving later reports' files where the restored store's reports
/// delete them.
#[cfg(crew_messaging)]
pub(crate) const RESTORING: &str = "fleet.sqlite.restoring";

/// What to do about [`RESTORING`] before this build makes or migrates a store. With a store in the home the rollback
/// can also be given up, but only if it had not set the real store aside: an Engine may have made this one since, and
/// the upgrade's folder tells the two apart.
#[cfg(crew_messaging)]
pub(crate) fn unfinished_rollback(staged: &Path, store_schema: Option<u32>) -> String {
    let give_up = if store_schema.is_some_and(|version| version > 0) {
        " Or give that rollback up, but only if the folder its --to backup is in holds no store.post-upgrade: fleet.sqlite \
         is then still the store it was rolling back. Move fleet.sqlite.restoring to a folder where you will keep it, do \
         not delete it, and run marlotte-fleetd upgrade. If that folder does hold a store.post-upgrade, your records are \
         in it, so finish the rollback."
    } else {
        ""
    };
    format!(
        "{} is from an older build's rollback that did not finish, or from a restore by hand. Nothing was changed. If you \
         are restoring a backup by hand, finish that first. Otherwise run that rollback again with the build that started \
         it, with the same --to and --export. If it says the export folder is not empty, give it a new, empty --export. \
         Then, before any Engine runs, run that same command once with this build, which moves the files of later reports \
         out of the way. Then run this again.{give_up}",
        staged.display()
    )
}

/// Refuses, changing nothing, to make a store or move one to [`LATEST`] in a home with an older build's unfinished
/// rollback. A store already at [`LATEST`] opens, so a stray file never locks anyone out of a working home.
#[cfg(crew_messaging)]
pub(crate) fn no_unfinished_rollback(store: &Path) -> Result<(), EngineError> {
    let staged = store.with_file_name(RESTORING);
    if staged.symlink_metadata().is_err_and(|e| e.kind() == std::io::ErrorKind::NotFound) {
        return Ok(());
    }
    let store_schema =
        if store.is_file() { Some(schema(&upgrade::read_unfolded(store).map_err(EngineError::internal)?)?) } else { None };
    if store_schema.is_some_and(|version| version >= LATEST) {
        return Ok(());
    }
    Err(EngineError::refused("rollback_unfinished", unfinished_rollback(&staged, store_schema)))
}

/// While `keep`, closing `conn` leaves a log a killed Engine left beside the store as it is, rather than folding it
/// in. With no log it closes as usual, or SQLite would leave the empty one it makes.
fn keep_log(conn: &Connection, store: &Path, keep: bool) -> rusqlite::Result<()> {
    let log = std::fs::metadata(format!("{}-wal", store.display())).is_ok_and(|m| m.len() > 0);
    conn.set_db_config(rusqlite::config::DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, keep && log).map(drop)
}

fn open_with(path: &Path, _upgrading: bool) -> Result<(Connection, Option<&'static str>), EngineError> {
    #[cfg(crew_messaging)]
    no_unfinished_rollback(path)?;
    let mut conn = Connection::open(path).internal()?;
    // A refusal says nothing was changed, so it leaves a killed Engine's log too.
    keep_log(&conn, path, true).internal()?;
    // Before anything else, so a store this Engine refuses is left exactly as it was, even its journal mode.
    let version = known(&conn)?;
    // A crew Engine never moves a store that holds anything past 4 by itself: 5 makes the owner, 7 makes every
    // authorization (A-011) and the later ones follow them, so each takes `upgrade`, which proves its backup restores
    // first. A new, empty store is made at its latest directly; there is nothing to back up.
    #[cfg(crew_messaging)]
    if !_upgrading && version < LATEST && holds_anything(&conn)? {
        let home = path.parent().unwrap_or(Path::new("."));
        return Err(EngineError::refused("upgrade_required", format!(
            "fleet.sqlite has schema {version}; run `marlotte-fleetd upgrade --home {}` first.",
            home.display()
        )));
    }
    conn.pragma_update_and_check(None, "journal_mode", "WAL", |row| row.get::<_, String>(0))
        .internal()?;
    conn.pragma_update(None, "synchronous", "FULL").internal()?;
    // On macOS fsync leaves a commit in the drive's cache, where a power loss can drop it after the Engine
    // acknowledged it (K3, F-ENG-05). F_FULLFSYNC asks the drive to write it through, at commit and at checkpoint.
    conn.pragma_update(None, "fullfsync", true).internal()?;
    conn.pragma_update(None, "checkpoint_fullfsync", true).internal()?;
    conn.pragma_update(None, "foreign_keys", true).internal()?;
    conn.busy_timeout(std::time::Duration::from_secs(5)).internal()?;
    let _made = migrate(&mut conn, path, version)?;
    keep_log(&conn, path, false).internal()?;
    // Schema 5's owner token: written after the migration commits, or remade when a start stopped before it was,
    // or when the store was upgraded before the owner row existed (plan §3.13.6).
    #[cfg(crew_messaging)]
    let replaced = crate::registry::settle_owner(&conn, path.parent().unwrap_or(Path::new(".")), _made)?;
    #[cfg(not(crew_messaging))]
    let replaced = None;
    Ok((conn, replaced))
}

/// The store's schema, if this Engine may open it: not newer than [`LATEST`], not [`RESERVED`], and, from
/// [`LEDGER`], with a ledger that records exactly this build's migrations up to it, unchanged.
fn known(conn: &Connection) -> Result<u32, EngineError> {
    let version = schema(conn)?;
    // Newer first: a store at a reserved number above LATEST was written by a newer Engine, and one whose ledger
    // runs past this build is a descendant, so the advice is to update this Engine.
    if version > LATEST {
        return Err(EngineError::refused("schema_newer", format!(
            "fleet.sqlite has schema {version}, newer than this Engine knows ({LATEST})."
        )));
    }
    #[cfg(crew_messaging)]
    ledger(conn, version)?;
    if RESERVED.contains(&version) {
        return Err(EngineError::refused("schema_reserved", format!(
            "fleet.sqlite has schema {version}, the number Marlotte keeps for {}, so this Engine does not open it.",
            reserved_for(version)
        )));
    }
    Ok(version)
}

/// The name of a migration in the ledger.
#[cfg(crew_messaging)]
fn migration_name(id: u32) -> &'static str {
    match id {
        1 => "reports",
        2 => "idempotency_call",
        4 => "voyage_journal",
        5 => "crew_messaging",
        6 => "narratives",
        7 => "authority",
        8 => "crew_structure",
        9 => "pages",
        10 => "ship_rules",
        11 => "page_places",
        _ => "unnamed",
    }
}

/// The SHA-256 of a migration's SQL, in hex.
#[cfg(crew_messaging)]
fn migration_digest(sql: &str) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(sql.as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
}

/// Refuses a store at or below [`LATEST`] whose ledger does not record exactly this build's migrations up to its
/// schema: one it does not have is `schema_unknown_migration`, a store from another branch; one missing, one past
/// the schema, one with other SQL, or no ledger at all from [`LEDGER`], is `schema_mismatch`. Below [`LEDGER`]
/// there is no ledger to read.
#[cfg(crew_messaging)]
fn ledger(conn: &Connection, version: u32) -> Result<(), EngineError> {
    if version < LEDGER {
        return Ok(());
    }
    let has: bool = conn
        .query_row("SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations')", [], |r| r.get(0))
        .internal()?;
    if !has {
        return Err(mismatch(LEDGER, "it has no ledger"));
    }
    let rows: Vec<(u32, String)> = conn
        .prepare("SELECT id, digest FROM schema_migrations ORDER BY id")
        .and_then(|mut q| q.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect())
        .internal()?;
    let unknown: Vec<u32> = rows.iter().map(|(id, _)| *id).filter(|id| MIGRATIONS.iter().all(|(to, _)| to != id)).collect();
    if !unknown.is_empty() {
        let ids = unknown.iter().map(u32::to_string).collect::<Vec<_>>().join(", ");
        return Err(EngineError::refused("schema_unknown_migration", format!(
            "fleet.sqlite holds migration {ids}, which this Engine does not have, so it does not open it."
        ))
        .with("migrations", unknown));
    }
    for (id, sql) in MIGRATIONS.iter().filter(|(id, _)| *id <= version) {
        match rows.iter().find(|(row, _)| row == id) {
            None => return Err(mismatch(*id, "the ledger has no row for it")),
            Some((_, digest)) if migration_digest(sql) != *digest => {
                return Err(mismatch(*id, "its SQL differs from this Engine's"));
            }
            Some(_) => {}
        }
    }
    if let Some((id, _)) = rows.iter().find(|(id, _)| *id > version) {
        return Err(mismatch(*id, &format!("the ledger records it, but the store is at schema {version}")));
    }
    Ok(())
}

#[cfg(crew_messaging)]
fn mismatch(id: u32, why: &str) -> EngineError {
    EngineError::refused("schema_mismatch", format!(
        "fleet.sqlite's migration {id} is not this Engine's: {why}. It was changed outside this Engine or made by another branch, so this Engine does not open it."
    ))
    .with("migration", id)
}

/// Writes the ledger rows for migration `to` in its commit: at [`LEDGER`], a row for every migration up to it,
/// which one lineage makes unambiguous; after it, its own row.
#[cfg(crew_messaging)]
fn record_migration(tx: &Connection, to: u32) -> rusqlite::Result<()> {
    for (id, sql) in MIGRATIONS.iter().filter(|(id, _)| (to == LEDGER && *id <= to) || (to > LEDGER && *id == to)) {
        tx.execute(
            "INSERT INTO schema_migrations (id, name, digest, applied_at) VALUES (?1, ?2, ?3, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))",
            rusqlite::params![id, migration_name(*id), migration_digest(sql)],
        )?;
    }
    Ok(())
}

/// Moves the store forward to [`LATEST`], never back. A store that holds anything is first checked and copied
/// into [`BACKUPS`]; if either fails, the store is left as it was and the Engine refuses to open it.
/// Returns the owner token schema 5's migration made, for [`open`] to write once it commits.
fn migrate(conn: &mut Connection, path: &Path, version: u32) -> Result<Option<String>, EngineError> {
    let pending: Vec<&(u32, &str)> = MIGRATIONS.iter().filter(|(to, _)| *to > version).collect();
    if pending.is_empty() {
        return Ok(None);
    }
    #[cfg(crew_messaging)]
    let owner = if pending.iter().any(|(to, _)| *to == 5) { Some(crate::registry::new_token()?) } else { None };
    #[cfg(not(crew_messaging))]
    let owner: Option<String> = None;
    let backup = if holds_anything(conn)? { Some(back_up(conn, path, version)?) } else { None };
    // Every pending migration in one transaction, so a failure leaves the store as it was.
    let applied = (|| {
        let tx = conn.transaction()?;
        for (to, sql) in pending {
            tx.execute_batch(sql)?;
            // The owner's row is written in the commit that makes its table (plan §3.13.6).
            #[cfg(crew_messaging)]
            if let (5, Some(token)) = (*to, &owner) {
                crate::registry::insert_owner(&tx, token)?;
            }
            // Each live binding's permission set and each claim, carried into the authority store (A-011).
            #[cfg(crew_messaging)]
            if *to == 7 {
                crate::registry::migrate_authority(&tx)?;
            }
            #[cfg(crew_messaging)]
            record_migration(&tx, *to)?;
            tx.pragma_update(None, "user_version", to)?;
        }
        tx.commit()
    })();
    applied.map_err(|e| {
        let kept = backup.map(|b| format!(" The backup {} is kept.", b.display())).unwrap_or_default();
        not_moved(version, format!("its migration failed ({}).{kept}", sqlite_message(&e)))
    })?;
    Ok(owner)
}

/// Whether the store has any table, index or trigger: an empty file, or none at all, has nothing to back up.
fn holds_anything(conn: &Connection) -> Result<bool, EngineError> {
    let entries: i64 = conn.query_row("SELECT count(*) FROM sqlite_master", [], |row| row.get(0)).internal()?;
    Ok(entries > 0)
}

/// The Engine's refusal to migrate. It changed nothing, so it stays down until a person acts, rather than retrying.
fn not_moved(version: u32, why: String) -> EngineError {
    EngineError::refused(
        "migration_refused",
        format!("The Engine did not move fleet.sqlite from schema {version} to {LATEST}: {why} Nothing was changed."),
    )
}

/// SQLite's own words for a failure, without the SQL it was running.
fn sqlite_message(e: &rusqlite::Error) -> String {
    match e {
        rusqlite::Error::SqlInputError { msg, .. } | rusqlite::Error::SqliteFailure(_, Some(msg)) => msg.clone(),
        other => other.to_string(),
    }
}

/// Checks the store, copies it consistently into [`BACKUPS`] and checks the copy. The copy is named for the
/// store's content, `fleet-schema<version>-<sha256 prefix>.sqlite`, so a start that is refused again on the same
/// store finds its copy and checks it rather than making another. The store is checked first, so a store the
/// Engine refuses leaves no copy behind.
///
/// The copy is written as `<name>.partial` and takes its name only once it is synced and checked, so a run killed
/// partway leaves nothing under a backup's name. The next run replaces that `.partial`, with
/// SQLite's journal for it, and no other file.
fn back_up(conn: &Connection, path: &Path, version: u32) -> Result<PathBuf, EngineError> {
    let refuse = |why: String| not_moved(version, why);
    if let Some(problem) = integrity(conn).map_err(|e| refuse(format!("its integrity check could not run ({e}).")))? {
        return Err(refuse(format!("it failed its integrity check ({problem}).")));
    }
    let dir = path.parent().unwrap_or(Path::new(".")).join(BACKUPS);
    // Everything committed into the file, so its bytes are its content. If a reader holds the log open the
    // content is not all in the file, and the copy takes a name of its own instead.
    let settled = conn
        .query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |row| row.get::<_, i64>(0))
        .is_ok_and(|busy| busy == 0);
    let name = match settled.then(|| fingerprint(path)).transpose() {
        Ok(Some(print)) => print,
        Ok(None) => ulid(OffsetDateTime::now_utc()),
        Err(e) => return Err(refuse(format!("it could not read the store to back it up ({e})."))),
    };
    let copy = dir.join(format!("fleet-schema{version}-{name}.sqlite"));
    let partial = dir.join(format!("fleet-schema{version}-{name}.sqlite.partial"));
    let journal = dir.join(format!("fleet-schema{version}-{name}.sqlite.partial-journal"));
    // Whatever is there, a broken link included.
    let taken = || copy.symlink_metadata().is_ok();
    if taken() {
        // The same store was backed up before. Never replace or remove that copy; use it only if it still holds.
        return match verify(&copy, version) {
            Ok(()) => Ok(copy),
            Err(e) => Err(refuse(format!(
                "its backup {} no longer checks out ({e}). It is kept as it is. To back the store up again, move that \
                 file out of the folder and keep it, with any file whose name is the same plus -journal, -wal or -shm. \
                 Then run this again.",
                copy.display()
            ))),
        };
    }
    // SQLite would replay a journal left beside a moved backup into the new copy that takes its name.
    for kind in ["journal", "wal"] {
        let stray = dir.join(format!("fleet-schema{version}-{name}.sqlite-{kind}"));
        if stray.symlink_metadata().is_ok() {
            return Err(refuse(format!(
                "{} was left by a backup that is gone, and would damage a new one. It is kept as it is. Move it out of \
                 the folder and keep it, then run this again.",
                stray.display()
            )));
        }
    }
    let made = (|| -> Result<(), String> {
        DirBuilder::new().recursive(true).mode(0o700).create(&dir).map_err(|e| e.to_string())?;
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).map_err(|e| e.to_string())?;
        // Left by a run of this same backup that was stopped partway: the copy, and SQLite's journal for it.
        for left in [&partial, &journal] {
            match fs::remove_file(left) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
                _ => {}
            }
        }
        // VACUUM INTO writes a consistent copy and refuses to overwrite a file that exists.
        conn.execute("VACUUM INTO ?1", [partial.to_string_lossy()]).map_err(|e| e.to_string())?;
        fs::set_permissions(&partial, fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
        File::open(&partial).and_then(|f| f.sync_all()).map_err(|e| e.to_string())?;
        verify(&partial, version)?;
        // The home's lock keeps every other Engine out; this keeps a file someone put there meanwhile.
        if taken() {
            return Err(format!("{} appeared meanwhile", copy.display()));
        }
        fs::rename(&partial, &copy).map_err(|e| e.to_string())?;
        // The copy's name, then the folder's own.
        for folder in [Some(dir.as_path()), dir.parent()].into_iter().flatten() {
            File::open(folder).and_then(|f| f.sync_all()).map_err(|e| e.to_string())?;
        }
        Ok(())
    })();
    match made {
        Ok(()) => Ok(copy),
        Err(e) => {
            let _ = fs::remove_file(&partial);
            let _ = fs::remove_file(&journal);
            Err(refuse(format!("it could not back up the store to {} ({e}).", dir.display())))
        }
    }
}

/// The first 16 hex digits of the SHA-256 of the store's file.
fn fingerprint(path: &Path) -> std::io::Result<String> {
    use sha2::{Digest, Sha256};
    use std::io::Read;
    let mut file = File::open(path)?;
    let mut hash = Sha256::new();
    let mut buf = vec![0; 64 * 1024];
    loop {
        match file.read(&mut buf)? {
            0 => break,
            n => hash.update(&buf[..n]),
        }
    }
    Ok(hash.finalize()[..8].iter().map(|b| format!("{b:02x}")).collect())
}

/// Whether a backup opens, passes its integrity check and holds `version`.
fn verify(copy: &Path, version: u32) -> Result<(), String> {
    let check = Connection::open_with_flags(copy, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|e| e.to_string())?;
    if let Some(problem) = integrity(&check).map_err(|e| e.to_string())? {
        return Err(format!("the copy failed its integrity check ({problem})"));
    }
    match schema(&check) {
        Ok(copied) if copied == version => Ok(()),
        Ok(copied) => Err(format!("the copy has schema {copied}")),
        Err(e) => Err(e.message),
    }
}

/// `None` when SQLite's `integrity_check` finds nothing wrong, else its first finding.
fn integrity(conn: &Connection) -> rusqlite::Result<Option<String>> {
    let first: String = conn.query_row("PRAGMA integrity_check(1)", [], |row| row.get(0))?;
    Ok((first != "ok").then_some(first))
}

/// The store's schema version, its `user_version`.
pub(crate) fn schema(conn: &Connection) -> Result<u32, EngineError> {
    conn.pragma_query_value(None, "user_version", |row| row.get(0)).internal()
}

pub(crate) fn meta(conn: &Connection, key: &str) -> Result<i64, EngineError> {
    conn.prepare_cached("SELECT value FROM meta WHERE key = ?1")
        .and_then(|mut stmt| stmt.query_row([key], |row| row.get(0)).optional())
        .map(Option::unwrap_or_default)
        .internal()
}

pub(crate) fn set_meta(conn: &Connection, key: &str, value: i64) -> Result<(), EngineError> {
    conn.prepare_cached(
        "INSERT INTO meta (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    )
    .and_then(|mut stmt| stmt.execute(params![key, value]))
    .map(drop)
    .internal()
}

/// The highest number an AUTOINCREMENT table has handed out, removed rows included.
pub(crate) fn last_issued(conn: &Connection, table: &str) -> Result<u64, EngineError> {
    conn.prepare_cached("SELECT seq FROM sqlite_sequence WHERE name = ?1")
        .and_then(|mut stmt| stmt.query_row([table], |row| row.get::<_, i64>(0)).optional())
        .map(|seq| seq.unwrap_or_default() as u64)
        .internal()
}

pub(crate) fn report_counts(conn: &Connection) -> Result<ReportCounts, EngineError> {
    let latest = last_issued(conn, "reports")?;
    let count: i64 = conn
        .prepare_cached("SELECT count(*) FROM reports WHERE expired_at IS NULL")
        .and_then(|mut stmt| stmt.query_row([], |row| row.get(0)))
        .internal()?;
    Ok(ReportCounts {
        latest: (latest > 0).then_some(latest),
        count: count as u64,
    })
}

/// Bytes of screenshots and logs still on disk.
pub(crate) fn attachment_bytes(conn: &Connection) -> Result<u64, EngineError> {
    conn.prepare_cached("SELECT coalesce(sum(bytes), 0) FROM attachments WHERE pruned_at IS NULL")
        .and_then(|mut stmt| stmt.query_row([], |row| row.get::<_, i64>(0)))
        .map(|bytes| bytes as u64)
        .internal()
}

pub(crate) fn write_receipt(conn: &Connection, receipt: &Receipt, at: i64) -> Result<(), EngineError> {
    let caller = serde_json::to_string(&receipt.caller).internal()?;
    #[cfg(crew_messaging)]
    {
        let rule = receipt.rule.as_ref().map(serde_json::to_string).transpose().internal()?;
        return conn
            .prepare_cached(
                "INSERT INTO receipts (id, at, op, v, caller, outcome, authorization, rule, owner_channel)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            )
            .and_then(|mut stmt| {
                stmt.execute(params![
                    receipt.id, at, receipt.op, receipt.v, caller, receipt.outcome, receipt.authorization, rule,
                    receipt.owner_channel
                ])
            })
            .map(drop)
            .internal();
    }
    #[cfg(not(crew_messaging))]
    conn.prepare_cached(
        "INSERT INTO receipts (id, at, op, v, caller, outcome) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )
    .and_then(|mut stmt| {
        stmt.execute(params![receipt.id, at, receipt.op, receipt.v, caller, receipt.outcome])
    })
    .map(drop)
    .internal()
}

/// Whose keys a caller's key is among, as `(caller_kind, caller_id)`: a crew binding's own, under the kind
/// `binding` that no asserted caller can name, so neither the holder that replaces it nor anyone asserting its id
/// gets its replies; otherwise the caller's kind and id.
fn idempotency_id(caller: &Caller) -> (&str, &str) {
    #[cfg(crew_messaging)]
    if let Some(binding) = &caller.binding {
        return ("binding", binding);
    }
    // The default socket label and the authenticated owner both display as person:owner.
    // Neither can reserve or replay the other's keys. Keep both separate from legacy rows.
    #[cfg(crew_messaging)]
    if caller.kind.as_str() == "person" && caller.id == "owner" {
        return (if caller.authenticated { "authenticated_owner" } else { "asserted_owner" }, "owner");
    }
    (caller.kind.as_str(), &caller.id)
}

/// A call a key was first used for, and its reply.
pub(crate) struct Remembered {
    pub op: String,
    pub v: u32,
    /// The call as [`canonical`] JSON; `None` for a key remembered before the Engine kept it.
    pub call: Option<String>,
    pub reply: Reply,
}

/// The first reply to a call with this key from this caller, and the call it was for.
pub(crate) fn remembered(
    conn: &Connection,
    caller: &Caller,
    key: &str,
) -> Result<Option<Remembered>, EngineError> {
    let (kind, id) = idempotency_id(caller);
    let read = |kind: &str| conn
        .prepare_cached(
            "SELECT op, v, call, reply FROM idempotency
             WHERE caller_kind = ?1 AND caller_id = ?2 AND key = ?3",
        )
        .and_then(|mut stmt| {
            stmt.query_row(params![kind, id, key], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, u32>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, String>(3)?,
                ))
            })
            .optional()
        })
        .internal();
    let row = read(kind)?;
    #[cfg(crew_messaging)]
    let row = if row.is_none() && matches!(kind, "authenticated_owner" | "asserted_owner") {
        // Before the split these shared a key space. The stored receipt records which caller acted.
        match read("person")? {
            Some(old) if serde_json::from_str::<Reply>(&old.3).internal()?.receipt.caller.authenticated == caller.authenticated => Some(old),
            _ => None,
        }
    } else {
        row
    };
    row.map(|(op, v, call, reply)| {
        Ok(Remembered {
            op,
            v,
            call,
            reply: serde_json::from_str(&reply).internal()?,
        })
    })
    .transpose()
}

/// Drops the kept answer to a call, so the reply made in its place can be kept.
#[cfg(crew_messaging)]
pub(crate) fn forget(conn: &Connection, caller: &Caller, key: &str) -> Result<(), EngineError> {
    let (kind, id) = idempotency_id(caller);
    conn.execute("DELETE FROM idempotency WHERE caller_kind = ?1 AND caller_id = ?2 AND key = ?3", params![kind, id, key]).map(drop).internal()
}

pub(crate) fn remember(
    conn: &Connection,
    caller: &Caller,
    key: &str,
    call: &str,
    reply: &Reply,
    at: i64,
) -> Result<(), EngineError> {
    let json = serde_json::to_string(reply).internal()?;
    conn.prepare_cached(
        "INSERT INTO idempotency (caller_kind, caller_id, key, op, v, at, reply, call)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
    )
    .and_then(|mut stmt| {
        let (kind, id) = idempotency_id(caller);
        stmt.execute(params![
            kind,
            id,
            key,
            reply.receipt.op,
            reply.receipt.v,
            at,
            json,
            call
        ])
    })
    .map(drop)
    .internal()
}

/// `{op, v, input}` as JSON with every object's keys in order, the same in every run of the Engine
/// whatever order the caller sent them in.
pub(crate) fn canonical(op: &str, v: u32, input: &Value) -> String {
    fn write(value: &Value, out: &mut String) {
        match value {
            Value::Object(map) => {
                let mut entries: Vec<_> = map.iter().collect();
                entries.sort_by(|a, b| a.0.cmp(b.0));
                out.push('{');
                for (n, (key, value)) in entries.into_iter().enumerate() {
                    if n > 0 {
                        out.push(',');
                    }
                    out.push_str(&Value::String(key.clone()).to_string());
                    out.push(':');
                    write(value, out);
                }
                out.push('}');
            }
            Value::Array(items) => {
                out.push('[');
                for (n, item) in items.iter().enumerate() {
                    if n > 0 {
                        out.push(',');
                    }
                    write(item, out);
                }
                out.push(']');
            }
            scalar => out.push_str(&scalar.to_string()),
        }
    }
    let mut out = String::new();
    write(&serde_json::json!({ "input": input, "op": op, "v": v }), &mut out);
    out
}

#[cfg(test)]
mod recovery;

#[cfg(all(test, crew_messaging))]
mod crew_messaging;

#[cfg(crew_messaging)]
pub mod upgrade;

#[cfg(test)]
mod tests {
    use super::*;

    /// The call that migrates a store that holds anything: the Engine's start in a default build, the last step of
    /// `upgrade` in a crew build, whose Engine refuses such a store (see `a_crew_engine_refuses_...` below).
    #[cfg(not(crew_messaging))]
    use super::open as migrating;
    #[cfg(crew_messaging)]
    use super::open_upgrading as migrating;

    #[test]
    fn canonical_json_puts_every_objects_keys_in_order() {
        let input = serde_json::json!({ "z": [{ "b": 2, "a": "x" }], "m": null, "k": 1.5 });
        assert_eq!(
            canonical("reports.create", 1, &input),
            r#"{"input":{"k":1.5,"m":null,"z":[{"a":"x","b":2}]},"op":"reports.create","v":1}"#
        );
    }

    /// A store left at `version` by an older Engine, holding one remembered key.
    fn store_at(dir: &Path, version: u32) -> std::path::PathBuf {
        let path = dir.join("fleet.sqlite");
        let conn = Connection::open(&path).unwrap();
        for (to, sql) in MIGRATIONS.iter().take_while(|(to, _)| *to <= version) {
            conn.execute_batch(sql).unwrap();
            conn.pragma_update(None, "user_version", to).unwrap();
        }
        conn.execute(
            "INSERT INTO idempotency (caller_kind, caller_id, key, op, v, at, reply)
             VALUES ('person', 'owner', 'k', 'settings.set', 1, 0, '{}')",
            [],
        )
        .unwrap();
        path
    }

    fn version_of(path: &Path) -> u32 {
        Connection::open(path).unwrap().pragma_query_value(None, "user_version", |row| row.get(0)).unwrap()
    }

    fn backups(dir: &Path) -> Vec<std::path::PathBuf> {
        match std::fs::read_dir(dir.join(BACKUPS)) {
            Ok(entries) => entries.map(|entry| entry.unwrap().path()).collect(),
            Err(_) => Vec::new(),
        }
    }

    #[test]
    fn schema_1_moves_to_the_latest_keeping_remembered_keys_without_their_call() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        let conn = migrating(&path).unwrap();
        assert_eq!(schema(&conn).unwrap(), LATEST);
        let call: Option<String> = conn.query_row("SELECT call FROM idempotency", [], |row| row.get(0)).unwrap();
        assert_eq!(call, None);
    }

    #[test]
    fn a_new_store_is_made_at_the_latest_schema_with_no_backup() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open(&dir.path().join("fleet.sqlite")).unwrap();
        assert_eq!(schema(&conn).unwrap(), LATEST);
        assert!(backups(dir.path()).is_empty());
    }

    #[test]
    fn a_store_with_data_is_backed_up_and_checked_before_it_migrates() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        migrating(&path).unwrap();
        let made = backups(dir.path());
        assert_eq!(made.len(), 1, "{made:?}");
        let name = made[0].file_name().unwrap().to_string_lossy().into_owned();
        let print = name.strip_prefix("fleet-schema1-").and_then(|n| n.strip_suffix(".sqlite")).unwrap_or_default();
        assert!(print.len() == 16 && print.bytes().all(|b| b.is_ascii_hexdigit()), "named for its content: {name}");
        assert_eq!(version_of(&made[0]), 1, "the backup is the store as it was");
        let kept: i64 = Connection::open(&made[0])
            .unwrap()
            .query_row("SELECT count(*) FROM idempotency", [], |row| row.get(0))
            .unwrap();
        assert_eq!(kept, 1);
        let mode = |p: &Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode(&dir.path().join(BACKUPS)), 0o700);
        assert_eq!(mode(&made[0]), 0o600);
        // Opening again at the latest schema migrates nothing, so it backs up nothing.
        migrating(&path).unwrap();
        assert_eq!(backups(dir.path()).len(), 1);
    }

    #[test]
    fn a_failed_backup_refuses_the_migration_and_changes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        // Something other than a folder where the backups go.
        std::fs::write(dir.path().join(BACKUPS), "in the way").unwrap();
        let error = migrating(&path).unwrap_err();
        assert_eq!(error.details["reason"], "migration_refused");
        assert!(error.message.contains("could not back up"), "{}", error.message);
        assert!(error.message.contains("Nothing was changed"), "{}", error.message);
        assert_eq!(version_of(&path), 1);
    }

    /// The name the next backup of the store takes. Reads the settled file, as `back_up` does.
    fn backup_name(path: &Path) -> std::path::PathBuf {
        let conn = Connection::open(path).unwrap();
        // The switch to WAL that opening a store makes, so the content is what `back_up` will see.
        conn.pragma_update(None, "journal_mode", "WAL").unwrap();
        conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(())).unwrap();
        drop(conn);
        let version = version_of(path);
        path.parent().unwrap().join(BACKUPS).join(format!("fleet-schema{version}-{}.sqlite", fingerprint(path).unwrap()))
    }

    /// The first page of a copy, which is what a run killed while copying can leave.
    fn half_copied(path: &Path) -> Vec<u8> {
        let whole = path.with_file_name("whole.sqlite");
        Connection::open(path).unwrap().execute("VACUUM INTO ?1", [whole.to_str().unwrap()]).unwrap();
        let bytes = std::fs::read(&whole).unwrap();
        std::fs::remove_file(whole).unwrap();
        assert!(bytes.len() > 4096);
        bytes[..4096].to_vec()
    }

    #[test]
    fn a_backup_stopped_partway_does_not_block_the_next_run() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        let copy = backup_name(&path);
        let partial = copy.with_extension("sqlite.partial");
        let other = copy.with_file_name("fleet-schema1-another.sqlite.partial");
        std::fs::create_dir(dir.path().join(BACKUPS)).unwrap();
        std::fs::write(&partial, half_copied(&path)).unwrap();
        let journal = copy.with_extension("sqlite.partial-journal");
        std::fs::write(&journal, "half a journal").unwrap();
        std::fs::write(&other, "not this run's").unwrap();
        migrating(&path).unwrap();
        assert_eq!(version_of(&path), LATEST);
        assert!(verify(&copy, 1).is_ok(), "the backup took its name");
        assert!(!partial.exists() && !journal.exists());
        assert_eq!(std::fs::read(&other).unwrap(), b"not this run's", "only its own temporary file is replaced");
    }

    #[test]
    fn a_partial_file_under_a_backups_name_is_refused_and_never_touched() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        let copy = backup_name(&path);
        std::fs::create_dir(dir.path().join(BACKUPS)).unwrap();
        let broken = half_copied(&path);
        std::fs::write(&copy, &broken).unwrap();
        for _ in 0..2 {
            let error = migrating(&path).unwrap_err();
            assert_eq!(error.details["reason"], "migration_refused");
            assert!(error.message.contains("no longer checks out"), "{}", error.message);
            assert!(error.message.contains("move that file out of the folder"), "{}", error.message);
            assert_eq!(std::fs::read(&copy).unwrap(), broken);
            assert_eq!(backups(dir.path()), [copy.clone()]);
            assert_eq!(version_of(&path), 1);
        }
        // What the message says to do.
        let aside = dir.path().join("aside.sqlite");
        std::fs::rename(&copy, &aside).unwrap();
        for kind in ["wal", "shm"] {
            let _ = std::fs::remove_file(copy.with_extension(format!("sqlite-{kind}")));
        }
        // A journal left behind would be replayed into the new copy.
        let journal = copy.with_extension("sqlite-journal");
        std::fs::write(&journal, "the old copy's").unwrap();
        let error = migrating(&path).unwrap_err();
        assert!(error.message.contains("sqlite-journal was left by a backup that is gone"), "{}", error.message);
        assert_eq!(std::fs::read(&journal).unwrap(), b"the old copy's");
        assert!(!copy.exists());
        assert_eq!(version_of(&path), 1);
        std::fs::rename(&journal, dir.path().join("aside.sqlite-journal")).unwrap();
        migrating(&path).unwrap();
        assert_eq!(version_of(&path), LATEST);
        assert_eq!(std::fs::read(&aside).unwrap(), broken);
    }

    #[test]
    fn a_store_that_fails_its_integrity_check_is_not_migrated_or_backed_up() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        {
            // An index whose recorded definition no longer matches its entries.
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch(
                "CREATE TABLE t (a, b); CREATE INDEX t_a ON t (a);
                 INSERT INTO t VALUES (1, 'x'), (2, 'y'), (3, 'z');
                 PRAGMA writable_schema = ON;
                 UPDATE sqlite_master SET sql = 'CREATE INDEX t_a ON t (b)' WHERE name = 't_a';
                 PRAGMA writable_schema = OFF;",
            )
            .unwrap();
        }
        let error = migrating(&path).unwrap_err();
        assert!(error.message.contains("integrity check"), "{}", error.message);
        assert!(error.message.contains("Nothing was changed"), "{}", error.message);
        assert_eq!(version_of(&path), 1);
        assert!(backups(dir.path()).is_empty(), "a refused start leaves no backup to pile up");
    }

    #[test]
    fn a_store_from_a_newer_engine_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), LATEST);
        Connection::open(&path).unwrap().pragma_update(None, "user_version", 99).unwrap();
        let error = open(&path).unwrap_err();
        assert!(error.message.contains("newer than this Engine knows"), "{}", error.message);
        assert_eq!(error.details["reason"], "schema_newer");
        assert_eq!(version_of(&path), 99);
        assert!(backups(dir.path()).is_empty());
        let mode: String = Connection::open(&path).unwrap().query_row("PRAGMA journal_mode", [], |row| row.get(0)).unwrap();
        assert_eq!(mode, "delete", "a refused store is not even switched to WAL");
    }

    #[test]
    fn a_migration_that_fails_partway_changes_nothing_and_keeps_its_backup() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        // A table in the way of a later migration, so the earlier ones would already have run.
        Connection::open(&path).unwrap().execute_batch("CREATE TABLE voyage_entries (x)").unwrap();
        let error = migrating(&path).unwrap_err();
        assert_eq!(error.details["reason"], "migration_refused", "{}", error.message);
        assert!(error.message.contains("Nothing was changed"), "{}", error.message);
        assert!(error.message.contains(BACKUPS), "names the backup it kept: {}", error.message);
        assert_eq!(version_of(&path), 1);
        let conn = Connection::open(&path).unwrap();
        let call: Option<i64> = conn
            .query_row("SELECT count(*) FROM pragma_table_info('idempotency') WHERE name = 'call'", [], |row| row.get(0))
            .ok();
        assert_eq!(call, Some(0), "schema 2's column was rolled back with the rest");
        assert_eq!(backups(dir.path()).len(), 1);
        assert!(!error.message.contains("CREATE"), "SQLite's message, not the migration's SQL: {}", error.message);
    }

    #[test]
    fn a_start_refused_again_on_the_same_store_reuses_its_backup() {
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 1);
        Connection::open(&path).unwrap().execute_batch("CREATE TABLE voyage_entries (x)").unwrap();
        for _ in 0..3 {
            assert_eq!(migrating(&path).unwrap_err().details["reason"], "migration_refused");
        }
        let made = backups(dir.path());
        assert_eq!(made.len(), 1, "one copy however often a client starts the Engine: {made:?}");

        // A copy that no longer checks out is never replaced or removed, and the migration is refused.
        std::fs::write(&made[0], "not a store").unwrap();
        let error = migrating(&path).unwrap_err();
        assert!(error.message.contains("no longer checks out"), "{}", error.message);
        assert!(error.message.contains(&*made[0].to_string_lossy()), "{}", error.message);
        assert_eq!(std::fs::read(&made[0]).unwrap(), b"not a store");
        assert_eq!(version_of(&path), 1);

        // A store that changed is a new backup.
        Connection::open(&path)
            .unwrap()
            .execute(
                "INSERT INTO idempotency (caller_kind, caller_id, key, op, v, at, reply)
                 VALUES ('person', 'owner', 'k2', 'settings.set', 1, 0, '{}')",
                [],
            )
            .unwrap();
        migrating(&path).unwrap_err();
        assert_eq!(backups(dir.path()).len(), 2);
    }

    #[test]
    fn the_schema_number_kept_for_the_qualified_read_store_is_never_used_or_opened() {
        assert!(MIGRATIONS.iter().all(|(to, _)| !RESERVED.contains(to)));
        assert!(MIGRATIONS.windows(2).all(|pair| pair[0].0 < pair[1].0), "versions only go up");
        let dir = tempfile::tempdir().unwrap();
        let path = store_at(dir.path(), 2);
        Connection::open(&path).unwrap().pragma_update(None, "user_version", 3).unwrap();
        let error = open(&path).unwrap_err();
        assert!(error.message.contains("schema 3"), "{}", error.message);
        assert_eq!(error.details["reason"], "schema_reserved");
        assert_eq!(version_of(&path), 3);
    }

    #[test]
    fn no_shipped_migration_takes_a_reserved_number() {
        assert!(SHIPPED.iter().all(|(to, _)| ![3, 5, 6, 7, 8, 9].contains(to)), "3 is A-005's; 5 to 9 the crew build's");
        assert!(MIGRATIONS.starts_with(SHIPPED), "every build runs the shipped migrations first, unchanged");
    }

    /// R12: until the pilot is promoted, a default build stays at 4 and refuses a store the crew build moved to 5,
    /// 6, 7, 8 or 9 as newer, before it changes anything in it.
    #[cfg(not(crew_messaging))]
    #[test]
    fn a_default_build_refuses_a_crew_store_at_5_to_9_as_newer() {
        assert_eq!(LATEST, 4);
        for version in [5, 6, 7, 8, 9] {
            let dir = tempfile::tempdir().unwrap();
            let path = store_at(dir.path(), 4);
            Connection::open(&path).unwrap().pragma_update(None, "user_version", version).unwrap();
            let before = std::fs::read(&path).unwrap();
            let error = open(&path).unwrap_err();
            assert_eq!(error.details["reason"], "schema_newer", "{version}: {}", error.message);
            assert!(error.message.contains(&format!("schema {version}, newer than this Engine knows (4)")), "{}", error.message);
            assert_eq!(std::fs::read(&path).unwrap(), before, "the store is left exactly as it was");
            assert!(backups(dir.path()).is_empty());
        }
    }

    #[test]
    fn every_commit_asks_the_drive_to_flush_its_cache() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open(&dir.path().join("fleet.sqlite")).unwrap();
        let on = |name: &str| conn.pragma_query_value(None, name, |row| row.get::<_, i64>(0)).unwrap();
        assert_eq!(on("fullfsync"), 1);
        assert_eq!(on("checkpoint_fullfsync"), 1);
        assert_eq!(on("synchronous"), 2, "FULL");
    }
}

// The disposable interaction profile has no access to open(), legacy migration
// or Q2. A single bounded canonical value keeps decision, reservation, ordered
// facts and private audit together under the same SQLite transaction.
pub(crate) fn interaction_db(path: &Path, fresh: bool) -> rusqlite::Result<Connection> {
    use rusqlite::OpenFlags;
    if fresh {
        std::fs::File::create_new(path).map_err(|_| rusqlite::Error::InvalidPath(path.to_owned()))?;
    }
    let db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    db.pragma_update(None, "synchronous", "FULL")?;
    if fresh {
        db.execute_batch("CREATE TABLE interaction(singleton INTEGER PRIMARY KEY CHECK(singleton=1), body BLOB NOT NULL); INSERT INTO interaction VALUES(1,x'');")?;
    }
    Ok(db)
}
