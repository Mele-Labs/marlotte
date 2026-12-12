# Working in Marlotte

These notes are for any agent working in this repository, in any harness.

## Pull requests

- Write the pull request description yourself and open the PR. The owner does not review descriptions before a PR opens, so don't send one to him for approval.

## Design and UX review

A change that alters what a person sees or does needs an independent UX review before it lands: new features and shared components, layout, navigation, interaction or motion patterns, design tokens and theme behaviour, conversation and tool presentations, loading, failure, cancellation and recovery, and accessibility. The full list and how to dispatch are in [docs/design/ux-review-workflow.md](docs/design/ux-review-workflow.md).

- Backend-only changes are exempt unless they change user-facing behaviour.
- Passing tests do not replace a required review.
- Before building a reusable control, check [docs/design/components.md](docs/design/components.md).
- Which design source wins is in [docs/design/authority.md](docs/design/authority.md); the owner's direction is in [docs/design/principles.md](docs/design/principles.md).
- The reviewer: in Claude, the `ux-reviewer` agent ([.claude/agents/ux-reviewer.md](.claude/agents/ux-reviewer.md)); in another harness, a subagent told to read [docs/design/ux-review.md](docs/design/ux-review.md).

## Words and the editorial pass

For engineering and design agents alike. The standard is the owner's [editorial restraint amendment](docs/design/editorial-restraint-amendment.md).

- Use the words in [docs/design/product-terminology.md](docs/design/product-terminology.md). Job and Fleet are never Marlotte concepts in the interface; the Engine is.
- Before you ask for a UX review, make the editorial and composition pass on the rendered surface, and remove what fails it ([the editorial pass](docs/design/ux-review-workflow.md#the-editorial-pass)).
- Routine wording, labels, removing redundant copy or containers, and picking an established component are yours to decide. Never send them to the owner; the UX review settles them. Escalate only a material product decision, an unresolved authority conflict or a change to the product's concepts ([§27](docs/design/editorial-restraint-amendment.md#27-engineering-autonomy)).
