# Integrated Design Lab: visual proposal

These are hi-fi mocks of the native gpui screens for the integrated Design Lab, made for the Stage 1 UX review (direction §17). They are HTML and CSS drawn from the token values in `tokens.css`, with no new tokens. Nothing here is Rust. Section numbers refer to [docs/design/integrated-design-lab-direction.md](../../integrated-design-lab-direction.md).

To view them, serve the repository root over HTTP and open `index.html`. Pages 06 and 07 frame `01-above-deck.html` and need a server. Any page takes `?theme=fieldnotes`. The PNGs are 1440 × 900 CSS pixels.

## Screens

| Screen | What it proves | § |
|---|---|---|
| 01 Above Deck | The Voyage workspace sits inside the one shared 240 pt sidebar, Above Deck context | §3, §4 |
| 02 Engine Room landing | Engine Room is the same sidebar in another context, and Design Lab is one place in it, not a separate app | §3, §4, §5 |
| 03 Catalogue component (Midnight, Fieldnotes) | A component review is canvas first, with the preview fitted to the specimen and the specimen's logical size kept apart from the zoom | §5, §6, §15 |
| 04 Compare, equivalent pair (Midnight, Fieldnotes) | An equivalent pairing shows reference and native together with a score | §7 |
| 05 Compare, no reference | Verdict none: the notice and the native row, with nothing compared and no score | §7 |
| 05b Compare, anatomy only | Verdict anatomy-only: the reference with numbered parts mapped to the native block, and no score | §7 |
| 06 Full composition (Midnight, Fieldnotes) | The 1440 × 900 composition with Fit, window presets, Actual size and a toggle showing what is built | §8 |
| 07 Full canvas | Lab chrome is hidden, the composition is at actual size, and there is one way back | §8 |
| 08 Motion Lab (Midnight, Fieldnotes) | A timeline with transport, scrubbing, speed, events, motion tokens and simulated Fleet time on its own lane | §10, §11 |
| 09 This preview | Appearance, assets and Reduce Motion for this canvas only, kept apart from app settings | §9, §13 |

## Decisions

**Navigation and shell**
- The sidebar has 28 pt rows and no area chevrons. Long names truncate and show a tooltip. This matches the production sidebar's density.
- Inside the Lab, a back control at the top of the sidebar replaces the foot context row, so there is one way out and the foot is not used twice.
- The Engine Room tooltip says only what is true today, with no promised features.
- The catalogue families come from §5. The Application experiences family (Above Deck, Engine Room) is this proposal's own.

**Component review**
- Blocks have a divider border in Midnight, as plugin_host/page.rs draws them.
- Plan steps use dots, as in the 10B specimen.
- A quiet button on an elevated surface gets the window background and a hairline, or it vanishes into the surface.
- Compare appears only where `pairings.json` records a pairing. Segmented control has no crop, so it has no Compare mode.

**Compare**
- Compare in Fieldnotes is pinned to Midnight, the theme the references were drawn in, and a label says so. Marlotte itself stays in Fieldnotes.
- To keep the Fieldnotes toolbar on one line, the zoom popup drops its "Size" label and reads "Fit · 120%".
- 05, verdict none: there is no reference, no placeholder and no score. The notice explains why the 40 pt Document row does not match the 58 pt Voyage row, and a note says what would make the two comparable.
- 05b, anatomy-only: the reference is shown at 150% with five numbered coordination markers, and a table maps each part to the native block. There is no score and no side-by-side toggle, because the content differs.

**Full composition**
- The native composition leaves out what the slice has not built: header chips and the project switcher chevron. The legend lists them as Not built, along with the atmosphere slot.
- The status overlay is a toggle. Its tags come from the region rectangles, and its counts (5 built, 4 partial, 3 not built) come from docs/design/voyage-slice-scope.md.
- Zoom shows the computed fit (Fit · 67%). The window presets set the width, and the height follows the window.
- The caption always gives the logical size next to the scale it is shown at.

**Full canvas**
- The only chrome is one floating control at the bottom centre: Back to review (⇧⌘F), Window and Zoom.
- A Simulated label in the corner marks the fixture feed.

**Motion Lab**
- Timing comes only from registry durations: dur-press 100, dur-feedback 80, dur-arrival 280, curve-standard.
- The status and the detail panel both say the family's motion specification is still pending.
- Simulated Fleet time sits on its own lane with a coordination outline, so it cannot be read as motion duration.
- The playhead handle shows only on the ruler.
- The detail panel is a toggle, not a permanent column.

**This preview**
- The popover is grouped into Appearance, Assets and Motion, with a Reset button.
- Appearance settings (⌘,) is a separate link row, so per-canvas changes are not mixed up with app-wide ones.
- The toolbar shows the pinned preview state as text ("Fieldnotes · Expedition Crew").

**Overlays**
- Every overlay is flat on elevated with a divider edge and no shadow, as Marlotte draws its overlays.

**Padding the design hook flagged**
- The keycap (4 pt sides), tooltip (8 × 4 pt) and resource chips (2 × 8 pt) match the production specimens: the 10B ⌘K keycap, the shared_states tooltip and the resource_row chip. They stay as drawn.
- The flags on the presence truncation and the places rows were false positives.
- The real problem was the note buttons in 01 overflowing at 1024. The row now wraps.

**Small text the hook flagged**
- The 11 px text in 07 is the mono-sm and keycap text roles from the registry, so it stays.

## Could not be matched to a reference

- Most glyphs are proposed. glyphs.rs has 14: the five places, sidebar, search, more and the six status shapes. Everything else in `glyphs.svg` is drawn in their style but has no production glyph yet. That covers the Engine Room places, the Lab families, chevrons, updown, the transport glyphs, expand and collapse, inspector, appearance, info, side-by-side, stacked and drag.
- The Lab's own chrome has no specimen: review head, toolbar, timeline, popover and status overlay.
- The comparator scores in 04 (98.7% and the others) are illustrative.
- The shortcuts ⌥⌘↓, ⌥⌘↑ and ⇧⌘F are provisional.
- System fonts stand in for Voyage Label and Voyage Action.
- The Voyage row width in 05 (427 pt) is assumed.
- The Motion Lab scenario and its fixture `motion/delayed-ack` are proposed. No motion specification exists for the family yet.
- The presence card has no tier-2 specimen, so 09 follows 10B anatomy.
- The status overlay in 06 has no reference.
- 01 uses an illustrative V-07 fixture, not the slice's GPUI Consolidation fixture.
