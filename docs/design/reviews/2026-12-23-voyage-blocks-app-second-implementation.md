# UX review: the Voyage overview he can arrange, second look, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | desktop/voyage-blocks |
| Build | dd87647d, on a clean copy, staged |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the branch, the builder's pictures and the first review |

## Summary

Ready. Seven of the eight earlier findings are resolved. The eighth, pull requests, waits for their view. A Voyage was arranged from scratch by pointer and by keyboard, and every step came back with undo. Pointing at a block now shows two short bars, below and beside it, so it is clear that it can be resized. The menu says it in words.

## Verdict

Approved with nonblocking refinements

## Findings

### UXR-20261223-voyage-blocks-app-second-1: Resizing: a press just above the bottom edge selects words

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Resizing |
| Issue | The short bar shows wherever the pointer is on the block, but only an 8 pixel strip under the block takes hold of it. A press one pixel higher drags a blue selection over the plan, and the size stays. |
| Evidence | Plan, 1440, dragged from one pixel above its foot, then from the bar |
| Authority | UX review rubric, interaction |
| User impact | He reaches for the bar, misses by a hair, and thinks it doesn't work. |
| Correction | Let the strip reach a few pixels into the block around the bar. |
| Acceptance criteria | A press within 6 pixels of the bar, above or below, resizes. |
| Design system gap | No |

### UXR-20261223-voyage-blocks-app-second-2: Resizing: a column that can't get wider doesn't say why

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Resizing |
| Issue | With the conversation beside it, the plan stops at 7 of 12. The bar turns green and nothing moves. The limit is the conversation's least width. |
| Evidence | Plan and conversation, 1440, dragged 130 and 400 pixels right |
| Authority | UX review rubric, feedback |
| User impact | It looks stuck. |
| Correction | Show "First mate conversation can't be narrower" where the other messages show. |
| Acceptance criteria | A drag past a limit names the limit. |
| Design system gap | No |

## Art direction within DC09

No artwork changed.

## Craftsmanship checks

Pictures were taken from the staged page in a hidden browser at 1440 by 800 to 1000 and 390 by 844, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | not tested | Not kept | 1440, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A04 | not tested | Not kept | 1440, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A10 | pass | Not kept | 1440, 390 | Both | Voyage overview | After each press the keyboard stays on the block, or on one that is left. |  |
| DC-A02 | not tested | Not kept | 1440, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A03 | not tested | Not kept | 1440, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A05 | pass | Not kept | 1440, 390 | Both | Voyage overview | Resizing and moving at 390 stay inside the window. |  |
| DC-A06 | not tested | Not kept | 1440, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A07 | not tested | Not kept | 1440, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A08 | not tested | Not kept | 1440, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A09 | not tested | Not kept | 1440, 390 | Both | Voyage overview | Not looked at on its own. |  |
| DC-A11 | this review | Not kept | 1440, 390 | Both | Voyage overview |  |  |

Corrected 2026-12-24. DC-A01 held a remark about alignment, but it checks for decorative capitals and code type. DC-A04 held a remark about what fits at 390, which is DC-A05. DC-A04 checks questions and long answers. DC-A11 said not tested, though this review is that check. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: menus, buttons, the message at the foot, and the conversation's own message box.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Earlier findings: 1, the box names the Voyage it is in; 2, bars and Narrower and Wider; 3, the conversation fills its column and its "…" button sits at the edge, seen without messages only; 4, Pages is a block of its own, and a Crew he adds says "Nothing from the crew yet."; 6, a default's plan takes only the room it needs, also after his first change; 7, it says that keeping his replaces the other, and Use theirs can be undone; 8, focus goes to the block that came back, and Needs you says that it stays. 5 stays open.
- Half-typed words carried to another Voyage: this reads right. The box shows the new Voyage's name directly above his words, with a way to take it off.
- An empty Crew that takes no room: this reads right. One he adds himself still says that it is empty.
- "Pages can't be shown here yet." appeared only because the staged page has no Engine to say which Pages belong to a Voyage.
- Product terminology: no Job or Fleet.
- Editorial pass: the input shows none.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Pictures | |
| Widths | 1440 and 390 | Pictures | |
| Interaction states | Add, move, resize both ways and to the limits, remove, undo, redo, arranged elsewhere, part of a Page | Pressed in a hidden browser on the staged page, with a stand-in for the Engine | The real app |
| One-frame jump on redraw | No | | Not measured by the reviewer. The builder's check covers it |
| Undo when the page would hold too much | No | | Not tried by the reviewer |
| Assembled composition and long content | Default and arranged | Pictures | A long plan |
| Visible copy | On those surfaces | Read | |
| Contrast | No | | Not measured |
| Keyboard and focus | Add, menu, move, size, remove, undo | Pressed | |
| Browsers | Chromium | | |
| Names and roles | What is announced on each step was read as text | | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | No | | Not tried |
| Builder's check | `blocks-press.cjs`, run by the reviewer | 300 passed, none failed | |

The staged page used invented data and a stand-in for the Engine, so saving across a restart was not seen.

## Engineering handoff

1. Widen the strip that takes hold (1).
2. Name the limit (2).

## Independence

A subagent of the coordinating session, with its own context. It pressed the staged page itself. This is a second look, by the reviewer of the first.

## Resolution

