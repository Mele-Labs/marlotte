//! `marlotte events follow`: the `GET /v1/events` stream, one line per event.

use std::pin::pin;
use std::time::Duration;

use clap::Args;
use marlotte_engine_api::{
    Call, ControlMessage, Cursor, Event, EngineStatusOp, NoInput, ReportCreatedData, ReportExpiredData, ReportPrunedData, SettingChanged,
    REPORT_CREATED, REPORT_EXPIRED, REPORT_PRUNED, SETTINGS_CHANGED,
};
use marlotte_engine_client::{ClientError, EngineClient, StreamItem};
use serde_json::Value;

use crate::out::{self, Style};
use crate::{Ctx, Failure};

/// WebSocket close codes Engine sends: it is stopping, or this client fell behind.
const GOING_AWAY: u16 = 1001;
const TRY_AGAIN_LATER: u16 = 1013;
/// How long to wait before opening the stream again after it broke.
const REOPEN_AFTER: Duration = Duration::from_millis(250);
/// The widest event type Engine emits now, `settings.changed`.
const TYPE_WIDTH: usize = 16;
/// `10 Dec 16:45:39`, the widest time of an event from this year.
const STAMP_WIDTH: usize = 15;
/// `21:04:11`, a time from today.
const TODAY_STAMP_WIDTH: usize = 8;

#[derive(Args)]
pub struct FollowArgs {
    /// Start after the event with this cursor, as printed when an earlier follow stopped.
    #[arg(long, value_name = "c_…", conflicts_with = "from_start")]
    cursor: Option<String>,
    /// Print every event still kept first, then new ones.
    #[arg(long)]
    from_start: bool,
}

/// What to do about a cursor Engine would not take.
const BAD_CURSOR_HINT: &str = "Leave out --cursor to start live, or use --from-start for the oldest kept event.";

pub async fn follow(ctx: &Ctx, args: FollowArgs) -> Result<(), Failure> {
    let given = match args.cursor.as_deref() {
        None => None,
        Some(text) => Some(Cursor::parse(text).ok_or_else(|| {
            Failure::Usage(format!(
                "{text} is not an Engine cursor. One looks like c_000000000000001f. {BAD_CURSOR_HINT}"
            ))
        })?),
    };
    let client = ctx.connect().await?;
    // The newest event now: where a live follow starts, and where a replay catches up.
    let head = match given {
        Some(_) => Cursor::START,
        None => head(&client).await?,
    };
    // Where to open the stream again after it breaks: None until something is seen from the start.
    let mut cursor = match (given, args.from_start) {
        (Some(cursor), _) => Some(cursor),
        (None, true) => None,
        (None, false) => Some(head),
    };
    // A replay is over once an event at the head was printed.
    let mut replaying = args.from_start.then_some(head);
    if replaying == Some(Cursor::START) {
        say(ctx, "Live from here.");
        replaying = None;
    }
    // Events come oldest first, so if the first one is from today every later one is too, and
    // their times need no room for a date.
    let mut stamp_width = None;
    let mut stream = client.events(cursor).await.map_err(|e| bad_cursor(e, given))?;
    let mut ctrl_c = pin!(tokio::signal::ctrl_c());
    loop {
        let item = tokio::select! {
            _ = &mut ctrl_c => {
                eprintln!("{}", stopped(cursor));
                return Ok(());
            }
            item = stream.next() => item,
        };
        match item {
            Some(Ok(StreamItem::Event(event))) => {
                if replaying.is_some_and(|head| event.cursor > head) {
                    say(ctx, "Live from here.");
                    replaying = None;
                }
                cursor = Some(event.cursor);
                if ctx.json {
                    out::line(&serde_json::to_string(&event).unwrap_or_default());
                } else {
                    let stamp_width = *stamp_width.get_or_insert_with(|| {
                        if out::stamp(&event.at).chars().count() > TODAY_STAMP_WIDTH { STAMP_WIDTH } else { 0 }
                    });
                    out::line(&event_line(&event, ctx.style, out::width(), stamp_width));
                }
                if replaying.is_some_and(|head| event.cursor >= head) {
                    say(ctx, "Live from here.");
                    replaying = None;
                }
            }
            Some(Ok(StreamItem::Control(control))) => {
                let ControlMessage::Gap(gap) = &control;
                cursor = Some(gap.resume_cursor);
                if ctx.json {
                    out::line(&serde_json::to_string(&control).unwrap_or_default());
                } else {
                    out::line(&ctx.style.dim(&format!(
                        "Events after {} were removed by retention before they were read; resuming after {}.",
                        gap.missed_from, gap.resume_cursor
                    )));
                }
            }
            // Fell behind: pick up where it left off, without a word.
            Some(Err(ClientError::Closed { code: TRY_AGAIN_LATER, .. })) => {
                stream = client.events(cursor).await?;
            }
            Some(Err(ClientError::Closed { code: GOING_AWAY, .. })) | None => {
                return Err(gone(ctx, cursor));
            }
            // The connection broke, such as when the Engine died: start it again if need be and resume.
            Some(Err(_)) => {
                tokio::time::sleep(REOPEN_AFTER).await;
                let client = ctx.connect().await?;
                stream = client.events(cursor).await?;
            }
        }
    }
}

