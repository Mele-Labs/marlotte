//! `marlotte reports send`, `list` and `show`: `reports.create`, `reports.list` and
//! `reports.show`.

use std::path::PathBuf;

use base64::Engine;
use clap::Args;
use marlotte_fleet_api::{
    AttachmentKind, Build, Call, CreateReport, ImageType, ListReports, Part, Ref, Report,
    ReportRow, ReportShown, ReportsCreate, ReportsList, ReportsShow, Screenshot, ShowReport,
    VoyageInView,
};

use crate::out::{self, Style};
use crate::{read_file, Ctx, Failure};

/// `reports.create`'s input fields, as flags.
#[derive(Args)]
pub struct SendArgs {
    /// What you want to say.
    #[arg(long)]
    note: Option<String>,
    /// The version of the Marlotte the report is about.
    #[arg(long, default_value = env!("CARGO_PKG_VERSION"))]
    version: String,
    /// The channel of that Marlotte.
    #[arg(long, default_value = "dev")]
    channel: String,
    /// The commit of that Marlotte.
    #[arg(long, default_value = "unknown")]
    commit: String,
    /// The part the report is about; needs --part-file and --part-line.
    #[arg(long, value_name = "ID", requires_all = ["part_file", "part_line"])]
    part_id: Option<String>,
    /// The source file of that part.
    #[arg(long, value_name = "FILE", requires_all = ["part_id", "part_line"])]
    part_file: Option<String>,
    /// The line of that part in its file.
    #[arg(long, value_name = "N", requires_all = ["part_id", "part_file"])]
    part_line: Option<u32>,
    /// The Voyage in view; needs --voyage-title.
    #[arg(long, value_name = "ID", requires = "voyage_title")]
    voyage_id: Option<String>,
    /// The title of that Voyage.
    #[arg(long, value_name = "TITLE", requires = "voyage_id")]
    voyage_title: Option<String>,
    /// A PNG or JPEG to attach.
    #[arg(long, value_name = "FILE")]
    screenshot: Option<PathBuf>,
    /// Recent wire events to attach, a file of JSON lines.
    #[arg(long, value_name = "FILE")]
    wire_events: Option<PathBuf>,
    /// Fleet log lines to attach, a text file.
    #[arg(long, value_name = "FILE")]
    fleet_log: Option<PathBuf>,
    /// Other context, as KIND:ID or KIND:ID:TITLE. Repeat it for more.
    #[arg(long = "attach", value_name = "KIND:ID[:TITLE]")]
    attached: Vec<String>,
}

#[derive(Args)]
pub struct ListArgs {
    /// At most this many reports; 50 when left out, at most 1000.
    #[arg(long, value_name = "N")]
    limit: Option<u32>,
    /// Only reports numbered below this one, for the next page.
    #[arg(long, value_name = "REPORT")]
    before: Option<u64>,
    /// Only reports from builds on this channel.
    #[arg(long)]
    channel: Option<String>,
}

#[derive(Args)]
pub struct ShowArgs {
    /// The report's number.
    report: u64,
}

pub async fn send(ctx: &Ctx, args: SendArgs) -> Result<(), Failure> {
    let input = CreateReport {
        note: args.note,
        build: Build {
            version: args.version,
            channel: args.channel,
            commit: args.commit,
        },
        part: match (args.part_id, args.part_file, args.part_line) {
            (Some(id), Some(file), Some(line)) => Some(Part { id, file, line }),
            _ => None,
        },
        voyage: match (args.voyage_id, args.voyage_title) {
            (Some(id), Some(title)) => Some(VoyageInView { id, title }),
            _ => None,
        },
        screenshot: args.screenshot.as_ref().map(screenshot).transpose()?,
        wire_events: args.wire_events.as_ref().map(text).transpose()?,
        fleet_log: args.fleet_log.as_ref().map(text).transpose()?,
        attached: args.attached.iter().map(|a| reference(a)).collect::<Result<_, _>>()?,
    };
    // A key of our own, so sending the same call again saves one report, not two.
    let call = Call::of::<ReportsCreate>(&input).with_idempotency_key(idempotency_key()?);
    let client = ctx.connect().await?;
    if let Some(created) = ctx.op::<ReportsCreate>(&client, call).await? {
        out::line(&created.message);
    }
    Ok(())
}

