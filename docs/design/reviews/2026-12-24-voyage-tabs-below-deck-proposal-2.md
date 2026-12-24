# UX review: a Voyage's tabs, Below Deck and right-click menus, proposal, second look

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `proposal` |
| Owning Job | The designer on `design/inspect-menus-tabs` |
| Build | `design/inspect-menus-tabs`, `4c27a7ea`, against the findings on `a8780722` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message, `docs/design/inspect-menus-tabs/README.md`, and `docs/design/reviews/2026-12-24-voyage-tabs-below-deck-proposal.md` |

## Summary

The tabs can be built from this. Accepting work, approving a plan, sending a quiz and answering in his own words each have one place now, and the counts agree wherever they appear. Six small things are left, all settled while building.

## Verdict

Approved with nonblocking refinements

## Findings

What became of the first eleven, each tried again on `4c27a7ea`:

| Finding | Result | How |
|---|---|---|
| 1, a result accepted without seeing what was done (Blocking) | Fixed | Steps opened from Overview, Plan, Results, Accepted, Earlier work and Sitting at 1440 and 390. The card shows what was asked for and what Engineer says, with the evidence one press away. Escape and Back return to the same name and the same place in the scroll |
| 2, a plan or quiz with no place (Major) | Fixed | Both are marked on their tab, counted, listed under “waiting” and first in Sitting |
| 3, his own words and what became of an answer (Major) | Fixed | Recording, not recorded and refused pressed at both widths. Words and quiz choices outlive a change of tab. See 15 below |
| 4, the usual Overview (Major) | Fixed in the design | Now, Decided and Pages. `desktop/voyage-blocks` still has its own list, so the builder must change that default too |
| 5, words to First mate lost (Major) | Fixed | Kept through a tab, a side, a step, Sitting and another Voyage and back |
| 6, tabs cut off at 1280 (Minor) | Open | Left to the builder on purpose |
| 7, Sitting looks like Overview (Minor) | Fixed | “Sitting, 1 of 3”, and no tab is lit |
| 8, which Voyage at 390 (Minor) | Open | Left to the builder on purpose |
| 9, a question's name cut off (Minor) | Fixed | It wraps to two lines |
| 10, Below Deck saying more than its records (Major) | Fixed in the design | The rule is written down, and Harbour office says “Not recorded”. The build must be checked with real records |
| 11, Engineer under “After it” (Minor) | Fixed | Read in the source, where Engineer is now one of the facts. The picture wasn't looked at |

### UXR-20261224-voyage-tabs-12: After Ask for changes the plan is gone

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Plan tab |
| Issue | Asking for changes replaces the whole plan with one line, “First mate has your changes”. On Tide alerts nothing else is left on the tab, and Overview says “No plan yet. First mate plans once it knows how early to warn”, which isn’t true. The keys also land on nothing. |
| Evidence | `q.cjs`: text of the Plan and Overview tabs after sending, and `document.activeElement` is the body. `approval` returns early once `sent` is set, in `src/app.js`. |
| Authority | `principles.md`, true state |
| User impact | He can’t reread what he asked to change while First mate rewrites it. |
| Correction | Keep the plan’s steps under that line, without Approve, until the new plan comes. Overview says First mate is changing the plan. Focus goes to the line. |
| Acceptance criteria | After Ask for changes the steps can still be read, Overview agrees, and focus is on the Plan tab’s content. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-13: Accepting inside a step opened from Sitting leaves him there

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Sitting, step |
| Issue | Accept and Send back stand at the end of the step, after the evidence. After either one he stays at the end of a step that is finished with. “Sitting”, the way back to the rest, is scrolled out of sight. |
| Evidence | `sit-step-accepted-1440`, `sit-step-accepted-390`; the work is scrolled 228 and 342 points down. |
| Authority | `ux-review.md`, I, interaction quality |
| User impact | Going through what waits stops, and he has to look for the way on. |
| Correction | From Sitting, Accept and Send back go on to the next thing, as they do on the card. From a tab, staying is right. |
| Acceptance criteria | With more things waiting, accepting inside a step opened from Sitting shows the next one, with focus on Sitting’s heading. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-14: An answer being recorded holds up Sitting

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Sitting, question |
| Issue | In Sitting a question being recorded is a card with nothing to press. Only Later goes past it, and the README doesn’t say whether Sitting goes on by itself. |
| Evidence | `sit-rec-1440`, `sit-rec-390` |
| Authority | `ux-review.md`, I, interaction quality |
| User impact | If the Engine is slow, each answer stops him at a card he can’t use. |
| Correction | Sitting goes on once he has answered. The question still counts as waiting until it is recorded, and comes back into Sitting if it is refused or not recorded. |
| Acceptance criteria | With a slow Engine, answering shows the next thing at once, and a refused answer comes round again before Sitting ends. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-15: Try again also sends words typed since

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Question card, not recorded |
| Issue | The card quotes what he said. If he then types in the box and presses Try again, those words go too, as a note. |
| Evidence | `p.cjs`: “Only when they ask” failed, “A note” was typed, and Try again recorded both. |
| Authority | `AGENTS.md`, idempotent mutations and no blind retry; the README, which says the same answer goes again |
| User impact | What is recorded isn’t what the card said would be sent, and a changed retry isn’t the same request. |
| Correction | Try again sends exactly what the card quotes. New words go only with Answer or with an option. |
| Acceptance criteria | After a failure, typing and pressing Try again records the quoted answer, and the typed words stay in the box. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-16: The quiz’s choices don’t answer to the arrow keys

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Quiz |
| Issue | The choices are announced as radio buttons, but the arrow keys do nothing and each choice is its own Tab stop. |
| Evidence | `p.cjs`: Up on the last choice changed nothing; all six have `tabindex` 0. |
| Authority | `ux-review.md`, keyboard |
| User impact | Someone on the keyboard hears one kind of control and gets another. |
| Correction | One Tab stop for each question, with arrows moving the choice; or plain pressed buttons. |
| Acceptance criteria | Tab reaches each question once and the arrows change its choice. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-17: Words sent to First mate are sent with “Save”

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Ask for changes, Send back |
| Issue | The box under Ask for changes ends in Save, and so does the one under Send back. Both send his words to the crew. |
| Evidence | `revise-390`, `revise-1440` |
| Authority | `editorial-restraint-amendment.md`; `product-terminology.md` |
| User impact | Save sounds like a draft he keeps. |
| Correction | Say Send in both. |
| Acceptance criteria | Both boxes end in Send. Boxes that only change a name keep Save. |
| Design system gap | No |

