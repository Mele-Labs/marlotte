# UX review: the window while an update is put back, recheck

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | The self-update build |
| Build | `desktop/update-land`, `619776a4` |
| Reviewer | `ux-reviewer` subagent |
| Input | The author's note, and the review at `facd1694` |

## Summary

Can land. All five findings are answered.

## Verdict

Approved

## The five findings

| Finding | Result | How it was checked |
|---|---|---|
| UXR-20261224-update-putting-back-1 (Major) | Fixed. What happened, that his work is safe, and how long, in three short lines, with a bar that claims no share. A third form for a way back that failed is right | All forms rendered in light and dark. With Reduce Motion nothing moves and the words are the same |
| UXR-20261224-update-putting-back-2 | Fixed | Seen: the Mac’s own type |
| UXR-20261224-update-putting-back-3 | Fixed in the source: a bare menu, and Quit is held back | Read, not run |
| UXR-20261224-update-putting-back-4 | Fixed in the source: the window goes first, then plain words. The raw error goes to the log | Read, not run |
| UXR-20261224-update-putting-back-5 | Fixed as far as it can be read: the language, one group with all the lines, the message as the title | Read. VoiceOver is unverified |

No title bar, and an empty track with Reduce Motion, are both the right calls.

One thing to press in the real window: Quit is held back without an end. If the Mac is being shut down meanwhile, macOS may say that Marlotte stopped it. That is right for a minute. Whether it lets go when the updater hangs for its full 10 minutes wasn't seen.

## Findings

None new.

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no new artwork | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The changed states were judged as a whole | Not kept in the repository | 380 by 170 | Both | The small window | None | None |

## Words and composition

- Short, plain, and true in each form as the source states it.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| The page | Three forms, light and dark, with and without Reduce Motion | Hidden Chromium, without script | |
| The real window, the menu, Command-Q, shutting down, a failure | | Read in the source | Not run: the window opens on the owner's screen |
| Screen reader | | | Unverified |

## Resolution

Nothing to resolve.
