# UX review: desktop Voyage journal (D1), implementation, fourth review (b502621)

| | |
|---|---|
| Date | 2026-12-16 |
| Stage | `implementation` (fourth review of the same surface) |
| Owning Job | Desktop implementer, D0/D1 (dispatcher of this review) |
| Build | `desktop/d0-d1-journal` worktree at `/private/tmp/claude-501/s/455205057135/scratchpad/wt-desktop`, commit `b502621` ("Separate every journal line the same way, and copy a commit id once"), read as `git show b502621`. HEAD is now `81bda6a`, which changes only `desktop/journal.cjs` (polling) after b502621. `git diff b502621 HEAD -- workspace` is empty, so the rendered surface is the same as b502621's |
| Reviewer | `ux-reviewer` subagent of the implementing Job |
| Input | Dispatch prompt; the diff; `ux-review-1.md` to `ux-review-3.md` and `change-note.md` in this folder; existing renders in `screens/` and `real-record/`; 20 fresh hidden renders and 4 probe runs of my own (listed under Validation coverage) |

**Where this record lives.** The dispatcher asked for it at this evidence path and told me to change nothing in the code. I wrote no row to `docs/design/reviews/findings.md`. The rows to add are under Engineering handoff.

**Classification.** Still **substantial**, for the same reason as the third review: the shared meta-line pattern now covers four kinds of line, and other journal sections will copy it.

**Render provenance.** b502621 was committed at 23:12:16.

| Set | Written | Shows b502621? | How I know |
|---|---|---|---|
| `screens/inspector-*`, `screens/journal/`, `journal-round2/`, `journal-round3/` | 21:44 to 22:29 | No, these are earlier | File times. They predate 485f43e as well |
| `real-record/screens/` (42 journal and Home states) | 23:10:22 to 23:11:0x | Yes, from the uncommitted working tree that became b502621 | They were rendered from build `/private/tmp/d21-dogfood-cLNW8xoE/real/src`, written at 23:10:21. Its `theme.css` is byte-identical to `git show b502621:workspace/design/theme.css`, and its `page.js` contains the b502621 lines (`data-check data-meta>${meta(`, `data-source>${meta(from)}`, `data-meta class="journey-note"`). The renders show it as well: check lines break only between segments (`real-v2-open-compact-fieldnotes.png`) |
| `real-record/operator/` | 23:11:03 to 23:11:06 | Yes, inferred | Rendered after the 23:10:21 build. The operator surface is not touched by b502621 |
| `real-record/electron/` and `electron/latest/` | 23:11:44 to 23:11:53 | Yes, inferred | Build `/private/tmp/d21-dogfood-PXpUWmem/real/src` (23:11:42) has the same `page.js` and `theme.css` as the 23:10:21 build. Two seconds later the captures start. `electron-capture.log` shows `visible=false focused=false` at both start and end |

The renders predate the commit by one to two minutes, and they show its code. That is enough to judge b502621 on them. I also rendered the 23:10:21 build myself (below), because none of the existing renders shows the header or an open decision wrapping, or a commit longer than 7 characters on a check line.

## Summary

b502621 does what -24's follow-up and -29 asked for. In both themes at 360 and 380 px, the header, an open decision's source and the Handback check lines break only between segments, and no line in them starts with "·". Selecting a check line now copies the full commit id once. The no-wrap rule has no fallback, though. A longer checker name, such as "Architecture Principal (Claude)", now runs off the column at the app's 360 px minimum width. That clips "(not independent)" and lets the whole journal scroll sideways. The short commit can't be selected either, so the selection highlight skips it and double-clicking it selects nothing.

## Verdict

Approved with nonblocking refinements

Nothing blocks landing. Fix -30 on this branch before the pull request merges: it is a regression this commit widened, it hides the line's provenance qualifier, and the fix is one CSS rule (tested below). -31 to -34 are refinements.

## Findings

