//! `marlotte`: Marlotte's Engine from a terminal. `marlotte call` runs any operation in the
//! catalogue; `reports`, `events` and `engine` are typed wrappers over the operations they name.
//! `build offer` is the one command that does not call Engine: it builds a preview of the app.
//! Output is written for people; `--json` prints the reply exactly as the API sent it, for agents,
//! and every failure as one `{"ok":false,"error":{"code","message"}}` object on stdout. The design
//! is `docs/fleet/api.md`, "The CLI".
//!
//! Exit status: 0 when the reply is `ok`, 1 for an error reply, 2 when the Engine could not be reached
//! or started, 64 when the command itself was wrong and nothing was sent.

// `crew_messaging` gates the crew commands until they are promoted (crew-messaging plan §3.14.9). It is declared
// nowhere, and a derived subcommand's cfg can't take a narrower allow.
#![allow(unexpected_cfgs)]

mod build;
/// `crew` and `threads`, built only under `--cfg crew_messaging`.
#[cfg(crew_messaging)]
mod crew;
mod events;
mod engine;
mod out;
mod reports;

use std::io::Read;
use std::path::PathBuf;
use std::process::ExitCode;
use std::time::Duration;

use clap::{Args, CommandFactory, Parser, Subcommand};
use marlotte_engine_api::{parse_caller_header, Call, Catalogue, CatalogueList, Cursor, EngineError, Operation, Reply};
use marlotte_engine_client::{find_engined, ClientError, EngineClient, CALLER_ENV};
use serde::Serialize;
use serde_json::Value;

use crate::out::Style;

/// Exit status for a command that was wrong before anything was sent, as sysexits' `EX_USAGE`.
const USAGE: u8 = 64;
/// How long a start runs before the command says what it is waiting for.
const SAY_STARTING_AFTER: Duration = Duration::from_secs(3);

#[derive(Parser)]
#[command(
    name = "marlotte",
    version,
    about = "Send feedback reports about Marlotte and read them back.",
    after_help = "Examples:\n  marlotte reports send --note \"The footer overlaps the Save button\"\n  marlotte reports list\n  marlotte events follow"
)]
struct Cli {
    /// Print the reply as JSON on one line, and any failure as a JSON error, for scripts and agents.
    #[arg(long, global = true, help_heading = "Global options")]
    json: bool,
    /// Act as this caller, such as agent:8b03ffe6. KIND is person, agent, job, app or service. Overrides MARLOTTE_CALLER.
    #[arg(long, global = true, value_name = "KIND:ID", help_heading = "Global options")]
    caller: Option<String>,
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Send, list and read feedback reports.
    Reports {
        #[command(subcommand)]
        verb: ReportsVerb,
    },
    /// Watch what changes in the Engine as it happens.
    Events {
        #[command(subcommand)]
        verb: EventsVerb,
    },
    /// Check that the Engine, the local service that keeps reports, is running.
    #[command(alias = "fleet")]
    Engine {
        #[command(subcommand)]
        verb: EngineVerb,
    },
    /// Build Marlotte.app from this worktree to try before it merges.
    Build {
        #[command(subcommand)]
        verb: BuildVerb,
    },
    /// Run any operation by name, for scripts. List them: marlotte call catalogue.list
    Call(CallArgs),
    /// Roles in a Ship and the sessions that hold them.
    #[cfg(crew_messaging)]
    Crew {
        #[command(subcommand)]
        verb: crew::CrewVerb,
    },
    /// Threads between roles and the owner.
    #[cfg(crew_messaging)]
    Threads {
        #[command(subcommand)]
        verb: crew::ThreadsVerb,
    },
}

#[derive(Subcommand)]
enum BuildVerb {
    /// Build and sign Marlotte.app from this worktree, offer it to this Mac's app as a preview build, and publish it to
    /// GitHub Releases.
    Offer(build::OfferArgs),
}

#[derive(Subcommand)]
enum ReportsVerb {
    /// Save a report.
    Send(Box<reports::SendArgs>),
    /// List reports, newest first.
    List(reports::ListArgs),
    /// Show one report in full.
    Show(reports::ShowArgs),
}

#[derive(Subcommand)]
enum EventsVerb {
    /// Print events as they happen, until Ctrl-C. Starts from now unless told otherwise.
    Follow(events::FollowArgs),
}

