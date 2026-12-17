# UX review: desktop Voyage journal (D1), implementation, re-review

| | |
|---|---|
| Date | 2026-12-16 |
| Stage | `implementation` (second review of the same surface) |
| Owning Job | Desktop implementer, D0/D1 (dispatcher of this review) |
| Build | `desktop/d0-d1-journal` worktree at `/private/tmp/claude-501/s/455205057135/scratchpad/wt-desktop`, commit `9f942ba` ("Show the Build Marlotte Voyage journal in the desktop, read only"), reviewed as `git diff 13e35de 9f942ba` |
| Reviewer | `ux-reviewer` subagent of the implementing Job |
| Input | Dispatch prompt; first record `.marlotte/crew/evidence/desktop-d1/ux-review-1.md`; the Job's Resolution under `## Resolution` in the worktree's `docs/design/reviews/2026-12-16-desktop-journal-implementation.md`; diff above; 70 renders in `.marlotte/crew/evidence/desktop-d1/screens/journal-round2/`; render script `scratchpad/render/journal.cjs` and `harness.cjs` (headless Chromium, stubbed bridges); captured views `scratchpad/live/view-ready.json`, `view-lost.json` |

**Where this record lives.** The dispatcher asked for it at this evidence path. The Job's Resolution links the re-review as `docs/design/reviews/2026-12-16-desktop-journal-implementation-2.md`, which does not exist. I did not write to the branch. The owning Job should copy this record there, or fix the link, and add the rows under Engineering handoff.

**Classification.** It stays **substantial**, as the first record classed it.

**Correction to my first record.** Round 1 called the step numbers proportional. They are monospace: `.journey .step-number { font-family: var(--mono) }` is pre-existing shared CSS, already open as UXR-20261216-workspace-16. That finding is not new here and I add no row for it.

## Summary

The fixes are real and well made. All eleven round 1 findings are resolved, and the page now separates reported, awaiting and verified work in both wording and ink, without false attribution in the header. One gap remains in the independence rule: a check *recorded* by the implementer, naming someone else as the runner, still counts as verified and turns the step "Done". The other new findings are small composition and evidence refinements.

## Verdict

Changes required

One Major (UXR-20261216-desktop-journal-12). There are no Blocking findings. Once -12 is fixed and pinned by a test, the rest can land as nonblocking refinements.

## Round 1 findings

| Finding | Status | Evidence |
|---|---|---|
| -1 Verification and provenance asserted on the writer's word (Blocking) | Resolved | `desktop/journal.cjs` `fold` now keeps `source(x)` (level, recorder `who(caller)`, agent, at) for assignment, handback, every check, acceptance, decisions and handoff. `journal.ts:105` excludes a check whose `ranBy` is the holder or the handback author. `journal.ts:113` names the reporter when it differs from the runner. `sharedSource` (`journal.ts:84`) runs over every record and falls back to "Reported by the crew". `journal-ready-desktop-*.png`: the header reads "Reported by the crew", not First mate. Test "provenance" passes. The residual gaps are -12 and -13 |
| -2 "Done" shown for reported work (Major) | Resolved | `status()` returns "Reported done" (quiet) unless a passing independent check exists. `journal-ready-*` step 1 is "Done" in accent, step 2 "Reported done" muted. `journal-mixed-compact-fieldnotes.png` step 2 is "Reported done" |
| -3 Lost and unavailable copy (Major) | Resolved | `journal-lost-desktop-fieldnotes.png`: "**Connection lost.** Showing the journal as of …". `journal-lost-unavailable-compact-midnight.png`: "Couldn’t read the latest journal. Showing it as of 10:14 PM." `journal-unavailable-compact-fieldnotes.png`: "Couldn’t read the journal." Tests pass |
| -4 Conversation route in journal mode (Major) | Resolved | The "Engine journal" route is removed from `development.ts`. `journal-conversations-desktop-midnight.png` and `-compact-fieldnotes.png`: the recipient reads "Crew · Draft only", with no Engine journal |
| -5 Home Voyage entry (Major) | Resolved | `journal-ready-desktop-midnight-home.png`, `-tablet-midnight-home.png`, `-compact-fieldnotes-home.png`: a `[data-voyage-row]` row with the Voyage icon, "Build Marlotte", "1 waiting on you" and a chevron. It shares the `[data-return]` row style, has aria-label "Open Build Marlotte" and is described by its status. The unreachable, loading and empty rows read "Engine not answering", "Reading the journal…" and "No Voyage recorded". Residual: -16 |
| -6 Header and row qualifiers (Minor) | Resolved | Rows read "Engine implementer · Claude" with no branch, and the header has no "Open" |
| -7 Handback checks and refs lines (Minor) | Resolved | `journal-evidence-*`: "Desktop implementer (not independent) · Exit 0 · at 13e35de4f1c2". The command is on its own line. "Branch" and "Commit" are capitalised and the branch is listed once. No orphaned "0" at 380 (`journal-evidence-compact-midnight.png`) |
| -8 Outcome and hash status ink (Minor) | Resolved | `theme.css`: the outcome is in `--ink` at 1em, and changed or missing hashes are in `--attention`. Visible in both themes in `journal-evidence-*`. Residual: -18 |
| -9 Step status colours (Minor) | Resolved | `.phase[data-tone]`: Failed in `--failure`, On hold, Not started and Queued muted (`journal-mixed-*`). The contrast test (≥4.5:1 for attention, failure, muted and primary on the canvas, both themes) passes. The shared change also recolours the operator view, which has no renders (-19) |
| -10 Breadcrumb (Minor) | Resolved | "Build Marlotte / Home". At 380 the path is cut short ("Build Marlotte …"), which is acceptable because the page title shows it in full |
| -11 Evidence coverage (Minor) | Largely resolved | 70 renders cover every state at 380/768/1180 in both themes, a focused Handback, Failed, On hold, Outside Marlotte, Source unknown, Nothing and partial. What is still missing is carried as -19 |

