//! Ids for events (`ev_…`) and receipts (`rc_…`).

use time::OffsetDateTime;

const CROCKFORD: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/// A ULID: 48 bits of milliseconds, then 80 random bits, in Crockford base 32.
pub(crate) fn ulid(now: OffsetDateTime) -> String {
    let ms = (now.unix_timestamp_nanos() / 1_000_000).clamp(0, (1 << 48) - 1) as u128;
    let mut random = [0u8; 16];
    getrandom::getrandom(&mut random[6..]).expect("the system random source failed");
    let value = (ms << 80) | u128::from_be_bytes(random);
    (0..26)
        .map(|i| CROCKFORD[((value >> (5 * (25 - i))) & 31) as usize] as char)
        .collect()
}
