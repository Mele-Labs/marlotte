> Imported from `Marlotte_Package01_Consolidation_v0.7.md` in *Marlotte Joint Baseline v1.0, UX Supplement 1* (archive sha256 `ca8b6e5ab9f517b3c9504e3c89b7fe2969cc435227ca4a90b1dd786ea01f60b0`).
>
> - Source sha256: `f1e70b2ef3f6af86987742490e5913d00992fb5850b31765bbf629c7782c52e7`
> - Import: curated (named lines redacted, body otherwise byte-identical)
> - Removed: line 81: current-code caller-authentication detail summarised
> - Status on import: proposed reasoning; the ledger decides

# Marlotte — Package 01: System and domain foundations
Version 0.7 | Candidate consolidation | 2026-12-11

## Status and evidence boundary
This is a technical consolidation for exception-driven review, not a formally accepted baseline or implementation specification. A01 has 24 previously agreed directions; A02 has seven accepted and 35 proposed ADRs through ADR-066. No acceptance changes are made here. INV-A01-001 and 002 are supplied engineering reports, not independently reproduced in this study. INV-A01-003 remains outstanding. The exact earlier ADR-025–042 wording is not reproduced here; reconcile against the original register before publishing a canonical baseline. No code or runtime tests were performed.

## System foundations
One logical authoritative Engine per Voyage; one Engine may host multiple isolated Voyages. Native clients may connect independently to multiple Engines. Local, self-hosted and managed profiles share domain semantics. Execution environments are explicit, may be shared with scoped allocations, and may be existing or provisioned. Placement separates hard eligibility, preferences and environment admission. Engine authorization cannot expand environment permissions. Cross-Engine information exchange is explicit, permission-checked and provenance-preserving; no implicit governance or crew delegation. Guided transfer preserves durable identity and reconciles active effects; no transparent process migration or multiwriter authority guarantee. UI, Engine, execution host, provider session and Voyage lifecycles are independent. Host-native supervision is preferred; exact mechanism deferred. Presentation infrastructure is not a domain authority.

## Domain composition
Use typed domain modules, not universal object metadata or a service per concept. Voyage owns purpose and governance; workstreams organize related intended work. Independent Voyages may coordinate through explicit relationships and bounded commitments; direct management requires explicit delegation. Workspace awareness does not imply access or authority. A Voyage may span repositories and other resources. Association is not ownership; archive must not implicitly delete external resources.

| Mechanism | Contract | Non-goal |
|---|---|---|
| Identity and reference | Stable subject identity, explicit authority resolution, typed links | Universal entity table |
| Revision and anchor | Exact historical targets, explicit live targets, unresolved anchors visible | Revision per token or UI event |
| Mutation | Authenticated principal, typed command, preconditions, durable receipt | Generated prose as authority |
| Work | Intended activity separate from operation and attempt | Classic Job as product concept |
| Evidence | Exact material, provenance, scope and applicability | Universal truth score |
| Presentation | Independent instances, mediated capabilities | Renderer as database |

### Collaboration
Conversation identity survives provider replacement. General and contextual discussions share a substrate; origin, subject, focus, reference and result are distinct associations. Contributions are attributable, incrementally constructed, and composed of content and references. A block may reference an independently owned proposal, artifact or decision. Delivery does not imply activation; addressing does not imply confidentiality or authority. Concurrent responses preserve causal relationships and supplied context basis. Mid-response input may be queued, acknowledged, restarted or handled separately depending on provider capabilities. Never claim observation merely from display order. Draft, submitted intent, committed contribution, delivery and activation are distinct. Retry submission using stable identity; independently guard activation. Interrupt construction without erasing committed effects. Corrections preserve historical authorization and evidence, subject to privacy policy. Annotations may acquire optional discussions. No mandatory hidden conversation for background work.

### Work and execution
Objectives express desired outcomes; activities express intended work; commitments establish obligations; responsibility and assignment do not grant authority. Formalize progressively: ordinary questions need no plan activity. Managed operations have meaningful execution contracts and stable identity; attempts identify particular realizations. Provider sessions and processes are replaceable resources. Distinguish domain command resubmission, reattach, resume, retry, new-input execution, correction and compensation. Authorize and admit before start; record observed running and termination separately. Reconcile uncertain effects before unsafe repetition. External idempotency requires actual integration guarantees. Track tool calls at the granularity justified by authorization, recovery and evidence, and disclose provider visibility limits. Execution success, verification, fulfillment and acceptance are independent. Autonomous work stops on exhausted authority/budget, unmet gates, resource unavailability, uncertainty or lack of productive progress; unrelated eligible work may continue. Progress is a projection, not a universal status.

