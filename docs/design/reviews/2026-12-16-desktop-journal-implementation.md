# UX review: desktop Voyage journal (D1), implementation

| | |
|---|---|
| Date | 2026-12-16 |
| Stage | `implementation` |
| Owning Job | Desktop implementer, D0/D1 (dispatcher of this review) |
| Build | `desktop/d0-d1-journal` worktree at `/private/tmp/claude-501/s/455205057135/scratchpad/wt-desktop`, HEAD `13e35de` plus uncommitted D1 changes (diff `scratchpad/review/d1.diff`: `desktop/journal.cjs`, `desktop/tests/journal.cjs`, `workspace/components/journal.ts`, edits to `desktop/main.cjs`, `desktop/package.mjs`, `desktop/inspection-preload.cjs`, `workspace/browser/development.ts`, `workspace/design/theme.css`) |
| Reviewer | `ux-reviewer` subagent of the implementing Job |
| Input | Dispatch prompt; diff above; 32 renders in `.marlotte/crew/evidence/desktop-d1/screens/journal/`; `journal-live.log`; render script `scratchpad/render/journal.cjs` and `harness.cjs`; captured views `scratchpad/live/view-ready.json`, `view-lost.json` |

**Where this record lives.** The dispatcher asked for it at this evidence path. `ux-review.md` says the record belongs at `docs/design/reviews/2026-12-16-desktop-journal-implementation.md` on the change's branch, with one row per finding in `docs/design/reviews/findings.md`. I did not write to the branch. The owning Job should copy this record there and add the rows listed under Engineering handoff.

**Classification.** This is **substantial**: a new user-facing surface, plus new presentation patterns (integration-level source line, recorded-file hash status, read-only decision list). No proposal review record exists in `docs/design/reviews/`. The UX Principal brief `.marlotte/crew/briefs/dogfood-ux.md` served as the proposal, but it is working-role context, not authority, and was never independently reviewed. This review covers the proposal-level wording too: §27 makes routine wording mine to settle, and I settle it under Words and composition.

## Summary

The view's direction is right and mostly well made. It is read only, restrained, and close to the approved desktop step-row language. Empty, unreachable, loading and lost states are honest, and it never shows "Run in Marlotte" or "Passed". The one defect that undermines its purpose is the strongest claim on the page, "Verified by …". The view shows it on the writer's word, with no recorder and no independence check, while a page-wide "Reported by First mate" line attributes records First mate did not write. Several Major corrections to state wording and the Home entry follow.

## Verdict

Changes required

## Findings

### UXR-20261216-desktop-journal-1: Verification and its provenance are asserted on the writer's word

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Journal step row verification line, journal header source line (`workspace/components/journal.ts` `verification`, `journalHTML` shared source; `desktop/journal.cjs` `fold`) |
| Issue | (a) "Verified by Architecture reviewer at 6e6a5201a2b3" rests only on the verification body's own `independent: true` and `run_by` fields. `fold` drops the verification record's `caller`, `level` and `trust`, so the view cannot say who recorded the check. Any socket caller can write a verification naming any verifier: `journal.cjs` header says the Engine grants every socket caller all permissions. (b) The view counts a check as independent even when `run_by` equals the assignment holder or the handback author, as long as the flag says so. (c) The header "Reported by First mate" is computed from plan, assignment and decision sources only (`sources` in `journalHTML`). Handback, verification and acceptance records are left out, so the page attributes to First mate records written by `engine-implementer`, `desktop-implementer` and `architecture-reviewer` (`view-ready.json`). |
| Evidence | `journal-ready-desktop-*.png` step 1. `d1.diff` lines 156–163 (checks lack `source(v)`), 701–707 (`verification`), 788–791 (shared source). `view-ready.json`: handbacks by engine-implementer and desktop-implementer under a header saying First mate. |
| Authority | DC08 (independence qualified by provenance, step 1 approved amendment). Charter: accepted is not verified. Editorial restraint §17 (distinguish states truthfully). Dogfood brief rule: default to the weakest level the record proves |
| User impact | "Verified" is the one signal the owner uses to tell accepted work from checked work. A self-written or misattributed check would read as independent verification, and the header tells him who reported it, which is false. |
| Correction | Carry `source(v)` (caller, level) for every verification, and for acceptance and handback, through `fold`. Count a check as independent only when `independent` is true **and** `run_by` differs from the assignment holder's role and the handback author. When the recorder differs from the named verifier, say so on the verification line, e.g. "Verified by Architecture reviewer · reported by First mate". Compute the shared source over every record the page shows. When those differ, as they normally will, the shared line states the level and not a person: "Reported by the crew" when every caller is an agent, otherwise per-row lines. |
| Acceptance criteria | Tests and renders: (1) a verification recorded by `agent:first-mate` with `run_by: architecture-reviewer` shows the reporter; (2) a verification with `independent: true` and `run_by` equal to the holder reads "Awaiting verification" and lists the check as "(not independent)"; (3) the ready fixture's header no longer names First mate for implementers' handbacks. |
| Design system gap | No |

