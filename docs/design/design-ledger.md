# Design ledger

R03 (`accepted_01_marlotte_midnight_r03_design_system.md`) and the design-system ZIP (`crates/marlotte/design/reference/marlotte-design-system-v1.zip`) are historical baselines and are never edited.
When an approved later decision supersedes one of them, this ledger records it as an entry. An entry names the source it supersedes and the ruling or approval it rests on.
A design addendum received after the freeze is registered here too, as an `addendum` entry.

The machine-readable ledger is [`design-ledger.json`](design-ledger.json).
`crates/marlotte/design/fixtures/visual-check/capture.cjs` reads it and applies every correction to its specimen before it cuts references. The rendered `manifest.json` records the ledger version and, for each reference, the corrections it was cut with.

## Entries

Every entry has these fields:

| Field | Meaning |
|---|---|
| `id` | Stable name of the entry |
| `version` | The ledger version that added the entry. The file's top-level `version` is the current one. |
| `date` | Date of the approval |
| `kind` | `amendment`: supersedes a design decision in R03 or the export. `correction`: patches a tier-2 specimen's markup so that it matches R03 and the amendments. `clarification`: the design lead explains what an existing decision means and changes none; it supersedes nothing. `open-question`: a decision still owed, and what holds until it is made. `addendum`: a design input received after the freeze, kept byte for byte in `crates/marlotte/design/reference/addenda/` beside its `.sha256`. |
| `status` | `approved`, `provisional until native validation` (approved, but the value may still change once it is checked in the native app), `open`, `settled` (an open question a later entry answers; `settled_by` names it), or `review candidate` (an addendum received but not accepted: nothing binds to it until its visual validation is accepted) |
| `supersedes` | The R03 section, export path or specimen element that is superseded |
| `rests_on` | The ruling or approval the entry rests on |
| `decision` (amendment, open question, addendum) | What holds now. An amendment may add a `spec` list. |
| `reason`, `specimen`, `markup` (correction) | Why it is corrected, the specimen directory in the ZIP, and `find`/`replace` pairs. Each `find` must match exactly once, or capture fails. |
| `archive`, `sha256`, `files` (addendum) | The durable copy, its hash and the files it holds |
| `bound_in` (optional) | The commit that bound the entry into the registry, the packs or the code, and what it bound |

