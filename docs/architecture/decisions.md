> Imported from `02_DECISION_LEDGER.md` in *Marlotte Joint Baseline v1.0, UX Supplement 1* (archive sha256 `ca8b6e5ab9f517b3c9504e3c89b7fe2969cc435227ca4a90b1dd786ea01f60b0`).
>
> - Source sha256: `51910c94bc6319d94b9fd7e648d90b7b101550df28b1986f086bcd932e398eeb`
> - Import: curated (named lines redacted, body otherwise byte-identical)
> - Removed: line 93: the provider authentication mode and the external review document's attribution made neutral
> - Status on import: each decision keeps the ledger's status

# Marlotte — Conceptual architecture closeout
v1.0 | 2026-12-11 | Review-direction closeout, not canonical ADR baseline

All eight packages and 21 study areas explored. P08-R01–04 accepted by explicit owner response. Production implementation is NOT authorized. Frozen Claude review remains unchanged; no findings received or inferred. Current conversation owner responses govern review status, not stale handoff labels. No repository or runtime tests conducted for this closeout. Original ADR wording and complete UX sources remain missing.

# Current decision register — review snapshot 2026-12-11
This is a supplemental status ledger, not canonical ADR wording. Latest explicit owner review overrides stale status labels in bundled handoffs; conflicts in substance must be reported, not silently resolved.

## Original ADRs
A01 ADR-001–024: agreed directions, original qualifications retained. A02 ADR-025–066: seven accepted (026,027,028,029,030,032,036); remaining 35 proposed. Exact original wording and original register not bundled; request it before canonical reconciliation. ADR-021-AM01 proposed formal amendment only: authorized autonomous cross-Engine coordination and explicitly delegated direct management accepted separately as target capabilities; original ADR-021 remains intact. No protocol validated.

## Separate review directions (accepted unless marked otherwise)
- P01-D01–04: mediated domain-aware artifacts; meaningful history; semantic-boundary concurrency; selective proactive formalization.
- P02.1-R01–04: transactional state and explicit immutable history; one SQLite DB per Engine initially; consistent local backups with configurable off-host protection; strong authoritative durability with differentiated working-state guarantees.
- P02.2-R01–04: typed scoped subscriptions/shared projections; responsive provisional streaming and durable checkpoints; cached reading and durable drafts; capability-scoped degradation across independently connected Engines.
- P02.3-R01–04: consequence-sensitive optimism with authoritative confirmation; deterministic plus bounded intelligent reconciliation; typed change sets with explicit review and atomic boundaries; scoped restriction and reconciliation of uncertain external effects.
- P02-D01–06 remain proposed (see Engine handoff).
- P03.1-R01 provider integration UNREVIEWED; R02 independent supervised host, selective Classic reuse subject to evidence; R03 workload-appropriate isolation with enforceable protected boundaries; R04 capability-aware interruption and reconciliation before unsafe repetition.
- P03.2-R01–04: bounded strategic adaptation; event-driven bounded activation with justified scheduled reassessment; contextual projections with durable consequential assessments where needed; bounded intelligent overlap assessment with independence and resource claims.
- P03.3-R01–04: selective retained understanding/on-demand assembly; authority-first typed retrieval with evidence-driven semantic indexing; dependency-specific reassessment and permission-aware derived information; provider-independent reorientation with capability-aware session reuse.
- UXA01-R01–02: autonomous cross-Engine coordination with explicitly delegated direct management as advanced capability; incorporate joint amendments as design requirements, not ADR acceptance.
- P04.1-R01–04: typed domain ownership/shared mechanisms; native, composable and sandboxed custom presentations; independent view state with compatible updates and staged incompatible transitions; mediated domain actions and portable content with separate execution trust.
- P04.2-R01 extensibility foundation FURTHER EXPLORATION; R02 sandboxed artifacts and separately governed extensions; R03 validated declarative themes/packs with runtime switching; R04 bounded workspace composition with separate UX exploration.
- P05.1-R01–04: progressive outcome-oriented living plans; lightweight dependencies with stronger revision-aware fulfillment where consequential; requirement-level coverage with acceptance/exceptions; stable activity identity and semantic concurrency with independent execution.
- P05.2: accepted after frozen snapshot; see post-snapshot updates below.
- P05.3 and A13/A15–A21 explored and reviewed after snapshot; see updates below. No new ADRs accepted.

## Latest UX reconciliation (conversation-derived, not original UX files)
F06 addendum bundled. UX–ARCH 02: autonomous specialist collaboration by default, configurable by Voyage, direct independent work initiation within authority; no mandatory First mate approval for substantial work; consequential coordination awareness without central routing. Organization proposals first according to effective policy even if grant permits direct change; temporary synthesis and routine refresh distinct (routine-refresh refinement candidate). Profiles are defaults not grants; configurable progression horizons; profile change does not widen authority or cancel execution. Contextual and dedicated crew/authority management; independent assessments with human direction, contextual defaults and autonomous coordination. Direct communication composition and spatial composition remain open. No gap closure. G01–G19 retained. Interim UX–ARCH 02 crew reconciliation is not final reconciliation (avoid numbering ambiguity).

