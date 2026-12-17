# UX review: desktop Voyage journal (D1), implementation, third review (real record)

| | |
|---|---|
| Date | 2026-12-16 |
| Stage | `implementation` (third review of the same surface) |
| Owning Job | Desktop implementer, D0/D1 (dispatcher of this review) |
| Build | `desktop/d0-d1-journal` worktree at `/private/tmp/claude-501/s/455205057135/scratchpad/wt-desktop`, commit `7a8c322` ("Show the real record's decisions, names and commits as recorded"), reviewed as `git show 7a8c322` |
| Reviewer | `ux-reviewer` subagent of the implementing Job |
| Input | Dispatch prompt; the diff above; 54 headless renders of the real dogfood record in `.marlotte/crew/evidence/desktop-d1/real-record/screens/` (the dispatch says 36 states; 36 journal states plus 18 Home captures); 6 Electron 45.7.0 hidden-window captures in `real-record/electron/`; the captured views `scratchpad/dogfood/views2/view-*.json`; `render-real.cjs`; earlier records `ux-review-1.md` and `ux-review-2.md` |

**Where this record lives.** The dispatcher asked for it at this evidence path and told me to change nothing in the repository or the worktree. I wrote no row to `docs/design/reviews/findings.md`. The rows to add are under Engineering handoff.

**Classification.** It stays **substantial**. "Decided" is a new section on the page, and the provenance wording it adds sets a pattern that other journal sections will copy.

## Summary

The change does what the real record needed. It shows resolved decisions, reads providers and aliases as names, says who reported an acceptance, lists each commit once and gives the disclosure a hover. It stays read only and claims no verification it lacks. One line is weak: the decided source line. It puts the record's own claim in Marlotte's voice, says "reported" twice, and shows a bare time that reads as the decision time. That fix is a one-line change. The rest are small refinements to wording, wrapping and placement.

## Verdict

Approved with nonblocking refinements

No finding blocks landing. Fix -21 on this branch before the pull request merges. It is the line the dispatcher asked about, and the fix is small.

## Findings

### UXR-20261216-desktop-journal-21: The decided source line speaks the record's claim in Marlotte's voice and shows a time that reads as when it was decided

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Journal, Decided section, `p[data-source]` in `ruling()` (`workspace/components/journal.ts`) |
| Issue | Three problems with one line. (a) The record's free-text account ("owner in chat, reported by First mate") is capitalised and set as the first segment of the muted meta line. That line holds Marlotte's own provenance everywhere else on the page, so the account reads as Marlotte stating who decided, which it cannot know. (b) On a `recorded` entry the line says "reported" twice, with two meanings and two names for the same agent: "Owner in chat, reported by First mate · Reported by First mate (Claude) · 10:38 PM". It reads as a stutter, and the reader has to work out that the first is a claim and the second is the recorder. (c) The time is the entry's `recorded_at` and has no verb. Three of the five rulings were recorded together at 10:36 PM, so the line suggests the owner made all three at 10:36 PM, which the record does not say. The open-decision row on the same page says "Asked" before its time, and the header says "Last recorded". |
| Evidence | `real-shared-desktop-fieldnotes.png`, `real-shared-compact-fieldnotes.png`, `real-shared-lost-tablet-midnight.png` (Decided section); `views2/view-shared-voyage-record.json` (`decided[*].said`, `level`, `at`: three entries at `03:36:24Z`); `journal.ts` `ruling()` |
| Authority | Editorial restraint §10 (system and agent voice are distinct), §7 (quoted records keep their words), §17 (state truthfully); D1 provenance wording settled in `ux-review-1.md` ("Reported by {role}", "Outside Marlotte", "Source unknown") |
| User impact | This line is the only reason to trust the section. As written it blends a claim with Marlotte's provenance and mis-dates the decisions. |
| Correction | Keep the three facts and say what each one is. Quote the account as the record's words, keep the settled provenance segment as it is, and give the time its verb: `“Owner in chat, reported by First mate” · Reported by First mate (Claude) · Recorded 10:38 PM`; `“Owner in chat, reported by First mate” · Outside Marlotte · Recorded 10:36 PM`; with a shared source line (V2): `“Owner in chat, reported by First mate” · Recorded 10:36 PM`. With no account: `Reported by First mate (Claude) · Recorded 10:38 PM`. Use typographic quotes. Capitalising the first letter inside the quotes is fine; change no other character. Do not try to remove the duplicate by matching the free text. With the quotes, the repeated word reads as a quotation followed by its attribution, which is accurate. |
| Acceptance criteria | Renders of the real record show the account in quotes and the time as "Recorded …" on every ruling, in both themes and at 380 px. The test `what was decided is shown from the journal…` asserts the quoted account and the "Recorded" time. |
| Design system gap | No |

