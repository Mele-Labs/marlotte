# UX review: a Voyage's tabs, Below Deck and right-click menus, proposal

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `proposal` |
| Owning Job | The designer on `design/inspect-menus-tabs` |
| Build | `design/inspect-menus-tabs`, `a8780722`. Early look at `3e66a4e8` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch messages, and `docs/design/inspect-menus-tabs/README.md` |

## Summary

The shape is right: the scene stays without pushing the work down, First mate stays beside every tab, and Below Deck is now calm for a full thing and for a nearly empty one. The gap is in what the tabs hold. Accepting work, approving a plan and answering in his own words all have a home today and don't have one here.

## Verdict

Changes required

One Blocking and five Major findings, five of them about the tabs and one about Below Deck. The owner has approved how Below Deck looks (24 December 2026: “Below deck looks great”), so this record judges there only what is untrue, broken or unreachable.

## Findings

### UXR-20261224-voyage-tabs-1: A result can be accepted without seeing what was done

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Results and Sitting |
| Issue | A result's card shows its title, who handed it back and “6 of 6 checks passed”, then Accept and Send back. The required outcome, what the crew reported and the evidence aren't there and nothing on the card says where they are. A step isn't a press anywhere: in Plan, Results, Accepted and Earlier work its only control is “…”. The README sends evidence, checks so far and receipts to “the step, from Plan”, but the design has no such place. |
| Evidence | `sendback`, `plan-press`; the buttons on each step row, read from the page. Today: `reviewHTML` and `stepHTML` in `workspace/components/journal.ts`, where the step holds the outcome, the evidence, and Accept. |
| Authority | `first-mate-communication.md` (what approval allows, evidence one step away); `principles.md`, Evidence and source references; the owner's rule that nothing is shallow |
| User impact | He is asked to accept work on a count. Built as drawn, today's evidence has no way in. |
| Correction | Make every step's name open the step, with Back to the tab it came from. On a result, put the required outcome and what the crew reported on the card, with the evidence under it or one named press away. |
| Acceptance criteria | From Plan, Results, Accepted, Earlier work and Sitting, one press reaches the outcome, report, evidence and receipts, and Accept is never shown without the outcome and a way to the evidence. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-2: A plan waiting for approval has no place to show or be answered

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Plan tab, “waiting”, Sitting |
| Issue | What waits is counted from questions and results only. A plan to approve, changes to an approved plan, and a First mate quiz with answers not yet sent aren't in the tabs, in “3 waiting” or in Sitting, and the README doesn't say where they go. |
| Evidence | `waiting` and `parts` in `src/app.js`: Plan never has a mark. Today each has one place: plan approval in the plan, and a Quiz view while a quiz holds questions (`development.ts`, `views.quiz`). |
| Authority | `DECISIONS.md`, planning and quizzes: the owner approves each plan before First mate starts it; an open question has one place |
| User impact | The answer that holds up the whole Voyage would be the one thing the page doesn't mention. |
| Correction | Give Plan the waiting mark while its plan needs approval, with the approval at the top of that tab. Put a quiz under Questions, as the place Quiz has today. Count both in “waiting” and take both in Sitting. |
| Acceptance criteria | With a plan to approve and an unsent quiz answer, the right tab is marked, the count includes it, and Sitting reaches it. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-3: Questions lose his own words and what happened to an answer

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Questions and Sitting |
| Issue | A question takes one press on one of its options. Today's Sitting also lets him answer in his own words or add a note, talk it over with First mate, and see an answer that is being recorded, wasn't recorded, was refused, or belongs to a plan that has since changed. None of these is drawn or listed. The README's table covers what was on Review, not what was on Sitting. |
| Evidence | `question` in `src/app.js`; today `answer`, `sittingRows` and `sittingCard` in `journal.ts`. |
| Authority | `principles.md`, Human-centered agent activity (pending, confirmed and failed are told apart; drafts kept); the review's question, whether anything on today's Sitting is unreachable |
| User impact | A question whose options are all wrong can't be answered, and an answer that failed would look settled. |
| Correction | Keep today's card in the new place: options, own words or a note, Discuss, and each of its states. Add Sitting to the README's table. An Undo after an answer or Accept may show only if the Engine can really take it back. |
| Acceptance criteria | Every state `sittingRows` can return is shown under Questions and in Sitting, with own words kept on a failure. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-4: The usual Overview here isn't the one being built

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Overview and `desktop/voyage-blocks` |
| Issue | This design leaves the conversation and Needs you out of Overview. `desktop/voyage-blocks` (`bf0ed9fd`) puts both in every Voyage's usual arrangement: Needs you, Plan and Decided beside the conversation. While the conversation stands beside the work, its block shrinks to “Open beside this Voyage”. Decided and the crew's own exchanges have no named place here either. |
| Evidence | README, “A conversation block is off until he adds one”; `workspace/blocks/kinds.ts` and `conversation/block.ts` on that branch. |
| Authority | `DECISIONS.md`, A Voyage has tabs, with First mate beside the work |
| User impact | With both built, every Overview opens with a leftover line where the conversation was, and what waits is listed twice. |
| Correction | Settle one usual arrangement before building: Now, Decided and Pages, without the conversation or Needs you. Someone who placed those blocks keeps them. Say where Decided and the crew's exchanges go. |
| Acceptance criteria | A new Voyage shows neither block, and an arrangement someone made is unchanged. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-5: Words half written to First mate are lost on a change of tab

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Conversation beside the work |
| Issue | Typing to First mate, then pressing another tab or switching sides, empties the message box. |
| Evidence | Pressed: “Half a thought” was gone after Plan, and again after Voyage then Both. `draw` in `src/app.js` rebuilds the whole page. |
| Authority | `principles.md`, Themes and assets; the reason for this layout is to look around while talking |
| User impact | It is a fault of the sample, but it is the first thing that would go wrong if the page is built the same way. |
| Correction | One conversation that is never redrawn by a change of tab or side. The app's own message box already keeps its words. |
| Acceptance criteria | Words, attached pieces, reading place and focus survive every tab, both side switches, Sitting and a resized window. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-6: The tabs are cut off at common window widths

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Tabs |
| Issue | First mate starts at 440, so at 1280 the work gets 575 and the tabs need 645: Pages is out of sight. At 1024 Pull requests is cut too. |
| Evidence | `v-1280x768`, `v-1024x768`; measured widths. |
| Authority | DC05, DC-A05 |
| User impact | He asked what Pages and tabs are each for. A Pages tab he can't see doesn't help. |
| Correction | Until he has moved the line, narrow First mate toward its least, 340, before the tabs are cut. At 1280 that fits them all. |
| Acceptance criteria | At 1280 with the sidebar open every tab shows. Where they still can't fit, the chosen tab and the marks of what waits stay in reach. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-7: Sitting looks like Overview

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Sitting |
| Issue | In Sitting the tab he came from stays lit, and the only heading is “1 of 3”. Only the small path at the top says Sitting, and at 390 that is hidden. |
| Evidence | `voyage-sitting` at 1440 and 390. |
| Authority | Editorial amendment §13 (what this is) |
| User impact | He can't tell that he left the tab, or what Close closes. |
| Correction | Head it “Sitting, 1 of 3” and unlight the tabs while it is open. |
| Acceptance criteria | At 390 the heading alone says where he is. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-8: At 390 nothing says which Voyage this is

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Top bar |
| Issue | The path is hidden at 390. Once the page scrolls, or on First mate's side, the Voyage's name isn't on screen. |
| Evidence | `scrolled-390`, `voyage-first-mate` at 390. |
| Authority | DC-A05 |
| User impact | In a conversation or a list of questions he can't check which Voyage he is answering for. |
| Correction | Keep the name in the top bar when its title is off screen, cut short if needed. |
| Acceptance criteria | The Voyage's name is on screen in every state at 390. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-9: A question's name is cut off in “3 waiting”

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Menus |
| Issue | “Should charts download by th…” ends in dots at both widths, though the menu has room to grow or wrap. Pointing at it shows nothing more. |
| Evidence | `waiting-menu`, `cut-1440`; no title on the item. |
| Authority | `DECISIONS.md`, first session: a name that is cut off shows in full when pointed at; DC03 (questions wrap in full) |
| User impact | It is the menu's whole purpose to say what waits. |
| Correction | Let names in this menu wrap to two lines. |
| Acceptance criteria | No question is cut in any menu at 1440 or 390. |
| Design system gap | Possible: cut-off text with no way to the rest, also UXR-20261224-message-box-11 |

