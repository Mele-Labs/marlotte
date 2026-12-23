//! `reports.create`, `reports.list` and `reports.show`, and in the crew build `reports.resolve`.
#![allow(unexpected_cfgs)]

use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::Path;

use base64::engine::general_purpose::STANDARD;
use base64::read::DecoderReader;
use marlotte_engine_api::{
    Attachment, AttachmentKind, Build, Caller, CreateReport, Created, ExpiredReport, EngineError,
    ImageType, ListReports, Pruned, Report, ReportCreatedData, ReportList, ReportRow, ReportShown,
    Screenshot, ShowReport, MAX_ATTACHMENT_BYTES, REPORT_CREATED, SUMMARY_MAX_CHARS,
};
use rusqlite::{params, OptionalExtension, Row};

use crate::clock::rfc3339;
use crate::engine::Ctx;
use crate::store::Internal;

/// The note without the blank lines before and after it; `None` when nothing else is left.
fn trim_note(note: &str) -> Option<&str> {
    let mut start = 0;
    for line in note.split_inclusive('\n') {
        if !line.trim().is_empty() {
            break;
        }
        start += line.len();
    }
    let rest = note[start..].trim_end();
    (!rest.is_empty()).then_some(rest)
}

/// The note's first line, the one `reports.list` and `report.created` show: at most
/// [`SUMMARY_MAX_CHARS`] characters, ending in `…` when it was cut.
fn summary(note: Option<&str>) -> Option<String> {
    let line = note?.lines().find(|line| !line.trim().is_empty())?.trim();
    Some(match line.char_indices().nth(SUMMARY_MAX_CHARS) {
        None => line.to_owned(),
        Some(_) => {
            let end = line.char_indices().nth(SUMMARY_MAX_CHARS - 1).map_or(line.len(), |(end, _)| end);
            format!("{}…", &line[..end])
        }
    })
}

fn megabytes(bytes: u64) -> String {
    format!("{:.1} MB", bytes as f64 / (1024.0 * 1024.0))
}

fn too_large(kind: AttachmentKind, bytes: u64) -> EngineError {
    EngineError::too_large(format!(
        "The {} is {}; an attachment can be at most {}.",
        match kind {
            AttachmentKind::EngineLog => "Engine log",
            AttachmentKind::WireEvents => "wire events",
            AttachmentKind::Screenshot => "screenshot",
        },
        megabytes(bytes),
        megabytes(MAX_ATTACHMENT_BYTES)
    ))
    .with("field", kind.as_str())
}

/// The decoded size of padded standard base64, before decoding it.
fn decoded_len(data: &str) -> u64 {
    let padding = data.bytes().rev().take_while(|&b| b == b'=').count().min(2);
    (data.len() / 4 * 3).saturating_sub(padding) as u64
}

/// Decodes the screenshot straight into its file, so its bytes are never held whole. Returns its size.
fn write_screenshot(path: &Path, shot: &Screenshot) -> Result<u64, EngineError> {
    let not_base64 = || EngineError::bad_input("screenshot.data", "screenshot.data is not valid base64.");
    let mut decoder = DecoderReader::new(shot.data.as_bytes(), &STANDARD);
    let mut head = Vec::with_capacity(8);
    decoder.by_ref().take(8).read_to_end(&mut head).map_err(|_| not_base64())?;
    let (magic, name): (&[u8], &str) = match shot.media_type {
        ImageType::Png => (b"\x89PNG\r\n\x1a\n", "PNG"),
        ImageType::Jpeg => (b"\xff\xd8\xff", "JPEG"),
    };
    if !head.starts_with(magic) {
        return Err(EngineError::bad_input(
            "screenshot.data",
            format!("screenshot.data is not a {name}, as screenshot.media_type says."),
        ));
    }
    let mut file = File::create(path).internal()?;
    file.write_all(&head).internal()?;
    let rest = io::copy(&mut decoder, &mut file).map_err(|e| match e.kind() {
        io::ErrorKind::InvalidData => not_base64(),
        _ => EngineError::internal(format!("The Engine failed: {e}.")),
    })?;
    file.sync_all().internal()?;
    Ok(head.len() as u64 + rest)
}

