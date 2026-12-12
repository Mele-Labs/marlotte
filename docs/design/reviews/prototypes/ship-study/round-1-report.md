> Imported from `evidence/ship/review/round-1-report.md` in *Marlotte Canonical UX Integration v1.0* (archive sha256 `c45e7d480a8882ed5eec45c002dee8030ab1a796ff388ad90c846c0374fd45a1`).
>
> - Source sha256: `c701ea6649b269bf3090d24c9fbf7895b8c575f76436f111ddb30d14c7c32251`
> - Import: curated: named lines redacted
> - Removed: the reviewer's local scratch paths on line 12, each replaced by `<reviewer scratch path>`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md))

# Ship study, UX review round 1

Reviewer: independent UX reviewer (subagent), 12 Dec 2026
Study: http://127.0.0.1:8794/ (simulated). The dark bar at the top (Ship study, simulated, Reset, Midnight, Fieldnotes, Reduce motion) is study chrome and was not judged.
Benchmark: the craftsmanship prototype, http://127.0.0.1:8793/, and its screenshots under `marlotte-craftsmanship-review/screenshots/after`.

**Verdict: approve with fixes.** Nothing blocks the key test. Eight Major findings are corrections or removals. None of them asks for a new feature.

## How I reviewed

- **Supplied captures**: `screens/{midnight,fieldnotes}-{1440,1180,1024}-NN-*.png`, 22 steps per set. Rendered headless at DPR 2 with Reduce motion on. Which ones I looked at is listed under Renders examined.
- **My own headless runs**: four Playwright scripts against the live study, using chrome-headless-shell. No window was opened. Output is in `<reviewer scratch path>`:
  - `review1.js`: a mention from Home; the return row's element, accessible name, hover and focus; Tab order at Voyage scope; returning with Enter.
  - `review2.js`: typing after `@` in the composer.
  - `review3.js`: mentioning with the @ button; the notified line.
  - `review4.js`: a draft kept across a Voyage round trip at 1024x768; Escape and Cmd+[ at Voyage scope.
- **Study source**: read only to confirm causes. That covered `crewWhere` (Voyage counts), the `toship` return row, the Workspace block's ×, the "read only here" caption and the mention menu. I changed nothing.

## Answers to the five questions

### 1. One rail that changes with scope

**Is the scope legible? Yes.**

- At Voyage scope (`midnight-1440-11`, `fieldnotes-1440-11`), the Ship places leave the rail. The open Voyage expands into Conversation, Workspace and Engine Room. The crew list narrows to that Voyage's crew, and their statuses change to activity ("Planning the first steps", "Waiting for the plan").
- Switching to another Voyage keeps the return row and moves the expansion (`-13`, `-14`).
- The top bar keeps the Ship name. That is right: the Ship is the persistent identity, and the study correctly has no breadcrumb (SHX-04).

**Is the return row discoverable? Mostly.**

What works:
- It sits in the first rail slot.
- It has a back chevron.
- It has visible hover and focus states (`ship-review-1/c-return-hover.png`, `d-return-focus.png`).
- It is a real `<button>` with the accessible name "Return to Marlotte, Home".

What weakens it:
- **M3**: its caption, the place you'll return to, is ellipsized.
- **M2**: returning by keyboard leaves focus nowhere.
- **m1**: after a pointer return, the slot under the pointer becomes Home, so two rows look selected.
- Neither Escape nor Cmd+[ returns. I note this only; I am not asking for a shortcut.

### 2. Recipient, mention and Add crew

**Are the three distinct enough? Yes.**

- **To** is a labelled control with the recipient's portrait. It opens a portrait grid (`-06`). After a choice the placeholder reads "Message Navigator" (`-07`).
- **A mention** posts a system line: "Lookout was notified. They are not part of this conversation." The participant list does not change (`ship-review-1/j-mention-lookout-sent.png`).
- **Add crew** is a header action. Its popover states the consequence: "They'll see the whole conversation and can be addressed." (`-22`)

Problems:
- **M1, the typed mention path is broken.**
  - Characters typed after `@` are swallowed instead of filtering the menu.
  - Enter then inserts the first crew member, so "@Look" becomes "@First mate" (`ship-review-1/g-at-look.png`, `h-mention-sent.png`).
  - On Home the menu opens at the top of the window, over the top bar.
- **m8**: the picker's heading, "Send to", does not match the control's word, "To".

### 3. Starting points for a conversation

All of these work:
- the Ship Home composer (`-01`);
- a crew row in the rail (`-21`), which opens "New conversation" addressed to that crew member;
- Discuss on a page (`-02`);
- Discuss on a file (`-04`);
- Discuss these lines on a selection (`-04` → `-05`), which puts a chip, "navigation.rs, lines 25–35", in the composer.

Not verified: Discuss on an artifact. No capture shows it, and I did not run it.

Gaps:
- Discussing a file moves the rail selection to Conversations. The file is then reachable only through the chip. That is acceptable.
- The line range is dropped later, when the Voyage is started (**m7**).

### 4. Start a Voyage

**An inline sheet, not a wizard? Confirmed.**
- The sheet sits in the thread (`-10`, and at 1024 in both themes).
- Name is prefilled and selected. Objective is prefilled.
- Bring along has checkboxes. Crew shows First mate and Navigator.
- It has Cancel and Start Voyage.

**A conversation never becomes a Voyage by itself? Confirmed.**
- Navigator only suggests one, and the person chooses.
- My mention conversation (`j-…`) created nothing.
- Back at the Ship conversation, a system line records the Voyage with a link to it (`-15`).

Problem:
- **M5**: the action appears four times, in two wordings, and two of them are on screen at once.

### 5. Ship material inside a Voyage is linked

**Confirmed.**
- The Voyage's Material lists the conversation, the file and the page as Ship items.
- The Ship conversation continues unchanged after the Voyage starts (`-15`).
- The Engine architecture Voyage separates "From Marlotte" items from "Made in this Voyage" items (`-13`).

Problem:
- **M4**: the linking is explained four times, and the "From Marlotte" caption repeats on every row.

## Key test

I ran it myself in headless scripts, on top of the 22-step captures:
1. Talk to Navigator about a file.
2. Make a Voyage from that conversation.
3. Go to another Voyage.
4. Come back.

**Starting a conversation is intuitive without instructions.**
- Each surface has an obvious entry point.
- The To control always shows who the message goes to.

**Orientation is intuitive.**
- **Which Ship**: the top bar says, and its menu switches Ships (`-19`). The menu works at every scope.
- **Which scope**: the rail says.
- **Which Voyage**: the expanded, selected rail row says.
- **How to get back**: the return row at the top of the rail.
- **What returning keeps**: I verified that it restores the Navigator conversation at its scroll position (`-15`). It also kept a half-written draft across a Voyage round trip (`review4.js` printed "Half-written reply to keep").

What makes it harder than it should be: the truncated return caption (M3), focus lost on keyboard return (M2) and the double highlight after return (m1).

## DC-A01 to DC-A11

| Check | Verdict | Evidence |
|---|---|---|
| A01 uppercase and monospace | Partial | There is no decorative uppercase anywhere. In the thread, the reference chip sets the prose "lines 25–35" in monospace. The composer and the Voyage conversation use a proportional chip (`fieldnotes-1024-15`, `midnight-1440-08`, `-12`); see m2. The diagram labels in lowercase are artifact content and are acceptable. |
| A02 navigation slot alignment | Pass | Rail icons, labels and trailing status share slots at every width. Voyage children align to the label column. The return row's chevron sits in the icon slot (`-01`, `-11`, `-13`, all widths). |
| A03 crew slots and truthful status | Partial | Slots are consistent, and status sits at the portrait's centre even when the text wraps to three lines (`fieldnotes-1440-11`, `fieldnotes-1024-14`). At Ship scope the line shows membership, not activity: Navigator reads "In Engine architecture" while replying in a Ship conversation (`-08`, `-09`); see m15. |
| A04 the three prototype questions | Not assessable | They are not part of the Ship study. |
| A05 long titles and narrow panes | Partial | Long Voyage names wrap in the rail, and titles wrap at 1024. The return caption is ellipsized (`midnight-1024-11`, `fieldnotes-1440-11`); see M3. receipts.rs clips line 15 mid-row (`fieldnotes-1024-14`); see m13. |
| A06 overview leads with primary content | Pass | The objective, the briefing and progress lead. Material follows. The hero takes about 21% of the height at 1024x768, the same share as the benchmark (`ship-review-1/k-voyage-1024x768.png`). |
| A07 Workspace select, resize and expand | Not assessed | The captures show drag handles only. I did not exercise select, resize or expand. |
| A08 consultation and review | Not assessable | They are not in the study. |
| A09 counts agree | Fail | The rail says First mate and Carpenter are "In 2 Voyages". Home shows each of them in three Voyage crews (`-01`). `crewWhere` silently leaves out one Voyage state; see M6. "1 running" agrees with the Engine architecture status. The counts did update after the new Voyage (In 2 → In 3). |
| A10 theme, navigation, keyboard, focus, reduced motion | Partial | Both themes are coherent at 1440, 1180 and 1024. The focus ring is visible on the return row. Tab order at Voyage scope is logical: return, +, Voyage, Conversation, Workspace, Engine Room. Enter on the return row drops focus to the document body; see M2. Reduce motion was on for every capture, and I did not compare motion with it off. |
| A11 findings recorded | Pass | This report. Per the brief, it is outside the repository. |

## Findings

Every finding is tagged Compliance or Quality. File paths are under `screens/` unless they start with `ship-review-1/`.

### Blocking

None.

### Major

**M1. Typed mentions lose input and notify the wrong crew member.** Compliance, SHX-02.
- Seen: Midnight, 1180 (`ship-review-1/f-at-typed.png`, `g-at-look.png`, `h-mention-sent.png`).
- After `@`, typing "Look" left the draft as "Check the checklist @". The letters were swallowed. Enter then inserted "@First mate", and the message went out mentioning First mate.
- On Home the menu opens at the top of the window, over the top bar, because "above" has no room there.
- Clicking a name in the menu works and posts the notified line.
- **Fix**:
  - Keep typed characters in the draft and use them to filter the menu.
  - Enter picks the highlighted match only when something matches.
  - Open the menu below the composer when there is no room above it.

**M2. Keyboard return loses focus.** Compliance, DC-A10.
- Seen: Midnight, 1180 (`review1.js`: "active after return: BODY").
- **Fix**: after a return, move focus to the restored place, such as the selected rail row or the composer of the restored conversation.

**M3. The return caption is ellipsized.** Compliance, DC03.
- Seen: both themes, every width (`midnight-1024-11`, `fieldnotes-1440-11`, `fieldnotes-1024-14`).
- The caption reads "Why does coming back fro…". Where you will land is task-critical text.
- **Fix**: let the caption wrap to two lines, as Voyage names already do in the same rail.

**M4. "Linked, not copied" is said four times.** Compliance, §9 and §11.
- Seen: both themes, every width.
- The four places:
  1. The sheet note: "Linked, not copied. Everything stays in Marlotte." (`-10`)
  2. First mate's opening line in the Voyage conversation: "…I've linked it rather than copying it…" (`-12`)
  3. The system line's second sentence: "It stays here in Marlotte." (`-15`)
  4. The caption "From Marlotte" under every Material row (`-11`, `-13`).
- The simulated generic reply also says "I'll keep this here in Marlotte" (`ship-review-1/j-…`).
- **Fix**:
  - Delete the sheet note.
  - Delete the linking sentence from First mate's message.
  - Delete "It stays here in Marlotte." and the matching phrase in the generic reply.
  - In Material, group rows under two quiet subheads, "From Marlotte" and "Made in this Voyage". Drop the per-row caption.

**M5. "Start a Voyage" is repeated.** Compliance, §14.
- Seen: both themes, every width (`-09`, `-10`, `fieldnotes-1024-22`).
- The four instances:
  1. a header action;
  2. an inline button in Navigator's message;
  3. the sheet title;
  4. the submit, "Start Voyage".
- The header action and the inline button are visible together.
- Elsewhere the same action is "+ New Voyage" (Home) and "+" (rail).
- **Fix**:
  - Remove the inline button from Navigator's message. The suggestion stays as text, and the header action does the work.
  - Use one wording: "Start a Voyage" for the header action, the Home button and the rail +'s label. Label the sheet's submit "Start".

**M6. Crew Voyage counts disagree with the Voyages.** Compliance, DC-A09.
- Seen: both themes, every width (`-01`).
- The rail shows First mate "In 2 Voyages" and Carpenter "In 2 Voyages". The Home Voyages list shows both in Engine architecture, Design system and Desktop shell.
- The cause: `crewWhere` drops Voyages in one state without saying so.
- **Fix**: count every Voyage the member is crew on.

**M7. The file view contradicts the root's access.** Compliance, WE-F09; access must be truthful.
- Seen: both themes, every width (`-04`).
- The file view shows "Changed 3 days ago · read only here" for `marlotte · app/src/shell/navigation.rs`. Its root reads "Repository · Read and write" (`-03`). "here" is undefined.
- **Fix**:
  - Remove "read only here".
  - Show access on a file only where it differs from its root, in the root's own words ("Read only").

**M8. The terminal block's × does not state its consequence.** Compliance, WE-F04.
- Seen: both themes (`-17`, `midnight-1024-17`).
- It is the generic "Remove from Workspace" control. For a terminal, nothing says whether the session keeps running.
- **Fix**: for terminal blocks, title the control "Remove from Workspace. The terminal keeps running." Termination stays an explicit action elsewhere.

### Minor

- **m1. Two rows look selected after return.**
  - Seen: Fieldnotes 1024 (`fieldnotes-1024-15`) and Midnight 1440 (`-15`).
  - The pointer stays over the slot that becomes Home, so Home shows hover beside the selected Conversations row. A double click lands on Home.
  - **Fix**: suppress rail hover after a scope change until the pointer moves.
- **m2. The reference chip's type differs by context.**
  - In the thread it is monospace, including "lines 25–35". In the composer it is proportional with a file icon.
  - **Fix**: use the composer's chip everywhere.
- **m3. Conversation titles include mentions.**
  - A derived title kept "@First mate" (`ship-review-1/h-mention-sent.png`).
  - **Fix**: strip mentions when deriving a title.
- **m4. A Recent row repeats itself.**
  - "Engine architecture conversation / Engine architecture" (`-01`).
  - **Fix**: title "Engine architecture", caption "Voyage conversation".
- **m5. The overview duplicates the rail's actions.**
  - "Open conversation" and "Open workspace" repeat the rail children right beside them. "workspace" is lowercase, while "Workspace" is capitalised everywhere else ("Add to Workspace", "In Workspace").
  - **Fix**: remove both buttons. If they stay, write "Open Workspace".
- **m6. The overview hero uses the same illustration on every Voyage** (`-11`, `-13`, `k-…`).
  - Its proportion matches the benchmark, so this is not a finding against the study. I note it for closeout.
- **m7. The line range is lost when a Voyage starts.**
  - Bring along and Material list "navigation.rs" without "lines 25–35" (`-10`, `-11`).
  - **Fix**: carry the reference as it was cited.
- **m8. The picker heading does not match the control.**
  - The heading is "Send to"; the control is "To" (`-06`).
  - **Fix**: remove the heading, since the control already labels the grid.
- **m9. The empty Ship gives instructions.**
  - "Write a page, talk to the crew, or start a Voyage when you have an objective." describes the visible buttons (`-20`); §9 and §12.
  - **Fix**: keep "Nothing in Field research yet." and the buttons.
- **m10. The Conversations list has layout and wording problems** (`-16`).
  - The first section has no label and an empty band between two rules.
  - The caption "Navigator · Started Keep working context across scopes" is awkward.
  - **Fix**: remove the empty band. Caption the row "Navigator · Voyage started".
- **m11. The page actions float in the middle of the window** (`-02`).
  - "Discuss" and "In Workspace" sit mid-screen, not at the page column's edge.
  - **Fix**: align them to the right edge of the text column.
- **m12. The Files list is narrower than its neighbours** (`-03`).
  - Its column ends short of Home's and the file view's.
  - **Fix**: use the same content max-width.
- **m13. A code block clips mid-line** (`fieldnotes-1024-14`).
  - receipts.rs shows half of line 15.
  - **Fix**: size the block to whole lines.
- **m14. Quick-open does not show why something matched** (`-18`).
  - "rece" matches Engine architecture through its status text, and no match is highlighted.
  - **Fix**: highlight the matched text, including in the caption.
- **m15. Ship-scope crew status shows membership, not activity.**
  - Navigator replying at Ship level still reads "In Engine architecture" (`-08`, `-09`).
  - **Fix**: while a crew member is working in the current place, show that ("Replying") ahead of membership.
- **m16. A user bubble has uneven padding.**
  - When there is no reference, the bottom padding is larger than the top (`fieldnotes-1024-15` "…restore it exactly.", `ship-review-1/j-…`).
  - **Fix**: don't render an empty refs container.

### Not findings

- The wire protocol diagram labels "fleet-client" and "fleetd" (`-14`) are code names in a technical artifact. That is technical depth, which the terminology allows.
- The Ship is named "Marlotte", the same as the product, so "Search Marlotte" and "From Marlotte" read ambiguously. That comes from the study's data, not its design. M4 removes most of the affected copy.

## Renders examined

- **Midnight 1440**: all 22, 01 to 22.
- **Midnight 1024**: 01, 10, 11, 17.
- **Fieldnotes 1440**: 11.
- **Fieldnotes 1024**: 06, 14, 15, 22.
- **Benchmark**: `screenshots/after/fieldnotes-narrow1024-overview.png`.
- **Own renders, Midnight 1180**: `ship-review-1/b-mention-sent.png`, `c-return-hover.png`, `d-return-focus.png`, `g-at-look.png`, `h-mention-sent.png`, `j-mention-lookout-sent.png`.
- **Own render, Midnight 1024x768**: `ship-review-1/k-voyage-1024x768.png`.

Not viewed: the 1180 captures from the supplied set, the other Fieldnotes captures, and the rest of the benchmark set. My spot checks found no clipping or overlap that the 1440 set didn't already show, apart from M3, m13 and the mention menu in M1.

## Validation coverage

| Area | Status |
|---|---|
| Both themes | Checked on the steps listed above |
| Widths 1440, 1180, 1024 | Checked (1180 only through my own renders) |
| Keyboard | Partly: Tab order at Voyage scope, Enter on the return row, typing in the composer and the mention menu |
| Focus visibility | Checked on the return row only |
| Reduced motion | Captured with Reduce motion on; motion off not compared |
| Screen reader | Unverified |
| Text scaling | Not checked |
| Contrast | Not measured |
| Discuss on an artifact | Not run |
| Workspace select, resize, expand | Not run |

## Verdict

Approve with fixes. Blocking: none. Major: M1–M8.
