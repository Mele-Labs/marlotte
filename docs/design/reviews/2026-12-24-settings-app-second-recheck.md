# UX review: Settings, Escape and the narrow list, and the selected row

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/settings-land |
| Build | `desktop/settings-land`, `bbf8f941`. Only its two changes |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message and the author's two pictures |

## Summary

Both changes can land. The missing outline in Midnight is right, by the owner's ruling. The missing semibold label isn't, and two lines in the shared style put it right.

## Verdict

Approved with nonblocking refinements

## The two changes

| Change | Result | How it was checked |
|---|---|---|
| Escape drops the question first | Right, from Keep, from the choice itself, and for both choices. Nothing was saved, the old choice shows, the keys are on it, and a second Escape closes. One gap, finding 5 | My own presses at 1440 and 390 in both themes, and the author's check, 35 of 35 |
| The narrow list keeps the section he came from | Right. Fill and semibold in both themes, the green outline in Fieldnotes | The author's pictures and check |

## The shared look of a selected row

`--selection-edge` is the fill's own colour in Midnight on purpose. The owner chose the outline for Fieldnotes only, on 10 December, and the ledger says that in Midnight ink and weight carry the state. So the token stays. The weight is what is missing in the sidebar.

In `workspace/design/theme.css`:

```css
.development nav [role=treeitem][aria-current] { background: var(--selection); color: var(--ink); font-weight: 600; }
.development nav [role=treeitem][aria-expanded][aria-current] > [data-row] { background: var(--selection); color: var(--ink); outline: var(--talk-rule) solid var(--selection-edge); outline-offset: calc(-1 * var(--talk-rule)); }
```

Both rules exist; the weight and the outline are what is new. Pressed on a copy of the build in both themes with Home, a Voyage in a Mission, a Mission and First mate selected: each is semibold, no row changes height, a Mission's own Voyages stay regular, and Midnight still draws no visible outline.

Rule 10 of the ten should then read: “fill and semibold label in every list and menu, and the thin green outline in Fieldnotes.”

## Findings

### UXR-20261224-settings-app-5: After a click elsewhere, Escape still closes Settings over the question

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Settings, Notes and reports, with Keep and Delete showing |
| Issue | Escape drops the question only while the keys are in its row. After a click on an empty part of Settings it closes everything, with the question still open. |
| Evidence | Pressed at 1440 and 390 in both themes, for both choices. Nothing was deleted in any of them. |
| Authority | The ten rules for the first version, rule 6: one Escape closes the top thing |
| User impact | Harmless, but the new rule holds only sometimes. |
| Correction | When no row has the focus, let Escape drop the question that is open in the section on show, and put the keys back on its choice. |
| Acceptance criteria | Escape drops the question wherever the last click was. |
| Design system gap | No |

### UXR-20261224-selected-row-1: In Midnight, a selected sidebar row lacks the semibold label it was approved with

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The sidebar, both themes |
| Issue | In Midnight, Home, Voyages, Missions and Pages are regular weight when selected; only crew rows and Settings are semibold. In Fieldnotes a selected Mission has no outline. |
| Evidence | Read from the page on `bbf8f941`: weight 400 for Home, a Voyage and a Mission in Midnight. |
| Authority | `design-ledger.md`, `fieldnotes-selection-edge` (owner, 10 Dec): Midnight draws no outline, and ink and weight carry its selected state; in Fieldnotes every list has the outline and a semibold label |
| User impact | The fill alone is 1.38 to 1 on the sidebar in Midnight, so without the weight the state is faint. |
| Correction | Two lines in `theme.css`, as given below. Leave `--selection-edge` alone. |
| Acceptance criteria | Every selected row in the sidebar is semibold in both themes, and a selected Mission has the green outline in Fieldnotes. |
| Design system gap | No |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no new artwork | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The changed states were judged as a whole | Not kept in the repository | 1440, 390 | Both | Settings, the sidebar | selected-row-1 | As there |

## Words and composition

- Nothing worded has changed.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| The two changes | Yes | Hidden Chromium on a staged build | The packaged app |
| The proposed style | The sidebar at 1440, both themes | A copy of the stylesheet, not committed | The rest of the app's lists and menus, which these two lines don't touch |
| Screen reader | | | Unverified |

## Resolution

| Finding | Resolution | Commit |
|---|---|---|
| UXR-20261224-settings-app-5 | | |
| UXR-20261224-selected-row-1 | | |
