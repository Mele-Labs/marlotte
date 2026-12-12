> Imported from `evidence/ship/review/round-2-report.md` in *Marlotte Canonical UX Integration v1.0* (archive sha256 `c45e7d480a8882ed5eec45c002dee8030ab1a796ff388ad90c846c0374fd45a1`).
>
> - Source sha256: `1501519fc4ff453a5859eac0f05361bfbafd19dd5f47f01eab2b46a6238c7235`
> - Import: curated: named lines redacted
> - Removed: the reviewer's local scratch paths on line 10, each replaced by `<reviewer scratch path>`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md))

# Ship study UX review, round 2

Reviewer: independent UX reviewer (subagent). Date: 2026-12-12.
Input: `rounds/round-2-brief.md`, `rounds/dispositions.md`, `screens/` (132 captures), `screens-round-1/`, and the running study at `http://127.0.0.1:8794/`.

**Verdict: approve with fixes.** Blocking: none. Major: two (R2-M1, R2-M2).

## How I reviewed

Every render was headless, using the Playwright headless shell. No window was opened or brought to the front. My renders are under `<reviewer scratch path>` and my scripts under `<reviewer scratch path>`. I read the study source (`ship.js`) only to confirm causes and changed nothing.

| Script | What it checks | Result |
|---|---|---|
| `node r2check.js` (supplied) | Crew counts; typed `@Nav` filters, Enter picks; `@zz` closes and Enter sends; mention stripped from the derived title; notified line; return caption not clipped; focus after return | All pass, no page errors |
| `node rv2a.js` | Keyboard only: Tab order on Home; `@L` with Tab pick; `@` with ArrowDown and Escape; send; `@B` in a conversation; entering a Voyage and returning by keyboard | Behaviour passes; menu placement and focus on entering fail (R2-M1, R2-M2) |
| `node rv2b.js` | Mention menu rectangle against the composer and rail at 1440, 1180 and 1024, on Home, in a conversation typed, and from the @ button | Menu is detached from the composer and overlaps the rail at every width (R2-M1) |
| `node rv2c.js` | Focus after Enter on rail places, Voyage rows and a Voyage's Workspace row | Focus goes to the document body every time (R2-M2) |
| `node rv2d.js` | Terminal block remove label, tooltip, confirmation, and focus after removal | Label and confirmation as stated; focus goes to the body (R2-M2) |
| `node rv2e.js`, `node rv2f.js` | Switching Ship by keyboard and by pointer; rail highlights afterwards | Keyboard: focus to the body. Pointer: hover shown on the row under the stationary pointer (n1) |
| `node rv2g.js` | File view access text; Conversations list captions | No "read only" on a writable root; captions as stated |

I viewed these captures: `midnight-1024-01`, `-09`, `-10`, `-11`, `-15`; `fieldnotes-1024-14`, `-17`, `-20`; `fieldnotes-1440-13`. I also viewed my own `a-home-mention-L.png`, `c-conv-mention-B.png` and `g-conv-mention-1024.png`. I read every visible string on those screens.

## 1. Findings marked Fixed

