# UX review: customizing Home on the page, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | The Customize build |
| Build | `desktop/customize`, `8aa1a9e4` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message, and `docs/design/customize/README.md` on `design/notes-customize` |

## Summary

This is the design he chose, and arranging feels solid: things go where the line says, come back where they were, and one key takes a mistake back. What lets it down is the result. The most natural arrangement makes a worse Home, a shortened block traps the page, and nothing tells him he can arrange it. All three are small to fix.

## Verdict

Changes required

Three Major findings. The rest can follow.

## The author's questions

1. **Are handles that appear only on pointing found without being told?** By someone moving about Home, yes: any part of a block shows them, beside the heading, and they don't leave on the way there. By someone who sets out to customize, no. Keep them as they are and let the Add a block menu and Search say so (finding 3).
2. **Where should the sidebar's handle go?** On the left of the heading, in the gutter, as on Home. The headings start 22 points in, so a 20 point handle fits, and “+” keeps its place at 231 to 255. One rule then holds everywhere: the dots are before the name, and what the section offers is after it. The design has the handle where “+” is, which would put an action he uses daily next to one he rarely wants, or move it. Try the outer few points in the Mac app, where the window's own resize edge is. On touch and in narrow windows, put it on the right just before “+”, 44 points wide, without moving “+”.

## Findings

### UXR-20261224-customize-home-1: Putting Pages beside Missions makes Home longer and half empty

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Moving, two blocks in a row |
| Issue | A block dropped beside another always splits the row in half. Missions goes from three boats across to one, each half as big again, and grows from 722 to 1,538 points. Home grows from 1,607 to 2,169, and the right half is empty below four Pages. |
| Evidence | `b.cjs`, heights before and after; `beside-900`. At 1440 by 900, with five Voyages and nine Pages. |
| Authority | `ux-review.md`, I, visual composition; the owner, “customize sucks so far” |
| User impact | The first thing he is likely to try, two blocks side by side, makes his Home worse. He then has to find the edge and repair it. |
| Correction | Give the dropped block the width its kind needs and leave the rest to the one that was there: Pages 4 of 12, Missions 8. Let Missions keep boats at their usual size and fit as many across as there is room for, never larger than on the full page. |
| Acceptance criteria | Dropping Pages beside Missions at 1440 and 1100 leaves at least two boats across, no boat larger than before, and Home no longer than it was. |
| Design system gap | No |

### UXR-20261224-customize-home-2: A block made shorter stops the page from scrolling

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Sizing, every block with a height |
| Issue | Once Missions has a height, the wheel over it scrolls Missions, and at its end nothing moves. The page stays where it is until the pointer leaves the block, which is the width of the page. |
| Evidence | `c.cjs`, wheel: Missions at Standard height scrolled to its end, then 300 more; the page’s scroll stayed at 0. `overscroll-behavior: contain` in `board.css`, line 33. The Voyage’s blocks share it. |
| Authority | `ux-review.md`, I, interaction quality |
| User impact | Reading down Home he gets stuck in the block he made small, on every visit. |
| Correction | Let the page take over at the block’s end, by removing `contain` for lists. The conversation may keep it. Whole rows with “3 more”, as the design has it, removes the inner scroll altogether when that step comes. |
| Acceptance criteria | With the pointer over a shortened Missions, one long scroll reaches the end of Home. |
| Design system gap | No |

### UXR-20261224-customize-home-3: Nothing on Home says it can be arranged

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Handles, Add a block, Search |
| Issue | The one control always in sight, Add a block, opens a menu with “Part of a Page” and a grey “Put Home back”. It says nothing of moving, sizing or hiding. The word he uses, Customize, is gone from the app: only typing it in Search finds Add a block, which opens that same menu. |
| Evidence | `add-menu`; the `customize` command in `module-actions.ts`, read in the source. Handles do appear for the pointer anywhere on a block, level with the heading, and stay as it moves to them. |
| Authority | The design’s own stated weakness, “Handles are found only by pointing”; the README’s open question 3 |
| User impact | He may meet the dots by moving about, but someone who sets out to customize Home is led to a menu that can’t do it. |
| Correction | At the foot of that menu, one line: “Point at a block to move, size or hide it.” In a narrow window: “Use the dots on a block to move, size or hide it.” In Search, call the command Customize Home, and have it open the menu. No tour and no hint on the page. |
| Acceptance criteria | Pressing Add a block, or searching for Customize, says how to arrange Home, at 1440 and 390. |
| Design system gap | No |

### UXR-20261224-customize-home-4: A new size doesn’t offer Undo

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Sizing |
| Issue | A move, a hide and an add each say what was done, with Undo. A dragged edge says nothing, though an edge is the easiest thing to catch by accident. ⌘Z does take it back. |
| Evidence | `e.cjs`: after dragging Missions 200 points narrower there is no message. |
| Authority | `DECISIONS.md`, the message that says what was just done and takes it back |
| User impact | He sees Home change and isn’t told how to put it back. |
| Correction | Show “Sized “Missions””, with Undo, when an edge is let go or a size is chosen from the menu. Not for each key press. |
| Acceptance criteria | Letting go of an edge offers Undo. |
| Design system gap | No |

