//! `marlotte engine status`: `fleet.status`, and the retention limits from `settings.get`.

use marlotte_engine_api::{
    Call, EngineStatus, EngineStatusOp, NoInput, SettingsGet, ATTACHMENTS_MAX_BYTES, REPORT_MAX_AGE_DAYS,
};
use marlotte_engine_client::{find_engined, ENGINED, ENGINED_NOT_FOUND};

use crate::out::{self, Style};
use crate::{Ctx, Failure};

/// Unlike other commands, it reports whether the Engine runs without starting it.
pub async fn status(ctx: &Ctx) -> Result<(), Failure> {
    let client = ctx.client()?;
    if !client.is_running().await {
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
        style.field("Home", &status.home),
        style.field("Socket", &socket),
        style.field("Database", &out::bytes(status.database_bytes)),
        style.field("Reports", &reports),
        style.field("Attachments", &attachments),
    ];
    if let Some(days) = max_days {
        let unit = if days == 1 { "day" } else { "days" };
        lines.push(style.field("Retention", &format!("reports are removed after {days} {unit}")));
    }
    lines
}
