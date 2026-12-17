# UX review: One offline question, proposal

| | |
|---|---|
| Date | 2026-12-14 |
| Stage | proposal |
| Owning Job | 05-S4-A |
| Build | local/s4a-workspace · a6e41a2 / 4662f56927f5 |
| Reviewer | s4ux, independent review subagent |
| Input | Dispatch and Marlotte-05S4/A/renders/proposal{,-light}.png |

## Summary

The private draft, review dialog and attributed simulated reply form a clear sequence. The recipient and account roles are implicit.

## Verdict

Approved with nonblocking refinements

## Findings

### UXR-20261214-s4a-1: Clarify the audience

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | W1.2 review dialog |
| Issue | “Codex · Studio North · Draft revision 1” leaves the role of Studio North unclear. |
| Evidence | proposal.png, review dialog |
| Authority | Step 1, editorial-restraint-amendment.md §§17–18 and confirmation guidance |
| User impact | A person could mistake the account for another recipient. |
| Correction | Label the recipient and account. Separate the draft revision. |
| Acceptance criteria | Both widths identify who receives the selection and which account is used before confirmation. |
| Design system gap | No |

## Art direction within DC09

AD01–AD08 not tested. No artwork changed.

## Craftsmanship checks

M = Midnight 1180×900. F = Fieldnotes 360×740. M is proposal.png. F is proposal-light.png.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | Both | M, F | M, F | Type | Sentence case | — |
| DC-A02 | Not tested | — | — | — | Navigation | No navigation variants | — |
| DC-A03 | Not tested | — | — | — | Crew | No crew portraits | — |
| DC-A04 | Not tested | — | — | — | Review | Short sample only | — |
| DC-A05 | Not tested | — | — | — | Dialog | Long text absent | — |
| DC-A06 | Pass | Both | M, F | M, F | Exchange | Primary content leads | — |
| DC-A07 | Not tested | — | — | — | Workspace | No workspace resizing | — |
| DC-A08 | Not tested | — | — | — | Consultation | No rich consultation | — |
| DC-A09 | Not tested | — | — | — | Receipt | No revision transition | — |
| DC-A10 | Not tested | — | — | — | Focus | Static frames only | — |
| DC-A11 | Not tested | — | — | — | Composition | Proposal only | — |

## Shared component assessment

- Reused W1.2 composer, modal, buttons, article and simulation strip.
- Missing shared components — None identified.
- Bespoke where a shared one exists — None apparent.

## Words and composition

- Product terminology — No legacy terms. Technical identifiers stay secondary.
- Editorial quality — Scope and omissions are explicit. See finding 1 for audience roles.
- Visual composition — The review leads in Midnight. The narrow draft and reply remain distinct.
- Interaction quality — Return and simulated send are explicit. Recovery remains unverified.
- Editorial pass — Clarified selection guidance, added Private draft and identified the simulated reply.

## Design decisions

- Existing approved requirements applied — Owner principles, editorial restraint, DC03 and DC09. Consulted accepted_04 composer and streaming references.
- Proposed refinements — UXR-20261214-s4a-1, routine wording.
- New decisions needing owner approval — None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | Browser captures | Native app outside scope |
| Widths | 1180 and 360 | M and F | Other widths and reversed pairing absent |
| Interaction states | Review and reply | Static proposal | Hover absent |
| Assembled composition and long content | Partial | Short question | No long example |
| Visible copy | Yes | Read all supplied frames for this review | — |
| Contrast | No | — | No measured evidence |
| Keyboard and focus | Partial | Selected draft visible | Static proposal |
| Names and roles | No | — | Sketch only |
| Screen reader | No | — | No owner VoiceOver check |
| Text scaling | No | — | Native scaling unavailable |
| Reduce Motion | No | — | No motion evidence |

## Engineering handoff

Clarify the audience. Verify partial and oversized selections, Escape, uncertain receipts, stop, withdrawal and late answers with a newer draft.

## Independence

A separate subagent in the same task and model family reviewed the dispatch and evidence without the implementer’s private reasoning. Independence is partial.

## Resolution

UXR-20261214-s4a-1 resolved in dc6c991. Recipient and account are explicit. Reinspected in the implementation review.
