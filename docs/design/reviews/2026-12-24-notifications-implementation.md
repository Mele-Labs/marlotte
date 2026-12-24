# UX review: notifications, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/notifications |
| Build | c40d65ea |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the commit, and the approved prototype on `claude/notifications-2da630` |

## Summary

The build keeps the prototype's look, places and manners: one mark, one list over the work, nothing that pops up, the same rows on Home. Side by side they are hard to tell apart. Two things break its promise. The number changes when he opens a different Voyage, and the most urgent row is a line of shell.

## Verdict

Changes required

No Blocking finding. Two Major. Nothing needs the owner, but he should be told what this first version leaves out, listed below.

## Against the approved prototype

| | |
|---|---|
| The same | The mark and its place, the list, its order with stuck work first, "can't go on", rows that hold still, "?" with no numbers when the Engine is away, one shared list on Home, in Settings, the offer to allow notifications, the keys, and quitting that names who is waiting |
| Better | It never calls a decision stuck, because nothing recorded proves it. A stopped crew member is told apart from one who couldn't sign in. Unsent words survive the red button |
| Less | No news: "Since you looked", "Show earlier" and "While you were away" aren't there. The prototype's notes put them last to build, but the commit doesn't mention it. Finished work elsewhere (1). Titles of requests (2). The sidebar for someone who stopped (3) |

## Findings

### UXR-20261224-notifications-build-1: Notifications: finished work comes and goes with the Voyage he has open

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The count, the list, Home, the sidebar and the Dock |
| Issue | With a finished step in Harbor map, the mark says 11 while Harbor map is open, 10 after opening Kelp watch, and 11 again after going back. He answered nothing. Home loses the entry too, and its count says 10 with no hint of more. The list says "Finished work in Harbor map isn’t listed here. Open it to check.", in the same words when there is none. So with any other Voyage under way the list never says "Nothing needs you", only "No questions for you" and that errand. The app has just read that step and drops it on leaving. If the list is open at that moment, the code would mark it "Settled" (read in the source). |
| Evidence | The real app: Harbor map, Kelp watch, Home, Harbor map |
| Authority | README: "Opening the list or an entry changes no number. Only an answer does", and one list everywhere |
| User impact | The number can’t be trusted on an ordinary day, and finished work is forgotten as soon as he looks at something else |
| Correction | Keep each Voyage’s finished steps from the last read, and read the other started Voyages in the background when their journal changes. Show the "isn’t listed" line only for one that couldn’t be read. If this has to wait for the Engine’s list, keep the last read and count it |
| Acceptance criteria | Opening any Voyage changes no number. With nothing waiting anywhere, the list says "Nothing needs you." |
| Design system gap | No |

### UXR-20261224-notifications-build-2: Notifications: a permission request is titled with the raw command

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The list, Home and the Mac notification |
| Issue | The first and loudest row reads "First mate asks to run touch made && echo made it". A real one is longer: up to 120 characters of shell. The conversation it opens leads with the crew’s own words for it, "Make a file", and shows the command underneath. |
| Evidence | First mate asked to run a command: Home, the list and the conversation, 1440 and 390 |
| Authority | docs/contracts/first-mate-communication.md: plain, readable on a phone; editorial restraint amendment |
| User impact | The one row that means "stop and look" is the one he can’t read. In a Mac notification it would be the whole message, and may show a path or an address |
| Correction | Use the description that came with the request: "First mate asks: Make a file". With none, "First mate asks to run a command". Leave the command to the conversation |
| Acceptance criteria | No command text in the list, on Home or in a notification |
| Design system gap | No |

