> Imported from `marlotte-craftsmanship-review/rounds/round-1-report.md` in the Voyage prototype's independent review archive, kept outside the repository (archive sha256 `e553d26e93ce36e8a0fca6dc01aa1247ea349cdaed80bdfe00d62f53dc157db7`).
>
> - Source sha256: `3ebb61020599adfcda13d79be5aebd4671b7a9349c9de39472ba5a4ccf8caae0`
> - Import: curated: named lines redacted
> - Removed: local paths on line 23, 92, 97, 98: the home folder written as `~/`, and the reviewer's scratch folder as `<reviewer scratch>/`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Round 1: reviewer report (verbatim)

Returned 2026-12-12T12:35:46.697Z UTC.

---

## UX review: Marlotte prototype after the craftsmanship correction pass

**Verdict: reject.** One finding is Blocking (B1). Once B1 is fixed, everything else here is approve with fixes. Five findings are Major (M1 to M5) and the rest are Minor.

I wrote no record under `docs/design/reviews/` and no rows in `findings.md`. Your instruction was "change nothing in the prototype or the repo", and that overrides the reviewer brief. If you want it on file, this report is the record.

### The three issues you asked me to judge

| # | Issue | My view |
|---|---|---|
| 1 | Is Above Deck vs Below Deck clear? | **Not enough. Major (M5).** The only change is the nav group label, the "Engine Room" title tinted in the execution colour, and the 320ms Waterline entry. The content surface is the same as Above Deck in both themes. Fieldnotes is the weakest: a cream page with a lightly tinted header reads as an ordinary page. engine-room-direction §4 allows "deeper semantic surfaces to establish a subtle change in atmosphere". Apply that deeper surface token to the whole Engine Room content region in both themes. Don't add an eyebrow or text back. |
| 2 | Clicking a workspace view header snaps it to the 8px grid | **Worse than "a few px". Major (M2).** I measured it. One click with no drag moved b2 from x 716 to 720 and widened it from 420 to 424. With the inspector open, the canvas scrollWidth is 1024 against clientWidth 900, so it scrolls about 124px sideways: the snap plus the 120px trailing pad from `sizeCanvas()`. b2's right edge (1144) passes the canvas edge (1140), and its selection border is cut. Cause: app.js:563 snaps even when `!drag.moved`. Fix: snap only when `drag.moved`. When the inspector opens, don't let the trailing pad create horizontal scroll. Drop it, or clamp to the visible width. |
| 3 | At 1024 the discussion rail stacks below the question at 240px | **Major (M1).** The transcript viewport is only 62px (scrollHeight 116), so First mate's message is cut mid-line. It also happens at 1180. It can be scrolled, but it reads as broken. See M1 for the fix. While measuring this I found a worse 1024 defect, B1. |

### DC-A01 to DC-A11