### UXR-20261216-desktop-journal-22: The holder line reads a work area as the Engine and names one agent two ways

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Journal step row, `p[data-assignment]` (`person(holder.role)` + `provider()`) |
| Issue | The real record's holder roles are work areas: `engine`, `desktop`, `architecture`. The row reads "Engine · Anthropic", which a person takes as the Engine, Marlotte's service, running on Anthropic. In the same row, step 1 names the holder "First mate · Anthropic" and the reporter "First mate (Claude)", so the page names one agent by its company on one line and by its model on the next. The owner's own words in the record are "Claude First mate" and "Codex First mate". The change made the provider readable ("anthropic" became "Anthropic") and made the split visible. The role collision was already there. |
| Evidence | `real-shared-desktop-fieldnotes.png` steps 1, 2, 5; `real-v2-open-desktop-midnight.png` step 4; `views2` holders: `{"alias": "r1-implementer", "role": "engine", "provider": "anthropic", "harness": "claude-code subagent"}`, `{"alias": "first-mate-claude", "role": "first-mate", …}` |
| Authority | Product terminology, Engine terms, and editorial restraint §5 (Engine names the service); §18 (display names and identities) |
| User impact | A step that looks like it belongs to the Engine, and an agent that seems to have two identities, make the plan harder to read. |
| Correction | Name the holder by its alias when the record has one, in the same `person()` form the check and handback lines already use: "R1 implementer", "Recovery engineer", "Desktop engineer", "First mate (Claude)". Keep the role in the row's `title`. Show the provider only when the alias does not already name one, and use the name the person uses: "Claude" for Anthropic and Claude Code holders, "Codex" for Codex. Fall back to the provider's own name otherwise. Results: "R1 implementer · Claude", "First mate (Claude)". |
| Acceptance criteria | No real-record row reads "Engine · …". Step 1's holder and reporter name the agent the same way. A test pins the alias, provider and fallback cases. |
| Design system gap | No |

### UXR-20261216-desktop-journal-23: "Accepted by Owner" where the page calls the person "you"

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Step row verification line and the "Accepted by …" heading inside Evidence |
| Issue | The page treats `owner` as the reader: "Waiting on you", and the Home row's "waiting on you" count both treat `owner` as the person. The acceptance line names the same person in the third person: "Accepted by Owner · reported by First mate (Claude)". |
| Evidence | `real-shared-desktop-fieldnotes.png` step 1; `real-shared-open-desktop-fieldnotes.png` Evidence heading; `journal.ts` `yours()` |
| Authority | Editorial restraint §9 (direct, consistent system voice) |
| User impact | The owner reads about "Owner" as if it were someone else, on the same page that calls him "you". |
| Correction | Where `acceptedBy` is the owner (same rule as `yours()`), write "Accepted by you · reported by First mate (Claude)" and the heading "Accepted by you". Free-text accounts keep their own words ("Owner in chat"). |
| Acceptance criteria | The real record's step 1 reads "Accepted by you" on the row and in the heading. A test pins it. |
| Design system gap | No |

### UXR-20261216-desktop-journal-24: At compact width the meta lines break inside names and leave separators at line ends and starts

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Ruling `p[data-source]` and step `p[data-verification]` at 380 px |
| Issue | The line breaks wherever the text runs out: "Reported by First / mate (Claude) · 10:38 PM", "16 Dec 2026 / · Reported by Codex · 10:43 PM" (the line starts with the separator), "Outside Marlotte · / 10:36 PM", and on step 1 "Accepted by Owner · reported / by First mate (Claude)". Nothing is clipped, but names split across lines and stray dots make the line hard to scan. The change added the segments that wrap. |
| Evidence | `real-shared-compact-fieldnotes.png`, `real-shared-compact-midnight.png`, `real-shared-hover-compact-midnight.png` |
| Authority | Craftsmanship DC03 (legibility), DC02 (no incidental separators) |
| User impact | At narrow widths, readers stumble over who reported what. |
| Correction | Render each segment as its own span that never wraps internally (`white-space: nowrap`, with `overflow-wrap: anywhere` as a fallback for a segment wider than the column). Lines then break only between segments. Draw the separator so that no line starts with it: either keep it at the end of the earlier segment, or lay the line out with flex `gap` and a pseudo-element separator that is hidden at line starts. Apply the same treatment to the step meta lines. |
| Acceptance criteria | At 380 px in both themes no person or role name is split, and no line starts with "·". |
| Design system gap | No |

