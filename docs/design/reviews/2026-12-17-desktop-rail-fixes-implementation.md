# UX review: desktop rail fixes, implementation

| | |
|---|---|
| Date | 2026-12-17 |
| Stage | `implementation` |
| Owning Job | Desktop implementer, branch `desktop/rail-fixes` |
| Build | `desktop/rail-fixes` at `1140c0a` (parent `cc1f1fb`), worktree `/private/tmp/claude-501/s/455205057135/scratchpad/wt-sitting-b` |
| Reviewer | `ux-reviewer` subagent, independent of the implementer |
| Input | The dispatch message (three owner-reported defects and five points to rule on), the builder's evidence in `.marlotte/crew/evidence/desktop-rail-fixes/` |

## Summary

All three fixes are the right ones and look like Marlotte. Every Voyage row now has a glyph in one slot, the edge works as a quiet native-style splitter, and the tip is legible in both themes. The tip's placement is the weak part: it falls off the bottom of the window for low rows, covers the row you are moving to when you arrow through the rail, and doesn't line up with the title. Escape doesn't cancel a pointer drag in the normal case.

## Verdict

Changes required

## Findings

### UXR-20261217-railfix-1: the tip runs off the bottom of the window

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Rail title tip (`[data-rail-tip]`, `attachRailTitles` in `workspace/browser/development.ts`) |
| Issue | The tip is always put below its row (`top = box.bottom`) and is never flipped or clamped. For a row near the bottom of the window, most or all of the tip is outside the viewport. That brings back the defect the owner reported, a cut-off title with no way to read it, for the lower part of a long rail. |
| Evidence | `x-bottom-tip-fieldnotes.png` and `x-bottom-tip-midnight.png`. With 21 Voyages at 1440×900 and a 200 pt rail, hovering the last visible row put the tip at 12,893 to 372,943 in a 900 pt viewport (`extra.cjs` probe). Only its top edge is visible. |
| Authority | DC03 in `craftsmanship-addendum.md` (truncated secondary text shows in full to keyboard and pointer). Step 1 in `authority.md` (amendment), and `desktop-composition.md`'s new line, "A title the rail cuts off shows whole in a tip". |
| User impact | Anyone with more Voyages than fit on the screen can't read the titles of the lower rows, which is the original complaint. |
| Correction | Keep the tip inside the window. Put it below the row when it fits, above the row when it doesn't, and clamp it to the viewport. Doing this together with finding 2 (placing it over the row) is simplest. |
| Acceptance criteria | A hidden render at 1440×900 and 768×1024, in both themes, with the last visible row hovered and also keyboard-focused, shows the whole tip inside the viewport. A probe asserts `tip.bottom <= innerHeight` and `tip.top >= the top bar's bottom`. |
| Design system gap | No |