## Findings

### UXR-20261216-desktop-journal-12: A check recorded by the implementer still counts as independent if it names another runner

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Journal step status and verification line (`workspace/components/journal.ts:105` `independent`, `verified`, `status`) |
| Issue | `independent` compares only the claimed runner (`c.ranBy`) with the holder and the handback author. A check *recorded by* the holder or the handback author (`c.by`), claiming `ran_by: architecture-reviewer` and `independent: true`, passes. The step then shows "Done" in accent and "Verified by Architecture reviewer · reported by Engine implementer". The reporter clause discloses this, but the status and its ink still assert verification on the implementer's own word. I set the round 1 rule out too narrowly, and the fix follows it exactly. |
| Evidence | Source, `journal.ts:105–113`. `desktop/tests/journal.cjs` has no case where `by` equals the holder or handback author while `ranBy` is someone else. I made no render of it. The reading is inferred from source |
| Authority | DC08 (independence qualified by provenance, step 1 approved amendment). Charter: accepted is not verified. Dogfood brief: default to the weakest level the record proves |
| User impact | "Done" in accent is the one signal the owner trusts to skip re-checking. An implementer's self-recorded "someone else checked it" would earn it. |
| Correction | Also require `c.by` to differ from `a.holder.role` and from `a.handback?.by`. A check that fails only this test is listed with "(not independent)", like a self-check, and keeps its reporter clause. |
| Acceptance criteria | A test: a check with `by: engine-implementer` (the holder), `ranBy: architecture-reviewer`, `independent: true`, exit 0 yields "Awaiting verification" and "Reported done", and is listed as not independent. The same with `by` equal to the handback author. The existing ready fixture (check recorded by `architecture-reviewer`) still reads "Done". |
| Design system gap | Yes, UXR-20261216-desktop-journal-1 |

