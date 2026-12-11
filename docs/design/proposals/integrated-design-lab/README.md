# Integrated Design Lab: visual proposal

These are hi-fi mocks of the native gpui screens for the integrated Design Lab, made for the Stage 1 UX review (direction §17) and redrawn to resolve it ([review record](../../reviews/2026-12-10-integrated-design-lab-proposal.md)), then refined after the re-review ([record](../../reviews/2026-12-10-integrated-design-lab-proposal-r2.md)). They are HTML and CSS drawn from the token values in `tokens.css`, with no new tokens. Nothing here is Rust. Section numbers refer to [docs/design/integrated-design-lab-direction.md](../../integrated-design-lab-direction.md).

To view them, serve the repository root over HTTP and open `index.html`. Any page takes `?theme=fieldnotes`. PNGs are 1440 × 900 CSS pixels unless the name carries a width (`.1024.` is 1024 × 768, `.768.` is 768 × 900). Every screen has a Midnight and a Fieldnotes PNG.

## Screens

| Screen | Page and query | What it shows | § |
|---|---|---|---|
| 01 Above Deck | `01-above-deck.html` | The Voyage workspace in the shared sidebar | §3, §4 |
| 02 Engine Room landing | `02-engine-room.html` | The same sidebar in the Engine Room; Design Lab is one place in it | §3, §4, §5 |
| 03 Catalogue component | `03-catalogue-component.html` | Canvas first, fitted, with a 1× inset | §5, §6, §15 |
| 04 Compare, equivalent | `04-compare.html` (`?more=1`, `?preview=open`) | Side by side, Comparator bar; stacked at 1024 and 768; the pinned theme in This preview | §7, §8 |
| 05 Compare, no reference | `05-compare-no-reference.html` | The notice and the native specimen | §7 |
| 05b Compare, anatomy only | `05b-compare-anatomy-only.html` | Reference above, native below, parts 1–5 on both | §7 |
| 06 Full composition | `06-full-composition.html` (`?zoom=open`) | Fit, window presets, numbered status tags, the Zoom menu | §8 |
| 07 Full canvas | `07-full-canvas.html` | Lab chrome hidden, one floating control | §8 |
| 08 Motion Lab | `08-motion-lab.html` | Action confirmation: requested, pressed, "Approving…", approved; at 1024 and 768 | §10, §11 |
| 08b Pending scenario | `08-motion-lab.html?scenario=delayed` | Delayed acknowledgment: fixture shown, no playback | §10, §11 |
| 08c Reduce Motion | `08-motion-lab.html?rm=on` | The press at 0 ms with Reduce Motion on | §9, §10 |
| 09 This preview | `09-preview-controls.html` | Appearance, assets and Reduce Motion for this canvas | §9, §13 |
| 10 Lab search | `13-action-card.html?search=approv` | Results grouped by area | §5 |
| 10b No matches | `13-action-card.html?search=toolbar` | The empty result | §5 |
| 11 States mode | `11-states.html` | Every registered state at actual size | §6 |
| 12 Specification mode | `12-specification.html` | Redlines and the tokens behind them | §6, §15 |
| 13 Action card, pressed | `13-action-card.html?pressed=1` | A fixture action pressed in the Lab | §6, §13 |
| 14 Keyboard focus | `14-focus.html` | Focus on a tree row, toolbar, mode switch, This preview, playhead and full canvas control | §15 |

## Decisions, by review finding

**1. One place for preview overrides.** Every appearance, asset and motion override lives in This preview and nowhere else. The toolbar shows the overrides as text ("Fieldnotes · Expedition Crew · Reduce Motion on", or "Follows app"); clicking the text opens the popover. Compare's theme pin is a line in that text ("Pinned to Midnight, the reference's theme") and, in the popover, a disabled Appearance choice with its reason (04 `.pinned`). Reduce Motion is Follow app / On / Off everywhere.

**2. Motion Lab on a specified state machine.** 08 plays the slice's approval card (`voyage_slice/live.rs`): requested, pressed (instant, buttons lock), sending ("Approving…"), approved (receipt). Timing is registry only: the press is `dur-press` 100 ms; the swaps to "Approving…" and the receipt are instant. The locked button keeps its width and its Filled look, as production does (finding 23). The curve reads "Not in the registry". The selected bar has an `ink-primary` ring, not focus. Delayed acknowledgment stays listed as pending (08b): its fixture is visible, the transport's play and reset are disabled and say why in a tooltip, there is no time or speed, the motion lane says "Waiting on the motion specification", and there is no in-between "sent" state.

**3. Simulated label.** Every canvas carries it above the frame's top-left, in the same place as 08. On 04 it sits above the native well, at 1440, 1024 and 768, and never in the caption. Pressing a fixture action (13) runs it in the Lab only and adds one quiet line under the specimen: "Simulated: nothing was sent", with Reset.

**4. Compare is always offered** and opens on the pairing's verdict: equivalent opens side by side (04), anatomy-only opens the anatomy view (05b), none opens the notice and the native specimen (05).

