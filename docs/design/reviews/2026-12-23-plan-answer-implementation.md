# UX review: Answers in the Sitting, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | The `desktop/answer-keeps` implementer |
| Build | `desktop/answer-keeps` at `6b234f84` |
| Reviewer | Review subagent of the dispatching session |
| Input | The dispatch prompt, kept as private crew evidence outside the repository |

The reviewer returned its findings to the dispatcher and filed nothing. The owning Job copied them here afterwards. Where the template asks for something the reviewer did not report, this record says so.

## Summary

The four earlier refinements are closed: a note stays on its answered card, announcements fit a narrow window and failures stay longer, the lost-connection wording is true, and the page moves on only from the card. One older gap should be fixed soon.

## Verdict

Approved with nonblocking refinements.

## Findings

The reviewer rated these Medium, Low and Low. This record maps Medium to Major and Low to Minor.

### UXR-20261223-plan-answer-1: The card asks for something the owner can't do

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Sitting, an answer refused or interrupted whose question has left the brief |
| Issue | The card says "Try again if you still mean it" or "Shorten it and try again", with the options disabled, no text box and no button. It still says "Marlotte records this as your answer." |
| Evidence | Pressed at 1440 and 390, both themes |
| Authority | Not reported by the reviewer |
| User impact | The answer wasn't recorded and the card gives no way forward. The failure itself is reported honestly. |
| Correction | With no form, drop "try again" and the "Marlotte records this" line, say that it can't be answered here, and offer to open the Voyage. The proper fix is to offer the form whenever the question is still open in the Engine. |
| Acceptance criteria | A card with no form never asks for another try, and has a way to the Voyage. |
| Design system gap | Not assessed |

### UXR-20261223-plan-answer-2: A success can hide a failure not yet read

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Sitting announcements, two answers finishing close together |
| Issue | "Approve this plan? Not recorded…" was replaced about 0.3 s later by "Keep the rail? Recorded.", which cleared after 4 s. |
| Evidence | Pressed at 1440 and 390, both themes |
| Authority | Not reported by the reviewer |
| User impact | The owner could see only the good news. The failed question keeps its mark in the list and the reason on its card. |
| Correction | Hold the success until the failure's 10 seconds end, or show both. |
| Acceptance criteria | A failure stays readable for its full time whatever is announced after it. |
| Design system gap | Not assessed |

### UXR-20261223-plan-answer-3: Keyboard focus leaves the question list

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Sitting at 1440, focus on a list row when an answer is recorded or refused |
| Issue | Focus drops to the page section, even after a refusal, when the row is still there. At 390 focus stays on the "open decisions" row. |
| Evidence | Pressed at 1440 |
| Authority | Not reported by the reviewer |
| User impact | A keyboard user loses their place in the list. |
| Correction | Put focus back on the same row. If it is gone, use the card's heading. |
| Acceptance criteria | After a refusal the same row has focus; after a recorded answer removes the row, the card's heading does. |
| Design system gap | Not assessed |

## Art direction within DC09

No art is affected.

## Craftsmanship checks

DC-A01 to DC-A11 were not reported row by row. Not tested, for want of a record.

## Shared component assessment

Not reported.

## Words and composition

The reviewer read the lost-connection, refusal and announcement wording and raised only finding 1. No separate assessment was reported.

## Design decisions

- Existing approved requirements applied: not reported
- Proposed refinements: the corrections above
- New decisions needing the owner's approval: None

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Fieldnotes and Midnight | Hidden Chromium on a staged page with a stand-in host | |
| Widths | 1440 and 390 | Same | Widths between, including the 48em switch point |
| Interaction states | Sending, unknown, recorded, refused, plan changed, connection lost | Pressed | At 390: returning to a note through the Overview's settled line, and opening the card when the only answer is unconfirmed. The script completed neither. |
| Assembled composition and long content | Not reported | | |
| Visible copy | Yes | Read in renders | |
| Contrast | Not reported | | |
| Keyboard and focus | Yes | Read from the page | |
| Names and roles | Names | Read from the page | |
| Screen reader | | | Unverified |
| Text scaling | | | Largest size not checked |
| Reduce Motion | Not reported | | |

The packaged app, a real Engine, a real connection loss and a restart were not tested.

## Engineering handoff

Fix finding 1 first, then 2 and 3.

## Independence

A subagent with its own context, which built the pinned commit in its own copy and pressed it with its own scripts. Same session and model family, so independence is partial.

## Resolution

All three are corrected on `desktop/green-tests`, in the commit that adds this record's rows. That correction has not had an independent UX recheck.

| Finding | Status | What changed |
|---|---|---|
| 1 | resolved | "Not recorded. This question isn’t in the current list, so you can’t answer it here.", with Open Voyage. A refusal that already says why it can't be answered keeps its reason. Offering the form whenever the question is still open in the Engine is not built. |
| 2 | resolved | What is announced while a failure is up goes beside it, and the failure keeps its 10 seconds. |
| 3 | resolved | Focus returns to the same row, or to the card's heading when the row is gone. |
