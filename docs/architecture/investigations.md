> Imported from `05_INVESTIGATIONS.md` in *Marlotte Joint Baseline v1.0, UX Supplement 1* (archive sha256 `ca8b6e5ab9f517b3c9504e3c89b7fe2969cc435227ca4a90b1dd786ea01f60b0`).
>
> - Source sha256: `708de59bae06c3c882e2ada5595a9bb58accdc8b3506cb0fdfa617d1fde59a6e`
> - Import: verbatim
> - Removed: nothing
> - Status on import: as the baseline

# Engineering investigation briefs — proposed, not dispatched
Use disposable copies, scratch homes, no live credentials or production changes. Obtain Claude underlying logs first; reuse evidence at exact commit/version, rerun only changed or insufficient cases. Report expected/observed, commands, environment, commit, artifacts, limits, VS/VR/ENG/DOC/INF/PROP/UNK. Separate infrastructure, provider behavior and UX. No paid probes; no model calls without applicable authorization. No power-loss claims from process kill.

| Workstream | Required experiments and outputs | Decision/gate |
|---|---|---|
| Engine integrity (P02-INV-001) | E-1–E-12: authenticated enrollment and scoped reads/writes/subscriptions, stolen/revoked credential, receipt/replay expiry, foreign/restore cursor and snapshot race, bounded retention, attachment crash points, backup/restore bytes, migration and binary rollback, mixed load; report failure model | S1, G08/G14/G18; before update |
| Supervision (INV-A01-003) | Minimal Classic keeper extraction dependency map vs in-Engine drain; kill Engine while original stdio survives, bounded spool ACK after commit, orphan/descendant handling, interruption and uncertain effects; compare cost and update recovery | D-02/AM-T2, S1 |
| Provider (P03-INV-001) | Versioned structured adapter matrix, offline auth failure and schema fixtures, harmless read/write/network canaries, credential isolation, actual vs requested harness; document terms and unknowns; E-P1/P2/P6/P7/P8/P10 remain unauthorized | P03.1-R01, G10, S1/S2 live gate blocked pending authorization |
| Application | Early actual shell H1–H10 and U1–U7 from review doc 11; known-key IPC denial, egress, storage, navigation, notarization, editor/IME, VoiceOver, focus, Reduce Motion, frame timing, memory; Electron/Hybrid fallbacks; no private preference assumed deployable | D-01; before irreversible migration or untrusted rendering |
| Presentation | Two live views of same revision, resize, keyboard, independent state, compatible/incompatible update, renderer crash, mediated actions, remove view not delete/cancel, new component through shared host, production Labs | S1 basic/S2 independent, G06/G15, P04.2-R01 |
| Evolution/integrated | Nine obligations, Marlotte test, 21-day synthetic return, supported claims and missing evidence, resource conflict, First mate unavailable, reviewer becomes implementer, partial findings, revocation, lost ack, partial fulfillment; map G01–G19 and UX-01–42 to evidence | Readiness, not automatic closure |

Source recovery in parallel: canonical ADRs, DOM/DT, missing INV reports and original UX handoffs; planning README/index found by Claude, correct manifest; reconcile quiz count against original, do not conflate with consolidated 42 rows. Preserve original snapshots. Reuse: retain Rust Engine and durable log; adapt auth, persistence, updater; evaluate Classic keeper, migration runner, kept builds, process groups and UI primitives; exclude Job domain, denylist auth, same-realm plugin loader, unsafe provider flags. GPUI remains reference/fallback until framework decision. No code port approved.