**5. Anatomy only.** The native block sits under the reference, and markers 1–5 sit on both. The reference stays the Midnight image it was drawn as while the native side follows the app: anatomy is about parts, not fidelity. The part map is a collapsed "Parts 5 of 5 in both" row.

**6. One toolbar.** Fixed order everywhere and in both themes: view or window presets, State, Host | Zoom … summary, This preview, inspector, full canvas, More. Zoom is one popup holding Fit, Actual size ⌘0, steps, and zoom in and out (06 `.zoom-menu`). When the toolbar runs out of room, items move into More from Host, State, the view switch, Status, then the summary (04 `.768.fieldnotes` shows More open).

**7. Labels.** Each family has a short display name, one to one, with its full name as the tooltip and in the review header (for example Interaction for Interaction feedback). A scenario has one name everywhere: Delayed acknowledgment, which the sidebar ellipsizes like any long row. The experience families are Above Deck screens and Engine Room screens. "Engine Room" appears once, as the back control.

**8. Pending and empty.** A pending scenario has the waiting glyph and the tooltip "Waiting on the motion specification". Motion counts read "3 of 6" (playable of total). Empty catalogue families are hidden.

**9. Status overlay.** Tags sit in a gutter right of the canvas, never over content. Each region carries a number on its top-left corner and its tag carries the same number, so a tag traces to its region at any distance. Outlines sit 4 pt outside the region, clear of its content (the Voyage header outline no longer crosses the eyebrow). The legend uses the status glyphs as well as colour and gives counts: ✓ Built · 5, ◇ Partial · 4, Not built · 3.

**10. Focus.** 14 draws the ring on a tree row, a toolbar popup, the mode switch, This preview (one control, one tab stop: the summary text and the button open the same popover), the timeline playhead and the full canvas control, in both themes. A focused tree row's ring sits inside the row because rows stack with no gap.

**11. Narrow widths.** 04 and 08 are drawn at 1024 and 768. Below 1200 wide, 04 goes stacked (Side by side disabled with "Needs a wider window") and Fit recomputes; 08 closes the detail panel and merges the two close event labels. Below 1200 the review header drops its eyebrow and tightens, so the canvas starts higher. Below 900 the sidebar collapses, and the breadcrumb ellipsizes its middle items, keeping the app name and the current page whole.

**12. Search, States, Specification, Reduce Motion.** Search (⌘F) filters the whole Lab and groups results by area (10, 10b). States mode (11) shows every registered state of the specimen at once, at actual size; it replaces the State popup, so the popup is hidden there, and clicking a tile opens that state in Preview. The State popup picks the one state shown in Preview and Compare. Specification (12) shows redlines and the tokens behind them; each dimension line has extension lines back to the edges it measures. 08c is Reduce Motion on: the press is 0 ms and the detail panel shows the 100 ms it replaces.

**13. Engine Room is app-wide.** 02's breadcrumb is "Marlotte / Engine Room", matching 03 on. The project returns with Above Deck.

**14. This preview copy.** "Clear preview changes" (disabled until something changes). The header reads "App: Midnight" or "App: Fieldnotes" from the page's theme.

**15. Host.** The caption no longer names a host; the Host popup is the one place it is stated.

**16. Source path.** Moved to `ink-secondary`, under the title.

**17. Comparator.** The bar is labelled Comparator and leads with the numbers, then "Within tolerance" in words. The verdict sits in the header's Reference item ("… · Equivalent").

**18. Lab chrome specimens.** Not fixed here. The toolbar, popup button, timeline, popover, status overlay and the proposed glyphs need catalogue entries and `glyphs.rs` additions. These belong to the L2 briefs.

**19. Magnified specimens.** Small specimens still open fitted (150–200%), with a 1× inset beside any specimen shown above 100% (03, 09, 13).

**20. Coordination colour** means "simulated" only: the Simulated label and the Simulated Engine time lane. Anatomy markers are `ink-secondary` on `elevated`; the selected bar ring is `ink-primary`. In Midnight, `coordination` and `focus` are both #8FA2F7, so a simulated mark and a focus ring share a hue. The shapes differ (a dot and text, an outlined band, a ring), but the tokens should split.

**21. ⌥⌘↑ from the Lab** goes straight to Above Deck. The back control's tooltip says so.

**22. Engine Room heading.** Just "Engine Room".

## Re-review fixes

