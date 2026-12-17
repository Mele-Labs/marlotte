# UX review: desktop D2, the Sitting in the Voyage view, implementation

| | |
|---|---|
| Date | 2026-12-17 |
| Stage | `implementation` |
| Owning Job | Desktop D2 builder (branch `desktop/d2-sitting`) |
| Build | `desktop/d2-sitting`, commit 878a090, base 7406866 |
| Reviewer | Independent `ux-reviewer` subagent |
| Input | `.marlotte/crew/evidence/desktop-d2/change-note.md`, `screens/` (40 PNGs), `git diff 7406866 878a090 -- workspace desktop` |

## Summary

The Sitting does its job. A person can pick a Voyage, answer a question waiting on them and accept a handback. The outcome states are truthful and stay restrained: "Recorded" never claims more, and held and unknown are told apart from success. Two things stop it landing. Accept sits next to a handback that is still collapsed, and with no Return any acceptance closes the assignment. The answer forms are also not named by their question for assistive technology. Below those come smaller problems: a layout jump when you press, repetitive status copy, picker coherence, and the questions First mate puts in the card.

## Verdict

Changes required

## Findings

### UXR-20261217-desktop-d2-1: Accept offered beside a collapsed handback

| | |
|---|---|
| Kind | Quality |
| Severity | Blocking |
| Surface | Voyage view, plan step, `accept()` in `workspace/components/journal.ts` |
| Issue | Step 4 shows "▶ Handback", collapsed, and directly under it "Why you accept it", a text box and Accept. You can accept without ever opening the evidence. Any acceptance closes the assignment ("open assignments are those with no `acceptance`"), and Return doesn't exist, so the press is final in practice. |
| Evidence | `sitting-requested-1280-fieldnotes.png`, `sitting-requested-360-fieldnotes.png` (step 4); `sitting-acceptance-1280-fieldnotes-1.png` |
| Authority | product-terminology.md: a Sitting is "where the person reviews evidence and decides"; DC03 (a review shows what is being decided); principles, human-centred agent activity |
| User impact | The one consequential, irreversible press on the surface is the easiest to make uninformed |
| Correction | Whenever Accept is offered, render the handback open. Or put the form inside the disclosure, after the evidence. Keep the summary's toggle. |
| Acceptance criteria | In the requested and acceptance renders, at 360 and 1280 px and in both themes, the handback content shows above the Accept form, and nothing in the form is reachable before the evidence by Tab order |
| Design system gap | No |

### UXR-20261217-desktop-d2-2: Answer forms and option groups not named by their question

| | |
|---|---|
| Kind | Quality (accessibility) |
| Severity | Blocking |
| Surface | `answer()` in `journal.ts` |
| Issue | Every answer form has `aria-label="Answer"`, so two forms on the page share one name. The radio group's legend is a hidden "Options". The question sits in a `<strong>` that nothing points to. Navigating by form controls, you hear "Options, group" and "State in api.md…" without the question. The accept form, "Accept the handback", doesn't say which step it belongs to. |
| Evidence | Diff of `workspace/components/journal.ts` (`answer`, `accept`); two forms in `sitting-requested-1280-fieldnotes.png` |
| Authority | ux-review.md G; DC03 (the exact question shown at review) |
| User impact | A VoiceOver user can't tell which question they are answering, or which handback they are accepting |
| Correction | Give the question an id. Use `aria-labelledby` on the form, and on the fieldset (or make its legend the question). Name the accept form by its step title. |
| Acceptance criteria | A test reads each form's and fieldset's accessible name and finds the question text or the step title. No two forms share a name. |
| Design system gap | No |

### UXR-20261217-desktop-d2-3: Pressing an answer reflows the card

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | `decision()` while sending, held, unknown and recorded |
| Issue | Requested state order: question, recommendation, source line, radios, text box. Once you press, the radios turn into a bulleted list, the source line drops below them, and the text box and button disappear. When it is recorded, the options, recommendation and source all vanish. The card changes shape twice. What you chose shows only as a quote below. |
| Evidence | `sitting-requested-1280-fieldnotes.png` against `sitting-sending-1280-fieldnotes.png` against `sitting-recorded-1280-fieldnotes.png` (and the 360 and midnight pairs) |
| Authority | ux-review.md E (layout shifts avoided); D (input acknowledged in place) |
| User impact | Your eye loses its place at the very moment you need to confirm what you sent |
| Correction | Keep the question block (recommendation and source) in the same order in every state. Replace only the form area with the outcome line and the quoted answer. |
| Acceptance criteria | Across requested, sending, held, unknown and recorded, the question, recommendation and source line stay put. Only the region below them changes. |
| Design system gap | No |

