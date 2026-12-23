//! [`Engine`]: the store, and `dispatch`, the one way to run an operation.

use std::fs::{self, DirBuilder};
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError};

use marlotte_engine_api::{
    catalogue, Call, Caller, Catalogue, CatalogueList, Cursor, Event, EventsPage, EventsSinceOp,
    EngineBuild, EngineError, EngineStatus, EngineStatusOp, NoInput, Operation, Permission, Receipt, Reply,
    Ref, ReportsCreate, ReportsList, ReportsShow, SettingsGet, SettingsSet, VoyageBrief, VoyageBriefV2, VoyageBriefV3,
    VoyageEntries, VoyageEntriesV2, VoyageListOp, VoyageRecord, VoyageRecordV2,
};
#[cfg(crew_messaging)]
use marlotte_engine_api::{NarrativesLatest, NarrativesRecord};
use rusqlite::{Connection, TransactionBehavior};
use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::Value;
use time::OffsetDateTime;

use crate::clock::{rfc3339, unix, Clock, SystemClock};
use crate::ids::ulid;
use crate::retention::{self, Swept};
use crate::store::{self, Internal};
use crate::{events, journal, reports, settings};
/// First mate's narratives, built only under `--cfg crew_messaging`: their table is schema 6, which a default build
/// reserves until the pilot is promoted, so a default Engine answers `narratives.*` with `unknown_op`. Declared here,
/// where the gate's lint is allowed, rather than in lib.rs.
#[cfg(crew_messaging)]
#[path = "narratives.rs"]
mod narratives;
#[cfg(crew_messaging)]
#[path = "pages.rs"]
pub(crate) mod pages;
#[cfg(crew_messaging)]
#[path = "places.rs"]
pub(crate) mod places;
#[cfg(crew_messaging)]
#[path = "rules.rs"]
mod rules;
#[cfg(crew_messaging)]
#[path = "decisions.rs"]
mod decisions;

#[cfg(voyage_offline)]
mod crew;
#[cfg(voyage_offline)]
use marlotte_engine_api::crew as registry;

/// The environment variable that moves the Engine's home, as tests do.
pub const HOME_ENV: &str = "MARLOTTE_FLEET_HOME";

/// `MARLOTTE_FLEET_HOME`, else `~/Library/Application Support/Marlotte/Fleet/`.
pub fn default_home() -> Result<PathBuf, EngineError> {
    if let Some(home) = std::env::var_os(HOME_ENV).filter(|home| !home.is_empty()) {
        return Ok(PathBuf::from(home));
    }
    let user = std::env::var_os("HOME")
        .filter(|home| !home.is_empty())
        .ok_or_else(|| EngineError::internal("Neither MARLOTTE_FLEET_HOME nor HOME is set."))?;
    Ok(PathBuf::from(user).join("Library/Application Support/Marlotte/Fleet"))
}

/// What an operation's handler works with, inside the call's transaction.
pub(crate) struct Ctx<'a> {
    pub engine: &'a Engine,
    pub db: &'a Connection,
    pub caller: &'a Caller,
    pub now: OffsetDateTime,
    /// The call's idempotency key and its canonical call, when it is a mutating call that has one.
    pub key: Option<(&'a str, &'a str)>,
    /// Events written in this transaction, told to listeners once it commits.
    pub events: Vec<Event>,
    /// Folders written in this transaction, removed if it does not commit.
    pub cleanup: Vec<PathBuf>,
    /// The call's receipt id, for rows that name it (A-011).
    #[cfg(crew_messaging)]
    pub receipt: &'a str,
    /// The authorization and rule the call ran under, written on its receipt.
    #[cfg(crew_messaging)]
    pub attribution: Option<(String, marlotte_engine_api::Rule)>,
    /// Set by a refusal whose writes must commit with its receipt: a request it raised, a request it closed.
    #[cfg(crew_messaging)]
    pub keep: bool,
}

impl Ctx<'_> {
    pub fn now_unix(&self) -> i64 {
        unix(self.now)
    }

    pub fn emit(&mut self, kind: &str, data: &impl Serialize) -> Result<(), EngineError> {
        self.emit_about(kind, 1, None, data)
    }

    /// Emits an event at version `v` of its type, whose envelope names the Voyage it is about.
    pub fn emit_about(&mut self, kind: &str, v: u32, voyage: Option<&Ref>, data: &impl Serialize) -> Result<(), EngineError> {
        let event = events::emit(self.db, self.now, kind, v, voyage, data)?;
        self.events.push(event);
        Ok(())
    }
}

