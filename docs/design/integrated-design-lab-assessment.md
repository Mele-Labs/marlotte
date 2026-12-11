# Integrated Design Lab: engineering assessment

The response §20 of [integrated-design-lab-direction.md](integrated-design-lab-direction.md) asks for, 10 Dec 2026. It reads the tree at `4615c6d`. Paths are under `crates/marlotte/` unless they say otherwise. The owner ruled on its one open decision, the sequence (§10). Everything else is routine under the authority and is decided here.

## 1. What is kept

| Kept | Where | Why |
|---|---|---|
| The catalogue of 27 entries, each a function that draws a production component | `src/design_lab/catalogue.rs:14-256` | Specimens already call production code (`nav_row`, `top_bar`, `SidebarShell`, `Page`, `Toast`, `VoyageRow`, `avatar`, `illustration`). This is the registry the new catalogue reads. |
| The reference manifest and lookup | `design/reference/rendered/manifest.json`, `src/design_lab/references.rs:70-75` | Reference images stay frozen. Only the pairing rules change (§5). |
| The visual-check comparator | `src/design_lab/compare.rs`, `design/fixtures/visual-check/` | It is kept for engineering checks. The review surface shows its result only for pairs marked equivalent. |
| The `--shot` renderer and the standalone window | `examples/design-lab.rs` | Kept as the engineering and test harness (direction §3). It stops being what a reviewer opens. |
| Fixture `Player`, `replay`, `at_mark` | `src/fleet/fixture.rs:22-90`, `src/voyage_slice/mod.rs:324-357` | Event-ordered and pure. This is the deterministic source for Motion Lab scenarios. |
| `SidebarShell` width, resize edge, collapse (⌘\\) and overlay below 1024 | `src/voyage_slice/shell.rs:27-111,169-219,293-348` | It doesn't depend on the content, so it becomes the one shared sidebar. |
| `ThemeSnapshot` passed by reference | `nav_row`, `avatar_at`, `top_bar` | A specimen can be drawn under a local snapshot without touching the app's theme. |

Nothing above is rewritten. The toolbar, the expanded 240pt list of every state, and the fixed 480pt stage (`src/design_lab/mod.rs:243-478`) are replaced, because they are the experience §1 rejects.

## 2. What is missing

| Gap | Evidence | Size |
|---|---|---|
| No main application window. The SWAP note's `marlotte::workspace::open` doesn't exist | `crates/marlotte-app/src/main.rs:29-50` opens a 720×450 build-label window and doesn't depend on `marlotte`. `src/lib.rs:3-15` has no `workspace` module | The first real shell: one window, one sidebar, place routing. The Engine Room's S1 needs this too |
| The sidebar's content is fixed: places, rows, project label and presence foot are fields of `SidebarShell` | `shell.rs:120-153,293-340` | Content becomes a parameter |
| Sidebar selection is display-only (`press: None`), with no scroll | `shell.rs:139-153`, `rows.rs:50` | Interactive selection and a scroll offset per context |
| No category on catalogue entries | `catalogue.rs:14-24` | Add a family field |
| Pairings aren't checked for equivalence, and the UI doesn't say when a pair differs | `mod.rs:391-443`; `reference-index.md:436` and `components.md:14` present the compact Document row as the Voyage row's reference | An equivalence record, and an audit of the 20 pairs (§5) |
| Theme and Reduce Motion changes are global and persisted | `theme::select` writes the preference and refreshes every window (`src/theme/mod.rs:376-390`); `mod.rs:353-357` | A scoped snapshot for the Lab canvas (§6) |
| Motion can't be scrubbed: `with_animation` reads the executor clock inside the element | gpui `elements/animation.rs:400-426`; used at `toast.rs:155`, `shared_states.rs:332`, `theme_proof.rs:368-372` | A progress-driven animation driver (§7) |

## 3. How the Lab enters the application

```
marlotte-app  ──depends on──▶  marlotte::app::open(show, focus)
                                   │
                                   ▼
                         one window: top bar · sidebar · canvas
                                   │  Place = AboveDeck(place) | EngineRoom(place) | DesignLab(area, item)
                                   ▼
                         canvas draws the place's view; sidebar draws the context's list
```