### UXR-20261217-desktop-d2-4: Held and unknown copy repeats itself and names the Engine in ordinary status

| | |
|---|---|
| Kind | Compliance (product-terminology.md, Engine terms: ordinary status drops "Engine"); Quality (§DC07 repetition) |
| Severity | Minor |
| Surface | `outcome()` |
| Issue | "Not recorded yet. The Engine isn't answering. It will be recorded when the Engine answers." says "Engine" twice and "recorded" twice. "Checking whether it was recorded… The Engine didn't confirm it." puts the cause after the action. |
| Evidence | `sitting-held-1280-midnight.png`, `sitting-held-360-fieldnotes.png`, `sitting-unknown-1280-fieldnotes-1.png` |
| Authority | product-terminology.md, Engine terms ("Awaiting acknowledgment", "Connection lost"); editorial restraint, DC07 |
| User impact | Noise, in exactly the state where the person needs to know whether to act |
| Correction | Held: "**Not recorded yet.** It will be sent when the connection is back." Unknown: "**Checking whether it was recorded…**" alone. Refused can keep its reason. |
| Acceptance criteria | Re-rendered held and unknown states read as above, or equally short, without "Engine" |
| Design system gap | No |

### UXR-20261217-desktop-d2-5: Footnote wording

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `[data-asserted]` note under Waiting on you |
| Issue | "Recording one starts or stops nothing." reads oddly, and "one" has no clear antecedent. The first sentence is a known item and isn't reopened here. |
| Evidence | `sitting-requested-1280-fieldnotes.png` |
| Authority | DC07 |
| User impact | Small, but this sentence carries a material consequence |
| Correction | "Answering doesn't start or stop any work." |
| Acceptance criteria | The note reads as corrected |
| Design system gap | No |

### UXR-20261217-desktop-d2-6: The recommendation isn't tied to its option

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `decision()`, `answer()` |
| Issue | "Recommended: State it in api.md" sits as its own line, and the matching radio carries no mark. The recommendation is free text, so an exact match isn't guaranteed. |
| Evidence | `sitting-requested-1280-fieldnotes.png` |
| Authority | first-mate-communication.md, A decision (3) |
| User impact | The person has to match the recommendation to an option themselves |
| Correction | Where the recommendation equals an option, mark that option "Recommended" and drop the separate line. Otherwise keep the line. |
| Acceptance criteria | The render shows the mark on the option when they match |
| Design system gap | No |

### UXR-20261217-desktop-d2-7: The picker shows "waiting on you" only for the current Voyage

| | |
|---|---|
| Kind | Compliance (DC08) |
| Severity | Major |
| Surface | Home Voyage rows, `voyageRow()` |
| Issue | The current Voyage's row reads "2 waiting on you" and no "Last recorded". Every other row reads status and "Last recorded…" and never a waiting count, whatever the facts. Choosing a row also moves it to the top, so the list reorders under the pointer. |
| Evidence | `sitting-picker-1280-fieldnotes.png`, `sitting-picker-1280-midnight-hover.png`, `sitting-picker-360-midnight.png` |
| Authority | DC08 (projections agree, or say they are stale); DC02 (rows share slots) |
| User impact | A question waiting on the owner in another Voyage is invisible from Home |
| Correction | Show the waiting count on every row (it needs the count in `voyage.list`, or a brief per row), or label the rows' metadata consistently. Keep the list order stable and mark the shown Voyage instead of moving it. |
| Acceptance criteria | Each row carries the same fields. A Voyage with an owner-waiting decision says so on Home. Choosing doesn't reorder the list. |
| Design system gap | No |

### UXR-20261217-desktop-d2-8: Step status contradicts the handback beside it

