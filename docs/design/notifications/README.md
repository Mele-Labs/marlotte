# Notifications

Status: the approved design. Nick chose the direction on 23 Dec 2026. The app has the list, the corner mark, the Dock count, Mac notifications and their settings ([attention.cjs](../../../desktop/attention.cjs)). It has no news, and no Engine record of who is stuck.

The prototype, its pictures, the early shapes and the review are on the branch `claude/notifications-2da630`, not here. All their data is invented. What follows describes that prototype. The strip along the top tells three stories (an ordinary day, a busy hour, after a night), puts you in Marlotte, in another app or at a locked Mac, makes the next thing happen, and turns off the Engine or your Mac's permission. The Mac around the app is drawn. The prototype sends no real notification.

## What Nick decided

Asked in this session on 23 Dec 2026. Nick picked these options. The wording is the option's, and nothing here is a quote.

1. **A panel you open.** One mark with a number sits in the top corner. Pressing it opens the list over the work. Nothing pops up inside Marlotte.
2. **Mac notifications only when work is stuck.** That means a question, a permission request, or a crew member who stopped and can't go on. Finished work adds to the Dock count and waits quietly.
3. **Closing the window keeps Marlotte in the Dock.** It can still reach Nick. Quit still quits, and then it is silent.

Text ready for [product decisions](../../DECISIONS.md), once Nick has seen the prototype:

> **Notifications.** *23 Dec 2026.* One mark with a number in the top corner opens a list over the work, and nothing pops up inside Marlotte. A Mac notification comes only when work is stuck: a question, a permission request, or a crew member who stopped and can't go on. Finished work adds to the Dock count and waits quietly. Closing the window keeps Marlotte in the Dock, where it can still reach Nick. Quit quits, and then it is silent.

## How loud each thing is

| What happened | Corner, Home, sidebar and Dock count | Mac notification | In the list as news |
|---|---|---|---|
| A question or permission request somebody is stuck on | Yes | Yes | |
| A crew member stopped and can't go on | Yes | Yes | |
| A question the crew can work around | Yes | No | |
| A finished step ready to review | Yes | No, unless turned on | |
| A pull request ready to merge, or a reviewer's finding that needs Nick | Yes | Only if somebody is stuck on it | |
| A step passed, a pull request merged, a "tell me after" use | No | No | Yes |
| First mate's reply | A dot on the conversation, and no number | No | |
| A failed check the crew is fixing, a step started, checks running, crew messages | No | No | No. The Voyage shows it |
| Routines and Lookouts, later | Only when they find something for Nick | Only if somebody is stuck | Yes |

"Stuck" means somebody has stopped and only Nick can start them again. If they're stopped on one step and working on another, the entry names the step and not the person.

The prototype has no pull request ready to merge, reviewer's finding, "tell me after" use, routine or Lookout.

## How it behaves

These choices were left to the design. Nick hasn't ruled on them one by one.

- **One list.** The corner, Home, the sidebar, a Voyage and the Dock all count the same records, in the same order and words. Settling one anywhere settles it everywhere. Whoever can't go on says "Waiting on you" in the sidebar.
- **Which Ships.** With several Ships, the corner, the list and the Dock cover all of them, and an entry names its Ship. Home shows the same list for its own Ship only.
- **A stuck question says so where it's answered,** and that an answer lets them go on. The conversation of anyone who can't go on shows the question, or a way to it, above the message box.
- **Reading isn't dealing with it.** Opening the list or an entry changes no number. Only an answer does.
- **Order.** Stuck work first, then whatever has waited longest.
- **It opens the thing itself.** An entry or a Mac notification goes straight to the question or the finished step. It never grants, accepts or answers. A Mac notification that covers several opens the first, and the rest stay in the list.
- **One Mac notification at a time.** A second stuck thing changes the one that's there. It never repeats, and it goes once the matter is settled. It counts what is stuck and says "stuck". "Need you" is always the Dock's number.
- **Told once.** What gets stuck while Nick is in Marlotte sends nothing if it was on screen, with nothing covering it, while they were using the Mac. Otherwise it's sent once, when they leave Marlotte or the Mac goes idle or locks.
- **One need, listed once.** Two crew members waiting on the same answer make one entry that names both.
- **The list holds still.** While it's open, entries keep their place, new ones join at the end, and one settled elsewhere says what happened.
- **News is never counted.** Up to three results are listed. More fold into one line for each Voyage. Closing the list or opening a result marks news as seen. Going to something that needs Nick doesn't. Earlier results stay for a week.
- **After four hours away** the news is headed "While you were away", and Home has one line that opens the list.
- **On a locked Mac** it names the Voyage and never the question.
- **Silent.** Nick wants no generated sounds. A sound Nick imports can come later.
- **No quiet hours or snooze of its own.** Focus on the Mac holds notifications back. Nothing nags, so a single entry has nothing to snooze. Snoozing a Voyage stays with the sidebar design.
- **When the Engine isn't answering** the corner shows a question mark, the Dock shows nothing, and the list says how old it is. Other screens use the app's own "Connection lost", which gives no numbers. An answer can't be recorded then, so nothing is taken as answered, and what Nick typed stays.
- **When the Mac won't allow notifications** the list and Settings say so, and the settings that would do nothing are dimmed. Marlotte asks for permission in its own window when Nick first starts work that can get stuck.
- **Quitting while somebody is stuck** names them in the app's own quit question.
- **⌘⇧N** opens and closes the list.
- **Settings** are a section of the app's Settings: when work is stuck (on), when work is ready to review (off), the Dock count (on), and Voyages that send none (empty).

