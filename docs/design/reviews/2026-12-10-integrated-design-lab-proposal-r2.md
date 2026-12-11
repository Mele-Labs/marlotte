# UX review: integrated-design-lab, proposal re-review

| | |
|---|---|
| Date | 2026-12-10 |
| Stage | `proposal` re-review (Stage 1 of 2, after the redraw) |
| Owning Job | Armada session `3cffcbec` (lead engineer, slot-1) |
| Build | Branch `armada/session-3cffcbec` at `f51393b` ("Design Lab proposal: Stage 1 redraw"). Nothing of the integrated Lab is built; the proposal is HTML and CSS mocks. |
| Reviewer | `ux-reviewer` subagent of Job `3cffcbec` |
| Input | The re-review brief in the dispatch message; `docs/design/proposals/integrated-design-lab/` (`README.md` with its decisions by finding, keyboard map and editorial-pass removals; screens 01 to 14 with 05b, 08b, 08c, 10b; PNGs in Midnight and Fieldnotes at 1440 × 900, and 1024 and 768 for 04 and 08); the first record, [2026-12-10-integrated-design-lab-proposal](2026-12-10-integrated-design-lab-proposal.md) |

## Summary

The redraw answers the first review. Both Blocking findings are resolved. Every preview override now lives only in "This preview", with a text summary in the toolbar and a three-state Reduce Motion everywhere. The Motion Lab plays the slice's own approval card (requested, pressed, sending, approved), and `delayed-ack` is drawn as a pending scenario with no timing. Of the 22 findings, 19 are resolved. Three stay open: the Simulated label still moves on 04 (3), the status overlay's tags no longer map to their regions and an outline crosses the Voyage eyebrow (9), and the Lab chrome specimens are deferred to L2 (18), which is acceptable at this stage. The new findings are smaller. The most important is that the locked "Approving…" button in the Motion Lab shrinks and dims, where the production card holds its width and look. Since the Motion Lab exists to teach motion, that needs fixing before L5 builds from it. The rest are copy and consistency: one internal build-step name in interface copy ("L4"), a header status line that changes vocabulary and height between screens, some repeated words, and two keyboard descriptions that disagree.

## Verdict

Approved with nonblocking refinements

## Earlier findings

