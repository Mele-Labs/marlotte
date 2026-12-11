# UX review: integrated-design-lab, proposal

| | |
|---|---|
| Date | 2026-12-10 |
| Stage | `proposal` (Stage 1 of 2, substantial work, direction §17) |
| Owning Job | Armada session `3cffcbec` (lead engineer, slot-1) |
| Build | Branch `armada/session-3cffcbec` at `180dece`. Nothing of the integrated Lab is built; the proposal is HTML and CSS mocks. |
| Reviewer | `ux-reviewer` subagent of Job `3cffcbec` |
| Input | The review input in the dispatch message, and `docs/design/proposals/integrated-design-lab/` (`README.md`, `index.html`, screens 01 to 09 with 05b, PNGs at 1440 × 900) |

## Summary

The proposal gets the big moves right: one shared sidebar whose content changes by context, a canvas-first review surface, honest verdicts for references (equivalent, anatomy-only, none), a full canvas with one way back, a Motion Lab with simulated Fleet time on its own lane, and a "This preview" popover that keeps per-canvas settings apart from app settings. It carries no nautical decoration and no new tokens: every colour, size, curve and duration in `tokens.css` that I spot-checked matches the packs and registry v1. It is held back by two things that should change before L1 to L5 build on it. The same preview settings also appear outside "This preview" with a different model, and the Motion Lab is drawn on a scenario whose family has no motion specification, with a component state the slice scope does not define. Around those are consistency gaps in the toolbar, the Compare rule, the sidebar labels, and states that are not drawn yet (keyboard, focus, narrow widths, search).

## Verdict

Changes required

## Findings

Rank mapping for the dispatching Job: Blocking is Blocking; Major is Should fix; Minor and Suggestion are Consider.

