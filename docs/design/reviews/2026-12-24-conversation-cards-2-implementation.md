# UX review: Voyages, quizzes and plans in the conversation, second look, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/conversation-cards |
| Build | 5e9c5597, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the first record (ae7608dd) and the author's pictures |

## Summary

It is now one conversation, and a good one: a goal, a wide Voyage card, one question at a time, a plan with Approve under it, then work running. One thing breaks it. In the real app the plan usually still arrives where he can't see it, though now a button mostly says so.

## Verdict

Changes required

One Major. The four Minors are small. Nothing needs the owner.

## Findings

### UXR-20261224-conversation-cards-2-1: In the real app the plan still arrives out of sight four times in five

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | The plan, after the last answer |
| Issue | Once the last question is answered the conversation stops following. The plan came into view by itself in one of five runs. In three it stayed below the edge, behind a "Your plan is ready" button. In the fifth, 390 by keyboard, only its top 63 points showed and there was no button. While he waits, a "New below" button also appears for his own "You answered 3 questions". |
| Evidence | The branch's own app in a hidden window with a real Engine and the stand-in for Claude Code, from goal to approval: 1440 by pointer (in view), 390 by pointer twice, 390 and 1440 by keyboard. The branch's staged press passes the same step, so it doesn't catch this |
| Authority | UXR-20261224-conversation-cards-1's acceptance: heading and first step in view at both widths, by pointer and keys, with nobody scrolling; the owner's note on building a Voyage |
| User impact | He answers, and the thing it was all for lands where he isn't looking |
| Correction | Treat the last answer as "follow again", whatever the page does as the quiz shrinks to its answers. The likely cause is that the browser moves the page when the card gets shorter and the scroll listener takes that for him scrolling away. That was read in the source and not proved. Don't offer "New below" for his own message |
| Acceptance criteria | In the real app, ten runs across both widths, pointer and keys: heading and first step in view every time. Add that check to the real-app walk (`planning.cjs`), as the staged one passes without it |
| Design system gap | No |

### UXR-20261224-conversation-cards-2-2: The answers can stay open and say "First mate is changing the plan now." after it has finished

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The settled quiz, once the plan is there |
| Issue | Answered by pointer, the quiz card didn't fold when the plan came. It kept every answer and said "First mate is changing the plan now." while First mate was ready and the plan waited for approval. Four seconds later it still said so. It was also never a change: it was the first plan. Approve folded it. |
| Evidence | Three of three pointer runs in the real app. Both keyboard runs folded. The data sent to the page was right (nothing working, planned), so only the drawing was behind |
| Authority | docs/design/principles.md, true state |
| User impact | He can think the plan above Approve is about to change, and wait |
| Correction | Draw the card again when its turn ends, wherever the pointer was. While the first plan is being written, say "writing your plan" |
| Acceptance criteria | Within a second of First mate being ready, the card reads "3 answers" |
| Design system gap | No |

### UXR-20261224-conversation-cards-2-3: After a restart it says he answered 6 questions

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The line for his answers, reopened |
| Issue | "You answered 3 questions" becomes "You answered 6 questions" once the app is closed and opened. |
| Evidence | All five real runs. In `quiz.cjs`, `given` counts the message's keys. After a restart they come both from the message and from what this Mac kept, and the same key is counted twice |
| Authority | docs/design/principles.md, true state |
| User impact | A small wrong number about his own answers |
| Correction | Count each key once |
| Acceptance criteria | Three before and after a restart, and the same with a skipped one |
| Design system gap | No |

### UXR-20261224-conversation-cards-2-4: A skipped question keeps the Voyage under "Needs you" after he has approved the plan

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Skip one, then approve |
| Issue | The plan says it was made without that answer, and he approves it. The Voyage's card still says "Needs you" and the sidebar "Quiz", with work running. The approved plan and the folded quiz sit below without a sign of what is needed. |
| Evidence | Staged, all four theme and width pairs, one question skipped |
| Authority | The owner's working rule that a clear goal goes to a plan that lists its assumptions; docs/design/principles.md, true state |
| User impact | Skip stops meaning skip: it nags for something he chose to leave |
| Correction | Once a plan made without the answer is approved, leave the skipped question answerable in the folded quiz and stop counting it as his turn. In the plan, say what First mate went with: "You skipped 'How should it arrive?' First mate went with the lock screen." |
| Acceptance criteria | Skip one, approve: the card says Running and nothing says Quiz |
| Design system gap | No |

### UXR-20261224-conversation-cards-2-5: When a question is taken back, his words land below the fold

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | A question withdrawn while he writes |
| Issue | The next question takes the place of the one he was writing in. What happened, and his words, are under it: behind the message box at 390, and cut off after one line at 1440. |
| Evidence | Staged, 1440 and 390, a choice made and words half written |
| Authority | ux-review.md, D: recovery |
| User impact | The question seems to change by itself and his words seem gone, though they are safe |
| Correction | Put the notice above the next question |
| Acceptance criteria | The notice and his words are in view when it happens, at both widths |
| Design system gap | No |

## The first review's findings

