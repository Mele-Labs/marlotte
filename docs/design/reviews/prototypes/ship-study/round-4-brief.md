> Imported from `marlotte-ship-study-review/rounds/round-4-brief.md` in the Ship study prototype's independent review archive, kept outside the repository (archive sha256 `89eab48db77fd9ac4a9f55feae12a580c71e2af75010c8ea8e3363d2289ff7f5`).
>
> - Source sha256: `3cbe681c9f66e38db4e46ac8cb80b0873d77b10ec976a68d3a01cd0a812a8dac`
> - Import: curated: named lines redacted
> - Removed: local paths on line 8, 19: the home folder written as `~/`, and the reviewer's scratch folder as `<reviewer scratch>/`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Ship study, UX review round 4

The study at http://127.0.0.1:8794/ has changed. Reload it before you test.

## What to read
- Dispositions: `rounds/dispositions.md`, section "Round 3".
- Screens: `screens/` holds the current set, plus `check-mention-*` and `check-fieldnotes-hover.png`. The round-3 set is in `screens-round-3/`.
- Checks: `scripts/round-4-checks.js`. To run them, go to `<reviewer scratch>/pw/` and run `node r4check.js`.

## What to do
1. Verify R3-M1 by keyboard in both themes. Cover every path you listed in round 3.
2. Judge the focus rule itself: does focusing a view's heading after a view opens serve keyboard users? Would the main input serve them better anywhere?
3. Verify R3-m1 in Fieldnotes.
4. Look for regressions, then give the verdict.

## Rules
- Write only `rounds/round-4-report.md`.
- Write nothing in the study or the Marlotte repository.
- Render headless into `<reviewer scratch>/ship-review-4/`.

End your reply with the verdict and any Blocking or Major findings.