### UXR-20261216-desktop-journal-30: A meta segment wider than the column overflows sideways and clips "(not independent)"

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | `.development [data-journal] :is([data-source], [data-verification], [data-meta]) > span:not([data-free]) { white-space: nowrap; }` (`theme.css`), which since b502621 covers Handback check lines, the open-decision source line and the header as well as rulings and verification lines |
| Issue | Each segment is `nowrap`, and nothing lets a segment that is wider than the column wrap. With the checker "architecture-principal-claude", which `person()` renders as "Architecture Principal (Claude)", the first segment "Architecture Principal (Claude) (not independent) ·" ends at x=393 in a column that ends at 346 (360 px window) or 365 (380 px window). `main` becomes horizontally scrollable (scrollWidth 475 against clientWidth 360 for a longer alias). Once anything scrolls it into view, the whole journal shifts 66 px to the left: every row loses its left edge and the line still reads "(not indepe". Before b502621, check lines wrapped freely and could not do this. Third review -24 asked for "`overflow-wrap: anywhere` as a fallback", but that would not have helped: `overflow-wrap` has no effect under `nowrap` |
| Evidence | Seen in a render: `scratchpad/ux4/out/fix-b502621-independent-architecture-reviewer-claude.png` (360 px, Midnight). Measured: `scratchpad/ux4/measure.cjs` and `fixtest.cjs` output, quoted above. The real record's names all fit, so no existing render shows it: `render-real.log` reports overflow 0 on all 42 |
| Authority | Craftsmanship DC03 (no task-critical text clipped; check DC-A05), step as in `authority.md`. Independence must be qualified by provenance (DC08). Here the qualifier is the part that gets cut |
| User impact | At the narrowest window, a check can look independent because its "(not independent)" runs off the edge, and the page wobbles sideways under a trackpad |
| Correction | Let a segment keep together when it fits and wrap inside itself only when it can't: replace `white-space: nowrap` in that rule with `display: inline-block; max-width: 100%; vertical-align: top;`. I tested exactly this on a copy of the built CSS (`scratchpad/ux4/srcfix/theme.css`). Normal lines are unchanged ("Architecture Principal (not independent) · / Exit 0 · at 73a1da8 · / reported by First mate (Claude)"). The long one wraps inside its own segment ("Independent architecture reviewer / (Claude) (not independent) · / Exit 0 · …"), with the bullet on the first line, no sideways overflow, and the same selection text. Without `vertical-align: top` the list bullet drops to the segment's last line (seen in `scratchpad/ux4/fixcrop.png`), so keep it |
| Acceptance criteria | At 360 px in both themes, with a checker alias of at least "independent-architecture-reviewer-claude", `main.scrollWidth === main.clientWidth`. Every word of "(not independent)" is visible. Short segments still break only between segments, and no line starts with "·". A test pins one of these: the rule, or a headless overflow check |
| Design system gap | No |

### UXR-20261216-desktop-journal-31: The short commit can't be selected, so a selection skips it and a double-click selects nothing

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `commit()` in `journal.ts` with `code > [aria-hidden="true"] { user-select: none; }`: check lines, the Verified line and "Commit …" under Evidence |
| Issue | -29 is fixed for line selection: dragging across "… · Exit 0 · at 73a1da8 · …" yields `at 73a1da8b0392a3210b6afe03a5fa6f9db3cb23ee ·`. But the selection highlight covers every word except the commit, in both themes, so the person sees the id left out of a copy that in fact includes it. Double-clicking the commit, the usual way to grab one id, selects nothing (`getSelection().toString() === ""`). So does triple-clicking on it. Before b502621, a double-click took both spans' text, which was wrong too. This is a gap the -29 fix left, not a regression |
| Evidence | Seen in a render: `scratchpad/ux4/drag-f-crop.png` and `drag-m-crop.png` (crops of `out/r4-360-{fieldnotes,midnight}-drag.png`). Simulated: `out/r4.json`, fields `dragged`, `dbl` and `triple`, for all four width and theme pairs. Headless Chromium, real built page, real mouse events through CDP. The real clipboard was not exercised |
| Authority | Interaction quality: states must be truthful (`ux-review.md` I, D). DC03 (secondary text reachable and usable) |
| User impact | A person who wants the commit has no single gesture that visibly takes it. The way that works, dragging over the whole line, looks as if it misses the id |
| Correction | Use one text node that holds the full id, clipped to 7 characters: `<code data-short title="FULL">FULL</code>` with `[data-journal] code[data-short] { display: inline-block; inline-size: 7ch; overflow: hidden; white-space: nowrap; vertical-align: bottom; }`. Then drop the `aria-hidden` and visually hidden pair, and the `user-select` rule. Tested in the same harness (`scratchpad/ux4/alt.cjs`): it looks the same (63 px wide either way, same baseline, `alt-rest.png`), the drag highlight covers the id (`alt-b-drag.png`), the drag copies the full id once, and a double-click selects the full 40-character id. The accessible text is the full id, as now. Update the test that pins the markup |
| Acceptance criteria | Dragging across a check line highlights the commit and copies the full id once. Double-clicking the commit selects the full id. The visible form stays 7 characters in both themes |
| Design system gap | No |

