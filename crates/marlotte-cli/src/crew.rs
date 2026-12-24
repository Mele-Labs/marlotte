//! `marlotte crew …` and `marlotte threads …`: roles, the sessions that hold them, and the threads between them
//! (crew-messaging plan §3.13 and §3.14). Built only under `--cfg crew_messaging`.
//!
//! Claiming a role bootstraps its binding. Other crew and thread commands require a role token from
//! `--binding` or `MARLOTTE_BINDING_FILE`. A token is read from its file and sent as a header. It is never
//! printed, and a token file inside a provider's own store is refused before anything is sent.

use std::fs::{DirBuilder, OpenOptions};
use std::io::{Read, Write};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use clap::{Args, Subcommand};
use marlotte_engine_api::{
    Call, ClaimRole, Claimed, CrewBind, CrewClaim, CrewRegister, CrewRelease, CrewRoles, EngineError, ErrorCode,
    ListRoles, ListThreads, MarkRead, MessageKind, OpenThread, Operation, PostMessage, ReadThread, Reply, RoleName,
    Roles, Scope, ThreadScope, Threads, ThreadsList, ThreadsMarkRead, ThreadsOpen, ThreadsPost, ThreadsRead, With,
    THREAD_POSTED,
};
use marlotte_engine_client::{sha256_hex, ClientError, EngineClient, StreamItem};
use serde::Serialize;
use serde_json::{json, Value};

use crate::out;
use crate::{Ctx, Failure};

mod inbox;

/// Names the token file for one command, as `--binding` does.
pub const BINDING_FILE_ENV: &str = "MARLOTTE_BINDING_FILE";
/// Where `crew claim` keeps token files, under the Engine's home.
const BINDINGS: &str = "bindings";
/// What `crew wait` and any command say when the role went to another session (plan §3.13.2).
const GIVEN_AWAY: &str = "This role was given to another session.";
/// The WebSocket close code of a stream whose binding ended.
const BINDING_ENDED: u16 = 1008;
/// How long `crew wait` goes without listening, over every attempt, before it gives up. Listening this long at a
/// stretch earns the whole of it back.
const REOPEN_FOR: Duration = Duration::from_secs(10);
const REOPEN_AFTER: Duration = Duration::from_millis(250);
/// What a request that began just inside the limit still gets, so a lost connection is told as one and not as silence.
const LAST_TRY: Duration = Duration::from_secs(1);

#[derive(Subcommand)]
pub enum CrewVerb {
    /// Add a role to a Ship. Requires the role's permission.
    Register(RegisterArgs),
    /// Ask to hold a role. Makes a token file and prints a code for the owner to check.
    Claim(ClaimArgs),
    /// Give a role to the session that claimed it, once its code matches. Requires the role's permission.
    Bind(BindArgs),
    /// List roles, who holds each, and claims waiting for the owner.
    Roles(RolesArgs),
    /// End a session's hold on a role.
    Release(ReleaseArgs),
    /// Wait until a message comes for this role, then print who sent it and its subject. Never its text.
    Wait(WaitArgs),
}

#[derive(Subcommand)]
pub enum ThreadsVerb {
    /// Start a thread with other roles, or with the owner.
    Open(OpenArgs),
    /// Add a message to a thread.
    Post(PostArgs),
    /// List the threads you are in, most recent first.
    List(ListArgs),
    /// Print a thread's messages. Marks them delivered to you, not read.
    Read(ReadArgs),
    /// Print the oldest message in a thread that you have not read. Marks it delivered to you, not read.
    Inbox(inbox::InboxArgs),
    /// Mark your messages in a thread read, through one message.
    MarkRead(MarkReadArgs),
}

/// Whose token a command sends.
#[derive(Args)]
pub struct Holder {
    /// The token file of the role you hold, as `crew claim` made it. Required unless MARLOTTE_BINDING_FILE is set.
    #[arg(long, value_name = "FILE")]
    binding: Option<PathBuf>,
}

/// Whose token `marlotte call` sends.
#[derive(Args)]
pub struct CallHolder {
    /// The token file of the role you hold, as crew claim made it. Else MARLOTTE_BINDING_FILE: while it is set,
    /// every call acts as its role. Else the call is asserted, as MARLOTTE_CALLER. Not with --caller.
    #[arg(long, value_name = "FILE")]
    binding: Option<PathBuf>,
    /// Require an already running Engine and this exact role binding before sending.
    #[arg(long, value_name = "ID")]
    expect_binding: Option<String>,
}

