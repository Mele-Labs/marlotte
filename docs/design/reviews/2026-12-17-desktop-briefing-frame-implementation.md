# UX review: desktop briefing frame, implementation

| | |
|---|---|
| Date | 2026-12-17 |
| Stage | `implementation` |
| Owning Job | Desktop builder, branch `desktop/briefing-frame` |
| Build | `desktop/briefing-frame` at `58fdcc7` (parent: the merge of design ledger v28 up to `be887ff`), then `ac40ec7` after the review |
| Reviewer | `ux-reviewer` subagent, independent of the builder |
| Input | The diff, design ledger v28 (including `5d397bc` and `be887ff`), the builder's hidden renders in `.marlotte/crew/evidence/desktop-briefing-frame/renders-5/` with `renders-5.log` |

The reviewer was told to write no files, so the builder files this record from the reviewer's reply. The findings and rulings below are the reviewer's. The resolution is the builder's.

## Scope

Only the v28 parts whose Engine data exists today: the page frame and alignment, the status glyph set, the Voyage overview's two columns (Needs you on the left, the plan on the right) and its stacking below 1200 pt, focus on the new page's title after Open, the narrow rail focusing the current item, and 44 pt targets with nothing under 12 pt below 768 pt.

Left out until the Engine records them, with no placeholder: First mate's byline and the stale line, waiting-since, holder-since, accepted-by and "N accepted", Outcomes so far, "First mate will accept" (A-011), Since you looked, the acceptance page and outcome lines, ⌘⇧D-to-Review on Home, Underway, "Full history in Below Deck" and "No recommendation from First mate". Handbacks stay in Needs you. Home gets no interim acceptance UI and no keycap.

## Verdict

Changes required on `58fdcc7`, for one blocking regression. Recheck of `ac40ec7`: finding 1 closed, finding 2, 4 and 6 closed, and one new blocking finding (8) that the fix for 1 introduced. Finding 8 is fixed in the commit that files this record; the reviewer's retest list for it was run by the builder (below), not by the reviewer. Findings 3, 5 and 7 accepted as residuals.

## Findings

### UXR-20261217-briefing-1: plan step titles lost their button reset

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Voyage overview plan rows; Review page headings |
| Issue | The commit removed the old band's rules, which also reset the step title button and the Review heading buttons. The title took default button padding, lost its weight, sat about 7 pt right of the holder line and about 5 pt below the number and the state, so the three read on different lines. The hover underline went too. |
| Evidence | Every overview render in `renders-5/`, both themes, all five widths; `review-1440-*` |
| Authority | v28 status glyphs ("Glyphs top-align with the first line of text beside them"); DC02 alignment |
| Correction | Restore the reset next to the plan-row rules, scoped to `:is(article[data-step], [data-review] h2) button`, with the title's weight and the hover underline. |

### UXR-20261217-briefing-2: the running state is not in ink

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Plan rows, "In progress" |
| Issue | The running glyph and words took the untoned phase accent, green like Done in Fieldnotes and teal in Midnight. The ledger's glyph table gives Running as Ink. |
| Correction | Colour `article[data-status=running] .phase` in `--ink`. |

### UXR-20261217-briefing-3: the Sitting and Review start lower than other pages

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Sitting, Review |
| Issue | The visually hidden h1 sits at y 56 where other pages start at 40, so the first visible content is about 16 pt below Home's title. |
| Correction | Start the first visible element at `--desk-top`. |

### UXR-20261217-briefing-4: the count chip is tinted

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Needs you heading |
| Issue | `--selection` gives the chip a green tint in Fieldnotes, which reads as status beside a green Done. The ledger says every count chip is neutral. |
| Correction | A neutral fill. |

### UXR-20261217-briefing-5: plan rows name two states

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Plan rows with a waiting handback |
| Issue | "Needs you" on the right and "Awaiting verification" under the holder. The second line predates the change. |
| Correction | Consider dropping the verification line when the diamond already shows. |

### UXR-20261217-briefing-6: the rail's hidden word "Open"

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Rail Voyage rows whose start the Engine hasn't reported |
| Issue | "Open" is not among the ledger's rail words and collides with the Open button. |
| Correction | Say nothing beyond the title. |

### UXR-20261217-briefing-7: Queued shares the empty ring with Not started

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Plan rows |
| Issue | The ledger's plan-word table has no Queued. The shared ring is defensible. |
| Correction | Ask the UX Principal to add a row, or map Queued's words to "Not started". |

### UXR-20261217-briefing-8: step titles and Review headings are 20 pt tall below 768 pt

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Plan rows and Review headings at 390 |
| Issue | New in `ac40ec7`. The restored reset sets `min-height: 0`, and its selector outranks the 44 pt rule in the phone block, so the title buttons are 20 pt tall at 390 in every overview state and on Review. |
| Evidence | `renders-6/probe.json`: `openStep:20` at 390, both themes; nothing flagged at `58fdcc7` |
| Authority | desk-layout-details: below 768 pt every button is at least 44 pt |
| Correction | Keep the alignment and grow only the target below 768: a 44 pt `::after` hit area, or `min-height: var(--desk-target)` with matching negative block margins. Retest: no undersized target at 390, and the title still starts on the number's line. |