The Sitting shortcut keeps its meaning and doesn't reach questions asked inside a conversation. The list does.

## What building it takes

Read in the source at `8070b81c`. Where this says something is missing, a search didn't find it.

| Needed | Today | Change |
|---|---|---|
| Questions waiting on Nick | The Engine records them, and `voyage.list` counts them for each Voyage | None |
| Finished steps in every Voyage | `voyage.list` leaves them out of `waiting` | A wider answer from the Engine. The databases and sidebar designs need it too |
| Questions and permission requests in conversations | Held by the app's session host, not in Engine records | The Engine has to record them, or the count is lost when the app stops. Contract question |
| Who is stuck on what | Not recorded | A new fact on a question, set by whoever asks. Contract and storage |
| An answer that lets somebody go on | The app says work won't start or stop when Nick answers | The Engine has to tell whoever is stuck. Contract |
| Whether Nick saw it | Nothing | The app reports what was on screen while the Mac was in use. Electron can report idle time and the lock |
| News | `voyage.recorded` and the other events, with cursors and replay. `authority.done { since? }` lists "tell me after" uses | None for steps. Pull request merges come with the pull requests work |
| When Nick last looked, and what a notification already said | Not recorded | Storage, so a restart doesn't announce things twice |
| Settings | `settings.changed` exists. These settings don't | New settings |
| Unread conversations | `threads.list { unread? }` and `threads.mark_read` exist for crew messaging | Check they fit the owner's own conversations |
| Mac notification and Dock count | None in `desktop/` | Electron offers both. The packaged app needs macOS permission, asked for when Nick first starts work that can get stuck |
| Closing the window | Closing the last one quits | A change in `desktop/main.cjs`. It must say what keeps running |
| Locked Mac | Nothing | macOS decides what a notification already sent shows on the lock screen. Test it on a real Mac before promising the words stay private |

Order to build:

1. The Engine's one list: finished steps, conversation questions, who is stuck. This needs a contract change and Nick's approval.
2. The corner mark, the list, and Home reading that list.
3. Staying in the Dock, the Dock count, and Mac notifications with their settings.
4. News and "While you were away".

## Checked

- `prototype/check.cjs` runs 44 rules in Chromium in both themes, and the same 44 in Firefox. It also checks that the list fits at four window widths.
- With `PRESS=` it presses every button on every screen of a story, each from a fresh start.
- An independent UX review found nine Major and five Minor problems. Its record says what was done about each.
- Pictures in both themes come from `prototype/renders.cjs`.
- Not checked: a screen reader, a real Mac notification, the real lock screen, the packaged app.

## What was already settled

| Finding | Kind | Where |
|---|---|---|
| The notification center opens only when the owner opens it. Entries, banners and system alerts lead straight to the work, never through the center | Owner direction | [Reach the decision directly](../workspace-refinements.md#reach-the-decision-directly) |
| Opening one grants nothing and sends no answer. Seeing, dismissing or putting off a request leaves it waiting | Owner direction | The same |
| Related requests stay together, and separate decisions stay separate | Owner direction | The same |
| An alert puts the consequence first, its source quieter, then one next action. Decisions come before routine news | Owner direction | [Composition](../workspace-refinements.md#composition) |
| "Needs you" can be moved and not removed | First mate's working rule, not ruled on | [Product decisions](../../DECISIONS.md) |
| No generated sounds. The owner imports their own | Owner decision, on crew art | [Crew art](../../DECISIONS.md#crew-art) |
| "Tell me after": some uses of authority run, then are reported | Accepted contract | [A-011](../../amendments/A-011-delegated-authority.md#modes) |
| Attention is worked out from the records. There is no stored item for each notification | Architecture candidate | [Attention and awareness](../../architecture/packages/03.2-coordination.md#attention-and-awareness-g03g17) |
| Return after hours: grouped, safe to show, rechecked before acting | Target test, not run | [C03](../../voyage-lessons.md#coordination-scenarios) |
| The mark's shape, how it clears, the exact global count, reminder timing | Open, pictures only | [Presentation candidates](../workspace-refinements.md#presentation-candidates) |

The PR05 and Study 06 pictures aren't in the repository, and a search of this Mac by file name didn't find them. Only the written directions remain. The `desktop/inbox-presence` and `desktop/inbox-safeguards` branches are about crew mail, not notifications.

Three early shapes were drawn before Nick chose. Shape A became this prototype.

## What the app does today

Read in the source at `8070b81c`, not seen running.

- Home lists what needs the owner, with a count. For Voyages other than the open one it counts decisions and misses finished work.
- The sidebar marks a Mission or Voyage that has decisions waiting.
- A question or permission request in a conversation says "Needs your answer" there. Home's count doesn't include it.
- Conversations have no unread mark.
- There is no macOS notification, Dock badge or sound. Closing the last window quits Marlotte.