#[derive(Subcommand)]
enum EngineVerb {
    /// Show whether the Engine is running, where it keeps its files, and how full they are.
    Status,
    /// Stop the Engine on this Mac.
    Stop,
    /// Stop the Engine and start it again, the way it had been started.
    Restart,
}

#[derive(Args)]
struct CallArgs {
    /// The operation, such as reports.show.
    op: String,
    /// The operation's version; the newest when left out.
    #[arg(long = "op-version", value_name = "N", allow_negative_numbers = true)]
    op_version: Option<u32>,
    /// What to give the operation, as JSON, or - to read it from stdin.
    #[arg(long, value_name = "JSON", default_value = "{}")]
    input: String,
    /// Names this attempt, so sending it again does it once. Reuse the key to retry after an unknown outcome.
    #[arg(long = "idempotency-key", value_name = "KEY")]
    idempotency_key: Option<String>,
    #[cfg(crew_messaging)]
    #[command(flatten)]
    holder: crew::CallHolder,
}

fn main() -> ExitCode {
    let cli = match Cli::try_parse() {
        Ok(cli) => cli,
        Err(e) if !e.use_stderr() => {
            let _ = e.print();
            return ExitCode::SUCCESS;
        }
        Err(e) => {
            // The flags did not parse, so whether `--json` was given is read from the arguments.
            if std::env::args_os().any(|arg| arg == "--json") {
                out::line(&failure_json("usage", &usage_sentence(&e), None));
            } else {
                eprintln!("{}", usage_sentence(&e));
            }
            return ExitCode::from(USAGE);
        }
    };
    let ctx = Ctx {
        json: cli.json,
        caller: cli.caller,
        // Flags are named in errors, except where the input is the caller's own JSON.
        flags: !matches!(cli.command, Command::Call(_)),
        style: Style::detect(),
    };
    let runtime = match tokio::runtime::Builder::new_current_thread().enable_all().build() {
        Ok(runtime) => runtime,
        Err(e) => {
            eprintln!("marlotte could not start: {e}.");
            return ExitCode::FAILURE;
        }
    };
    match runtime.block_on(run(&ctx, cli.command)) {
        Ok(()) => ExitCode::SUCCESS,
        Err(failure) => failure.report(&ctx),
    }
}

/// A clap error as one sentence of ours: sentence case, no usage block, and where to look next.
fn usage_sentence(error: &clap::Error) -> String {
    use clap::error::{ContextKind, ContextValue, ErrorKind};
    let text = |kind: ContextKind| match error.get(kind) {
        Some(ContextValue::String(text)) => Some(text.clone()),
        Some(ContextValue::Strings(texts)) => texts.first().cloned(),
        Some(ContextValue::StyledStr(text)) => Some(text.to_string()),
        _ => None,
    };
    // `--limit <N>` is `--limit`, and `<REPORT>` is `REPORT`.
    let name = |text: String| {
        let first = text.split_whitespace().next().unwrap_or_default().to_owned();
        first.trim_matches(['<', '>']).to_owned()
    };
    let command = command_path();
    let see = format!("See: {command} --help");
    let unquoted = |text: String| text.trim_matches('\'').to_owned();
    match error.kind() {
        ErrorKind::UnknownArgument => {
            let arg = text(ContextKind::InvalidArg).map(name).unwrap_or_default();
            let tip = text(ContextKind::SuggestedArg)
                .map(|suggested| format!(" Did you mean {}?", name(suggested)))
                .unwrap_or_default();
            let what = if arg.starts_with('-') { "flag" } else { "word" };
            format!("Unknown {what} {arg}.{tip} {see}")
        }
        ErrorKind::InvalidSubcommand => {
            let word = text(ContextKind::InvalidSubcommand).map(unquoted).unwrap_or_default();
            let tip = text(ContextKind::SuggestedSubcommand)
                .map(|suggested| format!(" A similar subcommand exists: {}.", unquoted(suggested)))
                .unwrap_or_default();
            format!("Unknown command {word}.{tip} {see}")
        }
        ErrorKind::MissingSubcommand | ErrorKind::DisplayHelpOnMissingArgumentOrSubcommand => {
            format!("This needs a command. {see}")
        }
        ErrorKind::MissingRequiredArgument => {
            let args = match error.get(ContextKind::InvalidArg) {
                Some(ContextValue::Strings(args)) => args.iter().cloned().map(name).collect::<Vec<_>>().join(" and "),
                _ => text(ContextKind::InvalidArg).map(name).unwrap_or_default(),
            };
            format!("Missing {args}. {see}")
        }
        ErrorKind::ArgumentConflict => {
            let arg = text(ContextKind::InvalidArg).map(name).unwrap_or_default();
            let prior = text(ContextKind::PriorArg).map(name).unwrap_or_default();
            format!("{arg} and {prior} can't be used together.")
        }
        ErrorKind::InvalidValue if text(ContextKind::InvalidValue).is_some_and(|value| value.is_empty()) => {
            let arg = text(ContextKind::InvalidArg).map(name).unwrap_or_default();
            format!("{arg} needs a value. {see}")
        }
        ErrorKind::ValueValidation => {
            let arg = text(ContextKind::InvalidArg).map(name).unwrap_or_default();
            match NUMBERS.iter().find(|(flag, _, _)| *flag == arg) {
                Some((_, what, example)) => format!("{arg} must be {what}, such as {example}."),
                None => {
                    use std::error::Error;
                    let reason = error.source().map(ToString::to_string).unwrap_or_default();
                    format!("{arg} {}.", reason.trim_end_matches('.'))
                }
            }
        }
        // Whatever else clap says, cut to its first line, without `error:` or its tips.
        _ => {
            let rendered = error.render().to_string();
            let first = rendered.lines().next().unwrap_or_default().trim().trim_start_matches("error:").trim().to_owned();
            let mut chars = first.chars();
            let sentence: String = chars.next().map(|c| c.to_uppercase().chain(chars).collect()).unwrap_or_default();
            if sentence.ends_with('.') { sentence } else { format!("{sentence}. {see}") }
        }
    }
}

