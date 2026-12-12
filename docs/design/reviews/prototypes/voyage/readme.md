> Imported from `evidence/voyage/README.md` in *Marlotte Canonical UX Integration v1.0* (archive sha256 `c45e7d480a8882ed5eec45c002dee8030ab1a796ff388ad90c846c0374fd45a1`).
>
> - Source sha256: `7bc3b23263aa0605f1574aa25a1411e88795185397cc0fce1851b3fd9aad5e99`
> - Import: verbatim
> - Removed: nothing
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md))

# Marlotte: experiential prototype

This is a throwaway browser prototype of one Voyage seen through six views. It uses plain HTML, CSS and JS, with no build step, dependencies or network. It does not authorize production work, change any architectural decision, or count as engineering acceptance evidence.

## Launch

Open `index.html` in Safari or Chrome by double-clicking it. Nothing needs a server.

Optional URL parameters, used for screenshots: `?theme=fieldnotes`, `?view=workspace`, `?t=30` (jumps the scenario to 30 s).

## The scenario

Tidewater is a field survey app. Voyage V-04, "Conflict-safe offline sync", moves sync from latest-edit-wins to per-field clocks in PR #218.

- **Crew:** First mate, Navigator (benchmark), Carpenter (implementation), Surveyor (correctness review), Lookout (CI).
- **Your open decision:** how same-field conflicts resolve.

The proto bar at the top plays a 42-second script.

| t | Event |
|---|---|
| 2 s | Carpenter runs the sync tests (Engine session S-04) |
| 8 s | Surveyor starts its review |
| 12 s | A tombstone test fails |
| 16 s | Navigator delivers Merge latency rev 3 (adds a 10k-record run) |
| 20 s | Carpenter posts rev 4, and all tests pass |
| 24 / 28 s | Surveyor's assessment arrives, then Navigator's |
| 32 s | First mate writes the synthesis |
| 36 s | Lookout reports CI green |
| 40 s | First mate wraps up |

- **Controls:** Play/Pause, Reset, click the track to seek, and 1×/2×/4× speed.
- **Reset** rewinds the scenario and the thread. It keeps your drafts, layout, theme and consultation answers.

## What works

