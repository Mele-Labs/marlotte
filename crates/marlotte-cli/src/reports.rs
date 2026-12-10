//! `marlotte reports send`, `list` and `show`: `reports.create`, `reports.list` and
//! `reports.show`.

use std::path::PathBuf;

use base64::Engine;
use clap::Args;
use marlotte_fleet_api::{
    AttachmentKind, Build, Call, CreateReport, ErrorCode, FleetStatusOp, ImageType, ListReports, NoInput, Part,
    Ref, Report, ReportRow, ReportShown, ReportsCreate, ReportsList, ReportsShow, Screenshot, ShowReport,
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
    /// The version of the Marlotte the report is about, such as 0.4.2. Needs --channel.
    #[arg(long, value_name = "VERSION", value_parser = not_empty, requires = "channel")]
    build_version: Option<String>,
    /// The channel of that Marlotte, such as beta. Needs --build-version.
    #[arg(long, value_parser = not_empty, requires = "build_version")]
    channel: Option<String>,
    /// The commit that Marlotte was built from. Needs --build-version and --channel.
    #[arg(long, requires_all = ["build_version", "channel"])]
    commit: Option<String>,
    /// The part of Marlotte the report is about; needs --part-file and --part-line.
    #[arg(long, value_name = "ID", requires_all = ["part_file", "part_line"])]
    part_id: Option<String>,
    /// The source file of that part.
    #[arg(long, value_name = "FILE", requires_all = ["part_id", "part_line"])]
    part_file: Option<String>,
    /// The line of that part in its file.
    #[arg(long, value_name = "N", requires_all = ["part_id", "part_file"])]
    part_line: Option<u32>,
    /// The Voyage that was in view; needs --voyage-title.
    #[arg(long, value_name = "ID", requires = "voyage_title")]
    voyage_id: Option<String>,
    /// The title of that Voyage.
    #[arg(long, value_name = "TITLE", requires = "voyage_id")]
    voyage_title: Option<String>,
    /// A PNG or JPEG picture to attach.
    #[arg(long, value_name = "FILE")]
    screenshot: Option<PathBuf>,
    /// A file of Marlotte's recent messages to Fleet, one JSON object per line, to attach.
    #[arg(long, value_name = "FILE")]
    wire_events: Option<PathBuf>,
    /// A text file of Fleet's log lines to attach.
    #[arg(long, value_name = "FILE")]
    fleet_log: Option<PathBuf>,
    /// Other context to attach, as KIND:ID or KIND:ID:TITLE, such as issue:ENG-12. Repeat it for more.
    #[arg(long = "attach", value_name = "KIND:ID[:TITLE]")]
    attached: Vec<String>,
}

/// A flag's value may not be empty or only spaces.
fn not_empty(value: &str) -> Result<String, String> {
    if value.trim().is_empty() {
        Err("it can't be empty".to_owned())
    } else {
        Ok(value.to_owned())
    }
}

#[derive(Args)]
pub struct ListArgs {
    /// Show at most this many reports, from 1 to 1000; 50 when left out.
    #[arg(long, value_name = "N")]
    limit: Option<u32>,
    /// Only reports numbered below this one, for the next page.
    #[arg(long, value_name = "REPORT")]
    before: Option<u64>,
    /// Only reports sent from this channel, such as beta.
    #[arg(long)]
    channel: Option<String>,
}

#[derive(Args)]
pub struct ShowArgs {
    /// The report's number, as `marlotte reports list` shows it.
    report: u64,
}