### Post-snapshot updates (override only stale status statements above)
- P05.2-R01–04 accepted: adaptive consultations with exact response basis and selective reconciliation; scoped delegated determinations preserving assessments and dissent; typed conditional determinations with independent fulfillment and eligibility; explicit supersession and scoped reassessment preserving history.
- P05.3-R01–04 accepted: requirement-scoped verification with immutable runs; consequence-sensitive independence; evolving findings and corrective work preserving historical evidence; scoped reassessment independent of historical acceptance.
- P06-R01–04 accepted: web-first application within native shell (Tauri preferred candidate, not finalized); reference-based independent workspaces and contextual/dedicated inspection; compatible interaction continuity with immediate security enforcement and truthful receipts; production-component Labs with semantic themes, controllable events and native accessibility. GPUI-specific target assumptions require revision; no automatic ADR supersession.
- P07.1-R01–04 accepted: independent authenticated principals/scoped grants; trusted frontend and isolated custom content/mediated IPC; workload-appropriate enforceable isolation; independent trust/disclosure/revocation-aware recovery.
- P07.2-R01–04 accepted: bounded prioritized streaming/incremental projections; explicit budgets/workload-aware admission; scoped degradation/reconciliation-first recovery; evidence-driven workload-specific objectives.
- P07.3-R01–04 accepted: correlated operational records/contextual and dedicated inspection; bounded local-first diagnostics/permission-aware disclosure; deterministic infrastructure, provider behavioral and integrated acceptance testing; production-component Labs with reproducible runtime and fault scenarios.
- ARCH–UX 03 R01 collaborative review is post-baseline: heterogeneous pinned subjects, responsibility-specific execution configuration, reviewer-specific context and disclosure, composable strategy/diversity/independence, original assessments and dissent, partial coverage and resource accounting, bounded critique, targeted reassessment, specialist initiation. Concern acceptance differs from solution selection, correction authorization, completion and verification. No new ADR or gap closure.
- P08-R01–04 accepted: meaningful vertical slices with early technical risk reduction; evidence-driven selective reuse and incremental frontend migration; independently versioned components with verified staged updates and explicit recovery; resolve consequential review findings and establish applicable engineering evidence before authorizing production implementation. P04.2-R01 unresolved; P03.1-R01 unreviewed; ADR-021-AM01 proposed only. Preserve original ADRs and all qualifications. No new ADR accepted.


## Investigation register — proposed coordination, not new authorizations
| Investigation | Scope and evidence required | Decision unlocked |
|---|---|---|
| INV-A01-003 (outstanding) | Current commit inventory; Classic keeper dependency closure, detached survival, replay, cancellation, orphan recovery; updater snapshot and rollback; harmless isolation probes | Retain/adapt/extract versus replace |
| P02-INV-001 (outstanding) | SQLite transaction/receipt/journal, concurrent writers, abrupt attachment failure, scoped cursors, restore lineage, backup consistency, macOS update/rollback | Engine durability and recovery contracts |
| P03-INV-001 (outstanding) | Actual Claude/Codex structured interfaces, delivery versus incorporation, interrupt, reattach, context reconstruction, credential and tool enforcement, specialist initiation and cross-harness independence | Provider integration direction and host boundaries |
| Candidate frontend workstream (coordinate with existing investigations) | Tauri vs retained GPUI proof: restricted IPC, malicious artifact probes, native accessibility, focus, streaming, packaging, crash isolation, actual resource measurements | Framework selection and presentation isolation |
| Candidate integrated validation workstream | Thin Voyage slice, exact revisions, two views, lost ack, review dissent and correction, partial cross-authority commitments, policy change, revocation | Per-slice readiness and gap evidence |

Avoid duplicate experiments: map Claude findings to these workstreams first. Record exact commits, environment, commands, expected/observed outcomes, limitations and evidence classification. Process kill is not power-loss evidence. No paid provider calls or production changes authorized here.

## Decision requests
1. Owner: provider integration direction after feasibility evidence; retain unreviewed until explicit determination.
2. Owner/engineering: smallest extensibility foundation after actual component, artifact and extension use cases; no universal registry presumed.
3. Owner: Tauri selection after comparative proof and migration inventory. Web-first direction already accepted; GPUI-specific assumptions require targeted revision, not silent ADR replacement.
4. Owner: formal ADR-021-AM01 disposition after canonical wording and cross-authority review; preserve original ADR-021.
5. Joint: recover original ADRs, UX handoffs and decision hierarchy; reconcile exact wording and all gaps. No closure from conceptual agreement.
6. Owner: authorize bounded implementation slices only after consequential findings and applicable evidence; defer nonblocking decisions explicitly.

