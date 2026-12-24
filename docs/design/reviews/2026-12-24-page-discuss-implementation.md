# UX review: selecting and discussing in a Page, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | `desktop/page-discuss` |
| Build | `241f93b4`, staged renderer in headless Chromium with the app's own Pages host over a fake Engine |
| Reviewer | Independent UX reviewer, a subagent of First mate |
| Input | First mate's message: parts 1 and 2, selecting and discussing. Comments follow |

## Summary

Someone who knows Notion will find this by mouse and by keyboard, and nothing appears while he writes. Several blocks work better than one block taken by its handle. What First mate is given is attached where he writes, but it doesn't say how much.

## Verdict

Changes required

## Findings

### UXR-20261224-page-discuss-1: The handle's menu loses the block

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | A Page in the desktop app |
| Issue | Pressing a block's handle tints it and opens its menu. Escape then clears the tint, and the caret is back in the block written in last. A second Escape selects that other block. |
| Evidence | Own walk: handle of block 7, Escape, nothing selected; Escape again, block 1 selected. Same at 1440 and 390. `page-writer.ts:1687` and `blockMenu` |
| Authority | Rule 6 of the coordinator's ten rules; `desktop-composition.md:30` |
| User impact | The handle is how a Notion user picks one block. Here it can't lead to Shift with the arrows, Copy or the bar, and Delete after it would act on another block. |
| Correction | On a press of the handle, `pick` the block before the menu opens, so Escape leaves it selected. |
| Acceptance criteria | Handle, Escape: that block is selected with its bar. Shift and Down takes the next one too. |
| Design system gap | No |

### UXR-20261224-page-discuss-2: The passage doesn't say how much was given

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | A Page in the desktop app |
| Issue | The tag above the message box shows the first three lines. Four blocks, or a whole Page of nine, look like one paragraph cut short. The Page's own tint is gone by then, and at 390 the conversation covers the Page. |
| Evidence | `7-discuss` and `k4-all-given`, both widths |
| Authority | `principles.md`, true state |
| User impact | He can't tell what First mate was given, so he can't trust the answer or know that the wrong blocks went. |
| Correction | Add the count for more than one block: “Page How reminders work · 4 blocks”. |
| Acceptance criteria | Two or more blocks show their number before and after Send. One block, or some words, shows none. |
| Design system gap | No |

### UXR-20261224-page-discuss-3: Discuss from the bar by keyboard loses the way back

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | A Page in the desktop app |
| Issue | With blocks selected, Tab, Return on Discuss, then Escape closes the conversation and the keyboard is nowhere in the Page. After the mouse or the shortcut it returns to the text. |
| Evidence | Own walk: focus on the page body at 1440 and on `main` at 390. `beside.ts` keeps the bar's button as the place to return to, and the bar is hidden by then |
| Authority | Rule 6; `desktop-composition.md:68` |
| User impact | A keyboard user has to find his place again. |
| Correction | In `ask()`, focus the text before `discuss.start`. |
| Acceptance criteria | Tab, Return, Escape: the keyboard is in the text. |
| Design system gap | No |

## Art direction within DC09

No art is affected.

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 No decorative capitals or code type | Pass | `5-several` | 1440, 390 | Both | Bar, menu, tag | None | None |
| DC-A02 Navigation rows | Not tested: the change doesn't touch them | | | | | | |
| DC-A03 Crew | Not tested: the change doesn't touch them | | | | | | |
| DC-A04 Questions and long answers | Not tested: no answer was rendered | | | | | | |
| DC-A05 Long titles and narrow panes | Fail | `k4-all-given` | 1440, 390 | Midnight, Fieldnotes | The attached passage | 2 | Add the count |
| DC-A06 Main content leads, nothing repeated | Pass | `1-writing` | 1440, 390 | Both | Page | No bar while writing | None |
| DC-A07 Workspace blocks | Pass | `10-one` | 1440, 390 | Both | Blocks | None | None |
| DC-A08 Consultation and review | Not tested: not a review surface | | | | | | |
| DC-A09 Counts agree after a change | Not tested: no counts | | | | | | |
| DC-A10 Themes, keyboard, focus and reduced motion | Fail | `k1-tab` | 1440, 390 | Midnight, Fieldnotes | Handle, bar | 1 and 3. Nothing animates with Reduce Motion on or off | See 1 and 3 |
| DC-A11 Independent review of the running surface | Pass | This record | | | | The staged renderer, not the packaged app | |

## Shared component assessment

- Reused: the Page's block menu and style bar, the conversation beside a Page, the attached-Page tag
- Missing shared components: None
- Bespoke where a shared one exists: the Page's own menu. `a111ba1c` on `desktop/one-menu` replaces it; see Engineering handoff

## Words and composition

- Product terminology: "Discuss with First mate" here and "Ask First mate about it" in the shared menu name one act. Settle on one when they merge
- Editorial quality: short and plain
- Visual composition: the bar covers the line above the blocks, as Notion's does. The tint reads as one shape in both themes
- Interaction quality: findings 1 and 3
- Editorial pass: the input shows none
- First mate communication: not applicable, no words of First mate's were rendered

## Design decisions

- Existing approved requirements applied: comments on Pages and discussing them (`DECISIONS.md`)
- Proposed refinements: None beyond the findings
- New decisions needing the owner's approval: None

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight at 1440 and Fieldnotes at 390 in full; the other two pairs for selecting only | Own walk | Discuss in Fieldnotes at 1440 and Midnight at 390 |
| Widths | 1440 and 390 | Own walk | Widths between |
| Interaction states | Writing, hover, handle, drag, right click, selected, attached | Own walk | The Mac's own right-click menu, seen in source only |
| Assembled composition and long content | A Page of nine blocks | Own walk | A Page longer than the window; a long conversation; the sent message and First mate's answer |
| Visible copy | Yes | Renders | |
| Contrast | No | | Not measured |
| Keyboard and focus | Escape, arrows, Shift, Tab, Return, the shortcut, closing | Own walk | |
| Names and roles | The bar and handle | Own walk | |
| Screen reader | No | | Unverified |
| Text scaling | No | | Not honoured yet |
| Reduce Motion | Bar, conversation opening and closing | Own walk, on and off | |

The branch's own checks for selection, whole blocks and discussing: 65 passed.

## Engineering handoff

1. Fix findings 1 to 3.
2. When `a111ba1c` merges: open the handle's and the right-click menu with the shared menu, and drop this file's own. Order: Discuss, Turn into, Duplicate, Move up, Move down, Delete, then Add a note, Below Deck, Report an issue. Keep finding 1's behaviour through its focus return.
3. The bar takes the same panel look: flat, divider edge, large corner. It now has a shadow and the edge meant for inputs.

## Independence

A subagent that saw the commit, the rules and the app, and none of the implementer's reasoning beyond the commit message.

## Resolution

None yet.