- **New module `src/app/`**: `open()` (what the SWAP note expects), a `Place` enum, and a `Router` holding the current place and one saved `NavState` per context. `marlotte-app` takes the `marlotte` dependency and calls it.
- **Above Deck** is the Voyage slice's page, moved out of `ShellSpecimen` (`voyage_slice/lab.rs:120-238`), so the slice is no longer a Lab-only composition.
- **Engine Room** starts with one live item, Design Lab. Its other items are listed but drawn as not yet available, with no fake content. Its real content is the assessment's S5 and doesn't block this work.
- **Exposure.** The Engine Room's Design Lab item appears only in development builds and when a `design_lab` preview setting is on. A release build without the setting doesn't draw it. Production availability is decided later (direction §3).

## 4. One sidebar, three contexts

- `SidebarShell` keeps the region, the width preference, the resize edge, collapse and the overlay. It takes a `SidebarContent` per context: a header (the project, the Engine Room, or the Design Lab with a back control), grouped rows, and an optional foot (presence, Above Deck only).
- **Return.** In the Design Lab the header's leading control reads "Engine Room" with a back chevron. Esc doesn't leave the Lab, because it closes popovers and the inspector there.
- **State per context**: the selected row, the expanded groups, the scroll offset, and the view state of the canvas behind it (`ViewState` from #22: draft, focus, scroll, block identity). Leaving and returning restores all of it. Width stays one shared preference.
- **No second rail.** The Design Lab's areas are the sidebar's top groups. Their items (families, then components) live in the same list. Search sits at the top of the list. Depth means scrolling down, not adding columns (direction §4).
- **Full canvas.** ⌘\\ already collapses the sidebar. Full-canvas review (⇧⌘F) also hides the review toolbar and leaves a small floating control to come back.

## 5. Reference equivalence

**The audit.** Only 6 of 27 entries have a reference, and none of the 6 pairs is fully equivalent:

| Entry | Verdict |
|---|---|
| `voyage-row` (rest, focused) | Not equivalent. The references are Document and Repository rows from the compact list (40pt), the native row is the interchange-proof Voyage row (58pt), and focus lands on a different target |
| `shared-states` offline, Fieldnotes | Not equivalent. Its `validation_02` layout is 524×83 and the Midnight pair is 448×140 |
| `crew-avatar` neutral | Not equivalent. The reference is an empty square, because its crew art was blocked offline |
| `block-wrapper`, `shared-states` (Midnight), `drag-resize`, `illustration-slot` | Partial. Same anatomy, different title, plugin or copy |
| `crew-avatar` art-off, Midnight | Equivalent |

**The rule from now on.** Each pairing gets a record in `design/reference/pairings.json` naming the component, state, theme, variant, logical size, asset configuration and fixture id, plus a verdict: `equivalent`, `anatomy-only` or `none`.

| Verdict | What the review surface shows |
|---|---|
| `equivalent` | Side-by-side and stacked views, plus the comparator score |
| `anatomy-only` | The reference with "Shows the same parts with different content. Not a fidelity comparison", and no score |
| `none` | "No accepted reference for this component", with nothing put in its place |

A test fails if a pairing claims `equivalent` while its recorded sizes differ.

**How pairs become equivalent.** Change the native fixture to match the reference's content and size: the same plugin name, copy and titles. Never change the reference. Where the reference shows a different component (the compact Document row), the right fix is a native compact collection row with its own entry. Until that's built, the Voyage row has no reference. `reference-index.md:436` and `components.md:14` are corrected to say so.

## 6. Isolation and local overrides

- **Theme.** A `LabScope` holds the canvas's own `ThemeSnapshot`, Reduce Motion flag, crew pack, character-art setting and illustration pack. Specimens read the scope, not `theme::current(cx)`. `Page`, `Toast`, `VoyageRow`, `Specimen` and `Drawn` currently read the global (call counts: `lab.rs` 15, `theme_proof.rs` 4, `plugin_proof.rs` 2, `page.rs`, `toast.rs`, `shared_states.rs`, `voyage_row_fixture.rs` and `shell.rs` 1 each). They change to take the snapshot from their caller. That's the same change Above Deck needs for its Waterline atmosphere.
- **The app's own appearance never changes from the Lab.** The controls are labelled "This preview" and grouped apart from the one link to the app's Appearance settings.
- **Execution.** Every specimen is driven by `fixture::Player` behind the `Feed` trait. The Lab never constructs a live Fleet connection. A test builds every Lab view with a `Feed` that panics on `call`. The canvas frame carries the Simulated label (Engine Room D5).
- **Reset** rebuilds the specimen from its fixture id. Two reviewers who open the same specimen id with the same scope get the same pixels, and `--shot` proves it.

**As built (L3).** `LabScope` in `design_lab/mod.rs` holds a `theme::Scope::Local` snapshot and a `Simulated` feed. Reduce Motion lives in the snapshot; crew, character art and illustration come with its selection. A switch resolves through `theme::preview`, which neither saves nor publishes. The snapshot is copied from the app's when the Lab opens, and later changes to the app's don't reach it. The Lab's chrome draws from it too until L1 and L2 separate chrome from canvas. The theme proof, the plugin proof window and `composition.rs` still read the global. The feed delivers nothing yet; driving specimens from `fixture::Player` through it is still to do. Two tests hold the isolation: a switch leaves the app's appearance and saved preference as they were, and every catalogue state, and a press of Approve, draws under a feed that panics on `call`.

## 7. Motion on production infrastructure

- **Driver.** `motion::Driven` wraps the same closure `with_animation` takes (`delta → look`) but gets its progress from a `Clock`. In the app the clock is the executor's. In the Motion Lab it's a `ScenarioClock` the timeline owns: play, pause, scrub, speed. The three current call sites move to it, and nothing draws twice.
- **Tokens.** Durations and curves come from the registry (`motion` block, 8 durations and 4 curves), which closes Engine Room D7.
- **Scenarios** are a fixture script, a list of cues with times. Scrubbing to T replays the script from zero up to T into a fresh `Slice` (pure and cheap), then sets each running animation's progress from T. Going backwards is the same replay. Speed only scales the `ScenarioClock`.
- **Two times shown.** The timeline marks motion durations in milliseconds against scenario time. The scenario's simulated Engine time is shown as its own line, labelled "Simulated Engine time".
- **Interruption** has to be shown, but keyed `with_animation` restarts from 0. `Driven` keeps the current look and retargets from it. That's the interruptible primitive the Waterline needs too.
- **What fills it.** Only families with an approved spec go in now: popover and menu, toast, drag lift and insertion, resize, focus, and the slice's Fleet states. The rest of §11 appears as listed scenarios with "Waiting on the motion specification" and no invented motion.

## 8. Dependencies

| Depends on | Why | State |
|---|---|---|
| Voyage slice batch 6 and #22 (`ViewState`) | Per-context state reuses `ViewState`, and Above Deck is the slice page | In progress |
| Engine Room S0 D5 (Simulated label) | The canvas frame | Lands with S0 |
| Engine Room S1 (place routing) | §3 is S1's routing, pulled forward. The Waterline motion itself stays in S1 | Brought forward into this work |
| The Engine Room's own content (S5) | Not needed. Only its Design Lab item is live | Not blocking |
| Fleet | Nothing. The Lab never calls Fleet | None |
| The motion specification package (direction §11) | It decides which scenarios hold real motion | Not yet received |

## 9. Sequence and ownership

| Step | What | Who | Ends on |
|---|---|---|---|
| L0 | This assessment, then a hi-fi visual proposal: shell and context sidebar, catalogue, component review surface, comparison, full canvas, Motion Lab, preview controls, both themes | Lead engineer and a design subagent | Stage 1 UX review |
| L1 | `app::open`, `Place`, `Router`, `SidebarContent`, per-context state, the `marlotte-app` swap, the preview setting | Implementation subagent | The app opens on Above Deck, goes to Engine Room and Design Lab and back, with state kept |
| L2 | Catalogue families, search, the review surface (Preview, Compare, States, Specification as needed), fit-to-content and viewport presets, full canvas | Implementation subagent | Reviewer walk-through |
| L3 | `LabScope`, the specimen snapshot refactor, the no-Fleet test | Implementation subagent | Tests, and a theme switch in the Lab that leaves the app's saved appearance unchanged |
| L4 | `pairings.json`, the audit as data, fixture corrections, the comparison views | Implementation subagent | The equivalence test, and no `equivalent` pair with unequal sizes |
| L5 | `motion::Driven`, `ScenarioClock`, the timeline, first scenarios | Implementation subagent | Deterministic replay and scrubbing in both themes, Reduce Motion |
| L6 | Native screenshots and interaction evidence | Lead engineer | Stage 2 UX review, then the 17 acceptance criteria |

## 10. The owner's ruling on sequence (10 Dec 2026)

Asked where this sits against the Voyage slice, the owner put the integrated Design Lab first. Word for word:

> Prioritize the integrated Design Lab before the Voyage vertical slice.
>
> The immediate priority is establishing confidence in the visual quality, fidelity and interaction behavior of our production components before composing them into larger application experiences.
>
> The Design Lab should become our ongoing visual acceptance environment, not a retrospective showcase of components that have already been implemented.
>
> Proceed in the following order:
>
> 1. Produce the corrected integrated Design Lab visual proposal and dispatch independent UX review.
> 2. Implement the integrated application shell, contextual single-sidebar navigation and focused specimen review experience.
> 3. Establish meaningful reference-to-native comparisons.
> 4. Populate and validate the foundational production components in Midnight and Fieldnotes.
> 5. Populate and validate the workspace components required by the Voyage 10B slice.
> 6. Establish the Motion Lab playback infrastructure and validate the interactions required by the slice.
> 7. Resume the Voyage vertical slice using those same validated production components.
>
> Do not wait for every future Design Lab capability, component or motion scenario to be implemented before resuming Voyage work.
>
> The checkpoint is a functioning, visually polished review environment with independently reviewed production components sufficient to support the Voyage slice.
>
> As new components are developed, add their specimens and relevant interaction scenarios to the Design Lab as part of their normal implementation workflow.
>
> The Design Lab must not become a separate implementation of the application. It must exercise the actual production components.
>
> Coordinate parallel work where dependencies permit, preserve existing implementation progress and use the autonomous UX review process to resolve routine design decisions.
>
> Provide actual native visual evidence at the foundation checkpoint before proceeding with substantial composition work.

**How §9 maps to it.** L0 is step 1. L1, with L2's review surface, is step 2. L4 is step 3. L3 and the foundation specimens are step 4, which ends on the **foundation checkpoint**: native screenshots in both themes and an independent review, before any composition work. The 10B workspace components are step 5. L5 is step 6. The slice's #23 and #24 resume at step 7. The slice work already in progress (batch 6, `ViewState` from #22, the batch 5 fixes) is finished and kept, because steps 2 and 5 build on it.

## 11. Known limitations

- Native sizes and content in §5 come from reading the code, not from renders. The audit's first build step re-renders all 20 pairs.
- Whether gpui's production scheduler clock can be replaced is unconfirmed. `Driven` doesn't need it, because it takes progress from outside.
- How `Page`'s own focus behaves when hosted in the main window is unchecked until L1.
- The crew-avatar art reference is empty because the art couldn't be fetched. It stays `none` until the design team supplies the art.
- Screen reader behaviour of the new sidebar is unverified until Stage 2.

## 12. Words and copy in the Lab

What [§25 of the editorial restraint amendment](editorial-restraint-amendment.md#25-design-lab-integration) adds to the Lab's methodology. Words come from [product-terminology.md](product-terminology.md).

- **Production copy.** A specimen's fixture carries the copy the production surface shows, or the copy its spec gives where the surface isn't built. Placeholder text is not specimen copy.
- **What each specimen is checked for**, in both Midnight and Fieldnotes: realistic display titles, status labels, metadata, action labels, empty states, confirmation dialogs, error states, long content, localization (longer strings), and progressive disclosure. A state the component doesn't have is skipped and named.
- **The Lab keeps the standard itself.** Its own chrome takes the same pass as any surface ([the editorial pass](ux-review-workflow.md#the-editorial-pass)): no paragraphs explaining the Lab. Specifications and review records stay in the Specifications and reviews area.
- **An automated term check, not built.** A test reads the system-owned strings a specimen draws (labels, button and menu words, tooltips, toasts, status lines, accessible names in the `LabelBook` of `src/labels.rs`) and fails on a prohibited term: Fleet, Job, Job preview, Spawn, Dispatch, Relay, and Worker where it means an agent. It skips agent-authored content, raw diagnostics (an error's own message, log lines), external material (plugin-supplied text, imported documents), compatibility-layer records, historical records and internal orchestration ids. It adds to the visual and editorial review; it never replaces it.
