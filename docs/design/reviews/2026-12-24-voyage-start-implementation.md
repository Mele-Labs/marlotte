# UX review: New Voyage, from goal to approved plan, as built

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/voyage-start |
| Build | `desktop/voyage-start`, `abf2885e` |
| Reviewer | `ux-reviewer` subagent, which also reviewed the third proposal |
| Input | The dispatch message, the owner's words in it, the approved prototype `b860e001`, its README, and the author's note on changed checks |

## Summary

It is the prototype he approved in shape, and the page itself waits well: at one minute and at five it says how long, that nothing new has come and that it is still running. Five things must change first. The plan's arrival pushes away what he is writing, a longer plan hides Approve, a failure is silent on Home, the conversation hides the wait at the moment he complained about, and steps can't be changed by hand.

## Verdict

Changes required

No Blocking finding. Five Major, six Minor.

## What was asked

| Question | Answer |
|---|---|
| Is it the prototype? | The layout, sides, switch, goal as title, questions and endings are. The wait card in the conversation, the Approve row at the foot, hand-changed steps and portraits aren't (21, 22, 23) |
| Does he know what is happening, what is his, and what he can leave? | On the Voyage's page, yes. In the conversation, not between the last answer and First mate beginning (22). On Home, not when it goes wrong (20) |
| Is the wait obvious after a minute, and at five? | Yes, on both sides. “Nothing new for 5 minutes. It’s still running.” beside a running clock. No share or time left is claimed |
| Is the arrival unmissable, with nothing moving under the pointer? | Not yet (19, 21). The sidebar, Home and the conversation's card do say it |
| Words written meanwhile | Kept. His page text becomes a Page of the Voyage, an unsent message stays in the box, and Approve asks about it first. He loses sight of them when the plan lands (19) |
| Stopped, failed, closed, no plan | The page names each one, stops the clock and has one next press (but see 20, 25, 26) |

The three changes known to be coming, “Not done, you stopped it”, the plan coming into view, and Approve waiting until it has stood still, are not counted as findings. The second must be made together with 19.

## Findings

### UXR-20261224-voyage-start-19: The plan moves his writing off the screen and puts Stop under his pointer

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The Voyage’s page, as the plan lands |
| Issue | Everything under the plan is pushed down by the plan’s height. A line being written goes from 756 to 1224 pixels down in a 900 pixel window, caret and all. With the pointer resting on Change under Decided, the plan puts Stop there. |
| Evidence | Measured at 1440, 1100 and 390 (652 to 1243). The keys still go into his line; he can’t see it. The Change to Stop swap was read from the element under the pointer at 1440, Fieldnotes. |
| Authority | The approved prototype: nothing that arrives moves the cursor |
| User impact | He loses his place in mid-sentence, or stops First mate when he meant to change an answer. |
| Correction | When the caret or the pointer is on something below the plan, scroll by what was added so that it stays put, and say “The plan is here” with a press that goes to it. Bring the plan into view only when he is doing neither. Do this with the change that brings the plan into view, or that change will make it worse. |
| Acceptance criteria | A line being written and a button under the pointer are at the same place before and after the plan lands, at all three widths. |
| Design system gap | No |

### UXR-20261224-voyage-start-20: He leaves as told, it fails, and Home says “Not started”

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Home and the sidebar, after a planning turn is stopped, fails, closes or ends with no plan |
| Issue | The card says “You can leave. The plan will be on Home.” When it goes wrong, Home shows the Voyage as “Not started” and First mate as “Available”. The sidebar shows nothing either. Only the Voyage’s own page says what happened. |
| Evidence | All four endings pressed at 1440, then Home opened. |
| Authority | The approved prototype: each ending says so and has the next press; the owner’s words on not realizing what was happening |
| User impact | He waits for a plan that nobody is writing. It is the hang he described, moved to Home. |
| Correction | A row under Needs you, such as “First mate couldn’t finish the plan”, with the Voyage’s name and Open. Mark the sidebar row too. One he stopped himself needs only the words on the card. |
| Acceptance criteria | After each ending, Home says it without opening the Voyage. |
| Design system gap | No |

### UXR-20261224-voyage-start-21: With six steps, Approve is out of sight on both sides

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The plan, as it arrives |
| Issue | Approve is at the end of the steps. With six steps it is 1093 pixels down in a 900 pixel window. The conversation’s card says “6 steps, for you to approve” and has no Approve either, because the page has it. |
| Evidence | Pressed at 1440 with six steps. With three steps it fits. |
| Authority | The approved prototype keeps the row with Approve at the foot of the page |
| User impact | The press that ends the whole thing has to be found. |
| Correction | Keep the Approve row at the foot of the page while it is asked, as the prototype does. The “changes” card already sticks there. Show the conversation’s Approve whenever the page’s is out of view. |
| Acceptance criteria | With six and with twelve steps, one Approve is in view when the plan arrives at 1440, 1100 and 390. |
| Design system gap | No |