/// The command being run, as far as the arguments name one: `marlotte reports list`.
fn command_path() -> String {
    let mut command = Cli::command();
    let mut path = vec!["marlotte".to_owned()];
    for arg in std::env::args().skip(1).filter(|arg| !arg.starts_with('-')) {
        match command.find_subcommand(&arg).cloned() {
            Some(sub) => {
                path.push(arg);
                command = sub;
            }
            None => break,
        }
    }
    path.join(" ")
}

/// The flags and arguments that take a number, what to call it and an example, for the sentence
/// that says what was wrong with one.
const NUMBERS: [(&str, &str, &str); 5] = [
    ("--limit", "a whole number", "20"),
    ("--before", "a report number", "142"),
    ("REPORT", "a report number", "142"),
    ("--part-line", "a whole number", "12"),
    ("--op-version", "a whole number", "1"),
];

/// Every failure under `--json`: `ok` first, then the error.
#[derive(Serialize)]
struct Failed<E: Serialize> {
    ok: bool,
    error: E,
}

impl<E: Serialize> Failed<E> {
    fn json(error: E) -> String {
        serde_json::to_string(&Self { ok: false, error }).unwrap_or_default()
    }
}

/// The error object of a failure the CLI found itself. `cursor` is there only for a stream that
/// ended: the last cursor read, or null when none was.
#[derive(Serialize)]
struct CliError<'a> {
    code: &'a str,
    message: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    cursor: Option<Option<String>>,
}

fn failure_json(code: &str, message: &str, cursor: Option<Option<String>>) -> String {
    Failed::json(CliError { code, message, cursor })
}

/// Whoever is calling must be KIND:ID, from `--caller` or else `MARLOTTE_CALLER`, before anything
/// is sent.
fn check_caller(ctx: &Ctx) -> Result<(), Failure> {
    const EXAMPLE: &str = "KIND:ID, such as agent:8b03ffe6";
    match &ctx.caller {
        Some(caller) => parse_caller_header(Some(caller)).map(drop).map_err(|_| {
            Failure::Usage(format!("--caller must be {EXAMPLE}. KIND is person, agent, job, app or service."))
        }),
        None => match std::env::var(CALLER_ENV).ok().filter(|caller| !caller.is_empty()) {
            Some(caller) => parse_caller_header(Some(&caller))
                .map(drop)
                .map_err(|_| Failure::Usage(format!("{CALLER_ENV} is \"{caller}\"; it must be {EXAMPLE}."))),
            None => Ok(()),
        },
    }
}