type Handler = Box<dyn Fn(&mut Ctx<'_>, Value) -> Result<Value, EngineError> + Send + Sync>;

/// A served operation: its catalogue entry's facts and the handler behind it.
struct Op {
    name: &'static str,
    v: u32,
    permission: Option<Permission>,
    mutating: bool,
    run: Handler,
}

fn op<O: Operation>(handler: fn(&mut Ctx<'_>, O::Input) -> Result<O::Output, EngineError>) -> Op {
    Op {
        name: O::NAME,
        v: O::V,
        permission: O::PERMISSION,
        mutating: O::MUTATING,
        run: Box::new(move |ctx, input| {
            let output = handler(ctx, decode(input)?)?;
            serde_json::to_value(output).internal()
        }),
    }
}

/// An operation whose handler reads its own input, for one whose failures `decode` alone cannot name.
fn op_reading<O: Operation>(handler: fn(&mut Ctx<'_>, Value) -> Result<O::Output, EngineError>) -> Op {
    Op {
        name: O::NAME,
        v: O::V,
        permission: O::PERMISSION,
        mutating: O::MUTATING,
        run: Box::new(move |ctx, input| serde_json::to_value(handler(ctx, input)?).internal()),
    }
}

/// The names of the operations that change something, for the test that holds a rollback to them.
#[cfg(all(test, crew_messaging))]
pub(crate) fn mutating() -> std::collections::BTreeSet<&'static str> {
    operations().iter().filter(|op| op.mutating).map(|op| op.name).collect()
}

/// Every operation `dispatch` serves. A test holds it to the API crate's catalogue.
fn operations() -> Vec<Op> {
    vec![
        op::<CatalogueList>(|ctx, NoInput {}| Ok(ctx.engine.catalogue().clone())),
        op::<EngineStatusOp>(|ctx, NoInput {}| ctx.engine.status_in(ctx.db, ctx.now)),
        op::<ReportsCreate>(reports::create),
        op::<ReportsList>(reports::list),
        op::<ReportsShow>(reports::show),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::ReportsListV2>(reports::list_v2),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::ReportsShowV2>(reports::show_v2),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::ReportsResolve>(reports::resolve),
        op::<EventsSinceOp>(events::since),
        op::<SettingsGet>(settings::get),
        op::<SettingsSet>(settings::set),
        op_reading::<VoyageRecord>(journal::record_v1),
        op_reading::<VoyageRecordV2>(journal::record),
        op::<VoyageBrief>(journal::brief_v1),
        op::<VoyageBriefV2>(journal::brief),
        op::<VoyageBriefV3>(journal::brief_v3),
        op::<VoyageListOp>(journal::list),
        op::<VoyageEntries>(journal::entries_v1),
        op::<VoyageEntriesV2>(journal::entries),
        #[cfg(crew_messaging)]
        op::<NarrativesRecord>(narratives::record),
        #[cfg(crew_messaging)]
        op::<NarrativesLatest>(narratives::latest),
        #[cfg(voyage_offline)]
        op::<registry::List>(crew::list),
        #[cfg(voyage_offline)]
        op::<registry::Set>(crew::set),
        #[cfg(voyage_offline)]
        op::<registry::Send>(crew::send),
        #[cfg(voyage_offline)]
        op::<registry::Read>(crew::inbox),
        #[cfg(voyage_offline)]
        op::<registry::Note>(crew::note),
        #[cfg(voyage_offline)]
        op::<registry::Ack>(crew::ack),
        #[cfg(voyage_offline)]
        op::<registry::Presence>(crew::presence),
        #[cfg(voyage_offline)]
        op::<registry::Leave>(crew::leave),
        #[cfg(voyage_offline)]
        op::<registry::DeliveryStatus>(crew::delivery),
        #[cfg(voyage_offline)]
        op::<registry::Wake>(crew::wake),
        #[cfg(voyage_offline)]
        op::<registry::Wakes>(crew::wakes),
        #[cfg(voyage_offline)]
        op::<registry::TakeWake>(crew::take_wake),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::CrewRoles>(crate::registry::roles),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::CrewRegister>(crate::registry::register),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::CrewClaim>(crate::registry::claim),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::CrewClaimHosted>(crate::registry::claim_hosted),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::CrewLookupHosted>(crate::registry::lookup_hosted),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::CrewWithdrawHosted>(crate::registry::withdraw_hosted),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::CrewBind>(crate::registry::bind),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::CrewRelease>(crate::registry::release),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::CrewStructure>(crate::registry::structure),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::CrewSetStructure>(crate::registry::set_structure),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::ThreadsOpen>(crate::registry::open),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::ThreadsPost>(crate::registry::post),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthorityPreviewMessagingLimit>(crate::registry::preview_messaging_limit),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthorityLimitToMessaging>(crate::registry::limit_to_messaging),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::ThreadsPostToHolder>(crate::registry::post_to_holder),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::ThreadsList>(crate::registry::list),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::ThreadsRead>(crate::registry::read),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::ThreadsMarkRead>(crate::registry::mark_read),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthorityGrant>(crate::registry::grant),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthoritySetMode>(crate::registry::set_mode),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthorityRevoke>(crate::registry::revoke),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthorityRequest>(crate::registry::ask),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthorityDecide>(crate::registry::decide),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthorityReleaseHold>(crate::registry::release_hold),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthorityHistory>(crate::registry::history),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthorityRequests>(crate::registry::requests),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthorityDone>(crate::registry::done),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::CrewRoster>(crate::registry::roster),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthorityUse>(crate::registry::use_external),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthorityOutcome>(crate::registry::outcome),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::AuthorityUsage>(crate::registry::usage),
        // The Ship's Pages: crew build only, not approved for real data (schema 9).
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::PagesRead>(pages::read_v1),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::PagesReadV2>(pages::read),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::PagesSave>(pages::save),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::PagesList>(pages::list_v1),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::PagesListV2>(pages::list),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::PagesReadV3>(places::read),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::PagesListV3>(places::list),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::PagesArrange>(places::arrange),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::LooksSet>(places::looks::set),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::LooksList>(places::looks::list),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::LayoutsSet>(places::layouts::set),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::LayoutsList>(places::layouts::list),
        // What a Ship has decided, and its rules: crew build only, not approved for real data (schema 10).
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::DecisionsSave>(decisions::save),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::DecisionsConfirm>(decisions::confirm),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::DecisionsDraft>(decisions::draft),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::DecisionsList>(decisions::list),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::DecisionsRead>(decisions::read),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::DecisionsDrafts>(decisions::drafts),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::RulesSave>(rules::save),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::RulesList>(rules::list),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::RulesPlan>(rules::plan),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::RulesSubmit>(rules::submit),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::RulesAnswer>(rules::answer),
        #[cfg(crew_messaging)]
        op::<marlotte_engine_api::RulesReady>(rules::ready),
    ]
}

/// Reads an operation's input. A failure names the field, such as `part.line`, in plain words.
fn decode<I: DeserializeOwned>(input: Value) -> Result<I, EngineError> {
    decode_at("", input)
}

/// Reads part of an operation's input found at `at`, such as `body`, naming failures from there.
pub(crate) fn decode_at<I: DeserializeOwned>(at: &str, input: Value) -> Result<I, EngineError> {
    let input = if input.is_null() { Value::Object(Default::default()) } else { input };
    serde_path_to_error::deserialize(input).map_err(|e| {
        let path = match (at, e.path().to_string()) {
            (at, path) if path == "." => at.to_owned(),
            ("", path) => path,
            (at, path) => format!("{at}.{path}"),
        };
        let inner = e.into_inner().to_string();
        let quoted = |prefix: &str| {
            let rest = inner.strip_prefix(prefix)?;
            rest.split('`').next()
        };
        let join = |name: &str| if path.is_empty() { name.to_owned() } else { format!("{path}.{name}") };
        if let Some(name) = quoted("missing field `") {
            let field = join(name);
            return EngineError::bad_input(&field, format!("The input needs {field}."));
        }
        if quoted("unknown field `").is_some() {
            return EngineError::bad_input(&path, format!("The input has no field called {path}."));
        }
        let name = if path.is_empty() { "The input" } else { path.as_str() };
        let message = match expected(&inner) {
            _ if inner.starts_with("not an Engine cursor") => format!("{name} must be a cursor the Engine gave you."),
            Some(what) => format!("{name} must be {what}{}.", example(&path)),
            None => format!("{name} is not valid."),
        };
        EngineError::bad_input(&path, message)
    })
}

/// What serde wanted, in plain words, from its message: `invalid type: string "a", expected u64`
/// becomes `a whole number`.
fn expected(serde_message: &str) -> Option<String> {
    if let Some(rest) = serde_message.strip_prefix("unknown variant `") {
        let (_, choices) = rest.split_once("expected ")?;
        let names: Vec<&str> = choices.split('`').skip(1).step_by(2).collect();
        return (!names.is_empty()).then(|| format!("one of {}", names.join(", ")));
    }
    let (_, wanted) = serde_message.rsplit_once(", expected ")?;
    let wanted = wanted.trim();
    let plain = match wanted {
        "u8" | "u16" | "u32" | "u64" | "usize" | "i8" | "i16" | "i32" | "i64" | "isize" => "a whole number",
        "f32" | "f64" => "a number",
        "a string" | "a borrowed string" | "a string or null" => "text",
        "a boolean" => "true or false",
        w if w.starts_with("a sequence") => "a list",
        w if w.starts_with("a map") || w.starts_with("struct ") => "an object",
        _ => return None,
    };
    Some(plain.to_owned())
}

/// A value to show for the fields people most often get wrong.
fn example(path: &str) -> &'static str {
    match path {
        "report" | "before" => ", such as 142",
        "limit" => ", such as 20",
        _ => "",
    }
}

pub type Listener = Box<dyn Fn(&Event) + Send + Sync>;

/// Names a listener added by [`Engine::subscribe`].
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct SubscriptionId(u64);

/// A listener now hearing every event after `head`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Subscription {
    pub id: SubscriptionId,
    /// The newest event when the listener was added. Replay up to it with [`Engine::read_events`];
    /// everything after it reaches the listener.
    pub head: Cursor,
}

