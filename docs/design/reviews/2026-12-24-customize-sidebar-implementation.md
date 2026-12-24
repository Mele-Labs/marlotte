# UX review: customizing the sidebar, and Home again

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | The Customize build |
| Build | `desktop/customize`, `0188ae4a` |
| Reviewer | `ux-reviewer` subagent, which also reviewed Home |
| Input | The dispatch message with the owner's words, and the Home review at `9ee6f38b` |

## Summary

Home can land: all seven findings are answered. The sidebar is good work, calm at rest and arranged the same way as Home. Two small things must change first. A shortened list hides a Voyage that is being worked on, and pinning a Voyage, the first thing he asked for, has no button.

## Verdict

Changes required

Home: approved. The sidebar: two Major, three Minor, one Suggestion, none Blocking.

## Home, the earlier findings

| Finding | Result | How it was checked |
|---|---|---|
| UXR-20261224-customize-home-1, two blocks in a row (Major) | Fixed | My own drag with 8 Voyages and 12 Pages at 1440: two boats across, 294 wide from 299, Home 1,497 from 1,551. At 1100 Home is one column and stays as it was |
| UXR-20261224-customize-home-2, a shortened block traps the page (Major) | Fixed | The author's check: one long scroll over a shortened Missions reaches the end. Lists now end at a whole row with “3 more” |
| UXR-20261224-customize-home-3, nothing says it can be arranged (Major) | Fixed | The line is at the foot of Add a block at 1440, 1100 and 390. Search finds Customize Home for “customize” and “arrange” |
| UXR-20261224-customize-home-4, sizing without Undo (Minor) | Fixed | The author's check: Sized “Missions”, with Undo |
| UXR-20261224-customize-home-5, Needs you cut short (Minor) | Fixed | The author's checks on Home and on a Voyage: no lower edge, and a height kept from before isn't drawn |
| UXR-20261224-customize-home-6, names (Minor) | Fixed | “Missions” and “Page” in menus and messages. Delete on Needs you says what its menu says |
| UXR-20261224-customize-home-7, three marks (Suggestion) | Taken | The middle of a block shows its handle alone |

## What was asked of the sidebar

| Question | Answer |
|---|---|
| Is the handle found without being told? | By mouse, yes: anywhere on a section shows it, left of the heading, as on Home. Search and a right-click say Customize sidebar. At 390 the dots are always there. Pinning isn't found that way (2) |
| Is it calm at rest? | Yes. Nothing shows until he points, and then one handle and one edge |
| Move, how many, hide, bring back | Each by mouse, keyboard and the 390 menu, and each undone by the message or ⌘Z, but see 3 |
| Pin | Right-click, drag and Shift-F10, all undone. Nothing visible for a Voyage, and nothing by touch (2) |
| Does what needs him stay in sight? | Yes. It stays when its list is shortened and when its section is hidden, alone under its heading. A crew member who waits is kept by the same rule in the source |
| Too many ways? | No. Dots, edge, menu and keys are Home's, so he learns them once. Only the hint is too much (4) |
| May “Running” be left out? | Yes, rightly: with seven Voyages, four said Running. The condition, that a Voyage really worked on stays, isn't met (1). When he hides Voyages altogether, it is fair that it goes; Home still shows it |

The open Page past the count stays too, checked with the ninth of twelve at 3. The Voyage that is open also stays when he hides Voyages if it needs him.

## The three changed checks

| Check | Lost anything? |
|---|---|
| `palette-press.cjs` | No. Missions still may not have a “+”, now that it has a handle |
| `places-press.cjs` | A little. It said nothing could be dragged where the Engine has no places. It now looks at the page only, as sidebar rows drag to Pinned. The source still refuses to file a Page there (`page-places.ts`, line 142), but nothing presses it. Add one line: a Page dropped on a Voyage in that case stays where it is |
| `names-press.cjs` | No. On a phone it now holds the add button to the handle beside it instead of the edge |

## Findings

### UXR-20261224-customize-sidebar-1: A shortened list hides a Voyage that is being worked on

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The sidebar, Voyages with fewer rows |
| Issue | What a shortened list always keeps is what needs him, what is open, and a row marked `data-working-now`. Only crew rows ever get that mark. A Voyage row never does, so one with crew at work goes behind “Show 4 more”. |
| Evidence | Pressed: Voyages set to 3, the fifth one hidden. The mark that `desktop/voyage-start` puts on a Voyage’s row while First mate works on it (`data-now`) was added by hand, and the row stayed hidden. `sidebar.ts`, line 122; `development.ts`, line 4118. |
| Authority | The dispatch: a Voyage where crew really work now stays in sight |
| User impact | The one Voyage that is moving is the one he can’t see. |
| Correction | Keep a row that holds `[data-now]` as well, and press it once the two branches meet. That mark covers First mate only. Work by another crew member on a Voyage isn’t known to the sidebar, so say so rather than guess from “Running”. |
| Acceptance criteria | With Voyages at 3 and First mate at work on the fifth, four rows and “Show 3 more” show. When it stops, the row goes back. |
| Design system gap | No |

