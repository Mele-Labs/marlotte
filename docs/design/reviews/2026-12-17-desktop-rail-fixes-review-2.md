# UX review: desktop rail fixes, implementation, re-review

| | |
|---|---|
| Date | 2026-12-17 |
| Stage | `implementation` (retest of review 1) |
| Owning Job | Desktop implementer, branch `desktop/rail-fixes` |
| Build | `desktop/rail-fixes` at `bc2c931` (on `d42e90b`, on `d35bd4a`, on `1140c0a`). Both new commits are covered, worktree `/private/tmp/claude-501/s/455205057135/scratchpad/wt-sitting-b` |
| Reviewer | `ux-reviewer` subagent, independent of the implementer |
| Input | The coordinator's re-review request: the builder fixed findings 1, 2, 3, 4 and 6, and changed the glyph rule. Open Voyages now take a running mark, and the ring means "not started" only, shown when `voyage.list` says `started: false` (UX Principal, one glyph one meaning, v28). The builder's evidence is `renders-2/`, `renders-3/` and `tip-probe.json`. The builder's record is `docs/design/reviews/2026-12-17-desktop-rail-fixes-implementation.md`. Extended to `bc2c931`, which applies the UX Principal's v28 ruling that a waiting Sitting row shows the decision diamond (builder's evidence `renders-4/`, `method/sitting-list.cjs`). Asked: does the diamond read apart from the refused cross now that both use the attention colour, and is the missing VoiceOver word on waiting rows right? |

Scope note: the first pass covered `d42e90b` (stage `railc`, built before the Sitting edit, so its Sitting renders show the ring). The extension covers `bc2c931` (stage `raild`, a clean worktree at that commit). `bc2c931` is exactly the edit I saw uncommitted during the first pass: `journal.ts`, `theme.css`, `desktop-composition.md`, `shell.cjs` and `sitting-press.cjs`.

## Summary

At `bc2c931`: the Sitting list now uses the diamond for a waiting decision, and the ring appears only on a Voyage that hasn't started. That resolves railfix-7. The diamond and the refused cross share the attention colour but read apart at a glance in both themes: one is a small filled square on its point, the other an outlined circle with a cross. Leaving waiting rows without a hidden word is right. What remains is nonblocking: railfix-8, 9 and 10.

At `d42e90b` (first pass):

All five fixes hold, in both themes, including a forced bottom clamp I set up myself. The tip is now an expansion tip over its own row, in the title's type and on the title's x. It stays inside the window at 1440, 1024 and 768. Escape cancels an unfocused drag without saving, and the separator reads "274 points". The new glyph rule doesn't hold yet. At `d42e90b` the ring still marks waiting decisions in the Sitting, beside a rail where it now means "not started", which breaks the rule this branch writes into the composition note. And because the Engine never sends `started`, every open Voyage gets the running mark, including work that hasn't started.

## Verdict

Approved with nonblocking refinements

At `d42e90b` the verdict was Changes required, for railfix-7. `bc2c931` resolves it (retest below). railfix-8 and railfix-9 (Minor) and railfix-10 (Suggestion) remain and don't block.

## Retest of review 1

| Finding | Result at `d42e90b` | Evidence |
|---|---|---|
| railfix-1 Blocking, the tip runs off the bottom | **Fixed.** Forced clamp: titles too long for one line, a 200 pt rail, and the last row scrolled partly below the window's bottom. At 1440×900 the tip box is 45,826–685,896. At 1024×700 it is 45,626–685,696. Both are inside the window, moved up 33 pt, and the same on hover and keyboard focus. At 768×1024 (overlay) it is 45,895–685,965 in a 768 pt width. | `review-2-method/renders/g-bottom-{hover,focus}-{1440,1024}-*.png`, `g-768-huge-*.png`, `probe.json` |
| railfix-2 Major, the tip covers the rows below | **Fixed.** On a mid row (1440) the tip covers only its own row. On ArrowDown onto the expanded Voyage it covers its own row and not the Overview row, which stays visible (`g-keydown-open-*.png`). When the title wraps to two or three lines and is clamped at the bottom, it covers the rows above it. That's acceptable: it appears only on that row's hover or focus, and moving on hides it. | `g-hover-*.png`, `g-keydown-open-*.png`, `g-bottom-focus-1024-midnight.png` |
| railfix-3 Major, Escape doesn't cancel a drag | **Fixed.** Edge unfocused, drag 274→310, Escape, move, release: 274, no `rail` commit, in both themes. | `probe.json` |
| railfix-4 Minor, tip text off the title's x | **Fixed.** Measured dx 0 and dy 0 against the row's title. The font and letter-spacing are copied from the title. | `probe.json`, `g-hover-*.png` |
| railfix-5 Suggestion, no reset to the fluid default | Declined by the builder, as I allowed. Closed. | |
| railfix-6 Suggestion, bare number | **Fixed.** `aria-valuetext` reads "274 points" and stays in step with `aria-valuenow`. | `probe.json` |

## Findings

### UXR-20261217-railfix-7: the ring still means two things

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | The Sitting's decision list (`rowGlyph.waiting` in `workspace/components/journal.ts`) beside the rail |
| Issue | This branch rewrites the open-Voyage row to say "the ring is 'not started' and nothing else" (`desktop-composition.md`, the rail glyph table), citing the UX Principal's one-glyph-one-meaning rule. At `d42e90b` the Sitting list still marks every waiting decision with the same ring. On the Sitting screen, "Later work not yet started" in the rail and "Keep the rail at a fixed width?" in the list both carry a ring, one meaning "not started" and the other "waits on you". The rail and Needs you mark that state with the diamond. |
| Evidence | `g-sitting-fieldnotes.png` and `g-sitting-midnight.png` (1440, both themes). Code: `rowGlyph = { waiting: ['ring', ''], ... }` unchanged in `d42e90b`. |
| User impact | The person learns "ring = not started" from the rail, then sees three rings on questions that are waiting for them. The state that most needs their attention looks like the quietest one. |
| Required change | Give a waiting Sitting row the decision diamond in the attention colour, as the rail and Needs you do. Keep pending, pause and refused as they are. The worktree's uncommitted edit appears to do exactly this; commit it with the composition note's Sitting row updated to match. |
| Retest | Render the Sitting at 1440 in both themes, with a waiting, a recording, a held and a refused row, and the rail showing a `started: false` Voyage. No ring in the list. The diamond sits on the same slot and baseline as the other row glyphs. |
| Status at `bc2c931` | **Resolved.** I rendered five rows (waiting, recording, held, refused, waiting) with a `started: false` Voyage in the rail, at 1440 in both themes. Both waiting rows show the filled diamond in the attention colour (Fieldnotes rgb 138,82,24; Midnight rgb 227,180,125). No ring in the list. The only ring on screen is "Later work not yet started" in the rail. Every glyph is on x 341, 16×16. The diamond's centre is 1 pt below the title's centre, against 0 for the other glyphs, which can't be seen at this size. The composition note's Sitting row now names each state's glyph. Evidence: `review-2-method/renders-bc2c931/s-sitting-*.png`, `s-list-zoom-*.png`, `probe.json`. |

### UXR-20261217-railfix-8: every open Voyage gets the running mark, started or not

| | |
|---|---|
| Kind | Quality (truthfulness) |
| Severity | Minor |
| Surface | Rail Voyage rows (`railVoyage` in `journal.ts`), `voyage.list` in `desktop/journal.cjs` |
| Issue | The running mark (a filled dot in a faint ring, named `running` in `ui.ts`) reads as "under way". It shows for `started: true` ("In progress") and for `started` absent ("Open"). The Engine doesn't send `started`: I found no `started` field on `voyage.list` in this worktree or on `engine/narratives`. The only `started` in `voyage.rs` is an internal step set. So in practice every open Voyage takes the running mark, including work nobody has started, and the ring branch is never reached against a real Engine. The hidden word "Open" is truthful. The picture isn't. |
| Evidence | Code reading: `railVoyage` and `desktop/journal.cjs`, plus a `git grep started` across the Engine crates. Runtime: with my stub, `started` absent rendered the running mark with "Open" (`g-rail-*.png`, the "Going" row). The ring only appears because my stub sends `started: false`. |
| User impact | A Voyage still waiting to begin looks like one under way. That's the "never invent progress" rule, in a small way. |
| Required change | Either (a) make the Engine send `started` on `voyage.list`, which is a wire addition and Architecture's call, or (b) until it does, state in the composition note that the running mark means "open" and not "in progress". The UX Principal should choose. Until one of those lands, the evidence should say plainly that the ring path is tested only against a stub. |
| Retest | With a real Engine (or the Engine's fixture), a Voyage with no steps started shows the ring, and one with a running step shows the running mark. |

### UXR-20261217-railfix-9: the running mark is quieter than the ring

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Rail row glyphs, `running` in `workspace/design/ui.ts` |
| Issue | The running mark's outer ring is at 0.35 stroke opacity and its dot is 4 pt across, so at 16 pt it reads lighter than the plain ring, especially in Midnight. Work that is moving reads quieter than work that hasn't started. The two are still easy to tell apart by the filled centre, in both themes. |
| Evidence | `g-rail-fieldnotes.png`, `g-rail-midnight.png`: "Crew messaging…" and "Going" (running) against "Later work not yet started" (ring). Judged by eye, not measured. |
| User impact | The weight reverses the order of interest. It's minor because the shapes differ clearly and the diamond still leads. |
| Required change | Give the running mark at least the ring's visual weight: raise the outer ring's opacity (about 0.6) or enlarge the dot (r 2.5), and check both themes. |
| Retest | `g-rail-*` in both themes. The running row reads no lighter than the not-started row. |

### UXR-20261217-railfix-10: a stale comment and the tip's ink on a focused row

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | `workspace/design/theme.css`, `[data-rail-tip]` |
| Issue | The CSS comment still says the tip shows "below its row", but it now sits over it. On a focused row the title is in secondary ink (Fieldnotes rgb 76,84,79; Midnight rgb 164,182,196), while the tip uses `--ink`. So the expansion is a little darker than the text it expands. On hover they match. |
| Evidence | `theme.css` comment above `[data-rail-tip]`; computed colours in `probe.json`; `g-keydown-open-fieldnotes.png`. |
| User impact | None for the comment. A slight shift in tone on keyboard focus. |
| Required change | Fix the comment. Optionally copy the row's colour into the tip along with the font. |
| Retest | Code reading. A focus render in both themes. |

## Rulings on the points raised

| Point | Ruling |
|---|---|
| The running mark against the ring, both themes | They are distinct at a glance in both themes: a filled centre against an empty one, on the same slot and baseline as the check, diamond, pause and archive (`g-rail-*.png`). Weight is the problem (railfix-9), and so is meaning when `started` is absent (railfix-8). |
| One glyph, one meaning | Accepted as the UX Principal's rule. Not met at `d42e90b` (railfix-7). Met at `bc2c931` within the rail and the Sitting. The meaning of the running mark when `started` is absent is still open (railfix-8). |
| Diamond against the refused cross, same attention colour (`bc2c931`) | Distinct. The diamond is a solid filled shape about 9 pt across. The refused mark is an outlined 9 pt circle with a cross, so it has an empty centre. They differ in shape and in fill, which is enough without colour, and it holds in both themes (`s-list-zoom-*.png`). Sharing the colour is right, because both ask the owner to act: one to answer, one to answer again. Colour isn't the only signal (the refused row also says "Not recorded" to assistive technology). No change. |
| No VoiceOver word on waiting rows (`bc2c931`) | Approved, from the markup; I didn't listen to it. The list is labelled "Open decisions", and waiting is that list's normal state. Saying "Waits on you" on every row would repeat the list's name, and only the exceptions need a word ("Recording", "Not recorded yet", "Not recorded"), which they have. The glyph is `aria-hidden`, so nothing redundant is read. The rail's diamond does need "Waits on you", because the rail mixes states. No change. VoiceOver itself is unverified. |
| The tip widened to 640 pt | Approved. Long titles fit on one line, it's capped to the window less the margin, and a 2–3 line wrap is clamped correctly. At 768 it runs past the 300 pt overlay over the scrim, which is fine for a transient expansion. |

## Art direction within DC09

No significant artwork is affected: a new 16 pt status glyph, a tooltip and a separator. AD01–AD08 are not tested for that reason.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01–AD08 | Not tested: no illustration, character art or brand mark changed | None | None |

## Craftsmanship checks

Native here means the packaged desktop renderer (staged with `desktop/package.mjs`) in hidden headless Chromium with stubbed bridges, not the pinned Electron.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | `g-hover-*`, `g-rail-*` | 1440×900 | Both | Rail rows, tip | The tip copies the title's font. No uppercase or mono. | None |
| DC-A02 | Pass | `g-rail-*`, `g-hover-*` | 1440×900, rail 200 and 274 | Both | Rail glyphs, tip | All six glyphs share one slot. The tip's text is at dx 0 and dy 0 from the title. | None |
| DC-A03 | Not tested | | | | | No crew rows changed | |
| DC-A04 | Not tested | | | | | Not the review surface | |
| DC-A05 | Pass | `g-bottom-*`, `g-768-huge-*`, `g-keydown-open-*` | 1440×900, 1024×700, 768×1024 | Both | Rail tip | Full titles are reachable by hover and focus for every row, including the last one clamped at the bottom | None |
| DC-A06 | Pass | `g-rail-*` | 1440×900 | Both | Rail with the Overview | Primary content leads, and no chrome is added | None |
| DC-A07 | Pass | `probe.json` | 1440 | Both | Rail edge | Drag, clamp, save, and Escape reverts | None |
| DC-A08 | Fail at `d42e90b`, pass at `bc2c931` | `g-sitting-*`; `renders-bc2c931/s-sitting-*`, `s-list-zoom-*` | 1440×900 | Both | Sitting list | At `d42e90b` the ring marks waiting decisions. At `bc2c931` they take the diamond. All five states share one slot, and each reads apart without colour. | railfix-7, resolved |
| DC-A09 | Pass | `g-sitting-*`, `g-rail-*` | 1440 | Both | Rail and Sitting count | The count stays 3, and the rail and band agree | None |
| DC-A10 | Pass | `probe.json`, `g-keydown-open-*`, `g-bottom-focus-*` | 1440, 1024 | Both | Rail keys, focus | The tip follows focus without hiding the next stop. Escape works for a drag. No motion added. | None |
| DC-A11 | Done | This record | | | | Independent visual review of the running renderer | Findings above |

## Shared component assessment

- Reused: the shared icon set, which gains `running`, the title's own type for the tip, and the existing focus, elevation and divider tokens.
- Missing shared components: a shared expansion tip. `railTip` is now a clean, testable placement function. If the crumbs or the Sitting list need a tip, lift it into a component then. Not required now.
- Bespoke where a shared one exists: none.

## Words and composition

- Product terminology: "In progress", "Open", "Not started", "Waits on you", "Sidebar width" and "274 points" are the app's own words. No Job, Fleet or Classic terms. Pass.
- Editorial quality: no visible copy added apart from the tip, which repeats the title verbatim. Pass.
- Visual composition: the rail reads cleanly in both themes. Weight of the running mark: railfix-9.
- Interaction quality: the tip appears where the eye already is and covers nothing on the way down. Pass.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: ledger v19 (rail 200–320, saved width, overlay below 1024); `resize_hit_min`; DC02, DC03 and DC05; `desktop-composition.md`.
- Proposed refinements (not approved until the owner says so): none beyond the findings, which are routine.
- Needing a record: the one-glyph-one-meaning rule and the "v28 glyph table" are cited as the UX Principal's (2026-12-17), but I found no ledger version 28 in the worktree. The builder's record also says the "owner, 2026-12-17" citation for the open row is relayed by First mate and isn't in the ledger. Both should be written into the ledger before this note cites them as settled. Not blocking for this review. Whether the running mark means "open" or "in progress" until the Engine sends `started` is the UX Principal's call (railfix-8).

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Midnight and Fieldnotes for every shot | |
| Widths | Partly | 1440×900, 1024×700, 768×1024; rail at 200 and 274 | 360: no supported desktop layout for this rail |
| Interaction states | Yes | Rest, hover, keyboard focus, mid-drag, Escape during drag, forced bottom clamp | The pointer cursor isn't visible in screenshots |
| Assembled composition and long content | Yes | Titles long enough to wrap 2–3 lines, 21 Voyages, an expanded Voyage, the Sitting | |
| Visible copy | Yes | Every string in my renders read | |
| Contrast | No | Judged by eye only | Not measured; the running mark's 0.35 ring wasn't measured |
| Keyboard and focus | Yes | Probes and unit tests | |
| Names and roles | Yes | `aria-valuetext`, status words read from the DOM | |
| Screen reader | No | | Unverified: the owner hasn't checked it with VoiceOver |
| Text scaling | No | | Unavailable |
| Sitting list states (`bc2c931`) | Yes | Waiting, recording, held and refused rendered together in both themes, with colours and names read from the DOM | |
| Real Engine `started` | No | | The Engine doesn't send it, so the ring is tested only against my stub (railfix-8) |
| Electron | No | | Headless Chromium with stubbed bridges, not the pinned Electron |

Commands run:
- `node desktop/package.mjs /private/tmp/d21-uxr-yNNu railc test journal <dummy cli> <disposable 0700 home>`: staged.
- `node r2.cjs <stage>/src <out>` (mine, in `review-2-method/`): glyph words, hover and focus geometry, the forced bottom clamp at 1440 and 1024, 768 overlay, Escape during drag, `aria-valuetext`, the Sitting. 21 renders, results in `probe.json`.
- `node --test desktop/tests/shell.cjs desktop/tests/journal.cjs`: 46 of 46 pass (at `d42e90b` and again at `bc2c931`).
- `node desktop/package.mjs /private/tmp/d21-uxr-yNNu raild test journal <dummy cli> <disposable 0700 home>` at `bc2c931`: staged.
- `node r3.cjs <stage>/src <out>` (mine): the Sitting with all four row states and a `started: false` rail row, in both themes. Glyph shape, colour, slot, centre offset and accessible names in `renders-bc2c931/probe.json`.
- `node workspace/tools/sitting-press.cjs /private/tmp/d21-uxr-yNNu/raild/src` (the builder's, including the new list-glyph checks): 40 of 40 pass.
- I didn't open the builder's `renders-4/` or `method/sitting-list.cjs`; my own renders cover the same states.
- `git grep started` across the Engine crates on this branch and `engine/narratives`: no `started` on `voyage.list`.

My script and renders: `.marlotte/crew/evidence/desktop-rail-fixes/review-2-method/` (`r2.cjs`, the harness files, `renders/`). I didn't read the builder's `renders-2/`, `renders-3/` or `tip-probe.json` beyond the record's summary; my own probes cover the same cases.

## Engineering handoff

1. Done in `bc2c931` (railfix-7).
2. Ask the UX Principal whether the running mark means "open" or "in progress" while the Engine doesn't send `started`, and either word the composition note to match or take the `voyage.list` addition to Architecture (railfix-8).
3. Give the running mark at least the ring's weight (railfix-9).
4. Fix the stale "below its row" comment (railfix-10).
5. Add railfix-7 (resolved at `bc2c931`) to railfix-10 to `docs/design/reviews/findings.md` and mark railfix-1 to railfix-4 and railfix-6 as retested.

## Independence

`ux-reviewer` subagent. I started from `git diff 1140c0a d42e90b`, the contracts and the builder's record, and re-staged, re-probed and re-rendered everything myself, including the bottom clamp the builder covered only in a unit test. I couldn't see the implementer's conversation.

## Resolution

Filled in by the owning Job (desktop implementer, `desktop/rail-fixes`). The fixes for 9 and 10 are in the commit that files this record, after `bc2c931`. The retest renders are `renders-5/` in the ignored evidence folder `.marlotte/crew/evidence/desktop-rail-fixes/`, made by `method/rail.cjs` and `method/tip.cjs`. `tip.cjs` now also checks the tip's ink against its row.

| Finding | Resolution |
|---|---|
| 7 | Resolved by `bc2c931`, as retested above: a waiting Sitting row takes the decision diamond. |
| 8 | Resolved by the UX Principal's ruling: the running mark stands for every open Voyage until `voyage.list` sends `started`, with the word "Open" until it does. The Engine builder is adding `started`. Until it lands, the ring path is tested only against a stub. |
| 9 | The running mark's ring goes from 0.35 to 0.6 opacity and its dot from 4 pt to 5 pt across, so it reads at least as heavy as the plain ring. Seen in `renders-5/rail-1440-{fieldnotes,midnight}.png`. |
| 10 | The comment says the tip is drawn over its own row. The tip copies the title's colour along with its font, so a focused row's tip matches it. Probe: tip ink equals the title's on all 16 hover and focus shots. |

On the citations questioned under Design decisions: every glyph rule in `desktop-composition.md` is now cited as pending v28 (UX Principal). The owner made no ruling on the "Open" glyph, so the "owner, 2026-12-17" citation is removed.
