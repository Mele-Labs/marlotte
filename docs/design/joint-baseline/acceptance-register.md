> Imported from `04_ACCEPTANCE_SOURCE_REGISTER.md` in *Marlotte Joint Baseline v1.0, UX Supplement 1* (archive sha256 `ca8b6e5ab9f517b3c9504e3c89b7fe2969cc435227ca4a90b1dd786ea01f60b0`).
>
> - Source sha256: `42a0bb75c1b51858ee202f975f629d58a691b7a84fdef1d20d68ce03c4200d76`
> - Import: verbatim
> - Removed: nothing
> - Status on import: none in the design authority index until the design system owner records a design ledger entry for this folder (see [docs/design/authority.md](../authority.md))

> Amended by [`ship-experience-v1`](../design-ledger.md#ship-experience-v1), ledger version 22: SHX-A01 to SHX-A08 and the evidence dispositions are in [acceptance-closeout.md](../acceptance-closeout.md), and the craftsmanship checks DC-A01 to DC-A11 in [craftsmanship/ACCEPTANCE.md](../craftsmanship/ACCEPTANCE.md). They add to this register and do not renumber it. Every scenario is still unexecuted.

# Acceptance source register
All tests unexecuted here. Preserve original IDs and status. Do not sum overlapping registers as coverage.

## Frozen consolidated UX
# Behavioral acceptance and review gates
Original quiz, planning and motion acceptance sets are included in their archives. The following consolidated scenarios supplement them; all are requirements or proposed tests, not passed tests. A = established experience invariant, P = candidate detail.

| ID | Scenario | Expected behavior | Status |
|---|---|---|---|
| UX-01 | Theme/pack switch | Preserve source, draft, selection, focus, layout and compatible view state | A |
| UX-02 | Native accessibility | Keyboard, VoiceOver, contrast, Reduce Motion and real hit targets | A |
| UX-03 | Local send delay | Immediate feedback, no fabricated receipt or progress | A |
| UX-04 | Disconnect | Last confirmed state; reconcile before unsafe retry | A |
| UX-05 | Parallel crew | Independent progress and delivery; no global failure | A |
| UX-06 | Tool activity | Compact meaningful outputs; expand evidence | A |
| UX-07 | Pinned reference | New revision does not rewrite cited evidence | A |
| UX-08 | Verification failure | Expected/observed, evidence, cause uncertainty, correction and independent follow-up | A |
| UX-09 | Live quiz revision | Preserve unaffected answers; material changes reconfirm | A |
| UX-10 | Interrupted submission | Stable identity; no duplicate decision or dispatch | A |
| UX-11 | Plan edit during execution | Move/reprioritize without implicit interruption | A |
| UX-12 | Partial milestone | Retain outstanding requirements and distinguish acceptance from fulfillment | A |
| UX-13 | Cross-Engine partial acceptance | Preserve independent commitments and explain outstanding portion | A |
| UX-14 | Return after absence | Meaningful changes, freshness, resume exact context | A |
| UX-15 | Attention overload | Consolidate related reports, preserve independent findings and required input | A |
| UX-16 | Review vs approval | Reading does not authorize work or resolve decision | A |
| UX-17 | Deferred decision | Contextual resurfacing without repeated interruption | P |
| UX-18 | Organization proposal | Respect effective Voyage policy and human pins | A |
| UX-19 | Specialist initiates work | Authorized admission without mandatory First mate approval | A |
| UX-20 | First mate unavailable | Eligible authorized collaboration continues | A |
| UX-21 | Conflicting work | Resource enforcement and contextual coordination | A |
| UX-22 | Delegation loop | Bound repeated activation and no-progress cycles | P |
| UX-23 | Profile change | No implicit permission grant or cancellation | A |
| UX-24 | Revocation mid-operation | Prevent subsequent unauthorized actions; reconcile committed effects | A |
| UX-25 | Direct instruction | Receipt distinct from incorporation | A |
| UX-26 | Handover | Preserve partial work and reconcile prior execution separately | A |
| UX-27 | Late result | Retain provenance, assess applicability, no authority resurrection | A |
| UX-28 | Independent reviewer | Actual provenance, no role-label assurance | A |
| UX-29 | Branch discussion | Origin preserved; no automatic permission expansion | A |
| UX-30 | Concurrent messages | Stable attribution, no scroll hijack | A |
| UX-31 | Switch discussion | Restore drafts, references, recipient and reading context | A |
| UX-32 | Restricted source | No unauthorized derived content or metadata | A |
| UX-33 | Option-drag live view | Same source, independent view, no rerun | A |
| UX-34 | Remove view | No source deletion or operation cancellation | A |
| UX-35 | Custom renderer | Isolation, host mediation, lifecycle and truthful failure | A |
| UX-36 | Agent workspace proposal | Visual preview, no source mutation, respect pins | P |
| UX-37 | Active interaction during rearrangement | Stage incompatible updates; preserve focus and draft | A |
| UX-38 | Narrow window | Adapt layout without overwriting intended arrangement | P |
| UX-39 | Synchronization | Only declared compatible capabilities | P |
| UX-40 | Undo arrangement | No implied external rollback | A |
| UX-41 | Build update | Explicit identity, preview/channel distinction, no silent replacement | A |
| UX-42 | Native lab playback | Isolated deterministic fixtures, no actual dispatch | A |

## Quiz source
# Native acceptance matrix
Each row requires actual native evidence and independent review; HTML fixture success is not production verification.

| ID | Scenario | Expected |
|---|---|---|
| Q01-01 | Simple yes/no | Compact, explicit selection and submit; no unnecessary review |
| Q01-02 | Navigate back and forth | Selection, notes and drafts retained; no auto advance |
| Q02-01 | Discuss current question | Contextual composer, same question remains visible |
| Q02-02 | Agent adds/reorders option | Selection preserved by ID |
| Q02-03 | Material edit or withdrawal | Prior response retained, review required, no silent approval |
| Q02-04 | Cross-question edit | Only affected responses flagged |
| Q03-01 | Interact with prototype | No implicit answer selection; keyboard focus contained appropriately |
| Q03-02 | 40 screenshots | Compact collection, inspect at useful size |
| Q03-03 | Asset preparation fails | Local failure, last usable revision retained, safe retry only |
| Q03-04 | Reuse asset | Same identity, independent view state, pinned submitted revision |
| Q04-01 | Compare A/C while B selected | Independent states retained |
| Q04-02 | Sync compatible assets | Shared viewport/theme; unlink works; unsupported capabilities explicit |
| Q04-03 | Annotate asset region | Exact revision and region preserved |
| Q04-04 | Update during interaction | No unexpected replacement, focus or scroll change |
| Q04-05 | Navigate during refinement | Background work continues; quiet return link |
| Q05-01 | Combine proposals | New identity, source provenance, originals retained |
| Q05-02 | Conditional acceptance | Requirements retained and linked to verification |
| Q05-03 | Ranking/delegation/defer | Distinct semantics, no implicit approval |
| Q05-04 | Split/merge question | Unaffected answers retained; affected ones reviewed |
| Q05-05 | Conflicting constraints | Evidence and explicit resolution, no silent override |
| Q05-06 | Human proposal | First-class answer, attributed to human |
| Q06-01 | Review changed selection | Compare exact revisions; explicit reconfirmation |
| Q06-02 | Partial submission | Unanswered/deferred explicitly recorded |
| Q06-03 | Completed quiz | Compact result, expandable pinned decisions |
| Q06-04 | Follow-through | Conditions linked to actual findings and independent verification |
| Q06-05 | Supersede decision | Original immutable, affected work assessed |
| Q07-01 | Close/reopen app | Restore all working state and unsent drafts |
| Q07-02 | Disconnect | Cached material usable; truthful delivery state |
| Q07-03 | Lose submit ack | Reconcile original identity, no duplicate effects |
| Q07-04 | Return days later | Consequential changes surfaced; resume context |
| Q07-05 | Concurrent agent revisions | Conflicts detected; coherent asset manifest |
| ALL-01 | Theme/width switch | No data loss; native Midnight/Fieldnotes; 1440×900 and constrained |
| ALL-02 | Keyboard/Reduce Motion | Accessible focus, navigation, announcements; no nonessential motion |
| ALL-03 | Editorial review | No decorative accent edges, redundant copy, fake progress or button walls |

Suggested delivery gates: existing contract audit; native component/fixture checkpoint; end-to-end revision and submission slice; recovery integration; advanced presentations and adaptive responses; independent UX review and correction. Report unsupported prerequisites rather than marking them passed.

## First mate source
# Consolidated acceptance scenarios (proposed, not executed)
Trace families to SPECIFICATION.md; this is a compact consolidation, not a verbatim reproduction of every prior inline register.

| ID | Study | Scenario and expected behavior |
|---|---|---|
| FM01 | F01 | Return with no meaningful change: restore context without mandatory briefing. |
| FM02 | F01/F06B | Return after changes: preserve draft, pinned revision, selection and reading anchor. |
| FM03 | F02/F07B | Agent proposes rearrangement: preview under effective policy, protect pins and active interaction. |
| FM04 | F03 | Quiet attention: required authorization remains visible; routine activity need not interrupt. |
| FM05 | F03/F07 | Shared issue: group attention without merging distinct findings or claiming uncertain equivalence. |
| FM06 | F04/F08 | Profile change: no new permissions or implicit cancellation. |
| FM07 | F04 | Ambiguous instruction: investigate or clarify proportionally; reversibility does not grant authority. |
| FM08 | F04/F06 | Revocation during work: prevent future unauthorized actions, reconcile committed effects and late results. |
| FM09 | F04 | Autonomous continuation: stop at meaningful applicable boundary, no fabricated work. |
| FM10 | F05 | Retrieve superseded specimen: apply governing amendment, retain historical source. |
| FM11 | F05 | Session replacement: assemble authorized applicable context, do not claim understanding from receipt. |
| FM12 | F05 | Misalignment: correct interpretation, preserve original evidence and independently verify actual correction. |
| FM13 | F06 | Specialist initiates substantial authorized work: normal admission without mandatory First mate approval. |
| FM14 | F06 | Handover: retain partial work, distinguish attempt and responsibility. |
| FM15 | F06B | Mention vs recipient vs invite: no implicit authority or disclosure. |
| FM16 | F06B | Branch discussion: retain origin and independently evaluate access. |
| FM17 | F06B | Concurrent contributions: stable attribution, no forced scroll. |
| FM18 | F06B | Uncertain receipt: reconcile stable identity before retry. |
| FM19 | F07 | Switch Voyage: independent coordinator, draft and applicable authority. |
| FM20 | F07 | Cross-Engine partial acceptance: retain accepted and unknown outcomes separately. |
| FM21 | F07 | Regression: source correction and consumer adoption/verification separate. |
| FM22 | F07 | Limited preview: coherent scope and containment, original milestone unchanged. |
| FM23 | F07 | Overlap: preserve independent investigation and partial results. |
| FM24 | F07 | Archive source Voyage: applicable authorized outputs remain usable. |
| FM25 | F05/F07/R01 | Revoked source: reassess derived disclosure, including metadata. |
| FM26 | F07B | Second live view: independent state, shared source, removal does not delete source. |
| FM27 | F07B | Narrow window: adapt without overwriting intended arrangement. |
| FM28 | F07B | Unsupported synchronization: reject safely. |
| FM29 | F07B | Undo placement: no reversal of source mutation or external effect. |
| FM30 | R01 | Natural review request: no mandatory configuration. |
| FM31 | R01 | Model override: persistent crew configuration unchanged. |
| FM32 | R01 | Different model/shared context: no automatic independence claim. |
| FM33 | R01 | Reviewer becomes implementer: assess verification independence anew. |
| FM34 | R01 | Dissent: preserve original positions and synthesis provenance. |
| FM35 | R01 | Accept concern/reject solution: retain finding, no implicit amendment. |
| FM36 | R01 | Subject revised: assess applicability, retain original review. |
| FM37 | R01 | Budget or reviewer unavailable: retain partial coverage, unknown usage/outcomes truthful. |
| FM38 | R01 | Recursive critique: bounded stopping conditions. |
| FM39 | F08 | Small Voyage: no mandatory profile, review or workspace setup. |
| FM40 | F08 | Shortcut and contextual access: same experience/state. |
| FM41 | F08 | Above/Below inspection: corresponding actual responsibility and exact return context. |
| FM42 | F08 | Compound interruption: preserve draft, evidence, independent commitments and uncertainty. |

## Planning source

1. Switch representations, theme and layout without losing selection/draft. 2. Resize continuously and via keyboard. 3. Move running activity without interrupting operation. 4. Undo organization without claiming external rollback. 5. Concurrent edits preserve drafts and reconcile compatible changes. 6. Large nested plan supports focus and historical retrieval. 7. Incoming move preserves pinned evidence and reading context. 8. Compound failures consolidate related issues and retain independent findings. 9. Disconnect retains last confirmed state and prevents duplicate dispatch. 10. Return after absence explains meaningful changes and restores context. 11. Deliverable materializes through shared identity. 12. Delivery is distinct from verification. 13. Partial acceptance preserves deferred requirements. 14. Shared delay affects only dependent activities. 15. Reject activation of cyclic prerequisites. 16. Breaking contract revision retains pinned consumers until migration. 17. Conflicting decisions retain scope and authority. 18. Regression preserves historical evidence and triggers targeted reassessment. 19. Duplicate work assessed semantically before consolidation. 20. Shared resource conflict respects actual capacity. 21. Suspended source retains established outcomes. 22. Revoked access prevents unauthorized derived disclosure. 23. Cross-Voyage concurrent edits avoid inconsistent partial changes. 24. Local decisions do not silently become global. 25. Referenced evidence deletion respects retention and dependencies. 26. Priority change does not silently interrupt running work. 27. Independent review covers both themes, keyboard, accessibility, Reduce Motion and real Engine recovery. These are proposed tests, not completed tests.


## Additional targeted investigation cases (proposed, not new accepted directions)
- LT4-01 shared host: same artifact inline/focused/spatial, contextual controls without reflow, keyboard discovery, return exact context.
- LT4-02 adaptive update: compatible change preserves active interaction; incompatible revision staged; pinned evidence unchanged; security revocation immediate.
- LT4-03 exploration candidate: local controls do not dispatch work; explicit action pins configuration and preserves existing draft; no implicit grant.
- LT4-04 two live views: independent state, resize, removal, renderer crash and recovery; no duplicate source or execution.
- LT4-05 complete arrival vs incremental content: no fabricated progress or historical replay.
- JR-UX integrated Marlotte test: use original 01 verbatim; actual validated harnesses, no fixture-only success.
