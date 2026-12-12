> Summarised from `04_FINDINGS.md` (52 findings) and `02_DECISION_LEDGER.md` lines 68–86 (19 gaps) in *Marlotte Joint Baseline v1.0, UX Supplement 1* (archive sha256 `ca8b6e5ab9f517b3c9504e3c89b7fe2969cc435227ca4a90b1dd786ea01f60b0`).
>
> - Source sha256: `04_FINDINGS.md` `47274236cc71a25c160e3f20f8a1f7c4b48e49b837e4a53dcf408bb825218d3f`; `02_DECISION_LEDGER.md` `51910c94bc6319d94b9fd7e648d90b7b101550df28b1986f086bcd932e398eeb`; gap priorities from `Marlotte_UX_ARCH01_Reconciliation_v0.1.md` `b80b4c34deceb0ae37c856683204c8560ea17b4035f1a6480360f760f961b6aa`
> - Import: curated summary. Each entry keeps the source's wording for its fields except where this header says otherwise
> - Removed: reproduction detail at source lines 150, 246, 248, 262, 264, 270, 294, 358, 470, 476, 480, 486, 492, 494, 502, 508, 510, 518, 526, 534, 536, replaced by neutral wording; every entry's original evidence reduced to its evidence class (VS, VR, DOC, INF, ENG, UNK)
> - Status on import: all open

# Findings and gaps

The source register opens:

> Original severity and evidence retained in architecture rows; UX position separately attributed. Joint overlay below is candidate disposition, not closure. All findings remain open. Where old slice gates conflict, 01 and 05 govern earlier applicable prerequisites.

Every finding and every gap below is open. A finding closes only through an amendment or a change that names it and the evidence that closes it. The protected source keeps the full records and the reproduction evidence; each entry names its section there.

Fields: area and architecture trace; severity from the original review; status, with the architecture position, the original and candidate gates and the evidence class; the finding; the architectural implication (the architecture response); the outstanding obligation (the joint overlay and the UX position); the evidence that closes it.

## Findings

### F-ARCH-01

- Area: Architecture. Trace: P08
- Severity: Crit / P1
- Status: Open. Architecture position: Refine. Original gate: Block (strategy). Candidate gate: All slices. Evidence class: VS
- Finding: About 10 % of `fleet.md` exists; no domain entities; demonstrated coverage 0
- Architectural implication: Agree low demonstrated coverage; 10% is review estimate not measured product completeness. Target not prerequisite; thin slices.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Small vertical kernel, no infrastructure-only phase; scope percentage refers to reviewed contract not product completeness.
- Closing evidence: Real user scenarios with evidence, not fixture-only coverage.
- Source: `04_FINDINGS.md` § F-ARCH-01 (line 4)

### F-ARCH-02

- Area: Architecture. Trace: G12
- Severity: Major / P1
- Status: Open. Architecture position: Agree. Original gate: Defer (but owed). Candidate gate: Before canonical consolidation. Evidence class: VS
- Finding: ADR-001–066, DOM, DT and the A01/A02 studies are absent from both repos
- Architectural implication: Recover original ADR/DOM/DT texts and manifests; no reconstruction masquerading as original.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Recover original ADR/DOM/DT sources or mark unavailable; no inferred status.
- Closing evidence: Hash and provenance audit, unresolved missing sources listed.
- Source: `04_FINDINGS.md` § F-ARCH-02 (line 20)

### F-ARCH-03

- Area: Architecture. Trace: P02.2/A05
- Severity: Major / P2
- Status: Open. Architecture position: Refine. Original gate: Defer. Candidate gate: S1 onward. Evidence class: DOC
- Finding: Eight identity layers specified; two needed now
- Architectural implication: Avoid eight mandatory fields; distinguish principal, submission, Engine/history and operation/attempt when first needed. Do not conflate process restart and restore.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree on cost; resolution: Conditional. Minimal identity now but stable subject/revision/operation/principal identity wherever needed; no speculative layers.
- Closing evidence: Identity collision, retry, restore and attribution tests.
- Source: `04_FINDINGS.md` § F-ARCH-03 (line 36)

### F-ARCH-04

- Area: Architecture. Trace: P03.1-R02
- Severity: Major / P1
- Status: Open. Architecture position: Dispute. Original gate: Defer (D-02). Candidate gate: Pre-S1 execution decision. Evidence class: INF, ENG
- Finding: Separate supervisor process before a second consumer exists
- Architectural implication: Separate keeper can preserve original Claude stdio without provider reattach. Compare smallest keeper vs in-Engine with drain; no topology amendment yet.
- Outstanding obligation: Dispute in-Engine default; compare surviving keeper, no provider reattach assumption. UX position: Agree on timing concern; resolution: Challenge rationale. Separate keeper owning live stdio may preserve Claude turns without provider reattach. Compare actual update/crash behavior; in-Engine interim only with explicit amendment, drain/defer and unknown reconciliation.
- Closing evidence: Measured extraction cost, Engine kill/reconnect, spool ACK after commit, orphan cleanup.
- Source: `04_FINDINGS.md` § F-ARCH-04 (line 52)

### F-ARCH-05

- Area: Architecture. Trace: P02.3-R03
- Severity: Major / P2
- Status: Open. Architecture position: Refine. Original gate: Defer. Candidate gate: S1 simple; expand on need. Evidence class: INF
- Finding: Typed change sets before any measured conflict
- Architectural implication: Typed commands with revision checks first; atomic groups when invariant demands, not only conflict-rate trigger. General change-set machinery deferred.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Conditional. Expected revision first, preserve conflict drafts and meaningful undo; typed changes deferred only via timing amendment, measure conflict and user cost.
- Closing evidence: Concurrent edits and multi-record invariant tests; measure refusal rate.
- Source: `04_FINDINGS.md` § F-ARCH-05 (line 68)

