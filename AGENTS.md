# Working in Marlotte

These notes are for any agent working in this repository, in any harness.

## Pull requests

- Write the pull request description yourself and open the PR. The owner does not review descriptions before a PR opens, so don't send one to him for approval.

## Design and UX review

A change that alters what a person sees or does needs an independent UX review before it lands: new features and shared components, layout, navigation, interaction or motion patterns, design tokens and theme behaviour, conversation and Fleet tool presentations, loading, failure, cancellation and recovery, and accessibility. The full list and how to dispatch are in [docs/design/ux-review-workflow.md](docs/design/ux-review-workflow.md).

- Backend-only changes are exempt unless they change user-facing behaviour.
- Passing tests do not replace a required review.
- Before building a reusable control, check [docs/design/components.md](docs/design/components.md).
- Which design source wins is in [docs/design/authority.md](docs/design/authority.md); the owner's direction is in [docs/design/principles.md](docs/design/principles.md).
- The reviewer: in Claude, the `ux-reviewer` agent ([.claude/agents/ux-reviewer.md](.claude/agents/ux-reviewer.md)); in another harness, a subagent told to read [docs/design/ux-review.md](docs/design/ux-review.md).
