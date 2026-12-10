# UX review: voyage-slice, proposal

| | |
|---|---|
| Date | 2026-12-10 |
| Stage | `proposal` |
| Owning Job | Armada session `3cffcbec` |
| Build | Branch `armada/session-3cffcbec` at `78feb55`. Nothing of the slice is built. The plugin host proof (`crates/marlotte/src/plugin_host/page.rs`) and the theme proof are the nearest native code. |
| Reviewer | Separate Armada Job `08b5532d` |
| Input | The brief `voyage-slice-review-brief.md` and the proposal `design-system-v1-implementation-assessment.html` ("The sequence", "Why the Voyage workspace first", "Where I push back", "Decisions"), both in session `3cffcbec`'s job-scratch folder |

## Summary

10B is the right first slice, and the proposal's five pushbacks are sound: it covers plan steps, a live result, the First mate, resizing and the inspector. It can't yet be built "from shared components only", because most of what 10B draws has no shared component (sidebar, top bar, plan-step rows, live output and receipt, action card, toast, column layout, drag preview). Several behaviours also rest on decisions nobody has made (toast behaviour, drag-preview elevation, copy for a live block, widths below 1440), so those components and rulings have to come before the composition.

## Verdict

Design decision required

## Findings

### UXR-20261210-voyage-slice-1: Most of 10B has no shared component, so "built from shared components only" can't hold yet

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | The whole 10B workspace. Existing ids: `voyage-row`, `block-wrapper`, `shared-states`, `drag-resize`, `crew-avatar`, `illustration-slot` |
| Issue | The slice promises to compose only shared components. The `CATALOGUE` covers the block wrapper, drag and resize handles, shared states, the crew avatar and the illustration slot. These 10B parts have no component: the sidebar shell and its nav rows (Project Home, Voyages 3, ...); the top bar with breadcrumb, "Search & commands ⌘K", "Customize blocks" and "Delegate Step"; the project switcher; plan-step rows with status and "Assigned:"; the linked-resource row with Inspect; the live output stream and its receipt; the First mate note as an action card ("Approve Step 2", "Open Sitting"); the toast; the two-column layout and its divider; the drag preview with its Copy badge and the refused-drop state. `components.md` lists alert, badge, button, card, dropdown menu, input field, list, tabs and action card as specified but not built. |
| Evidence | `docs/design/components.md` (CATALOGUE rows and "Specified, not built"); `crates/marlotte/design/reference/rendered/workspace-10b.midnight.png` and `workspace-10b.fieldnotes.png` |
| Authority | `principles.md`, Shared design system: features use shared components only, each registered in the Design Lab (step 1, owner direction). `ux-review-workflow.md`: a new shared component is always substantial and gets its own review. |
| User impact | If the slice builds these parts inline, the first screen people see sets one-off conventions that every later surface either copies or contradicts. Sidebar rows, toasts and action cards then have to be redone across features. |
| Correction | Add a step before the slice: build each missing component from its tier-2 specimen (Collection rows, Nav shell, Action cards, Live streaming study 3, Spatial 05 drop targets and handles). Register each in `CATALOGUE` with its states in both themes, add it to `components.md`, and get it a component review. Then compose 10B from them. Several can share one review if they are proposed together. |
| Acceptance criteria | Every element of 10B maps to a `CATALOGUE` id in the slice's review input. The slice's diff adds no view code outside those components except layout composition. Each new component has a review record. |
| Design system gap | No (first seen) |

### UXR-20261210-voyage-slice-2: The undoable toast has content but no approved behaviour

| | |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Placement toast (no component yet) |
| Issue | The Spatial 05 drop-target specimen gives the toast's words: "Moved “Design Tokens Sync” to Side Column · Undo ⌘Z". It gives nothing else. Missing: how long it stays, how it is dismissed, where it sits, whether focus can reach its Undo, how it is announced, and what happens to it after a second move or after ⌘Z. Today a landed move is announced through a `Role::Status` live region ("Moved {title} to position N of M"), and ⌘Z undoes silently. |
| Evidence | `accepted_05_spatial_drop_targets_modifiers_placement_lifecycle/code.html` (lifecycle "4 · Placed"); `crates/marlotte/src/plugin_host/page.rs` (Edit undo stack, status announcement) |
| Authority | `authority.md`, "When a decision is missing": general alert anatomy and dismiss behaviour (alert reference Partial). Tier-2 specimen for content, step 2. |
| User impact | A toast that vanishes before a keyboard or VoiceOver user can reach Undo turns an undoable action into one that only pointer users can undo. One that stays and stacks covers the workspace. |
| Correction | Ask the owner to rule on D1 (toast behaviour timing, dismissal, focus reachability, announcement, stacking, relation to ⌘Z) as a ledger entry, then build the toast as a shared component. Keep the existing status announcement as the screen-reader path. |
| Acceptance criteria | A ledger entry covers each item above. The shared toast's Lab states include shown, focused Undo, undone and dismissed in both themes. A test shows ⌘Z and the toast's Undo reverse the same edit once. |
| Design system gap | No |