### F-ARCH-06

- Area: Architecture. Trace: P02.1/P02-D05
- Severity: Minor / P2
- Status: Open. Architecture position: Agree. Original gate: Defer. Candidate gate: S1 minimal. Evidence class: DOC
- Finding: Content store more elaborate than slices need
- Architectural implication: Hashed files or bounded blobs acceptable; immutable publication and backup integrity required immediately; GC coordination when deletion exists.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Conditional. Simple hashed files/rows with consistent publication, retention and pinned revision access; no elaborate store until evidence.
- Closing evidence: Crash between byte publication and metadata, orphan and missing-byte detection.
- Source: `04_FINDINGS.md` § F-ARCH-06 (line 84)

### F-ARCH-07

- Area: Architecture. Trace: P05.1/G01
- Severity: Major / P2
- Status: Open. Architecture position: Agree. Original gate: Defer. Candidate gate: S4 or first consequential dependency. Evidence class: DOC
- Finding: Capability contracts (G01) before a producer/consumer pair
- Architectural implication: Ordinary dependencies first; pinned fulfillment only when actual downstream reliance needs it.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree on timing; resolution: Modify. Ordinary dependencies initially; preserve specific requirement links and revision applicability; introduce capability contracts with actual producer/consumer.
- Closing evidence: Two consumers, scoped regression, nonwaivable prerequisite.
- Source: `04_FINDINGS.md` § F-ARCH-07 (line 100)

### F-ARCH-08

- Area: Architecture. Trace: ADR-021/AM01/G02
- Severity: Major / P2
- Status: Open. Architecture position: Refine. Original gate: Defer (slice 5+). Candidate gate: Later federation. Evidence class: DOC
- Finding: ADR-021 (agreed) vs AM01 (proposed) vs UXA01-R01 (accepted) on cross-Engine work
- Architectural implication: Single-Engine first proposed; preserve original restriction and accepted target separately; no implicit grant from reference.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Conditional. Single Engine initial scope; independent First mates and same-Engine cross-Voyage references remain. ADR-021 governs until explicit amendment; AM01 proposed.
- Closing evidence: Canonical wording recovery then two-authority partial outcome tests.
- Source: `04_FINDINGS.md` § F-ARCH-08 (line 116)

### F-ARCH-09

- Area: Architecture. Trace: P03.3-R03/P07.1/G08/ARCH–UX03
- Severity: Major / P2
- Status: Open. Architecture position: Dispute. Original gate: Defer. Candidate gate: Before restricted data enters any projection. Evidence class: INF
- Finding: G08 permission-aware derived info is costly in a single-principal product
- Architectural implication: One human still has multiple principals, reviewers, artifacts and providers. Enforce source access and derived disclosure where boundaries exist; defer generalized dependency graph only.
- Outstanding obligation: Reject second-human deferral; enforce actual trust boundaries from first use. UX position: Agree on cost; resolution: Disagree. One human is not one principal: agents, reviewers and renderers have distinct grants. Enforce disclosure at retrieval and derived projection boundaries from first restricted context; defer multi-human sharing only.
- Closing evidence: Restricted canary absent from search, summary, context, caches and review evidence after revocation.
- Source: `04_FINDINGS.md` § F-ARCH-09 (line 132)

### F-ARCH-10

- Area: Architecture. Trace: P07.1/R02-03
- Severity: Major / P1
- Status: Open. Architecture position: Agree. Original gate: Block (slice 3 profiles). Candidate gate: S1 before agents. Evidence class: VS
- Finding: Authorization grant model is incomplete; detail kept outside the repository.
- Architectural implication: Minimal grants before profile UI; principal/action/subject/scope/expiry plus applicable constraints; profiles not grants.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Modify. Minimal effective grants before autonomous execution, not merely before profile UI. Preferences distinct from grants.
- Closing evidence: Default deny, narrowing, expiration and policy change tests.
- Source: `04_FINDINGS.md` § F-ARCH-10 (line 148)

### F-ARCH-11

- Area: Architecture. Trace: P07.2/A06
- Severity: Crit / P1
- Status: Open. Architecture position: Refine. Original gate: Block (R02-01). Candidate gate: Before autonomy. Evidence class: VS, DOC
- Finding: No Engine budget ledger
- Architectural implication: Ledger controls admission not exact external spend; bound activation, time and resource use independently.
- Outstanding obligation: Hard admission/resource controls, estimated spend not exact ceiling. UX position: Agree; resolution: Modify. Reserve before admission, bounded loops and conservative unknown usage; ledger cannot guarantee exact hard provider spend when telemetry delayed. Bound concurrency and in-flight exposure; disclose uncertainty.
- Closing evidence: Reservation race, unknown usage, reciprocal activation and no-progress stops.
- Source: `04_FINDINGS.md` § F-ARCH-11 (line 164)

### F-ARCH-12

- Area: Architecture. Trace: P05.3/ARCH–UX03
- Severity: Major / P1
- Status: Open. Architecture position: Post-baseline. Original gate: Block (verification, slice 3). Candidate gate: S2 review. Evidence class: DOC, VR
- Finding: Independence asserted by role label; A12 not reviewed
- Architectural implication: Conceptual independence addressed after snapshot; actual prior involvement, context, evidence, access and revision recorded; diversity not proof.
- Outstanding obligation: Post-baseline conceptual verification and A13–A21 complete; implementation evidence still absent. UX position: Agree; resolution: Modify. R01 independence relative to subject/purpose/prior involvement/context and actual evidence. Different model not required or sufficient; read-only where appropriate, separate verification of later implementation.
- Closing evidence: Cross-harness review, reviewer becomes implementer, later verification eligibility.
- Source: `04_FINDINGS.md` § F-ARCH-12 (line 180)

