> Imported from `marlotte-ship-study-review/rounds/round-2-brief.md` in the Ship study prototype's independent review archive, kept outside the repository (archive sha256 `89eab48db77fd9ac4a9f55feae12a580c71e2af75010c8ea8e3363d2289ff7f5`).
>
> - Source sha256: `090f07ae41bd889f30b2651d8b3d66921a03654debe2d617d85a85f21d2abc49`
> - Import: curated: named lines redacted
> - Removed: local paths on line 9, 24: the home folder written as `~/`, and the reviewer's scratch folder as `<reviewer scratch>/`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Ship study, UX review round 2

The study at http://127.0.0.1:8794/ has changed since round 1. Reload the page and don't rely on anything cached.

## What to read
- Dispositions for every round-1 finding: `rounds/dispositions.md`.
- The new screens: `screens/` (132 PNGs, same 22 steps, both themes at 1440, 1180 and 1024).
- The round-1 screens, for comparison: `screens-round-1/`.
- The capture script, `scripts/capture.js`, and the behaviour checks, `scripts/round-2-checks.js`. Both are copies; the runnable originals are in `<reviewer scratch>/pw/`. Run the checks there with `node r2check.js`.

## What to do
1. Verify every finding marked Fixed. Run M1 and M2 yourself, headless, using keyboard only.
2. Judge the four items not fully changed: M5 (partly fixed), m11, m12 and m13. Each has a reason in the dispositions. Accept the reason or reject it, and say why.
3. Look for regressions, especially:
   - Material grouping on the Voyage overview
   - the reference chip in the thread
   - the wrapped return caption in the rail at 1024
   - the mention menu's position on Home and in a conversation
4. Answer the key test again: without instructions, are orientation and starting a conversation intuitive?

## Rules
- Write only `rounds/round-2-report.md`.
- Write nothing in the study or in the Marlotte repository.
- Put renders under `<reviewer scratch>/ship-review-2/`.
- Render headless. Don't bring any window to the front.

End your reply with the verdict and any Blocking or Major findings.
