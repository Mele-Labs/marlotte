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
    /// `pull requests`, `checks` or `deployments`.
    pub request: &'static str,
    /// The pull request it is about, for its checks and deployments.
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
