# UX review: files and live blocks in a Page, proposal

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `proposal` |
| Owning Job | design/page-blocks |
| Build | `docs/design/page-blocks` at dd4c6d5a |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the proposal's README and its clickable prototype on invented data |

## Summary

A Page with five blocks still reads as a Page. Each has one quiet line, the text column holds, and the notice appears only when something changed. Dragging over lines is as easy as selecting text. A pass on old code reads Out of date, and secrets show names only. The words on the answers need work, most of all on a decision, and choosing lines by keyboard starts in the wrong place.

## Verdict

Changes required at dd4c6d5a. At 03c4cbfc: approved with finding 9, minor (see Resolution)

## Findings

### UXR-20261223-page-blocks-1: Change notice: the two answers don't say what they do

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Change notice |
| Issue | "Changed since you wrote about it" is understood at once, with both versions and who changed it. "My words still fit" doesn't say that the block will now show the new code. "Keep the old code" can be read as undoing the Engineer's change. Neither covers the usual third case, that his words need changing. |
| Evidence | tiles.ts after Code changes, both themes, 1440 and 390 |
| Authority | docs/design/editorial-restraint-amendment.md; docs/design/product-terminology.md |
| User impact | He hesitates over an answer that sounds as if it touches the repository. |
| Correction | "Show the new code" and "Keep showing the old code". Editing the words above it leaves the notice until he picks one. |
| Acceptance criteria | Shown each button alone, he can say what the Page will show next and that no code changes. |
| Design system gap | No |

### UXR-20261223-page-blocks-2: Decision block: "Keep the old one" sounds like taking back the decision

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Decision block |
| Issue | After he changes a decision, the block offers My words still fit and Keep the old one. Pressing the second shows "Thirty days" as the decision, with "Changed since" as a small link. |
| Evidence | Decision changes, then Keep the old one |
| Authority | Product decisions, Ship decisions; AGENTS.md, show the true state |
| User impact | A decision he replaced stays on a Page looking like the one in force, or he believes he put it back. |
| Correction | "Use the new words" and "Show what I decided before". An old one is struck or headed "Replaced on 23 Dec", with the new words one press away. |
| Acceptance criteria | Nobody can read a replaced decision on a Page as the current one. |
| Design system gap | No |

### UXR-20261223-page-blocks-3: Choosing lines by keyboard: starts at the last line and can't reach back simply

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Choosing lines by keyboard |
| Issue | Adding a file takes the whole file, lines 1 to 20. The first Down arrow then selects only line 20, and Shift-Down does nothing from there. The builder's check presses Shift-Down only after a drag. |
| Evidence | "/dow", Return, Down three times, Shift-Down three times: "Line 20" |
| Authority | README, drag over lines, or use Shift and the arrows |
| User impact | By keyboard he ends with one closing bracket in his Page. |
| Correction | Start the cursor at line 1, as in a text editor. Down moves it and Shift extends it. |
| Acceptance criteria | From "/" and a name, Down five times and Shift-Down six times gives lines 6 to 12. |
| Design system gap | No |

### UXR-20261223-page-blocks-4: Choosing lines by pointer: easy, but nothing tells him he can

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Choosing lines by pointer |
| Issue | Dragging over lines is as easy as selecting text, the Page follows, and one undo takes it out. But after "/" the foot of the pane says "Lines 1-20 in the Page" and Done. "Select lines" is said only when a file is opened another way. Until he drags, the whole file fills his Page. |
| Evidence | "/dow" against Open a file, 1440 |
| Authority | `docs/design/ux-review.md`, I, interaction quality |
| User impact | He presses Done and gets a whole file. |
| Correction | Say "Drag over the lines you want" until he chooses. Put the block in when he does, or show a short part first. |
| Acceptance criteria | With no lines chosen, the pane says what to do and the Page isn't filled with the file. |
| Design system gap | No |

### UXR-20261223-page-blocks-5: A suggestion disappears while the code has changed

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | A suggestion disappears while the code has changed |
| Issue | "1 suggestion" goes from the block when the notice arrives and comes back after he answers. |
| Evidence | Code changes with Inspector's suggestion open to answer |
| Authority | AGENTS.md, nothing is lost silently |
| User impact | He thinks it was dealt with. |
| Correction | Keep the count beside the notice, and say if it was written for the code before. |
| Acceptance criteria | The count is on the block in every state while a suggestion waits. |
| Design system gap | No |

### UXR-20261223-page-blocks-6: Notices that need no answer

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Notices that need no answer |
| Issue | A renamed file with the same code asks him to press Use the new name. Lines that moved ask for nothing, which is right. |
| Evidence | File renamed |
| Authority | Editorial restraint amendment |
| User impact | Five renames are five things to press on one Page. |
| Correction | Take the new name by itself and say "was tiles.ts" once, quietly. |
| Acceptance criteria | A rename alone never asks for a press. |
| Design system gap | No |

### UXR-20261223-page-blocks-7: Keyboard: answering a notice loses the place

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Keyboard |
| Issue | My words still fit drops focus to the page. |
| Evidence | Pressed on the changed block |
| Authority | DC-A10 |
| User impact | He starts from the top. |
| Correction | Move focus to the block's settings button, or the next block. |
| Acceptance criteria | After either answer, Tab goes on from the same block. |
| Design system gap | No |