### F-ARCH-13

- Area: Architecture. Trace: P05.3/P06/P07/P08
- Severity: Major / P1
- Status: Open. Architecture position: Post-baseline. Original gate: Block (per slice). Candidate gate: Per slice. Evidence class: DOC
- Finding: A12 not reviewed; A13, A15–A21 outstanding
- Architectural implication: All named studies reviewed conceptually; implementation and detailed composer/navigation/PTY ownership still need validation.
- Outstanding obligation: Post-baseline conceptual verification and A13–A21 complete; implementation evidence still absent. UX position: Agree on missing evidence; resolution: Modify. Review snapshot status may be stale relative to conceptual closeout; reconcile latest architecture ledger before dependent slices, no automatic ADR promotion.
- Closing evidence: Map acceptance rows to current contracts; actual shell and Engine tests.
- Source: `04_FINDINGS.md` § F-ARCH-13 (line 196)

### F-ARCH-14

- Area: Architecture. Trace: P04.2-R01
- Severity: Minor / P3
- Status: Open. Architecture position: Agree. Original gate: Defer. Candidate gate: Later. Evidence class: DOC
- Finding: Packages/installed extensions/lifecycle before any user need
- Architectural implication: No installed package system prerequisite; preserve separate trust tiers.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Defer installed extensions/package lifecycle, preserve sandboxed custom content and validated packs as distinct capabilities.
- Closing evidence: Real extension demand and compatibility/security proof before selection.
- Source: `04_FINDINGS.md` § F-ARCH-14 (line 212)

### F-ARCH-15

- Area: Architecture. Trace: P06-R01/P07.1
- Severity: Crit / P0
- Status: Open. Architecture position: Post-baseline. Original gate: Block (slice 1 UI). Candidate gate: Early stack gates. Evidence class: VS, DOC
- Finding: UI stack: three conflicting records; P04.1-R02 forces a web engine
- Architectural implication: Web-first accepted; Tauri provisional, retain GPUI reference and fallback. DA-01 formal trace proposed. H/U gates before major investment, not only S3.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree conditionally. Web-first Tauri preferred provisional; DA-01 proposed; preserve GPUI reference until measured gates, Electron/Hybrid fallback.
- Closing evidence: Shipped WebView accessibility, isolation, editor and footprint tests.
- Source: `04_FINDINGS.md` § F-ARCH-15 (line 228)

### F-ENG-01

- Area: Engineering. Trace: A15/P07.1
- Severity: Crit / P0
- Status: Open. Architecture position: Agree. Original gate: Block (all slices). Candidate gate: S1 before any agent. Evidence class: VR, VS
- Finding: Caller authentication and authorization in the prior Engine are insufficient; detail kept outside the repository.
- Architectural implication: Authenticate enrollment and connection, protect scoped credentials from same-UID untrusted processes; deny by default, validate all commands and subscriptions. Token alone is insufficient if readable by agents.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree reported critical; resolution: Conditional. Authenticated principal, scoped server grants, adversarial spoof refusal before agents. Token lifecycle/isolation must be tested.
- Closing evidence: Spoof, stolen/revoked token, unauthorized read/write and cross-principal replay fail.
- Source: `04_FINDINGS.md` § F-ENG-01 (line 244)

### F-ENG-02

- Area: Engineering. Trace: A03/A04/P02.1
- Severity: Major / P0
- Status: Open. Architecture position: Refine. Original gate: Block (slice 1). Candidate gate: S1. Evidence class: VR
- Finding: Idempotency stores full payloads; further detail kept outside the repository.
- Architectural implication: Hash canonical intent, bound receipts and payload retention; expiry must not turn an uncertain old submission into a fresh effect. Preserve reconciliation markers and privacy.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Conditional. Principal-scoped receipts and bounded retention; TTL must not permit unsafe repeat after uncertain outcome. Preserve reconciliation evidence.
- Closing evidence: Expiry/restart/restore replay and deletion checks; the original workload detail kept outside the repository.
- Source: `04_FINDINGS.md` § F-ENG-02 (line 260)

### F-ENG-03

- Area: Engineering. Trace: P02.2/G02/G18
- Severity: Crit / P1
- Status: Open. Architecture position: Agree. Original gate: Block (slice 1 reconnect). Candidate gate: S1. Evidence class: VR
- Finding: Cursor carries no Engine id or epoch; Engine B accepted Engine A's cursor and silently skipped an event
- Architectural implication: Engine identity plus history lineage and scoped cursor; process restart need not invalidate durable history. Reject foreign scope and restore lineage.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Engine identity/epoch mismatch triggers snapshot and truthful last confirmed state; no silent gaps.
- Closing evidence: Foreign, stale, filtered and restored cursor tests with snapshot/live race.
- Source: `04_FINDINGS.md` § F-ENG-03 (line 276)

### F-ENG-04

- Area: Engineering. Trace: P02.1/P08
- Severity: Crit / P0
- Status: Open. Architecture position: Agree. Original gate: Block (before first update). Candidate gate: Before first update. Evidence class: VR
- Finding: Update backup and rollback path in the prior Engine is unsafe; detail kept outside the repository.
- Architectural implication: Consistent database plus referenced bytes backup, validate restore; binary rollback only with compatible schema. Additive migration is not automatically backward compatible.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Consistent backup and tested restore/rollback before update; distinguish drain, force and possible loss.
- Closing evidence: Live socket/WAL backup, attachment consistency, rollback rehearsal and restore lineage.
- Source: `04_FINDINGS.md` § F-ENG-04 (line 292)

### F-ENG-05

