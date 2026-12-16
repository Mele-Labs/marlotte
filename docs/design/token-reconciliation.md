# Token reconciliation: design export v1 against Marlotte contracts

This document reconciles the design export's appearance JSON, `accepted_01_marlotte_appearance_tokens_midnight_fieldnotes.json` (index: [reference-index.md](reference-index.md)), with these sources:

- [runtime-themes](../contracts/runtime-themes.md)
- [component-interchange](../contracts/component-interchange.md)
- the committed registry, [`crates/marlotte/design/registry/v1.json`](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/crates/marlotte/design/registry/v1.json)

The export's `$schema` URL, its `compatibilityNamespace` (`armada-gpui`) and its document shape are not adopted.
Registry names below are Marlotte's.

## Classes

Each JSON property gets exactly one of these classes.

| Class | Meaning | Who may change it |
|---|---|---|
| **Invariant** | Invariant component requirement. The component guarantees it in every pack. | Nobody, through a pack |
| **Host** | Host-supported constraint. The host owns or enforces it, and packs are validated against it. | Marlotte releases |
| **Theme** | Theme-specific value. An appearance pack binds it. | Appearance pack |
| **Preference** | User preference. Persisted per person. | The person |
| **Pack asset** | Optional asset-pack content. Omission is a valid fallback. | Crew or illustration pack |

Family is the runtime-themes family: appearance, crew, illustration, or icons-motion.

## Classification

### `meta`

| JSON property | Value | Class | Registry name | Family | Notes |
|---|---|---|---|---|---|
| `$schema` | `https://marlotte.app/schemas/tokens.v1.json` | not adopted | — | — | Export metadata. The brief bars adopting it. |
| `meta.status` | `frozen-reference` | not adopted | — | — | Records that this is the v1 reference. |
| `meta.compatibilityNamespace` | `armada-gpui` | not adopted | — | — | Do not carry it into pack ids or the registry. |
| `meta.flagshipTheme` | `midnight` | Preference | default of the appearance selection: pack id `midnight` | appearance | The selection order is explicit user choice, then preset, then built-in. Midnight is the built-in. |
| `meta.contrastingTheme` | `fieldnotes` | Preference | pack id `fieldnotes` | appearance | A second built-in appearance pack. It ships in `crates/marlotte/design/packs/fieldnotes`. |
| `meta.packs.character` | `expedition-crew` | Preference | default crew pack id | crew | Selected pack ids persist as appearance preferences. |
| `meta.packs.illustration` | `celestial-seas` | Preference | default illustration pack id | illustration | As above |

### `invariant.referenceViewport`, `invariant.layout`, `invariant.spacing`

| JSON property | Value | Class | Registry name | Family | Notes |
|---|---|---|---|---|---|
| `referenceViewport` | 1440×900 pt | Host | — (visual-regression fixture only) | appearance | Not a runtime token. It is used only by the acceptance screenshots. |
| `layout.sidebarDefaultWidth` | 240 | Preference | `host.layout.sidebar_width` (default) | appearance | **Conflict.** The registry stores it as a host constant; R03, the JSON's own `sidebarPreference`, and acceptance §6 call it a personal preference. Keep 240 only as the default value. Ledger v19 ([`voyage-slice-rulings-2026-12-10-round-2`](design-ledger.md#voyage-slice-rulings-2026-12-10-round-2)) sets the drag limits at 200 to 320 and an overlay below 1024; the registry roles for the limits and breakpoints are for engineering to propose. |
| `layout.sidebarPreference` | `personal-workspace-preference` | Preference | — (describes the row above) | appearance | Folded into `sidebar_width`, which is a preference |
| `layout.documentPadding` | 32 | Host | `host.layout.document_padding` | appearance | Matches |
| `layout.inspectorNominalWidth` | 360 | Host | proposed `host.layout.inspector_width` (absent) | appearance | **Missing from the registry.** Compositions use 320 and 340. |
| `layout.narrowContainerMinWidth` | 360 | Invariant | proposed `host.layout.narrow_min_width` (absent) | appearance | Components must lay out at 360pt (B2, Study 4, validation_05). **Missing from the registry.** |
| `layout.controlHeightCompact` | 28 | Invariant | `host.layout.control_height_compact` | appearance | R03 Button and IconButton |
| `layout.controlHeightStandard` | 32 | Invariant | `host.layout.control_height_standard` | appearance | R03 TextInput, Tabs, NavRow |
| `layout.rowHeightMin` | 32 | Invariant | `host.layout.row_height_min` | appearance | validation_05 also shows a 40pt comfortable row with no token. |
| `layout.resizeHitTargetMin` | 8 | Invariant | proposed `host.layout.resize_hit_min` (absent) | appearance | **Missing from the registry.** The interchange contract says the host owns resize. |
| `layout.continuousResize` | `true` | Invariant | — (behaviour, not a token) | appearance | Host resize behaviour |
| `layout.pluginSurfaceSizing` | `host-constrained` | Host | — (interchange rule) | appearance | Matches the interchange contract: the host owns the gutter, resize, focus and labels. |
| `spacing.0.5` … `spacing.16` | 2, 4, 8, 12, 16, 24, 32, 48, 64 | Host | `host.spacing.*` | appearance | Matches. It is the 4pt grid. |

