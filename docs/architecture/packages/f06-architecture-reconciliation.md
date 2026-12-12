> Imported from `Marlotte_F06_Architecture_Reconciliation_v0.1.md` in *Marlotte Joint Baseline v1.0, UX Supplement 1* (archive sha256 `ca8b6e5ab9f517b3c9504e3c89b7fe2969cc435227ca4a90b1dd786ea01f60b0`).
>
> - Source sha256: `e15de5c317170717568df845ce5997854a164c1fd7f3e0ff466cac53b534a5fa`
> - Import: curated (named lines redacted, body otherwise byte-identical)
> - Removed: line 4: "user-supplied" made "owner-supplied"; "in the conversation" removed
> - Status on import: proposed reasoning; the ledger decides

# Marlotte — F06 Crew Direction architecture reconciliation
v0.1 | 2026-12-11 | Proposed architecture refinements, not ADR acceptance

Source: owner-supplied F06 Crew Direction reconciliation inputs. Compared against A05–A07, A09–A10 and UX–ARCH 01 joint amendments. No new source audit or runtime tests. Preserve all existing ADR statuses, P04.2-R01 further exploration, P03.1-R01 unreviewed, ADR-021-AM01 proposed amendment, G01–G19. P05.1 review remains pending.

## Traceability
| F06 | Disposition | Owner / existing gaps |
|---|---|---|
| 1 identity/responsibility/assignment/context/attempt | Existing distinctions; no new entity mandated | A05/A06/A10 G05 |
| 2 direct communication and multi-contributor discussion | No mandatory First mate routing | A06/A11 |
| 3 instruction lifecycle | Separate recorded instruction, interpretation, authority, delivery, acknowledgement, incorporation and observed effect; unknown remains unknown | A05/A07/A11 G10/G18 |
| 4 lightweight requests | Progressive formalization; substantial work uses existing operations/commitments | A06/A10 G16 |
| 5 reassignment | Change responsibility separately from cancellation; revalidate grants and conflicting claims before replacement; preserve partial results | A05/A09/A10 G05/G19 |
| 6 dissent and independence | Preserve attributable assessments; evaluate independence by context, exposure, method and requirements, not crew name | A11/A12 G04 |
| 7 readiness/capacity | Independent dimensions; no fixed process topology | A05/A06/A10 G05 |
| 8 late results | Preserve original assignment/attempt basis, subject to access/retention; assess current applicability; no automatic adoption or restoration of authority | A09/A10/A12 G01/G04 |
| 9 compound conditions | Compose independent state dimensions, not exclusive lifecycle | A05/A10/A13 G05/G06/G18 |
| 10 deck inspection | Shared authoritative subjects and observations; different depth and presentation, not separate truth | A13/A18 G06/G15 |

## Product direction inputs
Reusable autonomy profiles are policy templates with contextual refinement, not fixed grants. Resolve effective authority at action time; profile changes do not silently widen permissions. Voyage-specific continuation policies constrain new activation; pause does not assert termination. Ambiguity handling proportional to consequence and reversibility; no routine owner approval. Meaningful organization proposals precede application; proposal need not imply mandatory human approval when delegated authority exists. Contextual and dedicated authority inspection use same authoritative grant facts. Preserve cross-authority coordination under explicit grants.

## Validation additions
1. Active instruction received but incorporation unknown: do not report applied. 2. Reassign with partial results and live conflicting resource claim: block conflicting replacement admission, preserve prior attempt. 3. Late result after supersession: retain permitted evidence, assess against current requirements, no implicit grant. 4. Unavailable context plus active responsibility plus pending instruction plus partial checkpoint: expose all facts concurrently. 5. Distinct crew share implementation context: do not infer independent verification. 6. Direct specialist discussion without First mate available. 7. Above/Below Deck correlate same identities and facts. 8. Change autonomy profile during execution: enforce new authorization checks, reconcile existing effects, no false termination. 9. Unsupported provider checkpoint or redirect: explicit alternative, not simulated success.

Extend P03-INV-001 and INV-A01-003 rather than duplicate investigations: actual version-specific input delivery/incorporation visibility, checkpoint/continuation, interruption/termination, partial uncommitted work recovery, provider replacement, independent context, concurrent admission and resource enforcement. No provider guarantee established here.

All refinements are candidate implementation contracts. F06 UX proposals are not new ADR acceptance. Carry into A11/A12/A13/A15/A18/A19. Do not close any existing reconciliation gap solely on conceptual coverage.