### Knowledge and decisions
Separate claims, observations, findings, assumptions, recommendations and determinations. Assumptions may be scoped reliance relationships; evidence is applicable to a proposition and revision, not intrinsically sufficient. Formalize consequential knowledge selectively, not every sentence. Quiz is a typed deliberation domain with sequencing, alternatives, ranking, selection, delegation and deferral. Alternatives retain stable identity across appropriate revisions; material replacements and composites preserve derivation without inheriting acceptance. Recommendations are attributable; disagreement and consensus do not grant authority. Acceptance pins the reviewed determination and conditions. Distinguish effective direction, implementation constraints, execution gates, pending acceptance, provisional assumptions and exceptions. Deterministic gates enforce objective conditions; subjective assessments require authorized judgment. New evidence can trigger reconsideration without silently superseding a decision. Preserve immutable historical determinations and explicit reaffirmation, withdrawal or supersession. First mate reconstructs working understanding from authorized durable records and attributable retained interpretations; freshness is dependency-specific. Shared knowledge does not imply shared governance.

## Artifact and evidence completion (new proposals)
Artifact identity is independent of content format, renderer, window and originating conversation. Published revisions are immutable; construction is recoverable working state with explicit durability boundaries. Blocks may contain typed content or reference resources. Resources may be owned, imported or external; external references require environment binding and captured version when exact reconstruction matters. A presentation definition is versioned separately where needed; an instance owns transient or explicitly saved interaction state. Multiple instances may inspect different revisions or follow live content independently. Native, composable and custom presentations share resolution and mediated action contracts, not a universal document format. Custom code is untrusted: no ambient filesystem, network, credentials or authority; access and commands must be scoped and validated, with actual isolation guarantees established later. Unsupported renderers preserve content and offer safe fallback where available. A renderer crash must not mutate authoritative content. Annotations retain original revision and semantic anchor; remapping is explicit and unresolved anchors remain visible. Incremental publication must not imply uncommitted dependencies are durable. Export/import uses a dependency manifest with exact versions, disclosure checks, integrity validation and provenance; imported permissions are not inherited. Missing or revoked dependencies are explicit, not silently substituted.

Evidence associations link captured material to claims, requirements or findings with source, revision, environment, method, attribution, relevance and limitations. Distinguish historical inspection, exact content reconstruction and execution reproducibility; do not promise rerun success from captured output alone. Verification runs retain expected and observed results and exact inputs; findings can evolve without rewriting runs. Corrective work and subsequent verification preserve earlier failures. Retention protects required evidence under applicable policy; deletion/redaction must expose resulting gaps without retaining prohibited bytes. Storage and garbage collection must respect retained references and ownership, with policy exceptions explicit.

## Cross-feature composition
| Feature | Owns | Composes |
|---|---|---|
| Conversation | Participation and contributions | References, proposals, artifacts, operations |
| Quiz | Questions, alternatives, sequence and response semantics | Discussions, evidence, determinations |
| Plan | Activities, decomposition and dependencies | Commitments, assignments, execution, verification |
| Verification | Expectations, runs, assessments and findings | Operations, evidence, exact revisions |
| Artifact | Content identity, construction and revisions | Resources, anchors, presentations |
| Design Lab | Candidate design-specific specification and evaluation | Revisions, variants, comparisons, annotations |
| Motion Lab | Candidate motion-specific timing and evaluation | Resources, revisions, playback state, evidence |
| First mate | Coordination and interpretation, not authoritative feature state | All authorized domain projections |
Design/Motion Lab ownership requires reconciliation with the full UX study; this is not verified coverage.

## Adversarial review and recommendations
1. Entity proliferation: distinguish semantics from entities, aggregates and tables. Introduce identity only for continuity, relationships, authority or lifecycle.
2. Revision cost: retain meaningful published revisions and required evidence; checkpoint working state, bound diagnostics, avoid universal historical UI replay.
3. Custom renderer privilege: domain-aware interactive artifacts with mediated data/actions; separately governed installed extensions later.
4. Duplicate truth: retained interpretations are attributed and freshness-aware, never sole authority.
5. Generic framework risk: typed commands and invariants, shared mechanisms only; no universal graph/workflow language.
6. Delivery risk: validate foundations through vertical product slices, not a long infrastructure-only phase.

