# Draft: send back a result reported after an acceptance

| Field | Value |
|---|---|
| Status | Proposed. No number yet: Architecture allocates it |
| Authorized | - |
| Closes | - |
| Changes | docs/fleet/api.md |

## Change

In `voyage.record`, a `return` is refused with `already_accepted` only when the acceptance is about the handback it names:

- An `acceptance` may carry `handback`, the id of a live handback of its assignment. It then accepts that handback only.
- One without `handback` accepts the handback that stood when it was recorded, as the desktop already reads it.
- A handback recorded after that, or one that supersedes it, may be returned.
- An acceptance recorded by anyone but `person:owner` never refuses a `person:owner` return.

## Why

Two things happen today. A crew member can report again after the owner accepted, and the owner can then only accept: the Engine refuses the send-back because the assignment has an acceptance. The desktop says "Accepted work can't be sent back. To have it changed, tell First mate."

A crew member can also record an acceptance of its own work, or one that names the owner in `accepted_by`. The desktop no longer shows that as the owner's and keeps Accept, but the Engine still refuses the owner's send-back because of it.

The desktop can't fix either one. The Engine decides whether a return is recorded.

## Compatibility and migration

`handback` is optional, so existing entries and clients stay valid and nothing is rewritten. An older Engine refuses the unknown field, so the desktop sends it only to an Engine that offers it. Accepting an optional field and refusing less may need a new version of `voyage.record`; Architecture decides that. The tests of `already_accepted` in `crates/marlotte-engine` change to name the handback.

Until this is accepted, the desktop offers no send-back once any acceptance stands.
