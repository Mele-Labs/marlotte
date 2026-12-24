# Claude Code behind the boundary: what moves where

Proposed, 24 December 2026. For slices 3 and 4 of [Any agent](README.md), read in `desktop/own-session.cjs` as it is on this branch. Five branches change that file first, so the names below matter and any line numbers wouldn't.

Each step is one commit that changes no behaviour. `desktop/tests/own-session.cjs` passes unedited after each, against the stand-in and with `OWN_REAL=1`. If a step needs a test changed, it isn't a move, and it stops there.

**Already there, in new files:** `desktop/agents/claude/` is written and passes the list in `desktop/tests/agents.cjs`, the same one Codex passes. `desktop/agents/shape.cjs` is what both are held to. The app doesn't use it. Until it does, the same code is in two places, so a change to how Claude Code is started or read goes in both. The last commit of each slice removes the host's copy.

## Slice 3: how it is started

| Step | Leaves `own-session.cjs` | Used in its place |
|---|---|---|
| 1 | `PAID`, `HANDED`, `PROXIES`, `WAY`, `way`, `onPath` | `find`, and `ignored` from `launch` |
| 2 | In `begin`: `noConsole`, `plan`, the settings file and its removal, `args` | `launch(...)`, which gives `{ args, env, ignored, forget }` |
| 3 | `terminalEnv`'s two Claude patterns (`CLAUDECODE`, `CLAUDE_CODE_…`) | A list of names each agent has the host drop. Not written yet |

**The header moves too.** The comment at the top of `desktop/own-session.cjs` describes Claude Code sessions only, and points only at "First mate can do everything a Claude Code session can". Someone who reads just that file would build for Claude alone. In this slice it has to name the boundary every agent goes through (`desktop/agents/shape.cjs`) and point at "Marlotte is multi provider and multi harness" in `docs/DECISIONS.md`. In every slice, check the header comments of each file touched for the same thing.

**One order to settle.** Today the settings are written before the role is taken, so a disk that is full stops the start with no role held. The arguments are made after, as the tools need the claim. `launch` does both at once, so it runs after the role is taken, and a failure there has to end the role again. That is the one place slice 3 could change behaviour. The test for it is written first.

What stays in the host: the copy's name (`r.tree`), the gated `/bin/sh` start, the fourth pipe, `seat`.

## Slice 4: how it is spoken to

`claude/session.cjs`, `asks.cjs` and `actions.cjs` are there. Each step has the host hear one more kind of event and drops its own reading of that line.

| Step | Leaves `own-session.cjs` | The host hears |
|---|---|---|
| 1 | `control`, `r.calls`, the checks after `initialize` in `begin` | What `open()` gives |
| 2 | `always`, the shapes in `asks` and `answer` | `asks`, `withdrawn` |
| 3 | `stream_event`, `replied` | `writing`, `said`, `doing` |
| 4 | `returned`, `outcome`, `printed` | `began`, `did`, `note` |
| 5 | `system` | `session`, `changed`, `compacted`, `billed-apart` |
| 6 | `finished` as far as it reads the line, `brief` | `turn` |
| 7 | The `write` in `hand`, `stop`'s interrupt, `choose`'s two requests | |

An action keeps Claude Code's own name and input as `own`, which the screen draws from until slice 7.

What stays in the host, unchanged: `taken`, `seen`, `over`, `restate`, `begins`, `settle`, `ended`, `gather`, `hand` and `pack` up to the write, `unfinished`, and everything about the Engine.

## Where the two differ, and which side takes it

| | Claude Code | Codex | Decided by |
|---|---|---|---|
| Is a message sent the moment it is written? | Yes | No: `send` answers later, and may refuse because the plan is used up | The host waits for `send` in both. For Claude Code it answers at once |
| A message not read when the program ends | It never got it: `unread` | Nobody can tell: `unsure` | The host does what it does now for each |
| Said during a turn | Read after its next step, or as a turn of its own | Joins the turn | The host goes by `began` and `turn`, and counts no turns |
| Refused, with nothing given | Only at sign-in | Also for the plan's limit | The host keeps the message where it is, as it does now when a start fails |
| Marlotte's tools | An MCP message the host answers in `serves`, which writes the change down first | The adapter asks `tools.answer(message)` | `serves` keeps its record of changes and becomes the `answer` handed to both |
| A copy to work in | Makes it itself | Marlotte makes it with Git | `about.copies`, in slice 5 |
| A slash command | Its own | Has none here | `can.commands` is empty, and the text goes as text |
| The session's id | Comes with the first turn (`init`) | Comes from `open()` | The host takes it from either |
| A choice of mode or model | At once, in the turn | From the next turn (`next`) | The host says so when `next` is there |

## Risks

- `begin` waits for the role between starting the program and its first line. `connect` may write nothing before `open()` is called. The Codex side keeps to that.
- `read` runs in the order the lines come, and `taken` and `begins` depend on it. Events are given in the same call, never later.
- The one line that refuses a request that couldn't be read must stay, or Claude Code waits for ever. It is in both agents' reading of a line.
