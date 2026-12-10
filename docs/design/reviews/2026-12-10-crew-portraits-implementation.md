# UX review: crew-portraits, implementation

| | |
|---|---|
| Date | 2026-12-10 |
| Stage | `implementation` |
| Owning Job | Armada session `3cffcbec` |
| Build | Branch `armada/session-3cffcbec`, commits `952b1f9` (code) and `fe2e14a` (ledger v11 and docs) |
| Reviewer | `ux-reviewer` subagent of session `3cffcbec` |
| Input | The dispatch prompt from session `3cffcbec` (review input per `ux-review-workflow.md`) |

## Summary

The Expedition Crew portraits drop into the existing crew avatar without a new component, and the frame follows the validation 08 specimen: a contained square on `window` with a divider hairline, in both themes. At 48 and 64 pt they read well and feel like Marlotte. At 24 and 32 pt the host's unfiltered downscale breaks outlines and whiskers into speckle, and the theme proof, the only crew picker a person can press, can't reach the new pack.

## Verdict

Approved with nonblocking refinements

## Findings

### UXR-20261210-crew-portraits-1: Portraits alias at 24 and 32 pt because the host minifies 512 px art with no filtering

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Crew avatar (`crew-avatar`, `crew-portraits`), `crates/marlotte/src/theme_proof.rs` `avatar_at` |
| Issue | Each 512×512 portrait is drawn straight into a 24 or 32 pt frame (48 to 64 device px at 2x, so 8 to 10.7 times smaller; 16 to 21 times at 1x). gpui samples the texture with no mipmaps, so most source pixels are skipped. Outlines stair-step, the quartermaster's and carpenter's whiskers turn into loose dots around the face, and the bosun's goggles break up. The art's binary alpha makes the edge worse, but the main cause is the sampling, not the art. With straight colour and black under alpha 0 (the measurement test confirms both), any bilinear tap across an edge also darkens it. |
| Evidence | `shots/zoom/row24-fieldnotes-3x.png`, `row24a-midnight-4x.png` (speckle around the quartermaster and carpenter); `window-*` and `card-*` 24 pt rows; `theme::tests::expedition_portrait_edges_and_alignment` (binary alpha, rgb 0,0,0 under alpha 0 at every edge) |
| Authority | `principles.md`, Native craftsmanship ("a carefully crafted native macOS application"), step 1; `docs/contracts/runtime-themes.md`, Runtime and accessibility budgets: "Cache decoded images by content digest, output scale and size", which asks for size-specific renditions the host doesn't make yet |
| User impact | 24 and 32 pt are the sizes for rows, mentions and sidebars, where a person sees the crew most. Speckled faces read as broken art, which undercuts the "intentional moment of personality" the crew is meant to be. |
| Correction | Engineering, no design input needed: have the host resample each still to the frame's device-pixel size with an area-averaging (or Lanczos) filter in premultiplied colour, and cache the result by digest, output scale and size as the contract says. Area-averaging binary alpha produces anti-aliased coverage on its own. Design's small-size renditions (ledger `expedition-crew-portraits`, design question 4) are still welcome but optional. |
| Acceptance criteria | 2x and 1x `--shot` renders of `crew-portraits` `window`, `sidebar` and `card` in both themes show continuous outlines at 24 and 32 pt, with no isolated dark pixels outside a character's silhouette. A test shows the image drawn into a 24 pt frame is no larger than the frame's device-pixel size. |
| Design system gap | No |

### UXR-20261210-crew-portraits-2: The theme proof's crew control can't reach the Expedition Crew

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Theme proof toolbar, Crew control (`crates/marlotte/src/theme_proof.rs`, lines 327 to 334) |
| Issue | The proof's crew control still cycles none, test pattern A, test pattern B, none. Only the Design Lab's cycle includes `expedition-crew`. The theme proof is the one surface where a person picks a crew, and it can't pick the shipped pack. Its crew row also appends " · test pattern" whenever any crew pack draws art (line 357), so once the pack is reachable, real portraits would be mislabelled as a test pattern. |
| Evidence | `theme_proof.rs:329-333` and `:356-358`; `design_lab/mod.rs` crew cycle; no other writer of `selection.explicit.crew` outside tests and the Lab |
| Authority | Ledger `expedition-crew-portraits` ("It installs with the app and is the person's pick"), step 1; `runtime-themes.md` ("Mix appearance, crew and illustration packs independently"), step 1 |
| User impact | The workflow under review ("the person can now choose the Expedition Crew") isn't reachable anywhere a person works. Only the Lab and tests exercise it. |
| Correction | Add `expedition-crew` to the theme proof's crew cycle, in the same order as the Lab (none, Expedition Crew, A, B). Append " · test pattern" only for the test-pattern packs. |
| Acceptance criteria | A theme proof test presses the Crew control and reaches "Crew: Expedition Crew", with each row drawing its role's portrait. The crew row's caption says "test pattern" only for `test-pattern-crew-a` and `-b`. |
| Design system gap | No |