### UXR-20261224-voyage-tabs-10: Below Deck can say more than the records hold

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Below Deck |
| Issue | Every sample says who made the thing, which message led to it and what it is connected to. The README says some of that isn't recorded today, such as which message led to a change, and that nobody has checked whether the other records are complete. It doesn't say what the panel shows when a part isn't known. |
| Evidence | README, What the Engine would need; “after you asked for it” in `below-deck-page`, “Why it changed” in `d-step-s2`. |
| Authority | `principles.md`, do not claim states not supported by evidence; `first-mate-communication.md` |
| User impact | This is where he goes to find out what is true. A guessed cause, or a history that looks whole and isn't, is worse than a gap. |
| Correction | Show an origin, a cause or a connection only when a record names it. Otherwise leave that line out, and say “Not recorded” where its absence would mislead. Never work it out from times or matching words. |
| Acceptance criteria | A thing with no recorded origin says so, and every link in the panel opens the record that proves it. |
| Design system gap | No |

### UXR-20261224-voyage-tabs-11: Engineer stands under “After it”

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Below Deck |
| Issue | On a step, Engineer is under “After it” with “Did it”. Who did the work didn't come after it. |
| Evidence | `d-step-s2`. |
| Authority | `principles.md`, truthful states; the README: what led to it on the left, what came of it on the right |
| User impact | The picture of what led to what is only useful if it is true. |
| Correction | Put the crew member with the facts, or before the step. |
| Acceptance criteria | Everything under “After it” came of the thing. |
| Design system gap | No |

