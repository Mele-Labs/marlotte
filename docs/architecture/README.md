# Architecture specification

Specification version: **1.7** (15 Dec 2026, by A-007). Version 1.0 was installed 12 Dec 2026 by the owner's authorization. The files below are imported from the joint baseline, except [working-environment.md](working-environment.md), which an amendment added; the [import manifest](#import-manifest) says where each came from and what was removed.

This folder holds the joint architecture baseline: its decision ledger, evolution obligations, open findings and readiness gates. [docs/SOURCES.md](../SOURCES.md) lists each file with its status. Design and UX keep their own index, [docs/design/authority.md](../design/authority.md), and this folder never repeats it.

## Current architecture

A Ship holds shared resources, Crew, Workspaces and optional Voyages. Working roots can be independently scoped or absent. Binding grants no access. A Workspace arranges views of resources. The [Engine](../contracts/fleet.md) owns shared state. The [app](../contracts/app.md) presents it through the [API](../fleet/api.md). A person can work without a conversation, an agent or a Voyage. See the [working environment](working-environment.md#canonical-model) for the complete model.

The [implementation inventory](../development.md#crates) describes what exists. The shell decision D-01 and [K1–K10](../SOURCES.md#open-conflicts) remain open. Earlier scope tables are snapshots. The E0-A V1 candidate covers feedback-domain comments only. No E0 work is granted. Check the decision ledger for the status of each recommendation.

## Where it comes from

Version 1.0 is *Marlotte Joint Baseline v1.0, UX Supplement 1* (11 Dec 2026, sha256 `ca8b6e5ab9f517b3c9504e3c89b7fe2969cc435227ca4a90b1dd786ea01f60b0`), with the owner's directions of 11 Dec 2026. The archive, the original reviews and the raw evidence stay outside the repository. Each file here names the baseline file it came from, says whether it is verbatim or curated, and says what curating removed.

Importing it promotes nothing. A decision the ledger marks proposed stays proposed, every finding and gap stays open, and the formal ADRs govern until amended (K9 in the source map). The baseline is a candidate for delivery. It authorizes no production work.

## Files

| File | From the baseline | How | Status on import |
|---|---|---|---|
| [joint-delivery.md](joint-delivery.md) | 01_JOINT_DELIVERY | Verbatim | As the baseline |
| [decisions.md](decisions.md) | 02_DECISION_LEDGER | Verbatim. Line 93's provider authentication mode and review attribution made neutral | Each decision keeps the ledger's status |
| [evolution.md](evolution.md) | 03_EVOLUTION | Verbatim | As the baseline |
| [findings.md](findings.md) | 04_FINDINGS, and the gap register in 02_DECISION_LEDGER | Curated: ID, area, severity, status, obligation and the evidence that closes it. No reproduction detail | All open |
| [investigations.md](investigations.md) | 05_INVESTIGATIONS | Verbatim | As the baseline |
| [readiness.md](readiness.md) | 06_READINESS, and the gates and experiments of 11 Dec 2026 | Verbatim. One defect line of the gates made neutral | As the baseline |
| [candidate-scope.md](candidate-scope.md) | The candidate E0 scope of 11 Dec 2026 | Verbatim | Not granted, as it says |
| [owner-directions.md](owner-directions.md) | The owner's decisions of 11 Dec 2026 | Verbatim. One private file name removed | Owner direction |
| [working-environment.md](working-environment.md) | Not from the baseline: the *Working Environment and Resource Continuity Architecture Addendum v1.0* of 12 Dec 2026, added by [A-003](../amendments/A-003-working-environment.md) | Verbatim | Owner direction. Roadmap placements are progressive, every WE-T scenario is unexecuted, and no ADR, finding or gap changes status |
| [packages/](packages/) | Packages 01 to 08, F06, the UX_ARCH01 response and reconciliation, the reconciliation proposal (22 files) | Verbatim. Retrieval notes, library identifiers and provider-terms wording made neutral in ten of them | Proposed. The reasoning behind the ledger; the ledger decides |

The baseline's UX supplement is in [docs/design/joint-baseline/](../design/joint-baseline/). It enters the design authority index only through a design ledger entry. None is recorded yet, so nothing in that folder ranks in the design precedence.

## Import manifest

Both archives stay outside the repository.

| Archive | sha256 |
|---|---|
| *Marlotte Joint Baseline v1.0, UX Supplement 1* (130,946,059 bytes) | `ca8b6e5ab9f517b3c9504e3c89b7fe2969cc435227ca4a90b1dd786ea01f60b0` |
| *Marlotte E0 Owner Decisions and Guidance v1.0* | `20558d616af6743d4533b2d7ed741cfbd79e02aac1079a6b21c463fce1759a90` |

Imported. The sha256 is the file's own, inside its archive. A redacted line keeps every other character of the source line.

| File | Source | Source sha256 | Disposition | Lines redacted |
|---|---|---|---|---|
| `docs/architecture/joint-delivery.md` | `01_JOINT_DELIVERY.md` (UX Supplement 1) | `2cc8c32cbce7bd3907a4cd6568edce95ed45a471fc8e9082c869ad189632b7ba` | Verbatim | None |
| `docs/architecture/decisions.md` | `02_DECISION_LEDGER.md` (UX Supplement 1) | `51910c94bc6319d94b9fd7e648d90b7b101550df28b1986f086bcd932e398eeb` | Curated: named lines redacted | line 93: the provider authentication mode and the external review document's attribution made neutral |
| `docs/architecture/evolution.md` | `03_EVOLUTION.md` (UX Supplement 1) | `e4c0e77d94ee921b3cd5f6a748c928d14ba772e73bf37960318e2f9285a6bcc7` | Verbatim | None |
| `docs/architecture/findings.md` | `04_FINDINGS.md`, gap register of `02_DECISION_LEDGER.md` (UX Supplement 1) | `47274236cc71a25c160e3f20f8a1f7c4b48e49b837e4a53dcf408bb825218d3f` | Summarised | Reproduction detail at lines 150, 246, 248, 262, 264, 270, 294, 358, 470, 476, 480, 486, 492, 494, 502, 508, 510, 518, 526, 534 and 536 replaced by neutral wording; original evidence reduced to its class |
| `docs/architecture/investigations.md` | `05_INVESTIGATIONS.md` (UX Supplement 1) | `708de59bae06c3c882e2ada5595a9bb58accdc8b3506cb0fdfa617d1fde59a6e` | Verbatim | None |
| `docs/architecture/readiness.md` | `06_READINESS.md` (UX Supplement 1) | `4136acab3a475eebaa3d44f765d7ddd4c59fe090719b36434e3f9bedc7e7410c` | Verbatim | None |
| `docs/architecture/readiness.md` | `03_GATES_AND_EXPERIMENTS.md` (E0 decisions) | `4ce5df733b710a671a39b187151ffd46b11fb1831657db9ab0f59bf4f81015fe` | Curated: named lines redacted | line 15: the prior Engine's defect list replaced by a neutral statement |
| `docs/architecture/owner-directions.md` | `01_OWNER_DECISIONS.md` (E0 decisions) | `281154cb0dec580c1c0209c1a5217e4285a4c039bcaa1a3105e8f271de44cefb` | Curated: named lines redacted | line 9: a private proposal file name replaced by a neutral citation |
| `docs/architecture/candidate-scope.md` | `02_CANDIDATE_SCOPE.md` (E0 decisions) | `3ae0c8bfafa876c9a114a6013e4e15f3200d93b5a1e12c76510a9e01033d65bf` | Verbatim | None |
| `docs/architecture/packages/01-consolidation.md` | `Marlotte_Package01_Consolidation_v0.7.md` (UX Supplement 1) | `f1e70b2ef3f6af86987742490e5913d00992fb5850b31765bbf629c7782c52e7` | Curated: named lines redacted | line 81: current-code caller-authentication detail summarised |
| `docs/architecture/packages/02-engine.md` | `Marlotte_Package02_Engine_v0.1.md` (UX Supplement 1) | `208b0d15ac100964841eb99481439141ea9cf68369f6f7c4e01e1b429600bfae` | Curated: named lines redacted | line 8: current-code caller-authentication detail summarised |
| `docs/architecture/packages/02.1-persistence.md` | `Marlotte_Package02.1_Persistence_v0.2.md` (UX Supplement 1) | `eb869d860477ebdf3d0e7d227e7ec9e7d6c5d2f06ed6cc1a84ed65287f4acfd1` | Verbatim | None |
| `docs/architecture/packages/02.2-communication.md` | `Marlotte_Package02.2_Communication_v0.3.md` (UX Supplement 1) | `973a6adc3a92851908cab33785c191b59868c7e8f37870c0d1bce73250845f05` | Curated: named lines redacted | line 47: current-code caller-authentication detail summarised |
| `docs/architecture/packages/02.3-consistency.md` | `Marlotte_Package02.3_Consistency_v0.4.md` (UX Supplement 1) | `a5956be6e63f18143831f38cff7c82be89345d3546dfc7dd0004b371481ffb62` | Verbatim | None |
| `docs/architecture/packages/03.1-runtime.md` | `Marlotte_Package03.1_Runtime_v0.1.md` (UX Supplement 1) | `eb6341360b56445221ced7421ec59781a10f8699a33799da0152fe8e9bb86380` | Verbatim | None |
| `docs/architecture/packages/03.2-coordination.md` | `Marlotte_Package03.2_Coordination_v0.1.md` (UX Supplement 1) | `e098af234e0280363a8b0d0deac14acdb7e11acbad1e8350ab350ba2610232f0` | Verbatim | None |
| `docs/architecture/packages/03.3-context.md` | `Marlotte_Package03.3_Context_v0.1.md` (UX Supplement 1) | `d53bc9fb4826e5d39440225414fff52ce29034819b327895d03b157d8dcaf662` | Verbatim | None |
| `docs/architecture/packages/04.1-artifacts.md` | `Marlotte_Package04.1_Artifacts_v0.1.md` (UX Supplement 1) | `a4858b137fc70731136b0eba56121fb170c0ee7c634b69f47925d8ea7562ab8b` | Curated: named lines redacted | line 6: a private library file identifier |
| `docs/architecture/packages/04.2-extensibility.md` | `Marlotte_Package04.2_Extensibility_v0.1.md` (UX Supplement 1) | `a380605a09e188b9b416936a7b5ce84755446fd08f21e54b0926a3655ea94cba` | Curated: named lines redacted | line 8: retrieval file names and search references |
| `docs/architecture/packages/05.1-planning.md` | `Marlotte_Package05.1_Planning_v0.1.md` (UX Supplement 1) | `947cf2214ac4781f80a06924399ee19697af89d54dc8b5f79c059d9bdff5d2ca` | Curated: named lines redacted | line 6: the word "retrieved" in the source note |
| `docs/architecture/packages/05.2-consultations.md` | `Marlotte_Package05.2_Consultations_v0.1.md` (UX Supplement 1) | `d50f18aec718ae87d45e68652af5bb7da6c74240ac7c41f758400fb4f113c4fb` | Curated: named lines redacted | line 6: the word "recovered" in the source note |
| `docs/architecture/packages/05.3-verification.md` | `Marlotte_Package05.3_Verification_v0.1.md` (UX Supplement 1) | `2ba77c93f3b7781ae72b320987b972ba314c0bf848b7a9f63188dc702b8d4b16` | Verbatim | None |
| `docs/architecture/packages/06-native.md` | `Marlotte_Package06_Native_v0.1.md` (UX Supplement 1) | `71c7b8344b2b41386c57b7a4ef7a22463ce35d7085d5d46fd58b6ce06b6b256f` | Curated: named lines redacted | line 8: retrieval file names and search references |
| `docs/architecture/packages/07.1-security.md` | `Marlotte_Package07.1_Security_v0.1.md` (UX Supplement 1) | `c1d0c87c27f01afb738f3e60ada2996804f8cff2843784df09ee590da1d4a232` | Curated: named lines redacted | line 8: current-code caller-authentication detail summarised |
| `docs/architecture/packages/07.2-performance-reliability.md` | `Marlotte_Package07.2_Performance_Reliability_v0.1.md` (UX Supplement 1) | `a7250018d7639a3355b7c4e583a91d3286859a18badb7bf3e91a8081bb8a0d4b` | Verbatim | None |
| `docs/architecture/packages/07.3-observability-testing.md` | `Marlotte_Package07.3_Observability_Testing_v0.1.md` (UX Supplement 1) | `9e0985ca92c46a4c59ea87f12d392b074d708d7f1d20a1a10a99a9b80a40f9a6` | Verbatim | None |
| `docs/architecture/packages/08-delivery-evolution.md` | `Marlotte_Package08_Delivery_Evolution_v0.1.md` (UX Supplement 1) | `229bc15c03d0bd6a2d3654075df78cdbab83d992080e7fcb0cd3bdde793b6228` | Curated: named lines redacted | line 5: local-handoff retrieval wording; line 53: current-code caller-authentication detail summarised |
| `docs/architecture/packages/f06-architecture-reconciliation.md` | `Marlotte_F06_Architecture_Reconciliation_v0.1.md` (UX Supplement 1) | `e15de5c317170717568df845ce5997854a164c1fd7f3e0ff466cac53b534a5fa` | Curated: named lines redacted | line 4: "user-supplied" made "owner-supplied"; "in the conversation" removed |
| `docs/architecture/packages/ux-arch01-joint-response.md` | `Marlotte_UX_ARCH01_Joint_Response_v0.2.md` (UX Supplement 1) | `89b59ca1eb304144d31c974d2ed98851e9e989a9352780d3102442eba86a215f` | Curated: named lines redacted | line 5: "user-supplied" made "owner-supplied" |
| `docs/architecture/packages/ux-arch01-reconciliation.md` | `Marlotte_UX_ARCH01_Reconciliation_v0.1.md` (UX Supplement 1) | `b80b4c34deceb0ae37c856683204c8560ea17b4035f1a6480360f760f961b6aa` | Curated: named lines redacted | line 8: two private library file identifiers |
| `docs/architecture/packages/reconciliation-proposal.md` | `Marlotte_Architecture_Reconciliation_Proposal_v1.0.md` (UX Supplement 1) | `d76e8a3939cb71815f955e7c05763bb7d09258a32c4339665bf1f6476b687715` | Curated: named lines redacted | lines 35, 36, 44: provider authentication wording and the external review document's attribution made neutral |
| `docs/design/joint-baseline/authority-order.md` | `01_AUTHORITY.md` (UX Supplement 1) | `bf2327fcbe725de856181d6bfdfb0ea49a76e516acf05d188fcc4b5b9cfa0db4` | Curated: named lines redacted | lines 6–15, 17, 18: the first cell (a private archive file name) replaced by "Reference archive, kept outside the repository"; the Use and Qualification cells are kept |
| `docs/design/joint-baseline/implementation-contract.md` | `02_IMPLEMENTATION_CONTRACT.md` (UX Supplement 1) | `9533efe384f746e629ef23b6eeeacc9dbe58cb239c878cc4293d0f097867d848` | Verbatim | None |
| `docs/design/joint-baseline/corrections-and-open.md` | `03_CORRECTIONS_AND_OPEN.md` (UX Supplement 1) | `bc5d917e1ab056f3f0b2bc823173f97cd934cac5db79b39f33a654b6029be6cf` | Verbatim | None |
| `docs/design/joint-baseline/acceptance-register.md` | `04_ACCEPTANCE_SOURCE_REGISTER.md` (UX Supplement 1) | `42a0bb75c1b51858ee202f975f629d58a691b7a84fdef1d20d68ce03c4200d76` | Verbatim | None |
| `docs/design/joint-baseline/investigation-trace.md` | `05_INVESTIGATION_TRACE.md` (UX Supplement 1) | `5466fc50a825b459497e4dbb7817fcb9b230f5c694966f2dfcf306b6a1446fe7` | Verbatim | None |
| `docs/design/joint-baseline/study-register.md` | `STUDY_REGISTER.md` (UX Supplement 1) | `d5706cf4faaa5e1d1b9564eb8155b21cb95fccdaaeb381f211de93d4f7e02717` | Verbatim | None |
| `docs/design/joint-baseline/ux-baseline.md` | `UX_BASELINE.md` (UX Supplement 1) | `61479fcd746b29074f28948dbbd7abbd6193a60aaf5714948b1130c27dd3c64a` | Verbatim | None |
| `docs/design/joint-baseline/reconciliation.md` | `RECONCILIATION.md` (UX Supplement 1) | `e73f6e5d772f4e55989364355e53f99e3ba9843eacc76d20ed5428e2f273b656` | Verbatim | None |
| `docs/architecture/working-environment.md` | `Marlotte_Working_Environment_Architecture_Addendum_v1.0.md` (a single file, kept outside the repository) | `d334059249127734dc4ccf552941c6422580a94f0f81dce422515ae36f1658fa` | Verbatim | None |

Not imported.

| Source | Why |
|---|---|
| Conceptual Architecture Closeout; frozen-index `ACCEPTANCE.md` | Duplicates of 02_DECISION_LEDGER and ux/04 |
| `00_README.md`, `START_HERE_UX_SUPPLEMENT.md`, frozen-index `START_HERE.md` | Rewritten as this README's provenance paragraph |
| Independent adversarial review (text and archive), Architecture Response Register, post-baseline review supplement archive, `07_SOURCE_MANIFEST.sha256`, `CHANGE_MANIFEST.md` and `.csv`, `VALIDATION_UX_SUPPLEMENT.md`, frozen-index `VALIDATION.md`, `SOURCE_MANIFEST.md`, `REVIEW_CHARTER.md` and `review-lab.html`, ux/06 visual inventory | Kept outside. Cited by archive sha256 only |
| The design reference, First mate, frozen review and UX reconciliation archives inside the supplement | Kept outside. [authority-order.md](../design/joint-baseline/authority-order.md) describes each without its file name |
| E0 `04_DEVELOPMENT_WORKFLOW.md` | Superseded by the charter's "Three speeds" |
| E0 `00_START_HERE.md`, `05_REPOSITORY_GUIDANCE_PLAN.md`, `06_SOURCE_MANIFEST.md` and its agent instruction files | Not in the import manifest. Kept outside |
| ADR-001…066, DOM, DT, A01, A02, INV reports, stage 4–6 sources | Not in either archive. K9: blocked on owner exports |

## How it changes

- The imported sources remain frozen. Change the effective specification only by an explicitly owner-authorized [amendment](../amendments/README.md). Update the canonical contracts and this index directly, with links to the decision and preserved source.
- Each accepted amendment raises the minor version (1.1, 1.2) and adds a row to Versions. A new joint baseline raises the major version.
- A finding closes only through an amendment or a change that names the finding and the evidence that closes it.

## Versions

| Version | Date | What changed |
|---|---|---|
| 1.0 | On import | Imported from the joint baseline |
| 1.1 | 12 Dec 2026 | [A-002](../amendments/A-002-e0a-v1-scope.md): V1 in the candidate E0 scope is the feedback-domain comments only. This row was added with A-003 |
| 1.2 | 12 Dec 2026 | [A-003](../amendments/A-003-working-environment.md): adds [working-environment.md](working-environment.md), and joint-delivery, evolution, decisions and candidate-scope point to it |
| 1.3 | 13 Dec 2026 | [A-004](../amendments/A-004-engine-terminology.md) unified the Engine name. Version recorded retrospectively here |
| 1.4 | 13 Dec 2026 | Historical Study 04-C documentation record at `2e5d410`. See [A-007](../amendments/A-007-documentation-governance.md) for its distinct A-005 citation and [Settled](../SOURCES.md#settled) for the subsequent V2 closure. |
| 1.5 | 14 Dec 2026 | [A-005](../amendments/A-005-qualified-reads.md) governs qualified reads. Recorded retrospectively. |
| 1.6 | 14 Dec 2026 | [A-006](../amendments/A-006-protected-interaction.md) governs protected interaction. Recorded retrospectively. |
| 1.7 | 15 Dec 2026 | [A-007](../amendments/A-007-documentation-governance.md) reconciles governance and the Ship model. Imported versions and open findings remain unchanged. |
