//! `marlotte events follow`: the `GET /v1/events` stream, one line per event.

use std::pin::pin;
use std::time::Duration;

use clap::Args;
use marlotte_fleet_api::{
    ControlMessage, Cursor, Event, ReportCreatedData, ReportExpiredData, ReportPrunedData, SettingChanged,
    REPORT_CREATED, REPORT_EXPIRED, REPORT_PRUNED, SETTINGS_CHANGED,
};
use marlotte_fleet_client::{ClientError, StreamItem};
use serde_json::Value;

use crate::out::{self, Style};
use crate::{Ctx, Failure};

/// WebSocket close codes Fleet sends: it is stopping, or this client fell behind.
const GOING_AWAY: u16 = 1001;
const TRY_AGAIN_LATER: u16 = 1013;
/// How long to wait before opening the stream again after it broke.
const REOPEN_AFTER: Duration = Duration::from_millis(250);
/// The widest event type Fleet emits now, `settings.changed`.
const TYPE_WIDTH: usize = 16;

#[derive(Args)]
pub struct FollowArgs {
    /// Start after this cursor; from the oldest event kept when left out.
    #[arg(long, value_name = "c_…")]
    cursor: Option<String>,
}

pub async fn follow(ctx: &Ctx, args: FollowArgs) -> Result<(), Failure> {
    let mut cursor = match args.cursor.as_deref() {
        None => None,
        Some(text) => Some(Cursor::parse(text).ok_or_else(|| {
            Failure::Usage(format!("`{text}` is not a Fleet cursor; one looks like c_000000000000001f."))
        })?),
    };
    let client = ctx.connect().await?;
    let mut stream = client.events(cursor).await?;
    let mut ctrl_c = pin!(tokio::signal::ctrl_c());
    loop {
        let item = tokio::select! {
            _ = &mut ctrl_c => return Ok(()),
            item = stream.next() => item,
        };
        match item {
            Some(Ok(StreamItem::Event(event))) => {
                cursor = Some(event.cursor);
                if ctx.json {
                    out::line(&serde_json::to_string(&event).unwrap_or_default());
                } else {
                    out::line(&event_line(&event, ctx.style, out::width()));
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
                say(ctx, "Fleet is stopping, so the stream has ended.");
                return Ok(());
            }
            // The connection broke, such as when Fleet died: start it again if need be and resume.
            Some(Err(_)) => {
                tokio::time::sleep(REOPEN_AFTER).await;
                let client = ctx.connect().await?;
                stream = client.events(cursor).await?;
            }
        }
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

/// `21:04:11  report.created    report 142 from job:8b03ffe6: The footer overlaps`
fn event_line(event: &Event, style: Style, width: Option<usize>) -> String {
    let clock = out::clock(&event.at);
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
            let from = format!("report {} from {}", d.report, out::caller(&d.sent_by));
            match d.summary.filter(|s| !s.is_empty()) {
                Some(summary) => format!("{from}: {summary}"),
                None => from,
            }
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