async fn run(ctx: &Ctx, command: Command) -> Result<(), Failure> {
    check_caller(ctx)?;
    match command {
        Command::Reports { verb: ReportsVerb::Send(args) } => reports::send(ctx, *args).await,
        Command::Reports { verb: ReportsVerb::List(args) } => reports::list(ctx, args).await,
        Command::Reports { verb: ReportsVerb::Show(args) } => reports::show(ctx, args).await,
        Command::Events { verb: EventsVerb::Follow(args) } => events::follow(ctx, args).await,
        Command::Engine { verb: EngineVerb::Status } => engine::status(ctx).await,
        Command::Engine { verb: EngineVerb::Stop } => engine::stop(ctx).await,
        Command::Engine { verb: EngineVerb::Restart } => engine::restart(ctx).await,
        Command::Call(args) => call(ctx, args).await,
        Command::Build { verb: BuildVerb::Offer(args) } => build::offer(ctx, args).await,
        #[cfg(crew_messaging)]
        Command::Crew { verb } => crew::crew(ctx, verb).await,
        #[cfg(crew_messaging)]
        Command::Threads { verb } => crew::threads(ctx, verb).await,
    }
}

/// `marlotte call`: any operation, by name, with its input as JSON.
async fn call(ctx: &Ctx, args: CallArgs) -> Result<(), Failure> {
    let text = if args.input == "-" {
        let mut text = String::new();
        std::io::stdin()
            .read_to_string(&mut text)
            .map_err(|e| Failure::Usage(format!("The input could not be read from stdin: {e}.")))?;
        text
    } else {
        args.input
    };
    let input: Value =
        serde_json::from_str(&text).map_err(|e| Failure::Usage(format!("The input is not JSON: {e}.")))?;
    let op = args.op;
    let mut call = Call::new(op.clone(), input);
    call.v = args.op_version;
    call.idempotency_key = args.idempotency_key;
    #[cfg(crew_messaging)]
    let client = crew::for_call(ctx, args.holder).await?;
    #[cfg(not(crew_messaging))]
    let client = ctx.connect().await?;
    let reply = ctx.send(&client, call).await?;
    if !ctx.json {
        let result = reply.result.unwrap_or(Value::Null);
        match serde_json::from_value::<Catalogue>(result.clone()).ok().filter(|_| op == CatalogueList::NAME) {
            Some(catalogue) => catalogue_rows(&catalogue).iter().for_each(|row| out::line(row)),
            None => out::line(&serde_json::to_string_pretty(&result).unwrap_or_default()),
        }
    }
    Ok(())
}

/// One line per operation: `reports.create  v1  writes  reports.write`.
fn catalogue_rows(catalogue: &Catalogue) -> Vec<String> {
    let rows: Vec<[String; 4]> = catalogue
        .operations
        .iter()
        .map(|op| {
            [
                op.name.clone(),
                format!("v{}", op.v),
                if op.mutating { "writes" } else { "reads" }.to_owned(),
                op.permission.map_or("none", |permission| permission.as_str()).to_owned(),
            ]
        })
        .collect();
    let width = |column: usize| rows.iter().map(|row| row[column].chars().count()).max().unwrap_or(0);
    let widths = [width(0), width(1), width(2)];
    rows.iter()
        .map(|row| {
            format!(
                "{}  {}  {}  {}",
                out::pad(&row[0], widths[0]),
                out::pad(&row[1], widths[1]),
                out::pad(&row[2], widths[2]),
                row[3]
            )
        })
        .collect()
}

/// What every command shares: the global flags and how to style output.
pub struct Ctx {
    pub json: bool,
    caller: Option<String>,
    /// Whether an error names the flag that caused it, rather than the API's input field.
    flags: bool,
    pub style: Style,
}

impl Ctx {
    /// A client of the Engine's home, calling as `--caller`, else `MARLOTTE_CALLER`. Touches nothing.
    pub fn client(&self) -> Result<EngineClient, Failure> {
        let client = EngineClient::from_env()?;
        Ok(match &self.caller {
            Some(caller) => client.with_caller(caller),
            None => client,
        })
    }