### UXR-20261216-desktop-journal-25: One commit appears at two lengths in the same panel

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Handback Evidence list (`commit()`) and Checks list (`candidate.slice(0, 12)`) |
| Issue | The commit fix shows a full id as its first 12 characters. The check lines show the record's 7-character candidate as is. In V2's handback the same commit reads "Commit 73a1da8b0392" under Evidence and "at 73a1da8" under Checks, a few lines apart. The acceptance prose shows "c1877de" and "7c4b2da" at 7. A reader cannot easily see that they are the same commit. The full id is only in a `title`, which keyboard users cannot reach and nobody can select. |
| Evidence | `real-v2-open-desktop-midnight.png` (step 4); `real-shared-open-desktop-fieldnotes.png` (7-character ids throughout) |
| Authority | Craftsmanship DC08 (coherence), DC03 (truncated secondary text reachable by keyboard and pointer) |
| User impact | It is harder to check that what was reviewed is what was handed back, and that comparison is the point of the panel. |
| Correction | Show every commit id on the page at one length. Use 7, git's default short form and the length the record's own text uses. Keep the full id in `title`. Also put the full id in the element's accessible name, for example `aria-label="Commit 73a1da8b0392a3…"`, so it is available without a pointer. |
| Acceptance criteria | In V2's open handback, the Evidence and Checks lines show the same characters for the same commit. A test pins the length. |
| Design system gap | No |

### UXR-20261216-desktop-journal-26: Decided sits above Handoff and grows without limit

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Journal section order; Decided section |
| Issue | The page order is Waiting on you, Plan, Other open decisions, Decided, Handoff. Decided is history. Handoff ("Next: …") looks forward, but a Voyage with a handoff would show it below the history. Decided also lists every resolved decision in the journal, and the host reads up to 5000 entries. The real record's five rulings already take about a third of the desktop page, and a long Voyage would bury the Handoff and the omitted note under it. The section heading, the newest-first order and the ruling layout are right and restrained. |
| Evidence | `journal.ts` `journalHTML` section order; `desktop/journal.cjs` `fold` (`decided` unbounded); `real-shared-desktop-fieldnotes.png` |
| Authority | Editorial restraint §13 (progressive disclosure); craftsmanship DC05 (primary content leads) |
| User impact | On a long Voyage, what happens next falls below everything already decided. |
| Correction | Put Decided last, after Handoff and before the omitted note. Show the three newest rulings. Put the rest behind the page's existing disclosure, `<details><summary>N earlier decisions</summary>`, so nothing is dropped. |
| Acceptance criteria | A fixture with a handoff and more than three rulings renders Handoff above Decided, three rulings, and "N earlier decisions" that opens to the rest. |
| Design system gap | No |

### UXR-20261216-desktop-journal-27: First mate's recorded decisions carry internal codes into the app

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Decided entries as First mate recorded them (record content, not desktop code). Owner: First mate and the crew, not the desktop Job |
| Issue | The person now reads First mate's decision records in the app: "How should the crew build Marlotte in Marlotte (OD1 to OD7)?", "the R1 journal … V2 recorded as external", "See its proposed plan revision 1, journal #34", "No workers dispatched by Codex". The first is the exact coded style the communication contract was written to stop. Plan titles carry codes too ("(A-008)", "(R1)", "(D0, D1)", "(G14)"). The view is right to show the record's words unchanged. |
| Evidence | `real-shared-desktop-fieldnotes.png` (Decided, Plan); `views2/view-shared-voyage-record.json` |
| Authority | First mate communication contract, Plain language (no internal identifiers in person-facing text); `ux-review.md` L |
| User impact | Months later, the record of what the person decided is readable only to whoever remembers the codes. |
| Correction | First mate records questions, resolutions and step titles in plain words, and keeps codes in the refs or the evidence: for example "How should the crew build Marlotte in Marlotte?" with the OD list in a ref. Classic words such as "workers" stay out of Marlotte records. The desktop changes nothing. |
| Acceptance criteria | New decision and step entries recorded after this review contain no decision, finding or amendment codes in their question, resolution or title. |
| Design system gap | No |