- Area: Engineering. Trace: P02.1/P07.2
- Severity: Major / P1
- Status: Open. Architecture position: Agree. Original gate: Defer claim; fix in slice 1. Candidate gate: S1 durability claim. Evidence class: VS, VR
- Finding: `synchronous=FULL` without `F_FULLFSYNC`; durability tested only with kill -9
- Architectural implication: Measure platform flush semantics and state explicit fault model. Do not claim power-loss survival from process kills.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. No power-loss claim from process crash tests; validate durability separately.
- Closing evidence: Crash tests plus separately authorized physical/storage fault experiment.
- Source: `04_FINDINGS.md` § F-ENG-05 (line 308)

### F-ENG-06

- Area: Engineering. Trace: P02.1/P07.2
- Severity: Major / P1
- Status: Open. Architecture position: Agree. Original gate: Defer to slice 2. Candidate gate: S1 measure; S2 load gate. Evidence class: VS
- Finding: One `Mutex<Connection>` held across file I/O
- Architectural implication: Keep transactions short; stage bytes outside writer, use read pool when justified; preserve publication invariants.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Conditional. Avoid blocked reads and frozen interaction; measure under attachment writes and concurrent streams.
- Closing evidence: Mixed large attachment and read/write p95, queue bounds, crash integrity.
- Source: `04_FINDINGS.md` § F-ENG-06 (line 324)

### F-ENG-07

- Area: Engineering. Trace: P02.3/G18
- Severity: Major / P1
- Status: Open. Architecture position: Refine. Original gate: Block (slice 1). Candidate gate: S1. Evidence class: VS
- Finding: No receipt for refusals or replays; `StaleRevision` defined, unused
- Architectural implication: Typed outcomes and original replay receipt; authenticated refusals attributable, unauthenticated traffic bounded not durable audit amplification. Per-subject revisions first.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Receipts for outcomes, stale revision handling, no false failure on lost acknowledgement.
- Closing evidence: Lost reply, stale write, replay and refusal distinguishable.
- Source: `04_FINDINGS.md` § F-ENG-07 (line 340)

### F-ENG-08

- Area: Engineering. Trace: A15
- Severity: Crit / P0
- Status: Open. Architecture position: Agree. Original gate: Block (reuse). Candidate gate: Reuse gate. Evidence class: VS
- Finding: Classic Engine authorization model is insufficient; detail kept outside the repository.
- Architectural implication: Exclude Classic auth/dispatch security model; catalogue allowlist with explicit grants.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. No reuse of unsafe Classic authorization; deny by default and test.
- Closing evidence: Unknown op and every protected op denied absent grant.
- Source: `04_FINDINGS.md` § F-ENG-08 (line 356)

### F-ENG-09

- Area: Engineering. Trace: G12/A13
- Severity: Minor / P3
- Status: Open. Architecture position: Agree. Original gate: Defer. Candidate gate: S1 copy; code later. Evidence class: VS
- Finding: "Fleet" naming in Marlotte code, CLI, socket and docs
- Architectural implication: Correct user-facing terms now; internal rename only when worthwhile, compatibility retained.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Engine terminology in product; technical compatibility names isolated.
- Closing evidence: UX copy audit and wire compatibility.
- Source: `04_FINDINGS.md` § F-ENG-09 (line 372)

### F-ENG-10

- Area: Engineering. Trace: A06/ADR-021-AM01
- Severity: Major / P2
- Status: Open. Architecture position: Refine. Original gate: Defer (slice 5+). Candidate gate: Federation later. Evidence class: VS, ENG
- Finding: Classic multi-Mac runs the effect, then records it
- Architectural implication: Record intent before effect, but external exactly-once not guaranteed; reconcile uncertain effects and receiver commitments.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Conditional. No federation now; durable independent commitment outcomes before cross-Engine effects.
- Closing evidence: Crash after effect before receipt; no blind retry.
- Source: `04_FINDINGS.md` § F-ENG-10 (line 388)

### F-PROV-01

- Area: Provider. Trace: P03.1-R01/A19
- Severity: Major / P1
- Status: Open. Architecture position: Agree. Original gate: Block (slice 1 provider). Candidate gate: S1. Evidence class: VR
- Finding: Claude reports auth failure as `subtype:"success"`, `is_error:true`
- Architectural implication: Versioned capability evidence, classify combined result fields; unknown versions conservative. Probe-generated descriptors supplemented by documented/unknown fields.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Classify actual error and terminal outcome, versioned adapter fixtures.
- Closing evidence: Replay exact auth failure fixture; no model success inferred.
- Source: `04_FINDINGS.md` § F-PROV-01 (line 404)

### F-PROV-02

- Area: Provider. Trace: P03.1-R02/R04
- Severity: Major / P1
- Status: Open. Architecture position: Refine. Original gate: Block (slice 1). Candidate gate: S1. Evidence class: VR, DOC
- Finding: Claude has no programmatic reattach
- Architectural implication: Distinguish surviving keeper reattach from provider resume and reconstruction; transcript/diff insufficient for arbitrary external effects.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Modify. Distinguish UI disconnect from host death; surviving keeper may retain turn. Reconcile transcript/workspace before unsafe retry; never claim resumed without evidence.
- Closing evidence: Kill Engine with keeper alive; kill keeper; reconcile unknown effect before retry.
- Source: `04_FINDINGS.md` § F-PROV-02 (line 420)

### F-PROV-03

- Area: Provider. Trace: A05/A15/F06
- Severity: Major / P1
- Status: Open. Architecture position: Refine. Original gate: Block (slice 3 revocation). Candidate gate: Before revocable execution. Evidence class: VR, UNK
- Finding: Fate of a running command on interrupt/revoke is unknown (Claude SIGTERM leaves no result)
- Architectural implication: Grant revoked immediately at authority; termination and effects separately observed. Group kill may miss escaped children; workspace check cannot prove remote effects absent.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Modify. Revocation of future grant separate from cessation of running effects; show pending/unknown until evidence. Process group kill alone not proof external effects stopped.
- Closing evidence: Revoke during command; descendant containment and unknown outcome tests.
- Source: `04_FINDINGS.md` § F-PROV-03 (line 436)

