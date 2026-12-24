//! Every request Marlotte makes to GitHub. Adding one needs the owner's approval.

use crate::answer::{Cursor, FilePage};
use crate::Repository;

/// Open pull requests, and the ones merged most recently.
///
/// A team that was asked to review is not named: reading its name needs a scope the sign-in may lack, and GitHub then
/// refuses the whole request.
pub(crate) const PULLS: &str = "query($owner:String!,$name:String!){repository(owner:$owner,name:$name){\
open:pullRequests(states:OPEN,first:50,orderBy:{field:UPDATED_AT,direction:DESC}){pageInfo{hasNextPage} nodes{...pull}} \
merged:pullRequests(states:MERGED,first:20,orderBy:{field:UPDATED_AT,direction:DESC}){pageInfo{hasNextPage} nodes{...pull}}}} \
fragment pull on PullRequest{number title state isDraft author{login} headRefName headRefOid isCrossRepository baseRefName \
mergeable mergeStateStatus reviewDecision updatedAt mergedAt mergeCommit{oid} \
latestReviews(first:50){pageInfo{hasNextPage} nodes{author{login} state submittedAt commit{oid}}} \
reviewRequests(first:50){pageInfo{hasNextPage} nodes{requestedReviewer{__typename ... on User{login} ... on Bot{login} ... on Mannequin{login}}}}}";

/// One pull request's checks on its head commit, and which checks its base branch requires.
pub(crate) const CHECKS: &str = "query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){viewerPermission \
pullRequest(number:$number){headRefOid \
baseRef{branchProtectionRule{requiresStatusChecks requiredStatusCheckContexts} \
rules(first:100){pageInfo{hasNextPage} nodes{type parameters{__typename ... on RequiredStatusChecksParameters{requiredStatusChecks{context}}}}}} \
commits(last:1){nodes{commit{oid statusCheckRollup{contexts(first:100){pageInfo{hasNextPage} nodes{__typename \
... on CheckRun{name status conclusion isRequired(pullRequestNumber:$number) startedAt completedAt} \
... on StatusContext{context state isRequired(pullRequestNumber:$number) createdAt}}}}}}}}}}";

/// One pull request's deployments: of its head commit, of the commit it merged as, and of GitHub's trial merge, which
/// is the commit a workflow run for a pull request deploys.
pub(crate) const DEPLOYMENTS: &str = "query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){\
pullRequest(number:$number){headRefOid commits(last:1){nodes{commit{...deployed}}} mergeCommit{...deployed} potentialMergeCommit{...deployed}}}} \
fragment deployed on Commit{oid deployments(first:20,orderBy:{field:CREATED_AT,direction:DESC}){pageInfo{hasNextPage} nodes{environment state createdAt}}}";

/// One pull request, with its description.
pub(crate) const PULL: &str = "query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){\
pullRequest(number:$number){...pull body changedFiles additions deletions}}} \
fragment pull on PullRequest{number title state isDraft author{login} headRefName headRefOid isCrossRepository baseRefName \
mergeable mergeStateStatus reviewDecision updatedAt mergedAt mergeCommit{oid} \
latestReviews(first:50){pageInfo{hasNextPage} nodes{author{login} state submittedAt commit{oid}}} \
reviewRequests(first:50){pageInfo{hasNextPage} nodes{requestedReviewer{__typename ... on User{login} ... on Bot{login} ... on Mannequin{login}}}}}";

/// What people said on the pull request as a whole.
pub(crate) const COMMENTS: &str = "query($owner:String!,$name:String!,$number:Int!,$after:String){repository(owner:$owner,name:$name){\
pullRequest(number:$number){comments(first:50,after:$after){pageInfo{hasNextPage endCursor} nodes{author{login} body createdAt isMinimized}}}}}";

/// Its reviews, each with what the reviewer wrote on top.
pub(crate) const REVIEWS: &str = "query($owner:String!,$name:String!,$number:Int!,$after:String){repository(owner:$owner,name:$name){\
pullRequest(number:$number){reviews(first:50,after:$after){pageInfo{hasNextPage endCursor} \
nodes{author{login} body state submittedAt isMinimized commit{oid}}}}}}";

/// The review comments, by the lines they are on.
pub(crate) const THREADS: &str = "query($owner:String!,$name:String!,$number:Int!,$after:String){repository(owner:$owner,name:$name){\
pullRequest(number:$number){headRefOid reviewThreads(first:30,after:$after){pageInfo{hasNextPage endCursor} \
nodes{path diffSide startLine line originalStartLine originalLine isResolved isOutdated \
first:comments(first:1){nodes{diffHunk originalCommit{oid}}} \
comments(first:50){pageInfo{hasNextPage} nodes{author{login} body createdAt isMinimized state}}}}}}}";