### UXR-20261216-desktop-journal-28: Decided is not captured in Electron, and the shared hover is rendered on only one consumer

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | Decided section; `.development .journey summary:hover` (shared) |
| Issue | The Electron captures are viewport-sized ("-full" is 760x1440 and 2360x1640) and end at step 2, so the new section has been seen only in headless Chromium. The hover rule applies to every `.journey` summary, which includes operator rows and the offline journey in `journey.ts`. Only the journal's Evidence summary has a hover render. |
| Evidence | `electron-capture.log` (text ends at "First mate (Clau"), the `electron/*.png` sizes, `render-real.cjs` (hover on `[data-step] details[data-evidence] > summary` only) |
| Authority | `ux-review.md` J (follow shared changes into other consumers); DC09 |
| User impact | None seen. This is a gap in coverage. |
| Correction | Add one Electron capture scrolled to Decided, and one hover render of an operator-row summary, in both themes. |
| Acceptance criteria | Both captures exist and show no regression. |
| Design system gap | No |

### Not new, not in scope

- The breadcrumb reads "A shared Voyage record / Home" and truncates at 380 px. The home shows one Voyage per launch. Both are known, and this change does not make them worse.
- Rows 5 to 10 each repeat "Reported by First mate (Claude)", because the record mixes levels and no shared line applies. That is the settled -13 behaviour. The new name makes each line longer, but the rule is unchanged.
- The step numbers are monospace (UXR-20261216-workspace-16, already open).

### Resolved by this change

- **-20 (hover).** The Evidence summary underlines on hover, offset .2em, with no layout shift, in both themes and at all three widths (`real-shared-hover-*.png`). An underline on a disclosure borrows from links, but the triangle keeps it from reading as navigation. I accept it. Coverage of the other consumers is -28.
- **Reported acceptance.** "Awaiting verification · Accepted by Owner · reported by First mate (Claude)" is truthful and keeps acceptance separate from verification. Only the word "Owner" is open (-23).
- **Commit listed once.** Step 2's handback lists "Commit 87aa41d" once. Only the length is open (-25).
- **Verification and integration.** Nothing on the page claims verification or Marlotte-run work. Every step reads "Reported done" or "Awaiting verification", and checks recorded by First mate are marked "(not independent)". Decided adds no claim of integration. "Outside Marlotte" and the recorder segment stay accurate.

## Art direction within DC09

No artwork is affected. The only marks on screen are the Marlotte brand mark in the title bar and the nav icons, and the change does not touch them.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Not tested: no illustration on the surface | None | None |
| AD02 Environmental artwork | Not tested: none present | None | None |
| AD03 Lighting and color | Not tested: none present | None | None |
| AD04 Character consistency | Not tested: no crew portraits on the surface | None | None |
| AD05 Brand composition | Not tested: title bar mark unchanged by this commit | None | None |
| AD06 Visual hierarchy | Not tested as art; hierarchy is judged under Words and composition | None | None |
| AD07 Collection coherence | Not tested: no collection placement | None | None |
| AD08 Customization independence | Not tested: no pack-dependent art | None | None |

## Craftsmanship checks

These are judged on the desktop app's renders, the native equivalent here: headless Chromium and Electron 45.7.0. The 1440x900 baseline is not available in this set. The widest render is 1180x820, and I note that as a gap.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | `real-shared-desktop-fieldnotes.png`, `real-v2-open-desktop-midnight.png` | 1180 | Both | Decided headings, ruling text, meta | Sentence case; monospace only on commit ids, paths and commands. Step numbers in mono are already open as workspace-16 | None |
| DC-A02 | Pass | `real-shared-hover-*` | 380, 768, 1180 | Both | Evidence summary hover | The underline moves nothing | None |
| DC-A03 | Not tested | | | | | No crew portraits or status on this surface | |
| DC-A04 | Pass | `real-shared-compact-fieldnotes.png` | 380 | Both | Ruling question and resolution | Questions and long resolutions wrap in full; nothing is ellipsized | None |
| DC-A05 | Pass with Minor | `real-shared-compact-*.png` | 380 | Both | Meta lines | No clipping; `render-real.log` overflow 0 on all 36. Names split across lines | -24 |
| DC-A06 | Pass | `real-shared-desktop-*.png`, `real-v2-desktop-*.png` | 1180, 768 | Both | Whole journal | Content leads; no card walls or eyebrows; one rule per section | -26 on order |
| DC-A07 | Not tested | | | | | No workspace on this surface | |
| DC-A08 | Not tested | | | | | No consultation on this surface | |
| DC-A09 | Fail (Minor) | `real-v2-open-desktop-midnight.png` | 1180 | Midnight | Handback evidence and checks | Waiting count and Decided agree (resolved decisions are not counted as waiting). Same commit at two lengths | -25 |
| DC-A10 | Partly | All 36 journal renders | 380, 768, 1180 | Both | Theme, navigation | Both themes hold contrast by eye; nav selection is correct. Keyboard and focus not exercised for this commit; no motion added | -28 |
| DC-A11 | Pass | This record | | | | Independent review of the actual renders | Findings above |