/// The client `marlotte call` sends with: the role's token, when a binding file is named, or else an asserted
/// caller as before. `--caller` with a binding is refused: the binding would silently replace the caller, and a
/// retry across the switch would land in another caller's idempotency keys and record twice.
pub async fn for_call(ctx: &Ctx, holder: CallHolder) -> Result<EngineClient, Failure> {
    match binding_file(Holder { binding: holder.binding }) {
        Some(named) if holder.expect_binding.is_some() => {
            // Use the same token in memory for both calls. A later replacement
            // invalidates this client instead of changing who makes the write.
            let client = ctx.client()?.with_binding_token(binding_token(ctx, &named)?);
            let reply = client.call(Call::of::<CrewRoles>(&ListRoles { scope: None, presets: None })).await?;
            if !reply.ok {
                return Err(given_away(Failure::Reply(Box::new(reply))));
            }
            if reply.receipt.caller.binding != holder.expect_binding {
                return Err(Failure::Rejected(ended_error()));
            }
            Ok(client)
        }
        None if holder.expect_binding.is_some() => Err(Failure::Usage("--expect-binding requires a binding file.".into())),
        Some(named) => as_binding(ctx, &named).await,
        None => ctx.connect().await,
    }
}

#[derive(Args)]
pub struct RegisterArgs {
    #[command(flatten)]
    holder: Holder,
    #[arg(long)]
    ship: String,
    /// A lowercase name, unique in the Ship, such as ux-principal.
    #[arg(long)]
    role: String,
    #[arg(long)]
    title: String,
}

#[derive(Args)]
pub struct ClaimArgs {
    #[arg(long)]
    ship: String,
    #[arg(long)]
    role: String,
    /// Whose model the session runs, such as Anthropic.
    #[arg(long)]
    provider: String,
    /// The program the session runs in, such as Claude Code.
    #[arg(long)]
    harness: String,
    /// A few words the owner will recognise this session by.
    #[arg(long)]
    label: String,
}

#[derive(Args)]
pub struct BindArgs {
    #[command(flatten)]
    holder: Holder,
    /// The claim, cl_….
    claim: String,
    /// The code the session printed.
    #[arg(long)]
    code: String,
}

#[derive(Args)]
pub struct RolesArgs {
    #[arg(long)]
    ship: Option<String>,
    #[command(flatten)]
    holder: Holder,
}

#[derive(Args)]
pub struct ReleaseArgs {
    /// The binding to end, bd_….
    binding_id: String,
    #[arg(long)]
    reason: String,
    #[command(flatten)]
    holder: Holder,
}

#[derive(Args)]
pub struct WaitArgs {
    /// Wait only for Ship-level threads here. Add --voyage for one Voyage instead.
    #[arg(long)]
    ship: Option<String>,
    /// Limit both unread and incoming messages to this Voyage of --ship.
    #[arg(long, requires = "ship")]
    voyage: Option<String>,
    /// Wake only for this existing thread in the selected Ship or Voyage.
    #[arg(long, requires = "ship")]
    thread: Option<String>,
    #[command(flatten)]
    holder: Holder,
}

#[derive(Args)]
pub struct OpenArgs {
    #[arg(long)]
    ship: String,
    /// The Voyage the thread belongs to; left out, it belongs to the Ship.
    #[arg(long)]
    voyage: Option<String>,
    /// A role in the Ship, or owner. Give it once per party.
    #[arg(long = "with", value_name = "ROLE", required = true)]
    with: Vec<String>,
    #[arg(long)]
    subject: String,
    /// Names this attempt. Reuse it to retry after an unknown outcome.
    #[arg(long = "idempotency-key", value_name = "KEY")]
    idempotency_key: Option<String>,
    #[command(flatten)]
    holder: Holder,
}

#[derive(Args)]
pub struct PostArgs {
    /// The thread, th_….
    thread: String,
    /// The message, or - to read it from stdin.
    #[arg(long)]
    body: String,
    /// message, request or proposal.
    #[arg(long, default_value = "message")]
    kind: String,
    #[arg(long = "reply-to", value_name = "MESSAGE")]
    reply_to: Option<String>,
    /// A message of yours this one corrects.
    #[arg(long, value_name = "MESSAGE")]
    corrects: Option<String>,
    /// Names this attempt. Reuse it to retry after an unknown outcome; never send the same message with a new one.
    #[arg(long = "idempotency-key", value_name = "KEY")]
    idempotency_key: Option<String>,
    #[command(flatten)]
    holder: Holder,
}

#[derive(Args)]
pub struct ListArgs {
    /// Only threads with messages to you not yet read.
    #[arg(long)]
    unread: bool,
    #[arg(long)]
    ship: Option<String>,
    #[arg(long, requires = "ship")]
    voyage: Option<String>,
    #[command(flatten)]
    holder: Holder,
}

#[derive(Args)]
pub struct ReadArgs {
    thread: String,
    /// Find only this role's post by its original idempotency key, including posts by a previous holder.
    #[arg(long, value_name = "KEY", conflicts_with_all = ["after", "limit"])]
    key: Option<String>,
    /// Start after this message number.
    #[arg(long, value_name = "SEQ")]
    after: Option<u64>,
    #[arg(long, value_name = "N")]
    limit: Option<u32>,
    #[command(flatten)]
    holder: Holder,
}

#[derive(Args)]
pub struct MarkReadArgs {
    thread: String,
    /// The last message read, ms_….
    #[arg(long, value_name = "MESSAGE")]
    through: String,
    #[command(flatten)]
    holder: Holder,
}

