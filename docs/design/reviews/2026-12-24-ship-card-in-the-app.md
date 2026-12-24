# UX review: the ship card in the app, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | `desktop/tool-calls` |
| Build | `desktop/tool-calls`, `e6146491` against `e51feece`, from a staged renderer made just before that commit |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, with the accepted design in `docs/design/tool-calls/README.md` |

## Summary

The app matches the approved design in look, size and wording, in both themes and at both main widths, and a running, finished, failed or quiet command can be told from one still picture. Two faults in use must be fixed first: Return on a waiting question leads to Stop, and the ticking clock is inside a live region. The helper row is the weakest part, because helpers have no names in the app and nothing took their place.

## Verdict

Changes required

1 and 2 block landing. 3, 4 and 5 are Major: fix them, or record why not, before landing (DC-A11). The rest can follow.

## Findings

### UXR-20261224-ship-card-app-1: Return on “Waiting on you” lands on Stop

| | |
|---|---|
| Kind | Quality |
| Severity | Blocking |
| Surface | Card, second line; a waiting helper |
| Issue | Pressing the line that says “Waiting on you” moves the keyboard to the first enabled button in the question. That is Stop, which comes before Allow once and Deny. A second Return stops the whole turn. |
| Evidence | Pressed in headless Chromium: Return, then Return, sent the `stop` action. The question’s buttons are, in order, Stop, Allow once, Deny, Send. Pressing a waiting helper lands on Stop too. `go()` in `workspace/browser/folded-work.ts:201`. |
| Authority | `ux-review.md`, D and G |
| User impact | Someone answering a question by keyboard ends the work instead. A stopped turn can’t be taken back. |
| Correction | Put the focus on the question itself (its heading or group, with `tabindex="-1"`), never on Stop, and not on Allow once either, as a repeated Return would allow it. |
| Acceptance criteria | After Return on the card, the focus is on the question. A second Return sends neither `stop` nor an answer. A press test holds this for First mate’s question and a helper’s. |
| Design system gap | No |

### UXR-20261224-ship-card-app-2: The clock changes inside a live log every second

| | |
|---|---|
| Kind | Quality |
| Severity | Blocking |
| Surface | Card, clock and state |
| Issue | The conversation is `role="log"`, which is a polite live region. The card in it rewrites “6:41” and “Running, 21 s” each second, so a screen reader is asked to read both out each second for as long as the turn lasts. The drawing before this one did not tick inside the log. |
| Evidence | A watch on the card saw four text changes in 3.2 seconds, two for each tick, with nothing happening. No `aria-live` between the card and the log. What VoiceOver says was not heard: this is from the markup. |
| Authority | `ux-review.md`, G |
| User impact | With VoiceOver on, the conversation could be talked over for minutes. |
| Correction | Set `aria-live="off"` on the live card. Say only what matters, once each, through the status line that is already there: waiting on you, failed, nothing new for five minutes, done. |
| Acceptance criteria | The ticking text is in no live region. Each of those four changes is in a status region once. The owner or a tester hears it with VoiceOver, or it stays listed as unverified. |
| Design system gap | No |

### UXR-20261224-ship-card-app-3: Helpers can’t be told apart when it matters

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Helper row |
| Issue | Every helper is called “Helper” in bold, and what it was asked is the only thing that tells it from another. That is replaced by “Waiting on you”, “Failed: …” or “Nothing new” as soon as there is trouble. Five quiet helpers read “Helper 6 min, Nothing new” five times. With nine, six are fitted at 1440 where the design says five, so tasks are cut to about 11 letters: three read “Explore how …”. |
| Evidence | Nine helpers at 1440 and 390, both themes; five quiet helpers at 360 to 1200. `crewOf`, `fitOf` and `crewHTML` in `workspace/components/ship-card.ts:146-172`. |
| Authority | DC03; the tool calls design, Many crew at once: “Each has a face, a name, a time and what they are doing now” |
| User impact | He sees that a helper is stuck or asking, but not which one, without opening it. |
| Correction | While helpers have no name, make what it was asked the first line in place of “Helper”, and the state and time the second: “Find slow tests” over “Nothing new, 6 min”. The height stays. Fit fewer, five at most at full width, so about 20 letters show. |
| Acceptance criteria | With five quiet, one waiting and one failed, each helper shown says which it is at 1440 and 390, without pointing. |
| Design system gap | No |