fn write_text(path: &Path, text: &str) -> Result<u64, EngineError> {
    let mut file = File::create(path).internal()?;
    file.write_all(text.as_bytes()).internal()?;
    file.sync_all().internal()?;
    Ok(text.len() as u64)
}

fn json<T: serde::Serialize>(value: &T) -> Result<String, EngineError> {
    serde_json::to_string(value).internal()
}

pub(crate) fn create(ctx: &mut Ctx<'_>, input: CreateReport) -> Result<Created, EngineError> {
    // Every check that can refuse the call comes before anything is written.
    let note = input.note.as_deref().and_then(trim_note);
    let wire_events = input.wire_events.as_deref().filter(|text| !text.is_empty());
    let engine_log = input.engine_log.as_deref().filter(|text| !text.is_empty());
    if note.is_none()
        && input.screenshot.is_none()
        && wire_events.is_none()
        && engine_log.is_none()
        && input.attached.is_empty()
    {
        return Err(EngineError::bad_input(
            "note",
            "Say what happened: give a note, or attach a screenshot, wire events, an Engine log or a ref.",
        ));
    }
    if let Some(shot) = &input.screenshot {
        let bytes = decoded_len(&shot.data);
        if bytes > MAX_ATTACHMENT_BYTES {
            return Err(too_large(AttachmentKind::Screenshot, bytes));
        }
    }
    for (kind, text) in [(AttachmentKind::WireEvents, wire_events), (AttachmentKind::EngineLog, engine_log)] {
        if let Some(text) = text.filter(|text| text.len() as u64 > MAX_ATTACHMENT_BYTES) {
            return Err(too_large(kind, text.len() as u64));
        }
    }

    let summary = summary(note);
    let sent_by = json(ctx.caller)?;
    let build = input.build.as_ref();
    let part = input.part.as_ref().map(json).transpose()?;
    let voyage = input.voyage.as_ref().map(json).transpose()?;
    let attached = json(&input.attached)?;
    ctx.db
        .prepare_cached(
            "INSERT INTO reports (created_at, sent_by, note, summary, build_version, build_channel,
                                  build_commit, part, voyage, attached)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        )
        .and_then(|mut stmt| {
            stmt.execute(params![
                ctx.now_unix(),
                sent_by,
                note,
                summary,
                build.map(|build| &build.version),
                build.map(|build| &build.channel),
                build.and_then(|build| build.commit.as_ref()),
                part,
                voyage,
                attached,
            ])
        })
        .internal()?;
    let number = ctx.db.last_insert_rowid() as u64;

    // A folder under this number can only be left from a call that never committed.
    let folder = format!("reports/{number}");
    let dir = ctx.engine.home().join(&folder);
    if dir.exists() {
        fs::remove_dir_all(&dir).internal()?;
    }
    let screenshot = input.screenshot.as_ref();
    if screenshot.is_some() || wire_events.is_some() || engine_log.is_some() {
        fs::create_dir_all(&dir).internal()?;
        ctx.cleanup.push(dir.clone());
    }
    let attach = |kind: AttachmentKind, media_type: &str, file: &str, bytes: u64| {
        ctx.db
            .prepare_cached(
                "INSERT INTO attachments (report, kind, media_type, bytes, path)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
            )
            .and_then(|mut stmt| {
                stmt.execute(params![number, kind.as_str(), media_type, bytes, format!("{folder}/{file}")])
            })
            .map(drop)
            .internal()
    };
    if let Some(shot) = screenshot {
        let file = match shot.media_type {
            ImageType::Png => "screenshot.png",
            ImageType::Jpeg => "screenshot.jpg",
        };
        let bytes = write_screenshot(&dir.join(file), shot)?;
        attach(AttachmentKind::Screenshot, shot.media_type.as_str(), file, bytes)?;
    }
    if let Some(text) = wire_events {
        let bytes = write_text(&dir.join("wire-events.jsonl"), text)?;
        attach(AttachmentKind::WireEvents, "application/x-ndjson", "wire-events.jsonl", bytes)?;
    }
    if let Some(text) = engine_log {
        let bytes = write_text(&dir.join("fleet-log.txt"), text)?;
        attach(AttachmentKind::EngineLog, "text/plain; charset=utf-8", "fleet-log.txt", bytes)?;
    }

    ctx.emit(
        REPORT_CREATED,
        &ReportCreatedData {
            report: number,
            build: input.build,
            sent_by: ctx.caller.clone(),
            summary,
            has_screenshot: screenshot.is_some(),
        },
    )?;
    Ok(Created {
        report: number,
        message: format!("Saved as report {number} in Marlotte's Engine."),
    })
}