### UXR-20261216-desktop-journal-32: Evidence file lines start with "·" and split "Matches the / record"

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `ref()` in `journal.ts`: `` ` · <span data-hash="…">` `` after a file path |
| Issue | At 380 px the line breaks at the space before the separator, so the next line starts with it: ".marlotte/crew/evidence/v2/change-note.md / · Matches the record". The status also splits: "… · Matches the / record", three times in one Handback. This is the same defect -24 fixed elsewhere, and -24's acceptance says no line starts with "·". It sits in a line -24's Surface did not name, and b502621 did not touch it. Not a regression |
| Evidence | Seen in a render: `real-record/screens/real-v2-open-compact-fieldnotes.png` (b502621 code). At 360 px the same path wraps inside itself instead (`scratchpad/ux4/out/r4-360-fieldnotes-checks.png`) |
| Authority | DC03, DC02 (no incidental separators), and -24's acceptance criterion |
| User impact | Small. The file list is harder to scan on a narrow window |
| Correction | Glue the separator to the path and keep the status whole: `` `&nbsp;· <span data-hash="…">` `` and `[data-journal] [data-hash] { white-space: nowrap; }`. "Changed since recorded" is the longest status and should fit at 360 px (inferred, not rendered) |
| Acceptance criteria | At 360 and 380 px in both themes, no Evidence line starts with "·" and no hash status splits across lines |
| Design system gap | No |

### UXR-20261216-desktop-journal-33: Two lines still join with a bare " · "

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | The Handback heading line `<p class="journey-note">From … · time</p>` in `evidence()`, and the holder line in `holder()` ("V2 implementer · Claude") |
| Issue | b502621's message says every journal line is separated the same way. These two aren't. Neither splits in any render, because both are short ("From First mate (Claude) · 10:36 PM" at 360 px). A longer name would leave "10:36 / PM" |
| Evidence | Read in code. Seen not splitting in `scratchpad/ux4/out/r4-360-fieldnotes-checks.png` |
| Authority | Consistency with -24's correction. DC03 |
| User impact | None today |
| Correction | Route both through `meta()`. In `holder()`, keep the role `title` on the alias span |
| Acceptance criteria | Both lines use the meta spans. Rendering at 360 px with a long alias does not split a time or a name |
| Design system gap | No |

### UXR-20261216-desktop-journal-34: "Matches the record" is said on every file

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Handback Evidence and check file lists |
| Issue | V2's open Handback says "Matches the record" seven times, once per file (`real-v2-open-desktop-midnight.png`). When every file matches, the repetition carries no information. The status that matters, "Changed since recorded" or "Missing", gets lost among the repeats. This came before b502621 and is not caused by it |
| Evidence | Seen in a render: `real-record/screens/real-v2-open-desktop-midnight.png`, `real-v2-open-compact-fieldnotes.png` |
| Authority | Editorial restraint: say a thing once (`editorial-restraint-amendment.md`, `ux-review.md` I) |
| User impact | Extra reading in the panel people open to check the evidence |
| Correction | Show the hash status only on files that don't match. Say once, under the Evidence heading, that the rest match the record ("All files match the record" or "3 of 4 files match the record"). Keep "Not checked" on each file it applies to |
| Acceptance criteria | A Handback whose files all match says so once. One that has a changed file names that file in the attention ink and says nothing on the others |
| Design system gap | No |

### Resolved by b502621

