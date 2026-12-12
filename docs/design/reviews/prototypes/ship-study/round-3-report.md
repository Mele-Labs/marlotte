> Imported from `evidence/ship/review/round-3-report.md` in *Marlotte Canonical UX Integration v1.0* (archive sha256 `c45e7d480a8882ed5eec45c002dee8030ab1a796ff388ad90c846c0374fd45a1`).
>
> - Source sha256: `331e735aa5f5e48cdd19047fccb0cca92640405d9b132eabb88af358230cc1c4`
> - Import: curated: named lines redacted
> - Removed: the reviewer's local scratch paths on line 10, each replaced by `<reviewer scratch path>`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md))

# Ship study UX review, round 3

Reviewer: independent UX reviewer (subagent). Date: 2026-12-12.
Input: `rounds/round-3-brief.md`, the "Round 2" section of `rounds/dispositions.md`, `screens/` (including `check-mention-*`), `screens-round-2/`, and the running study at `http://127.0.0.1:8794/`, reloaded and Reset before each test.

**Verdict: approve with fixes.** Blocking: none. Major: one (R3-M1).

## How I reviewed

Every render was headless, using the Playwright headless shell, and no window was opened or brought to the front. My renders are under `<reviewer scratch path>` and my scripts under `<reviewer scratch path>`. I changed nothing in the study.

| Script | What it checks | Result |
|---|---|---|
| `node r3check.js` (supplied) | Mention geometry at 1024 and 1440; focus after Pages, a Voyage, Workspace, block removal and Ship switch; no hover after a Ship switch | All pass, no page errors |
| `node rv3a.js` | Mention menu by keyboard only, in Midnight and Fieldnotes at 1024 and 1440. On Home: `@`, then `@S` and Enter. In a conversation: `@`, `@B`, Backspace. From the @ button with Escape. Rectangles and the highlight colour | Pass in all four combinations, no page errors |
| `node rv3b.js`, `node rv3c.js` | Focus after every other keyboard path I could reach (listed in section 2) | The rail paths pass. Content rows, quick open, Start and the Workspace Add menu lose focus (R3-M1) |
| `node rv3d.js` | Pointer Ship switch in both themes: rail fills with a still pointer, then after a move | No hover until the pointer moves (n1 fixed). The Fieldnotes hover fill still outranks the selected fill (R3-m1) |

I viewed these renders and captures: `a-home-Midnight-1024.png`, `b-conv-Fieldnotes-1024.png`, `c-after-start.png`, `g-ship-switch-moved-Fieldnotes.png` and `screens/fieldnotes-1180-12-voyage-conversation.png`. I read every visible string on them.

## 1. Round-2 findings

| ID | Status | Evidence |
|---|---|---|
| R2-M1 mention menu | **Verified** | See the measurements and renders below. |
| R2-M2 rail focus | **Verified for the paths it named** | See the rail results below. Other paths still lose focus; see R3-M1. |
| n1 hover after Ship switch | **Verified** | See the pointer test below. The second half of my round-2 note is not addressed; see R3-m1. |

**R2-M1 measurements.** The menu is left-aligned with the composer in every case (CSS px, both themes; widths 1024 and 1440 give the same result):

| Where | Menu top to bottom | Composer top to bottom | Gap |
|---|---|---|---|
| Home, `@` (7 names) | 270–516 | 172–264 | 6 px below |
| Home, `@S` (1 name) | 270–336 | 172–264 | 6 px below |
| Conversation at 1024, `@` | 412–658 | 664–748 | 6 px above |
| Conversation at 1024, `@B` | 592–658 | 664–748 | 6 px above |

- The menu shrinks toward the composer and grows back on Backspace.
- The left edge is at 272 at 1024 and 460 at 1440, so it never reaches the rail (right edge 240).
- The highlight is visible: Midnight `rgb(38,58,70)` on the menu's `rgb(27,41,54)`, Fieldnotes `rgb(223,234,226)` on white.
- Enter inserted "@Surveyor ".
- Escape from the @-button menu returns focus to the draft.
- Renders: `a-home-*`, `b-conv-*`.
- The disposition states a 4 px gap in a conversation and 8 px on Home. I measure 6 px each way at the box edges. That is immaterial.

**R2-M2 rail results.** In Fieldnotes at 1024, Enter on each rail row left focus on that row: Conversations, Pages, Files, Artifacts, Workspace and Home. The same held for the Voyage row "Engine architecture", the Voyage's Engine Room row, and the return row (focus on Home). Switching Ship focuses Home. Removing blocks one at a time moved focus to the next block's handle each time, and to Add after the last.

