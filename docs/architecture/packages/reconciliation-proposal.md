> Imported from `Marlotte_Architecture_Reconciliation_Proposal_v1.0.md` in *Marlotte Joint Baseline v1.0, UX Supplement 1* (archive sha256 `ca8b6e5ab9f517b3c9504e3c89b7fe2969cc435227ca4a90b1dd786ea01f60b0`).
>
> - Source sha256: `d76e8a3939cb71815f955e7c05763bb7d09258a32c4339665bf1f6476b687715`
> - Import: curated (named lines redacted, body otherwise byte-identical)
> - Removed: lines 35, 36, 44: provider authentication wording and the external review document's attribution made neutral
> - Status on import: proposed reasoning; the ledger decides

# Marlotte — Architecture reconciliation proposal v1.0
2026-12-11 | Candidate only | Companion to the 52-finding response register

## Substantive disagreements and amendments

1. F-ARCH-04 / D-02 / AM-T2: Claude's lack of provider reattach is a reason to preserve original stdio, not a reason to discard the independent keeper. A surviving keeper can replay observations after Engine restart. Compare minimal detached keeper with in-Engine supervision plus drain. Measure implementation coupling, lifecycle cost, orphan handling, spool bounds and restart survival. Preserve P03.1-R02; AM-T2 not accepted. If in-Engine wins, explicitly authorize temporary deviation and disclose interruption semantics. No automatic retry after uncertain effects.
2. F-ARCH-09 / G08: reject deferral until second human. Agent and reviewer grants, untrusted renderers and provider disclosure are real boundaries. Minimal enforcement may be simple scoped queries, source-linked derived items and conservative cache invalidation; no universal dependency graph required. Independent authorized publications have their own policy; revocation cannot recall already disclosed data.
3. F-ARCH-11 / F-PROV-04: admission reservations, bounded turns/time/concurrency and local enforcement are hard controls; monetary estimates are not exact caps. Unknown consumption reduces admission headroom; stop escalation and reconciliation required. No claim of provider-side guaranteed spend ceiling.
4. F-UX-03/06: cited return briefing is a key differentiator, not the only product hypothesis. Test reorientation and cross-harness collaboration against plain harnesses plus notes. Citations must support claims, not merely resolve. Preserve missing-history disclosure, uncertainty and original dissent.
5. F-UX-05 / D-06: first-run setup and living consultation are different use cases. Reduce initial UI complexity without losing exact basis, partial response, idempotency and material-change reconciliation. UX decides presentation and onboarding.
6. F-ARCH-05 / AM-T1: use typed commands and per-subject revision checks first; defer general change-set composition until needed. Atomic invariants cannot wait for measured conflicts. Proposed sequencing clarification only, not supersession.
7. DA-01: accepted web-first direction; provisional Tauri per owner, Electron/Hybrid fallbacks retained. No untrusted HTML before H1–H10 pass on deployable shell. Bring H/U feasibility forward; no private API dependency assumed. Do not delete GPUI branch until migration decision. Formal amendment proposed, not accepted ADR.
8. F-PROV-03: authority revocation is immediate at Engine; observed process termination and reconciled effects separate. No claim that killing a process group or checking a diff proves all external effects ceased.

## Revised candidate delivery sequence

No infrastructure-only product phase; small disposable risk probes are prerequisites, not production authorization. Each slice has a user outcome and protected entry/exit gates. S1a/S1b split if needed; not separate permanent services. Later features remain target capabilities, not initial requirements.

| Slice | User outcome | Entry prerequisites | Exit evidence / findings |
|---|---|---|---|
| S1 — Honest living conversation | One Voyage, one crew, durable streaming, quit/reopen with draft and last confirmed state | Authenticated grants, bounded receipts, cursor lineage, safe local execution/credential isolation, minimal shell ACL; keeper decision based on spike; provider mode terms | Spoof denied, lost ack dedup, auth failure not success, Engine restart reconciled, actual shell keyboard/VoiceOver, backup/restore before update; F-ENG-01–08, F-PROV-01/02, F-UX-10/12/14 |
| S2 — Return and collaborate | Two crew can work and independently challenge a pinned result; return briefing and corrective follow-up | S1 gates, resource claims, admission budget, bounded activation, reviewer-specific context/disclosure | 21-day synthetic return with supported claims, real comparison with plain harness, independent review provenance, partial findings, First mate unavailable, late result, no clobber, loop stopped; F-ARCH-09/11/12, F-UX-03/04/06/07 |
| S3 — Rich collaborative work | Explore interactive artifact, respond to living consultation, verify exact revision | Early H/U probes resolved; full artifact adversarial suite passes before untrusted code; independent presentation and mediated action contracts | H1–H10, shipped-shell U1–U7 as applicable, editor/AX, revision change during answer, renderer failure preserves draft, correction and re-verification, revocation; F-SEC-01–03, F-UX-05/08/09/13 |
| S4 — Partial delivery | Plans with meaningful partial fulfillment, independent views and same-Engine cross-Voyage references | Actual producer/consumer need, revision-pinned evidence and applicable grants | Exception not fulfillment, scoped regression, independent view resource bounds, organization undo does not undo effects; G01/G04/G07/G15/G19 |
| Later | Federation, installed extensions, advanced spatial composition | Explicit owner direction, canonical ADR-021 reconciliation, real demand and validated isolation | Two-authority partial commitments, lost ack, receiver policy, extension lifecycle; no global transaction or ambient grants |

