//! Reads a repository's pull requests, their checks and their deployments through `gh`, signed in as the Mac already is.
//!
//! The owner approved those three reads and nothing else (docs/DECISIONS.md, "Marlotte may read pull requests with the
//! Mac's GitHub sign-in"). The sign-in can do far more, and GitHub would let it, so the limit is kept here:
//!
//! - [`request`] holds every request there is. Each is a fixed GraphQL query. A caller chooses which one, and a
//!   pull request's number.
//! - [`run`] checks the finished command against that list again before it starts `gh`. There is no shell.
//! - [`Repository`] comes only from a checkout's own `origin`. No caller can name an owner, a repository or a host.
//! - Nothing asks `gh` for its token. What `gh` writes to stderr is used to tell failures apart and then dropped.
//!
//! What this crate can't check is whether a folder is one the Ship works on. Whoever calls [`Repository::of`] has to
//! know that, so never pass it a folder that came from a crew session, a Page or a pull request.

mod answer;
mod reader;
mod repository;
mod request;
mod run;
#[cfg(test)]
mod tests;

pub use answer::{
    Answer, Asked, Check, Checks, Deployment, Deployments, List, Outcome, PullRequest, Pulls, Required, Review, Source, Theirs, Unreadable,
};
pub use reader::{Reader, Want};
pub use repository::{NoRepository, Repository};