### UXR-20261224-notifications-build-3: Notifications: one stopped crew member counts, but the sidebar doesn’t mark them

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Sidebar |
| Issue | When First mate stops before answering, or can’t sign in, it is counted and leads the list. Its row in the sidebar has no mark and no words. With a request waiting it has both. |
| Evidence | After a crash and after a failed sign-in, 1440 |
| Authority | README: whoever can’t go on says "Waiting on you" in the sidebar |
| User impact | The sidebar’s marks don’t add up to the number |
| Correction | Give the row the same mark, with "Stopped" or "Couldn’t sign in" |
| Acceptance criteria | Everything counted has a mark in the sidebar |
| Design system gap | No |

### UXR-20261224-notifications-build-4: Notifications: reaching the usage limit reads as if First mate just stopped

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The list |
| Issue | At Claude’s limit the row says "First mate stopped before answering you". The conversation says "You’ve hit your limit". He can’t start it again until the limit resets. |
| Evidence | First mate at its limit |
| Authority | README: stuck means only he can start them again |
| User impact | It sends him to something he can’t fix, and as a Mac notification it would interrupt for nothing |
| Correction | Say "First mate reached Claude’s limit", with the time it resets when known. Send no Mac notification for it |
| Acceptance criteria | The row says why, and nothing asks him to act when he can’t |
| Design system gap | No |

### UXR-20261224-notifications-build-5: Notifications: it says "You answered" when he skipped or said no

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The list, held open |
| Issue | He pressed Skip. The row that settled says "You answered". The conversation says "You said no". |
| Evidence | Settled with the list open, 1440 and 390 |
| Authority | True state |
| User impact | A small untruth about his own act |
| Correction | Use the conversation’s words: "You said no", "You allowed it", "You answered" |
| Acceptance criteria | The two agree |
| Design system gap | No |

### UXR-20261224-notifications-build-6: Notifications: a quiz has no question in its row and always comes last

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The list |
| Issue | A question First mate asked second is listed eleventh of eleven, under "Show more", as "First mate has a question" with no time. Everyone else’s questions show their words and age. |
| Evidence | Eleven things, 1440 |
| Authority | README: whatever has waited longest first |
| User impact | First mate’s questions, which hold up a whole plan, are the easiest to miss |
| Correction | Give it the time of its oldest question, and the question itself when there is one |
| Acceptance criteria | It is in its place by age |
| Design system gap | No |

### UXR-20261224-notifications-build-7: Notifications: on a quiet day, ⌘⇧N puts the keys on "Allow notifications"

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Keyboard |
| Issue | With nothing waiting, the first press of Return after opening the list would ask the Mac for permission. The key isn’t in Settings under Shortcuts, only in the mark’s tooltip. |
| Evidence | Empty list, focus read; Allow was never pressed |
| Authority | ux-review.md, G |
| User impact | One stray Return brings up a macOS question that can only be answered once |
| Correction | Put the focus on the list itself when it has no rows. Add the key to Shortcuts |
| Acceptance criteria | Return right after opening does nothing. The key can be looked up |
| Design system gap | No |

### UXR-20261224-notifications-build-8: Notifications: closing the last window says nothing about staying

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Closing |
| Issue | The window goes, the crew carries on, and nothing says so. Before this, closing asked. The prototype’s notes say it "must say what keeps running". |
| Evidence | The red button with First mate waiting: one window left, hidden, words kept |
| Authority | README, What building it takes |
| User impact | Someone who closes to quit may think it has |
| Correction | Say it once, in the list the next time he opens Marlotte, or in the Dock menu: "First mate is still working" |
| Acceptance criteria | He can find out what is running without a pop-up |
| Design system gap | No |

## What was asked, answered