### UXR-20261210-voyage-slice-3: The drag preview needs an elevation that no token gives

| | |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Drag preview (`drag-resize` today draws only the held ring and the insertion line) |
| Issue | The slice lists a preview that follows the pointer. The accepted_05 specimens do draw one: the drag-handles specimen lifts it with `shadow-2xl` and `rotate-1`, and the drop-target specimen uses `shadow-lg`. R03 is flat with no drop shadows, so the specimen's look can't be taken as drawn (`reference-index.md`, conflict D). The built page draws a `held_ring` on the block where it sat and an `INSERTION` line with "insert here". It has no preview, and no placeholder separate from the held card. |
| Evidence | `crates/marlotte/src/plugin_host/page.rs` (`held_ring`, `INSERTION`, `destination()`); `accepted_05_spatial_drag_handles_previews_insertion_indicators` (`shadow-2xl`, `rotate-1`) and `accepted_05_spatial_drop_targets_modifiers_placement_lifecycle` (`shadow-lg`) |
| Authority | `authority.md`, "When a decision is missing": "An elevation token for the drag preview: none exists" (`reference-index.md`, conflict D) |
| User impact | Without a clear preview, a person dragging a block can't tell what they carry or whether it is a move or a copy. Separating the preview from the placeholder is what makes the gesture readable. |
| Correction | Get a ruling on missing decision D2 below, then add the preview, its Move/Copy badge and the placeholder to `drag-resize` as states. |
| Acceptance criteria | A ledger entry names the treatment. `drag-resize` gains `preview-move`, `preview-copy`, `placeholder` and `refused` states, rendered in both themes. The contrast test covers the preview's edge against both surfaces. |
| Design system gap | No |

### UXR-20261210-voyage-slice-4: The column split doesn't follow the tier-2 grid, and the keyboard path between columns is unspecified

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Two-column workspace layout and column divider (no component yet) |
| Issue | 10B labels the left column "W: 55%" and the inspector "Column Left (55%)". The keyboard reorder and resize specimen snaps horizontal resize to 4, 6, 8 or 12 of 12 columns with ⌥←/⌥→, and the nav shell uses 8/4 or 7/5. 55% isn't on that grid. The built page is a single column: its export writes `"column": "main"`, and `destination()` aims by y only. The slice's list never mentions columns, but the proposal names "a resizable two-column layout" as its reason for choosing 10B. The drop-target specimen moves a block to "Side Column", so moving between columns by pointer is specified. Moving between columns by keyboard is not. |
| Evidence | `workspace-10b.*.png`; `accepted_05_keyboard_reordering_resize_handles` ("Snaps to 4, 6, 8, or 12 grid columns · ⌥← / ⌥→"); `crates/marlotte/src/plugin_host/page.rs` (`placement`, `destination()`) |
| Authority | Tier-2 keyboard and resize specimen and Nav shell, step 2, which override the tier-4 composition (step 3, layout and content only) |
| User impact | A divider that drags freely to 55% but steps by grid columns from the keyboard gives two people two different layouts for the same action. A block that only the pointer can move between columns breaks keyboard parity. |
| Correction | Put the column split on the 12-column grid (7/5 is closest to 10B), with pointer and keyboard landing on the same values. Name columns in the slice's scope. Ask the owner how the keyboard moves a held block between columns (D3). |
| Acceptance criteria | The slice's input states the column model and the keyboard move between columns. A test like `pointer_and_keyboard_moves_land_on_the_same_place_with_one_undo_entry_each` covers moves and column resizes between columns. |
| Design system gap | No |

### UXR-20261210-voyage-slice-5: Copy by Option-drag has no meaning yet for a live block, and no keyboard equivalent