fn optional_json<T: serde::de::DeserializeOwned>(text: Option<String>) -> rusqlite::Result<Option<T>> {
    text.map(|text| serde_json::from_str(&text))
        .transpose()
        .map_err(|e| rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(e)))
}

/// The Ship whose First mate is calling: it is shown no report that names only other Ships. `None` for every other
/// caller, who is shown them all. A report names a Ship by a ref of kind `ship` in `attached`, written by its sender.
#[cfg(crew_messaging)]
fn only_ship(caller: &Caller) -> Option<&str> {
    crate::registry::is_first_mate(caller).then(|| caller.id.split_once('@').map(|(_, ship)| ship)).flatten()
}
#[cfg(not(crew_messaging))]
fn only_ship(_: &Caller) -> Option<&str> {
    None
}

/// Whether a report may be shown to the caller [`only_ship`] names in `?`: it names that Ship, or none.
macro_rules! for_ship {
    ($ship:literal) => {
        concat!(
            "(", $ship, " IS NULL OR (SELECT coalesce(max(json_extract(value, '$.id') = ", $ship, "), 1)
                FROM json_each(reports.attached) WHERE json_extract(value, '$.kind') = 'ship'))"
        )
    };
}

fn list_row(row: &Row<'_>) -> rusqlite::Result<ReportRow> {
    let expired = row.get::<_, Option<i64>>(2)?.is_some();
    Ok(ReportRow {
        report: row.get::<_, i64>(0)? as u64,
        created_at: rfc3339(row.get(1)?),
        channel: row.get(3)?,
        version: row.get(4)?,
        sent_by: optional_json(row.get(5)?)?,
        summary: row.get(6)?,
        has_screenshot: row.get(7)?,
        expired,
        note: row.get(8)?,
    })
}

pub(crate) fn list(ctx: &mut Ctx<'_>, input: ListReports) -> Result<ReportList, EngineError> {
    list_where(ctx, input, "1")
}

/// [`list`], of the reports `condition` holds for, in SQL.
fn list_where(ctx: &Ctx<'_>, input: ListReports, condition: &str) -> Result<ReportList, EngineError> {
    let limit = match input.limit.unwrap_or(ListReports::DEFAULT_LIMIT) {
        limit @ 1..=ListReports::MAX_LIMIT => limit,
        _ => {
            return Err(EngineError::bad_input(
                "limit",
                format!("limit must be from 1 to {}.", ListReports::MAX_LIMIT),
            ))
        }
    };
    let mut stmt = ctx
        .db
        .prepare_cached(&format!(
            "SELECT number, created_at, expired_at, build_channel, build_version, sent_by, summary,
                    EXISTS (SELECT 1 FROM attachments
                            WHERE report = number AND kind = 'screenshot' AND pruned_at IS NULL),
                    expired_note
             FROM reports
             WHERE (?1 IS NULL OR number < ?1) AND (?2 IS NULL OR build_channel = ?2) AND {condition} AND {}
             ORDER BY number DESC
             LIMIT ?3",
            for_ship!("?4"),
        ))
        .internal()?;
    // One more than asked for, to know whether an older report matches.
    let mut reports: Vec<ReportRow> = stmt
        .query_map(params![input.before.map(|n| n as i64), input.channel, limit + 1, only_ship(ctx.caller)], list_row)
        .and_then(Iterator::collect)
        .internal()?;
    let more = reports.len() > limit as usize;
    reports.truncate(limit as usize);
    let next_before = more.then(|| reports.last().map(|row| row.report)).flatten();
    Ok(ReportList { reports, next_before })
}

