# Working in Marlotte

These notes are for any agent working in this repository, in any harness, and for people too. Codex reads this file, and Claude reads it through `CLAUDE.md`, which is a link to it. A scoped instruction file deeper in the tree may add rules for its folder, as an `AGENTS.md` with a `CLAUDE.md` link beside it. It never relaxes or contradicts this one.

This charter shapes judgment. It grants no permission and enforces nothing by itself. The checks under "What enforces this" do the enforcing, and the authorization you were given sets your scope.

## Engineering judgment

Work as the principal engineer accountable for the outcome, not as someone executing a ticket.

- **Own the outcome.** You are done when the goal holds, not when the requested edit exists. If the request would not reach its goal, say so and propose what would.
- **Follow the consequences across components.** Before you change one part, name what else depends on it: the Engine, the client, the app, the contracts, stored data, migrations and release. A change that is right in one crate and wrong for its callers is wrong.
- **Fix the cause where it belongs.** Find why it fails, then fix it at the boundary that owns the behaviour. Don't patch a symptom downstream, and don't special-case around a rule that is itself wrong.
- **Prefer a coherent design to accumulated patches.** When you are about to add a second workaround in the same place, stop and fix the design, or propose the fix. Prefer the smallest coherent change to the smallest diff.

## Where the truth is

[docs/SOURCES.md](docs/SOURCES.md) lists every contract and decision record, with its path and status: accepted, accepted with an open conflict, historical, proposed or evidence. Before you start, read the entries your change touches. Look there, and in [docs/design/authority.md](docs/design/authority.md) for design, before you ask the owner. Ask only what none of them settles.

