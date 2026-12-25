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
| [docs/fleet/recovery.md](fleet/recovery.md) | Putting an Engine home back on its backup by hand, with no Engine running, and what becomes of the work recorded after it |

[Voyage improvement backlog](voyage-lessons.md) traces the 05-V1 pilot and 05-V2 coordination work to owners, checks and retirement under 05-V2.1. Evidence and proposals grant no authority. Keep this guide out of automatic agent context.

## Product and decisions

| Path | Status | Governs |
|---|---|---|
| [docs/DIRECTION.md](DIRECTION.md) | Accepted, amended by A-003, amended by A-004, clarified by A-007 | Product direction, the first journey, product vocabulary |
| [docs/DECISIONS.md](DECISIONS.md) | Accepted, conflict open (K1), amended by A-003, amended by A-004, clarified by A-007, amended by A-008 | The owner's decisions of 6 to 16 Dec 2026 and the rules that come from them |

## Contracts

| Path | Status | Governs |
|---|---|---|
| [docs/contracts/fleet.md](contracts/fleet.md) | Accepted, conflicts open (K2, K10), amended by A-003, amended by A-004, clarified by A-007 | The Engine's ownership, recovery, worktrees and keeper |
| [docs/fleet/api.md](fleet/api.md) | Accepted, conflicts open (K3 to K7), amended by A-004, A-005, A-006 and A-009, clarified by A-007. A-010 and A-011 govern local pilot implementation under A-013. Promotion pending | The Engine’s wire API, quality targets and crate boundaries |
| [docs/contracts/app.md](contracts/app.md) | Accepted, amended by A-003, amended by A-004, clarified by A-007 | The app and workspace |
| [docs/contracts/agents.md](contracts/agents.md) | Accepted, amended by A-001, A-003 and A-008, clarified by A-007 | Crew, assignments, work for the person, and agents building the product |
| [docs/contracts/first-mate-communication.md](contracts/first-mate-communication.md) | Accepted, 16 Dec 2026, by A-008 | How First mate briefs the person and brings decisions, in the app and as the crew role, across providers |
| [docs/contracts/component-interchange.md](contracts/component-interchange.md) | Accepted, clarified by A-007 | The component interchange format: media, plugin views and shared states |
| [docs/contracts/runtime-themes.md](contracts/runtime-themes.md) | Accepted, amended by A-004, clarified by A-007 | Runtime themes and packs |

## Design and UX

[docs/design/authority.md](design/authority.md) decides which design source wins and holds the status of every design spec. This map does not repeat it.