### UXR-20261224-customize-sidebar-2: Pinning a Voyage has no visible way, and none by touch

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The sidebar, rows |
| Issue | A Page’s row has “…”, which offers Pin to sidebar. A Voyage’s and a Mission’s row have nothing. They are pinned by right-click, by dragging, or by Shift-F10, and nothing says so: the menu’s hint is “move, size or hide”. By touch, a Voyage can’t be pinned or unpinned at all. |
| Evidence | Pressed at 1440 and read at 390, where Pages show “…” and Voyages don’t. Right-click and dragging both work, with Undo. |
| Authority | The owner’s first wish: “Pin certain pages, voyages” |
| User impact | He asked for this first, and would have to guess it. |
| Correction | Give Voyage and Mission rows the same “…” as Pages, on pointing, and always at 390. The menu already exists. |
| Acceptance criteria | A Voyage is pinned and unpinned from a button he can see, by mouse, by Tab or arrows, and by touch at 390. |
| Design system gap | No |

### UXR-20261224-customize-sidebar-3: With every section hidden there is no way back in sight

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The sidebar, all hidden |
| Issue | Only Home and Search are left. Right-click on the empty sidebar and Search’s Customize sidebar both bring it back, but nothing shows that, and at 390 there are no dots left. After Delete on the last one, the keyboard is on nothing. |
| Evidence | Pressed: four times Delete at 1440. |
| Authority | Every change has a way back |
| User impact | Unlikely, but he would think that his Voyages are gone. |
| Correction | When nothing is left, show one quiet row, “Customize sidebar”, which opens the menu and takes the focus. |
| Acceptance criteria | From an empty sidebar, one visible press opens the menu, at 1440 and 390. |
| Design system gap | No |

### UXR-20261224-customize-sidebar-4: The menu explains how to open itself

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | A heading’s menu |
| Issue | “Point at a heading to move, size or hide it.” stands at the foot of the menu he opened by doing just that, and wraps with “it.” alone. |
| Evidence | Both themes and both widths. |
| Authority | `editorial-restraint-amendment.md` |
| User impact | One line too many, every time. |
| Correction | Keep the line only in Customize sidebar, reached from Search or a right-click. There, add the pin: “Point at a heading to move, size or hide it. Use a row’s menu to pin it.” |
| Acceptance criteria | A heading’s menu holds only things to press. |
| Design system gap | No |

### UXR-20261224-customize-sidebar-5: Tab goes to the last heading’s handle

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The sidebar, by keyboard |
| Issue | From Home, Tab reaches New Voyage, Start a conversation and then Arrange Pages. The handle in the tab order is the last section’s, after four headings have been passed. |
| Evidence | Pressed at 1440 with seven Voyages. |
| Authority | `ux-review.md`, I, interaction quality |
| User impact | Someone going down the sidebar meets it late, and the arrows then go up. |
| Correction | Start with the first heading that shows. |
| Acceptance criteria | The first handle reached by Tab is the first heading’s. |
| Design system gap | No |

### UXR-20261224-customize-sidebar-6: What is open lights up twice, in two ways

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Pinned |
| Issue | An open Voyage that is pinned is white under Pinned and green under Voyages in Fieldnotes. |
| Evidence | The picture with a pinned Voyage open. |
| Authority | Visual composition |
| User impact | Two places seem to be open. |
| Correction | Give both the same look, or mark only the row under Pinned. |
| Acceptance criteria | One look for what is open. |
| Design system gap | No |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no new artwork. Boats keep their size beside Pages | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The states were judged as whole pictures | Not kept in the repository | 1440, 390 | Both | The sidebar, Home | 4, 6 | As there |

## Shared component assessment

- Reused: the board's handle, message and Undo, and the app's menus. That is the right call.
- Missing shared components: none.

## Words and composition

- Product terminology: right. Editorial quality: short, apart from 4.
- Visual composition: at rest the sidebar looks as it did. The dots at 390 stand clear of “+”.

## Design decisions

- Existing approved requirements applied: arranging happens on the page, and what needs him stays visible.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None. Snooze and Pause come later, as decided.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Author's checks | `sidebar-press`, `home-press`, `palette-press`, `places-press` and `names-press`: none failed | Run on a staged build | `blocks-press.cjs`: 122 checks passed, and 27 parts stopped because the page didn't load in 4 seconds with the Mac at a load of 34. The Needs you part passed when run alone. The other parts are not confirmed by me |
| Themes and widths | Both themes, 1440 and 390, with 8 Voyages and 12 Pages | My own presses, hidden Chromium | |
| Keyboard | Handles, Delete, Tab order, Shift-F10 | Pressed | |
| Touch | | The narrow layout was pressed with a mouse | A real finger |
| Kept after a restart | By the author's check, over a stand-in | Run | The packaged app |
| Screen reader | | | Unverified |

## Engineering handoff

Home can land now if it can be taken alone. For the sidebar, 1 and 2, then 3 to 5 with them; each is a few lines. 1 needs `desktop/voyage-start`'s mark, so press it again after the merge.

## Independence

The reviewer wrote none of the build. Evidence was made from a staged copy of `0188ae4a`.

## Resolution

| Finding | Resolution | Commit |
|---|---|---|
| UXR-20261224-customize-sidebar-1 | | |
| UXR-20261224-customize-sidebar-2 | | |
| UXR-20261224-customize-sidebar-3 | | |
| UXR-20261224-customize-sidebar-4 | | |
| UXR-20261224-customize-sidebar-5 | | |
| UXR-20261224-customize-sidebar-6 | | |