### UXR-20261216-desktop-journal-13: The row's source line names only the assignment's recorder

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Journal step row source line (`journal.ts:153`, `source(a ?? s)`) |
| Issue | When no shared line applies (the mixed fixture), each row shows "Reported by First mate", taken from the assignment record alone. It sits directly under "Verification failed · Architecture reviewer", though the reviewer recorded the check and the implementer the handback. Read top to bottom, it attributes the verification line to First mate. |
| Evidence | `journal-mixed-compact-fieldnotes.png` and `journal-mixed-tablet-fieldnotes.png`, steps 1–3 |
| Authority | DC08. Editorial restraint §17 |
| User impact | It misattributes who said a check failed, which is exactly the information the provenance work was meant to carry. |
| Correction | Compute the row's line over the row's own records with the same rule as `sharedSource`: one recorder named, otherwise "Reported by the crew", otherwise omitted. Or attach it to the assignment line ("Engine implementer · Claude · assigned by First mate") so it cannot read as covering the check. |
| Acceptance criteria | A mixed-mode render where the row's line names no one who did not record the check and handback, or sits on the assignment line. A test pins it. |
| Design system gap | Yes, UXR-20261216-desktop-journal-1 |

### UXR-20261216-desktop-journal-14: At 768 the status drops below all the metadata

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Journal step row at tablet width (`theme.css:2106`, `@media (max-width: 48em)`) |
| Issue | The breakpoint is inclusive of 768, so on a column wide enough to hold it the status stacks under the holder, verification and source lines, as the fourth or fifth line, separated by extra space. At 380 that order is acceptable. At 768 the status, the row's most important fact, is the last thing read. |
| Evidence | `journal-evidence-tablet-midnight.png`, `journal-mixed-tablet-fieldnotes.png` |
| Authority | DC-A05 (hierarchy), DC-A10 (narrow widths). Desktop step-row language (status trails the title) |
| User impact | Scanning a plan for what failed or waits means reading every line of every row. |
| Correction | Lower the breakpoint so 768 keeps the trailing status, for example `max-width: 40em`. When it does stack, put it directly after the title, before the metadata. |
| Acceptance criteria | The 768 renders show the status trailing at the right. The 380 renders show it right under the title. |
| Design system gap | No |

### UXR-20261216-desktop-journal-15: The partial-read notice sits at the very bottom

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Journal page footnote (`journal.ts:231`), partial read (`desktop/journal.cjs:86–87`) |
| Issue | Entries are paged oldest-first up to 5000, so a partial read drops the **newest** entries, and every status on the page may be stale. The page says so only in a footnote after the Handoff: "Some entries aren’t shown here. The Engine’s journal has them all." |
| Evidence | `journal-partial-*` renders. Source as cited |
| Authority | Editorial restraint §17 (distinguish states truthfully), §11 (place information where it is needed) |
| User impact | The owner can act on a stale "Waiting on you" or "Done" without knowing that newer entries were not read. |
| Correction | When `partial`, add it to the header meta, e.g. "Latest entries not read", in attention ink. Keep the footnote for `omitted` (malformed entries refused), reworded to say what was left out: "Some entries couldn’t be read and aren’t shown." |
| Acceptance criteria | A partial render shows the qualifier in the header. An omitted-only render keeps the footnote. |
| Design system gap | No |

### UXR-20261216-desktop-journal-16: Double rule under the Voyages heading on Home

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Home, Voyages section (`[data-voyage-row]` shared row style, `theme.css:1364`) |
| Issue | The section heading's rule and the row's own top border sit about 24px apart, which makes two parallel hairlines. Pages, beside it, has one. |
| Evidence | `journal-empty-desktop-fieldnotes-home.png`, `journal-ready-tablet-midnight-home.png`, `journal-ready-desktop-midnight-home.png` |
| Authority | DC-A03 (container discipline). Editorial restraint §13 (no redundant containers) |
| User impact | Visual noise on the first screen. |
| Correction | Drop the row's top border when it directly follows a section heading's rule, or drop the heading's rule in this section. |
| Acceptance criteria | Home renders show one rule between "Voyages" and the row, in both themes. |
| Design system gap | No |

### UXR-20261216-desktop-journal-17: "Asked" with no time

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Decision line (`journal.ts:172`) |
| Issue | `'Asked ' + when(d.at)` renders "Asked " with nothing after it when the decision has no time. |
| Evidence | Source only. No render shows it |
| Authority | Editorial restraint §5 |
| User impact | A dangling word. |
| Correction | Omit the clause when `when(d.at)` is empty. |
| Acceptance criteria | A test with no `at` shows no "Asked". |
| Design system gap | No |