## Shared component assessment

- Reused: the journal's article and row grid (`article:is([data-decision], [data-ruling])`), `p[data-source]` muted meta, section `h2` with rule, `details`/`summary` disclosure, `person()` and `when()`.
- Missing shared components: none.
- Bespoke where a shared one exists: none. The ruling is a cut-down decision row, which is correct.

## Words and composition

- Product terminology: Voyage, Plan, Handback, First mate, Crew, Engine and "Outside Marlotte" are correct, and no Job or Fleet appears in system copy. One collision: a holder role "engine" reads as the Engine (-22). "Decided" is a good one-word heading that pairs with "Waiting on you". Agent text keeps its words ("workers", "Mission" where present) under §10. The crew owns that (-27).
- Editorial quality: The ruling is question, answer, then one meta line, which is the right shape with nothing extra. The meta line is the weak point: claim and provenance blended, "reported" twice, and a time with no verb (-21). "Accepted by Owner" should be "you" (-23).
- Visual composition: Decided matches the decision rows' rhythm and ink: question in strong ink, resolution in body ink, meta muted. It adds nothing ornamental. Placement and length (-26). Compact wrapping (-24).
- Interaction quality: The hover fixes -20. Decided is static text, so it has no new focus stops. A full commit id only in `title` cannot be reached from the keyboard (-25).
- Editorial pass: The input shows the pass by its effect (aliases and providers named, a duplicate commit removed, acceptance attributed). It does not mention the decided meta line.
- First mate communication (L): applies to First mate's recorded text now shown in the app. Its codes and Classic words fail the plain-language rule (-27). The fix belongs to the crew, not the owner and not the desktop Job.

## Design decisions

- Existing approved requirements applied: the D1 provenance grammar from `ux-review-1.md`; editorial restraint §5, §7, §9, §10, §13, §17, §18; DC02, DC03, DC05, DC08; the First mate communication contract.
- Proposed refinements (not approved until the owner says so): none. Every correction above is routine wording or composition and stays with UX (§27).
- New decisions needing the owner's approval: none.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Fieldnotes and Midnight renders of every state | |
| Widths | Partly | 380, 768, 1180 | 1440x900 not rendered |
| Interaction states | Partly | Ready, evidence open, hover, lost, Home | Focus on the new content (none is focusable); hover on operator rows (-28) |
| Assembled composition and long content | Yes | The real record: five long rulings, ten steps, open handbacks with long commands and paths | |
| Visible copy | Yes | Every string in `real-shared-desktop-fieldnotes.png`, `real-shared-open-desktop-fieldnotes.png`, `real-v2-open-desktop-midnight.png`, the compact crops and the Electron captures | |
| Contrast | Partly | By eye in both themes; the change adds no new ink (rulings use `--ink` and the existing muted meta); the suite's contrast test passed in the cited run | No measurement of my own |
| Keyboard and focus | No | | No key-driven test for this commit; nothing new is focusable |
| Names and roles | Partly | `section aria-labelledby="journal-decided"` read in the diff | Not exercised |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | Not applicable | The change adds no motion | |

Tests: I ran none. Cited: `real-record/desktop-suite-final.log` (84 pass, 0 fail) and `check-guidance-final.log` (ok). The new tests read in the diff are "what was decided is shown from the journal…" and "a crew alias and a provider read as names…".

## Engineering handoff

