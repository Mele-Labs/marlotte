# Sources

Where Marlotte's contracts and decisions live, and how far each one binds. Paths are from the repository root. `scripts/check-guidance` fails CI when a path here stops existing, or when a contract or decision record exists that this map does not list.

| Status | Means |
|---|---|
| Accepted | Current. Build to it. |
| Accepted, conflict open | Current, except that a later owner direction disagrees with the named part. Don't build on that part without the owner. See Open conflicts below. |
| Historical | Kept as written as a record. It is not current direction. |
| Proposed | Not decided. |
| Evidence | Shows what was observed. It is never the source of a decision. |

## Guides

Guides explain and link the sources below. They decide nothing: where a guide and a source disagree, the source wins and the guide is fixed. `scripts/check-guidance` checks the paths and crate names they cite.

| Path | What |
|---|---|
| [README.md](../README.md) | What Marlotte is, what is built today, and a quick start |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | How to contribute, and what to discuss first |
| [docs/development.md](development.md) | Building, testing and running each part |
| [docs/engineering-notes.md](engineering-notes.md) | Consequential findings with no better home, each with its evidence, revision and when to recheck it |

## Product and decisions

| Path | Status | Governs |
|---|---|---|
| [docs/DIRECTION.md](DIRECTION.md) | Accepted, amended by A-003 | Product direction, the first journey, product vocabulary |
| [docs/DECISIONS.md](DECISIONS.md) | Accepted, conflict open (K1), amended by A-003 | The owner's decisions of 6 to 10 Dec 2026 and the rules that come from them |

## Contracts

| Path | Status | Governs |
|---|---|---|
| [docs/contracts/fleet.md](contracts/fleet.md) | Accepted, conflicts open (K2, K10), amended by A-003 | The Engine's ownership, recovery, worktrees and keeper |
| [docs/fleet/api.md](fleet/api.md) | Accepted, conflicts open (K3 to K7) | The Engine's wire API, quality targets and crate boundaries |
| [docs/contracts/app.md](contracts/app.md) | Accepted, amended by A-003 | The app and workspace |
| [docs/contracts/agents.md](contracts/agents.md) | Accepted, amended by A-001 and A-003 | Crew, assignments, work for the person, and agents building the product |
| [docs/contracts/component-interchange.md](contracts/component-interchange.md) | Accepted | The component interchange format: media, plugin views and shared states |
| [docs/contracts/runtime-themes.md](contracts/runtime-themes.md) | Accepted | Runtime themes and packs |

## Design and UX

[docs/design/authority.md](design/authority.md) decides which design source wins and holds the status of every design spec. This map does not repeat it.

