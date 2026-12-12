# Design authority

Which design source wins, what nobody may change, and where each spec stands. The owner set this order on 2026-12-10; ledger entry `ux-review-capability` adopts it.
The specimens themselves, with their paths and tiers, are in [reference-index.md](reference-index.md). Every amendment is in the [design ledger](design-ledger.md).

## Precedence

Where two sources disagree, the higher level wins. Name the conflict in the work or the review record, and say which level decided it. The owner approved these six levels with Architecture's two clarifications on 12 Dec 2026; ledger entry [`ux-design-authority`](design-ledger.md#ux-design-authority) adopts them, and [ux-design-authority.md](ux-design-authority.md) holds the approved wording.

1. Explicit owner-approved decisions and subsequent accepted amendments.
2. Accepted joint UX–Architecture directions and applicable governing architectural constraints.
3. Accepted component contracts and R03 implementation-facing specifications, as amended.
4. Accepted interaction and composition requirements in the finalized UX supplement, including the Ship Experience and Working Environment directions.
5. Approved appearance, theme, branding, crew and illustration specifications.
6. Reference compositions, exploratory specimens, historical screenshots and prototypes.

Accepted amendments supersede conflicting earlier requirements only within their stated scope. UX authority does not supersede security, authorization, durability, execution, isolation or data-integrity requirements, and engineering convenience does not supersede accepted UX requirements. Where they appear to conflict, name it and take it to joint UX–Architecture reconciliation (clarification 2).