| ID | Status | Evidence |
|---|---|---|
| M1 typed mention | **Behaviour verified. Placement failed** | Keyboard only, I typed `@L` and `@Nav`: the menu filters by prefix, keeps the letters, and Tab or Enter inserts the match with focus kept in the draft. `@zz` closes the menu and Enter sends. ArrowDown moves the highlight and Escape keeps the draft. The menu no longer covers the top bar. Its horizontal placement and its gap after filtering are a new defect; see R2-M1. |
| M2 keyboard return | Verified | After Enter on the return row, focus is on the restored rail row, "Conversations" (`rv2a.js`, `r2check.js`). |
| M3 return caption | Verified | At 1024 it wraps to two lines and is complete in both themes (`midnight-1024-11`, `fieldnotes-1024-14`, `-15`). |
| M4 "Linked, not copied" | Verified | The sheet carries no note (`midnight-1024-10`). Material is grouped under "From Marlotte" and "Made in this Voyage", and each row names its kind: stacked at 1024 (`midnight-1024-11`), in a side column at 1440 (`fieldnotes-1440-13`). The generic reply no longer adds a "keep this here" sentence. |
| M6 crew counts | Verified | Counts match the Voyages before (First mate 3, Navigator 1) and after a Voyage is started (4 and 2) (`midnight-1024-01`, `fieldnotes-1024-17`). |
| M7 access | Verified | `navigation.rs` on a writable root shows no "read only" (`rv2g.js`). |
| M8 terminal × | Verified | The accessible name is "Remove Terminal from Workspace. The terminal keeps running." The tooltip reads "Remove from Workspace. The terminal keeps running." The confirmation reads "Removed Terminal from this Workspace. It keeps running." (`rv2d.js`). Other blocks keep the short label, which is right. |
| m1 hover after return | Verified for return | Return no longer double-highlights. The Ship switch still does; see n1. |
| m2 chip | Verified | A proportional chip with the file icon, in the bubble and the reply (`midnight-1024-09`). |
| m3 mention in title | Verified | "Check the checklist and @zz": the matched mention is stripped and the unmatched text is kept (`r2check.js`). |
| m4 Recent row | Verified | "Engine architecture / Voyage conversation" (`midnight-1024-01`). |
| m5 overview buttons | Verified | Gone from the overview (`midnight-1024-11`, `fieldnotes-1440-13`). |
| m7 line range | Verified | "navigation.rs, lines 25–35" in the sheet and in Material. |
| m8 picker heading | Verified in source | `recipPicker` sets `aria-label="To"` and has no heading. I did not render the open picker this round. |
| m9 empty Ship | Verified | "Nothing in Field research yet." with New page and New Voyage, and no instructions (`fieldnotes-1024-20`). |
| m10 caption | Verified in source | Conversations rows append " · Voyage started" after the last speaker (`ship.js` l.518). |
| m15 "Replying" | Verified in source only | `ship.js` l.117. I did not capture a reply in progress. |
| m16 bubble padding | Verified | Single- and two-paragraph bubbles have even padding (`midnight-1024-09`). |

## 2. Items not fully changed

- **M5, partly fixed: accept.** The inline button is gone and both submits read "Start". Home and the empty Ship offer "New Voyage", which creates one from nothing. A conversation offers "Start a Voyage", which opens the sheet titled "Start a Voyage from this conversation". That split matches New page and New conversation, and the two labels never appear on the same screen. In `midnight-1024-10` the header button stays visible, in its pressed state, while the sheet is open. That is the trigger showing its state, not a repeated primary action.
- **m11, actions at the text column's edge: accept.** The 720px text column is left-aligned as in the benchmark, and the file and artifact views follow the same rule. Moving the actions to the window edge would split them from the content they act on.
- **m12, list column width: accept.** One 880px list column for Files, Pages, Conversations and Artifacts is a coherent rule. Home and the file view are wider for a reason. I judged this on the rule and on the round-1 captures, with no new render.
- **m13, partial last line in a code block: accept.** `.block .bb` scrolls, and with macOS overlay scrollbars hidden the cut line is the only sign that more lines follow (`fieldnotes-1024-14`, line 15). A bottom fade would read less like a clipping bug. That is optional and does not block.

## 3. Regressions and new findings

### R2-M1. The mention menu is detached from the composer and covers the rail. Major (DC-A10, composition)

- **Seen at runtime** (`rv2b.js`, CSS px, rail right edge at 240):

  | Width | Context | Menu (left, top to bottom) | Composer (left, top to bottom) |
  |---|---|---|---|
  | 1180 | Home, `@L` | 119, 263–329 | 272, 172–264 |
  | 1180 | Conversation, `@B` | 177, 513–579 | 330, 716–800 |
  | 1024 | Conversation, `@B` | 119, 461–527 | 272, 664–748 |

  In `g-conv-mention-1024.png` a one-item "Mention / Bosun" menu floats about 137px above the composer. It sits over the rail's Crew header and the First mate row, with its left edge in the rail, far from the typed `@B`. On Home it opens below the composer over the rail's Voyages header (`a-home-mention-L.png`).
