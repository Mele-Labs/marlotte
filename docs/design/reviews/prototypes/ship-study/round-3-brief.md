> Imported from `marlotte-ship-study-review/rounds/round-3-brief.md` in the Ship study prototype's independent review archive, kept outside the repository (archive sha256 `89eab48db77fd9ac4a9f55feae12a580c71e2af75010c8ea8e3363d2289ff7f5`).
>
> - Source sha256: `3797d0a0bfeefa5c1bb24ba50b3e4262fd55d08968f80ae1948c3088cec4f7cf`
> - Import: curated: named lines redacted
> - Removed: local paths on line 8, 18: the home folder written as `~/`, and the reviewer's scratch folder as `<reviewer scratch>/`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Ship study, UX review round 3

The study at http://127.0.0.1:8794/ changed again. Reload before you test.

## What to read
- Dispositions: `rounds/dispositions.md`, section "Round 2".
- Current screens: `screens/`, 132 scenario PNGs plus four `check-mention-*` renders of the mention menu. Round-2 screens are in `screens-round-2/`.
- The new checks: `scripts/round-3-checks.js`. The runnable copy is `<reviewer scratch>/pw/r3check.js`; run it there with `node r3check.js`.

## What to do
1. Verify R2-M1, R2-M2 and n1 yourself, headless and by keyboard. Cover both themes, and the mention menu at 1024 on Home and in a conversation.
2. Check focus for any keyboard path you did not cover in round 2.
3. Look for regressions from these changes.
4. Give the verdict.

## Rules
- Write only `rounds/round-3-report.md`, and nothing in the study or the Marlotte repository.
- Render headless into `<reviewer scratch>/ship-review-3/`.

End your reply with the verdict and any Blocking or Major findings.