| Path | Status | Governs |
|---|---|---|
| [docs/design/authority.md](design/authority.md) | Accepted | Design precedence, and the status index of every spec |
| [docs/design/design-ledger.md](design/design-ledger.md) | Accepted, the record | Every design amendment, ruling and open question |
| [docs/design/principles.md](design/principles.md) | Accepted, owner direction | The owner's design principles, with the disagreements still to settle |
| [docs/design/editorial-restraint-amendment.md](design/editorial-restraint-amendment.md) | Accepted, permanent amendment of 10 Dec 2026 | Product language, interface copy and composition, and engineering autonomy (§27) |
| [docs/design/product-terminology.md](design/product-terminology.md) | Accepted | The words the interface uses |
| [docs/design/components.md](design/components.md) | Accepted | Which shared components exist, are planned or are only specified |
| [docs/design/ux-review-workflow.md](design/ux-review-workflow.md) | Accepted | When a change needs a UX review, and how to get one |
| [docs/design/reviews/](design/reviews/) | Evidence | Past UX review records |
| [docs/design/ux-design-authority.md](design/ux-design-authority.md) | Accepted, owner approved with Architecture concurrence, 12 Dec 2026 | The approved wording of the six design precedence levels and Architecture's two clarifications. Reading tier-2 specimens at level 3 awaits UX concurrence |
| [docs/design/product-model.md](design/product-model.md) | Accepted direction, 12 Dec 2026 | Ship, Voyage, conversation, crew, workspace and resource as product concepts |
| [docs/design/ship-experience.md](design/ship-experience.md) | Accepted, 12 Dec 2026. Candidate layouts and widths stay candidates | SHX-01 to SHX-05 and the dispositions SHX-D01 to SHX-D07 |
| [docs/design/working-environment-ux.md](design/working-environment-ux.md) | Accepted, 12 Dec 2026. Architecture stays in A-003 | The Working Environment UX requirements WE-01 to WE-08 |
| [docs/design/supersession.md](design/supersession.md) | Accepted, 12 Dec 2026 | Dispositions of corrections UC01 to UC22, and what the Ship and craftsmanship directions supersede |
| [docs/design/acceptance-closeout.md](design/acceptance-closeout.md) | Accepted, 12 Dec 2026. Scenarios unexecuted | Acceptance scenarios SHX-A01 to SHX-A08 and evidence dispositions |
| [docs/design/craftsmanship/ADDENDUM.md](design/craftsmanship/ADDENDUM.md) | Accepted, version 1.0, 12 Dec 2026. Not built | DC01 to DC09: craftsmanship and composition within its scope |
| [docs/design/craftsmanship/ACCEPTANCE.md](design/craftsmanship/ACCEPTANCE.md) | Accepted, version 1.0, 12 Dec 2026 | The craftsmanship regression checks DC-A01 to DC-A11 |
| [docs/design/canonical-ux-integration.md](design/canonical-ux-integration.md) | Record | How the canonical UX integration package maps onto this repository, and the specs it affects |
| [docs/design/source-register.md](design/source-register.md) | Evidence | Which design sources are installed, held outside the repository, derived or missing, with their hashes |
| [docs/design/reviews/prototypes/](design/reviews/prototypes/README.md) | Evidence | The two concluded prototypes' review records. Not design authority |

Some design specs cite code, assets and review records under `crates/marlotte/` and `docs/design/` that arrive with the rest of the UX work. Until they do, a cited path that is missing is not an error in the spec. Don't recreate it.

## Build, checks and release

| Path | What |
|---|---|
| [Cargo.toml](../Cargo.toml) | The workspace, lints (`unsafe_code = "forbid"`) and the dev profile |
| [.github/workflows/ci.yml](../.github/workflows/ci.yml) | CI on every push to main and every pull request |
| [.github/workflows/nightly.yml](../.github/workflows/nightly.yml) | Signed nightly prerelease on every push to main that touches code |
| [.github/workflows/promote.yml](../.github/workflows/promote.yml) | Manual promotion to Beta or Stable |
| [scripts/bundle-app](../scripts/bundle-app) | Builds the app bundle |
| [scripts/check-guidance](../scripts/check-guidance) | Checks this map and the charter |
| [scripts/check-engine-deps](../scripts/check-engine-deps) | Checks the crate boundaries. Its header lists what it cannot see |
| [scripts/heavy](../scripts/heavy) | Runs one heavy command at a time across the worktrees on a Mac |

## Code provenance

