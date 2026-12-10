//! `marlotte`: Marlotte's Fleet from a terminal. `marlotte call` runs any operation in the
//! catalogue; `reports`, `events` and `fleet` are typed wrappers over the operations they name.
//! Output is written for people; `--json` prints the reply exactly as the API sent it, for agents,
//! and every failure as one `{"ok":false,"error":{"code","message"}}` object on stdout. The design
//! is `docs/fleet/api.md`, "The CLI".
//!
//! Exit status: 0 when the reply is `ok`, 1 for an error reply, 2 when Fleet could not be reached
//! or started, 64 when the command itself was wrong and nothing was sent.

mod events;
mod fleet;
mod out;
mod reports;

use std::io::Read;
use std::path::PathBuf;
use std::process::ExitCode;

use clap::{Args, Parser, Subcommand};
use marlotte_fleet_api::{parse_caller_header, Call, Catalogue, CatalogueList, FleetError, Operation, Reply};
use marlotte_fleet_client::{find_fleetd, ClientError, FleetClient, CALLER_ENV};
use serde_json::Value;

use crate::out::Style;

/// Exit status for a command that was wrong before anything was sent, as sysexits' `EX_USAGE`.
const USAGE: u8 = 64;

#[derive(Parser)]
#[command(
    name = "marlotte",
    version,
    about = "Send feedback reports about Marlotte and read them back.",
    after_help = "Examples:\n  marlotte reports send --note \"The footer overlaps the Save button\"\n  marlotte reports list\n  marlotte events follow"
)]
struct Cli {
    /// Print Fleet's reply as JSON on one line, and any failure as a JSON error, for scripts and agents.
    #[arg(long, global = true)]
    json: bool,
    /// Act as this caller, such as job:8b03ffe6. KIND is person, agent, job, app or service. Overrides MARLOTTE_CALLER.
    #[arg(long, global = true, value_name = "KIND:ID")]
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
    /// Watch what changes in Fleet as it happens.
    Events {
        #[command(subcommand)]
        verb: EventsVerb,
    },
    /// Check that Fleet, the local service that keeps reports, is running.
    Fleet {
        #[command(subcommand)]
        verb: FleetVerb,
    },
    /// Run any Fleet operation by name, for scripts. List them with `marlotte call catalogue.list`.
    Call(CallArgs),
}

#[derive(Subcommand)]
enum ReportsVerb {
    /// Save a report in Fleet.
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
enum FleetVerb {
    /// Show whether Fleet is running, where it keeps its files, and how full they are.
    Status,
}

#[derive(Args)]
struct CallArgs {
    /// The operation, such as reports.show.
    op: String,
    /// The operation's version; the newest when left out.
    #[arg(long = "v", value_name = "N")]
    v: Option<u32>,
    /// What to give the operation, as JSON, or `-` to read it from stdin.
    #[arg(long, value_name = "JSON", default_value = "{}")]
    input: String,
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
                out::line(&failure_json("usage", &usage_sentence(&e)));
            } else {
                let _ = e.print();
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

/// A clap error's first sentence, without `error: `, for a JSON failure.
fn usage_sentence(error: &clap::Error) -> String {
    let rendered = error.render().to_string();
    let first = rendered.split("\n\n").next().unwrap_or_default();
    first.trim().trim_start_matches("error:").trim().to_owned()
}

fn failure_json(code: &str, message: &str) -> String {
    serde_json::json!({ "ok": false, "error": { "code": code, "message": message } }).to_string()
}

/// Whoever is calling must be KIND:ID, from `--caller` or else `MARLOTTE_CALLER`, before anything
/// is sent.
fn check_caller(ctx: &Ctx) -> Result<(), Failure> {
    const EXAMPLE: &str = "KIND:ID, such as job:8b03ffe6";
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
        Command::Fleet { verb: FleetVerb::Status } => fleet::status(ctx).await,
        Command::Call(args) => call(ctx, args).await,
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
    call.v = args.v;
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
    /// A client of Fleet's home, calling as `--caller`, else `MARLOTTE_CALLER`. Touches nothing.
    pub fn client(&self) -> Result<FleetClient, Failure> {
        let client = FleetClient::from_env()?;
        Ok(match &self.caller {
            Some(caller) => client.with_caller(caller),
            None => client,
        })
    }

    /// [`Ctx::client`], starting `marlotte-fleetd` when no Fleet answers.
    pub async fn connect(&self) -> Result<FleetClient, Failure> {
        let client = self.client()?;
        client.start_if_missing(find_fleetd().as_deref()).await?;
        Ok(client)
    }

    /// Sends a call and returns its `ok` reply, printing it first under `--json`. An error reply
    /// is a [`Failure::Reply`].
    pub async fn send(&self, client: &FleetClient, call: Call) -> Result<Reply, Failure> {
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
    pub async fn op<O: Operation>(&self, client: &FleetClient, call: Call) -> Result<Option<O::Output>, Failure> {
        let reply = self.send(client, call).await?;
        if self.json {
            return Ok(None);
        }
        reply.into_result::<O>().map(Some).map_err(|e| Failure::Client(e.message))
    }
}

/// Why a command did not succeed, and so its exit status.
pub enum Failure {
    /// Fleet replied with an error. Exit 1.
    Reply(Box<Reply>),
    /// Fleet refused the request before running it, so there is no receipt. Exit 1.
    Rejected(FleetError),
    /// Fleet answered, but the exchange went wrong. Exit 1.
    Client(String),
    /// Fleet could not be reached or started. Exit 2.
    Unreachable(String),
    /// There is no home folder to look for Fleet in. Exit 2.
    NoHome(String),
    /// The command was wrong; nothing was sent. Exit 64.
    Usage(String),
    /// The command already said why; exit with this status.
    Silent(u8),
}

impl From<ClientError> for Failure {
    fn from(e: ClientError) -> Self {
        match e {
            ClientError::NoHome => Failure::NoHome(e.to_string()),
            ClientError::Unreachable(message) => Failure::Unreachable(message),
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
                out::line(&failure_json(code, message));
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
                    // What Fleet sent: a reply's shape with no receipt, since nothing ran.
                    out::line(&serde_json::json!({ "ok": false, "error": error }).to_string());
                } else {
                    say_error(&error, ctx.flags);
                }
                ExitCode::FAILURE
            }
            Failure::Client(message) => say("internal", &message, 1),
            Failure::Unreachable(message) | Failure::NoHome(message) => say("unreachable", &message, 2),
            Failure::Usage(message) => say("usage", &message, USAGE),
            Failure::Silent(status) => ExitCode::from(status),
        }
    }
}

/// The API's input fields as the flags that set them.
const FLAGS: [(&str, &str); 8] = [
    ("limit", "--limit"),
    ("before", "--before"),
    ("channel", "--channel"),
    ("cursor", "--cursor"),
    ("screenshot", "--screenshot"),
    ("screenshot.data", "--screenshot"),
    ("wire_events", "--wire-events"),
    ("fleet_log", "--fleet-log"),
];

/// An error's sentence on stderr. For a typed command it names the flag, such as `--limit must be
/// from 1 to 1000.`; for `marlotte call` it names the input field on a line of its own.
fn say_error(error: &FleetError, flags: bool) {
    let field = error.details.get("field").and_then(Value::as_str).filter(|f| !f.is_empty());
    match (field, flags) {
        (Some(field), true) => {
            let flag = FLAGS.iter().find(|(name, _)| *name == field).map_or(field, |(_, flag)| flag);
            eprintln!("{}", error.message.replace(&format!("`{field}`"), flag));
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