/// The changed files and their patches. GraphQL has no patches, so this one is a GET of a path built here.
fn files_path(owner: &str, name: &str, number: u32, page: FilePage) -> String {
    format!("repos/{owner}/{name}/pulls/{number}/files?per_page={}&page={}", FilePage::HOLDS, page.number())
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub(crate) enum Request {
    Pulls,
    Checks(u32),
    Deployments(u32),
    Pull(u32),
    Comments(u32, Option<Cursor>),
    Reviews(u32, Option<Cursor>),
    Threads(u32, Option<Cursor>),
    Files(u32, FilePage),
}

impl Request {
    pub(crate) fn name(&self) -> &'static str {
        match self {
            Self::Pulls => "pull requests",
            Self::Checks(_) => "checks",
            Self::Deployments(_) => "deployments",
            Self::Pull(_) => "pull request",
            Self::Comments(..) => "comments",
            Self::Reviews(..) => "reviews",
            Self::Threads(..) => "review comments",
            Self::Files(..) => "changed files",
        }
    }

    pub(crate) fn number(&self) -> Option<u32> {
        match self {
            Self::Pulls => None,
            Self::Checks(number) | Self::Deployments(number) | Self::Pull(number) => Some(*number),
            Self::Comments(number, _) | Self::Reviews(number, _) | Self::Threads(number, _) | Self::Files(number, _) => Some(*number),
        }
    }

    /// What `gh` is started with. `-f` sends its value as it is; `-F` would read a file for a value starting with `@`,
    /// so it carries only the number.
    pub(crate) fn args(&self, repository: &Repository) -> Vec<String> {
        let (query, after) = match self {
            Self::Files(number, page) => {
                let path = files_path(repository.owner(), repository.name(), *number, *page);
                // The headers say whether there is another page.
                return ["api", &path, "--hostname", "github.com", "--method", "GET", "--include"].map(String::from).into();
            }
            Self::Pulls => (PULLS, &None),
            Self::Checks(_) => (CHECKS, &None),
            Self::Deployments(_) => (DEPLOYMENTS, &None),
            Self::Pull(_) => (PULL, &None),
            Self::Comments(_, after) => (COMMENTS, after),
            Self::Reviews(_, after) => (REVIEWS, after),
            Self::Threads(_, after) => (THREADS, after),
        };
        let mut args: Vec<String> = ["api", "graphql", "--hostname", "github.com", "-f"].map(String::from).into();
        args.push(format!("query={query}"));
        args.extend(["-f".into(), format!("owner={}", repository.owner())]);
        args.extend(["-f".into(), format!("name={}", repository.name())]);
        if let Some(number) = self.number() {
            args.extend(["-F".into(), format!("number={number}")]);
        }
        if let Some(after) = after {
            args.extend(["-f".into(), format!("after={}", after.text())]);
        }
        args
    }
}

/// Whether `args` is exactly one of the requests above. Written apart from [`Request::args`], so a mistake there is
/// refused here.
pub(crate) fn listed(args: &[String]) -> bool {
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    match args.as_slice() {
        ["api", "graphql", "--hostname", "github.com", "-f", query, "-f", owner, "-f", name, rest @ ..] => {
            let named = owner.strip_prefix("owner=").is_some_and(crate::repository::is_owner)
                && name.strip_prefix("name=").is_some_and(crate::repository::is_name);
            let numbered = |number: &str| number.strip_prefix("number=").is_some_and(is_number);
            named
                && match (query.strip_prefix("query="), rest) {
                    (Some(PULLS), []) => true,
                    (Some(CHECKS | DEPLOYMENTS | PULL | COMMENTS | REVIEWS | THREADS), ["-F", number]) => numbered(number),
                    (Some(COMMENTS | REVIEWS | THREADS), ["-F", number, "-f", after]) => {
                        numbered(number) && after.strip_prefix("after=").is_some_and(Cursor::is_one)
                    }
                    _ => false,
                }
        }
        ["api", path, "--hostname", "github.com", "--method", "GET", "--include"] => {
            let parts: Vec<&str> = path.split('/').collect();
            let ["repos", owner, name, "pulls", number, last] = parts.as_slice() else { return false };
            let page = last.strip_prefix("files?per_page=100&page=").filter(|page| is_number(page)).and_then(|page| page.parse().ok());
            crate::repository::is_owner(owner) && crate::repository::is_name(name) && is_number(number) && page.and_then(FilePage::new).is_some()
        }
        _ => false,
    }
}

/// Digits as Rust writes them: no sign, no leading zero.
fn is_number(text: &str) -> bool {
    text.parse::<u32>().is_ok_and(|number| number > 0 && number.to_string() == text)
}
