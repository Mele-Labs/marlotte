> Imported from `06_READINESS.md` in *Marlotte Joint Baseline v1.0, UX Supplement 1* (archive sha256 `ca8b6e5ab9f517b3c9504e3c89b7fe2969cc435227ca4a90b1dd786ea01f60b0`).
>
> - Source sha256: `4136acab3a475eebaa3d44f765d7ddd4c59fe090719b36434e3f9bedc7e7410c`
> - Import: verbatim; the gates and experiments of 11 Dec 2026 follow below, curated
> - Removed: nothing
> - Status on import: as the baseline

# Readiness and authorization
Current: conceptual UX/architecture concluded, independent review assessed, joint concurrence established. This package is versioned consolidation of available evidence, not canonical specification completion. Engineering readiness not established. Production and paid probes not authorized.

Before authorizing a slice: resolve applicable critical findings, validate protected prerequisites, document evolution seams and evidence, reconcile exact source wording where material, record unresolved nonblocking decisions and explicit deferrals, establish rollback/recovery, obtain independent review of actual evidence. No gap closes from prose. Owner authorization is separate and explicit. Do not require all future features to be validated before S1, but do not bypass its guarantees. S2 is minimum differentiated product and requires actual cross-harness evidence. D-02 and provider/renderer decisions are evidence dependent; no blanket quiz required now.

Next action: owner may commission disposable investigations under explicit scope, then bring results to joint readiness review. No dispatch or implementation occurs from this package. Original archives remain unchanged.

> From here: imported from `03_GATES_AND_EXPERIMENTS.md` in *Marlotte E0 Owner Decisions and Guidance v1.0* (archive sha256 `20558d616af6743d4533b2d7ed741cfbd79e02aac1079a6b21c463fce1759a90`).
>
> - Source sha256: `4ce5df733b710a671a39b187151ffd46b11fb1831657db9ab0f59bf4f81015fe`
> - Import: curated (named line redacted, body otherwise byte-identical)
> - Removed: line 15: the prior Engine's defect list replaced by a neutral statement
> - Status on import: as the baseline

# Acceptance and experiment ledger

Before start: owner grants exact IDs and experiment scope; repository guidance reviewed/installed separately; recheck baseline e53ed3b87da5decdfc9f63eba60efedfa8d43f5b or reconcile drift; record migration slots, independent reviewer, resource budget and conflict addenda. Before exposure: applicable gates A–G from proposal §6, no unauthorized workload access, no token logs, CLI compatibility, G12 recovery or explicit waiver, no silent loss, no wire freeze before identity/evolution tests. A waiver cannot convert unknown into verified or waive a security invariant.

A Authority: spoofing, enroll, cross-scope read/write/stream/content, revocation, refusal flood, restore credentials, same-UID fake workload. Same-UID test cannot be waived by treating unauthorized workloads as trusted.
B Identity: overlapping Engine IDs, legacy/foreign/restored/scope cursors, snapshot/replay race, raw copy, skew; typed refusal and explicit resync.
C Integrity: commit before reply, expired retries, staged publication failpoints, receipt failure, no second execution.
D Recovery: X-H/X-E detection, no number reuse, backup/restore manifest and bytes, disk full, interrupted migration/backup/restore, fullfsync real transaction latency. Power loss unknown until appropriate evidence; process kill is not power loss.
E Execution: commit-before-ACK, authenticated attach, bounded frames/spool, no truncation on attach, PID reuse, hostile frames, classifier, restart/reattach; containment and real provider behavior separate activation gates.
F Compatibility: full workspace at integration, five CLI regressions corrected by assertion not weakening, Engine-only dependency guard, migration fixtures. G12 remains open.
G Evolution: all nine obligations traceable, two-Engine/restore fixtures and wire review; contract text is not demonstrated evolution. Federation and synchronized view risks remain.

Candidate disposable experiment permissions for future explicit grant (none newly granted now): A-S3/S4/S5/S8 identity and skew; B-S1/S2/S3/S4/S5/S6 durability and recovery using isolated homes/failpoints; C-5/C-6 codec/classifier fixtures; A-S1/S6/S7 authority and patch isolation; C-1/C-2/C-4/C-8 simulated keeper comparisons; D-SR-5 count reconciliation. Select only relevant experiments for named increments; A-S5 = D-SR-4. D-SR-2 requires wired disposable fleetd. A-S2 signing/XPC/launchd, C-3 VM launchd, C-7 containment/admin, B-S7/D-SR-1 power-loss rig, D-SR-3 real dev logs require separate scope. No real provider or paid probe. No live homes, credentials, service changes, destructive disk tests on real volumes. Use synthetic fixtures and bounded temporary directories; clean up only owned experiment processes/files.

Evidence: proposal reports 190 workspace pass, 1 ignored, 62 unpatched Engine tests; 63/64 patched counts and five CLI failures. Known defects in the prior Engine, being fixed. These are engineering-reported VS/VR, not independently reproduced here. Record commit, environment, commands, assertions, negative baseline, raw log hash, scope and limitations; independent reviewer verifies consequential evidence. No claim of all nine paths passing or S2 acceptance.
