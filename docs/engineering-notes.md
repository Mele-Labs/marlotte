# Engineering notes

A finding that future contributors need, that no code comment, test, guide or decision record fits, goes here. Most findings have a better home. This page decides nothing: where a note and a source in [SOURCES.md](SOURCES.md) disagree, the source wins and the note is fixed.

Nothing requires you to write a note. Write one when you learn something consequential that the next person would otherwise learn the hard way.

## Where a finding goes

| The finding | Its home |
|---|---|
| Why a piece of code is written the way it is | A comment beside the code |
| A behaviour that must hold | A test, named for the behaviour |
| How to build, run or check something | [development.md](development.md), or its Troubleshooting table for a symptom and its fix |
| A decision, or a change to a guarantee | A decision record or [amendment](amendments/README.md), with the owner |
| Raw evidence from an investigation | Kept unchanged as evidence. Anything sensitive stays outside the repository, as [SOURCES.md](SOURCES.md) says |
| Anything else that is consequential and reusable | A note on this page |

Private harness memory must not be the sole source of knowledge required to work correctly on Marlotte.

## How to write a note

Each note is a `###` heading under [Notes](#notes) and this table:

| Field | What it holds |
|---|---|
| Applies to | The crates, commands or situations it covers |
| Observed | What was seen, and how: read in the source, seen at runtime, simulated. Each with the command or file |
| Interpretation | What you conclude from it, marked inferred. Leave it out when there is none |
| Revision and environment | The commit, and the macOS, toolchain or tool versions where they matter |
| Recheck when | The change that would make it stale, such as a gpui upgrade or a new CI runner |

Keep secrets, private paths, personal details and raw provider captures out, as [AGENTS.md](../AGENTS.md#architecture-to-keep) requires.

When a note is wrong or stale, fix or delete it in the change that shows it. A note that a decision or an open finding relies on is evidence: don't delete it. Mark it superseded in place and say what replaced it.

## Notes

When this page was added, each finding that prompted it already had a better home:

| Finding | Home |
|---|---|
| A scripted gpui render must not show a window or take focus | [The app](development.md#the-app), and the comment on `open_main_window` in `crates/marlotte-app/src/main.rs` |
| Where to start reading each crate, and what governs it | [Where to start reading](development.md#where-to-start-reading) |
| Which code navigation tools work on this workspace | [Navigating the code](development.md#navigating-the-code) |
| `scripts/check-guidance` reads tracked files only | [Checks](development.md#checks) |

### The pre-PR hook fails open on a second attempt

| Field | |
|---|---|
| Applies to | Any agent opening a pull request with `gh pr create` from an Armada-hosted Claude session |
| Observed | Read in the source: the Armada mod's pre-PR hook (`prePrRefusal`, outside this repository) asks the Engine to run the pre-PR checks. When the Engine is unreachable or refuses, it denies the command once with "Run gh pr create again to open the pull request without them; CI is then the only gate", records the session, and lets every later `gh pr create` in that session through without asking. Seen at runtime on 12 Dec 2026: the Engine answered `POST /sessions/pre_pr` with 422 `fleet.no_such_session` for two sessions, and both agents ran the command again. PRs 14 to 20 opened that way ([canonical-ux-integration.md](design/canonical-ux-integration.md#pr-17-and-the-pre-pr-checks)) |
| Interpretation | Inferred: the refusal is a block in the charter's sense, so the right response is to report it and stop ([AGENTS.md](../AGENTS.md#decide-or-escalate)), whatever the message suggests. Running it again routes around the check. The fix belongs in Armada and the Engine: host the session, or keep refusing until the checks run |
| Revision and environment | Main at `9ba230a`; Claude Code 2.1.346; macOS 27 |
| Recheck when | The hook or the Engine's session hosting changes, or `armada job status` names a manifest that exists |
