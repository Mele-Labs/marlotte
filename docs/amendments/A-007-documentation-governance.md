# A-007 — Documentation governance and Ship terminology reconciliation

| Field | Value |
|---|---|
| Status | Accepted |
| Authorized | Owner and Architecture, 05-WS1-E3.1, 15 Dec 2026, governance reconciliation and continuing identities |
| Closes | None |
| Changes | AGENTS.md, docs/SOURCES.md, docs/amendments/README.md, docs/architecture/README.md, docs/DIRECTION.md, docs/DECISIONS.md, docs/contracts/agents.md, docs/contracts/app.md, docs/contracts/component-interchange.md, docs/contracts/fleet.md, docs/contracts/runtime-themes.md, docs/fleet/api.md |

## Change

State the operative requirement directly in each maintained specification. Keep a nearby link to its decision. Preserve imported baselines, quotations and accepted amendments unchanged. When a baseline is frozen, state the effective rule in the maintained specification or its introduction. Preserve earlier wording in Git, including the source revision when a change crosses lineages. Identify proposals, requirements, observed behaviour and outstanding findings separately. Changing a guarantee still requires explicit owner authorization.

[Architecture allocates numbers](README.md#rules) across concurrent assignments. Use **A-005** for qualified resume and evidence resolution, **A-006** for one protected text interaction and **A-007** for this reconciliation. Cite older records by title, date and revision as well as number.

Under [A-003](A-003-working-environment.md) and [A-004](A-004-engine-terminology.md), the Ship is the persistent working environment. A Voyage organizes focused work within it. A Workspace arranges views and working context. The Engine coordinates work and provides execution infrastructure. The Engine Room is the technical inspection and management surface. Neither a Voyage nor a First mate is required. Technical uses of project remain valid.

## Why

Two assignments recorded different authorized decisions under the same identifier. Preserve both original records.

| Original record | Authorization and source | Continuing scope |
|---|---|---|
| A-005 — Current documentation and Ship vocabulary | Owner, Architecture Study 04-C supplemental documentation modernization and governance correction, 13 Dec 2026. Introduced in `a929dae8f6710a6f0e00e968b63a116b8fb244ec`. Reviewed source `2e5d4100842d0c0874af468af6861945ec39c4e6:docs/amendments/A-005-current-documentation.md` | A-007 carries forward direct current wording and the existing Ship model. The original records V2 as closed. This integration keeps [V2](../SOURCES.md#open-conflicts) open pending independent UX reconciliation. |
| A-005 — Qualified resume and evidence resolution | Owner, W1.4b-2, 14 Dec 2026. [Accepted record](A-005-qualified-reads.md) at `819e2fc7545d1bbb2616a01ea44bd6775313219b:docs/amendments/A-005-qualified-reads.md` | A-005 continues to govern the isolated Q2 profile. It closes no K finding. |

The first record's SHA-256 is `d9748c84e5f744449a353f14349f152c12bb99993deae2e42226024e8b281f0b`. Retrieve either record with `git show REV:PATH` in a repository containing its history. The historical documentation candidate may be absent from a public clone. The current rule above is complete without that checkout.

## Compatibility and migration

This replaces the pointer-only editing practice at `57c6a95599844f9d7d42b9cd6f7221d3e1c35000`. Keep the existing Engine contract and API paths, section bookmarks and literal compatibility names. [A-006](A-006-protected-interaction.md), authorized by the owner under 05-S4-A2 on 14 Dec 2026 at `64eb80da52a3c8d67b0467897ff46010563c0721`, remains separate from v1 and Q2. No wire, data, client, provider, installation, delivery or E0 scope changes. K1–K10, D-01, the design ledger and UX approval authority retain their status.