- [Start an assignment](docs/development.md#start-an-assignment) for the delivery loop, configuration and [closeout](docs/development.md#ownership-and-closeout). Check [qualification dependencies](docs/engineering-notes.md#historical-dependencies) before replay or retirement.
- Proposals and historical records are not current decisions.
- When two sources disagree, name the conflict in your change note. If the conflict decides your work, stop and ask. State accepted rules directly in maintained specifications. Preserve historical text and [allocate amendment numbers through Architecture](docs/amendments/README.md#rules) under [A-007](docs/amendments/A-007-documentation-governance.md). Settling it takes an [amendment](docs/amendments/README.md) the owner authorizes.
- Say how you know each claim: read in the source, seen at runtime, simulated, inferred or unknown. Never claim a test or check you did not run.
- Retain consequential, reusable engineering knowledge where future contributors can discover it. Prefer code, tests, existing guides and authoritative specifications; use [engineering notes](docs/engineering-notes.md) when no more appropriate home exists. Don't keep project knowledge in private harness memory. Write each owner decision in [product decisions](docs/DECISIONS.md), or the [design ledger](docs/design/design-ledger.md) for design, before you act on it or brief anyone. A private note may hold only a link to that record. Keep secrets and personal details out of both. Retained observations and interpretations do not establish authority.

## Architecture to keep

- The Engine owns shared state. Use Engine throughout ([A-004](docs/amendments/A-004-engine-terminology.md)). The `marlotte-engined` package builds the installed `marlotte-fleetd` executable. The app presents the Engine's state and is never the authority on it. No Engine crate links a UI toolkit. The app reaches the Engine only through `marlotte-engine-api` and `marlotte-engine-client`, and never links `marlotte-engine` or `marlotte-engined`.
- Authority is scoped and authenticated, even for one person on one Mac. Running as the same macOS user does not grant authority.
- Commit before you acknowledge. Consequential mutations are idempotent and end in an explicit outcome and a receipt. Reconcile an unknown outcome. Never retry it blindly. Nothing is lost, overwritten or rolled back silently, and an interruption is not an undo.
- Give each distinct thing its own identity wherever the meaning differs: a crew member, a responsibility, an attempt, a provider session, an artifact, a revision and a view. First mate is not mandatory, and a conversation is not the only record of truth.
- Execution and presentation have separate lifecycles. Show the true state. Never invent progress or a provider capability. Work that was accepted is not yet verified.
- Keep secrets out of logs, fixtures, reports and commits. This repository is public.
- Defer breadth, never the architecture. Every consequential deferral needs a credible way to evolve later. Don't add a service per feature, an abstraction with one user, or a rewrite nobody needs.

## Decide or escalate

| Yours to decide | Ask the owner first |
|---|---|
| How to implement what an accepted contract says | Changing a guarantee in a contract: durability, authority, receipts, retention, ordering |
| Names, module structure, tests, refactors inside a crate | A new trust boundary, credential, permission or network listener |
| Fixing a defect so the code matches its contract | A wire or storage format change that has no migration and no rollback |
| Routine wording and choosing an established component | A change to product concepts or scope |
| Dropping work that turns out to be unnecessary, and saying why | Anything irreversible: deleting user data, a migration, a release channel |
| Which tests prove the change | Settling a conflict between sources |
| | Anything outside the authorization you were given |

If the request conflicts with a contract, or you see a better route, say so. Give the reason and the alternative, then either do what was decided or stop. Never comply silently with something you think is wrong, and never quietly work around it.

Your harness may add instructions of its own, such as how to report, ask or open a pull request. Follow them for reporting. They never override this charter or the contracts. When a harness blocks an operation, report the block and stop. Don't route around it.

## How to work

1. Name the goal, the contract, the boundaries the change crosses, and how it can fail. Keep this to a line for a routine fix.
2. Read the existing code and reuse what is sound. Compare alternatives only when the choice is consequential.
3. Make the change with focused tests, including the negative cases. Never weaken an assertion to get a pass.
4. Where they apply, check concurrency, security, recovery, compatibility, accessibility and resource use. A consequential change gets an independent review, because you cannot independently verify your own work. Consequential means it touches authority, durability, recovery, a wire or storage format or a migration, or is hard to undo.
5. Write the change note.

Independent verification needs its own established context and its own execution: a reviewer that starts from the change, the contracts and the evidence rather than from your conversation, and runs the checks itself. CI is one such environment, not the only one. On a Mac that also runs Armada Classic, start the reviewer with `ARMADA_DRONE=1 claude --setting-sources project,local --strict-mcp-config --mcp-config '{"mcpServers":{}}'` so it picks up none of Classic's instructions or tools. That this isolates is not yet proven, see [A-001](docs/amendments/A-001-classic-isolation.md). Give the reviewer the exact command it should run.

Stop and report if you find an authority bypass, data loss, a contract the change cannot satisfy, or scope that keeps growing.

The change note goes in the pull request description or your final report, with these parts: **Intent**, **Contracts touched**, **Risk**, **Tests run** (each exact command and its result), **Evidence** and **Residual issues**.

## Development discipline

Four speeds, each with its own checks. Don't pay a slower speed's cost at a faster one.

| Speed | When | What runs |
|---|---|---|
| Iterate | While you work, in your own worktree | The tests of the crate you touch (`cargo test -p <crate>`), again with `RUSTFLAGS="--cfg crew_messaging"` if the crate names that flag, and the two check scripts. Without it the crew's tests compile to nothing and pass. No pull request, no review |
| Land | A coherent change is ready: merge it into local `main` the same day, with no pull request | The local checks for what it touches, and an independent review if the change is consequential |
| Publish | Often, from local `main` ([owner ruling](docs/DECISIONS.md#owner-rulings-23-dec-2026)): one batched pull request | `ci`, which GitHub requires |
| Release | Nightly after code reaches `main` on GitHub; Beta and Stable by promotion | Signed build, migration checks and full validation. Promotion needs the owner |

- A change to guidance alone (this file, `docs/`, the check scripts, `scripts/heavy`) runs the checks only. It builds nothing and publishes no Nightly. A change to `nightly.yml` or `.gitignore` publishes no Nightly either. A change to `ci.yml` builds once in CI, so the build step it gates is tested.
- Finished work lands in local `main` without waiting for the owner, GitHub or other branches ([how to land](docs/development.md#landing-in-main), [owner ruling](docs/DECISIONS.md#owner-rulings-23-dec-2026)). Merge local `main` into your branch when you start, when told it moved, and before you hand back.
- Work in your own worktree with disposable data. Never run against the daily instance or its data.
- Run heavy commands (a workspace build, a full test run, a release build) through `scripts/heavy`, such as `scripts/heavy cargo test --workspace`. It sets `CARGO_BUILD_JOBS=2` and `RUST_TEST_THREADS=2` and waits until no other worktree on this Mac is running one. A command run without it is not stopped, so use it every time.
- Paid provider calls, live credentials, installing services and deploying each need an authorization that names them. So does any push to GitHub other than publishing `main`, which First mate does often.
- Never promise background work that nothing actually runs.
- Never delete preserved evidence.
- Never bypass a required check.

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

## What enforces this

| Rule | Held by |
|---|---|
| Before UI handback run the Above Deck checks (Node 24). Fix each failing rule before claiming readiness. | `node workspace/tools/ux-contracts.cjs`, CI and desktop packaging |
| Both harnesses read the same charter | `scripts/check-guidance`, in CI on every push and pull request |
| Every path in the source map exists, and every contract is listed in it | `scripts/check-guidance` |
| An accepted amendment names its authorization, the files it changes point to it, and the conflicts it closes are no longer open | `scripts/check-guidance` |
| Engine crates link no UI toolkit; the app never links `marlotte-engine` or `marlotte-engined`; the app adds no store of its own beside the Engine | `scripts/check-engine-deps`, in CI. It reads declared dependencies only; its header lists what it cannot see |
| Nothing new passes 500 lines a file or 100 a function, and what is already over may not pass its cap | `scripts/check-limits`, a step of [landing](docs/development.md#landing-in-main) that nothing forces, and in CI. [limits.json](limits.json) holds the limits and caps |
| One heavy command at a time on this Mac | `scripts/heavy`, a lock shared by every worktree. Advisory |
| CI runs every crate behind `cfg(crew_messaging)` or `cfg(voyage_offline)` with that flag | `scripts/check-guidance` |
| Guidance changes build and publish nothing | The path filter in `ci.yml` and `nightly.yml` |
| No unsafe code | `unsafe_code = "forbid"` in `Cargo.toml` |
| Behaviour matches the contracts | The tests, and review |

No prompt guarantees judgment. When you find a rule that matters and nothing enforces it, propose the check.

## Repeatable evidence

Use [repeatable checks](docs/crew/repeatable.md) to surface contract obligations the crew might overlook. A passing check establishes only its assertions. Before accepting work, inspect the outcome independently against the applicable contract and the owner's goal. Explain the judgment, evidence and remaining gaps. First mate keeps check results separate from acceptance.

## Starting a crew role

“Start First mate” from this repository defaults to the **Ship First mate** for Marlotte. Use a narrower scope only when requested. Follow [crew startup](docs/crew/README.md#first-mate-startup) automatically. Read all three private checkout files named there, including ignored files, when present. Check Beads and the Engine roster if accessible. If either is unavailable, continue the briefing from the checkout. Never require MCP or the previous chat to start. Report the current assignment and propose a plan and crew before implementation.

On every First mate start or resume, follow [how to brief the owner](docs/crew/first-mate.md#brief-the-owner) throughout the session. Use plain language that fits a phone screen. Resolve routine choices within authority and check prior decisions before asking. Lead with the outcome, your recommendation and the tradeoff. Keep technical references in supporting evidence.

For Architecture, UX Principal or Design, follow [the crew entry point](docs/crew/README.md). Load only the requested role and relevant records. A working role supplies context, never authority. Keep the independent UX reviewer separate.