### UXR-20261224-customize-home-5: Needs you can be made too short to show what waits

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Sizing, Needs you |
| Issue | It can’t be hidden, but it can be cut to 120 points, which shows one row. Two waited, and the second was cut at 148. More arriving later stay below the cut. The count beside its name still tells the truth. |
| Evidence | `d.cjs`: 148 of 191 points showing. |
| Authority | `DECISIONS.md`, what waits on the owner stays visible |
| User impact | Something that needs him can be out of sight on Home. |
| Correction | Give Needs you and From the crew a width but no fixed height. Leave out their lower edge and the heights in Size. |
| Acceptance criteria | Everything that waits is on Home without scrolling inside a block. |
| Design system gap | No |

### UXR-20261224-customize-home-6: The words don’t match what he sees

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Menus and messages |
| Issue | The block headed “Missions” is “Missions and Voyages” in every menu and message. Adding from a Page says “Added “Part of a Page””, under a block headed “Release checks”. Needs you “stays while something needs you” in the menu, and “always stays on the page” when he presses Delete. |
| Evidence | `menu-right`, `page-added`; `b.cjs`, Delete on Needs you |
| Authority | `product-terminology.md`; `editorial-restraint-amendment.md` |
| User impact | Small doubts about whether the right thing was changed. |
| Correction | Use the heading he sees, in menus and messages. For a Page, its title. Use the menu’s sentence for Delete too. |
| Acceptance criteria | Each block has one name on the page, in its menu and in the message. |
| Design system gap | No |

### UXR-20261224-customize-home-7: Three marks light up while he only reads

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Edges |
| Issue | With the pointer anywhere on a block, its handle, lower edge and side edge all show, and each follows as he moves down Home. |
| Evidence | `c.cjs`, marks shown; `page-added` |
| Authority | The design he chose shows both, so this is a refinement |
| User impact | Home looks a little busy under a moving pointer. |
| Correction | Show the handle anywhere on the block, and an edge only within about 40 points of it, or while the handle is pointed at. |
| Acceptance criteria | Pointing at the middle of Missions shows the handle alone. |
| Design system gap | No |

## Art direction within DC09

No artwork changes. The boats in Missions grow with the block when it is halved, which is finding 1.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD05, AD07, AD08 | Not tested, art unchanged | None | None |
| AD06 Visual hierarchy | Fail, `beside-900` | At half width each boat is larger than the words it introduces, and Missions fills the page | Finding 1 |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The arranged page was judged as a whole | `beside-900`, `standard`, `narrow-drag` | 1440, 390 | Both | Home's blocks | 1 and 2 | As there |

## Shared component assessment

- Reused: the Voyage's board, the app's menus and dialogs.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen. Findings 2 and 4 sit in the shared board, so they hold for a Voyage too.

## Words and composition

- Product terminology: right, apart from finding 6.
- Editorial quality: quiet. Finding 3 asks for one more line, in a menu.
- Visual composition: at rest Home looks as it did. Finding 1 once it is arranged.
- Interaction quality: findings 2, 4 and 5.
- Editorial pass: the input doesn't show one.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: arranging happens on the page, with no mode (`docs/DECISIONS.md`, Customize happens on the page).
- Proposed refinements (not approved until the owner says so): finding 7.
- New decisions needing the owner's approval: none.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| The parts asked about | An added block lands between what he was looking at, or at the end when the end is in sight, in view and with the keyboard on it. A hidden block returns to its place, beside another too, and to a sensible one after the rest has moved. Needs you can't be hidden. Dragging to the top and bottom edges scrolls. Let go over the message box, it goes last; over the sidebar, nothing changes. Escape cancels | My presses in `a` to `e.cjs`, on my own build | |
| Undo | ⌘Z after the message is gone, and redo. In the message box it leaves Home alone, as it should. After a restart it does nothing, and Add a block brings hidden ones back | My presses | |
| Themes | Midnight and Fieldnotes | My pictures and the author's | |
| Widths | 1440, 1100 and 390 | Hidden Chromium | |
| Keyboard and focus | Pick up, move, drop, Escape, sizes, Delete, Tab order, spoken places | My presses | |
| Names and roles | Handles, menus | Read from the page | |
| Reduce Motion | No slide when it is on, two when it is off | Counted | |
| Contrast | No | | The author's check doesn't cover it |
| Author's check | `home-press.cjs`: all passed, both themes, run by me | | `blocks-press.cjs` for the Voyage wasn't run |
| Search | The command's words, in the source | | Search didn't open in the test stage |
| Touch | No | | A mouse at 390 only. The 44 point dots don't scroll the page, so a thumb that starts there drags |
| Screen reader | No | | Unverified. The owner hasn't checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |

Lists cut with a fade in place of whole rows and “3 more” is the design's next step, so it isn't a finding here. `aaec8351`, made since on the same branch, wasn't reviewed.

## Engineering handoff

1. Fix 1, 2 and 3, and press them at 1440, 1100 and 390.
2. Take 4, 5 and 6 with them. They are a few lines each.
3. Build the sidebar's handle on the left of its heading.

## Independence

A subagent with its own build from the commit. It saw the code, the design's README and the dispatch message, not the author's reasoning.

## Resolution

Filled in by the owning Job.
