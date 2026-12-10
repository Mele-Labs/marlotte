# UX review: Voyage slice batches 1 and 2, and the drag badge fix, implementation

| | |
|---|---|
| Date | 2026-12-10 |
| Stage | `implementation` |
| Owning Job | Armada session 3cffcbec |
| Build | `armada/session-3cffcbec` at `71bfa01`, rendered from a detached worktree of that commit. `c3823c2` (lead-engineer fixes) landed during the review and was read, not rendered. |
| Reviewer | `ux-reviewer` subagent |
| Input | Batch 1 rows `nav-row`, `plan-step-row`, `resource-row` (`crates/marlotte/src/voyage_slice/rows.rs`, `lab.rs`); batch 2 shell `sidebar-shell`, `top-bar`, `search-field`, `voyage-header`, `presence-card` (`voyage_slice/shell.rs`); the Move/Copy badge in `crates/marlotte/src/plugin_host/page.rs` (`71bfa01`). Spec `docs/design/voyage-slice-scope.md`, ledger v19 to v21. Job renders in the Job's `g4-shell` and `g4-drag` scratch folders, and fresh `--shot` renders at `71bfa01`. |

Finding numbers start at 35 at the coordinator's request, so this record's rows sit apart from the Update channel rows 25 to 34 being merged from another branch.

## Summary

The rows and the sidebar are well built: v20's selected nav row is exact in both themes, the sidebar's left edges line up on one 12pt inset with the project label, glyph column and avatar sharing a second line at 25pt, and every ink measured clears 4.5:1 on its real surface. The top bar falls apart below 1024: its crumbs refuse to shrink and run under the search field, and at 360 the sidebar toggle is covered. The overlay sidebar, the plan step's selected look in Midnight and the inert controls' reasons need work before the shell is composed. The drag badge fix is right: clear of the preview, flush with its right edge, and its corners match the chips it copies.

## Verdict

Changes required

## Findings

### UXR-20261210-voyage-slice-batches-1-2-35: The top bar's crumbs run under its controls at 768 and 360