### `invariant.typographyScale`

| JSON property | Value (size / weight / line height / tracking) | Class | Registry name | Family | Notes |
|---|---|---|---|---|---|
| `display-lg` | 32 / 600 / 38 / −0.5 | Host | `text.display-lg` (family `display`) | appearance | All ten rows share these notes: **Resolved by the owner's ruling 4:** the type scale and line heights are host-owned in v1. Registry v1 fixes them in `text` and a pack rebinds only the family; the loader refuses a pack that tries to set them. Registry v2 may add bounded overrides additively (runtime-themes, Type and motion). **Missing:** letter spacing (the registry has no tracking field). |
| `headline-lg` | 26 / 600 / 32 / −0.3 | Host | `text.headline-lg` | appearance | As above |
| `title-md` | 17 / 600 / 24 / −0.1 | Host | `text.title-md` | appearance | As above |
| `body-md` | 14 / 400 / 20 | Host | `text.body-md` | appearance | As above |
| `body-sm` | 13 / 400 / 20 | Host | `text.body-sm` | appearance | As above |
| `label-md` | 13 / 500 / 18 | Host | `text.label-md` | appearance | As above |
| `caption-md` | 12 / 400 / 16 | Host | `text.caption-md` | appearance | As above |
| `mono-md` | 12 / 400 / 18 | Host | `text.mono-md` | appearance | As above |
| `mono-sm` | 11 / 500 / 16 / +0.6 | Host | `text.mono-sm` | appearance | As above |
| `annotation-sm` | 10 / 400 / 14 | Host | `text.annotation-sm` | appearance | Below WCAG's large-text sizes. It needs ≥4.5:1, so `ink-muted` or stronger. |

### `invariant.motion`

| JSON property | Value | Class | Registry name | Family | Notes |
|---|---|---|---|---|---|
| `motion.hover` | 80ms ease-out, 0 delay | Host | `host.motion_ms.hover` | icons-motion | **Resolved by the owner's ruling 4:** durations are host-owned in v1 (`host.motion_ms`) and a pack cannot set them. Reduce Motion applies on top. Crew and illustration playback runs on the pack's own `frame_ms`, separate from `motion_ms`. **Missing:** easing curves. |
| `motion.popover` | 140ms `cubic-bezier(0.2,0,0,1)` | Host | `host.motion_ms.popover` | icons-motion | As above |
| `motion.inspector` | 180ms, same curve | Host | `host.motion_ms.inspector` | icons-motion | As above |
| `motion.dependency-resolution` | 240ms, same curve | Host | `host.motion_ms.dependency-resolution` | icons-motion | As above |
| `motion.reducedMotion.duration` | 0ms | Invariant | — (component behaviour) | icons-motion | Runtime-themes keeps reduced-motion outcomes in the component, so a pack cannot override them. |
| `motion.reducedMotion.removeSpatialTravel` | `true` | Invariant | — (component behaviour) | icons-motion | As above |

### `invariant.accessibility`

