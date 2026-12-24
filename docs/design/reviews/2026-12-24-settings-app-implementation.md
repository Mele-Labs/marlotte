# UX review: the built Settings window, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/settings |
| Build | 575eb089, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the first record (c051ce97) and the author's pictures |

## Summary

It is one calm window, and everything in it works. The two questions that delete things need clearer words, and one of them is too easy to pass.

## Verdict

Changes required

Two Major findings, both small and both in Notes. Nothing needs the owner.

## Findings

### UXR-20261224-settings-app-1: What the shorter time deletes isn't said right

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Notes, choosing a shorter time or less space |
| Issue | He reads "Notes answered more than 30 days ago are deleted for good, and so is the Engine's own history from before then." Three things are wrong. The Engine deletes notes that were Resolved, which is the word everywhere else in the app; "answered" is what the app shows when a crew member replies, and such a note may still be open. "The Engine's own history" doesn't say what he would lose. And the space question doesn't say that pictures of notes still open go too: the Engine takes the oldest whatever their state. "Delete them" and "Keep them" are two equal links, so nothing marks the one that can't be taken back. "Deleted for good" itself is clear. |
| Evidence | Both questions at 1440 and 390, at 100% and 150%. The rules read in `retention.rs`, and "Resolved" and "Reopen" in `workspace/browser/reports.ts`. Searching Settings for "resolved notes" finds nothing |
| Authority | Owner's working rule that nothing is lost silently; docs/design/product-terminology.md; docs/contracts/first-mate-communication.md |
| User impact | He says yes to deleting something other than what he thinks |
| Correction | Name it "Keep resolved notes and reports". Ask: "Delete notes resolved more than 30 days ago? They can't be brought back. Open notes stay. The Engine's record of what happened before then goes too." For space: "Delete the oldest pictures and logs until the rest fit in 1 GB? They can't be brought back. This includes notes that are still open. The words stay." Label the presses "Delete" and "Keep for a year", naming what he has now, and draw Delete as the app draws a destructive press |
| Acceptance criteria | Somebody who has never seen the window can say what goes, what stays and that it can't be undone, from the question alone. Its words match the Notes list |
| Design system gap | No |

### UXR-20261224-settings-app-2: Return pressed twice on "Go back to" deletes for good

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | What I've changed, notes kept for a year |
| Issue | Pressing Return on "Go back to 'For 90 days'" asks first, and puts the keyboard on "Delete them". A second Return, or a key held a little long, deletes. Every other "Go back to" is safe to press twice, as the second press is Undo. |
| Evidence | Pressed twice with real keys, notes set to a year: the Engine was sent 90 days. Choosing in Notes itself is safe, as the keyboard stays on the choice |
| Authority | ux-review.md, D: destructive actions; the owner's rule that nothing is lost silently |
| User impact | The one place in Settings with no way back is the easiest to pass by accident |
| Correction | Put the keyboard on Keep, or on the question, and never on Delete |
| Acceptance criteria | Return twice on "Go back to" deletes nothing |
| Design system gap | No |

### UXR-20261224-settings-app-3: Some words he may type still find nothing

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Find a setting |
| Issue | "skills", "mcp", "instructions" and "pull requests" find nothing, and nor do "rename" and "names". The rest of the first review's words work now. |
| Evidence | Typed one by one |
| Authority | UXR-20261224-settings-8's acceptance |
| User impact | He can't tell whether it's missing or hidden |
| Correction | One answer row for each that has a place in the app, as Saving has. For names: "Renaming isn't in the Mac app yet." Leave out any that have no home |
| Acceptance criteria | Each finds an answer, or the list of words says why not |
| Design system gap | No |

## The first review's findings

