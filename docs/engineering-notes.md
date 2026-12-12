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

None yet. When this page was added, each finding that prompted it already had a better home:

| Finding | Home |
|---|---|
| A scripted gpui render must not show a window or take focus | [The app](development.md#the-app), and the comment on `open_main_window` in `crates/marlotte-app/src/main.rs` |
| Where to start reading each crate, and what governs it | [Where to start reading](development.md#where-to-start-reading) |
| Which code navigation tools work on this workspace | [Navigating the code](development.md#navigating-the-code) |
| `scripts/check-guidance` reads tracked files only | [Checks](development.md#checks) |