### UXR-20261210-crew-portraits-3: Head heights vary across the row

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `crew-portraits` `window`, `alignment` |
| Issue | The opaque tops run from y 61 (lookout) to 133 (carpenter), and the alpha centroids from 290 to 330 of 512. At 64 pt the carpenter, navigator and surveyor sit visibly lower than the first mate and lookout; the centroid spread is about 5 pt at 64 pt and 2 pt at 24 pt. Most of the top variation is ears and caps, not eyes, and every bust ends at y 496, so the row shares a baseline. It reads as varied silhouettes on one shoulder line, not as misalignment. |
| Evidence | `shots/zoom/row64-midnight.png`, `alignment-*`; the alignment table from `expedition_portrait_edges_and_alignment` |
| Authority | `crew-art-fit` (host owns frame geometry; art keeps its aspect), step 1. Framing is design's: ledger `expedition-crew-portraits`, design question 5 |
| User impact | Small. In a dense row of 24 pt avatars the difference is a point or two. |
| Correction | None in the host: per-role offsets would be engineering setting art direction. Leave it to design's answer to question 5. If design reframes, keep the shared bottom at y 496 and match eye lines rather than tops. |
| Acceptance criteria | Design rules on question 5, or the owner accepts the v1 framing. |
| Design system gap | No |