### UXR-20261224-voyage-start-22: The conversation hides the wait behind his own answers

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The conversation, after the last answer |
| Issue | Until First mate begins, the end of the conversation is the finished quiz, “There’s no plan yet.” and a long bubble repeating all his answers. “Sending” is under it, out of view, and the header says “Ready”. After that the wait is a thin line on the message box. The approved card had First mate’s portrait, what it is doing and “You can leave”. |
| Evidence | At 390, where the conversation is all he sees, nothing on screen says that anything is happening in this state. How long it lasts with the real First mate isn’t known; the stand-in held it. |
| Authority | The approved prototype, and the owner: “it hung and I didn’t realize something was happening” |
| User impact | At the moment he complained about, the side he is looking at says there is no plan. |
| Correction | As the last answer goes in, fold the quiz to “You answered 3 questions” (the whole of it one press away), show no bubble of the same answers, and put the approved card at the end of the conversation, from “Sending it to First mate” on. Leave out “There’s no plan yet.” while it is on its way. |
| Acceptance criteria | At 390, 0.2 seconds after the last answer and before First mate begins, the conversation says First mate is getting the answers. |
| Design system gap | No |

### UXR-20261224-voyage-start-23: The steps can’t be changed by hand, and nobody has told the owner

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The plan before Approve |
| Issue | In the prototype he approved, steps are renamed, reordered, given to someone else, added and removed in place, with each crew member’s portrait. In the build they are read only. “Ask for changes” is the one way. |
| Evidence | Side by side with the prototype’s picture. No control for it in the build. |
| Authority | The approved prototype: “Steps are changed there by hand” |
| User impact | A word he wants changed costs another wait for First mate. |
| Correction | Build it, or land without it and tell him plainly that it comes later. The portraits can come now. |
| Acceptance criteria | He can rename a step without First mate, or the brief to him says that he can’t yet. |
| Design system gap | No |

### UXR-20261224-voyage-start-24: A word added while it plans drops “the plan”

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Both wait cards |
| Issue | A message that goes into the running turn changes “First mate is working on the plan” to “First mate is working on this Voyage”, and “You can leave. The plan will be on Home.” goes. |
| Evidence | Simulated: a message added to the running turn. In the source, `working` in `desktop/quiz.cjs` looks only at the last message he sent. |
| Authority | The approved prototype: messages sent meanwhile leave the wait as it is |
| User impact | It looks as if his message stopped the planning. |
| Correction | Count it as the plan while any message of the running turn carries the answers. |
| Acceptance criteria | The card keeps its words after “It has to work offline.” |
| Design system gap | No |