### UXR-20261210-integrated-design-lab-1: Preview settings appear outside "This preview", with a different model

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Review toolbar on 04, 05, 05b (Theme popup) and 08 (Reduce Motion checkbox), against the 09 popover |
| Issue | 09 sets appearance and Reduce Motion for the canvas in one grouped popover. Reduce Motion there has three choices: Follow app, On, Off. The same settings also sit loose in the toolbar. On 04, 05 and 05b a "Theme" popup sits beside State. On 08 a plain "Reduce Motion" checkbox sits beside "This preview". Neither says it is local to the canvas. The checkbox has two states for a three-state setting, so unchecked could mean Off or Follow app. On 04 Fieldnotes the canvas setting shows three times: the Theme popup, the outlined "This preview" button and the text "Pinned to Midnight". |
| Evidence | `04-compare.*.png`, `05-compare-no-reference.midnight.png`, `05b-compare-anatomy-only.midnight.png`, `08-motion-lab.*.png`, `09-preview-controls.midnight.png` |
| Authority | Direction §9 ("Clearly distinguish local review overrides from application-wide settings", "Do not expose every setting as a permanent top-level button"), acceptance criterion 10, assessment §6 ("The controls are labelled 'This preview' and grouped apart"). `authority.md` precedence: approved direction. |
| User impact | A reviewer can't tell whether the toolbar Theme or the Reduce Motion checkbox changes the app or only the canvas, or which control wins when they disagree. This is the separation the owner asked for in so many words. |
| Correction | Keep every appearance, asset and motion override only in "This preview". The toolbar shows the override summary as text beside the button, as 09 already does ("Fieldnotes · Expedition Crew", "Reduce Motion on"), and clicking the text opens the popover. On Compare, the theme pin is a line in that summary ("Pinned to Midnight, the reference's theme") and a disabled-with-reason choice inside the popover. If the Motion Lab needs a one-press Reduce Motion, use the same three-state control, inside or directly under the "This preview" label. |
| Acceptance criteria | Each setting has one control on every screen. No theme, pack or Reduce Motion control sits outside "This preview". The Motion Lab's Reduce Motion has the same three states as 09. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-2: The Motion Lab is drawn on a scenario with no motion specification and an undefined state

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | 08 Motion Lab, scenario `motion/delayed-ack` |
| Issue | The only Motion Lab screen plays a scenario from Interruptions and recovery. Its own header says that family's motion specification is pending. It still gives events motion tokens (press 100 and feedback 80 at the press, arrival 280 when the approval settles), and it draws a "Sent, waiting for Fleet 1.5 s" chip inside a First mate note. The slice's approval card goes requested, pressed, sending ("Approving…"), approved (receipt line). It has no "Sent, waiting for Fleet" state. The README discloses that the scenario is proposed, but L5 would build its first scenarios from this screen. |
| Evidence | `08-motion-lab.*.png`, `08-motion-lab.html`; `voyage-slice-scope.md`, Approval action card table; assessment §7 ("Only families with an approved spec go in now … The rest of §11 appears as listed scenarios with 'Waiting on the motion specification' and no invented motion") |
| Authority | Direction §11 ("Do not invent missing motion specifications"), assessment §7, `voyage-slice-scope.md` (approved slice states). `authority.md`: approved direction, then the scope. |
| User impact | The showcase would set the timing and wording of a family the owner has said will come with its own specification, and teach implementers a state the product does not have. |
| Correction | Redraw 08 on a scenario the assessment allows now, using the slice's own states and words: the approval card going requested → pressed → sending ("Approving…") → approved, or popover open and close, or drag lift and insertion. Draw `delayed-ack` as what a pending scenario looks like: selectable, no playback, "Waiting on the motion specification", and the fixture's event list without motion bars. |
| Acceptance criteria | 08's playable scenario uses only states in `voyage-slice-scope.md` or a family named in assessment §7. A second frame shows a pending scenario with no timing drawn. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-3: The Simulated label is missing from most specimen surfaces, and pressing a fixture action is undefined

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Canvas frame on 03, 04, 05, 05b, 06, 09 |
| Issue | Only 07 (corner) and 08 (over the specimen) carry the Simulated label. 06 says "Fixture feed, simulated" in muted caption text. 03, 04, 05, 05b and 09 say nothing, though every specimen is fixture-driven. No screen says what happens when a reviewer presses "Approve Step 3", "Delegate Step" or "Inspect" inside a specimen or composition. |
| Evidence | `grep -n -i simulated *.html` in the proposal folder: only 06, 07 and 08 match |
| Authority | Assessment §6 ("The canvas frame carries the Simulated label"), direction §10 ("Simulated scenarios must be clearly identified as simulations") and §13 ("Real runtime inspection is clearly distinguishable from simulated review"). |
| User impact | If the label shows up only sometimes, its absence starts to look like "this is live". A reviewer who presses Approve in a composition gets no word on whether anything was sent. |
| Correction | Put the same Simulated label in the same place on every canvas frame: top-left of the canvas, as in 08. Draw one frame of a pressed fixture action: the specimen moves to its next fixture state, and a quiet line says "Simulated: nothing was sent". |
| Acceptance criteria | Every canvas in 03 to 09 shows the label in one position. One frame shows a pressed action's simulated acknowledgement. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-4: When Compare appears follows two different rules

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Review mode switch on 03 (Segmented control) and 05 (Voyage row) |
| Issue | The segmented control has an accepted reference (accepted_07) with no crop, and it gets no Compare mode; the reason sits in small text under Behaviour. The Voyage row has no accepted reference at all, and it gets a Compare mode that opens on a notice. The README's rule ("Compare appears only where `pairings.json` records a pairing") explains the difference to an engineer, but a reviewer sees Compare sometimes present for no reference and sometimes absent when there is one. |
| Evidence | `03-catalogue-component.midnight.png` (modes Preview, States, Specification; "No rendered reference crop exists, so Compare is not offered"), `05-compare-no-reference.midnight.png` |
| Authority | Direction §7 ("Where an exact equivalent reference is unavailable, identify the limitation explicitly"), §6 (contextual modes); principles, Native craftsmanship ("Predictable navigation") |
| User impact | Reviewers learn to hunt for reference status in different places per component. |
| Correction | One rule. My pick: every catalogue component has Compare, and the mode opens on its verdict: equivalent (04), anatomy-only (05b), none (05), or "reference has no crop" for 03, using the 05 notice layout. Hiding Compare whenever the verdict isn't `equivalent` or `anatomy-only` would also work, with the verdict line in the header. Either is routine and needs no owner ruling. |
| Acceptance criteria | 03 and 05 follow the same rule, and the reference status is always in the same place. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-5: The anatomy-only comparison never shows the native block

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | 05b Compare, Block wrapper |
| Issue | The reference shows at 150% with five numbered markers. The native side exists only as text in the table's third column ("Status chip, summary and a 3 × 4 ink matrix, 340 pt block"). The reviewer can't see the native drag handle, owner chip or Inspect button the table claims match. |
| Evidence | `05b-compare-anatomy-only.midnight.png` |
| Authority | Direction §7 ("Support stacked and side-by-side comparison where appropriate"), §2 (inspecting the actual native application) |
| User impact | An anatomy check that shows one side only asks the reviewer to trust the table, which is what the Lab exists to replace. |
| Correction | Stack the native block under the reference at the same zoom, with the same numbered markers on its parts. Keep "no score" and the "not a fidelity comparison" line. Let the table collapse once both sides are visible. |
| Acceptance criteria | 05b shows both blocks with markers 1 to 5 on each. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-6: The zoom control and the toolbar order change from screen to screen and with the theme

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Review toolbar, 03 to 06 and 09 |
| Issue | One zoom control has five labels: "200%" (03, 09), "Fit · 120%" (04), "Size 150%" (05, 05b), and "Zoom Fit · 67%" plus a separate "Actual size" button (06). The README says Fieldnotes drops the "Size" label to fit one line, so the toolbar also differs by theme. The controls' order changes per mode: State, Host, zoom (03); views, Theme, State, zoom (04); Theme, State, Size (05). |
| Evidence | The PNGs named; README, Compare decisions |
| Authority | Direction §6 ("Use established native controls … contextual toolbars"), §15 ("Consistent … styling", "Avoid … inconsistent component styling"); principles, Native craftsmanship ("Consistent geometry", "Predictable navigation") |
| User impact | Reviewers relearn the toolbar per screen, and a theme switch moves controls, which breaks the "same pixels across reviewers" promise for the chrome itself. |
| Correction | One zoom popup everywhere, labelled "Zoom", reading "Fit · 120%" or "100%". Its menu holds Fit, Actual size (⌘0) and the presets, so 06 loses its separate "Actual size" button. Fix the order: mode-specific controls (views, Window), then State, then Host, a divider, Zoom; right side: preview summary, "This preview", inspector toggle, full canvas. If it doesn't fit, overflow into a More menu rather than dropping labels, and do it the same way in both themes. |
| Acceptance criteria | Every toolbar has the same zoom control with the same label in both themes, in the same order, at 1440 and 1024. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-7: Sidebar labels truncate, and "Engine Room" appears twice

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Design Lab sidebar content, 03 to 09 |
| Issue | At the default 240 pt, 6 of 14 catalogue families and one area truncate: "Collections and resour…", "Drag and resize intera…", "Crew identity and portr…", "Action and decision ca…", "Feedback and shared …", "Specifications and revi…". In 06, the Application experiences family "Engine Room" sits under the "‹ Engine Room" back control, so two rows with the same name do different things. The README says the experiences families are the designer's own naming. |
| Evidence | `03-catalogue-component.midnight.png`, `06-full-composition.midnight.png`, `labshell.js` |
| Authority | Direction §15 ("Clear information hierarchy", "Compact, legible controls"), §5B ("Do not invent a parallel component taxonomy"); principles, Native craftsmanship |
| User impact | The catalogue's main scanning surface hides the words that tell families apart ("Feedback and shared …" could be anything). The duplicate name invites a wrong click. |
| Correction | Keep the §5B taxonomy and give each family a short display label that maps one to one, with the full name in the tooltip and in the review header's eyebrow: "Collections", "Drag and resize", "Crew", "Decision cards", "Feedback and states", and "Specs and reviews" for the area. Rename the experiences families so neither repeats a navigation context, for example "Above Deck screens" and "Engine Room screens", or list experiences flat with the context in each row's secondary text. |
| Acceptance criteria | No sidebar row in the Lab truncates at 240 pt. No row repeats the back control's label. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-8: Pending scenarios and empty families differ only by ink colour

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Motion Lab sidebar (08); empty catalogue families (03 to 09) |
| Issue | Scenarios waiting on a specification ("Human input requests" to "State reconciliation") use `disabled-ink`, and ready ones use the primary ink. Empty families ("Living conversations 0") use `disabled-ink` against `ink-secondary`, which are #8FA3B3 and #A4B6C4 in Midnight and #5B635E and #4C544F in Fieldnotes, nearly the same. No glyph or text says why a row is dim. The seven collapsed motion families give no sign of how many of their scenarios are playable. |
| Evidence | `lab.css:79,83`, `labshell.js` (`ready=false`), `08-motion-lab.*.png`, `tokens.css` |
| Authority | Principles, Accessibility ("Non-color state distinctions"); direction §5C ("Clearly distinguish implemented experiences, partial implementations and future design references") |
| User impact | Reviewers open scenarios that can't play, and a colour-blind or low-contrast reviewer can't tell them apart at all. |
| Correction | Give pending rows a status glyph from `glyphs.rs` (the waiting shape) and the tooltip "Waiting on the motion specification". Show family counts as "1 of 9" playable. Empty families either hide, or open on a "None in the catalogue yet" empty state; don't leave a row that opens on nothing. |
| Acceptance criteria | In grayscale, a pending scenario and an empty family can be told from ready ones. Counts say how many are playable. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-9: The status overlay covers what it labels, and its legend depends on colour

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | 06 Full composition, Status on |
| Issue | Nine tags sit on top of the regions they name. In Fieldnotes "Plugin block" clips the title "Live Verificatio"; "Action card" covers the end of "First mate · Note"; "Inspector" sits over the inspector heading; "Presence card" covers the presence text. In the legend, Built and Partial are both filled dots that differ only by colour (success against attention). |
| Evidence | `06-full-composition.fieldnotes.png`, `06-full-composition.midnight.png`, `06-full-composition.html:20` |
| Authority | Direction §8 (the canvas is for reviewing the specimen), §15 ("Excessive use of pills and badges"); principles, Accessibility ("Non-color state distinctions") |
| User impact | With the overlay on, the composition can't be judged, and status needs colour vision to read. |
| Correction | Put each tag outside its region, on the dashed edge in the gutter, or show it only on hover or focus of a region, with a list of regions in the inspector. Use the status glyphs (done, partial, not built) in both the tags and the legend. |
| Acceptance criteria | With Status on, no specimen text is covered in either theme, and the legend reads in grayscale. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-10: Keyboard paths and focus are not designed for the Lab's own chrome