| Finding | Status | Evidence |
|---|---|---|
| -24 follow-up (check lines, decision source, header) | Resolved, seen in renders | Check lines at 380 px: "V2 architecture review (not independent) · / Exit 0 · at 73a1da8 · / reported by First mate (Claude)", where the third review saw "reported by First mate / (Claude)" (`real-v2-open-compact-fieldnotes.png`, b502621 code). Fresh renders at 360 and 380 px in both themes (`scratchpad/ux4/out/r4-*-{top,decision,checks}.png`, rendered line boxes in `out/r4.json`). Header: "On hold · Read only · Latest entries not read · / Last recorded 10:36 PM". Open decision: "Waiting on Architecture Principal · / Reported by First mate (Claude) · Asked 10:36 PM". No line in these starts with "·", and no name or time splits. Residual: -30 when a segment is wider than the column, and -32 and -33 in lines -24 did not name |
| -29 commit copy | Resolved for line selection, seen and simulated | Selecting a whole check line, by `selectAllChildren` and by mouse drag, returns `… at 73a1da8b0392a3210b6afe03a5fa6f9db3cb23ee · …` once, in all four renders. The visible form is still 7 characters. The rule is pinned by a test (it reads `theme.css`). Residual: -31. The real record's check candidates are already 7 characters, so in the real record -29 applies only to V2's "Commit 73a1da8" under Evidence (same `commit()`, so inferred to behave the same). I put a full id on a check to test it |

### Did b502621 break anything else on the journal surface?

| Area | Result | How I know |
|---|---|---|
| Spacing | Nothing changed, read in code | The diff touches no spacing property. I did not compare renders from before and after the change pixel by pixel |
| Line breaking | Better on the four lines, with one new risk (-30) | Renders and measurement, above |
| Selection and copy | Better for line copy. Double-click on the commit and the highlight gap (-31) | Simulated in headless Chromium, renders |
| Dark mode | No regression. The selection gap shows in both themes | `r4-*-midnight-*.png`, `real-v2-open-desktop-midnight.png` |
| Copy text | No string changed. The `text()` helper in the tests now strips spans before matching, which is correct for the new markup | Diff, and all strings read in the renders |
| VoiceOver labels | No accessible name or role changed. The new spans are generic. `user-select` does not affect the accessibility tree. The full commit id is still the accessible text | Read in code. Screen reader behaviour is unverified |
| Tests | `node --test desktop/tests/journal.cjs`: 11 pass, 0 fail | Ran myself at HEAD `81bda6a`, where `workspace/` is identical to b502621 |

Code note, not UX: removing `reporter` left its comment, "A record naming one person as the verifier, written by another, says both.", above `verification()` with a blank line between them (`journal.ts` around line 144). It still describes `verification()`, so it can stay, but drop the blank line.

## Art direction within DC09

No artwork is affected. b502621 changes text wrapping and selection only. The header's boat mark in the Electron captures is unchanged. All AD rows: not tested, as no art is in scope.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Not tested, no art in scope | | |
| AD02 Environmental artwork | Not tested, no art in scope | | |
| AD03 Lighting and color | Not tested, no art in scope | | |
| AD04 Character consistency | Not tested, no art in scope | | |
| AD05 Brand composition | Not tested, no art in scope | | |
| AD06 Visual hierarchy | Not tested, no art in scope | | |
| AD07 Collection coherence | Not tested, no art in scope | | |
| AD08 Customization independence | Not tested, no art in scope | | |

## Craftsmanship checks

The native-equivalent surface is the Electron and headless desktop renderer. No gpui surface is involved. 1440x900 was not rendered: the change affects wrapping, which only shows at narrow widths, and 1180 px renders show single-line meta.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | `real-v2-open-desktop-midnight.png` | 1180 | Midnight | Meta lines, commit `code` | No decorative uppercase or mono. Mono only on commits, paths and commands, which are technical data | |
| DC-A02 | Pass | `r4-380-fieldnotes-top.png`, `real-v2-open-compact-fieldnotes.png` | 380 | Both | Meta lines | Separators end lines, none starts one on the changed lines | -32 for Evidence lines |
| DC-A03 | Not tested | | | | | No crew portraits on this surface | |
| DC-A04 | Pass | `r4-360-midnight-decision.png` | 360 | Both | Open decision | Question, recommendation, options and source wrap in full | |
| DC-A05 | Fail (conditional) | `fix-b502621-independent-architecture-reviewer-claude.png` | 360 and 380 | Both (measured), Midnight (shot) | Check line | A segment wider than the column clips "(not independent)" and scrolls the page sideways | -30, tested fix |
| DC-A06 | Pass | `electron-voyage-compact.png`, `real-v2-open-desktop-midnight.png` | 380, 1180 | Both | Journal | Primary content leads. Nothing added | -34 (repetition) |
| DC-A07 | Not tested | | | | | No selection or resize state changed by b502621 | |
| DC-A08 | Not tested | | | | | Not a consultation surface | |
| DC-A09 | Pass | `real-v2-open-compact-fieldnotes.png` | 380 | Fieldnotes | Check lines | "(not independent)" is kept on each check, and "reported by …" stays whole | -30 is where it fails |
| DC-A10 | Pass with Minor | `r4-*-drag.png`, `r4.json` | 360, 380 | Both | Selection | Theme switch fine. Line copy fixed. Double-click and highlight on commit | -31 |
| DC-A11 | Pass | This record | | | | Independent visual review of the running renderer, headless | |