| | |
|---|---|
| Kind | Quality |
| Severity | Blocking |
| Surface | `top-bar` |
| Issue | At 768 the crumbs run under the search field: "Marlotte / Marlotte Rede" shows, then the field, then "da" of "Consolidation" between the field and the Fixture chip. At 360 the search field covers the ☰ toggle and the crumbs, the Fixture chip and Customize blocks overlap the remaining crumb text, and Delegate Step lies outside the bar. Every crumb is `flex_none` with no truncation, and the left group is `min_w_0` without clipping, so the crumbs overflow under the `flex_none` right group. At 1024 everything fits. |
| Evidence | `--shot` at `71bfa01`: `top-bar --state rest --width 768` and `--width 360`, both themes. `shell.rs` `top_bar`, lines 325 to 335 at `71bfa01`. |
| Authority | Ledger v19 D5 and the scope's widths: at 768 and 360 the shell is judged on reach and reading order (step 1). Text that overlaps text fails both. |
| User impact | At 768 the person can't read where they are. At 360 they can't see or reliably press the control that opens the sidebar, which is the only way to navigate at that width. |
| Correction | Let the crumbs shrink: the app crumb stays whole, the project and voyage crumbs take `min_w_0` and `truncate`, and the left group clips. Below 1024 the search field draws as its ⌕ button, and below 768 Customize blocks and Delegate Step move to an overflow, or the bar drops the middle crumb. |
| Acceptance criteria | `top-bar` at 1440, 1024, 768 and 360 in both themes: no two pieces of text overlap, ☰ is fully visible and the first control, every right-side control is inside the bar or reachable through an overflow, and a truncated crumb ends in an ellipsis with its full text in the group's name. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batches-1-2-36: A selected plan step in Midnight shows its selection by a 1.41:1 fill alone

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | `plan-step-row`, states `selected` and `running-selected` |
| Issue | `plan_step_row` draws the selected look with `selected()` but, unlike `nav_row`, leaves the title at regular weight. In Midnight `selection-edge` is `selection`, so no outline draws, and the fill is 1.41:1 against `card` (1.50 against `surface`). Nothing else marks the row. In Fieldnotes the 1pt outline carries the state, but the label is still not semibold. |
| Evidence | `--shot` `plan-step-row --state running-selected` at `71bfa01`, both themes; `rows.rs` 144 to 147. Contrast computed from the pack values: `#263A46` on `#141F2B`. |
| Authority | Ledger v20 `fieldnotes-selection-edge`: the label is semibold in every Fieldnotes list, and "Midnight is unchanged ... ink and weight carry its selected state" (step 1). |
| User impact | In Midnight the selected step in the plan is hard to find, and it is the step the inspector is showing. |
| Correction | Make the title semibold when the row is selected, as `nav_row` does. Leave the meta ink as it is until v20's "Stays `ink`" is read one way (see Design decisions). |
| Acceptance criteria | `plan-step-row --state selected` and `running-selected` draw the title semibold in both themes, and a test asserts it. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batches-1-2-37: The resource row's Inspect is drawn recessed, not disabled

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | `resource-row` action |
| Issue | Inspect still comes from `unusable_button`, the `Recessed` look: a `sidebar` box with `ink-secondary` words. In Midnight, `card` falls back to `sidebar`, so the box is 1.00:1 against the row and the words float as plain text. On row hover the box reappears as a darker inset that reads as a live button. In Fieldnotes the box is `#EDE6D8` on a white card, and on hover it is lighter than the hovered row, so it reads inverted. `c3823c2` added `disabled_button` for Delegate Step but left this call on `unusable_button`. |
| Evidence | `--shot` `resource-row --state rest` and `hover` at `71bfa01`, both themes; `rows.rs` 172 to 174, unchanged in `c3823c2`. |
| Authority | Scope decision 6 and the `disabled` slice mode: drawn with the shared-states disabled state and a reason (step 1 through the scope; finding 14). |
| User impact | A sighted person sees an Inspect that looks pressable, presses it and nothing happens: finding 14's "reads as broken". |
| Correction | Call `disabled_button` here with the same reason. |
| Acceptance criteria | `resource-row` rest and hover draw Inspect in `disabled-surface` and `disabled-ink` in both themes, with no hover change. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batches-1-2-38: The overlay sidebar can't be dismissed and doesn't take focus

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | `sidebar-shell`, state `overlay` |
| Issue | In `Overlay` mode the sidebar is an absolutely positioned panel with no Escape binding, no dismissal on a click outside it, no move of focus into it on open and no return of focus to ☰ on close. In the Lab it is drawn after the content, so its tab stops come after every content stop. `toggle()` only flips `open`. |
| Evidence | `shell.rs` at `71bfa01`: `toggle` (167 to 170), the overlay branch in `render` (275), and no key handler for Escape. `lab.rs` `ShellSpecimen` draws the overlay last. `--shot` `sidebar-shell --state overlay` at 768 and 360. |
| Authority | Ledger v19 D5 (overlay below 1024) with the scope's 768 and 360 judgement on reach and reading order (step 1). Specimen 07's drawer opens with ⌘\ over the content (step 2). |
| User impact | A keyboard user who opens the sidebar has to tab through the whole Voyage to reach it, and nobody can close it except with ☰ or ⌘\. |
| Correction | On open, focus the selected place. Escape and a press outside the panel close it, and closing returns focus to ☰. When the shell is composed, place the overlay right after the top bar in the tab order. |
| Acceptance criteria | A test opens the overlay and asserts focus is on the selected place; Escape closes it and focus is on ☰; a press on the content closes it. A tab walk at 768 reaches the places before the Voyage header. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batches-1-2-39: Inert controls give their reason only to assistive technology

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | `nav-row` (four places), `search-field`, `resource-row` Inspect, `top-bar` Delegate Step |
| Issue | Each inert control carries its reason ("Not in this build.", "Search arrives with the command palette.", "Reviews aren't in this build.", "Delegating needs Marlotte's Fleet.") as `aria_description` only. There is no tooltip and no visible text, so a pointer user gets no reason. None of them is marked disabled in the accessibility tree either: gpui-pre 0.3.11 has no disabled setter, so the search field is exposed as a live search input and the buttons as live buttons that happen to have a description. In the sidebar, four of the five places are inert and the fifth is selected, so there is no live unselected row to compare them with, and the dimmer `disabled-ink` reads as an ordinary secondary row. |
| Evidence | `rows.rs` 67 to 69; `shell.rs` `search_field` 356; `shared_states.rs` `unusable_button` and `disabled_button`; `div.rs` in gpui-pre 0.3.11 lists `aria_*` setters with no disabled flag. |
| Authority | Scope decision 6 ("disabled with a reason") and finding 14's acceptance (step 1 through the scope). |
| User impact | Someone who clicks Skiffs, Documents or the search field gets nothing and no explanation, which is the "reads as broken" finding 14 set out to remove. A VoiceOver user may hear them as usable (unverified). |
| Correction | Give the shared disabled state a visible reason: a tooltip on hover and on focus that shows the reason. Expose disabled through `labels.rs` on the AccessKit node (`set_disabled`) for every inert control. |
| Acceptance criteria | Hovering any inert control in the slice shows its reason. The accessibility tree marks each one disabled, and a test asserts it on one row, the search field and one button. |
| Design system gap | Yes: the shared disabled state has no visible reason and no disabled flag. New, related to UXR-20261210-voyage-slice-14. |

