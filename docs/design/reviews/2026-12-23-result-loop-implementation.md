# UX review: result loop, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | desktop/result-loop |
| Build | `desktop/result-loop` at 40770624 |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message: the journey to press and what to judge. It named one known fault (finding 9) and left quizzes out |

## Summary

The loop works from a goal to an accepted second result, by mouse and by keyboard, and what he presses is recorded and told truthfully in most places. It is weakest where it matters most: whether work waits on him, the page he judges a result on, and the end. The start of the journey looks finished; the result does not yet.

## Verdict

Changes required

## Findings

### UXR-20261223-result-loop-1: Voyage, Home, sidebar: work that waits on him reads as in progress or not started

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Voyage, Home, sidebar |
| Issue | After the go-ahead First mate stops to ask permission to write a file. The Voyage says "In progress" and, to a screen reader, "Nothing needs you in this Voyage." Home's card and the sidebar's mark say "Not started". Only First mate's own row and Home's line under the Ship's name say "Waiting on you", and at 390 the sidebar is closed. The same happens after he sends a result back. |
| Evidence | Voyage, Home and sidebar text and renders right after "Start", and again after Send back |
| Authority | docs/design/principles.md; app contract, true state; DC-A09 |
| User impact | He gave the go-ahead and leaves. Nothing moves until he happens to open the conversation. |
| Correction | Count First mate's open permission under Needs you on Home and on the Voyage it belongs to, with a button that opens it. Give the card and the sidebar the step's state. |
| Acceptance criteria | With a permission open, the Voyage, Home and the sidebar all say it needs him, at 1440, 1024 and 390, and none says Not started. |
| Design system gap | No |

### UXR-20261223-result-loop-2: Voyage, Home: an accepted Voyage still says Running and never says what he got

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Voyage, Home |
| Issue | The only step is accepted and reported done. Home's card says "Running", the sidebar says "0/1 verified", and the Voyage looks as it did before the work. "There are 3 notes", the answer to his goal, is on neither. |
| Evidence | Voyage and Home, both themes, after "Then that's done." |
| Authority | True state in AGENTS.md; docs/design/goal-to-result/README.md; docs/design/principles.md |
| User impact | The journey has no ending. He can't tell it is finished or find the result again. |
| Correction | When every step is accepted, say so on the card, the sidebar and the Voyage. Lead the Voyage with the accepted result in his crew's words, and who accepted it when. |
| Acceptance criteria | After the last Accept nothing says Running, and the result can be read on the Voyage without opening a step. |
| Design system gap | No |

### UXR-20261223-result-loop-3: Conversation: "It's ready for you to look at" leads nowhere

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Conversation |
| Issue | The line has no link and no card. "Reported a result" opens to raw fields and JSON (`{"voyage":"count-the-notes","step":"s1",...}`). To see the result he goes to Home or the Voyage. |
| Evidence | Conversation after the first and second result, 1440 and 390 |
| Authority | First mate communication contract: no internal identifiers; DC-A06 |
| User impact | The conversation is where he gave the goal, and it drops him at the moment that matters. |
| Correction | Show a result card there, as a question gets one: the result, and a button that opens it. Keep raw fields out of the row. |
| Acceptance criteria | From the conversation one press opens the result, and no identifier or JSON shows. |
| Design system gap | No |

### UXR-20261223-result-loop-4: Result page: status lines come first, the result is small, and neither answer leads

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Result page |
| Issue | Five status phrases stand above the result, among them "Assignment reported by First mate" and "Awaiting verification · Awaiting acceptance". The result is one line of body text with a native triangle under it. Accept and Send back are two small outlined buttons, equal and 5 px apart. Two sentences explain them. The Voyage's picture is gone, and "Overview" is marked although this is a result. The Review tab calls the same step "In progress" while this page says "In review". After Accept his words are headed "Your reason". |
| Evidence | Result page in both themes at 1440, 1024 and 390; Review tab |
| Authority | Editorial restraint amendment; docs/design/product-terminology.md; DC-A06 |
| User impact | This is the page he judges the work on, and it reads like a form. It is the shallow part he has complained of. |
| Correction | Lead with the result, large, then what was checked. Fold the asked-for outcome and status into one line. Make Accept the main button. Label the box "What should change". Use one state name everywhere. |
| Acceptance criteria | The result is the first thing read under the title, one button leads, and no line repeats another. |
| Design system gap | No |

