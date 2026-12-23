//! The retention sweep: old reports removed whole, attachments pruned past the size cap, and old
//! events, receipts and idempotency keys dropped.
#![allow(unexpected_cfgs)]

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use marlotte_engine_api::{
    AttachmentKind, Event, EngineError, ReportExpiredData, ReportPrunedData, ATTACHMENTS_MAX_BYTES,
    REPORT_EXPIRED, REPORT_MAX_AGE_DAYS, REPORT_PRUNED,
};
use rusqlite::{params, Connection, TransactionBehavior};
use time::OffsetDateTime;

use crate::clock::{day, unix};
use crate::events::emit;
use crate::settings;
use crate::store::{self, Internal, EVENTS_PRUNED_THROUGH};

const DAY_SECS: i64 = 86_400;
/// Receipts and idempotency keys are kept this long.
const RECEIPT_DAYS: i64 = 90;

/// What one sweep removed.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Swept {
    /// Reports removed whole for their age.
    pub expired: Vec<u64>,
    /// Reports whose screenshots or logs were removed to get under the size cap.
    pub pruned: Vec<u64>,
    pub events_removed: u64,
    pub receipts_removed: u64,
}

/// A size as notes say it: `2 GB`, `512 MB`, or `1000 bytes` when it is no whole unit.
fn size(bytes: u64) -> String {
    for (unit, name) in [(1 << 30, "GB"), (1 << 20, "MB"), (1 << 10, "KB")] {
        if bytes >= unit && bytes.is_multiple_of(unit) {
            return format!("{} {name}", bytes / unit);
        }
    }
    format!("{bytes} bytes")
}

#[cfg(not(crew_messaging))]
const RECEIPTS_SWEEP: &str = "DELETE FROM receipts WHERE at < ?1";
/// Authority's receipts are kept whole (A-011): an authority operation's, one that ran under an authorization, and
/// any an authority record names, so the append-only record never points at a receipt that's gone.
#[cfg(crew_messaging)]
const RECEIPTS_SWEEP: &str = "DELETE FROM receipts WHERE at < ?1
     AND op NOT LIKE 'authority.%' AND authorization IS NULL
     AND id NOT IN (SELECT receipt FROM authority_log WHERE receipt IS NOT NULL
                    UNION SELECT receipt FROM authority_consumed WHERE receipt IS NOT NULL
                    UNION SELECT receipt FROM authority_request WHERE receipt IS NOT NULL
                    UNION SELECT receipt FROM authority_use WHERE receipt IS NOT NULL
                    UNION SELECT receipt FROM authority_outcome WHERE receipt IS NOT NULL)";

/// Reports to remove whole for their age, before the cutoff `?1`.
#[cfg(not(crew_messaging))]
const OLD_REPORTS: &str = "SELECT number FROM reports WHERE expired_at IS NULL AND created_at < ?1 ORDER BY number";
/// An open report never goes. A resolved one goes by when it was resolved, so there is time to open it again.
#[cfg(crew_messaging)]
const OLD_REPORTS: &str = "SELECT number FROM reports WHERE expired_at IS NULL
     AND (SELECT resolved AND set_at < ?1 FROM report_state s WHERE s.report = reports.number ORDER BY s.number DESC LIMIT 1)
     ORDER BY number";

