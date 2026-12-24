# Claude Code behind the boundary: what moves where

Proposed, 24 December 2026. For slices 3 and 4 of [Any agent](README.md), read in `desktop/own-session.cjs` as it is on this branch. Five branches change that file first, so the names below matter and any line numbers wouldn't.

Each step is one commit that changes no behaviour. `desktop/tests/own-session.cjs` passes unedited after each, against the stand-in and with `OWN_REAL=1`. If a step needs a test changed, it isn't a move, and it stops there.

## Slice 3: how it is started

New: `desktop/agents/claude/launch.cjs`, and `index.cjs` with `about`.

| Step | From `own-session.cjs` | To |
|---|---|---|
| 1 | `PAID`, `HANDED`, `PROXIES`, `WAY`, `way`, `onPath` | `launch.cjs`, with `onPath` as `find` |
| 2 | In `begin`: `noConsole`, `plan`, `ignored`, the settings file and its removal, `args` | `launch({ env, home, dir, keep, instructions, session, copy, mode, model, tools })`, which gives `{ args, env, ignored, forget }` |
| 3 | `terminalEnv`'s two Claude patterns (`CLAUDECODE`, `CLAUDE_CODE_…`) | `launch.cjs` as `leaves`, a pattern of names the host drops. The rest of `terminalEnv` is anyone's and stays |

Order that must hold: the settings are written before the role is taken, and forgotten if it is refused. So `launch` runs before `o.roles.take`, and the tools' `--mcp-config`, which needs the claim, is added by a second call, `launch.withTools(args, tools)`, or by passing a function. Decide on seeing the file.

What stays in the host: the copy's name (`r.tree`), the gated `/bin/sh` start, the fourth pipe, `seat`.

## Slice 4: how it is spoken to

New: `desktop/agents/claude/session.cjs`, `wire.cjs`, `asks.cjs`.

| Step | From | To | The host hears |
|---|---|---|---|
| 1 | `control`, `r.calls`, the `control_response` part of `read` | `wire.cjs` | |
| 2 | The checks after `initialize` in `begin` (account, modes, models, commands) | `open()` | `{ session, folder, can }` or `signed-out`, `billed-apart` |
| 3 | `always`, the shape of `asks` and of `answer`'s response | `asks.cjs` | `asks`, `withdrawn` |
| 4 | `stream_event` and `replied` | `session.cjs` | `writing`, `said`, `doing` |
| 5 | `returned`, `outcome`, `printed` | `session.cjs` | `did`, `note`. `began` for a replay |
| 6 | `system` | `session.cjs` | `changed`, `compacted`, `billed-apart` |
| 7 | `finished`, the reading of `authentication_failed`, `brief` | `session.cjs` | `turn` |
| 8 | The `write` in `hand`, `stop`'s interrupt, `choose`'s two requests | `send`, `stop`, `choose` | |

What stays in the host, unchanged: `taken`, `seen`, `over`, `restate`, `begins`, `settle`, `ended`, `gather`, `hand` and `pack` up to the write, `unfinished`, and everything about the Engine.

## Where the two differ, and which side takes it

| | Claude Code | Codex | Decided by |
|---|---|---|---|
| Is a message sent the moment it is written? | Yes | No: `send` answers later, and may refuse because the plan is used up | The host waits for `send` in both. For Claude Code it answers at once |
| Refused, with nothing given | Only at sign-in | Also for the plan's limit | The host keeps the message where it is, as it does now when a start fails |
| Marlotte's tools | An MCP message the host answers in `serves`, which writes the change down first | The adapter asks `tools.answer(message)` | `serves` keeps its record of changes and becomes the `answer` handed to both |
| A copy to work in | Makes it itself | Marlotte makes it with Git | `about.copies`, in slice 5 |
| A slash command | Its own | Has none here | `can.commands` is empty, and the text goes as text |
| The session's id | Comes with the first turn (`init`) | Comes from `open()` | The host takes it from either |
| A choice of mode or model | At once, in the turn | From the next turn (`next`) | The host says so when `next` is there |

## Risks

- `begin` waits for the role between starting the program and its first line. `connect` may write nothing before `open()` is called. The Codex side keeps to that.
- `read` runs in the order the lines come, and `taken` and `begins` depend on it. Events are given in the same call, never later.
- The one line that refuses a request that couldn't be read must stay, or Claude Code waits for ever. It moves to `wire.cjs`.
