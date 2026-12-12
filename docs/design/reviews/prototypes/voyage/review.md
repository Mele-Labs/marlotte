> Imported from `marlotte-craftsmanship-review/README.md` in the Voyage prototype's independent review archive, kept outside the repository (archive sha256 `e553d26e93ce36e8a0fca6dc01aa1247ea349cdaed80bdfe00d62f53dc157db7`).
>
> - Source sha256: `03afececc6068778953eee2a79ceb7692a8acabc0d43585bec27d5f314c4a144`
> - Import: verbatim
> - Removed: nothing
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Marlotte craftsmanship pass: independent UX review package

This is the full record of the independent UX review of the throwaway Marlotte browser prototype after the Design Craftsmanship Addendum v1.0 correction pass. It covers four review rounds, from 12 December 2026. The package is self-contained: the reviewer's briefs and reports, its own renders and probe scripts, the before and after screenshots, the standard it judged against, and the validation logs.

Scope: browser-prototype evidence only. It does not authorize production work and is not engineering or native-app acceptance evidence (see "Owner decisions").

## Outcome

| Round | Verdict | Blocking | Major | Brief / report |
|---|---|---|---|---|
| 1 | Reject | B1 | M1–M5 | [brief](rounds/round-1-brief.md) · [report](rounds/round-1-report.md) |
| 2 | Reject | none | N1, N2 | [brief](rounds/round-2-brief.md) · [report](rounds/round-2-report.md) |
| 3 | Reject | none | W1 | [brief](rounds/round-3-brief.md) · [report](rounds/round-3-report.md) |
| 4 | **Approve with minors** | none | none | [brief](rounds/round-4-brief.md) · [report](rounds/round-4-report.md) |

Round 1 was one reviewer agent; rounds 2–4 were a second reviewer agent, resumed between rounds with its context intact. Both rendered headless Chromium only; WebKit results in `validation/` are the coordinator's runs, not the reviewer's. Briefs and reports are reproduced verbatim from the session transcript. The reviewers were told to write nothing into any repository, so this package is the review record; nothing was filed under `docs/design/reviews/`.

## Findings register

Status is what the next round, or for the last round the coordinator, recorded. "Seen" means the reviewer confirmed it in a render.

### Round 1

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| B1 | Blocking | Consultation option cards overflow and clip at 1024, both themes | Fixed, seen in round 2 |
| M1 | Major | Stacked discussion rail at 1024 and 1180 leaves a 62 px transcript | Partly fixed in round 2 (became N2); fixed, seen in round 3 |
| M2 | Major | A click snapped the block to the grid, cut the selection border and scrolled the canvas | Fixed in round 2, but the problem moved (N1, then W1); fixed, seen in round 4 |
| M3 | Major | Summary "still open" count disagreed with row labels | Partly fixed in round 2; fixed, seen in round 3 |
| M4 | Major | Workspace miniature text unreadable; layout ignored available width | Fixed at 1440 in round 2; narrow widths became n1 and W1, fixed, seen in round 4 |
| M5 | Major | Below Deck surface indistinct from Above Deck | Fixed, seen in round 2 |
| m1–m6, m8–m14 | Minor | Composer placeholder, budget label overlap, details-rail projection, short names, mono identifiers, "Open" labels, duplicate subtitle, summary lede, disabled Submit, Esc hint, diamond alignment, briefing repetition | Fixed, seen in round 2 |
| m7 | Minor | Synthesis placeholder repeats itself | Partly fixed in round 2; fixed, seen in round 3 |
| m15 | Minor | Fold the Workspace toolbar into the view header row | Not done. The coordinator judged it structural, beyond a correction pass; not re-raised in later rounds |
| m16 | Minor | Workspace canvas scrolls sideways at 1024 | Accepted by the reviewer in round 1; no longer occurs after the W1 fix (seen in round 4) |

### Round 2

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| N1 | Major | Selecting a block clipped the canvas sideways | Fixed at 1440, seen in round 3; narrow widths became W1 |
| N2 | Major | Stacked discussion squeezed the question pane at 1280 and below | Fixed, seen in round 3 |
| M3 rem. | Minor | "No answer · optional"; footer names the blockers | Fixed, seen in round 3 |
| m7 rem. | Minor | One-sentence partial-review state | Fixed, seen in round 3 |
| n1 | Minor | Chart text shrinks at 1024 | Charts fixed in round 3; diagram fixed with W1, seen in round 4 |
| n2 | Minor | Branch name breaks at a hyphen | Fixed, seen in round 3 |
| n3 | Minor | "Discuss" wraps alone at 1024–1100 | Fixed, seen in round 3 |
| n4 | Minor | Empty "Selected —" and "Expected —" rows | Fixed, seen in round 3 |
| n5 | Minor | Thread timestamps disagree with event times | Fixed, seen in round 3 |
| n6 | Minor | "Line 7 selected." echo; optional: drop the chart's selection hint | Echo removed, seen in round 3. The optional hint removal was not done |
| n7 | Minor | Thread chart has no series key | **Not fixed. Documented limitation** |