### F-PROV-04

- Area: Provider. Trace: P07.2/A06
- Severity: Major / P1
- Status: Open. Architecture position: Refine. Original gate: Block (R02-01). Candidate gate: Before autonomous starts. Evidence class: DOC, VR
- Finding: No hard spend cap from either provider; Claude `usage` excludes subagents
- Architectural implication: Reserve admission budget, bound turns/time/concurrency, conservative usage estimates and unknowns; no exact dollar ceiling claim absent provider guarantee.
- Outstanding obligation: Hard admission/resource controls, estimated spend not exact ceiling. UX position: Agree; resolution: Modify. Usage reported/estimated/unknown distinct; reserve conservative bounds and stop admission, no exact spend guarantee.
- Closing evidence: Delayed/missing usage, subagent accounting, concurrent reservations and stop overshoot.
- Source: `04_FINDINGS.md` § F-PROV-04 (line 452)

### F-PROV-05

- Area: Provider. Trace: A05/A20
- Severity: Major / P1
- Status: Open. Architecture position: Evidence. Original gate: Block (any distribution). Candidate gate: Before auth mode use/distribution. Evidence class: DOC, UNK
- Finding: Provider terms for the intended authentication mode in automated multi-agent use are unverified; detail kept outside the repository.
- Architectural implication: Verify written terms per provider/mode; unsupported mode unavailable, no credential sharing.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree uncertainty; resolution: Modify. Terms validation before automated use; no paid probes now.
- Closing evidence: Document applicable terms and supported login; no paid calls authorized.
- Source: `04_FINDINGS.md` § F-PROV-05 (line 468)

### F-SEC-01

- Area: Security. Trace: P07.1/P04.1
- Severity: Crit / P1
- Status: Open. Architecture position: Agree. Original gate: Block (slice 3). Candidate gate: Early spike; before custom code. Evidence class: VR
- Finding: Artifact frame isolation in the candidate shell is not yet demonstrated; detail kept outside the repository.
- Architectural implication: Require origin/instance binding for privileged messages; no arbitrary HTML until the security gates pass.
- Outstanding obligation: Earlier rich presentations/consultations and independent views per S1/S2; security gates precede exposure; defer only advanced mechanics. UX position: Agree; resolution: Agree. No active untrusted renderer before IPC isolation tests; static fallback.
- Closing evidence: H1–H10 on the shipped shell, including adversarial tests.
- Source: `04_FINDINGS.md` § F-SEC-01 (line 484)

### F-SEC-02

- Area: Security. Trace: A15
- Severity: Crit / P1
- Status: Open. Architecture position: Agree. Original gate: Block (slice 3). Candidate gate: Early spike; before custom code. Evidence class: VR
- Finding: Network egress confinement for presentation content is not demonstrated; detail kept outside the repository.
- Architectural implication: Require an enforced egress policy using supported, deployable mechanisms; private preference not a guarantee.
- Outstanding obligation: Earlier rich presentations/consultations and independent views per S1/S2; security gates precede exposure; defer only advanced mechanics. UX position: Agree; resolution: Agree. Network confinement including non-fetch channels; private preference/notarization unresolved; fallback if cannot enforce.
- Closing evidence: Controlled egress probes across all network channels, release signing and OS matrix.
- Source: `04_FINDINGS.md` § F-SEC-02 (line 500)

### F-SEC-03

- Area: Security. Trace: P04.2/P07.1
- Severity: Major / P1
- Status: Open. Architecture position: Agree. Original gate: Block (slice 1 shell). Candidate gate: S1 shell. Evidence class: VS
- Finding: Shell spike has capability, origin-check and pack-value validation gaps; detail kept outside the repository.
- Architectural implication: Least capabilities, validate origin/source/instance and typed messages; generate tokens, validate pack values.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Minimal shell privileges, validated packs and origin checks before real content.
- Closing evidence: Negative IPC and pack-value fixtures, production bundle audit.
- Source: `04_FINDINGS.md` § F-SEC-03 (line 516)

### F-SEC-04

- Area: Security. Trace: P03.1-R03/P07.1
- Severity: Crit / P0
- Status: Open. Architecture position: Refine. Original gate: Block (autonomous starts). Candidate gate: Before any untrusted execution. Evidence class: VR, DOC
- Finding: Read confinement by the provider harnesses is not demonstrated; detail kept outside the repository.
- Architectural implication: Read confinement and scoped credentials; default deny arbitrary tool egress, allow necessary provider transport via controlled boundary. OS sandbox/VM candidate not selected; network-off entire harness may prevent model calls.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Per-attempt enforced read/write/network boundary before agent access, not just autonomous starts; test escape and credentials exposure.
- Closing evidence: Harmless canary reads/writes, subprocess escape, permitted provider transport vs denied tool network.
- Source: `04_FINDINGS.md` § F-SEC-04 (line 532)

### F-SEC-05

- Area: Security. Trace: P04.2
- Severity: Major / P2
- Status: Open. Architecture position: Agree. Original gate: Defer. Candidate gate: Later. Evidence class: VS
- Finding: Classic tab/instrument plugin loader runs in the same realm
- Architectural implication: No same-realm untrusted extension loader; installed extension lifecycle deferred.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Do not reuse same-realm plugin security; defer installed extensions.
- Closing evidence: Reuse audit; later isolation and grants tests.
- Source: `04_FINDINGS.md` § F-SEC-05 (line 548)