- **Is it calm on an ordinary day?** The mark is: quiet with nothing waiting, one number otherwise, no movement. The list isn't, because of the line about finished work (1). The offer of Mac notifications takes three lines until he accepts it, as in the prototype.
- **Beside Needs you on Home.** Opened on Home, the list repeats Home's first rows. That is as approved, and it is the same list with the same words, so the two never disagree. Elsewhere it is the only place that has them.
- **Many and long.** Five rows, then "Show 4 more". A question of four lines and a long Voyage name fit at both widths. With everything shown at 390 the list scrolls and its last line sits at the edge.
- **Something new or settled while it's open.** New rows join at the end, settled ones keep their place, and the focus moves to the next row.
- **The Engine away.** "?" on the mark, "The Engine isn't answering. This is from 2:29 AM.", no count anywhere, and "Needed you when last checked" in the sidebar. Clear and honest.
- **Opening a row** goes to the very question, and the focus to that screen's title.
- **Quitting** with First mate waiting: "Waiting on you · since 2:28 AM. Its request closes unanswered.", with the focus on Cancel. Good.
- **Settings.** The rows that would do nothing are dimmed, and the reason is on top. Opened from the list, the focus is on Appearance and not on Notifications.

## Art direction within DC09

No artwork changed.

## Craftsmanship checks

Pictures were taken from the real app in a hidden window. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Fail | Permission row | 1440, 390 | Both | Title | 2: code as a title | Use the description |
| DC-A02 | Not tested: rows weren't measured | | | | | | |
| DC-A03 | Fail | After a crash | 1440 | Midnight | Sidebar row | 3 | Mark who stopped |
| DC-A04 | Pass | A long question, in the list and where it is answered | 1440, 390 | Both | Rows, Sitting | | |
| DC-A05 | Pass | Many, long names | 1440, 390 | Both | The list, Home | | |
| DC-A06 | Pass | Home with the list closed | 1440, 390 | Both | Needs you | | |
| DC-A07 | Not tested: no workspace block changed | | | | | | |
| DC-A08 | Not tested: no consultation here | | | | | | |
| DC-A09 | Fail | 11, 10, 11 | 1440 | Midnight | The count | 1 | Keep what was read |
| DC-A10 | Fail | Empty list | 1440 | Both | Focus | 7. Otherwise Tab stays in the list, Escape gives the cursor back to a half-written message, and both themes hold | Focus the list |
| DC-A11 | Fail | This review | | | | 1, 2 | Fix the Major findings |

## Shared component assessment

- Reused: the diamond, Home's rows, the settings rows, the quit sheet.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Product terminology: no wrong terms.
- Editorial quality: findings 1, 2, 4 and 5. The rest is short and plain.
- Visual composition: matches the approved pictures in both themes.
- Interaction quality: finding 7. Otherwise good.
- Editorial pass: the input doesn't say one was made.

## Design decisions

- Existing approved requirements applied: the owner's approval of the prototype and its notes.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes and widths | Both, at 1440 by 900 and 390 by 844 | The real app beside a disposable Engine, with a stand-in for Claude Code | |
| States | Empty, one, eleven, long, joined, settled, request, question, crash, limit, signed out, finished work, Engine away, Settings, quit cancelled, red button | Pressed | Voyages inside Missions; full screen; more than one window; a stuck plan |
| Mac notifications and permission | No | The words were read in the source. The build was silent, and Allow was never pressed | Not allowed in this review. The Dock count wasn't seen either |
| Keyboard and focus | Yes | The keys, Tab, arrows, Return, Escape | |
| Contrast, text scaling | No | | Not measured or tried |
| Screen reader | No | Names were read in the page | Unverified unless the owner checked it with VoiceOver |
| Reduce Motion | Partly | The list has no animation in either setting. The mark's colour changes in 0.08 seconds | The setting itself wasn't turned on |
| Checks run | `attention.cjs`: 20 passed. `ux-contracts.cjs`: 19 passed | | `notices.cjs` skips without its own build, and I walked the same path by hand |

## Engineering handoff

1. Make the number independent of what is open (1).
2. Take commands out of titles (2).
3. The five Minor ones, and tell the owner that news comes later.

## Independence

A subagent of the coordinating session, with its own context. It had no part in the design or the build. The Engine and bridge were built from an earlier commit with the same Engine crates.

## Resolution

None yet.
