# UX review: desktop shell and Voyage overview (restyle A), implementation

| | |
|---|---|
| Date | 2026-12-17 |
| Stage | `implementation` |
| Owning Job | The desktop/restyle-a implementer (lead engineer's session) |
| Build | `desktop/restyle-a` at `eddc03a`, diff `2b1c07a..eddc03a` |
| Reviewer | `ux-reviewer` subagent of the dispatching session |
| Input | The dispatch prompt, `renders/index.md`, `renders/method/probe.txt` and `render.txt` beside this file |

## Summary

The shell is the right shape. The path, the Ship switcher crumb, the rail tree with its glyphs, the overlay below 64em and the Needs you band all follow the v25 and v26 entries, and Midnight keeps the diamond as the band's only attention colour. The overview does not reach its target layout. An outer 744 px cap squeezes the two columns into the old reading measure, so at 1440 and 1180 the briefing is narrower than the plan and a third of the window is empty. Separately, the band keeps saying "Needs you" after the owner has answered, which contradicts the rail and Home.

## Verdict

Changes required. In the dispatcher's terms that is **not ready**: one Blocking finding (B1). The fixes are small and local to `theme.css` and `journal.ts`. After B1, M1 and M2 are fixed, a render recheck at 1440, 1180 and 1024 in both themes is enough. No full re-review is needed.

## Findings

Ranked. Line numbers are at `eddc03a`.

### UXR-20261217-restyle-a-1: the overview is still capped at 744 px, so the briefing is the narrow column

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Voyage overview layout, `[data-columns="2"]` |
| Issue | At 1440 the band and both columns end at x≈1075 css px. Measured on the render, the whole overview is 744 px: briefing 344, gap 40, plan 360. The plan column sits at its 360 px minimum, so the briefing is narrower than the plan, the reverse of the spec. About 330 px to the right stays empty. 1180 measures the same 744. The cause is that `journalHTML` returns a `section.journey[data-journal=ready]` that is nested inside the pane `development.ts` creates, which is also `section.journey`. That outer pane keeps `.development .journey { width: min(100%, var(--desk-width)) }` (`theme.css:1781-1782`), and the new `--desk-overview: 1120px` on the inner section (`theme.css:2136`) can't grow past its parent. The squeeze also causes the "Awaiting verification · / Accepted by you" wrap the engineer calls pre-existing. At 1024 and 380, where nothing was capped, that line stays on one line. |
| Evidence | `journal-one-wide-*`, `journal-several-wide-midnight`, `journal-none-wide-fieldnotes`, `journal-running-desktop-midnight`, measured from pixels. `theme.css:1781`, `:2136-2137`. `development.ts:1412` (`pane.innerHTML = journalHTML(view)`). The probe's "2 columns at 1440" passes, but it counts columns and doesn't measure them. |
| Authority | `desktop-composition.md`, Layout: "the briefing wider … lift that cap for the overview, or give it its own role, and keep 744 for the reading pages". `desktop-overview-panels` (ledger v26, step 1). DC05: primary content leads. |
| User impact | At normal Mac window widths, First mate's handoff, the thing to read first, gets the cramped column. Status lines wrap, and the window looks unfinished. This is the main thing pull request A was meant to change. |
| Correction | Lift the pane's cap while it holds the overview. Either drop the inner `.journey` class or wrapper, or add `.development .journey:has(> [data-journal=ready]) { width: min(100%, var(--desk-overview)); }` beside `theme.css:1781`. Then make the band full width as the spec says: remove `[data-waiting]` from the 744 list at `:2137`, so its edges line up with the columns. Title, goal and meta can keep the 744 measure. Check that the container query at `:2140` still stacks at 1024 with the rail docked. |
| Acceptance criteria | At 1440 the band and the columns share both edges. The briefing column is wider than the plan, about 1.25:1. "Awaiting verification · Accepted by you" stays on one line. At 1024 (docked rail) and at 768 the columns stack in briefing-then-plan order. Re-render the `one`, `several` and `none` states at 1440, 1180 and 1024 in both themes. |
| Design system gap | No |

### UXR-20261217-restyle-a-2: "Needs you" stays up after the owner has answered

| | |
|---|---|
| Kind | Quality (truthful state, DC08) |
| Severity | Major |
| Surface | Needs you band, `band()` and `cards` |
| Issue | `cards` is every `mine` decision plus every `gone` answer (`journal.ts:428-430`). Answered ones are not left out. After the owner records the only open answer, the band keeps the diamond, the "Needs you" heading, the attention fill and `data-needs-you="one"`, with "Recorded." inside. At the same moment `journalWaiting` (`:463-467`) counts it as answered, so the rail diamond and Home's "1 question waits on you" go away, and ⌘⇧D lands on the heading (`needsYouFocus`, `:389-395`). With several decisions, answering the first leaves the answered one in the inline slot while the open ones stay folded below it. |
| Evidence | Code read (inferred, not rendered): `journal.ts:373-386`, `:428-430`, `:463-467`. None of the 72 renders shows an answered, held or refused state in the band. |
| Authority | `needs-you-top-band` (v25, step 1): "Nothing waits: one unboxed line, 'Nothing needs you'". DC08 coherence (craftsmanship addendum). principles.md: show the true state. |
| User impact | The overview's loudest element says the owner is needed when nothing is, while the rail says otherwise. The owner learns to ignore the band. |
| Correction | Split the cards into `open` (no sitting, or `refused`) and `settled` (sending, unknown, held, unchecked, recorded, stale, and `gone`). Draw the heading, diamond, keycap and attention styling only when `open` is non-empty, with the first *open* card inline and the other open cards as rows. Keep settled answers where they were, so context isn't lost, as quiet rows below the open ones without a diamond, or under "Nothing needs you" when nothing is open. Derive `data-needs-you` from `open`. |
| Acceptance criteria | Renders (both themes, 1440 and 380) of: one decision recorded; several with the first recorded; one held. With nothing open the band is the unboxed "Nothing needs you" line and the answer still shows. The rail glyph, Home's line and the band agree in every state. A unit test in `desktop/tests/journal.cjs` for each. |
| Design system gap | No |

### UXR-20261217-restyle-a-3: plan portraits are forced into an 18 px circle at cover fit

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Plan row holder, `face()` and `[data-holder] .face` |
| Issue | `theme.css:2173` sets `border-radius: 50%; object-fit: cover` at `--desk-face: 18px`. In `journal-running-desktop-midnight` (1180) the Surveyor's portrait next to "Surveyor · OpenAI" is an 18 px figure whose edges look cut by the frame, and the role isn't recognisable. The CSS forces a circular clip and cover fit whatever the pack declares. The clipping is certain from the code; at this size I can't see exactly how much of the figure is lost. |
| Evidence | `journal-running-desktop-midnight.png`, step 3. `theme.css:1281` (`--desk-face`), `:2173`. |
| Authority | DC04: "contain fit, no forced circular clipping". `crew-art-fit` (pack `fit`, default `contain`). Both are step 1. |
| User impact | The crew's identity doesn't read. The portrait is noise beside the name. |
| Correction | `object-fit: contain`, no radius on `img.face`. Keep the circle only on `[data-monogram]`. Raise `--desk-face` toward the established thread identity size (28 pt gutter) or the 36 px candidate, or at least 24, and check the row height. Honour the pack's `fit` if the bridge exposes it. If it doesn't, contain is the default. |
| Acceptance criteria | `running` at 1440 and 380 in both themes shows the whole, uncropped Surveyor figure. The monogram rows keep their alignment with portrait rows. |
| Design system gap | No |

### UXR-20261217-restyle-a-4: a waiting row in the band has no disclosure cue

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `details[data-needs-row]` |
| Issue | The summary is a grid (`theme.css:2160`), which removes the disclosure marker. Each row shows a diamond and link-coloured text. Every other disclosure on the page ("In flight and open questions", "Handback") uses ▶. Nothing on screen shows that the row opens in place or whether it is open, and the diamond repeated on every row adds attention noise in both themes. |
| Evidence | `journal-several-1024-fieldnotes`, `journal-several-wide-midnight`, `journal-several-compact-midnight`. |
| Authority | `desktop-composition.md`, band: "A row opens its decision inline in the band". DC06: disclosure is legible. |
| Correction | Give the row the page's disclosure triangle (or chevron) in the glyph slot, rotating when open, and drop the per-row diamond. The heading's diamond already marks the band. Keep the question in ink, not link colour. |
| Acceptance criteria | `several` renders show a ▶ per row in both themes. An opened row is rendered once. |
| Design system gap | No |

### UXR-20261217-restyle-a-5: an open Voyage shows an unnamed ring glyph

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Rail Voyage rows, `railVoyage` |
| Issue | `glyph` maps `open` to `dot` (`journal.ts:476`), drawn as a small ring (`none`, `empty` and `running` renders). The status table gives `open` no word and no glyph, and since `voyageText` is empty for `open`, the ring has no accessible name either. |
| Evidence | `journal-none-wide-fieldnotes`, `journal-empty-desktop-fieldnotes`, `journal-running-desktop-midnight`. `journal.ts:476-480`. |
| Authority | `desktop-composition.md`, Rail table (`open`: "None, as today"), and Accessibility: "Every glyph that carries meaning has an accessible name". |
| Correction | Leave the glyph slot empty for `open`, keeping the 24 px slot so titles stay aligned. Remove `dot` from `ui.ts` if nothing else uses it. |
| Acceptance criteria | An open, not-waiting Voyage row shows its title at the same x as the others, with no glyph. |
| Design system gap | No |

### UXR-20261217-restyle-a-6: the ⌘⇧D keycap sits at the far edge, not beside the heading

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Band heading keycap |
| Issue | `margin-inline-start: auto` (`theme.css:2161-2162`) pushes the keycap to the band's right edge, about 480 px from "Needs you" at 1440. Once B1 widens the band it ends up farther still. |
| Evidence | `journal-one-wide-*`, `journal-lost-1024-midnight`. |
| Authority | `needs-you-shortcut` (v25): "A ⌘⇧D keycap sits beside the 'Needs you' heading". |
| Correction | Keep the heading keycap next to its label, with an 8 px gap. Leave the button keycap rule (`:2165`) as it is. |
| Acceptance criteria | The keycap is within one gap of the heading text at every width of 768 or more. |
| Design system gap | No |

### UXR-20261217-restyle-a-7: shortcuts and the Voyages group are hidden from assistive technology

| | |
|---|---|
| Kind | Quality (accessibility) |
| Severity | Minor |
| Surface | Band heading, rail tree, rail toggle |
| Issue | (a) Both keycaps are `aria-hidden`, but only Record answer carries `aria-keyshortcuts`. Nothing exposes ⌘⇧D (`journal.ts:379`). (b) The "Voyages" label is `role="none" aria-hidden` (`development.ts:1085-1089`), so the tree reads as one flat list of places and Voyages. (c) The toggle is named "Sidebar" with no tooltip (`desktop.ts:11`). |
| Authority | `desktop-composition.md`, Accessibility. principles.md: keyboard and accessibility. |
| Correction | (a) Add `aria-keyshortcuts="Meta+Shift+D"` to the band's focus targets, the heading and the "Nothing needs you" line. (b) Name the Voyage rows' grouping: give each Voyage row `aria-describedby` pointing to the label, or wrap the Voyages in a `role="group" aria-label="Voyages"` treeitem-less group if the roving code allows. Otherwise keep the label visible but not hidden. (c) Add `title="Show sidebar (⌘\)"`, switching to "Hide sidebar" while it's open. |
| Acceptance criteria | A probe check reads the shortcut and group names from the accessibility tree (Playwright `accessibility.snapshot`). VoiceOver remains unverified. |
| Design system gap | No |

### UXR-20261217-restyle-a-8: the ⌘↵ keycap is lost after a too-long refusal, and ⌘↵ with nothing chosen does nothing

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Record answer button |
| Issue | `development.ts:1306` and `:1312` set `textContent`, which drops the `<kbd>`. On the too-long path the button is never redrawn, so the keycap is gone for good. ⌘↵ with nothing chosen is a silent no-op (`:1532-1541`), while a click shows "Choose an option or write an answer." |
| Correction | Restore the label with the keycap through one helper, for example `sit.innerHTML = label + keycap`, or wrap the label in a `<span>` and change only that. Have ⌘↵ call `send.click()` always, so both paths show the same validation. |
| Acceptance criteria | After a too-long refusal the button shows "Record answer ⌘↵". ⌘↵ on an empty form shows the same message as a click. |
| Design system gap | No |

### UXR-20261217-restyle-a-9: path spacing is uneven at 380

| | |
|---|---|
| Kind | Quality (DC02) |
| Severity | Minor |
| Surface | Top row below 48em |
| Issue | In `home-compact-*` and `journal-*-compact-*` the separator sits about 30 px after the chevron and 4 px before the place ("Marlotte ⌄   / Home"). At 1024 and 1440 the spacing is even. Hiding the crumb and its gap at 380 is a reasonable narrow adaptation: the title heads the page. Keep it. |
| Correction | Give the separator equal inline spacing at every width. The gap probably comes from the hidden crumb's flex gap or the header's reduced start padding. |
| Acceptance criteria | Even spacing on both sides of "/" in the 380 renders. |
| Design system gap | No |

### UXR-20261217-restyle-a-10: no render of the open overlay, the focus states or long content

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | Narrow rail overlay; focus rings; long titles and questions |
| Issue | The probe covers the overlay's behaviour (inert, scrim, Escape, focus return), but no PNG shows it drawn, so its shadow, width, scrim tone and the layering over the top row were not judged. No render shows focus rings on the switcher, a crumb or a rail row, or long Voyage titles and long questions in the band and rail. `renders/index.md` also says `several` includes a UX Principal decision, but `views.cjs:39` gives it none, so "Other open decisions" doesn't appear in that state. |
| Correction | Add renders: the overlay open at 380 and 768, in both themes. Focus on the switcher, the Voyage crumb and a rail row. A 90-character Voyage title and a 300-character question, at 1024 and 380. Correct the index line. |
| Acceptance criteria | The renders exist and are named in the index. |
| Design system gap | No |

## Art direction within DC09

The only artwork placed is the crew portrait in plan rows (Expedition pack, Surveyor) and the Ship emblem in the switcher. The emblem is unchanged from main and matches in both themes. The portrait placement fails DC04 (finding 3), which is the binding contract here. No illustration resolved in these renders: the `voyage.atmosphere` slot collapsed as specified.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Not tested. No illustration rendered | None | None |
| AD02 Environmental artwork | Not tested. Atmosphere slot collapsed | None | None |
| AD03 Lighting and color | Not tested | None | None |
| AD04 Character consistency | Fail (from the code, and visible as an unreadable figure). Surveyor clipped to an 18 px circle, `journal-running-desktop-midnight` | Role silhouette lost | Finding 3, re-render `running` |
| AD05 Brand composition | Pass. Emblem inside the switcher, both themes, all widths | None | None |
| AD06 Visual hierarchy | Pass for the band and plan, apart from B1's column inversion | See B1 | B1 |
| AD07 Collection coherence | Not tested. One portrait only | None | None |
| AD08 Customization independence | Pass. Roles without a portrait show monograms and none borrows another's (`crew-role-portraits`) | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | `journal-one-wide-*` | 1440 | Both | Headings, rail label, keycaps | Sentence-case "Voyages" label. Monogram initials are literal | None |
| DC-A02 | Pass at 1024 and above, fail at 380 | `journal-none-wide-fieldnotes`, `home-compact-fieldnotes` | 1440, 380 | Both | Rail rows, path | The rail's icon and label slots line up across places, Voyages and the child view, and selection moves nothing. The 380 path spacing is uneven | Finding 9 |
| DC-A03 | Fail | `journal-running-desktop-midnight` | 1180 | Midnight | Plan holder portrait | Circular crop at cover fit | Finding 3 |
| DC-A04 | Not tested | None | None | None | Band questions | No long question rendered | Finding 10 |
| DC-A05 | Not tested | None | None | None | Rail and crumb truncation | No long title rendered. The crumb ellipsizes (`max-width: 42vw`) and its full text isn't otherwise exposed | Finding 10 |
| DC-A06 | Fail | `journal-one-wide-*`, `journal-several-wide-midnight` | 1440, 1180 | Both | Overview layout | Briefing narrower than the plan, empty right third | B1 |
| DC-A07 | Not tested | None | None | None | None | No workspace surface in this change | None |
| DC-A08 | Not tested | None | None | None | None | Review is pull request B | None |
| DC-A09 | Fail (inferred from code) | None | None | None | Band vs rail and Home | They disagree once an answer is recorded | Finding 2 |
| DC-A10 | Pass for keyboard by probe. Theme switch not tested | `probe.txt` | 380, 768, 1024, 1440 | Fieldnotes | Rail tree, overlay, ⌘⇧D, ⌘\ | 37 checks pass. No motion was added, so Reduce Motion has nothing new to keep | Finding 7 for names |
| DC-A11 | Done | This record | All | Both | Whole shell and overview | Findings 1-10 | Below |

## Shared component assessment

- Reused: `ui.ts` `icon`, `emblem` and `escape`. `journal.ts`'s `decision`, `answer` and `outcome`, restyled rather than rewritten, as the note asks. The established Fieldnotes `selection-edge` treatment for the current row.
- Missing shared components: none required. `rail.ts`'s `railMove` is cleanly separated and testable.
- Bespoke where a shared one exists: the band's waiting rows drop the page's disclosure marker (finding 4). The keycap is a new local style. Fine for now, but it should match the gpui `keycap` spec when that lands.

## Words and composition

- **Product terminology:** Pass. Ship, Voyage, Overview, First mate, crew, Engine ("The Engine isn't answering. Trying again…"). No Job or Fleet. "Handoff" for the briefing is the journal's own term and is fine. No eyebrow, no "Consultation", no "Material", none of the not-adopted reference words.
- **Editorial quality:** Mostly good. Nothing is said twice in the band: the note "Your answers are recorded as yours on this app's word. Answering doesn't start or stop any work." is required by the spec. "Nothing needs you" with a check is right. Before the read, the "Voyage" placeholder in the path and the rail is honest but generic, and acceptable. "Plan · Revision 1 / No plan recorded." in `empty` contradicts itself, but that predates this branch. Note it for the journal work.
- **Visual composition:** The band reads first and holds one clear action. Midnight's band uses `elevated` and a divider, with the diamond as its only attention colour: pass. Fieldnotes tints the band with attention, which the ruling allows, since it only limits Midnight. Composition problems: B1 (measure), finding 4 (row cue), finding 6 (keycap placement).
- **Interaction quality:** The roving tree, ⌘⇧D, ⌘\, the scrim, inert and Escape-to-toggle are correct by the probe. Truthfulness: rail statuses come only from the Engine. Before the read the row is "Unknown" with the generic Voyage mark, and other Voyages are not invented. The open Voyage alone carries the waiting diamond, named "Waits on you". The band's post-answer state is the exception (finding 2).
- **Editorial pass:** The input lists three changes: crumb hidden below 48em, `--attention` for the rail diamond, and "Unknown" before the read. All three are visible and right.
- **First mate communication:** Not applicable. First mate doesn't speak in these surfaces beyond the quoted handoff, which is agent voice and exempt.

## Design decisions

- **Existing approved requirements applied:** `needs-you-top-band`, `needs-you-shortcut`, `crew-role-portraits`, `desktop-target`, `desktop-navigation`, `ship-switcher` and `desktop-overview-panels`, as built to by `desktop-composition.md`.
- **Proposed refinements (not approved until the owner says so):** None.
- **New decisions needing the owner's approval:** None from this review. Noted, not ruled: v25 says the inline decision is "the decision blocking the most work", but the Engine records nothing about blocking, and `desktop-composition.md` (Open) says not to settle that in code. Journal order is the honest fallback. The engineer has put it to the owner. Handbacks in the band wait on `desktop/return` (see UXR-20261217-return-1). When they arrive they must follow the same open/settled split as finding 2.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Renders in both themes | Live theme switch |
| Widths | Yes | 380, 1024, 1180 and 1440 renders. Columns at 768 by probe | No 768 render |
| Interaction states | Partly | The band's one, several and none states; lost; unreachable; empty; running; Home; operator | Answered, held and refused band states. Hover. An opened waiting row. Open overlay (finding 10) |
| Assembled composition and long content | Partly | Full-page renders | Long titles and questions (finding 10) |
| Visible copy | Yes | Every string in the 21 renders listed below | None |
| Contrast | Partly | By eye. Token roles unchanged except the new band fill and border mixes | No measured contrast for the Fieldnotes band tint, the keycap `--muted` on `--elevated`, or the 9 px monogram |
| Keyboard and focus | Partly | `probe.txt` (37 checks), code read of `rail.ts` and `development.ts` | Focus rings not rendered. Electron suites not run |
| Names and roles | Partly | Code read. The probe reads "Waits on you" and "On hold" | ⌘⇧D and the Voyages group (finding 7) |
| Screen reader | No | None | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | None | Unavailable: not honoured yet |
| Reduce Motion | Not applicable | No motion added | None |

Renders opened: `journal-one-wide-fieldnotes`, `journal-one-wide-midnight`, `journal-one-compact-fieldnotes`, `journal-several-1024-fieldnotes`, `journal-several-wide-midnight`, `journal-several-compact-midnight`, `journal-none-wide-fieldnotes`, `journal-empty-desktop-fieldnotes`, `journal-running-desktop-midnight`, `journal-lost-1024-midnight`, `journal-unreachable-wide-midnight`, `home-wide-midnight`, `home-compact-fieldnotes`, `operator-wide-fieldnotes`. The other 58 were not opened. They differ from these only by theme or width, and the `ux-lab` summary in the index reports no failures. I didn't rerun the renders, the probe or any tests. I read `method/render.txt` and `probe.txt` as given.

## Engineering handoff

1. B1: lift the pane cap for the overview and make the band full width (`theme.css:1781`, `:2136-2137`). Re-render `one`, `several` and `none` at 1440, 1180 and 1024 in both themes, and check the column ratio and the one-line status.
2. Finding 2: split open from settled cards in `band()` and `journalHTML` (`journal.ts:373-386`, `:428-438`). Add unit tests and renders of the answered, held and refused states.
3. Finding 3: portrait `contain`, no circle, a larger slot (`theme.css:1281`, `:2173`).
4. Findings 4 to 9 together: row disclosure cue, empty `open` glyph, keycap placement, aria shortcuts and group, ⌘↵ keycap and validation, 380 path spacing.
5. Finding 10: add the missing renders and correct the index. Send the 1440 and 1024 renders of steps 1 and 2 back for a render-only recheck.
6. Add these ten rows to `docs/design/reviews/findings.md`, and copy this record to `docs/design/reviews/2026-12-17-desktop-restyle-a-implementation.md` on the branch. I wrote it here, at the dispatcher's path, following the `desktop-return` precedent, and edited nothing in the repository.

## Independence

`ux-reviewer` subagent, started from the dispatch prompt, the branch diff, the design authority on `main` and the rendered evidence. I didn't see the implementer's conversation or reasoning beyond the prompt and `renders/index.md`. I ran no renders or tests myself: B1 was measured from the supplied PNGs, and finding 2 comes from reading the code.

## Recheck at 46fe198

| | |
|---|---|
| Date | 2026-12-17 |
| Stage | `implementation` (recheck) |
| Owning Job | The desktop/restyle-a implementer (lead engineer's session) |
| Build | `desktop/restyle-a` at `46fe198`, against base `main` `018effe` |
| Reviewer | `ux-reviewer` subagent of the dispatching session |
| Input | The dispatch prompt, `ux-review.md`, `renders/index.md`, `renders/method/render.txt`, `extra.txt` and `probe.txt` beside this file, and the diff in the worktree `wt-restyle-a` |

### Summary

All ten findings from the first review are fixed on screen. The overview now reaches its target layout: the band runs full width, the briefing leads at about 1.25:1, and status lines stay on one row. The band now settles truthfully once the owner has answered. The new work is mostly right: oldest-first ordering, quiet settled lines, ⌘⇧D from anywhere, and the polite "Nothing needs you". Two things are still untrue. When no Voyage is recorded, the rail draws a Voyage that doesn't exist. In Midnight, a refused or held answer turns the band's text amber, which breaks the band's one-attention-colour rule.

### Verdict

Changes required. In the dispatcher's terms this is **ready with fixes**. There is no Blocking finding. The two Majors (11, 12) are small and local, and both must be fixed before merge. The Minors can land in the same change or be dispositioned. A render recheck of the named states is enough, with no full re-review.

### Status of the first review's findings

| Finding | Status | Seen in |
|---|---|---|
| 1 (Blocking) 744 px cap | Fixed. The band and both columns share both edges. The briefing measures about 841 css px against the plan's 672 (about 1.25:1). "Awaiting verification · Accepted by you" sits on one line at 1440 and 1180 | `journal-one-wide-midnight`, `journal-running-desktop-fieldnotes`, probe "verification line on one line at 1180" |
| 2 (Major) band stays after answering | Fixed. The band reads "Nothing needs you" and keeps the answered card below it, dimmed. The rail diamond is gone | `journal-answered-wide-midnight`, `journal-running-desktop-fieldnotes` |
| 3 (Major) portraits forced into a circle | Fixed. The Surveyor portrait renders square-contained at 24 px, while monograms stay round | `journal-running-desktop-fieldnotes`, `theme.css` `--desk-face`, probe |
| 4 row disclosure cue | Fixed. Decision rows show ▶ in ink | `journal-several-wide-*` |
| 5 open-Voyage glyph | Fixed. An open Voyage has an empty glyph slot and stays aligned, and its name is in the visually hidden words | `journal-running-desktop-fieldnotes` (Desktop restyle row), `journal.ts` `railVoyage` |
| 6 keycap position | Fixed. ⌘⇧D sits beside the heading | `focus-rail-row-wide-midnight` |
| 7 accessibility names | Fixed in code and probe (`aria-keyshortcuts`, toggle title and label, Voyages `aria-describedby`). Not heard: screen reader unverified | `desktop.ts`, `probe.txt` |
| 8 ⌘↵ | Fixed. The keycap is restored, and ⌘↵ on an empty form presses Record answer, so it says what's missing | `focus-rail-row-wide-midnight`, `development.ts` keydown handler, probe |
| 9 path spacing at 380 | Fixed. "Marlotte ⌄ / Overview" is evenly spaced | `journal-several-compact-fieldnotes` |
| 10 missing renders | Fixed. Overlay, focus and long renders exist, and I viewed them | `overlay-open-768-midnight`, `focus-rail-row-wide-midnight`, `journal-long-1024-midnight` |

### Findings

Ranked. Line numbers are at `46fe198`.

#### UXR-20261217-restyle-a-11: with no Voyage recorded, the rail shows a phantom "Voyage › Overview"

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Rail, Voyages group, `JournalView` state `empty` |
| Issue | The Engine has recorded no Voyage, but the rail still shows a "Voyages" label and a "Voyage" row, expanded to a selected "Overview" child. Home, meanwhile, says "No Voyage recorded". The rail offers a Voyage and a view that don't exist. Choosing them opens a page that says there's nothing there. |
| Evidence | `renders/shortcut-none-wide-midnight.png`. `workspace/browser/development.ts:1424` (`rail.hidden = false` runs in journal mode whatever the state; the label follows at `:1159`/`:1162`). |
| Authority | `desktop-composition.md`, rail: "A view that doesn't exist yet in the app is not shown". DC08 / principles: show the true state. Spec step in `authority.md`: approved composition spec. |
| User impact | A first-run person sees a Voyage they never started, and the rail and Home disagree. It's also the exact state where ⌘⇧D says "Nothing needs you", so the rail contradicts that line. |
| Correction | In `observe()`, when `view?.state === 'empty'`, set `rail.hidden = true` and drop the listed rows, so the "Voyages" label hides with it. Keep the placeholder row for `null`, `unreachable`, `unavailable` and `outdated`: a Voyage is presumed there and the page says what's true. |
| Acceptance criteria | `shortcut-none-wide-*` re-rendered shows Home and Conversations only, with no "Voyages" label. `journal-unreachable-wide-fieldnotes` is unchanged. The probe gains an assertion that the rail has no Voyage row in `empty`. |
| Design system gap | No |

#### UXR-20261217-restyle-a-12: in Midnight, held, refused and unknown answers colour the band's text amber

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Needs you band, `[data-sitting-state]` and `[data-invalid]` inside `[data-waiting]` |
| Issue | "Not recorded." renders in the attention colour (`#e3b47d`) inside the band, beside the diamond. "Choose an option or write an answer." does the same. The rules aren't scoped, so they apply in the band as well as in the plan. |
| Evidence | `renders/journal-refused-wide-midnight.png`. `workspace/design/theme.css:2266` (`[data-sitting-state=held|unknown|refused|stale] strong { color: var(--attention) }`), `:2294` (`[data-invalid] { color: var(--attention) }`). |
| Authority | Ledger v25 `needs-you-top-band`: "in Midnight the only attention colour in the band is the small diamond glyph". |
| User impact | Two amber marks compete in the one place meant to have a single cue. The refusal looks like a second thing needing attention rather than the state of the answer. |
| Correction | Add a Midnight override after `:2294`: `[data-theme=midnight] .development [data-journal] [data-waiting] :is([data-sitting-state] strong, [data-invalid]) { color: var(--ink); }`. Bold ink carries the state. Keep `[data-final] strong` on `--failure`, which is a failure role, not attention. Fieldnotes is unaffected by the rule and can stay as it is. |
| Acceptance criteria | Re-render refused, held, unknown and the invalid-submit state at 1440 in Midnight. The only amber pixel in the band is the diamond. |
| Design system gap | No |

#### UXR-20261217-restyle-a-13: ⌘⇧D in the unknown state opens the overview but lands nowhere useful

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | ⌘⇧D (`sitting-shortcut`), `JournalView` `null`, `unreachable`, `unavailable`, `outdated` |
| Issue | This is the open interpretation, ruled under Design decisions. Opening the overview and not saying "Nothing needs you" are both right. But `needsYouFocus` returns null, so focus stays on the pane section. The section's name is only "Voyage", so a keyboard or screen reader user isn't told why nothing is focused. A second ⌘⇧D on the overview does nothing at all. |
| Evidence | `renders/journal-unreachable-wide-fieldnotes.png`. `workspace/components/journal.ts:471-472` (null when not ready), `:514-515` (status line has no id or tabindex). `development.ts:1567-1569` (returns with no target). |
| Authority | `sitting-shortcut` (v27): the shortcut takes the person to what needs them, or says so. DC-A10: focus is never lost. |
| User impact | The person asked "what needs me?" and gets silence. The only answer the app has, "The Engine isn't answering", isn't read to them. |
| Correction | In `journalHTML`'s non-ready branch, render `<p role="status" id="journal-status" tabindex="-1">`. Make `needsYouFocus` return `'journal-status'` when `v` is null or not ready (for `empty` the shortcut already says, so it's never reached). A repeat ⌘⇧D re-focuses the line. Don't move focus later when a read arrives. For ready with `lost`, keep today's band target: the connection-lost notice sits directly above the band. |
| Acceptance criteria | Probe: from Home with the Engine unreachable, ⌘⇧D opens the overview and `document.activeElement.id === 'journal-status'`, which reads "The Engine isn't answering. Trying again…". A focus render shows the ring on that line. A repeat press keeps focus there. |
| Design system gap | No |

#### UXR-20261217-restyle-a-14: double rule between the last waiting row and the settled items

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Needs you band, `[data-needs-rows]` followed by `[data-settled]` |
| Issue | The last `details[data-needs-row]` draws its border-bottom, then `[data-settled]` draws a border-top about 13 px below it. That gives two hairlines where one belongs. |
| Evidence | `renders/journal-several-answered-wide-fieldnotes.png`. `theme.css:2171` (rows), `:2177` (settled border-top). |
| Authority | DC02 composition: one structural rule per boundary. |
| User impact | Reads as a stray empty row and makes the band look assembled from parts. |
| Correction | `.development [data-journal] [data-needs-rows] + [data-settled] { border-top: 0; }`, or drop the border-bottom on the last needs-row. |
| Acceptance criteria | The same render shows a single hairline between the last open row and the first settled item, in both themes. |
| Design system gap | No |

#### UXR-20261217-restyle-a-15: handback lines in the band don't align with decision rows

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Needs you band, `p[data-waiting-handback]` among `details[data-needs-row]` |
| Issue | Now that handbacks share the band's order with decisions, they sit in the same list. But a handback line has no glyph slot. Its text starts where a decision row's ▶ sits (x≈548 css px against ≈571 for decision text), and it's link-coloured while decision rows are ink. When a handback is the oldest and leads, the lead item reads as a stray link rather than the first thing to do. |
| Evidence | `renders/journal-handback-wide-fieldnotes.png`. `journal.ts:531`, `theme.css` `[data-waiting-handback]` rules (around `:2262-2263`). |
| Authority | DC02 alignment, DC06 one list, one form. `needs-you-oldest-first` (v27) makes them one list. |
| User impact | Mixed rows ragged by about 23 px, with two text colours, make the order harder to scan. That's the point of a single oldest-first list. |
| Correction | Give the handback line the same 16 px leading slot as a decision row, holding a "go to step" arrow (→ or chevron) in ink-2. Set its button text to ink and keep the underline on hover. Optionally, when it leads, add the "From <holder> · <time>" meta that decision rows carry. |
| Acceptance criteria | In `journal-handback-wide-*` and a mixed render, handback and decision text share one left edge, and every row has a glyph in the same column. |
| Design system gap | No |

#### UXR-20261217-restyle-a-16: truncated Voyage titles in the rail and the path have no full-title tooltip

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Rail Voyage rows, `[data-crumb]` in the path |
| Issue | Long Voyage titles end in an ellipsis in the rail and in the path crumb. A pointer user can't see the whole title anywhere without opening it. |
| Evidence | `renders/journal-long-1024-midnight.png`. `journal.ts` `railVoyage`, `desktop.ts` crumb. |
| Authority | DC-A05: full secondary text accessible. |
| User impact | Two Voyages with a long shared prefix are indistinguishable in the rail. |
| Correction | Set `title` to the full Voyage title on the rail row's label span and on `[data-crumb]`. The accessible name already carries it. |
| Acceptance criteria | Probe asserts `title` equals the full title on both elements for the long fixture. |
| Design system gap | No |

#### UXR-20261217-restyle-a-17: radio circles sit slightly above the option label's baseline

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Decision options in the band |
| Issue | The radio circle centres about 2–4 css px above the label's x-height ("Fixed width", "Let it resize"). |
| Evidence | `renders/focus-rail-row-wide-midnight.png`, `journal-one-wide-midnight`, `journal-several-compact-fieldnotes`. |
| Authority | DC02. |
| User impact | Small, but visible at 2x. |
| Correction | Align the label row with `align-items: center` on the option, or nudge the input with `margin-block-start`. |
| Acceptance criteria | The circle's centre is level with the x-height middle of its label in both themes. |
| Design system gap | No |

### Art direction within DC09

The only artwork on this surface is the crew portrait (the Surveyor, from the bundled crew set) at 24 px in plan rows, and the Marlotte mark in the path. This change alters only the portrait's container: square, contained fit, no radius. No art asset changed.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Pass. Portrait uncropped, `journal-running-desktop-fieldnotes` | None | None |
| AD02 Environmental artwork | Not tested: none on this surface | — | — |
| AD03 Lighting and color | Pass in Fieldnotes. Not viewed in Midnight at this commit | None seen | Include a Midnight portrait render in the next recheck |
| AD04 Character consistency | Pass. Same portrait as the crew set, not cropped | None | None |
| AD05 Brand composition | Pass. Mark unchanged in the path | None | None |
| AD06 Visual hierarchy | Pass. 24 px face reads as secondary to the step title | None | None |
| AD07 Collection coherence | Pass. Monograms round and portraits square sit together without clashing at 24 px | None | None |
| AD08 Customization independence | Not tested: no customization on this surface | — | — |

### Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | `journal-one-wide-midnight`, `journal-running-desktop-fieldnotes` | 1440, 1180 | Both | Headings, statuses | None | — |
| DC-A02 | Pass with one fail | `journal-running-desktop-fieldnotes`, `shortcut-none-wide-midnight` | 1180, 1440 | Both | Rail rows, glyph slots | 11 (phantom row in empty) | Hide the rail row in `empty` |
| DC-A03 | Pass | `journal-running-desktop-fieldnotes` | 1180 | Fieldnotes | Plan faces and status | None | — |
| DC-A04 | Pass | `focus-rail-row-wide-midnight`, `journal-several-compact-fieldnotes` | 1440, 380 | Both | Band questions, Record answer | 17 (Suggestion) | — |
| DC-A05 | Fail (minor) | `journal-long-1024-midnight` | 1024 | Midnight | Rail, crumb | 16 | `title` with the full title |
| DC-A06 | Pass | `journal-one-wide-midnight`, `journal-running-desktop-fieldnotes` | 1440, 1180 | Both | Overview | None. Briefing leads, no card wall | — |
| DC-A07 | Pass | `overlay-open-768-midnight` | 768 | Midnight | Rail overlay | None. Scrim, content inert | — |
| DC-A08 | Not tested: no consultation or review surface here | — | — | — | — | — | — |
| DC-A09 | Pass | `journal-answered-wide-midnight`, `journal-several-answered-wide-fieldnotes` | 1440 | Both | Band, rail, Home agree after answering | 14 (double rule) | One rule |
| DC-A10 | Pass with findings | `focus-rail-row-wide-midnight`, `shortcut-none-wide-midnight`, `journal-unreachable-wide-fieldnotes`, `journal-refused-wide-midnight` | 1440 | Both | Focus, ⌘⇧D, theme | 12, 13 | See findings |
| DC-A11 | This record. Major findings not yet corrected | — | — | — | — | 11, 12 | Fix before merge |

### Shared component assessment

- Reused: rail tree (`rail.ts` roving tabindex), path crumb, keycap `kbd`, status `role=status` line, `details` disclosure.
- Missing shared components: none required by this change.
- Bespoke where a shared one exists: the handback line is a bespoke `p > button` beside `details` rows (finding 15). It doesn't need a new component, only the row's slot and colour.

### Words and composition

- Product terminology: Voyage, Engine, First mate, Handoff, Plan and Revision are used correctly. Job and Fleet don't appear. "Reported done", "Awaiting verification · Accepted by you" keep accepted and verified apart. The phantom "Voyage" row in `empty` uses the term for something that doesn't exist (11).
- Editorial quality: "Nothing needs you", "· Not recorded yet", "No Voyage recorded for this Ship." and "The Engine isn't answering. Trying again…" are short and true. The consent line "Your answers are recorded as yours on this app's word. Answering doesn't start or stop any work." stays, as already approved. No new verbosity.
- Visual composition: full-width band with columns at 1.25:1 is right. Issues are the double rule (14) and the ragged handback rows (15).
- Interaction quality: ⌘⇧D from another view, with no Voyage open, and with none ever recorded all behave as `sitting-shortcut` asks (probe and `shortcut-none` render). The unknown case needs a focus target (13). The amber text in the band (12) misleads about what needs attention.
- Editorial pass: the input names the settled line, the "/" spacing and the one-row status lines. All three are visible in the renders.
- First mate communication: the band shows First mate's handoff text only as recorded. Not applicable beyond that.

### Design decisions

- Existing approved requirements applied: `needs-you-top-band`, `needs-you-shortcut` (v25), `desktop-target`, `desktop-overview-panels` (v26), `sitting-shortcut`, `needs-you-oldest-first` (v27), the return-1 and return-12 precedents for handbacks and answered cards.
- Ruling on the open interpretation (unknown state, ⌘⇧D). Opening the overview is right, and not saying "Nothing needs you" is right, because it would be false. It is incomplete, though. Move focus to the overview's status line, so the person hears the one true thing the app knows ("The Engine isn't answering. Trying again…" or "Reading the journal…"). A repeat press re-focuses it, and focus doesn't jump when the read later arrives. With an earlier read (`lost`), keep the band target. This is a routine interaction correction within `sitting-shortcut`, recorded as finding 13. It isn't an owner decision.
- Proposed refinements (not approved until the owner says so): none.
- New decisions needing the owner's approval: none.

### Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Viewed renders from the implementer's headless run | Portrait in Midnight not viewed |
| Widths | 1440, 1180, 1024, 768, 380 | Viewed renders | — |
| Interaction states | Answered, refused, handback-led, several, none, unreachable, ⌘⇧D none, overlay open, rail focus | Viewed renders, read the code, read `probe.txt` | Held, unknown and invalid-submit in Midnight inferred from CSS, not seen |
| Assembled composition and long content | Overview at all widths, `journal-long-1024-midnight` | Viewed renders | — |
| Visible copy | Every string in the renders viewed | Read on render | — |
| Contrast | By eye, plus token values | Pixel sampling failed (PIL not installed) | No measured ratios |
| Keyboard and focus | Rail focus ring, ⌘⇧D paths | Render plus `probe.txt` (55 PASS lines) | I didn't run the probe myself |
| Names and roles | `aria-keyshortcuts`, toggle label and title, tree roles, `role=status` | Code read plus probe | — |
| Screen reader | — | — | Unverified unless the owner checked it with VoiceOver |
| Text scaling | — | — | Unavailable: not honoured yet |
| Reduce Motion | — | — | Not tested: no new motion in this change |

I ran no renders, probes or test suites myself. All renders are the implementer's (`render.txt`: 128 renders with 0 errors and 0 overflow; `extra.txt`: 12 renders with 0 errors), and I judged them by viewing them. The Electron suites weren't run.

### Engineering handoff

1. Finding 11: hide the rail Voyage row and the "Voyages" label in `empty` (`development.ts:1424`). Re-render `shortcut-none-wide-*`.
2. Finding 12: Midnight override so the band's text stays ink (`theme.css` after `:2294`). Re-render refused, held, unknown and invalid in Midnight.
3. Finding 13: give the status line `id="journal-status" tabindex="-1"` and make `needsYouFocus` return it in non-ready states. Add a probe line.
4. Findings 14–16: one rule, a handback slot and ink colour, and `title` on truncated titles.
5. Finding 17 is optional.
6. Add rows 11–17 to `docs/design/reviews/findings.md` on the branch. This reviewer didn't write them on `main`.
7. Send the re-renders for a render recheck. No full re-review is needed.

### Independence

Subagent of the dispatching session (`ux-review-workflow.md`, Dispatch). The reviewer saw the diff, the renders, the probe output and the first review, not the implementer's conversation or reasoning.

## Recheck at f87753c

| | |
|---|---|
| Date | 2026-12-17 |
| Build | `desktop/restyle-a` at `f87753c` (one fix commit on `46fe198`) |
| Input | `git diff 46fe198 f87753c`, `renders/index.md`, the renders it lists, `method/extra.cjs`, `method/extra.txt`, `method/probe.txt` |
| Reviewer | `ux-reviewer` subagent of the dispatching session |

I viewed these renders myself: `shortcut-none-wide-*`, `shortcut-unknown-wide-*`, `invalid-answer-wide-*`, `journal-refused-wide-midnight`, `journal-held-wide-midnight`, `journal-unknown-wide-midnight`, `journal-several-answered-wide-*`, `journal-handback-wide-*`, `journal-handback-compact-midnight`, `journal-handback-held-wide-fieldnotes`, `journal-handback-held-compact-fieldnotes` and `focus-rail-row-wide-midnight`. I measured alignment from 2x crops made with `sips`. I ran no renders, probes or suites myself.

### Verdict at f87753c

**Ready with fixes.** There is no Blocking finding. Findings 11, 13, 14, 15 and 16 are fixed on screen. Finding 12 is fixed for text but not for the invalid field's border. The handback glyph added for 15 breaks at 380 (finding 18). Finding 18 is Major and must be fixed before merge. The rest are Minor or Suggestion and can land in the same change. A render recheck of the named renders is enough.

### Status of findings 11–17

| Finding | Status at f87753c | Seen in |
|---|---|---|
| 11 phantom Voyage in `empty` | Fixed. The rail shows Home and Conversations only, with no "Voyages" label, and "Nothing needs you" shows in a polite line. Unknown keeps the placeholder row | `shortcut-none-wide-*`, `shortcut-unknown-wide-*`, probe "empty: the rail shows Home and Conversations only" |
| 12 amber text in the Midnight band | Text fixed. "Not recorded.", "Not recorded yet." and "Checking whether it was recorded…" are in bold ink. "Choose an option or write an answer." is in ink. **Not met for the field.** `textarea[aria-invalid=true]` still draws a full amber border inside the band, so the band has two amber marks (finding 19) | `journal-refused-wide-midnight`, `journal-held-wide-midnight`, `journal-unknown-wide-midnight`, `invalid-answer-wide-midnight` |
| 13 ⌘⇧D when what waits is unknown | Fixed. The overview opens with focus on "The Engine isn't answering. Trying again…" and the ring is drawn. The probe covers a repeat press and the route from Home. My ruling is met | `shortcut-unknown-wide-*`, probe |
| 14 double rule | Fixed. There is one hairline between the last open row and the answered item, in both themes | `journal-several-answered-wide-*` |
| 15 handback alignment | Fixed at 1440. The handback name and the decision summary start at the same x. The chevron sits in ink-2 in the glyph column, and the name is in ink. **It regresses at 380** (finding 18) | `journal-handback-wide-*`, `journal-handback-compact-midnight` |
| 16 full title | Fixed in code (`title` on the rail label and on the crumb). A tooltip can't be seen in a still render, so the probe covers it | probe "long: rail label and crumb carry the full title", diff |
| 17 radio baseline | Improved, but the criterion isn't met. The circle's centre is about 2 css px above the x-height middle of "Fixed width" and "Let it resize", in both themes. It's now centred near the cap height. Still open as a Suggestion (finding 22) | `invalid-answer-wide-*` (crops at 8x) |

### New findings

#### UXR-20261217-restyle-a-18: at 380 the handback chevron sits alone on its own line

| | |
|---|---|
| Kind | Quality |
| Severity | Major (a regression from the 15 fix, at a supported width) |
| Surface | Needs you band, `p[data-waiting-handback]`, compact width |
| Issue | The line is a wrapping flex row (`svg`, `button`, state `span`). When the name is wider than the band, the button wraps as a whole, so the chevron is left alone on the first line and the name starts on the next, at the band's edge. A held handback has the same problem: "· Not recorded yet" wraps to the band's edge, under the chevron, not under the name. |
| Evidence | `renders/journal-handback-compact-midnight.png` (an orphaned "›" above "Handback for step 2, Lay out the Voyage overview"), `renders/journal-handback-held-compact-fieldnotes.png` ("· Not recorded yet" at x 40 against the name at x 60). `theme.css` `[data-waiting-handback]` rules at f87753c. |
| Authority | DC02 alignment. DC-A narrow widths. Finding 15's criterion: one text edge and every glyph in the same column. |
| User impact | The item that waited longest, the first thing to do, looks broken on a phone-width window. |
| Correction | Hang the glyph outside the flow so the name and its state wrap as text: `.development [data-journal] [data-waiting-handback] { position: relative; padding-inline-start: 1.06em; }` and `… [data-waiting-handback] > svg { position: absolute; inset-inline-start: 0; top: calc((1lh - 1em) / 2); }`. Leave the rest of the flex line as it is, or make it `display: block` with the state span inline. |
| Acceptance criteria | `journal-handback-compact-*` and `journal-handback-held-compact-*` show the chevron on the first line of the name, and every wrapped line starts at the name's edge. `journal-handback-wide-*` is unchanged (text at the decision-row edge). |
| Design system gap | No |

#### UXR-20261217-restyle-a-19: in Midnight, the invalid answer field still draws an amber border inside the band

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor (what's left of 12, seen only after a failed ⌘↵) |
| Surface | Needs you band, `textarea[aria-invalid=true]` |
| Issue | The message is now in ink, but the field's border is still `--attention`, with the blue focus ring around it. The band shows two amber marks, and the field gets two rings of different colours. |
| Evidence | `renders/invalid-answer-wide-midnight.png`. `theme.css` last line at f87753c: `.development [data-journal] textarea[aria-invalid=true] { border-color: var(--attention); }`. |
| Authority | Ledger v25 `needs-you-top-band`: in Midnight, the only attention colour in the band is the diamond. Finding 12's acceptance criterion. |
| User impact | Small. The field reads as a second alert rather than "this is what's missing". |
| Correction | Extend the Midnight override: `[data-theme=midnight] .development [data-journal] [data-waiting] textarea[aria-invalid=true] { border-color: var(--ink-2); }`. Bold-ink text and `aria-invalid` carry the state. Fieldnotes stays as it is. |
| Acceptance criteria | Re-render `invalid-answer-wide-midnight`. In the band, the diamond is the only amber pixel. |
| Design system gap | No |

#### UXR-20261217-restyle-a-20: an opened band row repeats its question and draws a rule between summary and body

| | |
|---|---|
| Kind | Quality (editorial) |
| Severity | Minor. It's older than f87753c: this is the first render with a row opened |
| Surface | Needs you band, `details[data-needs-row][open]` |
| Issue | The summary says "What should the empty Voyage say?", a hairline follows, and the body opens with the same question in bold. The article inside the details keeps its own border-top, because the `border: 0` rule only matches `[data-waiting] > article`. |
| Evidence | `renders/invalid-answer-wide-*.png` (the third decision opened). `journal.ts` `decision()` renders `<strong id="q-…">` and `band()` puts it inside the details. |
| Authority | Editorial restraint amendment: no repetition. DC02: one rule per boundary. |
| User impact | The question reads twice, and the row looks like two items. |
| Correction | `.development [data-journal] details[data-needs-row] > article { border: 0; padding-inline: 0; }`, and visually hide the repeated question inside an open row: `details[data-needs-row] > article [id^=q-] { (visually-hidden) }`. Keep the id element, since it names the answer group. |
| Acceptance criteria | With a row opened, the question appears once (in the summary), followed directly by "Asked …" and the form, with no rule between them, in both themes. |
| Design system gap | No |

#### UXR-20261217-restyle-a-21: a settled handback's name is in full ink, brighter than the rest of what's settled

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `[data-settled] [data-waiting-handback] button` |
| Issue | The 15 fix set the handback button to `--ink` everywhere. Under "Nothing needs you", the held handback is now the brightest text in the band. Answered decisions there are in `--ink-2`. |
| Evidence | `renders/journal-handback-held-wide-fieldnotes.png`. |
| Authority | Return-12 precedent and this branch's own rule: what was answered is "read in the secondary ink". |
| User impact | Something already handled looks live. |
| Correction | `.development [data-journal] [data-settled] [data-waiting-handback] button { color: inherit; }` |
| Acceptance criteria | In `journal-handback-held-*` the handback name matches the settled ink, in both themes. |
| Design system gap | No |

#### UXR-20261217-restyle-a-22: radio and "Recommended" still sit a little high (carries 17)

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Decision options |
| Issue | The circle's centre is about 2 css px above the label's x-height middle. "Recommended" sits about 1.5 css px above the label's baseline. |
| Evidence | `renders/invalid-answer-wide-*.png`, options of the first decision. |
| Correction | Put the option row on `align-items: baseline`, and align the radio to the x-height (`margin-block-start: calc((1lh - 1em) / 2 + .2em)`, or `vertical-align: -.125em` in an inline layout). Give the label and "Recommended" one baseline. |
| Acceptance criteria | At 8x, the circle is centred on the x-height and the two words share a baseline. |
| Design system gap | No |

### Not introduced by f87753c, worth a note

- Focus ring on the status line (13): correct and visible in both themes. It runs the full column width around a short sentence, so it reads a little like an empty field. Optional: `width: fit-content` on `#journal-status` and on `[data-nothing]`. Not a finding.
- Home still shows a "Voyage · No Voyage recorded" card with a chevron in `empty` (`shortcut-none-wide-*`). The body of Home isn't restyled in PR A, so this belongs to the Home step, not this branch. It no longer contradicts the rail.

### Evidence defect

`focus-switcher-wide-fieldnotes.png`, `focus-crumb-wide-fieldnotes.png` and `focus-rail-row-wide-fieldnotes.png` are byte-identical to their `-midnight` files (same md5) and render in Midnight. The Fieldnotes focus rings on the shell controls are therefore not evidenced. The other blocks in `extra.cjs` render both themes, so the theme is lost somewhere in the focus block (it clicks a rail row, then Shift+Tab and Tab). Re-render them, and confirm the app isn't resetting `data-theme` on that interaction. If it is, that's a defect to report.

### Craftsmanship checks at f87753c

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | `journal-several-answered-wide-*` | 1440 | Both | Band headings, statuses | None | — |
| DC-A02 | Fail (Major) | `journal-handback-compact-midnight` | 380 | Midnight | Handback glyph column | 18 | Hang the glyph |
| DC-A04 | Pass with a Suggestion | `invalid-answer-wide-*` | 1440 | Both | Options | 22 | Baseline alignment |
| DC-A05 | Pass (probe) | — | — | — | Rail label, crumb | 16 fixed | — |
| DC-A09 | Pass with a fail | `shortcut-none-wide-*`, `journal-handback-held-wide-fieldnotes` | 1440 | Both | Rail matches Home; settled ink | 21 | `color: inherit` |
| DC-A10 | Pass with a fail | `shortcut-unknown-wide-*`, `invalid-answer-wide-midnight` | 1440 | Both | ⌘⇧D focus, invalid state | 19 | Midnight border override |
| DC-A11 | This record. One Major open | — | — | — | — | 18 | Fix before merge |

DC-A03 and DC-A06 to DC-A08 are unchanged by this commit and were not rechecked.

### Validation at f87753c

| Area | Checked | Not checked, and why |
|---|---|---|
| Themes | Both, for every new render except the focus set | Fieldnotes focus rings (evidence defect above) |
| Widths | 1440 and 380 for handback rows | 1024 and 1180 handback rows not viewed. The name fits there at this length, but a long step title would hit 18 too |
| Copy | Every string in the renders viewed. No new strings except the status line's existing text | — |
| Screen reader | — | Unverified unless the owner checked it with VoiceOver |
| Contrast | By eye | PIL unavailable. No measured ratios |

### Rows for `docs/design/reviews/findings.md` on the branch

The branch already marks 11–17 `resolved`. Correct 12 and 17, and add 18–22 with status `open`:

| ID | Severity | Surface | Status |
|---|---|---|---|
| UXR-20261217-restyle-a-12 | Major | Needs you band attention colour in Midnight | `open` until 19 is fixed (text resolved at f87753c) |
| UXR-20261217-restyle-a-17 | Suggestion | Decision option radio alignment | `open`, carried by 22 |
| UXR-20261217-restyle-a-18 | Major | Handback glyph wraps alone at 380 | `open` |
| UXR-20261217-restyle-a-19 | Minor | Invalid field border amber in the Midnight band | `open` |
| UXR-20261217-restyle-a-20 | Minor | Opened band row repeats its question | `open` |
| UXR-20261217-restyle-a-21 | Minor | Settled handback in full ink | `open` |
| UXR-20261217-restyle-a-22 | Suggestion | Radio and "Recommended" baseline | `open` |

I didn't write these rows: the branch belongs to the owning Job, and this record lives in crew evidence, not on the branch.

## Recheck at bae8311

| | |
|---|---|
| Date | 2026-12-17 |
| Build | `desktop/restyle-a` at `bae8311` (one commit on `f87753c`) |
| Input | `git diff f87753c bae8311` in `wt-restyle-a`, the renders below, the tracked record `docs/design/reviews/2026-12-17-desktop-restyle-a-implementation.md` and `findings.md` on the branch |
| Reviewer | `ux-reviewer` subagent of the dispatching session |

I viewed these renders myself: `journal-handback-compact-*`, `journal-handback-held-compact-*`, `journal-handback-wide-fieldnotes`, `invalid-answer-wide-*`, and `focus-switcher-wide-*`, `focus-crumb-wide-*`, `focus-rail-row-wide-*` in both themes. I measured alignment from `sips` crops (the band at 380, and the option rows at 8x). I ran no renders, probes or suites myself. The PNGs are dated 09:31 and the commit 09:32, so they were made from the working tree just before the commit. The diff confirms the CSS they show is what was committed.

### Verdict at bae8311

**Ready.** There are no Blocking or Major findings, and nothing new is broken. Findings 18 to 22 are fixed on screen, and the evidence defect is fixed. Marking all 22 `resolved` is honest under the workflow's definition (fixed, and the record names the commit). Two lines in the tracked record's Resolution section go stale with this recheck. They're editorial, not findings (see "The tracked record").

### Status of findings 18–22

| Finding | Status at bae8311 | Seen in |
|---|---|---|
| 18 handback chevron at 380 | Fixed. The chevron sits on the name's first line. "overview" wraps to the name's edge (x 95 in the 2x crop, the same as "Keep the rail…"). In the held state "· Not recorded yet" wraps to the name's edge too. At 1440 the name still starts where the decision summary does | `journal-handback-compact-*`, `journal-handback-held-compact-*`, `journal-handback-wide-fieldnotes` |
| 19 invalid field border in Midnight | Fixed. In Midnight the field has the blue focus ring and no amber border, and "Choose an option or write an answer." is in ink, so the diamond is the band's only amber. Fieldnotes keeps its amber message and border, as intended | `invalid-answer-wide-*` |
| 20 opened row repeats its question | Fixed. "What should the empty Voyage say?" appears once, in the summary, followed by "Asked 4:30 AM", with no rule between them. In both themes the inline first decision still shows "Keep the rail at a fixed width?" in bold. The hidden `strong#q-…` keeps its id. It uses a clip-path visually-hidden pattern, not `display: none`, so `aria-labelledby` on the form and fieldset still resolves. I read that in the code and didn't hear it: screen reader unverified | `invalid-answer-wide-*`, `journal.ts` `decision()` and `answer()`, `theme.css` |
| 21 settled handback ink | Fixed. Under "Nothing needs you", the held handback name is in the settled ink in both themes | `journal-handback-held-compact-*` |
| 22 radio and Recommended baseline | Fixed. At 8x the circle is centred on the x-height of "Fixed width" and "Let it resize", and "Recommended" shares the label's baseline, in both themes. This also closes 17 | `invalid-answer-wide-*` (8x crops) |
| Evidence defect (Fieldnotes focus renders) | Fixed. All six focus PNGs have distinct md5s, and the Fieldnotes ones render in Fieldnotes. The rings show on the switcher, the "Desktop restyle" crumb and the "Crew messaging" rail row, in both themes, and none clips. The record's cause (the harness's stub profile repainted in Midnight on the window `focus` event) is plausible. I didn't re-run the harness | `focus-*-wide-*` |

Code review nit B (⌘⇧D works out its target again after the overview opens): I read it in `development.ts`. It works the target out from `lastView` after `visit()`, and when nothing is waiting it now goes nowhere instead of to a stale id. That's the right behaviour. I didn't run it.

### Nothing new broken

- Band at 380, both themes: every rule runs the band's full width. The handback, the decision summary and their rules share edges.
- Wide (1440) handback: the name is at the decision summary's x, and the chevron is in the glyph column. It's unchanged from f87753c.
- I read every string in the renders I viewed. None is new or changed, and none breaks the terminology rules.

### Notes, not findings

- In the held state at 380, the wrapped line starts with the separator: "· Not recorded yet". It aligns correctly, but a line that opens with a middle dot reads a little odd. Optional: keep the separator with the name, so it reads "…overview ·" and the state wraps alone, or drop the dot once the state wraps. This isn't new in bae8311.
- In an opened row, the gap from the summary to "Asked" is about 6 css px larger than from an inline question to its "Asked". It's barely visible, so I'm not raising it.

### The tracked record

`docs/design/reviews/2026-12-17-desktop-restyle-a-implementation.md` reads correctly. It has the first review, both rechecks copied without changes, and a Resolution section that settles each finding. Every `findings.md` row 1–22 links to `#resolution`, which exists, and each row's severity matches its finding. Two lines in Resolution should change when this recheck is folded in:

1. Row 18 says "The commit 'Hang the handback glyph…', which adds this section". Name it `bae8311`, and point rows 19 to 22 to the same hash.
2. The last line, "The reviewer's render recheck of them hasn't been run", is now stale. Replace it with "Confirmed on screen in the recheck at bae8311", and copy this section into the record as the f87753c recheck was copied.

### Craftsmanship checks at bae8311

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A02 | Pass | `journal-handback-compact-*`, `journal-handback-held-compact-*` | 380 | Both | Handback glyph column, wrap edge | 18 fixed | — |
| DC-A04 | Pass | `invalid-answer-wide-*` | 1440 | Both | Option radios, Recommended | 22 fixed | — |
| DC-A09 | Pass | `journal-handback-held-compact-*` | 380 | Both | Settled ink | 21 fixed | — |
| DC-A10 | Pass | `invalid-answer-wide-*`, `focus-*-wide-*` | 1440 | Both | Invalid state, focus rings | 19 fixed, defect fixed | — |
| DC-A11 | Pass. This record has no open finding | — | — | — | — | — | — |

DC-A01, DC-A03 and DC-A05 to DC-A08 aren't touched by this commit, so I didn't recheck them.

### Validation at bae8311

| Area | Checked | Not checked, and why |
|---|---|---|
| Themes | Both, for every render named | — |
| Widths | 380 and 1440 | The 1024 and desktop handback renders exist, but I didn't view them. The 380 case is the stress case for wrapping |
| Copy | Every string in the renders viewed | — |
| Screen reader | The `aria-labelledby` target is still in the accessibility tree (read in the code) | Not heard. Unverified unless the owner checks it with VoiceOver |
| Contrast | By eye | No measured ratios |
| Behaviour | Read in the code (⌘⇧D retarget) | No probe or suite run by me |

## Resolution

By the owning Job. The three reviews above were written in crew evidence, outside the repository, and are copied here unchanged apart from heading levels. The renders, `renders/index.md` and the `method/` scripts they cite stay in crew evidence and are not tracked.

| Finding | Status | Fixed in |
|---|---|---|
| 1 to 10 | resolved | `f063abc`, `1d0d718` and `46fe198`, confirmed on screen in the recheck at 46fe198 |
| 11, 13, 14, 15, 16 | resolved | `f87753c`, confirmed on screen in the recheck at f87753c |
| 12 | resolved | Text in `f87753c`. The field border is finding 19 |
| 17 | resolved | Carried by finding 22 |
| 18 | resolved | `bae8311`, confirmed on screen in the recheck at bae8311. The chevron is positioned outside the text, so the name and its state wrap from the name's edge. Name and state are separated by a column gap, not a margin, and the button takes the line's font, so the name matches a decision summary |
| 19 | resolved | `bae8311`, confirmed on screen in the recheck at bae8311. In Midnight the invalid field's border is `--ink-2`. Fieldnotes is unchanged |
| 20 | resolved | `bae8311`, confirmed on screen in the recheck at bae8311. An opened row's article has no border or top padding, and its question is visually hidden. The element keeps its id, which names the answer group |
| 21 | resolved | `bae8311`, confirmed on screen in the recheck at bae8311. A settled handback's name inherits the settled ink |
| 22 | resolved | `bae8311`, confirmed on screen in the recheck at bae8311. The option label is on `align-items: baseline`, and the radio is centred on the x-height. Measured in the harness at 14 px: radio centre 310.8, x-height middle about 310.9; "Recommended" and the label share the baseline at 314.6 |

The evidence defect at f87753c was in the render harness, not the app. Shift+Tab from the first control leaves the page, and the Tab back fires the window's `focus` event, which reloads the profile and repaints. The harness's stub profile had no theme, so the repaint fell back to Midnight. A real profile holds the chosen theme, so the app keeps it. The harness now passes the theme into the stub profile, records `data-theme` for each focus render, and fails when a render's theme doesn't match its name. The Fieldnotes focus renders were made again and differ from the Midnight ones.

Code review nit B is fixed in the same commit: ⌘⇧D works out its focus target again after the overview opens, so a read that lands meanwhile no longer leaves focus on the pane.

Findings 18 to 22 were confirmed on screen in the recheck at bae8311, below.