## Art direction within DC09

The scene and ship are the app's own Voyage art, used at the head of the work column. Judged against the Voyage page in the running app, both themes, 1440 to 390.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Pass. Existing art, unchanged | None | None |
| AD02 Environmental artwork | Pass. 148 points tall, 124 at 390, and it scrolls away | The work keeps the room | None |
| AD03 Lighting and color | Pass. The title reads over the fade in both themes | None | None |
| AD04 Character consistency | Pass. Portraits whole | None | None |
| AD05 Brand composition | Not tested. The mark isn't changed | | |
| AD06 Visual hierarchy | Pass. Title, what waits, tabs, then work | None | None |
| AD07 Collection coherence | Pass for the two Voyages shown | | Other scenes not tried |
| AD08 Customization independence | Not tested. No packs in the sample | | |

## Craftsmanship checks

Run on the proposal in headless Chromium. This is not native acceptance.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | `voyage-overview` | 1440, 390 | Both | All | None | None |
| DC-A02 | Pass | `voyage-overview` | 1440 to 390 | Both | Sidebar, tabs | Counts and marks share their places. The designer's check shows pointing moves nothing | None |
| DC-A03 | Pass | `voyage-overview`, `d-crew-surveyor` | 1440 | Midnight | Crew | Portraits whole. A running step no longer shows an invented amount | None |
| DC-A04 | Fail | `voyage-questions`, `voyage-sitting` | 1440, 768, 390 | Both | Questions | 3. Questions and options wrap in full | 3 |
| DC-A05 | Fail | `waiting-menu`, `v-1280x768`, `scrolled-390` | 1440, 1280, 390 | Midnight | Menus, tabs, top bar | 6, 8, 9 | 6, 8, 9 |
| DC-A06 | Pass | `voyage-overview`, `below-deck-page` | 1440, 390 | Both | Overview, panel | Main content leads | None |
| DC-A07 | Not tested | | | | | Arranging blocks is a separate design | |
| DC-A08 | Fail | `voyage-results`, `sendback` | 1440 | Midnight | Results | 1 | 1 |
| DC-A09 | Fail | `voyage-overview` | 1440 | Fieldnotes | Counts | 2, 10. The shown counts agree with each other | 2, 10 |
| DC-A10 | Fail | `d-step-s2` | 1440 | Midnight | Keyboard, state | 5. Focus, Escape, Back and reduced motion pass | 5 |
| DC-A11 | Fail | All | All | Both | All | This review | Retest on the build |

