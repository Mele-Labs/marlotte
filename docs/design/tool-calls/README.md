# Tool calls in a conversation

The design for tool calls, with a working prototype. The ship is built in the app; the log is not. The owner asked for a better look, feel and animation for tool calls, learning from the [graphs work](../graphs/README.md) on `claude/graphs-diagrams-704982`.

Open [index.html](index.html). It uses the app's own theme, lantern, icons and faces, with invented work, and reads nothing from the network. The long turn has 130 actions over nine minutes, and the Engineer and the Lookout do 26 more inside it.

## Where it stands

The owner approved the ship at `9498fac2` on 24 December 2026: "Looks great!" It is built in the conversation: [turn-work.ts](../../../workspace/components/turn-work.ts) says what goes where, [ship-card.ts](../../../workspace/components/ship-card.ts) draws it, [actions.ts](../../../workspace/components/actions.ts) turns what an agent did into words, and [browser/ship-card.ts](../../../workspace/browser/ship-card.ts) moves it.

The app differs from the prototype in these ways:

- Crew have no faces or names inside a turn yet, as no session reports which crew member a helper is. Each is "Helper" with what it was asked to do.
- With only helpers at work, the card says "Waiting for 2 helpers".
- A turn with no words in its middle has one line when it is done, as a line for its one part would say the same.
- The whole of a shortened command shows when it is pointed at, or when its line is opened. The keyboard opens it.
- The time beside the message box is left out while the card has it.

There are two looks, under Drawn as: the ship, approved, and the log, the first one, which the owner found too plain. An independent review of the ship (`docs/design/reviews/2026-12-24-working-card-proposal.md` at `d1f82d00`) asked for eight changes. All eight are made here. The same reviewer looked at `3ab6ea96` and asked for four more, 9 to 12 (`3460de5e`): the whole turn's total, failures that stay on the card, failures that settle, and the work named beside each remark. It approved those at `07285550`, with three small ones, 13 to 15 (`edc462d7`), made since. The review further down is of the log. What the owner turned down on the way is in [product decisions](../../DECISIONS.md).

## The ship

A card 92 points tall while First mate works, and 144 while crew are out. At the left is the ship the conversation belongs to, on its own water and in its own light, fading into the card. Beside it are First mate's words, what it is doing now, and the count.

**Whether it is still going.** The second line always says how the action stands, and time is counted from the last thing the session reported.

| What is known | The card says |
|---|---|
| A command is running | "Running, 48 s" |
| It ended | "Finished", or "Didn't work" |
| Ten seconds and nothing has begun | "Finished. Thinking, 3 min" |
| Five minutes on one command | "Still running, 21 min. Nothing new since 08:40", in the attention color |
| Five minutes with nothing at all | "Finished. Thinking, 5 min. Nothing new since 08:42", in the attention color |
| Something of First mate's failed and hasn't been put right | "1 failed", beside the count for as long as it stands, and on that work's line |

It never says stuck. An agent sends a command's output only when it ends, so "nothing new" is all that is known.

**A long command** loses its leading `cd`, environment and shell wrapper, and what only passes its output on, and is shortened in the middle. Pointing at it or reaching it with the keyboard shows the whole, without moving the page.

**Whose ship.** The picture is `drawing()` in [life.ts](../../../workspace/components/life.ts), the scenery the app already has: a Voyage's own ship in a Voyage, and the Ship's own where there is none, in its world and in both themes. The lantern is that world's too. The app draws a Voyage's ship from its name today. Picking the hull, sails and paint is the [ship creator](../prototypes/voyage-creators/README.md), which isn't in the app; what is picked there would show here with no change to this design.

| What really happened | What moves |
|---|---|
| First mate begins an action | The water goes by one stroke and the ship rides it, once, and then both rest ten seconds however many begin |
| An action is running | The lantern, in the way that goes with that kind of work |
| Crew are sent | The row for crew opens, and each comes into it |
| Crew begin an action | Their face lifts, once, with the same rest |
| It waits on the owner | Nothing. The lantern changes, and the words say so |
| The turn ends | The card closes, leaving the count, what went wrong and the files changed |

The ship never moves along: in a Voyage, where it stands says how far the Voyage is.

**Many crew at once.** They share one row, so the card is as tall with nine as with one. Each has a face, a name, a time and what they are doing now, crew sent by crew included. First is whoever waits on the owner, then what failed, then whoever has been quiet for five minutes, each with a word and how long. Nobody changes places while the pointer or the keyboard is among them. Five fit at full width and two on a phone. The rest are counted, with any trouble among them: "7 more, 1 quiet", which opens the whole list. Pressing someone who waits goes to that action. In the app it should go to their question, which this prototype doesn't draw. Where only one would fit with words, more faces and one line of the newest work take their place.

**Against the principles.** [Principles](../principles.md) say to avoid "ocean backgrounds throughout working surfaces". This is a small picture on the card that is working, for as long as it works.

## Messages between work

First mate often says something, works, says something else, and works again. There is one ship card in a turn, and it stays at the foot for as long as the turn goes on.