### UXR-20261224-ship-card-app-4: The keyboard loses its place when the card changes

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Card, second line, “1 failed”, helpers |
| Issue | The focus falls to the page when the focused part goes: the second line is disabled when a message arrives, “1 failed” leaves when it is put right, and a helper leaves when it finishes. All three happen by themselves. In the last two, the next Tab is Stop. |
| Evidence | All three forced; the focused element was the page body each time. `disabled` in `workspace/components/ship-card.ts:121`; `patch` in `workspace/browser/ship-card.ts` removes the others. |
| Authority | `ux-review.md`, G; DC-A10 |
| User impact | Someone using the keyboard loses their place through no act of their own, next to the button that stops the work. |
| Correction | Keep the second line focusable with `aria-disabled` when it has nothing to open. When a focused part goes, move the focus to the card’s count, which is always there. |
| Acceptance criteria | In all three cases the focus is on something in the card afterwards. |
| Design system gap | No |

### UXR-20261224-ship-card-app-5: A helper’s question doesn’t reach the top of the card

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Card, second line and lantern |
| Issue | While a helper waits on him, the card says “Waiting for 9 helpers” in ordinary ink. Only one small cell in the row below says “Waiting on you”. The top line looks for First mate’s own questions only. |
| Evidence | One of nine helpers asking, at 1440 and 390 in both themes. `nowOfTurn` looks in `all`, which leaves out `s.inner`: `workspace/components/ship-card.ts:119-125`. |
| Authority | The tool calls design: “It waits on the owner: The lantern changes, and the words say so” |
| User impact | The one thing that needs him reads as ordinary waiting. |
| Correction | Look in the helpers’ actions too. Say what is asked and “Waiting on you”, with the waiting lantern. It opens the same question. |
| Acceptance criteria | With only a helper asking, the second line and lantern are the same as when First mate asks. |
| Design system gap | No |

### UXR-20261224-ship-card-app-6: Helper cells are cut in the middle of a letter when narrow

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Helper row, 360 to 480 wide |
| Issue | At 360 and 480 the time shows as “6” and part of an “m”, and “Nothing new” as “Nothing …”. At 480 three are fitted where two have room. |
| Evidence | Renders at 360 and 480. `fitOf` allows 9 letters a cell; the icon, gap, “Helper” and a time need about 11. |
| Authority | DC03; DC-A05 |
| User impact | The state and the time, which are why the cell is there, can’t be read. |
| Correction | Raise the smallest cell to what the icon, state and longest usual time need, and never clip the time. |
| Acceptance criteria | No clipped time or state at any width from 360 to 1440. |
| Design system gap | No |

### UXR-20261224-ship-card-app-7: With only helpers at work the lantern is gone

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Picture |
| Issue | The lantern becomes loose sparks, which can’t be seen on the picture. The ship then has no light in either theme, in motion or with motion reduced. The lantern beside First mate’s name stays lit. |
| Evidence | Three frames half a second apart, and with motion reduced. The `hand` lamp in `workspace/components/lamp.ts:64`. |
| Authority | The tool calls design: the lantern moves “in the way that goes with that kind of work” |
| User impact | The one sign of life on the picture goes out during the longest waits. |
| Correction | Draw a lantern in the card for this state, such as the `think` or `go` one. |
| Acceptance criteria | A lantern is on the picture in every state, in both themes, with and without motion. |
| Design system gap | No |