/// Marlotte's Engine over one home folder. Share it across threads behind an `Arc`.
pub struct Engine {
    home: PathBuf,
    db: Mutex<Connection>,
    clock: Arc<dyn Clock>,
    opened_at: OffsetDateTime,
    ops: Vec<Op>,
    catalogue: OnceLock<Catalogue>,
    listeners: Mutex<Vec<(SubscriptionId, Listener)>>,
    next_listener: AtomicU64,
    build: Option<EngineBuild>,
    fleetd_sha256: Option<String>,
    /// Refusal receipts for bad credentials this minute (crew-messaging plan K5).
    #[cfg(crew_messaging)]
    refusals: Mutex<crate::registry::RefusalBound>,
    /// Why this start replaced the owner token, if it did.
    #[cfg(crew_messaging)]
    owner_replaced: Option<&'static str>,
    /// Open event streams per binding, for `crew.listening` (plan §3.13.4). In memory: a start opens none.
    #[cfg(crew_messaging)]
    streams: Mutex<std::collections::HashMap<String, u32>>,
    /// A test's seam: run once after the caller is resolved and before the write transaction begins, so a test can
    /// land another Engine's commit exactly there.
    #[cfg(all(test, crew_messaging))]
    before_write: Mutex<Option<Box<dyn FnOnce() + Send>>>,
}

impl Engine {
    /// Opens or creates the Engine's store in `home`, made mode 0700.
    pub fn open(home: impl Into<PathBuf>) -> Result<Self, EngineError> {
        Self::open_with_clock(home, Arc::new(SystemClock))
    }