> Amended by [`ux-design-authority`](design-ledger.md#ux-design-authority), ledger version 22: these six levels replace the five steps `ux-review-capability` adopted on 10 Dec 2026. They were: 1 R03 plus approved amendments; 2 tier-2 specimens; 3 composition specimens; 4 native Design Lab evidence; 5 exploratory mockups and unapproved prototypes.

<a id="the-steps-and-the-reference-indexs-tiers"></a>

## The levels and the reference index's tiers

[reference-index.md](reference-index.md#index-by-family) gives every specimen a tier from 1 to 5. Each tier sits at one level:

| Level | What it holds here |
|---|---|
| 1 | Every approved ledger entry, the owner's [principles](principles.md), the [editorial restraint amendment](editorial-restraint-amendment.md), and the [amendments](../amendments/README.md). The architecture A-003 accepts is read at level 2, with the rest of the governing architecture |
| 2 | Accepted joint UX–Architecture directions and the governing architectural constraints: [A-003](../architecture/working-environment.md), and the accepted architecture in [SOURCES.md](../SOURCES.md) where it applies. Which of the latter applies is this integration's reading, for joint review |
| 3 | Tier 1 (R03, the consolidation inventory), and tier 2, the accepted individual specimens (`accepted_02_*` to `accepted_07_*`), as the ledger corrects them |
| 4 | [ship-experience.md](ship-experience.md), [working-environment-ux.md](working-environment-ux.md), the [craftsmanship addendum](craftsmanship/ADDENDUM.md) within its scope, and the accepted requirements in [joint-baseline/](joint-baseline/) |
| 5 | Tier 3: appearance theme and pack specs (`validation_*`, the appearance tokens JSON as [reconciled](token-reconciliation.md)), crew and illustration packs |
| 6 | Tier 4 compositions (`final_10*`, `accepted_09_*`, 10B-FN once accepted), which never redefine a component; tier 5; both concluded [prototypes](reviews/prototypes/README.md) and their captures |

Design Lab renders, `--report` scores and tests rank at no level. They are evidence that an implementation conforms, never a source of a decision ([Acceptance evidence](ux-design-authority.md#acceptance-evidence)).

Tier 2 sits at level 3 as the visual form of the accepted component contracts, so accepted tier-2 specimens still rank above tier-3 theme and pack specs, as the owner confirmed on 10 Dec 2026 ([ledger version 12](design-ledger.md#owner-rulings-2026-12-10)). The approved text does not name tiers; this placement is the integration's reading. Architecture concurred on 12 Dec 2026, subject to UX concurrence. Where a specimen conflicts with an explicit contract, a ledger correction or a later amendment, those govern. Inside level 6, an accepted composition is read before an exploratory one, as before.

## What each source governs

The design lead clarified on 10 Dec 2026 ([ledger version 14](design-ledger.md#design-lead-clarifications-2026-12-10)) what each source is for:

- R03 and explicitly approved, versioned amendments stay canonical over every other source.
- Tier-2 specimens govern component appearance, geometry and interaction states.
- Tier-3 theme and pack specs govern semantic token bindings, asset resolution and the theme-specific variation that is permitted.
- Where the two overlap, the precedence above decides, so tier 2 (level 3) comes before tier 3 (level 5). An explicitly approved ledger amendment that names the exception is the only thing that changes this.

## Where these principles sit

The owner's [design principles](principles.md) are owner direction, recorded in the ledger. They rank at level 1.
A ledger entry supersedes only what it names, so where a principle and an earlier approved decision disagree and the entry does not name that decision, the earlier decision holds on that point and the disagreement goes to the owner. [principles.md](principles.md#disagreements-to-settle) lists each one.

## What never changes

- R03 (`accepted_01_marlotte_midnight_r03_design_system.md`) and the frozen design-system ZIP (`crates/marlotte/design/reference/marlotte-design-system-v1.zip`, hash in the `.sha256` beside it) are historical baselines. Nobody edits them.
- Addenda in `crates/marlotte/design/reference/addenda/` are kept byte for byte, the same way.
- An approved amendment can supersede part of a baseline only by a ledger entry that names it.

## Nothing is promoted silently

None of these becomes an approved decision without the owner's approval, recorded as a ledger entry:

- an exploratory mockup or prototype (level 6);
- a reviewer's suggestion, or a design a reviewer proposes;
- a value whose ledger status is `provisional until native validation`, `open` or `review candidate`;
- a Design Lab render or score, which is acceptance evidence and holds no level.

A role bound provisionally in `registry/v1.json` stays provisional though code draws it.

## When a decision is missing

A decision is missing when no level answers the question, or when two sources at the same level disagree and no entry settles it.

1. Don't invent the answer, and don't build on a guess. A review in this state returns the verdict "Design decision required".
2. Ask the owner, with the options and what each costs. Design's rulings reach the repository through him, as the ledger's "design lead approval, relayed by the owner" entries show.
3. The design system owner (see [ux-review-workflow.md](ux-review-workflow.md#who-owns-what)) records the question as an `open-question` ledger entry, saying what holds until it is decided, and the ruling as an `amendment` that settles it.

A routine question the design system already answers is not escalated. Point to the entry or specimen that answers it.

## Status index

Every spec's status, from the [ledger](design-ledger.md#entries) and [reference-index.md](reference-index.md). The ledger is the record; this is the map.

### Approved

| Spec | Source |
|---|---|
| R03 design system and the consolidation inventory, tier 1, as amended below | [reference-index.md](reference-index.md#foundations), [inventory](reference-index.md#inventory) |
| Tier-2 accepted specimens, as corrected | [reference-index.md](reference-index.md#index-by-family), [corrections](reference-index.md#corrections-applied-to-specimens) |
| Appearance tokens JSON, tier 3, as reconciled | [token-reconciliation.md](token-reconciliation.md) |
| Seven crew roles and the Expedition Crew's characters (owner's ruling 2) | [reference-index.md](reference-index.md#crew-packs) |
| `focus-ring-offset`, `drag-gutter-24`, `type-and-motion-host-owned`, `component-sheets-reconciled`, `readable-muted-ink`, `crew-art-fit`, `pack-manifest-fields`, `fieldnotes-card-header` | [design-ledger.md](design-ledger.md#entries) |
| `voyage-atmosphere-asset`, `voyage-atmosphere-art`, `pack-side-limit-2400` | [design-ledger.md](design-ledger.md#voyage-atmosphere-asset) |
| Corrections `focus-spatial-handle`, `focus-collection-row-offset`, `gutter-spatial-24`, `gutter-keyboard-24`, `renderer-chromium-159` | [reference-index.md](reference-index.md#corrections-applied-to-specimens) |
| The owner's design principles (`ux-review-capability`) | [principles.md](principles.md), this file |
| Tier-3 theme and pack specs rank after tier-2 specimens; crew art may loop while working; Engine Room is the Debug place; implementation review of substantial UI uses the `ux-reviewer` subagent; the quiz's agent may attach pictures to its options, not the person to an answer, as ledger v18 corrects ruling 5 (`owner-rulings-2026-12-10`; `quiz-agent-pictures`) | [design-ledger.md](design-ledger.md#owner-rulings-2026-12-10); correction: [`quiz-agent-pictures`](design-ledger.md#quiz-agent-pictures), ledger version 18 |
| An in-app Reduce Motion override (System, On, Off; default System; not built); the Voyage ship moves only from real plan steps done; the Small or substantial definition confirmed; a new install shows the Expedition Crew once a crew picker exists; every UX review uses a subagent, never a separate Job (`owner-rulings-2026-12-10-round-2`) | [design-ledger.md](design-ledger.md#owner-rulings-2026-12-10-round-2) |
| The design lead's two clarifications: tier-2 specimens govern component appearance, geometry and interaction states, and tier-3 theme and pack specs govern semantic token bindings, asset resolution and permitted theme-specific variation, with the precedence unchanged; small work is classified by impact, the reviewer may reclassify it as substantial, and routine classifications never go to the owner (`design-lead-clarifications-2026-12-10`) | [design-ledger.md](design-ledger.md#design-lead-clarifications-2026-12-10) |
| An in-app text size setting, like the Reduce Motion override, scales Marlotte's text roles, with browser-style zoom shortcuts (Command+ and Command=, Command-, Command 0); not built, and until it is a reviewer still records text scaling as unavailable evidence (`text-size-setting`) | [design-ledger.md](design-ledger.md#text-size-setting) |
| The Voyage slice rulings: the undo toast after a move hides after 5 s and stays while hovered or focused, bottom centre, one at a time, with Undo as the same single edit as ⌘Z; the drag preview is a flat lift (`elevated` fill, 1pt `primary` edge at 3:1 or more against both surfaces, unrotated, Move or Copy badge, dashed placeholder at the origin) with no shadow token, refined by ledger v17 (`drag-preview-flat-lift-spec`): the actual block representation on an elevated surface, a semantic 1pt drag edge at 3:1 or more, no rotation, a compact Move or Copy indicator, the source placeholder kept, a clear insertion target, a preview locked to the pointer with no easing or lag, validation in both themes, and a shadow only if native usability testing shows flat lift is not enough and a design amendment is approved; ← and → move a held block's aim to the next column; Option-drag makes a second live view of the same source, never a second run, and Option with Space picks up a copy (`voyage-slice-rulings-2026-12-10`) | [design-ledger.md](design-ledger.md#voyage-slice-rulings-2026-12-10); refinement: [`drag-preview-flat-lift-spec`](design-ledger.md#drag-preview-flat-lift-spec), ledger version 17 |
| The quiz's agent may attach pictures (images, screenshots, mocks) to its options, to help the person read and answer; this is the agent's side, not the person's answer. Each option is a card with a large picture above its label and cost, in a grid (three columns at 600pt in the take), the recommended option first and marked, and a picture opens full size on click. Person-side images and pasted screenshots were not asked for and are not ruled on; the specimen's optional plain-text field stays (`quiz-agent-pictures`) | [design-ledger.md](design-ledger.md#quiz-agent-pictures) |
| The Voyage slice round 2 rulings: below 1440 the workspace adapts in steps (the sidebar drags 200 to 320, the inspector becomes a sheet below about 1100, the sidebar becomes an overlay below 1024 and keeps its saved width, the columns stack at 768 and 360); choosing a channel whose newest build is older never downgrades, and the popover says "You'll move to Stable when Stable passes Nightly 61"; the Updates page stays as Build history, opened from the popover, with no "2 new" count badge and previews listed apart from channels; regular-build feedback goes to a Marlotte feedback list, "Stored as numbered reports in Marlotte's Fleet, readable from the CLI and API; the footer names the report number", and Marlotte's Fleet is not built (`voyage-slice-rulings-2026-12-10-round-2`) | [design-ledger.md](design-ledger.md#voyage-slice-rulings-2026-12-10-round-2) |
| A selected row or item in every Fieldnotes list and menu, the sidebar and the select menus included, has the `selection` fill `#D5E4D9` (1.06:1 on `sidebar`), a 1pt inset outline in the `selection-edge` role (a reference to `primary` `#2E5A44`, 6.35:1 on `sidebar`), a semibold label in `ink` `#1F2421`, and count or meta text that stays `ink`; `hover` `#E8E1D2` and `pressed` `#E5DDCD` are approved as proposed; "Light fill, bold text only" (the fill is under 3:1) and "Solid green fill, white text" (louder than Midnight, competes with the primary buttons) were rejected; Midnight is unchanged, with no outline; not built: no component draws the outline (`fieldnotes-selection-edge`) | [design-ledger.md](design-ledger.md#fieldnotes-selection-edge) |
| Every popover and floating menu, in both themes, is flat (no shadow, per R03) with the `elevated` fill (Midnight `#1B2936`, Fieldnotes `#FFFFFF`) and a 1pt edge in the `divider` role (Midnight `#293847`, Fieldnotes `#D6CEC0`); `control-border` stays the 3:1 edge for controls such as inputs and selects and is not a popover's edge; a select menu's panel takes `divider` and the select control keeps `control-border`; the owner overrode the engineering pick of `control-border`, and accepted that the edge reads about 1.4 to 1.5:1 against the page, so separation comes from the `elevated` fill and the edge together, not from a 3:1 boundary; not built: no shared popover or menu draws it yet (`popover-divider-edge`) | [design-ledger.md](design-ledger.md#popover-divider-edge) |
| The Engine Room and execution experience direction: Above Deck and Below Deck as two perspectives of one state; the Waterline (at most 320 ms, about 10pt with a crossfade, chrome anchored, reversible, interruptible, Reduce Motion honoured); contextual Inspect execution; one operation identity; truthful feedback; Quiet, Balanced (default) and Detailed density; the presentation lifecycle; revision-pinned provenance; recovery without replayed animation; simulated Lab sequences labelled as such. The precedence is unchanged, and the slice order stands (owner, 10 Dec 2026) | [engine-room-direction.md](engine-room-direction.md); response: [engine-room-assessment.md](engine-room-assessment.md) |
| The integrated Design Lab: the standalone Lab window is not accepted as the review experience and is kept only as an engineering utility. The Lab lives inside Marlotte, in the Engine Room, built from production components. One shared sidebar changes its content by context (Above Deck, Engine Room, Design Lab), and each context keeps its own state. Five areas: Foundations, Component catalogue, Application experiences, Motion Lab, Specifications and reviews. Comparisons are only between equivalent reference and native specimens, and any limitation is named. A dominant, fit-to-content canvas. Local review overrides, kept apart from app settings. A Motion Lab with scenario playback, scrubbing and speed, labelled as simulated, and fixtures that can't reach real work. Two UX reviews: the visual proposal before building, the running app after. Done when the 17 acceptance criteria are shown in the running app (owner, 10 Dec 2026) | [integrated-design-lab-direction.md](integrated-design-lab-direction.md); response: [integrated-design-lab-assessment.md](integrated-design-lab-assessment.md); visual proposal approved by the owner on 10 Dec 2026 at 8f830e4: [proposals/integrated-design-lab/](proposals/integrated-design-lab/README.md), Stage 1 review [r2](reviews/2026-12-10-integrated-design-lab-proposal-r2.md) |
| Editorial restraint, product terminology and interface composition (permanent amendment): Marlotte is its own product and should feel designed, not narrated. Engine is the infrastructure name; Engine and Engine Room are distinct; Job and Fleet are Armada Classic concepts and never Marlotte product concepts in user-facing copy (compatibility types, raw diagnostics and historical records keep theirs). A canonical product glossary; ordinary words for ordinary things, no invented nautical synonyms; a precise, economical system voice with copy budgets, while agent-authored content keeps its freedom; information before explanation, progressive disclosure, visual restraint; material risks stated plainly in confirmations. An editorial pass before every UX review, and reviewers judge terminology, editorial quality and composition as actionable defects. Applied first to the update and preview experience (Preview build, not Job preview). Routine wording is never escalated (owner, 10 Dec 2026) | [editorial-restraint-amendment.md](editorial-restraint-amendment.md); glossary: [product-terminology.md](product-terminology.md) |
| Motion Lab v1.4, the consolidated motion and interaction reference, as approved behaviour for the native Motion Lab in the integrated Design Lab: content-driven motion with stationary tool glyphs; compact inline operational activity; text-height source references with expandable evidence; Balanced crew visibility by default; expressive, extensible agent presentations; truthful operational feedback and localized recovery; Engine terminology and editorial restraint; no decorative coloured left-edge borders on alerts, cards, messages or decisions, while the approved selection, insertion and resize indicators stay. The HTML is a behavioural reference, not an application design or pixel target; tier-2 specimens and the amendments above govern appearance; its tokens are provisional (below). Built with production components, shared motion infrastructure and isolated deterministic fixtures; the Design Lab-first order stands. Approved decisions are not reopened (owner, 10 Dec 2026) | [motion-lab-v1.4/](motion-lab-v1.4/README.md), [IMPLEMENTATION.md](motion-lab-v1.4/IMPLEMENTATION.md); package: `crates/marlotte/design/reference/motion/marlotte-motion-v1.4.zip` (SHA-256 `b9394b92…57e9`) |
| The six-level design precedence, with Architecture's two clarifications (`ux-design-authority`, ledger version 22) | [ux-design-authority.md](ux-design-authority.md), [Precedence](#precedence) |
| The Ship experience: SHX-01 to SHX-05 and dispositions SHX-D01 to SHX-D07, the product model and glossary, the Working Environment UX requirements, correction dispositions UC01 to UC22, acceptance scenarios SHX-A01 to SHX-A08 (`ship-experience-v1`). Candidate layouts, widths and settings compositions stay candidates | [ship-experience.md](ship-experience.md), [product-model.md](product-model.md), [working-environment-ux.md](working-environment-ux.md), [supersession.md](supersession.md), [acceptance-closeout.md](acceptance-closeout.md) |
| Design Craftsmanship Addendum v1.0, DC01 to DC09, and its checks DC-A01 to DC-A11 (`craftsmanship-v1`). Specimen dimensions are candidates; the icon family is unresolved; not built | [craftsmanship/ADDENDUM.md](craftsmanship/ADDENDUM.md), [craftsmanship/ACCEPTANCE.md](craftsmanship/ACCEPTANCE.md) |
| Crew portraits at contain fit, whole silhouette, no forced circular clip (`crew-portrait-contain`); not bound | [design-ledger.md](design-ledger.md#crew-portrait-contain) |
| Ship as the product-level place in the interface (amendment [A-004](../amendments/A-004-ship-terminology.md)) | [product-terminology.md](product-terminology.md) |

### Provisional

| Spec | Status | Source |
|---|---|---|
| `fieldnotes-focus-colour` | provisional until native validation | [design-ledger.md](design-ledger.md#focus-validation-version-1) |
| `midnight-state-surfaces`, `error-chip-status-surfaces`, `motion-curves-and-durations` | provisional until native validation | [design-ledger.md](design-ledger.md#design-review-amendments-version-5) |
| `block-height-presets` | provisional until native validation; not bound yet | [design-ledger.md](design-ledger.md#block-height-presets) |
| Motion Lab v1.4 tokens (nine durations 0 to 320 ms, four curves, waterline 10pt and arrival 7pt offsets), to be reconciled with `motion-curves-and-durations` | provisional until native validation | [motion-tokens.json](motion-lab-v1.4/motion-tokens.json) |
| `addendum-01`, its 10B-FN composition | review candidate | [reference-index.md](reference-index.md#addendum-01) |
| The Design Lab comparator's tolerance: a capture whose score (pixels outside text that match) is at least 99.0% reads "Within tolerance", below it "Outside tolerance"; differing regions are listed either way. `TOLERANCE` in `design_lab/compare.rs` | provisional (coordinator, 10 Dec 2026) | [Design Lab proposal](proposals/integrated-design-lab/README.md) decision 17 |

### Superseded

| Superseded | By |
|---|---|
| The six-character crew sheet, and the Engineer and Communications roles | The seven-role roster, [reference-index.md](reference-index.md#crew-packs) |
| START_HERE's ten `components/*.html` sheets | `component-sheets-reconciled` |
| R03's focus ring with no offset; the export's Fieldnotes focus `#2E5A44` | `focus-ring-offset`; `fieldnotes-focus-colour` (provisional) |
| Spatial 05's 20px gutter | `drag-gutter-24` |
| The accepted_05 drag preview's `shadow-2xl`, `rotate-1` and `shadow-lg` | `voyage-slice-rulings-2026-12-10` (flat lift, no shadow token), refined by `drag-preview-flat-lift-spec` |
| The export's type scale and motion as appearance values | `type-and-motion-host-owned` |
| The export's four durations on one curve | `motion-curves-and-durations` (provisional) |
| `ink-muted` `#718494` as text | `readable-muted-ink` |
| `images/voyage_atmosphere_horizon.jpg`, its 1920×1080 caption, and the inlined 1376×768 PNG | `voyage-atmosphere-asset`, `voyage-atmosphere-art` |
| The 2048 px pack image limit | `pack-side-limit-2400` |
| References cut with Chromium 151 | `renderer-chromium-159` |
| The tier table as the only precedence | This file (`ux-review-capability`) |
| The five-step precedence of `ux-review-capability` | The six levels of `ux-design-authority` |
| The decorative uppercase Voyage header eyebrow (`02_foundational` §1) and the Inspector eyebrow | `craftsmanship-v1` (DC01); the code still draws both |
| A crew pack's `fit: cover` for crew portraits | `crew-portrait-contain` (DC04); other illustration slots keep it |
| Project as the product-level place in the design specs | Ship (amendment [A-004](../amendments/A-004-ship-terminology.md)) |
| PR 17's `craftsmanship-addendum.md`, never merged | [craftsmanship/ADDENDUM.md](craftsmanship/ADDENDUM.md) ([governance record](canonical-ux-integration.md#pr-17-and-the-pre-pr-checks)) |
| "Marlotte ships no Expedition Crew art" | `expedition-crew-portraits` |
| "The default crew stays none" (in `expedition-crew-portraits`), once a crew picker exists | `owner-rulings-2026-12-10-round-2` (ruling 4) |
| Ruling 5 of `owner-rulings-2026-12-10` as recorded: quiz answers take text plus images and screenshots from the person | `quiz-agent-pictures` (the agent attaches pictures to its options) |

### Missing

| Decision owed | Source |
|---|---|
| Status inks on `code-surface` (open question) | [`code-output-inks`](design-ledger.md#code-output-inks) |
| `primary-tint` and `control-border` for the shared updater controls (the edge of popovers and floating menus is settled as `divider`, ledger version 21, and is not part of this row) | [`control-roles-provisional`](design-ledger.md#control-roles-provisional), ledger version 9 |
| Midnight `coordination`, proposed by engineering as `#C9A7EC` (was `#8FA2F7`, the same as `focus`), provisional: `coordination` now means simulated only, and a simulated mark and a focus ring shared one hue. It reads 7.21:1 on `elevated` and sits 41 degrees from `focus`, held by `a_simulated_mark_never_shares_the_focus_hue`. Fieldnotes is unchanged (`#5B4B7D` against focus `#586FD5`) | [Design Lab proposal](proposals/integrated-design-lab/README.md) decision 20; [Stage 1 review r2](reviews/2026-12-10-integrated-design-lab-proposal-r2.md) finding 20 |
| The drag preview's role names, proposed by engineering as `drag-preview-fill` (a reference to `elevated`) and `drag-edge` (a reference to `primary`) in the registry and both built-in packs, held to 3:1 by `the_drag_edge_holds_against_the_preview_and_the_canvas` | [`drag-preview-flat-lift-spec`](design-ledger.md#drag-preview-flat-lift-spec), ledger version 17 |
| General alert anatomy and dismiss behaviour: the alert reference is Partial | [reference-index.md](reference-index.md#the-ten-missing-component-sheets) |
| The WE-K01 to WE-K06 shared knowledge refinements, which the integration package cites under WE-05 to WE-07 and P03.3 but does not contain. Architecture owns their reconciliation | [source-register.md](source-register.md#unavailable-originals) |
| The icon family for DC02's aligned slots | [`craftsmanship-v1`](design-ledger.md#craftsmanship-v1) |
| UX concurrence on reading tier-2 specimens at level 3; Architecture concurred on 12 Dec 2026 | [`ux-design-authority`](design-ledger.md#ux-design-authority) |
| Dependency resolution's 240 ms, on no step of the motion scale | [`motion-curves-and-durations`](design-ledger.md#motion-curves-and-durations) |
| Honouring macOS text scaling: the in-app text size setting is ruled (`text-size-setting`), but whether Marlotte also reads the macOS text size is open | [runtime themes](../contracts/runtime-themes.md#type-and-motion) |
| The Expedition Crew's per-role colour, attribution and redistribution, small-size edges, framing, and thinking and working poses | [`expedition-crew-portraits`](design-ledger.md#expedition-crew-portraits), ledger version 11 |
| The quiz option grid at narrow widths, and with two or four options | [`quiz-agent-pictures`](design-ledger.md#quiz-agent-pictures), ledger version 18 |
| A quiz option picture's accessible name or alt text | [`quiz-agent-pictures`](design-ledger.md#quiz-agent-pictures), ledger version 18 |
| What a quiz option without a picture looks like when other options in the question have one | [`quiz-agent-pictures`](design-ledger.md#quiz-agent-pictures), ledger version 18 |
| The 10A layout below 1024, which the sidebar overlay and the stacked columns wait on (design's, already queued) | [`voyage-slice-rulings-2026-12-10-round-2`](design-ledger.md#voyage-slice-rulings-2026-12-10-round-2), ledger version 19 |
| How a Fieldnotes selected row draws its 1pt `selection-edge` outline and the keyboard focus ring together, when a row is selected and focused | [`fieldnotes-selection-edge`](design-ledger.md#fieldnotes-selection-edge), ledger version 20 |
| Whether the Fieldnotes selection outline stays 1pt at other row densities, such as compact and expressive rows | [`fieldnotes-selection-edge`](design-ledger.md#fieldnotes-selection-edge), ledger version 20 |
| The workspace's limits and breakpoints, proposed by engineering as `host.layout` roles in the registry: `sidebar_min_width` 200, `sidebar_max_width` 320, `sidebar_overlay_below` 1024, `content_min_width` 500 (with the 360 `inspector_width`, the inspector becomes a sheet below 1100 at the default 240 sidebar; below 1024 the overlay sidebar takes no width, so only content and inspector count, 860), and `columns_stack_below` 904, provisional, measured on the width left for the columns after the sidebar and inspector, held by `the_inspector_becomes_a_sheet_when_sidebar_content_and_inspector_dont_fit`, `the_overlay_sidebar_takes_no_width_from_the_inspector` and `the_saved_sidebar_width_is_clamped_and_kept` | [`voyage-slice-rulings-2026-12-10-round-2`](design-ledger.md#voyage-slice-rulings-2026-12-10-round-2), ledger version 19 |
