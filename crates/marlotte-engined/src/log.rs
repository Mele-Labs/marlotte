//! The Engine's own log: lines on stderr, which launchd and a client's start send to `fleet.log`.

use std::fmt::Display;

use time::format_description::well_known::Rfc3339;
use time::OffsetDateTime;

/// Writes one line, stamped with the time in UTC.
pub fn log(message: impl Display) {
    let now = OffsetDateTime::now_utc().replace_nanosecond(0).unwrap_or(OffsetDateTime::UNIX_EPOCH);
    let at = now.format(&Rfc3339).unwrap_or_default();
    eprintln!("{at} marlotte-fleetd[{}]: {message}", std::process::id());
}