### UXR-20261223-result-loop-5: Second result: nothing recalls what he asked for

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Second result |
| Issue | The second result replaces the first in place. His "Say it in a sentence" and the first result are gone from the page, and nothing says this is a second try. Home shows the same row as before. |
| Evidence | Result page and Home before and after the second result |
| Authority | docs/design/principles.md; DC-A09 |
| User impact | He can't judge whether his request was met without remembering it. |
| Correction | Above the second result show "You asked: Say it in a sentence", with the first result one press away. Say "Changed after you sent it back" on Home and the Voyage. |
| Acceptance criteria | On the second result his words and the earlier result can both be read. |
| Design system gap | No |

### UXR-20261223-result-loop-6: A decision that didn't go: Send doesn't look like a button, and trying again changes nothing

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | A decision that didn't go |
| Issue | "Send to First mate" is plain indented text until the pointer is on it. When it fails again, the row leaves and comes back within half a second with the same words. It doesn't say First mate didn't start, and doesn't lead to where that is explained. Home says "Didn't start" and nothing about the unsent acceptance. The keyboard's place is lost after the press. |
| Evidence | Result page, Voyage and Home with First mate unable to start; second press; focus read after each |
| Authority | UX review rubric, recovery; docs/design/components.md; DC-A10 |
| User impact | He presses, sees nothing happen, and doesn't know what to do next. |
| Correction | Use the shared outlined button. After a failed try say why, and offer "Open First mate". Put the row in Needs you on Home. Keep the keyboard on the row. |
| Acceptance criteria | The button reads as one at rest, a failed second try is told apart from the first, and Home shows it. |
| Design system gap | No |

### UXR-20261223-result-loop-7: First goal: Start First mate leaves the goal unsent

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | First goal |
| Issue | If he cancels the one question about starting First mate, his goal says "Not sent." "Start First mate" then starts it, but the goal still says "Not sent" and needs a second press, and the keyboard is left on nothing. |
| Evidence | Conversation after Cancel, then Start First mate |
| Authority | UX review rubric, recovery and focus |
| User impact | He started First mate to send that goal. An idle First mate and an unsent goal look like a fault. |
| Correction | Send the waiting goal when he starts First mate from there. Put the keyboard in the message box. |
| Acceptance criteria | One press on Start First mate sends the goal. |
| Design system gap | No |

### UXR-20261223-result-loop-8: Voyage: the plan sits under empty and finished things

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Voyage |
| Issue | At 1024 and 390 the Conversation card and an empty Pages section come before the plan, so the plan he is asked to approve starts below the first screen or at its foot. Pages is empty although the plan has a Page. A finished quiz keeps its box above Needs you to the end. The plan doesn't show what a step should produce, and its link says "Read the plan's Page" rather than the Page's title. "Revision 3" tells him nothing. |
| Evidence | Voyage at all three widths before the go-ahead, with a result, and after acceptance |
| Authority | docs/design/principles.md; editorial restraint amendment; DC-A06 |
| User impact | He approves a plan he has to look for. |
| Correction | Below Needs you, put the plan first at every width. List the plan's Page under Pages by its title. Move a finished quiz to Decided. Show each step's outcome before the go-ahead, and drop the revision number. |
| Acceptance criteria | At 390 by 844 the plan's first step shows without scrolling when nothing else needs him. |
| Design system gap | No |

### UXR-20261223-result-loop-9: Sidebar: "First mate" drops to its own line under a Page's title

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Sidebar |
| Issue | For a moment after First mate makes a Page, its label wraps under "How I'd count them", at the left edge, and pushes the rows down. All Pages shows the same label at the right. Known to the builder. |
| Evidence | Sidebar at 1440 while First mate wrote the plan |
| Authority | DC-A02 |
| User impact | The list jumps as he reads it. |
| Correction | Keep the label on the title's line and shorten the title, or show First mate's portrait instead. |
| Acceptance criteria | No row changes height when First mate writes a Page. |
| Design system gap | No |

### UXR-20261223-result-loop-10: Step page at 390: Settings touches the window's edge

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Step page at 390 |
| Issue | The way back is wider than the title it replaces, so Settings ends at 390 of 390. On the Voyage it has its usual margin. |
| Evidence | Header buttons measured at 390 |
| Authority | `docs/design/ux-review.md`, I, visual composition |
| User impact | The bar looks broken. |
| Correction | Let the Voyage's name shorten before the buttons move. |
| Acceptance criteria | Settings keeps the same place on the Voyage and on its steps. |
| Design system gap | No |

