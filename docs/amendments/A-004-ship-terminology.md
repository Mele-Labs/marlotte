# A-004: Ship in the design glossary and specs

| Field | Value |
|---|---|
| Status | Accepted |
| Authorized | Owner, canonical UX repository integration directive of 12 Dec 2026 ("Resolve V2 through verified terminology reconciliation"), on the accepted Ship Experience direction and its product model |
| Closes | V2 |
| Changes | docs/design/product-terminology.md (a new Ship row), docs/design/voyage-slice-scope.md, docs/design/integrated-design-lab-direction.md |

## Change

[A-003](A-003-working-environment.md) made Ship the product-level place in the architecture and contracts, and left the UX-owned glossary and design specs to UX (V2). UX has now accepted the Ship direction ([product-model.md](../design/product-model.md), [ship-experience.md](../design/ship-experience.md), ledger entry [`ship-experience-v1`](../design/design-ledger.md#ship-experience-v1)). The design files below keep their text as written; each carries a pointer here and is read as follows.

| Source, as written | Read now as |
|---|---|
| [product-terminology.md](../design/product-terminology.md): Marlotte is "a project workspace"; "Project: holds several Voyages, which share its documents and repositories"; a Voyage is "A subproject"; an artifact "is searchable across the project" | Marlotte is a workspace of Ships. A Ship is the persistent place where people and crew work, with independently scoped working roots. A Voyage is a focused body of work within a Ship, and Ship work needs no Voyage. Search is across the Ship, and permission aware |
| [voyage-slice-scope.md](../design/voyage-slice-scope.md): the "PROJECT" switcher, "Project Home", "the project name" and "the project switcher" | The Ship switcher, Ship Home and the Ship's name. The slice's fixture copy is unchanged until the slice is next built |
| [integrated-design-lab-direction.md](../design/integrated-design-lab-direction.md): "Project navigation" Above Deck, and "actual project data" | Ship navigation, and actual Ship data |

product-terminology.md gains a Ship row, taken from product-model.md.

What is not renamed, as A-003 and product-model.md both say:

| Kept | Why |
|---|---|
| project, repository and directory in their technical sense: a Cargo or Git project, `--setting-sources project`, code field names such as those in [integrated-design-lab-assessment.md](../design/integrated-design-lab-assessment.md) | They name technical things, not the product place |
| The "48px project bar" and other specimen titles and descriptions, the historical specimen titles in [reference-index.md](../design/reference-index.md), and earlier ledger rulings | Imported records and historical text stay as written |
| Skiff, Sitting and Post | Their meaning is unresolved under D-10. This amendment does not settle it |

## Why

The owner accepted the final Ship Experience direction on 12 Dec 2026 and directed V2 to be resolved by verified terminology reconciliation. Each product-level use of project in the design specs was checked by hand against its context; the technical and historical uses above were left as written.

## Compatibility and migration

Documentation only. No code, wire format, storage format or interface copy changes. The app still draws "Project" in the slice fixture; the copy changes when that surface is next built under review. The wire still has no Ship identifier, and this adds none. D-01, D-10, K6, K9 and K10 keep their status.
