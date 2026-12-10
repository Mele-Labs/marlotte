//! `marlotte`: Marlotte's Fleet from a terminal. `marlotte call` runs any operation in the
//! catalogue; `reports`, `events` and `fleet` are typed wrappers over the operations they name.
//! Output is written for people; `--json` prints the reply exactly as the API sent it, for agents.
//! The design is `docs/fleet/api.md`, "The CLI".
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
use marlotte_fleet_api::{parse_caller_header, Call, FleetError, Operation, Reply};
use marlotte_fleet_client::{find_fleetd, ClientError, FleetClient, FLEETD};
use serde_json::Value;

use crate::out::Style;

/// Exit status for a command that was wrong before anything was sent, as sysexits' `EX_USAGE`.
const USAGE: u8 = 64;

#[derive(Parser)]
#[command(name = "marlotte", version, about = "Marlotte's Fleet from a terminal.")]
struct Cli {
    /// Print the reply exactly as the API sent it, on one line, for agents.
    #[arg(long, global = true)]
    json: bool,
    /// Call as KIND:ID, such as job:8b03ffe6. Overrides MARLOTTE_CALLER.
    #[arg(long, global = true, value_name = "KIND:ID")]
    caller: Option<String>,
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Send, list and read reports about Marlotte.
    Reports {
        #[command(subcommand)]
        verb: ReportsVerb,
    },
    /// Watch what Fleet changes, as it happens.
    Events {
        #[command(subcommand)]
        verb: EventsVerb,
    },
    /// Fleet itself.
    Fleet {
        #[command(subcommand)]
        verb: FleetVerb,
    },
    /// Run any operation in Fleet's catalogue.
    Call(CallArgs),
}

#[derive(Subcommand)]
enum ReportsVerb {
    /// Save a report in Fleet (reports.create).
    Send(Box<reports::SendArgs>),
    /// Reports, newest first (reports.list).
    List(reports::ListArgs),
    /// One report in full (reports.show).
    Show(reports::ShowArgs),
}

#[derive(Subcommand)]
enum EventsVerb {
    /// Print Fleet's events from a cursor, then live ones, until Ctrl-C.
    Follow(events::FollowArgs),
}

#[derive(Subcommand)]
enum FleetVerb {
    /// Whether Fleet runs, where, and how full it is (fleet.status).
    Status,
}

#[derive(Args)]
struct CallArgs {
    /// The operation, such as reports.show. `marlotte call catalogue.list` lists them all.
    op: String,
    /// The operation's version; the newest when left out.
    #[arg(long = "v", value_name = "N")]
    v: Option<u32>,
    /// The input as JSON, or `-` to read it from stdin.
    #[arg(long, value_name = "JSON", default_value = "{}")]
    input: String,
}

fn main() -> ExitCode {
    let cli = match Cli::try_parse() {
        Ok(cli) => cli,
        Err(e) => {
            let _ = e.print();
            return if e.use_stderr() { ExitCode::from(USAGE) } else { ExitCode::SUCCESS };
        }
    };
    let ctx = Ctx {
        json: cli.json,
        caller: cli.caller,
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
        Err(failure) => failure.report(ctx.json),
    }
}

async fn run(ctx: &Ctx, command: Command) -> Result<(), Failure> {
    if let Some(caller) = &ctx.caller {
        parse_caller_header(Some(caller)).map_err(|e| Failure::Usage(format!("--caller: {e}")))?;
    }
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
    let mut call = Call::new(args.op, input);
    call.v = args.v;
    let client = ctx.connect().await?;
    let reply = ctx.send(&client, call).await?;
    if !ctx.json {
        let result = reply.result.unwrap_or(Value::Null);
        out::line(&serde_json::to_string_pretty(&result).unwrap_or_default());
    }
    Ok(())
}

/// What every command shares: the global flags and how to style output.
pub struct Ctx {
    pub json: bool,
    caller: Option<String>,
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
    pub fn usage(path: &std::path::Path, what: &str, e: impl std::fmt::Display) -> Self {
        Failure::Usage(format!("{} {what}: {e}.", path.display()))
    }

    fn report(self, json: bool) -> ExitCode {
        match self {
            Failure::Reply(reply) => {
                if json {
                    out::line(&serde_json::to_string(&reply).unwrap_or_default());
                } else if let Some(error) = &reply.error {
                    say_error(error);
                }
                ExitCode::FAILURE
            }
            Failure::Rejected(error) => {
                if json {
                    // What Fleet sent: a reply's shape with no receipt, since nothing ran.
                    out::line(&serde_json::json!({ "ok": false, "error": error }).to_string());
                } else {
                    say_error(&error);
                }
                ExitCode::FAILURE
            }
            Failure::Client(message) => {
                eprintln!("{message}");
                ExitCode::FAILURE
            }
            Failure::Unreachable(message) => {
                eprintln!("{message}");
                eprintln!("To start Fleet and keep it running, run `{FLEETD} install`.");
                ExitCode::from(2)
            }
            Failure::NoHome(message) => {
                eprintln!("{message}");
                ExitCode::from(2)
            }
            Failure::Usage(message) => {
                eprintln!("{message}");
                ExitCode::from(USAGE)
            }
            Failure::Silent(status) => ExitCode::from(status),
        }
    }
}

/// An error's sentence on stderr, then the input field it is about, when it names one.
fn say_error(error: &FleetError) {
    eprintln!("{}", error.message);
    if let Some(field) = error.details.get("field").and_then(Value::as_str).filter(|f| !f.is_empty()) {
        eprintln!("Field: {field}");
    }
}

/// A file named on the command line, read whole.
pub fn read_file(path: &PathBuf) -> Result<Vec<u8>, Failure> {
    std::fs::read(path).map_err(|e| Failure::usage(path, "could not be read", e))
}
