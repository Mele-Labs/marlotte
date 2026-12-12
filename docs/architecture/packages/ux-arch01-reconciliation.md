> Imported from `Marlotte_UX_ARCH01_Reconciliation_v0.1.md` in *Marlotte Joint Baseline v1.0, UX Supplement 1* (archive sha256 `ca8b6e5ab9f517b3c9504e3c89b7fe2969cc435227ca4a90b1dd786ea01f60b0`).
>
> - Source sha256: `b80b4c34deceb0ae37c856683204c8560ea17b4035f1a6480360f760f961b6aa`
> - Import: curated (named lines redacted, body otherwise byte-identical)
> - Removed: line 8: two private library file identifiers
> - Status on import: proposed reasoning; the ledger decides

# Marlotte — UX–ARCH 01 interim reconciliation
Version 0.1 | 2026-12-11 | Planning-grounded audit; proposed resolutions

## Governance
P03.1-R02 independent supervised execution host with evidence-dependent Classic reuse; R03 workload-appropriate isolation with enforceable protected-action boundaries; R04 capability-aware interruption and reconciliation before unsafe repetition: accepted. R01 provider abstraction not reviewed, remains proposed. Interim reconciliation approved. Preserve 24 A01 agreed ADRs, seven A02 accepted ADRs, 35 A02 proposed ADRs, four P01 accepted directions, twelve P02 accepted review directions, six P02 proposed decisions. No implied acceptance or supersession. Three P03.1 directions accepted separately.

## Evidence and scope
U1: Marlotte UX reference v1.0 (planning), README.md; sections Authority, Study register, Behavior contract, Visual and interaction contract, Implementation sequence, Acceptance scenarios 1–27. U2: accompanying index.html, fixture, source inspected. V01–V09 planning behavior reviewed; contextual coordination and flexible relationships/collections approved; V09R visual candidate. U2 is local fixture, not native or Engine validation. Earlier full UX handoffs for conversation, quizzes, artifacts, labs and First mate not recovered; do not claim coverage. Architecture sources: A1 Package01 Consolidation v0.7; A2 Package02 Engine v0.1; A3 Package02.1 Persistence v0.2; A4 Package02.2 Communication v0.3; A5 Package02.3 Consistency v0.4; A6 Package03.1 Runtime v0.1. All six inspected as text or relevant excerpts, with current conversation review records overriding stale status labels. No repository, native, provider or browser execution tests. Engineering evidence outstanding INV-A01-003, P02-INV-001, P03-INV-001. No production changes.

## Forward traceability: every planning acceptance scenario
Status C = conceptual coverage, not implemented; G = missing detailed behavioral contract; F = feasibility/validation required. IDs below correspond exactly to U1 scenario numbering; G identifiers refer to proposed gap register.

