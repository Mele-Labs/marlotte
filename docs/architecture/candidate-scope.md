> Imported from `02_CANDIDATE_SCOPE.md` in *Marlotte E0 Owner Decisions and Guidance v1.0* (archive sha256 `20558d616af6743d4533b2d7ed741cfbd79e02aac1079a6b21c463fce1759a90`).
>
> - Source sha256: `3ae0c8bfafa876c9a114a6013e4e15f3200d93b5a1e12c76510a9e01033d65bf`
> - Import: verbatim
> - Removed: nothing
> - Status on import: not granted, as it says

# Candidate authorization envelope — NOT GRANTED

Exact IDs follow Claude's 00_PROPOSAL §3 (hyphens matter: I-8 is not I8).

| Candidate E0-A ID | Work and constraint |
|---|---|
| V0 | Engine-only CI; avoid redundant jobs and corporate ceremony |
| V1 | Shell dependency guard and feedback-domain comments |
| V6 | Nine evolution obligations contract prose only; architecture review |
| V5a | Log caps, rotation, redaction and refusal-write error handling; synthetic logs only |
| I-8 | Identity/lineage fixtures, baseline behavior first |
| I-1 | Typed wire errors, gap reason, version header; no wire freeze |
| I5 | M3 compatible-reader marker; disposable migration only |
| I2 | FULL/fullfsync/checkpoint_fullfsync and directory sync; measure real transaction cost |
| I4 | Staged report publication outside lock, no evidence deletion on reuse; after I2 |
| X1 | Typed ExecutionHost seam, classifier fix including is_error, sanitized WS3 fixtures |

> Amended by [A-002](../amendments/A-002-e0a-v1-scope.md): V1 is the feedback-domain comments only; the shell dependency guard is installed as `scripts/check-engine-deps`.

V7 independent verification applies at coherent integration boundaries and to consequential changes, not owner approval for each edit. Explicit authorization must name V7 too. No E0-A increment may expose a new principal, ship a migration, activate a keeper or claim S1/S2 completion. Proposed migration order M3 I5, M4 I-2 principals, M5 I-5 identity, M6 I3 idempotency; recheck dependencies and slot conflicts before adoption.

Later, separately authorize I-2 → I-3 → I-4; I-5 → I-6 and I1 → I6; I3, I8/V5b, I-9, I-7, I7, I9, V2/V3/V4 as prerequisites permit. X2 → X3 (unshipped) after X1 and accepted keeper addendum; X4 requires E0.3 commit interface and authority; X5 outside E0. No authorization by implication.

Asset policy (proposal §2): adapt a without unauthenticated enroll, label identity or open-time schema; b without silent gaps/random lineage; b2 candidate adopt; client tests without automatic owner-token injection or weakened assertions; c without expiry replay or ignored receipt errors; d reference/new backup; e explicit restore only; g and patch-all reject as units. WS2 seam adapt; keeper reference only; Classic selective extraction; WS3 sanitized fixtures only; x_a/b/d/e/h port as regression candidates. No raw credentials/captures in repo. Review each hunk and dependencies, preserve source provenance.

Excluded: shell/app changes, federation transport, network listener, new presentation tables, production migrations, live data/credentials, service installation, provider activation, paid probes, changes to historical decisions, destructive cleanup. Stop affected work on authority bypass, secret leak, silent acknowledged loss, incompatible identity, unexpected migration, scope expansion, failed invariant, unresolved source conflict or resource pressure. Existing defects are baseline blockers, not permission to conceal them; isolated regression work may proceed only after authorization.

> Amended by [A-003](../amendments/A-003-working-environment.md): nothing joins this envelope. Review each increment against the E0 constraints in [working-environment.md](working-environment.md#e0-constraints-not-implementation-scope).