pub async fn list(ctx: &Ctx, args: ListArgs) -> Result<(), Failure> {
    let input = ListReports {
        limit: args.limit,
        before: args.before,
        channel: args.channel,
    };
    let client = ctx.connect().await?;
    let Some(list) = ctx.op::<ReportsList>(&client, Call::of::<ReportsList>(&input)).await? else {
        return Ok(());
    };
    if list.reports.is_empty() {
        out::line(if args.before.is_some() || input.channel.is_some() { "No reports match." } else { "No reports yet." });
        return Ok(());
    }
    // A removed report's row carries no note; `reports.show` has it.
    let mut rows = Vec::with_capacity(list.reports.len());
    for row in &list.reports {
        let summary = if row.expired {
            match ctx.op::<ReportsShow>(&client, Call::of::<ReportsShow>(&ShowReport { report: row.report })).await? {
                Some(ReportShown::Expired(expired)) => Some(expired.note),
                _ => None,
            }
        } else {
            row.summary.clone()
        };
        rows.push(Row::of(row, summary));
    }
    let limit = input.limit.unwrap_or(ListReports::DEFAULT_LIMIT) as usize;
    let more = (list.reports.len() >= limit).then(|| list.reports.last().map(|row| row.report)).flatten();
    for line in table(&rows, ctx.style, out::width()) {
        out::line(&line);
    }
    if let Some(last) = more {
        out::line(&ctx.style.dim(&format!("Older reports: marlotte reports list --before {last}")));
    }
    Ok(())
}

pub async fn show(ctx: &Ctx, args: ShowArgs) -> Result<(), Failure> {
    let client = ctx.connect().await?;
    let call = Call::of::<ReportsShow>(&ShowReport { report: args.report });
    match ctx.op::<ReportsShow>(&client, call).await? {
        None => {}
        Some(ReportShown::Expired(expired)) => out::line(&expired.note),
        Some(ReportShown::Kept(report)) => {
            for line in block(&report, ctx.style) {
                out::line(&line);
            }
        }
    }
    Ok(())
}

/// One row of the list, as text.
struct Row {
    number: String,
    when: String,
    build: String,
    from: String,
    summary: String,
    quiet: bool,
}

impl Row {
    fn of(row: &ReportRow, summary: Option<String>) -> Self {
        let build = match (&row.channel, &row.version) {
            (Some(channel), Some(version)) => format!("{channel} {version}"),
            _ => String::new(),
        };
        Self {
            number: row.report.to_string(),
            when: out::when(&row.created_at),
            build,
            from: row.sent_by.as_ref().map(out::caller).unwrap_or_default(),
            quiet: row.expired || summary.is_none(),
            summary: summary.unwrap_or_else(|| "No note.".to_owned()),
        }
    }
}

/// The list as aligned columns under a dim header, each summary cut to the terminal's width.
fn table(rows: &[Row], style: Style, width: Option<usize>) -> Vec<String> {
    let header = Row {
        number: "#".to_owned(),
        when: "When".to_owned(),
        build: "Build".to_owned(),
        from: "From".to_owned(),
        summary: "Summary".to_owned(),
        quiet: true,
    };
    let column = |get: fn(&Row) -> &str| {
        rows.iter().chain([&header]).map(|row| get(row).chars().count()).max().unwrap_or(0)
    };
    let widths = [column(|r| &r.number), column(|r| &r.when), column(|r| &r.build), column(|r| &r.from)];
    let gap = "  ";
    let used = widths.iter().sum::<usize>() + gap.len() * widths.len();
    let summary_width = width.map(|width| width.saturating_sub(used).max(12));
    let line = |row: &Row| {
        format!(
            "{:>w0$}{gap}{}{gap}{}{gap}{}{gap}",
            row.number,
            out::pad(&row.when, widths[1]),
            out::pad(&row.build, widths[2]),
            out::pad(&row.from, widths[3]),
            w0 = widths[0],
        )
    };
    let mut lines = vec![style.dim(&format!("{}{}", line(&header), header.summary))];
    for row in rows {
        let summary = out::fit(&row.summary, summary_width);
        let summary = if row.quiet { style.dim(&summary) } else { summary };
        lines.push(format!("{}{summary}", line(row)).trim_end().to_owned());
    }
    lines
}