### UXR-20261210-voyage-slice-batches-1-2-40: The overlay sidebar reads as a column, not a panel over the content

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | `sidebar-shell`, state `overlay` |
| Issue | The overlay keeps the inline sidebar's `sidebar` fill. Against `surface` that is 1.06:1 in Midnight and 1.12:1 in Fieldnotes, and its only edge is the resize hairline at 1.39:1 and 1.26:1. At 768 the Voyage title is cut at the panel's edge, so it looks like a narrow split view rather than something over the content. |
| Evidence | `--shot` `sidebar-shell --state overlay` at 768 and 360, both themes. |
| Authority | Specimen 07's drawer: `bg-elevated`, `border-divider` (step 2). Ledger v21: a floating surface is a flat `elevated` fill with a 1pt `divider` edge (step 1). |
| User impact | It is harder to tell that the content continues underneath and that the panel can be closed. |
| Correction | In `Overlay` mode, fill the shell with `elevated` and keep the 1pt `divider` edge, without a shadow (v21). |
| Acceptance criteria | `sidebar-shell --state overlay` draws `elevated` in both themes, with the divider edge on its right. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batches-1-2-41: Place and top-bar glyphs are text characters

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | `nav-row` glyphs (⌂ ▤ △ ▯ ☑), `top-bar` ☰, `search-field` ⌕ |
| Issue | The glyphs are Unicode characters set in `body-md`. Their optical sizes differ (⌂ and △ small and light, ▤ and ☑ heavy), ▯ for Documents reads as a missing-glyph box, and each one sits left-aligned in its 16pt column instead of centred. |
| Evidence | The Job's `nav-row` renders and `--shot` `sidebar-shell --state rest` and `min` at `71bfa01`, both themes; fixture `workspace.json` `places[].glyph`. |
| Authority | R03 per `reference-index.md` row F: SF Symbols plus custom 12×12 glyphs, no external icon font (step 1). |
| User impact | The sidebar looks unfinished, and the Documents glyph looks like a rendering fault. |
| Correction | Draw the five place glyphs, ☰ and ⌕ as 12×12 1.5pt glyphs (or SF Symbols), centred in the glyph column. |
| Acceptance criteria | The sidebar at 200 and 240 shows five glyphs of one optical weight, centred on one vertical line, in both themes. |
| Design system gap | Yes: Marlotte has no glyph set yet. |

### UXR-20261210-voyage-slice-batches-1-2-42: The status glyph is an 8pt dot, and three states differ by hue alone

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | `plan-step-row` status glyph |
| Issue | `status_glyph` draws an 8pt dot with a 1pt ring for Waiting, Queued and Held, and the same filled dot for Running, Done and Failed, told apart only by `execution`, `success` and `failure`. In Midnight, `success` and `execution` are close in hue. The status word beside each one disambiguates. |
| Evidence | `rows.rs` 99 to 108; the Job's `plan-step-row` renders. |
| Authority | Foundations §7: six 12×12 1.5pt glyphs with a label, one shape each (step 2); R03's 12×12 custom glyphs (step 1). |
| User impact | Scanning a plan by glyph alone doesn't work for people who can't tell the hues apart. |
| Correction | Draw §7's six glyphs at 12×12 with a 1.5pt stroke, one shape per status. |
| Acceptance criteria | `plan-step-row` rest, running, done and failed show four different shapes at 12×12 in both themes. |
| Design system gap | Yes, the same gap as finding 41. |