    /// Why this start replaced the owner token (`no_row`, `no_file` or `mismatch`), if it did, for
    /// marlotte-fleetd to log. The same is kept in the store and announced as `crew.owner_replaced`.
    #[cfg(crew_messaging)]
    pub fn owner_replaced(&self) -> Option<&'static str> {
        self.owner_replaced
    }

    /// As [`Engine::open`], reading the time from `clock`.
    pub fn open_with_clock(home: impl Into<PathBuf>, clock: Arc<dyn Clock>) -> Result<Self, EngineError> {
        let home = home.into();
        #[cfg(crew_messaging)]
        crate::registry::check_home(&home)?;
        DirBuilder::new().recursive(true).mode(0o700).create(&home).internal()?;
        fs::set_permissions(&home, fs::Permissions::from_mode(0o700)).internal()?;
        #[allow(unused_mut)]
        let (mut db, _owner_replaced) = store::open_reporting(&home.join("fleet.sqlite"))?;
        #[cfg(crew_messaging)]
        crate::registry::nobody_listening(&mut db, clock.now())?;
        #[cfg(voyage_offline)]
        crew::open(&db)?;
        Ok(Self {
            opened_at: clock.now(),
            home,
            db: Mutex::new(db),
            clock,
            ops: operations(),
            catalogue: OnceLock::new(),
            listeners: Mutex::new(Vec::new()),
            next_listener: AtomicU64::new(1),
            build: None,
            fleetd_sha256: None,
            #[cfg(crew_messaging)]
            refusals: Mutex::default(),
            #[cfg(crew_messaging)]
            owner_replaced: _owner_replaced,
            #[cfg(crew_messaging)]
            streams: Mutex::default(),
            #[cfg(all(test, crew_messaging))]
            before_write: Mutex::new(None),
        })
    }

    /// Names the build of `marlotte-fleetd` that runs this Engine, and its binary's sha256, for `fleet.status`. The
    /// service sets them once, before it serves; an Engine run in-process names none.
    pub fn with_build(mut self, build: EngineBuild, fleetd_sha256: Option<String>) -> Self {
        self.build = Some(build);
        self.fleetd_sha256 = fleetd_sha256;
        self
    }

    /// Runs `hook` once, between the next call's checks and its write transaction.
    #[cfg(all(test, crew_messaging))]
    pub(crate) fn before_next_write(&self, hook: impl FnOnce() + Send + 'static) {
        *self.before_write.lock().unwrap() = Some(Box::new(hook));
    }

    pub fn home(&self) -> &Path {
        &self.home
    }

    fn lock_db(&self) -> MutexGuard<'_, Connection> {
        self.db.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn catalogue(&self) -> &Catalogue {
        self.catalogue.get_or_init(catalogue)
    }

    /// The versions of `name` this Engine runs, oldest first.
    fn versions(&self, name: &str) -> Vec<u32> {
        let mut vs: Vec<u32> = self.ops.iter().filter(|op| op.name == name).map(|op| op.v).collect();
        vs.sort_unstable();
        vs
    }

    fn find(&self, name: &str, v: Option<u32>) -> Option<&Op> {
        let named = self.ops.iter().filter(|op| op.name == name);
        match v {
            Some(v) => named.into_iter().find(|op| op.v == v),
            None => named.max_by_key(|op| op.v),
        }
    }

    /// Runs one call for `caller`. Every operation goes through here: it finds the operation,
    /// checks the caller's permission, reads the input, honours `idempotency_key`, runs the
    /// operation in one transaction and writes a receipt, refused or not.
    pub fn dispatch(&self, call: Call, caller: &Caller) -> Reply {
        let now = self.clock.now();
        let mut conn = self.lock_db();
        let op = self.find(&call.op, call.v);
        // A presented credential is checked before anything else: the caller is who it proves, or the call is
        // refused (crew-messaging plan §3.13.3).
        #[cfg(crew_messaging)]
        let proved;
        #[cfg(crew_messaging)]
        let presented = caller;
        #[cfg(crew_messaging)]
        let caller = match crate::registry::resolve(&conn, caller) {
            Ok(None) => caller,
            Ok(Some(found)) => {
                proved = found;
                &proved
            }
            Err(refusal) => return self.refuse_credential(&conn, &call, op, refusal, now),
        };
        #[allow(unused_mut)]
        let mut receipt = Receipt {
            id: format!("rc_{}", ulid(now)),
            op: call.op.clone(),
            v: op.map(|op| op.v).or(call.v),
            caller: caller.clone(),
            at: rfc3339(unix(now)),
            outcome: String::new(),
            #[cfg(crew_messaging)]
            authorization: None,
            #[cfg(crew_messaging)]
            rule: None,
            #[cfg(crew_messaging)]
            owner_channel: crate::registry::is_owner(caller).then(|| "file".to_owned()),
        };
        // A binding caller's refusal receipt names the call's key by its hash, so whoever holds the role next can
        // tell what was refused when the reply was lost (plan §3.13.2).
        #[cfg(crew_messaging)]
        if caller.binding.is_some() {
            receipt.caller.key_sha256 = call.idempotency_key.as_deref().map(|key| crate::registry::sha256_hex(key.as_bytes()));
        }
        let Some(op) = op else {
            return refuse(&conn, receipt, EngineError::unknown_op(&call.op, call.v, &self.versions(&call.op)), now);
        };
        if let Some(permission) = op.permission.filter(|p| !caller.grants.allows(*p)) {
            return refuse(&conn, receipt, EngineError::forbidden(op.name, permission.as_str()), now);
        }
        // Even a replay of a private Page conflict requires a freshly resolved identity.
        #[cfg(crew_messaging)]
        if let Err(error) = pages::authorize(caller, presented.credential.is_some(), op.name) {
            return refuse(&conn, receipt, error, now);
        }
        #[cfg(crew_messaging)]
        if let Err(error) = rules::authorize(caller, presented.credential.is_some(), op.name) {
            return refuse(&conn, receipt, error, now);
        }
        // Registration can invalidate an asserted label after a successful
        // call. A cached reply must not bypass the in-transaction guard.
        #[cfg(crew_messaging)]
        if let Err(error) = crate::registry::not_a_registered_role(&conn, caller, op.name) {
            return refuse(&conn, receipt, error, now);
        }
        #[cfg(crew_messaging)]
        if let Err(error) = crate::registry::before_replay(caller, op.name) {
            return refuse(&conn, receipt, error, now);
        }
        let key = call.idempotency_key.as_deref().filter(|_| op.mutating);
        // Crew callers may enter through separate local connections. Resolve
        // their cached replies only after acquiring the writer transaction.
        #[cfg(voyage_offline)]
        let early_key = key.filter(|_| !op.name.starts_with("crew."));
        #[cfg(not(voyage_offline))]
        let early_key = key;
        #[cfg(crew_messaging)]
        let early_key = early_key.filter(|_| !pages::private(op.name));
        let canonical = key.map(|_| store::canonical(op.name, op.v, &call.input));
        if let (Some(key), Some(canonical)) = (early_key, &canonical) {
            match store::remembered(&conn, caller, key) {
                Ok(None) => {}
                Ok(Some(first)) if first.op != op.name || first.v != op.v => {
                    let error = EngineError::refused(
                        "idempotency_key_reused",
                        format!("The idempotency key {key} was already used for {} version {}.", first.op, first.v),
                    );
                    return refuse(&conn, receipt, error, now);
                }
                Ok(Some(first)) if first.call.as_ref().is_some_and(|call| call != canonical) => {
                    let error = EngineError::refused(
                        "idempotency_key_reused",
                        format!(
                            "The idempotency key {key} was already used for {} version {} with other input.",
                            first.op, first.v
                        ),
                    );
                    return refuse(&conn, receipt, error, now);
                }
                #[cfg(crew_messaging)]
                Ok(Some(first)) => match crate::journal::answer_lost_its_ship(&conn, op.name, &call.input, &first.reply) {
                    Ok(false) => return first.reply,
                    // The journal puts the Ship back, and that reply replaces this one.
                    Ok(true) => {}
                    Err(error) => return refuse(&conn, receipt, error, now),
                },
                #[cfg(not(crew_messaging))]
                Ok(Some(first)) => return first.reply,
                Err(error) => return refuse(&conn, receipt, error, now),
            }
        }
        let key = key.zip(canonical.as_deref());
        // The authorization a binding's call would run under, read before its transaction: one revoked or replaced
        // by the time it commits refuses it (A-011, Replacement).
        #[cfg(crew_messaging)]
        let pre: Pre = crate::registry::preselect(&conn, caller, op.name, &call.input, unix(now));
        #[cfg(not(crew_messaging))]
        let pre: Pre = ();
        #[cfg(all(test, crew_messaging))]
        if let Some(hook) = self.before_write.lock().unwrap_or_else(PoisonError::into_inner).take() {
            hook();
        }
        match self.run(&mut conn, op, call.input, caller, now, &receipt, key, pre, #[cfg(crew_messaging)] presented) {
            Ok((reply, mut events)) => {
                if op.name == ReportsCreate::NAME {
                    // The report is saved whatever the sweep does; the hourly sweep tries again.
                    if let Ok((_, swept)) = retention::sweep(&mut conn, &self.home, now) {
                        events.extend(swept);
                    }
                }
                self.notify(&events);
                reply
            }
            Err(error) => refuse(&conn, receipt, error, now),
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn run(
        &self,
        conn: &mut Connection,
        op: &Op,
        input: Value,
        caller: &Caller,
        now: OffsetDateTime,
        receipt: &Receipt,
        key: Option<(&str, &str)>,
        #[allow(unused_variables)] pre: Pre,
        #[cfg(crew_messaging)] presented: &Caller,
    ) -> Result<(Reply, Vec<Event>), EngineError> {
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate).internal()?;
        // A binding replaced while this call waited is refused here, in the transaction that would commit it.
        #[cfg(crew_messaging)]
        crate::registry::still_live(&tx, caller)?;
        #[cfg(crew_messaging)]
        crate::registry::not_a_registered_role(&tx, caller, op.name)?;
        #[cfg(crew_messaging)]
        if pages::private(op.name) {
            if let Some(existing) = pages::replay(&tx, presented, caller, op.name, key)? {
                return Ok((existing, Vec::new()));
            }
        }
        #[cfg(voyage_offline)]
        if op.name.starts_with("crew.") {
            crew::authorize(&tx, caller, op.name, op.mutating, key.map(|(id, _)| id))?;
            if !input.is_object() {
                return Err(EngineError::bad_input("", "Expected a crew object."));
            }
            if let Some((id, canonical)) = key {
                if let Some(first) = store::remembered(&tx, caller, id)? {
                    if first.op != op.name || first.v != op.v || first.call.as_deref() != Some(canonical) {
                        return Err(EngineError::refused("idempotency_key_reused", "This key names a different call."));
                    }
                    return Ok((first.reply, Vec::new()));
                }
            }
        }
        // Receipt time records arrival. Crew eligibility must use the time
        // after acquiring the writer, even when another connection delayed us.
        #[cfg(voyage_offline)]
        let eligibility_time = if op.name.starts_with("crew.") { self.clock.now() } else { now };
        let mut ctx = Ctx {
            engine: self,
            db: &tx,
            caller,
            key,
            #[cfg(voyage_offline)]
            now: eligibility_time,
            #[cfg(not(voyage_offline))]
            now,
            events: Vec::new(),
            cleanup: Vec::new(),
            #[cfg(crew_messaging)]
            receipt: &receipt.id,
            #[cfg(crew_messaging)]
            attribution: None,
            #[cfg(crew_messaging)]
            keep: false,
        };
        // Claims and grants can expire while waiting for the writer. A binding can raise a request on any gated call. Keep receipt arrival time unchanged.
        #[cfg(crew_messaging)]
        if caller.binding.is_some() || op.name.starts_with("crew.") || op.name.starts_with("authority.") {
            ctx.now = self.clock.now();
        }
        // A binding's call is checked against its role's authorizations in the transaction that would commit it.
        #[cfg(crew_messaging)]
        let gated = crate::registry::gate(&mut ctx, op.name, &input, pre);
        #[cfg(not(crew_messaging))]
        let gated: Result<(), EngineError> = Ok(());
        let ran = gated.and_then(|()| (op.run)(&mut ctx, input));
        #[cfg(crew_messaging)]
        let attribution = ctx.attribution.clone();
        let outcome = ran.and_then(|result| {
            #[cfg(crew_messaging)]
            if op.mutating && (op.name.starts_with("authority.") || op.name == "crew.bind") {
                crate::registry::preview::retire_changed(&mut ctx)?;
            }
            #[allow(unused_mut)]
            let mut receipt = Receipt {
                outcome: "ok".to_owned(),
                ..receipt.clone()
            };
            #[cfg(crew_messaging)]
            {
                receipt.caller.key_sha256 = None;
                if let Some((authorization, rule)) = attribution {
                    receipt.authorization = Some(authorization);
                    receipt.rule = Some(rule);
                }
            }
            let reply = Reply::success(result, receipt);
            store::write_receipt(&tx, &reply.receipt, unix(now))?;
            if let Some((key, call)) = key {
                store::remember(&tx, caller, key, call, &reply, unix(now))?;
            }
            Ok(reply)
        });
        // A refusal that raised or closed a request commits it, with its receipt, so the request outlives the
        // refused call. The key is not remembered: the same call may be made again once the owner answers.
        #[cfg(crew_messaging)]
        let outcome = match outcome {
            Err(error) if ctx.keep => {
                let mut receipt = Receipt { outcome: error.code.as_str().to_owned(), ..receipt.clone() };
                if let Some((authorization, rule)) = ctx.attribution.clone() {
                    receipt.authorization = Some(authorization);
                    receipt.rule = Some(rule);
                }
                store::write_receipt(&tx, &receipt, unix(now)).map(|()| Reply::failure(error, receipt))
            }
            outcome => outcome,
        };
        let Ctx { events, cleanup, .. } = ctx;
        match outcome.and_then(|reply| tx.commit().internal().map(|()| reply)) {
            Ok(reply) => Ok((reply, events)),
            Err(error) => {
                for dir in cleanup {
                    let _ = fs::remove_dir_all(dir);
                }
                Err(error)
            }
        }
    }

    /// Refuses a call whose credential proved nothing. Its receipt is written while its pool's bound allows (plan
    /// K5); past it the call is refused all the same, the reply names no receipt id, and its `receipt` detail says
    /// which cap was reached.
    #[cfg(crew_messaging)]
    fn refuse_credential(
        &self,
        conn: &Connection,
        call: &Call,
        op: Option<&Op>,
        refusal: crate::registry::Refusal,
        now: OffsetDateTime,
    ) -> Reply {
        let mut caller = refusal.caller;
        if caller.binding.is_some() {
            caller.key_sha256 = call.idempotency_key.as_deref().map(|key| crate::registry::sha256_hex(key.as_bytes()));
        }
        let receipt = Receipt {
            id: format!("rc_{}", ulid(now)),
            op: call.op.clone(),
            v: op.map(|op| op.v).or(call.v),
            caller,
            at: rfc3339(unix(now)),
            outcome: String::new(),
            authorization: None,
            rule: None,
            owner_channel: None,
        };
        let admitted =
            self.refusals.lock().unwrap_or_else(PoisonError::into_inner).admit(refusal.pool, &refusal.token_sha256, unix(now));
        match admitted {
            Ok(()) => refuse(conn, receipt, refusal.error, now),
            // Nothing was stored, so the reply names no receipt id.
            Err(capped) => {
                let error = refusal.error.with("receipt", format!("not kept: {capped}"));
                let receipt = Receipt { id: String::new(), outcome: error.code.as_str().to_owned(), ..receipt };
                Reply::failure(error, receipt)
            }
        }
    }

    /// The caller a presented credential proves, for a route that is not an operation, such as the event stream.
    /// A caller that presented none comes back as it was.
    #[cfg(crew_messaging)]
    pub fn authenticate(&self, caller: &Caller) -> Result<Caller, EngineError> {
        match crate::registry::resolve(&self.lock_db(), caller) {
            Ok(found) => Ok(found.unwrap_or_else(|| caller.clone())),
            Err(refusal) => Err(refusal.error),
        }
    }

    /// What `caller`, as [`Engine::authenticate`] returned it, may see of the event log.
    #[cfg(crew_messaging)]
    pub fn audience(&self, caller: &Caller) -> Result<crate::registry::Audience, EngineError> {
        crate::registry::Audience::of(&self.lock_db(), caller)
    }

    #[cfg(crew_messaging)]
    pub(crate) fn has_listener(&self, binding: &str) -> bool {
        self.streams.lock().unwrap_or_else(PoisonError::into_inner).contains_key(binding)
    }

    /// Counts a binding's event stream opening (`open`) or closing. When its count goes from 0 to 1 or from 1 to 0
    /// the Engine records `crew.listening`. Nothing else records it: no heartbeat, no timer.
    #[cfg(crew_messaging)]
    pub fn listening(&self, binding: &str, open: bool) -> Result<(), EngineError> {
        let mut conn = self.lock_db();
        let mut streams = self.streams.lock().unwrap_or_else(PoisonError::into_inner);
        let count = streams.entry(binding.to_owned()).or_insert(0);
        let changed = match open {
            true => {
                *count += 1;
                *count == 1
            }
            // A close with no open stream counted changes nothing.
            false if *count == 0 => false,
            false => {
                *count -= 1;
                *count == 0
            }
        };
        if *count == 0 {
            streams.remove(binding);
        }
        if changed {
            let event = match crate::registry::record_listening(&mut conn, self.clock.now(), binding, open) {
                Ok(event) => event,
                Err(error) => {
                    // A failed open will never be closed by the stream handler.
                    // A failed close still means the socket is gone.
                    if open {
                        streams.remove(binding);
                    }
                    return Err(error);
                }
            };
            self.notify(&[event]);
        }
        Ok(())
    }

    /// Runs the retention sweep now. The daemon calls it hourly; `dispatch` runs it after each
    /// `reports.create`.
    pub fn sweep(&self) -> Result<Swept, EngineError> {
        let now = self.clock.now();
        let mut conn = self.lock_db();
        let (swept, events) = retention::sweep(&mut conn, &self.home, now)?;
        self.notify(&events);
        Ok(swept)
    }

    /// Adds a listener that hears every event committed from now on, in order. It runs on the
    /// thread that made the change, with the Engine's store locked, so it must not block or call back
    /// into the Engine: send the event into a channel.
    ///
    /// For a stream that resumes from a cursor: subscribe, buffer what the listener hears, page
    /// [`Engine::read_events`] from the client's cursor until `next_cursor` reaches `head`, then
    /// send the buffered events. Nothing is missed or sent twice.
    pub fn subscribe(&self, listener: impl Fn(&Event) + Send + Sync + 'static) -> Result<Subscription, EngineError> {
        let conn = self.lock_db();
        let head = events::head(&conn)?;
        let id = SubscriptionId(self.next_listener.fetch_add(1, Ordering::Relaxed));
        self.listeners
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .push((id, Box::new(listener)));
        Ok(Subscription { id, head })
    }

    pub fn unsubscribe(&self, id: SubscriptionId) {
        self.listeners
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .retain(|(listener, _)| *listener != id);
    }

    /// A page of events after `after` (from the oldest kept when `None`), with a gap when
    /// retention removed some after it. `limit` defaults to 500 and is at most 5000. The daemon
    /// checks the caller holds `events.read` before streaming.
    pub fn read_events(&self, after: Option<Cursor>, limit: Option<u32>) -> Result<EventsPage, EngineError> {
        let limit = events::limit(limit)?;
        events::read(&self.lock_db(), after, limit)
    }

    /// Called with the store still locked, so listeners hear events in commit order.
    fn notify(&self, events: &[Event]) {
        if events.is_empty() {
            return;
        }
        let listeners = self.listeners.lock().unwrap_or_else(PoisonError::into_inner);
        for event in events {
            for (_, listener) in listeners.iter() {
                listener(event);
            }
        }
    }

    fn status_in(&self, conn: &Connection, now: OffsetDateTime) -> Result<EngineStatus, EngineError> {
        let file_len = |name: &str| fs::metadata(self.home.join(name)).map_or(0, |m| m.len());
        Ok(EngineStatus {
            version: env!("CARGO_PKG_VERSION").to_owned(),
            home: self.home.to_string_lossy().into_owned(),
            pid: std::process::id(),
            uptime_ms: (now - self.opened_at).whole_milliseconds().max(0) as u64,
            reports: store::report_counts(conn)?,
            attachment_bytes: store::attachment_bytes(conn)?,
            database_bytes: file_len("fleet.sqlite") + file_len("fleet.sqlite-wal"),
            cursor: events::head(conn)?,
            build: self.build.clone(),
            fleetd_sha256: self.fleetd_sha256.clone(),
            schema: Some(store::schema(conn)?),
        })
    }
}