| | |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | `drag-resize`, block placement |
| Issue | The drop-target specimen says Copy (hold ⌥) "Duplicates into target", drawn on a plain item. 10B's blocks are live: "Live Verification" streams, and the plan block is bound to `voyage://v-04/plan`. Nothing says whether a copy shares the binding, takes a new identity, restarts a stream, or keeps the source's size and plugin state. No keyboard path to copy is specified. The built page has no copy and no refused drop. |
| Evidence | Spatial 05 drop targets ("Copy (Hold ⌥) Duplicates into target"; "Invalid destination ... ∅ Blocked"); 10B inspector "Source binding"; `crates/marlotte/src/plugin_host/page.rs` (`Gesture::Move` and `Gesture::Resize` only) |
| Authority | Tier-2 specimen for the gesture, step 2. Its meaning for live and plugin blocks is missing, so `authority.md`, "When a decision is missing", applies. |
| User impact | A person who copies a live block expects either a second view of the same thing or an independent one. Getting it wrong duplicates running work, or shows two blocks that silently disagree. |
| Correction | Ask the owner what a copied live or plugin block is, and which placements refuse a copy (D4). Add a keyboard copy, such as ⌥ held with Space, so copying doesn't need a pointer. Otherwise take copy out of the slice until it is decided. |
| Acceptance criteria | A ledger entry defines copy for live and plugin blocks and the refused cases. Tests cover copy by pointer and keyboard with one undo entry, and a refused drop that leaves the page and undo stack unchanged. |
| Design system gap | No |

### UXR-20261210-voyage-slice-6: The live result and its receipt aren't mapped to runtime states

| | |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Live Verification block; First mate note ("Approve Step 2"); plan step status |
| Issue | "Live result turning into a receipt" names no events. 10B shows "Streaming · 4.2s" with ok/ok/running lines, and a "Running" step. The proposal doesn't say which Fleet events drive pending, accepted, executing, streaming, complete, failed, cancelled and reconnecting, or what the block shows on a gap when it resumes. "Approve Step 2" has no pending or confirmed state, and nothing covers an approval that has gone stale. Streaming study 3 draws interrupted and reconnecting, then a durable receipt. |
| Evidence | Proposal (no event map); `docs/contracts/fleet.md` (subscriber resumes from a cursor, replay keeps IDs, unresolved outcomes surface; no event-to-UI map); Live streaming study 3 |
| Authority | `principles.md`, Human-centered agent activity: distinguish local acknowledgment, pending dispatch, Fleet acceptance, execution, streaming, completion, failure, cancellation, reconnection and human input, with no fabricated progress (step 1, owner direction). Streaming study 3, step 2. |
| User impact | If "4.2s" or "Running" comes from a local timer rather than Fleet, the screen can say work is running when it has stopped. An approval pressed twice, or pressed after the step moved on, can act on the wrong state. |
| Correction | Before building the stream and receipt components, write the map from Fleet events to each state they draw, including resume after a gap and a stale approval. Draw every state in the Lab. If the slice runs on fixtures, label it so and keep the same map. |
| Acceptance criteria | The slice's input has the event-to-state table. Lab states exist for pending, streaming, interrupted, reconnecting, complete, failed and cancelled, plus approval pending, confirmed and stale. A test replays an event log into the block and reads each state. |
| Design system gap | No |

### UXR-20261210-voyage-slice-7: Nothing says what the workspace does below 1440, and the sidebar's limits and collapse are undefined

| | |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Workspace shell: sidebar, columns, inspector |
| Issue | The plan settles a 240 default saved as a preference within host limits, and screenshots at 1440×900 and the Lab's narrower widths (1024, 768, 360). It doesn't say what the layout does at those widths, and design has no 10A layout below 1024 (already queued). Sidebar 240, two columns with a 24pt gutter, and the 360 inspector need roughly 1100pt. The page makes the inspector a sheet when `width < inspector_width + narrow_min_width`, which leaves out the sidebar. The slice makes sidebar width a preference "within host limits", but registry v1 has only `sidebar_width` 240, with no minimum, maximum or store. R03 calls the sidebar collapsible, and no collapse behaviour is specified. |
| Evidence | `crates/marlotte/design/registry/v1.json` (`host.layout`); `crates/marlotte/src/plugin_host/page.rs` (sheet threshold); proposal, pushback 4; validation_05 (360 pane) |
| Authority | `ux-review.md`, H (supported widths 1440, 1024, 768, 360); R03 sidebar preference, step 1 |
| User impact | At 1024, a common laptop window, the workspace either squeezes columns under their minimum or clips the inspector. A sidebar dragged wide with no limit takes the room the work needs. |
| Correction | Ask the owner (D5) for the sidebar's minimum, maximum and collapse behaviour, and what the workspace does at 1024, 768 and 360 (stack the columns, collapse the sidebar, inspector as sheet). Then add the registry roles and count the sidebar in the sheet threshold. |
| Acceptance criteria | A ledger entry and registry roles define sidebar bounds and collapse. `--shot` renders exist at 1440, 1024, 768 and 360 in both themes. A test shows the inspector becomes a sheet when the sidebar plus content plus inspector won't fit, and that the saved width is clamped and kept. |
| Design system gap | No |

