# A-002: E0-A V1 no longer includes the shell dependency guard

| Field | Value |
|---|---|
| Status | Accepted |
| Authorized | Owner, repository foundation installation authorization, 12 Dec 2026, §2 (PR-2: "Update the E0-A V1 candidate scope to avoid duplicating the dependency guard") |
| Closes | - |
| Changes | docs/architecture/candidate-scope.md |

## Change

In the candidate E0-A envelope, V1 becomes:

| Candidate E0-A ID | Work and constraint |
|---|---|
| V1 | Feedback-domain comments |

The shell dependency guard is already installed as `scripts/check-engine-deps`, which runs in CI on every push. Any change to the guard is ordinary repository work. Its limits are documented in the script's header and in the charter: it reads declared dependencies, not code paths.

The envelope stays **not granted**. This amendment narrows one candidate and authorizes none of them.

## Why

The owner's installation authorization of 12 Dec 2026 installs the guard with the repository guidance and asks for V1 to be updated so E0-A does not build it twice. Guidance proposal v1.1, decision 3, records the same reduction.

## Compatibility and migration

Nothing runs yet. An E0-A authorization that names V1 means the feedback-domain comments only.