## Shared component assessment

- Reused: `meta()` for the four line kinds, and the shared `.visually-hidden` and `.journey-note` styles.
- Missing shared components: none.
- Bespoke where a shared one exists: `holder()` and the Handback "From" line still build their own " · " joins (-33).

## Words and composition

- Product terminology: no new strings. Every visible string in the renders reads in Marlotte's words: "Read only", "Last recorded", "Waiting on Architecture Principal", "Reported by First mate (Claude)", "Asked", "(not independent)", "Exit 0", "at 73a1da8", "Matches the record". No Job, Fleet or Classic terms. Internal paths appear only inside the Evidence disclosure, which is the right depth.
- Editorial quality: the changed lines are tight. -34: "Matches the record" said on every file.
- Visual composition: unchanged. The four line kinds now share the same rhythm, and no line starts with a separator. -30 breaks the composition in the long-name case.
- Interaction quality: line copy is now truthful. The highlight and double-click are not (-31).
- Editorial pass: the input shows none for this commit beyond the commit message. The change adds no copy.
- First mate communication: not applicable. First mate is named as a reporter but does not speak on this surface.

## Design decisions

- Existing approved requirements applied: DC03 and DC08 (craftsmanship addendum), and the editorial restraint amendment.
- Proposed refinements (not approved until the owner says so): none. -30 to -34 are routine corrections and stay with the Desktop implementer.
- New decisions needing the owner's approval: none.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Fieldnotes and Midnight in the existing and fresh renders | |
| Widths | Partly | 360 and 380 fresh. 380, 768 and 1180 existing | 1440x900 not rendered (wrapping does not occur there) |
| Interaction states | Partly | Mouse drag, double-click and triple-click selection, simulated in headless Chromium | Hover and focus unchanged by the diff, not re-rendered. Real clipboard not exercised: I did not want to write to the Mac's pasteboard |
| Assembled composition and long content | Yes | V2 record with a held, partial header, an injected open decision and three checker names of increasing length | |
| Visible copy | Yes | Every string in the fresh renders and in `real-v2-open-*` | |
| Contrast | Not rechecked | The diff changes no ink | |
| Keyboard and focus | No | | Unchanged by the diff |
| Names and roles | Read in code | No role or name changes | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | No | | No motion in the change |

Fresh evidence, all in `/private/tmp/claude-501/s/455205057135/scratchpad/ux4/` (the scratchpad can be cleared). Every run used the evidence harness's `chrome-headless-shell` with `headless: true`. No window was shown or focused, and nothing came to the front.

| File | What |
|---|---|
| `render4.cjs` and `render4long.cjs`, output in `out/r4-*.png`, `out/r4.json` and `out/r4long.json` | 360 and 380 px, both themes. The built page at 23:10:21 (b502621) on the V2 view, with variants. Each changed line's text per rendered line, overflow, and the selection probes |
| `measure.cjs` | Segment against column, and `main` scroll width, for three checker names |
| `fixtest.cjs`, with `srcfix/` (a copy of the build plus the -30 rule), output in `out/fix-*.png` | Before and after for -30 |
| `alt.cjs`, output in `alt-*.png` | The -31 alternative against b502621's markup |

## Engineering handoff

1. Fix -30 before merge: in `theme.css`, replace `white-space: nowrap;` in the `:is([data-source], [data-verification], [data-meta]) > span:not([data-free])` rule with `display: inline-block; max-width: 100%; vertical-align: top;`. Add a test with a long checker alias, either a headless overflow check or a pin on the rule.
2. -31: render a long commit as one clipped text node (correction above). Remove the `aria-hidden` and visually hidden pair and the `user-select` rule, and update the two tests that pin the markup.
3. -32: `&nbsp;·` before the hash status, and `nowrap` on `[data-hash]`.
4. -33 and -34 when convenient.
5. Re-render `real-v2-open-compact-*` and a 360 px long-alias case, and ask for a re-check of -30 and -31.