| | |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Sidebar tree, Lab search, review toolbar, Compare, Motion Lab timeline, full canvas |
| Issue | No screen draws a focus ring (`grep 'ring'` finds none in the screens). The only keyboard notes are "Play (Space)" in a tooltip and ⇧⌘F. Nothing says how to scrub, step event to event, or reset the timeline without a pointer, how to move through the tree, how to reach Lab search (two search fields are visible: "Search & commands ⌘K" and "Search the Lab"), or whether Esc leaves full canvas. |
| Evidence | Proposal HTML (`grep` for `ring`, `title=` and `aria-`); `08-motion-lab.html:118-127` |
| Authority | Direction §15 ("Keyboard accessibility", "Consistent focus treatments"), acceptance criterion 14; principles, Accessibility; the app contract's keyboard and pointer parity |
| User impact | The timeline is a new direct-manipulation control. Without a keyboard model it can't be reviewed without a pointer, and implementers will invent one per control. |
| Correction | Write a keyboard map and draw focused states for a tree row, a toolbar popup, the mode switch and the timeline playhead. A starting map: tree arrows with type-ahead; one shortcut for Lab search, and ⌘K's relation to it stated; Space play and pause; ← and → move one frame; ⇧← and ⇧→ jump to the previous or next event marker; Home resets; Esc closes a popover first, then leaves full canvas. |
| Acceptance criteria | The map is in the proposal or the L2 and L5 briefs. Focused frames exist for the four controls in both themes. |
| Design system gap | Yes, UXR-20261210-update-channel-21 (keyboard and focus missing from a proposal) |

