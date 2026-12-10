# Design ledger

R03 (`accepted_01_marlotte_midnight_r03_design_system.md`) and the design-system ZIP (`crates/marlotte/design/reference/marlotte-design-system-v1.zip`) are historical baselines and are never edited.
When an approved later decision supersedes one of them, this ledger records it as an entry. An entry names the source it supersedes and the ruling or approval it rests on.

The machine-readable ledger is [`design-ledger.json`](design-ledger.json).
`crates/marlotte/design/fixtures/visual-check/capture.cjs` reads it and applies every correction to its specimen before it cuts references. The rendered `manifest.json` records the ledger version and, for each reference, the corrections it was cut with.

## Entries

Every entry has these fields:

| Field | Meaning |
|---|---|
| `id` | Stable name of the entry |
| `version` | The ledger version that added the entry. The file's top-level `version` is the current one. |
| `date` | Date of the approval |
| `kind` | `amendment`: supersedes a design decision in R03 or the export. `correction`: patches a tier-2 specimen's markup so that it matches R03 and the amendments. `open-question`: a decision still owed, and what holds until it is made. |
| `status` | `approved`, `provisional until native validation` (approved, but the value may still change once it is checked in the native app), or `open` |
| `supersedes` | The R03 section, export path or specimen element that is superseded |
| `rests_on` | The ruling or approval the entry rests on |
| `decision` (amendment, open question) | What holds now. An amendment may add a `spec` list. |
| `reason`, `specimen`, `markup` (correction) | Why it is corrected, the specimen directory in the ZIP, and `find`/`replace` pairs. Each `find` must match exactly once, or capture fails. |

| Version | Id | Kind | Status | Supersedes | Rests on |
|---|---|---|---|---|---|
| 1 | `focus-ring-offset` | amendment | approved | R03 state rules, "Focus ring 2pt periwinkle" (no offset) | Owner ruling 1 (Focus); design lead approval 2026-12-10 |
| 1 | `fieldnotes-focus-colour` | amendment | provisional until native validation | Export JSON `themes.fieldnotes.colors.focus` `#2E5A44` | Owner ruling 1 (Focus); design lead approval 2026-12-10 |
| 1 | `focus-spatial-handle` | correction | approved | Spatial 05, keyboard-focused handle `ring-2 ring-primary` | Owner ruling 1 (Focus); design lead approval 2026-12-10 |
| 1 | `focus-collection-row-offset` | correction | approved | Collection rows, focused row `ring-2 ring-focus` drawn flush | Owner ruling 1 (Focus); design lead approval 2026-12-10 |
| 1 | `voyage-atmosphere-asset` | amendment | approved | Export JSON `packs.celestial-seas.asset` `images/voyage_atmosphere_horizon.jpg`; the "1920×1080" caption in `accepted_06_images_visual_artifacts_study_2` | Design lead approval 2026-12-10, relayed by the owner |
| 1 | `missing-component-sheets` | open-question | open | START_HERE's claim of 10 `components/*.html` sheets, none of which is in the export | Design lead approval 2026-12-10, relayed by the owner |
| 2 | `drag-gutter-24` | amendment | approved | Spatial 05: a 24px gutter in its text, 20px (`w-5`) in its markup | Owner ruling 3 (Drag gutter); design lead approval 2026-12-10 |
| 2 | `gutter-spatial-24` | correction | approved | Spatial 05, `w-5` resting, hover and focused gutters | Owner ruling 3 (Drag gutter); design lead approval 2026-12-10 |
| 2 | `gutter-keyboard-24` | correction | approved | Keyboard/resize spec, the grabbed handle's `w-5` gutter | Owner ruling 3 (Drag gutter); design lead approval 2026-12-10 |
| 3 | `type-and-motion-host-owned` | amendment | approved | Export JSON `invariant.typographyScale` and `invariant.motion`, which runtime-themes had put in appearance | Owner ruling 4 (Type and motion) |

[reference-index.md](reference-index.md) lists every correction and the references re-cut with it, under Corrections applied to specimens.

## `drag-gutter-24`

The 24pt `host.layout.drag_gutter` is always reserved. The title and content keep their x and width whether the handle is hidden, shown, hovered, focused or held. The handle is 20pt wide, centred in the gutter. `resize_hit_min` stays 8.
`the_title_and_content_keep_their_place_in_every_handle_state` in `crates/marlotte/src/plugin_proof/tests.rs` holds it.

## `type-and-motion-host-owned`

The type scale, line heights and `host.motion_ms` are host-owned in registry v1. A pack rebinds font families and the other appearance roles the registry lists, and the loader refuses a pack that sets anything else (`refuses_a_pack_that_sets_the_type_scale_line_heights_or_motion` in `crates/marlotte/src/theme/tests.rs`). Registry v2 may add bounded overrides additively.
macOS Reduce Motion is honoured on top of the host's defaults. macOS text scaling is not honoured yet.
Crew and illustration playback runs on each animation's `frame_ms`, separate from `motion_ms`.
[runtime-themes](../contracts/runtime-themes.md#type-and-motion) carries the rule.

## `voyage-atmosphere-asset`

The production asset for the `voyage.atmosphere` illustration slot:

- Source 2400×800 px, 3:1 aspect.
- Essential content sits within the centred 1600 px horizontal safe area and within the centred 680 px vertical region, so wider banner crops keep it.
- Fit is centred cover, with the aspect preserved and never stretched. The host owns clipping and radius.
- PNG or lossless WebP, sRGB, with no text baked in.
- The accessible description comes from the pack manifest.
- Midnight and Fieldnotes get coordinated illustration variants.
- Static artwork at first.
- The slot collapses when the asset is unavailable or invalid. Registry v1 already gives `voyage.atmosphere` the fallback `collapse`.
- Not used in 10B.

## `missing-component-sheets`

Design will reconcile the ten missing `components/*.html` paths against the real archive before making replacement specimens.
Until then `accepted_02_foundational_ui_primitives_sheet` is the primitives reference.

## Focus validation (version 1)

`focus` against every ground it is drawn on, and against the fill of a focused control the ring sits beside. The threshold is 3:1. `hover` falls back to `elevated`, `pressed` to `selection`, and Midnight `card` to `sidebar`.

| Ground or control fill | Midnight `#8FA2F7` | Fieldnotes `#586FD5` | Fieldnotes before (`#2E5A44`) |
|---|---|---|---|
| window | 7.65 | 3.77 | 6.58 |
| canvas / surface | 7.32 | 4.08 | 7.12 |
| sidebar | 6.88 | 3.64 | 6.35 |
| elevated / hover / card | 6.12 (card 6.88) | 4.52 | 7.89 |
| selection / pressed | 4.89 | 3.66 | 6.39 |
| disabled-surface | 6.12 | 3.41 | 5.95 |
| code-surface | 7.65 | 3.65 | **2.09** |
| primary fill (flush) | **1.30** | **1.75** | **1.00** |

Flush on a primary fill the ring fails in both themes. The 2pt offset puts the surface between the ring and the fill, so the ring is read against the surface. `crates/marlotte/src/theme/tests.rs` (`both_appearances_meet_the_contrast_minimums`) holds focus to 3:1 on every surface and on `code-surface`.