S2 cross-harness is conditional on authorized live provider probes; deterministic fixtures can validate plumbing but not model quality. If live access unavailable, report that gate blocked, do not substitute fake success. Basic artifact references and safe static previews can appear earlier. Final framework selection should precede substantial irreversible migration, with full adversarial regression before artifact release. Product kill/rethink criteria jointly agreed with UX, not solely return-after-absence.

## Investigation work orders (proposed; no dispatch)

| Workstream | Scope | Evidence and decision |
|---|---|---|
| INV-A01-003 | Classic keeper extraction and minimal competing host; updater supervision; reuse dependency inventory | Exact commits, build/test logs, kill Engine while keeper survives, replay/ACK-after-commit, bounded spool, escaped descendants, orphan sweep; D-02, AM-T2 |
| P02-INV-001 | Reproduce E-1–E-12 where applicable; authenticated principal and replay scope, cursor lineage, receipts, bounded retention, backup/restore, migration compatibility, attachment publication, mixed workload | Scratch home tests, before/after DB sizes, crash points, backup manifest and restore, old binary compatibility; power-loss claim separate; S1 gate |
| P03-INV-001 | Versioned Claude/Codex adapter capability matrix; offline fixtures and schema; controlled read/write/egress canaries; authentication mode subject to provider terms; reattach vs resume; revocation, budgets, review context | Preserve E-F1/F3/F4/F4b evidence; E-P1/P2/P6/P7/P8/P10 remain unauthorized paid probes. Record unsupported and unknown, not inferred capability. P03.1-R01 remains unreviewed |
| Frontend validation | H1–H10 and U1–U7 from external review document 11; shell ACL, artifact origin/IPC/egress/storage, editor/IME, accessibility, focus, motion, memory, fallback comparison | Early minimal spike, then shipped-shell regression; no private preference presumed deployable; Electron and Hybrid evidence before final selection; D-01 |
| Integrated validation | G01–G19, UX-01–42, F06, UX–ARCH01/02, ARCH–UX03; map scenarios to slice gates; test deterministic infra separately from provider behavior and UX | Evidence by exact revision, fault model, workload, actual outcome and limitations. Include independent reviewer becomes implementer, partial review, permission-aware briefing, uncertain effects; no gap closure without evidence |
| Source recovery | Canonical ADR-001–066, DOM/DT, missing INV and UX handoffs, source authority and manifests | Preserve original frozen packet, correct manifest for planning README/index, quiz count, stale GPUI and authority wording; reconcile canonical wording before formal promotion |

Claude already performed useful scratch probes; request underlying logs/reports before repeating. Do not run against live homes, spend money, or change production without separate authorization. Record commands, environment, exact commit, expected/observed results, artifacts, limitations and reviewer attribution. Separate verified source, verified runtime, reported engineering, documentation, inference, proposal and unknown.

## Owner decisions — focused, not blanket approval

Already recorded in external review document 09, §4c: D-01 provisional Tauri with fallback, D-07 provider authentication subject to provider terms, D-08 no paid probes now, D-09 14/20. Preserve these as reported owner answers; do not reopen unless owner requests. No paid probes or production implementation authorized.

- D-02: retain independent host target and compare minimal keeper vs in-Engine first (recommended); alternative accept temporary in-Engine deviation with drain and explicit extraction trigger; defer final topology until evidence. Do not silently accept AM-T2.
- D-04: single-Engine initial delivery, retain federated target (recommended); alternative prioritize federation early. Original ADR-021 remains in force, AM01 proposed; formal reconciliation later.
- D-03/D-05/D-06/D-10: refer to independent UX response: personas/configurable capabilities, advanced spatial deferral, onboarding vs living consultation, places/terminology. Architecture recommendation is not owner ruling.
- Sequencing AM-T1: simple revision checks plus typed commands first, atomic groups where invariants require, general change-set composition later (recommended); formal amendment pending.
- Revised S1–S4: accept as joint reconciliation candidate, not implementation authorization; alternative retain Claude sequence unchanged or revise after UX response.
- P03.1-R01 and P04.2-R01: keep unreviewed/unresolved until applicable evidence; no need to force a decision now.

## Joint reconciliation protocol

Send same unchanged Claude report to UX and architecture; retain independent responses. Compare finding IDs, concern agreement vs solution agreement, severity and gate changes. Preserve original assessments and dissent. Reconcile only consequential differences, especially product value, supervision, review timing, onboarding and trust. Obtain post-baseline supplement assessment from Claude if useful; do not assume it was reviewed. Assign named investigation ownership and acceptance evidence; update source manifest and canonical decision trace. Owner explicitly authorizes bounded production slice only after applicable gates. Future nonblocking gaps can remain open. All 19 gaps, F06, UX–ARCH01/02 and ARCH–UX03 retained; no ADR promotion or gap closure.