### UXR-20261224-ship-card-app-8: The card’s buttons are 21 points tall

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Card, count, “1 failed”, second line |
| Issue | The second line and the count are 21 points tall and touch each other, at 1440 and at 390. In the opened list at 390, rows are about 44 apart. |
| Evidence | Measured: count 81 by 21, “1 failed” 48 by 21. `min-height: var(--line)` in `workspace/blocks/work.css:17`. |
| Authority | `principles.md`: “Appropriate hit areas” |
| User impact | “7 actions” and “1 failed” are easy to miss, and a miss opens something else. |
| Correction | Keep the drawing, and widen what can be pressed: at least 24 points tall, and more below the count at 390 where there is room. |
| Acceptance criteria | No press area under 24 points, and none overlapping. |
| Design system gap | No |

### UXR-20261224-ship-card-app-9: At 390 the card changes height with each action

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Card at 390, with a failure standing |
| Issue | With “1 failed” standing, a long command puts the state on its own line and a short one doesn’t. The card goes 87, 103, 87 points as actions pass, and moves the conversation above it. |
| Evidence | Measured over seven actions at 390. At 1440 it stays 87. `workspace/blocks/work.css:115-118`. |
| Authority | The tool calls design: a card 92 points tall while First mate works; `ux-review.md`, E |
| User impact | The thread twitches while he reads it. |
| Correction | With a failure standing, keep the state’s own line at 390 always. |
| Acceptance criteria | One height through reading, a long command, a short one and an edit, with and without a failure. |
| Design system gap | No |

### UXR-20261224-ship-card-app-10: The helper row is laid out twice when the conversation opens

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Helper row |
| Issue | Drawn for the first time with nine helpers at work, the row shows three and “6 more”, then six and “3 more at work” within a second. |
| Evidence | Counted every 130 ms: 3, 3, 3, 3, 6. The first drawing is before the card is in the page, so `room` in `workspace/browser/ship-card.ts:89` falls back to 480. |
| Authority | `ux-review.md`, E |
| User impact | What he reaches for moves as he opens the conversation. |
| Correction | Fit the row once the card is in the page, before it is painted, or use the thread’s width. |
| Acceptance criteria | The number of helpers is the same in the first picture and a second later. |
| Design system gap | No |

### UXR-20261224-ship-card-app-11: Two lines break in the wrong place at 390

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Quiet state; done line |
| Issue | “Nothing new since 4:01” leaves “PM” alone on a line, and the done line breaks “1 / unknown”. |
| Evidence | Quiet for six minutes, and done with one unknown, at 390 in both themes. |
| Authority | `ux-review.md`, I |
| User impact | Small, but it is the line that asks for attention. |
| Correction | Use no-break spaces inside a time and between a count and its word. |
| Acceptance criteria | Neither breaks at 360 or 390. |
| Design system gap | No |

## Art direction within DC09

The picture is the scenery the app already draws, not new art. Judged at working size against the conversation's own header and the Voyage's page.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Pass. The same drawing as the header above it | None | None |
| AD02 Environmental artwork | Pass. It fades into the card and no words lie on it | None | None |
| AD03 Lighting and color | Fail with only helpers at work: no lantern, in either theme. Pass otherwise | The picture looks switched off | Finding 7 |
| AD04 Character consistency | Not tested: no crew faces in the card yet | None | None |
| AD05 Brand composition | Not tested: no mark in it | None | None |
| AD06 Visual hierarchy | Pass. The words lead at 1440 and 390 | None | None |
| AD07 Collection coherence | Pass. The Ship's own ship, and a Voyage's in its Voyage | None | None |
| AD08 Customization independence | Not tested: other worlds were not drawn | None | None |

## Craftsmanship checks