pub async fn crew(ctx: &Ctx, verb: CrewVerb) -> Result<(), Failure> {
    match verb {
        CrewVerb::Register(args) => register(ctx, args).await,
        CrewVerb::Claim(args) => claim(ctx, args).await,
        CrewVerb::Bind(args) => bind(ctx, args).await,
        CrewVerb::Roles(args) => roles(ctx, args).await,
        CrewVerb::Release(args) => release(ctx, args).await,
        CrewVerb::Wait(args) => wait(ctx, args).await,
    }
}

pub async fn threads(ctx: &Ctx, verb: ThreadsVerb) -> Result<(), Failure> {
    match verb {
        ThreadsVerb::Open(args) => open(ctx, args).await,
        ThreadsVerb::Post(args) => post(ctx, args).await,
        ThreadsVerb::List(args) => list(ctx, args).await,
        ThreadsVerb::Read(args) => read(ctx, args).await,
        ThreadsVerb::Inbox(args) => inbox::inbox(ctx, args).await,
        ThreadsVerb::MarkRead(args) => mark_read(ctx, args).await,
    }
}

/// A token file, and what named it, for errors.
struct Named {
    path: PathBuf,
    by: &'static str,
}

/// The token file named by `--binding`, else by `MARLOTTE_BINDING_FILE`.
fn binding_file(holder: Holder) -> Option<Named> {
    match holder.binding {
        Some(path) => Some(Named { path, by: "--binding" }),
        None => std::env::var_os(BINDING_FILE_ENV)
            .filter(|v| !v.is_empty())
            .map(|path| Named { path: PathBuf::from(path), by: BINDING_FILE_ENV }),
    }
}

/// R9: a token file inside a provider's store (`~/.claude`, `~/.codex`, or where `CLAUDE_CONFIG_DIR` and
/// `CODEX_HOME` move them) is refused before any call, by the path as given and by where it leads.
fn outside_provider_stores(path: &Path) -> Result<(), Failure> {
    let set = |name: &str| std::env::var_os(name).filter(|v| !v.is_empty()).map(PathBuf::from);
    let user = set("HOME");
    let stores = [
        (user.as_ref().map(|home| home.join(".claude")), "~/.claude".to_owned()),
        (user.as_ref().map(|home| home.join(".codex")), "~/.codex".to_owned()),
        (set("CLAUDE_CONFIG_DIR"), "$CLAUDE_CONFIG_DIR".to_owned()),
        (set("CODEX_HOME"), "$CODEX_HOME".to_owned()),
    ];
    let given = std::env::current_dir().map(|dir| dir.join(path)).unwrap_or_else(|_| path.to_owned());
    let resolved = std::fs::canonicalize(&given).ok();
    for (root, store) in stores {
        let Some(root) = root else { continue };
        let roots = [Some(root.clone()), std::fs::canonicalize(&root).ok()];
        let inside = [Some(&given), resolved.as_ref()]
            .into_iter()
            .flatten()
            .any(|path| roots.iter().flatten().any(|root| path.starts_with(root)));
        if inside {
            return Err(Failure::Usage(format!(
                "The token file is inside {store}, a provider's store, so it was not used. Keep it under $MARLOTTE_FLEET_HOME/{BINDINGS}."
            )));
        }
    }
    Ok(())
}

/// Refuse reserved Engine files even when a flag or environment variable names one.
/// Check aliases before reading. The host sandbox remains responsible for confinement.
fn check_binding_path(home: &Path, path: &Path) -> Result<Option<std::fs::Metadata>, Failure> {
    let metadata = std::fs::metadata(path).ok();
    let private = home.join("private");
    let resolved_private = std::fs::canonicalize(&private).ok();
    let resolved = std::fs::canonicalize(path).ok();
    let reserved = [Some(path), resolved.as_deref()].into_iter().flatten().any(|p| {
        let name = p.file_name().unwrap_or_default().as_encoded_bytes().to_ascii_lowercase();
        name == b"owner.token" || name.starts_with(b"owner.token.") || name.starts_with(b"fleet.sqlite")
            || p.starts_with(&private) || resolved_private.as_ref().is_some_and(|dir| p.starts_with(dir))
    });
    if reserved || metadata.as_ref().is_some_and(|m| !m.is_file() || m.nlink() != 1) {
        return Err(Failure::Usage("Use a regular role token file outside the Engine's private files.".into()));
    }
    Ok(metadata)
}

/// The most a token file may hold. A token is far smaller; the cap keeps a wrong path, such as `/dev/zero`, from
/// being read without end.
const TOKEN_FILE_MAX: u64 = 4096;

