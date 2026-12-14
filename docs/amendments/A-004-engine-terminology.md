# A-004 — Engine in engineering and product language

| Field | Value |
|---|---|
| Status | Accepted |
| Authorized | Owner, Architecture Study 04-C — Codebase Modernization, 13 Dec 2026, terminology and documentation direction |
| Closes | V1 |
| Changes | docs/DIRECTION.md, docs/DECISIONS.md, docs/contracts/app.md, docs/contracts/fleet.md, docs/contracts/runtime-themes.md, docs/fleet/api.md, docs/design/product-terminology.md |

## Change

Use Engine in code, contracts, guides and the product. Read Fleet in earlier Marlotte service descriptions as Engine, including the API crate table and the glossary's technical layer. This supersedes the instruction to retain Fleet as the engineering name. Use marlotte-engine, marlotte-engine-api, marlotte-engine-client and marlotte-engined for the four packages as implementation lands. Ownership and dependency boundaries remain the same.

Use the [A-003 model](../architecture/working-environment.md#canonical-model) for Ship, Voyage and Workspace. Crew means collaborating agents. First mate is an optional crew role. A preview build can carry an Armada session as provenance. A legacy caller kind identifies a protocol value and implies no assignment or grant. Translate other uses of Job by their actual meaning. V2 remains with UX. No change to K1–K10, the joint baseline, E0 or any guarantee.

## Why

One service name makes it possible to follow a call from the client through dispatch and delivery without translating between two vocabularies.

## Compatibility and migration

Retain exact wire identifiers, schema names, persisted keys and values, installed executable names, launch and signing identifiers, discovery paths and old command spellings. Preserve raw records, imports, citations and Classic names referring to Classic. Existing contract paths remain stable for links and accepted amendments. New human-readable sentences may say Engine. Never rewrite stored replies. No data movement, dual stores or version negotiation is needed for this naming change.