Run on the app's renderer in headless Chromium, not on the packaged app.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 No decorative capitals or code type | Pass | Ten card states | 1440, 390 | Both | Card, lines | Code type only on commands and paths | None |
| DC-A02 Navigation rows: icons, labels and counts line up and hold still | Not tested | | | | | Navigation isn't changed | None |
| DC-A03 Crew: portraits and status slots line up, status true | Fail | Nine helpers, one asking | 1440, 390 | Both | Helper row | 3, 5 | Under each |
| DC-A04 Questions and long answers: full text, edit and submit in reach | Fail | Waiting on the owner | 1440 | Fieldnotes | Way to the question | 1 | Under it |
| DC-A05 Long titles and narrow panes: nothing needed is cut off | Fail | Widths | 360 to 1200 | Fieldnotes | Helper row | 3, 6. The heading wraps whole and nothing runs past the edge | Under each |
| DC-A06 Main content leads, nothing repeated | Pass | Working, done | 1440, 390 | Both | Thread | Opened, the list repeats the lines above it, as the approved design has it | None |
| DC-A07 Workspace blocks: contents readable, controls in context | Pass | On its Voyage, opened (supplied picture) | 1440 | Fieldnotes | Work card | The conversation leaves out what the page's card says | None |
| DC-A08 Consultation and review: room for the material, disagreements lead | Not tested | | | | | Not on this surface | None |
| DC-A09 Counts, briefing and review agree after a change | Pass | Done, failed, stopped, unknown | 1440, 390 | Both | Lines and totals | The parts and the total agree | None |
| DC-A10 Themes, keyboard, focus and reduced motion still work | Fail | Focus on each part | 1440 | Both | Card | 1, 4. Rings are clear in both themes, and with motion reduced nothing moves | Under each |
| DC-A11 Independent review of the running surface | Fail | All | All | Both | Card | Changes required. The packaged app was not run | Retest 1 to 5 |

CC01 to CC06 were not run: they need the packaged app and matched captures from before the change.

## Shared component assessment

- Reused: `drawing()`, `crewLamp`, the icons, the question over the message box, the diff and output blocks.
- Missing shared components: None
- Bespoke where a shared one exists: None

## Words and composition

- Product terminology: right. No Job, Fleet or agent's tool name is shown. "Helper" is honest while no session says who it is.
- Editorial quality: short and plain. "Didn't work", "1 failed, then worked" and "Can't tell if it finished" each say one true thing. "Helper" repeated six times says nothing (3).
- Visual composition: calm, one card, clear order. At 390 the picture leaves the words enough room.
- Interaction quality: opening, closing and going to a failure work, and the list stays put. Going to a question (1) and losing the focus (4) don't.
- Editorial pass: the input shows none.
- First mate communication (L, `docs/amendments/A-008-first-mate-communication.md`): not applicable. The card is the system's voice, and First mate's words are shown unchanged.

## Design decisions

- Existing approved requirements applied: the tool calls design, The ship and Messages between work, approved 24 December 2026.
- Proposed refinements (not approved until the owner says so): None beyond the corrections above, which keep the approved design.
- New decisions needing the owner's approval: None
- Seen and accepted as designed: a helper's failure leaves the card when that helper ends, and isn't in the done line, as the design counts only First mate's own.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Fieldnotes and Midnight for ten card states and four endings | |
| Widths | Yes | 390 and 1440 for all; 360, 480, 560, 640, 768, 900, 1024 and 1200 with a quiet command and five helpers, Fieldnotes only | Dragged resizing |
| Interaction states | Yes | Working, waiting, failed, thinking, quiet, one, two and nine helpers, done, failed, stopped, unknown, opened during and after, hover | |
| Assembled composition and long content | Yes | Whole-window pictures, with the supplied ones of 150 actions | A real session |
| Visible copy | Yes | Read in every picture, and as text | |
| Contrast | Yes | Measured on the card: at least 5.05 in Fieldnotes and 5.31 in Midnight for the attention, failure, clock and helper time colors | Focus ring, by eye only |
| Keyboard and focus | Yes | Tab through the card in both themes, Return on each kind, focus through six changes | |
| Names and roles | Yes | The accessibility tree of the card | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried here |
| Reduce Motion | Yes | No animation running in four states or when an action begins | The app's own Motion setting |