| UX test | Requirement | Architecture source / contract | Status | Resolution or validation |
|---|---|---|---|---|
| 1 | Switch representation/theme/layout preserving context | A1 presentation independence, A4 shared projections | G | G06 stable view context |
| 2 | Continuous and keyboard resize | A1 presentation instances | F | G06 native interaction test |
| 3 | Move running activity without interruption | A1 work identity, A6 lifecycle | C | Verify operation identity unchanged |
| 4 | Undo organization not external effects | A5 undo | C | New command, no external rollback |
| 5 | Concurrent drafts and compatible merge | A5 semantic concurrency | C | Conflict preserves both intents |
| 6 | Large nested plan focus/history | A4 scoped subscriptions | F | G09 scale and query budgets |
| 7 | Incoming move preserves pinned evidence/reading | A1 anchors, A4 projections | G | G06 stable selection and scroll |
| 8 | Compound failures consolidated without losing findings | A1 findings, A5 scoped recovery | G | G03 attention aggregation |
| 9 | Disconnect retains last state/no duplicate dispatch | A4 offline, A6 recovery | C | Test unknown vs failure |
| 10 | Return after absence explains changes/restores context | A1 reconstructable understanding | G | G03/G06 briefing and resume |
| 11 | Deliverable materializes through shared identity | A1 artifact identity | G | G07 expected-to-produced binding |
| 12 | Delivery distinct from verification | A1 work semantics | C | Verify independent status |
| 13 | Partial acceptance retains deferred requirements | A1 conditional decisions | G | G04 requirement-level acceptance |
| 14 | Shared delay affects only dependents | A1 typed dependencies, A5 eligibility | G | G01 precise readiness |
| 15 | Reject cyclic hard prerequisites | A5 semantic invariants | C | Concurrent edge insertion test |
| 16 | Breaking contract revision retains pinned consumers | A1 revision references | G | G01 compatibility and migration |
| 17 | Conflicting decisions retain scope/authority | A1 governance, A5 reconciliation | C | Scope and authority test |
| 18 | Regression preserves evidence/targeted reassessment | A1 evidence applicability | G | G01/G04 current fitness vs history |
| 19 | Duplicate work assessed semantically | A1 commitments and operations | G | G05 equivalence and consolidation |
| 20 | Shared resource conflict respects capacity | A6 admission | F | G05 actual claims and contention |
| 21 | Suspended source retains established outcomes | A1 lifecycle/history | C | No cascade invalidation |
| 22 | Revocation prevents derived disclosure | A1 authority, A4 scoped access | G | G08 derived information policy |
| 23 | Cross-Voyage concurrent edits avoid inconsistent partial changes | A5 atomic groups, A1 single authority | G | G02 same-Engine atomicity vs cross-Engine coordination |
| 24 | Local decisions not silently global | A1 independent governance | C | Explicit adoption/delegation |
| 25 | Evidence deletion respects retention/dependencies | A1 evidence, A3 GC | C | Authorized gap, no silent substitution |
| 26 | Priority change not silent interruption | A1 intended work, A6 cancellation | G | G05 explicit scheduler semantics |
| 27 | Independent review themes/keyboard/accessibility/reduced motion/real recovery | A1 presentations, A6 recovery | F | G09 native and runtime evidence |

## Reverse traceability and complexity review
| Architecture mechanism | UX justification | Disposition |
|---|---|---|
| Stable identity, revisions, anchors | U1 1,3,7,11,16,18 | Retain; no entity per block |
| Typed commands, receipts, optimistic overlays | U1 4,5,9,15,17,23 | Retain; no generic patch language |
| Immutable history, content publication | U1 7,11,12,18,25 | Retain; no universal event replay |
| Scoped subscriptions and projections | U1 1,5,6,9 | Retain; no general reactive database |
| Independent host and attempts | U1 3,9,12,20,26 | Retain; provider mechanics unverified |
| Commitments, delegation, coordination | U1 14,16,17,19,23,24 | Retain semantics; avoid mandatory separate objects |
| Knowledge formalization | U1 8,10,18,19 | Selective only; no universal knowledge graph |
| Change sets | U1 5,15,23 | Typed groups; no workflow language |
| Custom renderers | U1 Behavior contract sandbox clause | Retain accepted direction; full feature coverage unknown |
| Backup, lineage, authentication | U1 9,22,27 and foundational correctness | Retain even without visible UI feature |
| Cross-Engine sharing | U1 V08A related scope; A01 explicit sharing | No automatic cross-Engine delegation or distributed transaction |
| Fine-grained CRDT, full offline mutation, universal replay, broker | No requirement in U1 | Defer; not current architectural commitments |
| Design/Motion Lab domain ownership | Full UX source missing | Do not implement speculative independent domains before A08/A13 review |