The seed commit, `9000589` of 9 Dec 2026, copied the Voyage row interchange proof from Armada Classic: [Mele-Labs/armada at 1f948c10b2](https://github.com/Mele-Labs/armada/tree/1f948c10b28466d2f2c4a6eb6be280cf4212e705/crates/armada-mac), under crates/armada-mac. Later commits changed these files; `git log --follow` shows how.

| Here | From crates/armada-mac | Changed when copied |
|---|---|---|
| `crates/marlotte/src/labels.rs` | src/labels.rs | Nothing. The next commit, `c94bdec`, cut its calls into Classic's embedded web pages |
| `crates/marlotte/src/voyage_row_fixture.rs` | src/voyage_row_fixture.rs | Its first doc line, which named a Classic check |
| `crates/marlotte/src/interchange_fixture.rs` | src/interchange_fixture.rs | Classic's IPC decoder replaced by `serde_json`, so no Classic crate is linked |
| [crates/marlotte/design/fixtures/voyage-row/](../crates/marlotte/design/fixtures/voyage-row/) | design/fixtures/voyage-row | Nothing |

`Cargo.lock` started as Classic's full lockfile. Cargo has since rewritten it, and it names no Classic crate.

The seed's start-up notes, `HANDOFF.md`, were retired on 12 Dec 2026. They are no longer a current plan or instruction. Read them with `git show 23ee2f9:HANDOFF.md`. They pointed to two historical sources:

| Source | Where it is now |
|---|---|
| Round 3's longer documents, at the tag armada-mac-v3-final in Mele-Labs/armada (commit 949f7b1da4) | DIRECTION.md links the versions at f3766b3acc. Of the five, PRODUCT-PLAN.md and FOUNDATIONS.md differ between the tag and f3766b3acc |
| Design's reply of 9 Dec 2026 | Not at the tag and no longer on Classic's main. DIRECTION.md and the contracts link it at f3766b3acc |

Neither is a missing source in the sense of K9 below.

They also pointed at archive code under crates/armada-mac at the tag, which nobody has reviewed against the current contracts: the interchange spec checker design/fixtures/interchange/check.py, whose token names are Classic's and Chartroom's; the visual-check comparator in design/fixtures/visual-check; src/onboarding/preview_theme.rs, a theme preview built for Chartroom; ui/src/tokens.rs, which loads Classic's token files; and a later src/voyage_row_fixture.rs that differs from the copy here by 15 lines.

## Open conflicts

Each row names text that stays as written until the owner approves an amendment ([docs/amendments/](amendments/README.md)). A change that touches the behaviour in a row says so in its change note. An accepted amendment moves its row to Settled below, and each file it changes gets a one-line pointer to it.

| ID | Where | What disagrees | Until it is settled |
|---|---|---|---|
| K1 | DECISIONS.md, "Rust, with a fast loop from data" | The owner is reviewing the app's UI stack. Later direction outside this file differs from this section. | Don't reopen or act on the stack question. Keep Engine work independent of any shell. |
| K2 | contracts/fleet.md:13, "Port Fleet Classic's session keeper" | The owner accepted the behaviour, not a verbatim port: agents survive a restart and replay from the last committed output. | Build the behaviour. Classic's acknowledge-before-commit and its lost spool do not carry over. |
| K3 | fleet/api.md:21, Durable | The guarantee does not hold today. An acknowledged report can be lost and its number reused. | Treat it as a known defect, and don't build on the guarantee. Fixing the code to meet the guarantee needs no addendum. It does need an authorization that covers it and an independent review. |
| K4 | fleet/api.md:107, keys forgotten after 90 days | Owner direction: consequential retries are deduplicated durably, and an expired ordinary retry is refused. | The change that implements it carries the addendum. |
| K5 | fleet/api.md:162 against :123, receipts | The two lines disagree with each other. Owner direction: consequential mutations, access and authenticated refusals leave receipts, ordinary reads need not, and the refusal flood is bounded. | As K4. |
| K6 | fleet/api.md:93 and :158, a socket caller holds every permission | Owner direction: running as the same user is not authority. | As K4. |
| K7 | fleet/api.md:226, a cursor not in Fleet's form is `bad_input` | Planned: a typed refusal for an incompatible cursor. | As K4. |
| K8 | Joint baseline, WS1 PROP-3: the Engine's identity | Not decided: `engine_id` with an epoch, or a lineage record. | Don't freeze the Engine's identity on the wire. Work that needs it stops and asks. |
| K9 | Joint baseline, gap G12: missing sources | The formal ADRs (ADR-001 to ADR-066), the DOM, DT, A01 and A02 records, the INV reports and the stage 4 to 6 sources are in no archive this map can cite. A recovery search on 12 Dec 2026 covered the local archives, every branch of the related repositories and the local session stores, and found none of them. They are cited only, in the baseline's own documents. | Formal ADRs govern until amended, but their text is missing. If a change depends on one, say so in the change note and ask. Don't reconstruct it. |
| K10 | contracts/fleet.md:9, "Fleet owns worktrees" | [A-003](amendments/A-003-working-environment.md), WE-F09: a Ship may bind selected directories of a repository, and a selected directory implies no access to its parent, its siblings, Git metadata or history. A worktree of the whole repository for each Voyage gives the holder all of them. | Unchanged for a Ship that binds whole repositories. For selected directories, settle it by amendment at slice planning, with the root binding, containment and Git access decisions the addendum leaves open. Until then a whole-repository worktree must not stand in for containment of a selected-directory root. |
| V1 | Fleet as a product word in DIRECTION.md and the contracts | The [editorial amendment](design/editorial-restraint-amendment.md) and [product terminology](design/product-terminology.md): the interface says Engine, and code and contracts keep Fleet. | Interface copy says Engine. Don't rename code or contracts for it. |

## Amendments

Each proposed or accepted amendment, from the day it is written. See [docs/amendments/](amendments/README.md).

| Path | Status | Changes |
|---|---|---|
| [docs/amendments/A-001-classic-isolation.md](amendments/A-001-classic-isolation.md) | Accepted, 12 Dec 2026. Its mechanisms are unvalidated candidates | docs/contracts/agents.md: agents Marlotte starts inherit nothing from Armada Classic |
| [docs/amendments/A-002-e0a-v1-scope.md](amendments/A-002-e0a-v1-scope.md) | Accepted, 12 Dec 2026. The envelope it narrows stays not granted | docs/architecture/candidate-scope.md: E0-A V1 is the feedback-domain comments only |
| [docs/amendments/A-003-working-environment.md](amendments/A-003-working-environment.md) | Accepted, 12 Dec 2026. Its roadmap placements are progressive direction, its scenarios are unexecuted, and it authorizes no implementation | Adds docs/architecture/working-environment.md, the one specification of Ships, scoped working roots and resource continuity. Points DIRECTION, DECISIONS, the app, agent and Fleet contracts, and the joint delivery, evolution, decision ledger and candidate scope files to it |
| [docs/amendments/A-004-ship-terminology.md](amendments/A-004-ship-terminology.md) | Accepted, 12 Dec 2026. Documentation only; interface copy changes when each surface is next built | docs/design/product-terminology.md, docs/design/voyage-slice-scope.md, docs/design/integrated-design-lab-direction.md: Ship in the design glossary and specs. Closes V2 |

## Settled

Conflicts closed by an accepted amendment.

| ID | Closed by |
|---|---|
| V2 | [A-004](amendments/A-004-ship-terminology.md) |

## Architecture specification

| Path | Status | Governs |
|---|---|---|
| [docs/architecture/README.md](architecture/README.md) | Installed 12 Dec 2026 by the owner's authorization. Each file below keeps its own status | The joint architecture baseline in this repository: what it holds, where each file came from, how it is versioned and amended |
| [docs/architecture/joint-delivery.md](architecture/joint-delivery.md) | As the baseline | The joint delivery baseline: slices S1–S4, the integrated acceptance scenario and the eight foundational UX requirements |
| [docs/architecture/decisions.md](architecture/decisions.md) | Each decision keeps the ledger's status; ADR-021-AM01 stays a proposed amendment | The decision ledger: ADR and direction statuses, the 19 gaps and the joint checkpoint overlay |
| [docs/architecture/evolution.md](architecture/evolution.md) | As the baseline | The nine architectural evolution obligations |
| [docs/architecture/findings.md](architecture/findings.md) | All open | The 52 findings and 19 gaps in summary, with the obligation and closing evidence for each |
| [docs/architecture/investigations.md](architecture/investigations.md) | As the baseline: proposed, not dispatched | Engineering investigation briefs |
| [docs/architecture/readiness.md](architecture/readiness.md) | As the baseline | Readiness and authorization, and the acceptance and experiment gates of 11 Dec 2026 |
| [docs/architecture/candidate-scope.md](architecture/candidate-scope.md) | Not granted | The candidate E0 authorization envelope |
| [docs/architecture/owner-directions.md](architecture/owner-directions.md) | Owner direction | The owner-reviewed directions of 11 Dec 2026 |
| [docs/architecture/working-environment.md](architecture/working-environment.md) | Owner direction, by A-003. Roadmap placements progressive; scenarios unexecuted; no ADR promotion | Ships, Voyages within them, scoped working roots, resource continuity, pages, discovery, human execution and terminals: WE-01 to WE-08, WE-F01 to WE-F09, WE-T01 to WE-T13 |
| [docs/architecture/packages/01-consolidation.md](architecture/packages/01-consolidation.md) | Proposed reasoning; the ledger decides | Package 01: system and domain foundations |
| [docs/architecture/packages/02-engine.md](architecture/packages/02-engine.md) | Proposed reasoning; the ledger decides | Package 02: Engine and durable state |
| [docs/architecture/packages/02.1-persistence.md](architecture/packages/02.1-persistence.md) | Proposed reasoning; the ledger decides | Package 02.1: persistence, transactions and historical integrity |
| [docs/architecture/packages/02.2-communication.md](architecture/packages/02.2-communication.md) | Proposed reasoning; the ledger decides | Package 02.2: communication, streaming and synchronization |
| [docs/architecture/packages/02.3-consistency.md](architecture/packages/02.3-consistency.md) | Proposed reasoning; the ledger decides | Package 02.3: collaborative consistency and recovery |
| [docs/architecture/packages/03.1-runtime.md](architecture/packages/03.1-runtime.md) | Proposed reasoning; the ledger decides | Package 03.1: agent runtime and execution hosting |
| [docs/architecture/packages/03.2-coordination.md](architecture/packages/03.2-coordination.md) | Proposed reasoning; the ledger decides | Package 03.2: First mate and crew coordination (A06) |
| [docs/architecture/packages/03.3-context.md](architecture/packages/03.3-context.md) | Proposed reasoning; the ledger decides | Package 03.3: context, memory and working understanding |
| [docs/architecture/packages/04.1-artifacts.md](architecture/packages/04.1-artifacts.md) | Proposed reasoning; the ledger decides | Package 04.1: artifacts and presentation architecture (A08) |
| [docs/architecture/packages/04.2-extensibility.md](architecture/packages/04.2-extensibility.md) | Proposed reasoning; the ledger decides | Package 04.2: extensibility and capability architecture (A14) |
| [docs/architecture/packages/05.1-planning.md](architecture/packages/05.1-planning.md) | Proposed reasoning; the ledger decides | Package 05.1: planning and work architecture (A10) |
| [docs/architecture/packages/05.2-consultations.md](architecture/packages/05.2-consultations.md) | Proposed reasoning; the ledger decides | Package 05.2: living consultations, decisions and authority (A11) |
| [docs/architecture/packages/05.3-verification.md](architecture/packages/05.3-verification.md) | Proposed reasoning; the ledger decides | Package 05.3: verification, evidence and corrective work (A12) |
| [docs/architecture/packages/06-native.md](architecture/packages/06-native.md) | Proposed reasoning; the ledger decides | Package 06: native application architecture (A13) |
| [docs/architecture/packages/07.1-security.md](architecture/packages/07.1-security.md) | Proposed reasoning; the ledger decides | Package 07.1: security, trust and isolation (A15) |
| [docs/architecture/packages/07.2-performance-reliability.md](architecture/packages/07.2-performance-reliability.md) | Proposed reasoning; the ledger decides | Package 07.2: performance, reliability and recovery (A16/A17) |
| [docs/architecture/packages/07.3-observability-testing.md](architecture/packages/07.3-observability-testing.md) | Proposed reasoning; the ledger decides | Package 07.3: observability, Engine Room and testing |
| [docs/architecture/packages/08-delivery-evolution.md](architecture/packages/08-delivery-evolution.md) | Proposed reasoning; the ledger decides | Package 08: delivery, migration and architectural evolution |
| [docs/architecture/packages/f06-architecture-reconciliation.md](architecture/packages/f06-architecture-reconciliation.md) | Proposed reasoning; the ledger decides | F06 Crew Direction architecture reconciliation |
| [docs/architecture/packages/ux-arch01-joint-response.md](architecture/packages/ux-arch01-joint-response.md) | Proposed reasoning; the ledger decides | UX–ARCH 01 joint response addendum |
| [docs/architecture/packages/ux-arch01-reconciliation.md](architecture/packages/ux-arch01-reconciliation.md) | Proposed reasoning; the ledger decides | UX–ARCH 01 interim reconciliation |
| [docs/architecture/packages/reconciliation-proposal.md](architecture/packages/reconciliation-proposal.md) | Proposed reasoning; the ledger decides | Architecture reconciliation proposal v1.0 |

The baseline that applies is *Marlotte Joint Baseline v1.0, UX Supplement 1* (11 Dec 2026, sha256 `ca8b6e5ab9f517b3c9504e3c89b7fe2969cc435227ca4a90b1dd786ea01f60b0`). The archive and its raw evidence stay outside the repository. The files above are its import, and [docs/architecture/README.md](architecture/README.md) names the source of each and what was removed. For a part the import left out, ask for it, and don't reconstruct it from memory or old branches.
