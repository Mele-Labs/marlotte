# Runtime themes for Marlotte

**Owner requirement.** Install, mix, preview, switch and export declarative visual packs without rebuilding Marlotte.
Midnight and the Expedition Crew are the flagship built-in composition.
Other packs can change how a role or state looks.
Fleet retains authority over what that role can do.
The [9 December design reply](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/design/engineering-handoff-v3/design-reply-2026-12-09.md) records the following design decisions. Implementation and proof remain pending.

Personal application-wide selection is the initial scope. Mix appearance, crew and illustration packs independently. Preview in isolation with optional full-window preview. Switching preserves focus, selection, drafts, scroll anchors, block identities and running work. Preserve captured evidence in its original appearance. Packs choose font families; the type scale, line heights and motion stay host-owned (see Type and motion), and geometry remains subject to accessibility and layout bounds. Operations, permissions, roles and project state remain host-owned.

Marlotte defines the crew roles (First mate, Navigator, Bosun, Carpenter, Lookout, Surveyor and Quartermaster) and their presentation states (neutral, thinking and working). A crew pack defines each character's identity; the Expedition Crew's characters are recorded in [the design reference index](../design/reference-index.md#crew-packs). Design supplies neutral, thinking and working stills with transparent edges, crop-safe framing and posters. Runtime event mapping and animation encoding await the native playback and resource-budget proof.
Runtime support and the acceptance checks below are pending.


## One resolver below the shared component library

Publish an immutable resolved theme snapshot with a generation number.
Build and validate a candidate before publishing it on the GPUI thread.
Read a single generation per frame.
Have window roots observe the theme global; refresh all open windows and update library widget styles from the same snapshot.
Preview in an isolated surface before committing selection; global widget styles need explicit isolation or a separate preview process.
Notify or invalidate caches according to what changed: colors repaint, typography and metrics remeasure and lay out text, art refreshes resource handles, motion updates active transitions.
Avoid per-frame disk reads.
Preserve entity, focus and block identities.
Retain scroll anchors across text reflow.

Persist the selected pack IDs and versions as appearance preferences.
No Voyage, document, agent, permission, plugin operation or Fleet schema should depend on them.
Reopening a workspace resolves its semantic references using the current selection.
Previously captured screenshots and evidence keep their original bytes.

## What a component asks for

| Family | Examples and rule |
| --- | --- |
| Appearance | Semantic foreground/background pairs, focus rings, borders, shape, elevation, surfaces, and the font family of each host text role. The type scale, line heights and motion are host-owned (see Type and motion). A surface treatment may use approved declarative paint primitives. Controls keep accessible hit targets and labels. |
| Crew | Role plus presentation state, such as `first-mate.working` or `first-mate.thinking`. The pack supplies an image or bounded animation and a still poster, with an intrinsic aspect ratio and fit rule. A robot and a fox share the same role ID, accessible name and allowed operations. |
| Illustration | Purpose-based slots such as `workspace.empty` or `boot.background`, with bounds, crop policy, decorative meaning and optional variants. Each asset carries an accessible description of what it shows (see Manifest fields). |
| Icons and motion | Reserve semantic action glyphs and transition roles now. Keep accessible action names and reduced-motion outcomes in the component. Admit extra icon or animation formats only after both renderers support and validate them. |

## Type and motion

Registry v1 keeps the type scale, line heights and `host.motion` host-owned. An appearance pack binds the font families (`family.display`, `family.body` and `family.mono`) and the other appearance roles the registry lists, and nothing else. The loader refuses a binding the registry does not name and a manifest field that v1 does not define, so a pack cannot set a text size, a line height or a duration. Registry v2 can add bounded overrides additively, such as new optional roles that adjust the scale or line heights within limits the host sets, without changing what a v1 pack means.

macOS accessibility settings apply on top of the host's defaults, never on top of a pack's values. Reduce Motion is honoured: Marlotte follows the system setting and shows the poster or still in place of an animation. The owner ruled an in-app override (System, On, Off, default System), not built yet ([ledger](../design/design-ledger.md#owner-rulings-2026-12-10-round-2)). The owner also ruled an in-app text size setting that scales the text roles, changed and reset with browser-style zoom shortcuts (Command+ and Command=, Command-, Command 0), not built yet ([ledger](../design/design-ledger.md#text-size-setting)). macOS text scaling is not honoured yet. Text roles are drawn at the registry's fixed point sizes, and neither Marlotte nor GPUI reads a system text size.

Crew and illustration asset playback is timed by the pack: each animation's `frame_ms`, with the whole sequence bounded by the host's animation duration limit. That timing is separate from `host.motion`, which times host transitions, and nothing reads `host.motion` for playback.

`host.motion` names four curves (`standard`, `enter`, `exit` and `linear`, each as cubic-bezier control points) and a duration scale: direct manipulation 0, feedback 80, press 100, fast 140, standard 180, navigation 220, arrival 280 and Waterline 320 ms. `transitions` puts each host transition on a step: hover on feedback, popover on fast, inspector on standard, and pointer resize and drag on direct manipulation. A duration from the export on no step stays in `unmapped_ms` until design places it; dependency resolution at 240 is the one. Every motion can be interrupted. Under Reduce Motion it does not move. The values are provisional until native validation (ledger entry `motion-curves-and-durations`).

Use [component interchange v1](component-interchange.md) for component instances.
A kind can declare a typed semantic media reference in its fields and an asset-bearing part; its token and motion bindings refer to registered roles.
Existing interchange slots still describe parent/child component composition.
They do not contain theme files.
Both renderers resolve the same logical references locally.
Exporting the component after a theme switch must preserve the same JSON values, part IDs, slot order, operation IDs, keys, roles, labels and focus.
A package manifest describes installable resources; it is not a second component language.
Reject unsupported interpretations instead of silently stashing essential semantics in renderer extensions.

## Portable packages and selection

Proposed v1: a local bundle with one JSON manifest and package-relative media.
Specify package format major/minor, stable pack ID, pack release version, kind (appearance, crew or illustration), supported semantic-registry versions, required features, token bindings or asset mappings, media type, dimensions, poster and digest.
Include author, media attribution and redistribution terms for export.

### Manifest fields

Format 1 (`crates/marlotte/src/theme/pack.rs`) refuses any manifest field it does not define (`deny_unknown_fields`).
On top of the identity, compatibility and attribution fields above:

| Field | Kind | Required | Meaning |
| --- | --- | --- | --- |
| `bindings` | appearance | per registry role | Role to value, or `{ "ref": role }` |
| `assets` | crew, illustration | yes | `role.state` or slot to a still (`path`, `media_type`, `width`, `height`, `sha256`, optional `poster`) or an animation (`frames`, `frame_ms`, `poster`) |
| `fit` | crew | no, `contain` when absent | How the pack's art sits in the host's frame: `contain` or `cover`. An asset's own `fit` overrides it. |
| `default_illustration` | appearance | no | `{ "id", "version" }` of the illustration pack its slots follow by default. Midnight names `voyage-midnight`, Fieldnotes `voyage-fieldnotes`. |
| `characters` | crew | no | Registry role ID to `{ "name", "description"? }`: the character the pack draws for the role. The role's accessible name stays its registry name. |
| asset `fit` | illustration (crew: optional) | yes | `contain` or `cover` for that asset |
| asset `description` | illustration | yes, not blank | The accessible description of what the art shows |

Both fits keep the art's aspect ratio; nothing stretches it. The host owns the frame's geometry, its radius and the clipping. Any other kind of pack is refused `fit` and `characters`, and any kind but appearance is refused `default_illustration`.
A theme preset pins an independently selectable version of each pack.
Export the manifest and permitted dependencies by value so a fresh offline install can resolve it; identify anything that cannot be redistributed.
The package contains no executable code, scripts, arbitrary CSS, GPUI objects, provider keys or remote loaders.

Resolve per family: explicit user selection overrides preset selection, then use the corresponding built-in pack.
An illustration pick is one of three: follow the appearance (the default, saved as `null`), a named pack whatever the appearance (`{ "id", "version" }`), or none (`"none"`), which collapses every illustration slot.
While following, the slots take the appearance's `default_illustration`, so switching appearance swaps the art; a named pick or none stays through the switch.
A followed pack that is missing or will not load collapses the slot and refuses nothing. A named pack that will not load is refused like any other pick.
Within crew art, prefer the requested state, the selected pack’s neutral pose, then the built-in role asset, then the generic host avatar.
Always retain the actual state in text or a status indicator.
For optional decoration, omission can be the specified fallback.
Fonts fall back to a registered built-in or system family.
Reject invalid required bindings, cycles, unsupported required features and incompatible major versions with an actionable report; preserve the working selection.
Namespaced plugin slots use the same registry and must declare a usable fallback.

Stage imports under an app-owned directory.
Enforce path confinement, reject symlinks, duplicate paths and traversal, limit archive and expanded bytes, pixel dimensions, frame count, animation duration and font count before activation.
Format 1 allows an image side of 1 to 2400 pixels, declared and decoded (`pack::MAX_SIDE`), so design's 2400×800 `voyage.atmosphere` art fits and one decoded image stays within 22 MiB (ledger `pack-side-limit-2400`).
Verify digests and decoded types; digests establish integrity, not authorship.
Start with allowlisted raster formats and vetted font handling; any vector support needs a constrained parser without scripts or external references.
Validate in staging, then publish a versioned installation and atomically replace the selected preset.
A failed import or interrupted switch leaves the previous selection usable.
Export only declared assets.
Never include workspace or provider data.

## Runtime and accessibility budgets

Cache decoded images by content digest, output scale and size; key derived paint/layout resources by their relevant theme generation.
Decode off the UI thread, discard stale completions and bound decoded bytes with eviction.
Hold one current frame or a bounded buffer per animated asset.
Schedule animation only while visible and active; release playback and GPU handles when hidden, replaced or closed.
Avoid decoding a sequence per component instance.
On Reduce Motion, immediately show the poster or approved static equivalent while retaining state feedback.
Test repeated swaps with visible and hidden windows, recording peak and steady-state memory, frame time and remaining timers.

The current GPUI text system exposes font registration.
Do not assume it unloads a font on demand.
Deduplicate registrations by digest, test family-name collisions and bound session registrations; fall back with a diagnostic when a font cannot safely activate.
Prove a changed face and line height actually reflow an already-open view.

Validate composed foreground/background pairs including overlays, focus and selected states.
Check ordinary text at 4.5:1, large text at 3:1 and required non-text indicators at 3:1 against adjacent colors where applicable.
Check actual composites over illustrations and gradients; use a guaranteed backing surface for essential content.
Exercise enlarged text, keyboard navigation, color-independent state cues, assistive labels and Reduce Motion across mixed packs. [Text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [Non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

## Minimum proof before finalizing shared components

1. Design and engineering agree on the semantic registry, required/optional slots, token types, fallback matrix, state ownership, package compatibility and accessibility/media budgets.
   Inventory hardcoded fonts, image paths, decoration and motion in the first migrated components.
   Asset paths belong at the resolver boundary.
2. Build one vertical slice: a crew row with status and a working/thinking asset, a surface with typography, and an empty-state illustration.
   Bundle Midnight using the same resolver as an imported test pack.
   Mix a second crew pack with Midnight appearance, then swap appearance and illustration independently.
   Prove a real bounded animation and still fallback.
   Switch in two open windows without a rebuild.
3. Keep an unsent draft, keyboard focus, a rearranged block, a live assignment and an evidence link open during the switch.
   Verify all survive, including pending callbacks.
   Export/reimport offline, exercise missing media, incompatible versions and rejected imports, and compare screenshots and interchange exports.
   Record CPU, memory and frame timings on the target Mac before setting numerical performance budgets.
   Require both design and engineering review of this proof.

**Defer:** full migration of every historic illustration, public pack distribution, marketplace/signing policy, remote sync, broad vector and motion formats, an advanced pack mixer, and conversational Studio.
The minimal resolver, import validation, mix/fallback contract and live-switch proof come first.

## Eventual AI-assisted Theme Studio

Give a Studio session the versioned registry, current preset, author brief and available provider capabilities.
Use the configured language model to propose a manifest and discover an available image-generation tool when artwork is requested.
Keep generation credentials and prompts outside the exported pack.
When image generation is unavailable, keep the manifest editable and accept supplied art.
Generate into staging, show visual previews and validation findings on representative compositions, refine selected assets, then install only on the user's explicit action through the same importer.
Record provenance, provider usage and redistribution rights.
A human-authored and a generated package go through identical validation.
This is a future integration design; the current preview does not establish that a generation provider is configured.
