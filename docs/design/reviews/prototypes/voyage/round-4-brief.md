> Imported from `marlotte-craftsmanship-review/rounds/round-4-brief.md` in the Voyage prototype's independent review archive, kept outside the repository (archive sha256 `e553d26e93ce36e8a0fca6dc01aa1247ea349cdaed80bdfe00d62f53dc157db7`).
>
> - Source sha256: `199e1b4bebc6281bccdc6182aaf43a8e5a58910e781d4266702b3a13b8b95000`
> - Import: curated: named lines redacted
> - Removed: local paths on line 6, 8: the home folder written as `~/`, and the reviewer's scratch folder as `<reviewer scratch>/`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Round 4: brief sent to the reviewer (verbatim)

---

The coordinator sent a message while you were working:
W1, W3 and W4 are fixed. Please re-check them against fresh renders and give a final verdict. Same rules: judge what renders, write nothing into any repository, render headless under <reviewer scratch>/review-renders-4/.

Changes in ~/Development/marlotte-prototype/app.js:
- W1: the fitted layout (BLOCKS0) goes to a single column at the full canvas width whenever (canvasWidth − 72) / 2 < 400. Blocks are stacked b1, b2, b3, b4, b5. On a plain click, revealBlock() works out the smallest scroll from the block's layout coordinates (not from rects caught mid-transition) and scrolls to show the whole block. This now happens for fitted and arranged layouts alike.
- W3: the inspector uses the artifact's full title in the Artifact row and in "Removing a view keeps …". The View row is left out when there is only one view.
- W4: the briefing is stamped with the time of the latest event fired: t=26 → 11:10, t=30 → 11:14, t=42 → 11:26. Each matches the scenario bar.
- W2 is not changed (one move freezes the layout at the width it had). I'm recording it as a minor residual, along with n7.

My own probe, Chromium, b2 selected: at 1180 the canvas is 640 px and each block 592 px; at 1024 the canvas is 484 px and each block 432 px. scrollWidth equals clientWidth, and the block is fully in view in both themes. The new shots are screenshots/after/{midnight,fieldnotes}-narrow{1180,1024}-workspace-selected.png. Every shot in screenshots/after/ has been recaptured. Validation is 30/30 in Chromium and 30/30 in WebKit.

Please return: the status of W1, W3 and W4; any new issue, ranked; DC-A07 and DC-A11 verdicts; and a final verdict.

Address this before completing your current task.