pub(crate) fn sweep(
    conn: &mut Connection,
    home: &Path,
    now: OffsetDateTime,
) -> Result<(Swept, Vec<Event>), EngineError> {
    let now_secs = unix(now);
    let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate).internal()?;
    let days = settings::read(&tx, REPORT_MAX_AGE_DAYS)?;
    let cap = settings::read(&tx, ATTACHMENTS_MAX_BYTES)?;
    let cutoff = now_secs.saturating_sub(days as i64 * DAY_SECS);
    let mut swept = Swept::default();
    let mut events = Vec::new();
    let mut remove = Vec::new();

    // Reports past the age go whole, keeping their number, dates and a note.
    let old: Vec<u64> = tx
        .prepare_cached(OLD_REPORTS)
        .and_then(|mut stmt| {
            stmt.query_map([cutoff], |row| row.get::<_, i64>(0).map(|n| n as u64))?
                .collect()
        })
        .internal()?;
    for number in old {
        let note = format!(
            "Report {number} was removed on {} because it was {} {days} days{}.",
            day(now_secs),
            if cfg!(crew_messaging) { "resolved more than" } else { "older than" },
            if cfg!(crew_messaging) { " ago" } else { "" },
        );
        tx.prepare_cached("DELETE FROM attachments WHERE report = ?1")
            .and_then(|mut stmt| stmt.execute([number as i64]))
            .internal()?;
        tx.prepare_cached(
            "UPDATE reports SET expired_at = ?2, expired_note = ?3, sent_by = NULL, note = NULL,
                    summary = NULL, build_version = NULL, build_channel = NULL, build_commit = NULL,
                    part = NULL, voyage = NULL, attached = NULL
             WHERE number = ?1",
        )
        .and_then(|mut stmt| stmt.execute(params![number as i64, now_secs, note]))
        .internal()?;
        remove.push(home.join(format!("reports/{number}")));
        events.push(emit(&tx, now, REPORT_EXPIRED, 1, None, &ReportExpiredData { report: number, note })?);
        swept.expired.push(number);
    }

    // Events past the same age go as a prefix of the log, so any cursor before them reads as a gap.
    let last_old: Option<i64> = tx
        .prepare_cached("SELECT max(seq) FROM events WHERE at < ?1")
        .and_then(|mut stmt| stmt.query_row([cutoff], |row| row.get(0)))
        .internal()?;
    if let Some(seq) = last_old {
        swept.events_removed = tx
            .prepare_cached("DELETE FROM events WHERE seq <= ?1")
            .and_then(|mut stmt| stmt.execute([seq]))
            .internal()? as u64;
        let through = store::meta(&tx, EVENTS_PRUNED_THROUGH)?.max(seq);
        store::set_meta(&tx, EVENTS_PRUNED_THROUGH, through)?;
    }

    let receipt_cutoff = now_secs.saturating_sub(RECEIPT_DAYS * DAY_SECS);
    swept.receipts_removed = tx
        .prepare_cached(RECEIPTS_SWEEP)
        .and_then(|mut stmt| stmt.execute([receipt_cutoff]))
        .internal()? as u64;
    tx.prepare_cached("DELETE FROM idempotency WHERE at < ?1")
        .and_then(|mut stmt| stmt.execute([receipt_cutoff]))
        .internal()?;

    // Past the cap, the oldest reports' screenshots and logs go first, until the total is under it.
    let mut total = store::attachment_bytes(&tx)?;
    if total > cap {
        let mut doomed: Vec<(u64, String, String)> = Vec::new();
        {
            let mut stmt = tx
                .prepare_cached(
                    "SELECT report, kind, bytes, path FROM attachments
                     WHERE pruned_at IS NULL ORDER BY report, rowid",
                )
                .internal()?;
            let mut rows = stmt.query([]).internal()?;
            while total > cap {
                let Some(row) = rows.next().internal()? else { break };
                let bytes = row.get::<_, i64>(2).internal()? as u64;
                doomed.push((
                    row.get::<_, i64>(0).internal()? as u64,
                    row.get(1).internal()?,
                    row.get(3).internal()?,
                ));
                total = total.saturating_sub(bytes);
            }
        }
        let note = format!("Removed on {} to keep reports under {}.", day(now_secs), size(cap));
        let mut by_report: Vec<(u64, Vec<AttachmentKind>)> = Vec::new();
        for (report, kind, path) in doomed {
            tx.prepare_cached(
                "UPDATE attachments SET pruned_at = ?3, pruned_note = ?4 WHERE report = ?1 AND kind = ?2",
            )
            .and_then(|mut stmt| stmt.execute(params![report as i64, kind, now_secs, note]))
            .internal()?;
            remove.push(home.join(path));
            let kind = AttachmentKind::parse(&kind)
                .ok_or_else(|| EngineError::internal(format!("fleet.sqlite has an attachment of kind {kind}.")))?;
            match by_report.last_mut() {
                Some((last, kinds)) if *last == report => kinds.push(kind),
                _ => by_report.push((report, vec![kind])),
            }
        }
        for (report, attachments) in by_report {
            let data = ReportPrunedData {
                report,
                attachments,
                note: note.clone(),
            };
            events.push(emit(&tx, now, REPORT_PRUNED, 1, None, &data)?);
            swept.pruned.push(report);
        }
    }

    tx.commit().internal()?;
    // Files go once the rows say so: a crash in between leaves a stray file, never a row that
    // names a file that is gone.
    remove_all(&remove)?;
    Ok((swept, events))
}

fn remove_all(paths: &[PathBuf]) -> Result<(), EngineError> {
    let mut first_error = None;
    for path in paths {
        let removed = if path.is_dir() {
            fs::remove_dir_all(path)
        } else {
            fs::remove_file(path)
        };
        match removed {
            Err(e) if e.kind() != io::ErrorKind::NotFound => {
                first_error.get_or_insert(e);
            }
            _ => {}
        }
    }
    first_error.map_or(Ok(()), |e| Err(e).internal())
}

#[cfg(test)]
mod tests {
    use super::size;

    #[test]
    fn sizes_read_as_whole_units() {
        assert_eq!(size(2_147_483_648), "2 GB");
        assert_eq!(size(512 * 1024 * 1024), "512 MB");
        assert_eq!(size(4096), "4 KB");
        assert_eq!(size(1000), "1000 bytes");
    }
}
