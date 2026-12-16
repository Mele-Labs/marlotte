# Design system v1 reference index

| | |
|---|---|
| Archive | `stitch_armada_midnight_design_system (10).zip` |
| sha256 | `27d2b04e9f8465e7836b817447d510364410b0e1b2076858a13981c1a2fc190a` |
| Received | 10 Dec 2026 |
| Status | Frozen v1 reference. Not a production schema. |
| Durable copy | [`crates/marlotte/design/reference/marlotte-design-system-v1.zip`](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/crates/marlotte/design/reference/marlotte-design-system-v1.zip) (hash in the `.sha256` beside it) |
| Contents | 120 ZIP entries: 64 files and 56 folders, all under `stitch_armada_midnight_design_system/` |

Every export path below is a path inside that ZIP, relative to `stitch_armada_midnight_design_system/`.
Folder specimens hold one `code.html` (Tailwind CDN with an inline `tailwind.config`) or one `screen.png`.
Most `code.html` files are around 1.4 MB because they inline base64 images, so strip `data:` URIs before reading them.

Token reconciliation lives in [token-reconciliation.md](token-reconciliation.md).

## Precedence

Which design source wins is in [authority.md](authority.md#precedence): the owner's five steps, and a table placing each tier used in this index in one of them. That order overrides the export's own generated docs. R03 and the ZIP are historical baselines; an approved later decision supersedes them only through an entry in the [design ledger](design-ledger.md).

The crew roster is seven roles. The Expedition Crew's characters for them are under [Crew packs](#crew-packs).
The six-character sheet (with Engineer and Communications) is superseded wherever it appears.

## Addenda

Design inputs received after the v1 freeze. Each is kept byte for byte in `crates/marlotte/design/reference/addenda/` with its hash in the `.sha256` beside it, is never edited, and is registered by an `addendum` entry in the [design ledger](design-ledger.md).

### Addendum 01

| | |
|---|---|
| Archive | `marlotte-design-addendum.zip` |
| sha256 | `d95d3ee144b5efbb6fee76b1acffcc7997fff7cfb34bf5649bf9203ba76b45cd` |
| Received | 10 Dec 2026 |
| Durable copy | [`crates/marlotte/design/reference/addenda/marlotte-design-addendum-01.zip`](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/crates/marlotte/design/reference/addenda/marlotte-design-addendum-01.zip) |
| Contents | 3 files at the ZIP's root, no folders |
| Ledger | [`addendum-01`](design-ledger.md#addendum-01) |

| File | What it is | Status | Precedence |
|---|---|---|---|
| `README.md` | Design's note on the addendum. It says 10B-FN keeps 10B's content in the Fieldnotes JSON colours, with an 8pt radius, a 360pt inspector, 24pt handle space, an 8pt separator, elevated cards with tinted headers, provisional focus `#586FD5`, a monogram in place of the remote crew art and neutral code ink "pending semantic code status tokens". It says the page still loads the Tailwind CDN and web fonts, is static, and has had no browser visual validation. | Received | Index: sets no rule of its own |
| `component-reconciliation.md` | Maps the ten missing `components/*.html` paths to accepted studies in the v1 ZIP | Adopted by ledger entry [`component-sheets-reconciled`](design-ledger.md#component-sheets-reconciled); every path checked, see [The ten missing component sheets](#the-ten-missing-component-sheets) | Index: it points at specimens and sets no rule of its own |
| `10b-fieldnotes.html` | "Marlotte — Voyage Workspace (10B-FN)": the 10B Voyage workspace in Fieldnotes at 1440×900 | **Review candidate** until its visual validation is accepted | A composition: layout and content only, and it must not redefine a component. That is step 3 of the approved precedence (R03, then tier-2 specimens, then compositions), and tier 4 in [authority.md](authority.md#the-steps-and-the-reference-indexs-tiers). |

The README says the addendum is "derived from the uploaded 120-entry Stitch archive". The v1 ZIP has 120 entries (64 files and 56 folders), so the count matches.

#### 10B renders

`capture.cjs` draws 10B-FN beside Midnight 10B (`final_10b_voyage_workspace_midnight`) as whole workspaces, uncropped, at 1440×900 and device scale 2, so each PNG is 2880×1800. They are its `compositions` cases in `cases.json`, and `manifest.json` lists them under `compositions`, apart from the 20 component references. The comparator and `audit.py` never read them.

To re-render, run `design/fixtures/visual-check/setup.sh` once, then `node design/fixtures/visual-check/capture.cjs`. `setup.sh` installs the pinned `tailwindcss`, `postcss` and `playwright-core` (`package.json` and `package-lock.json` beside it) into `target/visual-check-node` and Playwright's chromium headless shell, and is safe to run again. `capture.cjs` names the cases to render as arguments, and a run given arguments merges them into the existing `manifest.json` instead of replacing it.

| Composition | PNG | Source | Status |
|---|---|---|---|
| `workspace-10b.midnight` | [`reference/rendered/workspace-10b.midnight.png`](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/crates/marlotte/design/reference/rendered/workspace-10b.midnight.png) | v1 ZIP | Tier 4 composition |
| `workspace-10b.fieldnotes` | [`reference/rendered/workspace-10b.fieldnotes.png`](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/crates/marlotte/design/reference/rendered/workspace-10b.fieldnotes.png) | Addendum 01 ZIP, `10b-fieldnotes.html` | `review-candidate` |

The markup is drawn as received. No ledger correction names either file, so none is applied.
Offline, as for every reference, the Tailwind CDN script is swapped for CSS compiled with Tailwind 3.4.17, and every request that is not a `data:` URL is blocked. The Google Fonts stylesheet asks for Inter and JetBrains Mono, and 10B-FN adds Newsreader 600. None of them loads, so each family stack falls through to a system face. Both renders drew Helvetica (Inter's `sans-serif` fallback) and Courier (JetBrains Mono's `monospace` fallback). Midnight's remote crew sprites are blocked and draw nothing; 10B-FN's monogram is CSS text and draws.

| Role in 10B-FN | Element | Computed family | Face drawn |
|---|---|---|---|
| headline-lg | `h1.text-headline-lg` | `Inter, sans-serif` | Helvetica |
| title-md | block titles, `h2.text-title-md` | `Inter, sans-serif` | Helvetica |
| body, label, caption | `p.text-body-sm`, `.text-label-md`, `.text-caption-md` | `Inter, sans-serif` | Helvetica |
| mono | `.font-mono` | `"JetBrains Mono", monospace` | Courier, with Menlo for one symbol glyph |
| crew monogram | `.crew-pose-fox::after` | `Inter, sans-serif` | Helvetica |

No element uses `font-display` or `font-headline`, so Newsreader is requested and never drawn.

#### 10B-FN validation

Measured in the offline render at 1440×900 from computed styles, element boxes and CDP platform fonts. Contrast composites every translucent layer down to the first opaque ground. Measured at ledger version 5 and not re-measured since; the ledger is now at version 11.

| Check | Result | Evidence |
|---|---|---|
| Config colours against `packs/fieldnotes/pack.json` | Pass | All 33 config colours equal their pack bindings, `focus` `#586FD5` included |
| Colours outside the config | Discrepancy | `<style>:focus-visible { outline: 2px solid #586FD5; outline-offset: 2px }</style>` is a hex outside the config (its value is `focus`). Opacity modifiers: `bg-divider/60` on the separator, drawn `rgba(214,206,192,0.6)`, and `border-primary/40` on the selected step row. No arbitrary classes, `style` attributes or `rgb()` literals. |
| Colours drawn | Pass | 15 computed colours. Each is a config role or one of the two opacity blends. |
| Text contrast, 4.5:1 | Pass | Every visible text node, and the `::after` monogram, is 4.5 or more. The lowest are `execution` on `sidebar` 5.66 ("Streaming · 4.2s") and on `selection` 5.69 ("Running"). |
| Indicator contrast, 3:1 | Discrepancy | Status dots 5.69 to 7.12, icons 6.29 to 7.81, and the separator's focus grip on its track 3.34 all pass. Three fall short. The selected step row's `border-primary/40` composites to `#98B0A3`, which is 2.31 against the elevated card. The selected nav row's `selection` fill is 1.01 on `sidebar`; ledger v20 ([`fieldnotes-selection-edge`](design-ledger.md#fieldnotes-selection-edge)) approves Fieldnotes `selection` `#D5E4D9` with a 1pt `selection-edge` outline instead. The separator track is 1.22 on `canvas`. |
| Muted ink | Pass, unused | `ink-muted` `#5B635E` colours no element. It would read 4.67 or more on every Fieldnotes ground (`disabled-surface` 4.67, `sidebar` 4.99). The ⋮⋮ grips use `ink-secondary` `#4C544F`, where R03 asks for `ink-muted`. |
| Focus | Pass on value; discrepancy on source | All 13 focusable elements at `:focus-visible` draw `outline: solid 2px rgb(88,111,213)` with `outline-offset: 2px` and no ring shadow. That is `focus`, not `primary`, and it reads 3.64 on `sidebar`, 3.77 on `window`, 4.08 on `canvas` and 4.52 on `elevated`. It comes from an inline hex, not the `focus` role. Midnight 10B draws no focus of its own (browser default, `auto 1px #005FCC`). |
| Radius 8pt | Pass for cards | The four block cards are 8px. Buttons, nav rows, the code block and the ⌘K keycap are 8px too (`rounded`), where R03 gives Button 6, NavRow 4, CodeBlock 4 and keycap 4. |
| Inspector 360 | Pass | `aside.marlotte-inspector` is 360 wide (Midnight 10B: 340) |
| Sidebar 240 | Pass | `aside.marlotte-sidebar` is 240 wide |
| Handle space 24pt | Pass on width | Each ⋮⋮ `span.w-6` is 24×16. It is always shown (opacity 1), has `tabindex -1` and no role. |
| Separator 8pt | Pass on width | `div.w-2.rounded-full.bg-divider/60` is 8×717 at x 656, centred in the 40pt column gap. It has `role=separator`, `aria-label` "Resize columns", `aria-orientation` vertical, `tabindex 0` and no `aria-valuenow`. Its 2×40 `bg-focus` grip always shows. R03 asks for a 1pt divider line inside an 8pt or wider hit target. |
| Elevated cards | Pass | Card `#FFFFFF` (`elevated`) with a 1px `#D6CEC0` (`divider`) border. The header strip is `#EDE6D8` (`sidebar`) with a 1px `divider` rule below it, 49 tall. |
| Block heights against Compact 160, Standard 280 and Tall 440 | Discrepancy | Plan Steps 275, Linked Resources 139, Live Verification 167, First mate Note 201. The blocks are sized by content, as Midnight 10B's are (266, 130, 158, 192). |
| Content parity with Midnight 10B | Pass | The 68 visible text lines match in content and order. Only ARIA differs: the monogram's `aria-label` is "First mate monogram" (Midnight: "First mate Fox"), and the separator gains `role`, `aria-label` and `aria-orientation`. |
| Crew fallback and species art | Pass, with a note | No `img`, background image or remote URL. The first mate is drawn as CSS `::after` "FM", which is `crew.roles.first-mate.monogram`: the built-in role step of the fallback chain. It reads 13.14 on `window`. The class is still `crew-pose-fox`, and the accessible name is "First mate monogram" where the role's name is "First mate". |
| Fonts | Discrepancy | The config's display and headline families are `"New York", Newsreader, Georgia, serif`, which equals the pack's `display`. Body, title, label and caption are `"Inter", sans-serif`, where the pack has SF Pro first. Mono is `"JetBrains Mono", monospace`, where the pack has SF Mono first. The h1 and block titles have no display class, so they draw in body (table above), though registry v1 binds `headline-lg` and `title-md` to `display`. R03 names neither New York nor Newsreader. Ruling 4 lets a pack rebind families, so the pack's display face stands, but 10B-FN never draws it. The type scale equals registry v1 on all 10 roles. |
| Code output tokens | Gap | The block is `bg-code-surface` `#1A2023`, and all three lines are `text-on-code-surface` `#E6ECEF` (13.81). Midnight 10B draws its ok lines in `primary` (9.94) and its running line in `execution` (8.52) on `window`. On Fieldnotes `code-surface`, `success` reads 2.09, `execution` 2.34, `failure` 2.47 and `attention` 2.59. Missing roles: code success ink, code running ink, code failure ink and code attention ink on `code-surface`. R03's CodeBlock uses the window surface. |
| Atmosphere slot | Pass, absent | No atmosphere markup, image or background image. Ledger `voyage-atmosphere-asset`: not used in 10B. |

## Crew packs

Marlotte owns the crew roles and their presentation states: registry v1 `crew.roles` gives each role its name and monogram, and `crew.states` gives `neutral`, `thinking` and `working`.
A role's ID, accessible name and allowed operations are the same whatever a pack draws for it.
A crew pack defines each character's identity, and only its art carries it. Marlotte's source names no species: `the_source_names_no_species` in `crates/marlotte/src/theme/tests.rs` fails if a source file does.

The Expedition Crew is the flagship crew pack, composed with Midnight. By the owner's ruling 2, its identities are:

| Role | Registry ID | Expedition Crew character |
|---|---|---|
| First mate | `first-mate` | fox |
| Navigator | `navigator` | owl |
| Bosun | `bosun` | bear |
| Carpenter | `carpenter` | beaver |
| Lookout | `lookout` | rabbit |
| Surveyor | `surveyor` | badger |
| Quartermaster | `quartermaster` | otter |

The crew pack manifest (format 1, `crates/marlotte/src/theme/pack.rs`) may name and describe each role's character in an optional `characters` map, keyed by registry role ID.
The pack's `label` names the pack in the picker. `assets` maps `role.state` to a still or an animation, with media, dimensions and poster. The pack's `fit` is `contain` (the default) or `cover`; an asset may set its own.
The accessible name is the role's registry `name`, so a screen reader hears "Bosun" whichever character a pack draws.
The Expedition Crew pack carries the table above in its `characters` map, as `"bosun": { "name": "Bear", "description": … }` and so on; the species stays in the pack, never in Marlotte's source.
Marlotte ships the Expedition Crew's art: design's seven neutral portraits, byte for byte, in `crates/marlotte/design/packs/expedition-crew/` (`expedition-crew` 1.0.0, ledger `expedition-crew-portraits`). It installs with the app and is the person's pick. The default crew is none, so each role draws its monogram until the pack is picked. Thinking and working draw the role's neutral.

### Count per tier

| Tier | Specimens (folders and SVGs) | Docs and data | Total |
|---|---|---|---|
| 1 | 0 | 2: R03 design system, consolidation inventory | 2 |
| 2 | 24: every `accepted_02_*` to `accepted_07_*` | 0 | 24 |
| 3 | 6: every `validation_*` | 1: appearance tokens JSON | 7 |
| 4 | 14: 9 `final_10*` and 5 `accepted_09_*` | 0 | 14 |
| 5 | 16: 4 `exploration_05_*`, `reference_09_01a`, 5 reference SVGs, 5 reference PNGs, 1 historical PNG | 0 | 16 |
| Index | none | 1: start-here (an entry document that sets no rule of its own) | 1 |
| | **60** | **4** | **64** |

The `accepted_09_*` screens are named "accepted", but they are workspace compositions, so they sit in tier 4.
Their six-character crew content is tier 5.

## Index by family

Each table gives the export path, its tier, what it specifies, and the path the generated docs claim for it.
"—" means the docs cite no path for it.

### Foundations

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_01_marlotte_midnight_r03_design_system.md` | 1 | Midnight R03 contract: type scale, radii, and the component table (Button 28pt, Input 32pt, Tabs 32pt, Inspector 360, drag/resize "1pt line inside ≥8pt hit target"). Focus ring is 2pt periwinkle. Flat, no shadows. | `DESIGN.md` |
| `accepted_02_foundational_ui_primitives_sheet/code.html` | 2 | "00 · Consolidated Foundational Component Sheet": type and colour swatches, buttons, inputs, selection controls, menus, tabs, status glyphs, dividers and handles | `html/FoundationsComponentSheet.html` |
| `reference_01_foundations_spec.svg`, `reference_01_foundations_preview/screen.png` | 5 | "ARMADA / MIDNIGHT R03" foundations board. Shows legacy muted ink `#718494`. | `uploads/01-*` |

### Primitives

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_02_foundational_ui_primitives_sheet/code.html` | 2 | The only primitives sticker sheet in the export | `html/FoundationsComponentSheet.html`, `components/*.html` |
| — | — | The 10 sticker sheets do not exist: alert, badge, button, card, dropdown-menu, input-field, list, tabs, typography, action-card. Each maps to existing studies, under [The ten missing component sheets](#the-ten-missing-component-sheets). | `components/*.html` |
| `reference_02_ui_primitives_spec.svg`, `reference_02_ui_primitives_preview/screen.png` | 5 | R03 primitives board | `uploads/02-*` |

### The ten missing component sheets

The ten `components/*.html` sheets START_HERE claims are absent from the v1 ZIP. Nobody made them, and nothing here stands in for them as a file.
Design's `component-reconciliation.md` (addendum 01) maps each path to accepted studies already in the ZIP, and ledger entry [`component-sheets-reconciled`](design-ledger.md#component-sheets-reconciled) adopts the map. Coverage is visual, not proof of behaviour.
Every study and section below was checked in the v1 ZIP. The paths are inside it, relative to `stitch_armada_midnight_design_system/`. "§N" is the primitives sheet's section headed "0N".

| Missing path | Replacement reference | Status | Remaining work | What the reference covers |
|---|---|---|---|---|
| `components/alert.html` | `accepted_02_shared_interaction_states_built_in_plugin_study_c/code.html`; `accepted_03_extensible_plugin_provider_states_study_a2/code.html` | Partial | General alert anatomy and dismiss behaviour need explicit coverage. | Study C's error block (attention ring and retry); A2's offline, disabled, missing, permission, error and version-mismatch states. Neither draws a standalone alert. |
| `components/badge.html` | `accepted_02_foundational_ui_primitives_sheet/code.html` §7 | Covered visually | Validate semantic status contrast. | §7 "Status indicators": six 12×12 1.5pt glyphs with a label (Merged / Resolved, Ready, Running, Waiting, Decision needed, Failed), captioned "no enclosing pill". It draws no pill or count badge. |
| `components/button.html` | `accepted_02_foundational_ui_primitives_sheet/code.html` §2 | Covered visually | Apply the focus amendment ([`focus-ring-offset`](design-ledger.md)). | §2 "Buttons & icon buttons": primary and secondary in default, hover, pressed, focused and disabled, and the 28×28 icon button |
| `components/card.html` | `accepted_03_extensible_host_wrapper_plugin_surfaces_study_a1/code.html`; `validation_02_theme_comparison_core_editing/code.html` | Covered visually | Apply the Fieldnotes wrapper amendment. | A1's host wrapper slots; validation_02's Fieldnotes card (elevated, divider border, sidebar-tinted header) |
| `components/dropdown-menu.html` | `accepted_02_foundational_ui_primitives_sheet/code.html` §5 | Covered visually | Native keyboard and dismissal validation. | §5 "Menus, submenus, tooltips & shortcut hints" |
| `components/input-field.html` | `accepted_02_foundational_ui_primitives_sheet/code.html` §3 | Covered visually | Native validation. | §3 "Inputs & text areas": default, focused, invalid, disabled, and the multi-line text area |
| `components/list.html` | `accepted_03_collection_compact_list_rows/code.html`; `accepted_03_collection_expressive_resource_items/code.html` | Covered visually | Native selection and keyboard validation. | Dense rows in seven states; expressive items on fixed tracks |
| `components/tabs.html` | `accepted_02_foundational_ui_primitives_sheet/code.html` §6 | Covered visually | Native keyboard validation. | §6 "Tabs & navigation rows": 32pt tabs with a 2pt sea-glass underline, and selected, hover and focused navigation rows |
| `components/typography.html` | `accepted_02_foundational_ui_primitives_sheet/code.html` §1; `accepted_01_marlotte_appearance_tokens_midnight_fieldnotes.json` | Covered visually | Native font reconciliation. | §1 "Typography & semantic colors": the Display 32 to Mono 12 ramp, in Inter and JetBrains Mono, with surface and accent swatches; the JSON's text roles and font families |
| `components/action-card.html` | `accepted_04_action_card_editorial_document/code.html`, `accepted_04_action_card_native_macos_compact/code.html`, `accepted_04_action_card_visual_comparison/code.html`, `accepted_04_action_card_collaborative_clarification/code.html` | Covered visually | Lifecycle extensions remain future work. | The four action-card variants listed under [Action cards](#action-cards) |

No row cites §4 (checkboxes, radio controls and toggles) or §8 (dividers, drag handles and resize handles); both stay in the primitives sheet.

### Shared interaction states

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_02_shared_interaction_states_built_in_plugin_study_c/code.html` | 2 | 12 block states, one per block: hover (elevated, reveals the ⋮⋮ handle in the gutter), focus ("2px primary ring"), selection, editing, loading (`aria-busy`), empty (keeps block size), disabled (≥4.5:1), error (attention ring and retry), context menu, inspection, dragging (2px insertion line), resizing (8×40 and 48×8 grips on a 4px grid) | `html/SharedInteractionStates.html` |

### Resource collections and durable references

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_03_collection_compact_list_rows/code.html` | 2 | Dense rows with states Selected, Hover, Focused, Active, Pending, Captured and Inactive. `more_horiz` menus. Material Symbols icon font. | `html/CollectionRowsDense.html` |
| `accepted_03_collection_expressive_resource_items/code.html` | 2 | Expressive items aligned to fixed tracks. Names an "Engineer" role (superseded). | `html/CollectionItemsExpressive.html` |
| `accepted_03_collection_rich_preview/code.html` | 2 | Split-pane preview tiles. The crew shown includes Engineer (superseded). | `html/CollectionGalleryPreview.html` |
| `accepted_03_durable_resource_references_study_1/code.html` | 2 | One resource identity (`res_94a2` rev 3) shown five ways: inline link, mention pill, compact card, rich preview, and embedded block with revision attribution and an offline fallback | `html/ResourceReferencesSpec.html` |

### Action cards

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_04_action_card_editorial_document/code.html` | 2 | Five states, an anchored review dock, and the CTA on the right | `html/ActionCardEditorial.html` |
| `accepted_04_action_card_native_macos_compact/code.html` | 2 | Five states. Deny is Esc, Authorize is ⌘↵. | `html/ActionCardNativeCompact.html` |
| `accepted_04_action_card_visual_comparison/code.html` | 2 | Four states with zoom inspection | `html/ActionCardVisualCompare.html` |
| `accepted_04_action_card_collaborative_clarification/code.html` | 2 | A multi-step decision (step 2 of 3) with options. Mapped by content; the docs' name is a guess. Amended by [ledger v18](design-ledger.md#quiz-agent-pictures): the agent asking a quiz may attach pictures to its options, each option a card with a large picture above its label and cost, in a grid, the recommended option first and marked. This replaces the v12 wording that answers take text plus images and screenshots from the person; the specimen's optional plain-text field stays. | `html/ActionCardQuiz.html` |
| `reference_03_product_components_spec.svg`, `reference_03_product_components_preview/screen.png` | 5 | R03 product components board (shows "Engineer · Codex") | `uploads/03-*` |

### Conversations and rich composer

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_04_rich_composer_11_states/code.html` | 2 | 11 composer states: formatting, @crew mentions, / skills, redirection. Uses `focus-visible:ring-primary`. | `html/ExpressiveComposerStates.html` |
| `accepted_09_expressive_complex_conversation_workspace/code.html` | 4 | "04 · Expressive Complex Conversation" full workspace. Shows Engineer and "You · Captain". | `screens/ConversationExpressive.html` |
| `accepted_09_option_03_expressive_exploration/code.html` | 4 | "03 · Conversation (Expressive Exploration)": a variant of the screen above with a signal-raised decision. The screen above wins any conflict. | — |

### Rich document reading and editing

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_05_rich_text_formatting_slash_mentions_study_b1/code.html` | 2 | Caret and selection, contextual toolbar, Esc from text to block selection, slash menu, mentions, link popover | `html/RichTextBlockEditingSpec.html` |
| `accepted_05_images_code_tables_nested_editing_study_b2/code.html` | 2 | Image caption, code-block language selector, table +Row/+Col, nested Tab/⇧Tab, a 360px narrow pane | `html/StructuredBlockEditingSpec.html` |
| `accepted_05_structured_embedded_content_readers_study_4/code.html` | 2 | Readers for prose, nested docs, code fragments, long-cell tables (stack to key-value at 360px) and embedded charts | `html/StructuredContentReaders.html` |
| `reference_09_01a_living_document/code.html` | 5 | "01A Return After a Week (Living Document)". Historical. | `screens/HumanPaceLivingDocument.html` |

### Live and streaming

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_04_live_streaming_results_study_3/code.html` | 2 | Streaming text. Follow and pause keep the reading position. Live progress goes to interrupted/reconnecting, then to a durable receipt. | `html/StreamingResultsSpec.html` |
| `accepted_09_live_stream_to_durable_receipt_image_inspector/code.html` | 4 | Workspace from stream to receipt, with an image inspector | `screens/StreamingResultToReceipt.html` |

### Images and visual artifacts

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_06_images_visual_artifacts_study_2/code.html` | 2 | Inline image; conversation attachment; resizable document image (Compact/Medium/Full); media-unavailable fallback with checksum; candidate comparison; full-resolution inspector (zoom, pan, ⌘0, thumbnails). Its caption "voyage_atmosphere_horizon.jpg 1920×1080" is superseded by ledger entry [`voyage-atmosphere-asset`](design-ledger.md#voyage-atmosphere-asset); the inlined image is a 1376×768 PNG. It also captions "Fig 2.1 — Official 6-character crew sheet" (superseded). | `html/VisualArtifactsSpec.html` |
| `reference_06_graphics_charts_diagrams_spec.svg`, `reference_06_graphics_charts_diagrams_preview/screen.png` | 5 | R03 graphics, charts and diagrams board, with a crew constellation that includes Engineer | `uploads/04-*` (inferred from order; the docs cite only `uploads/01-*` through `05-*`) |
| `historical_superseded_08_six_character_crew_sheet_superseded_by_7_role_pack/screen.png` | 5 | "ARMADA — The Crew", 1600×800: First Mate fox, Navigator owl, Engineer beaver, Lookout rabbit, Quartermaster otter, Communications raccoon. Superseded. | `uploads/image-af1f44.png` (matched by content) |

### Revision history and evidence

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_06_diffs_command_receipts_verification_ledger/code.html` | 2 | Inline diff with expandable hunks, command receipt saved to evidence, verification ledger with separate status dimensions | `html/DeveloperEvidencePrimitives.html` |
| `accepted_06_revision_history_offline_evidence_study_5/code.html` | 2 | Revisions rev1–3, reviewed vs current, approval receipt with hash, saved evidence readable offline | `html/RevisionHistoryEvidence.html` |
| `accepted_09_rich_resource_evidence_workspace/code.html` | 4 | Resource and evidence workspace. Cites `image-af1f44.png` and marks the six roles "Engineer (Beaver) … Communications (Raccoon)" as "Verified ✓" (superseded). | `screens/RichResourceWorkspace.html` |

### Plugin host wrappers and recovery

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_03_extensible_host_wrapper_plugin_surfaces_study_a1/code.html` | 2 | Host wrapper slots `[⋮⋮] [Title + Source] [Host Actions] [Content Slot]`. Host owns placement, drag/resize, focus ring and context menu. Esc leaves inner focus. Shows loading skeleton, empty and saved-offline states. | `html/ExtensibleHostWrapperSpec.html` |
| `accepted_03_extensible_plugin_provider_states_study_a2/code.html` | 2 | Offline, Disabled, Missing, Permission, Error, and version mismatch (v1.0≠v1.2, with repair), each keeping block identity | `html/ExtensibleUnavailableStates.html` |

### Spatial interaction

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_05_spatial_drag_handles_previews_insertion_indicators/code.html` | 2 | Reserved handle gutter (the text says 24px, the markup is `w-5`, 20px; corrected to 24 by ledger entry `gutter-spatial-24`). Handle hidden at rest (`opacity-0`), revealed on hover with zero shift. Keyboard focus shows a `<button>` with `ring-2 ring-primary` (corrected to `focus` by ledger entry `focus-spatial-handle`). Drag preview, multi-item stacked deck with count, horizontal and vertical insertion lines. The preview's `shadow-2xl` and `rotate-1` are superseded by ledger v16 (flat lift, [`voyage-slice-rulings-2026-12-10`](design-ledger.md#voyage-slice-rulings-2026-12-10)), which v17 refines ([`drag-preview-flat-lift-spec`](design-ledger.md#drag-preview-flat-lift-spec)). | `html/SpatialDragPrimitives.html` |
| `accepted_05_spatial_drop_targets_modifiers_placement_lifecycle/code.html` | 2 | Nested, container and invalid drop targets. Move (default), Copy (⌥), Link (⌘⌥). Lifecycle Resting → Pickup → Destination → Placed, with Esc and ⌘Z. The preview's `shadow-lg` is superseded by ledger v16 (flat lift), which v17 refines ([`drag-preview-flat-lift-spec`](design-ledger.md#drag-preview-flat-lift-spec)). Copy (⌥) is a second live view of the same source, and the toast hides after 5 s unless hovered or focused ([`voyage-slice-rulings-2026-12-10`](design-ledger.md#voyage-slice-rulings-2026-12-10)). | `html/SpatialDropLifecycle.html` |
| `accepted_05_keyboard_reordering_resize_handle_specs/code.html` | 2 | Keyboard reorder: Tab, Space, arrows, live-region announcement, Space/Enter commits, Esc cancels. Resize handles 8×40 (columns 4/6/8/12, ⌥←/→) and 48×8 (Compact/Standard/Tall, ⌥↑/↓) on a 4px grid. Added by ledger v16 ([`voyage-slice-rulings-2026-12-10`](design-ledger.md#voyage-slice-rulings-2026-12-10), D3): while a block is held, ← and → move the aim to the same position in the next column, clamped to its end, announced as, for example, "Column Right, position 2 of 3". | `html/SpatialResizeKeyboardSpec.html` |
| `exploration_05_customize_blocks_popover/code.html` | 5 | Study A1: Customize Blocks popover | `screens/StudyACustomizePopover.html` |
| `exploration_05_drag_reorder_cross_column/code.html` | 5 | Study A2: drag reorder across columns | `StudyADragReorderColumns.html` |
| `exploration_05_horizontal_vertical_resizing/code.html` | 5 | Study A3: horizontal and vertical resize | `StudyAResizeBlocks.html` |
| `exploration_05_right_click_block_inspector/code.html` | 5 | Study A4: right-click block inspector | `StudyABlockInspector.html` |

### Navigation and workspace

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_07_navigation_shell_drawer_two_zone_grid/code.html` | 2 | 48px top project bar (switcher, segmented views, Customize blocks, posture); 256px overlay drawer on ⌘\; two-zone 12-column grid (8/4 or 7/5); 480px context sidebar. R03 instead describes a 240pt collapsible sidebar. | `html/NavigationShellPrimitives.html` |
| `accepted_09_01b_visual_project_workspace/code.html` | 4 | "01B Return After a Week (Visual Project Workspace)". Uses six-crew sprite classes (`crew-engineer`). | `screens/HumanPaceProjectWorkspace.html` |
| `reference_07_workspace_composition_spec.svg`, `reference_07_workspace_composition_preview/screen.png` | 5 | R03 Voyage workspace composition board | `uploads/05-*` (inferred from order) |

### 10A–10E

All five are Midnight compositions at 1440×900, and none of them draws a focus state.

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `final_10a_project_home_organization_midnight/code.html` | 4 | Project Home: My tasks, Voyages & Skiffs, Rich Documents, Crew Bench, Celestial Seas image | `screens/marlotte-home/MarlotteHomeWorkspace.html` |
| `final_10b_voyage_workspace_midnight/code.html` | 4 | Voyage: plan steps, linked resources, live verification, First mate note, two-column resize divider. Inspector 340. | `screens/marlotte-voyage/MarlotteVoyageWorkspace.html` |
| `final_10c_active_collaboration_conversation_midnight/code.html` | 4 | Sitting conversation; decision action card on ink-muted contrast (3.83 → 5.64). Crew rail 320. | `screens/marlotte-collaboration/MarlotteCollaborationWorkspace.html` |
| `final_10d_rich_document_workspace_midnight/code.html` | 4 | Rich document with an embedded plugin block. Inspector 320. | `screens/marlotte-document/MarlotteDocumentWorkspace.html` |
| `final_10e_review_evidence_workspace_midnight/code.html` | 4 | Review: revisions, before/after (3.83 → 5.64), a `tokens.json` diff, ledger | `screens/marlotte-evidence/MarlotteEvidenceWorkspace.html` |

### 10M1–10M3

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `final_10m1_moment_organizing_before_delegation/code.html` | 4 | Organising before delegation; plan with "+ Add step" | `MarlotteMomentBeforeDelegation.html` |
| `final_10m2_moment_collaborating_with_active_crew/code.html` | 4 | Collaborating with active crew | `MarlotteMomentActiveCrew.html` |
| `final_10m3_moment_returning_after_a_quiet_week/code.html` | 4 | Returning after a quiet week; a "Your turn" block | `MarlotteMomentQuietReturn.html` |

### Fieldnotes and theme-independence validation

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `validation_01_fieldnotes_appearance_theme_foundations/code.html` | 3 | Fieldnotes surfaces, ink and status roles with claimed ratios, Newsreader display, radius 4/8, 1pt `#D6CEC0` borders, flat, dark `codeSurface` | `html/FieldnotesFoundations.html` |
| `validation_01_theme_contract_coupling_audit/code.html` | 3 | Core (non-themeable) vs pack (themeable) split, plus six coupling findings: code surface, disabled opacity, SVG hexes, font roles, character pack dependency, fixed widths | `html/ThemeContractAndAudit.html` |
| `validation_02_theme_comparison_core_editing/code.html` | 3 | Midnight and Fieldnotes side by side for core editing, via `--t-*` CSS variables | `html/ThemeComparisonCore.html` |
| `validation_02_theme_comparison_rich_plugins_spatial/code.html` | 3 | The same for rich, plugin and spatial content. Adds `--t-code-accent` and `--t-code-sub`. | `html/ThemeComparisonRich.html` |
| `validation_05_layout_typography_accessibility_resilience/code.html` | 3 | 360px pane with long labels (two-line wrap, `min-w-0`); radii (Midnight 4/6, Fieldnotes 8); 32/40pt rows; keyboard focus; Reduce Motion 0ms | `html/ThemeLayoutResilience.html` |
| `validation_08_independent_artwork_packs_fallbacks/code.html` | 3 | Five-case pack matrix: Midnight or Fieldnotes with the crew pack; no character pack (no slot reserved); no illustration pack (banner collapses); missing asset (FM monogram) | `html/ThemePackIndependence.html` |
| `final_10d_fn_rich_document_workspace_fieldnotes_theme/code.html` | 4 | 10D in Fieldnotes, with `fn-*` classes holding hardcoded hexes and `rounded-lg` | `screens/marlotte-document-fieldnotes/MarlotteDocumentFieldnotes.html` |

### Inventory

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_01_marlotte_system_consolidation_inventory_gpui_acceptance.md` | 1 | Inventory of the specimens, status (accepted, exploratory, historical), known inconsistencies, GPUI acceptance criteria | `docs/MARLOTTE_CONSOLIDATION.md` |
| `accepted_01_start_here_marlotte_design_system_freeze.md` | Index | Entry document: precedence (it matches the lead's order), package contents. Claims 27 `html/` specs and 10 `components/` sheets; the export has 30 and 0. | `docs/START_HERE.md` |

### Tokens

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_01_marlotte_appearance_tokens_midnight_fieldnotes.json` | 3 (its `invariant` block is reconciled in [token-reconciliation.md](token-reconciliation.md)) | Midnight and Fieldnotes colours, fonts and radii; layout, spacing, type, motion and accessibility minima; crew and illustration packs | `tokens.json` |
| `accepted_01_marlotte_midnight_r03_design_system.md` (YAML front matter) | 1 | Type scale and radii (`DEFAULT` 6) | `DESIGN.md` |

### Acceptance criteria

| Export path | Tier | Specifies | Docs claim |
|---|---|---|---|
| `accepted_01_marlotte_system_consolidation_inventory_gpui_acceptance.md` §6 | 1 | No hardcoded hexes; SF Pro and SF Mono; ≥4.5 and ≥3.0 contrast; resize ≥8pt; sidebar as a preference; pack resilience (FM/NV/BS/CP/LK/SV/QM monograms, illustration collapse); Reduce Motion 0ms; visual regression at 1440×900 for 10A–10E, 10M1–M3 and 10D-FN | `docs/MARLOTTE_CONSOLIDATION.md` |

### Assets referenced but not shipped as files

| Asset | Where it really is |
|---|---|
| Atmosphere image | Inlined as a PNG (not a JPG): 1376×768, 1,055,849 bytes, sha256 prefix `a60ff6a2eceb`. It appears in 17 HTML files: `accepted_06_images_…_study_2`, `accepted_09_01b`, `accepted_09_expressive_complex_…`, `accepted_09_option_03`, all four `exploration_05_*`, `final_10a`, `final_10d`, `final_10d_fn`, `reference_09_01a`, `validation_02_…_rich_…`, `validation_08`. The production asset is specified by ledger entry [`voyage-atmosphere-asset`](design-ledger.md#voyage-atmosphere-asset), and the production art is in `crates/marlotte/design/packs/voyage-midnight/` and `crates/marlotte/design/packs/voyage-fieldnotes/` (ledger entry [`voyage-atmosphere-art`](design-ledger.md#voyage-atmosphere-art)). |
| R03 preview boards inlined in specimens | 1600×1000 PNGs that are byte-identical to `reference_0N_*_preview/screen.png` (01 `df5de58260c6`, 02 `e868db3a8310`, 03 `bbac0378b449`, 06 `e9702125371b`, 07 `d307383c2f39`). They are inlined in action cards, durable references, B2, the composer and the live-stream screen. |
| Crew artwork in specimens | A remote hotlink (`lh3.googleusercontent.com/aida/…`) cropped by CSS sprite classes (`crew-first-mate`, `crew-navigator`, `crew-engineer`, `crew-lookout`, `crew-pose-fox`). It is not in the ZIP and must not be fetched or shipped. |

## Doc-cited paths that do not exist

None of these paths exists in the export. The generated docs describe a folder layout (`html/`, `components/`, `screens/`, `uploads/`, `images/`, `docs/`) that the export does not have.

| Cited path | Actual export path |
|---|---|
| `DESIGN.md` | `accepted_01_marlotte_midnight_r03_design_system.md` |
| `docs/START_HERE.md` | `accepted_01_start_here_marlotte_design_system_freeze.md` |
| `docs/MARLOTTE_CONSOLIDATION.md` | `accepted_01_marlotte_system_consolidation_inventory_gpui_acceptance.md` |
| `tokens.json` | `accepted_01_marlotte_appearance_tokens_midnight_fieldnotes.json` |
| `html/FoundationsComponentSheet.html` | `accepted_02_foundational_ui_primitives_sheet/code.html` |
| `html/SharedInteractionStates.html` | `accepted_02_shared_interaction_states_built_in_plugin_study_c/code.html` |
| `html/NavigationShellPrimitives.html` | `accepted_07_navigation_shell_drawer_two_zone_grid/code.html` |
| `html/CollectionRowsDense.html` | `accepted_03_collection_compact_list_rows/code.html` |
| `html/CollectionItemsExpressive.html` | `accepted_03_collection_expressive_resource_items/code.html` |
| `html/CollectionGalleryPreview.html` | `accepted_03_collection_rich_preview/code.html` |
| `html/ResourceReferencesSpec.html` | `accepted_03_durable_resource_references_study_1/code.html` |
| `html/ActionCardEditorial.html` | `accepted_04_action_card_editorial_document/code.html` |
| `html/ActionCardNativeCompact.html` | `accepted_04_action_card_native_macos_compact/code.html` |
| `html/ActionCardVisualCompare.html` | `accepted_04_action_card_visual_comparison/code.html` |
| `html/ActionCardQuiz.html` | `accepted_04_action_card_collaborative_clarification/code.html` (by content) |
| `html/ExpressiveComposerStates.html` | `accepted_04_rich_composer_11_states/code.html` |
| `html/StreamingResultsSpec.html` | `accepted_04_live_streaming_results_study_3/code.html` |
| `html/RichTextBlockEditingSpec.html` | `accepted_05_rich_text_formatting_slash_mentions_study_b1/code.html` |
| `html/StructuredBlockEditingSpec.html` | `accepted_05_images_code_tables_nested_editing_study_b2/code.html` |
| `html/StructuredContentReaders.html` | `accepted_05_structured_embedded_content_readers_study_4/code.html` |
| `html/ExtensibleHostWrapperSpec.html` | `accepted_03_extensible_host_wrapper_plugin_surfaces_study_a1/code.html` |
| `html/ExtensibleUnavailableStates.html` | `accepted_03_extensible_plugin_provider_states_study_a2/code.html` |
| `html/SpatialDragPrimitives.html` | `accepted_05_spatial_drag_handles_previews_insertion_indicators/code.html` |
| `html/SpatialDropLifecycle.html` | `accepted_05_spatial_drop_targets_modifiers_placement_lifecycle/code.html` |
| `html/SpatialResizeKeyboardSpec.html` | `accepted_05_keyboard_reordering_resize_handle_specs/code.html` |
| `html/DeveloperEvidencePrimitives.html` | `accepted_06_diffs_command_receipts_verification_ledger/code.html` |
| `html/VisualArtifactsSpec.html` | `accepted_06_images_visual_artifacts_study_2/code.html` |
| `html/RevisionHistoryEvidence.html` | `accepted_06_revision_history_offline_evidence_study_5/code.html` |
| `html/FieldnotesFoundations.html` | `validation_01_fieldnotes_appearance_theme_foundations/code.html` |
| `html/ThemeContractAndAudit.html` | `validation_01_theme_contract_coupling_audit/code.html` |
| `html/ThemeComparisonCore.html` | `validation_02_theme_comparison_core_editing/code.html` |
| `html/ThemeComparisonRich.html` | `validation_02_theme_comparison_rich_plugins_spatial/code.html` |
| `html/ThemePackIndependence.html` | `validation_08_independent_artwork_packs_fallbacks/code.html` |
| `html/ThemeLayoutResilience.html` | `validation_05_layout_typography_accessibility_resilience/code.html` |
| `components/alert.html`, `badge.html`, `button.html`, `card.html`, `dropdown-menu.html`, `input-field.html`, `list.html`, `tabs.html`, `typography.html`, `action-card.html` | **Missing**, and not recreated. Each maps to existing studies under [The ten missing component sheets](#the-ten-missing-component-sheets) (ledger entry [`component-sheets-reconciled`](design-ledger.md#component-sheets-reconciled)). |
| `screens/marlotte-home/MarlotteHomeWorkspace.html` | `final_10a_project_home_organization_midnight/code.html` |
| `screens/marlotte-voyage/MarlotteVoyageWorkspace.html` | `final_10b_voyage_workspace_midnight/code.html` |
| `screens/marlotte-collaboration/MarlotteCollaborationWorkspace.html` | `final_10c_active_collaboration_conversation_midnight/code.html` |
| `screens/marlotte-document/MarlotteDocumentWorkspace.html` | `final_10d_rich_document_workspace_midnight/code.html` |
| `screens/marlotte-evidence/MarlotteEvidenceWorkspace.html` | `final_10e_review_evidence_workspace_midnight/code.html` |
| `screens/marlotte-document-fieldnotes/MarlotteDocumentFieldnotes.html` | `final_10d_fn_rich_document_workspace_fieldnotes_theme/code.html` |
| `MarlotteMomentBeforeDelegation.html` | `final_10m1_moment_organizing_before_delegation/code.html` |
| `MarlotteMomentActiveCrew.html` | `final_10m2_moment_collaborating_with_active_crew/code.html` |
| `MarlotteMomentQuietReturn.html` | `final_10m3_moment_returning_after_a_quiet_week/code.html` |
| `screens/ConversationExpressive.html` | `accepted_09_expressive_complex_conversation_workspace/code.html` |
| `screens/HumanPaceProjectWorkspace.html` | `accepted_09_01b_visual_project_workspace/code.html` |
| `screens/RichResourceWorkspace.html` | `accepted_09_rich_resource_evidence_workspace/code.html` |
| `screens/StreamingResultToReceipt.html` | `accepted_09_live_stream_to_durable_receipt_image_inspector/code.html` |
| `screens/HumanPaceLivingDocument.html` | `reference_09_01a_living_document/code.html` |
| `screens/StudyACustomizePopover.html` | `exploration_05_customize_blocks_popover/code.html` |
| `StudyADragReorderColumns.html` | `exploration_05_drag_reorder_cross_column/code.html` |
| `StudyAResizeBlocks.html` | `exploration_05_horizontal_vertical_resizing/code.html` |
| `StudyABlockInspector.html` | `exploration_05_right_click_block_inspector/code.html` |
| `uploads/01-*` … `uploads/05-*` | `reference_{01,02,03,06,07}_*_spec.svg` and `reference_{01,02,03,06,07}_*_preview/screen.png`. The export numbers them 01, 02, 03, 06, 07, not 01–05. |
| `uploads/image-af1f44.png` | `historical_superseded_08_six_character_crew_sheet_superseded_by_7_role_pack/screen.png` (by content) |
| `images/voyage_atmosphere_horizon.jpg` | **Missing as a file.** It exists only as an inlined 1376×768 PNG (sha256 prefix `a60ff6a2eceb`) in 17 HTML files. Superseded by ledger entry [`voyage-atmosphere-asset`](design-ledger.md#voyage-atmosphere-asset); the production art is `crates/marlotte/design/packs/voyage-{midnight,fieldnotes}/voyage-atmosphere-{midnight,fieldnotes}.png` ([`voyage-atmosphere-art`](design-ledger.md#voyage-atmosphere-art)). |

## Composition vs specimen inconsistencies

The canonical specimen wins every row. Compositions are tier 4 and must not redefine components.

| # | Composition | What it draws | Canonical specimen that wins |
|---|---|---|---|
| 1 | 10A, 10B | Every block header has an inline `<span class="font-mono text-caption-md text-ink-secondary select-none">⋮⋮</span>` before the heading. It is always visible, not focusable, not a button, has no reserved gutter, and is coloured ink-secondary. | `accepted_05_spatial_drag_handles_previews_insertion_indicators` (reserved gutter, hidden at rest, focusable button with a 2pt ring), plus R03 Drag & Resize Handles (12pt grip dots in `ink-muted`) |
| 2 | 10B | Column resize divider is `w-1.5` (6pt) `rounded-full bg-divider/60`, with an always-visible `w-0.5 h-10 bg-focus` grip. No resize cursor and no ≥8pt hit target. | R03 Drag & Resize Handles: 1pt line inside a ≥8pt hit target (tier 1) |
| 3 | 10D, 10D-FN | Gutter ⋮⋮ is `absolute left-0 top-1` in a `pl-6` gutter and always visible (`group` but no `opacity-0`). The plugin block has two handles: a gutter ⋮⋮ and a header "⋮⋮ PLUGIN · gpui-contrast-matrix". The header holds no Host Actions, only "Host-owned frame · W: 100%". | `accepted_03_extensible_host_wrapper_plugin_surfaces_study_a1` (one handle; Host Actions slot) and `accepted_05_spatial_drag_handles_…` |
| 4 | 10M1, 10M2, 10M3 | ⋮⋮ is part of the heading text (`<span class="text-title-md …">⋮⋮ Linked Resources</span>`), so it renders at title size and is read as part of the accessible name. 10M1 uses a separate span on its first block and inline text on the others. 10M3's "Your turn" block has no handle. | `accepted_05_spatial_drag_handles_…` |
| 5 | 10A, 10B | Block header has a mono status caption where the wrapper's Host Actions slot belongs. 10B's "Inspect" button is `h-7` (28pt) on `bg-canvas`. | `accepted_03_extensible_host_wrapper_plugin_surfaces_study_a1` |
| 6 | 10B, 10D, 10D-FN, 10C | Inspector is 340 (10B) or 320 (10D, 10D-FN). Crew rail is 320 (10C). | R03 Inspector 360; JSON `inspectorNominalWidth` 360 |
| 7 | 10A–10E, 10M1–M3 | No focus state is drawn anywhere, so the compositions cannot settle the focus colour. | R03 (2pt periwinkle `focus`); see conflict A below |
| 8 | 10D-FN | `fn-*` classes with hardcoded hexes and `rounded-lg`, outside the token set | `validation_01_fieldnotes_appearance_theme_foundations` and the JSON Fieldnotes block |
| 9 | Every composition and specimen | Tailwind `ink-muted` is `#718494`, the legacy value. The inventory says legacy appears only in StudyA and HumanPace. | JSON `ink-muted` `#8FA3B3` |
| 10 | 10E | Its `tokens.json` diff renames the role to `ink-muted-accessible: #8FA3B3`. | JSON keeps `ink-muted` = `#8FA3B3` (registry v1 agrees) |
| 11 | `accepted_09_*`, collections, composer, explorations, reference boards | Engineer and Communications roles; six-character sprite classes; "Fig 2.1 — Official 6-character crew sheet" | Seven-role roster; `validation_08_independent_artwork_packs_fallbacks` for pack behaviour |

### Specimen vs specimen and contract conflicts

Within a tier, the higher tier wins. Where both specimens are tier 2, tier 1 R03 decides.

| # | Conflict | Sources | Resolution |
|---|---|---|---|
| A | Focus ring colour | `ring-focus` (periwinkle `#8FA2F7`): foundations, collections, validation_05. `ring-primary` (sea-glass): Study C ("2px primary ring"), composer, spatial 05, B2, images study, 09 screens. | R03 says periwinkle (`focus`). Tier 1 wins. **Resolved by the owner's ruling 1:** one `focus` role, 2pt wide, 2pt offset. The specimens cut into references are corrected (see Corrections applied to specimens). |
| B | Resize hit target | Foundations: "1pt hairlines · 6pt hit targets" (`w-1.5`). Keyboard/resize spec: 8×40 `bg-primary` pill with `shadow-md`. 10B: 6pt. | R03 and JSON: ≥8pt hit target around a 1pt line |
| C | Drag handle size and form | Spatial 05 text says 24px, markup says 20px. Foundations uses a 12px SVG dot grip. Elsewhere it is a ⋮⋮ text glyph. A1 places ⋮⋮ inline in the header. | R03 12pt grip dots inside the reserved gutter of spatial 05. **Resolved by the owner's ruling 3** (ledger entry [`drag-gutter-24`](design-ledger.md)): the 24pt `host.layout.drag_gutter` is always reserved, with a 20pt handle centred in it. |
| D | Shadows | `shadow-md`…`shadow-2xl` in spatial specs, keyboard/resize, Study C, B1, nav shell | R03: flat, no drop shadows. A drag preview needs an approved elevation token (none exists). **Settled for the drag preview by ledger v16** ([`voyage-slice-rulings-2026-12-10`](design-ledger.md#voyage-slice-rulings-2026-12-10), the owner's ruling D2): a flat lift, with the `elevated` fill and a 1pt `primary` edge, unrotated, and no shadow token. **Refined by ledger v17** ([`drag-preview-flat-lift-spec`](design-ledger.md#drag-preview-flat-lift-spec)): the actual block representation, a semantic 1pt edge at 3:1 or more, a compact Move or Copy indicator, a preview locked to the pointer with no easing or lag, and a shadow only through native usability evidence and an approved amendment. **Settled for popovers and floating menus by ledger v21** ([`popover-divider-edge`](design-ledger.md#popover-divider-edge)): flat, with the `elevated` fill and a 1pt `divider` edge, in both themes, and no shadow. |
| E | Opacity states | Foundations pressed `bg-primary/80`; `divider/60`, `primary/20`, `/40`, `/50` across specimens | R03: hover and pressed use approved tokens, not opacity |
| F | Icon font | Material Symbols in collections | R03: SF Symbols plus custom 12×12 glyphs, no external icon font |
| G | Sidebar | R03 and JSON: 240pt collapsible sidebar, a personal preference. Nav shell: 256px overlay drawer with a 480px context sidebar. | Tier 1 R03, with the width as a user preference. **Settled for narrow widths by ledger v19** ([`voyage-slice-rulings-2026-12-10-round-2`](design-ledger.md#voyage-slice-rulings-2026-12-10-round-2), the owner's ruling D5): the sidebar drags between 200 and 320, and below 1024 it becomes an overlay that keeps its saved width. |
| H | Fonts | Every specimen uses Inter and JetBrains Mono. R03 prose and JSON list SF Pro and SF Mono first. | JSON order: system family first, then fallbacks |

## Corrections applied to specimens

Where a tier-2 specimen disagrees with R03 or an owner ruling, the specimen is corrected and R03 stands.
The ZIP is never changed. Each correction is a `correction` entry in the [design ledger](design-ledger.md) (`design-ledger.json`): a markup patch with a one-line reason, the specimen element it supersedes, the ruling it rests on and its ledger version.
`capture.cjs` applies them to the specimen before it cuts references, refuses a patch that does not match exactly once, and records the ledger version and the corrections each reference was cut with in `reference/rendered/manifest.json`.

| Correction | Ledger version | Specimen | Ruling | Patch | Reason | References re-cut |
|---|---|---|---|---|---|---|
| `focus-spatial-handle` | 1 | `accepted_05_spatial_drag_handles_previews_insertion_indicators` | 1 Focus | `ring-2 ring-primary` → `ring-2 ring-focus ring-offset-2 ring-offset-elevated` on the keyboard-focused handle | The focused handle drew focus with `primary`. Focus is the `focus` role, 2pt wide, standing 2pt off the handle on its elevated row. | `drag-resize.handle-focused.midnight` |
| `focus-collection-row-offset` | 1 | `accepted_03_collection_compact_list_rows` | 1 Focus | `ring-2 ring-focus` → `ring-2 ring-focus ring-offset-2 ring-offset-canvas` on the focused row | The focused row's ring was flush. The focus ring stands 2pt off the row on the canvas. The case's outset grows from 2 to 4 so the crop holds the offset ring. | `voyage-row.focused.midnight`. It cuts a Document row from the compact list, not the Voyage row, so it pairs with nothing native (`none` in `crates/marlotte/design/reference/pairings.json`) until a native compact collection row has its own entry |
| `gutter-spatial-24` | 2 | `accepted_05_spatial_drag_handles_previews_insertion_indicators` | 3 Drag gutter | Resting and hover gutters `w-5` → `w-6`; the focused handle `w-5` → `w-5 mx-0.5` | The gutter is 24pt in every handle state: the resting and hover gutters widen to 24, and the 20pt focused handle keeps 2pt either side. | `drag-resize.hover.midnight`, `drag-resize.handle-focused.midnight` |
| `gutter-keyboard-24` | 2 | `accepted_05_keyboard_reordering_resize_handle_specs` | 3 Drag gutter | The grabbed handle `w-5` → `w-5 mx-0.5` | The grabbed handle is 20pt wide and keeps 2pt either side, so its gutter is the reserved 24pt. | `drag-resize.grabbed.midnight` |

Specimens that draw focus with `primary` but are not cut into any reference are not patched, because nothing reads them: Study C ("2px primary ring"), the composer (`focus-visible:ring-primary`), B2, the images study and the 09 screens.
Read their focus rings as `focus` with a 2pt offset.
The `ring-2 ring-primary` on the keyboard spec's grabbed handle and on the spatial drag previews marks a held item, not focus, and matches the native held ring, so it is not corrected.
