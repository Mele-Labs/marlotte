> Imported from `marlotte-craftsmanship-review/rounds/round-3-report.md` in the Voyage prototype's independent review archive, kept outside the repository (archive sha256 `e553d26e93ce36e8a0fca6dc01aa1247ea349cdaed80bdfe00d62f53dc157db7`).
>
> - Source sha256: `dfa1f5a174a322bb86a55296a96a890ea4404f6953018d69e16af1c48e30a5cb`
> - Import: curated: named lines redacted
> - Removed: local paths on line 13: the home folder written as `~/`, and the reviewer's scratch folder as `<reviewer scratch>/`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Round 3: reviewer report (verbatim)

Returned 2026-12-12T13:01:46.883Z UTC.

---

## Final verdict: reject, on one Major that only shows at narrow widths

N2, M3, m7 and n2 to n6 are fixed. N1 is fixed at 1440. One problem is left: the fitted Workspace layout never stacks to one column. When the window is 1180 or narrower and the inspector is open, the two columns sit at their 300 px minimum. That makes the diagram unreadable, and at 1024 it clips the block you just selected. One layout rule fixes both.

If you would rather rule Workspace selection below 1280 out of scope for this prototype, as was done for m16, say so explicitly; this becomes approve with minors. DC-A11 accepts a Major that is explicitly dispositioned.

I wrote nothing into any repository. Renders and probes are in `<reviewer scratch>/review-renders-3/` (scripts `<reviewer scratch>/pw/r3a.js`, `r3b.js`, `r3c.js`). I used headless Chromium only and did not run WebKit myself.

## Status of each finding

| ID | Status | Evidence |
|---|---|---|
| N1 | Fixed at 1440, not fixed at 1180 or below (see W1) | Probe at 1440: with nothing selected the canvas is 1200 px and the layout fills it exactly. After selecting, the canvas is 900 px, the blocks refit to 416 px, and nothing scrolls sideways (`midnight-1440-ws-sel.png`). Turning the inspector off restores 568 px blocks. Reset layout and a window resize both refit. A layout you have arranged keeps its geometry and scrolls 276 px to show the selected block (`midnight-1440-arranged-sel.png`), as designed. |
| N2 | Fixed | The question pane is 473 px tall at 1024×768 and 496 px at 1180×800; the discussion row is 215 px and 224 px. A whole option card plus the start of the next one is visible (`midnight-1024-consult.png`). Pressing "Discuss" fills in the one-line composer (`fieldnotes-1180-consult-discuss.png`). |
| M3 | Fixed | "No answer · optional", "Question 2 needs an answer" and "Questions 1 and 2 need an answer" (`midnight-summary-q1.png`, `fieldnotes-1024-summary.png`). Submit is disabled. |
| m7 | Fixed | At t=26 the line reads "Waiting for Navigator's assessment; I won't summarise one review as agreement." (`midnight-t26-review.png`). |
| n1 | Fixed for charts, not for the diagram | Chart text measures 13 px boxes (about 11 px type) at every width. Diagram text measures 8 to 10 px boxes (about 6 to 8 px type) whenever the block is 300 px wide (`fieldnotes-1180-ws-sel.png`). This is part of W1. |
| n2 | Fixed | The branch name "voyage/v-04-sync" stays on one line (`midnight-1024-engine.png`). |
| n3 | Fixed | "Choose this · In practice · Discuss" fit on one row at 1024. |
| n4 | Fixed | No "Expected —" (`midnight-t30-review.png`). The inspector for a chart with no point selected has no Selected row. |
| n5 | Fixed in the thread | The thread now runs 10:48, 10:54, 10:58, 11:02, 11:06, 11:10, 11:14, which matches Since you last looked. At t=42 it carries on 11:18, 11:22, 11:26. |
| n6 | Fixed | The "Line 7 selected." line is gone. |
| n7 | Residual, accepted | The chart in the thread still has no series key. |

## New and remaining issues

**Major**

- **W1. Below the two-column minimum, the fitted layout neither stacks nor scrolls.** The fit stops at 300 px per column and keeps two columns.
  - At 1180 with the inspector open, the layout is 664 px in a 640 px canvas. The diagram's node titles drop to about 8 px and its sublabels to about 6 px. That fails DC-A07 ("content readable").
  - At 1024 with the inspector open, the layout is 664 px in a 484 px canvas. The selected block (b2) is cut at the inspector's edge, and its expand and close controls are off-canvas (`midnight-1024-ws-sel.png`). scrollIntoView no longer runs for fitted layouts, so nothing brings the block back into view.
  - This is why I would hold the pass for the diagram sublabels. On their own they would be a residual, but here they are one symptom of this defect.
  - **Fix:** fit one column at the full canvas width whenever `(clientWidth − 72) / 2` falls below about 400 px. Also run `scrollIntoView({inline:'nearest', block:'nearest'})` whenever the selected block is not fully visible, fitted or not.

**Minor**

- **W2. One move freezes the layout at the width it had then.** Moving a block marks the layout as arranged at the no-inspector width. The selection that comes with the move opens the inspector, so the canvas scrolls 276 px straight away (`midnight-1440-arranged-sel.png`). This follows the fallback I recommended last round. It would be better to keep unmoved blocks fitted, or to store positions relative to the fitted width.
- **W3. The inspector names artifacts by their short names.** It says "merge.ts", "Sync flow" and "Removing a view keeps Sync flow." while the block headers say "sync/merge.ts" and "Sync flow with field clocks". This is the m4 issue again, now in the inspector. It also shows "View 1 of 1", a count with nothing to compare. Use the full titles and leave the View row out when there is only one view.
- **W4. The briefing is stamped two minutes ahead of the scenario clock.** It reads 11:16 at a clock of 11:14 (t=30) and 11:12 at 11:10 (t=26), so the briefing post-dates "now" (DC08). Stamp it at or before the current time.

## DC-A verdicts

| Check | Verdict |
|---|---|
| DC-A07 | Pass at 1440 in both themes: selecting and deselecting refits, controls appear on hover and on focus, and there is no size metadata. Fail at 1180 and 1024 with the inspector open (W1). |
| DC-A08 | Pass. Consultation leaves usable room at 1440, 1180 and 1024 in both themes. Review leads with the original assessments and the dissent. |
| DC-A09 | Pass. At t=26, 30 and 42 the counts, briefing, roster, review, thread times and event times agree, and independence is qualified by provenance. W4 is a minor residual. |
| DC-A11 | Done: this review checked the actual running prototype. One Major (W1) is still open, so this check is unmet until W1 is fixed or explicitly dispositioned. |

## Blocking findings

None.