    /// [`Ctx::client`], starting `marlotte-fleetd` when no Engine answers. A start that takes a while says so on stderr,
    /// except under `--json`, where stderr stays empty.
    pub async fn connect(&self) -> Result<EngineClient, Failure> {
        let client = self.client()?;
        let engined = find_engined();
        let notice = async {
            tokio::time::sleep(SAY_STARTING_AFTER).await;
            if !self.json {
                eprintln!("Starting the Engine…");
            }
            std::future::pending().await
        };
        tokio::select! {
            started = client.start_if_missing(engined.as_deref()) => started?,
            never = notice => never,
        };
        Ok(client)
    }

    /// Sends a call and returns its `ok` reply, printing it first under `--json`. An error reply
    /// is a [`Failure::Reply`].
    pub async fn send(&self, client: &EngineClient, call: Call) -> Result<Reply, Failure> {
        let reply = client.call(call).await?;
        if !reply.ok {
            return Err(Failure::Reply(Box::new(reply)));
        }
        if self.json {
            out::line(&serde_json::to_string(&reply).unwrap_or_default());
        }
        Ok(reply)
    }

    /// Runs one known operation. `None` under `--json`, where the reply is already printed;
    /// otherwise the typed result to draw.
    pub async fn op<O: Operation>(&self, client: &EngineClient, call: Call) -> Result<Option<O::Output>, Failure> {
        let reply = self.send(client, call).await?;
        if self.json {
            return Ok(None);
        }
        reply.into_result::<O>().map(Some).map_err(|e| Failure::Client(e.message))
    }
}

/// Why a command did not succeed, and so its exit status.
pub enum Failure {
    /// The Engine replied with an error. Exit 1.
    Reply(Box<Reply>),
    /// The Engine refused the request before running it, so there is no receipt. Exit 1.
    Rejected(EngineError),
    /// The Engine answered, but the exchange went wrong. Exit 1.
    Client(String),
    /// The Engine could not be reached or started. Exit 2.
    Unreachable(String),
    /// There is no home folder to look for the Engine in. Exit 2.
    NoHome(String),
    /// The Engine was started and has not answered yet; it was left to finish. Exit 2.
    Starting(String),
    /// The Engine accepts connections and gave no answer in time; it was left as it is. Exit 2.
    NotAnswering(String),
    /// No answer came to a call that can change something, so whether it was done isn't known. Exit 1.
    OutcomeUnknown(String),
    /// The command was wrong; nothing was sent. Exit 64.
    Usage(String),
    /// A stream ended because Engine went away, under `--json`; its last cursor, if it read any
    /// event, is in the error. Exit 2.
    Ended(String, Option<Cursor>),
    /// A step of `build offer` failed: the build, signing, handing it over or publishing. Exit 1.
    Failed(String),
    /// The command already said why; exit with this status.
    Silent(u8),
}

impl From<ClientError> for Failure {
    fn from(e: ClientError) -> Self {
        match e {
            ClientError::NoHome => Failure::NoHome(e.to_string()),
            ClientError::Unreachable(message) => Failure::Unreachable(message),
            ClientError::Starting(message) => Failure::Starting(message),
            ClientError::NotAnswering(message) => Failure::NotAnswering(message),
            ClientError::OutcomeUnknown(message) => Failure::OutcomeUnknown(message),
            ClientError::Rejected { error, .. } => Failure::Rejected(error),
            other => Failure::Client(other.to_string()),
        }
    }
}

