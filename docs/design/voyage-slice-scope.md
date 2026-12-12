# Voyage slice scope (10B)

What the first Voyage slice builds, from which components, driven by what, and in which order. It answers steps 2 and 5 of the engineering handoff in the [Voyage slice proposal review](reviews/2026-12-10-voyage-slice-proposal.md#engineering-handoff), and is the review input for each component review and for the slice's implementation review.
Sources: the 10B renders (`crates/marlotte/design/reference/rendered/workspace-10b.midnight.png`, tier 4; `workspace-10b.fieldnotes.png`, review candidate), the approved implementation assessment, [components.md](components.md), [reference-index.md](reference-index.md), [principles.md](principles.md) and the ledger to [version 21](design-ledger.md#popover-divider-edge).

| | |
|---|---|
| Date | 2026-12-10 |
| Owning Job | Armada session `3cffcbec` |
| Findings it answers | 1 and 14 (element map), 6 and 13 (event map), 9 to 12 (engineering decisions) |
| Status | Engineering scope. Nothing here is a design ruling; where one is needed it is listed under [Needs a ruling](#needs-a-ruling). |
| Terminology | Copy follows [product-terminology.md](product-terminology.md): the interface says Engine, never Fleet. Fleet below names the service's protocol and code. Element 5's reason and the unresolved and stale copy were reworded on 10 Dec 2026 for the [editorial restraint amendment](editorial-restraint-amendment.md). |

## Element map

Every element of 10B, its `CATALOGUE` id, the tier-2 specimen it takes its look from, and what it is in the slice. Ids in **bold** are new and need adding to `CATALOGUE` and [components.md](components.md). Specimen names drop the `accepted_` prefix and `/code.html`.

| Slice | Means |
|---|---|
| live | Works in the slice: input, focus, keyboard, persistence |
| fixture | Drawn from fixture data or the fixture event script, never from a local timer or guess |
| disabled | Drawn with the `shared-states` disabled state and a reason, because nothing behind it exists yet (finding 14) |
| absent | Not drawn |

### Top bar and sidebar

> Amended by [A-004](../amendments/A-004-ship-terminology.md): the project switcher, "Project Home" and the project name are the Ship switcher, Ship Home and the Ship's name. The fixture copy below is unchanged until the slice is next built.

| # | Element | Id | Tier-2 specimen | Slice | Note |
|---|---|---|---|---|---|
| 1 | Top bar and breadcrumb "Marlotte / Marlotte Redesign / Voyage · GPUI Consolidation" | **`top-bar`** | `07_navigation_shell_drawer_two_zone_grid` (48px project bar) | fixture | Crumbs are text, not links: no other place exists in the build. |
| 2 | Sidebar toggle (☰) | `top-bar` part | `07_navigation_shell…` (drawer on ⌘\) | live | Collapses and restores the sidebar, also on ⌘\. |
| 3 | "Search & commands ⌘K" | **`search-field`** | `02_foundational_ui_primitives_sheet` §3 | disabled | "Search arrives with the command palette." |
| 4 | "Customize blocks" | `button` helper | `02_foundational…` §2 | live | Toggles customise mode: handles stay shown and block headers show width (decision 2). |
| 5 | "Delegate Step" | `button` helper, Accent | `02_foundational…` §2 | disabled | "Delegating isn't in this build." |
| 6 | Fixture marker (not in 10B) | `chip` helper | none | live | A "Fixture" chip in the top bar while the fixture feed drives the window, so nobody reads it as a real Fleet (finding 6). |
| 7 | Sidebar surface, width and resize edge | **`sidebar-shell`** | `07_navigation_shell…`; R03 collapsible 240 | live | Drags 200 to 320, saved as a preference (ledger v19). Overlay below 1024: see [Below 1024](#below-1024). |
| 8 | Project switcher "PROJECT Marlotte Redesign ⇕" | `dropdown` (planned, Shared Updater Components Job, paused) | `02_foundational…` §5 | absent as a control | The project name draws as a static label in the `sidebar-shell` header, with no chevron, until the shared dropdown lands. No competing dropdown is built. |
| 9 | Nav row "Voyages 3", selected | **`nav-row`** | `02_foundational…` §6; `03_collection_compact_list_rows` | live | Selected in Fieldnotes per ledger v20 (`selection` fill, 1pt `selection-edge`, semibold label). Count is fixture. |
| 10 | Nav rows "Project Home", "Skiffs 4", "Documents 6", "My tasks 5" | `nav-row` | as 9 | disabled | "Not in this build." Counts are fixture. |
| 11 | First mate presence footer "First mate · Active, Tracking Step 2 & PR #42" | **`presence-card`** | None at tier 2: anatomy from 10B (step 3), avatar from `crew-avatar` | fixture | Driven by the event script ([event map](#first-mate-presence)). Midnight draws the monogram, as the fallback chain requires (finding 13). |

### Voyage header and workspace

| # | Element | Id | Tier-2 specimen | Slice | Note |
|---|---|---|---|---|---|
| 12 | Eyebrow "VOYAGE · V-04 · GPUI CONSOLIDATION", title, rule | **`voyage-header`** | `02_foundational…` §1 | fixture | DC01 supersedes the decorative uppercase eyebrow ([`craftsmanship-v1`](design-ledger.md#craftsmanship-v1)): remove it where redundant, or set it in sentence case. The slice still draws it. |
| 13 | Chips "2 Columns", "4 Live Blocks" | none | none | absent | Decision 2. |
| 14 | Two columns and their divider ("W: 55%") | **`column-layout`** | `07_navigation_shell…` (12-column grid, 7/5); `05_keyboard_reordering_resize_handle_specs` (⌥←/⌥→) | live | Default 7/5. The split moves by whole grid columns, 4/8 to 8/4, and pointer and ⌥←/⌥→ land on the same splits (finding 4). 1pt line in an 8pt hit area ([`drag-gutter-24`](design-ledger.md#drag-gutter-24)). |
| 15 | Block frame, four blocks | `block-wrapper` | `03_extensible_host_wrapper_plugin_surfaces_study_a1`; `02_shared_interaction_states…study_c` | live | Header holds handle, title and source, and Host Actions (study A1). |
| 16 | Block header captions "W: 55%", "Durable refs", "Streaming · 4.2s", "14:22" | none | study A1 (no status caption in the header; reference-index inconsistency 5) | absent from the header | Width shows only in customise mode and the inspector. Stream status moves into `live-output`; the note's time into `action-card`. "Durable refs" is dropped. |
| 17 | ⋮⋮ gutter, hover, hold, aim, insertion line, resize | `drag-resize` (existing states) | `05_spatial_drag_handles_previews_insertion_indicators`; `05_keyboard_reordering…` | live | |
| 18 | Drag preview, placeholder, Move/Copy indicator, copy unavailable, aim in the other column | `drag-resize`, new states **`preview-move`**, **`preview-copy`**, **`placeholder`**, **`copy-unavailable`**, **`column-aimed`** | `05_spatial_drop_targets_modifiers_placement_lifecycle`, as ledger v16 and v17 amend it | live | Flat lift, no shadow, no rotation, locked to the pointer (v17). ← and → move the aim to the next column (v16 D3). Option-drag and ⌥ with Space make a second view (v16 D4). |
| 19 | Placement toast "Moved “…” to … · Undo ⌘Z" (not in 10B; the slice needs it) | **`toast`** | `05_spatial_drop_targets…` (words); ledger v16 D1 (behaviour) | live | |
| 20 | Atmosphere slot | `illustration-slot` | none | absent | Decision 1. |

### Blocks

| # | Element | Id | Tier-2 specimen | Slice | Note |
|---|---|---|---|---|---|
| 21 | Plan Steps & Dependencies block, host kind `voyage-plan`, bound to `voyage://v-04/plan` | `block-wrapper` | study A1 | live as a block, fixture content | |
| 22 | Plan-step rows: status glyph, title, "Assigned: … · …", status word | **`plan-step-row`** | `03_collection_compact_list_rows`; `02_foundational…` §7 status glyphs | live selection, focus and ↑/↓; fixture status | Running draws as a status, apart from selection (decision 4). |
| 23 | Linked Resources block, host kind `linked-resources` | `block-wrapper` | study A1 | live as a block, fixture content | |
| 24 | Resource row "pr/42 Tighten GPUI focus traversal … rev 3 · 12 files · Ready to land" | **`resource-row`** | `03_durable_resource_references_study_1` (compact card); `03_collection_compact_list_rows` | fixture, focusable | |
| 25 | Its "Inspect" button | `button` helper | `02_foundational…` §2 | disabled | "Reviews aren't in this build." |
| 26 | **The plugin block**: Live Verification | `block-wrapper` hosting plugin `fleet.checks`, kind `check-run` | study A1; `03_extensible_plugin_provider_states_study_a2` | live as a block | The one plugin block in the slice. `fleet.checks` already registers `check-run` in the plugin host proof (`crates/marlotte/design/fixtures/plugin-host/fleet-checks.json`). It moves, copies, resizes and inspects like any block, and turning the plugin off or failing it draws the shared state in place. Its manifest gains a multi-view flag, set on (v16 D4). The kind gains a `stream` field that the host draws with `live-output`, an additive extension of interchange version 1 like the media rule. |
| 27 | Output lines "+ test_… ok (8.0:1)", "⟳ … running" on the code surface | **`live-output`** | `04_live_streaming_results_study_3` | fixture | Fieldnotes inks provisional until [`code-output-inks`](design-ledger.md#code-output-inks) is ruled (finding 8). |
| 28 | The run's receipt (10B's end state, not drawn in 10B) | **`run-receipt`** | study 3 (durable receipt); `06_diffs_command_receipts_verification_ledger` | fixture | |
| 29 | First mate · Note block, host kind `crew-note` | `block-wrapper` | study A1 | live as a block, fixture content | |
| 30 | Note card: avatar, text, "Approve Step 2", "Open Sitting", time | **`action-card`** (specified, not built) | `04_action_card_native_macos_compact` (Esc, ⌘↵) | Approve: fixture-driven and live to press. Open Sitting: disabled | "Sittings aren't in this build." |
| 31 | Avatar in the note | `crew-avatar` | none | live | Monogram in both themes while the crew default is none. |

### Inspector

| # | Element | Id | Tier-2 specimen | Slice | Note |
|---|---|---|---|---|---|
| 32 | Inspector beside the blocks, or as a sheet, with header "INSPECTOR · <title> · Selected" | **`inspector-panel`**, taken out of `block-wrapper`'s `inspecting` into its own entry | study A1 (inspection); R03 width 360 | live | Today it lives inside `plugin_host/page.rs`. Extracting it gives it sections without a second inspector. |
| 33 | Layout & Placement: Column, Width, Height with presets | `inspector-panel` section; **`segmented-control`** for Compact, Standard, Tall | `07_navigation_shell…` (segmented views); `05_keyboard_reordering…` (preset names) | live | Decisions 2 and 3. |
| 34 | "Visibility · Pinned" | none | none | absent | Nothing defines what pinned does. |
| 35 | Source binding "voyage://v-04/plan · Auto-updates on Sitting completion" | `inspector-panel` section | ledger v16 D4 | fixture text; live shared-source line | A second view says it shares its source with the other view (v16 D4). |

The Design Lab also gains **`workspace-10b`**, the composition, so it renders with `--shot` like a component ([evidence](#evidence-for-the-implementation-review)).

## Fleet event-to-state map

Marlotte's Fleet is not built. A separate Job (`8b03ffe6`) is planning its first slice. So the slice runs every live state from a fixture event script with the shape the [Fleet contract](../contracts/fleet.md#observation-and-delivery) describes: ordered events with stable ids and a cursor, replay that keeps ids, a gap reported with current state and a resume cursor, a stale approval answered with the current state and the prior decision, and an unresolved outcome surfaced, not guessed.

| Piece | Path (new) |
|---|---|
| Fixture event script | `crates/marlotte/design/fixtures/voyage-slice/fleet-events.jsonl`: one event per line, `{ "id", "cursor", "at", "voyage", "type", … }`, with `mark` lines that name the Lab states |
| Workspace fixture | `crates/marlotte/design/fixtures/voyage-slice/workspace.json`: the four blocks, their kinds, columns and order |
| Feed | One feed interface the slice reads. The fixture player implements it now; Marlotte's Fleet client implements it later, with no change to the components. |

The event names, envelopes, the gap and the call and reply shapes are Fleet's, from `docs/fleet/api.md` on branch `armada/session-8b03ffe6` at commit `4b62476`; `crates/marlotte/src/fleet/wire.rs` holds them as types. The map from state to drawing is what the slice commits to; when Fleet's catalogue names its events, the feed maps them onto the same states. Connection states (interrupted, reconnecting) are the feed's own, not Fleet events: the script drives them with `fixture.disconnect` and `fixture.reconnect` lines. Commands the slice sends (approve) go to the fixture player, which answers from the script.

Two more script lines are the fixture's alone and never in the spec. `fixture.press` is the person pressing Approve (or Retry); the slice shows it at once and sends `approvals.approve` once the script moves past the next `mark`. `fixture.reply { op, reply }` answers the oldest open call of that op with a full reply and receipt; a call sent again with the same idempotency key gets the same reply. While disconnected the player holds events, and after a reconnect it replays them before the next line, unless that line is a `subscription.gap`, which it delivers in their place.

Times show as a UTC clock (`14:22`), read from Fleet's RFC 3339 times with no time-zone lookup. Provisional, until the slice has the person's time zone.

A test replays the script into the slice and reads each state below at its `mark` (finding 6 acceptance), for example `replaying_the_event_script_reaches_every_drawn_state`.

### Live output and receipt

| State | Driven by | Draws |
|---|---|---|
| none | No `run.*` event for the block | The block's empty state, "No check run yet" |
| queued | `run.accepted { run }` | "Queued". No clock. |
| executing | `run.started { run, started_at }` | "Running". Elapsed counts from Fleet's `started_at`. |
| streaming | `run.output { run, seq, check, result: running \| ok \| failed, text }` | Lines append in `seq` order; a later line for the same check updates it. "Streaming · elapsed". Follow and pause keep the reading position (study 3). |
| interrupted | Feed connection lost | Lines kept. "Interrupted · last update 14:22:05". The clock stops. |
| reconnecting | Feed resubscribing from its cursor | "Reconnecting…" |
| resumed | Replayed events after the cursor | Missed lines appended in order; an event id already seen is dropped. |
| gap | `subscription.gap { state, resume_cursor }` | A divider, "Some output wasn't kept. Showing the current state.", then the current state. No invented lines. |
| unresolved | `run.unresolved { run }` | "Outcome unknown · Checking". No pass or fail. |
| complete | `run.finished { run, outcome: passed, duration }` | `run-receipt`, passed: counts and Fleet's duration |
| failed | `run.finished { run, outcome: failed }` | `run-receipt`, failed checks first |
| cancelled | `run.cancelled { run, by }` | `run-receipt`, "Cancelled by …", partial output kept |
| evidence saved | `evidence.recorded { evidence, step, revision }` | The receipt's evidence link. Before it arrives the receipt says "Saving evidence…". |
| plugin off or failed | Plugin status, not the feed | The `shared-states` state in place; the block keeps its identity (already built) |

### Plan-step status

| State | Driven by | Draws |
|---|---|---|
| waiting, queued, running, done, failed, held | `step.updated { step, status, assignee, depends_on }` | The row's status glyph and word. Running comes only from this event, never from a selection or a local timer. |
| verified | `evidence.recorded` naming the step | "Verified" in the row's meta line |

### Approval action card

| State | Driven by | Draws |
|---|---|---|
| requested | `approval.requested { approval, step, revision }` | The card with "Approve Step 2" and "Open Sitting" |
| pressed | The person presses Approve or ⌘↵ (local acknowledgment, no event) | Pressed button at once; the card's buttons lock so it can't be sent twice |
| sending | The `approvals.approve { approval: "ap_…", revision }` call is out, no reply yet | "Approving…". Nothing claims success. |
| approved | `approval.recorded { approval, revision, by, at }` | A receipt line, "Approved by you · 14:23 · rev 3". Approve is gone. |
| stale | Reply error `stale_revision { current_revision, prior_decision: { decision, revision, by, at } }`, or `plan.revised` while requested | "Plan changed to rev 4. Approve returns with the new request." Approve disabled with that reason; the prior decision shown if there is one. |
| refused | Reply error `refused { reason }` | The shared error state with the reason, and Retry |
| offline | Feed disconnected while requested | Approve disabled with the shared offline state. Nothing is queued silently. |
| replayed | `approval.recorded` again with the same event id | No change: one approval, one assignment |

### First mate presence

| State | Driven by | Draws |
|---|---|---|
| no status yet | No `crew.presence` event since the feed opened | "First mate", no state word. Never "Active". |
| idle | `crew.presence { role: first-mate, state: idle }` | "Idle"; avatar neutral |
| working | `crew.presence { state: working, tracking: [refs] }` | "Working · Tracking Step 2 & PR #42" from `tracking`; avatar working (a still under Reduce Motion) |
| waiting for you | `crew.presence { state: waiting-for-you, on: approval }` | "Waiting for you · Approve Step 2"; avatar neutral |
| offline | `crew.presence { state: offline }`, or the feed disconnected | "Offline · last seen 14:30"; avatar neutral with the shared offline chip |

The slice never derives presence from other events. Fleet says it, or the card says nothing.

## Decisions engineering makes

Each reads an approved source and sets no new design value. The component review for each component checks it.

| # | Decision | Reason | Closes |
|---|---|---|---|
| 1 | No `voyage.atmosphere` slot in the 10B composition, not even a collapsed one. | Ledger [`voyage-atmosphere-asset`](design-ledger.md#voyage-atmosphere-asset) (approved, step 1): not used in 10B. The asset now ships in `voyage-midnight` and `voyage-fieldnotes`, so a placed slot would draw the banner with the default packs. The proposal's pushback 5 is out of date on this point. Test: a render with the default packs shows no atmosphere slot. | Finding 9 |
| 2 | No layout values on the everyday surface. The header chips "2 Columns" and "4 Live Blocks" and the block caption "W: 55%" go. Column, width and height show in the inspector's Layout & Placement, and width shows in block headers only while Customize blocks is on. No voyage-state chip replaces them. | [principles.md](principles.md#above-deck-and-below-deck): technical depth through contextual inspection without overwhelming the everyday workspace. Study A1 has no status caption in the wrapper header (reference-index inconsistency 5), and tier 2 wins over 10B (step 2 over step 3). | Finding 12 |
| 3 | A new block starts at its content height, kept to its kind's bounds. A custom-view kind with no measured height starts at its declared default. Compact 160, Standard 280 and Tall 440 are choices in the inspector's segmented control; a preset outside the kind's bounds is disabled with its reason ("This block's tallest is 400"). The control shows no selection when the height matches no preset. Resize stays continuous. A preset choice and a drag each add one undo entry, and a height the person set survives a theme switch. ⌥↑/⌥↓ waits on the queued keyboard resize question. | Ledger [`block-height-presets`](design-ledger.md#block-height-presets): presets offered, resize continuous, the user's size kept; provisional until native validation, and the slice is that validation. The 10B blocks are content-sized (266, 130, 158 and 192pt in Midnight). [App contract](../contracts/app.md#components-and-extensions): continuous resize within legal bounds, one undo entry per drag. Today `page.rs` starts a block at its kind's default; that changes. | Finding 10 |
| 4 | `plan-step-row` draws running as a status: the execution glyph and `state_chip` execution ink. The selection fill and, in Fieldnotes, the `selection-edge` outline mean selected only. Lab states: rest, running, selected, running and selected, focused, done, failed, in both themes, inside the contrast test. No opacity on any state colour. | [principles.md](principles.md#human-centered-agent-activity): execution is its own state. R03: no opacity on state colours (10B-FN's `primary/40` border reads 2.31:1). Foundations §7 draws "Running" as a glyph with a label. Ledger v20 fixes the Fieldnotes selected look. | Finding 11 |
| 5 | The plugin block is Live Verification, `fleet.checks` `check-run` ([element 26](#blocks)). | 10B draws no plugin block. `check-run` is already a registered kind in the plugin host proof, and a check run is what Live Verification shows, so the slice moves a real plugin kind without adding a fifth block. | Finding 14 |
| 6 | Every inert control is disabled with a reason; the project switcher draws as a label; elements 13, 16, 20 and 34 are absent. | Finding 14's acceptance: a control drawn but doing nothing reads as broken. | Finding 14 |
| 7 | Live Verification's output is bound to its block by instance id, through the page's content hook for host kinds. The kind's `stream` field ([element 26](#blocks)) is deferred, not built. Host kinds register with `host: true` and show no "Plugin:" chip. | The slice has one live-output block and one fixture run, so an instance binding carries it without extending interchange version 1. Decided by the coordinating Job. | None |

## Needs a ruling

Only the first item is new. The rest are already queued for the engineering-to-design checkpoint (plan task #24) or listed as Missing in [authority.md](authority.md#missing); the slice works around each as shown until it is ruled.

| Item | For | Until ruled |
|---|---|---|
| `presence-card` has no tier-2 specimen. Confirm 10B's anatomy (avatar, name and state, one tracking line) or supply one. | Design | Built from 10B's layout with shared tokens; its component review records the gap. |
| [`code-output-inks`](design-ledger.md#code-output-inks): status inks on Fieldnotes `code-surface` | Design, queued | `live-output` uses the engineering proposal; Fieldnotes renders marked provisional (finding 8). |
| The 10A layout below 1024 | Design, queued | See [Below 1024](#below-1024). |
| How a Fieldnotes selected row draws `selection-edge` and the focus ring together | Design, Missing (v20) | `nav-row` and `plan-step-row` draw the focus ring 2pt outside the outline; the selected-and-focused renders are marked provisional. |
| Block heights for keyboard resize (⌥↑/⌥↓) | Design, queued | No preset keys; 4pt steps with Home and End, as today. |
| A refused segment's `disabled-surface` box: in Fieldnotes it is the only boxed choice (1.33:1 on `elevated`), so refused presets look the most pressable; in Midnight `disabled-surface` equals `elevated` (1.00:1), so the box is invisible and only the ink shows the refusal ([batch 5 record](reviews/2026-12-10-voyage-slice-batch-5-implementation.md#design-decisions)) | Design, queued | `Look::Disabled` as decided. |

## Build order

Each batch is proposed together and gets one component review. Every new component, in the same commit as its code: a `CATALOGUE` entry with every state, its row in [components.md](components.md), and `--shot` renders of each state in both themes.

| Batch | Components | Rulings it carries | Needs first |
|---|---|---|---|
| 0. Feed | Fixture player, `fleet-events.jsonl`, `workspace.json`, the replay test | Fleet contract (cursor, replay ids, gap, stale approval, unresolved) | Nothing. Not UI, so no UX review. |
| 1. Rows | `nav-row`, `plan-step-row`, `resource-row` | v20 Fieldnotes selection (fill, 1pt inset `selection-edge`, semibold label, `hover` and `pressed`); decision 4 | 0, for row status |
| 2. Shell | `sidebar-shell`, `top-bar`, `search-field`, `voyage-header`, `presence-card` | v19 D5 (sidebar 200 to 320, saved width, inspector sheet below about 1100 counting the sidebar, overlay below 1024); decision 6 | 0 for presence; 1 for nav rows |
| 3. Live work | `live-output`, `run-receipt`, `action-card` | The event map above; `code-output-inks` provisional | 0 |
| 4. Placement | `drag-resize` states `preview-move`, `preview-copy`, `placeholder`, `copy-unavailable`, `column-aimed`; `toast`; `column-layout` | v16 D1 toast (hides after 5 s, stays while hovered or focused, bottom centre, one at a time, Undo is the same single edit as ⌘Z, announced once through the status region); v16 D2 and v17 flat lift (actual block on `elevated`, 1pt edge at 3:1 or more, no rotation, compact Move/Copy indicator, source placeholder, insertion target, no easing or lag); v16 D3 (← and → aim into the next column, "Column Right, position 2 of 3"); v16 D4 (second live view, new identity, nothing re-run, unavailable before drop, ⌥ with Space); v21 (the toast floats over content, so it is flat with the `elevated` fill and a `divider` edge) | Nothing |
| 5. Inspector | `inspector-panel`, `segmented-control` | Decisions 2 and 3; v16 D4's shared-source line | 4, for copies |
| 6. Composition | `workspace-10b` in the Lab and the slice window | Decisions 1 and 2; the plugin block (decision 5) | 1 to 5, each reviewed |

Batch 4 proposes the role pair for the drag preview's fill and edge (for example `drag-surface`, a reference to `elevated`, and `drag-edge`, a reference to `primary`), as v16 leaves to engineering, and adds both to the contrast test. Batch 2 proposes the registry roles for the sidebar limits and the breakpoints. Tests the batches add, from the review's acceptance criteria:

| Test | Batch |
|---|---|
| `pointer_and_keyboard_moves_land_on_the_same_place_with_one_undo_entry_each` (within and between columns, and column splits) | 4 |
| The toast's Undo and ⌘Z reverse the same edit once | 4 |
| A copy by pointer and by keyboard adds one undo entry; a copy-unavailable drop leaves the page and the undo stack unchanged | 4 |
| The inspector becomes a sheet when sidebar, content and inspector don't fit; the saved sidebar width is clamped and kept | 2, 5 |
| A preset choice and a drag each add one undo entry; a set height survives a theme switch | 5 |
| No `voyage.atmosphere` slot with the default packs | 6 |

### Below 1024

D5 (ledger v19) is ruled, and its look below 1024 waits on design's 10A layout. Until 10A arrives:

| Width | Sidebar | Inspector | Columns |
|---|---|---|---|
| 1440 | Inline, 200 to 320, saved | Beside the blocks, 360 | Two, 7/5 |
| 1024 | Inline | Sheet | Two |
| 768, 360 | Overlay, closed by default, opened by ☰ or ⌘\, keeping the saved width | Sheet | Stacked: left column, then right, each top to bottom |

Below 1024 the slice builds the ruled behaviour with no new visual treatment: the overlay takes the navigation shell's drawer (tier 2) and the `sidebar-shell` surface. Renders at 768 and 360 are marked provisional, the implementation review judges only reach and reading order there, and both are redone when 10A lands.

## Evidence for the implementation review

The flags are in [ux-review.md](ux-review.md#evidence). Every run is scripted and renders hidden. Paths follow `target/design-lab/workspace-10b.STATE.THEME.WIDTH[.rm].png`.

```sh
for theme in midnight fieldnotes; do
  for width in 1440 1024 768 360; do
    cargo run -p marlotte --example design-lab -- --component workspace-10b --state STATE \
      --theme $theme --width $width --shot target/design-lab/workspace-10b.STATE.$theme.$width.png
    cargo run -p marlotte --example design-lab -- --component workspace-10b --state STATE \
      --theme $theme --width $width --reduce-motion --shot target/design-lab/workspace-10b.STATE.$theme.$width.rm.png
  done
done
```

| `workspace-10b` state | What it shows |
|---|---|
| `rest` | The 10B scene at the `streaming` mark: step 2 running, three output lines, approval requested, First mate working |
| `customising` | Customize blocks on: handles shown, widths in block headers |
| `inspecting` | The plan block's inspector, beside the blocks or as a sheet |
| `dragging-move`, `dragging-copy` | The flat-lift preview held over the other column, placeholder at the origin, insertion line |
| `copy-unavailable` | Option held over a block whose kind has no multi-view |
| `toast` | After a move, Undo focused |
| `interrupted`, `gap`, `receipt` | The live output at those marks |
| `approval-sending`, `approval-approved`, `approval-stale` | The action card at those marks |
| `presence-idle`, `presence-waiting`, `presence-offline` | The presence card at those marks |

Also in the input:

| Evidence | Note |
|---|---|
| Each new component's states in both themes | From its batch's review, re-rendered at the slice's commit |
| Side by side with `workspace-10b.midnight.png` and `workspace-10b.fieldnotes.png` at 1440 | By eye: the comparator doesn't read compositions ([reference-index.md](reference-index.md#10b-renders)) |
| `cargo test -p marlotte` | The run, including the replay test, the batch tests above and `both_appearances_meet_the_contrast_minimums` with `selection-edge` on `sidebar`, the drag edge pair and the code inks |
| Limitations | Fixture data, not a Fleet; Fieldnotes code inks provisional; widths 768 and 360 provisional until 10A; VoiceOver unverified; text scaling unavailable |
