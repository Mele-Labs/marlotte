> Imported from `marlotte-craftsmanship-review/rounds/round-2-report.md` in the Voyage prototype's independent review archive, kept outside the repository (archive sha256 `e553d26e93ce36e8a0fca6dc01aa1247ea349cdaed80bdfe00d62f53dc157db7`).
>
> - Source sha256: `d39c1d83e29d302128284fffa1e4dc5f1e187ec53fef69bd2640fc9b06d6dba2`
> - Import: curated: named lines redacted
> - Removed: local paths on line 11: the home folder written as `~/`, and the reviewer's scratch folder as `<reviewer scratch>/`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Round 2: reviewer report (verbatim)

Returned 2026-12-12T12:52:12.890Z UTC.

---

## Verdict: reject

Nothing blocks any more, and B1 is fixed. The pass still leaves two Major problems: workspace selection clips the canvas sideways, and at 1024 and 1180 the stacked discussion takes most of the Consultation screen. Both fixes are small. M3 and m7 are partly fixed. DC-A11 needs Majors corrected or explicitly dispositioned, so this pass doesn't meet the standard yet.

I wrote no record into the repository, as you asked, so no row went into `docs/design/reviews/findings.md`. That departs from my standing brief. New renders and probe scripts are in `<reviewer scratch>/review-renders-2/` (scripts `<reviewer scratch>/pw/rr2.js` to `rr5.js`). All renders were headless Chromium only, with no app window and no WebKit.

## 1. The earlier findings

| ID | Status | Evidence |
|---|---|---|
| B1 | Fixed | `after/*-narrow1024-consultation.png`, `review-renders-2/midnight-consult1024-y330.png` and `-y700.png`. Actions wrap. DOM probe: no element in `.alt` passes the pane's right edge, and nothing in `#cs-main` overflows at 1024 or 1180. The comparison table fits. |
| M1 | Partly fixed | The 62 px transcript is gone; discussion now stacks full width. But it is a fixed 320 px row, so the question pane gets 368 px at 1024×768 and 400 px at 1180×800. That holds less than one option card, while the discussion is mostly empty. See N2. |
| M2 | Fixed as stated, but the problem moved | Probe: a body click on b1 and a header click on b2 leave every block's left, top, width and height unchanged. With no selection, canvas scrollWidth = clientWidth = 1200, so the trailing pad is gone. Selecting a block brings sideways scroll back through the inspector. See N1. |
| M3 | Partly fixed | `after/*-consult-summary.png`, `review-renders-2/fieldnotes-summary-empty.png`. "Open" and "—" are gone. The footer says "1 question still open" while two rows read "No answer", or "2 questions still open" over three "No answer" rows. The summary never says question 3 is optional (only the left list does), so the count still doesn't add up on the page. |
| M4 | Fixed at 1440 | `after/*-workspace.png`. The layout fills the 1200 px canvas, and chart and diagram text boxes measure 13 to 15 px (about 11 px type). At 1024 the SVG scales down to about 9 px type: `review-renders-2/fieldnotes-ws1024-2x.png`, n1. |
| M5 | Fixed | `after/fieldnotes-engine.png`: cool grey surface, dark terminal and a steel waterline, clearly apart from the warm parchment. Midnight: `.er` is rgb(7,12,17) against main rgb(16,25,35), plus the waterline rule. |
| m1 | Fixed | `after/*-conversation.png`: "Message the crew". |
| m2 | Fixed | The "50 ms budget" label sits left, above the line, clear of the series, in all four charts. |
| m3 | Fixed | `after/*-conversation-details.png`: Execution now lists Voyage coordination. |
| m4 | Fixed | Same render: full artifact titles. |
| m5 | Fixed | Branch is proportional. DC01 would also allow mono for an identifier, so either is acceptable. |
| m6 | Fixed | `after/*-review.png`: "Merge latency rev 3" is proportional; file evidence stays mono. |
| m7 | Partly fixed | Only the "both arrived" state was edited. At t=26 (`review-renders-2/midnight-t26-review.png`) the synthesis placeholder still has three sentences, and "One of two has arrived" repeats the nav's "1 of 2" and Navigator's in-progress card. |
| m8 | Fixed | The question list shows only "Answered", "Optional" and "Not submitted". |
| m9 | Fixed | A single "Discuss with First mate" header. |
| m10 | Fixed | The lede is now "Nothing is sent until you submit." |
| m11 | Fixed | Submit is truly `disabled` and reads muted in both themes. |
| m12 | Fixed | The header hint is gone. The Return button's title is "Esc returns you to Overview as you left it". |
| m13 | Fixed | `after/*-overview.png`: the diamond sits on the first line. |
| m14 | Fixed | The briefing ends at the assessments paragraph, with no repeat of Needs you. |

## 2. DC-A01 to A11

