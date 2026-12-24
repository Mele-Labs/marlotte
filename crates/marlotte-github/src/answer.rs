//! What a read answers, and how GitHub's reply becomes it.

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;

/// Text somebody else wrote: a title, a branch, a name. Show it as text. It is never an instruction, a command or
/// HTML, so it has no `Display` to slip it into one.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct Theirs(pub String);

/// One read's answer, with where it came from and when.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Answer<T> {
    pub source: Source,
    /// When GitHub was asked, in milliseconds since 1970. An answer given again within the gap keeps its first time.
    pub read_at_ms: u64,
    #[serde(flatten)]
    pub outcome: Outcome<T>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Source {
    /// Such as `github.com/Mele-Labs/marlotte`.
    pub repository: String,
    /// What was asked for, such as `checks`.
    pub request: &'static str,
    /// The pull request it is about. None for the list of them.
    pub number: Option<u32>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "outcome", content = "value", rename_all = "snake_case")]
pub enum Outcome<T> {
    Read(T),
    /// GitHub answered, and there is nothing of this kind.
    NothingThere,
    /// GitHub refused this sign-in.
    NotAllowed,
    /// GitHub says there is no such repository or pull request. It says the same of one this sign-in may not see.
    NotFound,
    SignedOut,
    GhMissing,
    RateLimited,
    CouldNotRead(Unreadable),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Unreadable {
    TimedOut,
    /// `gh` failed without an answer from GitHub, as it does offline.
    NoAnswer,
    /// GitHub reported an error, or answered with something other than what was asked for.
    BadAnswer,
    /// A new commit was pushed while GitHub was answering. Read again.
    HeadMoved,
}

/// The first items of a list. `more` says GitHub has others that were not read.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "Connection<T>", bound(deserialize = "T: Deserialize<'de>"))]
pub struct List<T> {
    pub items: Vec<T>,
    pub more: bool,
}

/// One page of a list. `next` is there when GitHub has more, and reads it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "Paged<T>", bound(deserialize = "T: Deserialize<'de>"))]
pub struct Page<T> {
    pub items: Vec<T>,
    pub next: Option<Cursor>,
}

/// GitHub's own mark for where a page ended. Only an answer holds one.
#[derive(Clone, Debug, PartialEq, Eq, Hash, Serialize)]
#[serde(transparent)]
pub struct Cursor(String);

impl Cursor {
    pub(crate) fn text(&self) -> &str {
        &self.0
    }

    pub(crate) fn is_one(text: &str) -> bool {
        (1..=512).contains(&text.len()) && text.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'=' | b'-' | b'_'))
    }
}

/// Which page of changed files. GitHub lists 3,000 files at most, on 30 pages.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize)]
#[serde(transparent)]
pub struct FilePage(u8);

impl FilePage {
    pub const FIRST: Self = Self(1);
    pub(crate) const HOLDS: usize = 100;

    pub fn new(number: u8) -> Option<Self> {
        (1..=30).contains(&number).then_some(Self(number))
    }

    pub fn number(self) -> u8 {
        self.0
    }
}

/// One pull request with its author's description.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Described {
    #[serde(flatten)]
    pub pull: PullRequest,
    /// Markdown as its author wrote it, which can hold HTML. Empty when they wrote none.
    #[serde(rename(deserialize = "body"))]
    pub description: Theirs,
    #[serde(rename(deserialize = "changedFiles"))]
    pub changed_files: u32,
    pub additions: u32,
    pub deletions: u32,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all(deserialize = "camelCase"))]