### UXR-20261223-page-blocks-8: The other seven blocks: right ones, with one order change

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The other seven blocks |
| Issue | Decision and check first is right. Options to choose from waits fourth behind Requirement, which can't come before databases. Pull requests, which he asked to see on a Page, aren't in the list or said to live elsewhere. Diagram that steps and Folder's shape have no request behind them. |
| Evidence | README, Other blocks, in order |
| Authority | Product decisions, quizzes, databases and what a Voyage page may hold |
| User impact | He looks for the pull request block and doesn't find it. |
| Correction | Decision, Check, Options, Requirement, Before and after. Say the pull request block comes from the pull requests design. Leave the diagram and folder until someone asks. |
| Acceptance criteria | The list names where each block he asked for comes from. |
| Design system gap | No |

## Art direction within DC09

No new artwork. AD01 to AD08 were not tested.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no new artwork | None | None |

## Craftsmanship checks

Pictures were taken from the prototype in a hidden browser at 1440 by 800 and 390 by 800, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A05 | Pass | Page, pane, settings | 390 | Both | Blocks | None | None |
| DC-A06 | Not tested | | | | | | |
| DC-A09 | Fail | Replaced decision | 1440 | Midnight | Decision | 2 | Mark it replaced |
| DC-A10 | Fail | Answering a notice | 1440 | Midnight | Focus | 7 | Stay on the block |
| DC-A01 | Not tested | | | | | | |
| DC-A02 | Not tested | | | | | | |
| DC-A03 | Not tested | | | | | | |
| DC-A04 | Not tested | | | | | | |
| DC-A07 | Not tested | | | | | | |
| DC-A08 | Not tested | | | | | | |
| DC-A11 | This review | | | | | | |

Corrected 2026-12-24. DC-A06 failed because the pane doesn't say what to do. It checks that the main content leads, which was not judged. Finding 4 stands, outside this table. Finding 4 cited a wrong check as authority, now corrected. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: the Page editor, its "/" menu and code block, status marks.
- Missing shared components: None.
- Bespoke where a shared one exists: None.

## Words and composition

- Product terminology: no wrong terms.
- Editorial quality: findings 1, 2 and 6.
- Visual composition: strong at both widths and in both themes.
- Interaction quality: nothing moved on hover. Findings 3, 4 and 7.
- Editorial pass: the input doesn't say one was made.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: The README's question 1, whether the Engine may read files and Git history in a Ship's folders, stands.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | The prototype's own setting | |
| Widths | 1440 and 390 by 800 | Fresh page at each | Between them |
| Interaction states | Adding by "/", dragging lines, changed, removed, renamed, merged, Engine away, decision changed, suggestion shown and accepted, settings opened, secrets | Pressed each | Pasting a path or link, dropping a file, changing branch and side by side were read in the builder's script, not pressed |
| Assembled composition and long content | The whole Voyage or Page, scrolled | | Very long content |
| Visible copy | Every screen reached | Read as text and in pictures | |
| Contrast | No | | Not measured |
| Keyboard and focus | Adding, choosing lines, answers | Tab, arrows, Shift, Return, Escape | |
| Hover | Every visible control on the surface | Read every element's box before and during, and counted redraws | |
| Names and roles | Partly | Labels read at focus | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | Not tried with the setting on |

The prototype shows invented data and calls nothing, so timing, limits and anything behind the screen are the README's claims, not checked here.

## Engineering handoff

1. Reword the two answers, and mark a replaced decision (1, 2).
2. Start the keyboard at line 1, and say what to do (3, 4).
3. The rest (5 to 8).

The frame and the saved form can start now. None of the findings changes them.

## Independence

A subagent of the coordinating session, with its own context. It pressed the prototype itself. It used a copy of dd4c6d5a, read the README and the builder's script, and ran none of the builder's scripts. The coordinator asked for this in one run with two other proposals. All three records are on `review/role-setup-ux`, so the findings table has one new edit instead of three.

## Resolution

Rechecked at 0e43df75 on 23 December 2026, on a clean copy, at 1440 and 390 in both themes. Raw and the switch were looked at again at 03c4cbfc, which colors Raw as Markdown. The owner approved the file block after the first review, and the coordinator chose which findings to take.

| Finding | Result |
|---|---|
| 1 | Declined by the coordinator. The owner called the design perfect with these words |
| 2 | Resolved. A replaced decision is struck and says "Replaced today" |
| 3 | Resolved. From "/" and a name, Down five times and Shift-Down six gives lines 6 to 12 |
| 4 | Resolved in the words: "Drag over the lines you want". The whole file still stands in the Page until he drags |
| 5 | Resolved. The count stays beside the notice |
| 6 | Declined by the coordinator, for the same reason |
| 7 | Resolved. Focus stays in the block |
| 8 | Resolved in part. The README says where the pull request block and the diagram come from. The order is unchanged |

**Formatted and Raw.** The switch reads clearly: one word in the block's top line, always the other view, kept for each block. Chosen lines hold in both. Part of a table keeps its headings and says "Part of a table, lines 16-20". Changed words and a suggestion are marked where they stand, and Raw shows the same change as lines. No control moved on hover.

One small thing is new:

- **UXR-20261223-page-blocks-9** (Minor, Quality). Switching keeps the block's place, except near the end of a Page. There Raw is shorter, the Page runs out, and the block slid 90 pixels from under the pointer. Switching back returned it. Seen at 0e43df75. Correction: keep the room below until he scrolls. Acceptance: the switch stays under the pointer anywhere in a Page.