### UXR-20261216-desktop-journal-18: The hash separator takes the attention ink

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Recorded-file hash status (`theme.css`, `[data-hash]::before { content: "· " }`) |
| Issue | The "·" is drawn by the hash element's `::before`, so for changed or missing files the separator is amber too, and the colour starts one glyph early. |
| Evidence | `journal-evidence-*` renders with Changed/Missing |
| Authority | DC-A04 (colour carries meaning, not decoration) |
| User impact | Slight. |
| Correction | Give the `::before` `color: var(--muted)`, or move the separator outside the element. |
| Acceptance criteria | Changed renders show a muted separator before amber text. |
| Design system gap | No |

### UXR-20261216-desktop-journal-19: Remaining evidence gaps

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | Journal and operator view |
| Issue | (a) The `long` fixture sets a long command and outcome on step 2 but never opens that disclosure, so long-content wrapping in the Handback was not rendered. (b) The shared `.phase[data-tone]` change recolours the operator view, and no operator renders were supplied. (c) No hover state. (d) All renders are headless Chromium with stubbed bridges, not Electron 45.7.0. |
| Evidence | `scratchpad/render/journal.cjs` (`long` case). The render set |
| Authority | `ux-review.md`, assembled composition and long content. DC-A10 |
| User impact | Unseen layouts can ship broken. |
| Correction | Render `long` with that Handback open at 380 and 1180 in both themes. Render the operator view with failed, stopped, unknown and quiet phases. Add one hover render of a step row and the Home row. One Electron capture of the ready journal when it is allowed. |
| Acceptance criteria | Those renders are in the evidence folder and show no overflow or tone regression. |
| Design system gap | Yes, UXR-20261216-desktop-journal-11 |

## Art direction within DC09

No artwork is in scope. The surface uses the existing Voyage, conversation and chevron icons and the existing brand mark, unchanged. No collection, reference or placement changes.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Not tested: no artwork affected | None | None |
| AD02 Environmental artwork | Not tested: no artwork affected | None | None |
| AD03 Lighting and color | Not tested: no artwork affected | None | None |
| AD04 Character consistency | Not tested: no artwork affected | None | None |
| AD05 Brand composition | Not tested: no artwork affected. The brand mark is unchanged in the header | None | None |
| AD06 Visual hierarchy | Not tested: no artwork affected | None | None |
| AD07 Collection coherence | Not tested: no artwork affected | None | None |
| AD08 Customization independence | Not tested: no artwork affected | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass, with a correction to my first record | `journal-long-desktop-fieldnotes.png` (cropped) | 1180 | Fieldnotes | Step numbers | Monospace step numbers are pre-existing shared CSS, open as UXR-20261216-workspace-16 | Tracked there |
| DC-A02 | Pass | `journal-ready-*`, `journal-evidence-*` | 380, 768, 1180 | Both | Row spacing, Handback | None | None |
| DC-A03 | Fail (minor) | `journal-*-home.png` | 768, 1180 | Both | Home Voyages section | -16 | Single rule |
| DC-A04 | Pass, one nit | `journal-mixed-*`, `journal-evidence-*` | All | Both | `.phase` tones, hash ink | -18 | Muted separator |
| DC-A05 | Fail (minor) | `journal-evidence-tablet-midnight.png` | 768 | Midnight | Step status position | -14 | Breakpoint and order |
| DC-A06 | Pass | `journal-evidence-*` (focused Handback) | 1180 | Both | Disclosure focus ring | None | None |
| DC-A07 | Pass | `journal-lost-*`, `journal-unreachable-*`, `journal-loading-*`, `journal-empty-*` | All | Both | State copy | None | None |
| DC-A08 | Pass | All | All | Both | Product terms | None | None |
| DC-A09 | Not tested | None | None | None | Motion | No motion was added | None |
| DC-A10 | Partly tested | `journal-*-compact-*` | 380 | Both | Long content, narrow width | Long Handback not rendered open | -19 |
| DC-A11 | Not tested | None | None | None | Hover | No hover render | -19 |

## Shared component assessment

- Reused: the `[data-return]` row style for the Home Voyage row; `.journey` step rows and disclosures; the `.phase` status; existing icons.
- Missing shared components: None.
- Bespoke where a shared one exists: None. The new `.phase[data-tone]` rules are shared and affect the operator view (-19 b).