| Version | Id | Kind | Status | Supersedes | Rests on |
|---|---|---|---|---|---|
| 1 | `focus-ring-offset` | amendment | approved | R03 state rules, "Focus ring 2pt periwinkle" (no offset) | Owner ruling 1 (Focus); design lead approval 2026-12-10 |
| 1 | `fieldnotes-focus-colour` | amendment | provisional until native validation | Export JSON `themes.fieldnotes.colors.focus` `#2E5A44` | Owner ruling 1 (Focus); design lead approval 2026-12-10 |
| 1 | `focus-spatial-handle` | correction | approved | Spatial 05, keyboard-focused handle `ring-2 ring-primary` | Owner ruling 1 (Focus); design lead approval 2026-12-10 |
| 1 | `focus-collection-row-offset` | correction | approved | Collection rows, focused row `ring-2 ring-focus` drawn flush | Owner ruling 1 (Focus); design lead approval 2026-12-10 |
| 1 | `voyage-atmosphere-asset` | amendment | approved | Export JSON `packs.celestial-seas.asset` `images/voyage_atmosphere_horizon.jpg`; the "1920×1080" caption in `accepted_06_images_visual_artifacts_study_2` | Design lead approval 2026-12-10, relayed by the owner |
| 1 | `missing-component-sheets` | open-question | settled by `component-sheets-reconciled` | START_HERE's claim of 10 `components/*.html` sheets, none of which is in the export | Design lead approval 2026-12-10, relayed by the owner |
| 2 | `drag-gutter-24` | amendment | approved | Spatial 05: a 24px gutter in its text, 20px (`w-5`) in its markup | Owner ruling 3 (Drag gutter); design lead approval 2026-12-10 |
| 2 | `gutter-spatial-24` | correction | approved | Spatial 05, `w-5` resting, hover and focused gutters | Owner ruling 3 (Drag gutter); design lead approval 2026-12-10 |
| 2 | `gutter-keyboard-24` | correction | approved | Keyboard/resize spec, the grabbed handle's `w-5` gutter | Owner ruling 3 (Drag gutter); design lead approval 2026-12-10 |
| 3 | `type-and-motion-host-owned` | amendment | approved | Export JSON `invariant.typographyScale` and `invariant.motion`, which runtime-themes had put in appearance | Owner ruling 4 (Type and motion) |
| 4 | `addendum-01` | addendum | review candidate | Nothing: it adds design inputs beside the v1 ZIP | Design addendum 01, received 2026-12-10 |
| 4 | `component-sheets-reconciled` | amendment | approved | START_HERE's claim of 10 `components/*.html` sheets; settles `missing-component-sheets` | Design addendum 01, `component-reconciliation.md` |
| 5 | `midnight-state-surfaces` | amendment | provisional until native validation | Registry `hover` and `pressed` falling back to `elevated` and `selection` | Design review 2026-12-10 |
| 5 | `error-chip-status-surfaces` | amendment | provisional until native validation | R03 `failure` / `on-failure`, a filled treatment only | Design review 2026-12-10 |
| 5 | `block-height-presets` | amendment | provisional until native validation | Nothing: the 10B specimens size blocks by content | Design review 2026-12-10 |
| 5 | `motion-curves-and-durations` | amendment | provisional until native validation | Export JSON `invariant.motion`: four durations on one curve | Design review 2026-12-10 |
| 5 | `readable-muted-ink` | amendment | approved | `ink-muted` `#718494` in every Midnight specimen; token-reconciliation's drop of `#718494` | Design review 2026-12-10 |
| 6 | `fieldnotes-state-surfaces` | open-question | settled by `fieldnotes-selection-edge` | Fieldnotes `hover` and `pressed` fallbacks, and `selection` `#DFEAE2` at 1.01:1 on `sidebar` | Design review 2026-12-10; engineering proposal |
| 6 | `code-output-inks` | open-question | open | Nothing: status inks read 2.09 to 2.59 on Fieldnotes `code-surface` | Design review 2026-12-10 (gap); engineering proposal |
| 6 | `crew-art-fit` | amendment | approved | Nothing: a crew pack had no pack-level `fit` | Design review 2026-12-10 |
| 6 | `pack-manifest-fields` | amendment | approved | Nothing: no field for crew characters or illustration descriptions | Design review 2026-12-10 |
| 6 | `fieldnotes-card-header` | amendment | approved | 2b4a60f's Fieldnotes card, with no header tint | Design review 2026-12-10; validation 02 and 10B-FN |
| 7 | `renderer-chromium-159` | correction | approved | References cut with Chromium 151 (headless shell 1234), which nothing pinned | Coordinator ruling: use the pinned playwright-core's Chromium |
| 8 | `pack-side-limit-2400` | amendment | approved | Engineering's 2048 px `MAX_SIDE`, which no design decision set | `voyage-atmosphere-asset`: source 2400×800 px |
| 8 | `voyage-atmosphere-art` | amendment | approved | The 1376×768 atmosphere PNG inlined in 17 specimens, standing in for the asset | `voyage-atmosphere-asset`; design's illustrations-01 package |
| 9 | `control-roles-provisional` | open-question | open | The specimens' `primary/20` and `primary/40`, which R03 forbids; `divider` as a control's only edge, 1.24:1 at worst | Engineering proposal for the shared updater controls |
| 10 | `ux-review-capability` | amendment | approved | `reference-index.md` §Precedence: the five-tier table as the only order of sources | Owner direction 2026-12-10 (UX review capability request, sections 3 and 4); proposal approved by the owner |
| 11 | `expedition-crew-portraits` | amendment | approved | reference-index.md's "Marlotte ships no Expedition Crew art" | Owner's ruling 2; design's crew-01 package |
| 12 | `owner-rulings-2026-12-10` | amendment | approved | Tier 3 above tier-2 specimens in `authority.md`; principles.md disagreements 1 and 2; the open implementation-review row in `ux-review-workflow.md`; the quiz specimen's plain-text-only answer | Owner, quiz UX review principles round 1, and owner message |
| 13 | `owner-rulings-2026-12-10-round-2` | amendment | approved | principles.md disagreements 4 and 5; the system-only Reduce Motion in `type-and-motion-host-owned`; the default crew of none in `expedition-crew-portraits`; the Dispatch rows in `ux-review-workflow.md` that start a separate Job for a review | Owner, quiz UX review principles round 2, and owner message |
| 14 | `design-lead-clarifications-2026-12-10` | clarification | approved | Nothing: the precedence is unchanged | `ux-review-capability`, `owner-rulings-2026-12-10`, `owner-rulings-2026-12-10-round-2`; design lead approval, relayed by the owner |
| 15 | `text-size-setting` | amendment | approved | principles.md disagreement 3, once built; until then its holding stays | Owner, quiz UX review principles round 3 |
| 16 | `voyage-slice-rulings-2026-12-10` | amendment | approved | The accepted_05 specimens' drag preview shadow and rotation; conflict D for the drag preview; the Missing row for a drag preview elevation token | Owner, quiz Voyage slice round 1 |
| 17 | `drag-preview-flat-lift-spec` | amendment | approved | Nothing: it refines D2 of `voyage-slice-rulings-2026-12-10`, which stands | Owner, 2026-12-10 |
| 18 | `quiz-agent-pictures` | amendment | approved | Ruling 5 of `owner-rulings-2026-12-10` as recorded: rich answers from the person, and the open question of where they attach | Owner, 2026-12-10, and the take "Rich quiz answers: where they attach" |
| 19 | `voyage-slice-rulings-2026-12-10-round-2` | amendment | approved | The owner's earlier pick of the "2 new" count badge and the Previews tab on the Updates page, and the regular-build footer wording "Saved on this Mac for the next Job working on Marlotte" | Owner, quiz Voyage slice round 2 |
| 20 | `fieldnotes-selection-edge` | amendment | approved | Nothing in R03 or the export. It settles `fieldnotes-state-surfaces` and replaces Fieldnotes `selection` `#DFEAE2` with `#D5E4D9` and a 1pt `selection-edge` outline | Owner, picture takes "Fieldnotes selected row", 2026-12-10 |
| 21 | `popover-divider-edge` | amendment | approved | Nothing in R03 or the export. It answers the popover and floating-menu edge part of `control-roles-provisional` and Update channel finding 20, and overrides the engineering pick of `control-border` | Owner, picture takes "Popover edge", 2026-12-10 |
| 22 | `design-craftsmanship` | amendment | approved | Nothing | Owner approval of DC01–DC09 on 2026-12-12 |
| 22 | `art-direction-coherence` | amendment | approved | Nothing | Owner approval of AD01–AD08 on 2026-12-14 |
| 22 | `craftsmanship-overlaps` | open-question | open | Nothing | Architecture reconciliation of 25e31e9 on 2026-12-14 |
| 23 | `workspace-refinements` | amendment | approved | Earlier Ship return row as a layout prescription only | Owner directions consolidated by UX from PR05 and Study 06 |
| 23 | `ship-design-library` | open-question | open | Nothing | UX proposal for a dedicated Ship library study |
| 24 | `conversation-composition` | amendment | approved | Study 08 and mounted C2 examples only where their conversation layout or reading behavior conflicts with this ruling | Owner approval after UX comparison of Study 08, mounted C2 and Marlotte-Alignment.html |
| 25 | `needs-you-top-band` | amendment | approved | Nothing (the V-04 prototype, step 5, places Needs you in the right column) | Owner, UX Principal session, 2026-12-17 |
| 25 | `needs-you-shortcut` | amendment | approved | Nothing | Owner, UX Principal session, 2026-12-17 |
| 25 | `crew-role-portraits` | amendment | approved | Nothing | Owner, UX Principal session, 2026-12-17 |
| 25 | `voyage-illustrations` | amendment | approved | `voyage-atmosphere-art`, as the art every Voyage shows; the app-wide pack selection once Architecture amends runtime themes | Owner, UX Principal session, 2026-12-17 |
| 25 | `crew-and-voyage-art-generation` | open-question | open | Nothing | UX Principal, from the two entries above |
| 26 | `desktop-target` | amendment | approved | The desktop app's current Voyage view, which followed no reference | Owner ruling to First mate, 17 Dec 2026, recorded in the Engine as a resolved decision on Voyage `desktop-sitting` |
| 26 | `desktop-navigation` | amendment | approved | Nothing (the Ship study's return row was never approved; v23 already removes it) | Owner, UX Principal session, 2026-12-17 |
| 26 | `desktop-overview-panels` | amendment | approved | Nothing | Owner, UX Principal session, 2026-12-17 |
| 26 | `ship-switcher` | amendment | approved | Nothing approved (mock 3.1's rail card is a step-5 mock) | Owner, UX Principal session, 2026-12-17 |
| 27 | `sitting-in-rail` | amendment | approved | Nothing (V-04's "Consultation" rail view is a step-5 source) | Owner ruling to First mate, 17 Dec 2026, recorded in the Engine on Voyage `desktop-sitting`, seq 361 |
| 27 | `sitting-build-now` | amendment | approved | Nothing (V-04's consultation view is a step-5 source; `desktop-target` does not cover it) | Owner ruling to First mate, 17 Dec 2026, recorded in the Engine on Voyage `desktop-sitting`, seq 362 |
| 27 | `sitting-shortcut` | amendment | approved | `needs-you-shortcut` (v25), outside the Voyage overview only | Owner ruling to First mate, 17 Dec 2026, recorded in the Engine on Voyage `desktop-sitting`, seq 365 |
| 27 | `needs-you-oldest-first` | amendment | approved | `needs-you-top-band` (v25)'s "the decision blocking the most work", until the Engine records what each decision blocks | Owner ruling to First mate, 17 Dec 2026, recorded in the Engine on Voyage `desktop-sitting`, seq 366 |
| 28 | `home-briefing` | amendment | approved | `desktop-target` (v26)'s Ship study as the source for Home's content | Owner, UX Principal session, 17 Dec 2026 |
| 28 | `voyage-overview-briefing` | amendment | approved | `needs-you-top-band` (v25)'s placement and inline answer on the overview; `desktop-overview-panels` (v26)'s left column | Owner, UX Principal session, 17 Dec 2026 |
| 28 | `step-acceptance-page` | amendment | approved | Nothing | Owner, UX Principal session, 17 Dec 2026 |
| 28 | `status-glyphs` | amendment | approved | Nothing approved; the rail builder's uncited "Open" glyph ruling is withdrawn | Owner, UX Principal session, 17 Dec 2026, on the UX Principal's table |
| 28 | `desk-layout-details` | amendment | approved | Nothing approved | Owner, UX Principal session, 17 Dec 2026 |
| 29 | `crew-in-rail` | amendment | approved | Nothing (settles the open item "Crew in the rail" for hosted roles) | Owner's direction relayed by First mate, 17 Dec 2026; UX Principal design, approved by the owner the same day |
| 29 | `crew-conversation` | amendment | approved | Nothing | Owner's direction relayed by First mate, 17 Dec 2026; UX Principal design, approved by the owner the same day |
| 29 | `crew-permission-in-conversation` | amendment | approved | Nothing | Owner's direction relayed by First mate, 17 Dec 2026; UX Principal design, approved by the owner the same day with Always allow as their change |
| 29 | `quit-with-crew-working` | amendment | approved | Nothing | Owner's direction relayed by First mate, 17 Dec 2026; UX Principal design, approved by the owner the same day |
| 30 | `crew-role-portraits-drawn` | clarification | approved | Nothing | The owner's choice in `crew-role-portraits`, 17 Dec 2026 |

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

## `pack-side-limit-2400`

A pack image side may be 1 to 2400 pixels, declared and decoded, for every kind. The 2048 limit was engineering's; no design decision set it, and it refused the approved 2400×800 atmosphere art. One bound for every side keeps a decoded image within 2400 × 2400 × 4 bytes, 22 MiB.
Bound in `ddd789f` as `pack::MAX_SIDE`. `an_illustration_side_may_be_2400_pixels` in `crates/marlotte/src/theme/tests.rs` loads 2400×800 and refuses 2401, declared and decoded.

## `voyage-atmosphere-art`

Design's two approved `voyage.atmosphere` illustrations ship as built-in illustration packs, copied byte for byte from the illustrations-01 package (sha256 `754ea2ebeaf5053cacef44f756dc61ae6d9530124626ff6fa5fb46bae5f2e857`). The package ZIP is not kept; the file hashes identify it.

| Pack | File | Size | sha256 |
|---|---|---|---|
| `voyage-midnight` | `crates/marlotte/design/packs/voyage-midnight/voyage-atmosphere-midnight.png` | 2400×800 | `641c22649d69d011071c8f444fd85696891dfef873ef4f5b83d61f3d957407ab` |
| `voyage-fieldnotes` | `crates/marlotte/design/packs/voyage-fieldnotes/voyage-atmosphere-fieldnotes.png` | 2400×800 | `23a42daf086386e44ac3306ac7ac9ccdaf86999791ad70db6d91fc1c8a33aa25` |

Midnight follows Voyage Midnight and Fieldnotes follows Voyage Fieldnotes until the person picks either pack or none. Both images are upscaled: the inventory gives `source_dimensions` 2172×724, about 10.5% smaller. Design's package gives no attribution or redistribution terms, and each `pack.json` says so.
Bound in `7ffd975` (the packs and their install), `e50843c` (`default_illustration` and the three picks) and `690ba78` (the Design Lab's `voyage-atmosphere` entry).

## `missing-component-sheets`

Design will reconcile the ten missing `components/*.html` paths against the real archive before making replacement specimens.
Until then `accepted_02_foundational_ui_primitives_sheet` is the primitives reference.

Settled in version 4 by [`component-sheets-reconciled`](#component-sheets-reconciled).

## `addendum-01`

Design addendum 01 arrived on 10 Dec 2026 as `marlotte-design-addendum.zip` (sha256 `d95d3ee144b5efbb6fee76b1acffcc7997fff7cfb34bf5649bf9203ba76b45cd`, three files, no folders).
It is kept byte for byte as `crates/marlotte/design/reference/addenda/marlotte-design-addendum-01.zip`, with the hash in the `.sha256` beside it, and is never edited.
`10b-fieldnotes.html` (10B-FN) is a review candidate until its visual validation is accepted. It ranks as a composition, so it sets layout and content only and never a component's look.
[reference-index.md](reference-index.md#addenda) gives each file's status and precedence.

## `component-sheets-reconciled`

The ten `components/*.html` sheets do not exist, and nobody recreates them.
Design's `component-reconciliation.md` maps each path to accepted studies that are already in the v1 ZIP. Those studies are its references: `alert` is Partial and the other nine are Covered visually.
Coverage is visual and proves no behaviour, so each row's remaining work stays open.
Every study and section the map cites exists in the v1 ZIP. [reference-index.md](reference-index.md#the-ten-missing-component-sheets) gives the real paths.

## Design review amendments (version 5)

The design review approved five amendments on 10 Dec 2026. Four are provisional until they are checked in the native app; `readable-muted-ink` is approved outright.
Each entry's `bound_in` names the commit that bound it. `block-height-presets` is not bound yet.

### `midnight-state-surfaces`

Midnight hover `#1D2B38`, pressed `#223441` and selected `#263A46` are semantic state roles. They do not depend on elevation, so a hovered, pressed or selected row keeps its colour on any surface.
On them, `on-surface` reads 11.79, 10.49 and 9.66, muted ink `#8FA3B3` reads 5.54, 4.93 and 4.54, and focus `#8FA2F7` reads 5.97, 5.31 and 4.89.
Bound in `124c92d`: `packs/midnight/pack.json` binds `hover` and `pressed`; `selection` was already `#263A46`.

### `error-chip-status-surfaces`

The error chip draws an accessible failure ink and icon on a subtle failure-tinted surface. The filled treatment is only for actionable failures.
Bound in `124c92d` as four optional registry roles that fall back to `window`, the chip's ground before. Each status ink holds 4.5:1 on its own surface.

| Role | Midnight (12% over `sidebar`) | Fieldnotes (8% over white) |
|---|---|---|
| `success-surface` | `#22343C`, success 6.94 | `#EEF2F0`, success 6.98 |
| `execution-surface` | `#213140`, execution 6.12 | `#EEF2F4`, execution 6.24 |
| `attention-surface` | `#2D3135`, attention 6.92 | `#F6F1ED`, attention 5.67 |
| `failure-surface` | `#2C2B35`, failure 4.96 | `#F7F0EE`, failure 5.94 |

The shared chip (`State::chip` in `shared_states.rs`) draws Error and Failed in `failure` ink on `failure-surface`. Both offer Retry, and the component has no separate non-actionable failure, so it draws no filled variant yet.

### `block-height-presets`

Block placement offers Compact 160, Standard 280 and Tall 440. Resizing stays continuous, a component's minimum height still holds, and a size the user set is kept.

### `motion-curves-and-durations`

| Curve | Value |
|---|---|
| standard | `cubic-bezier(0.2, 0, 0, 1)` |
| enter | `cubic-bezier(0.2, 0.8, 0.2, 1)` |
| exit | `cubic-bezier(0.4, 0, 1, 1)` |
| linear | `linear` |

| Duration | ms |
|---|---|
| direct manipulation | 0 |
| feedback | 80 |
| press | 100 |
| fast | 140 |
| standard | 180 |
| navigation | 220 |
| arrival | 280 |
| Waterline | 320 |

Motion stays host-owned under `type-and-motion-host-owned`. Every motion can be interrupted and follows macOS Reduce Motion.
The export's hover 80, popover 140 and inspector 180 fall on feedback, fast and standard. Its dependency-resolution 240 is on no step of the scale.
Bound in `afc1353` as `host.motion` in `registry/v1.json`, replacing `host.motion_ms`:

| Old `motion_ms` name | ms | Step |
|---|---|---|
| hover | 80 | feedback |
| popover | 140 | fast |
| inspector | 180 | standard |
| dependency-resolution | 240 | none: kept in `unmapped_ms` until design places it |

Pointer resize and drag sit on direct manipulation (0). No host transition animates yet, so none is wired through the tokens.

### `readable-muted-ink`

Midnight `ink-muted` is `#8FA3B3`, which `packs/midnight/pack.json` already holds. It reads 4.5:1 or better on every Midnight surface and state; the lowest is 4.54 on selected.
`#718494` stays as a decorative-only role and is never used for text. It reads 3.06 on selected and 3.83 on elevated.
Bound in `124c92d` as `ink-decorative`, optional, falling back to `ink-muted`. Fieldnotes binds `#767E78` (3.10 on pressed, its lowest). The contrast test holds it to 3:1 as a non-text mark, and `decorative_ink_draws_no_text` keeps it off every text role and out of any text paint.

### `crew-art-fit`

A crew pack declares `fit`: `contain`, the default when absent, or `cover`. Aspect ratio is always kept and art is never stretched. The host owns the frame geometry and clipping.
Bound in `e0d8b44`. An asset's own `fit` overrides the pack's, and other kinds are refused the field. `crates/marlotte/src/design_lab/tests.rs` renders the avatar with `contain`, `cover` and no field.

### `pack-manifest-fields`

A crew pack may name and describe the character for each registry crew role (`characters`). Every illustration asset carries a non-blank accessible `description`. The manifest keeps `deny_unknown_fields`.
Bound in `e0d8b44`; `docs/contracts/runtime-themes.md` lists the fields. No component reads either yet.

### `fieldnotes-card-header`

A Fieldnotes block card is elevated in a divider border, under a header strip tinted `sidebar` with a `divider` rule below it, as validation 02 and 10B-FN draw it. Midnight keeps A1's borderless card of one fill.
Bound in `c8e94ed` as the optional role `card-header` (fallback `card`; Fieldnotes refs `sidebar`). The strip sits behind the header, 49pt tall, so nothing moves. It takes the card's fill on hover, focus and hold. All seven Midnight design-lab shots are byte-identical before and after.

## Engineering proposals (version 6)

Values engineering bound provisionally so the 10B slice can be built from roles. Each is an `open-question` until design rules on it.

### `fieldnotes-state-surfaces`

Fieldnotes `selection` `#DFEAE2` read 1.01:1 on `sidebar`. No fill can reach 3:1 on `sidebar` and still hold muted ink at 4.5:1: it would need a relative luminance of at most 0.23 and at least 0.71 at once. So the selected state's 3:1 comes from an edge, the new optional role `selection-edge` (fallback `selection`).

| Role | Proposed | Muted ink | Focus | On `sidebar` |
|---|---|---|---|---|
| `hover` | `#E8E1D2` | 4.76 | 3.47 | 1.05 |
| `pressed` | `#E5DDCD` | 4.59 | 3.35 | 1.09 |
| `selection` | `#D5E4D9` (was `#DFEAE2`) | 4.70 | 3.43 | 1.06 |
| `selection-edge` | ref `primary` `#2E5A44` | | | 6.35 |

No component draws `selection-edge` yet. Midnight binds it to `selection`, so it draws no edge: its selected fill reads 1.41 on `sidebar` and is carried by ink and weight, as the design review approved.

Settled by [`fieldnotes-selection-edge`](#fieldnotes-selection-edge), ledger version 20: the owner approved these values and the outline.

### `code-output-inks`

Optional roles `code-success`, `code-running`, `code-failure` and `code-attention`, falling back to the status inks, each at least 4.5:1 on `code-surface`.

| Role | Midnight (ref, on `#0D141C`) | Fieldnotes (on `#1A2023`) |
|---|---|---|
| `code-success` | `success`, 9.94 | `#86CBBB`, 8.84 |
| `code-running` | `execution`, 8.52 | `#83B6D9`, 7.58 |
| `code-failure` | `failure`, 6.58 | `#D98282`, 5.86 |
| `code-attention` | `attention`, 9.78 | `#E3B47D`, 8.70 |

## Engineering proposals (version 9)

### `control-roles-provisional`

Two optional roles for the shared updater controls, bound provisionally in `e13455a`. Each is an `open-question` until design rules on it. No component draws either yet.

`primary-tint` (fallback `selection`) is a subtle primary-hued surface, such as the updater's update-ready state. It replaces the specimens' `primary/20` and `primary/40`, as [token-reconciliation.md](token-reconciliation.md) proposes, since R03 forbids arbitrary opacity. Each value is `primary` blended over `surface`.

| `primary-tint` | Value | `primary` | `ink-primary` | On `surface` | On `sidebar` | On `card` |
|---|---|---|---|---|---|---|
| Midnight (12% over `surface`) | `#1E2E35` | 7.53 | 11.46 | 1.26 | 1.19 | 1.19 |
| Fieldnotes (18% over `surface`) | `#D3D7CC` | 5.39 | 10.78 | 1.32 | 1.18 | 1.46 |

On the Fieldnotes tint `ink-muted` reads 4.24 and focus 3.09, so muted text does not belong on it; `ink-secondary` reads 5.34.

`control-border` (fallback `divider`) is the only edge of a select, text area, checkbox or similar control. `divider` reads 1.24:1 at worst, under WCAG 1.4.11's 3:1. Each value is the lowest `ink-muted`-over-`divider` blend, in 1% steps, that clears 3:1 on its worst ground.

| `control-border` | Value | window | canvas, surface | sidebar | elevated | card |
|---|---|---|---|---|---|---|
| Midnight (55%) | `#617382` | 3.78 | 3.61 | 3.40 | **3.02** | 3.40 |
| Fieldnotes (68%) | `#82857D` | 3.13 | 3.39 | **3.02** | 3.75 | 3.75 |

On the state fills it reads under 3:1: Midnight hover 2.94, pressed 2.62, selection 2.41; Fieldnotes 2.88, 2.78 and 2.84.
`both_appearances_meet_the_contrast_minimums` holds `primary` and `ink-primary` at 4.5:1 on `primary-tint`, and `control-border` at 3:1 on the six grounds. Both appearance packs ship at 1.3.0.

## Owner direction (version 10)

### `ux-review-capability`

The owner's design principles are owner direction, recorded in [principles.md](principles.md). They rank in step 1 and supersede nothing by name: where one disagrees with an earlier decision, the earlier decision holds until the owner rules. principles.md lists each disagreement.
The owner's five-step precedence replaces the tier table as the order of sources. [authority.md](authority.md#the-steps-and-the-reference-indexs-tiers) places each tier in a step. Native Design Lab evidence is a new step 4, below every design source, so a render never promotes itself.
A change that alters what a person sees or does gets an independent UX review, as [ux-review-workflow.md](ux-review-workflow.md) sets out.
Bound in `f53b98e`: `docs/design/principles.md`, `authority.md`, `ux-review.md`, `ux-review-workflow.md`, `ux-review-template.md`, `components.md`, `reviews/` and `.claude/agents/ux-reviewer.md`.

## Design approval (version 11)

### `expedition-crew-portraits`

Design's seven Expedition Crew v1 neutral portraits ship byte for byte as the built-in crew pack `expedition-crew` 1.0.0, copied from the crew-01 package (sha256 `102b296cf99a3fdadfb6ee5c9aa11280dc9fd487c7911766931cdbf003ffbe39`). The package ZIP is not kept; the file hashes identify it.
The pack installs with the app and is the person's pick, apart from appearance and illustration. The default crew stays none, so each role draws its monogram until the pack is picked. Thinking and working draw the role's neutral through the crew chain, and nothing animates.

| Role | File in `crates/marlotte/design/packs/expedition-crew/` | Size | sha256 |
|---|---|---|---|
| `first-mate` | `first-mate.neutral.png` | 512×512 | `58fb537d32715da5a3ee74aad37d8d83c2899b22c7b4948e5f61c786db25821f` |
| `navigator` | `navigator.neutral.png` | 512×512 | `cbab0cbb99b821e43e9a06cef657c8b74da938d33e9969f0e49038eb9e07f52f` |
| `bosun` | `bosun.neutral.png` | 512×512 | `1bfcb908c679c57db6651855e8c82913b0d0be118b96de2670652d670217a3fc` |
| `carpenter` | `carpenter.neutral.png` | 512×512 | `c82313f4ded8faf4a965340da172f5ee093de537a2f5bce00a62e1cc64f38861` |
| `lookout` | `lookout.neutral.png` | 512×512 | `99a7933f465233221a78a7efebd5c636720709efc792b5d9f58983f61743f20c` |
| `surveyor` | `surveyor.neutral.png` | 512×512 | `ba90e0bdc8a3de8431374be67dbb9cac15f11ece047704c5e6aad5a0c47651b1` |
| `quartermaster` | `quartermaster.neutral.png` | 512×512 | `3025c7cd266cf4d73b225b07b9174016b1b9284b168cda84070e955e92ebddbd` |

| Inventory field | `pack.json` |
|---|---|
| `pack` "Expedition Crew" | `label` |
| `version` 1 | `version` "1.0.0" |
| `role`, `state` | the asset key `role.neutral` |
| `file` | the asset's `path` |
| `sha256`, `width`, `height` | the same fields |
| `fit` "contain" on every asset | the pack's `fit` |
| `species` | `characters[role].name`, with a `description` written from the art |
| `color` | none: the schema has no field for it, and it is not carried |

Every portrait's alpha is binary, 0 or 255, with black under the transparent area, so there is no light fringe or leftover checkerboard, and straight and premultiplied colour draw alike. The opaque boxes all end at y 496 of 512. Their tops run from 61 to 133 and their alpha centroids from 290 to 330 down.
Design's package gives no attribution or redistribution terms, and `pack.json` says so.
Bound in `952b1f9`: the pack, its install at startup (`theme::BUILT_IN_CREWS`), the Design Lab's `crew-portraits` entry, and the tests in `crates/marlotte/src/theme/tests.rs` and `design_lab/tests.rs`.

For design:

1. Each role's inventory `color` (`#8FA2F7` to `#D99585`) has no place in the pack schema. Is it a per-role accent, and if so, what draws it?
2. Attribution and redistribution terms.
3. Confirm the seven character descriptions in `pack.json`.
4. With binary alpha and gpui's unmipmapped sampling, outlines stair-step at 24 and 32 pt, and fine whiskers break up. Anti-aliased edges, or renditions drawn for the small sizes, would fix it.
5. The portraits are framed differently. The opaque top varies by 72 source pixels and the centroid by 40, so heads sit at different heights in a row of avatars.
6. Thinking and working poses, and posters, which [runtime-themes](../contracts/runtime-themes.md) asks design to supply.

## Owner rulings (version 12)

### `owner-rulings-2026-12-10`

Five owner rulings, from the quiz UX review principles round 1 and an owner message, 10 Dec 2026.

1. Precedence. Tier 3 theme and pack specs do not rank above accepted tier-2 specimens. Step 1 is R03 plus approved versioned amendments (tier 1 and every ledger amendment and correction). Step 2 is canonical tier-2 specimens. Tier 3 sits after step 2 and before step 3, as the tier table always had it. Then compositions (tier 4), Design Lab evidence, and exploratory mockups (tier 5). [authority.md](authority.md#the-steps-and-the-reference-indexs-tiers) has the table.
2. Crew art motion. The working loop stays. Crew art is otherwise static, and an avatar may play a small bounded loop while working, as `docs/DECISIONS.md` says. This settles [principles.md](principles.md#disagreements-to-settle) disagreement 1.
3. Engine Room and the Debug place are one place, named Engine Room. This settles disagreement 2.
4. Implementation review of substantial UI uses the `ux-reviewer` subagent. [ux-review-workflow.md](ux-review-workflow.md) has the row.
5. Quiz answers. Marlotte's quiz, the collaborative clarification action card (specimen `accepted_04_action_card_collaborative_clarification`, tier 2), must take rich answers: typed text plus images and screenshots. The specimen today has only an optional plain-text field. Where a rich answer attaches (the whole answer, each option, or in place of an option) is not decided. The owner wants to work it out through design, and it is sent to design in the checkpoint.

Corrected by ledger v18, [`quiz-agent-pictures`](#quiz-agent-pictures): the owner meant the agent asking a quiz attaching pictures to its options, not the person attaching images to an answer. The text above is kept as it was recorded.

Bound in `24f69ca`: `authority.md`, `principles.md`, `ux-review-workflow.md` and the `reference-index.md` row for the clarification card.

## Owner rulings (version 13)

### `owner-rulings-2026-12-10-round-2`

Five owner rulings, from the quiz UX review principles round 2 and an owner message, 10 Dec 2026.

1. Reduce Motion. Marlotte gets its own in-app override with three values, System, On and Off, defaulting to System, which follows macOS. It extends [`type-and-motion-host-owned`](#type-and-motion-host-owned), which honoured only the system setting. It is not built yet. This settles [principles.md](principles.md#disagreements-to-settle) disagreement 4.
2. The Voyage route ship stays. It moves only from real plan progress (steps done), never decoratively. Reviewers check that it never moves without a real step done. This settles disagreement 5.
3. The definition of small work in [ux-review-workflow.md](ux-review-workflow.md#small-or-substantial) is confirmed as written.
4. Default crew. Once a crew picker exists, a new install shows the Expedition Crew ([`expedition-crew-portraits`](#expedition-crew-portraits)). Until a picker exists the default stays none and each role draws its monogram.
5. Reviews use subagents, not Jobs. The owner said "Stop dispatching jobs, use subagents". Every UX review, proposal or implementation, small or substantial, uses the `ux-reviewer` subagent (in another harness, its own subagent told to read [ux-review.md](ux-review.md)). Separate Armada Jobs are no longer used for reviews. The fallback checkpoint stays, for when no subagent can run. Review records already written stay as they are. [ux-review-workflow.md](ux-review-workflow.md#dispatch) has the table.

Bound in `341c3bd`: `principles.md`, `authority.md`, `ux-review-workflow.md` and `runtime-themes.md`.

## Design lead clarifications (version 14)

### `design-lead-clarifications-2026-12-10`

Two clarifications from the design lead, relayed by the owner, 10 Dec 2026. They change no earlier decision and supersede nothing.

1. Authority. The UX review instructions were not meant to promote theme and pack specs above accepted tier-2 specimens. R03 and explicitly approved design amendments stay canonical. Tier-2 specimens govern component appearance, geometry and interaction states. Theme and pack specs govern semantic token bindings, asset resolution and permitted theme-specific variation. Where these overlap, the existing precedence in [authority.md](authority.md#precedence) decides, unless an explicitly approved amendment establishes an exception. See [what each source governs](authority.md#what-each-source-governs).
2. Small or substantial. The definition in [ux-review-workflow.md](ux-review-workflow.md#small-or-substantial) is approved as written. Small, localized changes that follow established design specifications need one independent implementation review. Work is classified by its impact, not its implementation size: a small code change to a widely shared component or a critical user workflow can still warrant two reviews. The independent reviewer may reclassify work as substantial when it finds broader design implications. Engineering agents classify autonomously, and the owner is not asked to approve routine classifications, only a genuinely new design decision.

Bound in `0984b8e`: `authority.md`, `ux-review-workflow.md`, `ux-review.md` and `ux-reviewer.md`.

## Owner rulings (version 15)

### `text-size-setting`

One owner ruling, from the quiz UX review principles round 3, 10 Dec 2026. Asked how Marlotte should handle larger text for people who need it, the owner chose an in-app text size setting, like the Reduce Motion override, and added: "keyboard shortcuts for zooming like a browser should work as well".

1. The setting. An in-app text size setting scales Marlotte's text roles on top of the registry's fixed point sizes, alongside the Reduce Motion override in [`owner-rulings-2026-12-10-round-2`](#owner-rulings-2026-12-10-round-2). It builds on [`type-and-motion-host-owned`](#type-and-motion-host-owned), which keeps the type scale host-owned.
2. The shortcuts. Browser-style zoom: Command+ (and Command=) for larger, Command- for smaller, Command 0 to reset.
3. Not built yet. Its steps, minimum and maximum, and where the choice persists are for design and are not specified here.
4. Disagreement 3. This settles [principles.md](principles.md#disagreements-to-settle) disagreement 3 (text scaling), the last open one. Its holding line, that a reviewer records text scaling as unavailable evidence and never as a pass, is superseded only once the setting is built. Until then that holding stays. Whether Marlotte also reads the macOS text size is still open.

Bound in `f1c513c`: `principles.md`, `authority.md`, `runtime-themes.md` and the ledger.

## Owner rulings (version 16)

### `voyage-slice-rulings-2026-12-10`

Four owner rulings, from the quiz Voyage slice round 1, 10 Dec 2026. They answer D1 to D4 of the [Voyage slice proposal review](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/docs/design/reviews/2026-12-10-voyage-slice-proposal.md#design-decisions), which settles findings 2 to 5.

1. D1, the undo toast after a move (finding 2). The owner chose the second option, not the reviewer's pick: the toast hides after 5 s, and stays while hovered or focused. Otherwise as the pick: it sits at the bottom centre of the workspace, one at a time (a new move replaces it), and its Undo restores the block's place and size as the same single edit as ⌘Z, announced once through the status region. ⌘Z stays the guaranteed path, because a keyboard or VoiceOver user can lose the toast before reaching it. The words stay as the accepted_05 drop-target specimen draws them.
2. D2, the drag preview (finding 3). Flat lift: the preview takes the `elevated` fill with a 1pt `primary` edge at 3:1 or more against both surfaces, unrotated, with the Move or Copy badge. The origin shows a dashed placeholder at the block's size. No shadow token. This supersedes the accepted_05 specimens' `shadow-2xl`, `rotate-1` and `shadow-lg` preview, and settles conflict D in [reference-index.md](reference-index.md#specimen-vs-specimen-and-contract-conflicts) for the drag preview.
3. D3, the keyboard move between columns (finding 4). While a block is held, ← and → move the aim to the same position in the next column, clamped to its end. The live region says, for example, "Column Right, position 2 of 3". This adds to `accepted_05_keyboard_reordering_resize_handle_specs`, which specifies Space, ↑, ↓, Enter, Escape and ⌥← and ⌥→ for column width, and nothing for moving between columns.
4. D4, Option-drag copy (finding 5). In the owner's words: "Option-drag creates a second live view of the same underlying source, with a new block identity and independent placement, dimensions and view configuration. It must not restart execution, duplicate Jobs or create duplicate underlying resources. Respect plugin-declared multi-view capability. For unsupported plugins, communicate that copying is unavailable before drop. The inspector should identify the shared source. Removing either view must not implicitly delete the underlying source or cancel its execution. Static snapshots and independent source duplication should be separate explicit operations, outside the first slice." Keyboard: ⌥ held with Space picks up a copy, from the reviewer's pick, which the owner chose.

Not built yet: the toast, the flat-lift preview and its dashed placeholder, the column move by keyboard with its live-region string, and the copy with its per-plugin multi-view capability, its unavailable state shown before drop and the inspector's shared-source line. The role names for the preview's fill and edge pair, and the contrast test that covers them, are for engineering to propose.

Bound in `1cfd8fa`: `authority.md`, `reference-index.md`, `findings.md`, the Voyage slice proposal review and the ledger.

## Owner rulings (version 17)

### `drag-preview-flat-lift-spec`

One owner ruling of 10 Dec 2026. It refines D2 of [`voyage-slice-rulings-2026-12-10`](#voyage-slice-rulings-2026-12-10) (flat lift) and does not replace it. In the owner's words: "Use flat lift. Preserve R03's no-shadow direction. Use the actual block representation with an elevated surface, a semantic 1pt drag edge meeting the required 3:1 contrast, no rotation, and a compact Move/Copy indicator. Preserve the source placeholder and show a clear insertion target. The preview must follow the pointer immediately without easing or lag. Validate the drag edge and preview separation in both themes. Introduce a shadow only if native usability testing demonstrates that flat lift is insufficient and an explicit design amendment is approved."

What it fixes, against v16's D2:

| Part | Ruled |
|---|---|
| Representation | The actual block, not a stand-in |
| Surface | `elevated` fill, no shadow, no rotation |
| Edge | 1pt, semantic, at 3:1 or more |
| Indicator | Compact Move or Copy |
| Origin | The source placeholder stays |
| Destination | A clear insertion target |
| Motion | The preview follows the pointer immediately, with no easing or lag |
| Validation | The edge and the preview's separation, in both themes |
| Shadow | Only if native usability testing shows flat lift is not enough, and an explicit design amendment is approved |

Contrast, WCAG relative luminance, computed 10 Dec 2026 from the packs' bindings, with `primary` as the candidate edge. Midnight (`midnight/pack.json`): `primary` #86CBBB against `elevated` #1B2936 is 7.96:1, and against `canvas`/`surface` #101923 is 9.51:1. Fieldnotes (`fieldnotes/pack.json`, the light pack): `primary` #2E5A44 against `elevated` #FFFFFF is 7.89:1, and against `canvas`/`surface` #F7F3EA is 7.12:1. All four pairs meet 3:1, so no pair is an open item and no new token is named. The fill alone does not separate the preview: `elevated` against `canvas` is 1.20:1 in Midnight and 1.11:1 in Fieldnotes, so the 1pt edge carries the separation. This is a calculation from the pack values, not the validation the ruling asks for.

Not built yet: the preview as the block's actual representation, the Move or Copy indicator, the insertion target and the pointer-locked preview. The native validation in both themes is open. Role names for the preview's fill and edge pair stay for engineering to propose.

Bound in `57f7e8d`: `authority.md`, `reference-index.md`, the Voyage slice proposal review and the ledger.

## Owner rulings (version 18)

### `quiz-agent-pictures`

One owner ruling of 10 Dec 2026. It corrects how ruling 5 of [`owner-rulings-2026-12-10`](#owner-rulings-2026-12-10) was recorded, and settles the question that ruling left open. The ledger's `correction` kind patches a specimen's markup, so this is an amendment. The owner said the ruling misread him. In his words: "I think its interesting allowing me to provide images or paste, but honestly I was talking more about the agent that proposed the quiz and asked me the questions could attach assets to the answers to help me when reading and answering quizzes."

1. The agent asking a quiz may attach pictures (images, screenshots, mocks) to its options, to help the person read and answer. This is the agent's side, not the person's answer. It applies to the collaborative clarification action card (specimen `accepted_04_action_card_collaborative_clarification`, tier 2).
2. Placement. The owner chose it from three takes in "Rich quiz answers: where they attach", picking "A large picture on each option". He rejected "A thumbnail beside each option" and "One picture for the whole question". Each option is a card with a large picture above its label and cost. The cards sit side by side in a grid, three columns in the take at 600pt wide. The recommended option comes first and is marked. A picture opens full size on click.
3. Person-side images and pasted screenshots in an answer were not asked for. They are not part of this ruling, which neither rules for nor against them. The specimen's optional plain-text field stays as it is.

Open, for design:

| Item | Question |
|---|---|
| Narrow widths and option counts | How the grid behaves at narrow widths, and with two or four options |
| Accessible name | A picture's accessible name or alt text |
| Option without a picture | What an option without a picture looks like in a question where others have one |

Not built yet: the option cards with pictures, the grid, the recommended-first mark and the full-size open on click. The tier-2 specimen has none of them.

Bound in `fa4ed8a`: `authority.md`, `reference-index.md` and the ledger.

## Owner rulings (version 19)

### `voyage-slice-rulings-2026-12-10-round-2`

Four owner rulings, from the quiz Voyage slice round 2, 10 Dec 2026. The first answers D5 of the [Voyage slice proposal review](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/docs/design/reviews/2026-12-10-voyage-slice-proposal.md#design-decisions) (finding 7). The other three answer findings 8, 9 and 10 of the [Update channel proposal review](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/docs/design/reviews/2026-12-10-update-channel-proposal.md). Each option's description below is what the owner saw when he picked it.

1. D5, the workspace below 1440 (Voyage slice finding 7). The owner chose "Adapt in steps". The sidebar drags between 200 and 320. The inspector becomes a sheet below about 1100. The sidebar becomes an overlay below 1024, and keeps its saved width. The columns stack at 768 and 360. The cost, as he saw it: it needs breakpoint roles and four renders per theme, and it waits on design's 10A layout below 1024. He rejected "Same columns, scroll sideways" and "Fixed 240 sidebar".
2. Choosing an older channel (Update channel finding 8). The owner chose "Wait until it passes". When a channel's newest build is older than the running one, for example Nightly 61 to Stable, there is no downgrade. The popover says "You'll move to Stable when Stable passes Nightly 61". He rejected "Ask, then downgrade" and "Downgrade at once".
3. The Updates page beside the popover (Update channel finding 9). The owner chose "Keep it as Build history". The popover's "Build history" opens the page. There is no "2 new" count badge. Previews are listed apart from channels. He rejected "Keep it as you picked it" and "Drop it, popover only".
4. Where feedback on a regular build goes (Update channel finding 10). The owner chose "A Marlotte feedback list", with his own note, which overrides the option's wording that placed the list in Armada: "Stored as numbered reports in Marlotte's Fleet, readable from the CLI and API; the footer names the report number." The regular-build footer of the feedback composer names a report number, where the reviewed sketch said "Saved on this Mac for the next Job working on Marlotte". [The Fleet contract](../contracts/fleet.md) gives the capture side: report capture, and Project Posts that subscribe to incoming reports.

Marlotte's Fleet is not built yet. A separate Job (`8b03ffe6`) is planning its first slice: the daemon, the catalogue, the report store, and `marlotte reports list` and `marlotte reports show`.

Not built yet: the sidebar's 200 to 320 drag limits and its overlay below 1024, the inspector sheet below about 1100, the stacked columns at 768 and 360, and the four renders per theme. The registry roles for the limits and breakpoints are for engineering to propose. Ruling 1 waits on design's 10A layout below 1024. Also not built: the popover's wait message with a drawn state for an older channel (the state for a newer one is still to be drawn, per finding 8's acceptance), the Build history link and the page without its badge, previews listed apart from channels, and the feedback list with the footer's report number, which depends on Marlotte's Fleet.

Bound in `7a9fe54`: `authority.md`, `reference-index.md`, `token-reconciliation.md`, `findings.md`, the Voyage slice and Update channel proposal reviews and the ledger.

## Owner rulings (version 20)

### `fieldnotes-selection-edge`

One owner ruling of 10 Dec 2026, from the picture takes "Fieldnotes selected row". The question was "How should a selected row look in Fieldnotes, in the sidebar and in menus?" The owner chose "Light fill with a 1pt green outline". It settles [`fieldnotes-state-surfaces`](#fieldnotes-state-surfaces), the engineering proposal of version 6, and approves its values as proposed. It answers [Update channel finding 13](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/docs/design/reviews/2026-12-10-update-channel-proposal.md) and the selected-nav-row half of [Voyage slice finding 8](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/docs/design/reviews/2026-12-10-voyage-slice-proposal.md).

What a selected row or item looks like in every Fieldnotes list and menu, the sidebar and the select menus included:

| Part | Ruled | On `sidebar` `#EDE6D8` |
|---|---|---|
| Fill | `selection` `#D5E4D9` | 1.06 |
| Outline | 1pt, inset, in the `selection-edge` role: a reference to `primary` `#2E5A44` | 6.35 (5.98 on the selection fill) |
| Label | Semibold, `ink` `#1F2421` | 11.95 on the selection fill |
| Count or meta text | Stays `ink` | |
| Hover | `hover` `#E8E1D2`, as proposed, now approved | 1.05 |
| Pressed | `pressed` `#E5DDCD`, as proposed, now approved | 1.09 |

The takes the owner saw, and what he did with them:

| Take | Result | Why |
|---|---|---|
| Light fill with a 1pt green outline | Chosen | It matches Midnight's quiet selection, and the outline carries the 3:1 for the state. |
| Light fill, bold text only | Rejected | The fill is 1.06:1 on the sidebar, below 3:1. |
| Solid green fill, white text | Rejected | It is louder than Midnight's selection and competes with the primary buttons. |

The fills carry no 3:1 of their own, which is the point of the outline: no fill can reach 3:1 on `sidebar` and still hold muted ink at 4.5:1. Midnight is unchanged. Its `selection-edge` binds to `selection`, so it draws no outline, and ink and weight carry its selected state.

Not built yet: no component draws the `selection-edge` outline, the semibold selected label or the Fieldnotes select menu. The roles and values are bound in the packs (`124c92d`). Left open, as two Missing rows in [authority.md](authority.md#missing): how the outline and the keyboard focus ring draw together on a selected row, and whether the outline stays 1pt at other row densities. The Fieldnotes menu, select and text area drawings that Update channel finding 13 asks for are still to be made.

Bound in `741e170`: `authority.md`, `reference-index.md`, `token-reconciliation.md`, `findings.md`, the Voyage slice and Update channel proposal reviews and the ledger.

## Owner rulings (version 21)

### `popover-divider-edge`

One owner ruling of 10 Dec 2026, from the picture takes "Popover edge". The question was "Which edge should floating popovers use, given R03 allows no shadow?" The owner chose "The divider edge, as in the specimens". It answers [Update channel finding 20](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/docs/design/reviews/2026-12-10-update-channel-proposal.md) and the popover and floating-menu edge part of [`control-roles-provisional`](#control-roles-provisional).

The engineering pick was "The 3:1 control edge", `control-border`. The owner overrode it.

| Part | Ruled | Midnight | Fieldnotes |
|---|---|---|---|
| Surface | Flat: no shadow, per R03 | | |
| Fill | `elevated` | `#1B2936` | `#FFFFFF` |
| Edge | 1pt, `divider` | `#293847` | `#D6CEC0` |
| Not used for a popover's edge | `control-border`, which stays the 3:1 edge for controls such as inputs and selects | `#617382` | `#82857D` |

The takes the owner saw, and what he did with them:

| Take | Result |
|---|---|
| The divider edge, as in the specimens | Chosen |
| The 3:1 control edge (`control-border`) | Rejected. This was the engineering pick. |

A select menu is a floating menu. Its panel takes the `divider` edge. The select control itself keeps `control-border`. The takes for [`fieldnotes-selection-edge`](#fieldnotes-selection-edge) drew the Fieldnotes menu with an `#82857D` border; under this ruling that panel edge is `#D6CEC0`.

The known trade-off, which the owner accepted: the edge reads about 1.4 to 1.5:1 against the page, which is under 3:1. Against canvas the edge is 1.48:1 in Midnight and 1.41:1 in Fieldnotes, and the `elevated` fill is 1.20:1 and 1.11:1. Against the `elevated` fill the edge is 1.24:1 and 1.56:1. A popover's separation comes from the `elevated` fill and the edge together. It is not a 3:1 boundary.

The rest of `control-roles-provisional` stays open: `primary-tint`, and `control-border` as the edge of controls. Update channel finding 2, which asks for control edges on `control-border`, stays open. Its select and text-area edges keep `control-border`.

Not built yet: no shared popover or menu component draws this edge ([components.md](components.md)).

Bound in `5a2497a`: `authority.md`, `reference-index.md`, `token-reconciliation.md`, `findings.md`, the Update channel proposal review and the ledger.

## Visual direction (version 22)

These entries register approved review requirements as amendments with no supersession. The original craftsmanship package remains external. The artwork comparisons are review evidence. No frozen specimen or archive changes.

- `design-craftsmanship` records the [DC01–DC09 contracts and DC-A01 through DC-A11 checks](craftsmanship-addendum.md) from `25e31e9`. Dimensions and the icon family remain unsettled.
- `art-direction-coherence` records [AD01–AD08](art-direction/Marlotte-Art-Direction.md). Expedition supplies a flagship example. Other curated collections define their own language. Personal mixing remains independent under [runtime themes](../contracts/runtime-themes.md).
- `craftsmanship-overlaps` leaves DC01 versus the Voyage and Inspector eyebrows and DC04 versus `crew-art-fit` cover open. Escalate affected design changes under [authority](authority.md#missing). This entry does not rank the joint supplement.

## Workspace refinements (version 23)

- `workspace-refinements` — Apply the composition and interaction rules and their DC09 regression cases in workspace-refinements.md. Preserve remembered place and existing conflicts. Presentation candidates remain unapproved.
- `ship-design-library` — Whether to associate a read-only design library with a Ship across Voyages remains open. The integrated Design Lab direction stands.

See the [owner directions](workspace-refinements.md), [acceptance supplement](workspace-refinements.md#acceptance-and-regression-register), [source and visual evidence register](workspace-refinements.md#source-record) and [Ship library proposal](workspace-refinements.md#ship-design-library-proposal).

## Conversation composition (version 24)

- `conversation-composition` — Apply shared anchors, a bottom-anchored composer, independent history, reading continuity, integrated feedback and vertical rhythm under DC09. Require comparative geometry and independent visual review. Exact measurements remain provisional. The rejected execution activity grouping is excluded and awaits separate UX refinement.

Approved 15 December 2026. See the [contract](conversation-composition.md), [comparison cases CC01–CC06](conversation-composition.md#comparative-acceptance) and [scope of the exclusion](conversation-composition.md#execution-activity-is-a-separate-decision).

## Owner rulings (version 25)

The owner gave these in the UX Principal session on 17 Dec 2026, reviewing mock 3.1 of the desktop shell and Voyage overview after its independent recheck. Each question and option description below is what the owner saw. Additions of the UX Principal's own are marked as such. Renders of mock 3.1 in the states the owner reviewed are kept in [docs/design/reviews/2026-12-17-desktop-mock-3.1/](reviews/2026-12-17-desktop-mock-3.1/README.md); the mock's source is not kept.

### `needs-you-top-band`

The question: "In mock 3.1, 'Needs you' is a band at the top of the Voyage overview, above First mate's briefing. The approved V-04 prototype has nothing in that spot. Should the band become part of the design, recorded as a change from V-04?" The owner chose "Keep the top band (Recommended)", described as "It's the first thing you see. In Midnight, the only orange is a small diamond. It's recorded as a change from V-04 that you approved." He rejected "Show it side by side first" and "Back to V-04's placement". On mock 2 he had said "The needs you feels like its tucked away. I didn't even notice it at first."

Needs you is a full-width band at the top of the Voyage overview, under the Voyage title and above First mate's briefing, the plan and the artifacts, as mock 3.1 draws it:

| State | The band |
|---|---|
| One open decision | The decision inline, with its options and Record answer |
| Several | The decision blocking the most work inline; the others as one-line rows; a large one opens in the Sitting |
| Nothing waits | The slot keeps one unboxed line, "Nothing needs you" |

In Midnight the band's only attention colour is the small diamond glyph.

It supersedes nothing: no approved source places Needs you. The V-04 prototype, a step-5 source (`marlotte-prototype`, `app.js`, `renderOverview`), puts it at the head of the overview's right column, above Artifacts. The question called V-04 "approved"; this entry approves no other part of it.

### `needs-you-shortcut`

The question: "Should a ⌘⇧D shortcut jump straight to 'Needs you'? Nothing on screen shows it yet, so it would also appear as a keycap next to the label and in the command menu." The owner chose "Yes, show it (Recommended)", described as "⌘⇧D, shown in both places." He rejected "Pick another key" and "No shortcut".

⌘⇧D moves focus to the Needs you band: to its first open decision, or to the "Nothing needs you" line when nothing waits. A ⌘⇧D keycap sits beside the "Needs you" heading. The command palette lists the same action with the same shortcut once the palette exists; the question called it the command menu, and the palette is not built. It supersedes nothing: no shortcut reached Needs you, and nothing else in the repository binds ⌘⇧D.

### `crew-role-portraits`

The question: "How should a crew role like UX Principal or Desktop builder get its portrait? In the mock they borrow the Quartermaster and Carpenter portraits." The owner chose "Each role gets its own (Recommended)", described as "New portraits drawn in the same style. Until they exist, a role shows its initials." He rejected "Map roles to existing ones" and "Decide later". He then added: "I want custom roles to get generated portraits and animations. That would be sweet. And every voyage should get a custom illustration"

Approved: no crew role borrows another role's portrait. A role without a portrait of its own shows its monogram.

Owner direction, which takes effect only once custom roles are defined: a role outside the seven crew roles gets a generated portrait and animation in the style of the crew pack in use. The [glossary](product-terminology.md) (Crew member) and joint decision D-03 fix seven roles, while the Engine's [crew registry](../crew-registry.md) names free-form role slots such as `ux-principal`. That conflict is open in [`crew-and-voyage-art-generation`](#crew-and-voyage-art-generation).

It supersedes nothing. Mock 3.1 borrowed the Quartermaster and Carpenter portraits, which a step-5 mock needs no entry to undo. `expedition-crew-portraits`, `crew-art-fit` and the crew motion ruling of [`owner-rulings-2026-12-10`](#owner-rulings-2026-12-10) stand.

### `voyage-illustrations`

The owner: "I want custom roles to get generated portraits and animations. That would be sweet. And every voyage should get a custom illustration"

Owner direction: every Voyage gets an illustration of its own in the `voyage.atmosphere` slot. The asset spec of [`voyage-atmosphere-asset`](#voyage-atmosphere-asset) holds for it: size, safe area, cover fit, format, both appearances, collapse when missing, and static artwork. Where its accessible description comes from is open, because a pack manifest no longer supplies it. The UX Principal's addition, not the owner's words: until a Voyage has its own illustration, the slot resolves as it does today.

It supersedes [`voyage-atmosphere-art`](#voyage-atmosphere-art) as the art every Voyage shows. The application-wide pack selection of [runtime themes](../contracts/runtime-themes.md) is superseded for this slot only once Architecture amends that contract (the Packs row below); until then it stands.

### `crew-and-voyage-art-generation`

Owed before any generated art is built:

| Item | Question |
|---|---|
| Source | What generates the art, and whether it is a paid provider call, which needs an authorization that names it |
| When and cost | When it runs, what it costs, and what it waits on |
| Record | Where the Engine keeps each image, with its own identity and revisions |
| Style | How it is held to the pack's style under AD01 to AD04, AD07 and AD08 |
| Packs | How generated or per-Voyage art enters the [runtime themes](../contracts/runtime-themes.md) resolver, and what a pick of none or a crew-pack switch does to it. This changes that contract and goes to Architecture |
| Control | Whether a person can regenerate, replace or keep it |
| Access | Its accessible description |
| Motion | What "animations" covers beyond the bounded working loop the crew motion ruling allows |
| Custom roles | The glossary and D-03 fix seven crew roles, and the Engine crew registry names free-form role slots. An amendment, through Architecture and the owner, decides how a registry role maps to a crew role |

What holds meanwhile: animation follows Reduce Motion (the macOS setting now, the in-app override once built), and never shows activity the Engine has not reported.

Not built yet: the four amendments.

## Desktop target and owner rulings (version 26)

The owner ruled the target to First mate on 17 Dec 2026, and answered the rest in the UX Principal session the same day while reviewing mocks 1 to 3.1 of the desktop shell and Voyage overview. Each question and option description below is what the owner saw. Additions of the UX Principal's own are marked as such. The reference screens are in [references/desktop/](references/desktop/); they are simulated captures and carry no approval of their data or controls. How to build to these entries is in [desktop-composition.md](desktop-composition.md).

### `desktop-target`

Earlier that day the owner had written to First mate: "The UX in the app is terrible though and doesn't match any of the prototypes that we put together previously". First mate then asked, in entry 144 (`ve_01MA1B8RGDTQPQZQPDK1Y5XMYZ`) of Voyage `desktop-sitting`: "Which design should the desktop app follow from now on?" The recorded options were "The corrected Voyage prototype (overview and review) plus the Ship study home", "The earlier approved home and Voyage workspace screens" and "Review the candidates together first", with the first recommended. In chat the owner saw that first option labelled "Your prototypes (Recommended)" and chose it. The Engine records the resolution as "The corrected Voyage prototype (overview and review) plus the Ship study home".

The desktop app follows the corrected Voyage prototype (V-04) for the Voyage overview and review, and the Ship study for Ship home. The ruling does not cover V-04's consultation view, the Sitting; its presentation is for a later proposal.

The UX Principal's additions:

- Both prototypes restate approved work in sentence case: `final_10a`, `final_10b` and 10E for the compositions, and `accepted_04`, `accepted_06` and `accepted_07` for the action card, the receipt and the navigation shell.
- Where a prototype detail disagrees with a step 1 entry, the entry wins:

| Prototype detail | Step 1 entry that wins |
|---|---|
| The Ship study's return row inside a Voyage | The v23 top-row path, and [`desktop-navigation`](#desktop-navigation) |
| V-04's Needs you at the head of the right column | [`needs-you-top-band`](#needs-you-top-band) |
| A Ship card at the top of the rail (mock 3.1) | [`ship-switcher`](#ship-switcher) |

- Simulated controls and data in the prototypes carry no approval. [desktop-composition.md](desktop-composition.md#references-for-each-surface) lists what is not adopted from them.

It supersedes the desktop app's current Voyage view, which followed no reference. It approves no other part of either prototype.

### `desktop-navigation`

The question: "Navigation inside a Voyage: the Ship study shows a return row, while the higher-ranked v23 refinements ask for one path in the top row (Ship / Voyage / view). Which should the desktop use?" The owner chose "v23 path + study rail (Recommended)", described as "Top-row path Ship / Voyage / view. The rail is the Ship study's: Ship places, a Voyages group with status, crew at the foot. Opening a Voyage expands it into its views (Overview, Conversation, Review…). No return row." The owner rejected "Ship study return row" and "Show me both mocked".

On mock 2 the question: "In the mock, the open Voyage shows its views (Overview, Conversation, Review) in the rail, and the other Voyages sit below it. Does the rail read right?" The owner chose "Keep as is (Recommended)", described as "The open Voyage shows its views; other Voyages are one-line rows with a status glyph." The owner rejected "Collapse others" and "Views in the path".

The top row carries one path, Ship / Voyage / view. The rail holds Ship places, then a Voyages group with status, then the crew at the foot. The open Voyage expands into its views; every other Voyage is a one-line row with a status glyph. There is no return row. It supersedes nothing: v23 already removed the return row as a layout prescription, and the Ship study is a step-5 source.

### `desktop-overview-panels`

The question: "What should the first restyled Voyage overview include?" The owner chose "Core now, board later (Recommended)", described as "Briefing, Needs you, plan and artifacts now, following V-04's overview. The movable Workspace board blocks (10B) come in a later step." The owner rejected "Include the board now".

On mock 2, asked whether the plan shows every step or only current work, the owner chose "Full plan (Recommended)", described as "Every step with its status word and holder. The plan is the Voyage's spine."

The first restyled overview has the Needs you band, First mate's briefing, the full plan and the artifacts. The plan lists every step with its status word and holder. The `final_10b` board blocks come in a later step; this defers them and supersedes nothing.

### `ship-switcher`

On a screenshot of mock 3.1's rail card ("Marlotte", "Ship", a chevron), the owner wrote: "Just FYI: The ‘Marlotte’ dropdown here was supposed to be moved to the top row where it says ‘Marlotte’". The owner's words had double quotes around Marlotte; they are shown here as single quotes. The independent review of mock 2 had suggested the same.

There is one Ship switcher: the first crumb of the top-row path, the Ship's name, a button with a chevron that opens the Ship menu. The rail has no Ship card, and Ship places come first in it. The owner's "Keep as is" answer on mock 2, under [`desktop-navigation`](#desktop-navigation), concerned the open Voyage's views in the rail, not the card. It supersedes nothing approved: mock 3.1 is a step-5 mock.

The UX Principal's addition: the switcher shows a visible focus ring and works from the keyboard.

Not built yet: the four amendments. The app's current top row already has a Ship button; the rail and the Voyage overview do not follow this target.

## The Sitting (version 27)

The owner answered these questions to First mate on 17 Dec 2026. They are recorded in the Engine on Voyage `desktop-sitting` as seq 361, 362, 365 and 366. Each question and option description below is what the owner saw, copied by First mate from the question as asked. For seq 361 and 362 the Engine's records hold the option labels, not their descriptions; for 365 and 366 they hold each option as label and description. Before answering, the owner was told that the app's decisions have only a question, an optional recommendation and plain-text options, and that descriptions, pictures, "Question 1 of 3" and a discussion panel wait on the Engine. Additions of the UX Principal's own are marked as such. How to build to these entries is in [desktop-composition.md](desktop-composition.md#pull-request-b-decisions-plan-and-review).

### `sitting-in-rail`

Changed in part on 23 Dec 2026, on First mate's reading of [the owner's note on the message box](../DECISIONS.md), "The message box, and where the conversation opens". Overview, Sitting and Review are chosen at the top of the Voyage. The sidebar opens the Voyage.

The question (seq 361, `ve_01MA1ZYRSGA3ASBY08Y81QMAV2`): "Where should the Sitting (the page for answering decisions) live in the desktop app?" The owner chose "Rail item (Recommended)", described as "A 'Sitting' entry in the left rail under Overview, with a count of open decisions. It shows only while something waits. The Needs you band and ⌘⇧D also lead there." The owner rejected "From the band only", described as "No rail item. You reach it only from the Needs you band at the top of the overview. Quieter, but harder to find again." The option description had the word Sitting in double quotes; it is shown here in single quotes.

The Sitting is one of the open Voyage's views in the rail, under Overview, with a count of the Voyage's open decisions. It shows only while something waits. The path reads Ship / Voyage / Sitting. The Needs you band and ⌘⇧D lead there too; where ⌘⇧D goes is settled in [`sitting-shortcut`](#sitting-shortcut). It supersedes nothing: V-04's "Consultation" rail view is a step-5 source.

The UX Principal's additions:

- The count is the number of decisions still waiting on the owner in the open Voyage's journal, the same ones the Needs you band shows. Handbacks are not counted. A decision stops counting when its answer is pressed; its row stays in the Sitting's list, showing its state, until the Engine confirms it.
- When the owner answers the last open decision while in the Sitting, the view stays until they leave it, and says "Nothing needs you". It leaves the rail only then, so the page never vanishes under them.
- The rail item carries the count as text in its accessible name, such as "Sitting, 2 open decisions", and "Sitting, nothing needs you" while the view stays after the last answer. While an answer is in flight and nothing else waits, the item shows no digit and is named "Sitting, recording your answer".
- The Needs you band keeps [`needs-you-top-band`](#needs-you-top-band)'s shape: the decision on top is answered inline, the one that has waited longest for now ([`needs-you-oldest-first`](#needs-you-oldest-first)). Its one-line rows, not only a large one, open the Sitting on that decision.

### `sitting-build-now`

The question (seq 362, `ve_01MA1ZYRSRYMP2K6690R44ZT5V`): "Should the Sitting be built now with what the Engine records, or wait until the Engine records option descriptions and pictures so it looks like the prototype from day one?" The owner chose "Build it now (Recommended)", described as "Question, options, the recommended mark, your own words, Record answer. Descriptions and pictures come later, once the Engine records them, as separate work for Architecture." The owner rejected "Wait for the full version", described as "Keep answering decisions on the overview until the Engine records option descriptions and pictures. The decision card restyle waits too."

The Sitting is built now from what the Engine records: the question, the options, the recommended mark, the owner's own words and Record answer. Option descriptions and pictures come once the Engine records them, as separate work for Architecture. It supersedes nothing.

The UX Principal's additions:

- The page has two columns. On the left, the Voyage's open decisions, longest-waiting first (see [`needs-you-oldest-first`](#needs-you-oldest-first)), one row each, with a glyph for the row's state (waiting, Recording, held, refused). On the right, the chosen decision as one card, in the anatomy of the collaborative clarification action card (`accepted_04_action_card_collaborative_clarification`) and in the action card's states in [components.md](components.md).
- Each answer is recorded on its own, as today. After one is recorded, the card shows the answer and what became of it, and focus moves to the next open decision.
- Not adopted from V-04's consultation view until something real backs them: option descriptions, pros and cons and pictures (until the Engine records them), "Question 1 of 3" and "Review and submit" (until the Engine groups decisions; submitting several answers at once would also change what one answer's receipt means, which is for Architecture), the Discuss panel and each option's Discuss (until a Voyage has its own conversation), and "In practice" with the replay table (until evidence is linked to options).

### `sitting-shortcut`

The question (seq 365, `ve_01MA22J112PYKKY8WHXXYS8MH0`): "Two of your answers point the ⌘⇧D shortcut at different places: earlier you approved it jumping to the Needs you band, and today's Sitting answer says it also leads to the Sitting. Which should it do?" The owner chose "Depends where you are (Recommended)", described as "On the Voyage overview it jumps to the Needs you band, as approved. Anywhere else it opens the Sitting." The owner rejected "Always the band", described as "⌘⇧D always goes to the Needs you band on the overview. The Sitting is reached from the rail or the band.", and "Always the Sitting", described as "⌘⇧D always opens the Sitting while something waits, and the band when nothing does."

On the Voyage overview, ⌘⇧D moves focus to the Needs you band, as [`needs-you-shortcut`](#needs-you-shortcut) says. Anywhere else it opens the Sitting. This supersedes `needs-you-shortcut` outside the Voyage overview only; on the overview it stands, keycap included.

The UX Principal's additions:

- Opening the Sitting with ⌘⇧D chooses its first open decision and moves focus to that decision's first option, or to its words field when it has no options.
- When nothing waits there is no Sitting, so ⌘⇧D opens the open Voyage's overview with focus on the "Nothing needs you" line.
- With no Voyage open, ⌘⇧D opens the Voyage last opened: its Sitting if something waits there, otherwise its overview with focus on "Nothing needs you". Choosing the Voyage whose decision has waited longest waits on the Engine listing what waits in each Voyage, since `voyage.list` carries no waiting count; First mate is briefing Architecture.
- On Home, when only acceptances wait anywhere in the Ship, ⌘⇧D opens the oldest one's Review page, as [`home-briefing`](#home-briefing) says (version 28). Finding the oldest across Voyages waits on the same Engine listing of what waits in each Voyage.
- When no Voyage has ever been opened, ⌘⇧D shows a short "Nothing needs you" line where the owner is, announced politely to screen readers. It moves no focus and goes nowhere.
- Before pull request B builds the Sitting, ⌘⇧D outside the overview opens the open Voyage's overview and moves focus to the band, as on the overview. With no Voyage open, the two rules above apply, with the overview in place of the Sitting.

### `needs-you-oldest-first`

The question (seq 366, `ve_01MA23FF6J4GGJ72NJMKRFH4XG`): "When several decisions are waiting, the Voyage overview shows one open at the top. The Engine doesn't yet record which decision blocks the most work. Which one should go on top?" The owner chose "Oldest first for now (Recommended)", described as "Show the decision that has waited longest. Switch to 'blocks the most work' once the Engine records what each decision blocks. I'll brief Architecture on that." The owner rejected "Newest first", described as "Show the most recent decision on top. Older ones are listed below it.", and "Wait for the Engine", described as "Hold restyle A until the Engine records what each decision blocks, so the top one is right from the start." In the description, "I'll brief Architecture" is First mate speaking.

When several decisions wait, the Needs you band answers inline the one that has waited longest, and lists the others as one-line rows below it, oldest first. This supersedes "the decision blocking the most work" in [`needs-you-top-band`](#needs-you-top-band) until the Engine records what each decision blocks; then the band switches to it. The rest of `needs-you-top-band` stands. Restyle A goes ahead.

The UX Principal's addition: the Sitting's list follows the same order, so the band's top decision is the Sitting's first.

Not built yet: the four amendments.

## The briefing (version 28)

The owner agreed the Inspector's direction on 17 Dec 2026 in the UX Principal session: "This is feedback from Codex acting as Inspector, and I agree with the direction." Home is First mate's briefing. A Voyage shows its objective, plan, activity and outcomes. Below Deck holds the detail. First mate owns the narrative and the Engine owns the facts. First mate accepts routine work, and consequential work asks the owner.

On the first round of mocks the owner wrote: "I should know in 10 seconds of looking at home where I'm needing and what's being worked on". They also asked that content start at the same point on every page. Before recording, they asked for one more round on "the finer details around a User Experience". On that round's renders the UX Principal asked: "Can I record this Home, Voyage page and acceptance page layout, with the glyph table, as the approved direction (ledger v28)?" The owner answered "Yes, record v28".

Everything below is the UX Principal's translation of that direction into the established design language, which the owner approved as a whole. The references are the `v28-*` renders in [references/desktop/](references/desktop/). They are simulated captures of the mock and carry no approval of their sample data. How to build to these entries is in [desktop-composition.md](desktop-composition.md#home-and-voyage-briefing-version-28).

### `home-briefing`

Changed in part on 23 Dec 2026, on First mate's reading of [the owner's note on the message box](../DECISIONS.md), "The message box, and where the conversation opens". Home no longer says "Nothing needs you", and no longer repeats the crew or one Voyage's plan. Its message box is docked at the foot, and sending opens the conversation around it. The owner has not yet seen the result.

Home is First mate's briefing. From the top:

1. The eyebrow "What we're building", the mission as the title, and one line of what it is for.
2. First mate's byline. It holds the one sentence First mate wrote at its last milestone. Under it, a quieter line gives "First mate", the time and a link to the Voyage it is about.
3. **Needs you.** Every decision and acceptance waiting on the owner across the Ship, oldest first, with its count. It has no keycap: on Home ⌘⇧D opens the Sitting, as [`sitting-shortcut`](#sitting-shortcut) says. If only acceptances wait anywhere in the Ship, ⌘⇧D on Home opens the oldest one's Review page, since acceptances are answered there, not in the Sitting. Its count chip is neutral, as every count chip is. Each row has the diamond, the question, and a line with the Voyage, since when and First mate's recommendation, or "No recommendation from First mate". Each row ends with Open, which is primary on the first row. When nothing waits, one line reads "Nothing needs you. The crew will ask here when something does."
4. **Underway.** The steps the crew is on now. Each row has the holder, the status glyph with the step, the Voyage and since when. Below 768 pt the step goes on line 1, and the holder and Voyage on line 2.
5. A foot with "Up next" and "Since you looked", their labels in one column.
6. "Ask First mate anything…" at the foot of the page.

The byline is First mate's recorded words. Everything else is live from the Engine.

- When the Engine records a change to the plan or to Needs you after First mate's sentence, a line with the clock glyph reads "First mate wrote this before the latest change. Everything below is live." The Voyage overview uses the same trigger and line.
- Copy names a Voyage as the rail does, and the byline links the Voyage's name alone.
- A routine step that First mate accepts leaves Home. It is counted under Since you looked. Until A-011 is accepted this waits: see [`step-acceptance-page`](#step-acceptance-page).
- A Mission stays a group of Voyages.
- Each part shows only once the Engine records what it needs. The app never writes the narrative.

It supersedes `desktop-target`'s Ship study as the source for Home's content. The Ship study still governs Home's rail and top row, through [`desktop-navigation`](#desktop-navigation) and [`ship-switcher`](#ship-switcher).

### `voyage-overview-briefing`

Changed in part on 23 Dec 2026, on First mate's reading of [the owner's note on the message box](../DECISIONS.md), "The message box, and where the conversation opens". The plan takes the main column under Needs you, with what is in progress beside it. Search and filters show on a plan of more than six steps. A plan row says who checked and who accepted, and the step's page keeps the commit and the reporter.

The Voyage overview opens the same way as Home: the eyebrow "Voyage", the title, the objective in one line, and First mate's byline. The byline is one short sentence, such as "On track.", followed by "First mate" and the time. Then come two columns within `--desk-overview`, 1120 pt: a wider left column and a right column of at least 360 pt, 40 pt apart. In a window narrower than 1200 pt they stack as one column in this order: Needs you, the plan, Outcomes so far, Decided, so the live plan comes before the history.

| Left | Right |
|---|---|
| Needs you for this Voyage: Home's rows, without the Voyage's name | The plan: every step, its number, title and holder, and a status glyph with its words |
| "Outcomes so far": what each accepted step delivered, with the step | The words name how long a running step has run ("In progress · since 10:20") and who accepted a done one ("Accepted by First mate", "Accepted by you", "Done · First mate will accept"; the First mate words wait for A-011) |
| "Decided": the owner's recorded rulings, with the date, and no status glyph | "Full history in Below Deck" closes it |

- There is no separate Underway list on the Voyage page. The plan carries it, so a blocked step says what it waits on once.
- Plan rows have no box. Only the waiting decision's words, "Needs you", use `--attention`.
- When nothing waits, the left column's first line reads "Nothing needs you in this Voyage."
- Open on a Needs you row opens the place where that item is answered. A finished step's acceptance opens its Review page ([`step-acceptance-page`](#step-acceptance-page)). Any other decision opens the Sitting on it ([`sitting-in-rail`](#sitting-in-rail)).
- ⌘⇧D on the overview moves focus to the first Open.

This supersedes two parts of [`needs-you-top-band`](#needs-you-top-band) on the overview: its place as a full-width band under the meta line, and its inline answer. It also supersedes [`desktop-overview-panels`](#desktop-overview-panels)' left column, which was First mate's handoff as the briefing. The full plan stands. So do [`needs-you-oldest-first`](#needs-you-oldest-first), the Sitting and [`sitting-shortcut`](#sitting-shortcut).

### `step-acceptance-page`

A finished step that asks the owner to accept it has its own page. It is consequential work, so it asks; routine work First mate accepts. The delegation modes are A-011's, proposed in pull request 45. Until A-011 is accepted, no step is accepted by First mate: every finished step asks the owner, and "Accepted by First mate", "Done · First mate will accept", the dashed ring for it and Since you looked stay out. The dashed ring for Reported done stays. The v28 references show the state after A-011 is accepted.

The page sits in the same frame as every page, with no card. Its path is Ship / Voyage / Review. From the top:

1. The eyebrow "Needs you · waiting since" and the time, with the diamond.
2. The question as the title: Accept "step"?
3. One line on what the step does.
4. The byline "First mate · finished" and the time.
5. A plain list: Why you're asked, What it allows, Main risk, Undo, If you wait, and Checked, which also says what the checks do not cover.
6. A disclosure, "Evidence and checks".
7. "Your answer". Accept carries "Recommended" when First mate recommends it. Send back is the other option. Each says what follows.
8. "Or in your words".
9. Record answer with ⌘↵. It stays visible at the foot while the page scrolls.

Record answer works once Accept is chosen or words are typed. Send back needs words: until they are typed, a hint beside the button reads "Say what should change."

Accept's line reads "The step counts as done and what it allows goes live." Send back's line reads "Tell First mate what should change. The step stays open." Neither names a merge: not every step is one.

Once the Engine confirms the answer, the inputs lock and a line takes focus (it has `tabindex="-1"`):

- after Accept: "Accepted at" the time;
- after Send back: "Sent back at" the time, then "First mate has your words.";
- after words alone: "Recorded at" the time, then "First mate will reply here."

A follow-up such as a merge is added to the line only when the Engine records it. Each line carries a Receipt link. The line shows the Engine's outcome, never one the app assumes. It supersedes nothing.

### `status-glyphs`

One set of 12 pt status glyphs everywhere a status shows: the rail, Home, the plan and the Sitting. Each has an accessible name. Colour never carries a status alone. Glyphs top-align with the first line of text beside them.

| State | Glyph | Colour |
|---|---|---|
| Not started | Empty ring | Muted |
| Running | Filled dot in a faint ring | Ink |
| Waiting on a decision | Diamond with a mark. The only glyph in this colour, including the Sitting's waiting rows | `--attention` |
| Done and accepted | Ring with a check | Success |
| Done, First mate will accept (once A-011 is accepted) | Dashed ring with a check | Success |
| Reported done: the plan says done, and no acceptance or passing independent check is recorded | Dashed ring with a check | Success |
| Blocked | Ring with a slash | Muted |
| On hold | Ring with two bars | Muted |
| Failed | Ring with a cross | `--failure` |
| Stale: the Engine recorded a change after First mate's sentence | Ring with clock hands | Muted |

- A finished step waiting on the owner's acceptance takes the diamond, not the dashed ring.
- A glyph shows only a state the Engine records. An `open` Voyage in the rail shows no glyph, as today, until `voyage.list` records whether it has started; then it shows Running or Not started. The rail's words are Running, Needs you, On hold, Not started, Done and Archived.
- In the rail the glyph sits in the same slot on every Voyage row.
- The calm "Nothing needs you" line, Decided rows and the acceptance page's Checked line are not step statuses and take no status glyph. Outcomes so far keeps the accepted glyph, since each line is an accepted step.

It supersedes nothing approved. Mocks 1 to 3.1, V-04 and the rail builder's composition note drew glyphs, but no ruling fixed them. First mate asked for this table to be recorded here. It rests on the UX Principal's table, which the owner approved with v28, and on no owner ruling about any one glyph. The rail builder's citation of an owner ruling on an "Open" glyph has no source and is withdrawn.

### `desk-layout-details`

| Where | What holds |
|---|---|
| Every page | Content starts at the same point: `--desk-top` below the top row and `--desk-pad` from the rail, left-aligned at `--desk-width`, or `--desk-overview` on the overview. Sections step down by `--desk-top`, and every section heading has the same size and the same space above it. One type scale, nothing below 12 pt |
| Overlay rail, below 1024 pt | Opening it moves focus to the current item and makes the page behind inert. Escape, the scrim or picking an item closes it and returns focus to the toggle |
| Rail | The resize grip takes the shared focus ring and the arrow keys. A cut-off title shows in full on hover and focus |
| Open | Focus lands on the new page's title |
| Below 768 pt | Every button, input, rail row and toggle is at least 44 pt. The path shortens the Voyage crumb with an ellipsis. Label and value pairs stack |

It supersedes nothing approved.

Not built yet: the five amendments. What each needs from the Engine is in [desktop-composition.md](desktop-composition.md#what-the-briefing-needs-from-the-engine).

## Crew conversations (version 29)

On 17 Dec 2026 First mate relayed the owner's direction to the UX Principal: "I should be able to interact and talk with any of the crew in the dogfood". The host behind it is in First mate's D3 plan: each role runs as Claude Code, started by Marlotte on this Mac. First mate relayed the hosting ruling the same day: one hosted session per role, each with its own session, worktree and identity, all sharing one provider login. Slice 1 is the live hosted session only, so these entries show nothing beyond what the session itself shows; threads recorded in the Engine come later. Paid sessions have no cap and no usage display for now.

The entries below are the UX Principal's design for that direction. The owner approved them on 17 December 2026, with Always allow as their change, so their status is `accepted`. Always allow waits for Architecture to settle where rules are kept ([UXR-20261217-crew-always-2](reviews/findings.md)); Deny and Allow once can be built now. The references are the `v29-*` renders in [references/desktop/](references/desktop/). They are simulated captures of the mock, and their sample data carries no approval. How to build to these entries is in [desktop-composition.md](desktop-composition.md#crew-conversations-version-29). The independent review that shaped them is [reviews/2026-12-17-crew-conversation-v29.md](reviews/2026-12-17-crew-conversation-v29.md).

Every entry here holds to five rules:

- The page shows the true state. A lost session or an unknown outcome never reads as success.
- One state drives the header, the rail row and any card. They never disagree.
- Every permission is answered Deny, Allow once or Always allow. Always allow is never one click: the owner picks how far it reaches, the narrowest choice comes first, and they can see and remove every rule they made.
- No approval of authority appears in a conversation. Role claims are approved in Needs you (enrollment record §8.10); the conversation only points there.
- No line of copy claims more than the host enforces.

### `crew-in-rail`

The rail gains a Crew group under Voyages. It has one row per role in the Ship's roster, in roster order. Each row shows the role's portrait, or its initials until the portrait exists ([`crew-and-voyage-art-generation`](#crew-and-voyage-art-generation)), then the name, then a status glyph ([`status-glyphs`](#status-glyphs)) at the right edge, in the same place on every Crew row. The portrait takes the place where a Voyage row has its glyph, so the names line up. The glyph has an accessible name that is the state's words.

| Role state | Glyph | Words |
|---|---|---|
| Nobody holds the role, or the session stopped | Empty ring, Muted | Nobody holds this, Stopped |
| Starting, working or stopping | Running | Starting, Working, Stopping |
| Live and idle | Idle (v29 addition), Ink 2 | Waiting for your message |
| A permission or a role claim waits for the owner | Diamond, `--attention` | Waiting on you |
| Didn't start | Failed, `--failure` | Didn't start |
| Lost mid-turn, or a stop Marlotte couldn't confirm | Unknown (v29 addition), Ink | Lost, May still be running |
| Can talk but not act as the role, or interrupted by quit | Blocked, Muted | Doesn't hold the role, Held by another session, Given to another session, Engine not reached, Interrupted |

- With no roster, the group reads "No crew yet". When the crew's sign-in is missing, it reads "Not signed in".
- The selected row keeps its glyph's own colour. Only the diamond uses `--attention`.
- After the app reopens, every role the quit sheet listed reads Interrupted until it is resumed or restarted.

**Two glyphs are added to [`status-glyphs`](#status-glyphs)**, open with this entry. Idle is a ring crossed by a short bar, in Ink 2: live, and doing nothing until you write. It has no centre dot, so it can't be read as Running at 1x. Unknown is a ring with a question mark, in Ink: the outcome is unknown. Lost uses Unknown, not Failed, because Marlotte doesn't know the turn failed; Failed stays for what is known to have failed, such as a session that didn't start.

It settles the open item "Crew in the rail" in [desktop-composition.md](desktop-composition.md#open-dont-settle-these-in-code) for roles that the desktop hosts. It needs a roster read from the Engine.

### `crew-conversation`

One page per role. Its path is Ship / Crew / role. It opens the way every page does, with content at the shared start ([`desk-layout-details`](#desk-layout-details)). From the top:

1. A header: the 40 pt portrait, with Stop at the right while the role works; the role's name as the title below it; one line on what the role does.
2. The state line: glyph, the state in bold, and a muted time ("since 11:20", "at 11:32").
3. The source line, "Hosted on this Mac" and, when it holds the role, "Architecture since 09:12". When a role notice shows, the line reads "Hosted on this Mac" alone; the notice carries the role's standing. It discloses four rows. Runs: Claude Code on this Mac, started by Marlotte, using your Claude login. Kept: Claude Code keeps this conversation on this Mac; the Engine keeps only what the role records there. Asks you: when it wants a tool its own settings don't already allow; rules it already has may allow some tools without asking. Role: checked when the session starts, when it resumes, and before each message you send.
4. A role notice when there is one. It is a single box above the thread. Nothing else on the page is boxed but a permission card.
5. The thread: messages from You and the role, each with its name and time, and quieter tool lines with their times. A running tool line has a spinner and "since".
6. The composer, "Message" and the role's name, docked at the foot.

The page has two edges. The header, source line, notice and composer start at 0; the role's 20 pt avatar sits there too. Names, message bodies, tool lines and permission cards start at 28. They keep both edges at every width.

The state words are those in the rail table. "Supervised", "online" and "bound" are never used.

| Notice | Says | Action |
|---|---|---|
| Claim waiting for you | The session asked to hold the role; until the owner approves, the Engine won't take its work as the role | Go to Needs you |
| Doesn't hold the role | You can still talk to it; the Engine won't take its work as the role | Ask to hold Architecture |
| Held by another session | The holder; you can still talk to this one | Move Architecture here |
| Given to another session | Marlotte stopped this session's turn when the role moved | Move Architecture here |
| Engine not reached | It can talk but can't record anything, and nothing is saved to send later | Try again |
| Didn't start | Claude Code stopped before it was ready. Nothing was sent | Try again |
| May still be running | Marlotte couldn't confirm Claude Code stopped. It sends it nothing more | Try stopping again |
| Lost | What that turn did is unknown. Nothing was resent. Anything it already wrote stays | Start a new session |
| Interrupted, after the app reopens | What the role was doing is unknown. Anything it already wrote stays | Resume (primary), Start a new session |

- Messages still send in every state where the session runs. Only the role's work in the Engine is refused.
- "Ask to hold" and "Move here" each say under the button that the owner confirms in Needs you, and Move here says that the other session stops working as the role. The host claims the role by itself when it starts or resumes unbound; it never claims again after the role moved, until the owner presses Move here.
- Nobody holds this shows "Nobody holds Architecture." and a primary "Start Architecture". Nothing is queued.
- Stop reads Stopping, with a live "Stopping Architecture" line, until the process is gone. Then the state is Stopped, the thread ends with the event line "Stopped by you", and Resume (primary) and Start a new session sit under it. A stop that can't confirm the process is gone reads "May still be running", never Stopped, and its event line reads "You pressed Stop". Event lines sit where tool lines do but carry no glyph.
- The composer is disabled, with the reason as its placeholder, while nobody holds the role, while starting or stopping, after it stopped or may still be running, after didn't start, after lost and after reopen.
  Changed 23 Dec 2026 at the Ship First mate's direction: the composer always takes words and keeps them. A message pressed during a turn, or while the role starts, waits in the conversation as "Sends when this turn ends" with Take back. It is on disk before the box empties. If the app or the role stops first, it stays there as "Not sent" with Take back, and Send once the role can take it; nothing goes by itself. One that may have gone says "May not have been sent" and has no Take back. In the other states Send is disabled and the placeholder gives the reason.
- With no roster the page reads "No crew yet" and offers "Start First mate". With no sign-in it reads "Sign in to talk to the crew" and offers "Sign in to Claude". Neither has an eyebrow.

It supersedes nothing.

### `crew-permission-in-conversation`

When the session wants a tool its settings don't already allow (DP-6), the request appears in the thread as the authority variant of the [action card](components.md#action-card). The card has the role's question ("Architecture asks to run a command"), the time, the exact command or path in mono, and the role's own reason, quoted.

- Its answers are Deny, Allow once and "Always allow…", of equal weight. None is pre-selected and there is no ⌘↵ default.
- "Always allow…" opens the scope inside the card; it grants nothing yet. The choices are whole words taken from the requested command, narrowest first and selected: "This command only", then "Commands that start with" each longer word prefix of at least two words (`cargo test -p`, `cargo test`). There is no free-text prefix. When the command starts with a shell, interpreter or launcher (`bash`, `sh -c`, `python`, `node`, `env`, `sudo`, `xargs`, `npx`), only "This command only" is offered. Other tools follow the same rule in their own terms: a file edit offers "This file only" or "Files in" its folder, never the worktree root; a fetch offers "This address only" or "Pages on" its site. No choice covers every command or every tool. The rule is for this role only; a muted line, tied to the button, says "For Architecture, from now on, without asking. Remove it under Hosted on this Mac." Back returns to the three answers with nothing granted; Escape does the same.
- Pressing Always allow disables the choices and shows "Saving rule…". Marlotte's host writes the rule to the role's permission rules in a file the host owns, outside the worktree, so the role can't add rules to itself. If the write fails the card reads "The rule wasn't saved. Nothing was granted." and the three answers return. Once saved, the request runs as for Allow once: "Always allowed at 11:35: commands that start with `cargo test` · sent, waiting for Architecture", then "Always allowed at 11:35: commands that start with `cargo test`" (or ": this command only"), with "Remove this rule" beneath.
- The source line adds "· 1 rule" (the count) when the role has rules the owner made, and the disclosure lists each under **Allowed**: what, since when (with the date once it isn't today), and Remove. Remove takes the rule out, and the next matching request asks again. The card keeps its history: "Always allowed at 11:35: commands that start with `cargo test`. Rule removed at 11:52." The list reads the rules back from where the host keeps them; it never shows a rule the session isn't using.
- Where the host keeps rules, whether a new rule or a Remove reaches a running session, and whether the Engine should record a standing rule with a receipt are Architecture's to settle; the host plan (D3) said no always-allow until now and must be amended. The A0 qualification run checks that a rule added and a rule removed each take effect.
- While it is waiting, the card takes the `--attention` border and the diamond before its question, and the role is Waiting on you in the rail and the header. Once answered, or closed without an answer, the question takes the tool glyph; the outcome line carries its own glyph.
- Pressing Deny or Allow once disables the answers and shows "Allowing…" or "Denying…". Marlotte's host sends the answer and keeps it; the Engine records nothing for it, so there is no Receipt.
- Then it reads "Allowed once at 11:35 · sent, waiting for Architecture" until the session takes it, then "Allowed once at" or "Denied at" the time. Focus moves to that line.
- If the session stops asking first: "Architecture stopped asking. Nothing was granted." If the request changed after it reached the owner: "This request changed after it reached you. Nothing was granted." If the session ended after an Allow, the card reads "Allowed once at 11:35. Outcome unknown." and the Lost notice above says that nothing was resent.
- Copy never says the owner approved every tool use. The source line says rules the session already has may allow tools without asking.
- On a phone the waiting card scrolls into view above the composer.

It supersedes nothing.

### `quit-with-crew-working`

Quitting Marlotte asks first, in a sheet, whenever a role is starting, working, waiting on you or has an answer in flight (as the enrollment plan's quit sheet does; enrollment item 20 for what Quit now does). Its title is "Quit Marlotte?". One line says how many of the crew are busy, that quitting stops them now, and that each can be resumed on reopen. It lists each such role with its portrait, name and state words: "Working · since 11:28", or "Waiting on you · since 11:34. Its request closes unanswered." For an answer still in flight: "Allowed once at 11:35, not yet confirmed. Quitting may leave its outcome unknown." Cancel is the default and Escape cancels; both return focus to whatever had it before the sheet. Focus stays in the sheet while it is open. The other button is "Stop crew and quit". When no role is busy, Marlotte quits without asking.

It supersedes nothing.

Settled on 17 Dec 2026, relayed by First mate: the crew uses the owner's own Claude login, a deliberate host option labelled "Using your Claude login", never a silent fallback. The Runs row and the sign-in page say so.

Settled on 17 Dec 2026 by the owner: the source line reads "Hosted on this Mac", not the D3 plan's "Hosted in this desktop". The same day First mate accepted the five places this entry departs from the D3 plan: that label; claims approved in Needs you behind "Go to Needs you"; Interrupted drawn with the Blocked slash; Resume offered after Stop; Lost drawn with the new Unknown glyph. The owner asked for the review's refinements before approving; they are folded in, and the four entries stay open until the owner approves them.

Still open, and not for code to settle: where Always allow rules are kept (Architecture); whether the role-less Conversations route stays in the rail; portraits for roles that have none.

## Crew portraits (version 30)

### `crew-role-portraits-drawn`

On 17 Dec 2026 the owner chose "Each role gets its own (Recommended)", described as "New portraits drawn in the same style. Until they exist, a role shows its initials." ([`crew-role-portraits`](#crew-role-portraits)). They now exist. The coordinating session read that choice as covering them on 23 Dec 2026. The owner has not reviewed the drawings.

In effect:

- Every role has a portrait of its own, and it replaces the role's initials. Initials show only when Crew portraits is set to Initials.
- The eight roles in the crew pack keep the pack's portraits. Any other role's is drawn in the app from its id, with the generated crew's animals and hats, in the pack's style.
- No two roles of a Ship look alike at 24 px. Two of one animal differ clearly in hat, coat and colour. There is always room for fifteen drawn roles in a Ship; past that two may come close.
- Roles are seated in the order the Engine registered them, so a newcomer never changes a known face. A role that only a Voyage's record names comes after them, and may change when it is registered.
- Only First mate wears the peaked cap.

It supersedes nothing. No role borrows another's portrait, as before.

Still open in [`crew-and-voyage-art-generation`](#crew-and-voyage-art-generation): animation, pictures made by a model, and custom roles.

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