| Path | Status | Governs |
|---|---|---|
| [docs/design/authority.md](design/authority.md) | Accepted | Design precedence, and the status index of every spec |
| [docs/design/design-ledger.md](design/design-ledger.md) | Accepted, the record | Every design amendment, ruling and open question |
| [docs/design/principles.md](design/principles.md) | Accepted owner direction. [V2 settled](#settled) | The owner's design principles, with the disagreements still to settle |
| [docs/design/editorial-restraint-amendment.md](design/editorial-restraint-amendment.md) | Accepted, permanent amendment of 10 Dec 2026 | Product language, interface copy and composition, and engineering autonomy (§27) |
| [Workspace refinements](design/workspace-refinements.md) | Owner directions and regression cases, design ledger v23 | PR05 and Study 06. Presentation treatments remain candidates. Ship Design Library awaits a dedicated study. |
| [Desktop composition](design/desktop-composition.md) | Engineering guidance applying design ledger v25 to v28; decides nothing | How the desktop app's shell and Voyage overview reach the approved target, in which pull request, and what stays open |
| [Goal to result](design/goal-to-result/README.md) | Proposed | A clickable design, with sample data, for giving First mate a goal, approving the plan, following the work and accepting the result or sending it back |
| [Planning for more than the happy path](design/planning-depth/README.md) | Proposed | How First mate plans for what goes wrong, with a paper test on three goals and a prototype of the plan. The lists, the checks and the instructions are built |
| [Files and other live blocks in a Page](design/page-blocks/README.md) | Proposed | A clickable design, with sample data, for showing a Ship's file in a Page with its lines, changes, suggestions and branch, and which other live blocks to add |
| [Decisions](design/decisions/README.md) | Proposed | A clickable design, with sample data, for finding, making, changing and keeping up a Ship's decisions |
| [Any agent](design/any-agent/README.md) | Proposed | What Claude Code and Codex can each do for a conversation, the one boundary both sit behind, and the order of the work |
| [A role's page](design/role-setup/README.md) | Proposed | A clickable design, with sample data, for setting up a crew role: its look, its brief, what it may do, and what makes it review something |
| [Conversation composition](design/conversation-composition.md) | Owner-approved direction, design ledger v24 | Shared alignment, composer placement, reading, feedback, rhythm and comparative evidence. Execution activity styling is separate. |
| [Art direction and visual coherence](design/art-direction/Marlotte-Art-Direction.md) | Accepted direction, 14 Dec 2026, design ledger v22 | AD01–AD08 govern curated artwork and freedom to mix packs. Six comparison images are evidence only. |
| [docs/design/craftsmanship-addendum.md](design/craftsmanship-addendum.md) | Accepted, owner-approved direction of 12 Dec 2026. Its specimen dimensions are candidates, and its rank against R03 is unsettled | Typography, alignment, legibility, crew framing, composition, disclosure and coherence (DC01 to DC09), and the visual checks every UX review runs (DC-A01 to DC-A11) |
| [docs/design/product-terminology.md](design/product-terminology.md) | Accepted, amended by A-004 and A-008. [V2 settled](#settled) | The words the interface uses |
| [docs/design/components.md](design/components.md) | Accepted | Which shared components exist, are planned or are only specified |
| [docs/design/ux-review-workflow.md](design/ux-review-workflow.md) | Accepted | When a change needs a UX review, and how to get one |
| [docs/design/reviews/](design/reviews/) | Evidence | Past UX review records |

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
| [scripts/check-packed-files](../scripts/check-packed-files) | Checks that the desktop app packs every file it can load. `scripts/check-engine-deps` runs it. Its header lists what it cannot see |
| [scripts/check-limits](../scripts/check-limits) | Holds files and functions to [limits.json](../limits.json). Its header lists what it cannot see |
| [scripts/check-native](../scripts/check-native) | Runs the four short checks of the app against a real Engine, and names each result |
| [scripts/heavy](../scripts/heavy) | Runs one heavy command at a time across the worktrees on a Mac |
| [scripts/lane](../scripts/lane) | Gives a build the heavy turn, and a walk of the app a place beside it |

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

For historical links to V2, see [Settled](#settled).

Each row names an unresolved decision, missing source or implementation gap. Clarifying the current requirement does not close a finding. See the [amendment rules](amendments/README.md). A change that touches the behaviour in a row says so in its change note. An accepted amendment moves its row to Settled below, and each maintained specification it changes states the rule and links the decision.

| ID | Where | What disagrees | Until it is settled |
|---|---|---|---|
| K1 | [Specification](DECISIONS.md#rust-with-a-fast-loop-from-data) | The owner is reviewing the app's UI stack. The earlier stack preference is historical. D-01 remains open. | Don't reopen or act on the stack question. Keep Engine work independent of any shell. |
| K2 | [Specification](contracts/fleet.md#keeper-and-recovery) | The owner accepted the behaviour, not a verbatim port: agents survive a restart and replay from the last committed output. | Build the behaviour. Classic's acknowledge-before-commit and its lost spool do not carry over. |
| K3 | [Specification](fleet/api.md#quality-targets) | The guarantee does not hold today. An acknowledged report can be lost and its number reused. | Treat it as a known defect, and don't build on the guarantee. Fixing the code to meet the guarantee needs no addendum. It does need an authorization that covers it and an independent review. |
| K4 | [Specification](fleet/api.md#idempotency-and-receipts) | Owner direction: consequential retries are deduplicated durably, and an expired ordinary retry is refused. | The change that implements it carries the addendum. |
| K5 | [Specification](fleet/api.md#caller-and-permissions) | Pre-dispatch refusals lack receipts and refusal recording is best effort. Owner direction: consequential mutations, access and authenticated refusals leave receipts, ordinary reads need not, and the refusal flood is bounded. | As K4. |
| K6 | [Specification](fleet/api.md#caller-and-permissions) | Owner direction: running as the same user is not authority. | As K4. |
| K7 | [Specification](fleet/api.md#reading-events) | Planned: a typed refusal for an incompatible cursor. | As K4. |
| K8 | Joint baseline, WS1 PROP-3: the Engine's identity | Not decided: `engine_id` with an epoch, or a lineage record. | Don't freeze the Engine's identity on the wire. Work that needs it stops and asks. |
| K9 | Joint baseline, gap G12: missing sources | The formal ADRs (ADR-001 to ADR-066), the DOM, DT, A01 and A02 records, the INV reports and the stage 4 to 6 sources are in no archive this map can cite. A recovery search on 12 Dec 2026 covered the local archives, every branch of the related repositories and the local session stores, and found none of them. They are cited only, in the baseline's own documents. | Formal ADRs govern until amended, but their text is missing. If a change depends on one, say so in the change note and ask. Don't reconstruct it. |
| K10 | [Specification](contracts/fleet.md#worktrees) | [A-003](amendments/A-003-working-environment.md), WE-F09: a Ship may bind selected directories of a repository, and a selected directory implies no access to its parent, its siblings, Git metadata or history. A worktree of the whole repository for each Voyage gives the holder all of them. | Unchanged for a Ship that binds whole repositories. For selected directories, settle it by amendment at slice planning, with the root binding, containment and Git access decisions the addendum leaves open. Until then a whole-repository worktree must not stand in for containment of a selected-directory root. |

## Amendments

Each proposed or accepted amendment, from the day it is written. See [docs/amendments/](amendments/README.md).

| Path | Status | Changes |
|---|---|---|
| [docs/amendments/A-001-classic-isolation.md](amendments/A-001-classic-isolation.md) | Accepted, 12 Dec 2026. Its mechanisms are unvalidated candidates | docs/contracts/agents.md: agents Marlotte starts inherit nothing from Armada Classic |
| [docs/amendments/A-002-e0a-v1-scope.md](amendments/A-002-e0a-v1-scope.md) | Accepted, 12 Dec 2026. The envelope it narrows stays not granted | docs/architecture/candidate-scope.md: E0-A V1 is the feedback-domain comments only |
| [docs/amendments/A-003-working-environment.md](amendments/A-003-working-environment.md) | Accepted, 12 Dec 2026. Its roadmap placements are progressive direction, its scenarios are unexecuted, and it authorizes no implementation | Adds docs/architecture/working-environment.md, the one specification of Ships, scoped working roots and resource continuity. Points DIRECTION, DECISIONS, the app, agent and Fleet contracts, and the joint delivery, evolution, decision ledger and candidate scope files to it |
| [docs/amendments/A-004-engine-terminology.md](amendments/A-004-engine-terminology.md) | Accepted, 13 Dec 2026 | Engine in engineering and product language. Compatibility identifiers stay literal |
| [docs/amendments/A-005-qualified-reads.md](amendments/A-005-qualified-reads.md) | Accepted, 14 Dec 2026 | Isolated qualified resume, exact evidence resolution, disclosure and staged recovery. K3–K8 remain open. |
| [docs/amendments/A-006-protected-interaction.md](amendments/A-006-protected-interaction.md) | Accepted, 14 Dec 2026 | One authenticated text intent, physical interruption and authorized observation. No v1 or Q2 extension |
| [docs/amendments/A-007-documentation-governance.md](amendments/A-007-documentation-governance.md) | Accepted, 15 Dec 2026 | Direct current wording, number allocation and Ship terminology. Preserves both original A-005 records by title, date and revision. The V2 hold at acceptance was lifted in [05-WS1-E3.2](#settled). |
| [docs/amendments/A-008-first-mate-communication.md](amendments/A-008-first-mate-communication.md) | Accepted, 16 Dec 2026 | The First mate communication contract, Mission as a product concept, and the owner's dogfooding and interim desktop rulings. K1 stays open |
| [docs/amendments/A-009-voyage-journal.md](amendments/A-009-voyage-journal.md) | Accepted, 16 Dec 2026 | docs/fleet/api.md: the Voyage journal's retention for the Voyage's life, durable deduplication for `voyage.record`, the `voyage.read` and `voyage.write` permissions, migration safety and `fullfsync`. K3, K4 and K6 stay open |
| [docs/amendments/A-010-crew-messaging.md](amendments/A-010-crew-messaging.md) | Proposed for general acceptance. Governs local pilot implementation under A-013 decision 2, subject to A-011. Owner ruled CM1 to CM9 on 17 Dec 2026. P1 to P6 remain | The `crew_messaging` pilot build only: role registration, per-role keys and the owner token, the credential headers, conversations, per-reader events, schema 5, and the verified `upgrade` and `rollback` |
| [docs/amendments/A-011-delegated-authority.md](amendments/A-011-delegated-authority.md) | Accepted by the owner, 17 Dec 2026. A-013 decision 2 supersedes deferral for local pilot implementation only. Wider guarantees await A-010 acceptance and promotion | Delegated authority, role defaults, owner channel and schema 7. The implementation gap described in the amendment is historical. See [the API](fleet/api.md#crew-authority) for current scope |
| [docs/amendments/A-013-messaging-only-crew.md](amendments/A-013-messaging-only-crew.md) | Accepted, 22 Dec 2026, decisions 1 and 2 for local pilot implementation only. Decisions 3 through 6 remain open. A-012 is allocated on another branch | The `crew_messaging` pilot build only: a previewed, atomic messaging-only limit for a role nobody has held, an owner post held to the session shown, and how a running Claude or Codex session claims a role, receives and answers |

## Settled

Conflicts closed by an accepted amendment.

| ID | Closed by |
|---|---|
| V1 | [A-004](amendments/A-004-engine-terminology.md) supersedes Fleet as the engineering name |
| V2 | Study 04-C’s A-005, *Current documentation and Ship vocabulary* (13 Dec 2026, `2e5d410`), recorded closure of the glossary conflict. [A-007](amendments/A-007-documentation-governance.md#why) preserved that decision pending independent UX reconciliation. With [UX review complete](design/authority.md#ship-vocabulary-review), Architecture and the owner confirmed closure on 15 Dec 2026 under 05-WS1-E3.2. The [glossary](design/product-terminology.md#product-vocabulary) uses Ship for the persistent environment and Voyage for optional work within it. |

## Architecture specification

| Path | Status | Governs |
|---|---|---|
| [docs/architecture/README.md](architecture/README.md) | Installed 12 Dec 2026. A-007 clarifies governance. Each source retains its status | The joint architecture baseline in this repository: what it holds, where each file came from, how it is versioned and amended |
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