### UXR-20261210-voyage-slice-batches-1-2-43: The resource title truncates with no way to read it

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `resource-row` |
| Issue | In its 360 column the title reads "Tighten GPUI focus travers…", and nothing shows the rest to a pointer user. The accessible name has the full title. |
| Evidence | `--shot` `resource-row --state rest` and `hover` at `71bfa01`, both themes. |
| Authority | Quality judgement; the brief asks for truncation to be checked at 360. |
| User impact | Two PRs whose titles share a prefix can't be told apart. |
| Correction | Show the full title in a tooltip on hover and focus, or let the title take two lines before truncating. |
| Acceptance criteria | Hovering a truncated title shows it whole; at 360 the row's title is readable. |
| Design system gap | No |

### UXR-20261210-voyage-slice-batches-1-2-44: The presence heading breaks after its middle dot

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `presence-card` |
| Issue | At the sidebar's 200 minimum the heading wraps as "First mate ·" over "Working", leaving the dot at the end of the line. At 240, Waiting wraps as "First mate · Waiting" over "for you". Wrapping, not truncating, is right; the break point is the problem. |
| Evidence | `--shot` `sidebar-shell --state min` and `presence-card --state waiting` at `71bfa01`, both themes. |
| Authority | Quality judgement; the scope asks for truncation and wrapping to be checked at 240 (step 1, scope). |
| User impact | Small. The state reads as a separate line that starts without its subject. |
| Correction | Draw the state as its own run that wraps as a unit: put the state word on the second line when the heading doesn't fit, or keep the dot non-breaking with the word after it. |
| Acceptance criteria | At 200 and 240, in every presence state, no line ends in "·". |
| Design system gap | No |

### UXR-20261210-voyage-slice-batches-1-2-45: Lab specimens at 360 clip their own rows

| | |
|---|---|
| Kind | Evidence |
| Severity | Suggestion |
| Surface | Design Lab `ground` for `plan-step-row` and `resource-row` |
| Issue | `ground` sets a fixed `narrow_min_width` column (360) inside document padding, so in the 360 frame Inspect is cut at the frame edge. The 360 shot shows clipping that a real window wouldn't. |
| Evidence | `--shot` `resource-row --state rest --width 360` at `71bfa01`; `lab.rs` `ground`. |
| Authority | `ux-review.md`: evidence at the widths being judged (step 4, Lab renders). |
| User impact | None directly; reviews at 360 can't see the row as the slice will draw it. |
| Correction | Make the column `min(narrow_min_width, frame width minus padding)`. |
| Acceptance criteria | `resource-row --width 360` shows the whole row inside the frame. |
| Design system gap | No |

## Shared component assessment

- Reused: `shared_states::button`, `ring` / `ring_around`, `chip`, `unusable_button`, `labels::labelled`, `crew-avatar` (`avatar_at`) in the presence card, and v20's `selection` and `selection-edge` roles.
- Missing shared components: a tooltip that carries a disabled control's reason (finding 39); a glyph set (findings 41 and 42); an overlay panel or drawer that owns focus and dismissal (finding 38), which the inspector sheet will need too.
- Bespoke where a shared one exists: the resource row's Inspect uses the recessed `unusable_button` where `disabled_button` now exists (finding 37). The keycap in `search-field` is bespoke; acceptable until a keycap is needed a second time.

## Design decisions

- Existing approved requirements applied: ledger v19 D5 widths and overlay, v20 Fieldnotes selection, v21 floating surfaces as flat `elevated` with a `divider` edge, v16 and v17 flat drag lift, scope decision 6.
- Proposed refinements (not approved until the owner says so): the overlay takes `elevated` like other floating surfaces (finding 40); the top bar folds search and secondary actions below 1024 (finding 35).
- New decisions needing the owner's approval: v20 says a selected row's "Count or meta text: Stays `ink`". It can be read as "becomes `ink`" (`#1F2421`) or as "keeps its own ink". `nav_row` and `plan_step_row` both keep `ink-secondary`. Both readings pass contrast (meta on selection: 5.67 Midnight, 5.93 Fieldnotes), so this is a reading question, not a defect. I have not filed it as a finding.

