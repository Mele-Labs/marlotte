# Components

What Marlotte's shared component library holds today, what is planned, and what is specified but not built. Check here before building a button, dropdown, menu, card, chip, composer, popover, inspector, progress indicator or any other reusable control.
Their specimens are in [reference-index.md](reference-index.md#index-by-family). Marlotte has no app screen yet: every component below is drawn by a proof example and by the Design Lab.

## In the Design Lab

Each row is one entry of `CATALOGUE` in `crates/marlotte/src/design_lab/catalogue.rs`, in its order. The ids between the markers must equal `CATALOGUE`'s.
Render one with `cargo run -p marlotte --example design-lab -- --component ID --state STATE --shot PATH.png` ([ux-review.md](ux-review.md#evidence) gives the other flags).

<!-- catalogue-index: begin -->
| Id | Name | States | Source | Drawn by |
|---|---|---|---|---|
| `voyage-row` | Voyage row | rest, focused | `crates/marlotte/src/voyage_row_fixture.rs` | The interchange proof. It has no reference: the `voyage-row` crops show a Document row from the compact list, a different component, so its pairings are `none` |
| `block-wrapper` | Block wrapper | rest, selected, content-focused, inspecting | `crates/marlotte/src/plugin_host/page.rs` | The plugin proof |
| `shared-states` | Shared states | unavailable, disabled, offline, repair, loading, error | `crates/marlotte/src/shared_states.rs`, in the wrapper of `plugin_host/page.rs` | The plugin proof |
| `drag-resize` | Drag and resize | handle-focused, hover, grabbed, pointer-held, aimed, resizing, preview-move, preview-copy, placeholder, copy-unavailable, column-aimed | `crates/marlotte/src/plugin_host/page.rs` | The plugin proof |
| `crew-avatar` | Crew avatar | neutral, thinking, working | `crates/marlotte/src/theme_proof.rs`, `avatar` | The theme proof |
| `crew-portraits` | Crew portraits | window, sidebar, card, fallbacks, alignment | `crates/marlotte/src/design_lab/portraits.rs`, drawing `theme_proof.rs`'s `avatar` | The Design Lab only |
| `illustration-slot` | Illustration slot | voyage.atmosphere, workspace.empty | `crates/marlotte/src/theme_proof.rs`, `illustration` | The theme proof |
| `voyage-atmosphere` | Voyage atmosphere | banner, banner-safe-area, thumbnail, thumbnail-safe-area | `crates/marlotte/src/design_lab/illustrations.rs`, framing `theme_proof.rs`'s `illustration` | The Design Lab only |
| `nav-row` | Nav row | rest, hover, pressed, selected, focused, selected-focused, disabled | `crates/marlotte/src/voyage_slice/rows.rs`, `nav_row` | The Design Lab only |
| `plan-step-row` | Plan-step row | rest, running, selected, running-selected, focused, done, failed | `crates/marlotte/src/voyage_slice/rows.rs`, `plan_step_row` | The Design Lab only |
| `resource-row` | Resource row | rest, hover, focused | `crates/marlotte/src/voyage_slice/rows.rs`, `resource_row` | The Design Lab only |
| `toast` | Toast | shown, focused-undo, undone, dismissed | `crates/marlotte/src/toast.rs`, shown by `plugin_host/page.rs` after a move or copy | The plugin proof |
| `column-layout` | Column layout | rest, focused, split-4-8, split-8-4 | `crates/marlotte/src/plugin_host/page.rs`, its columns and `divider` | The plugin proof |
| `sidebar-shell` | Sidebar shell | rest, edge-focused, resizing, min, max, overlay | `crates/marlotte/src/voyage_slice/shell.rs`, `SidebarShell` | The Design Lab only |
| `top-bar` | Top bar | rest, toggle-focused, customising, more-open | `crates/marlotte/src/voyage_slice/shell.rs`, `top_bar` | The Design Lab only |
| `search-field` | Search field | disabled | `crates/marlotte/src/voyage_slice/shell.rs`, `search_field` | The Design Lab only |
| `keycap` | Keycap | field, filled | `crates/marlotte/src/shared_states.rs`, `keycap`: the keys a control answers to, `mono-sm` in a hairline box, in the ink and edge roles of what it sits on. The search field's ⌘K and ⌘↵ on the action card's Approve and Retry. Left out below `keycaps_hidden_below` (768) | The Design Lab only |
| `voyage-header` | Voyage header | rest | `crates/marlotte/src/voyage_slice/shell.rs`, `voyage_header` | The Design Lab only |
| `presence-card` | Presence card | none, idle, working, waiting, offline | `crates/marlotte/src/voyage_slice/shell.rs`, `presence_card`, driven by `crew.presence`. It has no tier-2 specimen: its layout is 10B's, in shared tokens, with `crew-avatar` at 32pt | The Design Lab only |
| `tooltip` | Tooltip | disabled-reason, full-title | `crates/marlotte/src/shared_states.rs`, `tip`, `with_tip` and `focus_tip` | The Design Lab only |
| `menu` | Menu | open, item-focused | `crates/marlotte/src/shared_states.rs`, `menu` and `menu_below`: an action menu, as the top bar's More opens it. It is not the channel select | The Design Lab only |
| `glyphs` | Glyphs | places, status, controls, areas | `crates/marlotte/src/glyphs.rs`, `glyph`: 12×12 at a 1.5pt stroke | The Design Lab only |
| `live-output` | Live output | none, queued, executing, streaming, paused, focused, interrupted, reconnecting, resumed, gap, unresolved | `crates/marlotte/src/voyage_slice/live.rs`, `live_output` and `Follow`, driven by `run.*` and the feed's connection. The elapsed count ticks beside the status as a timer, out of the status's name. Lines on `code-surface` in the `code-*` inks; Fieldnotes renders are provisional until [`code-output-inks`](design-ledger.md#code-output-inks) is ruled | The Design Lab only |
| `run-receipt` | Run receipt | complete, failed, cancelled, evidence-saved | `crates/marlotte/src/voyage_slice/live.rs`, `run_receipt`, driven by `run.finished`, `run.cancelled` and `evidence.recorded` | The Design Lab only |
| `action-card` | Action card | requested, focused, pressed, sending, approved, stale, refused, offline, replayed | `crates/marlotte/src/voyage_slice/live.rs`, `action_card`, driven by `approval.*` and the approve call's reply. ⌘↵ approves, shown as a `keycap` from 768, and the press reads "Approving…" at once, at Approve's width. Retry takes Approve's place, Filled. Once Approve goes or is disabled the card holds focus, named by its new state; `hold_card_focus` moves it there. Open Sitting is disabled. A number keeps to the word before it, as "rev 4" | The Design Lab only |
| `action-card` (authority) | Action card, authority variant | asked, scope, saving, rule failed, sending, sent, allowed, always, rule removed, denied, closed, changed, unknown | Not built. Specified by [`crew-permission-in-conversation`](design-ledger.md#crew-permission-in-conversation) (v29, accepted) under DP-6: Deny, Allow once and Always allow… at equal weight, nothing pre-selected, no ⌘↵ and no keycap. Always allow… opens whole-word scope choices in the card, narrowest selected, before anything is granted; the rule is for that role only. Pressing disables the answers. The outcome line takes focus and names what happened; there is no receipt, because the Engine records nothing for the answer. It never holds a role claim: those are approved in Needs you (enrollment record §8.10) | The v29 mock only |
| `inspector-panel` | Inspector panel | open, custom-height, segment-focused, shared-source | `crates/marlotte/src/inspector.rs`, `inspector_panel` and `inspector_section`, filled by `plugin_host/page.rs`: Layout & Placement (column, width on the grid, height with its presets), Source binding where another view shares the block's source (ledger v16 D4), and the block. Beside the blocks from `content_min_width` + `inspector_width` of page, as `layout_at` says; a sheet with Close at its top left below that. The header is the "Inspector" eyebrow with "Selected" at its right, the title under them. Beside it, the page stacks its columns where the width left for them is under `columns_stack_below`. Closing returns focus to the control that opened it | The plugin proof |
| `segmented-control` | Segmented control | chosen, none, focused, disabled | `crates/marlotte/src/shared_states.rs`, `segmented` and `Segment`: the inspector's height presets. None shows chosen where the value is none of them. One tab stop, the chosen choice or else the first usable one; the arrow keys move focus among the usable choices, wrapping, and Space, Return or a press chooses. One out of bounds is inert in the disabled look, as a disabled button, with its reason. The group sits out by a choice's padding, so its words line up with the field names above | The plugin proof |
| `lab-toolbar` | Lab toolbar | preview, compare, changed, focused | `crates/marlotte/src/design_lab/chrome.rs`, `toolbar`: the review's view controls at the start (State and Width, or Side by side / Stacked and State in Compare), then This preview and Full canvas, ⇧⌘F. State and Width are `popup_button`s that open the shared `menu` below them | The Design Lab only |
| `this-preview` | This preview | follows-app, changed, pinned | `crates/marlotte/src/design_lab/chrome.rs`, `this_preview_button` and `preview_panel`: one tab stop whose words are what the preview changes from the app, then "This preview". Its popover sets the Lab's appearance, crew pack, character art, illustrations and Reduce Motion, each a segmented control whose first choice follows the app, and never changes the app's own. Compare pins the appearance to the reference's where only that one has a reference. Escape closes it and focus returns to the button | The Design Lab only |
| `mode-switch` | Mode switch | preview, compare, focused | `crates/marlotte/src/design_lab/chrome.rs`, `mode_switch` and `Mode`: Preview, Compare, States and Specification as a `segmented` control, one tab stop | The Design Lab only |
| `tree-row` | Tree row | area, area-unavailable, family, family-open, entry, selected, cursor | `crates/marlotte/src/design_lab/chrome.rs`, `tree_row` and `TreeItem`: a row of the Lab's sidebar tree. The tree is one tab stop, so the row the arrows are on draws the ring inside itself. An area shows its glyph, and one not in this build is inert with its reason; a family shows its chevron and count, with its full name as its tooltip | The Design Lab only |
<!-- catalogue-index: end -->

## Shared helpers

Small controls and plumbing the components above share. Use these rather than drawing your own.

| Helper | Source | What it gives |
|---|---|---|
| `button`, `Look`, `widest_of` | `crates/marlotte/src/shared_states.rs` | A host button in a look (Filled, Accent, Quiet, Recessed, Open, On, Disabled), with its focus ring when focused. `widest_of` holds a button as wide as its widest words, so changing words move nothing beside it |
| `unusable_button` | `crates/marlotte/src/shared_states.rs` | A recessed button the person can't press yet, with no tab stop, whose description says why |
| `disabled_button` | `crates/marlotte/src/shared_states.rs` | A button of any kind, such as Accent, in its disabled state: `disabled-surface` and `disabled-ink`, no tab stop, and a description that says why |
| `chip`, `state_chip`, `ink_on` | `crates/marlotte/src/shared_states.rs` | A status chip in a role and its ink pair; a block state's chip |
| `ring`, `ring_around` | `crates/marlotte/src/shared_states.rs` | The focus ring at the registry's width and offset ([`focus-ring-offset`](design-ledger.md#entries)), concentric with a `radius-sm` control, or with the radius `ring_around` is given |
| `tab_root` | `crates/marlotte/src/shared_states.rs` | Tab and Shift-Tab through a window's tab stops in drawn order |
| `state_body`, `State`, `Outcome` | `crates/marlotte/src/shared_states.rs` | A block's shared state, its copy and recovery buttons, drawn in the content slot |
| `icon_button` | `crates/marlotte/src/shared_states.rs` | A square compact button that shows a glyph, such as ☰ |
| `inert`, `with_tip`, `focus_tip`, `tip` | `crates/marlotte/src/shared_states.rs` | A control that can't be used: no tab stop, marked disabled on its AccessKit node, its reason in its description and the shared tooltip. The tooltip alone, on hover or under a focused control |
| `segmented`, `Segment` | `crates/marlotte/src/shared_states.rs` | A row of choices, one drawn chosen on `selection`, as `segmented-control` above |
| `inspector_panel`, `inspector_section`, `field_row`, `field_stacked`, `field_note` | `crates/marlotte/src/inspector.rs` | The inspector's panel or sheet, its header and Close, its sections on `elevated`, and the name and value lines inside them |
| `menu`, `menu_below`, `MenuItem`, `dismiss_layer`, `open_floating`, `closed_floating` | `crates/marlotte/src/shared_states.rs` | The shared action menu on the flat `elevated` fill with a divider edge, under the button that opens it; a press outside closes it. Only one menu or popover is open at a time: `open_floating` closes any other, and the new one takes focus |
| `glyph`, `Glyph` | `crates/marlotte/src/glyphs.rs` | A place, control or status glyph, 12×12 at a 1.5pt stroke |
| `labelled`, `labelled_disabled`, `label_root`, `note`, `cover`, `kept` | `crates/marlotte/src/labels.rs` | Accessible role and name for VoiceOver, recorded in the `LabelBook` that tests and walks read |

## Planned

| Component | Status | Owner |
|---|---|---|
| Build strip | Built for the desktop app, awaiting UX review | `workspace/browser/updates.ts`, `strip`: the row at the foot of the sidebar. `workspace/tools/update-press.cjs` presses it |
| Update popover | Built for the desktop app with Build history, awaiting UX review | `workspace/browser/updates.ts`, over the updater's own states |
| Card, and the sheet it opens in | Built for the desktop app, awaiting UX review | `workspace/components/card.ts`, `cardHTML`: a face and who, a title, a line or two, full-width choices that each say what follows, and plain-word actions. It stands in a page as it is. `workspace/browser/sheet.ts`, `openSheet`, puts one beside its row on the Mac and at the bottom of a phone, with focus, Escape, a press outside and a drag down. Styles in `workspace/blocks/card.css` |
| Face row | Built for the desktop app, awaiting UX review | `workspace/components/face-row.ts`, `faceRow`: a face, a title that wraps, one quiet line and who at the right on the Mac. The whole row is one press. Next on a Voyage's overview and Follow-ups both use it. Styles in `workspace/blocks/facerow.css` |
| Step card | Built for the desktop app, awaiting UX review | `workspace/components/now-card.ts`, `stepCard`: who has the step, its title, one line, and a band that says how it stands and what can be pressed. A step at work, on hold, failed, stopped or ready to start has it, and so has a result or a question that waits for the owner. A step that needs the owner is under Needs you and nowhere else on the overview. The next step has it too when nothing else is going on. `mateCard` and `doneCard` are First mate's own: no plan yet, a plan to read, questions to answer, and everything accepted. Styles in `workspace/blocks/nowcard.css` |
| Shared dropdown (the channel select) | In progress | Shared Updater Components Job (paused) |
| Preview lifecycle | In progress | Shared Updater Components Job (paused) |
| Feedback composer | In progress | Shared Updater Components Job (paused) |
| Screenshots | In progress | Shared Updater Components Job (paused) |

The updater components follow [amendment §19 to §21](editorial-restraint-amendment.md#19-application-update-and-preview-experience): Preview build, never Job preview. Their reviewed sketches predate it.

The others are not on a branch yet. Don't build a competing version; ask the owning Job, or the design system owner ([ux-review-workflow.md](ux-review-workflow.md#who-owns-what)).

## Specified, not built

Alert, badge, button, card, dropdown menu, input field, list, tabs, typography and action card have reference specimens. Beyond the block wrapper, the Voyage row, the Voyage slice's action card and the helpers above, none is built natively. [reference-index.md](reference-index.md#the-ten-missing-component-sheets) maps each to its specimen and the work it still needs; the alert reference is Partial.

## Adding a component

In the same commit:

1. Add an `Entry` to `CATALOGUE` with its id, name, every state, its specimens and a `mount` that draws it as production code does.
2. Add its row to the table above, between the markers.
3. Render each state in Midnight and Fieldnotes with `--shot`.

A new shared component needs a UX review ([ux-review-workflow.md](ux-review-workflow.md#when-a-review-is-required)).