**Everything First mate says stays in the thread, whole.** What a text means is never guessed at, because no fact the app has tells "This will delete your saved charts." from "I'll look at how charts load." Three facts decide only how it is set:

| The text | How it is set |
|---|---|
| Sixty characters or fewer on one line, and the next thing First mate does is an action | Heads the card while that work runs. When the next text comes, the work folds to one line under those same words, in the ink of a message |
| Longer, or on more than one line | A message, with the work after it |
| The next thing isn't an action, or nothing has come yet | A message, however short |
| Ends the turn | A message, however short |

It goes by order and not by which reply an action belongs to, because Codex doesn't say that. What comes next is known only when it comes. Until then a text is a message. If an action follows, the words move into the card's heading. That moment isn't drawn here: in the prototype both arrive together.

Sixty characters fit whole in the heading at every width. There is a cost: an agent that remarks on every action leaves a line for each. That is "A remark before every action".

- **Work under a message folds to one line** named by what is in it, "Changed 12 files, ran 2 commands, 1:09". One or two actions are shown as themselves.
- **The live card is the whole turn's.** "118 actions" stands beside the whole turn's clock, and opens every part in the order it was said, with the newest open.
- **A failure stays on the live card** until it is put right, however long ago it was: "1 failed". Pressing it goes to the action itself, newest first, and pressing again goes to the one before. The line for its own work says it too.
- **It is put right when the same command works later in the turn**, in any part. Then it is gray, "1 failed, then worked". A page or a file that wouldn't open is always gray, "1 didn't open".
- **Beside a remark is what was done under it**, in gray: "Fixed. Changed 1 file". Remarks in a row stand 28 points apart.
- **The card goes on below**, with the same ship, clock and crew. Until the next action it says "Thinking".
- **Done,** the last work folds like the rest, and the card becomes one line above the answer: "132 actions, and 26 by the crew, 9:43. Changed 24 files, and 6 by the crew. 1 not allowed". It opens every part and the files. With no crew it leaves them out. Helpers with no name are "by helpers".
- **Done, with a failure that was never put right,** "1 failed" stands in red beside that line and one press goes to the action: "19 actions, 1:27. Changed 3 files", then "1 failed". The answer below may not mention it, so the line does.
- **Opened while the turn goes on,** the list is at the newest work and stays with it. Scrolling up or pressing something in it stops that.
- On a phone a line's time is left out when it would stand alone.
- Nothing moves under someone reading higher up.

Under Go to: "Messages between work", "Messages, done", "Six words that matter", "A remark before every action", "A failure ten remarks ago" and the same when done. The log look keeps the older grouping.

## The log

One card for a stretch of work. It improves the work card on `desktop/long-work` and keeps its count, its time and its rule for what failed. A web page that wouldn't open is told in its group only.

```
 lantern  Two tests fail, so I'm fixing those.              3:36   what First mate said it is doing
          Edited src/app/settings.ts  +5 -0
          Run every chart test                               7 s   what is happening
          | npx vitest run --config packages/charts/ ...           the command, then the end of its output
 face     Engineer  Editing src/queue/wifi.ts                2:23   crew keep a line of their own
   face   Lookout   Reading docs/downloads.md                20 s
 97 actions >
 ..........|.... .|........ .-||||..|..||.|                        the trail
```

- **The trail** has one mark for each action, in order. Changes are tall, commands are middling, looking around is short. A longer action is wider. A mark is lit while its action runs and cools when it ends. What failed is red and tall, and keeps only a red tip once the same thing has worked. Nothing is drawn for what is still to come, so it can't be read as progress.
- **One press from a mark to its action.** Pointing at a mark names it in the line above. The arrow keys do the same.
- **The groups are what First mate said it was doing**, in order: "Nothing is kept after the app closes. I'm checking what the map library allows." A stretch of reading and searching is one line inside its group. A change, a command and a failure always have their own.
- **When the turn is done** the card closes to its count and trail, with what was cut off, what failed and was never put right, what the owner didn't allow, and the files changed.
- One or two actions are plain lines, with no card.

## How it moves

| What really happened | What moves |
|---|---|
| An action begins | Its line comes in at the foot and the lines above make room, in 220 ms |
| It ends | Its mark cools from lamplight to gray, in 1.8 s |
| It takes long | Its mark widens and its time counts. Nothing else |
| First mate says what is next | The heading changes and the trail leaves a gap |
| The turn ends | The lantern goes out and the count says how long. The card closes in 280 ms, and then the answer comes. If the owner is pointing at it or reading in it, it stays until it is out of sight or closed |

Only one lantern moves, at the head of the card. With motion reduced nothing moves, and every state has its words and its own icon.

The card keeps one height from its third action to its last. A group that is open gets new actions at its end, so nothing being read moves.

## Taken from the graphs