## Shared component assessment

- Reused: the app's colours, type, icons, scenes and menu look.
- Missing shared components: the two-sided page with a line that drags. It must be one part, shared with starting a Voyage, and with the conversation already shown beside a Page.
- Bespoke where a shared one exists: the message box is a sample. The build uses the app's own.

## Words and composition

- Product terminology: Voyage, Page, Below Deck and First mate are right. Sitting keeps its meaning. “Results” is plainer than Review.
- Editorial quality: the panel says each fact once. The five places that said what waits are down to three, each with its own job.
- Visual composition: in the app the work starts about 261 points down, less the sample strip, not 330 as the README says. At 768 tall two whole questions fit on the first screen. That is high enough.
- Interaction quality: menus work by pointer, across the diagonal, by keyboard, and in place at 390. Their length, grouping and order are right. Below Deck keeps the start of every line in sight over a Page.
- Editorial pass: the README describes one for the panel, with before and after pictures.
- First mate communication: accepting without the evidence in reach (1).

## Design decisions

- Existing approved requirements applied: tabs with First mate beside the work; Below Deck joined to its thing; no shortcut shown for notes.
- Proposed refinements (not approved until the owner says so): Sitting as a way through what waits, rather than a tab. The recorded decision has Sitting and Review on the Voyage. His later choice of tabs lists neither, so this follows it, but the README's table should reach him in one sentence.
- New decisions needing the owner's approval: none that block. The approved start of a Voyage has the conversation on the left, and this moves it to the right. The reasons are sound. Tell him, since he approved that screen.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Renders in both | |
| Widths | 1440, 1366, 1280, 1239, 1024, 960, 768, 390 | Renders and measured positions, at 900, 768, 700, 844 and 667 tall | |
| Interaction states | Yes | Tabs, sides, Sitting to its end, Accept, Send back, menus, panel | Failures and slow recording: not drawn (3) |
| Assembled composition and long content | In part | The sample's own content | Long titles, twenty steps |
| Visible copy | Yes | Read in renders and text | |
| Contrast | Yes | The designer's check, run again by me | |
| Keyboard and focus | Yes | That check, and my own presses | |
| Names and roles | In part | Read from the page | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | Yes | That check | |

The designer's check, run by me on an export of this commit: 340 passed, none failed.

## Engineering handoff

Before the tabs are built:

1. Steps open, and results carry their evidence (1).
2. Plan approval and quizzes have their place, mark and count (2).
3. Today's question card moves over whole (3).
4. One usual Overview, agreed with `desktop/voyage-blocks` (4).
5. One conversation that outlives tabs and sides (5).

While building: 6 to 8. For the menus: 9. For Below Deck: 10 before its records are wired in, then 11.

Pictures: `/private/tmp/claude-501/s/949202142160/scratchpad/ux-composer/im2/`, not kept in the repository.

## Independence

A subagent with its own context. It read the README and source, not the designer's reasoning.

## Resolution

Not yet filled in.