pub async fn send(ctx: &Ctx, args: SendArgs) -> Result<(), Failure> {
    let input = CreateReport {
        note: args.note,
        // Clap has checked that a build comes with its version and channel.
        build: match (args.build_version, args.channel) {
            (Some(version), Some(channel)) => Some(Build { version, channel, commit: args.commit }),
            _ => None,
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
        out::line(&format!("{} Read it: marlotte reports show {}", created.message, created.report));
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
    let width = out::width();
    let rows: Vec<Row> = list.reports.iter().map(|row| Row::of(row, is_narrow(width))).collect();
    for line in table(&rows, ctx.style, width) {
        out::line(&line);
    }
    if let Some(before) = list.next_before {
        let mut hint = format!("Older reports: marlotte reports list --before {before}");
        if let Some(limit) = input.limit {
            hint += &format!(" --limit {limit}");
        }
        if let Some(channel) = &input.channel {
            hint += &format!(" --channel {}", shell_word(channel));
        }
        out::line(&ctx.style.dim(&hint));
    }
    Ok(())
}

/// `word` as one word for a shell: quoted unless it is plain.
fn shell_word(word: &str) -> String {
    if !word.is_empty() && word.chars().all(|c| c.is_ascii_alphanumeric() || "-_.:/@+=,".contains(c)) {
        word.to_owned()
    } else {
        format!("'{}'", word.replace('\'', "'\\''"))
    }
}

pub async fn show(ctx: &Ctx, args: ShowArgs) -> Result<(), Failure> {
    let client = ctx.connect().await?;
    let call = Call::of::<ReportsShow>(&ShowReport { report: args.report });
    match ctx.op::<ReportsShow>(&client, call).await {
        Ok(None) => {}
        Ok(Some(ReportShown::Expired(expired))) => out::line(&expired.note),
        Ok(Some(ReportShown::Kept(report))) => {
            for line in block(&report, ctx.style) {
                out::line(&line);
            }
        }
        // Say where to look, since the number is usually a slip.
        Err(Failure::Reply(reply)) if !ctx.json && reply.error.as_ref().is_some_and(|e| e.code == ErrorCode::NotFound) => {
            let newest = client
                .call(Call::of::<FleetStatusOp>(&NoInput {}))
                .await
                .ok()
                .and_then(|reply| reply.into_result::<FleetStatusOp>().ok())
                .and_then(|status| status.reports.latest);
            let sentence = reply.error.map(|e| e.message).unwrap_or_default();
            return Err(Failure::Client(match newest {
                Some(newest) => format!("{sentence} The newest is {newest}: marlotte reports list"),
                None => format!("{sentence} See all reports: marlotte reports list"),
            }));
        }
        Err(failure) => return Err(failure),
    }
    Ok(())
}

/// One row of the list, as text.
struct Row {
    number: String,
    when: String,
    /// Empty for a report sent with no build.
    build: String,
    from: String,
    summary: String,
    quiet: bool,
}

/// Terminals narrower than this lose the Build column and today's dates.
const NARROW: usize = 80;

fn is_narrow(width: Option<usize>) -> bool {
    width.is_some_and(|width| width < NARROW)
}
/// The longest From before it is cut.
const FROM_MAX: usize = 16;

impl Row {
    fn of(row: &ReportRow, narrow: bool) -> Self {
        let build = match (&row.channel, &row.version) {
            (Some(channel), Some(version)) => format!("{channel} {version}"),
            _ => String::new(),
        };
        // A removed report's row carries the note Fleet left in its place.
        let summary = if row.expired { row.note.clone() } else { row.summary.clone() };
        Self {
            number: row.report.to_string(),
            when: out::when(&row.created_at, narrow),
            build,
            from: out::fit(&row.sent_by.as_ref().map(out::caller).unwrap_or_default(), Some(FROM_MAX)),
            quiet: row.expired || summary.is_none(),
            summary: summary.unwrap_or_else(|| {
                if row.has_screenshot { "Screenshot, no note." } else { "No note." }.to_owned()
            }),
        }
    }
}

/// The list as aligned columns under a dim header, each summary cut to the terminal's width. Under
/// 80 columns it drops Build and shows only the time for today's reports. Build is also left out
/// when no row has one.
fn table(rows: &[Row], style: Style, width: Option<usize>) -> Vec<String> {
    let show_build = !is_narrow(width) && rows.iter().any(|row| !row.build.is_empty());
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
    let columns = if show_build { 4 } else { 3 };
    let used = widths.iter().sum::<usize>() - if show_build { 0 } else { widths[2] } + gap.len() * columns;
    let summary_width = width.map(|width| width.saturating_sub(used).max(12));
    let line = |row: &Row| {
        let mut line = format!("{:>w0$}{gap}{}{gap}", row.number, out::pad(&row.when, widths[1]), w0 = widths[0]);
        if show_build {
            line += &format!("{}{gap}", out::pad(&row.build, widths[2]));
        }
        line + &format!("{}{gap}", out::pad(&row.from, widths[3]))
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
    if let Some(build) = &report.build {
        let commit = build.commit.as_ref().map(|commit| format!(", commit {commit}")).unwrap_or_default();
        lines.push(style.field("Build", &format!("{} on {}{commit}", build.version, build.channel)));
    }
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
    // A report with no fields has no gap between the header's blank line and the note.
    if lines.len() > 2 {
        lines.push(String::new());
    }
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

    fn row(summary: &str) -> Row {
        Row {
            number: "7".into(),
            when: "10 Dec 21:04".into(),
            build: "dev 0.1.0".into(),
            from: "person:owner".into(),
            summary: summary.into(),
            quiet: false,
        }
    }

    #[test]
    fn a_long_summary_is_cut_to_the_width() {
        let lines = table(&[row(&"x".repeat(200))], Style::detect(), Some(80));
        assert_eq!(lines[1].chars().count(), 80, "{}", lines[1]);
        assert!(lines[1].ends_with('…'));
    }

    #[test]
    fn under_80_columns_the_build_column_goes() {
        let wide = table(&[row("Footer")], Style::detect(), Some(80));
        assert_eq!(wide[1], "7  10 Dec 21:04  dev 0.1.0  person:owner  Footer");
        let narrow = table(&[row("Footer")], Style::detect(), Some(79));
        assert_eq!(narrow[0], "#  When          From          Summary");
        assert_eq!(narrow[1], "7  10 Dec 21:04  person:owner  Footer");
        let piped = table(&[row("Footer")], Style::detect(), None);
        assert_eq!(piped[1], wide[1]);
    }

    #[test]
    fn the_build_column_is_left_out_when_no_report_has_a_build() {
        let mut none = row("Footer");
        none.build = String::new();
        let lines = table(&[none], Style::detect(), None);
        assert_eq!(lines[0], "#  When          From          Summary");
        assert_eq!(lines[1], "7  10 Dec 21:04  person:owner  Footer");
    }

    #[test]
    fn from_is_cut_to_16_characters() {
        let caller = marlotte_fleet_api::Caller::socket(marlotte_fleet_api::CallerKind::Agent, "job-8b03ffe6-extra", None);
        let row = ReportRow {
            report: 1,
            created_at: "2026-12-10T21:04:11Z".into(),
            channel: None,
            version: None,
            sent_by: Some(caller),
            summary: None,
            has_screenshot: true,
            expired: false,
            note: None,
        };
        let row = Row::of(&row, false);
        assert_eq!(row.from, "agent:job-8b03f…");
        assert_eq!(row.from.chars().count(), 16);
        assert_eq!(row.summary, "Screenshot, no note.");
    }

    #[test]
    fn a_word_with_spaces_is_quoted_for_a_shell() {
        assert_eq!(shell_word("beta"), "beta");
        assert_eq!(shell_word("my beta"), "'my beta'");
        assert_eq!(shell_word("it's"), "'it'\\''s'");
    }
}