1. Fix -21: quote the account and label the time "Recorded" in `ruling()`. Update the test.
2. Fix -24: wrap meta segments so lines break only between them, on rulings and step meta lines.
3. Fix -22 and -23: holder by alias, provider by the name the person uses, "Accepted by you".
4. Fix -25: one commit-id length on the page; full id in the accessible name.
5. Fix -26: put Decided after Handoff; three newest, the rest behind "N earlier decisions".
6. Re-render the real record (`render-real.cjs`), add the Electron capture and operator hover render for -28, and copy this record into `docs/design/reviews/` on the branch.
7. Send -27 to First mate as a recording practice. It needs no desktop change.
8. Add these rows to `docs/design/reviews/findings.md` and mark -20 resolved:

| UXR-20261216-desktop-journal-21 | Major | Decided source line | open | Desktop | [Implementation, third review](2026-12-16-desktop-journal-implementation-3.md) |
| UXR-20261216-desktop-journal-22 | Minor | Journal holder names | open | Desktop | [Implementation, third review](2026-12-16-desktop-journal-implementation-3.md) |
| UXR-20261216-desktop-journal-23 | Minor | Accepted by you | open | Desktop | [Implementation, third review](2026-12-16-desktop-journal-implementation-3.md) |
| UXR-20261216-desktop-journal-24 | Minor | Journal meta wrapping at compact width | open | Desktop | [Implementation, third review](2026-12-16-desktop-journal-implementation-3.md) |
| UXR-20261216-desktop-journal-25 | Minor | Commit id length | open | Desktop | [Implementation, third review](2026-12-16-desktop-journal-implementation-3.md) |
| UXR-20261216-desktop-journal-26 | Minor | Decided order and length | open | Desktop | [Implementation, third review](2026-12-16-desktop-journal-implementation-3.md) |
| UXR-20261216-desktop-journal-27 | Minor | Codes in recorded decisions | open | First mate | [Implementation, third review](2026-12-16-desktop-journal-implementation-3.md) |
| UXR-20261216-desktop-journal-28 | Minor | Decided and shared hover evidence | open | Desktop | [Implementation, third review](2026-12-16-desktop-journal-implementation-3.md) |

## Independence

Subagent dispatched by the implementing Job. I started from the commit, the design sources, the captured views and the renders. I did not see the implementer's reasoning beyond the commit message and the dispatch prompt's list of changes. I checked each claimed change against the diff and the renders. I read the two earlier records on this surface, both written by `ux-reviewer` subagents. Their findings shaped what I looked for, so this review is independent of the implementer but not of those records.

## Resolution

The reviewed commit `7a8c322` was rebased onto `origin/main` 53b21f3 as `3b8c910`; its tree under `desktop/` and `workspace/` is unchanged.

| Finding | Status | Commit |
|---|---|---|
| UXR-20261216-desktop-journal-20 | resolved, accepted in this review | 3b8c910 |
| UXR-20261216-desktop-journal-21 | resolved, confirmed in the re-check | 1d3d235 |
| UXR-20261216-desktop-journal-22 | resolved, confirmed in the re-check | 1d3d235, 485f43e |
| UXR-20261216-desktop-journal-23 | resolved, confirmed in the re-check | 1d3d235 |
| UXR-20261216-desktop-journal-24 | resolved. The re-check's follow-up is done too: the Handback check lines, an open decision's source and the header now go through `meta()` | 1d3d235, b502621 |
| UXR-20261216-desktop-journal-25 | resolved, confirmed in the re-check | 1d3d235 |
| UXR-20261216-desktop-journal-26 | resolved, confirmed in the re-check. The order after a Handoff is seen only in tests, since the real record has no Handoff | 1d3d235 |
| UXR-20261216-desktop-journal-27 | open with First mate, a recording practice. No desktop change | none |
| UXR-20261216-desktop-journal-28 | resolved, confirmed in the re-check | evidence only |
| UXR-20261216-desktop-journal-29 | resolved: the rule the re-check named, pinned by a test. Selection rechecked in headless Chromium with `check2.cjs`: it gives the full id once. The real clipboard and VoiceOver were not exercised | b502621 |

## Re-check of 485f43e