/// A file's token, trimmed: visible ASCII only, so it can be sent as a header. Every failure is a usage error that
/// names the file and what named it, and never shows what the file holds.
fn token(named: &Named, checked: Option<std::fs::Metadata>) -> Result<String, Failure> {
    let path = &named.path;
    let usage = |what: String| Failure::Usage(format!("{} names {}, {what}", named.by, path.display()));
    let unreadable = |e: std::io::Error| {
        usage(match e.kind() {
            std::io::ErrorKind::NotFound => "but there is no file there.".to_owned(),
            std::io::ErrorKind::PermissionDenied => "which can't be read: permission denied.".to_owned(),
            _ if path.is_dir() => "which is a folder, not a file.".to_owned(),
            _ => format!("which can't be read: {}.", crate::reason(&e)),
        })
    };
    let mut bytes = Vec::new();
    let file = std::fs::File::open(path).map_err(unreadable)?;
    let actual = file.metadata().map_err(unreadable)?;
    if !checked.is_some_and(|m| m.dev() == actual.dev() && m.ino() == actual.ino() && actual.nlink() == 1) {
        return Err(usage("which changed before it could be read.".to_owned()));
    }
    file.take(TOKEN_FILE_MAX + 1).read_to_end(&mut bytes).map_err(unreadable)?;
    if bytes.len() as u64 > TOKEN_FILE_MAX {
        return Err(usage("which is larger than 4 KiB, so it is not a token file.".to_owned()));
    }
    match std::str::from_utf8(&bytes).map(str::trim) {
        Ok("") => Err(usage("which is empty.".to_owned())),
        Ok(token) if token.bytes().all(|b| b.is_ascii_graphic()) => Ok(token.to_owned()),
        _ => Err(usage("which does not hold a token.".to_owned())),
    }
}

/// Require the role before opening a connection, even on a machine with a local owner.
async fn as_holder(ctx: &Ctx, holder: Holder) -> Result<EngineClient, Failure> {
    match binding_file(holder) {
        Some(named) => as_binding(ctx, &named).await,
        None => Err(Failure::Usage(format!("This command needs a role. Use --binding FILE or set {BINDING_FILE_ENV}."))),
    }
}

async fn as_binding(ctx: &Ctx, named: &Named) -> Result<EngineClient, Failure> {
    let token = binding_token(ctx, named)?;
    Ok(ctx.connect().await?.with_binding_token(token))
}

fn binding_token(ctx: &Ctx, named: &Named) -> Result<String, Failure> {
    if ctx.caller.is_some() {
        return Err(Failure::Usage(format!(
            "--caller can't be used with a binding: {} names a token file, so the call acts as its role. Leave out --caller, or unset {BINDING_FILE_ENV}.",
            named.by
        )));
    }
    outside_provider_stores(&named.path)?;
    let checked = check_binding_path(ctx.client()?.home(), &named.path)?;
    token(named, checked)
}

/// Sends a call, saying in plain words when the token's role went to another session.
async fn send(ctx: &Ctx, client: &EngineClient, call: Call) -> Result<Reply, Failure> {
    ctx.send(client, call).await.map_err(given_away)
}

fn given_away(failure: Failure) -> Failure {
    let ended = |error: &EngineError| error.details.get("reason").and_then(Value::as_str) == Some("binding_ended");
    match failure {
        Failure::Reply(reply) if reply.error.as_ref().is_some_and(ended) => Failure::Rejected(ended_error()),
        Failure::Rejected(error) if ended(&error) => Failure::Rejected(ended_error()),
        other => other,
    }
}

fn ended_error() -> EngineError {
    EngineError::new(ErrorCode::Forbidden, GIVEN_AWAY).with("reason", "binding_ended")
}

/// The typed result, or `None` under `--json`, where the reply is already printed.
fn result<O: Operation>(ctx: &Ctx, reply: Reply) -> Result<Option<O::Output>, Failure> {
    if ctx.json {
        return Ok(None);
    }
    reply.into_result::<O>().map(Some).map_err(|e| Failure::Client(e.message))
}