## Words and composition

- Product terminology: Voyage, Handback, Handoff, First mate, Crew and Engine are used correctly. No Job or Fleet. "Outside Marlotte" and "Source unknown" are clear. No findings.
- Editorial quality: Restrained. Round 1's redundant qualifiers are gone. The lost and unavailable lines are accurate and short. Findings -15 (placement of the partial notice) and -17.
- Visual composition: The hierarchy reads well at 380 and 1180. Findings -14 (768 status) and -16 (double rule).
- Interaction quality: The Home row is a single button with a status description. Disclosure, focus and scroll are kept across refresh (source). No findings beyond the hover evidence gap.
- Editorial pass: the Resolution lists the wording changes made for -3, -5, -6, -7 and -10. The renders confirm them.

## Design decisions

- Existing approved requirements applied: DC08 provenance and independence; the desktop step-row language; editorial restraint §5, §11, §13 and §17; the read-only journal of the dogfood brief.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None. Everything here is routine wording, layout or a rule correction within DC08 (§27).

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Renders | None |
| Widths | 380, 768, 1180 | Renders | Window resize behaviour in Electron |
| Interaction states | Focus on Handback, Home row, loading, empty, lost, unavailable, unreachable, partial | Renders | Hover (-19) |
| Assembled composition and long content | Ready, evidence, mixed and long pages, Home | Renders | Long Handback opened (-19 a) |
| Visible copy | Every string on the renders I viewed | Read on renders | None |
| Contrast | Attention, failure, muted and primary against the canvas, both themes | `desktop/tests/journal.cjs` contrast test (passes) | No measurement of the renders themselves |
| Keyboard and focus | Focus ring on the Handback disclosure. Focus kept across refresh in source | Render, source | No keyboard walk-through: no test and no live run |
| Names and roles | Home row aria-label and aria-describedby | Source | Accessibility tree not inspected |
| Screen reader | No | None | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | None | Unavailable: not honoured yet |
| Reduce Motion | Not applicable | None | No motion was added |

Tests run: `cd /private/tmp/claude-501/s/455205057135/scratchpad/wt-desktop && node --test desktop/tests/journal.cjs`, result 8 passed, 0 failed (about 0.93 s). I made no renders, opened no window and connected to no Engine.

## Engineering handoff

1. Fix -12 in `journal.ts` `independent`: also require `c.by` to differ from the holder and the handback author. Add the two tests under its acceptance criteria.
2. Fix -13: compute the row's source line over the row's records, or move it onto the assignment line.
3. Fix -14 (breakpoint and order), -15 (partial qualifier in the header) and -16 (single rule on Home).
4. Optionally fix -17 and -18.
5. Produce the -19 renders: the long Handback open, the operator view's tones, hover. Add one Electron capture when allowed.
6. Copy this record to `docs/design/reviews/2026-12-16-desktop-journal-implementation-2.md` (the path your Resolution links). Add these rows to `docs/design/reviews/findings.md`, and mark -1 to -10 resolved and -11 resolved with its remainder carried by -19:

```
| UXR-20261216-desktop-journal-12 | Major | Journal check independence: recorder | open | Desktop | [Implementation, re-review](2026-12-16-desktop-journal-implementation-2.md) |
| UXR-20261216-desktop-journal-13 | Minor | Journal row source line | open | Desktop | [Implementation, re-review](2026-12-16-desktop-journal-implementation-2.md) |
| UXR-20261216-desktop-journal-14 | Minor | Journal step status at 768 | open | Desktop | [Implementation, re-review](2026-12-16-desktop-journal-implementation-2.md) |
| UXR-20261216-desktop-journal-15 | Minor | Journal partial-read notice | open | Desktop | [Implementation, re-review](2026-12-16-desktop-journal-implementation-2.md) |
| UXR-20261216-desktop-journal-16 | Minor | Home Voyages double rule | open | Desktop | [Implementation, re-review](2026-12-16-desktop-journal-implementation-2.md) |
| UXR-20261216-desktop-journal-17 | Suggestion | Journal decision time | open | Desktop | [Implementation, re-review](2026-12-16-desktop-journal-implementation-2.md) |
| UXR-20261216-desktop-journal-18 | Suggestion | Journal hash separator ink | open | Desktop | [Implementation, re-review](2026-12-16-desktop-journal-implementation-2.md) |
| UXR-20261216-desktop-journal-19 | Minor | Journal and operator evidence gaps | open | Desktop | [Implementation, re-review](2026-12-16-desktop-journal-implementation-2.md) |
```