## Exception review (pending)
A: domain-aware interactive artifacts versus visualization-only or general application platform. Recommend mediated domain access, separately governed extensions.
B: meaningful history versus minimal audit or exhaustive reconstruction. Recommend published revisions, required evidence, meaningful attempts and bounded checkpoints; no universal point-in-time replay guarantee.
C: semantic-boundary concurrency versus serialized editing or universal fine-grained merge. Recommend semantic concurrency, explicit conflicts and selective later text collaboration.
D: selective proactive knowledge formalization versus explicit-only or continuous extraction. Recommend selective, attributable, authority-bounded formalization.
These choices are recommendations until reviewed. They do not accept previous proposed ADRs.

## Register traceability
A01 ADR-001–024: previously agreed direction; retain original wording and qualifications. A02 seven accepted composition directions: independent Voyages, internal workstreams, progressive decomposition, explicit relationships, coordinating Voyages, bounded coordination, workspace awareness. ADR-025–042: earlier philosophy/composition/addressability register; reconcile exact individual statuses and wording against original record. ADR-043–050 proposed: durable conversations; contextual discussions; rich contributions; concurrent causal context; mediated mutations; independent construction/interruption; delivery versus activation; historical meaning. ADR-051–058 proposed: intended work independence; progressive formalization; responsibility/authority; operation/attempt identity; execution granularity; reconciliation; outcome/acceptance; shared conversational/background execution. ADR-059–066 proposed: knowledge/governance; progressive knowledge; scoped evidence/assumptions; typed quiz; recommendations/disagreement; conditional determination; supersession; reconstructable understanding. Preserve DOM-01–59 and DT-01–76 identifiers in source register; no renumbering or implicit supersession. New artifact proposals are unnumbered pending consolidation.

## Candidate validation additions
- Two views of one artifact independently inspect pinned and live revisions; renderer state cannot change content without a validated command.
- Crash during construction: acknowledged content and independent committed effects survive; uncommitted content is not represented as durable.
- Import a revision with restricted dependencies: disclosure is denied or explicit permitted subset is produced; no privilege inheritance.
- Remove or revise an anchored passage: original target remains inspectable where permitted; unresolved remap is explicit.
- Verify wrong build: exact-revision requirement remains unsatisfied even when tests pass.
- Supersede a decision during execution: preserve original authorization and reconcile affected attempts; unrelated work remains eligible.
- Replace First mate provider: reconstruct commitments, decisions, evidence gaps and current applicability without transcript-only truth.
- Concurrent independent activity edits succeed; conflicting protected determinations cannot both commit.
- Delete evidence under authorized retention/privacy policy: dependent assessment exposes gap, not fabricated evidence.
- Malicious renderer attempts ambient access or forged success: deny access and preserve authoritative state.
All are proposed tests, not executed results.

## Current implementation and evidence gaps
Supplied investigations at Marlotte e53ed3b87da5decdfc9f63eba60efedfa8d43f5b and Classic cca89c885f6e266595ba46496d1321fe7467c018 report a portable headless Marlotte Engine, transactional dispatch, SQLite WAL, persisted idempotency, receipts, ordered replay and gap handling. They report no Voyage or agent execution implementation, local Unix socket only, insufficient caller authentication and authorization (detail kept outside the repository), unscoped cursors, no automatic client reconnect, and a potential updater live-home snapshot defect. Classic has candidate keeper, adapters, pools and signed peer mechanisms; reuse, security and provider guarantees are not demonstrated. Prioritize actual authenticated principal enforcement, Engine-scoped cursors, crash-consistent backup, keeper extraction/recovery tests and actual macOS supervision/updater tests. Do not treat worktrees as security isolation. INV-A01-003 remains outstanding; no migration plan is approved.

## Engine package entry (A03/A04/A09)
Compare transactional current state plus immutable revisions and durable change log against event-sourced alternatives. Establish transaction boundaries from invariants, not Voyage size; atomic command receipt and durable notification; idempotency scope/lifetime; Engine identity and cursor epochs; snapshot/replay/gap recovery; client projections and stale state; revision preconditions and semantic conflict handling; resource bytes versus metadata consistency; retention and reference integrity; backup/restore versus app rollback; migration/version compatibility. Evaluate SQLite and existing dispatcher before selecting replacements. Security, recovery and performance remain cross-cutting. No database schema, transport or merge algorithm is selected here.

## Exit and next action
Conceptual A02 exploration complete for review. Formal baseline remains gated on explicit reconciliation of earlier ADRs and the four exceptions. Engine study may proceed using clearly marked candidate assumptions; irreversible implementation choices wait for applicable decisions and evidence. Full UX traceability and canonical A01/A02 handoffs remain outstanding; this document is a consolidation supplement, not a replacement for all prior detailed studies.
