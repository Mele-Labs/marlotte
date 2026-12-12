# Amendments

An amendment is the only way to change an accepted contract's guarantee, settle an open conflict in [docs/SOURCES.md](../SOURCES.md), or change the architecture specification. The owner authorizes each one. Proposing one is anyone's job: if your work needs a guarantee changed, write the amendment as Proposed and stop.

## Rules

- One file per amendment: `docs/amendments/A-NNN-<slug>.md`, numbered in order. Numbers are never reused.
- Never edit an accepted amendment. Supersede it with a new one.
- The text it changes stays as written. Add one line at the changed section instead, such as:
  `> Amended by [A-004](../amendments/A-004-durable-retries.md): consequential retries are deduplicated durably.`
- List every amendment in the source map from the day it is proposed, with its status.
- On acceptance, in the same change: add the pointer to each changed file, and move the conflict rows it closes from "Open conflicts" to "Settled" in the source map.

`scripts/check-guidance` fails when an accepted amendment names no authorization, when a file it changes lacks the pointer, or when a row it closes is still open.

## Template

```markdown
# A-NNN: <what changes, in a few words>

| Field | Value |
|---|---|
| Status | Proposed |
| Authorized | - |
| Closes | K4 |
| Changes | docs/fleet/api.md |

## Change

The new text, or the new guarantee, exactly.

## Why

The decision or owner direction it carries out, and what it replaces.

## Compatibility and migration

What existing data, clients or tests it affects, and how they move.
```

`Authorized` names the authorization and its date once the owner grants it. `Status` is Proposed, Accepted or Superseded. `Changes` lists repository paths.