/// The authorization `dispatch` read for a binding's call before its transaction began.
#[cfg(crew_messaging)]
type Pre = Option<String>;
#[cfg(not(crew_messaging))]
type Pre = ();

/// Writes a refused call's receipt and builds its reply. The reply goes out even if the receipt
/// cannot be written, since the store is then what failed.
fn refuse(conn: &Connection, receipt: Receipt, error: EngineError, now: OffsetDateTime) -> Reply {
    let receipt = Receipt {
        outcome: error.code.as_str().to_owned(),
        ..receipt
    };
    let _ = store::write_receipt(conn, &receipt, unix(now));
    Reply::failure(error, receipt)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_catalogue_entry_is_served_and_nothing_else() {
        let served: Vec<(&str, u32)> = operations().iter().map(|op| (op.name, op.v)).collect();
        let listed: Vec<(String, u32)> = catalogue().operations.into_iter().map(|op| (op.name, op.v)).collect();
        assert_eq!(
            served,
            listed.iter().map(|(name, v)| (name.as_str(), *v)).collect::<Vec<_>>()
        );
    }

    /// The Pages, rules and decisions operations are the crew build's alone.
    #[cfg(not(crew_messaging))]
    #[test]
    fn a_default_build_has_no_pages_rules_or_decisions_operations() {
        assert!(!catalogue().operations.iter().any(|op| ["pages.", "rules.", "decisions."].iter().any(|p| op.name.starts_with(p))));
    }

    #[cfg(crew_messaging)]
    #[test]
    fn a_claim_expiring_while_waiting_for_the_writer_is_refused_on_both_routes() {
        use crate::registry::sha256_hex;
        use marlotte_engine_api::{CallerKind, Credential};
        use serde_json::json;
        for direct in [true, false] {
            let dir = tempfile::tempdir().unwrap();
            let clock = Arc::new(crate::ManualClock::new(OffsetDateTime::now_utc()));
            let engine = Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
            let owner_token = fs::read_to_string(dir.path().join("private/owner.token")).unwrap();
            let owner = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(owner_token.as_bytes()) }, Some(501));
            let session = Caller::socket(CallerKind::Agent, "session", Some(501));
            let call = |op: &str, input: Value, caller: &Caller| engine.dispatch(Call::new(op, input).with_idempotency_key(op), caller);
            let role = json!({"scope":{"ship":"marlotte"},"role":"first-mate","title":"First mate"});
            assert!(call("crew.register", role, &owner).ok);
            let claim = call("crew.claim", json!({
                "scope":{"ship":"marlotte"}, "role":"first-mate", "provider":"Anthropic", "harness":"Claude Code",
                "label":"test", "token_sha256":sha256_hex(b"fixture")
            }), &session).result.unwrap();
            let request: String = engine.lock_db().query_row("SELECT id FROM authority_request WHERE kind='bind'", [], |r| r.get(0)).unwrap();
            *engine.before_write.lock().unwrap() = Some(Box::new(move || clock.advance(time::Duration::days(1))));
            let reply = if direct {
                call("crew.bind", json!({"claim":claim["claim"],"code":claim["code"]}), &owner)
            } else {
                call("authority.decide", json!({"request":request,"answer":"allowed"}), &owner)
            };
            assert_eq!(reply.error.unwrap().details["reason"], json!("request_closed"));
            let n: i64 = engine.lock_db().query_row("SELECT COUNT(*) FROM crew_binding", [], |r| r.get(0)).unwrap();
            assert_eq!(n, 0);
        }
    }

    #[cfg(crew_messaging)]
    #[test]
    fn waiting_for_the_writer_cannot_reveal_expired_claims_or_reuse_expired_approvals() {
        use crate::registry::sha256_hex;
        use marlotte_engine_api::{CallerKind, Credential};
        use serde_json::json;
        for op in ["crew.roles", "authority.requests", "settings.set"] {
            let dir = tempfile::tempdir().unwrap();
            let clock = Arc::new(crate::ManualClock::new(OffsetDateTime::now_utc()));
            let engine = Engine::open_with_clock(dir.path(), clock.clone()).unwrap();
            let owner_token = fs::read_to_string(dir.path().join("private/owner.token")).unwrap();
            let owner = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(owner_token.as_bytes()) }, Some(501));
            let session = Caller::socket(CallerKind::Agent, "session", Some(501));
            let call = |op: &str, input: Value, caller: &Caller| engine.dispatch(Call::new(op, input).with_idempotency_key(op), caller);
            let role = json!({"scope":{"ship":"marlotte"},"role":"first-mate","title":"First mate"});
            assert!(call("crew.register", role, &owner).ok);
            let claim = call("crew.claim", json!({
                "scope":{"ship":"marlotte"}, "role":"first-mate", "provider":"Anthropic", "harness":"Claude Code",
                "label":"test", "token_sha256":sha256_hex(b"fixture")
            }), &session).result.unwrap();

            let fm = Caller::presenting(Credential::Binding { token_sha256: sha256_hex(b"fixture") }, Some(501));
            let settings = || call("settings.set", json!({"key":"retention.report_max_age_days","value":30}), &fm)
                .error.unwrap().details["request"].clone();
            let old = if op == "settings.set" {
                assert!(call("crew.bind", json!({"claim":claim["claim"],"code":claim["code"]}), &owner).ok);
                Some(settings())
            } else {
                None
            };
            *engine.before_write.lock().unwrap() = Some(Box::new(move || clock.advance(time::Duration::days(1))));
            if let Some(old) = old {
                let new = settings();
                assert!(new.is_string() && old.is_string() && old != new);
            } else if op == "crew.roles" {
                assert_eq!(call(op, json!({}), &owner).result.unwrap()["roles"][0]["claims"], json!([]));
            } else {
                assert_eq!(call(op, json!({"state":"pending"}), &owner).result.unwrap()["requests"], json!([]));
            }
        }
    }

    /// R13, with the order forced: a bind from another Engine on the same store commits after this call resolved
    /// its binding and before its write transaction began. Only the check inside that transaction can refuse it.
    #[cfg(crew_messaging)]
    #[test]
    fn r13_a_bind_that_lands_between_resolve_and_the_write_is_caught_in_the_transaction() {
        use marlotte_engine_api::{Credential, ErrorCode};
        use serde_json::json;

        use crate::registry::sha256_hex;

        let dir = tempfile::tempdir().unwrap();
        let engine = Engine::open(dir.path()).unwrap();
        let owner_token = fs::read_to_string(dir.path().join("private/owner.token")).unwrap();
        let owner = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(owner_token.as_bytes()) }, Some(501));
        let session = Caller::socket(marlotte_engine_api::CallerKind::Agent, "session", Some(501));
        let call = |engine: &Engine, caller: &Caller, op: &str, input: Value, key: &str| {
            engine.dispatch(Call::new(op, input).with_idempotency_key(key), caller)
        };
        let claim = |engine: &Engine, token: &str| {
            let input = json!({
                "scope": { "ship": "marlotte" }, "role": "first-mate", "provider": "Anthropic", "harness": "Claude Code",
                "label": "test", "token_sha256": sha256_hex(token.as_bytes()),
            });
            let reply = call(engine, &session, "crew.claim", input, &format!("claim-{token}"));
            let result = reply.result.unwrap();
            json!({ "claim": result["claim"], "code": result["code"] })
        };
        let register = json!({ "scope": { "ship": "marlotte" }, "role": "first-mate", "title": "First mate" });
        assert!(call(&engine, &owner, "crew.register", register, "register").ok);
        assert!(call(&engine, &owner, "crew.bind", claim(&engine, "token-a"), "bind-a").ok);
        let replacing = claim(&engine, "token-b");

        let ran = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let (home, hook_owner, flag) = (dir.path().to_owned(), owner.clone(), ran.clone());
        *engine.before_write.lock().unwrap() = Some(Box::new(move || {
            let other = Engine::open(&home).unwrap();
            assert!(other.dispatch(Call::new("crew.bind", replacing).with_idempotency_key("bind-b"), &hook_owner).ok);
            flag.store(true, Ordering::SeqCst);
        }));
        let holder = Caller::presenting(Credential::Binding { token_sha256: sha256_hex(b"token-a") }, Some(501));
        let record = json!({
            "voyage": "crew-test", "kind": "voyage", "level": "recorded",
            "body": { "title": "Crew test", "goal": "Prove the live check", "status": "open" },
        });
        let reply = call(&engine, &holder, "voyage.record", record, "between");
        assert!(ran.load(Ordering::SeqCst), "the bind landed between resolve and the write");

        let error = reply.error.unwrap_or_else(|| panic!("a replaced holder's call committed: {:?}", reply.result));
        assert_eq!((error.code, &error.details["reason"]), (ErrorCode::Forbidden, &json!("binding_ended")));
        assert_eq!((reply.receipt.caller.epoch, reply.receipt.outcome.as_str()), (Some(1), "forbidden"));
        let conn = engine.lock_db();
        let entries: i64 = conn.query_row("SELECT count(*) FROM voyage_entries", [], |r| r.get(0)).unwrap();
        assert_eq!(entries, 0, "nothing written");
        let kept: i64 = conn.query_row("SELECT count(*) FROM receipts WHERE id = ?1", [&reply.receipt.id], |r| r.get(0)).unwrap();
        assert_eq!(kept, 1, "the refusal's receipt is kept");
    }

    /// Of the crew bindings only the First mate's writes the narrative; another role's is refused and still reads
    /// it (review-1 of engine/narratives).
    #[cfg(crew_messaging)]
    #[test]
    fn only_the_first_mates_binding_writes_the_narrative() {
        use marlotte_engine_api::{Credential, ErrorCode};
        use serde_json::json;

        use crate::registry::sha256_hex;

        let dir = tempfile::tempdir().unwrap();
        let engine = Engine::open(dir.path()).unwrap();
        let owner_token = fs::read_to_string(dir.path().join("private/owner.token")).unwrap();
        let owner = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(owner_token.as_bytes()) }, Some(501));
        let session = Caller::socket(marlotte_engine_api::CallerKind::Agent, "session", Some(501));
        let call = |caller: &Caller, op: &str, input: Value, key: &str| {
            engine.dispatch(Call::new(op, input).with_idempotency_key(key), caller)
        };
        let bound = |role: &str, title: &str| {
            let register = json!({ "scope": { "ship": "marlotte" }, "role": role, "title": title });
            assert!(call(&owner, "crew.register", register, &format!("register-{role}")).ok);
            let token = format!("token-{role}");
            let input = json!({
                "scope": { "ship": "marlotte" }, "role": role, "provider": "Anthropic", "harness": "Claude Code",
                "label": "test", "token_sha256": sha256_hex(token.as_bytes()),
            });
            let result = call(&session, "crew.claim", input, &format!("claim-{role}")).result.unwrap();
            let claim = json!({ "claim": result["claim"], "code": result["code"] });
            assert!(call(&owner, "crew.bind", claim, &format!("bind-{role}")).ok);
            Caller::presenting(Credential::Binding { token_sha256: sha256_hex(token.as_bytes()) }, Some(501))
        };
        let first_mate = bound("first-mate", "First mate");
        let navigator = bound("navigator", "Navigator");
        let record = json!({
            "voyage": "crew-test", "kind": "voyage", "level": "recorded",
            "body": { "title": "Crew test", "goal": "Prove who narrates", "status": "open" },
        });
        let seq = call(&first_mate, "voyage.record", record, "voyage").result.unwrap()["seq"].as_u64().unwrap();
        let narrative =
            json!({ "subject": "ship", "title": "Narratives", "line": "Engine is adding narratives.", "basis_seq": seq });

        let refused = call(&navigator, "narratives.record", narrative.clone(), "navigator");
        let error = refused.error.unwrap_or_else(|| panic!("a navigator's narrative committed: {:?}", refused.result));
        assert_eq!(error.code, ErrorCode::Forbidden, "{}", error.message);

        // The role is the one the Engine read from the binding, never one the caller names. An asserted caller holds
        // no narrative.write, whatever id it gives, and a navigator's token that asserts first-mate stays a navigator.
        let navigator_as_first_mate = Caller { id: "first-mate@marlotte".into(), ..navigator.clone() };
        for (asserted, key) in [
            (session.clone(), "session"),
            (Caller::socket(marlotte_engine_api::CallerKind::Agent, "first-mate@elsewhere", Some(501)), "elsewhere"),
            (Caller::socket(marlotte_engine_api::CallerKind::Agent, "first-mate@marlotte", Some(501)), "named"),
            (navigator_as_first_mate, "navigator-named"),
        ] {
            let refused = call(&asserted, "narratives.record", narrative.clone(), key);
            let error = refused.error.unwrap_or_else(|| panic!("{key}: a narrative committed: {:?}", refused.result));
            assert_eq!(error.code, ErrorCode::Forbidden, "{key}: {}", error.message);
        }
        let written = call(&first_mate, "narratives.record", narrative, "first-mate");
        assert!(written.ok, "{:?}", written.error);
        let read = engine.dispatch(Call::new("narratives.latest", json!({ "subject": "ship" })), &navigator);
        let read = read.result.unwrap();
        assert_eq!(read["narrative"]["line"], "Engine is adding narratives.");
        assert_eq!(read["narrative"]["caller"], "agent:first-mate@marlotte", "only the First mate's line was recorded");
        let owner_writes = call(&owner, "narratives.record", json!({ "subject": "ship", "line": "Owner.", "basis_seq": seq }), "owner");
        assert!(owner_writes.ok, "the owner holds narrative.write: {:?}", owner_writes.error);
    }

    /// C of Architecture's addendum: the narrative grant follows the First mate role, not a session. A handoff
    /// rebinds the role; the new binding writes with no new grant, the old one is fenced off, and the narrative it
    /// wrote stays the latest until the new binding writes one.
    #[cfg(crew_messaging)]
    #[test]
    fn a_handoff_moves_the_narrative_to_the_new_first_mate_binding() {
        use marlotte_engine_api::{Credential, ErrorCode};
        use serde_json::json;

        use crate::registry::sha256_hex;

        let dir = tempfile::tempdir().unwrap();
        let engine = Engine::open(dir.path()).unwrap();
        let owner_token = fs::read_to_string(dir.path().join("private/owner.token")).unwrap();
        let owner = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(owner_token.as_bytes()) }, Some(501));
        let session = Caller::socket(marlotte_engine_api::CallerKind::Agent, "session", Some(501));
        let call = |caller: &Caller, op: &str, input: Value, key: &str| {
            engine.dispatch(Call::new(op, input).with_idempotency_key(key), caller)
        };
        let register = json!({ "scope": { "ship": "marlotte" }, "role": "first-mate", "title": "First mate" });
        assert!(call(&owner, "crew.register", register, "register").ok);
        let bind = |name: &str, harness: &str| {
            let token = format!("token-{name}");
            let input = json!({
                "scope": { "ship": "marlotte" }, "role": "first-mate", "provider": "Anthropic", "harness": harness,
                "label": name, "token_sha256": sha256_hex(token.as_bytes()),
            });
            let result = call(&session, "crew.claim", input, &format!("claim-{name}")).result.unwrap();
            let claim = json!({ "claim": result["claim"], "code": result["code"] });
            assert!(call(&owner, "crew.bind", claim, &format!("bind-{name}")).ok);
            Caller::presenting(Credential::Binding { token_sha256: sha256_hex(token.as_bytes()) }, Some(501))
        };
        let a = bind("a", "Claude Code");
        let record = json!({
            "voyage": "handoff", "kind": "voyage", "level": "recorded",
            "body": { "title": "Handoff", "goal": "Prove the grant follows the role", "status": "open" },
        });
        let seq = call(&a, "voyage.record", record, "voyage").result.unwrap()["seq"].as_u64().unwrap();
        let narrative = |line: &str| json!({ "subject": "ship", "title": "Handoff", "line": line, "basis_seq": seq });
        let latest = || engine.dispatch(Call::new("narratives.latest", json!({ "subject": "ship" })), &owner).result.unwrap();

        assert!(call(&a, "narratives.record", narrative("Written by A."), "a-1").ok);
        let b = bind("b", "Codex");

        let fenced = call(&a, "narratives.record", narrative("A again."), "a-2");
        let error = fenced.error.unwrap_or_else(|| panic!("the old binding wrote after the handoff: {:?}", fenced.result));
        assert_eq!(error.code, ErrorCode::Forbidden, "{}", error.message);
        assert_eq!(error.details["reason"], "binding_ended", "{}", error.message);
        assert_eq!(latest()["narrative"]["line"], "Written by A.", "the handoff alone changes nothing on Home");
        assert_eq!(latest()["narrative"]["caller"], "agent:first-mate@marlotte");

        let written = call(&b, "narratives.record", narrative("Written by B."), "b-1");
        assert!(written.ok, "the new binding writes with no new grant: {:?}", written.error);
        assert_eq!(latest()["narrative"]["line"], "Written by B.");
        assert_eq!(latest()["narrative"]["caller"], "agent:first-mate@marlotte", "the role wrote both");

        let db = engine.db.lock().unwrap();
        let bindings: Vec<Option<String>> = db
            .prepare("SELECT binding FROM narratives ORDER BY seq")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        assert!(matches!(&bindings[..], [Some(x), Some(y)] if x.starts_with("bd_") && y.starts_with("bd_") && x != y), "{bindings:?}");
    }

    /// A-011, Replacement, with the order forced: the owner replaces the row a call was preselected under after
    /// it was read and before the call's write transaction began. The call is refused with
    /// `authorization_revoked`, writes nothing, and keeps its receipt; a retry runs under the successor.
    #[cfg(crew_messaging)]
    #[test]
    fn a_call_whose_authorization_is_replaced_before_it_commits_is_refused_as_revoked() {
        use marlotte_engine_api::{Credential, ErrorCode};
        use serde_json::json;

        use crate::registry::sha256_hex;

        let dir = tempfile::tempdir().unwrap();
        let engine = Engine::open(dir.path()).unwrap();
        let owner_token = fs::read_to_string(dir.path().join("private/owner.token")).unwrap();
        let owner = Caller::presenting(Credential::Owner { token_sha256: sha256_hex(owner_token.as_bytes()) }, Some(501));
        let session = Caller::socket(marlotte_engine_api::CallerKind::Agent, "session", Some(501));
        let call = |engine: &Engine, caller: &Caller, op: &str, input: Value, key: &str| {
            engine.dispatch(Call::new(op, input).with_idempotency_key(key), caller)
        };
        let register = json!({ "scope": { "ship": "marlotte" }, "role": "first-mate", "title": "First mate" });
        assert!(call(&engine, &owner, "crew.register", register, "register").ok);
        let input = json!({
            "scope": { "ship": "marlotte" }, "role": "first-mate", "provider": "Anthropic", "harness": "Claude Code",
            "label": "test", "token_sha256": sha256_hex(b"token-a"),
        });
        let claimed = call(&engine, &session, "crew.claim", input, "claim").result.unwrap();
        assert!(call(&engine, &owner, "crew.bind", json!({ "claim": claimed["claim"], "code": claimed["code"] }), "bind").ok);
        let row: String = engine
            .lock_db()
            .query_row(
                "SELECT id FROM authority_authorization WHERE capability = 'voyage.write' AND revoked_at IS NULL",
                [],
                |r| r.get(0),
            )
            .unwrap();

        let ran = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let (home, hook_owner, flag, replaced) = (dir.path().to_owned(), owner.clone(), ran.clone(), row.clone());
        *engine.before_write.lock().unwrap() = Some(Box::new(move || {
            let other = Engine::open(&home).unwrap();
            let set = json!({ "authorization": replaced, "mode": "automatic", "reason": "Same mode, new row." });
            assert!(other.dispatch(Call::new("authority.set_mode", set).with_idempotency_key("set"), &hook_owner).ok);
            flag.store(true, Ordering::SeqCst);
        }));
        let holder = Caller::presenting(Credential::Binding { token_sha256: sha256_hex(b"token-a") }, Some(501));
        let record = json!({
            "voyage": "in-flight", "kind": "voyage", "level": "recorded",
            "body": { "title": "In flight", "goal": "Prove the replacement check", "status": "open" },
        });
        let reply = call(&engine, &holder, "voyage.record", record.clone(), "between");
        assert!(ran.load(Ordering::SeqCst), "the replacement landed between the read and the write");
        let error = reply.error.unwrap_or_else(|| panic!("a call under a replaced row committed: {:?}", reply.result));
        assert_eq!((error.code, &error.details["reason"]), (ErrorCode::Refused, &json!("authorization_revoked")));
        assert_eq!(error.details["authorization"], json!(row));
        {
            let conn = engine.lock_db();
            let entries: i64 = conn.query_row("SELECT count(*) FROM voyage_entries", [], |r| r.get(0)).unwrap();
            assert_eq!(entries, 0, "nothing written");
            let kept: i64 = conn.query_row("SELECT count(*) FROM receipts WHERE id = ?1", [&reply.receipt.id], |r| r.get(0)).unwrap();
            assert_eq!(kept, 1, "the refusal's receipt is kept");
        }
        // Tried again, the call runs under the successor.
        assert!(call(&engine, &holder, "voyage.record", record, "again").ok);
    }
}