| Finding | Change |
|---|---|
| 23 Locked button | 08, 08c and 13 stack "Approve Step 2" with its keycap and "Approving…" in one cell, so the button takes the wider of the two and keeps the Filled look at full opacity, as `live.rs` does with `widest_of`. The keycap is kept, hidden, while locked. 08's before-and-after minis do the same. |
| 3 Simulated label | 04: above the native well, top-left, at every width. |
| 9 Status overlay | Numbered regions and tags, outlines off content, legend counts. |
| 24 Internal name | "L4" removed from 04. |
| 25 Header status line | One format on every review screen: source · Reference name and verdict · build status. The build status is ✓ Built or ◇ Partial only; a dashed circle with words means not built yet (08b: "Waiting on the motion specification"). Motion scenarios say Playable in words. The line is one row at a fixed 18 pt, so the toolbar sits at the same height on every screen; a long reference ellipsizes. |
| 26 Repeated words | One name, Delayed acknowledgment; the other repeats listed under the editorial pass. |
| 27 Pending transport | 08b's play and reset are disabled with a visible tooltip, and the time and speed are gone. |
| 28 State follows the press | 13's State popup reads Sending while the simulated press plays, and Requested after Reset. |
| 29 Narrow header | Below 1200 the eyebrow goes and the header tightens; the breadcrumb ellipsizes its middle items. |
| 30 Keyboard models | 03 and 12 agree: one tab stop, arrow keys move and wrap, Space or Return chooses. This preview is one control and one tab stop (14). |
| 31 Redlines | 12's dimensions carry extension lines to the edges they measure; the 4 pt gap's label sits beside its line. |
| Lane name | "Simulated Engine time", as assessment §7 names it. The terminology rule names the Engine where the service matters, and it does here: the lane is time the Engine owns, set apart from motion-token timing. |

## Keyboard map

| Keys | Where | Does |
|---|---|---|
| ↑ ↓ | Sidebar tree | Move between rows |
| ← → | Sidebar tree | Collapse or expand a family |
| Type a name | Sidebar tree | Jump to the first matching row |
| ⌘F | Lab | Search the Lab (⌘K stays app-wide) |
| ↓, Return | Search results | Move to and open a result |
| Tab | Segmented controls, mode switch | One tab stop: the chosen choice, else the first usable |
| ← → | Segmented controls, mode switch | Move between choices, wrapping |
| Space, Return | Segmented controls | Choose |
| Space | Motion Lab | Play or pause |
| ← → | Timeline playhead | One frame back or forward |
| ⇧← ⇧→ | Timeline playhead | Previous or next event |
| Home | Motion Lab | Reset to 0 |
| Esc | Popover or menu, then full canvas | Close the popover, then leave full canvas |
| ⇧⌘F | Review | Enter or leave full canvas |
| ⌘0 | Canvas | Actual size |
| ⌘= ⌘− | Canvas | Zoom in, zoom out |
| ⌥⌘↑ | Lab | Go to Above Deck |
| ⌘↵ | Action card | Approve |

## Editorial pass (§24)

Removed: the purpose subtitles on 03, 04, 05, 05b and 09; the notes paragraphs on 05, 05b and 09; 02's eyebrow, place list (it repeated the sidebar), place descriptions, exposure note and sidebar header, leaving a one-line lede and Open Design Lab; 01's "Auto-updates on Sitting completion"; 04's "Both sides follow these" label and pin note; 06's legend explanations; 03's "Compare not offered" line; 05b's part map table, now a collapsed row. Renamed: "Fleet" to "Engine" (Engine client, Engine contract, Engine connection), the "Simulated Fleet time" lane to "Simulated Engine time" (assessment §7's name), and the experience families to Above Deck screens and Engine Room screens. After the re-review: "L4" left 04's status; 05's three no-reference statements became the notice alone; 09's "fixture driven" and "none at tier 2" went; 11 prints a state's id only where it differs from its name; 08's Event sequence went (the Events lane says it); 02's "Not yet available" rows went with the list. No screen says Fleet or Job.

## Design hook

- The top bar search pill was flagged on every screen for no vertical inset. It now has 3 pt top and bottom inside its 28 pt control height, 12 pt at the sides. A larger vertical inset would change the production control height.
- Sidebar rows (01, 02) were flagged the same way. They are fixed-height rows with centred text, as `nav_row` draws them, and stay as drawn.
- The keycap (4 pt sides), tooltip (8 × 4 pt) and resource chips (2 × 8 pt) match the production specimens and stay as drawn.
- 03's heading skip is fixed (h4 to h2).
- `impeccable hooks ignore-value` was not run: the `impeccable` CLI is not on PATH here. The false positives above are recorded instead.

## Could not be matched to a reference

- Most glyphs are proposed. `glyphs.rs` has 14; the rest of `glyphs.svg` is drawn in their style (finding 18).
- The Lab's own chrome has no specimen: review head, toolbar, timeline, popover, status overlay, search results, States tiles and redlines.
- The comparator scores in 04 and the 1.2 s simulated response time in 08 are illustrative.
- The fixtures `motion/approval-card` and `motion/delayed-ack` are proposed names. The card's states and copy come from `voyage_slice/live.rs`.
- 13 pairs the Action card with `accepted_04` native compact; that pairing is not yet in `pairings.json`.
- The shortcuts ⌥⌘↓, ⌥⌘↑, ⇧⌘F and ⌘F in the Lab are provisional.
- System fonts stand in for Voyage Label and Voyage Action.
- The Voyage row width in 05 (427 pt) is assumed.
- The presence card has no tier-2 specimen, so 09 follows 10B anatomy.
- 01 uses an illustrative V-07 fixture, not the slice's GPUI Consolidation fixture.