### F-UX-01

- Area: UX. Trace: A13/G12
- Severity: Major / P1
- Status: Open. Architecture position: Refine. Original gate: Block (slice 1 copy). Candidate gate: S1 copy. Evidence class: VS
- Finding: Vocabulary load; freeze prescribes Fleet/Skiff/Sitting; Skiff/Sitting/Post missing from the baseline
- Architectural implication: Architecture distinctions need not be UI nouns. UX owns terminology and D-10; no domain deletion from copy simplification.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Modify. Ordinary action labels; retain Voyage, Crew, Engine Room and Waterline as brand/place vocabulary. Fleet and Job never product concepts. Audit Skiff/Sitting/Post individually; do not infer their removal.
- Closing evidence: UX first-use tasks and source authority audit.
- Source: `04_FINDINGS.md` § F-UX-01 (line 564)

### F-UX-02

- Area: UX. Trace: F06/A13
- Severity: Major / P1
- Status: Open. Architecture position: Agree. Original gate: Block (slice 2). Candidate gate: S2. Evidence class: DOC
- Finding: About 15 visible nouns; F06's five distinctions shown as five
- Architectural implication: Progressive disclosure; preserve underlying responsibility, assignment, context and attempt semantics where needed.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Modify. F06 distinctions remain semantic, not five visible labels. Show who is doing what and meaningful outcome; technical attempts in inspection. F08 contextual access and optional shortcuts already address proliferation.
- Closing evidence: Compound states and handover without false equivalence.
- Source: `04_FINDINGS.md` § F-UX-02 (line 580)

### F-UX-03

- Area: UX. Trace: A07/P07.3
- Severity: Crit / P1
- Status: Open. Architecture position: Refine. Original gate: Block (slice 2). Candidate gate: S2. Evidence class: DOC, VS
- Finding: Return-after-absence is the core value and is unbuilt; no rule ties briefing claims to records
- Architectural implication: Cited reorientation is essential, not sole differentiator. Link factual claims to authorized evidence, show gaps and uncertainty.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Modify. Return is a core differentiator, not the only one. Cited adaptive briefing plus persistent overview, resume exact context; test 21-day return and compare actual task success.
- Closing evidence: 21-day return, citation entailment and permission tests; compare actual task success.
- Source: `04_FINDINGS.md` § F-UX-03 (line 596)

### F-UX-04

- Area: UX. Trace: UX–ARCH02/A06
- Severity: Major / P1
- Status: Open. Architecture position: Refine. Original gate: Block (slice 2). Candidate gate: S2. Evidence class: DOC
- Finding: "Routine refresh" undefined; proposals-first becomes an ask stream
- Architectural implication: Routine projection refresh differs from meaningful organization mutation. Cross-collection alone not sufficient threshold; effective policy governs proposals.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Modify. Routine refresh means updating facts or reversible ordering within authorized unprotected arrangement; no automatic semantic merges, pin moves or active interaction disruption. Configurable by Voyage, propose consequential changes; measure interruption burden.
- Closing evidence: Refresh vs mutation, undo, attention load and policy override tests.
- Source: `04_FINDINGS.md` § F-UX-04 (line 612)

### F-UX-05

- Area: UX. Trace: P05.2/A11
- Severity: Major / P1
- Status: Open. Architecture position: Refine. Original gate: Defer adaptive/composite. Candidate gate: S1 onboarding; S3 consultation. Evidence class: VS
- Finding: Quiz spec at 34 scenarios
- Architectural implication: Separate onboarding quiz from general living consultations. Reduced first release can retain exact response basis and selective reconfirmation.
- Outstanding obligation: Earlier rich presentations/consultations and independent views per S1/S2; security gates precede exposure; defer only advanced mechanics. UX position: Agree on cost; resolution: Challenge scope. Quiz is general collaborative consultation, not onboarding. No mandatory first-run quiz. Reduced first delivery retains rich answer assets, single/multi/free text, partial submit, revision reconfirm and idempotency; defer composite/adaptive branching and synchronized comparison.
- Closing evidence: Material alternative change, partial submit and lost ack; UX decides onboarding.
- Source: `04_FINDINGS.md` § F-UX-05 (line 628)

### F-UX-06

- Area: UX. Trace: A07/A18
- Severity: Crit / P1
- Status: Open. Architecture position: Refine. Original gate: Block (slice 2). Candidate gate: S2. Evidence class: INF
- Finding: First mate can state things the log does not support
- Architectural implication: Citation presence is not factual support; separate attributed interpretation, evidence, uncertainty. Avoid mandatory citation per conversational sentence.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Modify. Every factual briefing claim needs applicable authorized evidence, not merely a resolvable citation. Inferences labeled with basis; unsupported facts omitted or unknown, not relabeled opinion. Test entailment, freshness and disclosure.
- Closing evidence: Unsupported cited claim, stale/revoked source and missing history detection.
- Source: `04_FINDINGS.md` § F-UX-06 (line 644)

### F-UX-07

- Area: UX. Trace: F06/ARCH–UX03
- Severity: Major / P1
- Status: Open. Architecture position: Refine. Original gate: Defer (D-03). Candidate gate: S2. Evidence class: DOC
- Finding: Seven fixed roles imply seven capacities
- Architectural implication: Keep personas separate from model, capacity and responsibility; roster defaults UX decision D-03.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree on capacity risk; resolution: Modify. Keep seven recognizable role identities and meaningful defaults; active roster progressive, editable capability/model configuration; no fixed process or capacity per role. Persona-only flattening not accepted. 
- Closing evidence: Temporary reviewer config, role changes without execution mutation.
- Source: `04_FINDINGS.md` § F-UX-07 (line 660)

### F-UX-08