## Engineering handoff

1. Send the focus to the question, never to Stop (1), and add the press test.
2. Take the ticking card out of the live region and say the four changes once (2).
3. Name helpers by what they were asked, and fit fewer (3 and 6 together).
4. Keep the focus in the card (4).
5. Bring a helper's question to the top line (5), and give that state a lantern (7).
6. Then 8 to 11.

Retest 1 to 5 before landing.

## Independence

A subagent, starting from the change, the accepted design and its own renders. It saw the implementer's commit message, test script and code comments, not its reasoning. The findings register was not changed, as the input allowed only this record: the owning Job adds the rows.

## Resolution

Open.

## Retest

2026-12-24, the same reviewer, on `6d709607` from a fresh stage, in headless Chromium. `00d8d315` came during the retest. Its difference was read, not rendered: it only moves two pieces of `folded-work.ts` into functions.

**Verdict: Approved with nonblocking refinements.** Nothing blocks landing. This replaces the first verdict.

| Finding | Result | Seen |
|---|---|---|
| 1 Return lands on Stop | Fixed | The focus goes to the question, ringed and named "First mate needs your answer", for First mate's and a helper's. A second Return sent nothing |
| 2 Clock in a live log | Fixed in the markup | The ticking text is under `aria-live="off"`. "1 failed", "2 failed" and "Nothing new for five minutes" were each put in a status line once, and "Waiting on you" is in the one that was there. VoiceOver is still unverified |
| 3 Helpers can't be told apart | Fixed | What it was asked leads, with the state and time under it. Five at most. Tasks that begin alike still look alike when cut, and pointing or focus shows the whole |
| 4 Keyboard loses its place | Fixed | A message arriving leaves it on the second line. A failure put right, or a helper finishing, moves it to the count |
| 5 Helper's question | Fixed | The top line has the command and "Waiting on you", with the waiting lantern, at 1440 and 390 in both themes |
| 6 Clipped cells | Partly fixed | Whole at 390 and wider. At 360, beside "3 more, 3 quiet", "Nothing new, 6 min" still loses its time. Minor, open |
| 7 No lantern | Fixed | Lit with only helpers at work, with and without motion |
| 8 Small buttons | Partly fixed | Count and "1 failed" are 24.1 points tall and don't touch. "1 more" on the helper row is 20.7. Minor, open |
| 9 Height at 390 | Fixed, within 2 points | 111 throughout, and 109 with a command in code type. 96 at 1440 always |
| 10 Row laid out twice | Fixed | Five helpers from the first picture on |
| 11 Line breaks | Fixed | "4:19 PM" and "1 unknown" stay whole |

### New in the retest

| ID | Severity | What | Correction |
|---|---|---|---|
| UXR-20261224-ship-card-app-12 | Minor | After five minutes the same thing is said twice on one screen: "Still running, 6 min. Nothing new since 4:19 PM" on the card, and "Nothing new for 6 minutes. It's still running." over the message box. It was there in the first round and I missed it (DC-A06, which should have failed for this state) | Leave it out over the box while the card says it, as the time already is |
| UXR-20261224-ship-card-app-13 | Minor | A known command that waits for permission reads "Running the tests, Waiting on you", though it hasn't begun. Also there before | Say what is wanted, such as "Wants to run the tests" |
| UXR-20261224-ship-card-app-14 | Suggestion | From the taller card: at 1440 the count stands 29 points under the second line, and the second line 21 under the heading, so the count looks set apart | Give the three lines one step, keeping the press areas |

The rest of the taller card holds: the picture fills it, nothing runs past the edge from 320 to 1440, and the endings read as before.

Not checked: VoiceOver, text scaling, the packaged app, a real session, and the spoken line while a Voyage's own card says the rest. The merge in progress in the worktree was not reviewed.

