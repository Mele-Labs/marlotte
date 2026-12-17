# UX review: desktop Voyage page, Accept and Send back, implementation

| | |
|---|---|
| Date | 2026-12-17 |
| Stage | `implementation` |
| Owning Job | The desktop/return implementer (lead engineer's session) |
| Build | `desktop/return` at `e6639b054d7e188ae57be916cae78040376c4cbf`, diff `d2ccd65..e6639b0 -- workspace desktop docs` |
| Reviewer | `ux-reviewer` subagent of the dispatching session |
| Input | The dispatch prompt, the render index and the code review, which were kept as private crew evidence outside the repository |

## Summary

Send back is a sound, honest addition. Every state says what really happened, and none invents progress. The card still has one truth problem around it and two craft problems inside it. "Waiting on you" says "Nothing." directly above the one decision the owner has to make. The disabled Accept still looks pressable while Send back is in flight. The outdated message puts an operation name and version number on an Above Deck page. The remaining findings are small wording and composition fixes that the owning Job settles itself.

## Verdict

Changes required. In the dispatcher's terms that is **ready with fixes**: nothing is Blocking, and the three Major findings get fixed on this branch before it lands.

## Findings

Ranked. Line numbers are at `e6639b0`.

### UXR-20261217-return-1: "Waiting on you" says "Nothing." while a handback waits on the owner

| | |
|---|---|
| Kind | Quality (truthful state, DC08 coherence) |
| Severity | Major |
| Surface | Journal Voyage page, `data-waiting` section |
| Issue | Every `offered`, `form-*`, `stale` and `unkept` render shows "Waiting on you / Nothing." about 500px above an Accept and Send back form that only the owner can answer. The text predates this branch. The branch makes it worse: a handback now waits on the owner in two ways, and Send back is the owner's only way to tell the crew what's missing. |
| Evidence | `journal-return-offered-desktop-fieldnotes.png`, `-stale-`, `-unkept-` in both themes and widths. `workspace/components/journal.ts:410-421`: `waiting` is built from `mine` decisions and `gone` answers only, and handbacks are never counted. |
| Authority | DC08 (projections agree, `craftsmanship-addendum.md`, step 1). principles.md: show the true state. |
| User impact | The summary tells the owner there's nothing to do, so they may never open the step. The handback then sits unanswered and the crew waits. |
| Correction | Count each handback for which `accept()` would draw the form, meaning one that waits, isn't accepted and isn't sent back. List it in "Waiting on you" as one line, for example "Handback for step 1, Decide in the desktop", linked or scrolled to the step's card. Keep the form where it is, beside the evidence it judges. Don't add a second form. The "Answering doesn't start or stop any work." note at :422 should then also cover the handback, which makes the extra sentence in UXR-5 unnecessary. |
| Acceptance criteria | In the `offered`, `stale` and `unkept` renders "Waiting on you" names the handback, and "Nothing." appears only when no decision and no handback waits (`recorded`, `superseded`, `accepted`). |
| Design system gap | No |

### UXR-20261217-return-2: the disabled sibling button looks fully enabled while a press is in flight

| | |
|---|---|
| Kind | Quality (operational feedback, D) |
| Severity | Major |
| Surface | Sitting form buttons, `button[data-sitting]` |
| Issue | When Send back is pressed, both buttons are disabled (`development.ts:1212-1214`, the fix for code review N1). Only the pressed button changes, to "Sending back…". Accept keeps its full border and ink, so nothing on screen says it's inactive. `theme.css:2140` has no `:disabled` rule for `button[data-sitting]`. Other places in the theme have one: `.prefs button:disabled` at :1195 and `.direct .tools button.primary:disabled` at :970. |
| Evidence | `journal-return-inflight-desktop-midnight.png` and `-inflight-compact-fieldnotes.png`: Accept is identical to the `offered` render. |
| Authority | ux-review.md D (duplicate actions prevented and visibly so). components.md (reuse the established disabled treatment). |
| User impact | Accept looks available, but clicking it does nothing. This is also the first state in which two Sitting buttons share a form, so the problem is new with this branch. |
| Correction | Add `.development [data-journal] button[data-sitting]:disabled` with the same treatment `.prefs button:disabled` uses: muted ink and divider border, no hover fill. Keep the pressed button's "Sending back…" label at full ink so the active press still reads. Optionally make the textarea `readOnly` while in flight (`development.ts:1214`) so the quoted words can't drift from what was sent. |
| Acceptance criteria | In the `inflight` render, Accept is visibly disabled in both themes, "Sending back…" stays legible, and hovering the disabled button shows no fill. |
| Design system gap | No. The treatment exists and wasn't applied here. |

### UXR-20261217-return-3: the outdated message shows an operation name and version on Above Deck

| | |
|---|---|
| Kind | Compliance (product-terminology.md, The four layers, step 1) |
| Severity | Major |
| Surface | Voyage page and Home's Voyage row in the `outdated` state |
| Issue | The page says "This Engine is too old for this desktop. It needs an Engine with version 2 of voyage.entries." `voyage.entries` and its version belong to the underlying technical layer, which may appear only at technical depth. The message also gives no next step. "This desktop" is not a product word. |
| Evidence | `journal-return-outdated-desktop-fieldnotes.png` and `-outdated-compact-midnight-home.png` ("Engine too old for this desktop"). `journal.ts:400` and `:390`. |
| Authority | product-terminology.md, The four layers and Engine terms. Amendment §5 and §7. |
| User impact | The owner reads protocol jargon and still doesn't know what to do. |
| Correction | `:400`: "The Engine is older than this version of Marlotte, so it can't show the journal." Follow it with one plain instruction only if a real remedy exists, such as updating the Engine. Don't invent one. Keep the operation and version for diagnostics or the Engine Room. `:390`: "Engine is older than this app" or "Engine needs updating", whichever is true. |
| Acceptance criteria | Neither `outdated` render contains `voyage.entries` or a version number, and both use product words. |
| Design system gap | No |

### UXR-20261217-return-4: the owner's words are labelled "Sent back:" and "Accepted:" when they weren't recorded

| | |
|---|---|
| Kind | Quality (truthful state) |
| Severity | Minor |
| Surface | Sitting outcome quote |
| Issue | `quoted()` always prefixes the action (`journal.ts:289`). The `held` render reads "Not recorded yet." followed by "Sent back: “…”". `stale` reads "Not recorded." followed by "Sent back: “…”". `unkept` reads "Not recorded." followed by "Accepted: “Meets the brief…”". The label states an act that the line above it denies. |
| Evidence | `journal-return-held-compact-midnight.png`, `-stale-desktop-fieldnotes.png`, `-unkept-desktop-midnight.png` |
| Authority | ux-review.md D (local and confirmed states told apart). principles.md, human-centered agent activity. |
| User impact | A quick reader takes "Accepted: …" as the outcome. |
| Correction | Keep the "Accepted:" and "Sent back:" prefixes for `recorded` only. For every other state, quote the words without a prefix, or with "You wrote:". |
| Acceptance criteria | No render shows "Accepted:" or "Sent back:" under "Not recorded". |
| Design system gap | No |

### UXR-20261217-return-5: the recorded send-back shows the owner's reason twice

| | |
|---|---|
| Kind | Quality (editorial restraint, DC07) |
| Severity | Minor |
| Surface | Handback disclosure after a recorded send-back, and after a recorded accept |
| Issue | The `recorded` render shows "Sent back by you / The tests for a refused send-back are missing." from the journal (`journal.ts:208-209`). Immediately below it shows "Recorded. This doesn't start the work again. / Sent back: “The tests for a refused send-back are missing.”" from the Sitting (`:229`, quoting at `:289`). The `accepted` render repeats its words the same way. That pattern predates this branch, and this branch copies it. |
| Evidence | `journal-return-recorded-desktop-fieldnotes.png`, `journal-return-accepted-compact-fieldnotes.png` |
| Authority | Amendment §23 (repetition is a defect). DC07. |
| User impact | The same sentence appears twice, one line apart. |
| Correction | When the journal already shows the matching `returned` or `accepted` record, call `outcome(mine, a.entry, false, …)` at `:229` so the Sitting line adds only "Recorded. This doesn't start the work again." Keep the quote while the record isn't in the journal yet. |
| Acceptance criteria | `recorded` and `accepted` show the owner's words once. |
| Design system gap | No |

### UXR-20261217-return-6: Accept and Send back stack as two rows

| | |
|---|---|
| Kind | Quality (visual composition, B) |
| Severity | Minor |
| Surface | Sitting form |
| Issue | The form is a one-column grid (`theme.css:2132`) and each button is a grid item (`:2140`). The two peer actions sit on separate rows even at 1180px, where they read as a list rather than as a pair of choices. Both would fit on one row at 380px too (about 90 and 110 CSS px). A second problem comes from the same layout: inserting the error line pushes the buttons down under the pointer. In `form-error-compact-fieldnotes` the hover fill has moved from Send back to Accept. |
| Evidence | `journal-return-offered-desktop-fieldnotes.png`, `-form-error-compact-fieldnotes.png` |
| Authority | ux-review.md B and E (related actions grouped, layout shifts avoided). |
| User impact | The choice reads less clearly as a choice, and a second click can land on the other action. |
| Correction | `journal.ts:233-234`: wrap both buttons in one actions container. In theme.css give it `display: flex; flex-wrap: wrap; gap: var(--talk-space-8)`, and move `justify-self: start` to the container. Keep the order Accept, then Send back, with equal weight, since neither is the default. |
| Acceptance criteria | The buttons share one row at both widths, and the error line never moves a button under the cursor. |
| Design system gap | No |

### UXR-20261217-return-7: "Awaiting verification" remains after the owner has sent the handback back

| | |
|---|---|
| Kind | Quality (truthful state) |
| Severity | Minor |
| Surface | Step meta line |
| Issue | `recorded` and `superseded` read "Awaiting verification · Sent back". The handback the owner rejected is no longer waiting to be verified, and the next one hasn't arrived. |
| Evidence | `journal-return-recorded-desktop-fieldnotes.png`, `-superseded-desktop-midnight.png`. `journal.ts:174` adds "Awaiting verification" whenever a handback exists. `:177` then appends "Sent back". |
| Authority | principles.md (show the true state). DC08. |
| Correction | At `:174`, leave out "Awaiting verification" when `a.handback.returned` is set and nothing has been accepted. Show "Sent back" alone. |
| Acceptance criteria | `recorded` and `superseded` meta read "Sent back". |
| Design system gap | No |

### UXR-20261217-return-8: the stale wording says "not recorded" twice

| | |
|---|---|
| Kind | Quality (editorial) |
| Severity | Minor |
| Surface | Sitting outcome, `stale` |
| Issue | "Not recorded. A newer handback arrived, so this send-back wasn't recorded." |
| Evidence | `journal-return-stale-desktop-fieldnotes.png`. `journal.ts:284`. |
| Correction | "Not recorded. A newer handback arrived first." This applies to both the acceptance and send-back variants. |
| Acceptance criteria | The `stale` render says it once. |
| Design system gap | No |

### UXR-20261217-return-9: the `unkept` state doesn't say why

| | |
|---|---|
| Kind | Quality (editorial, D, failures actionable) |
| Severity | Minor |
| Surface | Sitting outcome, `unkept` |
| Issue | "Not recorded. Accept it again if you still mean it." The owner pressed Accept and gets no reason, and their words aren't put back in the field, so they have to type them again. Code review R1a also found that when a newer handback has since arrived, this line invites the owner to accept it with words written about the older one. |
| Evidence | `journal-return-unkept-desktop-midnight.png`. `journal.ts:285`, `:226`. |
| Correction | Add a short reason: "Not recorded. Marlotte was updated before it was sent. Accept it again if you still mean it." When the handback is unchanged, pre-fill the textarea with `mine.said` through the existing draft mechanism. If the handback's time is later than the saved accept, use the "A newer handback arrived first" wording instead. |
| Acceptance criteria | The `unkept` render says why, and the field holds the owner's words when the handback is unchanged. |
| Design system gap | No |

### UXR-20261217-return-10: keyboard focus after a press is unverified

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | Sitting form, keyboard path |
| Issue | The redraw puts focus back on the card's `role="status"` line only if `document.activeElement` was inside the pane (`development.ts:1290-1310`). The pressed button is disabled the moment it's pressed (`:1214`). Depending on the Chromium build, a focused element that becomes disabled can drop focus to `body`. Then `wasInside` is false, the status isn't focused, and its `innerHTML` insertion may not be announced. Nothing in the evidence presses the button by keyboard and reads `activeElement` after the redraw. `desktop/tests/launch.cjs` checks focus for other controls, not this one. |
| Evidence | Code reading only. No render shows the focused state after a press. |
| Correction | Add an Electron test that focuses Send back, presses Space, lets the stub answer `recorded`, and asserts that `document.activeElement` is the card's `[data-sitting-state]`. If it fails, move focus to `form` or `[data-accept]` before disabling the buttons. |
| Acceptance criteria | The test passes in the packaged Electron build. |
| Design system gap | No. The same path serves decision answers, so a fix covers both. |

### UXR-20261217-return-11: the label could be shorter

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Issue | "Why you accept it or send it back" is accurate but long, and the two buttons under it already name the choice. "Your reason" says the same thing. The error lines "Say why you accept it." and "Say why you're sending it back." stay as they are. |
| Evidence | `journal.ts:231` |
| Design system gap | No |

## Answers to the dispatcher's questions

| Question | Answer |
|---|---|
| Is each state's wording true and plain? | Mostly. `recorded`, `held`, `inflight` and `form-error` are true and plain. `stale` repeats itself (UXR-8). `unkept` gives no reason (UXR-9). `outdated` isn't plain (UXR-3). The quote prefixes claim acts that weren't recorded (UXR-4). |
| Does any state invent progress? | No. "Sending back…" is honest local state while the bridge works. "Recorded." follows the Engine's answer. "This doesn't start the work again." correctly denies any implied restart. "It will be sent when the connection is back" is backed by the held-key resume that `test-sitting.log` exercises. I read that log's summary and didn't rerun it. "Awaiting verification" after a send-back is a stale claim rather than invented progress (UXR-7). |
| N3: no Accept after a send-back? | Right, and I'm recording it as the rule. A send-back can't be withdrawn. Accepting the same handback afterwards would leave two contradictory owner records, possibly while the crew is already reworking. api.md (`docs/fleet/api.md:321`) already says the desktop records nothing for a handback that was sent back. The crew's next handback is the owner's next chance to accept. This is a routine interaction rule under the existing contract and doesn't need the owner. |
| "Waiting on you: Nothing." | Not acceptable now. It's Major (UXR-1). It predates the branch, but this branch adds a second owner action to the same unlisted wait. Fix it here, since the change is small and local to `journal.ts`. |
| Buttons stacked at desktop width | Put them on one row (UXR-6). |
| Accessibility | The form has an accessible name, "Accept or send back the handback for …", the label is tied to the textarea by `for`, and both buttons are native and keyboard reachable. Both are disabled in flight (N1 fix), but the disabled state isn't visible (UXR-2). The empty-reason error sets `aria-invalid` and `aria-describedby` and moves focus to the field, so the message is read as the field's description on focus. It has no live region, which is acceptable because focus moves to the field. Focus after a press is unverified (UXR-10). I didn't verify screen reader behaviour. |

## Art direction within DC09

No artwork is affected. The change is text, form controls and meta lines on the journal page. All AD01–AD08 rows: not tested, nothing to assess.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01–AD08 | Not tested: no artwork on this surface | None | None |

## Craftsmanship checks

Run on the headless Chromium renders supplied: 380×720 and 1180×820 at 2×, both themes. These are browser renders of the web workspace, not native or Electron captures. The supplied widths don't include 1440×900.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | All `journal-return-*` | Both | Both | Headings, meta, buttons | Sentence case throughout. No uppercase or monospace. | None |
| DC-A02 | Not tested | None | None | None | Navigation unchanged | Sidebar not touched by the branch | None |
| DC-A03 | Not tested | None | None | None | No crew rows on this surface | None | None |
| DC-A04 | Not tested | None | None | None | No long answer rendered | No render has a long reason. `quoted()` collapses long words behind "Show all" (`journal.ts:296`), which I didn't see rendered. | Add one long-reason render in a later pass |
| DC-A05 | Pass | `*-compact-*` | 380×720 | Both | Status lines and quotes | Status and quote wrap in full, with no clipping. The breadcrumb ellipsizes "Build Marlotte …", which predates the branch. | None |
| DC-A06 | Fail | `offered`, `stale`, `unkept` | Both | Both | Voyage page | The summary contradicts the content ("Nothing." over a waiting handback), and the reason appears twice | UXR-1, UXR-5 |
| DC-A07 | Not tested | None | None | None | No workspace blocks | None | None |
| DC-A08 | Pass | `offered-desktop-*` | 1180×820 | Both | Handback disclosure | The handback outcome leads and the form follows it | None |
| DC-A09 | Fail | `recorded`, `superseded` | Both | Both | Step meta | "Awaiting verification · Sent back" disagrees with the record | UXR-7 |
| DC-A10 | Fail | `inflight-*` | Both | Both | Sitting buttons | The disabled state is invisible. Focus after a press is untested. | UXR-2, UXR-10 |
| DC-A11 | Done | This record | None | None | None | Three Major findings, none Blocking | The owning Job corrects them before landing |

## Shared component assessment

- **Reused:** the journal's Sitting form pattern (`data-answer` and `data-accept`), `outcome()` and `quoted()`, the `explain` invalid-field note, and native buttons with the theme's control border.
- **Missing shared components:** none needed. A shared disabled treatment exists in the theme and wasn't applied (UXR-2).
- **Bespoke where a shared one exists:** none.

## Words and composition

- **Product terminology:** "Handback", "Send back", "Accept", "Engine" and "Voyage" are correct. There's no Job, Fleet or Armada wording. The outdated message leaks `voyage.entries` and "version 2", and says "this desktop" (UXR-3). Breadcrumbs read "Build Marlotte / Home" while the Voyage page is open, which predates the branch and is out of scope. I'm noting it here only.
- **Editorial quality:** the copy is mostly short and plain. "Recorded. This doesn't start the work again." states a material consequence well. The defects are the repeated reason (UXR-5), "not recorded" said twice (UXR-8), the unexplained `unkept` (UXR-9) and a long label (UXR-11).
- **Visual composition:** a clear stack with the evidence before the judgment. The two peer buttons sit on separate rows (UXR-6).
- **Interaction quality:** the press is acknowledged at once and double sends are prevented. The sibling's disabled state isn't visible (UXR-2), and keyboard focus after a press is untested (UXR-10).
- **Editorial pass:** the input records none. The render index lists two observations the implementer left unchanged for this review: "Nothing." and the stacked buttons.
- **First mate communication:** not applicable. First mate doesn't speak on this surface.

## Design decisions

- **Existing approved requirements applied:** N3, no Accept after a send-back, under the api.md desktop discipline and "nothing is rolled back silently". The truthful-state rule and DC08 for "Waiting on you".
- **Proposed refinements:** UXR-1 to UXR-11 are all routine corrections. None needs the owner.
- **New decisions needing the owner's approval:** none.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Fieldnotes and Midnight renders, read as PNGs | None |
| Widths | Partly | 380×720 and 1180×820 | 1440×900 not supplied |
| Interaction states | Partly | offered, form-empty, form-error, inflight, recorded, held, stale, superseded, outdated, accepted, unkept | No hover or focus renders of the buttons, and no focus render after a press |
| Assembled composition and long content | Partly | Whole page in every render | No long reason or long handback |
| Visible copy | Yes | Read every string in the renders I opened, and the copy in `journal.ts` and `development.ts` | None |
| Contrast | No | None | Attention ink for "Not recorded" and the error line not measured. The web theme has no contrast test I could cite. |
| Keyboard and focus | No | Code reading only | UXR-10 |
| Names and roles | Yes | Code: form `aria-label`, label `for`, `role="status"`, `aria-invalid` and `aria-describedby` | None |
| Screen reader | No | None | Unverified: the owner hasn't checked it with VoiceOver |
| Text scaling | No | None | Not honoured yet |
| Reduce Motion | No | None | No motion on this surface |

I opened 13 of the 48 PNGs: offered, inflight, form-error, recorded, stale, unkept, held, superseded, outdated, outdated-home, accepted, and a second width or theme of form-error and inflight. The other 35 are the same states at another width or theme. I relied on `index.md` and the ux-lab summary (0 failures) for those. I didn't run ux-lab, the tests or any render myself, and I opened no window.

## Engineering handoff

1. UXR-1: list a waiting handback in "Waiting on you" (`journal.ts:410-422`).
2. UXR-2: add a `:disabled` style for `button[data-sitting]` (`theme.css:2140`).
3. UXR-3: write the outdated copy in product words (`journal.ts:390`, `:400`).
4. UXR-4, 5, 7, 8, 9: wording and quote fixes in `journal.ts:174`, `:229`, `:284-285`, `:289`.
5. UXR-6: put the buttons on one row (`journal.ts:233-234`, `theme.css:2132-2140`).
6. UXR-10: add the keyboard focus test.
7. Render again in both themes at both widths, plus 1440×900, and ask for a re-review of UXR-1 to UXR-3.

## Independence

`ux-reviewer` subagent of the implementing session. It's a separate context but the same model family, so independence is partial. I didn't see the implementer's reasoning beyond the render index and the code review file. As the dispatcher asked, this record is written beside the evidence rather than in `docs/design/reviews/`, and I added no rows to `findings.md`. The owning Job should copy it to `docs/design/reviews/2026-12-17-voyage-return-implementation.md` on the branch and add the rows. The owning Job copied it here and added the rows; apart from the Input line and the Resolution, the text is the reviewer's.

## Resolution

Filled in by the owning Job (the desktop/return implementer). The fixes are in `958069b`. `48a8adb` follows from finding 9: once the owner's words go back in the field, they are no longer quoted above it as well. Each behaviour change has a test in `desktop/tests/sitting.cjs` or `desktop/tests/journal.cjs`. With the implementation stashed, 9 sitting tests and 1 journal test failed. `workspace/tools/sitting-press.cjs` checks the press behaviour in headless Chromium: 34/34 on the fixed stage and 12/34 on `e6639b0`.

| Finding | Resolution |
|---|---|
| 1 | "Waiting on you" lists each waiting handback as one line, "Handback for step N, Title". The line is a button that opens that step's Handback, scrolls to it and focuses its summary. Home counts handbacks too, for example "2 questions and 1 handback wait on you in X", and a recorded return clears the count. `958069b` |
| 2 | Disabled buttons use muted ink, a divider border, no fill and the default cursor, and they get no hover fill. The pressed button keeps full ink and focus and is marked `aria-disabled`. The words are read-only while a press is in flight and are editable again after a too-long reply. `958069b` |
| 3 | "The Engine is older than this version of Marlotte, so it can’t show the journal. Update the Engine and the journal appears here." The Home row reads "Engine needs updating". The operation name and version no longer appear. `958069b` |
| 4 | The "Sent back:" and "Accepted:" prefixes appear only on a recorded outcome. Held, stale and unkept outcomes quote the words without a prefix. `958069b` |
| 5 | Once the journal shows the owner's return, the Sitting outcome doesn't quote the same words again, so a recorded send-back shows its reason once, under "Sent back by you". `958069b` |
| 6 | Accept and Send back share one wrapping row (`[data-sitting-actions]`). The error line comes after that row, so it never moves a button. This was checked at 380 and 1180. `958069b` |
| 7 | Once the owner has returned a handback, the step reads "Sent back" in place of "Awaiting verification". `958069b` |
| 8 | "Not recorded. A newer handback arrived first." `958069b` |
| 9 | (superseded below) An unkept accept reads "Not recorded. Marlotte was updated before it was sent. Accept it again if you still mean it." The owner's words go back in the field (`958069b`) and are not quoted above it as well (`48a8adb`). R1a: each saved action now records when it was `made`, and an accept made before the waiting handback reads "A newer handback arrived first." with an empty field. A saved action from before this change uses its last `at`. `958069b` |
| 10 | `sitting-press.cjs` proves focus in headless Chromium. After a press, focus stays on the pressed button, and after the redraw it lands on the recorded outcome. The waiting link moves focus to the Handback summary. Unverified: focus in packaged Electron, what VoiceOver announces, and an Electron capture. The tool hard-codes the local browser path and doesn't run in CI. `958069b` |
| 11 | The label reads "Your reason". `958069b` |

Focus in packaged Electron and what VoiceOver announces remain unverified, so finding 10 is resolved in headless Chromium only. Its status in the findings log is resolved, and this record carries the caveat.

The recheck at `1c12284` passed. Its follow-ups are in the commit that adds this paragraph:

| Item | Resolution |
|---|---|
| R-1, filed as UXR-20261217-return-12 | A handback stays listed in "Waiting on you" while the owner's press is sending, held, unknown or unchecked, with its state, for example "Handback for step 1, Decide in the desktop · Not recorded yet". It drops off once the press is recorded. A held answer already stayed listed with its state, so both now follow one rule. A recorded answer still keeps its card in place until the app closes. That card is where the press happened and where focus lands, as the earlier Sitting review asked. A recorded send-back's place is its step. At 380 the state wraps under the name |
| Code M2 | In a read-only app, a handback the Engine shows waiting is listed and counted on Home, as questions are. The line is plain text, with no Accept, no Send back and no button, since a read-only page has no controls |
| Code M1 | An accept saved before its handback was kept records no reliable time. `at` moves with every retry. So it claims no cause: "Not recorded. Accept it again if you still mean it." The words are quoted and are not put back in the field. Every accept since `e6639b0` names its handback, so only those older saves are affected. That left `made` with no reader, so it is removed, and with it the R1a wording and "Marlotte was updated before it was sent" |