/// The key a mutating command sends: the one given, or a new one said on stderr before anything is sent, so an
/// unknown outcome is retried with it and never with another (M4).
fn key(given: Option<String>) -> Result<String, Failure> {
    if let Some(key) = given {
        return Ok(key);
    }
    let mut bytes = [0u8; 16];
    getrandom::getrandom(&mut bytes).map_err(|e| Failure::Client(format!("No random key could be made: {e}.")))?;
    let key = format!("cli-{}", hex(&bytes));
    eprintln!("Key {key}. If you can't tell whether this went through, run it again with --idempotency-key {key}.");
    Ok(key)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

async fn register(ctx: &Ctx, args: RegisterArgs) -> Result<(), Failure> {
    let client = as_holder(ctx, args.holder).await?;
    let input = marlotte_engine_api::RegisterRole { scope: Scope { ship: args.ship.clone() }, role: args.role.clone(), title: args.title };
    let call = Call::of::<CrewRegister>(&input).with_idempotency_key(format!("register-{}-{}", args.ship, args.role));
    let reply = send(ctx, &client, call).await?;
    if result::<CrewRegister>(ctx, reply)?.is_some() {
        out::line(&format!("{} is a role in {}.", args.role, args.ship));
    }
    Ok(())
}

async fn claim(ctx: &Ctx, args: ClaimArgs) -> Result<(), Failure> {
    let client = ctx.connect().await?;
    let folder = client.home().join(BINDINGS);
    DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(&folder)
        .map_err(|e| Failure::Failed(format!("{} could not be made: {e}.", folder.display())))?;
    if !std::fs::symlink_metadata(&folder).is_ok_and(|m| m.is_dir() && m.mode() & 0o077 == 0) {
        return Err(Failure::Usage("The role token folder must be a private directory, not a link.".into()));
    }
    outside_provider_stores(&folder)?;
    // The token is written before the claim is sent, so a lost reply loses no token.
    let mut secret = [0u8; 32];
    getrandom::getrandom(&mut secret).map_err(|e| Failure::Client(format!("No token could be made: {e}.")))?;
    let mut name = [0u8; 8];
    getrandom::getrandom(&mut name).map_err(|e| Failure::Client(format!("No token could be made: {e}.")))?;
    let pending = folder.join(format!("claiming-{}.token", hex(&name)));
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(&pending)
        .and_then(|mut file| file.write_all(hex(&secret).as_bytes()))
        .map_err(|e| Failure::Failed(format!("The token file could not be written: {e}.")))?;
    let token_sha256 = sha256_hex(&pending).map_err(|e| Failure::Failed(format!("The token file could not be read: {e}.")))?;
    let input = ClaimRole {
        scope: Scope { ship: args.ship },
        role: args.role,
        provider: args.provider,
        harness: args.harness,
        label: args.label,
        token_sha256: token_sha256.clone(),
    };
    let call = Call::of::<CrewClaim>(&input).with_idempotency_key(format!("claim-{}", &token_sha256[..32]));
    let reply = match send(ctx, &client, call).await {
        Ok(reply) => reply,
        Err(failure) => {
            // Refused: the token is no use. Any other failure may have been a claim, so the file stays.
            if matches!(failure, Failure::Reply(_)) {
                let _ = std::fs::remove_file(&pending);
            }
            return Err(failure);
        }
    };
    let claimed: Claimed = serde_json::from_value(reply.result.clone().unwrap_or_default()).map_err(|e| Failure::Client(e.to_string()))?;
    let file = folder.join(format!("{}.token", claimed.claim));
    std::fs::rename(&pending, &file).map_err(|e| Failure::Failed(format!("The token file could not be named: {e}.")))?;
    if !ctx.json {
        out::line(&format!("Claim {}. Ask the owner to compare this code in Marlotte before approving the claim.", claimed.code));
        out::line(&format!("Token file: {}", file.display()));
    }
    Ok(())
}

async fn bind(ctx: &Ctx, args: BindArgs) -> Result<(), Failure> {
    let client = as_holder(ctx, args.holder).await?;
    let input = marlotte_engine_api::BindClaim { claim: args.claim.clone(), code: args.code };
    let call = Call::of::<CrewBind>(&input).with_idempotency_key(format!("bind-{}", args.claim));
    let reply = send(ctx, &client, call).await?;
    if let Some(bound) = result::<CrewBind>(ctx, reply)? {
        out::line(&format!("Bound as {}, epoch {}.", bound.binding, bound.epoch));
    }
    Ok(())
}

async fn roles(ctx: &Ctx, args: RolesArgs) -> Result<(), Failure> {
    let client = as_holder(ctx, args.holder).await?;
    let input = ListRoles { scope: args.ship.map(|ship| Scope { ship }), presets: None };
    let reply = send(ctx, &client, Call::of::<CrewRoles>(&input)).await?;
    let Some(Roles { roles, .. }) = result::<CrewRoles>(ctx, reply)? else {
        return Ok(());
    };
    if roles.is_empty() {
        out::line("No roles yet.");
    }
    for role in roles {
        let title = role.role.title.clone().unwrap_or_default();
        let held = match &role.holder {
            Some(holder) => format!("{} ({}, {}), {}", holder.label, holder.harness, holder.provider, holder.binding),
            None => "No one holds this role".to_owned(),
        };
        out::line(&format!("{}/{}  {title}  {held}", role.ship, role.name));
        for claim in &role.claims {
            let code = claim.code.as_deref().map(|code| format!(" code {code}")).unwrap_or_default();
            out::line(&format!("  Claim {}{code}: {} ({}, {})", claim.claim, claim.label, claim.harness, claim.provider));
        }
    }
    Ok(())
}

async fn release(ctx: &Ctx, args: ReleaseArgs) -> Result<(), Failure> {
    let client = as_holder(ctx, args.holder).await?;
    let input = marlotte_engine_api::ReleaseBinding { binding: args.binding_id.clone(), reason: args.reason };
    let call = Call::of::<CrewRelease>(&input).with_idempotency_key(format!("release-{}", args.binding_id));
    let reply = send(ctx, &client, call).await?;
    if result::<CrewRelease>(ctx, reply)?.is_some() {
        out::line(&format!("{} has ended.", args.binding_id));
    }
    Ok(())
}

fn with(name: &str, ship: &str) -> With {
    match name {
        "owner" => With::Named(name.to_owned()),
        role => With::Role(RoleName { ship: ship.to_owned(), role: role.to_owned() }),
    }
}

async fn open(ctx: &Ctx, args: OpenArgs) -> Result<(), Failure> {
    let input = OpenThread {
        with: args.with.iter().map(|name| with(name, &args.ship)).collect(),
        subject: args.subject,
        scope: ThreadScope { ship: args.ship, voyage: args.voyage },
    };
    let client = as_holder(ctx, args.holder).await?;
    let key = key(args.idempotency_key)?;
    let reply = send(ctx, &client, Call::of::<ThreadsOpen>(&input).with_idempotency_key(key)).await?;
    if let Some(opened) = result::<ThreadsOpen>(ctx, reply)? {
        out::line(&opened.thread);
    }
    Ok(())
}

async fn post(ctx: &Ctx, args: PostArgs) -> Result<(), Failure> {
    let kind = match args.kind.as_str() {
        "message" => MessageKind::Message,
        "request" => MessageKind::Request,
        "proposal" => MessageKind::Proposal,
        other => return Err(Failure::Usage(format!("--kind {other}: use message, request or proposal."))),
    };
    let body = if args.body == "-" {
        let mut body = String::new();
        std::io::stdin()
            .read_to_string(&mut body)
            .map_err(|e| Failure::Usage(format!("The message could not be read from stdin: {e}.")))?;
        body
    } else {
        args.body
    };
    let input = PostMessage { thread: args.thread, kind, body, refs: Vec::new(), reply_to: args.reply_to, corrects: args.corrects };
    let client = as_holder(ctx, args.holder).await?;
    let key = key(args.idempotency_key)?;
    let reply = send(ctx, &client, Call::of::<ThreadsPost>(&input).with_idempotency_key(key)).await?;
    if let Some(posted) = result::<ThreadsPost>(ctx, reply)? {
        out::line(&format!("{} (message {})", posted.message, posted.seq));
    }
    Ok(())
}

async fn list(ctx: &Ctx, args: ListArgs) -> Result<(), Failure> {
    let input = ListThreads {
        unread: args.unread.then_some(true),
        scope: args.ship.map(|ship| ThreadScope { ship, voyage: args.voyage }),
    };
    let client = as_holder(ctx, args.holder).await?;
    let reply = send(ctx, &client, Call::of::<ThreadsList>(&input)).await?;
    let Some(Threads { threads }) = result::<ThreadsList>(ctx, reply)? else {
        return Ok(());
    };
    if threads.is_empty() {
        out::line(if args.unread { "Nothing unread." } else { "No threads." });
    }
    for thread in threads {
        let unread = match thread.unread {
            0 => String::new(),
            n => format!("  {n} unread"),
        };
        out::line(&format!("{}  {}{unread}", thread.thread, thread.subject));
    }
    Ok(())
}

async fn read(ctx: &Ctx, args: ReadArgs) -> Result<(), Failure> {
    if args.key.as_ref().is_some_and(|key| key.is_empty() || key.len() > 128 || !key.bytes().all(|b| b.is_ascii_graphic())) {
        return Err(Failure::Usage("Use the original post key, 1 to 128 printable ASCII characters with no spaces.".into()));
    }
    let input = ReadThread { thread: args.thread, after: args.after, limit: args.limit, key: args.key };
    let client = as_holder(ctx, args.holder).await?;
    let reply = send(ctx, &client, Call::of::<ThreadsRead>(&input)).await?;
    let Some(read) = result::<ThreadsRead>(ctx, reply)? else {
        return Ok(());
    };
    if input.key.is_some() {
        // A lookup settles an uncertain send. No automatic retry and no message text on the terminal.
        match read.messages.as_slice() {
            [] => out::line("No matching post for this role in this thread. Check the thread and key before retrying."),
            [message] => out::line(&format!("Recorded message {} (sequence {}). Use --json to compare its contents.", message.message, message.seq)),
            _ => return Err(Failure::Client("More than one message matched the post key.".into())),
        }
        return Ok(());
    }
    for message in read.messages {
        out::line(&format!("{}  {}  {} {}  {}", message.seq, message.message, message.kind.as_str(), message.from, out::when(&message.posted_at, true)));
        for line in message.body.lines() {
            out::line(&format!("  {line}"));
        }
    }
    if let Some(after) = read.next_after {
        out::line(&format!("More: marlotte threads read {} --after {after}", read.thread));
    }
    Ok(())
}

async fn mark_read(ctx: &Ctx, args: MarkReadArgs) -> Result<(), Failure> {
    let input = MarkRead { thread: args.thread, through: args.through };
    let client = as_holder(ctx, args.holder).await?;
    let reply = send(ctx, &client, Call::of::<ThreadsMarkRead>(&input)).await?;
    if let Some(marked) = result::<ThreadsMarkRead>(ctx, reply)? {
        out::line(&match marked.moved {
            true => format!("Read through message {}.", marked.read_through),
            false => format!("Already read through message {}.", marked.read_through),
        });
    }
    Ok(())
}

/// What `crew wait` prints when it wakes. Never the message's text (M9).
#[derive(Serialize)]
struct Woken<'a> {
    thread: &'a str,
    message: &'a str,
    from: &'a str,
    subject: &'a str,
}