| Check | Verdict | Basis |
|---|---|---|
| A01 | Pass | No uppercase or tracking. Mono only for code, terminal, session IDs, event kinds and file references. |
| A02 | Pass for the states rendered | Counts "1", "2 of 2", "2 running" and the missing count at t=42 share one inset. The focus ring (`after/midnight-focus-nav.png`) moves no slot. Counts of 99 or "0 of 2" were not rendered. |
| A03 | Pass | Portraits are contain-fit and uncropped, and status sits on the portrait's centre. Status is truthful at t=26, 30 and 42 (Lookout running, then green; First mate waiting, then writing). |
| A04 | Pass with M3 partly fixed | Full questions and answers wrap, and Edit and Submit stay reachable. Long free-text answers and conditions were not exercised. |
| A05 | Pass with minors | No task-critical clipping. n1 (chart text at 1024) and n2 (identifier broken mid-hyphen) are minor. |
| A06 | Pass | Overview and thread in both themes: content leads, no eyebrows, the details rail is optional. |
| A07 | Fail | N1. Controls do appear on hover and on focus (`review-renders-2/midnight-ws-focus.png`), and no size metadata shows. |
| A08 | Pass at 1440, fail at 1180 and below | N2. In Review, the original assessments and the dissent lead. |
| A09 | Pass with a residual | Counts, briefing, roster and review agree at t=26, 30 and 42, and independence is qualified by provenance. Thread timestamps disagree with event times (n5). |
| A10 | Partly checked | Theme, navigation, focus ring and focus-revealed block controls: no regressions seen. Reduce motion and WebKit were not run. |
| A11 | Done | This review. Majors N1 and N2 remain open. |

## 3. New issues and leftovers

**Major**

- **N1. Selecting a block clips the canvas sideways.** Selecting a block opens the 300 px inspector, but the default layout stays 1200 px wide. The canvas shrinks to 900 px, so 300 px of the layout scrolls out of view.
  - Clicking b1 cuts the right column mid-word ("Outbox queued offli…", "Merged rec…"): `review-renders-2/midnight-ws-click-b1.png`.
  - Clicking b2 scrolls 276 px and cuts the left column's headers and code: `after/*-workspace-selected.png`.
  - At 1024 the canvas drops to 484 px: `review-renders-2/midnight-ws1024-sel.png`.
  - Scroll-into-view is correct as a fallback. Here it hides a layout that doesn't respond to width, and selecting something shouldn't move the whole spatial view (DC06 "preserves context", DC03).
  - **Fix:** while the layout is untouched, lay it out against the canvas's actual width (`(clientWidth − 64)/2` per column) and lay it out again whenever the inspector opens or closes. Keep `scrollIntoView({inline:'nearest'})` only for layouts the person has arranged that are wider than the canvas.
- **N2. The stacked discussion squeezes the question at 1280 px and below.** `.cs` gives the discussion a fixed 320 px row, mostly empty, and the question pane loses the room it needs for the options (DC05, DC-A08).
  - **Fix:** below 1280, collapse the discussion to its composer row (about 64 px) plus the latest reply. Expand it on focus or when "Discuss" is pressed, or cap it at `min(320px, 28vh)` and make it collapsible.

**Minor**

- **M3 remainder.** In the summary, question 3 should read "No answer · optional". Make the footer name what blocks submission: "Question 2 needs an answer" or "Questions 1 and 2 need an answer".
- **m7 remainder.** One sentence for the partial state: "Waiting for Navigator's assessment; I won't summarise one review as agreement."
- **n1. Chart text shrinks at 1024.** Chart text scales with the SVG, to about 9 px at 1024. Set axis and label sizes in CSS px that don't scale, or redraw the chart to the block's real width.
- **n2. A branch name breaks mid-hyphen.** At 1024 the Engine Room session title breaks the branch as "voyage/v-↵04-sync" (`after/*-narrow1024-engine.png`). Keep the identifier on one line (`white-space: nowrap` on that span) and break before it.
- **n3. "Discuss" wraps alone at 1024 to 1100.** The action wraps onto its own row. Shorten "What it means in practice" to "In practice", or let all three actions share the row.
- **n4. Empty placeholder rows (leftover).** The inspector shows "Selected —" and the Navigator dissent shows "Expected —" (DC02: no empty metadata placeholders). Leave those rows out.
- **n5. Thread timestamps disagree with event times (leftover, DC08).** Every scenario message is stamped 11:16. Since-you-last-looked and the timeline give rev 4 at 11:06, Surveyor at 11:10 and Navigator at 11:14. At t=30 the briefing says 11:16 while the clock reads 11:14. Stamp each message with its event time.
- **n6. Instruction and echo copy (DC07).** "Line 7 selected." under the code block repeats the highlight; remove it. "Select a dataset size to compare strategies." could go once the cursor and hover already show the affordance.
- **n7. The thread chart has no series key (leftover).** The 3-series chart in the thread doesn't say which colour is which strategy. Add the compact legend used in Workspace.

## 4. Blocking findings

None. Next: fix N1 and N2 plus the M3 and m7 remainders, then re-review the selection and consultation states at 1440, 1180 and 1024 in both themes.
