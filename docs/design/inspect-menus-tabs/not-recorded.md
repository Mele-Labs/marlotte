# What Below Deck can't show yet

Below Deck shows only what is recorded. Each line here is something it leaves out, and what would have to change before it could show it. Read in the source on 24 December 2026. Nothing here is decided or planned.

## Recorded, but it doesn't reach the panel

| Left out | What would have to change |
|---|---|
| Who last moved or archived a Page, and when | The Engine returns it with each Page (`Arrangement.by` and `at`). `desktop/pages-main.cjs` has to pass it on |
| A Page's earlier moves | The Engine keeps each one in `page_arrangement`. An operation has to list them |
| Who registered a crew role, and when | The Engine keeps it in `crew_role`. `RoleShown` has to return it |
| Whether the Engine can prove who wrote a Voyage's entry | The Engine knows it. The entry has to say so, as `caller_checked` did in `5df90f1b`, which was taken out again |
| Notes left on a block or a message | A note is kept as a report with its `part`. The panel has to read the reports and match them to what is open |
| A long Voyage's newest entries first | `voyage.entries` has to read from the newest back |

## Not recorded

| Left out | What would have to record it |
|---|---|
| Which message led to a change, and what came of a message | The Engine, with the change: the message it was made for |
| Which message First mate is answering in its own conversation | The conversation is in Claude Code's own file, and the Engine has no copy. Crew threads do record it, in `reply_to` |
| Which question a step waits for | The plan: a step can need other steps, and has no way to name a question |
| Who made a Mission, and when | The Engine, as a record of its own. A Mission is only a name its Voyages share |
| How to make a live list again | The live list itself, once there are live lists: what it asked for, and when |