| | |
|---|---|
| Kind | Compliance (DC08) |
| Severity | Minor |
| Surface | Plan step rows (a D1 projection, now made sharper by D2) |
| Issue | Step 4 reads "Not started" while it has a handback "Awaiting verification" and an Accept form. Step 3 reads "In progress" with "Accepted by you". The status comes from the plan record, but it now sits next to the owner's decision. |
| Evidence | `sitting-requested-1280-fieldnotes.png`, `sitting-acceptance-1280-midnight-2.png` |
| Authority | DC08 |
| User impact | The person can't tell which statement to trust |
| Correction | Later: derive the shown status from the assignment's handback and acceptance when present, or show the plan status as the record's claim. Architecture decides which one is authoritative. |
| Acceptance criteria | A step with an accepted or handed-back assignment doesn't read "Not started" |
| Design system gap | No |

### UXR-20261217-desktop-d2-9: First mate's questions in the card fail the communication contract

| | |
|---|---|
| Kind | Quality (first-mate-communication.md; ux-review.md L) |
| Severity | Major (for the crew, not the builder) |
| Surface | Decision content shown in Waiting on you, and the Voyage goal |
| Issue | "After a restore, the Engine hands out report numbers again. Which fix do you want?", with options naming `api.md` and "counters past the set-aside store", is an engineering choice First mate should hand to Architecture, and it uses a file path. "Which Voyage should the crew take up after the Sitting?" has no recommendation, no tradeoff and no "if you don't answer". The Voyage goal reads "(DP-3, UX-3)" and "Inspector". |
| Evidence | `sitting-requested-1280-fieldnotes.png`, `sitting-requested-360-fieldnotes.png` |
| Authority | first-mate-communication.md, Plain language, A decision, Who decides; the open finding UXR-20261216-desktop-journal-27 |
| User impact | This is exactly what the owner refused on 16 Dec: engineering rulings and internal references put to him |
| Correction | First mate withdraws the restore question and has Architecture settle it. It re-asks the Voyage question with a recommendation and what waits, and rewrites the goal without codes. The app also can't show the contract's six parts, because the decision record has only question, recommendation and options. That is a record-shape gap for Architecture (Later). |
| Acceptance criteria | Owner-waiting decisions in the dogfood Voyage carry a recommendation, use no internal identifiers, and none is an engineering choice |
| Design system gap | Yes: UXR-20261216-desktop-journal-27 |

### UXR-20261217-desktop-d2-10: States and paths not shown

| | |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | The whole Sitting |
| Issue | Never rendered: refused, stale, the validation messages ("Choose an option or write an answer.", "Say why you accept it."), a focused text box and radio, a long question and a long answer, the picker's focused row, and the Voyage list after choosing. The renders are headless Chromium. The Electron capture and the preload gesture guard weren't run, so a keyboard press reaching the guard is read in the source only. |
| Evidence | change-note.md, "Not run"; `screens/` listing |
| Authority | ux-review.md Evidence; DC09 |
| User impact | Failure and recovery are the states the person is least able to interpret, and they are unseen |
| Correction | Render refused, stale and validation, focused field states and a 1,500-character answer at 360 and 1280 px, in both themes. Run the Electron hidden capture once, pressing by keyboard. |
| Acceptance criteria | Those renders exist and are reviewed |
| Design system gap | No |

## Art direction within DC09

No significant artwork is affected. The only images are the existing Voyage, Home and Conversations line icons and the brand mark, all unchanged. Every AD row is not tested for that reason.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Not tested: no artwork | None | None |
| AD02 Environmental artwork | Not tested: no artwork | None | None |
| AD03 Lighting and color | Not tested: no artwork | None | None |
| AD04 Character consistency | Not tested: no crew art on this surface | None | None |
| AD05 Brand composition | Not tested: mark unchanged from D1 | None | None |
| AD06 Visual hierarchy | Not tested: no artwork | None | None |
| AD07 Collection coherence | Not tested: no artwork | None | None |
| AD08 Customization independence | Not tested: no artwork | None | None |

## Craftsmanship checks

