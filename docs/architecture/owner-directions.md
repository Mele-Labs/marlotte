> Imported from `01_OWNER_DECISIONS.md` in *Marlotte E0 Owner Decisions and Guidance v1.0* (archive sha256 `20558d616af6743d4533b2d7ed741cfbd79e02aac1079a6b21c463fce1759a90`).
>
> - Source sha256: `281154cb0dec580c1c0209c1a5217e4285a4c039bcaa1a3105e8f271de44cefb`
> - Import: curated (named lines redacted, body otherwise byte-identical)
> - Removed: line 9: a private proposal file name replaced by a neutral citation
> - Status on import: owner direction

# Owner-reviewed directions

| Question | Accepted direction | Contract implication / unresolved mechanism |
|---|---|---|
| Same-user trust | Require enforceable isolation from unauthorized same-user workloads | UID is not authority. Prevent direct store/attachment access, credential theft, confused deputy CLI and unauthorized enrollment. Neither Keychain alone nor a 0600 file proves this. Select confinement vs separate UID through evidence; no blanket trust exemption. |
| Expired retries | Durable consequential deduplication; refuse expired ordinary retries | Bind identity and intent to authenticated scope; retain minimal consequential dedupe evidence, not full payloads forever. Expired ordinary keys must be distinguishable from fresh keys; no silent replay after expiry or restore. Reconcile uncertain external effects. |
| Durable receipts | Consequential mutations, access and authenticated refusals | Commit effect and receipt together where required; consequential disclosure requires audit before reply; classify access explicitly. Ordinary reads need not be durable. Bound refusal flood and avoid attacker-controlled durable logs; never hide required audit failure. |
| Detected acknowledged loss | Restrict affected mutations; require validated recovery | Quarantine affected scope (widen if uncertain), preserve evidence, allow safe explicitly uncertain reads only. No acknowledgment-only unlock. Prevent ID reuse and reconcile external effects/credentials after restore. |
| Keeper addendum | Accept selective adaptation, not verbatim Classic port | Accept behavioral intent of the keeper addendum of the original proposal; commit before ACK, authenticated attach, bounded spool, explicit gaps and stall policy. Historical text unchanged pending canonical reconciliation. |
| Authorization | Prepare package but do not begin production work | No increment or new experiment authorized. |

Owner also requires strong repository guidance for principal-level engineering judgment before implementation. This is an additional readiness condition. Proposed guidance and workflow require review before installation.

Proposal §7 defaults remain candidates until explicitly adopted with increments: typed legacy/foreign/restored cursor refusal and explicit resync; unique principal identity; Engine-qualified wire references (distinguish stable record identity from lineage); FULL/fullfsync/checkpoint_fullfsync; explicit rollback with discarded range; bounded blocking spool default (no silent drops); containment before real agent runs; capture policy per original proposal. No blanket adoption of defaults. K2 direction reviewed, canonical reconciliation pending; K1–K9 remain tracked. K3 loss, K4 retry, K5 receipts, K6 auth, K7 cursors, K8 identity, K9 missing sources require explicit addenda/evidence as applicable. No source text rewritten here.