impl Failure {
    /// Says why on stderr, or under `--json` as one error object on stdout, and gives the exit status.
    fn report(self, ctx: &Ctx) -> ExitCode {
        let say = |code: &str, message: &str, status: u8| {
            if ctx.json {
                out::line(&failure_json(code, message, None));
            } else {
                eprintln!("{message}");
            }
            ExitCode::from(status)
        };
        match self {
            Failure::Reply(reply) => {
                if ctx.json {
                    out::line(&serde_json::to_string(&reply).unwrap_or_default());
                } else if let Some(error) = &reply.error {
                    say_error(error, ctx.flags);
                }
                ExitCode::FAILURE
            }
            Failure::Rejected(error) => {
                if ctx.json {
                    // What the Engine sent: a reply's shape with no receipt, since nothing ran.
                    out::line(&Failed::json(&error));
                } else {
                    say_error(&error, ctx.flags);
                }
                ExitCode::FAILURE
            }
            Failure::Client(message) => say("internal", &message, 1),
            Failure::Failed(message) => say("failed", &message, 1),
            Failure::Unreachable(message) | Failure::NoHome(message) => say("unreachable", &message, 2),
            Failure::Starting(message) => say("starting", &message, 2),
            Failure::NotAnswering(message) => say("not_answering", &message, 2),
            // Not 2, which the app and scripts take to mean that nothing was sent.
            Failure::OutcomeUnknown(message) => say("outcome_unknown", &message, 1),
            Failure::Usage(message) => say("usage", &message, USAGE),
            Failure::Ended(message, cursor) => {
                out::line(&failure_json("unreachable", &message, Some(cursor.map(|cursor| cursor.to_string()))));
                ExitCode::from(2)
            }
            Failure::Silent(status) => ExitCode::from(status),
        }
    }
}

/// The API's input fields as the flags that set them.
const FLAGS: [(&str, &str); 9] = [
    ("note", "--note"),
    ("limit", "--limit"),
    ("before", "--before"),
    ("channel", "--channel"),
    ("cursor", "--cursor"),
    ("screenshot", "--screenshot"),
    ("screenshot.data", "--screenshot"),
    ("wire_events", "--wire-events"),
    ("fleet_log", "--engine-log"),
];

/// An error's sentence on stderr. For a typed command it names the flag where the sentence begins
/// with the field, such as `--limit must be from 1 to 1000.`; for `marlotte call` it names the
/// input field on a line of its own.
fn say_error(error: &EngineError, flags: bool) {
    let field = error.details.get("field").and_then(Value::as_str).filter(|f| !f.is_empty());
    match (field, flags) {
        (Some(field), true) => {
            let flag = FLAGS.iter().find(|(name, _)| *name == field).map_or(field, |(_, flag)| flag);
            match error.message.strip_prefix(field) {
                Some(rest) => eprintln!("{flag}{rest}"),
                None => eprintln!("{}", error.message),
            }
        }
        (Some(field), false) => {
            eprintln!("{}", error.message);
            eprintln!("Field: {field}");
        }
        (None, _) => eprintln!("{}", error.message),
    }
}

/// A file named on the command line, read whole.
pub fn read_file(path: &PathBuf) -> Result<Vec<u8>, Failure> {
    std::fs::read(path).map_err(|e| {
        let shown = path.display();
        Failure::Usage(match e.kind() {
            std::io::ErrorKind::NotFound => format!("There is no file at {shown}."),
            std::io::ErrorKind::PermissionDenied => format!("Can't read {shown}: permission denied."),
            _ if path.is_dir() => format!("{shown} is a folder, not a file."),
            _ => format!("Can't read {shown}: {}.", reason(&e)),
        })
    })
}

/// An I/O error's reason in lower case, without its `(os error 5)` tail.
fn reason(e: &std::io::Error) -> String {
    let text = e.to_string();
    let text = text.split(" (os error").next().unwrap_or_default();
    let mut chars = text.chars();
    chars.next().map(|first| first.to_lowercase().chain(chars).collect()).unwrap_or_default()
}

#[test]
fn old_and_new_spellings_parse_to_the_same_commands() {
    for (current, legacy) in [
        (vec!["engine", "status"], vec!["fleet", "status"]),
        (vec!["reports", "send", "--engine-log", "file"], vec!["reports", "send", "--fleet-log", "file"]),
        (vec!["build", "offer", "--session", "abc", "--name", "Test"], vec!["build", "offer", "--job", "abc", "--name", "Test"]),
    ] {
        let parse = |args: Vec<&str>| {
            let matches = <Cli as clap::CommandFactory>::command()
                .try_get_matches_from(std::iter::once("marlotte").chain(args)).unwrap();
            let (command, sub) = matches.subcommand().unwrap();
            let (verb, options) = sub.subcommand().unwrap();
            let values = options.ids().map(|id| {
                (id.to_string(), options.get_raw(id.as_str()).unwrap().map(|s| s.to_owned()).collect::<Vec<_>>())
            }).collect::<std::collections::BTreeMap<_, _>>();
            (command.to_owned(), verb.to_owned(), values)
        };
        assert_eq!(parse(current), parse(legacy));
    }
}