Run on the builder's headless Chromium renders, which are the desktop equivalent. These are not Electron and not native gpui. Widths are 1280 and 360, not 1440.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | sitting-requested-*, sitting-held-* | 1280, 360 | Both | Headings, labels, statuses | Sentence case, no decorative uppercase or mono | None |
| DC-A02 | Fail | sitting-picker-1280-fieldnotes.png | 1280, 360 | Both | Voyage rows | Rows differ in their metadata fields; the chosen row moves | d2-7 |
| DC-A03 | Not tested | None | None | None | None | No crew rows on this surface | None |
| DC-A04 | Partly tested | sitting-requested-360-fieldnotes.png | 360 | Fieldnotes | Decision card | Questions and options wrap in full. No long-answer or validation render | d2-10 |
| DC-A05 | Pass, with a gap | sitting-picker-360-midnight.png, sitting-held-360-fieldnotes.png | 360 | Both | Titles, outcome lines | Long Voyage titles wrap. The breadcrumb truncates (a known item). No long-answer render | d2-10 |
| DC-A06 | Pass | sitting-requested-1280-* | 1280 | Both | Voyage view | Primary content leads. No card wall, eyebrows or inspector | None |
| DC-A07 | Not tested | None | None | None | None | No workspace select or resize on this surface | None |
| DC-A08 | Fail | sitting-requested-1280-fieldnotes.png | 1280 | Fieldnotes | Handback and Accept | Evidence is collapsed where the decision is made | d2-1 |
| DC-A09 | Fail | sitting-requested-1280-fieldnotes.png | 1280 | Both | Step status, picker counts | The status contradicts the handback. Counts appear only on the current Voyage | d2-7, d2-8 |
| DC-A10 | Partly tested | Pairs across states | 1280, 360 | Both | Press states | Themes hold. Layout shifts on press. Focus and keyboard unrendered | d2-3, d2-10 |
| DC-A11 | Done | This record | None | None | None | Independent review recorded | None |

## Shared component assessment

- Reused: the D1 journal rows, the `meta()` line, the bordered secondary button, existing tokens (`--control-border`, `--elevated`, `--attention`, `--ink-2`), and the Home Voyage row pattern for the picker.
- Missing shared components: a shared decision form. The answer form and the accept form are bespoke to the journal. When gpui gets its Sitting, register the form in components.md.
- Bespoke where a shared one exists: none found.

## Words and composition