/// An unread thread, found when `crew wait` starts.
#[derive(Serialize)]
struct Unread<'a> {
    thread: &'a str,
    from: &'a [String],
    subject: &'a str,
}

/// `crew wait`: opens the stream, then looks for anything unread; with nothing, blocks until a message to this role is
/// posted. Exits 0 when there is something to read, and non-zero, never reopening, when the role went to another
/// session (R16).
async fn wait(ctx: &Ctx, args: WaitArgs) -> Result<(), Failure> {
    let scope = args.ship.map(|ship| ThreadScope { ship, voyage: args.voyage });
    let named = binding_file(args.holder)
        .ok_or_else(|| Failure::Usage(format!("crew wait needs the role's token file: --binding FILE or {BINDING_FILE_ENV}.")))?;
    let client = as_binding(ctx, &named).await?;
    let mut since = Instant::now();
    let me = answered(since, whoami(&client)).await?;
    let mut cursor = answered(since, crate::events::head(&client)).await.map_err(given_away)?;
    loop {
        let mut stream = match answered(since, client.events(Some(cursor))).await {
            Ok(stream) => stream,
            Err(error) if connection_lost(&error) && may_retry(since) => {
                tokio::time::sleep(REOPEN_AFTER).await;
                continue;
            }
            Err(error) => return Err(given_away(error)),
        };
        // Opened first, then reconciled: a message posted in between is in the list or on the stream.
        match answered(since, reconcile(ctx, &client, scope.as_ref(), args.thread.as_deref())).await {
            Ok(true) => return Ok(()),
            Ok(false) => {}
            // The same outage as a stream that does not open, so it has the same limit.
            Err(error) if connection_lost(&error) && may_retry(since) => {
                tokio::time::sleep(REOPEN_AFTER).await;
                continue;
            }
            Err(error) => return Err(error),
        }
        let opened = Instant::now();
        // Silence is what an idle Engine sounds like, so nothing here times the stream out.
        let lost = loop {
            match stream.next().await {
                Some(Ok(StreamItem::Event(event))) => {
                    cursor = event.cursor;
                    if event.kind != THREAD_POSTED {
                        continue;
                    }
                    let to_me = event.data["to"].as_array().is_some_and(|to| to.iter().any(|party| party == &json!(me)));
                    if !to_me || event.data["from"] == json!(me) {
                        continue;
                    }
                    let thread = event.data["thread"].as_str().unwrap_or_default();
                    if args.thread.as_deref().is_some_and(|selected| thread != selected) {
                        continue;
                    }
                    let from = event.data["from"].as_str().unwrap_or_default();
                    // A post event has no scope. Only the Engine's scoped list can establish membership.
                    let asked = Instant::now();
                    let lookup = described(&client, thread, from, scope.as_ref());
                    let (name, subject) = match answered(not_listening_since(since, opened, asked), lookup).await {
                        Ok(Some(found)) => found,
                        Ok(None) => continue,
                        // The message stays unread, so the reconcile after the next open finds it.
                        Err(error) if connection_lost(&error) => break asked,
                        Err(error) => return Err(error),
                    };
                    let woken = Woken { thread, message: event.data["message"].as_str().unwrap_or_default(), from, subject: &subject };
                    match ctx.json {
                        true => out::line(&serde_json::to_string(&woken).unwrap_or_default()),
                        false => out::line(&format!("New message in {thread} from {name}: {subject}  ({})", woken.message)),
                    }
                    return Ok(());
                }
                // A gap needs nothing: what was swept is in the reconcile that followed the open.
                Some(Ok(StreamItem::Control(_))) => continue,
                Some(Err(ClientError::Closed { code: BINDING_ENDED, .. })) => return Err(Failure::Rejected(ended_error())),
                // The Engine stopped or this stream fell behind: open again from the cursor and reconcile again.
                Some(Err(_)) | None => break Instant::now(),
            }
        };
        since = not_listening_since(since, opened, lost);
        if !may_retry(since) {
            return Err(Failure::Unreachable("The Engine keeps closing the connection. Run crew wait again once it is steady.".to_owned()));
        }
        tokio::time::sleep(REOPEN_AFTER).await;
    }
}