- **Cause (read in source):** `place()` right-aligns a popup to its anchor (`left = r.right - w`). The anchor is the @ button at the composer's left edge, so the 220px menu runs leftward into the rail. For a typed mention, `place()` runs before `filterMention()` hides items, so the "above" position is computed for all seven rows and the shrunken menu is left hanging.
- **Fix:** left-align the mention menu to the @ button. The `below-left` branch already does this; add an equivalent for "above", or anchor to the caret. Re-run placement after filtering, or anchor the menu's bottom edge for "above", so it sits 8px above the composer whatever its height. Check the `+` reference menu, which shares `place()` with the same anchor side.

### R2-M2. Keyboard navigation drops focus to the document body. Major (DC-A10)

- **Seen at runtime** (`rv2a.js`, `rv2c.js`, `rv2d.js`, `rv2e.js`): after Enter on the rail rows Conversations and Files, on the Voyage rows Engine architecture and Design system, and on a Voyage's Workspace row, focus goes to the body. The same happens after switching Ship from the Ship menu and after removing a Workspace block. The next Tab starts again from the study chrome.
- **Not a regression.** It was present in round 1, and I tested only the return path then (M2). It is the same defect as M2, so the M2 fix should be applied generally, not only to the return row.
- **Fix:** after any re-render triggered by a rail row or Ship menu item, refocus the selected rail row. After removing a block, focus the next block's handle, or Add when none is left.

### n1. Hover after a Ship switch reads as a second selection. Minor

- **Seen at runtime** (`rv2f.js`) and in `fieldnotes-1024-20`: after a pointer switch to Field research, the stationary pointer leaves Pages highlighted next to the selected Home. m1's hover suppression does not cover the Ship switch.
- In Fieldnotes the hover fill is white and reads stronger than the pale green selected fill, so Pages looks like the current place.
- **Fix:** apply the same suppression after a Ship switch. Keep the hover fill weaker than the selected fill in Fieldnotes.

### Regression checks the brief named

| Area | Result |
|---|---|
| Material grouping | Clean at 1024 and 1440. The group labels are sentence case, the rows are not repeated, and "Material" is not repeated by its groups. No regression. |
| Reference chip | Proportional type with the kind's icon, the same in the bubble and the reply, with no monospace (DC01). No regression. |
| Return caption at 1024 | Wraps to two lines, does not crowd the Voyages header, and holds in both themes. No regression. |
| Mention menu position | Regressed horizontally and after filtering; see R2-M1. |

## 4. Key test

**Orientation: yes, without instructions.**
- The rail always shows where you are: the place, or the Voyage with its sub-places.
- The return row now names where you will land, in full.
- Starting a Voyage leaves a link in the source conversation.
- The counts agree everywhere I looked.

**Starting a conversation: yes, without instructions.**
- Home leads with "Message First mate" and a "To" picker.
- Sending opens a titled conversation.
- The only rough edge is R2-M1: the mention menu appears away from where you typed. It still works and is keyboard-correct.

For a keyboard user, orientation is still harder than it should be until R2-M2 is fixed.

## 5. Validation coverage

| Check | Coverage |
|---|---|
| Themes | Midnight and Fieldnotes at 1440, 1180 and 1024, from the captures and my renders. |
| Keyboard and focus | Run headless: the mention flows, the return, the rail, the Ship menu and block removal. |
| Reduced motion | On in the captures. I did not compare motion with it off. |
| Screen reader behaviour | Unverified. I read accessible names in the DOM only. |
| Text scaling and zoom | Not checked. |

## Summary

- **Verdict:** approve with fixes.
- **Blocking:** none.
- **Major:**
  - R2-M1: the mention menu is detached from the composer and covers the rail, because it is right-aligned to the @ button and placed before filtering.
  - R2-M2: keyboard navigation from the rail, the Ship menu and block removal drops focus to the body. Apply the M2 fix generally.
