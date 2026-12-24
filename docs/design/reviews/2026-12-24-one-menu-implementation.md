# UX review: one menu and one panel look

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | Below Deck build |
| Build | `desktop/one-menu`, `e94c5f7e` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message and the ten rules for the first version |

## Summary

The menu itself is right: one look, one order, 30px rows, no trailing “…”, a note in every one, and it fits at both widths. Two places need fixing first: a menu in Search, and a menu in the narrow sidebar, both do their work out of sight.

## Verdict

Changes required

## What was asked

| Question | Answer |
|---|---|
| The corner | `--r-lg`, 8px light and 6px dark. It is the registry’s role, the coupling audit bounds a radius at 2 to 8, and the Ship menu’s 14px was a spacing token |
| The order for a Voyage | Right, without Go to (finding 6) |
| For a Page | Right: Open, Ask, Rename, Move to and Archive, then the last three. Finding a place inside the menu is better than the dialog it replaces |
| For a crew member | Right. Open conversation is the asking, so no Ask |
| For a block | Its own menu and the Mac’s text menu stay. Each should end with Add a note (finding 9) |
| The chosen row in Search | Right: fill and semibold in both, and the green outline in Fieldnotes only, as the ledger has it |
| Escape | One press closes one thing, over a menu, a list in a menu, Search, a note, a report, and Below Deck while the keyboard is in it. Finding 3 is the exception |

## Findings

### UXR-20261224-one-menu-1: What he chooses in a result’s menu happens behind Search

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Search, right click on a result |
| Issue | Open goes to the Voyage and Ask puts the subject in First mate’s box, but Search stays open over both. Below Deck opens dimmed, under Search, and can’t be pressed. After Ask nothing seems to have happened. |
| Evidence | Pressed at 1440 and 390, Midnight, on a Voyage in the results. After each, the Search dialog is open and holds the keyboard. |
| Authority | The ten rules for the first version, rule 5, and the DC checks on a control that acts where it is seen |
| User impact | The first thing he’d try in this menu looks broken. |
| Correction | Close Search, as a click on a result does, before running Open, Ask, Go to, Rename, a waiting item or Below Deck. Notes and reports may stay, because they already come above it. |
| Acceptance criteria | From a result, Open, Ask and Below Deck each leave Search closed, with the keyboard in what opened. |
| Design system gap | No |

### UXR-20261224-one-menu-2: At 390, Open and Ask from the sidebar leave the sidebar over what they opened

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The sidebar at 390, menu on a Voyage or a Page |
| Issue | Open, Ask First mate about it and Rename do their work behind the sidebar, and the keyboard goes back to the row. A click on the same row closes the sidebar. Open conversation on a crew member closes it too. |
| Evidence | Pressed at 390, Midnight, and read again 1.5 seconds later. |
| Authority | The same |
| User impact | He chooses Open and still looks at the sidebar. |
| Correction | Close the sidebar before an item that goes somewhere: Open, Ask, Rename, and the items under Go to and the waiting list. |
| Acceptance criteria | At 390, each of them shows what it opened, with the keyboard in it. |
| Design system gap | No |

### UXR-20261224-one-menu-3: At 390, Escape from Search still loses the keyboard

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Search opened from the sidebar at 390 |
| Issue | The commit says the keyboard goes to the button that opens the sidebar. It goes nowhere: the page itself has it. |
| Evidence | Pressed at 390 in both themes. The sidebar closes first, and nothing tells Search where to go back to, so the new line never runs. |
| Authority | The ten rules for the first version, rule 6 |
| User impact | The next key does nothing. |
| Correction | In `development.ts`, `toggle` closes the sidebar and then opens Search. Pass the sidebar button as the place to go back to when the sidebar was open over the page. |
| Acceptance criteria | After Escape, the sidebar button has the keyboard. |
| Design system gap | No |

### UXR-20261224-one-menu-4: “Ask First mate about it” starts 8px left of every other item

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Every menu with a face in it |
| Issue | The icons carry a 10px margin that the face doesn’t, so the labels don’t line up, and the gap after an icon is 18px. |
| Evidence | Measured: labels at 808 and 816, at 1440. The same step at 390. |
| Authority | `craftsmanship-addendum.md`, alignment |
| User impact | It’s the second item of the menu he opens most. |
| Correction | `.development [data-module-menu] button > svg { margin:0 1px; }`, which makes the icon as wide as the face. |
| Acceptance criteria | All labels in a menu start at one place. |
| Design system gap | No |

