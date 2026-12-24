//! Which repository on github.com a checkout belongs to, by its own `origin`.

use std::path::Path;

use serde::Serialize;

use crate::run;

/// The repository the Engine recorded when the owner added it to a Ship. Nothing makes one yet: see the crate's own
/// documentation for why, and what has to exist first.
#[derive(Clone, Debug)]
pub struct Recorded(Repository);

#[cfg(any(test, feature = "by-hand"))]
impl Recorded {
    /// `OWNER/NAME`, as the person at the terminal typed it.
    pub fn by_hand(typed: &str) -> Option<Self> {
        Repository::parse(&format!("https://github.com/{typed}")).map(Self)
    }
}

/// A repository on github.com. Only [`Repository::of`] makes one.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Repository {
    owner: String,
    name: String,
}

/// Why a folder has no repository to read. None of these carries the remote's address, which can hold a password.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum NoRepository {
    /// The folder isn't the top of a checkout. A folder inside one gives no access to that checkout's git data.
    NotACheckout,
    NoOrigin,
    /// `origin` isn't a repository on github.com.
    NotOnGitHub,
    /// `origin` is a repository on github.com, and not the one recorded.
    NotTheRecordedOne,
    /// git couldn't be run, or didn't answer.
    Unreadable,
}

impl Repository {
    /// The recorded repository, if it is still the one `checkout` belongs to.
    pub fn of(checkout: &Path, recorded: &Recorded) -> Result<Self, NoRepository> {
        let found = Self::origin_of(checkout)?;
        let same = found.owner.eq_ignore_ascii_case(&recorded.0.owner) && found.name.eq_ignore_ascii_case(&recorded.0.name);
        same.then(|| recorded.0.clone()).ok_or(NoRepository::NotTheRecordedOne)
    }

    fn origin_of(checkout: &Path) -> Result<Self, NoRepository> {
        let checkout = checkout.canonicalize().map_err(|_| NoRepository::NotACheckout)?;
        if !checkout.join(".git").exists() {
            return Err(NoRepository::NotACheckout);
        }
        match run::origin(&checkout) {
            Err(_) => Err(NoRepository::Unreadable),
            Ok(done) => match done.code {
                Some(0) => Self::parse(String::from_utf8_lossy(&done.stdout).trim()).ok_or(NoRepository::NotOnGitHub),
                // git's answer when the key isn't set.
                Some(1) => Err(NoRepository::NoOrigin),
                _ => Err(NoRepository::Unreadable),
            },
        }
    }

    pub(crate) fn parse(address: &str) -> Option<Self> {
        let path = if let Some(rest) = address.strip_prefix("https://").or_else(|| address.strip_prefix("ssh://")) {
            let (authority, path) = rest.split_once('/')?;
            // Only what follows the last @ is the host.
            let host = authority.rsplit('@').next()?;
            host.eq_ignore_ascii_case("github.com").then_some(path)?
        } else {
            address.strip_prefix("git@github.com:")?
        };
        let path = path.strip_suffix('/').unwrap_or(path);
        let (owner, name) = path.strip_suffix(".git").unwrap_or(path).split_once('/')?;
        (is_owner(owner) && is_name(name)).then(|| Self { owner: owner.into(), name: name.into() })
    }

    pub fn owner(&self) -> &str {
        &self.owner
    }

    pub fn name(&self) -> &str {
        &self.name
    }
}

pub(crate) fn is_owner(text: &str) -> bool {
    (1..=39).contains(&text.len()) && !text.starts_with('-') && text.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

pub(crate) fn is_name(text: &str) -> bool {
    (1..=100).contains(&text.len())
        && !matches!(text, "." | "..")
        && text.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
}