| There | Here |
|---|---|
| A big graph is named regions, and an agent's headings name them | A long turn is named groups, and First mate's own words name them |
| Detail opens where it stands | A group, an action and 3,415 lines of output open in place |
| Pointing at one part lights it and dims the rest | Pointing at a group lights its marks in the trail |
| News waits while the pointer is on what it would move | The trail holds still under the pointer, and the card doesn't close while it is read |
| The same text always gives the same picture | The same actions always give the same trail |

Not taken: boxes and arrows, dragging and zooming. A turn is a line, not a web.

## What the app can tell

Read in `desktop/own-session.cjs`: a command's output comes only when it ends, so while it runs the card shows the command and its time. If First mate says nothing between actions, there is no heading to use. The card then says Working, and its groups keep the order of the work: a new one begins with a change, after a failure, after a minute with nothing, or at 25 actions. Each is named by what is in it and when it began, "Changed 2 files, ran 12 commands, 08:58", and opening the list opens the newest. That is under Go to, "150 long commands".

First mate's short remarks between actions are messages in the conversation today. Here they become the headings. A long one should stay a message, and begin a new card after it.

## Whichever agent it is

The card is drawn from what an action is, and from no agent's name or tool. The kinds are those of the any-agent proposal (`docs/design/any-agent/README.md` on `desktop/any-agent`): `read`, `search`, `web`, `edit`, `run`, `ours`, `helper`, and one plain line for the rest (`skill`, `todo`, `plan`, `server`, `other`). A `question` is a card of its own. This prototype's data calls `ours` and `helper` `marlotte` and `crew`.

What Codex gives was read in the schema that the installed 0.174.0 writes, offline. No turn of it was run for this.

How each is known: **code**, read in `desktop/own-session.cjs`; **record**, counted in one Claude Code session's own record on this Mac, 491 replies; **schema**, as above; **unknown**, only a live turn can say.

| The card needs | Claude Code | Codex | When it isn't given |
|---|---|---|---|
| That an action began | A `tool_use` (code) | `item/started` (schema) | No card |
| When it began and ended | Not said. Marlotte notes when each arrives (code) | `startedAtMs`, `completedAtMs` (schema) | When it reached Marlotte. Claude Code’s own record has both, so a turn read again has its times. A reply from before that has none |
| What a command is for | Often a `description` (record) | Nothing. The command only (schema) | The command, without its setup, shortened in the middle |
| Reading and searching | Tools of their own (code) | A command, with a best guess in `commandActions` (schema) | A guess that is all reads or all searches is that kind. Anything mixed is a command |
| Files changed | One file, with the change (code) | Several files in one action, with the changes (schema) | "Changed a file". The total leaves files out when no action named any |
| That a command failed | `is_error` on its result (code) | `status: failed`. `exitCode` can be missing (schema) | "Finished". No failure is guessed from the output |
| That it only found nothing | It says so apart, in `returnCodeInterpretation`, and it isn't an error (record: the field is there) | Only the exit code. Whether a search with no match counts as failed is **unknown** | A command that is all searches, ended with 1 and printed nothing is "Found nothing", gray. Not drawn here |
| That it worked in the end | The same command again, not an error | The same, `status: completed` | It stays "1 failed" |
| Not allowed | Marlotte gave the answer, so it knows. The result reads as an error too, so the answer goes first (code) | `status: declined` (schema) | As failed |
| Output while it runs | No, only at the end (code) | It can send it (schema). Not used | The time alone |
| Cut off | Marlotte stopped it (code) | The same, and the turn reads `interrupted` (schema) | "Can't tell if it finished" |
| Words before an action | Text, then the `tool_use` (record: 142 of 491 replies had both) | `agentMessage`, then the action (schema) | "Working" |
| That words end the turn | The turn's `result` comes after them (code) | `phase: final_answer`, which it says is not always given, and the turn's end (schema) | A message |
| That a page wouldn't open | `is_error` (code) | A web search has no status (schema) | Shown as opened, with no claim that it worked |
| A helper and what it does | Its actions name the call that sent it (code) | A thread of its own, and `prompt` (schema) | "Helper", with what it was asked. If its actions can't be read, the total leaves out "by helpers" and never counts them as First mate's |
| Marlotte's crew | Name and face from Marlotte, on any agent | The same | |

"Says less" under The agent shows the long turn with a command's words, helpers' names and web pages missing. **Not known until a live turn:** how often Codex writes a sentence between actions. Where it seldom does, the groups are named by what is in them.

## Decided

What First mate said it was doing names the groups ([product decisions](../../DECISIONS.md#owner-rulings-23-dec-2026)). Its short remarks stop being messages of their own, and are behind a press once the turn is done. The prototype keeps the other way, by kind, under Groups for comparison. A turn with no words between its actions still goes by kind.

## Still the owner's choice

Whether the trail stays when a turn is done. Recommended: yes. It is one thin line, and the quickest way back to an action.

## Checks

`node build.mjs`, then `node check.cjs` presses every control in the log, and `node scene.cjs` the ship. The review is [here](../reviews/2026-12-24-tool-calls-proposal.md).

Not checked: the app's own window, a screen reader, a trackpad, and real calls from a live session.
