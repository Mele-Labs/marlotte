# UX review: the update popover, second implementation review

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | The update popover build |
| Build | `desktop/update-popover`, `dd5f43ca` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message, and the review of `c626f6b7` |

## Summary

He can now tell in five seconds that his work is safe, in every failed form. It is the first sentence under the heading each time, and the popover opens by itself, so he won't miss it. All four Majors are done here.

## Verdict

Approved with nonblocking refinements

Three Minor findings. **It must reach the app together with the updater's matching side.** The updater's branch still sends sentences where this reads kinds. Joined as they are, every failure would get the general sentence, a build that didn't start would lose its name, and the popover wouldn't open by itself. That was read in the source at `1327fcb5`, and it is worth one test with the real updater.

## Five seconds, each failed form

| Moment | First sentence | Safe? |
|---|---|---|
| Didn't start, data untouched | “Your work is safe. You're on Build 1531 again.” | Yes |
| Didn't start, data set aside | “Nothing is lost. You're seeing an older copy of your work. The newer one is on this Mac.” | Yes, and Bring it back is the one main button |
| Didn't start, data has to go back | “Your data is safe on this Mac, but Build 1531 can't open it yet.” | Yes |
| Going back | “Nothing you wrote is deleted.” | Yes |
| Download, room, damage, no connection | One plain sentence each, with which build he has. The updater's own text is under Details, closed | Yes |

## The two choices

- **“Nothing you wrote is deleted”**: right to be exact, since the build is deleted. “None of your work is deleted.” would be a little better: the counts include what the crew wrote, and the other form says “your work”. Take it or leave it.
- **Not naming which words aren't saved**: fine. It now says that Marlotte restarts when they are, which was what was missing. Name them when the app can.

## Findings

### UXR-20261224-update-popover-9: Waiting to go back stops if he clicks elsewhere

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | “Waiting for your crew” |
| Issue | It says “When they finish, you’ll see what would be set aside.” A press anywhere outside, or Escape, cancels it, and nothing says so. Waiting to update carries on when the popover is closed. |
| Evidence | `probe3.cjs`: pressed on Home while it waited, and `cancel` was sent, in all four windows |
| Authority | `ux-review.md`, I; AGENTS.md, explicit outcomes |
| User impact | He goes back to work while he waits, and the question never comes. |
| Correction | Let it wait with the popover closed, as an update does, with the row saying Waiting for your crew. When the crew finishes, the row says it’s ready to look at. If that is too much now, say “Keep this open.” |
| Acceptance criteria | Closing the popover while it waits either keeps the wait or was warned about. |
| Design system gap | No |

### UXR-20261224-update-popover-10: Opening by itself takes the keys from under him

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The popover that opens once |
| Issue | If it opens while he types, it takes the keyboard. “Plan the harbor” became “Plan the ”, and the rest went nowhere. What he had typed is kept. The first look for updates can take a while after the app opens, so he may well be typing. |
| Evidence | `probe2.cjs`: typing in Home’s message box as it opened, in all four windows |
| Authority | `ux-review.md`, G; the prototype’s rule that nothing that arrives moves the cursor |
| User impact | He loses a few words, once. |
| Correction | Open it, but leave the keyboard where it is when he is in a text field. |
| Acceptance criteria | Words typed as it opens all land in the box. |
| Design system gap | No |

### UXR-20261224-update-popover-11: “Nothing was changed” is said of failures nobody has sorted

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The general sentence |
| Issue | Any kind that this window doesn’t know gets “That didn’t work, and nothing was changed. You’re still on Build 1531.” A press that is refused for any other reason gets it too. The updater has failures where the Engine was stopped and didn’t start again. |
| Evidence | `problemSays` in `updates.ts`; `EngineRestartFailed` in `error.rs` on the updater’s branch. Read, not seen |
| Authority | AGENTS.md, show the true state |
| User impact | The one sentence he is most likely to trust could be untrue. |
| Correction | Give a failed Engine restart a kind and a sentence of its own. For the rest say only what the window knows: “That didn’t work. You’re still on Build 1531.” |
| Acceptance criteria | “Nothing was changed” appears only for kinds where the updater guarantees it. |
| Design system gap | No |

## The eight from the first review

| | Result | How it was checked |
|---|---|---|
| 1 The updater's own text | Resolved here. Waits for the updater's side | Seven kinds sent through the stand-in, with real-looking details |
| 2 Safe, in every form | Resolved | All forms, both themes, 1440 and 390 |
| 3 Unseen | Resolved | Opens once, with the sidebar open, folded, and at 390. Escape puts it away, and the author's check holds that it doesn't return |
| 4 One way | Resolved | “Build 1531 won't be offered again. What's set aside stays on this Mac until a newer build can open it.” |
| 5 Counted, not named | Resolved for now | The safety sentence comes first. “Other changes that Marlotte can't count” stays, and titles wait for the updater |
| 6 Unsaved words | Resolved | Alone, and with crew |
| 7 Going back with crew at work | Resolved, with 9 left | Names them, in plain text |
| 8 Data set aside hidden by a new build | Resolved | The row says Data set aside, and the popover still offers the build |

## Art direction within DC09

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: no new artwork | None | None |

## Craftsmanship checks

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 to DC-A11 | Not tested one by one. The changed states were judged as a whole | Not kept in the repository | 1440, 390 | Both | The changed states | None of drawing | None |

## Shared component assessment

- Reused: as before. Details is the browser's own disclosure, and fits.

## Words and composition

- Product terminology: right. Editorial quality: plain, and short for what it has to say.
- Visual composition: good. Folded, the popover covers the start of the message box until he answers, which is acceptable for something this rare.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: ledger rulings 8 to 10, as in the first review.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Failed forms, going back, waiting, data set aside | Both themes at 1440 and 390 | Pressed on my own build, against the stand-in | A real update. The updater's side isn't finished |
| Keyboard | Opening, Escape, typing as it opens | Pressed | |
| Author's checks | `update-press.cjs` 124 of 124; `updates-view.cjs` 5 of 5 | Run by me | |
| Contrast | No | | Colours didn't change |
| Largest text, screen reader | No | | Not tried, and unverified |

## Independence

The same reviewer as for `c626f6b7`, with a new build from the commit.

## Resolution

Filled in by the owning Job.