| ID | Finding | Status | Evidence |
|---|---|---|---|
| -1 | Preview overrides outside "This preview" | resolved | Overrides sit only in the "This preview" popover, with a text summary beside the button (03, 04, 05, 08, 09). Reduce Motion is three-state on 09 and 04 pinned, and 08c shows "Reduce Motion on" as summary text. On 04 pinned the summary reads "Pinned to Midnight, the reference's theme" and the popover gives the reason "Compare shows the reference's theme". Note: in that popover "Follow app" stays drawn as chosen while Midnight and Fieldnotes are disabled. That reads as "your setting, temporarily overridden", which is defensible; keep it if that is the intent. |
| -2 | Motion Lab on an unspecified scenario | resolved | 08 plays requested, pressed, sending ("Approving…"), approved, with copy from `voyage_slice/live.rs`. 08b shows `delayed-ack` with "Waiting on the motion specification", its event list and no motion bars. See new finding 23 for how the sending state is drawn. |
| -3 | Simulated label missing; pressed fixture action undefined | open | The pressed action is drawn: 13 shows "Simulated: nothing was sent" with Reset. The label sits top-left above the frame on 03, 05, 05b, 06, 07, 08, 09, 11, 12 and 13. On 04 (1440, 1024 and 768, both themes) it sits in the caption under the frame instead, so the acceptance criterion "one position" is not met on that screen. |
| -4 | Two rules for Compare | resolved | Compare is offered on every catalogue component, including 03. The verdict and the reference name sit on the path line. |
| -5 | Anatomy-only never shows the native block | resolved | 05b draws the reference and the native block side by side, markers 1 to 5 on both, with a collapsed "Parts 5 of 5 in both" row. |
| -6 | Zoom and toolbar order change | resolved | One Zoom popup reading "Fit · N%" with its menu drawn on 06. The order is fixed across screens and themes. At 1024 and 768 the tail collapses into a More menu (04). New finding 25 covers the toolbar's vertical position. |
| -7 | Sidebar labels truncate; "Engine Room" twice | resolved | Short labels, none truncated at 1440 or 1024. "Above Deck screens" and "Engine Room screens"; "Engine Room" appears once. A label mismatch is in finding 26. |
| -8 | Pending and empty rows differ only by ink | resolved | Pending rows carry the waiting glyph; families show "3 of 6"; empty families are hidden. |
| -9 | Status overlay covers what it labels; legend by colour | open | Tags moved to the gutter and the legend has glyphs, so it reads in grayscale. Two problems remain on 06: (a) tags map to regions only by vertical position, and "Sidebar and places" and "Presence card" sit in the right gutter while their regions are at the far left, with no leader; (b) the dashed Voyage header outline runs through "VOYAGE · V-07 · OFFLINE RECOVERY" and touches the title's left edge (confirmed at 2× in Playwright), so specimen text is still crossed. The legend's "Not built · 3" has no tag or region on the canvas. |
| -10 | Keyboard and focus not designed | resolved | 14 draws focus in both themes; the README has a keyboard map. A contradiction between 03 and 12 and a second tab stop on 14 are new finding 30. |
| -11 | Narrow widths not drawn | resolved | 04 and 08 are drawn at 1024 and 768 in both themes. Clipping and header height are new finding 29. |
| -12 | Search, States, Specification, Reduce Motion | resolved | 10, 10b, 11, 12 and 08c exist. |
| -13 | Engine Room scope shown two ways | resolved | 02's breadcrumb is "Marlotte / Engine Room" only. |
| -14 | "This preview" copy | resolved | "Clear preview changes"; header "App: Midnight". |
| -15 | Host label contradicts itself | resolved | The caption names no host. |
| -16 | Source path reads as primary | resolved | Secondary ink on every screen. |
| -17 | Comparator reads as approval | resolved | Labelled "Comparator", numbers first, the check only on "Within tolerance". The status text adds an internal word; see finding 24. |
| -18 | Lab chrome and glyphs have no specimen | open | Deferred to L2 by the README. Acceptable at proposal stage: a mock can't yet be a catalogue entry, and the README lists the chrome and proposed glyphs under "Could not be matched to a reference". It holds only if the L2 brief carries the acceptance criterion ("each Lab control appears in the Lab's own catalogue at implementation review") as an exit criterion. |
| -19 | Small specimens open magnified | resolved | A 1× inset sits beside magnified specimens (03, 09, 13), so a reviewer sees 1× without changing a control. |
| -20 | Coordination colour carries several meanings | resolved | `coordination` now means simulated only (the Simulated label, the simulated response lane); markers are secondary ink. Note: in Midnight `coordination` and `focus` resolve to the same hue (#8FA2F7), so a focused simulated element still has two meanings in one colour. The README already says the tokens should split; carry it into L2 token work. |
| -21 | ⌥⌘↑ unspecified in the Lab | resolved | In the README keyboard map and the return button's tooltip. |
| -22 | Engine Room heading promises more | resolved | The heading is "Engine Room". |

19 resolved, 3 open (3, 9, 18).

## Findings

Rank mapping for the dispatching Job: Blocking is Blocking; Major is Should fix; Minor and Suggestion are Consider.

### UXR-20261210-integrated-design-lab-23: The locked Approve button shrinks and dims, unlike the production card

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Approval card specimen in 08, 08c and 13 (sending state) |
| Issue | In the sending state the mock replaces "Approve Step 2 ⌘↵" with `<span class="btn locked">Approving…</span>`. It has no keycap room, so the button narrows, and `lab.css:286` draws it at `opacity: 0.72`. The production card does neither: `live.rs:440` says "Approve holds its width through both words", `live.rs:476` says "A locked button keeps its look and its focus", and `live_tests.rs:370` asserts that "Approve Step 2" and "Approving…" have the same bounds. |
| Evidence | `08-motion-lab.html:163`, `13-action-card.html:106`, `lab.css:286`; `crates/marlotte/src/voyage_slice/live.rs:440-487`, `live_tests.rs:370` |
| Authority | `voyage-slice-scope.md` approval card states as built and tested in `live.rs`; README ("The card's states and copy come from `voyage_slice/live.rs`"); direction §11 (no invented motion) |
| User impact | The Motion Lab's playable scenario shows a width change and a fade that the product prevents on purpose. A reviewer would judge the wrong motion, and L5 would build a scenario that disagrees with the component it plays. |
| Correction | Draw "Approving…" at the requested button's width, with the keycap's room kept and the cap not drawn, at full opacity in primary. Lock is conveyed by the state, as in production, and not by dimming. |
| Acceptance criteria | In 08, 08c and 13 the Approve button's box is identical in requested, pressed and sending, and no locked button has reduced opacity. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-24: "L4" appears in interface copy

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | 04 Compare, header status |
| Issue | The status reads "Equivalent after the L4 fixture correction". L4 is a build-step name from the Lab plan, internal workflow vocabulary the person never sees elsewhere. |
| Evidence | `04-compare.html:59`; `04-compare.*.png` |
| Authority | `product-terminology.md` (internal engineering words never appear in the product); amendment §9 |
| User impact | A reviewer meets an unexplained code in the verdict line, the one line that should need no decoding. |
| Correction | "Equivalent" alone, with the correction's date or commit in the inspector if it matters. |
| Acceptance criteria | No build-step identifier (L1 to L6) appears in visible copy on any screen. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-25: The header status line changes vocabulary and moves the toolbar

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Review header on 03, 04, 05, 05b, 06, 09, 10 |
| Issue | In Preview the line under the title states implementation status ("Partial · 3 known discrepancies" on 03, "Partial · fixture driven" on 09, "Built" on 10). In Compare it states the reference verdict (04, 05, 05b). It sits on its own line on some screens and inline on others, so the header height changes and the toolbar's top moves between about 192 and 226 px at 1440. The glyphs overlap meanings: ○ means Not built, Waiting on the motion specification and No reference; ✓ means Built, Equivalent, Playable and Within tolerance. |
| Evidence | `03-catalogue-component.*.png`, `04-compare.*.png`, `05-compare-no-reference.*.png`, `09-preview-controls.*.png`, `10-search.*.png`; toolbar `getBoundingClientRect().top` read in Playwright |
| Authority | Principles, Native craftsmanship ("Predictable navigation"); amendment §11 (one meaning per signal) |
| User impact | The mode switch and Zoom shift when moving between components, and the same glyph says "done" about four different things. |
| Correction | Keep one status line in one position on every screen. Show implementation status and the reference verdict as two labelled items on that line, or show only the one the current mode is about, always in the same place. Give the reference verdicts their own glyphs or none. |
| Acceptance criteria | The toolbar's top is the same on every catalogue screen at 1440. Each status glyph has one meaning across the Lab. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-26: Repeated and inconsistent words

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | 02, 05, 08, 08b, 09, 11 |
| Issue | 05 says there's no reference three times: "Reference none accepted", "No reference", and the "No equivalent reference" notice. 09's "fixture driven" repeats the Simulated label, and "none at tier 2 · anatomy from 10B" is planning jargon. 11 prints each state's name and then its id ("Chosen chosen", "Focused focused"). 08's detail "Event sequence" repeats the timeline's Events lane. 02 says "Builds and diagnostics" in the sidebar and "Build history and diagnostics" on the page; its tooltip says "Not available yet" and its rows say "Not yet available", seven times. 02's landing page lists the same eight places as the sidebar beside it. The sidebar's "Late acknowledgment" names the scenario the title and breadcrumb call "Delayed acknowledgment" (`labshell.js:40`), and it isn't shorter. |
| Evidence | `02-engine-room.*.png`, `05-compare-no-reference.*.png`, `08-motion-lab.*.png`, `08b-motion-pending.*.png`, `09-preview-controls.*.png`, `11-states.*.png` |
| Authority | Amendment §11 (no repetition), §12 (copy budgets), §9 (voice) |
| User impact | Each repeat is small; together they make the surfaces read longer than they are, and two names for one scenario make search and the breadcrumb disagree. |
| Correction | Say each fact once: on 05 keep the notice and drop the other two. Drop "fixture driven" and the tier note on 09. Show the id only where it differs from the name, in secondary ink. Drop 08's Event sequence or the lane. Use one phrase in 02 for "not available yet" and one name for builds. On 02, let the landing page say what the Engine Room is for in one line and let the sidebar list the places. Use "Delayed acknowledgment" everywhere. |
| Acceptance criteria | No screen states the same fact twice. Each place and scenario has one name across the sidebar, title and breadcrumb. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-27: The pending scenario looks playable

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | 08b Motion Lab, `delayed-ack` |
| Issue | Play and Reset are disabled in the markup but drawn the same as on 08. The header says "Timing registry durations" beside "Waiting on the motion specification", which claims timing the scenario doesn't have. |
| Evidence | `08b-motion-pending.*.png`, `08-motion-lab.html` |
| Authority | Assessment §7 (pending scenarios with no invented motion); `shared_states.rs` `inert` and `disabled_button` (disabled look with the reason in the tooltip) |
| User impact | A reviewer presses Play and nothing happens, with no reason shown. |
| Correction | Draw the transport with the shared disabled look and the tooltip "Waiting on the motion specification". Remove the timing source line on pending scenarios. |
| Acceptance criteria | On 08b every disabled control looks disabled and carries its reason; no timing source is named. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-28: The State popup on 13 doesn't follow the press

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | 13 Action card, pressed fixture action |
| Issue | After the press the specimen shows "Approving…" and "Simulated: nothing was sent", but the toolbar's State popup still reads "Requested". |
| Evidence | `13-action-card.*.png` |
| Authority | Assessment §6 (State selects the fixture state shown); principles, Native craftsmanship |
| User impact | Two controls disagree about which state is on the canvas. |
| Correction | Have State follow the specimen ("Sending") while a simulated press plays, and return with Reset. |
| Acceptance criteria | On 13 the State popup always names the state the specimen shows. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-29: At 768 the breadcrumb clips mid-word, and at 1024 the header takes a third of the height

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | 08 at 768 (Fieldnotes), 04 at 1024 |
| Issue | 08 at 768 in Fieldnotes cuts the breadcrumb at "Action confirmat" with no ellipsis. 04 at 1024 spends about 236 of 768 px on the top bar, title, status, path and toolbar before the canvas starts. |
| Evidence | `08-motion-lab.768.fieldnotes.png`, `04-compare.1024.*.png` |
| Authority | Direction §8 (dominant canvas); principles, Native craftsmanship |
| User impact | The clipped word reads as broken; the canvas loses room exactly where it has least. |
| Correction | Truncate the breadcrumb's middle items with an ellipsis and keep the last whole. At 1024 and below, put the status and path on one line or into the inspector. |
| Acceptance criteria | No text clips without an ellipsis at 768. At 1024 the canvas starts within the top quarter of the window. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-30: Two keyboard models for the segmented control, and two tab stops for one popover

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | 03 Behaviour, 12 Specification, 14 Focus |
| Issue | 03's Behaviour says "Each choice is a tab stop. ← → move and wrap." 12's Specification says "Tab stop: chosen, else first usable" and lists ← → ↑ ↓. On 14 the "This preview" summary text is its own focusable control beside the "This preview" button, so one popover takes two tab stops. |
| Evidence | `03-catalogue-component.html:72`, `12-specification.html:103`; `14-focus.*.png` |
| Authority | README keyboard map; `components.md` segmented-control; platform convention for radio groups |
| User impact | Implementers get two answers for the same control. Keyboard users pass the same destination twice. |
| Correction | Use 12's model (one tab stop, arrows move) on 03. Make the summary part of the button's hit target and accessible name, so there's one stop. |
| Acceptance criteria | 03 and 12 describe the same keyboard model. The "This preview" control is one tab stop. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-31: Specification redlines float free of what they measure

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | 12 Specification |
| Issue | The "12" and "4" redlines sit below the control with no leader or bracket to the edge they measure. |
| Evidence | `12-specification.*.png` |
| Authority | Direction §7 (comparison readable without decoding) |
| User impact | A reviewer has to guess which gap each number names. |
| Correction | Draw each redline as a bracket between the two edges it measures, the number beside it. |
| Acceptance criteria | Each redline touches both edges it measures. |
| Design system gap | No |

## Shared component assessment

- Reused: as in the first record, plus `disabled_button` and `inert` patterns referenced for pending controls (finding 27), `keycap`, `tooltip`, `segmented-control` inside "This preview".
- Missing shared components: unchanged from the first record. The popup button, the review toolbar, timeline, status overlay, markers and the proposed glyphs remain without catalogue entries (finding 18, deferred to L2).
- Bespoke where a shared one exists: the locked Approve button in the mock is a restyled copy of the action card's button that departs from it (finding 23). The pending transport draws its own disabled look instead of the shared one (finding 27).

## Words and composition

- Product terminology: no visible Fleet or Job anywhere in 01 to 14. A grep for fleet, job, dispatch, spawn, relay, worker and armada matched only `data-g="fleet"` glyph ids on 02, which are not rendered text. "Engine" replaces Fleet throughout. One internal build-step name leaks: "L4" on 04 (finding 24).
- Editorial quality: much tighter than the first round; subtitles and notes paragraphs are gone. What remains is repetition and two names for one thing (finding 26), and a status line that changes meaning by mode (finding 25).
- Visual composition: the canvas dominates at 1440. At 1024 the stacked header costs too much height (finding 29). The status overlay's outline still crosses specimen text (finding 9).
- Interaction quality: the Motion Lab's sending state teaches a width change and fade the product doesn't have (finding 23). The pending scenario's controls look live (27). The State popup lags the press (28). Keyboard descriptions disagree (30).
- Editorial pass: the README lists the removals (purpose subtitles on 03, 04, 05, 05b, 09; notes paragraphs; 02's eyebrow, lede, descriptions and sidebar header; 06's legend explanations; 05b's part table) and the renames (Fleet to Engine; the lane to "Simulated response time"; the family names). The renders match that list.

## Design decisions

- Existing approved requirements applied: direction §4, §7 to §11, §13, §15; assessment §5 to §7; `voyage-slice-scope.md` and `live.rs` for the approval card; `product-terminology.md`; amendment §9, §11, §12, §24.
- Proposed refinements (not approved until the owner says so): none needs the owner. Every new finding is routine under §27.
- New decisions needing the owner's approval: none blocking. One wording divergence to note: assessment §7 names the lane "Simulated Engine time"; the proposal calls it "Simulated response time". Both avoid Fleet. The proposal's wording is plainer, and the assessment should be updated to match when L5 is briefed, so the two documents agree.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Read the Midnight and Fieldnotes PNGs for every screen; opened 04, 06 and 08 in both themes over http in Playwright | |
| Widths | Partly | 1440 for all; 1024 and 768 PNGs for 04 and 08 in both themes; 04 re-rendered at 1024 in Playwright | Other screens at narrow widths are not drawn; the brief limits narrow frames to 04 and 08 |
| Interaction states | Yes, for what is drawn | 08 playback states from the `STATES` map; 08b, 08c, 13 pressed action, 09 and 04 pinned popovers, 06 Zoom menu, 10 and 10b search | Hover not drawn |
| Contrast | No | | Not measured; tokens unchanged from the first review, where they matched the packs |
| Keyboard and focus | Partly | 14 in both themes, the README keyboard map, 03 and 12 Behaviour text | No live keyboard path in mocks |
| Names and roles | Partly | `aria-label` and `role` in the HTML, including the popover's `role="dialog"` | No native label book at proposal stage |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not honoured yet |
| Reduce Motion | Yes, as drawn | 08c | No native render |
| Production parity | Yes, for the approval card | Read `voyage_slice/live.rs`, `live_tests.rs` and `shared_states.rs` against 08 and 13 | |

## Engineering handoff

1. Hold the locked Approve button's width and look in 08, 08c and 13 (finding 23) before L5 builds a scenario from it.
2. Put the Simulated label on 04 in the same top-left position (finding 3). Join each status overlay tag to its region with a leader or place it beside the region, and keep the Voyage header outline off the eyebrow (finding 9).
3. Write finding 18's acceptance criterion into the L2 brief as an exit criterion, with the `coordination` and `focus` token split (finding 20 note).
4. Take findings 24 to 31 as copy and polish in one pass.
5. No further proposal re-review is needed for these; the implementation review at L1 and L2 can check them.

## Independence

A `ux-reviewer` subagent of the implementing Job `3cffcbec`, per `ux-review-workflow.md`, Dispatch: partial independence, a separate context but the same Job and model family. This reviewer also wrote the first record, which may anchor it on its own earlier findings; the new findings come from reading the redrawn screens, the production code and the copy fresh. I saw none of the designer subagent's or the lead engineer's reasoning beyond the README and the brief.

## Resolution

Filled in by the owning Job: each finding's status, the commit that fixed it or the ruling that settled it.