### UXR-20261217-railfix-2: the tip hides the rows below it, including the next keyboard stop

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Rail title tip |
| Issue | The tip sits under the row and is up to 360 pt wide, so it covers one or two rows below it and part of the content. On hover that's normal for a tooltip. On keyboard focus it stays up, and it covers the row the next ↓ lands on. Focusing the expanded open Voyage hides its own Overview (the selected row) and the Sitting count. At 1440 it also covers the Needs you diamond in the content. |
| Evidence | `x-key-down-fieldnotes.png` and `x-key-down-midnight.png` (the open Voyage focused: the tip hides Overview and "Sitting 3"). `rail-focus-1440-midnight.png` (the tip covers the selected Overview row and the band's diamond). `rail-hover-1440-fieldnotes.png` (it covers Release channel and half of Old ledger). |
| Authority | `principles.md`, keep context; the amendment, §23 interaction quality. Judgment. |
| User impact | Someone moving through the rail with the keyboard can't see where they are going or what is selected, and the count that tells them something waits is hidden. |
| Correction | Use the macOS expansion-tooltip pattern. Draw the tip over the row itself, with the text on the title's own x and baseline, so it replaces the cut-off text in place and runs right into the content. It then covers only its own row. Wrap within `--desk-tip` and flip or clamp at the window's bottom (finding 1). |
| Acceptance criteria | Renders of hover and keyboard focus on a cut-off row in both themes at 1440 and 768. The row above and the row below stay fully visible, and the tip's text starts at the title's x (±1 pt). |
| Design system gap | No |

### UXR-20261217-railfix-3: Escape doesn't cancel a pointer drag

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Rail edge (`attachRailEdge`) |
| Issue | Escape is only listened for on the edge. `pointerdown` calls `preventDefault`, so a drag doesn't focus the edge, and the Escape key goes elsewhere. In the normal case, dragging with nothing focused on the edge, Escape does nothing and the release saves the width. Escape only cancels when the edge already had keyboard focus. |
| Evidence | `esc.cjs`, run by me: start 274, drag to 310, Escape, release. The rail stays 310 and `{"id":"rail","scope":"device","value":310}` is committed. In `extra.cjs`, where the edge was focused first, Escape restored the saved 320. |
| Authority | The change's own stated behaviour ("Escape to revert"). The approved keyboard and resize spec (`accepted_05_keyboard_reordering_resize_handle_specs`) has Esc cancel. Judgment (consistency). |
| User impact | A drag the person tries to abandon is saved anyway. They have to drag it back by hand to undo it. |
| Correction | While a drag is live, listen for Escape on `window`, in the capture phase. Remove the listener when the drag ends. |
| Acceptance criteria | A hidden probe drags from the edge without focusing it, presses Escape and releases. The width equals the saved width (or the fluid default), and no `rail` commit is recorded. |
| Design system gap | No |

### UXR-20261217-railfix-4: the tip's text doesn't line up with the title

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Rail title tip |
| Issue | The tip's box starts at the row's left edge, so its text sits about 28 pt left of the title it repeats (at x 35 against the title's 91 in the 1440 renders). The eye has to jump to match them. |
| Evidence | `rail-hover-1440-fieldnotes.png`, `x-min-tip-midnight.png` |
| Authority | DC02 in `craftsmanship-addendum.md` (shared slots and origins) |
| User impact | Small, but the tip reads as a separate popup rather than the rest of the title. |
| Correction | Fixed by finding 2's placement. If that isn't taken, offset the tip so its text starts at the title span's x. |
| Acceptance criteria | As for finding 2: the tip's text x matches the title's x (±1 pt) in both themes. |
| Design system gap | No |

### UXR-20261217-railfix-5: once saved, the rail can't go back to its fluid default

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Rail edge, `rail` preference |
| Issue | Before any drag, the rail follows `clamp(232px, 19vw, 280px)`. After the first drag or arrow key, it is a fixed number for good, and nothing in Settings or on the edge clears it. |
| Evidence | `workspace/model/preferences.ts` ("Remembered, not set in Settings") and `railPaint` |
| Authority | Ledger v19 asks only for a saved width between 200 and 320. Judgment. |
| User impact | Low. Anyone can drag to any width they like. |
| Correction | None required. If wanted later, double-click on the edge could clear the saved width, but see the ruling on double-click under Design decisions. |
| Acceptance criteria | Not applicable. |
| Design system gap | No |

### UXR-20261217-railfix-6: the separator's value is read as a bare number

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Rail edge |
| Issue | `aria-valuenow` is the width in points with no `aria-valuetext`, so assistive technology will probably read "Sidebar width, 274". I haven't checked that with VoiceOver. |
| Evidence | The attributes on `[data-rail-edge]` (`extra.cjs` probe) |
| Authority | Judgment |
| User impact | Slight. The number has no unit. |
| Correction | Optionally add `aria-valuetext`, such as "274 points". |
| Acceptance criteria | Not applicable. |
| Design system gap | No |

## Rulings on the points raised

| Point | Ruling |
|---|---|
| The ring is also used for "waiting" | Correction to the input: the Overview's plan steps have no glyph. The ring is used in the **Sitting's** decision list, for a decision that has nothing pressed yet (`rowGlyph.waiting` in `journal.ts`). In both places it means "unsettled, nothing has happened yet". In both lists the state that matters is its own glyph: the diamond for "Waits on you" in the rail, and pending, pause or refused in the Sitting. The two never share a list. The ring stays (`x-sitting-midnight.png`, `x-rail-crop-midnight.png`). It reads as a status mark and not as a radio button, because it is about half a radio's diameter and has no hit target. |
| 500 ms hover delay | Approved. I measured it: hidden at 300 ms, shown at 700 ms, and immediate when moving to the next row while a tip shows. It hides on leave, and a click focus doesn't show it. That matches how macOS tooltips behave once one is up. No change. |
| The tip overlapping the rows below | Not accepted as built (findings 1, 2 and 4). Overlap on hover alone would be acceptable for a tooltip. Covering the next keyboard stop and the selected row, and running off the window, aren't. |
| No double-click to reset | Approved. No approved spec asks for it. A macOS split view doesn't reset on double-click, and Finder's sidebar doesn't either. Drag, ←/→, Home and End cover it. No change (see finding 5). |
| Separator accessibility | Pass with one suggestion. It is focusable (`tabindex=0`) and comes in Tab order right after the rail's tree. It has `role=separator`, `aria-orientation=vertical`, a label ("Sidebar width", the same word as the toggle's "Sidebar"), `aria-valuemin` 200, `aria-valuemax` 320 and a live `aria-valuenow`. `aria-controls="rail"` resolves to the nav. ←/→ step by 8, Home and End go to 200 and 320, and other keys are ignored (unit tests plus my probe). Focus shows as a 2 pt full-height focus-colour line on the border, clearly visible in both themes (`x-edge-focus-end-*.png`), the same as hover. The hit area measures 8 pt, as `resize_hit_min` requires. Plain arrows rather than the reference's ⌥←/→ are right for a focused separator: the reference's ⌥ keys resize a block that has focus, not a handle. Escape: see finding 3. aria-valuetext: see finding 6. |

## Art direction within DC09

No significant artwork is affected. The change touches status glyphs, a separator and a tooltip in the rail. No illustration, character art or brand mark is placed, moved or recoloured. All AD rows are not tested for that reason.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Not tested: no art | None | None |
| AD02 Environmental artwork | Not tested: no art | None | None |
| AD03 Lighting and color | Not tested: no art | None | None |
| AD04 Character consistency | Not tested: no art | None | None |
| AD05 Brand composition | Not tested: the top-row mark is unchanged | None | None |
| AD06 Visual hierarchy | Not tested: no art | None | None |
| AD07 Collection coherence | Not tested: no art | None | None |
| AD08 Customization independence | Not tested: no art | None | None |

## Craftsmanship checks

Native here means the packaged desktop renderer (the staged `page.js` and `theme.css`) in hidden headless Chromium with stubbed bridges, not pinned Electron. Renders are mine unless marked "builder".

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | `x-rail-crop-*.png`, `rail-hover-1440-*.png` | 1440×900 | Both | Rail rows, tip | No uppercase or mono added. The tip is in body type. | None |
| DC-A02 | Pass for rows, fail for the tip | `x-rail-crop-*.png`, `rail-min-1440-*` (builder), `rail-max-1440-*` (builder), `rail-hover-1440-fieldnotes.png` | 1440×900, rail 200 to 320 | Both | Rail rows | Glyphs share one slot. The ring, check, pause, archive and diamond sit on one x, and titles share one origin at every width. The tip's text is off the title origin. | Finding 4 |
| DC-A03 | Not tested | | | | | No crew rows changed | |
| DC-A04 | Not tested | | | | | Not the review surface | |
| DC-A05 | Fail | `x-bottom-tip-*.png`, `x-key-down-*.png`, `x-min-tip-*.png` | 1440×900, rail 200, 21 Voyages | Both | Rail tip | A full title is reachable by hover and focus for most rows, but not for rows near the window's bottom, where the tip is outside the viewport. | Findings 1 and 2 |
| DC-A06 | Pass | `rail-1440-*.png` | 1440×900 | Both | Overview with the rail | Primary content still leads. The edge has no resting grip and adds no chrome. | None |
| DC-A07 | Pass with a fail | `rail-resizing-1440-*` (builder), `rail-max-1440-*` (builder), `rail-min-1440-*` (builder), `x-edge-hover-*.png`, `x-edge-focus-end-*.png`, `x-1024-*.png`, `rail-saved-768-*.png` | 1440, 1024, 768 | Both | Rail edge | The resize is live, clamped to 200–320 and saved. Content reflows without overlap. At 1024 the edge is present, and at 768 it is hidden while the overlay uses the saved 300. Escape doesn't cancel a pointer drag. | Finding 3 |
| DC-A08 | Not tested | | | | | Not the Sitting or the review | |
| DC-A09 | Not tested | | | | | No counts or briefing changed. The Sitting count stays 3 in every render. | |
| DC-A10 | Pass with a fail | Probes in `extra.cjs`, `esc.cjs`, `delay.cjs`; `rail-focus-*` (builder) | 1440, 768 | Both | Rail keys, focus | Tree keys still work and the tip follows focus. Escape hides the tip. Tab moves from the tree to the edge. No motion is added, so Reduce Motion is unaffected. The tip hides the next keyboard stop. | Finding 2 |
| DC-A11 | Done | This record | | | | Independent visual review of the running renderer | Findings above |

## Shared component assessment

- Reused: the shared icon set (`ring` already existed for the Sitting's waiting rows), the focus token and `--pref-ring` for the edge's indicator, `--elevated`, `--divider` and `--desk-shadow` for the tip, and the preference catalog and commit path for the saved width.
- Missing shared components: a tooltip or expansion tip. This is the app's first custom tip. If the Sitting list or the path crumbs need one later, lift this into a shared component once findings 1, 2 and 4 are fixed. Not required now.
- Bespoke where a shared one exists: none.

## Words and composition

- Product terminology: "Sidebar width" matches the existing toggle ("Sidebar", "Show sidebar (⌘\)"). The status word "Open" (hidden, for assistive technology) is in the app's words. No Job, Fleet or Classic terms. Pass.
- Editorial quality: the change adds no visible copy apart from the tip, which repeats the title verbatim. Pass.
- Visual composition: the ring fills the empty slot without competing with the diamond. It is lighter than the check and heavier than the pause, which is acceptable. The edge is invisible at rest and shows a 2 pt focus-colour line on hover, focus and drag, which is native in feel. The tip is plain and quiet, but placed badly (findings 1, 2 and 4).
- Interaction quality: drag and keys respond at once and stay within the bounds. The hover delay is right. Escape on a drag fails (finding 3). The tip covers the path ahead under keyboard use (finding 2).
- Editorial pass: the input doesn't describe one. The visible surface adds no copy, so nothing was lost.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: ledger v19 (rail 200–320, saved width, overlay below 1024 keeping it); `drag-gutter-24` and `principles.md` (`resize_hit_min` 8); DC02, DC03 and DC05; `desktop-composition.md`, Narrow window.
- Proposed refinements (not approved until the owner says so): none. The fixes required here are routine and the reviewer's to require.
- New decisions needing the owner's approval: none. `desktop-composition.md`'s "open: 'Open', an open ring (owner, 2026-12-17)" cites an owner ruling I couldn't see recorded in the ledger. I accept it as the owner's word, as relayed. If no record exists, the owning Job should add the source.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Midnight and Fieldnotes for every shot | |
| Widths | Partly | 1440×900, 1024×768, 768×1024; rail at 200, 274, 300 and 320 | 360: the desktop shell has no supported layout there for this rail |
| Interaction states | Yes | Rest, hover (with timing), keyboard focus, edge hover, edge focus, mid-drag, after Escape, saved | A real pointer cursor (`col-resize`) isn't visible in screenshots, only read in the CSS |
| Assembled composition and long content | Yes | Long titles, 21 Voyages, an open Voyage with a long title, the Sitting view | |
| Visible copy | Yes | Every string in my renders read | |
| Contrast | Partly | The focus line and the tip, by eye in both themes | Not measured. The theme contrast tests weren't run for this change, and no new colour roles were added. |
| Keyboard and focus | Yes | Unit tests (`node --test desktop/tests/shell.cjs`, 28 pass) and hidden probes: arrows, Home and End, Tab order, Escape, focus-visible tip | Focus return after the drawer is pre-existing and wasn't rechecked |
| Names and roles | Yes | DOM attributes read in the probe | |
| Screen reader | No | | Unverified: the owner hasn't checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | Yes, by reading | No motion or transition is added in the diff | No reduced-motion render made |

Commands run:
- `node desktop/package.mjs /private/tmp/d21-uxr-yNNu railb test journal <dummy cli> <disposable 0700 home>`: staged.
- `node rail.cjs <stage>/src <out>` (the builder's method, unchanged): 24 renders, no errors, and the probe matches the builder's.
- `node extra.cjs`, `node esc.cjs`, `node delay.cjs` (mine, same harness): the evidence for findings 1 to 4 and the rulings.
- `node --test desktop/tests/shell.cjs`: 28 of 28 pass.

My renders and scripts are in `/private/tmp/claude-501/s/455205057135/scratchpad/uxr/out/` and `/private/tmp/claude-501/s/455205057135/scratchpad/uxr/method/`. They are disposable, so copy them in if the record needs them kept.

## Engineering handoff

1. Re-place the tip as an expansion tip over its row, with the text at the title's x, wrapping within `--desk-tip` (findings 2 and 4).
2. Keep it inside the viewport: below or over the row when it fits, above it when it doesn't, clamped to the window (finding 1).
3. Listen for Escape on `window`, in the capture phase, while a pointer drag is live (finding 3).
4. Add a probe for each: the tip inside the viewport for the last visible row on hover and focus, no adjacent row covered, and Escape-on-drag with no commit. Re-render 1440 and 768 in both themes.
5. Optional: `aria-valuetext` (finding 6).
6. Add these findings to `docs/design/reviews/findings.md` (this reviewer was asked to write only this file).

## Independence

`ux-reviewer` subagent. I started from the diff `cc1f1fb..1140c0a`, the contracts and the builder's evidence folder, and re-staged and re-rendered everything myself. I couldn't see the implementer's conversation or reasoning, only the commit message and the code comments.

## Resolution

Filled in by the owning Job (desktop implementer, `desktop/rail-fixes`). The fixes are in the commit that files this record, after `d35bd4a`. The reviewer's scripts and renders are kept in the ignored evidence folder `.marlotte/crew/evidence/desktop-rail-fixes/review-1-method/`; the retest probes are `method/tip.cjs` there, with renders in `renders-3/`.

| Finding | Resolution |
|---|---|
| 1 | The tip is placed by `railTip` in `rail.ts`: over its own row, moved up just enough to stay whole at the window's bottom, left at its right edge, and never above the rail's top. Probe: with 21 Voyages and a 200 pt rail, the last visible row's tip ends at 892 of 900 (1440) and 991 of 1024 (768), on hover and on focus, in both themes. |
| 2 | The tip is an expansion tip: drawn over its row in the title's own type, so it covers no other row. `--desk-tip` widens from 360 to 640 so a long title stays on one line, capped to the window. Probe: the rows above and below stay clear on hover and focus at 1440 and 768, both themes. |
| 3 | While a pointer drag lasts, Escape is heard on `window` in the capture phase, and the listener goes when the drag ends. Probe: drag 274 to 310 with the edge unfocused, Escape, move, release: 274, and no `rail` commit, in both themes. |
| 4 | Fixed by 2: the tip's text starts on the title's x (measured difference 0 pt). |
| 5 | Declined, as the reviewer required no change and approved having no double-click reset. |
| 6 | The separator has `aria-valuetext`, "274 points", kept in step with `aria-valuenow`. |

On the open glyph: after this review the UX Principal set the rule that one glyph means one thing. The ring means "not started", shown only when `voyage.list` says `started: false`; any other open Voyage takes a new running mark (`d35bd4a`). The glyph rules are pending v28 (UX Principal). The owner made no ruling on the "Open" glyph: the "owner, 2026-12-17" citation the reviewer questioned above was wrong and is removed from `desktop-composition.md`.