### UXR-20261216-desktop-journal-2: A reported "Done" looks the same as a verified "Done"

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Step row trailing status |
| Issue | Step 2 "Fix the evidence inspector and approval intent" reads "Done" in the accent colour, identical to step 1, which has an independent verification and an acceptance. The qualifier "Awaiting verification" sits on a muted secondary line. The trailing slot is what a person scans. |
| Evidence | `journal-ready-desktop-midnight.png`, `-fieldnotes.png`, compact renders, steps 1 and 2 |
| Authority | Editorial restraint §17 (do not manufacture progress). Charter: accepted is not verified. Dogfood brief risk "Implied progress" |
| User impact | Scanning the right edge, the owner counts two finished steps when one is only reported finished. |
| Correction | When the plan says `done` and no independent passing check exists, the trailing status reads "Reported done" in muted ink, not accent. Keep "Done" in accent only with a passing independent verification (after finding 1's rule). Leave other statuses as they are. |
| Acceptance criteria | Ready render: step 1 "Done", step 2 "Reported done", visibly different. A test pins both. |
| Design system gap | No |

### UXR-20261216-desktop-journal-3: "Connection lost" is shown when the reply could not be read

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Lost banner and Home status; unavailable state |
| Issue | `open()` keeps the last view with `lost: 'unreachable' \| 'unavailable'`, but `journalHTML` and `journalStatus` print "Connection lost" for both. A malformed entry, a swapped receipt or a changed CLI pin is not a lost connection. The never-read unavailable state says "The Engine's reply couldn't be read. Nothing is shown." That blames the Engine when the cause may be the app's own pinned CLI, and "Nothing is shown" repeats what the empty page already shows. |
| Evidence | `d1.diff` 245–246, 774, 784, 792; `journal-unavailable-*.png` |
| Authority | §17 (errors name the actual problem; distinguish states truthfully). §5 (keep Engine connectivity distinct from local state) |
| User impact | He would wait for a connection that is fine, or restart an Engine that is not at fault. |
| Correction | Lost + unreachable: keep "Connection lost. Showing the journal as of {time}." Lost + unavailable: "Couldn't read the latest journal. Showing it as of {time}." Never-read unavailable: "Couldn't read the journal." Home status: "Couldn't read the journal". |
| Acceptance criteria | Renders of lost-unavailable and unavailable in both themes; tests pin each string to its reason. |
| Design system gap | No |

### UXR-20261216-desktop-journal-4: The conversation recipient becomes "Engine journal"

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Conversations page in journal mode (`workspace/browser/development.ts` route, `workspace/components/turn.ts` `composerBar`, `thread`) |
| Issue | Journal mode sets the conversation route to "Engine journal · Read only". `turn.ts` uses the route's first part as the recipient, so the composer would read "Message Engine journal" with recipient "Engine journal", and the empty thread would be headed "Message Engine journal". The journal is a record, not something you message. Read in source; not rendered. |
| Evidence | `d1.diff` line 565; `turn.ts` 51–55, 128. No render of Conversations in journal mode was supplied. |
| Authority | product-terminology.md (step 1): the Engine is infrastructure, not a crew member or conversation partner; §4 |
| User impact | A wrong concept on a sibling page of the same build: it invites him to "message" the journal. |
| Correction | Keep the operator mode's route ("Crew · Draft only") in journal mode, or whatever route the drafts-only conversation already uses. The journal view needs no route of its own. |
| Acceptance criteria | Render of Conversations in journal mode, both themes, showing a crew recipient and no "Engine journal". |
| Design system gap | No |

### UXR-20261216-desktop-journal-5: The Home entry buries the Voyage and collides "Open" with "Open Voyage"

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Home, Voyages column (goal, entry button, status) |
| Issue | The Voyages column stacks the title "Build Marlotte" as plain text, then an indented, muted "Open Voyage" button that barely reads as a control, then "Open · 1 waiting on you" in muted text below the button. The status word "Open" sits directly under the action "Open Voyage". The one thing that needs him, "1 waiting on you", is the weakest text in the column. The Conversations row above on the same page uses the established row pattern (icon, title, secondary line, chevron). |
| Evidence | `journal-ready-*-home.png`, all four |
| Authority | §11 (do not repeat in title and action), §13 (show what requires attention), DC05, DC07 |
| User impact | This is the daily entry point. The attention count is easy to miss and "Open" reads twice with two meanings. |
| Correction | Render the Voyage as one row in the Conversations row pattern: sail icon, "Build Marlotte" as the title, "1 waiting on you" as the secondary line, chevron, and the whole row as the button (accessible name "Open Build Marlotte"). Drop the voyage status when it is Open, the default, both here and in the journal header. Show "On hold", "Done" or "Archived" only when true. With nothing waiting and status Open, the secondary line can be empty, or "Read only" if you keep it. |
| Acceptance criteria | Home renders, both themes and both widths: one row, title leads, attention count legible, no "Open · …" beside "Open Voyage". |
| Design system gap | No |

### UXR-20261216-desktop-journal-6: Repeated qualifiers on the header and rows

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Journal header meta line; step assignment line |
| Issue | "Claude (as reported)" repeats on three rows, under a header that already says every record is reported. The provider is part of the same report, so the qualifier adds nothing here. The dogfood brief proposed "(as reported)" for the crew roster, where the seat's own declaration is the source. The branch `desktop/d0-d1-journal` repeats on two adjacent rows in monospace and puts a technical identity on the primary row. "Open" in the header is the default state (see finding 5). |
| Evidence | `journal-ready-*.png` steps 1–3, header |
| Authority | DC07, §11, §18 |
| User impact | The secondary lines are noise to read past before reaching the one qualifier that matters, "Awaiting verification". |
| Correction | Drop "(as reported)" on journal rows. Move the branch into the Handback disclosure (with commits under Evidence). Drop "Open" from the header when open. |
| Acceptance criteria | Ready render: the assignment line reads "Engine implementer · Claude"; there is no branch on the rows; the header reads "Read only · {source} · Last recorded {time}". |
| Design system gap | No |

### UXR-20261216-desktop-journal-7: The checks line runs two identifiers together

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Handback disclosure, Checks and Evidence lists |
| Issue | "Exit 0 · 13e35de4f1c2 node --test desktop/tests/build-port.cjs": the candidate and the command are adjacent code spans with no separator, so the hash reads as part of the command. At 380 "Exit" and "0" break across lines, and at 1180 the command breaks at "build-", which looks like hyphenation. Ref kind labels start in lowercase ("commit 13e35de", "branch …"). If a disclosure has checks but no handback, its summary says "Handback" and its body says "No handback recorded." |
| Evidence | `journal-evidence-*.png`; `d1.diff` 713–716, 696, 722 |
| Authority | DC01 (sentence case), DC03, §11 |
| User impact | He could misread which revision was checked, or what was run. |
| Correction | "Desktop implementer (not independent) · Exit 0 · at `13e35de4f1c2`" on one line, with the command on its own line below. Put a no-break space in "Exit 0". Capitalise the kind label ("Commit", "Branch"). Title the summary "Evidence" when there is no handback, and drop "No handback recorded." |
| Acceptance criteria | Evidence renders at both widths: the candidate is labelled, the command stands alone and no number is orphaned. |
| Design system gap | No |

### UXR-20261216-desktop-journal-8: Inside the handback, the outcome is quieter than the list

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Handback disclosure; file hash status |
| Issue | The handback outcome is agent prose and the reason to open the disclosure, but it renders muted and small (inherits `.journey article p`). The commit and file list below it is full ink. "Changed since recorded" and "Missing" use the same muted ink as "Matches the record", though they mean the evidence no longer holds. |
| Evidence | `journal-evidence-desktop-fieldnotes.png`, `-compact-midnight.png`; `theme.css` 1775 |
| Authority | DC05 (agent prose leads), principles "Evidence and source references" (distinguish original evidence from modified source) |
| User impact | The eye lands on hashes before the outcome, and drifted evidence looks fine. |
| Correction | `[data-journal] details > p:not(.journey-note) { color: var(--ink); font-size: 1em }` or equivalent. Give `[data-hash=changed]` and `[data-hash=missing]` the existing warning or attention ink used elsewhere in the desktop; keep "Matches" and "Not checked" muted. |
| Acceptance criteria | Evidence renders in both themes: the outcome is in body ink and changed or missing files are distinguishable at a glance; the contrast test covers the chosen ink. |
| Design system gap | No |

### UXR-20261216-desktop-journal-9: Every step status is the accent colour

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `.journey .phase` (shared with the operator view) |
| Issue | Done, In progress and Waiting all render in `--primary`. Failed and On hold would too (`theme.css` 1786). |
| Evidence | `journal-ready-*.png`; `theme.css` 1775, 1786 |
| Authority | Review brief B (colour used semantically); §17 |
| User impact | A failed step would look like a healthy one at the edge he scans. |
| Correction | Muted for Waiting, Queued and Reported done (finding 2); accent for In progress and Done; the existing failure ink for Failed; muted for On hold. Apply it in the shared rule so the operator view gets it too. |
| Acceptance criteria | A render with Failed and On hold steps in both themes. |
| Design system gap | No earlier finding; the rule is shared with the operator view, so fix it once |

### UXR-20261216-desktop-journal-10: The breadcrumb names a generic "Voyage"

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Title bar path (`development.ts` `select`, inherited from the operator view) |
| Issue | On the journal the path reads "Voyage / Home" while the page is "Build Marlotte". The build-plan mode already uses the Voyage's name ("Build Marlotte / Home"). |
| Evidence | Every journal render |
| Authority | §18 (display names) |
| User impact | Small. Once more than one Voyage exists, the path will not say which one is open. |
| Correction | In journal mode use the ready view's title, or "Voyage" until it is read. |
| Acceptance criteria | Ready render path "Build Marlotte / Home". |
| Design system gap | No |

### UXR-20261216-desktop-journal-11: The evidence is not from the shipped renderer and misses states

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | All |
| Issue | The renders come from Playwright's headless Chromium shell with stubbed bridges (`render/harness.cjs`: "Not pinned Electron 45.7.0"), fed with views captured live from a disposable Engine (`journal-live.log`, synthetic 14-entry seed). That is fair for layout, but it is not the packaged desktop. There are no focused or hovered renders, no 768 render (the journal's 48em breakpoint sits there), and no long-content stress (long titles, a long outcome, many refs). Several states have no render: Failed, On hold, "Outside Marlotte", "Source unknown", "Nothing." under Waiting on you, "Verification failed", "Some entries aren't shown here", and Conversations in journal mode. In the lost and empty captures Home and Voyage both look selected. I infer the nav selection transition was mid-fade (no settle wait after the click; the ready capture, which resizes first, is clean), but I could not confirm it. |
| Evidence | `scratchpad/render/journal.cjs`, `harness.cjs`; `journal-lost-desktop-midnight.png`, `journal-empty-desktop-midnight.png`, `journal-unreachable-desktop-fieldnotes.png` sidebar |
| Authority | ux-review.md Evidence; DC09 |
| User impact | Unseen states may hide the same kinds of defect found above. |
| Correction | After the fixes, re-render with a settle wait after navigation: the states above, a 768 width, a focused Handback summary, a long-content fixture, and Conversations in journal mode, in both themes. If possible, take one ready capture from the staged Electron build. |
| Acceptance criteria | Those renders are supplied to the re-review. |
| Design system gap | No |

