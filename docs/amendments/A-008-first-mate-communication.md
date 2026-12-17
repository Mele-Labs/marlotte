# A-008: First mate communication, and the owner's rulings of 16 Dec 2026

| Field | Value |
|---|---|
| Status | Accepted |
| Authorized | Owner, 16 Dec 2026: his direction to Ship First mate that UX and Architecture establish a durable communication contract for Marlotte, include it in crew startup and evaluate it in UX reviews; his selection of Mission as a product concept; and his rulings on the dogfooding and interim desktop proposal |
| Closes | None |
| Changes | docs/contracts/first-mate-communication.md, docs/contracts/agents.md, docs/DECISIONS.md, docs/design/product-terminology.md, docs/crew/README.md, docs/crew/first-mate.md, docs/design/ux-review.md, docs/design/ux-review-workflow.md, docs/design/ux-review-template.md, docs/SOURCES.md, .claude/agents/ux-reviewer.md |

## Change

Adds [the First mate communication contract](../contracts/first-mate-communication.md). First mate speaks to the person in plain language that reads on a phone. Each decision states what is proposed, why it matters, the recommendation, the real tradeoffs, what happens without an answer and what approval allows. Technical evidence stays available on request and is never required to decide. First mate decides routine, reversible matters, delegates engineering to Architecture and design to UX, checks earlier decisions before asking, and brings the person only product direction, changes in authority, meaningful risk, spending and irreversible commitments.

It binds First mate in the Marlotte app and the First mate crew role in this repository, across providers and sessions. Crew startup requires it, and UX reviews evaluate it.

Adds Mission to the [glossary](../design/product-terminology.md#product-vocabulary): Ships contain Missions, which contain Voyages, arranged to suit each Ship. Containment grants no access, consistent with the [working model](../architecture/working-environment.md#canonical-model), which prescribes no hierarchy that carries permission.

Records in [DECISIONS.md](../DECISIONS.md#owner-rulings-16-dec-2026) the owner's approval of the dogfooding and interim desktop direction. The desktop shell is not ruled, and K1 stays open.

## Why

On 16 Dec 2026 the owner refused a First mate request that listed eighteen coded decisions with contract numbers. He directed that First mate communicate as above, that UX and Architecture make this durable for Marlotte itself, and that technical depth stay available without his having to read it. The [First mate role brief](../crew/first-mate.md#brief-the-owner) already applied the same approach to the crew role. This record makes it a contract for the product and for every harness.

It narrows nothing in [editorial restraint §10](../design/editorial-restraint-amendment.md#10-system-voice-and-agent-voice-are-distinct). Agents keep their freedom of expression, and the person can always ask for depth. The contract governs how First mate brings work and decisions to the person.

The owner said Mission was already established. A search of the tracked docs and every local branch found it only as a crew-registry scope label and in the First mate role brief, both added on 16 Dec 2026, with no product decision behind them. This record is its first.

## Compatibility and migration

No code, wire, storage or design token changes in this record. The approved Voyage journal migration lands in its own change, with its own review. No design-ledger entry is needed: no component, specimen, token or system copy changes. Existing First mate surfaces, including the development desktop, meet the contract as they next change and are reviewed. Number A-008 was allocated by Architecture on 16 Dec 2026 after checking the register and every local branch. The contract is not yet verified in two providers or in the app, and no check script covers it.
