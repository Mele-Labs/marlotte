//! Readable output: dim and bold when stdout is a terminal, local times, sizes, and fitting a
//! line to the terminal.

use std::io::{IsTerminal, Write};

use marlotte_engine_api::Caller;
use time::format_description::well_known::Rfc3339;
use time::macros::format_description;
use time::{OffsetDateTime, UtcOffset};

/// Writes one line to stdout. A reader that went away, such as `| head`, ends the command quietly.
pub fn line(text: &str) {
    let mut stdout = std::io::stdout().lock();
    if writeln!(stdout, "{text}").and_then(|()| stdout.flush()).is_err() {
        std::process::exit(0);
    }
}

/// Dim and bold, only when stdout is a terminal and `NO_COLOR` is unset.
#[derive(Clone, Copy)]
pub struct Style {
    color: bool,
}

impl Style {
    pub fn detect() -> Self {
        let no_color = std::env::var_os("NO_COLOR").is_some_and(|value| !value.is_empty());
        Self {
            color: std::io::stdout().is_terminal() && !no_color,
        }
    }

    pub fn bold(self, text: &str) -> String {
        self.paint("1", text)
    }

    pub fn dim(self, text: &str) -> String {
        self.paint("2", text)
    }

    fn paint(self, code: &str, text: &str) -> String {
        if self.color && !text.is_empty() {
            format!("\x1b[{code}m{text}\x1b[0m")
        } else {
            text.to_owned()
        }
    }

    /// A label in a column of labels, then its value: `Home        /Users/…`.
    pub fn field(self, label: &str, value: &str) -> String {
        format!("{} {value}", self.dim(&pad(label, LABEL_WIDTH)))
    }
}

/// The width of the label column in `show` and `status`.
const LABEL_WIDTH: usize = 12;

/// The terminal's width: `COLUMNS` when set, else the terminal's own when stdout is one. `None`
/// when output goes to a file or a pipe, where nothing is cut.
pub fn width() -> Option<usize> {
    if let Some(columns) = std::env::var("COLUMNS").ok().and_then(|c| c.parse().ok()) {
        return Some(columns);
    }
    let stdout = std::io::stdout();
    if !stdout.is_terminal() {
        return None;
    }
    rustix::termios::tcgetwinsize(&stdout)
        .ok()
        .map(|size| usize::from(size.ws_col))
        .filter(|&columns| columns > 0)
}

/// `text` padded with spaces to `width` characters.
pub fn pad(text: &str, width: usize) -> String {
    format!("{text:<width$}")
}

/// `text` cut to `max` characters, ending in `…` when it was cut.
pub fn fit(text: &str, max: Option<usize>) -> String {
    match max {
        Some(max) if text.chars().count() > max => {
            let mut cut: String = text.chars().take(max.saturating_sub(1)).collect();
            cut.push('…');
            cut
        }
        _ => text.to_owned(),
    }
}

/// `text` broken into lines of at most `width` characters, at spaces where it can be. A word
/// longer than a line is cut where the line ends.
pub fn wrap(text: &str, width: usize) -> Vec<String> {
    let mut lines = Vec::new();
    let mut current = String::new();
    for word in text.split_whitespace() {
        let mut word: Vec<char> = word.chars().collect();
        if !current.is_empty() && current.chars().count() + 1 + word.len() <= width {
            current.push(' ');
            current.extend(word);
            continue;
        }
        if !current.is_empty() {
            lines.push(std::mem::take(&mut current));
        }
        while word.len() > width {
            lines.push(word.drain(..width).collect());
        }
        current = word.into_iter().collect();
    }
    if !current.is_empty() || lines.is_empty() {
        lines.push(current);
    }
    lines
}

/// What stands for a missing note.
pub fn no_note(has_screenshot: bool) -> &'static str {
    if has_screenshot { "Screenshot, no note." } else { "No note." }
}

/// A caller as people write it: `agent:8b03ffe6`.
pub fn caller(caller: &Caller) -> String {
    format!("{}:{}", caller.kind.as_str(), caller.id)
}

/// An RFC 3339 time in this Mac's time zone, with ` UTC` added when the zone is unknown.
fn local(at: &str) -> Option<(OffsetDateTime, &'static str)> {
    let utc = OffsetDateTime::parse(at, &Rfc3339).ok()?;
    Some(match UtcOffset::local_offset_at(utc) {
        Ok(offset) => (utc.to_offset(offset), ""),
        Err(_) => (utc, " UTC"),
    })
}

/// Whether `time` falls on today's date in its own offset.
fn is_today(time: OffsetDateTime) -> bool {
    OffsetDateTime::now_utc().to_offset(time.offset()).date() == time.date()
}

/// Short: `10 Dec 21:04`, with the year when it is not this year's. With `time_only_today`, a time
/// on today's date is just `21:04`.
pub fn when(at: &str, time_only_today: bool) -> String {
    let Some((time, zone)) = local(at) else {
        return at.to_owned();
    };
    let this_year = OffsetDateTime::now_utc().to_offset(time.offset()).year();
    let text = if time_only_today && is_today(time) {
        time.format(format_description!("[hour]:[minute]"))
    } else if time.year() == this_year {
        time.format(format_description!("[day padding:none] [month repr:short] [hour]:[minute]"))
    } else {
        time.format(format_description!("[day padding:none] [month repr:short] [year] [hour]:[minute]"))
    };
    text.map(|text| text + zone).unwrap_or_else(|_| at.to_owned())
}