Findings rows to add to `docs/design/reviews/findings.md` when this record is copied to the branch:

| UXR-20261216-desktop-journal-30 | Major | Meta segment overflows and clips "(not independent)" at 360 px | open | Desktop | [Implementation, fourth review](2026-12-16-desktop-journal-implementation-4.md) |
| UXR-20261216-desktop-journal-31 | Minor | Short commit unselectable: highlight gap, double-click empty | open | Desktop | [Implementation, fourth review](2026-12-16-desktop-journal-implementation-4.md) |
| UXR-20261216-desktop-journal-32 | Minor | Evidence lines start with "·" and split the hash status | open | Desktop | [Implementation, fourth review](2026-12-16-desktop-journal-implementation-4.md) |
| UXR-20261216-desktop-journal-33 | Suggestion | Handback "From" and holder lines bypass meta() | open | Desktop | [Implementation, fourth review](2026-12-16-desktop-journal-implementation-4.md) |
| UXR-20261216-desktop-journal-34 | Suggestion | "Matches the record" repeated per file | open | Desktop | [Implementation, fourth review](2026-12-16-desktop-journal-implementation-4.md) |

-24 and -29 stay resolved. -27 stays open with First mate.

## Independence

Subagent dispatched by the implementing Job. I started from the commit, the design sources, the three earlier records and the renders. I saw nothing of the implementer's reasoning beyond the commit message, the change note and the dispatch prompt. I checked render provenance myself from file times and build contents, ran the tests, and made my own renders and probes. The earlier records shaped what I looked for, so this review is independent of the implementer but not of them.

## Resolution

| Finding | Status | Commit |
|---|---|---|
| UXR-20261216-desktop-journal-30 | resolved, confirmed in the re-check | 69284cd |
| UXR-20261216-desktop-journal-31 | resolved, confirmed in the re-check. Selection only; the real clipboard was not exercised | 69284cd |
| UXR-20261216-desktop-journal-32 | resolved, confirmed in the re-check | 69284cd |
| UXR-20261216-desktop-journal-33 | open, Suggestion | none |
| UXR-20261216-desktop-journal-34 | open, Suggestion | none |
| UXR-20261216-desktop-journal-35 | resolved with the re-check's correction: `overflow: clip`, no `vertical-align`, test regex updated. Checked by First mate with the reviewer's own `baseline2.cjs` and `recheck.cjs` on a build staged from e7ed26f: drop 0 px in both themes, drag and double-click give the full id once in all 12 states. Not re-reviewed | e7ed26f |
| UXR-20261216-desktop-journal-36 | resolved with the re-check's correction, `(not&nbsp;independent)`, pinned by a test. Not re-reviewed | e7ed26f |
| UXR-20261216-desktop-journal-27 | open with First mate, a recording practice. No desktop change | none |

## UX review 4, re-check of -30, -31 and -32 (69284cd)

| | |
|---|---|
| Date | 2026-12-16 |
| Record | Addendum to `ux-review-4.md`, as its Engineering handoff item 5 asked |
| Build | Commit `69284cd` on `desktop/d0-d1-journal` (worktree `/private/tmp/claude-501/s/455205057135/scratchpad/wt-desktop`, HEAD, clean). Staged build `/private/tmp/d21-dogfood-PCRlJEGm/real/src`. Its `theme.css` is byte-identical to `git show 69284cd:workspace/design/theme.css` (`cmp`). Its `page.js` has the new `commit()` (`<code data-short title=…>FULL</code>`) and `&nbsp;· <span data-hash`, and no `aria-hidden` commit span |
| Reviewer | `ux-reviewer` subagent, the same one that wrote the fourth review |
| Method | My own probes, all run hidden in the evidence harness's `chrome-headless-shell` (`headless: true`). No window was shown or focused. I didn't run the implementer's `measure.cjs` or `render5.cjs` and relied on nothing they produced. I changed no code and nothing in the worktree. The variant tests below ran on copies of the build in my scratchpad |

### Verdict

Approved with nonblocking refinements. All three findings are resolved. The re-check found one new Minor defect (-35) and one Suggestion (-36). Nothing blocks.

The new Minor defect comes from my own correction for -31. I asked for `vertical-align: bottom`, and on the real page that drops the commit 2 px below the text baseline. My fourth review called the baseline "the same" from a synthetic page. That was wrong for this page.

