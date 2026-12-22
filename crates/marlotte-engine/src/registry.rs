//! Crew registration (crew-messaging plan §3.13): the owner token, checking the credential a caller presents, and
//! `crew.roles`, `crew.register`, `crew.claim`, `crew.bind` and `crew.release`, all built only under `--cfg crew_messaging`.
//! `crew.structure` and `crew.set_structure`, in `structure.rs`, are built there too.
//! In the default build the module is empty: nothing outside the crew build hashes a token.
//!
//! The Engine keeps no token, only the hex sha256 of its text. The owner's token is made when schema 5 is applied
//! and written to `<home>/private/owner.token` (0600) after that commit. A binding's token is made by the session that
//! claims, which sends only its hash; the owner's bind makes it the role's credential and ends the one before it in
//! the same commit.

#[cfg(crew_messaging)]
use sha2::{Digest, Sha256};

#[cfg(crew_messaging)]
mod crew;
#[cfg(crew_messaging)]
pub use crew::check_home;
#[cfg(crew_messaging)]
pub(crate) use crew::*;
#[cfg(crew_messaging)]
mod authority;
#[cfg(crew_messaging)]
pub(crate) use authority::*;
#[cfg(crew_messaging)]
mod requests;
#[cfg(crew_messaging)]
pub(crate) use requests::requests;
#[cfg(crew_messaging)]
mod structure;
#[cfg(crew_messaging)]
pub(crate) use structure::*;
#[cfg(crew_messaging)]
mod threads;
#[cfg(crew_messaging)]
pub(crate) use threads::*;
/// What a reader of the event log may see, for the stream (plan §3.14.5).
#[cfg(crew_messaging)]
pub use threads::Audience;

/// The hex sha256 of `bytes`: of a token's text, as sent in its header, or of an idempotency key. Public for the
/// listeners, in the crew build only.
#[cfg(crew_messaging)]
pub fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