pub struct Comment {
    #[serde(deserialize_with = "login")]
    pub author: Option<Theirs>,
    /// Markdown as they wrote it, which can hold HTML.
    pub body: Theirs,
    pub created_at: String,
    /// Somebody hid it on GitHub, as spam or as outdated.
    #[serde(rename(deserialize = "isMinimized"))]
    pub hidden: bool,
    /// Only a review comment has one. `PENDING` is one the owner of the sign-in hasn't sent, and nobody else sees.
    pub state: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct WrittenReview {
    #[serde(flatten)]
    pub review: Review,
    /// Markdown as they wrote it. Empty when they only commented on lines, or only approved.
    pub body: Theirs,
    #[serde(rename(deserialize = "isMinimized"))]
    pub hidden: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Threads {
    /// The commit `lines` count in.
    pub head_commit: String,
    pub threads: Page<Thread>,
}

/// Review comments on the same lines, in the order they were written.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "ReviewThread")]
pub struct Thread {
    pub path: Theirs,
    /// `RIGHT` for the new text and `LEFT` for the old.
    pub side: String,
    /// Where the lines are now. None when they have changed since, or the comment is on the whole file.
    pub lines: Option<Lines>,
    /// Where they were in `original_commit`, when the comment was written.
    pub original_lines: Option<Lines>,
    pub original_commit: Option<String>,
    /// The piece of the patch the first comment was written on.
    pub hunk: Option<Theirs>,
    pub resolved: bool,
    pub outdated: bool,
    pub comments: List<Comment>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct Lines {
    pub from: u32,
    pub to: u32,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Files {
    /// The commit these are the changes up to. None when GitHub didn't say.
    pub head_commit: Option<String>,
    pub files: Vec<File>,
    pub next: Option<FilePage>,
    /// The change has more files than GitHub will list anywhere but its own page.
    pub more_unlisted: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct File {
    pub path: Theirs,
    /// What it was called before, when it was renamed.
    pub previous_path: Option<Theirs>,
    /// GitHub's word, such as `added`, `modified`, `removed` or `renamed`.
    pub status: String,
    pub additions: u32,
    pub deletions: u32,
    pub patch: Patch,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "patch", content = "text", rename_all = "snake_case")]
pub enum Patch {
    Whole(Theirs),
    /// GitHub sent fewer changed lines than it counts.
    Cut(Theirs),
    /// GitHub sent none, as for a picture, a very large change, or a file that was only renamed.
    None,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Pulls {
    pub open: List<PullRequest>,
    /// Merged ones, the last updated first.
    pub merged: List<PullRequest>,
}

/// The words in `state`, `mergeable`, `merge_state` and `review_decision` are GitHub's own, such as `CONFLICTING`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all(deserialize = "camelCase"))]
pub struct PullRequest {
    pub number: u32,
    pub title: Theirs,
    pub state: String,
    #[serde(rename(deserialize = "isDraft"))]
    pub draft: bool,
    /// None when the account is gone.
    #[serde(deserialize_with = "login")]
    pub author: Option<Theirs>,
    #[serde(rename(deserialize = "headRefName"))]
    pub branch: Theirs,
    /// The branch is in another repository, so its name says nothing about this one's branches.
    #[serde(rename(deserialize = "isCrossRepository"))]
    pub from_fork: bool,
    #[serde(rename(deserialize = "baseRefName"))]
    pub base: Theirs,
    #[serde(rename(deserialize = "headRefOid"))]
    pub head_commit: String,
    /// `UNKNOWN` while GitHub is still working it out.
    pub mergeable: String,
    #[serde(rename(deserialize = "mergeStateStatus"))]
    pub merge_state: String,
    pub review_decision: Option<String>,
    pub updated_at: String,
    pub merged_at: Option<String>,
    #[serde(deserialize_with = "oid")]
    pub merge_commit: Option<String>,
    /// Each reviewer's latest review. None when GitHub didn't say.
    #[serde(rename(deserialize = "latestReviews"))]
    pub reviews: Option<List<Review>>,
    /// Who was asked and hasn't reviewed yet. None when GitHub didn't say.
    #[serde(rename(deserialize = "reviewRequests"))]
    pub asked: Option<List<Asked>>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all(deserialize = "camelCase"))]
pub struct Review {
    #[serde(deserialize_with = "login")]
    pub author: Option<Theirs>,
    pub state: String,
    pub submitted_at: Option<String>,
    /// The commit that was reviewed, which can be older than the head.
    #[serde(deserialize_with = "oid")]
    pub commit: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "ReviewRequest", tag = "kind", rename_all = "snake_case")]
pub enum Asked {
    Reviewer { login: Theirs },
    /// Its name needs a permission this sign-in may not have, so it isn't read.
    Team,
    Unknown,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Checks {
    pub head_commit: String,
    pub checks: List<Check>,
    /// Which checks the base branch requires, including any that haven't started.
    pub required: Required,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "Context")]
pub struct Check {
    pub name: Theirs,
    /// GitHub's word: the conclusion once there is one, and until then the status, such as `IN_PROGRESS`.
    pub state: String,
    pub required: bool,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "known", rename_all = "snake_case")]
pub enum Required {
    /// All of them. An empty list means the branch requires none.
    Yes { names: Vec<Theirs> },
    /// GitHub didn't let this sign-in see all the branch's rules. These are the ones it did show.
    No { seen: Vec<Theirs> },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Deployments {
    pub head_commit: String,
    pub deployments: List<Deployment>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Deployment {
    /// The commit deployed: the head, the merge, or GitHub's trial merge of the two branches.
    pub commit: String,
    pub environment: Option<Theirs>,
    pub state: Option<String>,
    pub created_at: String,
}

// ---- GitHub's reply ----

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Connection<T> {
    page_info: PageInfo,
    nodes: Vec<T>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PageInfo {
    has_next_page: bool,
}

impl<T> From<Connection<T>> for List<T> {
    fn from(from: Connection<T>) -> Self {
        Self { items: from.nodes, more: from.page_info.has_next_page }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Paged<T> {
    page_info: PageEnd,
    nodes: Vec<T>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PageEnd {
    has_next_page: bool,
    end_cursor: Option<String>,
}

impl<T> TryFrom<Paged<T>> for Page<T> {
    type Error = &'static str;

    fn try_from(from: Paged<T>) -> Result<Self, Self::Error> {
        let next = match (from.page_info.has_next_page, from.page_info.end_cursor) {
            (false, _) => None,
            (true, Some(cursor)) if Cursor::is_one(&cursor) => Some(Cursor(cursor)),
            // Leaving it out would say the list ends here.
            (true, _) => return Err("there is a next page and no way to ask for it"),
        };
        Ok(Self { items: from.nodes, next })
    }
}

fn login<'de, D: Deserializer<'de>>(from: D) -> Result<Option<Theirs>, D::Error> {
    #[derive(Deserialize)]
    struct Actor {
        login: Theirs,
    }
    Ok(Option::<Actor>::deserialize(from)?.map(|actor| actor.login))
}

fn oid<'de, D: Deserializer<'de>>(from: D) -> Result<Option<String>, D::Error> {
    #[derive(Deserialize)]
    struct Commit {
        oid: String,
    }
    Ok(Option::<Commit>::deserialize(from)?.map(|commit| commit.oid))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReviewRequest {
    requested_reviewer: Option<Reviewer>,
}

#[derive(Deserialize)]
struct Reviewer {
    __typename: String,
    login: Option<Theirs>,
}

impl From<ReviewRequest> for Asked {
    fn from(from: ReviewRequest) -> Self {
        match from.requested_reviewer {
            Some(Reviewer { login: Some(login), .. }) => Self::Reviewer { login },
            Some(Reviewer { __typename, .. }) if __typename.ends_with("Team") => Self::Team,
            _ => Self::Unknown,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReviewThread {
    path: Theirs,
    diff_side: String,
    start_line: Option<u32>,
    line: Option<u32>,
    original_start_line: Option<u32>,
    original_line: Option<u32>,
    is_resolved: bool,
    is_outdated: bool,
    first: First,
    comments: List<Comment>,
}

#[derive(Deserialize)]
struct First {
    nodes: Vec<Written>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Written {
    diff_hunk: Theirs,
    #[serde(deserialize_with = "oid")]
    original_commit: Option<String>,
}

impl From<ReviewThread> for Thread {
    fn from(from: ReviewThread) -> Self {
        let lines = |start: Option<u32>, end: Option<u32>| end.map(|to| Lines { from: start.unwrap_or(to), to });
        let (hunk, original_commit) = from.first.nodes.into_iter().next().map_or((None, None), |first| (Some(first.diff_hunk), first.original_commit));
        Self {
            path: from.path,
            side: from.diff_side,
            lines: lines(from.start_line, from.line),
            original_lines: lines(from.original_start_line, from.original_line),
            original_commit,
            hunk,
            resolved: from.is_resolved,
            outdated: from.is_outdated,
            comments: from.comments,
        }
    }
}

#[derive(Deserialize)]
struct ChangedFile {
    filename: Theirs,
    previous_filename: Option<Theirs>,
    status: String,
    additions: u32,
    deletions: u32,
    patch: Option<Theirs>,
    contents_url: Option<String>,
}

impl ChangedFile {
    /// GitHub names the commit only in the address of the file at it.
    fn commit(&self) -> Option<String> {
        let (_, commit) = self.contents_url.as_deref()?.rsplit_once("?ref=")?;
        (commit.len() == 40 && commit.bytes().all(|b| b.is_ascii_hexdigit())).then(|| commit.into())
    }
}

impl From<ChangedFile> for File {
    fn from(from: ChangedFile) -> Self {
        let patch = match from.patch {
            None => Patch::None,
            Some(patch) => {
                let changed = |sign: char| patch.0.split('\n').filter(|line| line.starts_with(sign)).count();
                if changed('+') < from.additions as usize || changed('-') < from.deletions as usize { Patch::Cut(patch) } else { Patch::Whole(patch) }
            }
        };
        Self { path: from.filename, previous_path: from.previous_filename, status: from.status, additions: from.additions, deletions: from.deletions, patch }
    }
}

/// The reply to `--include`: the headers, a blank line, then the files. Nothing but the `link` header is looked at.
pub(crate) fn files(stdout: &[u8], page: FilePage) -> Outcome<Files> {
    let bad = Outcome::CouldNotRead(Unreadable::BadAnswer);
    let Some(end) = stdout.windows(4).position(|bytes| bytes == b"\r\n\r\n") else { return bad };
    let headers = String::from_utf8_lossy(&stdout[..end]);
    let another = headers.lines().filter_map(|line| line.split_once(':')).any(|(name, value)| name.eq_ignore_ascii_case("link") && value.contains("rel=\"next\""));
    let Ok(found) = serde_json::from_slice::<Vec<ChangedFile>>(&stdout[end + 4..]) else { return bad };
    let next = another.then(|| FilePage::new(page.0 + 1)).flatten();
    let more_unlisted = next.is_none() && (another || page.0 == 30 && found.len() == FilePage::HOLDS);
    if found.is_empty() && !another {
        return Outcome::NothingThere;
    }
    let mut commits = found.iter().filter_map(ChangedFile::commit);
    let head_commit = commits.next();
    if commits.any(|commit| Some(commit) != head_commit) {
        return Outcome::CouldNotRead(Unreadable::HeadMoved);
    }
    Outcome::Read(Files { head_commit, files: found.into_iter().map(File::from).collect(), next, more_unlisted })
}

#[derive(Deserialize)]
#[serde(tag = "__typename")]
enum Context {
    #[serde(rename_all = "camelCase")]
    CheckRun { name: Theirs, status: String, conclusion: Option<String>, is_required: bool, started_at: Option<String>, completed_at: Option<String> },
    #[serde(rename_all = "camelCase")]
    StatusContext { context: Theirs, state: String, is_required: bool, created_at: String },
}

impl From<Context> for Check {
    fn from(from: Context) -> Self {
        match from {
            Context::CheckRun { name, status, conclusion, is_required, started_at, completed_at } => {
                Self { name, state: conclusion.unwrap_or(status), required: is_required, started_at, finished_at: completed_at }
            }
            Context::StatusContext { context, state, is_required, created_at } => {
                Self { name: context, state, required: is_required, started_at: Some(created_at), finished_at: None }
            }
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ChecksPull {
    head_ref_oid: String,
    base_ref: Option<BaseRef>,
    commits: Commits<CheckedCommit>,
}

#[derive(Deserialize)]
struct Commits<T> {
    nodes: Vec<CommitNode<T>>,
}

#[derive(Deserialize)]
struct CommitNode<T> {
    commit: T,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CheckedCommit {
    oid: String,
    status_check_rollup: Option<Rollup>,
}

#[derive(Deserialize)]
struct Rollup {
    contexts: List<Check>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BaseRef {
    branch_protection_rule: Option<Protection>,
    rules: Option<List<Rule>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Protection {
    requires_status_checks: bool,
    required_status_check_contexts: Option<Vec<Theirs>>,
}

#[derive(Deserialize)]
struct Rule {
    r#type: String,
    parameters: Option<Parameters>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Parameters {
    required_status_checks: Option<Vec<Configured>>,
}

#[derive(Deserialize)]
struct Configured {
    context: Theirs,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeploymentsPull {
    head_ref_oid: String,
    commits: Commits<DeployedCommit>,
    merge_commit: Option<DeployedCommit>,
    potential_merge_commit: Option<DeployedCommit>,
}

#[derive(Deserialize)]
struct DeployedCommit {
    oid: String,
    deployments: List<Deployed>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Deployed {
    environment: Option<Theirs>,
    state: Option<String>,
    created_at: String,
}

/// GitHub's reply with its errors sorted out: the repository it holds, and whether the base branch's rules had one.
pub(crate) struct Reply {
    repository: Value,
    rules_hidden: bool,
}

impl Reply {
    /// An error about the base branch's rules leaves the checks readable. Any other fails the whole read, so a part
    /// GitHub withheld never looks like a part that is empty. `failed` is whether `gh` said it failed: then a reply
    /// that names no error is not an answer either.
    pub(crate) fn new<T>(stdout: &[u8], failed: bool) -> Result<Self, Outcome<T>> {
        let mut body: Value = serde_json::from_slice(stdout).map_err(|_| Outcome::CouldNotRead(Unreadable::BadAnswer))?;
        let errors = match body.get("errors") {
            None => vec![],
            Some(Value::Array(errors)) => errors.clone(),
            Some(_) => return Err(Outcome::CouldNotRead(Unreadable::BadAnswer)),
        };
        if failed && errors.is_empty() {
            return Err(Outcome::CouldNotRead(Unreadable::BadAnswer));
        }
        // Wherever it happened, the base branch's rules included.
        if errors.iter().any(|error| error["type"] == "RATE_LIMITED" || error["type"] == "RATE_LIMIT") {
            return Err(Outcome::RateLimited);
        }
        let about_rules = |error: &Value| error["path"].as_array().is_some_and(|path| path.iter().any(|part| part == "baseRef"));
        let (rules, others): (Vec<_>, Vec<_>) = errors.into_iter().partition(about_rules);
        if !others.is_empty() {
            let any = |types: &[&str]| others.iter().any(|error| types.iter().any(|kind| error["type"] == *kind));
            return Err(if any(&["FORBIDDEN", "INSUFFICIENT_SCOPES"]) {
                Outcome::NotAllowed
            } else if any(&["NOT_FOUND"]) {
                Outcome::NotFound
            } else {
                Outcome::CouldNotRead(Unreadable::BadAnswer)
            });
        }
        // Indexing to take a value panics when the reply is not an object.
        let repository = body.pointer_mut("/data/repository").map(Value::take).unwrap_or_default();
        if repository.is_null() {
            return Err(Outcome::CouldNotRead(Unreadable::BadAnswer));
        }
        Ok(Self { repository, rules_hidden: !rules.is_empty() })
    }

    fn pull_request(&mut self) -> Value {
        self.repository.get_mut("pullRequest").map(Value::take).unwrap_or_default()
    }

    pub(crate) fn pulls(self) -> Outcome<Pulls> {
        match serde_json::from_value::<Pulls>(self.repository) {
            Err(_) => Outcome::CouldNotRead(Unreadable::BadAnswer),
            Ok(pulls) if [&pulls.open, &pulls.merged].iter().all(|list| list.items.is_empty() && !list.more) => Outcome::NothingThere,
            Ok(pulls) => Outcome::Read(pulls),
        }
    }

    pub(crate) fn pull(mut self) -> Outcome<Described> {
        serde_json::from_value(self.pull_request()).map_or(Outcome::CouldNotRead(Unreadable::BadAnswer), Outcome::Read)
    }

    pub(crate) fn comments(self) -> Outcome<Page<Comment>> {
        self.page("comments").map_or_else(Outcome::CouldNotRead, listed)
    }

    pub(crate) fn reviews(self) -> Outcome<Page<WrittenReview>> {
        self.page("reviews").map_or_else(Outcome::CouldNotRead, listed)
    }

    pub(crate) fn threads(mut self) -> Outcome<Threads> {
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Pull {
            head_ref_oid: String,
            review_threads: Page<Thread>,
        }
        match serde_json::from_value::<Pull>(self.pull_request()) {
            Err(_) => Outcome::CouldNotRead(Unreadable::BadAnswer),
            Ok(pull) if pull.review_threads.items.is_empty() && pull.review_threads.next.is_none() => Outcome::NothingThere,
            Ok(pull) => Outcome::Read(Threads { head_commit: pull.head_ref_oid, threads: pull.review_threads }),
        }
    }

    fn page<T: serde::de::DeserializeOwned>(mut self, name: &str) -> Result<Page<T>, Unreadable> {
        let page = self.pull_request().get_mut(name).map(Value::take).unwrap_or_default();
        serde_json::from_value(page).map_err(|_| Unreadable::BadAnswer)
    }

    pub(crate) fn checks(mut self) -> Outcome<Checks> {
        let administers = self.repository["viewerPermission"] == "ADMIN";
        let Ok(pull) = serde_json::from_value::<ChecksPull>(self.pull_request()) else {
            return Outcome::CouldNotRead(Unreadable::BadAnswer);
        };
        let commit = match at_head(pull.commits, |commit| commit.oid == pull.head_ref_oid) {
            Ok(commit) => commit,
            Err(why) => return Outcome::CouldNotRead(why),
        };
        let required = required(pull.base_ref, administers, self.rules_hidden);
        let checks = commit.status_check_rollup.map_or(List { items: vec![], more: false }, |rollup| rollup.contexts);
        let none_required = matches!(&required, Required::Yes { names } if names.is_empty());
        if checks.items.is_empty() && !checks.more && none_required {
            return Outcome::NothingThere;
        }
        Outcome::Read(Checks { head_commit: pull.head_ref_oid, checks, required })
    }

    pub(crate) fn deployments(mut self) -> Outcome<Deployments> {
        let Ok(pull) = serde_json::from_value::<DeploymentsPull>(self.pull_request()) else {
            return Outcome::CouldNotRead(Unreadable::BadAnswer);
        };
        let head = match at_head(pull.commits, |commit| commit.oid == pull.head_ref_oid) {
            Ok(commit) => commit,
            Err(why) => return Outcome::CouldNotRead(why),
        };
        let mut found = List { items: vec![], more: false };
        let mut seen = vec![];
        for commit in [Some(head), pull.merge_commit, pull.potential_merge_commit].into_iter().flatten() {
            // A fast-forward merges as the head itself.
            if seen.contains(&commit.oid) {
                continue;
            }
            found.more |= commit.deployments.more;
            found.items.extend(commit.deployments.items.into_iter().map(|deployed| Deployment {
                commit: commit.oid.clone(),
                environment: deployed.environment,
                state: deployed.state,
                created_at: deployed.created_at,
            }));
            seen.push(commit.oid);
        }
        if found.items.is_empty() && !found.more {
            return Outcome::NothingThere;
        }
        Outcome::Read(Deployments { head_commit: pull.head_ref_oid, deployments: found })
    }
}

fn listed<T>(page: Page<T>) -> Outcome<Page<T>> {
    if page.items.is_empty() && page.next.is_none() { Outcome::NothingThere } else { Outcome::Read(page) }
}

fn at_head<T>(commits: Commits<T>, is_head: impl Fn(&T) -> bool) -> Result<T, Unreadable> {
    let last = commits.nodes.into_iter().next_back().ok_or(Unreadable::BadAnswer)?.commit;
    if is_head(&last) { Ok(last) } else { Err(Unreadable::HeadMoved) }
}

/// GitHub shows a branch's protection only to some, and answers null both when it is hidden and when there is none. So
/// null means none only for an administrator.
fn required(base: Option<BaseRef>, administers: bool, hidden: bool) -> Required {
    let mut names: Vec<Theirs> = vec![];
    let mut all = !hidden && base.is_some();
    if let Some(base) = base {
        match base.branch_protection_rule {
            None => all &= administers,
            Some(Protection { requires_status_checks: false, .. }) => {}
            Some(Protection { required_status_check_contexts: Some(contexts), .. }) => names.extend(contexts),
            Some(_) => all = false,
        }
        match base.rules {
            None => all = false,
            Some(rules) => {
                all &= !rules.more;
                for rule in rules.items {
                    match (rule.r#type.as_str(), rule.parameters.and_then(|parameters| parameters.required_status_checks)) {
                        ("REQUIRED_STATUS_CHECKS", Some(checks)) => names.extend(checks.into_iter().map(|check| check.context)),
                        // A required workflow's checks have names this rule doesn't give.
                        ("REQUIRED_STATUS_CHECKS" | "WORKFLOWS", _) => all = false,
                        _ => {}
                    }
                }
            }
        }
    }
    names.sort_by(|a, b| a.0.cmp(&b.0));
    names.dedup();
    if all { Required::Yes { names } } else { Required::No { seen: names } }
}