/// In full: `10 Dec 2026 21:04`.
pub fn date(at: &str) -> String {
    let Some((time, zone)) = local(at) else {
        return at.to_owned();
    };
    time.format(format_description!("[day padding:none] [month repr:short] [year] [hour]:[minute]"))
        .map(|text| text + zone)
        .unwrap_or_else(|_| at.to_owned())
}

/// When an event happened: `21:04:11` today, `10 Dec 16:45:39` on an earlier day, with the year
/// when it is not this year's.
pub fn stamp(at: &str) -> String {
    let Some((time, _)) = local(at) else {
        return at.to_owned();
    };
    let this_year = OffsetDateTime::now_utc().to_offset(time.offset()).year();
    let text = if is_today(time) {
        time.format(format_description!("[hour]:[minute]:[second]"))
    } else if time.year() == this_year {
        time.format(format_description!("[day padding:none] [month repr:short] [hour]:[minute]:[second]"))
    } else {
        time.format(format_description!("[day padding:none] [month repr:short] [year] [hour]:[minute]:[second]"))
    };
    text.unwrap_or_else(|_| at.to_owned())
}

/// A size as the Engine's own notes write it: `512 B`, `12 KB`, `1.4 MB`, `2 GB` (1024-based).
pub fn bytes(n: u64) -> String {
    const UNITS: [&str; 4] = ["KB", "MB", "GB", "TB"];
    if n < 1024 {
        return format!("{n} B");
    }
    let mut value = n as f64 / 1024.0;
    let mut unit = 0;
    while value >= 1024.0 && unit < UNITS.len() - 1 {
        value /= 1024.0;
        unit += 1;
    }
    if value >= 10.0 || value.fract() < 0.05 {
        format!("{value:.0} {}", UNITS[unit])
    } else {
        format!("{value:.1} {}", UNITS[unit])
    }
}

/// A duration in its two largest units: `45s`, `4m 10s`, `3h 12m`, `2d 5h`.
pub fn duration(ms: u64) -> String {
    let s = ms / 1000;
    let (d, h, m, s) = (s / 86_400, s / 3600 % 24, s / 60 % 60, s % 60);
    match (d, h, m) {
        (0, 0, 0) => format!("{s}s"),
        (0, 0, _) => format!("{m}m {s}s"),
        (0, _, _) => format!("{h}h {m}m"),
        _ => format!("{d}d {h}h"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sizes_read_as_engine_writes_them() {
        assert_eq!(bytes(0), "0 B");
        assert_eq!(bytes(1023), "1023 B");
        assert_eq!(bytes(1024), "1 KB");
        assert_eq!(bytes(1536), "1.5 KB");
        assert_eq!(bytes(12 * 1024 + 100), "12 KB");
        assert_eq!(bytes(2 * 1024 * 1024 * 1024), "2 GB");
    }

    #[test]
    fn durations_keep_two_units() {
        assert_eq!(duration(999), "0s");
        assert_eq!(duration(45_000), "45s");
        assert_eq!(duration(250_000), "4m 10s");
        assert_eq!(duration((3 * 3600 + 12 * 60 + 5) * 1000), "3h 12m");
        assert_eq!(duration((2 * 86_400 + 5 * 3600) * 1000), "2d 5h");
    }

    #[test]
    fn an_earlier_day_shows_its_date_and_today_only_its_time() {
        let now = OffsetDateTime::now_utc();
        let today = now.format(&Rfc3339).unwrap();
        let earlier = (now - time::Duration::days(3)).format(&Rfc3339).unwrap();
        assert_eq!(stamp(&today).len(), 8, "{}", stamp(&today));
        assert!(stamp(&earlier).len() > 8, "{}", stamp(&earlier));
        assert_eq!(when(&today, true).len(), 5);
        assert!(when(&today, false).len() > 5);
        assert!(when(&earlier, true).len() > 5);
    }

    #[test]
    fn wrap_breaks_at_spaces_and_cuts_a_word_that_is_too_long() {
        assert_eq!(wrap("one two three", 7), ["one two", "three"]);
        assert_eq!(wrap("abcdefghij k", 4), ["abcd", "efgh", "ij k"]);
        assert_eq!(wrap("", 4), [""]);
        assert_eq!(wrap("fits", 40), ["fits"]);
    }

    #[test]
    fn fit_cuts_with_an_ellipsis() {
        assert_eq!(fit("abcdef", Some(4)), "abc…");
        assert_eq!(fit("abcd", Some(4)), "abcd");
        assert_eq!(fit("abcdef", None), "abcdef");
    }

    #[test]
    fn an_unreadable_time_is_shown_as_sent() {
        assert_eq!(when("yesterday", false), "yesterday");
        assert_eq!(stamp("yesterday"), "yesterday");
    }
}
