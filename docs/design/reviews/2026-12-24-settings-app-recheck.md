# UX review: the built Settings window, recheck

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/settings |
| Build | `desktop/settings`, `3796cc84` |
| Reviewer | `ux-reviewer` subagent, not the first reviewer |
| Input | The dispatch message, the first review of the build (`29170e7f` on `review/settings-app-ux`) and the review of the design (`c051ce97` on `review/settings-ux`) |

## Summary

Can land. Both questions now say what goes, what stays and that it can't be brought back, and the keyboard waits on Keep. One small thing is missing: after Delete, nothing says that the Engine hasn't deleted yet.

## Verdict

Approved with nonblocking refinements

One Minor finding.

## The earlier findings

| Finding | Result | How it was checked |
|---|---|---|
| UXR-20261224-settings-app-1, what is deleted isn't said right (Major) | Fixed | Both questions read on screen and held against `retention.rs`. Resolved notes go by when they were resolved, open ones stay, and the Engine's record from before then goes too. Delete is in the failure colour, after “Keep for a year” |
| UXR-20261224-settings-app-2, Return twice deletes (Major) | Fixed | Four Returns on “Go back to ‘For 90 days’” with real keys, both themes and widths: nothing was sent. The first puts the keys on Keep |
| UXR-20261224-settings-app-3, words that find nothing (Minor) | Fixed | “skills”, “mcp”, “instructions”, “rename” and “names” each find an answer that says where it is. “pull requests” still finds nothing, which is right: it has no home in this build |

Both rows say “For every Ship on this Engine.”

## What was asked

- **Less space and open notes.** Yes: “This includes notes that are still open. The words stay.” That is what the Engine does: it takes the oldest pictures and logs first, whatever the note's state.
- **When it deletes.** The question is true about what and whether, and says nothing of when. See the finding.

## Findings

### UXR-20261224-settings-app-4: After Delete, nothing says the notes go later

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Notes, and What I've changed, after Delete |
| Issue | The question closes and the row shows the new choice, with no other word. The Engine deletes at its next sweep: within an hour, when it starts again, or when a note is written. Until then the notes are still in Notes and reports, and choosing a longer time again keeps them. |
| Evidence | Both questions at both widths and themes, after Delete. `SWEEP_EVERY` in `crates/marlotte-engined/src/server.rs`, and the sweep after a new note in `engine.rs` |
| Authority | `AGENTS.md`, show the true state |
| User impact | He looks in the list, sees them still there, and thinks Delete failed. Or he regrets it and doesn't know there is still time. It errs on the safe side, so it needn't hold up landing. |
| Correction | After Delete, one line under the row: “The Engine deletes them within the hour.” Say it to a screen reader as well. The question can stay as it is. |
| Acceptance criteria | After Delete on either row, from Notes and from What I've changed, the line shows. It goes when he changes the row again. |
| Design system gap | No |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no artwork changes | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A03 | Pass | Both questions | 1440, 390 | Both | States | | |
| DC-A10 | Pass | Both questions | 1440, 390 | Both | Keyboard | | |
| The rest | Not tested again: the first review stands | | | | | | |

## Shared component assessment

- Reused: the window's own rows and choices.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Product terminology: right. “Resolved” matches the notes list.
- Composition: calm. Keep and Delete are plainly different, and both fit at 390.

## Design decisions

None for the owner.

## Validation coverage

- Run: `workspace/tools/settings-press.cjs`, 28 of 28, on the reviewer's own staged copy.
- Pressed in a hidden browser at 1440 and 390, Midnight and Fieldnotes, with real keys and an invented Engine.
- Read, not run: the Engine's sweep, and the commit's new check of it in `crates/marlotte-crew-bridge/smoke/reports.cjs`, which needs a heavy build.
- Not tested: the packaged app, the Mac's own list of choices, a screen reader.

## Engineering handoff

Finding 4 can follow the landing.

## Independence

The reviewer wrote none of this build and didn't do the first review.

## Resolution

For the owning Job.