- Area: UX. Trace: P06/P04.2
- Severity: Major / P2
- Status: Open. Architecture position: Agree. Original gate: Defer (D-05). Candidate gate: S3 basic; S4 advanced. Evidence class: DOC, INF
- Finding: F07B spatial is P/V; Option-drag costs one JS instance per view
- Architectural implication: Defer unaccepted agent freeform composition; preserve independent view state. Static snapshot explicitly labeled not live.
- Outstanding obligation: Earlier rich presentations/consultations and independent views per S1/S2; security gates precede exposure; defer only advanced mechanics. UX position: Agree on cost; resolution: Modify. Post-baseline adaptive default/freeform where useful accepted direction. Structured adaptive stack/split/grid first, defer freeform solver and agent rearrangement mechanics. Independent live views remain target; snapshot comparison interim explicitly labeled.
- Closing evidence: Keyboard layout, focus, reparent/reload and bounded view resource tests.
- Source: `04_FINDINGS.md` § F-UX-08 (line 676)

### F-UX-09

- Area: UX. Trace: P07.1/P04.1
- Severity: Crit / P0
- Status: Open. Architecture position: Agree. Original gate: Block (slice 3). Candidate gate: Early spike. Evidence class: VS, VR
- Finding: Custom renderer isolation decides the stack
- Architectural implication: Keep custom presentations; isolation gate before untrusted execution; no renderer direct authority.
- Outstanding obligation: Earlier rich presentations/consultations and independent views per S1/S2; security gates precede exposure; defer only advanced mechanics. UX position: Agree; resolution: Agree conditionally. Keep custom expressive rendering without schema ceiling; no untrusted active content until isolation suite passes. Safe static/native fallback; test early to avoid sunk cost.
- Closing evidence: H1–H10 and mediated action tests.
- Source: `04_FINDINGS.md` § F-UX-09 (line 692)

### F-UX-10

- Area: UX. Trace: P06/G06
- Severity: Major / P1
- Status: Open. Architecture position: Refine. Original gate: Block (slice 1). Candidate gate: S1. Evidence class: VS, INF
- Finding: Rich composer unowned; WebKit lacks EditContext
- Architectural implication: Editor feasibility still open; choose proven editor after shipped-shell tests. Durable drafts need not store every selection/undo event in Rust; local ownership explicit.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Modify. Proven editor candidate, not mandated library or Rust ownership of every ephemeral field. Preserve draft, recipient, refs, selection and undo where applicable; plain text first acceptable if continuity and upgrade path retained.
- Closing evidence: IME, keyboard, undo, recipient/ref preservation, crash/reload and theme switch.
- Source: `04_FINDINGS.md` § F-UX-10 (line 708)

### F-UX-11

- Area: UX. Trace: G11/G12
- Severity: Major / P3
- Status: Open. Architecture position: Agree. Original gate: Defer (cheap). Candidate gate: Before design authority freeze. Evidence class: VS
- Finding: Design authority drift (H3–H8)
- Architectural implication: Patch source hierarchy and stale terminology, preserve historical artifacts; UX owns exact copy.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree with amendment. Versioned authority patch, map exported paths, historical engv3/DLH, remove Classic labels and decorative leading edges; do not edit frozen originals.
- Closing evidence: Manifest and source authority audit.
- Source: `04_FINDINGS.md` § F-UX-11 (line 724)

### F-UX-12

- Area: UX. Trace: P06/P07.3
- Severity: Major / P1
- Status: Open. Architecture position: Agree. Original gate: Block (slice 1). Candidate gate: S1. Evidence class: VS
- Finding: Evidence rule meaningless under DA-01 unless reworded; spike checks ran in Chromium
- Architectural implication: Shipped shell evidence required; browser tests useful but not native acceptance.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Evidence authority is shipped shell/WebView on supported macOS, not Chromium mock. Preserve native-quality design independent of stack.
- Closing evidence: Repeat behavioral tests in target WebView and OS.
- Source: `04_FINDINGS.md` § F-UX-12 (line 740)

### F-UX-13

- Area: UX. Trace: P06/P07.2
- Severity: Crit / P1
- Status: Open. Architecture position: Evidence. Original gate: Block (D-01). Candidate gate: Early stack gates. Evidence class: VS
- Finding: VoiceOver, focus, Reduce Motion, 120 Hz unmeasured on both stacks
- Architectural implication: Measure accessibility and frame performance; no blanket 120 Hz promise without hardware/workload basis.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree with evidence gates. VoiceOver, keyboard, focus, Reduce Motion, ProMotion and resource budgets measured in actual shell. No claim of native validation from prototypes.
- Closing evidence: U1/U2, keyboard, Reduce Motion and real VoiceOver.
- Source: `04_FINDINGS.md` § F-UX-13 (line 756)

### F-UX-14

- Area: UX. Trace: F06/A05
- Severity: Major / P1
- Status: Open. Architecture position: Agree. Original gate: Block (slice 1). Candidate gate: S1. Evidence class: VR, DOC
- Finding: "Incorporation" not observable on providers
- Architectural implication: Receipt, delivery, answer association and observed behavior distinct; no claim of mental incorporation.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Modify. Show local sending, Engine receipt, provider delivery/history/answered only when observed; no inferred comprehension. Explicit crew response can report disposition but not prove incorporation.
- Closing evidence: Provider fixtures plus authorized future live probes.
- Source: `04_FINDINGS.md` § F-UX-14 (line 772)

### F-UX-15

