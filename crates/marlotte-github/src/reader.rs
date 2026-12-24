//! Reads when asked and never by itself, with a gap between two reads of the same thing.

use std::collections::HashMap;
use std::num::NonZeroU32;
use std::path::PathBuf;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use crate::answer::{self, Reply};
use crate::request::Request;
use crate::run::{self, NotRun};
use crate::{
    Answer, Checks, Comment, Cursor, Deployments, Described, FilePage, Files, Outcome, Page, Pulls, Repository, Source, Threads, Unreadable,
    WrittenReview,
};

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

/// Ties each kind of answer to its place in [`Any`], so a kept one comes back as what it was.
trait Keep: Clone {
    fn keep(outcome: Outcome<Self>) -> Any;
    fn kept(any: &Any) -> Option<Outcome<Self>>;
}

macro_rules! any {
    ($($name:ident($kind:ty)),+ $(,)?) => {
        #[derive(Clone)]
        enum Any { $($name(Box<Outcome<$kind>>)),+ }
        $(impl Keep for $kind {
            fn keep(outcome: Outcome<Self>) -> Any {
                Any::$name(Box::new(outcome))
            }
            fn kept(any: &Any) -> Option<Outcome<Self>> {
                match any {
                    Any::$name(outcome) => Some(outcome.as_ref().clone()),
                    _ => None,
                }
            }
        })+
    };
}

any!(
    Pulls(Pulls),
    Checks(Checks),
    Deployments(Deployments),
    Pull(Described),
    Comments(Page<Comment>),
    Reviews(Page<WrittenReview>),
    Threads(Threads),
    Files(Files),
);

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
        self.ask(repository, Request::Pulls, want, reply(Reply::pulls))
    }

    /// One pull request, with its description.
    pub fn pull(&self, repository: &Repository, number: NonZeroU32, want: Want) -> Answer<Described> {
        self.ask(repository, Request::Pull(number.get()), want, reply(Reply::pull))
    }

    /// The checks on one pull request's head commit.
    pub fn checks(&self, repository: &Repository, number: NonZeroU32, want: Want) -> Answer<Checks> {
        self.ask(repository, Request::Checks(number.get()), want, reply(Reply::checks))
    }

    /// One pull request's deployments.
    pub fn deployments(&self, repository: &Repository, number: NonZeroU32, want: Want) -> Answer<Deployments> {
        self.ask(repository, Request::Deployments(number.get()), want, reply(Reply::deployments))
    }

    /// A page of what people said on the pull request as a whole, the oldest first. `after` is the last page's `next`.
    pub fn comments(&self, repository: &Repository, number: NonZeroU32, after: Option<&Cursor>, want: Want) -> Answer<Page<Comment>> {
        self.ask(repository, Request::Comments(number.get(), after.cloned()), want, reply(Reply::comments))
    }

    /// A page of its reviews, the oldest first.
    pub fn reviews(&self, repository: &Repository, number: NonZeroU32, after: Option<&Cursor>, want: Want) -> Answer<Page<WrittenReview>> {
        self.ask(repository, Request::Reviews(number.get(), after.cloned()), want, reply(Reply::reviews))
    }

    /// A page of the review comments, by the lines they are on.
    pub fn threads(&self, repository: &Repository, number: NonZeroU32, after: Option<&Cursor>, want: Want) -> Answer<Threads> {
        self.ask(repository, Request::Threads(number.get(), after.cloned()), want, reply(Reply::threads))
    }

    /// A page of the changed files. When its `head_commit` isn't the first page's, the pages are of different changes.
    pub fn files(&self, repository: &Repository, number: NonZeroU32, page: FilePage, want: Want) -> Answer<Files> {
        self.ask(repository, Request::Files(number.get(), page), want, move |stdout, failed| match failed {
            true => Outcome::CouldNotRead(Unreadable::BadAnswer),
            false => answer::files(stdout, page),
        })
    }

    fn ask<T: Keep>(&self, repository: &Repository, request: Request, want: Want, parse: impl Fn(&[u8], bool) -> Outcome<T>) -> Answer<T> {
        let (name, number) = (request.name(), request.number());
        let answer = |read_at_ms, outcome| Answer {
            source: Source { repository: format!("github.com/{}/{}", repository.owner(), repository.name()), request: name, number },
            read_at_ms,
            outcome,
        };
        // Held while gh runs, so a second caller waits and gets the first one's answer.
        let mut kept = self.kept.lock().unwrap_or_else(PoisonError::into_inner);
        let gap = match want {
            Want::Shown => self.gaps.shown,
            Want::Again => self.gaps.again,
        };
        let args = request.args(repository);
        let key = (repository.clone(), request);
        if let Some((_, ms, any)) = kept.answers.get(&key).filter(|(at, ..)| at.elapsed() < gap) {
            if let Some(outcome) = T::kept(any) {
                return answer(*ms, outcome);
            }
        }
        if let Some((_, ms)) = kept.limited.filter(|(at, _)| at.elapsed() < self.gaps.limited) {
            return answer(ms, Outcome::RateLimited);
        }
        let ms = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as u64);
        let outcome = self.run(&args, parse);
        let now = Instant::now();
        kept.answers.retain(|_, (at, ..)| at.elapsed() < self.gaps.shown);
        if matches!(outcome, Outcome::RateLimited) {
            kept.limited = Some((now, ms));
        } else {
            kept.answers.insert(key, (now, ms, T::keep(outcome.clone())));
        }
        answer(ms, outcome)
    }

    pub(crate) fn run<T>(&self, args: &[String], parse: impl Fn(&[u8], bool) -> Outcome<T>) -> Outcome<T> {
        let Some(gh) = self.gh.clone().or_else(run::installed) else { return Outcome::GhMissing };
        let done = match run::gh(&gh, args, self.patience) {
            Ok(done) => done,
            Err(NotRun::Missing) => return Outcome::GhMissing,
            Err(NotRun::TimedOut) => return Outcome::CouldNotRead(Unreadable::TimedOut),
            Err(NotRun::TooLong) => return Outcome::CouldNotRead(Unreadable::BadAnswer),
            Err(NotRun::Refused | NotRun::Failed) => return Outcome::CouldNotRead(Unreadable::NoAnswer),
        };
        if done.code == Some(0) {
            return parse(&done.stdout, false);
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
        } else if said.contains("(http 404)") {
            Outcome::NotFound
        } else if done.stdout.is_empty() {
            Outcome::CouldNotRead(Unreadable::NoAnswer)
        } else {
            // gh exits 1 for any error in the reply, and still prints the reply.
            parse(&done.stdout, true)
        }
    }
}

/// Reads a GraphQL reply. The flag is whether `gh` said it failed.
fn reply<T>(parse: impl Fn(Reply) -> Outcome<T>) -> impl Fn(&[u8], bool) -> Outcome<T> {
    move |stdout, failed| Reply::new(stdout, failed).map_or_else(|outcome| outcome, &parse)
}