pub(crate) fn show(ctx: &mut Ctx<'_>, input: ShowReport) -> Result<ReportShown, EngineError> {
    let number = input.report;
    let row = ctx
        .db
        .prepare_cached(concat!(
            "SELECT created_at, expired_at, expired_note, note, build_version, build_channel,
                    build_commit, part, voyage, attached, sent_by
             FROM reports WHERE number = ?1 AND ",
            for_ship!("?2"),
        ))
        .and_then(|mut stmt| {
            stmt.query_row(params![number as i64, only_ship(ctx.caller)], |row| {
                let created_at: i64 = row.get(0)?;
                if let Some(expired_at) = row.get::<_, Option<i64>>(1)? {
                    return Ok(ReportShown::Expired(ExpiredReport {
                        report: number,
                        created_at: rfc3339(created_at),
                        expired_at: rfc3339(expired_at),
                        expired: true,
                        note: row.get::<_, Option<String>>(2)?.unwrap_or_default(),
                    }));
                }
                Ok(ReportShown::Kept(Box::new(Report {
                    report: number,
                    created_at: rfc3339(created_at),
                    note: row.get(3)?,
                    build: match (row.get::<_, Option<String>>(4)?, row.get::<_, Option<String>>(5)?) {
                        (Some(version), Some(channel)) => Some(Build { version, channel, commit: row.get(6)? }),
                        _ => None,
                    },
                    part: optional_json(row.get(7)?)?,
                    voyage: optional_json(row.get(8)?)?,
                    attached: optional_json(row.get(9)?)?.unwrap_or_default(),
                    sent_by: optional_json::<Caller>(row.get(10)?)?.ok_or(rusqlite::Error::InvalidQuery)?,
                    attachments: Vec::new(),
                    expired: false,
                })))
            })
            .optional()
        })
        .internal()?;
    let Some(mut shown) = row else {
        return Err(EngineError::not_found(format!("There is no report {number}.")));
    };
    if let ReportShown::Kept(report) = &mut shown {
        report.attachments = attachments(ctx, number)?;
    }
    Ok(shown)
}

/// Whether the report was last resolved, in SQL over `reports`. One nobody resolved is open.
#[cfg(crew_messaging)]
const RESOLVED: &str =
    "coalesce((SELECT resolved FROM report_state WHERE report = reports.number ORDER BY report_state.number DESC LIMIT 1), 0)";

#[cfg(crew_messaging)]
fn state(db: &rusqlite::Connection, report: u64) -> Result<marlotte_engine_api::ReportStateNow, EngineError> {
    use marlotte_engine_api::{ReportState, ReportStateNow};
    let last: Option<(bool, String, i64)> = db
        .prepare_cached("SELECT resolved, set_by, set_at FROM report_state WHERE report = ?1 ORDER BY number DESC LIMIT 1")
        .and_then(|mut stmt| stmt.query_row([report as i64], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).optional())
        .internal()?;
    let state = if last.as_ref().is_some_and(|l| l.0) { ReportState::Resolved } else { ReportState::Open };
    let (state_by, state_at) = last.map(|(_, by, at)| (by, rfc3339(at))).unzip();
    Ok(ReportStateNow { report, state, state_by, state_at })
}

/// `reports.list` version 2.
#[cfg(crew_messaging)]
pub(crate) fn list_v2(
    ctx: &mut Ctx<'_>,
    input: marlotte_engine_api::ListReportsV2,
) -> Result<marlotte_engine_api::ReportListV2, EngineError> {
    use marlotte_engine_api::{ReportListV2, ReportRowV2, ReportState};
    let condition = match input.state {
        None => "1".to_owned(),
        Some(ReportState::Open) => format!("(expired_at IS NULL AND NOT {RESOLVED})"),
        Some(ReportState::Resolved) => format!("(expired_at IS NULL AND {RESOLVED})"),
    };
    let v1 = ListReports { limit: input.limit, before: input.before, channel: input.channel };
    let ReportList { reports, next_before } = list_where(ctx, v1, &condition)?;
    let reports = reports
        .into_iter()
        .map(|row| {
            if row.expired {
                return Ok(ReportRowV2 { row, state: None, state_by: None, state_at: None });
            }
            let now = state(ctx.db, row.report)?;
            Ok(ReportRowV2 { row, state: Some(now.state), state_by: now.state_by, state_at: now.state_at })
        })
        .collect::<Result<_, EngineError>>()?;
    Ok(ReportListV2 { reports, next_before })
}

