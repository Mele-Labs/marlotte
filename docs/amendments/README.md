# Amendments

An amendment is the only way to change an accepted contract's guarantee, settle an open conflict in [docs/SOURCES.md](../SOURCES.md), or change the architecture specification. The owner authorizes each one. Proposing one is anyone's job: if your work needs a guarantee changed, write the amendment as Proposed and stop.

## Rules

1. Ask Architecture for the next number. Architecture is the single allocator. It checks the [amendment register](../SOURCES.md#amendments) and pending assignments, then records the number, subject and assignee in the existing shared assignment brief before dispatch. Serialize allocations. Use an unnumbered draft until assigned. Recheck the number against main and pending work before integration. Stop on collision. Never recycle a number.
2. Register one file per allocated decision, named `A-NNN-<slug>.md`, in the source map with its status. Record the authorization and date for acceptance. An allocation grants no decision authority.
3. On acceptance, state the current requirement in every affected maintained document. Include the amendment link for provenance and identify any implementation gap. Preserve bookmarks and literal compatibility identifiers. Keep imported originals unchanged. Update the source map and move only explicitly resolved conflicts to Settled in the same change.
4. Preserve accepted amendment text. Supersede it through a new authorized record and mark the relationship in the map. Keep prior wording in Git. See [A-007](../amendments/A-007-documentation-governance.md) for the two historical A-005 citations and the UX boundary.

`scripts/check-guidance` checks authorization, links from affected files and conflict disposition. Reviewers also check number allocation, the operative text and its consistency with the cited decision.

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
