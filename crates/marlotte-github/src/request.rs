//! Every request Marlotte makes to GitHub. Adding one needs the owner's approval.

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

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub(crate) enum Request {
    Pulls,
    Checks(u32),
    Deployments(u32),
}

impl Request {
    pub(crate) fn name(self) -> &'static str {
        match self {
            Self::Pulls => "pull requests",
            Self::Checks(_) => "checks",
            Self::Deployments(_) => "deployments",
        }
    }

    /// What `gh` is started with. `-f` sends its value as it is; `-F` would read a file for a value starting with `@`,
    /// so it carries only the number.
    pub(crate) fn args(self, repository: &Repository) -> Vec<String> {
        let (query, number) = match self {
            Self::Pulls => (PULLS, None),
            Self::Checks(number) => (CHECKS, Some(number)),
            Self::Deployments(number) => (DEPLOYMENTS, Some(number)),
        };
        let mut args: Vec<String> = ["api", "graphql", "--hostname", "github.com", "-f"].map(String::from).into();
        args.push(format!("query={query}"));
        args.extend(["-f".into(), format!("owner={}", repository.owner())]);
        args.extend(["-f".into(), format!("name={}", repository.name())]);
        if let Some(number) = number {
            args.extend(["-F".into(), format!("number={number}")]);
        }
        args
    }
}

/// Whether `args` is exactly one of the requests above. Written apart from [`Request::args`], so a mistake there is
/// refused here.
pub(crate) fn listed(args: &[String]) -> bool {
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let ["api", "graphql", "--hostname", "github.com", "-f", query, "-f", owner, "-f", name, rest @ ..] = args.as_slice() else {
        return false;
    };
    let named = owner.strip_prefix("owner=").is_some_and(crate::repository::is_owner)
        && name.strip_prefix("name=").is_some_and(crate::repository::is_name);
    let numbered = match (query.strip_prefix("query="), rest) {
        (Some(PULLS), []) => true,
        (Some(CHECKS | DEPLOYMENTS), ["-F", number]) => number
            .strip_prefix("number=")
            .and_then(|digits| digits.parse::<u32>().ok().filter(|number| *number > 0 && number.to_string() == digits))
            .is_some(),
        _ => false,
    };
    named && numbered
}