## Next reconciliation phase
Receive unchanged Claude findings; record reviewed snapshot and post-baseline delta separately. UX and architecture independently classify each finding (agree, disagree with evidence, refine, investigate, defer), distinguish concern acceptance from solution selection, and identify severity, affected decisions, evidence, dependencies and owner questions. Jointly reconcile only consequential differences; retain dissent. Assign engineering experiments to existing investigations; establish per-slice prerequisites, evidence and rollback boundaries. Revisit after first integrated slice. Do not wait for every future feature to be specified, but do not bypass protected prerequisites. No new ADR or gap closure here.

## All 19 gaps retained

| Gap | Proposed disposition / contract | Owner | Validation |
|---|---|---|---|
| G01 | Ordinary dependencies lightweight; pin consequential fulfillment; compatible adoption under delegation; material changes trigger reassessment not automatic stop | A06/A10/A12 | Compatible revision adoption and regression while consumer runs |
| G02 | Reopen A01 ADR-021 scope: autonomous cross-authority coordination under explicit grants, no distributed transaction or implicit delegation; existing restriction remains until owner review | A06/A15/A04 | One instruction, two authorities, partial outcomes, revocation and retry |
| G03 | Attention includes opportunities and success; importance, urgency, awareness, involvement and resolution independent | A06/A07 | Group mixed outcomes without hiding findings |
| G04 | Requirement-level acceptance, fulfillment, evidence, exception and downstream reliance distinct; delegated determinations | A10/A11/A12 | Accepted exception does not satisfy nonwaivable prerequisite |
| G05 | Priority, eligibility, assignment, allocation and attempt distinct; partial overlap and intentional independence; roles not processes | A05/A06 | Shared investigation reused without compromising independent verification |
| G06 | Preserve compatible interaction state, pinned discussion, undo and active interaction; stage incompatible presentation updates, never delay security enforcement | A13/A08/A09 | Incoming revision during drag or inspection; removed target retains historical context |
| G07 | Retain expected deliverable binding gap | A08/A10 | Replacement artifact does not inherit verification |
| G08 | Permission checks across retrieval, projection, generation, sharing; distinguish live derivation from authorized independent disclosure | A07/A15 | Revoked access cannot leak through search, metadata or explanations |
| G09 | Retain scale/native validation gap | A13/A16/A19 | Representative large plan and real reconnect |
| G10 | Retain provider feasibility gap | A05/A15 | Unsupported redirect never represented as applied |
| G11 | Clarify native mediation, Engine authority, host enforcement | Joint | Renderer cannot bypass validation |
| G12 | Retain incomplete source coverage | Joint | Recover earlier handoffs before broader alignment claim |
| G13 | Live quiz question, answer and asset revisions; preserve response basis, reconcile stale responses | A11/A08/A09 | Material answer change during consultation |
| G14 | Stable consultation submission identity; independently deduplicate downstream activation and effects | A11/A04/A06 | Lost acknowledgement and retry without duplicate activation |
| G15 | Extensible presentation mediation, lifecycle, independent view state | A08/A13/A14 | Two views, renderer crash, permission denial |
| G16 | Organization via relationships and projections, not copied canonical objects or inherited authority | A06/A10/A13 | Reorganize work without changing ownership or execution |
| G17 | Awareness distinct from acknowledgement, acceptance and resolution; no inferred reading from delivery | A06/A07/A13 | Delivered briefing not treated as read or accepted |
| G18 | Local feedback, submission, commit, observed execution distinct | A04/A09/A13 | Immediate feedback during lost acknowledgement |
| G19 | Organizational undo is new validated intent; external compensation separate | A09/A10/A13 | Undo move while attempt runs |

> Amended by [A-003](../amendments/A-003-working-environment.md): [working-environment.md](working-environment.md) traces WE-01 to WE-08 to P02.3, P03.1, P03.3, P04.1, P06 and gaps G06, G08, G15 and G16. No decision or gap changes status.


F06, UX–ARCH 02 and ARCH–UX 03 additions remain applicable throughout slices; direct specialist initiation, instruction incorporation, late results, compound state, organization proposals first, profiles not grants, permission-aware awareness, review-specific configuration and bounded critique. G12 full source recovery remains open. Final joint reconciliation outstanding.


## Joint checkpoint overlay
The preceding closeout is historical; its next-phase wording and no-findings statement are superseded by receipt and assessment of Claude review and joint concurrence. P07.2 accepted, not pending as UX response states. S1–S4 in 01 replace older candidate sequencing only. D-01 provisional Tauri U1–U4/H10, D-07 provider authentication subject to provider terms, D-08 no paid probes without authorization, D-09 14/20 are reported owner answers in external review document 09, §4c. D-02 compare keeper vs in-Engine; D-03 configurable seven roles; D-04 single Engine initial; D-05 early independent views/manual spatial; D-06 rich reduced consultations; D-10 terminology audit; AM-T1 revision checks plus atomic invariants; JR-01 four slices: joint directions/candidates, not individual submitted quiz answers or formal ADR changes. AM-T1/T2 and DA-01 proposed; ADR-021-AM01 proposed. D-02 topology, P03.1-R01, P04.2-R01, framework selection and exact glossary remain open. Original ADR wording must be recovered before canonical promotion.