### UXR-20261210-voyage-slice-8: The slice draws two states whose ledger questions are still open and not queued

| | |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Sidebar selected nav row ("Voyages"); Live Verification output on Fieldnotes |
| Issue | 10B's selected nav row sits on `sidebar`, where Fieldnotes `selection` read 1.01:1. The engineering proposal `fieldnotes-state-surfaces` (new `selection-edge`) is open, and no component draws it yet. The live output's ok, running and failed lines sit on Fieldnotes `code-surface`, where the status inks read 2.09 to 2.59. `code-output-inks` is open. Neither is on the checkpoint list the brief gives (error chip tone, Midnight hover, Fieldnotes wrapper header, block heights for keyboard resize, control borders on hover and selection fills). 10B-FN itself is a review candidate. |
| Evidence | `docs/design/design-ledger.md`, version 6 entries and their status rows; `workspace-10b.fieldnotes.png` |
| Authority | Ledger `fieldnotes-state-surfaces` and `code-output-inks` (open-question); `addendum-01` (10B-FN a review candidate, ranking as a composition, step 3) |
| User impact | In Fieldnotes the selected nav row and the status of a live result are the two things a person scans for, and as drawn today both are unreadable. |
| Correction | Settled by the owning Job on 2026-12-10: both join the engineering-to-design checkpoint (plan task #24). Until design rules, the slice draws these two surfaces with the engineering proposals and marks its Fieldnotes renders provisional. |
| Acceptance criteria | Both entries are ruled on, or the slice's input lists them as provisional. The contrast test covers `selection-edge` on `sidebar` and each code ink on `code-surface`. |
| Design system gap | No |

### UXR-20261210-voyage-slice-9: The atmosphere slot isn't used in 10B, and the proposal's reason for collapsing it is out of date

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | `illustration-slot` `voyage.atmosphere` |
| Issue | The slice says "empty atmosphere slot collapsed", and pushback 5 says the slot collapses until the asset arrives. The asset has since shipped as `voyage-midnight` and `voyage-fieldnotes`, and each theme follows its pack by default. A slot placed in the workspace would therefore draw the banner. The approved ledger says the asset is not used in 10B. |
| Evidence | Ledger `voyage-atmosphere-asset` ("Not used in 10B") and `voyage-atmosphere-art`; proposal, pushback 5 |
| Authority | Ledger `voyage-atmosphere-asset`, approved, step 1 |
| User impact | If the slot is placed and left to collapse, the banner appears in the workspace as soon as the default pack loads, and pushes the blocks down without anyone choosing it. |
| Correction | Leave the slot out of the 10B composition entirely, and update pushback 5 to say the asset has arrived. |
| Acceptance criteria | The slice places no `voyage.atmosphere` slot, and a render with the default packs shows none. |
| Design system gap | No |

### UXR-20261210-voyage-slice-10: Height presets need defining for content-sized blocks

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `drag-resize` (vertical resize), block inspector |
| Issue | The 10B blocks are sized by content (266, 130, 158 and 192 pt in Midnight) and land on none of 160, 280 or 440. Keyboard resize steps 4pt with Home and End, with no ⌥↑/⌥↓ preset steps. The keyboard question is already queued as "block heights for keyboard resize". What isn't stated is that a new block starts at its content height and the presets are only offered. |
| Evidence | `workspace-10b.*.png`; `crates/marlotte/src/plugin_proof/tests.rs` (`resize_is_continuous_kept_to_the_kinds_bounds_and_one_entry_per_drag`); keyboard resize specimen (⌥↑/⌥↓ Compact, Standard, Tall) |
| Authority | Ledger `block-height-presets`, provisional until native validation, step 1. The slice is that validation. |
| User impact | If blocks start on a preset, short content leaves empty space and long content scrolls inside a card that should have grown. |
| Correction | State in the slice that content height is the default and the presets are choices in the inspector and on ⌥↑/⌥↓. Leave the keyboard step to the queued question. |
| Acceptance criteria | The slice's input says how presets are offered. A test shows a preset choice and a continuous drag each add one undo entry, and that a user-set height survives a theme switch. |
| Design system gap | No |

### UXR-20261210-voyage-slice-11: The running plan step is drawn as if it were selected

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Plan-step row (no component yet) |
| Issue | 10B draws step 2 ("Running") with the selection fill and a primary border, the same treatment as a selected row. In Fieldnotes the border is `primary/40`, which reads 2.31:1 against the card and is an opacity R03 forbids. Running and selected need to be told apart: a person can select a waiting step while step 2 runs. |
| Evidence | `workspace-10b.midnight.png`, `workspace-10b.fieldnotes.png`, plan block |
| Authority | `principles.md`, Human-centered agent activity (execution as its own state), step 1; R03 (no opacity on state colours), step 1; ledger `control-roles-provisional` |
| User impact | The person can't tell whether the highlight means "this is running" or "this is what I picked", so the inspector's contents look unrelated to the row they clicked. |
| Correction | Draw running as a status (the shared `state_chip` execution ink, or a leading indicator) and keep the selection fill for selection. Build both into the plan-step row component. |
| Acceptance criteria | The row's Lab states include running, selected, and running plus selected, distinct in both themes and within the contrast test. |
| Design system gap | No |

### UXR-20261210-voyage-slice-12: Layout machinery sits in the everyday header

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Voyage header chips; block header "W: 55%" |
| Issue | The header shows "2 Columns" and "4 Live Blocks", and the plan block shows "W: 55%". These describe the layout, not the voyage. The inspector already has Layout & Placement. |
| Evidence | `workspace-10b.*.png` |
| Authority | `ux-review.md`, F (Above Deck and Below Deck); `principles.md` |
| User impact | The everyday surface reads like a layout editor. A person scanning the voyage's state sees counts of their own furniture first. |
| Correction | Show column and width only in Layout & Placement, or while "Customize blocks" is on. Use the header chips for voyage state, if they are needed at all. |
| Acceptance criteria | At rest the header and block headers show no layout values. They appear in the inspector and in customise mode. |
| Design system gap | No |

### UXR-20261210-voyage-slice-13: First mate presence has no runtime source or working pose

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | Sidebar footer "First mate · Active, Tracking Step 2 & PR #42"; `crew-avatar` |
| Issue | "Active" and "Tracking ..." need a source: which Fleet signal sets them, and what shows when the First mate is idle, offline or waiting for the person. The crew default is none, so the avatar is a monogram, and `thinking` and `working` draw neutral. Whether crew art moves (principle disagreement 1) is unresolved. Midnight's 10B draws the avatar blank. |
| Evidence | `workspace-10b.*.png`; `docs/design/components.md` (`crew-avatar` states); ledger `expedition-crew-portraits` |
| Authority | `principles.md`, Human-centered agent activity, step 1; `authority.md` principle disagreement 1 |
| User impact | Presence that says "Active" when the agent has stopped is exactly the fabricated progress the principles forbid. |
| Correction | Map presence to Fleet events alongside finding 6, with idle, working, waiting for you and offline. Draw the avatar's monogram in Midnight as the fallback chain requires. |
| Acceptance criteria | The event map covers presence. Lab renders of the footer exist for each presence state in both themes. |
| Design system gap | No |

### UXR-20261210-voyage-slice-14: The slice doesn't say which block is the plugin, or which chrome works

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | Slice scope |
| Issue | The slice names "a movable plugin block". 10B shows no plugin block (10D does), and the proposal doesn't say which 10B block is a plugin kind. It also doesn't say which chrome is live and which is drawn only: search, Customize blocks, Delegate Step, Linked Resources' Inspect, the project switcher and the nav rows. |
| Evidence | Proposal; `workspace-10b.*.png` |
| Authority | `ux-review-workflow.md`, The review input ("Limitations") |
| User impact | A control that is drawn but does nothing teaches the person it is broken. |
| Correction | List each 10B element as live, fixture or absent. Hide or disable (with the shared disabled state) anything that does nothing, and name the plugin block. |
| Acceptance criteria | The implementation review's input has that list. Every inert control renders the `shared-states` disabled state with a reason. |
| Design system gap | No |

## Shared component assessment

- Reused: `block-wrapper` (rest, selected, content-focused, inspecting), `drag-resize` (handle, hold, aim, resize), `shared-states`, `crew-avatar`, `voyage-row`, `illustration-slot` (only to place none, finding 9), and the helpers `button`, `chip`, `state_chip`, `ring`, `labelled`.
- Missing shared components: sidebar shell and nav row; top bar with breadcrumb; search field; project switcher (shared dropdown, paused in the Shared Updater Components Job); plan-step or task row (list, specified not built); resource row; live output stream and receipt; action card; toast; two-column layout and column divider; drag preview, placeholder, copy badge and refused drop (as `drag-resize` states). See finding 1.
- Bespoke where a shared one exists: None yet: nothing is built. The risk is in finding 1.

## Design decisions

- Existing approved requirements applied: `focus-ring-offset` (2pt offset; no composition draws focus); `drag-gutter-24` (24pt gutter, 20pt handle, 8pt resize minimum, so 10B's 6pt divider needs an 8pt hit area around a 1pt line, as pushback 1 says); `readable-muted-ink` (#8FA3B3, pushback 2); `voyage-atmosphere-asset` (not used in 10B, finding 9); `fieldnotes-card-header`; inspector width 360 from R03, not 10B's 340; tier-2 specimens over tier-4 compositions (`authority.md` precedence), which settles the column grid (finding 4).
- Proposed refinements (not approved until the owner says so): content height as the default with presets offered (finding 10); running drawn as a status and not as selection (finding 11); layout values moved out of the everyday header (finding 12); copy taken out of the slice if not decided in time (finding 5).
- New decisions needing the owner's approval: D1 to D5 below, each missing under `authority.md`, "When a decision is missing", so the verdict is "Design decision required". The pick is the reviewer's and is not approved. Already on the engineering-to-design checkpoint (plan task #24), by ledger id: `fieldnotes-state-surfaces` and `code-output-inks` (finding 8). Already queued, not re-raised: error chip tone, Midnight hover, Fieldnotes wrapper header, block heights for keyboard resize, control borders below 3:1 on hover and selection fills, and a 10A layout below 1024.

### D1: How the undo toast behaves after a move (finding 2)

Settled: an undoable toast after a move, worded as the accepted_05 drop-target specimen draws it ("Moved “…” to Side Column · Undo ⌘Z"). Missing: timing, placement, stacking, and what Undo restores.

| Option | Cost |
|---|---|
| **Pick.** It stays until the next placement, Escape or a click elsewhere, never on a timer. It sits bottom centre of the workspace, above the content. One toast at a time: a new move replaces it. Undo restores the block's place and size, the same single edit as ⌘Z. It is reachable by F6 or Tab after the page and announced once through the existing status region. | It covers part of the workspace until dismissed. It needs a focus path into a transient surface. |
| It hides after 5 s, or stays while hovered or focused. Otherwise the same as the pick. | Matches common Mac practice. A keyboard or VoiceOver user can lose Undo before reaching it, so ⌘Z must stay the guaranteed path. |
| No toast. Keep the status announcement and ⌘Z only. | Nothing new to build. It drops the tier-2 placement feedback and the plan's "undoable toast", so sighted pointer users get no visible confirmation. |

### D2: How the drag preview stands out from the page (finding 3)

The accepted_05 specimens draw the preview with `shadow-2xl` and `rotate-1` (`shadow-lg` on the drop-target sheet). R03 forbids drop shadows, and no elevation token exists (conflict D).

| Option | Cost |
|---|---|
| **Pick.** Flat lift: the preview takes the `elevated` fill with a 1pt `primary` edge at 3:1 or more against both surfaces, unrotated, and shows the Move or Copy badge. The origin shows a dashed placeholder at the block's size. | Keeps R03 flat. Adds one role pair per theme, and the contrast test has to cover it. It looks less lifted than the specimen. |
| An approved elevation token: one shadow role, used only by the drag preview. | Closest to the specimen. It is the first shadow in a flat system, and Fieldnotes and Midnight each need a value. |
| No floating preview: the block stays in place with the held ring, and only the insertion line and a pointer badge follow the pointer. | Least to build, close to today's page. The person can't see what they carry once the pointer is far from the origin, which fails the plan's "preview". |

### D3: How the keyboard moves a held block to the other column (finding 4)

accepted_05_keyboard_reordering_resize_handle_specs specifies Space to pick up, Up and Down to aim, Enter to drop, Escape to cancel, and ⌥←/⌥→ for column width. It doesn't specify moving between columns.

| Option | Cost |
|---|---|
| **Pick.** While held, ← and → move the aim to the same position in the next column (clamped to its end). The live region says "Column Right, position 2 of 3". | Mirrors Up and Down, so it's easy to learn. It needs a spec line, a test and an announcement string. ← and → mean nothing else while a block is held, so there's no clash. |
| A "Move to column…" item in the block's menu, then Up and Down to place it. | Easy to discover and to read. It's a second path that differs from the pointer gesture and takes more steps. |
| Moves within a column only. Changing column needs the pointer. | Nothing to build. It breaks keyboard parity, which the plan requires ("moves work by keyboard"). |

### D4: What a copy of a live or plugin block is (finding 5)

Settled: copy by Option-drag (accepted_05 drop targets, "Copy (Hold ⌥) Duplicates into target"). Missing: what the copy is.

| Option | Cost |
|---|---|
| **Pick.** A second live instance on the same source binding: same data, its own size, place and view settings, nothing re-run. A plugin that declares itself single-instance refuses the drop with the blocked state. Keyboard: ⌥ held with Space picks up a copy. | Nothing runs twice, and the two never disagree about data. It needs a per-plugin flag and the refused state. Changing the source in one changes it in both, which needs saying in the inspector. |
| A snapshot: a static copy of what the block shows now, labelled with its time. | Safe and simple. It isn't live, so it reads as a stale twin of the original next to it. |
| A link, the specimen's ⌘⌥ gesture, so ⌥ becomes a full duplicate with its own binding. | Clear meanings for both gestures. A full duplicate can start duplicate work, and it brings Link into the slice. |
| Leave copy out of the slice until this is ruled. | Unblocks the slice. Option-drag does nothing yet, against the plan. |

### D5: What the sidebar and workspace do below 1440 (finding 7)

Settled: sidebar 240 by default, saved as a preference within host limits, and screenshots at 1440, 1024, 768 and 360. Missing: the layout at those widths and the host limits.

| Option | Cost |
|---|---|
| **Pick.** Sidebar drag limits 200 to 320. At 1440 there are two columns and an inline inspector. Below about 1100 the inspector becomes a sheet (counting the sidebar). Below 1024 the sidebar collapses to an overlay, restored by its toggle, keeping the saved width. At 768 and 360 the columns stack in reading order: left column first. | Readable at every Lab width. It needs registry roles for the limits and breakpoints, and four renders per theme. It waits on design's 10A layout below 1024. |
| Same columns at every width. The sidebar collapses below 1024, and the columns scroll sideways when they don't fit. | Less layout logic. Sideways scrolling of a workspace is poor on a Mac and hides the right column. |
| A fixed 240 sidebar with no collapse. Only the inspector adapts, becoming a sheet. | Least to build. It drops R03's collapsible sidebar, and at 768 and 360 the columns fall under their minimum. |

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Partly | The 10B Midnight (tier 4) and Fieldnotes (review candidate) reference renders, read | No native slice exists to switch live |
| Widths | No | | Only 1440 is specified; no renders at 1024, 768 or 360 exist (finding 7) |
| Interaction states | Partly | Specimens for the drop-target lifecycle and keyboard resize; `page.rs` for what is built | Preview, copy, refusal, toast and stream states don't exist yet |
| Contrast | Partly | Ledger values and the proposal's table (`fieldnotes-state-surfaces`, `code-output-inks`, `control-roles-provisional`) | `both_appearances_meet_the_contrast_minimums` was not run here; no new roles exist to test |
| Keyboard and focus | Partly | Test names in `crates/marlotte/src/plugin_proof/tests.rs` for move, resize, inspector focus and Tab order (read, not run) | Copy, moving between columns, the toast's Undo and the sidebar aren't specified or built |
| Names and roles | Partly | `labelled` calls in `page.rs` ("Move {title}", "Inspect {title}", "Resize {title}", "Inspector: {title}") | Names for components that don't exist yet |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | No slice motion exists. Ledger `motion-curves-and-durations` is provisional, and the proposal did not check curves. |

## Engineering handoff

1. Take D1 to D5 to the owner and design with the checkpoint set (plan task #24), which already holds `fieldnotes-state-surfaces` and `code-output-inks`. Hold findings 2, 3, 4 (keyboard between columns), 5 and 7 until he rules.
2. Write the Fleet event-to-state map for the live output, receipt, approval and First mate presence (findings 6, 13).
3. Build the missing shared components from their tier-2 specimens, register each in `CATALOGUE` with both themes, add each to `components.md`, and get each a component review (finding 1). Put the running and selected states in the plan-step row (finding 11).
4. Extend `drag-resize` with preview, placeholder, copy and refused states once finding 3 is ruled. Put the column split on the 12-column grid (finding 4).
5. Write the slice's scope as live, fixture or absent per element, and name the plugin block (finding 14). Leave the atmosphere slot out (finding 9). Move layout values to the inspector (finding 12). Default to content height (finding 10).
6. Compose 10B. For the implementation review, supply `--shot` renders at 1440, 1024, 768 and 360 in both themes and with `--reduce-motion`, plus the test run.

## Independence

Separate Armada Job (`08b5532d`), with its own session, slot and context, per `ux-review-workflow.md`, Dispatch, full independence. I saw the brief, the proposal page, the repository on `armada/session-3cffcbec` and the reference renders. I saw none of the implementing Job's conversation or reasoning beyond what the proposal page states.

## Resolution

Filled in by the owning Job, session 3cffcbec. The owner answered D1 to D4 in the quiz "Voyage slice", round 1, on 10 Dec 2026. The rulings are ledger version 16, `voyage-slice-rulings-2026-12-10`. He answered D5 in round 2 the same day. That ruling is ledger version 19, `voyage-slice-rulings-2026-12-10-round-2`.

| Finding | Status | Commit | What changed |
|---|---|---|---|
| UXR-20261210-voyage-slice-2 | resolved | | Resolved by ruling: ledger v16 `voyage-slice-rulings-2026-12-10`, D1. The owner chose the second option, not the reviewer's pick: the toast hides after 5 s and stays while hovered or focused. It sits at the bottom centre of the workspace, one at a time, and Undo restores place and size as the same single edit as ⌘Z, announced once through the status region. ⌘Z stays the guaranteed path. The toast itself is not built. |
| UXR-20261210-voyage-slice-3 | resolved | | Resolved by ruling: ledger v16 `voyage-slice-rulings-2026-12-10`, D2, the reviewer's pick. Flat lift: the `elevated` fill with a 1pt `primary` edge at 3:1 or more against both surfaces, unrotated, with the Move or Copy badge, and a dashed placeholder at the origin. No shadow token. Not built. Refined the same day by ledger v17, `drag-preview-flat-lift-spec`, the owner's ruling: flat lift is kept, with the actual block representation on an elevated surface, a semantic 1pt drag edge at 3:1 or more, no rotation, a compact Move/Copy indicator, the source placeholder kept and a clear insertion target. The preview follows the pointer with no easing or lag. The edge and the preview's separation are validated in both themes. A shadow only if native usability testing shows flat lift is not enough and a design amendment is approved. The edge pair reads 7.12:1 or more in both packs by calculation; the native validation is open. |
| UXR-20261210-voyage-slice-4 | resolved | | Resolved by ruling: ledger v16 `voyage-slice-rulings-2026-12-10`, D3, the reviewer's pick. While a block is held, ← and → move the aim to the same position in the next column, clamped to its end, announced as "Column Right, position 2 of 3". The finding's other correction, the split on the 12-column grid, is settled by the precedence in `authority.md` and is built with the slice. Not built. |
| UXR-20261210-voyage-slice-5 | resolved | | Resolved by ruling: ledger v16 `voyage-slice-rulings-2026-12-10`, D4, in the owner's own words, not one of the listed options. Option-drag makes a second live view of the same source, with a new block identity. It restarts and duplicates nothing, respects the plugin's multi-view capability, says before the drop when copying is unavailable, and shows the shared source in the inspector. Snapshots and source duplication are outside the first slice. ⌥ held with Space picks up a copy. Not built. |
| UXR-20261210-voyage-slice-7 | resolved | | Resolved by ruling: ledger v19 `voyage-slice-rulings-2026-12-10-round-2`, D5. The owner chose "Adapt in steps": the sidebar drags between 200 and 320, the inspector becomes a sheet below about 1100, the sidebar becomes an overlay below 1024 and keeps its saved width, and the columns stack at 768 and 360. He rejected "Same columns, scroll sideways" and "Fixed 240 sidebar". It needs breakpoint roles and four renders per theme, and it waits on design's 10A layout below 1024. The finding's acceptance criteria (the registry roles, the `--shot` renders at 1440, 1024, 768 and 360, and the sheet-threshold test that counts the sidebar) stay with the build. Not built. |

Finding 8 is answered in part, by the owner's ruling of 10 Dec 2026 in the picture takes "Fieldnotes selected row": ledger v20, `fieldnotes-selection-edge`. The selected nav row in Fieldnotes is the `selection` fill #D5E4D9 with a 1pt inset `selection-edge` outline (a reference to `primary` #2E5A44, 6.35:1 on `sidebar`) and a semibold label, so the 1.01:1 fill is no longer the only carrier. He rejected "Light fill, bold text only" and "Solid green fill, white text". Its other half, the status inks on `code-surface` (`code-output-inks`), is still open, so finding 8 stays `awaiting decision`. Its acceptance criterion that the contrast test covers `selection-edge` on `sidebar` stays with the build. Not built: no component draws the outline.

Still open: findings 1, 6 and 8 to 14. Finding 8 waits only on `code-output-inks`.
