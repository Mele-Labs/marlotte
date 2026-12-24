//! Reads when asked and never by itself, with a gap between two reads of the same thing.

use std::collections::HashMap;
use std::num::NonZeroU32;
use std::path::PathBuf;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use crate::answer::Reply;
use crate::request::Request;
use crate::run::{self, NotRun};
use crate::{Answer, Checks, Deployments, Outcome, Pulls, Repository, Source, Unreadable};

/// Why a read is asked for, which sets how old an answer may be given again.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Want {
    /// A view is open and showing it.
    Shown,
    /// The person asked for it to be read again.
    Again,
}

#[derive(Clone, Copy)]
pub(crate) struct Gaps {
    pub shown: Duration,
    pub again: Duration,
    /// No request at all for this long after GitHub says there were too many.
    pub limited: Duration,
}

const GAPS: Gaps = Gaps { shown: Duration::from_secs(60), again: Duration::from_secs(10), limited: Duration::from_secs(5 * 60) };
const PATIENCE: Duration = Duration::from_secs(30);

/// Keeps the last answers in memory only. Make one and share it: it runs one `gh` at a time, so two views asking for
/// the same thing cost one read.
pub struct Reader {
    pub(crate) gh: Option<PathBuf>,
    pub(crate) gaps: Gaps,
    pub(crate) patience: Duration,
    kept: Mutex<Kept>,
}

#[derive(Default)]
struct Kept {
    answers: HashMap<(Repository, Request), (Instant, u64, Any)>,
    limited: Option<(Instant, u64)>,
}

#[derive(Clone)]
enum Any {
    Pulls(Outcome<Pulls>),
    Checks(Outcome<Checks>),
    Deployments(Outcome<Deployments>),
}

impl Default for Reader {
    fn default() -> Self {
        Self::new()
    }
}

impl Reader {
    pub fn new() -> Self {
        Self { gh: None, gaps: GAPS, patience: PATIENCE, kept: Mutex::default() }
    }

    /// Open pull requests and recently merged ones.
    pub fn pulls(&self, repository: &Repository, want: Want) -> Answer<Pulls> {
        self.ask(repository, Request::Pulls, want, Reply::pulls, Any::Pulls, |any| match any {
            Any::Pulls(outcome) => Some(outcome),
            _ => None,
        })
    }

    /// The checks on one pull request's head commit.
    pub fn checks(&self, repository: &Repository, number: NonZeroU32, want: Want) -> Answer<Checks> {
        self.ask(repository, Request::Checks(number.get()), want, Reply::checks, Any::Checks, |any| match any {
            Any::Checks(outcome) => Some(outcome),
            _ => None,
        })
    }

    /// One pull request's deployments.
    pub fn deployments(&self, repository: &Repository, number: NonZeroU32, want: Want) -> Answer<Deployments> {
        self.ask(repository, Request::Deployments(number.get()), want, Reply::deployments, Any::Deployments, |any| match any {
            Any::Deployments(outcome) => Some(outcome),
            _ => None,
        })
    }

    fn ask<T: Clone>(
        &self,
        repository: &Repository,
        request: Request,
        want: Want,
        parse: impl Fn(Reply) -> Outcome<T>,
        keep: impl Fn(Outcome<T>) -> Any,
        kept_as: impl Fn(Any) -> Option<Outcome<T>>,
    ) -> Answer<T> {
        let answer = |read_at_ms, outcome| Answer {
            source: Source {
                repository: format!("github.com/{}/{}", repository.owner(), repository.name()),
                request: request.name(),
                number: match request {
                    Request::Pulls => None,
                    Request::Checks(number) | Request::Deployments(number) => Some(number),
                },
            },
            read_at_ms,
            outcome,
        };
        // Held while gh runs, so a second caller waits and gets the first one's answer.
        let mut kept = self.kept.lock().unwrap_or_else(PoisonError::into_inner);
        let gap = match want {
            Want::Shown => self.gaps.shown,
            Want::Again => self.gaps.again,
        };
        let key = (repository.clone(), request);
        if let Some((_, ms, any)) = kept.answers.get(&key).filter(|(at, ..)| at.elapsed() < gap) {
            if let Some(outcome) = kept_as(any.clone()) {
                return answer(*ms, outcome);
            }
        }
        if let Some((_, ms)) = kept.limited.filter(|(at, _)| at.elapsed() < self.gaps.limited) {
            return answer(ms, Outcome::RateLimited);
        }
        let ms = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as u64);
        let outcome = self.run(&request.args(repository), parse);
        let now = Instant::now();
        kept.answers.retain(|_, (at, ..)| at.elapsed() < self.gaps.shown);
        if matches!(outcome, Outcome::RateLimited) {
            kept.limited = Some((now, ms));
        } else {
            kept.answers.insert(key, (now, ms, keep(outcome.clone())));
        }
        answer(ms, outcome)
    }

    pub(crate) fn run<T>(&self, args: &[String], parse: impl Fn(Reply) -> Outcome<T>) -> Outcome<T> {
        let Some(gh) = self.gh.clone().or_else(run::installed) else { return Outcome::GhMissing };
        let done = match run::gh(&gh, args, self.patience) {
            Ok(done) => done,
            Err(NotRun::Missing) => return Outcome::GhMissing,
            Err(NotRun::TimedOut) => return Outcome::CouldNotRead(Unreadable::TimedOut),
            Err(NotRun::TooLong) => return Outcome::CouldNotRead(Unreadable::BadAnswer),
            Err(NotRun::Refused | NotRun::Failed) => return Outcome::CouldNotRead(Unreadable::NoAnswer),
        };
        if done.code == Some(0) {
            return Reply::new(&done.stdout, false).map_or_else(|outcome| outcome, parse);
        }
        // gh's own code for "sign in first".
        if done.code == Some(4) {
            return Outcome::SignedOut;
        }
        let said = String::from_utf8_lossy(&done.stderr).to_ascii_lowercase();
        if said.contains("(http 401)") {
            Outcome::SignedOut
        } else if said.contains("(http 429)") || said.contains("rate limit") && said.contains("(http 403)") {
            Outcome::RateLimited
        } else if said.contains("(http 403)") {
            Outcome::NotAllowed
        } else if done.stdout.is_empty() {
            Outcome::CouldNotRead(Unreadable::NoAnswer)
        } else {
            // gh exits 1 for any error in the reply, and still prints the reply.
            Reply::new(&done.stdout, true).map_or_else(|outcome| outcome, parse)
        }
    }
}