| | |
|---|---|
| Date | 2026-12-16 |
| Build | `desktop/d0-d1-journal` worktree, `git diff HEAD~2 HEAD` (1d3d235, 485f43e). Rebased onto `origin/main` 53b21f3 |
| Input | Dispatch prompt; the diff; 42 headless renders in `real-record/screens/` (`render-real.log`, overflow 0 and no errors on all 42); Electron 45.7.0 hidden captures in `real-record/electron/` (`electron-capture.log`: `visible=false focused=false` at start and end); operator renders in `real-record/operator/` |
| Ran myself | `node --test desktop/tests/journal.cjs` in the worktree: 10 pass, 0 fail. A headless Chromium selection check of the new commit markup (see -29) |

**Render provenance.** The screens were written 23:04:57 to 23:05:36 and the Electron captures by 23:05:59. 485f43e was committed at 23:06:13. The renders still reflect it: every Anthropic holder reads "· Claude", which only 485f43e produces. I take them as renders of the working tree that became 485f43e. `views2` is the earlier capture at plan Revision 2. The Electron set reads the live record at Revision 3, which has newer decisions and an open decision waiting on Architecture.

**Verdict: Approved with nonblocking refinements.** -21 to -26 and -28 are resolved. -27 is still open with First mate. The -25 fix brings in one small regression, -29, which is Minor and does not block landing.

| Finding | Status | Evidence |
|---|---|---|
| -21 Decided source line | Resolved | Every ruling shows the account in typographic quotes, then the settled provenance segment, then "Recorded <time>". For example `“owner in chat, reported by First mate” · Reported by First mate (Claude) · Recorded 10:38 PM`, `… · Outside Marlotte · Recorded 10:36 PM`, and `“owner in chat, reported by First mate” · Recorded 10:36 PM` under a shared source line in V2. Seen in `real-shared-{compact,desktop}-fieldnotes.png`, `real-decided-hover-compact-midnight.png`, `real-v2-open-desktop-midnight.png` and all four `electron-decided-*.png`. The record's lowercase first letter is kept, which the correction allowed. The test "what was decided…" asserts the quote and "Recorded" |
| -22 Holder names | Resolved | No real-record row reads "Engine · …". Rows read "R1 implementer · Claude", "R1 architecture review · Claude", "Desktop engineer · Claude", "Recovery engineer · Claude", "V2 implementer · Claude", and step 1 reads "First mate (Claude)", the same as its reporter line. The role is in the span's `title` (diff; pinned by `<span title="Engine">R1 implementer</span>`). The tests pin the alias, an alias that names its provider, and an unknown provider. Residual note: an unknown provider shows its raw id ("gemini", lowercase), and a holder with no alias still falls back to its role. Neither appears in the real record, so I am not raising either now |
| -23 Accepted by you | Resolved | The row reads "Awaiting verification · Accepted by you · reported by First mate (Claude)" and the Evidence heading reads "Accepted by you" (`real-shared-desktop-fieldnotes.png` step 1, `real-v2-open-desktop-midnight.png` step 4, `electron-voyage-compact.png`). It uses the same owner rule as `yours()`. Pinned by tests |
| -24 Meta wrapping at compact width | Resolved for the lines it named | At 380 px in both themes, ruling and step-verification lines break only between segments, and every line ends with the separator rather than starting with it: "Awaiting verification · Accepted by you · / reported by First mate (Claude)", "“owner in chat, reported by First mate” · / Reported by First mate (Claude) · Recorded 10:38 PM". Free text wraps inside its own quotes, which is correct ("…16 Dec / 2026” · Reported by Codex · Recorded 10:43 PM"). Residual, not a regression: lines `meta()` was not applied to still split the same way. The check lines inside a Handback read "reported by First mate / (Claude)" (`real-v2-open-compact-fieldnotes.png`), the header reads "Last recorded 10:36 / PM" (same render), and the open-decision line still joins with a bare " · " (read in `decision()`). Recommended follow-up: route those three through `meta()` |
| -25 Commit id length | Resolved, with regression -29 | V2's open Handback shows "Commit 73a1da8" under Evidence and "at 73a1da8" on all three checks (`real-v2-open-desktop-midnight.png`, `real-v2-open-compact-fieldnotes.png`). The full id is in `title` and in a visually hidden span, and the short form is `aria-hidden`. Pinned by tests. The hidden span creates the copy defect in -29 |
| -26 Decided order and length | Resolved | `journalHTML` now renders Decided after Handoff and before the omitted note (diff). Three rulings are shown, with "2 earlier decisions" in the shared disclosure on the headless record (`real-shared-desktop-fieldnotes.png`) and "4 earlier decisions" on the live record (`electron-decided-desktop-midnight.png`). Tests pin the order, the count and the singular. No real-record render has a Handoff or shows the disclosure open, so that order and the opened list were checked in the test and the code only |
| -27 Codes in recorded decisions | Open (First mate) | No desktop change was expected. The entries recorded since the review still carry codes: "Merge PR 31 (R1 journal, …)", "Was the Codex entry #35 (plan Inspector, journal ship-inspector) …", "Architecture decides with K3" (`electron-decided-desktop-midnight.png`) |
| -28 Decided and shared hover evidence | Resolved | `electron-decided-{compact,desktop}-{fieldnotes,midnight}.png` show Decided in real Electron 45.7.0, hidden, in both themes. `journal-operator-{compact,desktop}-{fieldnotes,midnight}-hover.png` show the operator row's "Evidence for returned" summary underlined on hover: same ink, triangle unchanged, nothing shifts (compared with the unhovered "Evidence for passed" row beneath it). `real-decided-hover-*` shows the same hover on the new "N earlier decisions" summary. The offline journey's summary in `journey.ts` is still unrendered on hover. It uses the same rule and has the same structure, so I accept that gap |