### UXR-20261224-voyage-start-25: A provider’s error shows as code, on both sides

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The page and the conversation, after a failure |
| Issue | “API Error: 529 {"type":"error","error":{…” is shown as it came. |
| Evidence | Pressed with that text. `own-session.cjs` passes the first 600 characters on unchanged. |
| Authority | Plain language; `docs/contracts/first-mate-communication.md` |
| User impact | It reads as a crash. |
| Correction | Say what it means where it is known (“Claude is busy. Try again in a while.”) and keep the text behind Details. On the page, the plain line is enough. |
| Acceptance criteria | No braces on the page for 529, 500 and a lost connection. |
| Design system gap | No |

### UXR-20261224-voyage-start-26: Closed halfway, it says nothing of it on return

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The Voyage’s page after Marlotte is quit and opened again |
| Issue | How a turn ended is kept only while the app runs (`lastTurn`). After reopening, the page says “There’s no plan yet.” with “Plan it with First mate”. That it had begun and was cut off isn’t said. For a goal with no Voyage yet, only the conversation has it. |
| Evidence | Simulated, by taking the ending away as a restart does. A real restart wasn’t run. |
| Authority | Nothing is lost silently |
| User impact | He can’t tell a plan that was cut off from one never asked for. His answers are safe and the button works. |
| Correction | Say “First mate stopped before it was done” whenever the last message about the Voyage has no answer, which is kept. |
| Acceptance criteria | After quitting during the wait, the page says that it was cut off. |
| Design system gap | No |

### UXR-20261224-voyage-start-27: A goal on its way can’t be gone back to

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Home and the sidebar, before the Voyage is recorded |
| Issue | After the goal is sent and he goes Home, the message box says “First mate is working on your goal” and there is nothing to open. New Voyage starts an empty one. |
| Evidence | Pressed at 1440. |
| Authority | The approved prototype: Home has the way back |
| User impact | He has to guess that the conversation has it. |
| Correction | Make that line open it, or show the goal as a “Being planned” row in the sidebar. |
| Acceptance criteria | From Home, one press goes back to the goal while it is being worked on. |
| Design system gap | No |

### UXR-20261224-voyage-start-28: Words and boxes that say nothing before Approve

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The plan and Decided |
| Issue | “Revision 1”, “Not started” on every step, and “Not started” over “Being planned” on Home’s card. Decided uses three tall rows with boxed buttons where the prototype has three lines. |
| Evidence | Both themes, 1440, 1100 and 390. |
| Authority | `editorial-restraint-amendment.md` |
| User impact | They push the plan and his own writing down. |
| Correction | Before Approve, leave out the revision and the steps’ status. Let “Being planned” take the place of “Not started”. Use the prototype’s one-line answers with a plain Change. |
| Acceptance criteria | A first plan shows neither, and three answers take three lines. |
| Design system gap | No |

### UXR-20261224-voyage-start-29: At 1100 the message box’s buttons wrap

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The message box beside a Voyage at 1100 |
| Issue | The hand goes to a second line by itself, with Send halfway between. It isn’t so while First mate works. |
| Evidence | Pressed at 1100, Midnight. |
| Authority | DC-A craftsmanship |
| User impact | It looks broken. |
| Correction | Let the model’s name shorten before anything wraps. |
| Acceptance criteria | One row of buttons at 1100 and at the narrowest conversation, 340. |
| Design system gap | No |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no new artwork | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The states were judged as whole pictures | Not kept in the repository | 1440, 1100, 390 | Both at 1440, Midnight at the others | The Voyage, First mate, Home | 21, 22, 28, 29 | As each says |

## Shared component assessment

- Reused: the message box, the quiz, the plan's approval, the activity bars and the Page editor. The wait card on the page is new and sound.

## Words and composition

- Product terminology: right.
- Editorial quality: the wait and the endings are short and truthful. His three answers stand on screen three times (22), and 28.
- Visual composition: the page's wait card is clear in both themes. The conversation gives its space to what is already done.
- First mate communication: its lines here were written by the check. What the real First mate says isn't known.

## Design decisions

- Existing approved requirements applied: the prototype at `b860e001`, First mate on the right, and the owner's words on the wait.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: only if 23 is left out for now. He should hear it from us before he finds it.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| The author's check | `voyage-press.cjs`: 100 passed, 0 failed | Run on a staged build | The other suites the author changed. Another session was running them |
| Themes and widths | The whole way at 1440 in both themes, and at 1100 and 390 in Midnight | My own presses, hidden Chromium | My own at 1100 and 390 in Fieldnotes. The author's check covers those |
| The wait | 1 and 5 minutes with nothing new | The session's times were set back | Five real minutes |
| Endings | Stopped, failed, closed and no plan, before and after there is a Voyage, then Home and back | Pressed at 1440, Fieldnotes | At 390 beyond the author's check |
| Keyboard | Answering, sending, the ending's button, and Tab from the title to Approve, then Return | Pressed | The full order. A focus ring was looked for by its style only |
| Reduced motion | By the author's check at 390 | Run | |
| Live First mate, a real restart, the packaged app | | | Not run: no live provider, and the owner's app is not touched |
| Screen reader | | | Unverified |

## Engineering handoff

22 first, then 19 and 21 together with the plan coming into view, then 20. 23 is a choice between building it and telling him.

## Independence

The reviewer wrote none of the build. Evidence was made from a staged copy of `abf2885e`.

## Resolution

| Finding | Resolution | Commit |
|---|---|---|
| UXR-20261224-voyage-start-19 | | |
| UXR-20261224-voyage-start-20 | | |
| UXR-20261224-voyage-start-21 | | |
| UXR-20261224-voyage-start-22 | | |
| UXR-20261224-voyage-start-23 | | |
| UXR-20261224-voyage-start-24 | | |
| UXR-20261224-voyage-start-25 | | |
| UXR-20261224-voyage-start-26 | | |
| UXR-20261224-voyage-start-27 | | |
| UXR-20261224-voyage-start-28 | | |
| UXR-20261224-voyage-start-29 | | |