Checked and passed, with no finding:

| Check | Result |
|---|---|
| Sidebar edges | Rows and the presence card share a 12pt left inset and one right edge; the project label, glyph column and avatar share a 25pt line (Fieldnotes rest, measured at 2x) |
| Nav row selected | v20 exactly in Fieldnotes (fill, 1pt inset outline, semibold `ink`); Midnight fill and weight |
| Truncation at 240 and 200 | Project name, place labels and counts fit; presence wraps (finding 44 on the break only) |
| Resize edge | Splitter role, value, min, max and step; focused state draws the shared ring around the hit area in both themes |
| Drag badge position | Clear of the preview, 4pt above it, right edge flush with the preview's outer edge, at 1440, 768 and 360 |
| Drag badge corners | `radius-xs`, the same as the shared chip it copies; it sits above the card's `radius-md` corner without touching it |
| Drag badge contrast | Every word is 4.5:1 or more on `drag-preview-fill` in both themes; the refused edge is `attention` |
| Ink contrast | Every text ink measured is 4.5:1 or more on its surface, lowest 4.54 (`ink-muted` Waiting on Midnight selection) and 4.67 (search ink on Fieldnotes `disabled-surface`) |

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight, Fieldnotes | `--shot` at `71bfa01` and the Job's renders | None |
| Widths | 1440, 1024, 768, 360; sidebar 200, 240, 320 | `--width` and the `min`, `rest` and `max` states | 1100 inspector sheet threshold: a fix is in progress |
| Interaction states | Every catalogue state of the eight components; drag `preview-move`, `preview-copy`, `copy-unavailable` | `--shot` and the Job's renders | Live pointer movement and drag over a real window: shots hold one state |
| Contrast | Every text ink on its real surface, plus selection, overlay and button boxes | WCAG ratios from pack values in `midnight/pack.json` and `fieldnotes/pack.json` | None |
| Keyboard and focus | Tab stops, focus rings and the splitter's arrow keys, from code and focused-state shots | Code reading; `edge-focused`, `focused`, `selected-focused` shots | A live tab walk: the shell isn't composed into a window yet |
| Names and roles | Every component's role and name in code | `labelled` calls in `rows.rs` and `shell.rs` | Accessibility tree output: not dumped |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | Presence card takes `reduce_motion`; nothing in scope animates | Code reading | Motion on a live window |

Tests: `cargo test -p marlotte --lib voyage_slice` at `71bfa01`, 7 passed.

## Engineering handoff

1. Finding 35: let the crumbs truncate and the left group clip, then fold the right group below 1024. Re-shoot `top-bar` at 768 and 360.
2. Finding 37: swap Inspect to `disabled_button`.
3. Finding 36: semibold title on a selected plan step.
4. Finding 38: overlay focus on open, Escape and outside press to close, focus back to ☰, and tab order after the top bar when composed.
5. Finding 39: a shared tooltip for disabled reasons, and the disabled flag on the AccessKit node through `labels.rs`.
6. Finding 40: `elevated` fill in overlay mode.
7. Findings 41 to 45 as time allows; 41 and 42 can share one glyph pass.

## Independence

`ux-reviewer` subagent dispatched by the owning Job. I saw the code at `71bfa01`, the Job's renders and the brief's lists of in-progress fixes and settled items, which I did not raise. I did not see the implementer's reasoning beyond code comments and commit messages.

## Resolution

Fixed in `80378b5`, and checked in [the batch 3 review](2026-12-10-voyage-slice-batch-3-implementation.md#fixes-35-to-45), which found 36 to 45 met and 35 partial at 360.

| Finding | Status | How |
|---|---|---|
| 35 | resolved | `80378b5` for 1440, 1024 and 768. `344a970` for 360: below 768 the project crumb is dropped, and the voyage crumb keeps at least about 96pt and shows at least 6 characters, with a test. Lead engineer checked the 360 render in both themes. |
| 36 to 45 | resolved | `80378b5`, met in the batch 3 review. Fix 44 left the wrapped heading starting with "·", raised as finding 58. |
