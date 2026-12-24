//! The operation log: one JSON line per update step, appended to `Updates/log.jsonl` in the data dir, for the Engine
//! Room to read later.

use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Op {
    Check,
    Download,
    Verify,
    Install,
    Revert,
    /// The previous build was put back after a new one failed to start.
    Recovered,
    /// A new build failed to start.
    Failed,
    /// The Engine was restarted because the switch to the running build changed its binary.
    #[serde(rename = "fleet")]
    Engine,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Outcome {
    Ok,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Record {
    pub op: Op,
    /// The build's release tag, such as `build-61-a681ef3`; none for a check that offered nothing.
    pub build: Option<String>,
    /// UTC, RFC 3339 to the second.
    pub time: String,
    pub outcome: Outcome,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cause: Option<String>,
}

impl Record {
    pub fn now(op: Op, build: Option<&str>, outcome: Outcome, cause: Option<String>) -> Self {
        Self { op, build: build.map(str::to_string), time: utc(SystemTime::now()), outcome, cause }
    }
}

/// The log is trimmed once it passes this size...
const CAP: u64 = 2 * 1024 * 1024;
/// ...to at most this many bytes of its newest whole lines.
const KEEP: usize = 1024 * 1024;

pub(crate) fn append(path: &Path, record: &Record) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let mut line = serde_json::to_string(record).map_err(io::Error::other)?;
    line.push('\n');
    let mut file = OpenOptions::new().create(true).append(true).open(path)?;
    file.write_all(line.as_bytes())?;
    if file.metadata()?.len() > CAP {
        trim(path)?;
    }
    Ok(())
}

/// Keeps the newest `KEEP` bytes of whole lines, through a temporary file and a rename.
fn trim(path: &Path) -> io::Result<()> {
    let bytes = fs::read(path)?;
    let cut = bytes.len().saturating_sub(KEEP);
    // A cut just after a newline starts a whole line; anywhere else, the partial line is dropped too.
    let start = if cut == 0 || bytes[cut - 1] == b'\n' {
        cut
    } else {
        bytes[cut..].iter().position(|&b| b == b'\n').map_or(bytes.len(), |at| cut + at + 1)
    };
    let temporary = path.with_extension("jsonl.new");
    fs::write(&temporary, &bytes[start..])?;
    fs::rename(temporary, path)
}

/// Every record in the log, oldest first. A line that does not parse is left out.
pub(crate) fn read(path: &Path) -> Vec<Record> {
    let Ok(text) = fs::read_to_string(path) else { return Vec::new() };
    text.lines().filter_map(|line| serde_json::from_str(line).ok()).collect()
}

/// `2026-12-10T22:02:50Z`.
pub(crate) fn utc(time: SystemTime) -> String {
    let (date, (h, m, s), _) = parts(time);
    format!("{date}T{h:02}:{m:02}:{s:02}Z")
}

/// `20261210T220250.123Z`: sorts in time order as text, so it names snapshot directories.
pub(crate) fn stamp(time: SystemTime) -> String {
    let (date, (h, m, s), millis) = parts(time);
    format!("{}T{h:02}{m:02}{s:02}.{millis:03}Z", date.replace('-', ""))
}

/// The time `name` starts with, if a [`stamp`] does, as [`utc`] writes one.
pub(crate) fn stamped(name: &str) -> Option<String> {
    let part = |at: std::ops::Range<usize>| name.get(at).filter(|part| part.bytes().all(|b| b.is_ascii_digit()));
    Some(format!("{}-{}-{}T{}:{}:{}Z", part(0..4)?, part(4..6)?, part(6..8)?, part(9..11)?, part(11..13)?, part(13..15)?))
}

fn parts(time: SystemTime) -> (String, (u64, u64, u64), u32) {
    let since = time.duration_since(UNIX_EPOCH).unwrap_or_default();
    let secs = since.as_secs();
    let (days, rem) = (secs / 86_400, secs % 86_400);
    // Days to a civil date, after Howard Hinnant's `civil_from_days`.
    let z = days as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    (format!("{year:04}-{month:02}-{day:02}"), (rem / 3_600, rem % 3_600 / 60, rem % 60), since.subsec_millis())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn times_are_utc() {
        // Build 1's built_at.
        let built = UNIX_EPOCH + Duration::from_secs(1_796_940_170);
        assert_eq!(utc(built), "2026-12-10T22:02:50Z");
        assert_eq!(stamp(built + Duration::from_millis(7)), "20261210T220250.007Z");
        assert_eq!(utc(UNIX_EPOCH), "1970-01-01T00:00:00Z");
        assert_eq!(utc(UNIX_EPOCH + Duration::from_secs(951_782_400)), "2000-02-29T00:00:00Z");
    }

    #[test]
    fn records_are_one_json_line_each() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("Updates/log.jsonl");
        append(&path, &Record::now(Op::Download, Some("build-2-abcdef0"), Outcome::Failed, Some("offline".into()))).unwrap();
        append(&path, &Record::now(Op::Check, None, Outcome::Ok, None)).unwrap();
        let text = fs::read_to_string(&path).unwrap();
        assert_eq!(text.lines().count(), 2);
        let first: serde_json::Value = serde_json::from_str(text.lines().next().unwrap()).unwrap();
        assert_eq!(first["op"], "download");
        assert_eq!(first["outcome"], "failed");
        assert_eq!(first["cause"], "offline");
        assert!(!text.lines().nth(1).unwrap().contains("cause"));
        assert_eq!(read(&path).len(), 2);
    }

    #[test]
    fn a_log_past_two_megabytes_keeps_its_newest_megabyte_of_whole_lines() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("log.jsonl");
        let old = Record::now(Op::Check, Some("build-1-abcdef0"), Outcome::Ok, Some("x".repeat(300)));
        let line = serde_json::to_string(&old).unwrap() + "\n";
        let lines = (CAP as usize) / line.len();
        fs::write(&path, line.repeat(lines - 1)).unwrap();
        append(&path, &old).unwrap();
        assert!(fs::metadata(&path).unwrap().len() <= CAP, "not trimmed at 2 MB or under");
        assert_eq!(read(&path).len(), lines);

        let newest = Record::now(Op::Install, Some("build-2-abcdef0"), Outcome::Ok, Some("y".repeat(300)));
        append(&path, &newest).unwrap();
        let text = fs::read_to_string(&path).unwrap();
        assert!(text.len() <= KEEP, "{} bytes kept", text.len());
        assert!(text.len() > KEEP - line.len(), "as many whole lines as fit");
        assert!(text.lines().all(|line| serde_json::from_str::<Record>(line).is_ok()), "every line is whole");
        assert_eq!(read(&path).last(), Some(&newest));
    }
}