- Product terminology: Voyage, Sitting, First mate, Handback and Plan are used correctly. No Job or Fleet. "Engine" appears in ordinary status copy (d2-4). Agent content carries internal codes and a file path (d2-9).
- Editorial quality: the outcome copy is restrained. "Recorded." claims nothing more. The held copy repeats itself (d2-4), the footnote's second sentence is awkward (d2-5), and the recommendation line duplicates an option (d2-6).
- Visual composition: the hierarchy is calm, there is no primary-button clutter, and the forms are tokenised in both themes. The card reflows on press (d2-3). Accept is detached from its evidence (d2-1).
- Interaction quality: the press acknowledges at once ("Recording…" at the button's width), and a double press is guarded. Drafts survive redraws, other questions stay usable while one sends, and focus moves to the outcome line. Accessible naming falls short (d2-2), and failure states are unseen (d2-10).
- Editorial pass: the input reports one. It styled the form, kept "Recorded." and dropped "Read only" when writable. I confirm those changes on the renders.
- First mate communication: applicable to First mate's questions shown in the card. They fail on engineering questions, identifiers and a missing recommendation (d2-9). The fix goes to the crew, not the owner.

Known items, as instructed: Return absent, recorded cards persisting, the quoted source in Decided, the breadcrumb, and asserted identity. None blocks alone. Return's absence is what makes d2-1 blocking.

## Design decisions

- Existing approved requirements applied: DC02, DC03, DC07, DC08, DC09; product-terminology Engine terms; first-mate-communication.md.
- Proposed refinements (not approved until the owner says so): none that need the owner. d2-1 to d2-7 are routine corrections within UX's authority.
- New decisions needing the owner's approval: none from this review. Return is already with Architecture and the owner, per the change note.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Fieldnotes and Midnight renders of every state | None |
| Widths | Partly | 1280 and 360 | 1440, 1024 and 768 weren't rendered |
| Interaction states | Partly | Picker and hover, requested, sending, held, unknown, recorded, acceptance | Refused, stale, validation and focus states |
| Assembled composition and long content | Partly | Full-page requested render | No long answer or long question |
| Visible copy | Yes | Read every string in the renders I opened | None |
| Contrast | By eye only | The amber "Not recorded yet" and secondary ink, in both themes | No measured contrast for the new CSS |
| Keyboard and focus | No | Read the source: focus moves to `[data-sitting-state]`, and a keyboard press yields a trusted click | No focus renders. The Electron preload wasn't run |
| Names and roles | By source | Read `answer()` and `accept()` | No test reads the accessible names (d2-2) |
| Screen reader | No | None | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | None | Not yet supported by the desktop app; not exercised |
| Reduce Motion | No | None | The surface adds no motion |

## Engineering handoff

1. d2-1: render the handback open, or put Accept inside it, whenever Accept is offered.
2. d2-2: name forms and fieldsets by the question or step title, with a test.
3. d2-3: keep the question block stable across press states.
4. d2-4, d2-5, d2-6: copy fixes as written.
5. d2-10: render refused, stale, validation, focus and long-answer states, and run one Electron hidden capture pressing by keyboard. Then ask for a re-review.
6. d2-7: picker row fields and stable order (it may need `voyage.list` data; raise that with Architecture if so).
7. d2-8 and d2-9: route to Architecture (status authority, decision record shape) and to First mate (rewrite the live questions and goal).

## Independence

A fresh `ux-reviewer` subagent wrote this. It started from the diff, the change note, the renders and the design authority, and saw none of the builder's conversation. It used the builder's renders and didn't produce its own. That's Chromium, not Electron, and the Design Lab doesn't cover this desktop surface.

## Resolution

Filled in by the owning Job (Desktop D2 builder). Round 1 fixes are in `13f842b`; R1 to R6 in `688f246`; R7 to R9 in `c133705`, with the R7 wording settled in the commit that files this record. The later check sections below are the reviewer's.

| Finding | Resolution |
|---|---|
| 1 | A handback that can be accepted renders open, and the Accept form sits inside it after the evidence, so evidence comes first in reading and Tab order. `13f842b` |
| 2 | The answer form and option group are `aria-labelledby` the question; the Accept form is named "Accept the handback for <step>". `13f842b` |
| 3 | The card keeps the question, source line and options (disabled, the chosen one checked); only the words and button give way. `13f842b` |
| 4 | "Not recorded yet. It will be sent when the connection is back." `13f842b` |
| 5 | "Answering doesn’t start or stop any work." `13f842b` |
| 6 | The option the recommendation names exactly is marked Recommended; otherwise the line stays. `13f842b` |
| 7 | Row order is stable and every row reads "status · Last recorded" (`13f842b`). Home says how many questions wait on the owner in the open Voyage, from the brief already read (R1, `688f246`). A count per row needs Architecture to add one to `voyage.list`. |
| 8 | Open, with Architecture: step status against the handback is the Engine's fold. |
| 9 | Open, with First mate: the live questions are First mate's wording. |
| 10 | Refused, stale, unchecked, empty, no reason, too long, a long answer and focus are rendered (`13f842b`, `688f246`, `c133705`). Still open: the Electron hidden capture, the preload gesture guard and VoiceOver were not run. |
| R1 (-11) | One line under the Voyages heading, "N questions wait on you in <Voyage>", absent when none wait. `688f246` |
| R2 (-12) | Radios drawn from tokens: an empty ring, a primary dot when chosen; once sent, the chosen option in ink and semibold and the others faded. `688f246` |
| R3 (-13) | Validation shows inline under the field with an attention border, `aria-invalid` and `aria-describedby`, cleared on input. `688f246` |
| R4 (-14) | An answer over 280 characters or 3 lines is clamped to four lines with Show all / Show less. `688f246` |
| R5 (-15) | The refused card keeps the chosen radio checked, drops the repeated quote and gives the reason. `688f246` |
| R6 (-16) | The open Voyage's row carries `aria-current` and a primary inset bar. `688f246` |
| R7 (-17) | Only the refusals `voyage.record` can give this screen get words: `idempotency_key_reused` ("it matched an earlier answer from this app. Try again."), `not_found`, `forbidden`, `too_large`. Any other code shows "The Engine refused it." with no reason. A test holds both. `c133705`, wording in the filing commit |
| R8 (-18) | The final unchecked line leads in `--failure` and adds "Copy your answer and give it to the crew another way." `c133705` |
| R9 (-19) | The radio is centred on the first line of its label. `c133705` |

## Re-review of 13f842b

| | |
|---|---|
| Date | 2026-12-17 |
| Build | `desktop/d2-sitting`, commit 13f842b |
| Input | change-note.md (review-fix table), `screens-fixes/` (60 PNGs), render-fixes.log, `git diff 878a090 13f842b`, plus my own hidden renders |
| My renders | Headless Chromium through the builder's `render-harness.cjs`, with the same stage and view. Keyboard Shift+Tab onto a radio, in both themes at 360 and 1280. Script and PNGs are in the session scratchpad (`/private/tmp/claude-501/s/455205057135/scratchpad/rr/`), which is not durable. No window was opened, and no Engine or dogfood data was touched |

### Verdict

Approved with nonblocking refinements

Both Blocking findings are closed on the renders. R1 below is the only Major finding left. I'd fix it in this PR because it's cheap, but it doesn't block.

### Earlier findings, judged on the renders

| Finding | Result | Evidence |
|---|---|---|
| d2-1 Accept beside a collapsed handback | Closed. The handback renders open, and the "Why you accept it" form sits after Evidence inside it, so evidence comes first in DOM and Tab order | `sitting-noreason-1280-fieldnotes.png`, `sitting-acceptance-*-1/2` |
| d2-2 Accessible names | Closed (by source and DOM). The form and fieldset are `aria-labelledby` the question's id. Accept reads "Accept the handback for <step>". VoiceOver was not run | DOM dump from my render; `journal.ts:213,272,274` |
| d2-3 Reflow on press | Closed. The question, recommendation, source and options stay in place in recorded, held, refused, stale and unchecked. Only the words, button and outcome line change | `sitting-recorded-1280-fieldnotes.png`, `sitting-held-1280-midnight.png`, `sitting-stale-360-fieldnotes.png` |
| d2-4 Held copy | Closed. "Not recorded yet. It will be sent when the connection is back." | `sitting-held-*` |
| d2-5 Footnote | Closed. "Answering doesn’t start or stop any work." | `sitting-requested-*` |
| d2-6 Recommended option | Closed as specified. "State it in api.md" matches no option exactly, so the line stays. No render shows the mark on a matching option; that path is covered by a test only | `sitting-requested-*` |
| d2-7 Picker | Partly closed. The order is stable and every row has the same fields. But nothing on Home now says a question is waiting on you. See R1 | `sitting-picker-*` |
| d2-8 Step status vs handback | Open, with Architecture. Step 4 still reads "Not started" and "Awaiting verification" after "Recorded." | `sitting-acceptance-360-fieldnotes-2.png` |
| d2-9 First mate's questions | Open, with First mate. The live data still asks the owner an engineering question that names `api.md` | `sitting-requested-*` |
| d2-10 States not shown | Mostly closed. Refused, stale, unchecked, empty, no reason, too long, a 1,500-character answer and focus are all rendered. The Electron hidden capture and the preload gesture guard are still not run | `screens-fixes/`; change-note "Not run" |

The builder's `focus-radio` renders show no ring because the focus there was programmatic (`.focus()`), and Chromium draws no `:focus-visible` ring for that. My keyboard render shows a 2 px ring (`rgb(88,111,213)` in Fieldnotes, `rgb(143,162,247)` in Midnight) with `:focus-visible` true. The text box focus ring shows in the builder's renders. DC-A10 focus: pass.

### Remaining findings, ranked

**R1 (UXR-20261217-desktop-d2-11). Major, nonblocking. Home no longer says anything is waiting on you.** Removing the count made the rows consistent, and no row now claims something false. But D1 showed "2 waiting on you" for the current Voyage, and D2 shows nothing anywhere on Home, though Home is where the owner lands. This regresses the one signal D2 exists to act on, and the d2-7 criterion ("A Voyage with an owner-waiting decision says so on Home") is unmet. *Correction:* show the current Voyage's count outside the row metadata, from the brief the app already reads. Use one line under the Voyages heading, for example "2 questions wait on you in Decide in the desktop", or a count on the sidebar's Voyage item. Ask Architecture for a waiting count in `voyage.list` so every row can carry one. *Retest:* a Home render with an owner-waiting decision says so, and one with none says nothing.

**R2 (-12). Minor. The radios aren't themed.** The native radios use `accent-color: auto`. In Midnight an unchecked radio is a solid grey disc, which reads as filled. In the held, recorded, stale and unchecked states, the disabled chosen radio differs from the others only by a faint dot, in both themes. That is exactly where the person checks what they sent. *Correction:* set `accent-color` (and the control colours) from tokens, and keep the chosen mark at full ink when disabled. *Retest:* the held and recorded renders, in both themes.

**R3 (-13). Minor. Validation lives only in Chromium's native bubble.** "Choose an option or write an answer.", "Say why you accept it." and "Too long to record. Shorten it." appear in a transient browser popover. At 360 it covers Record answer and the footnote, and it isn't product-styled. *Correction:* an inline message under the field in `--attention`, linked with `aria-describedby`, that clears on input. *Retest:* the empty, noreason and toolong renders.

**R4 (-14). Minor. A long recorded answer quotes in full.** 1,500 characters become about 25 lines of secondary ink under "Recorded." *Correction:* clamp to three or four lines with a disclosure to show the rest. *Retest:* `sitting-long-*`.

**R5 (-15). Minor. The refused state repeats the choice.** The chosen radio is checked and the same option is quoted again underneath. "The Engine refused it." gives no reason or next step. *Correction:* drop the quote when a radio shows the choice. Show the Engine's reason when the refusal carries one. Naming the Engine is fine here, because who refused matters.

**R6 (-16). Nit. Home doesn't mark which Voyage is shown.** Now that the chosen row stays in place, nothing says which Voyage the sidebar's Voyage item opens. *Correction:* mark the row (`aria-current` and a quiet visual mark).

Out of scope, noted: on first load the Home renders show a focus ring on "Personal notes · Only me" (D1).

### Words and composition

Every visible string in the renders I opened was read. Product terms are right, with no Job or Fleet. "Engine" appears in status copy only in the refused line, where it is justified. Outcome copy is short and claims nothing past "Recorded." "Couldn’t check that it’s still open. It will be tried again." is acceptable. Agent content is still the crew's problem (d2-9).

### Craftsmanship changes since the first record

| ID | Result | Note |
|---|---|---|
| DC-A02 | Pass | Rows share fields and the order is stable (R6 nit) |
| DC-A04 | Pass | The long answer and too-long paths wrap with no overflow (log overflow 0). R4 is about length, not breakage |
| DC-A08 | Pass | Evidence comes before Accept |
| DC-A09 | Fail, carried | Step status vs handback (d2-8). The waiting signal is consistent now only because it was removed (R1) |
| DC-A10 | Pass, with R2 | No layout shift on press. The keyboard focus ring shows. The radios' disabled and dark states are weak |

### Not checked

VoiceOver (not run by the owner). Electron 45.7.0 and the preload gesture guard. Measured contrast. Widths 768 to 1024. The "Recommended" mark on a matching option (by test only).

## Check of 688f246

| | |
|---|---|
| Date | 2026-12-17 |
| Build | `desktop/d2-sitting`, commit 688f246 |
| Input | `screens-final/` (64 PNGs), render-final.log (56 rows, no errors, overflow 0), `git diff 13f842b 688f246` (journal.ts, theme.css, sitting.cjs) |
| Renders opened | picker (1280 midnight, 360 fieldnotes), held 1280 midnight, refused 360 midnight, toolong 360 fieldnotes, long 1280 midnight, unchecked-final 360 fieldnotes, focus-radio 360 midnight |

### Verdict

Changes required, for one finding only: R7, a routine copy fix. Once R7 is changed and the refused state is re-rendered, I approve without another full review. Everything else here is nonblocking.

### R1 to R6 on the renders

| Finding | Result | Evidence |
|---|---|---|
| R1 waiting line on Home | Closed. "2 questions wait on you in Decide in the desktop" sits in `--attention` under the Voyages heading, the line wraps at 360, and it is absent when nothing waits (`picker-none`, empty in the log). It counts a refused answer as still waiting, which is correct | `sitting-picker-1280-midnight.png`, `sitting-picker-360-fieldnotes.png` |
| R2 radio theming | Closed. The radios are drawn from tokens: an empty ring, a primary dot when chosen, and the sent choice in full ink and semibold while the others fade. Midnight no longer shows filled grey discs | `sitting-held-1280-midnight.png`, `sitting-refused-360-midnight.png`, `sitting-unchecked-final-360-fieldnotes.png` |
| R3 validation | Closed. The message shows inline in `--attention` under the field, with an attention border, and doesn't cover the button | `sitting-toolong-360-fieldnotes.png` |
| R4 long answer | Closed. Four lines, an ellipsis, and "Show all" in primary | `sitting-long-1280-midnight.png` |
| R5 refused duplication | Closed for the duplicate: the radio shows the choice and the quote is gone. **But the reason the builder added caused R7** | `sitting-refused-360-midnight.png` |
| R6 current Voyage | Closed. The chosen row has a primary inset bar and `aria-current` | picker renders |

### New in this round, ranked

**R7 (UXR-20261217-desktop-d2-17). Blocking (a routine copy fix). The refusal shows a raw Engine code.** "Not recorded. The Engine refused it: idempotency key reused." `outcome()` prints `reason` with underscores replaced by spaces, so any Engine code reaches the owner: `bad_input`, `not_found`, `too_large`, `unknown_op`. Idempotency keys are an underlying technical term that never appears in the product (product-terminology.md, Underlying technical). The words also mean nothing to the owner, and they don't say what to do. My R5 correction ("show the Engine's reason") invited this; the fault in the wording is mine as well. *Correction:* map the codes the Sitting can actually meet to plain words, for example `too_large` becomes "It's too long to record." For any other code, show only "Not recorded. The Engine refused it." The code can go in diagnostics, never in this line. *Retest:* re-render the refused state, plus one fixture with an unmapped code.

**R8 (-18). Minor. The "too long to check" state is a dead end, and it isn't styled as a failure.** "Not recorded. The journal is too long to check that it's still open." It renders in ink, because `unchecked` isn't in the attention selector. It's final, so the owner's answer is simply not taken, and nothing says where to answer instead. *Correction:* style it like refused and stale, and add the way forward, for example "Answer it in a conversation with First mate." If no such route exists, say so to the crew. *Retest:* `sitting-unchecked-final-*`.

**R9 (-19). Nit. The radios sit low in held at 1280.** The `translate: 0 .15em` puts the ring about 3 CSS px below the label's centre line in `sitting-held-1280-midnight.png`. In Midnight the disabled unchosen ring (`--divider`) is barely visible. Both are acceptable. Fix them when the shared decision form is registered.

Focus: the builder's `focus-radio` renders again use programmatic focus, so they show no ring. The new CSS keeps an explicit `:focus-visible` outline on the custom radio. I checked this by source this round, not by keyboard render. My keyboard render in the previous round predates `appearance: none`.

### Still open, carried

d2-8 (step status, Architecture) and d2-9 (the live questions, First mate). The Electron hidden capture and the preload gesture guard are not run. VoiceOver is not run. These don't block, and none is new.

## Check of c133705

**Approved with nonblocking refinements.**

- **R7: closed.** No raw code appears. Known refusals map to sentences, and unknown ones show "The Engine refused it." The diff and render-r7.log were read, and `screens-r7/sitting-refused-360-midnight.png` was viewed.
- **R8: closed (source and log).** The final unchecked state now says what to do, and its lead word uses `--failure`.
- **R9: closed (source).** The radio is centred on the first line.
- **Nonblocking wording.** "…used the same key" still leans on a technical term. Prefer "…because it matched an earlier answer from this app. Try again."