| Interaction | How |
|---|---|
| Move a presentation | Drag the grip, or the header, in Workspace. A ghost shows where it lands, and it snaps to an 8 px grid after a real move. Until you move, resize, duplicate or remove a block, the layout follows the canvas width: two columns, or one when two would be narrower than 400 px each |
| Resize | Drag the right edge, bottom edge or corner (minimum 280×200) |
| Expand | Use the expand button on a block. Esc collapses it |
| Cancel / undo | Esc during a drag cancels it. ⌘Z undoes a move, resize, new view, removal or layout reset |
| Two live views of one artifact | Merge latency is open twice. View 1 follows the latest revision with all series; view 2 is pinned to rev 2 with one series and 5k selected. Legend, range and point selection are independent per view. ⌥-drag or the duplicate button makes another view |
| Source binding | The inspector shows the selected view's binding, which you can set to Follow latest or Pin rev. When rev 3 arrives at 16 s, the following view updates and the pinned one stays |
| Remove a view | The artifact is kept, and it says so |
| Theme | Midnight / Fieldnotes in the proto bar. View, selection, scroll, drafts and answers are kept |
| Consultation | Three questions (choose one, choose any, free text) with illustrated alternatives (click to enlarge), "In practice", Discuss (a side conversation that doesn't change answers), a comparison table, per-question notes, and Skip / Decide later / No preference recorded as different states. Then Review & submit. Nothing auto-advances and nothing is scored |
| Inline decision card | The decision card in the thread shares state with the Consultation view: choosing in either place shows in both |
| Conversation | Type, then Enter to send (Shift+Enter for a new line). The local "Sent" receipt turns to "Received" when the Engine acknowledges. Then come a typing indicator, a running tool row that resolves, and a reply streamed in. The replier is picked by keyword (tests → Carpenter, benchmark → Navigator, review → First mate, …) or by the explicit `To` recipient. `+` adds a reference chip |
| Tool rows | Compact, and click to expand. Some show the diff, and some link to their Engine session |
| Inline references | Hover for about 250 ms to preview; click to open the artifact in Workspace |
| Engine Room | Use "Inspect execution ↓" in the top bar, a tool row, a block or the Review cards. It opens the session that matches the context, plays the Waterline transition downward, and streams terminal output as the scenario runs. "↑ Return to …" or Esc goes back to the exact view, with its layout, selection and scroll |
| Reduce motion | The toggle in the proto bar, or the OS setting, removes the Waterline, arrivals and settles |

## Simulated

Everything here is simulated:

- the crew replies, which are keyword-matched and canned
- the tool runs and terminal output, which are scripted against the timeline
- the Engine "Received" acknowledgement, which comes from a 350 ms timer
- the artifact revisions
- the review content
- search (⌘K is decorative)
- the project switcher

No model calls, backend, storage or network. Reloading the page resets everything.

## Deviations and limitations

- **Type:** system fonts (SF Pro / Inter fallback, New York / Georgia serif for Fieldnotes display), so it opens offline. The references use Inter and Newsreader.
- **Spatial:** the canvas is absolute-positioned blocks, not a full insertion-reflow layout. Blocks can overlap after a move or resize, and there is no keyboard move or resize. The Waterline uses the 320 ms translate+fade from the motion lab; the other motion timings follow the tokens. FLIP reflow of neighbours isn't implemented.
- **Diagrams and charts:** hand-written SVG, not the production chart or diagram components.
- **Consultation illustrations:** simple SVG schematics standing in for real supporting assets.
- **Layout:** desktop-first, designed at 1440×900. Reflow down to 1024 px was checked by screenshot; there is no phone layout.
- **Accessibility:** keyboard support is partial. Options, buttons and Esc work, but there is no full focus management in Workspace. Screen reader behaviour has not been verified.
- **Arranged layout (W2):** once you move a block, the layout keeps the block widths it had then. Selecting a block still brings it into view.
- **Thread chart (n7):** the chart in the conversation thread has no series key.

## Craftsmanship pass (Design Craftsmanship Addendum v1.0)

A targeted correction pass against the addendum's contracts DC01–DC09, not a redesign. No functional scope was added.

| Contract | What changed |
|---|---|
| DC01 type | Decorative uppercase and monospace removed; monospace kept only for code, IDs and data |
| DC02 alignment | Navigation counts and crew status sit in fixed grid slots; empty metadata placeholders are gone |
| DC03 no truncation | Task-critical titles, questions and branch names wrap instead of clipping |
| DC04 portraits | Crew portraits are contain-fit at about 36 px, never cropped |
| DC05 Above / Below Deck | Engine Room has its own deeper surface and an execution rule in both themes |
| DC06 one rail | One contextual rail; empty "Selected —", "Expected —" and "View 1 of 1" rows are left out |
| DC07 redundancy | Echo lines and repeated hints removed; "In practice" replaces the longer label |
| DC08 agreement | Review counts, briefing time, thread timestamps and synthesis claims agree with the scenario at every t |
| DC09 review | Independent UX review of rendered screens, three rounds, below |

Independent UX review, judged on headless renders at 1440, 1180 and 1024 in both themes:

| Round | Verdict | Majors raised | Disposition |
|---|---|---|---|
| 1 | Reject | B1, M1–M5 | Fixed |
| 2 | Reject | N1 (selection clipped the canvas), N2 (discussion squeezed the questions below 1280) | Fixed |
| 3 | Reject | W1 (fitted layout never stacked to one column) | Fixed |
| 4 | **Approve with minors** | None | X1 wording fixed after review |

W2, n7 and screen reader behaviour are kept as documented limitations (below). The full review record, with every finding, disposition and render from all four rounds, is the separate package `marlotte-craftsmanship-review` (folder and zip).

Screenshots: `screenshots/before/` (12, before the pass) and `screenshots/after/` (46, both themes: every view at t = 30 s, plus selection, hover, focus, consultation summary and 1180 / 1024 reflow).

## Validation

`validation/validate.js` drives the page with Playwright: 30 scripted checks covering asset loading, draft and answer persistence, send and reply, drag, resize, Esc cancel, ⌘Z, ⌥-drag, independent view state, expand, removal, the Engine Room round trip, themes, and timeline play, pause and reset. It passed 30/30 in headless Chromium and in WebKit (Safari's engine). To rerun it from a folder that has `playwright` installed:

```bash
node validation/validate.js /path/to/output-folder
```

The `screenshots/` folder holds every view in both themes at t = 30 s, plus captures taken during the checks.
