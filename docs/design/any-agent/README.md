# Any agent: Claude Code, Codex, and a third

Proposed, 24 December 2026. The owner's direction the same day: "Marlotte is multi provider/harness. Absolutely unacceptable." Today every session Marlotte starts is Claude Code. That was never decided. This is how Codex becomes a full second, and how a third joins without touching the rest.

The Codex side is built and tested in `desktop/agents/codex/` (slice 1), and so is the check on names (slice 2). Claude Code's side is written in `desktop/agents/claude/`, ready for slices 3 and 4. The app doesn't use either yet: every session it starts is still Claude Code.

## How each claim is known

| Mark | Means |
|---|---|
| **run** | Seen here on 24 December with the installed Codex 0.174.0. Its network was denied apart from this Mac, its home was empty, nobody was signed in, and a stand-in model answered. No provider was called |
| **schema** | Read in what `codex app-server generate-json-schema --experimental` wrote |
| **docs** | Read on learn.chatgpt.com, in the app-server and sign-in pages |
| **code** | Read in Marlotte's code, which does it with Claude Code today |
| **stand-in** | Marlotte's side does it against a stand-in that is held to Codex's own schema (`desktop/tests/agent-codex.cjs`). It shows what Marlotte does, and nothing about Codex |
| **account** | Seen with a real signed-in account. **No row has this yet** |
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
| What it may do without asking | Four modes | Three settings together: what it may touch, when it asks, and who answers. Marlotte names four combinations ([below](#what-it-may-do)) | run, schema |
| Ask before a command | A card, once or always or no | The same. "No" lets it carry on; `cancel` would end the turn | run |
| Ask before an edit | The same card, with the change | The request has no change in it; the item just before it does. Marlotte joins them by id | run |
| "Always allow" | A rule in the project's local settings | Until the session ends is offered first, for that exact command or that file. After it, for a command, a rule in the person's own Codex rules, **for every project**. Each button says which | run |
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
| Usage limits | Said only when a turn fails | Read before each turn, and pushed as they change: how much is used, when it resets. [What Marlotte does with it](#credits) | schema, stand-in. Live numbers: unknown |
| Bought credits | Extra usage is set on the account | Codex spends them by itself once the plan's limit is reached. [Marlotte can limit that, not rule it out](#credits) | docs, schema |
| Its own record | A file for each session, found by id | Asked for with `thread/turns/list`: messages with Marlotte's ids, actions and how each turn ended. Its files are never opened | run |
| After it is killed in a turn | The record can lack the end | The turn reads "interrupted", with the message and no reply | run |
| Marlotte's own key kept out of reach | Its file tools are refused that folder. Commands are not | macOS refuses every command that folder, except with full access | run |

### What it may do

| In the app | Claude Code | Codex: may touch, asks, who answers |
|---|---|---|
| Ask first | `default` | Its folder; asks before all but plain reading; the person |
| Edit freely | `acceptEdits` | Its folder; asks beyond it; the person |
| Plan | `plan` | Reads, in plan mode; the person |
| Auto | `auto` | Its folder; asks beyond it; Codex's own reviewer |

Codex's four are set by Marlotte, and go with every turn. The person's own Codex default isn't one of them, as it can be full access.

**Least asking, compared.**

| | Claude Code in Marlotte today (code) | Codex |
|---|---|---|
| Modes offered | Ask, accept edits, plan, auto. "Bypass permissions" isn't in the menu, but it is what runs when the person's own settings say so | Ask first, edit freely, plan, auto |
| Can a command read the Engine's key? | **Yes, in every mode, once the command is allowed, and with no question under auto or bypass.** Only Claude Code's file tools are refused that folder | macOS refuses it, in every mode offered |

So Claude Code has the exposure that keeps full access out for Codex, and has it today.

The least-asking choice on Codex that keeps the key out is a fifth mode, **Work anywhere**: change files anywhere on the Mac and use the network, never ask, with only the folders Marlotte names refused. It is built and **not offered**: it is missing from what the app is told can be chosen, and choosing it is refused, until a security review has judged it.

`desktop/tests/agent-codex-reach.cjs` tries each permission with the installed Codex's own sandbox and a made-up key (run). Reading it directly, through launchd and through an app are each first shown to work with no sandbox.

| Try | With no sandbox | In all three permissions |
|---|---|---|
| Read the key by its path, or by one with `..` | Reads it by its path | Refused |
| A second name for it, or moving its folder or the one above | Not tried | Refused |
| Have launchd read it (`launchctl submit`) | Reads it | Refused |
| Have an app read it (`open`) | Reads it | Refused |

What Work anywhere still allows, for the review to judge:

- **Leaving something to run later.** It can write a login item in `~/Library/LaunchAgents`, a shell's start-up file, or a program the person runs. Those run outside the sandbox, and can read the key then. This follows from "change files anywhere", and only a list of refused places would narrow it.
- **Codex's own settings.** It can change `~/.codex`, and so what the next session may do.
- **Asking a program that is already running,** such as a terminal it scripts or a server on this Mac. Not tried, as it could put a permission question on the person's screen.
- **The rest of the Engine's folder.** What is refused is what the host names. For this mode that has to be the whole of the Engine's folder: with write access to its store, a program needs no key. Slice 5 names it so for every mode.

Against full access it also lacks programs that put a sandbox around themselves, as some build tools and browsers do. They don't start inside another one.

A crew member works in a copy that is a Git worktree. Codex lets it change files there but not commit, because the commit is written in the project's own `.git`. Naming that one folder in the permission lets it commit and still keeps the key out of reach (run). Git's hooks and settings in it stay read-only, as a hook would run later outside the sandbox (run).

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
| `open()` | Starts or resumes. Gives the session, its folder and what it `can` do, or why not: `signed-out`, `billed-apart`, `sent-elsewhere`, `still-running`, `gone`, `too-old`, `didnt-start` |
| `send({id, text, pictures})` | Starts a turn or joins the one under way. The id is Marlotte's. `ok`, `unsure`, or `refused` when nothing was given |
| `stop()` | Ends the turn and keeps the session |
| `answer(ask, reply)` | Allow, always, no with a reason, or answers |
| `choose(what, value)` | `mode`, `model` or `thinking` |
| `record()` | What it did, in the same rows, whichever agent it is |
| `fates(ids)` | What became of messages it was given, from its record: how the turn ended, `never` or `unsure` |
| `limits()` | How much of the plan is used |
| `line(text)`, `ended()` | The host hands over what the program said, and that it is gone |

**Events:** `began` (it has read message *id*), `writing`, `said`, `doing`, `did`, `asks`, `withdrawn`, `changed` (model), `limits`, `compacted`, `trying`, `note`, `unread` and `unsure` (of a message), `turn` (answered, stopped, failed, signed-out, billed-apart, plan-used-up). The full shapes are at the top of `codex/session.cjs`.

**What an action is,** in place of a tool's name: `read`, `edit`, `run`, `search`, `web`, `helper`, `skill`, `todo`, `plan`, `question`, `ours` (one of Marlotte's), `server` (one of theirs) or `other`. The screen draws from that.

**Capabilities,** as data in `can`: modes with their names and meaning, models with their thinking levels, commands, `questions` (`always`, `in-plan` or none, and whether several can be chosen), `plan`, `pictures`, `join`, `always` (for how long, in words), `limits`. What is missing has no control. Nothing on screen asks which provider it is.

**Choosing.** Each role has its own agent, so First mate can be on one and Engineer on the other in one Voyage. The model menu lists the models under each agent that is installed; picking one under the other moves the conversation there. The new one is told what was said so far, exactly as a new session is told today, and the line in the conversation names both. Going back returns to that agent's own session, and tells it what was said since.

**A third** is one more folder and a line in the list. `desktop/agents/shape.cjs` says exactly what each gives and tells, and `desktop/tests/agents.cjs` runs one list against every folder's stand-in. Both agents pass it (stand-in).

`CODEX_REAL=1` runs eight of the tests in `desktop/tests/agent-codex.cjs` with the installed Codex 0.174.0 in place of the stand-in, offline and with no account: starting, writing a reply, joining a turn, stopping, going back, allowing and refusing a command, showing an edit, and Marlotte's tools. They pass. The account and the limits are made up there, and its limits on commands are off.

## Credits

The rule is the subscription and nothing else. What Marlotte does (stand-in):

- Reads the plan's limits before each turn. Used up, or not readable on an account that has credits or might: the turn doesn't start, the message is kept, and the reason and the reset time are given.
- During a turn Codex says how much is used after each request to the model. At 100% with credits on the account, or not known, the turn is stopped.

**A turn already running can still cross into credits.** One turn makes many requests. The one that passes the limit has been sent before Codex reports it, and another may go out before the stop arrives. How much that is, and how quickly the report comes, is unknown.

**Nothing found prevents it short of the account.** OpenAI's [pricing page](https://learn.chatgpt.com/docs/pricing) says eligible requests can use credits automatically once the plan is used, and names no way to turn that off. People have [asked for one](https://github.com/openai/codex/issues/28382). No setting for it was found in Codex. With no credits on the account there is nothing to spend. Automatic reload would buy more, so it should be off too.

## 3. The order

Sizes are lines moved or written, with tests apart.

| | Slice | Size when planned | Touches shared files |
|---|---|---|---|
| 1 | Codex behind the boundary, with a stand-in and tests | 900 new, 700 tests | No. Built |
| 2 | The check: providers' names outside their folders, capped at today's count | 80 | `limits.json`. Built |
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

Steps 3 and 4 change no behaviour. [What moves where](claude-moves.md) lists them function by function. Each is checked by the tests that exist, unedited, and by the installed Claude Code run offline as those tests already can.

A UX review comes before 6, 7 and 10 land.

## 4. Stored records

**The Engine: nothing changes.** Each session is recorded with its `provider` and `harness` already. Those can't be changed on a session that holds a role, so moving to another agent gives the role again, on the owner's press.

**This Mac: one addition, decided by the lead on 24 December under the owner's ruling.** `<role>.own.json` keeps the session to go back to. It needs two optional keys: `agent`, the one chosen, and `agents`, the other one's session, folder, mode and model. With neither, it is Claude Code, so nothing is migrated. An older build ignores them, finds its own Claude Code session where it was, and drops them when it saves. No words are lost, as those are the Engine's; the Codex session is then started anew and told what was said.

To be tested with slice 5: an older reader keeps working with the keys there, a file without them behaves as today, and going to the other agent and back finds each one's own session.

## 5. The Engine's key

A proposal for its own piece of work, for both agents. Nothing here is built.

**What it is.** 32 random bytes in `private/owner.token`, in the Engine's folder. The Engine keeps only its hash. The app's main process reads it and shows it with each call the owner makes.

**What it gives.** Everything only the owner may do: give a role to a session and take it back, allow a crew member more than it has, delegate releases, record a decision or a rule as the owner's, and speak as the owner. The store then says the owner did it.

**Who can read it.** Any program the same person runs, as the file's protection is by person. Codex's commands can't, under the permissions above. Claude Code's can, once a command is allowed ([compared above](#what-it-may-do)). [A-011](../../amendments/A-011-delegated-authority.md#the-interim-owner-channel) asks for two layers, a rule and a sandbox. Claude Code in the app has the first only.

| Option | Stops | Doesn't stop | Costs |
|---|---|---|---|
| **A sandbox for Claude Code's commands** that refuses the folder, as for Codex | Commands reading it. It is the second layer A-011 already asks for | A program outside any session | Smallest. Claude Code has such a setting; how it behaves in Marlotte's sessions is unknown |
| **A Keychain item only the signed app may open** | Other programs reading it unseen. macOS asks the person first | A person who presses Allow. Something that gets inside the app | Needs a signed app, and an answer for development builds, which are signed differently each time |
| **The Engine hands it to the app at start,** and it is never written down | Any reading from the disk | Another program that asks first or restarts the Engine, unless the Engine can tell it is the signed app | The Engine has to check who is asking. The app and Engine start separately today, so each restart needs it again |
| **No key: the Engine checks the caller's signature** on its socket | All of the above | Something that gets inside the app | Largest. It is what A-011 plans, after a signing experiment, with an amendment |

**Suggested:** the sandbox for Claude Code first, as it needs no new trust, then the last one. The second and third also rest on the app's signature, so they are only worth it if the last is far off.

**Two limits on all of this.** Until [K6](../../SOURCES.md#open-conflicts) closes, a program of the same person can call the Engine with no key and do what an unproved caller may. And a program that can write the Engine's store can replace the hash.

## 6. Not proven

- Anything with a signed-in account: a real reply, limits, credits, an expired sign-in as Codex words it.
- Whether a project's own Codex settings can send the sign-in elsewhere once the project is trusted. Marlotte names the maker itself, and refuses if Codex answers with another.
- Commands under Codex's sandbox inside a turn, and committing from a copy there. The sandbox was tried by itself.
- Whether an account that is signed in with a plan ever reads limits without saying anything of credits. Marlotte takes that as "might have some", so it could refuse a turn it needn't.
- The dynamic tools and the questions outside plan mode are marked experimental and may change with an update. Marlotte checks at the start, and says so if they aren't there.
- A resumed Codex thread keeps the tools it was started with. After an update that adds one, that conversation doesn't have it until a new session.