## Checked and fine (reviewer)

- The overview header holds the 744 measure at every width; the columns fit `--desk-overview` (1051 at 1440, 872 at 1200) and stack at 1199.
- Below 1200 the order is Needs you, Plan with Other open decisions, Handoff, Decided, in DOM and focus order alike.
- Needs you rows have the diamond, the question, "Recommended: …" when there is one, and Open, primary on the first row only. The heading has the count and the ⌘⇧D keycap, on the overview only, hidden at 390.
- "Nothing needs you in this Voyage." and Decided rows take no glyph. Only the diamond and the plan's "Needs you" use `--attention`.
- None of the left-out parts leaked in; no placeholder, invented byline, since-time, accepted count or Outcomes.
- Keeping Handoff as a left-column section is consistent with `desktop-composition.md`.
- Home is unchanged.
- Smallest type 12 everywhere; no undersized target at 390; Open is 44 pt.
- One ring family; the dashed check ring for Reported done; the diamond with a cut-out "!"; the crossed ring in `--failure`.

Not verified by the reviewer: hover and focus-visible states, the narrow rail's focus (read in code only), the quiet "pressed, not yet recorded" list in a render, long content, and screen reader behaviour. Pre-existing and outside the change: Home's attention-coloured "… wait on you" line.

## Independence

`ux-reviewer` subagent. It started from the diff, ledger v28 and the builder's renders, not the builder's conversation, and ran `node workspace/tools/sitting-press.cjs /private/tmp/d21-brf-DCuh/eight/src` (40 of 40) and `node --test desktop/tests/shell.cjs` (29 of 29) itself.

## Resolution

Filled in by the builder. Fixes 1, 2, 4 and 6 are `ac40ec7`, rendered in `.marlotte/crew/evidence/desktop-briefing-frame/renders-6/`; fix 8 is the commit that files this record, rendered in `renders-7/`.

| Finding | Resolution |
|---|---|
| 1 | Resolved. The reset is back beside the plan-row rules, scoped to `:is(article[data-step], [data-review] h2) button`, with weight 600 and the hover underline. In `renders-6` the number, title and state share the first line and the title lines up with the holder. |
| 2 | Resolved. Running takes `--ink`, glyph and words. |
| 3 | Open. The offset is the same in `renders-0`, rendered from the parent, so it predates this change. Left for the Sitting and Review owner. |
| 4 | Resolved. The chip takes `--elevated` with a `--divider` rule, as the keycap does. |
| 5 | Open. The line predates this change; dropping it changes what the plan row reports, so it goes with the plan's next pass. |
| 6 | Resolved. An open Voyage whose start isn't reported says only its title, plus "Needs you" when it waits. `desktop/tests/shell.cjs` holds it. |
| 7 | Open, for the UX Principal: the plan-word table has no Queued. |
| 8 | Fixed in `6845481` with `min-height` and negative margins, which the recheck below reopened. Resolved again by the reviewer's overlay; see [Resolution of the reopened finding 8](#resolution-of-the-reopened-finding-8). |

## Recheck of finding 8 at `6845481`

By the `ux-reviewer` subagent, from the commit, this record and its own hidden renders. Delta scope: finding 8 and nit 6.

### Verdict

Changes required. Finding 8 is reopened, still Blocking. Nit 6 is confirmed in a render.

The commit holds for one-line titles. Under long content it fails, and the target it adds is partly covered. The cause is the method: `min-height` with fixed negative margins cancels exactly only when the title is one line tall.

### What was checked, and how

Stages built with `node desktop/package.mjs /private/tmp/d21-rr8-kDHA <slot> test journal <cli> <home>`, from `6845481` and from its parent `ac40ec7`. The two stages differ only in the one rule inside the `max-width: 47.99em` block (`diff` of `theme.css`; `page.js` identical). Hidden headless Chromium through the builder's `method/harness.cjs` and `briefing-views.cjs`, with no window. Widths 390, 767, 768, 1024 and 1440, both themes. Overview (several and nothing), Review, and a long-content variant: step 1 titled "Read the Voyage's whole record in the app, live", step 3 titled "Connect First mate to the desktop through the Engine, with its own scoped grant and a receipt for every answer". Geometry is measured relative to each row, from the title's text node. The effective target is measured with `elementFromPoint` down a column 6 pt inside the title, from 20 pt above the box to 20 pt below it. Renders and probes are in the reviewer's scratchpad (`r8/`); they are not preserved evidence.