| Finding | Now |
|---|---|
| UXR-20261224-settings-1, broken words | Resolved. No broken word in any section, 90% to 150%, at 390, 768 and 1440 in both themes |
| UXR-20261224-settings-2, Undo | Resolved. "Go back to" names the value, and Undo is only for the last press |
| UXR-20261224-settings-3 to 5, one Ship and every Ship | Don't arise: this window holds nothing that belongs to one Ship. "From your next message." is said where it's true |
| UXR-20261224-settings-6, What I've changed misses things | Resolved for what is here. Every kind of setting changed in the walk was listed |
| UXR-20261224-settings-7, a long list | Resolved. Six entries |
| UXR-20261224-settings-8, search | Mostly resolved: finding 3 |
| UXR-20261224-settings-9, names | Resolved, apart from finding 1's "answered" |
| UXR-20261224-settings-10, the hidden menu | Doesn't arise: nothing here can differ for a Ship |

## What was asked

- **One calm window?** Yes. One line for each setting, one control on the right, no layers or technical words. It is a clear step from the old one.
- **Only settings that work?** Yes, as far as the staged page can show. Each took effect or was saved.
- **Do the two left out show?** Names doesn't show at all, unless he searches for it (finding 3). "Replies arriving" leaves no hole.
- **At the largest size** choices go under their names at 390, and everything still reads.

## Art direction within DC09

No artwork changed.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: nothing new to compare | None seen | None |

## Craftsmanship checks

The commit's page, staged and opened in a hidden browser with the real store of preferences and an invented Engine. Pictures are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | Settings | 1440, 390 | Both | Headings and small lines | | |
| DC-A02 | Pass | Settings | 1440, 390 | Both | Rows and buttons | | |
| DC-A03 | Fail | Settings | 1440, 390 | Both | States | 1 | The two questions |
| DC-A05 | Pass | Settings | 1440, 390 | Both | Text | | |
| DC-A06 | Pass | Settings | 1440, 390 | Both | Composition | | |
| DC-A10 | Fail | Settings | 1440, 390 | Both | Keyboard | 2 | Not on Delete |
| DC-A04, DC-A07, DC-A08, DC-A09 | Not tested: not looked at on their own | | | | | | |
| DC-A11 | This review | | | | | | |

## Shared component assessment

- Reused: the window's own rows, switches and choices.
- Missing shared components: None.
- Bespoke where a shared one exists: None seen.

## Words and composition

- Product terminology: "answered" where the app says Resolved, finding 1.
- Editorial quality: short and plain everywhere else.
- Visual composition: calm and even at both widths.
- Interaction quality: finding 2. Escape or leaving drops an unanswered question without saving.
- First mate communication: not applicable. These are Marlotte's words.
- Editorial pass: the input doesn't say one was made.

## Design decisions

- Existing approved requirements applied: only settings that work are listed; no word about layers.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | 1440 in Midnight at 100% and Fieldnotes at 150%; 390 the other way round | The commit's own check covers the rest |
| Widths | 1440 by 900, 390 by 844 | The same | 768 only by the commit's check |
| Interaction states | Every section, both questions, changed, gone back, undone, search, a key already taken | Pressed | |
| Visible copy | All of it | Read | |
| Keyboard and focus | Yes | Typed choices, Return, Tab, Escape | The Mac's own menu for a choice, which a hidden browser doesn't open |
| Contrast | Yes | By the commit's check, at 4.5 | |
| Names and roles | No | | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | Yes | 100% and 150% looked at, all seven sizes by the commit's check | |
| Reduce Motion | Partly | Everything was pressed with it on | Not compared with it off |

The branch's `settings-press.cjs`, run by the reviewer on its own staged copy: 23 of 23. It also measures contrast, and found none under 4.5. It uses an invented Engine. The new native part that changes how long notes are kept was not run, and the packaged app was not opened.

## Engineering handoff

1. The words and weight of the two questions (1).
2. Where the keyboard goes when one is asked from What I've changed (2).
3. The missing search words (3).

## Independence

A subagent of the coordinating session, with its own context.

## Resolution

None yet.