### UXR-20261210-crew-portraits-4: The Lab's portrait grid clips at narrow widths

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Design Lab `crew-portraits` (`crates/marlotte/src/design_lab/portraits.rs`, `grid`) |
| Issue | The grid has a fixed width (a 64 pt label column plus seven 96 pt columns). At 360 pt only Bosun, Carpenter and First mate show; the other four are cut off with no scroll and no sign they're there. 768 fits. |
| Evidence | `uxr-portraits/window-midnight-360.png` (this review's render) |
| Authority | `ux-review.md` H (supported widths, down to the registry's `narrow_min_width`) |
| User impact | The Lab is the review harness, so a reviewer at 360 pt can miss four roles. No person-facing surface is affected. |
| Correction | Let the grid wrap or scroll horizontally, or note in the Lab that the entry is reviewed at 768 and wider. |
| Acceptance criteria | A 360 pt `--shot` shows all seven roles, or an indicator that more are off to the side. |
| Design system gap | No |

## Shared component assessment

- Reused: `crew-avatar` (`theme_proof.rs` `avatar`, now `avatar_at` with a side parameter), the crew chain (`theme.crew`), the Lab's `drawn` harness and toolbar controls, registry text and colour roles.
- Missing shared components: none. The sizes 24, 32, 48 and 64 pt now live only in `portraits::SIDES`. When a product surface draws the avatar, those sizes belong in the registry, not in the Lab.
- Bespoke where a shared one exists: none. The alignment overlay is review tooling, not UI.

## Design decisions

- Existing approved requirements applied:
  - Frame on `window` with a divider hairline on every surface. This answers the input's third question: validation 08 (tier 3, step 1) draws the avatar as `rounded border border-divider bg-window` on an elevated card in Midnight, and `fn-window` (with a divider border) on a white card in Fieldnotes. The sidebar and card renders match it, so no finding.
  - `crew-art-fit`: contained, aspect kept, host clips. The portraits are square, so contain fills the frame.
  - `pack-manifest-fields`: `characters` carries the species; the accessible name stays the role name (`labelled(…, Role::Image, look.name)`).
  - Thinking and working fall to the neutral pose, as the crew chain in `runtime-themes.md` sets out. The theme proof keeps the state in words ("Working: …"), as the contract asks.
  - Default crew none, character-art off draws monograms: rendered and correct.
- Proposed refinements (not approved until the owner says so): host-side resampling per finding 1 is an engineering fix under an existing contract line, not a new design decision.
- New decisions needing the owner's approval:
  - `runtime-themes.md` calls Midnight and the Expedition Crew "the flagship built-in composition", while ledger `expedition-crew-portraits` keeps the default crew at none. The ledger entry doesn't name that line. "Flagship" doesn't have to mean "default", so this doesn't block, but the owner should confirm whether the Expedition Crew becomes the default once a real crew picker exists.
  - The open design questions already in the ledger (per-role colour, attribution and redistribution, small-size renditions, framing, thinking and working poses) stay open. None blocks this pack as an opt-in pick.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Midnight and Fieldnotes renders of `window`, `sidebar`, `card`, `alignment` (input's shots), plus my own `fallbacks` in Fieldnotes and `card` in Fieldnotes at 768 | |
| Widths | Partly | 1024 (input), 768 and 360 (mine) | 1440 not rendered; the grid is fixed-width, so 1440 only adds empty space |
| Interaction states | Partly | `fallbacks` for expedition, gap and none (Midnight, input) and expedition (Fieldnotes, mine); `--character-art off` (mine, all monograms); `crew-avatar` `working` with `--crew expedition` in Fieldnotes (mine) | The avatar has no hover, focus or pressed states; none apply |
| Contrast | Partly | Art is non-text identity; the monogram fallback and frame roles are unchanged and held by `both_appearances_meet_the_contrast_minimums` (passed in the full `cargo test -p marlotte --lib`, 113 of 113) | Contrast of art over `window` isn't measured. The art carries its own dark outline, which holds the cream lookout on Fieldnotes `window` by eye |
| Keyboard and focus | Not applicable | The avatar takes no focus | The theme proof's crew control is unchanged and wasn't re-tested here |
| Names and roles | Yes | `avatar_at` labels the frame `Role::Image` with the registry role name; `characters` is read by no component | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | Yes | `--reduce-motion` render of `window` in Midnight (mine): same art, nothing animates either way | |

Tests: `cargo test -p marlotte --lib` passed 113 of 113, including the new `each_role_draws_its_own_portrait_in_every_state`, `a_missing_portrait_falls_through_for_its_role_alone`, `switching_crew_leaves_appearance_and_illustration_alone`, `each_portrait_is_contained_whole_at_every_avatar_size` and `the_crew_portraits_are_contained_at_every_avatar_size`.

My renders are in `~/Library/Application Support/Armada/attachments/sessions/3cffcbec-7b11-4fb9-ace9-4ea34d81a0c6/uxr-portraits/`, all made with `--shot`.

Process note: following the input's "`--help` lists flags", I ran `cargo run -p marlotte --example design-lab -- --help`. The Lab doesn't handle `--help`. With no `--shot` or `--report` flag it is not scripted, so it may have opened and activated a visible Lab window. I stopped the run after its timeout and no Lab process remained. Nothing from it is used as evidence. Either the Lab should print its flags and exit on `--help`, or the review input should stop pointing reviewers at it.

## Engineering handoff

1. Finding 2: add `expedition-crew` to the theme proof's crew cycle, limit " · test pattern" to the test-pattern packs, and add the test.
2. Finding 1: resample crew stills (and illustration art, which has the same path) to the frame's device-pixel size with an area or Lanczos filter in premultiplied colour, cached by digest, output scale and size. Re-render the 24 and 32 pt rows at 2x and 1x in both themes.
3. Finding 4: let the Lab grid wrap or scroll.
4. Finding 3, and the flagship-versus-default question under Design decisions: take them to the owner and design with the open ledger questions. No code change until they rule.
5. Separately from this review: the Design Lab's `--help` opens an unscripted window (see Process note). Report it or dispatch it; it is outside this change.

## Independence

Mechanism: the `ux-reviewer` subagent of the implementing Job (`ux-review-workflow.md`, Dispatch, implementation review of small work). Independence is partial: a separate context, the same Job and model family. I saw the review input, the repository and the branch diff. I didn't see the implementer's conversation or the reasoning behind its choices beyond code comments and the ledger text it wrote. The design system owner and the owning Job are the same session, so the ledger entries this change rests on were written by the implementer. I checked them against the validation 08 specimen and `runtime-themes.md`, not just against its summary.

## Resolution


Filled in by the owning Job, session 3cffcbec.

| Finding | Status | Commit | What changed |
|---|---|---|---|
| UXR-20261210-crew-portraits-1 | resolved | f7c6214 | The avatar draws each still from a copy area-averaged in premultiplied colour to the frame's device pixels (box side times the window's scale), cached by the decoded image, output width and height, and dropped past 256 renditions. The art is unchanged. `design_lab::tests::the_crew_portraits_draw_at_their_frames_pixel_size` checks every role at 24, 32, 48 and 64 pt draws from a rendition no larger than its frame's device pixels; the containment test still holds. Illustration art takes the same path in `art_image` and isn't resampled yet. Renders were 2x only: the headless renderer takes this Mac's scale, so 1x wasn't rendered. |
| UXR-20261210-crew-portraits-2 | resolved | eccf24b | The theme proof's Crew control cycles none, Expedition Crew, test pattern A, test pattern B. Only the test-pattern packs are captioned "test pattern". `theme_proof::tests::the_crew_control_reaches_the_shipped_crew_and_captions_only_test_patterns`. |
| UXR-20261210-crew-portraits-3 | open | | Left for design: ledger `expedition-crew-portraits`, design question 5. No host offsets. |
| UXR-20261210-crew-portraits-4 | resolved | 95543b6 | The role columns wrap on a narrow frame, the grid scrolls down to the lines below the frame's foot, and the caption column's head counts the roles. `design_lab::tests::the_crew_portraits_reach_every_role_at_the_narrowest_width`. The `alignment` state keeps its single row. |

Process note: the Design Lab now prints its flags and quits on `--help`, `-h` or an unknown flag, before the application starts (b15290b).