### UXR-20261223-result-loop-11: Answers: three small untruths and gaps

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Answers |
| Issue | For about a twentieth of a second after Send back it says "This doesn't start the work again", then that First mate has it. With the Engine away it says "Not recorded yet" and doesn't say whether he accepted or sent back. At 1440 by 800 with the evidence open, "Say why you're sending it back" is cut off by the window's foot. |
| Evidence | Text recorded on every change after the press; renders with the Engine stopped and with an empty reason |
| Authority | True state in AGENTS.md; UX review rubric, errors |
| User impact | Each makes him doubt what he pressed. |
| Correction | Drop the first sentence where First mate is told. Say "You accepted this" or "You sent this back" while it waits. Put the error between the box and the buttons. |
| Acceptance criteria | None of the three can be reproduced. |
| Design system gap | No |

## Art direction within DC09

No artwork changed in this build, so AD01 to AD08 were not tested. The Voyage's picture leaves on the result page (finding 4).

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no new or changed artwork | None | None |

## Craftsmanship checks

Pictures were taken from the running app at 1440 by 800, 1024 by 800 and 390 by 844, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Not tested | | | | | | |
| DC-A02 | Fail | Sidebar | 1440, 390 | Both | Sidebar row | 9 | Stable rows |
| DC-A03 | Not tested | | | | | | |
| DC-A04 | Not tested | Quizzes were left out of this review | | | | | |
| DC-A05 | Not tested | The sample's titles are short | | | | | |
| DC-A06 | Fail | Voyage, result page | All | Both | Order | 4, 8 | Content first |
| DC-A07 | Not tested | No workspace panes here | | | | | |
| DC-A08 | Not tested | No consultation here | | | | | |
| DC-A09 | Fail | Voyage, Home; second result | All | Both | Status, result page | 1, 2, 5 | True state. Recall his words |
| DC-A10 | Fail | Focus after Start and Send | 1440 | Midnight | Conversation, Voyage | 6, 7 | Keep the keyboard's place |
| DC-A11 | This review | | | | | | |

Corrected 2026-12-24. DC-A01 failed for the number of status lines, but it checks for decorative capitals and code type. Finding 4 stands under DC-A06. DC-A02 also held finding 10, about a margin in the step header. It checks navigation, so that finding stands outside this table. DC-A03 held a Voyage's state, but it checks the status of crew. Two places that disagree are DC-A09. Findings 1, 4 and 10 cited a wrong check as authority, now corrected. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: the question card, message box, Needs you row, buttons.
- Missing shared components: a result card in the conversation (finding 3).
- Bespoke where a shared one exists: the text-only Send (finding 6) and the native disclosure triangle (finding 4).

## Words and composition

- Product terminology: "Assignment" and "Revision" show where he needs neither (findings 4, 8).
- Editorial quality: status is said three or four times on the result page (finding 4).
- Visual composition: findings 4 and 8.
- Interaction quality: findings 3, 6 and 7. The second result arriving in place while the page is open works well, as does allowing a change beside the page with Command-J.
- Editorial pass: the input doesn't say one was made.
- First mate communication: finding 3. The sentences judged were a stand-in's, so a live First mate's words were not reviewed.

## Design decisions

- Existing approved requirements applied: the briefing (version 28), goal to result, craftsmanship addendum, First mate communication.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | The theme setting, each main state | |
| Widths | 1440, 1024, 390 | Resized the running app | |
| Interaction states | Waiting, sending, recorded, held, not sent, sent again, empty reason | Pressed each; stopped the Engine; made First mate unable to start | Hover and pressed states were not reviewed one by one |
| Assembled composition and long content | One Voyage of one step | | Long plans, many results |
| Visible copy | Every screen on the way | Read as text and in pictures | |
| Contrast | No | | Not measured |
| Keyboard and focus | Answer, choose, finish, allow, accept, send again | Tab, Space, Return, Command-Return, Command-J | Send back was pressed by mouse only |
| Names and roles | Partly | Labels read at focus | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | Not run. Motion can't be judged in a hidden window |

The app ran in a hidden window beside a disposable Engine. First mate was the repository's stand-in for Claude Code, so no model was called.

## Engineering handoff

1. Say when a permission waits, everywhere (1).
2. Give the Voyage an ending with its result (2).
3. Put a result card in the conversation (3) and rebuild the result page around the result (4, 5).
4. Repair Send and the first start (6, 7).
5. Put the plan first (8), then the small ones (9 to 11).

## Independence

A subagent of the coordinating session, with its own context. It pressed the build itself in its own copy and did not rely on the builder's test results or reasoning. It read the builder's test script to learn how to start the app and what the stand-in answers to.

## Resolution