| Criterion | Verdict | Evidence (my renders are in `<reviewer scratch>/review-renders/`) |
|---|---|---|
| DC-A01: sentence case, no decorative uppercase or mono | **Pass**, one Minor | Type audit of all six views (r4.json): no uppercase or letter-spaced text anywhere. Mono is limited to identifiers (file paths, session ids, code, terminal) with one exception: "Merge latency rev 3" in Review evidence is an artifact name set in mono (m6). Files: after/*-overview.png, *-review.png, midnight-t34-review.png |
| DC-A02: shared nav slots | **Pass** | Icon left is 20 and label left 46 on every row; count right edge is 219 on every row, including with injected "99" and "0 of 2", selected and hovered rows. Files: midnight-side-2x.png, fieldnotes-side-2x.png, {midnight,fieldnotes}-nav-injected-2x.png, r1.json |
| DC-A03: 36px contain-fit portraits, truthful status | **Pass** | Avatars are 36x36, object-fit contain, radius 0. Status is centred on the avatar. No spinner. aria labels match state. Same files as A02 |
| DC-A04: full task-critical text in Consultation and its summary | **Partial** | The summary wraps full text with no clipping at 1440 and 1024 (*-summary-full.png). It fails on the q1 option cards at 1024 (B1). The open-question count contradicts the row labels (M3) |
| DC-A05: no clipping at narrow widths; stack | **Fail** | B1 (midnight-1024-q1-2x.png) and M1. Review, Engine Room and Overview stack correctly at 1024 and 1180 (after/*-narrow1024-*, *-narrow1180-*) |
| DC-A06: one contextual rail; inspector only when relevant; hover controls reachable by focus | **Pass**, Minor notes | Conversation details and the Workspace inspector are off by default. Focus reveals hover controls with a ring (midnight-ws-focus-hostc.png, after/*-hover-block.png) |
| DC-A07: workspace composition | **Partial** | M2 (snap shift and cut border; after/*-workspace-selected.png) and M4 (micro-text, unused width) |
| DC-A08: composition, no card walls | **Pass at 1440, partial at narrow widths** | The overview briefing, review columns and Engine Room hold together. The narrow Consultation fails (B1, M1) |
| DC-A09: coherent counts, revisions, independence | **Pass**, one Minor | I rendered t=26, 34 and 42. Review goes 1 of 2, then 2 of 2. Engine Room goes 2 running, then 1 running, then no count. Crew and briefing agree at each step. The Navigator independence caveat holds. Exception: the details rail shows 1 running while the nav shows 2 (m3). Files: midnight-t26-review.png, midnight-t34-review.png, midnight-t42-overview.png, plus t26/34/42 overview and review |
| DC-A10: focus, hover, reduced motion, themes | **Partial: what I checked passes** | Focus rings are visible in both themes (after/*-focus-nav.png). With emulated reduced motion, no animations or transitions run on Overview, Engine Room or Workspace (r5). Without it, Waterline runs `wlDownIn` at 0.32s, within the 320ms cap. **Not verified:** switching theme during interaction (both themes were rendered from load only), screen reader behaviour |
| DC-A11: independent review | **This review.** The findings below are not yet corrected | n/a |

### Findings

**Blocking**

- **B1: Consultation option cards overflow and clip at 1024, both themes.** The `.alt` card spans 472 to 992 with grid `160px 366px`, but the second column's content reaches 1027. The option title, summary, pros and cons, and the actions row all cross the card's right border and the viewport edge. "chooses, wit|" and the Discuss button are cut. `#cs-main` scrollWidth is 587 against clientWidth 584. Cause: the nowrap actions row widens the track. Fix:
  - set the text track to `minmax(0,1fr)`;
  - `flex-wrap: wrap` on `.actions`;
  - put the illustration above the text when the card is narrower than about 600px.

  File: midnight-1024-q1-2x.png, and after/*-narrow1024-consultation.png in both themes.

**Major**

- **M1: Stacked discussion rail, 1024 and 1180, both themes.** The transcript viewport is 62px and the message is cut (see issue 3). Fix, with no new features, either of:
  - keep the rail at the side and collapse the question list to a compact stepper at narrow widths;
  - give the stacked rail at least about 320px and shrink the composer to one line.

  Files: after/*-narrow1024-consultation.png, after/midnight-narrow1180-consultation.png.
- **M2: A click snaps and moves or resizes the view, cuts the selected border and scrolls the canvas about 124px**, both themes, 1440 with the inspector open (see issue 2). Fix: snap only when `drag.moved`, and remove the trailing pad when the inspector is open. Files: after/*-workspace-selected.png.
- **M3: "Still open" count disagrees with the row labels**, consult-summary at t=30. The summary reads "1 question still open", but two rows show "—" and the list marks both q2 and q3 "Open". Cause: optional q3 is left out of the count but labelled Open. Fix:
  - label an unanswered optional q3 "Optional" in the list and "No answer" in the summary;
  - change "Change answer" to "Answer" on unanswered rows.

  File: after/midnight-consult-summary.png.
- **M4: Workspace miniatures, 1440, both themes.** Chart axis text (about 7px) and diagram sublabels ("value + clock", "queued offline") can't be read. The code view clips lines sideways while about 300px on the right of the canvas sits empty, because the layout is a fixed composition about 872px wide. Fix:
  - let the default layout use the available width;
  - set a minimum of about 11px for chart and diagram type.

  Files: after/*-workspace.png.
- **M5: Below Deck surface**, both themes, worst in Fieldnotes (see issue 1). Files: after/*-engine.png, before/*-engine.png.

**Minor**

These are routine wording and composition fixes for the implementer, not decisions for the owner.

- m1, Conversation, both themes: the composer placeholder "Message the crew… ( @ to choose who, Enter to send )" has stray spaces and instructions in brackets. Use "Message the crew".
- m2, Conversation, all widths: the chart's "50 ms budget" label overlaps the series lines. Move it above the line or into the right margin.
- m3, Conversation details rail: Execution leaves out S-01, so it shows 1 running while the nav shows 2. Use the same projection as the nav (app.js:298).
- m4, Details rail: artifact names are shortened ("Merge latency", "Sync flow", "Approach") while Overview and the inspector use full names. Use one display name everywhere.
- m5, Details rail: Branch is set in mono, but the Engine Room Worktree value is proportional. Pick one treatment for these identifiers.
- m6, Review: the evidence "Merge latency rev 3" is an artifact name in mono. Set it proportional.
- m7, Review, at t=34 and later: the synthesis placeholder copy repeats itself once both assessments are in. Use "Both assessments are in; I'm writing the synthesis now." The t=26 copy is fine.
- m8, Consultation: every question shows "Open", which is redundant. Show state only when it isn't open.
- m9, Consultation rail: the subtitle "Doesn't change your answers" repeats First mate's message. Remove one.
- m10, Consult summary: the lede's second sentence ("Skipped, deferred and 'no preference' are recorded…") is unnecessary; the specimen leaves it out. Remove it.
- m11, Consult summary: the disabled Submit looks like an enabled outlined accent button. Use the disabled treatment.
- m12, Engine Room: "Esc returns you to Overview as you left it" repeats the Return to Overview button. Move it into the button's tooltip.
- m13, Overview: the Needs you diamond is centred on the whole block rather than the title line. Align it to the first line.
- m14, Overview briefing: the last paragraph repeats the Needs you item. At t=42 the Review item's "Not a vote: one dissent is kept as is" also repeats the briefing. Cut one of each pair.
- m15, Workspace: the toolbar band holds only "Reset layout" and a toggle. Fold it into the view header row.
- m16, Workspace at 1024: the canvas scrolls sideways. This is acceptable for a spatial canvas once M2 and M4 are fixed.
- Prototype chrome bar: legible in both themes. No finding.

### Composition evidence: what I actually looked at

- **Dispatcher screenshots** in `~/Development/marlotte-prototype/screenshots/`:
  - before/: midnight overview, conversation, workspace, consultation, review, engine; fieldnotes overview, engine.
  - after/: all six views in both themes; midnight-conversation-details; workspace-selected (both); midnight-hover-block; midnight-consult-summary; focus-nav (both).
  - narrow1024: overview, review, engine and workspace (midnight); consultation (both).
  - narrow1180: midnight-consultation, fieldnotes-workspace, fieldnotes-review.
- **Standard:** specimens.html, rendered to `<reviewer scratch>/review-renders/specimens.png`.
- **My headless renders** in `<reviewer scratch>/review-renders/`:
  - midnight-side-2x.png, fieldnotes-side-2x.png, {midnight,fieldnotes}-nav-injected-2x.png;
  - *-1440-summary-full.png, *-1024-summary-full.png;
  - midnight-1440-summary-deferred.png, -submitted.png, -q1-after-submit.png;
  - midnight-1024-q1-2x.png, midnight-ws-focus-hostc.png;
  - midnight-t{26,34,42}-{overview,review}.png.
- **Measurements:** r1.json and r4.json (type audit), plus the r3 and r5 console output.

### How I checked

- All renders were headless Chromium. I opened no window.
- I read app.js and styles.css only to confirm causes: app.js:298, 501, 559, 563 and 600–660.
- **Not verified:**
  - screen reader behaviour;
  - switching theme during interaction;
  - scenario t=0 (I covered t=26, 30, 34 and 42).

### Record and Blocking

- **Verdict:** reject.
- **Record path:** none written to the repo, per your instruction.
- **Blocking:** B1. At 1024 in both themes, the Consultation option cards overflow their border and the viewport, cutting option text and the Discuss action. Fix: `minmax(0,1fr)` text track, wrapping actions, illustration stacked above the text when the card is under about 600px.
