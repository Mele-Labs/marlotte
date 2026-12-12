> Imported from `evidence/ship/review/dispositions.md` in *Marlotte Canonical UX Integration v1.0* (archive sha256 `c45e7d480a8882ed5eec45c002dee8030ab1a796ff388ad90c846c0374fd45a1`).
>
> - Source sha256: `30cd42bba5bf00ef5abd7b35b55be78a68925f791642dbdc1af27749789929e9`
> - Import: verbatim
> - Removed: nothing
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md))

# Review findings and dispositions

Round 1 report: [round-1-report.md](round-1-report.md). Its screen paths now resolve under `screens-round-1/`. `screens/` holds the current set.

## Round 1

| ID | Finding | Disposition | Change |
|---|---|---|---|
| M1 | Typed mention swallowed letters and Enter mentioned the wrong person; menu over the top bar | Fixed | Typing after @ keeps focus in the draft and filters the menu by name prefix. Enter or Tab picks the highlighted match only while one matches; with no match the menu closes and Enter sends. Arrow keys move the highlight. Popups open on the other side when the preferred side has no room. |
| M2 | Keyboard return left focus on the body | Fixed | Returning focuses the restored place's rail row. Checked: `activeElement` is the "Conversations" button. |
| M3 | Return caption truncated | Fixed | The caption wraps. No ellipsis. |
| M4 | "Linked, not copied" said four times | Fixed | Removed the sheet note, the New Voyage form note, First mate's linking sentence, "It stays here in…" in the system line and the generic reply. Material is grouped under "From Marlotte" and "Made in this Voyage", and each row's caption names its kind. |
| M5 | "Start a Voyage" repeated | Fixed in part | Removed the inline button in Navigator's message. The header action does the work. Both submit buttons read "Start". "New Voyage" stays for creating one from nothing (Home, rail +, quick open), beside "New page" and "New conversation". "Start a Voyage" is reserved for starting one from a conversation. |
| M6 | Crew counts disagreed with Voyages | Fixed | Counts every Voyage the member is crew on. |
| M7 | "read only here" contradicted the root | Fixed | Removed. A file shows "Read only" only when its root is read only. |
| M8 | Terminal × did not state its consequence | Fixed | For a terminal block, the label and tooltip read "Remove from Workspace. The terminal keeps running." The confirmation reads "Removed Terminal from this Workspace. It keeps running." |
| m1 | Two rows looked selected after return | Fixed | After a scope change, rail hover is suppressed until the pointer moves. |
| m2 | Reference chip type differed by context | Fixed | The thread uses the composer's chip: proportional, with the kind's icon. |
| m3 | Conversation titles included mentions | Fixed | Mentions are stripped when a title is derived. |
| m4 | Recent row repeated itself | Fixed | Title is the Voyage name, caption "Voyage conversation". |
| m5 | Overview duplicated the rail's actions | Fixed | Removed "Open conversation" and "Open workspace". |
| m6 | Same hero illustration on every Voyage | Recorded for closeout | Not a study defect. |
| m7 | Line range lost when a Voyage starts | Fixed | References keep the range they were cited with ("navigation.rs, lines 25–35"). |
| m8 | Picker heading did not match the control | Fixed | Heading removed. The picker's accessible name is "To". |
| m9 | Empty Ship gave instructions | Fixed | "Nothing in Field research yet." and the buttons. |
| m10 | Conversations list: empty band, awkward caption | Fixed | No rule doubles under the header. Caption reads "Navigator · Voyage started". |
| m11 | Page actions floated mid-window | Not changed | They sit at the right edge of the 720 px text column, as the file and artifact views do. The column is left-aligned in a wide window, which is the benchmark's layout. |
| m12 | Files list narrower than neighbours | Not changed | Files, Pages, Conversations and Artifacts share the 880 px list column. Home and the file view are wider surfaces on purpose. |
| m13 | Code block clipped mid-line | Not changed | The block body is a scroll container (`.block .bb`, overflow auto) holding 40 lines. The partial last line is the cue that more lines follow, since macOS overlay scrollbars stay hidden until you scroll. Sizing to whole lines would remove that cue. Still visible in `fieldnotes-1024-14`. |
| m14 | Quick open did not show why something matched | Deferred | Match highlighting is a quick-open component decision for closeout, not a Ship navigation question. |
| m15 | Ship-scope crew status showed membership, not activity | Fixed | While a crew member is replying, the rail reads "Replying". |
| m16 | User bubble had uneven padding | Fixed | The first and last paragraphs in a bubble have no outer margin. |

The round-1 report's screen paths resolve under `screens-round-1/`, and the round-2 report's under `screens-round-2/`.

## Round 2

Report: [round-2-report.md](round-2-report.md). The reviewer accepted the reasons for M5, m11, m12 and m13.

| ID | Finding | Disposition | Change |
|---|---|---|---|
| R2-M1 | Mention menu detached from the composer and over the rail | Fixed | The menu opens against the composer's edge, left-aligned with it: above the composer in a conversation, below it on Home where there is no room above. While you type, it shrinks toward the composer, so it never floats. The highlighted match now uses the selection fill; before, it matched the menu's own background and could not be seen. Checked at 1024 and 1440: the menu's left edge is right of the rail, with a 4 px gap to the composer in a conversation and 8 px on Home. Renders: `screens/check-mention-*.png`. |
| R2-M2 | Keyboard focus dropped to the body after rail navigation, Ship switch and block removal | Fixed | When a rail row or a Ship menu item re-renders the control that was pressed, focus goes to the current rail row. Removing a Workspace block focuses the next block, or Add when none is left. Checked: Enter on Pages, a Voyage and Workspace leaves focus on that row; switching Ship leaves it on Home; removing a block leaves it on the next block. |
| n1 | Hover under a still pointer after a Ship switch | Fixed | A Ship switch suppresses rail hover until the pointer moves, as a scope change already did. |