### UXR-20261210-integrated-design-lab-11: Narrow widths are not drawn, and the layouts break at 1024

| | |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | 04 Compare, 08 Motion Lab, at 1024 and 768 |
| Issue | Every PNG is 1440 × 900. I opened the mocks at 1024 × 768, where the sidebar is still docked (it overlays only below 1024, assessment §1). The 04 toolbar runs off the right edge, losing "This preview" and full canvas, and the side-by-side pair overflows instead of refitting. On 08 the time readout wraps, the speed and "This preview" controls overlap the detail panel, and the ruler labels collide. The mocks aren't built to reflow, so this shows the design is undecided at 1024, not how gpui would draw it. |
| Evidence | Playwright renders of `04-compare.html` and `08-motion-lab.html` at 1024 × 768, read and then discarded |
| Authority | Direction §8 ("Support … other relevant responsive widths"), §15 ("Appropriate responsive behavior"); registry widths 1440, 1024, 768, 360 |
| User impact | Reviewers on a laptop or in a split window are the common case, and the Lab's densest screens are the ones without a plan. |
| Correction | Draw 04 and 08 at 1024 and 768. Below a set width, side-by-side becomes stacked; the toolbar overflows into More (finding 6); the Motion Lab detail panel starts closed and opens as an overlay; the timeline keeps a minimum px per second and scrolls. |
| Acceptance criteria | 04 and 08 drawn at 1024 and 768 in Midnight and Fieldnotes, with nothing overlapping or clipped. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-12: Search, States, Specification and Reduce Motion playback are not drawn

