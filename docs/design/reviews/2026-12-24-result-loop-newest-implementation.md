# UX review: only the newest result can be judged, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/result-loop-next |
| Build | b25e5298, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the branch and the second review |

## Summary

Changes first, for one thing. All six earlier findings are resolved: there is one Accept, and it belongs to the newest result. With up to three earlier results it is clear at a glance. After more rounds the history pushes the newest result and its button under the window.

## Verdict

Changes required

## Findings

### UXR-20261224-result-loop-newest-1: Step page: after a few rounds, the result he is judging is under the window

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Step page |
| Issue | Every earlier result has its own row, and what he said has its own bubble, above the newest one. With five earlier results the page opens on history. Accept starts 950 pixels down. The window ends at 900, 800 and 844. The line at the top says "It's finished and waiting for you" and doesn't say what. |
| Evidence | A step given out again and sent back, 1440 by 900, 1280 by 800 and 390 by 844, measured from the top of the page |
| Authority | The question for this review: is it clear at a glance which result he is judging |
| User impact | At a glance he sees "First result", then four "Next result", and has to scroll past them to find the one that matters. |
| Correction | Show one row, "4 earlier results", that opens the list. Under it keep only the last result, what he said about it, and the new one. |
| Acceptance criteria | With five earlier results, the newest result and Accept are in view when the page opens at those three sizes. |
| Design system gap | No |

### UXR-20261224-result-loop-newest-2: Step page: "First mate has it." reads as if it were about the new result

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Step page |
| Issue | The line belongs to an accept from earlier. It now stands by itself in the history, right above "Engineer's new result". |
| Evidence | Claimed and given out again, 1440 and 390, both themes |
| Authority | `docs/design/principles.md`, true state |
| User impact | He may think that First mate already has the result he is being asked about. |
| Correction | Leave it out once newer work has come. |
| Acceptance criteria | The history holds results and what he said, and nothing about sending. |
| Design system gap | No |

### UXR-20261224-result-loop-newest-3: Voyage: Ask First mate for a plan no longer looks like a button

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Voyage |
| Issue | While the unsent card leads, the button turns into plain text, set in a little from the sentence above. |
| Evidence | Print the posters, 1440 and 390, both themes |
| Authority | UX review rubric, consistency |
| User impact | It reads as a stray line. |
| Correction | Give it the outline the other quiet buttons have. |
| Acceptance criteria | Every button on the page has an edge or an icon. |
| Design system gap | No |

## Art direction within DC09

No artwork changed.

## Craftsmanship checks

Pictures were taken from the app in a hidden window at 1440 by 900, 1280 by 800 and 390 by 844, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | not tested | Not kept | 1440, 1280, 390 | Both | Step page, Voyage, Home | Not looked at on its own. |  |
| DC-A03 | not tested | Not kept | 1440, 1280, 390 | Both | Step page, Voyage, Home | Not looked at on its own. |  |
| DC-A04 | not tested | Not kept | 1440, 1280, 390 | Both | Step page, Voyage, Home | Not looked at on its own. |  |
| DC-A02 | not tested | Not kept | 1440, 1280, 390 | Both | Step page, Voyage, Home | Not looked at on its own. |  |
| DC-A05 | pass | Not kept | 1440, 1280, 390 | Both | Step page, Voyage, Home | Home's row with long names wraps at 390 and keeps Dismiss in view. |  |
| DC-A06 | fail | Not kept | 1440, 1280, 390 | Both | Step page, Voyage, Home | History comes before the result he is judging. | Finding 1 |
| DC-A07 | not tested | Not kept | 1440, 1280, 390 | Both | Step page, Voyage, Home | Not looked at on its own. |  |
| DC-A08 | not tested | Not kept | 1440, 1280, 390 | Both | Step page, Voyage, Home | Not looked at on its own. |  |
| DC-A09 | not tested | Not kept | 1440, 1280, 390 | Both | Step page, Voyage, Home | Not looked at on its own. |  |
| DC-A10 | not tested | Not kept | 1440, 1280, 390 | Both | Step page, Voyage, Home | Not looked at on its own. |  |
| DC-A11 | this review | Not kept | 1440, 1280, 390 | Both | Step page, Voyage, Home |  |  |

Corrected 2026-12-24. DC-A01 held a remark about alignment, but it checks for decorative capitals and code type. Finding 3 stands, outside this table. DC-A03 held a remark about what is read first, which is DC-A06. DC-A03 checks crew portraits and status. DC-A04 held a remark about what fits at 390, which is DC-A05. DC-A04 checks questions and long answers. DC-A11 said not tested, though this review is that check. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: the folded rows, his bubbles, Needs you rows.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Earlier findings result-loop-next-1 to 6, all resolved: one Accept; one list, oldest first, each result once; "Engineer says you accepted this, but you haven't here. Accept it if you agree."; Open First mate leads while First mate hasn't started, and Send leads otherwise; Home names the answers and their Voyages; Send back keeps its place and both buttons are in view at 390 when it is opened there.
- The change from what the coordinator asked for on the unsent card reads right on the screen.
- Home's lost answers row at 390, with a long question and seven answers: fits, nothing cut.
- "The step was given out again after this" says plainly why an older result was never answered.
- Product terminology: no Job or Fleet.
- Editorial pass: the input shows none.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Pictures | |
| Widths | 1440, 1280 and 390 | Pictures | |
| Interaction states | Changed, reworded, claimed, given out again, sent back elsewhere, second result, not sent, replaced, Send back opened and pressed empty at 390 | The real app in a hidden window, on a disposable Engine with an invented provider. Extra states were recorded on that Engine by the reviewer | |
| Home's lost answers | 1440 and 390 | Staged page with an invented host | Dismiss wasn't proven |
| Assembled composition and long content | Five earlier results | Pictures and measured positions | |
| Visible copy | On those surfaces | Read | |
| Contrast | No | | Not measured |
| Keyboard and focus | No | | Not repeated |
| Browsers | Electron, Chromium | | |
| Names and roles | No | | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | No | | Not tried |
| Builder's checks | sitting-press 213 and mission-press 1010 passed | Run by the reviewer | See below |
| `desktop/tests/conversation.cjs` | Fails at this commit | Line 527 looks for the first result inside the newest result's section, and it has moved out. The reviewer's copy, reading the whole page there, went on | A real pass needs the builder's fix |

The provider was a fake that follows a script, so a live crew's timing and words were not seen.

## Engineering handoff

1. Fold the earlier results into one row (1).
2. Mend the conversation check at line 527.
3. The two small ones (2, 3).

## Independence

A subagent of the coordinating session, with its own context. It ran the app itself. This is a third look, by the reviewer of the first two.

## Resolution