## Round 3

Report: [round-3-report.md](round-3-report.md). R2-M1, R2-M2 and n1 were confirmed fixed. Round-3 screens are in `screens-round-3/`.

| ID | Finding | Disposition | Change |
|---|---|---|---|
| R3-M1 | Opening content and closing some popups dropped focus to the body | Fixed, with one rule | One rule now replaces per-path fixes (`settleFocus` in `ship.js`). When an action removes the focused control: if it was in a popup and the control that opened the popup still exists, focus returns to that control; otherwise focus goes to the current view's heading. Escape from a menu no longer jumps to the composer. Places that set focus on purpose keep it: the rail row, a new draft, the next block, and a new block after an Add pick. A heading focused this way has no focus ring; it is a landmark, not a control. Checked by keyboard: Recent, Conversations, Files and Material rows land on the opened item's heading. ⌘K: Escape returns to Search, and a pick lands on the result's heading. Escape returns to the Ship button from the Ship menu, to the To button from the picker, and to Add from Workspace Add. An Add pick focuses the new block. Start in the sheet lands on the new Voyage's heading. |
| R3-m1 | In Fieldnotes, hover outranked the selection | Fixed | In Fieldnotes, hover on rail places and crew rows is a 5% ink wash instead of the shared white. The selected row keeps its green tint, medium weight and coloured icon. Hover suppression still wins under a still pointer. Render: `screens/check-fieldnotes-hover.png` (Pages hovered, Conversations selected). The shared `styles.css` is unchanged; the override is in `ship.css`. |

## Round 4

Report: [round-4-report.md](round-4-report.md). R3-M1 and R3-m1 were confirmed fixed, and the focus rule was judged sound. Round-4 screens are in `screens-round-4/`.

| ID | Finding | Disposition | Change |
|---|---|---|---|
| R4-M1 | Opening a page focused its editable title, so a stray key renamed the page | Fixed | When a view opens with a caption above its actions (page, file, artifact or terminal), focus now lands on that caption, for example "Page · Edited by you". Otherwise it lands on the view's heading. The focus rule never lands on an editable title. New page still focuses the title, on purpose, and the title now shows the 2 px focus ring whenever it has focus. Checked: after opening "Navigation notes", pressing x and Space leaves the title unchanged. Render: `screens/check-new-page-title.png`. |
| R4-m1 | Conversation and Workspace titles were level-2 headings | Fixed | Both are now level 1. Their size and weight are unchanged. |
| R4-m2 | Discuss and the Workspace toggle came before the focused heading in Tab order | Fixed by R4-M1 | Focus now lands on the caption, which comes before those buttons. The next Tab reaches Discuss. |

## Round 5

Report: [round-5-report.md](round-5-report.md). The verdict was approve, with no Blocking or Major findings. R4-M1, R4-m1 and R4-m2 were confirmed fixed, and nothing regressed. Round-5 screens are in `screens-round-5/`.

| ID | Finding | Disposition | Change |
|---|---|---|---|
| R5-m1 | Clicking into an existing page title drew the focus ring, while the body only shows a caret | Fixed | A title reached with the pointer shows a caret only. The ring shows when the title is reached by keyboard, and for New page. Checked: a click into the title shows no outline, and Tab to it shows the solid ring. |
| R5-m2 | The caption that takes focus never names the item | Fixed in the study | The caption is a group whose accessible name is the item's name: the page title (updated as you type it), the file name, the artifact title, or "Terminal in {root}". Checked: opening "Navigation notes" focuses the group "Navigation notes". The announcement is unverified, because no screen reader was run. The gpui build should carry the same name in its accessibility label. |
| n1 | A new page's caption said "Edited by you just now" before anything was typed | Fixed | A new page reads "Page · Created just now", and "Saved" after the first edit. |

## Round 6

Report: [round-6-report.md](round-6-report.md). The verdict was approve, with no Blocking or Major findings. R5-m1, R5-m2 and n1 were confirmed fixed, and nothing regressed.

| ID | Finding | Disposition | Change |
|---|---|---|---|
| R6-m1 | Every page's heading was named "Page title", not by the page | Fixed after approval; not re-reviewed | The title's `aria-label` is replaced by `aria-placeholder="Untitled page"`, so the heading is named by its text. Checked in the accessibility tree: `heading "Navigation notes" [level=1]`, with the landing `group "Navigation notes"` (`scripts/round-7-accessibility-tree.js`). The round-6 checks still pass (`scripts/round-7-checks.js`), with no page errors. In gpui, the title's accessibility label should be the page's name. |

## Status

Six review rounds. The final verdict is approve, with no open Blocking, Major or Minor findings in the study. Carried forward: m14 (deferred), m6 (for the closeout), and the limitations in [SHIP-STUDY.md](../SHIP-STUDY.md).
