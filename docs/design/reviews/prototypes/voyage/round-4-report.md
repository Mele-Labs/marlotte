> Imported from `marlotte-craftsmanship-review/rounds/round-4-report.md` in the Voyage prototype's independent review archive, kept outside the repository (archive sha256 `e553d26e93ce36e8a0fca6dc01aa1247ea349cdaed80bdfe00d62f53dc157db7`).
>
> - Source sha256: `4122bc5236b34ae4132557598ad2dacb1c450f986c09aa90044f66689ad9779e`
> - Import: curated: named lines redacted
> - Removed: local paths on line 9: the home folder written as `~/`, and the reviewer's scratch folder as `<reviewer scratch>/`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Round 4: reviewer report (verbatim)

Returned 2026-12-12T13:09:21.242Z UTC.

---

**Verdict: approve with minors.** There are no Blocking findings and no open Major findings.

Per your instruction, I wrote nothing into any repository: no record under docs/design/reviews/ and no rows in findings.md. That departs from my standing brief. This reply is the only record, so whoever lands this should transcribe it. I rendered headless only, with Playwright and chrome-headless-shell. Renders and probes are in <reviewer scratch>/review-renders-4/ (probe scripts r4.js and r4b.js are in <reviewer scratch>/pw/).

**W1, W3 and W4**

| ID | Status | Evidence (seen in render or measured) |
|---|---|---|
| W1 | Fixed | See below. |
| W3 | Fixed | The inspector shows full titles: "Merge latency by dataset size", "sync/merge.ts", "Sync flow with field clocks", "Conflict resolution approach". The View row shows only for b1/b2 ("1 of 2", "2 of 2") and is absent for b3, b4 and b5. |
| W4 | Fixed | At t=26, 30 and 42 the overview reads "Briefing at" 11:10, 11:14 and 11:26. Each equals the latest event time (11:14 at t=30 also tops "Since you last looked"). |

W1 in detail (scrollWidth equals clientWidth in every fitted case):

- **1440, inspector open:** two columns of 416 px blocks in a 900 px canvas.
  - b5 starts partly off the bottom. Selecting it, or clicking its visible edge, scrolls 222–225 px so the whole block (top 507, bottom 743, in a 767 px view) is visible.
- **1180, inspector open:** one column of 592 px blocks in a 640 px canvas. Selecting b2, b4 or b5 scrolls vertically to 77, 775 and 1127, and each block sits fully inside the 667 px view.
- **1024, inspector open:** one column of 432 px blocks in a 484 px canvas. b2, b4 and b5 each show in full (scrollTop 109, 791, 1143).
- **Diagram text in b4:** SVG text is 12.0–13.1 px tall at 1180 and 1024, against 6–8 px in round 2. It reads clearly in midnight-1024-sel-b4.png.
- **Arranged layout:** after dragging merge.ts and then selecting b2 at 1440, the canvas scrolls 300 px sideways and the block (308–876 of 900) is fully visible.
- **Both themes:** results are identical. Your narrow*-workspace-selected.png shots match my renders.
- **Code block at 432 px:** wide lines in b3 scroll inside the block (overflow-x: auto), as they already do at 1440. This is not a regression.

**New issues**

- **Minor X1 (editorial, came in with the W3 fix).** For a single-view artifact, the inspector shows the full title three times: the Presentation heading, the Artifact row, and the note "Removing a view keeps Merge latency by dataset size." The Artifact row earns its place as the source identity.
  - Required routine fix: change the note to "Removing a view keeps the artifact."
  - This doesn't need the owner.
- **Note, outside product scope.** At 1024 the prototype's scenario bar wraps "11:14 · Navigator's assessment arrives" onto two lines. That bar is prototype chrome, not Marlotte UI, so I'm not raising it as a finding.

**Residuals, accepted as dispositioned**

- **W2 (Minor):** an arranged layout keeps the block widths it had when moved. Selecting still reveals the block, so nothing becomes unreachable.
- **n7 (Minor):** the chart in the thread has no series key.

**Acceptance checks**

- **DC-A07: pass.** At 1440, 1180 and 1024, selecting a block leaves content readable and the block fully visible in both fitted and arranged layouts. Dimension metadata ("Selected 5,000") appears only with a relevant selection. Resize and expand were checked in earlier rounds and were not re-run here.
- **DC-A11: pass.** All Blocking and Major findings from three rounds (B1, M1–M5, N1, N2, W1) are corrected. The remaining Minors (W2, n7, X1) are recorded here and dispositioned. One caveat: the findings exist only in this reply, not in a repository record.

**Not checked**

- Screen reader behaviour: unverified.
- WebKit: not run by me. Your 30/30 result is your claim, not my check.
- This is browser-prototype evidence and does not stand for production acceptance.

**Blocking findings: none.**