| JSON property | Value | Class | Registry name | Family | Notes |
|---|---|---|---|---|---|
| `minTextContrast` | 4.5 | Host | `host.accessibility.min_text_contrast` | appearance | Pack validation gate. **Missing:** the 3:1 large-text minimum that runtime-themes also names. |
| `minUiContrast` | 3.0 | Host | `host.accessibility.min_ui_contrast` | appearance | Pack validation gate. `divider` fails it in both themes (see Contrast). |
| `focusRingWidth` | 2px | Invariant | `host.accessibility.focus_ring_width` | appearance | R03: 2pt ring |

### `themes.<theme>.colors`

Every colour role below is **Theme**, family appearance, and named the same in registry v1 `appearance`, except `ink-muted-legacy`. Both shipped packs bind them all.

| JSON property | Midnight | Fieldnotes | Registry name | Notes |
|---|---|---|---|---|
| `window` / `on-window` | `#0D141C` / `#E3E9EE` | `#EFEAE0` / `#1F2421` | same | |
| `canvas` / `on-canvas` | `#101923` / `#E3E9EE` | `#F7F3EA` / `#1F2421` | same | `canvas` = `surface` in both themes. The roles stay separate. |
| `surface` / `on-surface` | `#101923` / `#E3E9EE` | `#F7F3EA` / `#1F2421` | same | |
| `sidebar` / `on-sidebar` | `#141F2B` / `#E3E9EE` | `#EDE6D8` / `#1F2421` | same | |
| `elevated` / `on-elevated` | `#1B2936` / `#E3E9EE` | `#FFFFFF` / `#1F2421` | same | |
| `selection` / `on-selection` | `#263A46` / `#E3E9EE` | `#D5E4D9` / `#1F2421` | same | Fieldnotes `selection` was `#DFEAE2`, 1.01:1 on `sidebar`. **Approved per ledger v20** ([`fieldnotes-selection-edge`](design-ledger.md#fieldnotes-selection-edge)): `#D5E4D9`, with a 1pt inset outline in `selection-edge` (a reference to `primary`) and a semibold label. Midnight draws no outline. |
| `divider` | `#293847` | `#D6CEC0` | same | Fails 3:1 against every surface. Usable only as a decorative separator, and as the 1pt edge of popovers and floating menus, which the owner approved at about 1.4 to 1.5:1 against the page in ledger v21 ([`popover-divider-edge`](design-ledger.md#popover-divider-edge)). |
| `primary` / `on-primary` | `#86CBBB` / `#0D141C` | `#2E5A44` / `#FFFFFF` | same | |
| `ink-primary` | `#E3E9EE` | `#1F2421` | same | |
| `ink-secondary` | `#A4B6C4` | `#4C544F` | same | |
| `ink-muted` | `#8FA3B3` | `#5B635E` | same | Every specimen's Tailwind config still binds `ink-muted` to `#718494`. 10E renames it `ink-muted-accessible`; that name is not adopted. |
| `ink-muted-legacy` | `#718494` | — | **none: drop** | Midnight only and superseded. It fails 4.5:1 on elevated, sidebar and selection. Not registered. |
| `disabled-surface` / `disabled-ink` | `#1B2936` / `#8FA3B3` | `#E6DFD1` / `#5B635E` | same | Not in any specimen's Tailwind config. Replaces the `opacity-60` disabled state that the coupling audit fails. |
| `code-surface` / `on-code-surface` | `#0D141C` / `#E3E9EE` | `#1A2023` / `#E6ECEF` | same | Not in any specimen's config. Fieldnotes keeps a dark code surface. |
| `success` / `on-success` | `#86CBBB` / `#0D141C` | `#2E5A44` / `#FFFFFF` | same | `success` = `primary` in both themes |
| `execution` / `on-execution` | `#83B6D9` / `#0D141C` | `#2C5E7A` / `#FFFFFF` | same | |
| `coordination` / `on-coordination` | `#8FA2F7` / `#0D141C` | `#5B4B7D` / `#FFFFFF` | same | Means simulated only (Design Lab proposal decision 20). Midnight's pack binds `#C9A7EC`, provisional, so a simulated mark no longer shares the focus hue; see the Missing row in [authority.md](authority.md). |
| `attention` / `on-attention` | `#E3B47D` / `#0D141C` | `#8A5218` / `#FFFFFF` | same | |
| `failure` / `on-failure` | `#D98282` / `#0D141C` | `#9B3F2D` / `#FFFFFF` | same | |
| `focus` | `#8FA2F7` | `#586FD5` | same | **Resolved by the owner's ruling 1** (ledger entries `focus-ring-offset` and `fieldnotes-focus-colour` in [design-ledger.md](design-ledger.md)). One `focus` role, 2pt wide, 2pt offset. Midnight `focus` = `coordination`; Fieldnotes `focus` moves from `#2E5A44` (its `primary`) to `#586FD5`, which holds 3:1 on every ground including `code-surface`. The ring is still invisible flush on a primary fill, so the offset is required (see Contrast). |

### `themes.<theme>.fonts` and `radii`

| JSON property | Midnight | Fieldnotes | Class | Registry name | Family | Notes |
|---|---|---|---|---|---|---|
| `fonts.display` | SF Pro, Inter, sans-serif | New York, Newsreader, Georgia, serif | Theme | `family.display` | appearance | Specimens render Inter and Newsreader. The SF families are system fonts and are not redistributable. Inter, JetBrains Mono and Newsreader would need bundling under pack font rules. The generic fallback must resolve to a registered built-in or system family. |
| `fonts.body` | SF Pro, Inter, sans-serif | same | Theme | `family.body` | appearance | As above |
| `fonts.mono` | SF Mono, JetBrains Mono, monospace | same | Theme | `family.mono` | appearance | As above |
| `radii.xs` | 2 | 2 | Theme | `radius-xs` | appearance | Bounds of 2–8pt come from the coupling audit. **Missing:** a Host bound on radius in the registry. |
| `radii.sm` | 4 | 4 | Theme | `radius-sm` | appearance | |
| `radii.md` | 6 | 8 | Theme | `radius-md` | appearance | R03 also has `DEFAULT` 6, which is not in the JSON. |
| `radii.full` | 9999 | 9999 | Theme | `radius-full` | appearance | |

### `packs`

| JSON property | Value | Class | Registry name | Family | Notes |
|---|---|---|---|---|---|
| `packs.expedition-crew` (pack) | optional | Pack asset | crew pack, roles in `crew.roles` | crew | **Conflict.** The JSON nests crew and illustration under one `packs` object. The contract has separate pack kinds. |
| `packs.expedition-crew.fallback` | `role-monogram` | Host | crew fallback chain | crew | The contract chain is requested state, then pack neutral, then built-in role asset, then generic host avatar. The monogram (`crew.roles.*.monogram`) serves as the generic host avatar. |
| `packs.expedition-crew.roles` | 7 roles | Host | `crew.roles.{first-mate, navigator, bosun, carpenter, lookout, surveyor, quartermaster}` | crew | Matches, monograms included. Roles are host-owned. The pack only draws them. **Resolved by the owner's ruling 2:** runtime-themes now states roles and presentation states only, and the pack defines each character. The Expedition Crew's identities, bear and badger included, are in [reference-index.md](reference-index.md#crew-packs). |
| `packs.expedition-crew.historicalSupersededAsset` | `uploads/image-af1f44.png` | Pack asset | — (do not ship) | crew | Path does not exist. Its content is the superseded six-character sheet. |
| `packs.celestial-seas` (pack) | optional | Pack asset | `illustration.voyage.atmosphere` | illustration | **Conflict.** The JSON names a file path; the contract says media references name semantic slots, never paths. |
| `packs.celestial-seas.asset` | `images/voyage_atmosphere_horizon.jpg` | Pack asset | — (pack-internal) | illustration | Missing as a file. Only an inlined 1376×768 PNG exists. Superseded by ledger entry `voyage-atmosphere-asset` in [design-ledger.md](design-ledger.md). |
| `packs.celestial-seas.fallback` | `collapse-slot` | Host | `illustration.voyage.atmosphere.fallback = "collapse"` | illustration | Matches: omission is the fallback. |

## Tokens and CSS variables used by specimens that the JSON lacks

| Used in specimens | Values | Where | Proposed reconciliation |
|---|---|---|---|
| `--t-code-bg`, `--t-code-ink` | Midnight `#0D141C` / `#E3E9EE`; Fieldnotes `#1A2023` / `#E6ECEF` | validation_02 ×2 | Already `code-surface` / `on-code-surface` |
| `--t-code-accent` | `#86CBBB` / `#89C9A8` | validation_02 rich | **Add** `code-accent` (Theme). Fieldnotes cannot reuse `primary` on code: 2.09:1. |
| `--t-code-sub` | `#A4B6C4` / `#C8D3D8`; validation_01 uses `#A9B7BE` | validation_01, validation_02 rich | **Add** `ink-code-secondary` (Theme). Fieldnotes has two values; pick one. |
| Code border | `#2D363A` | validation_01 | **Add** `code-divider`, or drop the border (1.33:1, decorative only) |
| `--t-font-display`, `--t-font-body` | Theme families | validation_02 ×2 | Already `family.display` / `family.body` |
| `--t-radius-sm`, `--t-radius-md` | 4/6, 4/8 | validation_02 ×2 | Already `radius-sm` / `radius-md` |
| `fn-border-primary` | `rgba(46,90,68,…)` | 10D-FN | Do not add. Use `primary` or `divider`. |
| `fn-*` hardcoded hexes, `rounded-lg` | various | 10D-FN | Replace with roles (acceptance §6: no hardcoded hexes) |
| Opacity modifiers | `primary/80`, `primary/50`, `primary/40`, `primary/20`, `divider/60`, `execution/40`, `attention/40` | foundations (pressed), Study C, 10B, revisions, spatial | **Add** explicit state roles: `primary-pressed`, `primary-tint`, `execution-tint`, `attention-tint`. R03 forbids arbitrary opacity. |
| Hover and pressed surfaces | `bg-elevated` reused for hover | Study C, collections | Registry has no `hover` or `pressed` roles. **Add** them, or document that hover = `elevated`. Fieldnotes `hover` `#E8E1D2` and `pressed` `#E5DDCD` are approved per ledger v20 ([`fieldnotes-selection-edge`](design-ledger.md#fieldnotes-selection-edge)). |
| Shadows | `shadow-md`, `-lg`, `-xl`, `-2xl` | spatial ×3, Study C, B1, nav shell | R03 is flat. **Remove** the shadows. The drag preview is a flat lift: `elevated` fill, 1pt `primary` edge, no rotation (ledger entries `voyage-slice-rulings-2026-12-10` D2 and `drag-preview-flat-lift-spec` in [design-ledger.md](design-ledger.md)). No `elevation-drag` role unless native usability testing shows flat lift is not enough and an amendment is approved. |
| Inspector 340 and 320; crew rail 320; drawer 256; context sidebar 480; top bar 48 | px | 10B, 10C, 10D, nav shell | Inspector → `host.layout.inspector_width` (360). The rest are **missing**: `drawer_width`, `context_sidebar_width`, `topbar_height`. |
| Drag gutter | 20px (markup) or 24px (text) | spatial 05, 10D | `host.layout.drag_gutter` (Invariant), 24. **Resolved by the owner's ruling 3** (ledger entry `drag-gutter-24` in [design-ledger.md](design-ledger.md)): always reserved, so content never moves with the handle's state. The spatial specimen's 20px markup is corrected to 24. |
| Resize grip | 8×40, 48×8 | keyboard/resize spec, Study C | **Add** to the host as Invariant. R03 says the visible line is 1pt and the hit area is ≥8pt. |
| Hairline width | 1pt | R03, validation_01, row.css | **Add** `hairline` (Host, 1pt) |
| Comfortable row | 40pt | validation_05 | **Add** `host.layout.row_height_comfortable` if density is a preference |
| Transition names | `transition-hover`, `-popover`, `-inspector` (Tailwind) | specimens' config | Already `host.motion_ms.*`. Easing is missing (see motion). |
| Icon font | Material Symbols | collections | Not a token. Replace with SF Symbols or registered glyphs (icons-motion). |
| `fontFamily` | Inter, JetBrains Mono | every specimen | Conflicts with the JSON's system-first order. The registry follows the JSON. |

## Contrast

WCAG 2.x relative luminance, ratio (L1+0.05)/(L2+0.05), computed from the JSON hexes.
Thresholds: text 4.5:1; focus and non-text indicators 3:1 against the adjacent colour.
**Bold** marks a failure.

### `on-X` on `X`

| Pair | Midnight | Fieldnotes |
|---|---|---|
| on-window / window | 15.13 | 13.14 |
| on-canvas / canvas | 14.47 | 14.23 |
| on-surface / surface | 14.47 | 14.23 |
| on-sidebar / sidebar | 13.61 | 12.69 |
| on-elevated / elevated | 12.11 | 15.76 |
| on-selection / selection | 9.66 | 11.95 |
| on-primary / primary | 9.94 | 7.89 |
| on-code-surface / code-surface | 15.13 | 13.81 |
| on-success / success | 9.94 | 7.89 |
| on-execution / execution | 8.52 | 7.03 |
| on-coordination / coordination | 7.65 | 7.64 |
| on-attention / attention | 9.78 | 6.36 |
| on-failure / failure | 6.58 | 6.68 |

Every `on-X` pair passes.

### Ink on surfaces

| Ink | Theme | surface / canvas | elevated | sidebar | window | selection | disabled-surface |
|---|---|---|---|---|---|---|---|
| ink-primary | Midnight | 14.47 | 12.11 | 13.61 | 15.13 | 9.66 | 12.11 |
| ink-secondary | Midnight | 8.49 | 7.10 | 7.99 | 8.88 | 5.67 | 7.10 |
| ink-muted | Midnight | 6.80 | 5.69 | 6.39 | 7.11 | 4.54 | 5.69 |
| disabled-ink | Midnight | 6.80 | 5.69 | 6.39 | 7.11 | 4.54 | 5.69 |
| ink-muted-legacy `#718494` | Midnight | 4.58 | **3.83** | **4.31** | 4.79 | **3.06** | **3.83** |
| ink-primary | Fieldnotes | 14.23 | 15.76 | 12.69 | 13.14 | 12.76 | 11.89 |
| ink-secondary | Fieldnotes | 7.05 | 7.81 | 6.29 | 6.52 | 6.33 | 5.89 |
| ink-muted | Fieldnotes | 5.59 | 6.19 | 4.99 | 5.17 | 5.01 | 4.67 |
| disabled-ink | Fieldnotes | 5.59 | 6.19 | 4.99 | 5.17 | 5.01 | 4.67 |

The registered inks all pass. The tightest margins are Midnight `ink-muted` and `disabled-ink` on `selection` (4.54) and Fieldnotes `ink-muted` on `disabled-surface` (4.67).
**Failure:** `ink-muted-legacy`, which every specimen still binds as `ink-muted`, fails on elevated, sidebar, selection and disabled-surface. As drawn, the specimens fail text contrast wherever muted ink sits on those surfaces.

### Focus and divider against adjacent colours

| Indicator | Theme | surface / canvas | elevated | sidebar | window | selection | code-surface | primary fill |
|---|---|---|---|---|---|---|---|---|
| focus | Midnight | 7.32 | 6.12 | 6.88 | 7.65 | 4.89 | 7.65 | **1.30** |
| focus | Fieldnotes `#586FD5` | 4.08 | 4.52 | 3.64 | 3.77 | 3.66 | 3.65 | **1.75** |
| focus (before ruling 1) | Fieldnotes `#2E5A44` | 7.12 | 7.89 | 6.35 | 6.58 | 6.39 | **2.09** | **1.00** |
| divider | Midnight | **1.48** | **1.24** | **1.39** | **1.54** | **1.01** | **1.54** | — |
| divider | Fieldnotes | **1.41** | **1.56** | **1.26** | **1.30** | **1.26** | 10.55 | — |
| divider/60 over surface (10B resize) | Midnight | **1.25** | — | — | — | — | — | — |

Failures:

| Failure | Consequence |
|---|---|
| `divider` is below 3:1 on every surface in both themes | Fine for decorative separators. It fails wherever the divider is the only cue for a control: the idle resize line in foundations and 10B, and input borders if they use `divider`. Those need a stronger role or a ≥3:1 grip at rest. **Exception, ruled by the owner in ledger v21** ([`popover-divider-edge`](design-ledger.md#popover-divider-edge)): the 1pt edge of a popover or floating menu is `divider`, flat, on an `elevated` fill, at 1.48:1 (Midnight) and 1.41:1 (Fieldnotes) against canvas. `control-border` stays the control edge. |
| Fieldnotes `focus` on `code-surface` was 2.09 | **Resolved by the owner's ruling 1.** Fieldnotes `focus` is now `#586FD5`: 3.65 on `code-surface`, and 3.64 on `sidebar`, its lowest surface. `disabled-surface` is 3.41. The theme tests hold focus to 3:1 on `code-surface` as well as every surface. |
| `focus` against a `primary` fill: Midnight 1.30, Fieldnotes 1.75 | A ring drawn flush on a primary button disappears. **Resolved by the owner's ruling 1:** the ring stands 2pt off the control, so it sits against the surface, where it passes. The voyage row's inset `on-primary` border (9.94 and 7.89) remains a fixture-only conflict. |

### Status colours used as text or glyphs on surfaces

| Role | Midnight surface / elevated / sidebar / window | Fieldnotes surface / elevated / sidebar / window |
|---|---|---|
| primary / success | 9.51 / 7.96 / 8.94 / 9.94 | 7.12 / 7.89 / 6.35 / 6.58 |
| execution | 8.15 / 6.82 / 7.66 / 8.52 | 6.34 / 7.03 / 5.66 / 5.86 |
| coordination | 7.32 / 6.12 / 6.88 / 7.65 | 6.90 / 7.64 / 6.16 / 6.38 |
| attention | 9.36 / 7.83 / 8.80 / 9.78 | 5.75 / 6.36 / 5.12 / 5.31 |
| failure | 6.30 / 5.27 / 5.92 / 6.58 | 6.03 / 6.68 / 5.38 / 5.57 |

All of them pass.

### Claimed ratios in the export, checked

| Claim | Where | Computed |
|---|---|---|
| Legacy muted 3.83 → promoted 5.64 on elevated | 10C, 10E, inventory | 3.83 confirmed. The promoted value gives 5.69. |
| Fieldnotes primary 8.0, execution 6.9, coordination 7.5, attention/failure 6.5 | validation_01 | These match the `on-X` pairs (7.89, 7.03, 7.64, 6.36/6.68). As text on canvas they are 7.12, 6.34, 6.90, 5.75/6.03. All pass either way. |
| Fieldnotes ink-primary 13.8, ink-secondary 6.9, ink-muted 5.4 on canvas | validation_01 | 14.23, 7.05, 5.59 |
| "badge-bg: bg-primary/20 (4.18:1)" → "bg-window (7.8:1)" | revision history study 5 | Fixture text. The pair is unspecified, so it was not reproduced. |

## Voyage row (`crates/marlotte/design/fixtures/voyage-row/row.css`)

The `row.css` values are from the earlier amber palette, not Midnight.
Registry v1 keeps `bg-base`, `bg-hover`, `fg`, `outline-variant` and `row-font-weight` as `voyage-row` component tokens. Both shipped packs bind them by reference, as below.

| row.css token | row.css value | Reconciled name | Midnight | Fieldnotes | Notes |
|---|---|---|---|---|---|
| `--bg-base` | `#11161d` | `bg-base` → `surface` | `#101923` | `#F7F3EA` | |
| `--bg-hover` | `#222b37` | `bg-hover` → `elevated` | `#1B2936` | `#FFFFFF` | No `hover` role exists. In Fieldnotes, hover is lighter than rest. |
| `--fg` | `#e8eef5` | `fg` → `on-surface` | `#E3E9EE` | `#1F2421` | On `bg-hover`, `on-elevated` would be the correct pair. The values are equal in both themes. |
| `--primary` | `#e5a93c` (amber) | `primary` | `#86CBBB` | `#2E5A44` | The value changes: amber becomes sea-glass. |
| `--on-primary` | `#281900` | `on-primary` | `#0D141C` | `#FFFFFF` | |
| `--outline-variant` | `#26303d` | `outline-variant` → `divider` | `#293847` | `#D6CEC0` | The row border is decorative (1.36 old, 1.48 / 1.41 new). |
| `--row-padding` | 12px | `host.spacing.3` | 12 | 12 | |
| `--row-gap` | 12px | `host.spacing.3` | 12 | 12 | |
| `--row-radius` | 10px | none: use `radius-md` | 6 | 8 | **Conflict.** 10 is outside every radius role and outside the audit's 2–8 bound. |
| `--row-hairline` | 1px | proposed `hairline` | 1 | 1 | Missing from the registry |
| `--label-size` / `--label-line` | 14 / 20px | `text.body-md` size and line height | 14/20 | 14/20 | The weight is 600, but `body-md` is 400. The registry carries this as `row-font-weight` 600. |
| `--action-size` / `--action-line` | 13 / 18px | `text.label-md` | 13/18 | 13/18 | Weight 600 vs `label-md` 500. R03 Button 13/18 matches. |
| `--action-height` | 32px | `host.layout.control_height_standard` | 32 | 32 | **Conflict.** R03 Button is 28 (`control_height_compact`). |
| `--action-padding` | 12px | `host.spacing.3` | 12 | 12 | Matches R03 Button. |
| `--action-radius` | 6px | `radius-md` | 6 | 8 | |
| `--focus-width` | 2px | `host.accessibility.focus_ring_width` | 2 | 2 | |
| button focus `border-color: var(--on-primary)` | `#281900` | `on-primary` as an inset focus border | 9.94 | 7.89 | **Conflict.** R03 draws focus with `focus` (periwinkle). On a primary fill that is 1.30 / 1.00, so the row's `on-primary` inset passes where `focus` would fail. |
| `"Voyage Label"` (Mona Sans 600) | font | `family.body` | SF Pro → Inter | same | The bundled Mona Sans and Commissioner are fixture fonts, not Midnight's. |
| `"Voyage Action"` (Commissioner 600) | font | `family.body` | SF Pro → Inter | same | As above |

Row contrast after reconciliation: `fg`/`bg-base` 14.47 / 14.23; `fg`/`bg-hover` 12.11 / 15.76; `on-primary`/`primary` 9.94 / 7.89. All pass.

## Export vs contract contradictions

| # | Export says | Contract or registry says | Where |
|---|---|---|---|
| 1 | Layout, type scale and motion are `invariant` | Runtime-themes: text roles and named motion are appearance, within bounds. Do not freeze Midnight defaults into architecture. | JSON `invariant.*`, registry `text`, `host.motion_ms`. **Resolved by the owner's ruling 4:** the type scale, line heights and `motion_ms` are host-owned in v1, and packs rebind font families and the other permitted appearance roles only. Registry v2 may add bounded overrides additively. Runtime-themes now says so under Type and motion (ledger entry `type-and-motion-host-owned` in [design-ledger.md](design-ledger.md)). |
| 2 | Sidebar 240 sits in the invariant layout | Personal preference (R03, acceptance §6). Registry stores `host.layout.sidebar_width`. | JSON, registry |
| 3 | Media named by file path (`images/…jpg`, `uploads/…png`) | Media references are typed and semantic, never paths | JSON `packs`, interchange |
| 4 | One `packs` object holds crew and illustration | Separate pack kinds, mixed independently | JSON `packs` |
| 5 | Fallback `role-monogram` | Chain: requested state, pack neutral, built-in role asset, generic host avatar | JSON `packs.expedition-crew` |
| 6 | Bosun bear, Surveyor badger | Runtime-themes: Bosun and Surveyor "await artwork assignments" | runtime-themes.md. **Resolved by the owner's ruling 2:** the contract names roles and presentation states only, and the pack defines each character's identity ([reference-index.md](reference-index.md#crew-packs)). |
| 7 | Focus ring: R03 periwinkle, but most tier-2 specimens use primary | Registry has one `focus` role | specimens. **Resolved by the owner's ruling 1:** one `focus` role, 2pt wide, 2pt offset; specimens that drew focus with `primary` are corrected before references are cut (ledger entries `focus-spatial-handle` and `focus-collection-row-offset` in [design-ledger.md](design-ledger.md)). |
| 8 | Fonts: SF Pro and SF Mono in the JSON; Inter and JetBrains Mono rendered | Fonts fall back to a registered built-in or system family. SF fonts cannot be bundled. | JSON, specimens |
| 9 | Shadows and opacity states in specimens | R03: flat, token-only states | specimens |
| 10 | `ink-muted-legacy` kept in the Midnight theme | Not a registry role | JSON |
| 11 | Specimen crew art hotlinked from a remote host | Packs are local, validated and path-confined | specimens |
| 12 | `$schema` and `armada-gpui` namespace | Not adopted | JSON `meta` |
