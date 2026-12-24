//! Reads a repository's pull requests, their checks and their deployments through `gh`, signed in as the Mac already is.
//!
//! The owner approved reading those three and nothing else (docs/DECISIONS.md, "Marlotte may read pull requests with the
//! Mac's GitHub sign-in"). The sign-in can do far more, and GitHub would let it, so the limit is kept here:
//!
//! - [`request`] holds every request there is. Each is a fixed GraphQL query, or a GET of a path built there. A
//!   caller chooses which one, a pull request's number, and which page. A pull request's description, discussion and
//!   changed files count as parts of it.
//! - [`run`] checks the finished command against that list again before it starts `gh`. There is no shell.
//! - [`Repository`] comes only from a checkout whose own `origin` is the repository the Engine recorded for the Ship.
//! - Nothing asks `gh` for its token. What `gh` writes to stderr is used to tell failures apart and then dropped.
//!
//! # No operation can use this yet
//!
//! A checkout's `origin` doesn't show that the Ship works on that repository. A crew session can rewrite it, even from
//! a linked worktree, which shares the main checkout's settings, and so point it at another private repository that the
//! sign-in can read. The answer has to be checked against a record that no session can change.
//!
//! The Engine doesn't keep that record yet. It has to be made when the owner adds a repository to a Ship. So
//! [`Recorded`] has no constructor in an ordinary build, and without one nothing outside this crate can start a read.
//! When the Engine keeps the record, give [`Recorded`] a constructor that takes it, and have it reviewed. Don't make one
//! from a checkout, a Page, a pull request or anything a crew session sent. The `by-hand` feature is only for
//! `examples/read.rs`, and `scripts/check-engine-deps` fails if a crate turns it on.

mod answer;
mod reader;
mod repository;
mod request;
mod run;
#[cfg(test)]
mod tests;

pub use answer::{
    Answer, Asked, Check, Checks, Comment, Cursor, Deployment, Deployments, Described, File, FilePage, Files, Lines, List, Outcome, Page, Patch,
    PullRequest, Pulls, Required, Review, Source, Theirs, Thread, Threads, Unreadable, WrittenReview,
};
pub use reader::{Reader, Want};
pub use repository::{NoRepository, Recorded, Repository};
