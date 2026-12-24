# Any agent: Claude Code, Codex, and a third

Proposed, 24 December 2026. The owner's direction the same day: "Marlotte is multi provider/harness. Absolutely unacceptable." Today every session Marlotte starts is Claude Code. That was never decided. This is how Codex becomes a full second, and how a third joins without touching the rest.

Nothing here is built into the app yet.

## How each claim is known

| Mark | Means |
|---|---|
| **run** | Seen here on 24 December with the installed Codex 0.174.0. Its network was denied apart from this Mac, its home was empty, nobody was signed in, and a stand-in model answered. No provider was called |
| **schema** | Read in what `codex app-server generate-json-schema --experimental` wrote |
| **docs** | Read on learn.chatgpt.com, in the app-server and sign-in pages |
| **code** | Read in Marlotte's code, which does it with Claude Code today |
| **unknown** | Only a live try can say |

Codex is driven through `codex app-server`: JSON lines over its own input and output, so nothing listens. Its help calls the command experimental. `codex exec` can't be used: it can't ask the person anything. The older Rust reader (`crates/marlotte-engined/examples/execution_host/codex_text.rs`) speaks part of the same protocol, for one text answer with no tools. It names Codex 0.177.4, which is not the version installed.

## 1. What each can do

| What the person has | Claude Code today (code) | Codex | Known by |
|---|---|---|---|
| Start | `claude -p` with JSON lines both ways | `initialize`, then `thread/start` | run |
| Resume after a restart | `--resume` and the session's id | `thread/resume` and the thread's id. It keeps the role's instructions and Marlotte's tools. A thread that is gone says "no rollout found" | run |
| Two programs on one session | Nothing stops it | Refused: "already has an active writer" | run |
| Reply as it is written | Text deltas | `item/agentMessage/delta`, then the whole message | run |
| Stop | `interrupt`; the session stays | `turn/interrupt`; the thread stays. The words written so far are not in its record, so Marlotte keeps them, as it does now | run |
| Add a message during a turn | Written at once, read at its next step | `turn/steer`, with the turn it is meant for. Refused if that turn has ended | run |
| A message that waits | Marked waiting until Claude Code says it began on it | The same. Codex answers "accepted" before the model has it, and **a stop in between loses it with no word**. Only the message coming back under Marlotte's own id says it was read | run |
| Send again after a lost answer | A repeated id is passed over | **A repeated id runs twice.** Marlotte looks for the id in the record first | run |
| Model | `set_model`, from the list it gives | `model/list`; a change goes with the next turn | run, schema |
| Thinking level | Not offered in Marlotte | Each model lists its own levels and default | run |
| What it may do without asking | Four modes | Three settings together: what it may touch, when it asks, and who answers. Marlotte names five useful combinations ([below](#what-it-may-do)) | run, schema |
| Ask before a command | A card, once or always or no | The same. "No" lets it carry on; `cancel` would end the turn | run |
| Ask before an edit | The same card, with the change | The request has no change in it; the item just before it does. Marlotte joins them by id | run |
| "Always allow" | A rule in the project's local settings | A command: a rule in the person's own Codex rules, **for every project**. An edit: that file, until the session ends. The button says which | run |
| Ask the person a question | Any time | In plan mode. In other modes only with a feature Codex marks "under development", which works when switched on | run |
| Choose several answers | Yes | No. One choice, or their own words | schema |
| Plan mode | A mode, then a card to approve the plan | A mode, and the plan comes as an item of its own. There is no approval in the protocol: approving is Marlotte changing the mode and saying so | run |
| Pictures | In the message | In the message | schema. A model that sees one: unknown |
| Files named with @ | Marlotte lists them; the path goes as text | The same | code |
| Marlotte's own tools | Over the pipe that is already open | Over the pipe that is already open, as "dynamic tools". The same server answers. Marked experimental | run |
| The person's own servers, skills and instructions | Their settings | Theirs, from Codex's own settings and `AGENTS.md` | docs. With real ones: unknown |
| Role instructions | Added to the system prompt | `developerInstructions` | run |
| Slash commands | Claude Code's own list | None over this protocol. Making room is an operation, and skills are listed | schema |
| Helpers it starts | Nested under their line | Items name the helper's own thread | schema |
| A copy of the project to work in | `--worktree` makes one | Doesn't make one over this protocol. Marlotte makes it with Git | schema |
| Sign-in on the subscription | `claude auth login`; the account names a plan | `codex login`; `account/read` says `chatgpt` and the plan, or `apiKey` | run (signed out), schema (the rest) |
| Nothing billed apart | Key variables left out, the account checked before a word is sent | The same. A key in the environment didn't become the account. **Never set `forced_login_method`:** when it doesn't match, Codex signs the person out | run, docs |
| Usage limits | Said only when a turn fails | Read at any time, and pushed as they change: how much is used, when it resets | schema. Live numbers: unknown |
| Bought credits | Extra usage is set on the account | The account can hold credits that are spent once the plan's limit is reached. Marlotte can see that there are some. Whether it can prevent it: unknown | schema |
| Its own record | A file for each session, found by id | Asked for with `thread/turns/list`: messages with Marlotte's ids, actions and how each turn ended. Its files are never opened | run |
| After it is killed in a turn | The record can lack the end | The turn reads "interrupted", with the message and no reply | run |
| Marlotte's own key kept out of reach | Its file tools are refused that folder. Commands are not | macOS refuses every command that folder, except with full access | run |

### What it may do

| In the app | Claude Code | Codex: may touch, asks, who answers |
|---|---|---|
| Ask first | `default` | Reads; asks before anything else; the person |
| Edit freely | `acceptEdits` | Its folder; asks beyond it; the person |
| Plan | `plan` | Reads, in plan mode; the person |
| Auto | `auto` | Its folder; asks beyond it; Codex's own reviewer |
| The person's own settings | Their default | Their Codex default, named as that |

Full access isn't offered for Codex. It is the one setting with which the Engine's key can't be kept from it.

A crew member works in a copy that is a Git worktree. Codex lets it change files there but not commit, because the commit is written in the project's own `.git`. Naming that one folder in the permission lets it commit and still keeps the key out of reach (run).

## 2. The boundary

One folder for each: `desktop/agents/claude/`, `desktop/agents/codex/`. Everything named by a provider lives there: program, arguments, protocol, tool names, folders, sign-in command and the sentences about them. The host is the rest of `own-session.cjs`: the Engine's record, the role, the message box, what became of each message, cards and stopping. It never learns whose program it is.

The host starts the program, as it does now, behind the pipe that holds it until the role is given. So no agent can forget that rule.

**An agent is**

| | |
|---|---|
| `about` | Its name, its maker as the Engine records it, the plan it runs on, how to install and sign in |
| `find(env, home)` | Where the program is, or nothing |
| `launch(options)` | The arguments and environment, what was left out because it bills apart, and what to clean up |
| `connect(options)` | One conversation over the program's input and output |

**Operations on a conversation**

| | |
|---|---|
| `open()` | Starts or resumes. Gives the session, its folder and what it `can` do, or why not: `signed-out`, `billed-apart`, `gone`, `too-old`, `didnt-start` |
| `send({id, text, pictures})` | Starts a turn or joins the one under way. The id is Marlotte's |
| `stop()` | Ends the turn and keeps the session |
| `answer(ask, reply)` | Allow, always, no with a reason, or answers |
| `choose(what, value)` | `mode`, `model` or `thinking` |
| `record()` | What it did, in the same rows, whichever agent it is |
| `limits()` | How much of the plan is used |
| `line(text)`, `ended()` | The host hands over what the program said, and that it is gone |

**Events:** `began` (it has read message *id*), `writing`, `said`, `doing`, `did`, `asks`, `withdrawn`, `changed` (mode, model), `limits`, `compacted`, `signed-out`, `turn` (answered, stopped, failed, refused).

**What an action is,** in place of a tool's name: `read`, `edit`, `run`, `search`, `web`, `helper`, `skill`, `todo`, `plan`, `question`, `ours` (one of Marlotte's), `server` (one of theirs) or `other`. The screen draws from that.

**Capabilities,** as data in `can`: modes with their names and meaning, models with their thinking levels, commands, `questions` (`always`, `in-plan` or none, and whether several can be chosen), `plan`, `pictures`, `join`, `always` (for how long, in words), `limits`. What is missing has no control. Nothing on screen asks which provider it is.

**Choosing.** Each role has its own agent, so First mate can be on one and Engineer on the other in one Voyage. The model menu lists the models under each agent that is installed; picking one under the other moves the conversation there. The new one is told what was said so far, exactly as a new session is told today, and the line in the conversation names both. Going back returns to that agent's own session, and tells it what was said since.

**A third** is one more folder and a line in the list. The shared tests run against every folder's stand-in.

## 3. The order

Sizes are lines moved or written, with tests apart.

| | Slice | Size | Touches shared files |
|---|---|---|---|
| 1 | Codex behind the boundary, with a stand-in and tests | 900 new, 700 tests | No. Now |
| 2 | The check: providers' names outside their folders, capped at today's count | 80 | `limits.json` |
| 3 | Claude Code: finding, arguments, environment and settings move out | 180 moved | `own-session.cjs` |
| 4 | Claude Code: reading and writing its lines moves out, and the host hears events | 350 moved | `own-session.cjs` |
| 5 | The host asks a role which agent it has. Pick, move, go back. The Engine is told the right maker. Marlotte makes the copy for an agent that doesn't | 250 | `own-session.cjs`, `own-role.cjs`, `goal.cjs` |
| 6 | The menu by agent, whose it is beside the name, and no sentence that assumes one | 200 | `own-session.ts` (both) |
| | **Nick can talk to First mate on Codex and start an Engineer on Codex, in the packaged app** | | |
| 7 | Actions by kind on screen, for Claude Code too | 150 | `own-session.ts`, `handover.cjs` |
| 8 | Claude Code's record in the same rows | 250 moved | `own-session.cjs`, `own-messages.cjs`, `own-transcript.cjs` |
| 9 | The hosted crew (`crew-host.cjs`) takes its maker from the role | 60 | `crew-host.cjs` |
| 10 | Limits and thinking level on screen | 120 | `own-session.ts` |

**The smallest part** is 1 and 3 to 6. An Engineer comes with it, because the handover of steps starts every crew member through the same host. Until 7, a Codex action is handed to the screen under the shape it draws now. Until 8, reopening the app shows a Codex conversation's words from the Engine and its actions from Codex's record.

Steps 3 and 4 change no behaviour. Each is checked by the tests that exist, unedited, and by the installed Claude Code run offline as those tests already can.

A UX review comes before 6, 7 and 10 land.

## 4. Stored records

**The Engine: nothing changes.** Each session is recorded with its `provider` and `harness` already. Those can't be changed on a session that holds a role, so moving to another agent gives the role again, to the same person's press.

**This Mac: one addition, which needs the owner's yes.** `<role>.own.json` keeps the session to go back to. It needs two optional keys: `agent`, the one chosen, and `agents`, the other one's session, folder, mode and model. With neither, it is Claude Code, so nothing is migrated. An older build ignores them, finds its own Claude Code session where it was, and drops them when it saves. No words are lost, as those are the Engine's; the Codex session is then started anew and told what was said.

Without that yes, the choice lasts until the app closes.

## 5. Not proven

- Anything with a signed-in account: a real reply, limits, credits, an expired sign-in as Codex words it.
- Whether a project's own Codex settings can send the sign-in elsewhere once the project is trusted. Marlotte names the maker itself, and refuses if Codex answers with another.
- Commands under Codex's sandbox inside a live turn. The sandbox was tried by itself.
- The dynamic tools and the questions outside plan mode are marked experimental and may change with an update. Marlotte checks at the start, and says so if they aren't there.
- A resumed Codex thread keeps the tools it was started with. After an update that adds one, that conversation doesn't have it until a new session.
