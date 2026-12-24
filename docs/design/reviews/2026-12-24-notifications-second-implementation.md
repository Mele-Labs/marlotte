# UX review: notifications, second implementation review

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/notifications |
| Build | `desktop/notifications`, `e0593e02` |
| Reviewer | `ux-reviewer` subagent, not the first reviewer |
| Input | The dispatch message, and the first review of `c40d65ea` (`e9ab8d30` on `review/notifications-build-ux`) |

## Summary

Nearly there. The number now holds still, the rows read well, and it is calm with nothing waiting. One new fault undoes part of an old fix: a request to use a connector is titled with the text it would save. That is a one-line change.

## Verdict

Changes required

One Major, two Minor, one Suggestion. With finding 9 fixed it can land once `desktop/result-loop` is in, without another full review.

## The earlier findings

| Finding | Result | How it was checked |
|---|---|---|
| 1, the number changed with the open Voyage (Major) | Fixed | 3 with Harbor map, Kelp watch or Tide tables open, while the others are read again, and when one can't be read |
| 2, a request titled with the raw command (Major) | Fixed for commands | “First mate asks: Make a file”, “First mate asks to run a command”. New fault for connectors: 9 |
| 3, the sidebar didn't mark who stopped | Fixed | Mark, and “Stopped” or “Reached Claude’s limit” |
| 4, the limit read as a stop | Partly | Right words and time, and no Mac notification (unit test). Still counted: 10 |
| 5, “You answered” after Skip | Fixed | “You skipped it” on screen. “You said no” and “You allowed it” read in the source |
| 6, a quiz had no question and came last | Fixed | “Who is the kelp count for? and 2 more questions · Kelp watch · yesterday”, first by age |
| 7, ⌘⇧N landed on Allow | Fixed | The focus is on the list, Return asked for nothing, and Settings lists the key |
| 8, closing said nothing (Suggestion) | Fixed | Said once: 12 |

Known and not held against it: a started Voyage nobody has opened is listed as one Marlotte couldn't check, until `desktop/result-loop` lands.

## Findings

### UXR-20261224-notifications-build-9: Notifications: a request to use a connector is titled with what it would write

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The list, Home and the Mac notification |
| Issue | Any tool’s `description` is taken as the crew’s own words for the request. That holds for a command and a helper. For Linear, Calendar or GitHub it is the text to be saved. Saving a Linear issue reads “First mate asks: ## Problem”. A calendar event reads “First mate asks: Talk about the salary offer”. Neither names the service. The conversation says “Using Linear · save issue”. |
| Evidence | The title function from `own-session.cjs`, run on 21 requests. The “## Problem” row was then drawn on Home and in the list at both widths and themes |
| Authority | docs/contracts/first-mate-communication.md; UXR-20261224-notifications-build-2 |
| User impact | The most urgent row doesn’t say what he would allow, and private text goes into a Mac notification. |
| Correction | Use `description` for Bash, Task and Agent only. The line below already gives “First mate asks to use Linear”. |
| Acceptance criteria | A Linear, Calendar and GitHub request with a description each name the service and show none of its text. |
| Design system gap | No |

### UXR-20261224-notifications-build-10: Notifications: Claude’s limit still counts as something that needs him

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The mark, the Dock count, Home, the list and the sidebar |
| Issue | The row is right: “First mate reached Claude’s limit”, “Until 5:13 AM”. But the mark, the Dock and Home say 1, “1 thing needs you”, with a filled Open, and there is nothing he can do until then. First mate’s line on Home says “Available” all the while, as it also does when they stopped. After 5:13 the row keeps its words and only loses the time, just when he can ask again. If nothing else changes, “Until 5:13 AM” stays on screen past 5:13. |
| Evidence | Limit running, passed, and passing with the list open |
| Authority | UXR-20261224-notifications-build-4, acceptance criteria: nothing asks him to act when he can’t |
| User impact | The number sends him to a wait, and the moment he can act isn’t marked. |
| Correction | List it without counting it until the limit ends. Then count it as “First mate can go on. Ask again.”, redrawn at that time. Have Home’s line use the sidebar’s words. |
| Acceptance criteria | Alone at the limit, the mark has no number. Once it ends, the row says he can ask again. Home and the sidebar agree. |
| Design system gap | No |

### UXR-20261224-notifications-build-11: Notifications: a long request stops mid-sentence

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The list, Home and the Mac notification |
| Issue | A description over 120 characters is cut with nothing to show it: “… from an empty folder and run every test”. |
| Evidence | A 140-character description, through the title function and on screen |
| Authority | True state |
| User impact | He takes part of a request for all of it. |
| Correction | End a cut title with “…”. |
| Acceptance criteria | A cut title ends with “…”. |
| Design system gap | No |

### UXR-20261224-notifications-build-12: Notifications: the one message about staying open is gone in four seconds

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Closing |
| Issue | “Marlotte stayed open so your crew can carry on. ⌘Q quits.” is clear, and it is said once on this Mac, for ever. It shows for 3.8 seconds as the window comes back. |
| Evidence | Timed at both widths and themes. It leaves the keyboard and an open list alone |
| Authority | docs/design/notifications/README.md on the prototype branch: closing must say what keeps running |
| User impact | If he looks away he never learns it. |
| Correction | Show it for ten seconds, as messages about a failure are. |
| Acceptance criteria | It stays ten seconds. |
| Design system gap | No |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no artwork changes | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The list, Home and sidebar were judged as a whole | Not kept in the repository | 1440, 390 | Both | Notifications | 9, 10 | As there |

## Shared component assessment

- Reused: the diamond, Home's rows, the settings rows, the app's one-line message.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Product terminology: right.
- Composition: fits at both widths. The empty list at 390 is a short, quiet card.

## Design decisions

None for the owner.

## Validation coverage

- Run: `node --test desktop/tests/attention.cjs`, 28 of 28. `own-session.cjs`, `quiz.cjs` and `sitting.cjs`, 208 pass and 1 skipped. `cards-press.cjs`, 139 pass and none fail.
- Pressed in a hidden browser at 1440 and 390, Midnight and Fieldnotes, by keyboard, with the real `desktop/attention.cjs` behind the page and invented records.
- Not run: `scripts/check-conversation`, which needs a heavy build. So the real window closing to the Dock and the quit question were not seen.
- Not tested: a real Mac notification, the Dock, Allow, the lock screen, the packaged app, a screen reader.

## Engineering handoff

Fix 9 before landing. 10 to 12 can follow.

## Independence

The reviewer wrote none of this build and didn't do the first review.

## Resolution

For the owning Job.
