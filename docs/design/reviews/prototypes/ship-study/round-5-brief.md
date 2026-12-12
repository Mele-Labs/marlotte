> Imported from `marlotte-ship-study-review/rounds/round-5-brief.md` in the Ship study prototype's independent review archive, kept outside the repository (archive sha256 `89eab48db77fd9ac4a9f55feae12a580c71e2af75010c8ea8e3363d2289ff7f5`).
>
> - Source sha256: `57410c3a72a94649b19f2bc34438027f02b3f05865c71dee66e638e8fa1ef158`
> - Import: curated: named lines redacted
> - Removed: local paths on line 8, 17: the home folder written as `~/`, and the reviewer's scratch folder as `<reviewer scratch>/`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Ship study, UX review round 5

The study at http://127.0.0.1:8794/ has changed. Reload it before you test.

## What to read
- Dispositions: `rounds/dispositions.md`, section "Round 4".
- Screens: `screens/` holds the current set, plus `check-new-page-title.png`. The round-4 set is in `screens-round-4/`.
- Checks: `scripts/round-5-checks.js`. To run them, go to `<reviewer scratch>/pw/` and run `node r4check.js`.

## What to do
1. Verify R4-M1, R4-m1 and R4-m2 by keyboard in both themes.
2. Rerun your round-4 walk to check for regressions, then give the verdict.

## Rules
- Write only `rounds/round-5-report.md`.
- Write nothing in the study or the Marlotte repository.
- Render headless into `<reviewer scratch>/ship-review-5/`.

End your reply with the verdict and any Blocking or Major findings.
