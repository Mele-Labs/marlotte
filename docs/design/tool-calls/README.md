# Tool calls in a conversation

A proposal with a working prototype. Nothing here is built in the app. The owner asked for a better look, feel and animation for tool calls, learning from the [graphs work](../graphs/README.md) on `claude/graphs-diagrams-704982`.

Open [index.html](index.html). It uses the app's own theme, lantern, icons and faces, with invented work, and reads nothing from the network. The long turn has 130 actions over nine minutes, and the Engineer and the Lookout do 24 more inside it.

## The idea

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

Read in `desktop/own-session.cjs`: a command's output comes only when it ends, so while it runs the card shows the command and its time. If First mate says nothing between actions, there is no heading to use. The card then says Working, and its groups go by kind. That is under Go to, "No words between actions".

First mate's short remarks between actions are messages in the conversation today. Here they become the headings. A long one should stay a message, and begin a new card after it.

## Decided

What First mate said it was doing names the groups ([product decisions](../../DECISIONS.md#owner-rulings-23-dec-2026)). Its short remarks stop being messages of their own, and are behind a press once the turn is done. The prototype keeps the other way, by kind, under Groups for comparison. A turn with no words between its actions still goes by kind.

## Still the owner's choice

Whether the trail stays when a turn is done. Recommended: yes. It is one thin line, and the quickest way back to an action.

## Checks

`node build.mjs`, then `node check.cjs` presses every control. The review is [here](../reviews/2026-12-24-tool-calls-proposal.md).

Not checked: the app's own window, a screen reader, a trackpad, and real calls from a live session.