| Finding | Now |
|---|---|
| UXR-20261224-conversation-cards-1, the plan out of sight | Part done. Questions are in view at both widths, and "Read the plan" goes to the plan in the conversation. The plan itself: finding 1 |
| UXR-20261224-conversation-cards-2, the narrow card | Resolved. As wide as the conversation, with the goal, and the name on one line at 1440 |
| UXR-20261224-conversation-cards-3, answers twice | Resolved, apart from the count after a restart (finding 3) |
| UXR-20261224-conversation-cards-4, the quiz doesn't fold | Part done: finding 2. After approval no green button is left |
| UXR-20261224-conversation-cards-5, Not started while running | Resolved. The card and the sidebar agreed in the real app |
| UXR-20261224-conversation-cards-6, two ways to begin | Resolved in the author's pictures and the branch's press: one press sends it, and nothing else is offered meanwhile |
| UXR-20261224-conversation-cards-7, tabs breaking at 390 | Resolved. All four are whole in the author's pictures, and the branch's press measures them |

## What was asked

- **One good conversation?** Yes, up to the last answer. The card, the quiz and the plan look like one family, tool lines stay quiet, and approved things fold away.
- **A plan while he reads further up.** Nothing moves, and the button says "First mate has questions" or "Your plan is ready".
- **A plan while he writes an answer.** Nothing moves, and the button says so.
- **A plan while he writes in the message box, at the end of the conversation.** Here the conversation does move, by about 380 points, to show the plan. His words, the cursor and the box stay put. The reviewer would keep it: he was following the conversation, and nothing he was using moved. It isn't "nothing may move", so it is written down here.
- **Long output.** 400 lines sit in a box of their own with its own scroll, closed until opened.
- **A failed command.** One line with "Didn't work", opening to the command and "Error". Clear and not loud.
- **An answer whose question is gone.** His words are kept, with why and Remove. Where they land is finding 5.
- **The wait after the last answer** is open on purpose and being built on `desktop/voyage-start`. It isn't counted here.

## Art direction within DC09

No artwork changed. The Voyage's scene is Home's own.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: nothing new to compare | None seen | None |

## Craftsmanship checks

Pictures come from the commit's page staged in a hidden browser, and from the commit's desktop app in a hidden window with a disposable Engine. This is not a packaged Mac app. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | Conversation | 1440, 390 | Both | Headings and small lines | | |
| DC-A02 | Pass | Conversation | 1440, 390 | Both | Cards | | |
| DC-A03 | Fail | Settled quiz | 1440, 390 | Both | States | 2 | Draw it again when the turn ends |
| DC-A04 | Fail | Plan arriving | 1440, 390 | Both | Following | 1 | Follow after the last answer |
| DC-A05 | Pass | Long output, long names | 1440, 390 | Both | Text | | |
| DC-A06 | Pass | Whole conversation | 1440, 390 | Both | Composition | | |
| DC-A10 | Pass | Quiz and plan | 1440, 390 | Both | Keyboard | The keyboard goes to the next question, then to the answers | |
| DC-A07, DC-A08, DC-A09 | Not tested: not looked at on their own | | | | | | |
| DC-A11 | This review | | | | | | |

## Shared component assessment

- Reused: Home's wide Voyage card, the quiz, the plan approval and the Page card.
- Missing shared components: None.
- Bespoke where a shared one exists: None seen.

## Words and composition

- Product terminology: no wrong terms, no raw fields.
- Editorial quality: good. Findings 2 and 4 are wrong words for the state.
- Visual composition: good at both widths.
- Interaction quality: findings 1 and 5.
- Editorial pass: the input doesn't say one was made.
- First mate communication: the plan says what Approve starts, who does it and what is still open. It gives no tradeoff.

## Design decisions

- Existing approved requirements applied: Voyages, plans and quizzes are cards in the conversation, with nothing raw.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both, at both widths | Staged, goal to work running; the real app in Midnight at 1440 and 390 and Fieldnotes at 1440 and 390 | |
| Widths | 1440 by 900, 390 by 844 | The same | Between them |
| Interaction states | Quiz, skip, settled, plan, approved, running, failed command, long output, question gone, Engine away, reopened | Pressed | A live model. A cut-off action, only read in the source here |
| Visible copy | All of it in the conversation | Read | |
| Contrast | No | | Not measured. No colours were added |
| Keyboard and focus | Yes | Space and ⌘↵ through the quiz, Return on Approve, Shift Tab from the message box | |
| Names and roles | No | | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | Yes | Staged, no animation running | |

Run by the reviewer: `workspace/tools/cards-press.cjs`, 263 of 263. `desktop/tests/quiz.cjs`, 49 of 49. `desktop/tests/own-session.cjs`, 56 passed and 1 skipped. The branch's `conversation.cjs` was not run. The real-app walk used the binaries already built in `land-next`, whose Engine source is the same as this commit's.

## Engineering handoff

1. Follow to the plan after the last answer, and check it in the real app (1).
2. Draw the settled quiz again when the turn ends (2).
3. Count each answer once (3).
4. Skipped stops being his turn after approval (4), and the taken-back notice goes on top (5).

## Independence

A subagent of the coordinating session, with its own context. A different subagent wrote the first record.

## Resolution

None yet.