/// The newest event's cursor, from `fleet.status`. It is not printed, so `--json` stays events.
pub(crate) async fn head(client: &EngineClient) -> Result<Cursor, Failure> {
    let reply = client.call(Call::of::<EngineStatusOp>(&NoInput {})).await?;
    if !reply.ok {
        return Err(Failure::Reply(Box::new(reply)));
    }
    reply.into_result::<EngineStatusOp>().map(|status| status.cursor).map_err(|e| Failure::Client(e.message))
}

/// The Engine refusing the cursor sent says what to do instead.
fn bad_cursor(error: ClientError, given: Option<Cursor>) -> Failure {
    match (error, given) {
        (ClientError::Rejected { mut error, .. }, Some(_)) if error.details.get("field").and_then(Value::as_str) == Some("cursor") => {
            error.message = format!("{} {BAD_CURSOR_HINT}", error.message);
            Failure::Rejected(error)
        }
        (error, _) => error.into(),
    }
}

/// How to pick up where the stream left off; with no cursor, the stream was a replay that read nothing.
fn stopped(cursor: Option<Cursor>) -> String {
    match cursor {
        Some(cursor) => format!("Stopped after {cursor}. To pick up from here: marlotte events follow --cursor {cursor}"),
        None => "Stopped before any event. To pick up from here: marlotte events follow --from-start".to_owned(),
    }
}

/// The Engine went away: exit 2. People are told so, then where to pick up; under `--json` stderr stays
/// empty and the last cursor is in the error object on stdout.
fn gone(ctx: &Ctx, cursor: Option<Cursor>) -> Failure {
    const SENTENCE: &str = "The Engine stopped, so the stream ended.";
    if ctx.json {
        Failure::Ended(SENTENCE.to_owned(), cursor)
    } else {
        eprintln!("{SENTENCE}");
        eprintln!("{}", stopped(cursor));
        Failure::Silent(2)
    }
}

/// A line that is not an event: on stdout for people, on stderr under `--json`, so stdout stays
/// one JSON object per line.
fn say(ctx: &Ctx, text: &str) {
    if ctx.json {
        eprintln!("{text}");
    } else {
        out::line(&ctx.style.dim(text));
    }
}

/// `21:04:11  report.created    report 142 from agent:8b03ffe6: The footer overlaps`
fn event_line(event: &Event, style: Style, width: Option<usize>, stamp_width: usize) -> String {
    let clock = out::pad(&out::stamp(&event.at), stamp_width);
    let kind = out::pad(&event.kind, TYPE_WIDTH);
    let used = clock.chars().count() + kind.chars().count() + 4;
    let summary = out::fit(&summary(event), width.map(|w| w.saturating_sub(used).max(12)));
    format!("{}  {kind}  {summary}", style.dim(&clock)).trim_end().to_owned()
}

/// What happened, in a few words; empty for a type this command does not know yet.
fn summary(event: &Event) -> String {
    let data = || event.data.clone();
    let text = match event.kind.as_str() {
        REPORT_CREATED => serde_json::from_value::<ReportCreatedData>(data()).ok().map(|d| {
            let channel = d.build.map(|build| format!(" ({})", build.channel)).unwrap_or_default();
            let summary = d.summary.filter(|s| !s.is_empty()).unwrap_or_else(|| out::no_note(d.has_screenshot).to_owned());
            format!("report {} from {}{channel}: {summary}", d.report, out::caller(&d.sent_by))
        }),
        REPORT_PRUNED => serde_json::from_value::<ReportPrunedData>(data()).ok().map(|d| format!("report {}: {}", d.report, d.note)),
        REPORT_EXPIRED => serde_json::from_value::<ReportExpiredData>(data()).ok().map(|d| format!("report {}: {}", d.report, d.note)),
        SETTINGS_CHANGED => serde_json::from_value::<SettingChanged>(data()).ok()
            .map(|d| format!("{} set to {} (was {})", d.key, plain(&d.value), plain(&d.previous))),
        _ => None,
    };
    text.unwrap_or_default()
}

/// A setting's value without JSON's quotes.
fn plain(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        other => other.to_string(),
    }
}