/// Moves the start of the time spent not listening past a stretch of listening, from `opened` to `lost`. A stretch
/// as long as the limit clears what was spent before it; a shorter one is only not counted.
fn not_listening_since(since: Instant, opened: Instant, lost: Instant) -> Instant {
    let listened = lost.duration_since(opened);
    if listened >= REOPEN_FOR { lost } else { since + listened }
}

/// Whether another attempt would start inside the limit.
fn may_retry(since: Instant) -> bool {
    since.elapsed() + REOPEN_AFTER < REOPEN_FOR
}

/// A request's answer, if it comes within what is left of the limit, or within [`LAST_TRY`].
async fn answered<T, E>(since: Instant, request: impl std::future::Future<Output = Result<T, E>>) -> Result<T, Failure>
where
    Failure: From<E>,
{
    let answer = tokio::time::timeout(REOPEN_FOR.saturating_sub(since.elapsed()).max(LAST_TRY), request).await;
    match answer.map(|answer| answer.map_err(Failure::from)) {
        // The client has a limit of its own. Whichever ends first, the answer is the same.
        Err(_) | Ok(Err(Failure::NotAnswering(_))) => {
            Err(Failure::Unreachable("The Engine took a request and did not answer it. Run crew wait again once it responds.".to_owned()))
        }
        Ok(answer) => answer,
    }
}