## Second retest

2026-12-24, the same reviewer, on `ee1e3833` with main merged in, in headless Chromium. Only what changed since the retest, and the quiz card in the conversation.

**Verdict: Changes required, for one thing.** 15 is to be fixed before landing. The ship card itself is approved with nonblocking refinements.

| Finding | Result | Seen |
|---|---|---|
| 6 Clipped cells | Partly fixed | Whole at 390 and wider. At 360 and 375 the row is now faces and one line. With five quiet at 360, that line has room for the task only, so "Nothing new" is cut off and just an orange "+1" tells. Put the state before the task there. Minor, open |
| 8 "N more" | Not fixed | Still 20.7 points at 360, 390 and 1440. The new `min-height` loses to the rule for every button in the card, which is more specific (`work.css`, `[data-ship-crew]) button`). Minor, open |
| 9 Height at 390 | Back, small | Was 111 and 109. Now 117 with words and 111 with a command, as the command's line is lower. Minor, open |
| 10 Row laid out twice | Back at 390 | First faces and one line, then two named cells within a second, 12 points taller. Before the card is in the page its letters are taken as 15 points, not 14 (`em(row)` in `room`). Use the thread's. At 375 a fifth face comes in the same way. Minor, open |
| 12 Said twice | Fixed | With the quiet line on the card, the box says only "Working" |
| 13 A command that waits | Fixed | "Wants to: npm test", "Wants to edit src/a.ts", "Wants to open …". A tool with no kind still says "Using tracker · create issue" while it waits: a Suggestion |
| 14 Even steps | Fixed for words | 25 and 24 points at 1440. With a command 22 and 27, from the same cause as 9 |
| No time under a second | Fixed | "4 actions", with no time in the total or on the lines |

### UXR-20261224-ship-card-app-15: A quiz with an unsent change folds as if it were finished

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Quiz card in the conversation |
| Issue | With every question answered and a change begun but never sent, the card folds to "You answered 3 questions". Main had just stopped calling this settled (`d6bbd970`). The merge kept that for the heading, but not for the new fold: `stuck` in `workspace/components/quiz.ts` leaves out `begun` |
| Evidence | Forced at 1440 and 390: the fold is closed. "You hadn't sent this change", the words and Remove still stand above it, so nothing is lost |
| Authority | The rule given with this retest: it folds when answered, unless something is unsent or a change wasn't saved |
| User impact | The answer that stands, and Change, are hidden just when he has to choose between them |
| Correction | Add `begun` to `stuck` |
| Acceptance criteria | It stays open while the change is unsent, and folds when it is sent or removed. `cards-press.cjs` passes whole |
| Design system gap | No |

The rest of the quiz card is whole. It folds when answered, with each answer and Change inside; skipped ones are named; and an answer or change that wasn't saved keeps it open, says so and keeps the words.

`cards-press.cjs` does not pass on this commit: `write on conversation` stops at 1440 and 390, waiting for "That's settled" where the conversation now says "You answered 3 questions". Those lines need the new words. What came after them was not reached by the check as committed; I went on with a private copy that expects the new words, which is how 15 was seen. Every other part passed, one of them (`1440 fieldnotes`) on its second run, after a time-out with several runs going at once.

### After the second retest

Changed by the implementer, and not reviewed again:

- 15: a change begun and not sent keeps the card open. `write on conversation` in `cards-press.cjs` expects the fold's words, and passes whole at 1440 and 390.
- 8: "N more" is 24 points tall.
- 9 and 14: the card is as tall with a command as with words, and its lines are as far apart, within a point.
- 10: before the card is in the page, its helpers are fitted by the thread's letter size.
- 6: where the helpers are one line, how one stands comes before what it was asked.

- 13: a tool with no kind says "Wants to use …" while it waits.

8, 9 and 14 are held by `long turn in parts`, and 13 by `desktop/tests/turn-work.cjs`.