| | |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Lab search; the States and Specification modes; the Motion Lab under Reduce Motion |
| Issue | Acceptance criterion 4 asks for a searchable catalogue, but no screen shows a query, results across families and areas, or no results. States is the direction's answer to "component states presented as navigation", and it is offered on 03, 04 and 09 but never drawn, so it's unclear how it relates to the State popup on the same screens. Specification is never drawn. The Motion Lab under Reduce Motion isn't drawn, though §10 names Reduce Motion validation. Foundations and Specifications and reviews aren't drawn either; §17's Stage 1 list doesn't require them, so that is noted, not counted. |
| Evidence | Screens 01 to 09 |
| Authority | Direction §17 Stage 1 list (component catalogue, component review experience, Motion Lab), §6, §10; acceptance criteria 4 and 14 |
| User impact | L2 and L5 would build search, States and Reduce Motion playback with no reviewed design. These are the parts that most decide whether the Lab beats the old harness. |
| Correction | Draw search with a query and grouped results, and its empty state; States as a grid of the component's states at actual size, each with its name, with the State popup either dropped or defined as "the state shown in Preview"; one Specification frame; 08 with Reduce Motion On, showing what each motion bar becomes. |
| Acceptance criteria | Those frames exist in Midnight and at least one in Fieldnotes, and the States and State popup relationship is written down. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-13: Whether the Engine Room belongs to the project is shown two ways

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | 02 breadcrumb and sidebar header; 03 to 09 breadcrumbs |
| Issue | 02 says the Engine Room holds tools "for looking at Marlotte rather than at your project", yet its breadcrumb reads "Marlotte / Marlotte Redesign / Engine Room" and its sidebar header names the project. From 03 on, the breadcrumb drops the project: "Marlotte / Engine Room / Design Lab / …". |
| Evidence | `02-engine-room.midnight.png`, `03-catalogue-component.midnight.png` |
| Authority | Direction §4 ("The application shell should remain coherent throughout these transitions") |
| User impact | A small wobble in the shell's sense of place, exactly where the direction asks for coherence. |
| Correction | Pick one. The Lab is app-wide, so drop the project from 02's breadcrumb and header as well, and restore it on return to Above Deck. The Engine Room's project-scoped places (sessions, Jobs) can add a project crumb when they land. |
| Acceptance criteria | 02 and 03 breadcrumbs agree. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-14: "This preview" copy

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | 09 popover |
| Issue | "Reset to app settings" sits one row above "Appearance settings… ⌘,", and it can be read as resetting the app's settings. The header "Marlotte stays Midnight" is fixed text. Opening 09 with `?theme=fieldnotes` still says Midnight. |
| Evidence | `09-preview-controls.midnight.png`; my Fieldnotes render of `09-preview-controls.html` |
| Authority | Direction §9 |
| User impact | The one button meant to undo local changes is the one most likely to be read as touching global ones. |
| Correction | "Clear preview changes". The header names the app's current appearance from the runtime. |
| Acceptance criteria | Copy changed, and the header is correct in both themes. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-15: Host label contradicts itself on 03

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | 03 toolbar and caption |
| Issue | The toolbar popup reads "Host Inspector section", and the caption under the canvas reads "Host surface: sidebar". |
| Evidence | `03-catalogue-component.html:48,66` |
| Authority | Direction §7 (equivalent context, stated plainly) |
| User impact | The reviewer can't tell which surface the specimen is drawn on, and that changes its colours. |
| Correction | Make the caption read from the Host popup. |
| Acceptance criteria | Caption and popup agree on every screen. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-16: The source path reads as primary content

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Review header, 03 to 09 |
| Issue | `crates/marlotte/src/shared_states.rs · segmented` is in primary ink mono directly under the description, brighter than the description itself. |
| Evidence | `03-catalogue-component.midnight.png` |
| Authority | Direction §15 ("Debug labels presented as primary user-facing content") |
| User impact | The header's second-strongest line is the one reviewers other than engineers need least. |
| Correction | Use `ink-secondary` for the path, or move it into Specification with a copy action, and keep the reference and status line. |
| Acceptance criteria | The path is visibly below the description in hierarchy. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-17: The comparator bar reads as approval, and the equivalent example isn't one yet

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | 04 score bar and header |
| Issue | "✓ Within tolerance" in success colour leads the score bar, but the comparator measures layout and colour outside text, not quality (`ux-review.md`, Evidence). 04 also presents shared-states offline in Midnight as "Equivalent pair", while the assessment's audit (§5) marks that pair Partial today. The README says only that the scores are illustrative. |
| Evidence | `04-compare.midnight.png`; assessment §5 |
| Authority | `ux-review.md` ("The score covers layout and colour outside the text, not quality"); direction §7 |
| User impact | A green check under a side-by-side invites approval on the comparator's word. An example pair that isn't equivalent yet sets an expectation L4 has to meet. |
| Correction | Label the bar "Comparator" and lead with the numbers, with the check only on the "within tolerance" figure. Caption 04 "after the L4 fixture correction", or draw the one pair equivalent today (crew-avatar, art off, Midnight). |
| Acceptance criteria | The bar names what it measures, and 04's pair is either equivalent today or labelled as future. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-18: The Lab's own chrome and most of its glyphs have no specimen

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | Review header, toolbar, popup button, timeline, "This preview" popover, status overlay; glyphs in `glyphs.svg` |
| Issue | Known gap, judged here. The Lab adds about six reusable controls and roughly 25 glyphs (`glyphs.rs` has 14). None has a specimen or a catalogue entry. The popup the toolbar relies on is the shared dropdown, which `components.md` lists as in progress in a paused Job. |
| Evidence | README, "Could not be matched to a reference"; `components.md` |
| Authority | Principles, Shared design system ("If a shared component is missing, coordinate … and register it in Design Lab"); direction §2 ("The Design Lab itself must demonstrate the quality … of the design system") |
| User impact | The Lab would be the one Marlotte surface its own process doesn't check. |
| Correction | Before L2, add catalogue entries for the toolbar, the popup button (resume or take over the shared dropdown), the timeline and the status overlay, and add the proposed glyphs to `glyphs.rs` with a Glyphs specimen. |
| Acceptance criteria | Each Lab control appears in the Lab's own catalogue at implementation review. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-19: Small specimens open magnified

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | 03, 09 (200%), 05 (150%) |
| Issue | Small components open at 150 to 200% to fill the canvas. At 2×, hairlines, pixel snapping and type rendering aren't what ships. |
| Evidence | `03-catalogue-component.midnight.png`, `09-preview-controls.midnight.png` |
| Authority | Direction §8 ("Clearly communicate the difference between the specimen's logical dimensions and the scaled preview"); principles, Native craftsmanship |
| User impact | First impressions of fidelity come from a magnified view. |
| Correction | Open small specimens at 100% in a fitted frame, with 2× one step away in Zoom. Or show a 1× thumbnail beside the magnified view. |
| Acceptance criteria | A reviewer sees the 1× rendering without changing a control. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-20: Coordination colour carries several unrelated meanings

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | 05b numbered markers, the Simulated label (07, 08), the simulated Fleet time lane and the selected bar ring (08) |
| Issue | All four use `coordination`. In Midnight, `focus` is the same #8FA2F7, so markers and the selected bar look like focus rings. |
| Evidence | `tokens.css`; `packs/midnight/pack.json` (`coordination` and `focus` both #8FA2F7); `08-motion-lab.html:41` |
| Authority | Principles, Themes and assets (semantic roles); direction §15 ("Semantic use of color") |
| User impact | A colour that means crew coordination also means "simulated", "annotation" and "focus" here. |
| Correction | Keep `coordination` for simulated Fleet time, if that's the role the Lab settles on. Draw annotation markers in `ink-secondary` on `elevated`, and keep `focus` for focus only. |
| Acceptance criteria | Each Lab use of `coordination` has one meaning, written in the Lab's spec. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-21: The way between contexts moves, and ⌥⌘↑ is unspecified in the Lab

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Sidebar foot (01, 02) against the Lab's top back control (03 to 09) |
| Issue | Above Deck and the Engine Room switch context from a foot row with a shortcut. The Lab switches from a back control at the top, with no shortcut shown. Going from the Lab to Above Deck takes two steps, and nothing says whether ⌥⌘↑ works from inside the Lab. |
| Evidence | `01-above-deck.midnight.png`, `02-engine-room.midnight.png`, `03-catalogue-component.midnight.png` |
| Authority | Direction §4 ("Provide a clear return action", "The application shell should remain coherent") |
| User impact | Muscle memory built in two contexts fails in the third. |
| Correction | Keep the top back control. State that ⌥⌘↑ goes straight to Above Deck from the Lab, and show it in the back control's tooltip. |
| Acceptance criteria | The shortcut's behaviour in the Lab is written down. |
| Design system gap | No |

### UXR-20261210-integrated-design-lab-22: The Engine Room heading promises more than the page holds

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | 02 heading |
| Issue | "How Marlotte itself is running" heads a page where seven of eight places are "Not yet available". |
| Evidence | `02-engine-room.midnight.png` |
| Authority | Principles, Human-centered agent activity ("Do not claim operational states that are not supported by runtime evidence") |
| User impact | Small, but it is the first thing the Engine Room says. |
| Correction | "Engine Room" as the heading, and the existing lead sentence. |
| Acceptance criteria | The heading claims nothing the page doesn't show. |
| Design system gap | No |

## Shared component assessment

- Reused: `SidebarShell` region, width, collapse and overlay (assessment §1); `nav-row`; `top-bar`; `search-field`; `keycap`; `segmented-control` (mode switch, speed, window presets); `tooltip` (02); `menu`-style popover with a divider edge and no shadow; `block-wrapper`, `plan-step-row`, `resource-row`, `action-card`, `presence-card` and `inspector-panel` inside the compositions.
- Missing shared components: popup button or select (the shared dropdown is in progress in a paused Job, `components.md`); checkbox (already open as UXR-20261210-update-channel-24); a disclosure tree row with a count (`nav-row` has no disclosure or nesting state); the review toolbar; the timeline and scrubber; the status overlay and legend; numbered annotation markers; about 25 glyphs (finding 18).
- Bespoke where a shared one exists: none found. The two Reduce Motion controls (finding 1) are one setting drawn as two different controls, not a bespoke copy of a shared one.

## Design decisions

- Existing approved requirements applied: direction §4 (one sidebar, three contexts, return action), §7 (equivalence verdicts), §8 (dominant canvas, logical against scaled size, full canvas), §9 ("This preview" kept apart), §10 and §11 (motion against simulated time; no invented specs), §13 (Simulated), §15 (no nautical decoration, no new tokens, no walls of buttons); assessment §5 to §7; `voyage-slice-scope.md` approval states; registry v1 motion durations and curves.
- Proposed refinements (not approved until the owner says so): none needs the owner. Findings 4, 6, 7, 13 and 19 are routine choices the owning Job can make under the direction.
- New decisions needing the owner's approval: none. The Engine Room's scope (project or app-wide, finding 13) is only a display choice for now; it becomes a real decision when the Engine Room's project-scoped places (S5) are designed.
- Noted: the direction has 17 numbered acceptance criteria. The review input and assessment §9 (L6) say 18.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Partly | Read every supplied PNG: Midnight for all 10, Fieldnotes for 03, 04, 06, 08. Opened 09 with `?theme=fieldnotes` over http. | Fieldnotes for 01, 02, 05, 05b and 07 not rendered; the mocks support it, but I sampled one |
| Widths | Partly | 1440 × 900 PNGs. 04 and 08 opened at 1024 × 768 in Playwright. | 768 and 360 not rendered. The mocks don't reflow, so narrow renders show undrawn design (finding 11), not native behaviour |
| Interaction states | Partly | The states drawn in the mocks, and their HTML | States mode, search, focus, pressed fixture actions, pending scenarios and Reduce Motion playback aren't drawn (findings 3, 8, 10, 12) |
| Contrast | Partly | Spot-checked `tokens.css` against `packs/*/pack.json` and registry v1 (coordination, focus, inks, durations, curves): they match | No contrast measured. `both_appearances_meet_the_contrast_minimums` not run: nothing is native yet |
| Keyboard and focus | No | `grep` of the mocks for focus rings and keyboard notes | Not designed (finding 10) |
| Names and roles | No | `title` and `aria-label` present on a few icon buttons | No native code or label book to read at proposal stage |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | Not drawn for the Motion Lab (finding 12); no native renders exist |

## Engineering handoff

1. Redraw 08 on an allowed scenario, using the slice's approval-card states, and add a pending-scenario frame for `delayed-ack` (finding 2).
2. Move every appearance, asset and motion override into "This preview" alone, with a text summary in the toolbar; make Reduce Motion three-state everywhere (finding 1).
3. Settle the toolbar: one Zoom control, a fixed order, an overflow menu, the same in both themes (finding 6). Settle the Compare rule (finding 4) and show the native block in anatomy-only (finding 5).
4. Put the Simulated label on every canvas frame, and draw one pressed fixture action (finding 3).
5. Sidebar: short display labels, no duplicate "Engine Room", glyph and count for pending and empty rows (findings 7, 8).
6. Status overlay: tags off the content, glyphs in the legend (finding 9).
7. Draw the missing frames: keyboard map and focus states; 04 and 08 at 1024 and 768; search, States, Specification; Motion Lab under Reduce Motion (findings 10 to 12).
8. Before L2, give the Lab chrome and the proposed glyphs catalogue entries, and resolve the shared dropdown's ownership (finding 18).
9. Take findings 13 to 17 and 19 to 22 as copy and polish in the same pass.
10. Add one row per finding to `docs/design/reviews/findings.md`. This reviewer was told to commit only this record, so those rows are owed. Then ask for a re-review of the redrawn frames (findings 1, 2, 4 to 12) before L1 starts.

## Independence

A `ux-reviewer` subagent of the implementing Job `3cffcbec`, per `ux-review-workflow.md`, Dispatch: partial independence, a separate context but the same Job and model family. I saw the review input in the dispatch message, the proposal folder and its README, the direction, the assessment, the principles, the slice scope, the packs and registry, and earlier review records. I saw none of the designer subagent's or the lead engineer's conversation or reasoning beyond what the README and the input state. The input listed known gaps, which may have anchored where I looked; I judged them rather than taking them as settled.

## Resolution

Filled in by the owning Job: each finding's status, the commit that fixed it or the ruling that settled it.
