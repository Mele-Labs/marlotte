# UX review template

Copy everything below the line into `docs/design/reviews/YYYY-MM-DD-SURFACE-STAGE.md` ([reviews/README.md](reviews/README.md)) and fill it in. Keep every heading; write "None" under one that has nothing. The copy lives one folder down, so it names other docs as plain paths, not links.
What each part asks of the reviewer is in [ux-review.md](ux-review.md).

---

# UX review: SURFACE, STAGE

| | |
|---|---|
| Date | YYYY-MM-DD |
| Stage | `proposal` or `implementation` |
| Owning Job | |
| Build | Branch, and commit or build |
| Reviewer | The Job, subagent or checkpoint that wrote this |
| Input | Where the review input is |

## Summary

The overall quality of the experience, and whether its direction is consistent with Marlotte. Three sentences at most.

## Verdict

One of:

- Approved
- Approved with nonblocking refinements
- Changes required
- Design decision required
- Insufficient evidence

## Findings

One block per finding, Blocking first.

### UXR-YYYYMMDD-SURFACE-N: short title

| | |
|---|---|
| Kind | Compliance, Quality or Evidence (`ux-review.md`, What you judge) |
| Severity | Blocking (serious usability, accessibility, correctness or design-system violation), Major (significant experience quality), Minor (localised refinement) or Suggestion (optional) |
| Surface | The surface or component, with its `CATALOGUE` id if it has one |
| Issue | What you observed |
| Evidence | The render, report, test or file and line you saw it in |
| Authority | The spec, ledger entry or principle, and its step in `authority.md` |
| User impact | Why it matters to the person |
| Correction | What to change |
| Acceptance criteria | How the owning Job and a re-review know it is fixed |
| Design system gap | Yes, with the earlier finding's id, or No |

## Art direction within DC09

Name the collection, reference, curated or personal combination and placement. For significant artwork record each result as pass, fail or not tested with reason. Reference the relevant DC09 renders, appearance and viewport. Record the visible impact and corrected comparison. Explain once if no art is affected.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | | | |
| AD02 Environmental artwork | | | |
| AD03 Lighting and color | | | |
| AD04 Character consistency | | | |
| AD05 Brand composition | | | |
| AD06 Visual hierarchy | | | |
| AD07 Collection coherence | | | |
| AD08 Customization independence | | | |

## Craftsmanship checks

From `craftsmanship-addendum.md`, Craftsmanship regression checks. One row per check; a check that doesn't bear on the surface is "not tested", with why. A passing functional test never changes a row. The names here are short. The pass condition is the one in the addendum, so read it before you fill a row. A remark that fits no check is a finding, not a row.

For [workspace cases](workspace-refinements.md#acceptance-and-regression-register), repeat the applicable row per scenario. In Finding, link the original example and name the rule, surface and other affected consumers. In Correction, link the revised evidence and retest. Separate candidate details from required behavior.

For [conversation comparisons](conversation-composition.md#geometry-and-visual-evidence), record CC01–CC06 with the relevant DC-A rows. Attach matched baseline and revised captures, reference where available, transition, scales, motion, input, anchor offsets, bottom gap, spacing, reading state, expected and actual deltas, tolerance rationale and independent visual verdict. Mark omissions with reasons. Record the excluded activity treatment separately.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 No decorative capitals or code type | | | | | | | |
| DC-A02 Navigation rows: icons, labels and counts line up and hold still | | | | | | | |
| DC-A03 Crew: portraits and status slots line up, status true | | | | | | | |
| DC-A04 Questions and long answers: full text, edit and submit in reach | | | | | | | |
| DC-A05 Long titles and narrow panes: nothing needed is cut off | | | | | | | |
| DC-A06 Main content leads, nothing repeated | | | | | | | |
| DC-A07 Workspace blocks: contents readable, controls in context | | | | | | | |
| DC-A08 Consultation and review: room for the material, disagreements lead | | | | | | | |
| DC-A09 Counts, briefing and review agree after a change | | | | | | | |
| DC-A10 Themes, keyboard, focus and reduced motion still work | | | | | | | |
| DC-A11 Independent review of the running surface | | | | | | | |

## Shared component assessment

- Reused:
- Missing shared components:
- Bespoke where a shared one exists:

## Words and composition

What the renders show, copy included, under each heading of `ux-review.md`, What you judge, I. Name the findings that follow from each.

- Product terminology:
- Editorial quality:
- Visual composition:
- Interaction quality:
- Editorial pass: what the input says the pass changed, or that it shows none
- First mate communication (L, [A-008](../amendments/A-008-first-mate-communication.md)), where First mate speaks to the person, or "not applicable":

## Design decisions

- Existing approved requirements applied:
- Proposed refinements (not approved until the owner says so):
- New decisions needing the owner's approval:

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | | | |
| Widths | | | |
| Interaction states | | | |
| Assembled composition and long content | | | |
| Visible copy | | | |
| Contrast | | | |
| Keyboard and focus | | | |
| Names and roles | | | |
| Screen reader | | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | | | Unavailable: not honoured yet |
| Reduce Motion | | | |

## Engineering handoff

What the owning Job does next, in order, so it can act without rereading the review.

## Independence

The mechanism used (subagent or checkpoint, from `ux-review-workflow.md`, Dispatch) and what the reviewer could not see of the implementer's reasoning. A checkpoint says: "No independent review: written by the implementing agent."

## Resolution

Filled in by the owning Job: each finding's status, the commit that fixed it or the ruling that settled it.