/// `reports.show` version 2.
#[cfg(crew_messaging)]
pub(crate) fn show_v2(ctx: &mut Ctx<'_>, input: ShowReport) -> Result<marlotte_engine_api::ReportShownV2, EngineError> {
    use marlotte_engine_api::{ReportShownV2, ReportV2};
    Ok(match show(ctx, input)? {
        ReportShown::Expired(gone) => ReportShownV2::Expired(gone),
        ReportShown::Kept(report) => {
            let now = state(ctx.db, report.report)?;
            ReportShownV2::Kept(Box::new(ReportV2 { report: *report, state: now.state, state_by: now.state_by, state_at: now.state_at }))
        }
    })
}

/// `reports.resolve`: the owner, or the live First mate of a Ship the report is shown to. Two callers who ask for the
/// same state both get the one record of it.
#[cfg(crew_messaging)]
pub(crate) fn resolve(
    ctx: &mut Ctx<'_>,
    input: marlotte_engine_api::ResolveReport,
) -> Result<marlotte_engine_api::ReportStateNow, EngineError> {
    use marlotte_engine_api::{Operation, ReportState, ReportsResolve};
    let mate = match only_ship(ctx.caller) {
        Some(ship) => crate::engine::pages::first_mate(ctx.db, ship, ctx.caller)?,
        None => false,
    };
    if !mate && !crate::engine::pages::owner(ctx.caller) {
        return Err(EngineError::forbidden(ReportsResolve::NAME, "the authenticated owner or a First mate"));
    }
    crate::engine::places::keyed(ctx, ReportsResolve::NAME)?;
    if let ReportShown::Expired(gone) = show(ctx, ShowReport { report: input.report })? {
        return Err(EngineError::refused("report_removed", gone.note));
    }
    let now = state(ctx.db, input.report)?;
    if (now.state == ReportState::Resolved) == input.resolved {
        return Ok(now);
    }
    ctx.db
        .execute(
            "INSERT INTO report_state (report, number, resolved, set_by, set_at)
             VALUES (?1, 1 + (SELECT coalesce(max(number), 0) FROM report_state WHERE report = ?1), ?2, ?3, ?4)",
            params![input.report as i64, input.resolved, crate::registry::caller_name(ctx.caller), ctx.now_unix()],
        )
        .internal()?;
    state(ctx.db, input.report)
}

fn attachments(ctx: &Ctx<'_>, number: u64) -> Result<Vec<Attachment>, EngineError> {
    let home = ctx.engine.home();
    let mut stmt = ctx
        .db
        .prepare_cached(
            "SELECT kind, media_type, bytes, path, pruned_at, pruned_note
             FROM attachments WHERE report = ?1 ORDER BY rowid",
        )
        .internal()?;
    let rows = stmt
        .query_map([number as i64], |row| {
            let kind: String = row.get(0)?;
            let path: String = row.get(3)?;
            let pruned = match row.get::<_, Option<i64>>(4)? {
                Some(at) => Some(Pruned {
                    at: rfc3339(at),
                    note: row.get::<_, Option<String>>(5)?.unwrap_or_default(),
                }),
                None => None,
            };
            Ok(Attachment {
                kind: AttachmentKind::parse(&kind).ok_or(rusqlite::Error::InvalidQuery)?,
                media_type: row.get(1)?,
                bytes: row.get::<_, i64>(2)? as u64,
                path: home.join(path).to_string_lossy().into_owned(),
                pruned,
            })
        })
        .and_then(Iterator::collect)
        .internal()?;
    Ok(rows)
}