### UXR-20261216-desktop-journal-29: Copying a shortened commit pastes the short and full ids run together

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `commit()` in `workspace/components/journal.ts`, wherever a commit id is longer than 7 characters: check lines, the Verified line and Handback Evidence |
| Issue | The fix renders `<span aria-hidden="true">73a1da8</span><span class="visually-hidden">73a1da8b0392…</span>`. `aria-hidden` and `clip-path` don't stop selection, so selecting the line takes both spans' text. The result is `73a1da873a1da8b0392a3210b6afe03a5fa6f9db3cb23ee`, which is not a commit. Before the fix, the same selection gave a valid 12-character prefix. |
| Evidence | Simulated in headless Chromium (the evidence harness's `chrome-headless-shell`) with the exact markup and CSS: `Selection.toString()` of "Exit 0 · at <commit> · reported by First mate" returned `Exit 0 · at 73a1da873a1da8b0392a3210b6afe03a5fa6f9db3cb23ee · reported by First mate`. I did not exercise the real clipboard. Script: `scratchpad/copycheck/check.cjs` |
| Authority | Craftsmanship DC03 (secondary text reachable and usable); DC08 (coherence: the page must not hand out an id that matches nothing) |
| User impact | A person who copies a commit from a check line to look it up gets a string that git rejects. That comparison is the reason the panel exists. |
| Correction | Make the visible short form unselectable so the copy takes the full id: `.development [data-journal] code > [aria-hidden="true"] { user-select: none; }`. In the same harness, this changed the copied text to `… at 73a1da8b0392a3210b6afe03a5fa6f9db3cb23ee · …` (`scratchpad/copycheck/check2.cjs`). The screen reader still hears the full id and the eye still sees 7 characters. |
| Acceptance criteria | Selecting a check line copies the full commit id once, with no short prefix run into it. A test asserts the rule is present, or asserts the selection text in a headless page. |
| Design system gap | No |

### Re-check coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Fieldnotes and Midnight for every state named above | |
| Widths | Partly | 380 and 1180 headless; 380 and 1180 Electron | 768 seen only through the log (overflow 0); 1440x900 not rendered |
| Hover | Yes | Journal Evidence, the new earlier-decisions summary, an operator row | Offline journey summary (accepted above) |
| Keyboard and focus | No | | The "N earlier decisions" summary is new and focusable, but it has no focus render. It is a native `summary` under the shared focus rule (inferred, not seen) |
| Screen reader | No | | The `aria-hidden` and visually hidden commit pair is unverified unless the owner checks it with VoiceOver |
| Copy behaviour | Simulated | Headless Chromium `Selection.toString()` | Real clipboard not exercised |
| Tests | Yes | `node --test desktop/tests/journal.cjs`, 10 pass, 0 fail | Desktop suite and check scripts cited from the `-rebased` logs, not rerun |

Findings rows to change in `docs/design/reviews/findings.md` when this record is copied to the branch: mark -21, -22, -23, -24, -25, -26 and -28 resolved; -27 stays open with First mate; add

| UXR-20261216-desktop-journal-29 | Minor | Commit copy runs short and full ids together | open | Desktop | [Implementation, third review](2026-12-16-desktop-journal-implementation-3.md) |