/// One report: its header line, its fields, its note in full, then each attachment's path.
fn block(report: &Report, style: Style) -> Vec<String> {
    let mut lines = vec![format!(
        "{} {}",
        style.bold(&format!("Report {}", report.report)),
        style.dim(&format!("sent {} by {}", out::date(&report.created_at), out::caller(&report.sent_by))),
    )];
    lines.push(String::new());
    let build = &report.build;
    lines.push(style.field("Build", &format!("{} on {}, commit {}", build.version, build.channel, build.commit)));
    if let Some(part) = &report.part {
        lines.push(style.field("Part", &format!("{} at {}:{}", part.id, part.file, part.line)));
    }
    if let Some(voyage) = &report.voyage {
        lines.push(style.field("Voyage", &format!("{} ({})", voyage.title, voyage.id)));
    }
    if !report.attached.is_empty() {
        let attached: Vec<String> = report.attached.iter().map(describe).collect();
        lines.push(style.field("Attached", &attached.join(", ")));
    }

    lines.push(String::new());
    match report.note.as_deref().filter(|note| !note.trim().is_empty()) {
        Some(note) => lines.extend(note.lines().map(str::to_owned)),
        None => lines.push(style.dim("No note.")),
    }

    if !report.attachments.is_empty() {
        lines.push(String::new());
        let sizes: Vec<String> = report.attachments.iter().map(|a| out::bytes(a.bytes)).collect();
        let size_width = sizes.iter().map(String::len).max().unwrap_or(0);
        for (attachment, size) in report.attachments.iter().zip(&sizes) {
            let value = match &attachment.pruned {
                Some(pruned) => style.dim(&pruned.note),
                None => format!("{}  {}", style.dim(&out::pad(size, size_width)), attachment.path),
            };
            lines.push(style.field(kind(attachment.kind), &value));
        }
    }
    lines
}

fn kind(kind: AttachmentKind) -> &'static str {
    match kind {
        AttachmentKind::Screenshot => "Screenshot",
        AttachmentKind::WireEvents => "Wire events",
        AttachmentKind::FleetLog => "Fleet log",
    }
}

/// A reference as people read it: its title, else kind and id.
fn describe(reference: &Ref) -> String {
    match &reference.title {
        Some(title) => format!("{title} ({}:{})", reference.kind, reference.id),
        None => format!("{}:{}", reference.kind, reference.id),
    }
}

/// `--screenshot`: a PNG or JPEG, base64 as the API wants it.
fn screenshot(path: &PathBuf) -> Result<Screenshot, Failure> {
    let bytes = read_file(path)?;
    let media_type = if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        ImageType::Png
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        ImageType::Jpeg
    } else {
        return Err(Failure::Usage(format!("{} is not a PNG or JPEG image.", path.display())));
    };
    Ok(Screenshot {
        media_type,
        data: base64::engine::general_purpose::STANDARD.encode(bytes),
    })
}

/// `--wire-events` and `--fleet-log`: text files, sent as text.
fn text(path: &PathBuf) -> Result<String, Failure> {
    String::from_utf8(read_file(path)?).map_err(|_| Failure::Usage(format!("{} is not UTF-8 text.", path.display())))
}

/// `--attach kind:id` or `kind:id:title`.
fn reference(text: &str) -> Result<Ref, Failure> {
    let mut parts = text.splitn(3, ':');
    match (parts.next(), parts.next(), parts.next()) {
        (Some(kind), Some(id), title) if !kind.is_empty() && !id.is_empty() => Ok(Ref {
            kind: kind.to_owned(),
            id: id.to_owned(),
            title: title.filter(|title| !title.is_empty()).map(str::to_owned),
        }),
        _ => Err(Failure::Usage(format!("--attach {text}: write it as KIND:ID or KIND:ID:TITLE, such as issue:ENG-12."))),
    }
}

/// 128 random bits, so a retry of this command is the same call to Fleet.
fn idempotency_key() -> Result<String, Failure> {
    let mut bytes = [0u8; 16];
    getrandom::getrandom(&mut bytes).map_err(|e| Failure::Client(format!("No random key could be made: {e}.")))?;
    Ok(format!("cli-{}", bytes.iter().map(|b| format!("{b:02x}")).collect::<String>()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn attach_reads_kind_id_and_title() {
        let r = reference("issue:ENG-12:Footer: overlap").ok().unwrap();
        assert_eq!((r.kind.as_str(), r.id.as_str(), r.title.as_deref()), ("issue", "ENG-12", Some("Footer: overlap")));
        assert!(reference("issue:ENG-12").ok().unwrap().title.is_none());
        assert!(reference("issue").is_err());
        assert!(reference(":x").is_err());
    }

    #[test]
    fn a_long_summary_is_cut_to_the_width() {
        let row = Row {
            number: "7".into(),
            when: "10 Dec 21:04".into(),
            build: "dev 0.1.0".into(),
            from: "person:owner".into(),
            summary: "x".repeat(200),
            quiet: false,
        };
        let lines = table(&[row], Style::detect(), Some(80));
        assert_eq!(lines[1].chars().count(), 80, "{}", lines[1]);
        assert!(lines[1].ends_with('…'));
    }
}