7. Ask for a re-review of -12 at least. The others can be confirmed from renders.

## Independence

`ux-reviewer` subagent, dispatched by the implementing Job (`ux-review-workflow.md`, Dispatch). I started from the change, the contracts, the renders and my own first record. I saw the Job's written Resolution claims but not its working conversation or reasoning, and I checked each claim against the diff and the renders rather than taking it on trust. I ran the tests myself.

## Resolution

See [Resolution (implementer)](#resolution-implementer) at the end, after the re-check.

## Re-check of aad72d4

| | |
|---|---|
| Date | 2026-12-16 |
| Build | commit `aad72d4` ("Hold journal independence to who recorded a check, and fix the re-review's layout findings"), reviewed as `git diff 9f942ba aad72d4` (`workspace/components/journal.ts`, `workspace/design/theme.css`, `desktop/tests/journal.cjs`) |
| Input | 88 renders in `.marlotte/crew/evidence/desktop-d1/screens/journal-round3/`, including the new `long-open-*`, `hover-*` and `operator-*` groups. Render script `render-journal.cjs` and `render-harness.cjs` in the evidence folder |
| Test run | `cd /private/tmp/claude-501/s/455205057135/scratchpad/wt-desktop && node --test desktop/tests/journal.cjs`: 8 passed, 0 failed (about 0.94 s) |

I did not run the Job's desktop subset, tsc, check-guidance or its mutation test. Those results are its own claims. I made no renders, opened no window, connected to no Engine and changed nothing in the worktree.

### Verdict

Approved with nonblocking refinements

-12 to -19 are resolved. One new Suggestion (-20) remains, and it does not hold the change.

### Findings -12 to -19

| Finding | Status | Evidence |
|---|---|---|
| -12 Recorder counted for independence (Major) | Resolved | `journal.ts`: `independent` is now `c.independent && ![c.ranBy, c.by].some(x => x === a.holder.role \|\| x === a.handback?.by)`. The new loop in the test "done is only done when an independent check passed" covers two cases: a check recorded by the holder, and one recorded by the handback author. Both claim Architecture reviewer as the runner, and both must read "(not independent)", have no "Verified by", and read "Reported done" with the quiet tone. It passes in my run. The ready fixture (check recorded by First mate, who is neither) still reads "Done" (`journal-ready-*`, `journal-hover-desktop-fieldnotes.png`) |
| -13 Row source line (Minor) | Resolved | The line is now "Assignment reported by First mate", directly under the assignment line and above the verification line (`journal-mixed-compact-fieldnotes.png`, `journal-mixed-tablet-midnight.png`). It can no longer be read as covering the check. A step without an assignment keeps "Outside Marlotte" |
| -14 Status at 768 (Minor) | Resolved | The breakpoint is now `max-width: 40em`. `journal-mixed-tablet-midnight.png` shows Failed, Reported done, On hold and Not started trailing at the right. At 380 the status follows the title directly (`journal-mixed-compact-fieldnotes.png`, `journal-long-open-compact-midnight.png`), via `display: contents` on the text column. That works on a plain `div` with no role. I did not inspect the accessibility tree |
| -15 Partial notice (Minor) | Resolved | The header meta reads "Read only · Reported by the crew · Latest entries not read · Last recorded 9:52 PM" (`journal-long-open-compact-midnight.png`). The footnote is now only for `omitted`. Both are pinned by tests. It is in muted ink rather than attention ink. I accept that: the acceptance criterion asked only for placement |
| -16 Double rule on Home (Minor) | Resolved | `journal-hover-desktop-midnight-home.png`: one rule under "Voyages", and the row has no top border |
| -17 "Asked" with no time (Suggestion) | Resolved | The clause is omitted when there is no time. Test added |
| -18 Hash separator ink (Suggestion) | Resolved | The "·" is now text outside the hash span. In `journal-long-open-compact-midnight.png` it is muted, before the amber "Changed since recorded" and "Missing" |
| -19 Evidence gaps (Minor) | Resolved, with a known limit | (a) `journal-long-open-*`: the long outcome, the long command and a long URL wrap inside the column at 380, with no overflow. (b) `journal-operator-*`: all 12 phases. Failed and Stopped are in failure ink, Unconfirmed in attention ink, Start authorized and Passed in accent, and the rest muted. Nothing regressed. (c) `journal-hover-*`: the Home row fills on hover. (d) The renders are still headless Chromium, not Electron 45.7.0, and screen reader behaviour is unverified. Both are recorded limits, not open defects |

### New finding

#### UXR-20261216-desktop-journal-20: The Handback summary has no visible hover state

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | `.journey summary` disclosure (shared step-row style, `theme.css:1790`) |
| Issue | The only hover affordance is `cursor: pointer`, which no screenshot can show. `journal-hover-desktop-fieldnotes.png` hovers the first Handback summary and it looks the same as the second. The Home row next to it does show a hover fill. |
| Evidence | `journal-hover-desktop-fieldnotes.png`, `journal-hover-compact-*`. `theme.css:1790` |
| Authority | DC-A11 (interactive states visible) |
| User impact | Small. The accent label and triangle already read as interactive. |
| Correction | Give the shared `.journey summary:hover` a light underline or ink change. It lives in the shared journey style, so it also affects the operator and approved step rows. Make the change there, not as a journal-only rule. |
| Acceptance criteria | A hover render shows a visible difference on the hovered summary in both themes. |
| Design system gap | No |

### Not new, not in scope

The operator view says "Read-only" where the journal says "Read only", and its breadcrumb reads "Voyage / Home". Both predate this change, and I add no finding for them.

### Craftsmanship rows that changed

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A03 | Pass | `journal-hover-desktop-midnight-home.png` | 1180 | Midnight | Home Voyages section | -16 resolved | None |
| DC-A04 | Pass | `journal-long-open-compact-midnight.png`, `journal-operator-desktop-fieldnotes.png` | 380, 1180 | Both | Hash ink, `.phase` tones in journal and operator | -18 resolved | None |
| DC-A05 | Pass | `journal-mixed-tablet-midnight.png`, `journal-mixed-compact-fieldnotes.png` | 768, 380 | Both | Step status position | -14 resolved | None |
| DC-A10 | Pass | `journal-long-open-*` | 380, 768, 1180 | Both | Long outcome, command, URL | -19 (a) resolved | None |
| DC-A11 | Pass with a Suggestion | `journal-hover-*` | 380, 1180 | Both | Home row hover; Handback summary hover | -20 | Shared summary hover |

### findings.md rows

Mark -12 to -19 resolved (commit `aad72d4`) and add:

```
| UXR-20261216-desktop-journal-20 | Suggestion | Journey summary hover state (shared) | open | Desktop | [Implementation, re-review](2026-12-16-desktop-journal-implementation-2.md) |
```

## Resolution (implementer)

| Finding | Status | Commit |
|---|---|---|
| UXR-20261216-desktop-journal-12 | resolved, confirmed in the re-check | aad72d4 |
| UXR-20261216-desktop-journal-13 | resolved, confirmed in the re-check | aad72d4 |
| UXR-20261216-desktop-journal-14 | resolved, confirmed in the re-check | aad72d4 |
| UXR-20261216-desktop-journal-15 | resolved, confirmed in the re-check | aad72d4 |
| UXR-20261216-desktop-journal-16 | resolved, confirmed in the re-check | aad72d4 |
| UXR-20261216-desktop-journal-17 | resolved, confirmed in the re-check | aad72d4 |
| UXR-20261216-desktop-journal-18 | resolved, confirmed in the re-check | aad72d4 |
| UXR-20261216-desktop-journal-19 | resolved, confirmed in the re-check. The renders are still headless Chromium, and screen-reader behaviour is unverified; both are carried in the change note. | aad72d4 and the round 3 renders |
| UXR-20261216-desktop-journal-20 | open. This Suggestion belongs in the shared `.journey` summary style, which the operator view also uses, so it is left for a change that re-renders both surfaces. | — |