## Art direction within DC09

The commit changes no artwork, and nothing new stands on it. Not judged again.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Not tested, art unchanged | None | None |
| AD02 Environmental artwork | Not tested, art unchanged | None | None |
| AD03 Lighting and color | Not tested, art unchanged | None | None |
| AD04 Character consistency | Not tested, art unchanged | None | None |
| AD05 Brand composition | Not tested, art unchanged | None | None |
| AD06 Visual hierarchy | Not tested, art unchanged | None | None |
| AD07 Collection coherence | Not tested, art unchanged | None | None |
| AD08 Customization independence | Not tested, art unchanged | None | None |

## Craftsmanship checks

This second look judged only what the commit changed. The full table is in the first record.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested again | None | None | None | None | The first record stands | None |

## Shared component assessment

- Reused: the question card's parts, step rows, tabs and menus.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen. The builder should use the app's own question card and its answer states, not the sample's.

## Words and composition

- Product terminology: Voyage, First mate, Engine, Results and Sitting are right.
- Editorial quality: short and plain. Finding 17.
- Visual composition: the step reads in the order he decides in, and the plan card holds at 390.
- Interaction quality: findings 12, 13, 14, 15 and 16.
- Editorial pass: the input doesn't show one.
- First mate communication: the plan and quiz cards say who asked, when, why, and what approval does.

## Design decisions

- Existing approved requirements applied: tabs with First mate beside the work, and Below Deck's look, both the owner's on 24 December 2026.
- Proposed refinements (not approved until the owner says so): none.
- New decisions needing the owner's approval: none.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | My pictures in Midnight, the designer's in Fieldnotes | |
| Widths | 1440 and 390, tall and short windows | Hidden Chromium | 1280 and 1024, unchanged and left to the builder |
| Interaction states | Every entry under “What waits”, Accept, Send back, Ask for changes, Later, Undo of an answer | `p.cjs` and `q.cjs`, my own presses | Undo of the other acts |
| Assembled composition and long content | The tabs with First mate beside them | Pictures | A long plan, a long report and a failed check. The sample has none |
| Visible copy | The new cards, the step and Sitting | Pictures and text read from the page | |
| Contrast | The designer's check | `check.cjs`: 400 passed, 0 failed, run by me | |
| Keyboard and focus | Escape, focus after each act, arrows in the quiz | `p.cjs` and `q.cjs` | |
| Names and roles | Tabs and quiz | Read from the page | |
| Screen reader | No | | Unverified. The owner hasn't checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | The designer's check only | `check.cjs` | |

## Engineering handoff

1. Build the tabs from `4c27a7ea`, with findings 6, 8 and 12 to 17 settled in the build.
2. Use the app's own answer states, and show Undo only where the Engine can take the record back.
3. Change the usual Overview in `desktop/voyage-blocks` to Now, Decided and Pages, and leave arrangements he made alone.
4. Ask for an implementation review of the built tabs, with a long plan, a failed check and a slow Engine in the sample.

## Independence

A subagent with its own worktree. It saw the README, the source and the dispatch message, not the designer's reasoning.

## Resolution

Filled in by the owning Job.