### Consider (Suggestions, no row required unless taken)

- **Step status "Waiting"** reads like "Waiting on you". "Not started" (the operator's word for an ungranted step) is clearer for a plan step with nothing assigned.
- **Unreachable**: "The Engine isn't answering. Nothing has been read yet." The view retries every 2.5 s but says nothing about it. "The Engine isn't answering. Trying again…" tells him no action is needed. "Nothing has been read yet" is redundant on an empty page.
- **Stale verification**: when the verified candidate is not among the latest handback's commits, add "at an earlier revision" (DC08 staleness).
- **Decision options**: the recommendation repeats option 1's text. If the record carries which option is recommended, mark it in the list ("Yes, read only · Recommended") and drop the separate line. The text is agent content, so this is optional.

## Art direction within DC09

No significant artwork is affected. The view adds no illustration, portrait or mark; it reuses the existing sail nav icon and the Marlotte mark unchanged. Every AD row: not tested, no art in scope.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Not tested: no illustration | None | None |
| AD02 Environmental artwork | Not tested: none | None | None |
| AD03 Lighting and color | Not tested: none | None | None |
| AD04 Character consistency | Not tested: no crew art | None | None |
| AD05 Brand composition | Not tested: mark unchanged | None | None |
| AD06 Visual hierarchy | Not tested as art; hierarchy judged under findings 2, 5, 8 | None | None |
| AD07 Collection coherence | Not tested: no collection | None | None |
| AD08 Customization independence | Not tested: none | None | None |

## Craftsmanship checks

Native renders here means the Electron renderer's HTML, rendered in headless Chromium (finding 11), not gpui. Widths are 380 (compact) and 1180 (desktop); 1440 was not rendered.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass, one nit | journal-ready-*, journal-evidence-* | 380, 1180 | Both | Headings, statuses, meta, refs | No uppercase or tracking. Monospace only for branch, hash, path, command, URL. Step numbers proportional (UXR-20261216-workspace-16 not repeated). Lowercase "commit"/"branch" labels | Finding 7 |
| DC-A02 | Pass | journal-ready-* | 380, 1180 | Both | Step row number, text and status slots; nav | Status right-aligned to a common inset at 1180 and stacked under the text at 380; nav labels unchanged | None |
| DC-A03 | Not tested | n/a | n/a | n/a | n/a | No crew portraits or status on this surface | n/a |
| DC-A04 | Pass (native equivalent: decision questions) | journal-ready-compact-* | 380 | Both | Waiting on you, Other open decisions | Questions, recommendation and options wrap in full; no edit or submit, by design (read only) | None |
| DC-A05 | Pass, limited | journal-ready-compact-*, journal-evidence-compact-* | 380 | Both | Titles, refs, commands | Wrap, no clipping or ellipsis. Awkward breaks in "Exit 0" and the command. No long-content fixture | Findings 7, 11 |
| DC-A06 | Pass for the journal; fail for the Home entry | journal-ready-*, journal-ready-*-home | 380, 1180 | Both | Journal page; Home Voyages column | Primary content leads, no card walls or eyebrows. Home entry buries the Voyage | Finding 5 |
| DC-A07 | Pass, limited | journal-evidence-* | 380, 1180 | Both | Handback disclosure | Expands in place, no dimension metadata. Resize not tested | Finding 11 |
| DC-A08 | Fail (Minor) | journal-evidence-* | 380, 1180 | Both | Handback | Rich material has room, but the outcome is quieter than the refs; drifted files not distinguished | Finding 8 |
| DC-A09 | Fail (Blocking) | journal-ready-*, -home | 380, 1180 | Both | Verification line, header source, Home count | Home "1 waiting on you" agrees with the page. Independence and provenance not qualified by record source | Finding 1 |
| DC-A10 | Partial | All | 380, 1180 | Both | Theme, keyboard, focus | Both themes render coherently. Focus and disclosure retention across refresh exist in code (`development.ts` 593–602) but are untested and unrendered. No motion added | Finding 11 |
| DC-A11 | Recorded here | This record | n/a | n/a | n/a | One Blocking and four Major still open | Engineering handoff |

## Shared component assessment

- Reused: the desktop's `.journey` page, step `article` rows, `.phase`, `.journey-note`, native `details` disclosures, the Home Voyage entry (goal, entry button, status) and the nav rail entry from the operator and build modes.
- Missing shared components: none required for D1. The native equivalents (`plan-step-row`, `voyage-header`, `action-card`, `run-receipt`) stay deferred with K1.
- Bespoke where a shared one exists: the Home Voyage entry should use the Conversations row pattern on the same page (finding 5). Phase colours belong in the shared rule (finding 9).

## Words and composition

- **Product terminology.** Voyage, Ship, First mate, Engine, Plan, Handoff and Handback are used correctly. No Job, Fleet or Armada word appears. "Engine" is named only where the service matters (unreachable, unavailable), which matches §5. "Mission" appears only inside agent-authored decision text, which is exempt (§10); the owner decision on Mission stays open. One wrong concept: the "Engine journal" conversation route (finding 4). Settled here as integration-level wording for D1: "Reported by {role}" for recorded entries, "Outside Marlotte" for external entries, "Source unknown" for a missing level. Never "Run in Marlotte" until the Engine launches the work. That rule is implemented and tested.
- **Editorial quality.** Purpose is clear at once: title, goal, then what waits on him. State copy is short and truthful. Defects: repeated "(as reported)", the default "Open", the branch on the rows (finding 6); "Connection lost" for an unreadable reply and "Nothing is shown" (finding 3); the run-together checks line (finding 7). "Waiting on you — Nothing." is acceptable: it answers the first question he has.
- **Visual composition.** Restrained, native-feeling, whitespace before borders, consistent with the desktop. Defects: the Home entry (finding 5), uniform accent statuses (finding 9), the reported "Done" (finding 2), the quiet handback outcome (finding 8).
- **Interaction quality.** Reads only, no actions, no invented progress, last record kept with its read time when the Engine goes away, recovery on return. The focus and disclosure retention code addresses the earlier review-context finding (UXR-20261216-workspace-3) for this view, but is unverified.
- **Editorial pass.** The input does not describe one. The tests and comments show that one was made: "Every row came the same way, so the source is said once, under the title". The shared-line logic is the cause of finding 1.

## Design decisions

- Existing approved requirements applied: DC01–DC09; editorial restraint §5, §11, §13, §17, §18; principles "Human-centered agent activity" and "Evidence and source references"; charter rules that the app is never the authority and accepted is not verified.
- Proposed refinements (not approved until the owner says so): none beyond routine wording and composition, which are mine to require (§27).
- New decisions needing the owner's approval: none. K1 (native vehicle) and Mission are untouched and stay open; this view settles neither.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Read all 32 renders, Midnight and Fieldnotes | — |
| Widths | Partly | 380×720 and 1180×820 renders | 768 (breakpoint) and 1440 not supplied |
| Interaction states | Partly | Ready, evidence expanded, lost, empty, unreachable, unavailable, loading, Home | Focus, hover, Failed, On hold, Outside Marlotte, Source unknown, nothing waiting, partial journal, Conversations in journal mode |
| Assembled composition and long content | Partly | Full-height ready renders, Home entry | No long-content fixture |
| Visible copy | Yes | Read every string in every render; code for unrendered strings | — |
| Contrast | No | — | Web theme tokens; the gpui contrast test does not cover this renderer. No regression seen by eye |
| Keyboard and focus | No | Read `development.ts` retention code | Untested by `desktop/tests/journal.cjs`; no focus renders |
| Names and roles | Partly | Source: h1/h2/h3 structure, `aria-labelledby` sections, `role=status` on state text and lost banner, step numbers `aria-hidden` | Not exercised |
| Screen reader | No | — | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | — | Unavailable: not honoured yet |
| Reduce Motion | n/a | No motion added | — |
| Functional tests | Yes | Ran `node --test desktop/tests/journal.cjs` in the worktree: 6 pass, 0 fail. Never waives a visual finding | — |

## Engineering handoff

1. Finding 1: carry record sources for verification, handback and acceptance through `fold`; apply the independence rule; compute the shared source over all shown records; add the three tests.
2. Finding 2: "Reported done" in muted ink for unverified done steps.
3. Finding 3: split lost and unavailable copy by reason.
4. Finding 4: restore a crew route for Conversations in journal mode.
5. Finding 5: Home Voyage entry as one row in the Conversations pattern; drop the default "Open".
6. Findings 6–10: routine wording and CSS.
7. Finding 11: re-render as listed (settle wait, 768, focus, long content, missing states, Conversations), both themes, then dispatch a re-review with this record.
8. Copy this record to `docs/design/reviews/2026-12-16-desktop-journal-implementation.md` on the change branch and add these rows to `docs/design/reviews/findings.md`:

| ID | Severity | Surface | Status | Owner | Record |
|---|---|---|---|---|---|
| UXR-20261216-desktop-journal-1 | Blocking | Journal verification and source provenance | open | Desktop | [Implementation](2026-12-16-desktop-journal-implementation.md) |
| UXR-20261216-desktop-journal-2 | Major | Journal step status: reported done | open | Desktop | [Implementation](2026-12-16-desktop-journal-implementation.md) |
| UXR-20261216-desktop-journal-3 | Major | Journal lost and unavailable copy | open | Desktop | [Implementation](2026-12-16-desktop-journal-implementation.md) |
| UXR-20261216-desktop-journal-4 | Major | Conversation route in journal mode | open | Desktop | [Implementation](2026-12-16-desktop-journal-implementation.md) |
| UXR-20261216-desktop-journal-5 | Major | Home Voyage entry | open | Desktop | [Implementation](2026-12-16-desktop-journal-implementation.md) |
| UXR-20261216-desktop-journal-6 | Minor | Journal header and row qualifiers | open | Desktop | [Implementation](2026-12-16-desktop-journal-implementation.md) |
| UXR-20261216-desktop-journal-7 | Minor | Handback checks and refs lines | open | Desktop | [Implementation](2026-12-16-desktop-journal-implementation.md) |
| UXR-20261216-desktop-journal-8 | Minor | Handback outcome and hash status ink | open | Desktop | [Implementation](2026-12-16-desktop-journal-implementation.md) |
| UXR-20261216-desktop-journal-9 | Minor | Step status colours (shared .phase) | open | Desktop | [Implementation](2026-12-16-desktop-journal-implementation.md) |
| UXR-20261216-desktop-journal-10 | Minor | Journal breadcrumb | open | Desktop | [Implementation](2026-12-16-desktop-journal-implementation.md) |
| UXR-20261216-desktop-journal-11 | Minor | Journal evidence coverage | open | Desktop | [Implementation](2026-12-16-desktop-journal-implementation.md) |

Out of scope, observed, not attributed to this change: Home opens with a focus ring on "Personal notes · Only me"; Conversations says "Drafts only while offline" while the journal reads a live Engine; the title-bar path order "Voyage / Home" (page before parent) is inherited.

## Independence

A `ux-reviewer` subagent of the implementing Job: a separate context, the same Job and model family, so independence is partial. I saw the diff, the renders, the render harness, the captured views and the live log, not the implementer's reasoning or conversation. I ran the journal test file myself. I did not run the Electron app, open any window, or render anything.

## Resolution

Filled in by the owning Job (Desktop implementer, D0/D1). Every fix is in `9f942ba`. The re-review is [2026-12-16-desktop-journal-implementation-2.md](2026-12-16-desktop-journal-implementation-2.md).

| Finding | Resolution |
|---|---|
| 1 | `fold` keeps who recorded each verification, handback and acceptance (`by`, from the caller) apart from what the body claims (`ranBy`, `acceptedBy`). "Verified by X" needs a passing check marked independent whose runner is neither the holder nor the handback's author; a recorder who differs from the runner is named ("· reported by First mate"). The shared source line is computed over every shown record; when records differ, each row says its own. Tests: `the journal reads as the Engine recorded it, no stronger`, `done is only done when an independent check passed`. |
| 2 | A step recorded done without a passing independent check reads "Reported done" in muted ink. |
| 3 | Lost and unreadable have their own copy: "Connection lost" or "Couldn’t read the latest journal", each with "As of" and the time. |
| 4 | The journal route entry is gone; Conversations in journal mode falls through to "Crew · Draft only". |
| 5 | The Home Voyage entry is one row in the Conversations pattern: icon, title, status line, chevron. The default "Open" is dropped. |
| 6 | "(as reported)" and the assignment-line branch are gone; the header carries one shared source line. |
| 7 | Checks line: runner, "(not independent)" when so, "Exit 0" with a no-break space, the candidate, then the command on its own line. Ref kinds are capitalised; the branch appears once. The summary reads "Handback", or "Evidence" when there is no handback. |
| 8 | The handback outcome is body ink at body size; Changed and Missing hash status use the attention ink. |
| 9 | `.phase[data-tone]` gives quiet, attention and failure tones, shared by the journal and the operator view. Contrast of attention, failure, muted and primary against canvas is held at 4.5:1 or more in both themes by a test. |
| 10 | The breadcrumb names the Voyage: "Build Marlotte / Home". |
| 11 | Re-rendered with a settle wait at 380, 768 and 1180, both themes: Failed, On hold, Outside Marlotte, Source unknown, nothing waiting, partial, lost and unreadable, Reported done, a focused Handback summary, long content and Conversations in journal mode (70 renders, `.marlotte/crew/evidence/desktop-d1/screens/journal-round2/`). Still headless Chromium with stubbed bridges: no trusted Electron 45.7.0 is on this Mac. |

Suggestions taken: "Not started" for a step with nothing assigned; "The Engine isn’t answering. Trying again…". Not taken: stale verification ("at an earlier revision") and marking the recommended option; both are left for a later change.