### Probes

All files are in `/private/tmp/claude-501/s/455205057135/scratchpad/ux4r/`.

| Probe | What it covers |
|---|---|
| `recheck.cjs` → `out/recheck.json` and 60 PNGs | The real V2 record. The first check is run by `architecture-principal`, `architecture-principal-claude` and `independent-architecture-reviewer-claude` (not independent), every candidate and the handback commit are the full 40-character id, and every disclosure is open. Run at 360 and 380 px, in Fieldnotes and Midnight (12 states). For each state: `main` and document scroll width, a forced `scrollLeft` of 500, journal elements past the column, the glyph rects of "(not independent)", the visual lines of each check, Verified and evidence line, the clip geometry of every short commit, its baseline against an inline `<code>` in the same spot, a real mouse drag across the check line, double-clicks at 15, 50 and 90 % of the commit, and selecting the whole check item |
| `baseline.cjs` / `baseline2.cjs` → `out/base-*.json` and `.png` | The shipped commit rule against `overflow: clip; vertical-align: baseline` and against `vertical-align: text-bottom`, on copies of the build (`src-*`). The first check is made independent so a "Verified by … at <commit>" line renders |
| `dragend.cjs` | A drag that ends on a commit closing its line |

### UXR-20261216-desktop-journal-30: resolved

**How I know:** seen at runtime (measured and rendered).

- `main.scrollWidth === main.clientWidth` (360/360 and 380/380) in all 12 states, and the same for the document. A forced `scrollLeft = 500` reads back 0 on both. No journal element ends past the column.
- Every glyph of "(not independent)" lies inside its list item and the viewport in all 12 states. At 360 px with the longest name, the line reads "Independent architecture reviewer / (Claude) (not independent) · / Exit 0 · at 73a1da8 · / reported by First mate (Claude)" (`out/4w-360-fieldnotes-checks.png`, `out/4w-360-midnight-checkline.png`).
- Short segments still break only between segments, and no line in a check, Verified or evidence item starts with "·". The bullet stays on the first line. Segments on one visual line share a glyph top (`segs` in `recheck.json`).
- Read: the test pins the new rule and asserts there's no `nowrap` on it. That is what -30's acceptance asks for ("the rule, or a headless overflow check").

### UXR-20261216-desktop-journal-31: resolved

**How I know:** seen at runtime (real CDP mouse events in headless Chromium). The real clipboard wasn't exercised: I read `getSelection()` only.

- **Drag across a check line:** 12 of 12 states give the full id exactly once, with no stray short form: "… · Exit 0 · at 73a1da8b0392a3210b6afe03a5fa6f9db3cb23ee · reported by First mate (Claude)". Selecting the whole check item also gives it once.
- **Highlight:** the drag highlight now covers the commit in both themes (`out/4w-360-midnight-drag.png`, `out/zoom-drag-fieldnotes.png`). A band about 2 px tall above the commit stays unhighlighted. That is cosmetic and goes with -35.
- **Double-click:** the full 40-character id, at all three points across the commit, in all 12 states. The same holds on the Verified line (`base-*.json`, `verifiedDbl`).
- **Clipped form reads correctly:** the box is 50.73 px wide on check and evidence lines and 46.14 px on the smaller Verified line. The 7th glyph's right edge sits at 50.75 px (0.02 px over, below a device pixel at 2x) and the 8th glyph starts exactly at the edge, so no sliver of an 8th character shows. `text-overflow` is `clip`, so there's no ellipsis. In the zoomed crops (`out/zoom-check.png`, `out/zoom-evidence.png`) the id reads "73a1da8" with no cut glyph. Its font is `ui-monospace, "SF Mono", …`, so `7ch` is exactly 7 glyphs.
- **Observed, not a defect:** where the commit ends its line (the Verified line, "Commit 73a1da8" under Evidence, a check with no "reported by"), a drag that stops on the last visible glyph copies "… at 73a1da8", the 7 characters the person can see (`dragend.cjs`). A drag on to the next line takes the full id. The copy matches what was highlighted, and double-click remains the way to take the whole id.

### UXR-20261216-desktop-journal-32: resolved

**How I know:** seen at runtime, all 7 evidence file lines in all 12 states.