| Check | Result |
|---|---|
| Box height at 390 and 767, every step title and Review heading | 44 pt or more. The builder's probe flags nothing, and this one agrees |
| One-line titles at 390 and 767: text position, number line, row spacing | Identical to `ac40ec7` to 0.1 pt, both themes (title text 18 to 35 pt into the row, number at 19, next line at 65.2 at 390 and 43 at 767) |
| 768, 1024, 1440: overview, nothing, Review, both themes | Geometry identical, and all 18 screenshots byte-identical to `ac40ec7` |
| Wrapped titles at 390 and 767 | **Fails**, see below |
| Effective target (what a tap actually hits) | **Fails**: 36 pt at 390 on the plan, 38 pt elsewhere |
| Keyboard focus on a title at 390 | **Fails**: the ring strikes through the status line below |
| Nit 6, rail word "Open" | Confirmed. "Crew messages and waking" (open, start not reported) says only its title at 1440 and 390, both themes; no hidden "Open" in the rail |

### UXR-20261217-briefing-8, reopened

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Plan rows and Review headings below 768 pt |
| Issue | (a) A title that wraps keeps a margin box of `box − 24 pt`, so it lifts off its number's line and the row closes up under it. At 390 a three-line step title starts 12 pt above the number and its last line runs into "Needs you" (row 24 pt shorter than at `ac40ec7`). At 767 a two-line title starts 10 pt high and touches the holder line. On Review at 390 a four-line heading sits on "Engineering · Codex". (b) The lines below the title paint over the box's lower 8 pt, so a tap there hits the status or the face, not the title: the effective target is 36 to 38 pt, though the box measures 44. (c) The focus ring is drawn on the 44 pt box and crosses "Needs you" below. |
| Evidence | Reviewer renders `relfix/overview-long-390.png`, `relfix/overview-long-767.png`, `relfix/review-long-390.png` against `relpar/` from `ac40ec7`; `focusfix/focus-390-midnight.png`; hit measure 36/38 pt |
| Authority | desk-layout-details: below 768 pt every target is at least 44 pt; v28 status glyphs: the title starts on the number's line; DC-A focus and alignment checks |
| Correction | Keep the button box at its line height and grow the hit area instead: in the phone block, `:is(article[data-step], [data-review] h2) button { position: relative; z-index: 1; }` and `… button::after { content: ''; position: absolute; inset: calc((1lh - var(--desk-target)) / 2) 0; }`, replacing the `min-height` and `margin-block` rule. The reviewer simulated this on a copy of the staged `theme.css`, not in the branch: geometry identical to `ac40ec7` for every row at 390 and 767, including the long titles; effective target 45 pt on every title and heading; the focus ring hugs the title. Because the box stays 20 pt, the builder's probe must measure the hit area (`elementFromPoint`), not `getBoundingClientRect().height`, for these two selectors, or it will flag them. The alternative `padding-block: calc((var(--desk-target) - 1lh) / 2)` with the same negative margins and `z-index` also keeps the geometry and reaches 45 pt, but its focus ring still crosses the next line. |
| Retest | At 390 and 767, both themes, with a title that wraps to three lines: title starts on the number's line, row height equals `ac40ec7`, effective target 44 pt or more on every title and heading, focus ring on the title only; 768 and up unchanged. |

### Not checked

Hover at 390 (a hover underline showed on row 1 in one render, as the pointer was left over it; not judged). Screen reader behaviour. The packaged Electron build: these are Chromium renders with stubbed bridges.

### Independence

`ux-reviewer` subagent. It started from the commit, this record and the contracts, built its own stages, and ran its own hidden renders and measurements. It did not run the builder's test suites.

## Resolution of the reopened finding 8

Filled in by the builder. The commit that files this section replaces the `min-height` and `margin-block` rule in the `max-width: 47.99em` block with the reviewer's overlay, unchanged: the title button takes `position: relative; z-index: 1`, and its `::after` takes `content: ''; position: absolute; inset: calc((1lh - var(--desk-target)) / 2) 0`.

Retest, by the builder, with `method/hit.cjs` in `.marlotte/crew/evidence/desktop-briefing-frame/` (renders and `hit.json` in `renders-8/`). Stages came from `ac40ec7` and from this change; their `theme.css` files differ only in the overlay, and their `page.js` files are the same. Steps 3 and 4 get a title that wraps to three lines at 390 (four on Review). The hit area is measured with `elementFromPoint` down a column inside each title, not from its box height.

| Check, 390 and 767, both themes | Result |
|---|---|
| Title starts on its number's line | Yes. Every 390 and 767 screenshot is byte-identical to `ac40ec7`'s, so the layout hasn't moved |
| Row height | The same as `ac40ec7` for every row, to 0.1 pt (for example 169.5 and 145.3 for the three-line rows at 390) |
| Hit area | 45 pt for a one-line title and heading, and 85 pt for a three-line title (61 at `ac40ec7`). No other control's centre is covered |
| Focus ring | Drawn on the title only (`focus-*.png`), clear of "Needs you" and the holder line |
| 768, 1024 and 1440 | All 12 screenshots are byte-identical to `ac40ec7`'s |

`journal` 17/17 and `sitting` 42/42. Hover and screen reader behaviour are still unchecked.