### UXR-20261224-one-menu-5: One count has two names

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | A Voyage’s menu |
| Issue | The Voyage, Home and the sidebar say “Needs you 2”. The menu says “Waiting for you 2” for the same two. |
| Evidence | Seen on Home, the sidebar and a Voyage. |
| Authority | `product-terminology.md`; The ten rules for the first version, rule 1 |
| User impact | He has to work out that they are the same. |
| Correction | “Needs you”. |
| Acceptance criteria | The menu’s words are the heading’s words. |
| Design system gap | No |

### UXR-20261224-one-menu-6: “Go to” repeats the tabs beside it

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The menu on the open Voyage |
| Issue | It offers Overview, Sitting and Review, only where those three tabs are already on screen. |
| Evidence | Seen at 1440 and 390. |
| Authority | `editorial-restraint-amendment.md`, repetition |
| User impact | One more line in the longest menu. |
| Correction | Take it out. |
| Acceptance criteria | The open Voyage’s menu is Ask, Needs you, then the last three. |
| Design system gap | No |

### UXR-20261224-one-menu-7: A More button pressed with Return chooses nothing

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | More on a waiting item and in a conversation, the keyboard |
| Issue | The menu opens with no item chosen. On a row, Shift-F10 chooses the first. |
| Evidence | Pressed with Return on More, both widths: the menu itself has the keyboard. |
| Authority | The ten rules for the first version, rule 5 |
| User impact | The same menu behaves in two ways. |
| Correction | Have `menuUnder` choose the first item when the button was pressed from the keyboard, as the Page row’s More does. |
| Acceptance criteria | Return on any More button chooses the first item. |
| Design system gap | No |

### UXR-20261224-one-menu-8: Below Deck at 390 keeps its own corner and a shadow

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Below Deck at 390, both themes |
| Issue | It has 12px corners and the old shadow. |
| Evidence | Read from the page at 390. |
| Authority | The ten rules for the first version, rule 7 |
| User impact | The one panel that isn’t flat. |
| Correction | In the rules for `[data-deck]`: `border-radius:var(--r-lg) var(--r-lg) 0 0` in the narrow one, and no shadow. |
| Acceptance criteria | It matches the report panel at 390. |
| Design system gap | No |

### UXR-20261224-one-menu-9: A Page’s text has no way to a note

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Right click in a Page’s text, and a block’s own menu |
| Issue | Text opens the Mac’s own menu, and a block’s handle opens the block menu. Neither has Add a note, though the app can now name the paragraph. |
| Evidence | Read in `edit-menu.cjs`, and the block menu pressed. |
| Authority | The owner, on right click for notes: “really nice” |
| User impact | A Page is where he writes most. |
| Correction | Keep both menus, and end each with Add a note. |
| Acceptance criteria | A note can be left on a paragraph from either. |
| Design system gap | No |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no new artwork | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The changed states were judged as a whole | Not kept in the repository | 1440, 390 | Both | Menus, Search, the sidebar | one-menu-4 | As there |

## Shared component assessment

One menu module and one style rule replace three menus and nine separate styles. That is the right shape.

## Words and composition

- Every item was read on Home, the sidebar, a Voyage, its step, a question, a Page and Search. Only findings 5 and 6. Below Deck’s own words weren’t read again.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Menus | Right click on 20 kinds of place at 1440 and 390, both themes; each item’s effect in Midnight, from Search, the sidebar and a Voyage | Hidden Chromium on a staged build | The packaged app, and the Mac’s own text menu |
| The author’s checks | `module-press` 60 passed. `palette-press` and `places-press` ran to the end with no failure | | `blocks-press`, `deck-press`, `names-press` |
| “Customize” | | | Left out, as told |
| Screen reader | | | Unverified |

## Independence

I took no part in the build.

## Resolution

| Finding | Resolution | Commit |
|---|---|---|
| UXR-20261224-one-menu-1 | | |
| UXR-20261224-one-menu-2 | | |
| UXR-20261224-one-menu-3 | | |
| UXR-20261224-one-menu-4 | | |
| UXR-20261224-one-menu-5 | | |
| UXR-20261224-one-menu-6 | | |
| UXR-20261224-one-menu-7 | | |
| UXR-20261224-one-menu-8 | | |
| UXR-20261224-one-menu-9 | | |