**n1 pointer test.** After a pointer switch to Field research, only Home is filled while the pointer stays still, in both themes. Hover appears on Pages once the pointer moves, which is correct.

## 2. Keyboard paths not covered in round 2

All at 1024, keyboard only, with focus checked after each step (`rv3b.js`, `rv3c.js`):

| Path | Focus afterwards | Result |
|---|---|---|
| Rail + (New Voyage) | Name field of the New Voyage view | Pass |
| Ship menu open | Current Ship item | Pass |
| Ship menu, Escape | Home composer, not the Ship button | Minor, folded into R3-M1 |
| ⌘K | Search field | Pass |
| ⌘K, Escape | **Body** | Fail |
| ⌘K, pick "navigation.rs" | **Body** | Fail |
| To picker open | Current recipient | Pass |
| To picker, pick | Composer ("Message Navigator") | Pass |
| Recent row on Home | **Body** | Fail |
| Conversations list row | **Body** | Fail |
| Files list row | **Body** | Fail |
| Voyage overview Material row | **Body** | Fail |
| New conversation | Composer | Pass |
| Discuss on a file | Composer | Pass |
| Start a Voyage | Name field | Pass |
| Cancel | Composer | Pass |
| Start | **Body**, on the new Voyage's overview | Fail |
| Add crew | First candidate | Pass |
| Add crew, Escape | Composer | Pass |
| Workspace Add | First item | Pass |
| Workspace Add, Escape | **Body** | Fail |
| Workspace Add, pick | **Body** | Fail |
| Move a block with ArrowDown | Stays on the handle | Pass |

## 3. Findings

### R3-M1. Opening content and closing some popups drops focus to the body. Major (DC-A10)

- **Seen at runtime:** the "Fail" rows above.
- Opening anything from a list (Recent, Conversations, Files, Material) or from ⌘K leaves focus on the body, so the next Tab starts again from the study chrome. So do starting a Voyage, dismissing ⌘K, and dismissing or picking from Workspace Add.
- These are the main ways to reach content, so a keyboard user loses their place on almost every open.
- **Not a regression.** It is the same defect as R2-M2 on paths that round 2 did not test. The round-2 fix was scoped, correctly, to what R2-M2 named.
- **Fix:** make it one rule rather than more special cases.
  - When a view changes because of something other than a rail row, focus the new view's heading (with `tabindex="-1"`). Where a view's purpose is to type, focus its primary input instead, as New conversation and Discuss already do. That covers list rows, ⌘K picks and Start.
  - When a popup closes without changing the view, return focus to the control that opened it. That covers ⌘K Escape (the element focused before ⌘K), Workspace Add Escape (Add) and Ship menu Escape (the Ship button).
  - When a Workspace Add pick inserts a block, focus the new block's handle.

### R3-m1. The Fieldnotes hover fill outranks the selected fill. Minor

- **Seen at runtime** (`rv3d.js`, `g-ship-switch-moved-Fieldnotes.png`): a hovered rail row is white with a raised look, while the selected row is a pale green tint. With the pointer resting on Pages, Pages reads as the current place and Home does not.
- **Not a regression.** I noted it in round 2 under n1, and the round-2 change addressed only the still-pointer half.
- **Fix:** make the Fieldnotes hover fill quieter than the selected fill, for example a faint ink tint rather than white. Midnight is already ordered correctly: hover `rgb(27,41,54)`, selected `rgb(38,58,70)`.

### Regressions

| Area | Result |
|---|---|
| Mention menu | It now covers the start of Recent on Home while open. That is acceptable for a transient menu next to its field. |
| Code changes in this round | I found no regression from the mention placement, rail focus, block-removal focus or hover suppression changes. |
| Page errors | None. |
| Voyage conversation at 1180 (`fieldnotes-1180-12`) | Unchanged. |

## 4. Key test

Orientation and starting a conversation remain intuitive without instructions. The mention menu now appears where you typed. For keyboard users, the rail now keeps their place, but opening content does not yet (R3-M1).

## 5. Validation coverage

| Check | Coverage |
|---|---|
| Themes | Midnight and Fieldnotes at 1024 and 1440 for the mention menu and the Ship switch. Focus paths ran in Fieldnotes, and focus does not depend on the theme. |
| Reduced motion | Not compared this round. |
| Screen reader behaviour | Unverified. I read accessible names and focus targets in the DOM only. |
| Text scaling | Not checked. |

## Summary

- **Verdict:** approve with fixes.
- **Blocking:** none.
- **Major:** R3-M1. Opening content from lists, ⌘K or Start, and dismissing ⌘K or Workspace Add, drops focus to the body. Fix it with one rule: focus the new view's heading or primary input on navigation, and return focus to the trigger when a popup closes.