- Area: UX. Trace: UX–ARCH02/A06
- Severity: Major / P2
- Status: Open. Architecture position: Agree. Original gate: Defer. Candidate gate: S1/S2. Evidence class: DOC
- Finding: Configuration before defaults
- Architectural implication: Defaults first, contextual refinement; profiles do not confer authority. No mandatory setup.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Modify. Defaults first, no setup before first message; unified profiles with contextual refinement accepted F08. Overrides available proactively on request, not only after friction. Authority separate.
- Closing evidence: First message with safe defaults; policy changes do not silently widen grants.
- Source: `04_FINDINGS.md` § F-UX-15 (line 788)

### F-UX-16

- Area: UX. Trace: P06/P07.3
- Severity: Minor / P2
- Status: Open. Architecture position: Agree. Original gate: Defer. Candidate gate: Each slice. Evidence class: VS
- Finding: Labs re-implement components; GPUI Motion Lab `NOT_YET`
- Architectural implication: Labs render production modules with controlled clock/events and no live effects; WAAPI candidate not complete solution.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Production component Labs, slice scoped, deterministic fault/motion fixtures; WAAPI candidate not proof; actual shell evidence.
- Closing evidence: Same module identity, reproducible interruption and accessibility scenarios.
- Source: `04_FINDINGS.md` § F-UX-16 (line 804)

### F-UX-17

- Area: UX. Trace: G12
- Severity: Minor / P3
- Status: Open. Architecture position: Agree. Original gate: Defer. Candidate gate: Documentation. Evidence class: VS
- Finding: Register count (28 vs 34) and manifest errors
- Architectural implication: Correct counts and manifest with source verification, preserve original snapshot.
- Outstanding obligation: Retain concern and applicable evidence gate; reconcile proposed solution using joint delivery and evolution contracts. UX position: Agree; resolution: Agree. Correct counts by actual source enumeration, manifest paths and hashes; distinguish quiz register from consolidated UX-01–42. Preserve historical archive.
- Closing evidence: Check quiz 34 vs 28 and distinguish consolidated UX-01–42 set.
- Source: `04_FINDINGS.md` § F-UX-17 (line 820)

## Gaps

The ledger proposes a disposition for each gap and does not rate them. The priority column comes from the UX–ARCH 01 reconciliation's gap register, which rates G01–G12 by consequence; G13–G19 are unrated. The ledger also says: "G12 full source recovery remains open."

| ID | Owner | Priority | Status | Proposed disposition | Validation |
|---|---|---|---|---|---|
| G01 | A06/A10/A12 | P0 | Open | Ordinary dependencies lightweight; pin consequential fulfillment; compatible adoption under delegation; material changes trigger reassessment not automatic stop | Compatible revision adoption and regression while consumer runs |
| G02 | A06/A15/A04 | P0 | Open | Reopen A01 ADR-021 scope: autonomous cross-authority coordination under explicit grants, no distributed transaction or implicit delegation; existing restriction remains until owner review | One instruction, two authorities, partial outcomes, revocation and retry |
| G03 | A06/A07 | P1 | Open | Attention includes opportunities and success; importance, urgency, awareness, involvement and resolution independent | Group mixed outcomes without hiding findings |
| G04 | A10/A11/A12 | P0 | Open | Requirement-level acceptance, fulfillment, evidence, exception and downstream reliance distinct; delegated determinations | Accepted exception does not satisfy nonwaivable prerequisite |
| G05 | A05/A06 | P1 | Open | Priority, eligibility, assignment, allocation and attempt distinct; partial overlap and intentional independence; roles not processes | Shared investigation reused without compromising independent verification |
| G06 | A13/A08/A09 | P1 | Open | Preserve compatible interaction state, pinned discussion, undo and active interaction; stage incompatible presentation updates, never delay security enforcement | Incoming revision during drag or inspection; removed target retains historical context |
| G07 | A08/A10 | P1 | Open | Retain expected deliverable binding gap | Replacement artifact does not inherit verification |
| G08 | A07/A15 | P0 | Open | Permission checks across retrieval, projection, generation, sharing; distinguish live derivation from authorized independent disclosure | Revoked access cannot leak through search, metadata or explanations |
| G09 | A13/A16/A19 | P1 | Open | Retain scale/native validation gap | Representative large plan and real reconnect |
| G10 | A05/A15 | P0 | Open | Retain provider feasibility gap | Unsupported redirect never represented as applied |
| G11 | Joint | P0 | Open | Clarify native mediation, Engine authority, host enforcement | Renderer cannot bypass validation |
| G12 | Joint | P1 | Open | Retain incomplete source coverage | Recover earlier handoffs before broader alignment claim |
| G13 | A11/A08/A09 | Unrated | Open | Live quiz question, answer and asset revisions; preserve response basis, reconcile stale responses | Material answer change during consultation |
| G14 | A11/A04/A06 | Unrated | Open | Stable consultation submission identity; independently deduplicate downstream activation and effects | Lost acknowledgement and retry without duplicate activation |
| G15 | A08/A13/A14 | Unrated | Open | Extensible presentation mediation, lifecycle, independent view state | Two views, renderer crash, permission denial |
| G16 | A06/A10/A13 | Unrated | Open | Organization via relationships and projections, not copied canonical objects or inherited authority | Reorganize work without changing ownership or execution |
| G17 | A06/A07/A13 | Unrated | Open | Awareness distinct from acknowledgement, acceptance and resolution; no inferred reading from delivery | Delivered briefing not treated as read or accepted |
| G18 | A04/A09/A13 | Unrated | Open | Local feedback, submission, commit, observed execution distinct | Immediate feedback during lost acknowledgement |
| G19 | A09/A10/A13 | Unrated | Open | Organizational undo is new validated intent; external compensation separate | Undo move while attempt runs |

Source: `02_DECISION_LEDGER.md` § All 19 gaps retained (lines 68–86); priorities from `Marlotte_UX_ARCH01_Reconciliation_v0.1.md` § Gap register (lines 61–72).