## Gap register (proposed, priority denotes consequence)
G01 P0 A06/A10/A12: capability contracts. Distinguish stable capability, published contract revision, accepted fulfillment, evidence applicability and consumer requirement. Breaking new revision does not silently migrate consumers. Regression can invalidate current fitness of an older pinned fulfillment without rewriting historical acceptance. Evaluate hard gates at dispatch; impact discovery separate. Test two consumers pinned to different revisions, one regression, unrelated work continues.
G02 P0 A06/A09: cross-Voyage coordination. U1 test 23 ambiguous across Engines. Same Engine atomic group only when authorized and invariant requires it; across Engines explicit sharing and independent acceptance, no atomic cross-authority transaction. Expose partial outcomes and unresolved commitments. Test rejection of second independent action, no fabricated global success.
G03 P1 A06/A07: attention and reorientation. Distinguish concern, evidence, affected scope, required decision, authority, urgency, acknowledgement and resolution. Group related issues without erasing provenance; no routine owner gates. Derived briefing freshness and local resume context separate. Test compound failures, duplicate alerts and return after absence.
G04 P0 A10/A11/A12: partial milestone acceptance. Record exact accepted requirement subset, deferred requirements, exceptions, authority, revision and evidence. Consumer readiness uses applicable subset, not milestone label. Non-waivable gates remain. Test partial acceptance, regression and subsequent correction.
G05 P1 A06/A05: scheduling and duplicate work. Distinguish priority, assignment, eligibility, allocation and active attempt. Semantic equivalence requires matching requirements, revision, environment, permissions and evidence; model suggests consolidation, Engine validates claims. Reprioritize pending work without silently stopping active attempts. Test competing resource requests and unknown effects.
G06 P1 A13/A04: workspace continuity. Stable view/subject identity, pinned revision, local draft, focus and scroll anchor, selection, layout, fallback when target removed. No forced focus/scroll. Local preference durability separate from shared state. Test theme/view switch, incoming reorder, keyboard resize and reconnect.
G07 P1 A08/A10: expected deliverable versus produced artifact. Stable expectation links to actual artifact/revision with explicit fulfillment, multiple candidates possible, no silent replacement. Test late artifact, replacement and verification mismatch.
G08 P0 A07/A15: derived disclosure. Source access is not equivalent to summary disclosure; enforce scope during context assembly, projection and sharing. Track provenance where meaningful, invalidate restricted projections and reassess retained summaries; cannot recall already disclosed bytes. Test revoked source with cached summary and cross-Voyage briefing.
G09 P1 A13/A16/A19: scale and native validation. Establish representative plan sizes, graph degree, update rates, focus and accessibility tests; measure GPUI performance, no numerical claims from fixture. Test virtualized outline and local dependency traversal, Reduce Motion and real Engine recovery.
G10 P0 A05/A15: provider feasibility. No verified uniform live redirect, cancellation, reattachment or protected tool enforcement. Capability-aware UX and provider experiments; no provider abstraction acceptance inferred.
G11 P0 joint UX/architecture: authority wording. U1 says native host owns authoritative mutations, permissions, accessibility and state. A1/A4 assign shared domain authority to Engine. Proposed clarification: native host owns presentation lifecycle, local state, accessibility, mediated requests and local capability enforcement; Engine validates and commits shared domain state; execution host enforces local execution policy. Do not assume UX intended a competing authority; obtain clarification.
G12 P1 joint review: source coverage. Retrieve full approved conversation, quiz, artifact, Design/Motion Lab and First mate handoffs; compare exact requirements, not screenshots alone. No complete cross-study alignment claim.

## Prototype source inspection
U2 includes outline, dependencies, milestones, deliverables, decisions, related and history views; scenario selector ordinary execution, scope expansion, concurrent edit, capability regression, disconnected, return after 21 days; local draft, theme toggle, pointer and keyboard resize. Source uses display strings as selected activity keys, hard-coded statuses, local revision counter, in-memory messages and draft; reset reloads. These are fixture shortcuts, not target implementation. Full rerender can replace DOM focus; search explicitly restores focus, not proof of global focus preservation. No native accessibility or persistence tests. Do not use fixture as backend schema or evidence of real concurrency.

## Proposed joint resolution and next steps
Before A06, clarify G11 and adopt G01/G02/G04 as explicit coordination design inputs, not accepted ADRs. A06 covers G03/G05 and scoped delegation. A07 covers G08 and briefing provenance. A08/A10 cover G07. A13/A16/A19 cover G06/G09. P03-INV-001 covers G10. Recover missing UX sources G12 and repeat cross-study traceability before affected packages. Keep final reconciliation. No new universal service required. Use vertical slice: capability producer publishes artifact, independent verifier records evidence, consumer accepts exact fulfillment, regression affects only applicable dependents, First mate groups attention, user returns to preserved context. Test same-Engine and cross-Engine cases separately.

## Review questions
1. Confirm Engine authority / native mediation clarification. 2. Confirm pinned capability fulfillment plus explicit migration and regression handling. 3. Confirm same-Engine atomic groups versus explicit cross-Engine coordination without global atomicity. 4. Confirm attention management and partial acceptance as A06/A10–12 design priorities. All proposed; no acceptance inferred. Provider integration remains unreviewed. Canonical A01/A02 baselines outstanding.