/// This token's party: the id of the role its binding holds.
async fn whoami(client: &EngineClient) -> Result<String, Failure> {
    let reply = client.call(Call::of::<CrewRoles>(&ListRoles { scope: None, presets: None })).await?;
    if !reply.ok {
        return Err(given_away(Failure::Reply(Box::new(reply))));
    }
    let binding = reply.receipt.caller.binding.clone();
    let roles: Roles = reply.into_result::<CrewRoles>().map_err(|e| Failure::Client(e.message))?;
    roles
        .roles
        .into_iter()
        .find(|role| role.holder.as_ref().map(|h| &h.binding) == binding.as_ref())
        .map(|role| role.role.id)
        .ok_or_else(|| Failure::Rejected(ended_error()))
}

/// Says what is unread, if anything is, and whether it said so.
async fn reconcile(
    ctx: &Ctx, client: &EngineClient, scope: Option<&ThreadScope>, selected: Option<&str>,
) -> Result<bool, Failure> {
    let reply = client.call(Call::of::<ThreadsList>(&ListThreads { unread: selected.is_none().then_some(true), scope: scope.cloned() })).await?;
    if !reply.ok {
        return Err(given_away(Failure::Reply(Box::new(reply))));
    }
    let threads: Threads = reply.into_result::<ThreadsList>().map_err(|e| Failure::Client(e.message))?;
    // An exact wait must distinguish a quiet conversation from a missing
    // one. Validate membership on every reconnect, before filtering unread.
    if let Some(id) = selected {
        let mut rows = threads.threads.iter().filter(|row| row.thread == id);
        if rows.next().is_none_or(|row| Some(&row.scope) != scope) || rows.next().is_some() {
            return Err(Failure::Usage("Choose one existing thread in the selected scope.".into()));
        }
    }
    let unread: Vec<(Unread<'_>, String)> = threads
        .threads
        .iter()
        .filter(|thread| selected.is_none_or(|id| id == thread.thread))
        .filter(|thread| thread.unread > 0 && scope.is_none_or(|s| s == &thread.scope))
        .map(|thread| {
            let names = thread.unread_from.iter().map(|party| name_of(thread, party)).collect::<Vec<_>>().join(", ");
            (Unread { thread: &thread.thread, from: &thread.unread_from, subject: &thread.subject }, names)
        })
        .collect();
    if unread.is_empty() {
        return Ok(false);
    }
    if ctx.json {
        let unread: Vec<&Unread<'_>> = unread.iter().map(|(unread, _)| unread).collect();
        out::line(&json!({ "unread": unread }).to_string());
    } else {
        for (unread, names) in &unread {
            out::line(&format!("Unread in {} from {names}: {}", unread.thread, unread.subject));
        }
    }
    Ok(true)
}

/// A party as people read it: the role's title, or `owner`.
fn name_of(thread: &marlotte_engine_api::ThreadShown, party: &str) -> String {
    thread
        .participants
        .iter()
        .find(|p| p.party == party)
        .and_then(|p| p.role.as_ref().and_then(|role| role.title.clone()))
        .unwrap_or_else(|| party.to_owned())
}

/// Whether a read got no usable answer, as when the Engine stops during it. A refusal is an answer.
fn connection_lost(error: &Failure) -> bool {
    matches!(error, Failure::Unreachable(_) | Failure::NotAnswering(_) | Failure::Client(_))
}

/// The sender's name and the thread's subject, for a wake.
async fn described(
    client: &EngineClient, thread: &str, from: &str, scope: Option<&ThreadScope>,
) -> Result<Option<(String, String)>, Failure> {
    let reply = client.call(Call::of::<ThreadsList>(&ListThreads { unread: None, scope: scope.cloned() })).await?;
    if !reply.ok {
        return Err(given_away(Failure::Reply(Box::new(reply))));
    }
    let threads: Threads = reply.into_result::<ThreadsList>().map_err(|e| Failure::Client(e.message))?;
    Ok(match threads.threads.iter().find(|shown| shown.thread == thread) {
        Some(shown) if scope.is_none_or(|s| s == &shown.scope) => Some((name_of(shown, from), shown.subject.clone())),
        None if scope.is_none() => Some((from.to_owned(), String::new())),
        _ => None,
    })
}
