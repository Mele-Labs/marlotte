//! `marlotte engine status`: `fleet.status`, and the retention limits from `settings.get`. `marlotte engine stop` and
//! `restart`: local process control of the Engine on this Mac, for the person at it. They are no operation, so they
//! pass no permission check and write no receipt, and no MCP tool or socket call reaches them.

use marlotte_engine_api::{
    Call, EngineStatus, EngineStatusOp, NoInput, SettingsGet, ATTACHMENTS_MAX_BYTES, REPORT_MAX_AGE_DAYS,
};
use marlotte_engine_client::{build_mismatch, find_engined, SystemLaunchctl, ENGINED, ENGINED_NOT_FOUND, STOP_WAIT};
use serde::Serialize;

use crate::out::{self, Style};
use crate::{Ctx, Failure};

/// Unlike other commands, it reports whether the Engine runs without starting it.
pub async fn status(ctx: &Ctx) -> Result<(), Failure> {
    let client = ctx.client()?;
    // One that holds the lock and doesn't answer yet is starting, which is an error of its own.
    if !client.is_running().await && client.running_status().await?.is_none() {
        let socket = client.socket_path();
        // With no marlotte-fleetd to start, the way to keep it running is not the next step.
        let cannot_start = find_engined().is_none().then(|| format!("The Engine isn't running and can't start: {ENGINED_NOT_FOUND}"));
        if ctx.json {
            return Err(Failure::Unreachable(
                cannot_start.unwrap_or_else(|| format!("The Engine isn't running: nothing answers on {}.", socket.display())),
            ));
        }
        let style = ctx.style;
        out::line(&cannot_start.unwrap_or_else(|| {
            format!("The Engine isn't running. Run marlotte reports list to start it. To keep it running after a restart: {ENGINED} install")
        }));
        out::line("");
        out::line(&style.field("Home", &client.home().display().to_string()));
        out::line(&style.field("Socket", &socket.display().to_string()));
        return Err(Failure::Silent(2));
    }
    let Some(status) = ctx.op::<EngineStatusOp>(&client, Call::of::<EngineStatusOp>(&NoInput {})).await? else {
        return Ok(());
    };
    // Retention is worth showing but not worth failing over, such as for a caller without
    // settings.read.
    let settings = client.call(Call::of::<SettingsGet>(&NoInput {})).await.ok().and_then(|reply| reply.into_result::<SettingsGet>().ok());
    let setting = |key: &str| {
        settings
            .as_ref()
            .and_then(|settings| settings.settings.iter().find(|setting| setting.key == key))
            .and_then(|setting| setting.value.as_u64())
    };
    for line in lines(&status, client.socket_path().display().to_string(), setting(ATTACHMENTS_MAX_BYTES), setting(REPORT_MAX_AGE_DAYS), ctx.style) {
        out::line(&line);
    }
    // Shown, never refused: the calls above already worked.
    if let Some(mismatch) = find_engined().and_then(|engined| build_mismatch(&status, &engined)) {
        out::line("");
        out::line(&mismatch);
    }
    Ok(())
}

/// What `stop` and `restart` did, under `--json`.
#[derive(Serialize)]
struct Done<T> {
    ok: bool,
    result: T,
}

#[derive(Serialize)]
struct StopResult {
    /// The Engine stopped, or `null` when none was running.
    stopped: Option<u32>,
}

#[derive(Serialize)]
struct RestartResult {
    stopped: Option<u32>,
    pid: u32,
    by_launchd: bool,
}

/// `marlotte engine stop`: `SIGTERM` to the Engine on this home, then waits for it to let go of `fleet.lock`.
pub async fn stop(ctx: &Ctx) -> Result<(), Failure> {
    let client = ctx.client()?;
    let stopped = client.stop(&SystemLaunchctl, STOP_WAIT).await?;
    if ctx.json {
        out::line(&serde_json::to_string(&Done { ok: true, result: StopResult { stopped: stopped.as_ref().map(|s| s.pid) } }).unwrap_or_default());
        return Ok(());
    }
    out::line(&match stopped {
        Some(stopped) => format!("Stopped the Engine (pid {}).", stopped.pid),
        None => "The Engine isn't running.".to_owned(),
    });
    Ok(())
}

/// `marlotte engine restart`: stops the Engine, then starts it the way it had been started: through launchd when
/// launchd ran it, else from beside this program. Starts it when none was running. Stops nothing it could not start
/// again. A new Engine that is not the one started, or not the bytes of the `marlotte-fleetd` beside this program, is a
/// failure, said plainly.
pub async fn restart(ctx: &Ctx) -> Result<(), Failure> {
    let client = ctx.client()?;
    let (stopped, restarted) = client.restart(&SystemLaunchctl, find_engined().as_deref(), STOP_WAIT).await?;
    if let Some(mismatch) = restarted.mismatch {
        return Err(Failure::Failed(mismatch));
    }
    if ctx.json {
        let result = RestartResult { stopped: stopped.as_ref().map(|s| s.pid), pid: restarted.pid, by_launchd: restarted.by_launchd };
        out::line(&serde_json::to_string(&Done { ok: true, result }).unwrap_or_default());
    } else {
        let how = if restarted.by_launchd { ", through launchd" } else { "" };
        out::line(&match &stopped {
            Some(stopped) => format!("Restarted the Engine{how}: pid {} is now {}.", stopped.pid, restarted.pid),
            None => format!("The Engine wasn't running, so it was started: pid {}.", restarted.pid),
        });
    }
    Ok(())
}

fn lines(status: &EngineStatus, socket: String, max_bytes: Option<u64>, max_days: Option<u64>, style: Style) -> Vec<String> {
    let reports = match status.reports.latest {
        None => "none yet".to_owned(),
        Some(latest) => format!("{} kept, the latest is report {latest}", status.reports.count),
    };
    let attachments = match max_bytes {
        Some(max) => format!("{} of {}", out::bytes(status.attachment_bytes), out::bytes(max)),
        None => out::bytes(status.attachment_bytes),
    };
    let mut lines = vec![
        style.field("Engine", &format!("running for {}, version {}", out::duration(status.uptime_ms), status.version)),
    ];
    if let Some(build) = &status.build {
        let schema = status.schema.map(|schema| format!(", schema {schema}")).unwrap_or_default();
        lines.push(style.field("Build", &format!("{} {}, commit {}{schema}", build.channel, build.build, build.commit)));
    }
    lines.extend([
        style.field("Home", &status.home),
        style.field("Socket", &socket),
        style.field("Database", &out::bytes(status.database_bytes)),
        style.field("Reports", &reports),
        style.field("Attachments", &attachments),
    ]);
    if let Some(days) = max_days {
        let unit = if days == 1 { "day" } else { "days" };
        lines.push(style.field("Retention", &format!("reports are removed after {days} {unit}")));
    }
    lines
}