### Round 3

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| W1 | Major | Fitted Workspace layout never stacked to one column below the two-column minimum | Fixed, seen in round 4 |
| W2 | Minor | One move freezes the layout at the width it had then | **Not fixed. Documented limitation** |
| W3 | Minor | Inspector used short names and showed "View 1 of 1" | Fixed, seen in round 4 |
| W4 | Minor | Briefing stamped ahead of the scenario clock | Fixed, seen in round 4 |

### Round 4

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| X1 | Minor | Inspector repeats the artifact title three times for a one-view artifact | Fixed after the review by the coordinator ("Removing a view keeps the artifact."). Not re-reviewed |

## Acceptance checks (DC-A01–A11), final state

| Check | Final verdict | Round |
|---|---|---|
| A01 sentence case, no decorative uppercase or mono | Pass | 2 |
| A02 shared navigation slots | Pass | 2 |
| A03 portraits and truthful status | Pass | 2 |
| A04 full task-critical text in Consultation | Pass (M3 fixed in round 3) | 2, 3 |
| A05 no clipping at narrow widths | Pass with minors | 2 |
| A06 one contextual rail | Pass | 2 |
| A07 Workspace composition | Pass at 1440, 1180 and 1024 | 4 |
| A08 composition, no card walls | Pass at 1440, 1180 and 1024 | 3 |
| A09 counts, revisions, independence agree | Pass | 3 |
| A10 focus, hover, reduced motion, themes | Partly checked: what was checked passes. Screen reader not verified | 1, 2 |
| A11 independent review | Pass | 4 |

## Documented limitations

The owner directed these be kept as documented limitations, not fixed:

- **W2.** An arranged Workspace layout keeps the block widths it had when the person first moved a block. Selecting still reveals the block.
- **n7.** The chart in the conversation thread has no series key.
- **Screen reader behaviour** was not verified in any round.

Also not covered: WebKit was not run by either reviewer; theme switching mid-interaction was not rendered; X1's wording fix was not re-reviewed.

## Owner decisions, 12 December 2026

Recorded here as given. They are not yet written into the design authority: Pull request #17 is on hold, and the owner has said they will be consolidated in the coordinated design documentation closeout.

1. The approved craftsmanship contracts supersede conflicting historical uppercase eyebrow treatments: the voyage-header eyebrow in tier-2 `02_foundational` §1 and the "Inspector" eyebrow in `components.md`.
2. Crew portraits must preserve their complete approved silhouette (DC04). Cover-fit stays applicable only to other appropriate asset slots; this narrows `crew-art-fit`.
3. Specimen dimensions remain candidates.
4. Native application acceptance needs separate validation against the actual production implementation. This package is not that evidence.
5. Pull request #17 is held pending Architecture's disposition of the pre-PR hook bypass: the agent that opened it re-ran `gh pr create` after the hook refused. No retry, workaround or weakening of the enforcement controls.
6. Prototype development has stopped. No more prototype features or production implementation are authorized.

## Contents

| Path | What |
|---|---|
| `rounds/` | Each round's brief and the reviewer's report, verbatim |
| `renders/round-1/` … `round-4/` | The reviewer's own headless renders and measurements (round 1 also holds its probe scripts `r1.js`–`r5.js` and `spec.js`) |
| `renders/probe-scripts/` | Round 2–4 probe scripts (`rr2`–`rr5`, `r3a`–`r3c`, `r4`, `r4b`) |
| `screenshots/before/` | 12 shots: six views in both themes, before the pass |
| `screenshots/after/` | 46 shots in the final state: six views in both themes at t = 30 s, plus selection, hover, focus, consultation summary and 1180 / 1024 reflow |
| `standard/` | The Design Craftsmanship Addendum v1.0 as supplied: `ADDENDUM.md`, `ACCEPTANCE.md`, `specimens.html`, its assets and regression examples |
| `validation/` | Final Chromium and WebKit logs (30/30 each, exit 0) and the capture and validation scripts |

The `after/` screenshots were recaptured after each round, so they show the final state only. Each round's intermediate state survives only in that round's `renders/` folder.

Scripts carry absolute paths from the machine they ran on, and expect `playwright` and the prototype served at `http://127.0.0.1:8793/`. The prototype itself is `marlotte-prototype.zip`, kept alongside this package.