- No evidence line starts with "·". "Matches the record" never splits: it has one client rect in every case.
- "Matches the record" stays with its file as far as the acceptance asks. The `&nbsp;` holds the separator to the last fragment of the path, so the line reads "…/g14-delivery-tests.log ·", and where the path's last fragment and the status don't fit together, the status takes the next line whole: "Matches the record". At 360 px that happens on 5 of 7 lines, and at 380 px on 3 of 7 (`out/4w-360-fieldnotes-checks.png`). It reads as a continuation inside the same item, aligned to the path's indent, and it matches how check lines end a line with "·". I'm not asking for more: forcing the status onto the path's last line would break the path at more arbitrary points.
- The paths themselves still break mid-name ("review/01 / -cargo-test.log"). That predates this work and is outside these findings. -34 (the status repeated on every file) stays open as a Suggestion.

### New findings

#### UXR-20261216-desktop-journal-35: The short commit sits 2 px below the text baseline

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `.development [data-journal] code[data-short] { … overflow: hidden; … vertical-align: bottom; }` (`theme.css`, 69284cd) |
| Issue | An inline block with `overflow: hidden` takes its bottom edge as its baseline. `vertical-align: bottom` then sets that edge on the line box's bottom. The code font is smaller than the line, so the glyphs land 2.02 px lower than an inline `<code>` in the same spot does (measured on check, Verified and evidence lines, both themes and widths). At 2x that is 4 device pixels, and it shows: "Commit 73a1da8" and "at 73a1da8" sit visibly low next to "Branch engine/v2-one-engine", whose code sits on the baseline (`out/zoom-evidence.png`, `out/zoom-check.png`, `out/base-fieldnotes-shipped-verified.png`). It also leaves the unhighlighted band above the commit in a drag. The fourth review's correction for -31 caused this, so the fault is mine |
| Evidence | Seen at runtime and measured: `recheck.json` (`clipDelta` 2.02 against `plainDelta` 0) and `base-shipped.json` |
| Authority | Visual composition (`ux-review.md` I): text in one line shares a baseline. DC-A10: no new visual regression. The fix for -31 introduced this one |
| User impact | Small. The commit looks dropped on every line that shows one |
| Correction | `overflow: clip;` in place of `overflow: hidden;`, and remove `vertical-align: bottom` (so the default, baseline, applies). `overflow: clip` doesn't make the box take its bottom edge as baseline. Tested on a copy of the build (`src-clip`): drop 0.00 px everywhere, the same 7-glyph clip (8th glyph at 50.73 px), and drag and double-click results unchanged. `vertical-align: text-bottom` also measures 0 (`src-textbottom`), but `clip` is the cleaner fix because it removes the cause. Update the test regex that pins `overflow: hidden;` |
| Acceptance criteria | In both themes, a short commit's glyph bottom equals an inline `<code>`'s in the same line (within 0.5 px), on check, Verified and evidence lines. The clip stays at 7 glyphs, and drag and double-click still take the full id once |
| Design system gap | No |

#### UXR-20261216-desktop-journal-36: "(not independent)" can break inside itself

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | The checker segment in `evidence()`: `person(c.ranBy) + ' (not independent)'` |
| Issue | When the checker segment wraps inside itself, the qualifier can split: "Architecture Principal (Claude) (not / independent) ·" at 360 and 380 px (`out/3w-360-fieldnotes-checkline.png`). Every word is visible, so -30's acceptance holds. But the qualifier is the point of the line, and it reads better whole |
| Evidence | Seen at runtime, `recheck.json` `checkLines` for `architecture-principal-claude` |
| Authority | DC08 (the provenance qualifier stays legible), DC03 |
| User impact | Slight. "(not" ends one line and "independent)" starts the next |
| Correction | `' (not&nbsp;independent)'`, so it wraps as a unit: "Architecture Principal (Claude) / (not independent) ·" |
| Acceptance criteria | At 360 px with `architecture-principal-claude`, "(not independent)" sits on one line |
| Design system gap | No |

### Not run

- I didn't run the desktop test suite (`desktop/tests/journal.cjs`). I only read its changes in the diff.
- No screen reader check. VoiceOver behaviour of the clipped commit is unverified. In the DOM, the accessible text is the full id, as before.
- No hover tooltip check. The `title` with the full id is present in the DOM, but headless rendering doesn't show tooltips.
- No real clipboard. Selection text is not proof of what a copy puts on the pasteboard.
