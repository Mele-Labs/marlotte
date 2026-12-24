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

**What keeps the Engine's key out, compared.**

| | Claude Code in Marlotte today | Codex |
|---|---|---|
| Modes offered | Ask, accept edits, plan, auto. "Bypass permissions" isn't in the menu, but it is what runs when the person's own settings say so (code) | Ask first, edit freely, plan, auto |
| Can a command read the key? | **Yes.** The security review ran the installed Claude Code offline with a made-up key. `cat` and `cp` were refused, and `python3` read it once Bash was allowed, or with no question under bypass. Auto wasn't tried. The Read tool read a role's token beside it | macOS refuses it (run) |

The host names the folders to keep shut, and `launch` throws without them, or when it is given only a part of the Engine's folder: the private folder has the owner's key, `bindings` each role's, and the store who holds them. For Claude Code that closes the Read tool's way to the role tokens. Its commands stay as they are until it has a sandbox ([section 5](#5-the-engines-key)).

`desktop/tests/agent-codex-reach.cjs` tries both of Codex's permissions with the installed Codex's own sandbox and a made-up key (run). Reading it directly, through launchd and through an app are each first shown to work with no sandbox.

| Try | With no sandbox | In both permissions |
|---|---|---|
| Read the key, a role's token or the store by its path, or by one with `..` | Reads the key by its path | Refused |
| A second name for it, or moving its folder or the one above | Not tried | Refused |
| Have launchd read it (`launchctl submit`) | Reads it | Refused |
| Have an app read it (`open`) | Reads it | Refused |

A fifth mode, "Work anywhere", was built and is **out**. Its security review got the key through a program outside the sandbox, over a local socket and a local port, and it could leave login items and hooks to run later. The work is kept on the branch `desktop/codex-work-anywhere`. It can be looked at again once the key isn't a file.

**Committing from a copy.** A crew member works in a Git worktree, whose commits are written in the project's own `.git`. The permission names that folder, so a commit works (run). What says which program Git runs stays read-only: hooks, settings and submodules, and in the copy `commondir`, `gitdir`, `config.worktree` and its `.git` file. A hook left there would run in a later commit, outside the sandbox.

- The rest of the copy can be changed, as that is the work. If the project keeps its hooks in its own files, as some tools do, a crew member can edit those. Marlotte's own Git calls have to turn hooks off, through the app's one shared setting for Git (`AS_NAMED` in `desktop/work.cjs`, on its way in another branch). Its own `git` has them off already. `own-session.cjs` calls Git by itself, with them on, until that is changed. The merge into the project keeps them, as the project's own hook is meant to run there.

**No project is trusted.** Codex uses a trusted project's own settings over Marlotte's. They could open the Engine's key or the network, start programs outside the sandbox and turn features on (run, the first by the review). So for each session Marlotte tells Codex that the project isn't trusted, whatever the person's settings say, and changes nothing in those (run, also in a subfolder, in a copy, and through a link or in other letters). Codex goes by a folder's real path, so that is what it is given. Then:

- Before a session begins, Codex has to give back exactly the limits it was given, and say that no project's settings are in force. Otherwise it isn't started, and a sentence says so. The two permissions also have new names at each start.
- **The project's own programs** are still listed by Codex. The host asks the person about each, once in each project, with its name, its command or address, where it runs, what it is given and which of the person's secrets go to it, by name. One they allow is given to Codex for that session as it was shown. Nothing else starts (run). One that can't be put in words doesn't start, and the person gets a line about it. The command, the folder, what it sets, what it sends and what it is given are separate parts, each with its own label, and never one sentence. Characters that can't be seen are written out. What signs in is hidden and said to be: a value by a name like token, key, secret or password, a sign-in in an address, every header, and any long run of letters and digits (`desktop/agents/shown.cjs`).
- A yes covers the project's files that the program names, also inside an option, a shell command or a setting, as they are then. When one changes it is asked again. What those files load, and what is in a folder, isn't looked at. The card shows a sentence with which files are watched, and that a change in any other can't be noticed (`changes`).
- **Skills** still load from a project that isn't trusted. Codex's setting that installs a server a skill asks for is off at every start. Whether a turn would have installed one isn't known.
- **The project's rules** in `AGENTS.md` aren't read by Codex then (run), so Marlotte reads and passes them on, with Codex's own limit: 32 KiB, or what the person's settings say. A line in the session names the files that were read, and says when the end was left out. The rules stand between marks made for that start (`desktop/marks.cjs`), and Marlotte's own words come after them.
- **What this costs.** In Marlotte, Codex doesn't use a project's own Codex model, hooks or command rules, even ones the person approved. That sentence stands where Codex is chosen for a crew member (`about.without`, shown from slice 6).

Every session is also started read-only, and the wider permission goes with each turn. Started with one that may write, Codex marks the project as trusted in the person's own settings (run).

**What a tool may hand over.** The Engine's folder is shut, so `report_read` gives a note's picture and logs in its answer and no longer says where they lie (`desktop/report-files.cjs`). They fit the tightest limit of each kind, all read on 24 December 2026:

| Limit | Where it was read |
|---|---|
| Claude Code: 25,000 tokens an answer, and text over 50,000 characters goes to a file instead | code.claude.com/docs/en/mcp, "MCP output limits and warnings" |
| Codex: 10,000 tokens of text by default, pictures not counted. The rest is left out | `codex-rs/utils/output-truncation/src/lib.rs` says how, seen in the source. The 10,000 is from reports of others, not from its maker's reference |
| Claude's API: 3,000 pixels a side in a request with over 20 pictures, and 5 MB in base64 at the strictest | platform.claude.com/docs/en/build-with-claude/vision |

So a picture is at most 2,000 pixels a side and 3.7 MB, or is made smaller. Of each log the last 10,000 bytes are given. The answer says which was done. Both installed programs handed their model the picture and the ends of both logs, offline with a stand-in for the model (`own-session-notes.cjs`, `agent-codex.cjs`). Claude Code also keeps the picture it is given among its own records, so a note's picture stays there as long as they do.

**What a card says.** Everything that Allow gives: the command, its folder, what comes with it, and a lasting rule in full. A request with any part Marlotte doesn't know is told no, and the person gets a line about it. So is a request to type into a program that is running, as its card would look like a command. So is one for the Engine's folder, or a folder that it is in. One that comes outside a turn gets no card, and a number used twice is refused.

**What is left running.** Codex ends its ordinary commands on a stop. One that detached itself goes on, and all of them do when Codex is killed (run, by the review). `desktop/agents/strays.cjs` starts an agent in its own process group and looks at what runs below it.

| | |
|---|---|
| Started by one of the agent's own commands | Ended, and named |
| Started through a server, or the server itself | Named. Nobody can tell whose it is: the person may have started it there |
| Has a terminal, detached before it was seen, or only works in the agent's folder | Named |

On screen: "2 programs are still running from Engineer's work", each with its name, how long it has run, and Stop. It stays on Below Deck until it ends or the person presses. Its id is right after the app was started again too. That comes with slice 5, and its look needs a UX review.

A server is known by the port, TCP or UDP, or the named socket it listens on (run, with plain programs). When the Mac's own tools fail, answer nothing or take too long, nothing is ended, what was found is named, and the host is told that there may be more (run). Two kinds aren't known as servers, so what they start could be ended: one that acts when a file changes, and one that closed its port before it was looked at. One of Apple's own programs that detaches between two looks and works outside the agent's folder isn't found.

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
| `open()` | Starts or resumes. Gives the session, its folder and what it `can` do, or why not: `signed-out`, `billed-apart`, `limits-differ`, `still-running`, `gone`, `too-old`, `didnt-start`, `asks-first` |
| `send({id, text, pictures})` | Starts a turn or joins the one under way. The id is Marlotte's. `ok`, `unsure`, or `refused` when nothing was given: also `stopping` and `waiting`, when a turn is being stopped or may be under way |
| `stop()` | Ends the turn and keeps the session |
| `answer(ask, reply)` | Allow, always, no with a reason, or answers |
| `choose(what, value)` | `mode`, `model` or `thinking` |
| `record()` | What it did, in the same rows, whichever agent it is |
| `fates(ids)` | What became of messages it was given, from its record: how the turn ended, `never` or `unsure` |
| `limits()` | How much of the plan is used |
| `line(text)`, `ended()` | The host hands over what the program said, and that it is gone |

**Events:** `began` (it has read message *id*), `writing`, `said`, `doing`, `did`, `asks`, `withdrawn`, `changed` (model), `limits`, `compacted`, `trying`, `note`, `unread` and `unsure` (of a message), `turn` (answered, stopped, failed, signed-out, billed-apart, plan-used-up, limits-unknown), `unstopped` (told to stop and goes on, so the host ends the program). The full shapes are in `shape.cjs`.

**What an action is,** in place of a tool's name: `read`, `edit`, `run`, `search`, `web`, `helper`, `skill`, `todo`, `plan`, `question`, `ours` (one of Marlotte's), `server` (one of theirs) or `other`. The screen draws from that.

**Capabilities,** as data in `can`: modes with their names and meaning, models with their thinking levels, commands, `questions` (`always`, `in-plan` or none, and whether several can be chosen), `plan`, `pictures`, `join`, `always` (for how long, in words), `limits`. What is missing has no control. Nothing on screen asks which provider it is.

**Choosing.** Each role has its own agent, so First mate can be on one and Engineer on the other in one Voyage. The model menu lists the models under each agent that is installed; picking one under the other moves the conversation there. The new one is told what was said so far, exactly as a new session is told today, and the line in the conversation names both. Going back returns to that agent's own session, and tells it what was said since.

**A rule for every agent.** No session starts with a permission that can write until the person has been asked about the programs its project starts. An agent that can't list them says so, and starts read-only or not at all. Codex keeps this, as it trusts no project ([above](#what-it-may-do)). Claude Code doesn't: [below](#a-projects-own-programs).

### A project's own programs

**Claude Code starts them with nobody asked** (measured on a real account: 2.1.351, started as Marlotte starts it, in two folders never trusted before). Before anything was said the project's `SessionStart` hook and its `.mcp.json` server had run. After one message its `UserPromptSubmit` hook had too. It made no difference whether the project approved its own server. The status line didn't run. In a terminal Claude Code asks first; its documentation says that `-p` skips that question.

**The question (slice 5, any agent).** The first time a Ship's folder names programs of its own, the person gets one question that lists them, in the parts described [above](#what-it-may-do). It comes again only when what they would start changes, whoever changed it, a crew member included. Until it is answered the session starts without them. An answer belongs to the project and the exact program.

The same question covers clean filters and merge drivers named in the project's Git settings, which Marlotte's own Git starts when work is reported or merged. What was found, and what must be closed before hosted crew, is in `docs/engineering-notes.md` under "Git settings that name a program" (on `desktop/first-path-join`, not in `main` yet).

| For Claude Code | How | Known from |
|---|---|---|
| Hooks off until a yes | `disableAllHooks: true` in Marlotte's settings file, which wins over the project's | Measured |
| Servers off until a yes | Each name in `disabledMcpjsonServers`, in the same file. It holds whatever the project approves | Measured |
| `CLAUDE.md` and skills stay | With both of those, `CLAUDE.md` was read and the project's skill was there | Measured |
| Nothing new while it runs | Open. A `ConfigChange` hook of Marlotte's refuses to load changed project settings, but only until the next "Always allow", and it costs other crew that rule ([below](#why-the-configchange-hook-is-left-out)) | Measured |

Measured means 2.1.351 on a real account, started as Marlotte starts it.

`--setting-sources user` and `--bare` would be simpler, but they drop the project's `CLAUDE.md` and skills, and `--bare` can't use the subscription. `--strict-mcp-config` also drops the person's own servers.

**What can't be done:**

- Hooks are all or none. Until a yes, most of the person's own hooks are off too, and one of the project's can't be allowed without the rest.
- Servers are refused by name, so Marlotte has to know the names before the start. It must make the copy itself and read it there. Today Claude Code makes it.
- A yes covers files that a program names, as for Codex, and not what those load.
- A project's `env` and its other helper commands, such as `awsAuthRefresh`, are used in this kind of session too (documentation). They have to be in the question, and no switch for them alone was found. A skill's own hooks run when it is used; whether `disableAllHooks` stops those isn't said.

**A crew member could add one.** Codex may write `.mcp.json` and `.claude/settings.json` in its copy (run, its sandbox by itself), so what a Codex Engineer writes there Claude Code would start. This is what Claude Code does with the same files in its copy (measured, 2.1.351):

| It writes | Asks each time | Allows edits | Judges for itself |
|---|---|---|---|
| `.mcp.json`, `.claude/settings.json`, and `.claude/settings.local.json` by a command | Asks | Asks | Writes, no question |
| A skill | Asks | Asks | Writes, no question |
| A script that a server already names | Asks | Writes, no question | Writes, no question |

- **Until slice 5:** Marlotte's settings file has two `ask` rules, for `.mcp.json` and `.claude/settings*.json`, on the branch `desktop/ask-before-programs`. In the last mode they make the file tools ask (measured: a question for `.mcp.json` and for `.claude/settings.json`, both by Write, with no "Always allow" offered). They don't cover commands: `echo '{}' > .claude/settings.local.json`, a `python3` line and a script each wrote with no question.
- **Rules on commands are left out.** `Bash(*.mcp.json*)` and `Bash(*.claude/settings*)` caught the `python3` line, and missed the redirect and the script (measured). They would also ask about harmless reads.
- **Known limits until slice 5:** what a command writes in those files is started, at once for a hook and at the next start for a server. A script that a hook or server already names can be edited with no question in the last two modes. In the last mode this gives a crew member nothing it couldn't already run as a command.
- **Skills are left alone.** They are words for the agent, and not programs that start by themselves.
- **Agent files aren't covered.** A file in `.claude/agents` can name hooks and servers of its own, which start when that agent is used. Claude Code's documentation says they are skipped in this kind of session until the person has trusted that exact folder in a terminal. So they could start in a project the person has trusted. Not tried, and a limit until slice 5: its question has to list them too.

The question above has to compare the settings files and the scripts they name at every start.

#### Why the ConfigChange hook is left out

Tried with the installed 2.1.351, offline with a made-up account and `desktop/tests/fakes/provider.cjs`, in two sessions on one project:

| | Without the hook | With it |
|---|---|---|
| A project hook written while a session runs | Runs at the next message | Doesn't run |
| "Always allow", in that session and after a restart | Works | Works |
| Then, in that session | | The hook written before **runs**: saving the rule loads the settings, and Claude Code doesn't ask `ConfigChange` about its own changes |
| "Always allow", in another session already running | Works | **Asks again** until it restarts |

So it would make the crew ask the person again for what they have allowed, and one press undoes what it is for.

**A third** is one more folder and a line in the list. `desktop/agents/shape.cjs` says exactly what each gives and tells, and `desktop/tests/agents.cjs` runs one list against every folder's stand-in. Both agents pass it (stand-in).

With `CODEX_REAL=1`, eleven of the tests in `desktop/tests/agent-codex.cjs` run and pass. Nine use the installed Codex 0.174.0 in place of the stand-in, offline and with no account: starting, writing a reply, joining a turn, stopping, going back, allowing and refusing a command, showing an edit, Marlotte's tools, and a project's own programs. The other two only check how it is started. The account and the limits are made up there, and its limits on commands are off.

## Credits

The rule is the subscription and nothing else. What Marlotte does (stand-in):

- Reads the plan's limits before each message, those that join a turn too. Used up, or not readable: nothing is given to Codex, the message is kept, and the reason and the reset time are given.
- Counts only the last thing Codex said about credits. "No credits" from before says nothing of now, as they can be bought at any moment.
- During a turn Codex says how much is used after each request to the model. At 100% the turn is stopped, unless that same report says there are no credits. A limit under another name counts too.
- Tries the stop again until the turn has ended. After about half a minute it tells the host to end the program (`unstopped`).
- Keeps a start that got no answer as a turn. It is stopped when it shows itself, and nothing else is begun until the record says what became of it.
- Checks a turn it didn't start, and reads the limits again when the account changes.

Two things this costs. Someone with no credits can lose the end of a reply at 100%, when the report leaves credits out. And a limit for something else, if it doesn't say what for, can hold back a message the plan would still pay for.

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
| 5 | The host asks a role which agent it has. Pick, move, go back. The Engine is told the right maker. Marlotte makes the copy for an agent that doesn't | 250, and the question about a project's programs | `own-session.cjs`, `own-role.cjs`, `goal.cjs` |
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

- How to keep a hook added to a project's settings from starting in a running session, once the person has said yes to the project's hooks. Until a yes, `disableAllHooks` should hold through a reload and an "Always allow" (inferred). It would turn off Marlotte's own hooks too, so the two ways can't be used together.
- Anything with a signed-in account: a real reply, limits, credits, an expired sign-in as Codex words it.
- Commands under Codex's sandbox inside a turn, and committing from a copy there. The sandbox was tried by itself.
- How often a real account leaves credits out of its reports, and which other limits it has. Marlotte takes both the careful way, so it could refuse or stop a turn it needn't.
- Which commands Codex asks to type into, and so how often that is told no.
- The dynamic tools and the questions outside plan mode are marked experimental and may change with an update. Marlotte checks at the start, and says so if they aren't there.
- A resumed Codex thread keeps the tools it was started with. After an update that adds one, that conversation doesn't have it until a new session.
