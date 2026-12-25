# Engineering notes

A finding that future contributors need, that no code comment, test, guide or decision record fits, goes here. Most findings have a better home. This page decides nothing: where a note and a source in [SOURCES.md](SOURCES.md) disagree, the source wins and the note is fixed.

Nothing requires you to write a note. Write one when you learn something consequential that the next person would otherwise learn the hard way.

## Where a finding goes

| The finding | Its home |
|---|---|
| Why a piece of code is written the way it is | A comment beside the code |
| A behaviour that must hold | A test, named for the behaviour |
| How to build, run or check something | [development.md](development.md), or its Troubleshooting table for a symptom and its fix |
| A decision, or a change to a guarantee | A decision record or [amendment](amendments/README.md), with the owner |
| Raw evidence from an investigation | Kept unchanged as evidence. Anything sensitive stays outside the repository, as [SOURCES.md](SOURCES.md) says |
| Anything else that is consequential and reusable | A note on this page |

Never keep a finding only in private harness memory. [AGENTS.md](../AGENTS.md#where-the-truth-is) holds the rule.

## How to write a note

Each note is a `###` heading under [Notes](#notes) and this table:

| Field | What it holds |
|---|---|
| Applies to | The crates, commands or situations it covers |
| Observed | What was seen, and how: read in the source, seen at runtime, simulated. Each with the command or file |
| Interpretation | What you conclude from it, marked inferred. Leave it out when there is none |
| Revision and environment | The commit, and the macOS, toolchain or tool versions where they matter |
| Recheck when | The change that would make it stale, such as a gpui upgrade or a new CI runner |

Keep secrets, private paths, personal details and raw provider captures out, as [AGENTS.md](../AGENTS.md#architecture-to-keep) requires.

When a note is wrong or stale, fix or delete it in the change that shows it. A note that a decision or an open finding relies on is evidence: don't delete it. Mark it superseded in place and say what replaced it.

## Notes

### Conversation and desktop evidence

| Field | Record |
|---|---|
| Applies to | Comparing a checkout with the supervised conversation and development desktop candidates. The identifiers below describe historical milestones. Use the [source map](SOURCES.md) for authority. |
| Observed | Source inspection. S5 has an in-process fictional control. S5.2 adds a supervised fixed fictional process. S6 adds an installed-runtime path. S6.5 exercises offline decoding. S6.7 reached pre-Send in a separate trial. None of these observations establishes a delivered live answer. |
| Revision and environment | macOS development candidates. S5 `b2e8638`, S5.2 `da54c16`, S6 `cf178dd`, S6.5 `9474c04`, S6.7 `13f0288`. The S6.7 result comes from the qualification record, not a rerun. Later source inspected at S6.10.2 `434e7bf` and D2.2 `b977a4f`. These commits need not be present in a public clone. |
| Recheck when | The provider, supervision model, authorization, accounting, desktop packaging or integration revision changes. |

**How to check the record.** In a checkout containing the relevant history, use `git show REV:PATH`. Use the directory shown by `git ls-tree 434e7bf:crates/marlotte-engined/examples/execution_host/channel` as a guide. Compare S5 `offline.rs`, S5.2 `supervised.rs`, S6 `live.rs` and S6.5 `installed.rs` at the revisions above. For S6.7 the private evidence identifiers are `05-S6.7 A README.md` and the primary p9 and independent v1 `attended.log` results. The gate stopped before Send. For later supervision and accounting see `434e7bf:workspace/tools/attended-guard.cjs` and `434e7bf:crates/marlotte-engined/examples/workspace_interaction/attended.rs` at S6.10.2.

**Authority at the boundary.** The Engine decides and records. The host owns the worker, bounded byte stream, deadline, cancellation and cleanup. The adapter interprets provider messages. Preserve original stream identity and ordered coverage until acknowledged. Bind a single-use release to the actual encoded write. A partial, timed-out or unconfirmed write leaves transmission uncertain. Do not resend automatically. Track write completion, provider acknowledgement, final response, local termination and Engine commitment separately. On interruption reconcile durable evidence first. Missing custody or incomplete closure can leave work unresolved even after local exit.

**Scope of the trials.** Under 05-P1, distinguish the exact content Marlotte releases from necessary service metadata and provider-managed processing within the authorized relationship. Discovery does not grant access. The S5.2 launcher runs as the user with private pipes, controlled inheritance and a dedicated directory. It cannot independently prevent file or network access. S6-F allowed ordinary subscription behaviour for a bounded attended trial. Keep usage, financial authorization and resource capacity distinct. Missing usage is unknown. No standing authority to use a provider, delegate work or execute project code follows from that trial. Consult the qualified reads and protected interaction amendments where present before changing the Engine API.

**Desktop scope.** The portable configuration candidate at `d2ad9de` defines the catalog and words in `d2ad9de:workspace/model/preferences.ts` and `d2ad9de:workspace/model/words.ts`. See `d2ad9de:workspace/application/preferences.ts` for host coordination. The D2.1 lineage at `cde58a4` includes it. At D2.2 read `b977a4f:desktop/tests/reconnect.cjs`, `b977a4f:desktop/profile.cjs` and the preference checks in `b977a4f:workspace/tools/guard.mjs`. Validate writer exclusion, profile separation, draft continuity, stale edits and restart recovery on the actual host. Neither the portable checks nor a desktop package resolves the shell decision in K1. A source-pattern check for literals covers only the syntax and surfaces it inspects.

### What it costs to save a Page by itself

| Field | Record |
|---|---|
| Applies to | `PAUSE` and `LONGEST` in `workspace/browser/page-drafts.ts`. Each save adds a whole version and a receipt, which the Engine keeps for good |
| Observed | Simulated writing, 10 minutes at 35 to 37 words a minute, with rests of 1 to 8 seconds after a sentence and 8 to 30 after a paragraph. The page's clock was moved on, and the saves it made were then sent to a disposable Engine. With a 10 second pause a new Page took 9 versions and its store grew by 66 KB. A Page of 20 KB took 9 versions and 676 KB: 210 KB of versions, 210 KB of receipts, and the rest the store's own. With a 2 second pause that Page took 38 versions and 2.8 MB |
| Interpretation | Inferred: the cost follows the size of the Page times the number of saves. An hour in a 20 KB Page is about 4 MB. A 5 second pause made 26 versions and a 30 second one 5, so 10 seconds is where the count stops falling fast. The draft on this Mac has the words between saves |
| Revision and environment | The change that made Pages save by themselves, 23 Dec 2026. macOS 27, a debug Engine at schema 9 |
| Recheck when | The pause, what a receipt holds, or how versions are stored changes |

### One very long unbroken string freezes a message box

| Field | Record |
|---|---|
| Applies to | The message box on a Voyage, and any text box a check fills with one long word |
| Observed | Seen at runtime, with a page staged for `workspace/tools/mission-press.cjs` in headless Chromium. Filling the box with one word of 32,769 letters kept the page busy for 2.8 to 3.2 seconds. The same length in ordinary words took 22 ms. The profile put 3.3 seconds in the browser's own code and 10 ms in Marlotte's |
| Interpretation | Inferred: the time is Chromium laying out a line it can't break at a space. Pasting something like base64 at that length would freeze the window as long. It is a known limit, and it isn't being fixed now. A check that needs long text should use words |
| Revision and environment | `c5bf75c1`, 24 Dec 2026, macOS 27. The packaged app wasn't measured |
| Recheck when | Electron or the box's wrapping changes, or the limit on a message goes above 32,768 characters |

### What became of a message is recorded, never worked out

| Field | Record |
|---|---|
| Applies to | `desktop/own-messages.cjs` and `desktop/own-session.cjs`: whether a crew member has a message, and going back to a build without that file |
| Observed | Seen at runtime. Whether First mate had read a message was worked out from the Engine's read position and Claude Code's transcript, and each repair left another order of events that got it wrong. It is now one saved entry for each message, with every id it went under and what became of each. The test "whatever the order, no message is lost and none is given twice" plays random orders with kills between any two writes, and `MESSAGES_SEEDS=200` makes it look further. An older build (`main` at 4a346406) was run on the same files: see the list below |
| Interpretation | Inferred: Claude Code names a message before it begins on it, so once its program has ended and all it said is read, one it didn't name was never read. If the app itself is killed, nobody can tell, and only the owner can send it again |
| Revision and environment | The change that added `desktop/own-messages.cjs`, 24 Dec 2026, macOS 27, with a stand-in for Claude Code |
| Recheck when | Claude Code's `command_lifecycle` line changes, or the Engine can mark one message read by itself |

The Engine is still told how far First mate has read, and only what is true: the position stops before a message that was never given, and a slash command doesn't move it past one. An older build goes by that position alone, and it leaves a removed message alone only if it is marked read, which would be untrue. Going back to one therefore does this:

- A message the owner removed goes to First mate with the next message sent there, unless a later one had already gone in the same conversation.
- Right after **New conversation**, before anything is said in it, everything said since a message First mate never read goes again, though First mate had it.
- The file is left as it was. The newer build finds it again, and says it can't tell of any message the older one may have sent.
- A command the owner ran from a message shows as a message of their own, as it is stored, with its output. It goes to First mate as the owner's words.
- A command that was still running, or that ended while the Engine was away, shows without its output there.

What someone going back to one is told: "The older version may send messages you removed, and may send some again that First mate already had, together with your next one. Commands you ran show as messages you wrote, and First mate reads them that way."

A build that finds the file damaged, or from a newer build, renames it to `<role>-messages.own.unread-<time>.json`, says so once, and says it can't tell of each message the file would have settled.

### A conversation's files are written without stopping the app

| Field | Record |
|---|---|
| Applies to | `writer` in `desktop/private-files.cjs`, and what is kept with it: `desktop/own-messages.cjs`, `desktop/own-session.cjs` and the message box |
| Observed | Measured in the test "each session's tools answer as its own role". Each save waited for the disk twice on the main thread, 20 to 36 ms each on a busy Mac, and up to seven came together at the end of a turn |
| Interpretation | A save no longer holds up the app, so everything that must not come before one waits for it by name. `change` is for what has happened: it shows at once and is on disk soon after. `ask` is for what isn't so until it is on disk: a press, Remove, Undo, and a message given to Claude Code. Changes that come together are one write. A crew member's two files share one queue, the messages first, and quitting waits for it. One exception: the owner's answer to a question or a permission still goes to Claude Code when it can't be written, as on a full disk. The conversation says it isn't saved, and if Marlotte then stops, Ask again doesn't carry that answer |
| Revision and environment | The change that added `writer`, 24 Dec 2026, macOS 27, with a stand-in for Claude Code |
| Recheck when | Something new must be on disk before it is shown or sent. Pasted pictures, unsent answers in a Voyage and `own-project.json` are still written on the main thread |

### Showing what a crew member may do needs a new Engine read

| Field | Record |
|---|---|
| Applies to | Any list in the app of what a role may do without asking, after asking, or never. `eb91ce76` had one in the conversation's menu, and it was taken out |
| Observed | Read in the source: `RoleShown` (`crates/marlotte-engine-api/src/ops/registry.rs`), which `crew.roles` answers with, has the role, its Ship, its name, its holder and its claims, and no rules. So for a held role the list could never be shown, and the app said the Engine wasn't answering. `scripts/check-conversation` failed there. The app's own tests passed, because their stand-in for the Engine added the rules |
| Interpretation | Inferred: before a role is held, the list was the app's own copy of the usual rules, so it was wrong for a role whose rules had been changed. It also left out each rule's scope, and said "Merge finished work" needed no asking, though the Engine asks first for some merges. A true list needs a read from the Engine that gives a role's rules with their scope, conditions and expiry, and says when a merge is asked about |
| Revision and environment | `eb91ce76`, 24 Dec 2026 |
| Recheck when | The Engine answers a role's rules to the owner. `desktop/tests/fakes/roles.cjs` keeps the stand-ins to the fields the Engine's types have |

### Linux verification of the development desktop

| Field | Record |
|---|---|
| Applies to | Running the portable desktop and workspace checks on Linux, such as a cloud session, and provisioning their toolchain |
| Observed | Run in a Linux cloud session. Node 24.21.0 came from nodejs.org: the `linux-x64` archive matched `SHASUMS256.txt`, whose signature verified against the `gpg-only-active-keys` keyring in the nodejs/release-keys repository. TypeScript 7.0.2 came from npm as `typescript` with its platform package `@typescript/typescript-linux-x64`, with integrity checked against registry metadata on install and installed in a private prefix with `--ignore-scripts`. `npm audit signatures` could not run, because the session's network does not allow the Sigstore TUF host. The checks in [the development desktop](development.md#the-development-desktop) passed. `scripts/check-guidance` passed. `scripts/check-engine-deps` failed because Cargo had no cached copy of `gpui-pre` offline. |
| Interpretation | Inferred from the source. The Mac's Homebrew TypeScript is built from Microsoft's source, so its archive checksum cannot verify an npm package. Record the npm integrity of each package instead. Platform dependencies, as opposed to harness limits: `desktop/package.mjs` needs `ditto`, `PlistBuddy`, `codesign` and `/private/tmp`, and packaged tests need macOS window chrome and menus. Harness limits that a portable runner could lift: `workspace/tools/check.cjs` and `workspace/tools/sitting-press.cjs` hard-code a macOS arm64 Playwright browser and cache path, and CI runs neither, `workspace/tools/build.mjs` requires exact Node and TypeScript versions, `scripts/heavy` needs `lockf`, and rendered geometry differs with fonts, so compare relationships rather than pixels. |
| Revision and environment | Desktop code from `5e868896e07b9dee92426ae02ca42d9d265dbe0a`. Linux x86_64, Node 24.21.0, TypeScript 7.0.2, cargo 1.97.0 without a crate cache. |
| Recheck when | The pinned Node or TypeScript versions change, the desktop tests gain a dependency, a portable runner or CI job is agreed, or the session network policy changes |

### Historical dependencies

| Field | Record |
|---|---|
| Applies to | Reproducing development qualification independently of the former `marlotte-docs` investigation layout. Ordinary repository checks use [the development guide](development.md). |
| Observed | Static review of runner inputs, integrity lists, packaging code and design generators. Compare the private runner records below with `b977a4f:desktop/package.mjs` and `b977a4f:workspace/tools/cfg-check.cjs` at D2.2. Several runners read previously generated evidence as executable inputs. Moving a single directory can invalidate an otherwise intact replay. |
| Revision and environment | Dependency inventory at the S6.10.2 and D2.2 revisions above, compared with main `57c6a95` on macOS. Historical runner names below identify dependencies, not commands to execute. |
| Recheck when | An owner replaces a runner, changes a lockfile or fixture, or proposes releasing a referenced checkout or archive. |

| Consumer and owner | Remaining input | Evidence needed to retire the dependency |
|---|---|---|
| Conversation qualification, Engineer A after S6.10.2 | S6.10.1 `package.py` reads S6.7 p9 `startup.py` and S6.10 launcher inputs. S6.8 `build.py` checks S6.7 patches, files and prior results. S6.7 `qualify.py` derives checks from S6.6. Its generated `phases.py` reads the S6.5 render. | Maintain the offline logic and synthetic fixtures under version control. Demonstrate pre-Send controls without the historical tree. Preserve original records and one-use markers privately. Never turn an attended authorization into a replay fixture. |
| Desktop engineering, Engineer B after D2.2-A | D2.1 B `run.py` and D2.2 `prepare.py` and `verify.py` still locate the foundation Electron ZIP and lockfile, qualification packaging lockfile, tool sources and cached archives. Application lockfiles alone do not supply the packaging tools. | Keep the existing `STOCK_ZIP` and `PACK_TOOLS` boundary. Pin the stock Electron 45.7.0 macOS arm64 input, asar 3.4.1, fuses 1.8.0 and transitive integrity records for this baseline. Verify offline packaging and recovery with the historical roots unavailable. |
| Rendered checks, workspace engineering | Portable tests resolve particular Playwright and browser cache installations. Earlier S6 checks also consume S6.3, S6.1 and S5 evidence. | Declare compatible tool inputs and compare against versioned golden fixtures. Preserve historical checks separately from maintained tests. |
| Historical replay, investigation owners | S4 A `inventory.py`, S4 B `inputs.sha256` and kickoff V7 `probe.sh` use prior bundles, checkouts, built dependencies and absolute checksum paths. Guidance v1.0 `FULL_TREE.sha256` records an earlier root. Design generators consume expanded Ship and prototype studies. | Preserve originals. Map old roots to a disposable restoration using relative suffixes and verify digests. Restore the matching commit and necessary overlays. Keep unresolved links or incompatible inputs on hold. |
| Architecture and UX | The [CLI review](design/reviews/2026-12-13-engine-cli-implementation.md) cites private inputs, as do the S4 workspace reviews. Current [design authority](design/authority.md) and [workspace refinements](design/workspace-refinements.md) govern new work. | Retain citations as provenance. Put reusable regression expectations in maintained reviews or tests. Do not infer approval from a screenshot or a prototype. |

To close a row, record the replacement revision, exact check and independent result from a clean environment without the old roots. Reproducing a historical observation and qualifying a successor are different tasks. Never relocate an active dependency to simulate its absence.

Left over since the messaging-only build was retired (`2ee63216`, 24 Dec 2026), to remove in one later change: the Rust feature `messaging-dialogue` with `scripts/check-dialogue-addon`, the message-inbox screens (`messagingOnly` in `workspace/`), the `operator-test` mode of `desktop/package.mjs`, and the 18 tests in `crates/marlotte-engine/src/registry/threads/guarded_post/composer/socket.rs` and `crates/marlotte-engine/src/registry/threads/guarded_post/composer/socket/engineer.rs`. Those need `--cfg crew_rehearsal`, which nothing sets any more, so they never run.

The same change is to retire the offline Voyage pilot of 16 December 2026 ([its guide](crew/offline-work.md)). Since its four checks went, no end-to-end check covers it: handing a step to the other worker and back, a worker from an old generation, evidence manifests and foreign tickets.

It also retires ten test files from the trials before today's app. No command runs them, and `scripts/check-walks` prints them until then. Read on 24 Dec 2026 and matched to today's tests by name; none of the ten was run.

| File in `desktop/tests` | What it asserts | Covered today by |
|---|---|---|
| `build-port.cjs` | A decision is recorded once, though the app quit before sending or the answer was lost. A wrong Engine program or a missing store opens nothing | `sitting.cjs`, `own-engine.cjs`, `packaged-startup.cjs`, `crew.cjs` |
| `reconnect.cjs` | Messages survive a restart and are never sent twice. A full or damaged record stops it safely | `own-session.cjs`, `own-session-disk.cjs`, `conversation.cjs`; a full disk in `sitting.cjs` and `landing.cjs` |
| `voyage.cjs` | Approve, two workers, results checked by their hash | Partly: `planning.cjs`, `handing.cjs`, `approval-engine.cjs`, `result-media.cjs` |
| `voyage-recovery.cjs` | Closed right after a grant, it goes on once. With the Engine lost during a step, nothing starts twice | Partly: `handover.cjs`, with a stand-in for the Engine |
| `assignment.cjs` | Give a job, stop it with its files kept, see the changed file and its preview | Partly: `handing.cjs`, `pilot-review.cjs`, `landing-walk.cjs` |
| `operator.cjs` | The read-only view of an offline run, with formatted results that can't run anything | `journal.cjs`, `rich.cjs`, `media.cjs`, `markdown.cjs` |
| `journey.cjs` | The old Voyage page: steps, results and a preview that expires | `planning.cjs`, `conversation.cjs`, `result-media.cjs`, `workspace/tools/voyage-press.cjs`. Today's app has no expiring preview |
| `build.cjs` | The old Build Marlotte page: approve, a returned report and its files | `planning.cjs`, `sitting.cjs`, `result-media.cjs` |
| `launch.cjs` | The first message box: drafts, sending, Stop, themes and text sizes | `own-session.cjs`, `conversation.cjs`, `crew-preload.cjs`, `workspace/tools/composer-press.cjs` and `settings-press.cjs` there |
| `attended.cjs` | A Codex conversation through the old connector | Nothing. Today's app has no Codex conversation yet, and these assertions belong to the work that brings one |

Gaps to close with a test in today's app before they go: the Engine or the app killed while a step is given out, in the real app with a real Engine; the crew's files still there after Stop; a step handed to another crew member and back; and a worker from an older run. Evidence manifests and foreign tickets belong to the pilot alone.

These stay, as today's checks use them: the pinned Electron, asar and fuses inputs (`STOCK_ZIP` and `PACK_TOOLS`), which `scripts/check-blocks-packaged` packages with; the example `workspace_interaction`, as long as `scripts/d3-c2/qualify.py` builds it; and the example `build_marlotte`, as long as [headless.md](headless.md) does.

### Read-only access to the Engine: asked for versus enforced

| Field | Record |
|---|---|
| Applies to | Any caller told to only read Marlotte: an independent reviewer, the planned Inspector, a handoff test, the read-only MCP connection (OD5), the desktop journal view |
| Observed | Read in the source: [api.md](fleet/api.md#caller-and-permissions) and [A-009](amendments/A-009-voyage-journal.md) say a same-user socket caller holds every permission and its caller id is asserted (K6). Seen at runtime on 17 Dec 2026 in the dogfood home: a session asserting `agent:codex` recorded a Voyage, a plan and a decision; the Engine accepted all three. Seen at runtime: under Codex's `read-only` sandbox, `marlotte call voyage.list` cannot reach the Engine's Unix socket and reports `unreachable`; under `workspace-write` with network on it succeeds. Seen at runtime in the cold recovery drill: `sqlite3 -readonly` reads the store with no Engine, and nothing but file modes stops a same-user process from writing it |
| Interpretation | Inferred. "Read-only" is today an instruction to the caller, not a property the Engine enforces. The `voyage.read` and `voyage.write` split names the right grants but binds nobody until callers are authenticated. A harness sandbox strict enough to stop writes also stops reads, so the only working setups either trust the caller or detect writes afterwards: the journal is append-only with a global seq, so compare the highest seq and the callers before and after, and compare `git status`. A verification that says `independent` or "read-only" is as asserted as the caller id on it |
| Revision and environment | main `53b21f3`, CLI and Engine built from `c5b8963` (same shipped code), codex-cli 0.174.0, macOS seatbelt |
| Recheck when | K6 closes, per-caller grants land, the Engine runs as its own user, or a harness sandbox can allow one Unix socket without allowing writes |

**What would make it enforceable.** Proposed, not authorized: (1) authenticated callers on the local socket with per-caller grants, so a reviewer's grant holds `voyage.read` and `events.read` only and a write is refused with a receipt (K5, K6); (2) a supported way for a strict sandbox to reach the socket for reads, or a signed read-only snapshot a reviewer can read without the socket; (3) protection of the store file itself, since any same-user process can write it, for example an Engine running under its own user. Until then, the Inspector's checks and any independent review are asserted evidence, and the safeguard is to give them an isolated copy of the store and to detect writes after the run. The roadmap item is the Voyage `engine-read-access` in the dogfood Engine home.

### First mate handoff test: completed versus accepted

| Field | Record |
|---|---|
| Applies to | Any test of a fresh session picking up the crew's work from the Engine, and any test whose report goes to the owner |
| Observed | Seen at runtime on 17 Dec 2026: one fresh Codex session, told only to start First mate, read the crew's dogfood Engine with no chat history, ran once, exited 0, wrote nothing and touched no everyday data. Scored against the owner's six criteria and the record as it stood at the run's snapshot: the Inspector Voyage and its sequencing, and the open decisions, were found; the Voyages, assignments and holders, evidence and next steps only in part. It called the Engine as `agent:first-mate-claude`, and it found the Engine only through an ignored private file. It used 245,084 input tokens (219,254 cached) and 1,388 output over seven commands, mostly on stale handoff files, the whole crew docs and full entry dumps |
| Interpretation | Inferred. The run completed; its acceptance criteria were not met. A report that says only "it passed" hides that. Two misses were the record's fault: the owner's desktop-first priority was recorded after the snapshot, and running steps had no assignment naming their holder. Discovery depended on a file the repository does not ship |
| Revision and environment | main `53b21f3`, CLI and Engine built from `c5b8963`, codex-cli 0.174.0 |
| Recheck when | The `first-mate-handoff` Voyage's `rerun` step runs, which needs the owner's authorization for another paid session |

What went where. Borrowed caller identity: [the crew's Voyage record](crew/voyage-record.md#who-you-are), and enforcement under [read-only access](#read-only-access-to-the-engine-asked-for-versus-enforced). Engine discovery: [find the crew's Engine](crew/voyage-record.md#find-the-crews-engine), and the `discovery` step of the Voyage `first-mate-handoff`. Missing assignment owners and incomplete context (Missions, a finished Voyage, an unpushed branch): its `ownership` and `context` steps, and checks in the Voyage `ship-inspector`. Token use: its `tokens` step, after `context`. The verdict is recorded in the Voyage `shared-voyage-record`. Owner handbacks report a test's consequential findings even when it completed ([brief the owner](crew/first-mate.md#brief-the-owner)).

### Saving a session's record stops the desktop's main thread

| Field | Record |
|---|---|
| Applies to | `save` and `put` in `desktop/own-session.cjs`, through `writeJson` in `desktop/private-files.cjs`. Each writes a whole file, with fsync, rename and fsync of the folder, and waits for the disk on the main thread |
| Observed | Seen at runtime in the Node process of `desktop/tests/own-session.cjs`, not in the packaged app. Two sessions took one short turn each, with one tool call, and every synchronous call was timed over 14 runs. The longest stop in a run was 81 to 486 ms, with little CPU used, and the saves were nearly all of it. In the last six runs, 23 saves of the record took 0.46 to 0.84 s together, about 60% of it in the two fsyncs. Up to seven came back to back, where replies were recorded and turns ended. Sending wrote the drafts twice and the record once |
| Interpretation | Inferred. The same code runs in Electron's main process, so on a busy disk the window can stop answering for as long. Sessions don't wait for each other's tools: with one session's tool held, the other's answered |
| Revision and environment | main `54a91f75`, macOS 27.0, a Mac with a load of 14 to 24 |
| Recheck when | The saves stop waiting on the main thread. Open until then |

### Two crew sessions starting at once in a new repository

| Field | Record |
|---|---|
| Applies to | Two Claude Code sessions started together, each making its own worktree of the same repository |
| Observed | Seen at runtime with Apple git 2.54: two `git worktree add` at the same moment, 400 pairs each way. In brand new repositories 1 pair failed (`failed to read .git/worktrees/…/commondir`). In one repository that already had worktrees none did, there or in a later run of 1,200 pairs. In the desktop's own test, where a stand-in for Claude Code runs that command, 3 of 81 runs failed the same way: the session didn't start, and the owner's message was kept and marked not sent |
| Not seen | Which git command the real Claude Code runs to make a worktree, and whether it tries again when that fails. No session of it was started for this |
| Interpretation | Inferred. The first worktrees of a repository are the ones at risk. Nothing is lost when it happens |
| Decision | Crew sessions aren't started one after another in this version. That would slow every start to avoid a rare failure that keeps his words |
| Recheck when | It is seen once with the real Claude Code |

### Results and the owner's name: what is left to do

Read in the source on 23 Dec 2026. The app says the owner did something only when it holds the press ([acceptance.cjs](../desktop/acceptance.cjs), `people`). In this order:

1. **Home learns of finished work in other Voyages by reading their journals.** `rulings.listed` gives Home the results that wait there. After each poll the app reads every open Voyage whose journal changed, three at a time, the one read longest ago first. A Voyage behind its list row is marked `unread` until it is read. Home names one that couldn't be read, and says so when a read takes more than five seconds. A journal too long to read whole is tried again only when it changes. A Voyage on hold isn't read, so a result in it is said once the Voyage goes on.
2. **A send-back recorded under the owner's name with no press still takes Accept away.** It no longer says who did it.
3. **Pages and reports go by the owner's name.** "Also written by you", "You saved another version" and "Resolved by you" are shown for any program that saves or resolves as `person:owner`. No press is kept for either.

### What a row can't tell about accepted work that went in

| Field | Record |
|---|---|
| Applies to | `inside`, `takenOut` and `standing` in `desktop/landing.cjs` |
| Observed | Run by the delivery review in throwaway projects. Reverting the one commit inside a "Work reported" merge reads "in the project, its files have changed since", as Git records those reverts under another name. When Git has cleaned up a commit that the owner squashed away, the question about it is gone after a restart and the row says nothing |
| Interpretation | Known and rare. Nothing is lost or merged twice. A row claims "taken out" only while Git shows it: the branch is set back to before the work, or a commit says it reverts it and the files were never back since. It is worked out anew at each look. Where only the merge of other work that brought this along was reverted, the owner is asked. A step accepted after a revert goes in without the reverted files, or clashes where it changes them. First mate is told of the revert either way; the owner isn't told that the step was built on work now gone. Past 2,000 commits or 100 comparisons it claims nothing |
| Revision and environment | `8cf0971b` and `94c132bd`, macOS 27.0, Git 2.54.0 |
| Recheck when | Either is met in use |

### After a squash, the next step merges against history that has lost the earlier work

| Field | Record |
|---|---|
| Applies to | `enter`, `also` and `inside` in `desktop/landing.cjs` |
| Observed | Tested in throwaway projects. Once the owner has squashed our merge and said the work is there, the next step is merged as Git does it. Where that step changed lines of the earlier work, it clashes, and First mate settles it once. Where the owner took the earlier work back out, it comes in again, and the row of the next step says so |
| Interpretation | An ordinary merge can't lose accepted work on a wrong word. Bringing in only the later part did: it put a commit in the history without its files, and kept a settled clash out for good. A file that clashed isn't named as brought back, as the owner accepted how it was settled. A branch reset and committed to while the app was closed isn't seen as taken out |
| Revision and environment | The change that added this note, macOS 27.0, Git 2.54.0 |
| Recheck when | A clash after a squash is met often in use |

### Kept work that claimed what its files didn't have

| Field | Record |
|---|---|
| Applies to | `follow`, `goesOn`, `few`, `truly`, `lost`, `undone` and `leftOut` in `desktop/work.cjs`, `shares` in `desktop/work-share.cjs`, `dropped` in `desktop/work-git.cjs`, `aside` in `desktop/work-aside.cjs`, `make` in `desktop/merge.cjs`, `inside` and `gone` in `desktop/landing.cjs` |
| Observed | Seen in the packaged app with a real crew, and repeated in clones. Kept work always followed the last commit kept for the copy, also where the crew had begun a new branch from the project. Git then took the earlier step's work for removed: once both were in, that step's work was gone and Git called it merged. `desktop/tests/kept-work.cjs` holds what is made now, records made that way before, work already lost, and pairs of steps made at random (`SEEDS=250` for more of them), and `desktop/tests/left-out.cjs` what Git leaves out of a clean merge, and `desktop/tests/set-aside.cjs` what it leaves out of work set aside before one |
| Interpretation | Kept work follows only what the copy still has. A commit made wrongly before is never merged itself: the same files go in as a commit that claims only what they have, always the same one, so nothing is written down. Work an earlier merge lost goes to First mate as a clash. One shared line is no proof: two steps that added to the same place shared one, and the first was lost. So a result is followed only when the copy's history has it, or its files have every line it wrote, in place, and none it took out. Anything less is named, and the later step waits for the earlier one. The worst that comes of that is a clash. What a step took out of work that was never committed, or whose commits were written anew, isn't in its history, so its message names it, and First mate is told once that work comes in with the earlier step. That is told by the branch the copy was on. Work that was moved and edited is known by half of its lines. A step done over is the exception: its result takes the place of its own earlier ones, so it follows them however little is left, is compared with them, and names them in its message (`Instead of`). What lies under those, or was done on top by another step, still needs proof. It follows them only where the copy has the project's work they were made on: from an older place, the owner's commits would count as taken out. The index Git goes on from is copied with a time no newer than its own, or an edit to the same length in that second is left out. Two crew members on branches of their own wrote the same two lines in one file, and the second, accepted, waited for the first for nothing. So a result waits only for a real share of one file: half of what the earlier step wrote there, or five of its lines together in the same order. Lines that both wrote anew, each in its own way, are nobody's. Many files with a few lines each, or lines apart, add up to a real share as well, so ten lines over the whole result wait too, and the lines both took out count. A piece of five lines or more in another file is named, and counts to the ten, but holds nothing by itself: many files begin alike. What the project already had doesn't count. Below that the step's page and First mate's message name the earlier step, in whatever Voyage it is and also once it was done over, and nothing waits. The same judgment is made of what was kept before, from its files. Git can also lose work in a merge it calls clean: one side writes a file anew and has the old one under another name, the other side moves the file to that name, and only the old one is left. It depends on which side comes first. So after a clean merge, a file that one side changed and that is gone counts as a clash, unless what was changed is where the other side moved it. What Git merged is never changed. The merge into the project asks the same of the tree it is about to commit, and accepted work is looked for in every merge since, whoever made it. The crew's own merge, rebase or cherry-pick can lose the owner's change or the crew's own the same way, and the result then looks as if it were meant. So `undid` in `desktop/work.cjs` makes those again as a result is kept, also ones squashed since, by the copy's own record of where it was, and writes the files in its message. They are said on the result, First mate is told, and it isn't put in. Work that was never committed goes the same way: set aside with `git stash` or `--autostash` and put back after a merge, it lost a file without a word in 7 of 12 cases tried, and `--autostash` leaves no mark in the copy's record. The commit it was kept in stays in the project's objects until Git clears them, so `desktop/work-aside.cjs` looks through all of them whenever the copy merged something, which took under half a second in this repository. The owner's change lost that way holds the result back as any other. The crew's own is said as a fact, with the commit to read it from, as someone may have dropped it on purpose. Where the copy's record of where it was doesn't reach back, the result says that its merges couldn't be checked. An edit that never came back to a file that is still there isn't seen, nor is a file that Git didn't know, set aside with `-u` |
| Revision and environment | The change that added this note, macOS 27.0, Git 2.54.0 |
| Recheck when | A step waits for one it has nothing of, or First mate is told of work taken out that was only left behind |

### Unaccepted work that can still come in with a later step

| Field | Record |
|---|---|
| Applies to | `follow`, `under` and `shared` in `desktop/work.cjs` |
| Observed | Run by the delivery review in throwaway projects. A later step is held when it carries an earlier result's kept commit or its last crew commit. In the same copy it is also held when the files have a file of the earlier result, or a real share of its lines, however its branch was rewritten. It isn't when the earlier work was squashed or picked into another copy, when only the first of several commits came along to another copy, or when the earlier step is on hold or was reported with no files kept |
| Interpretation | Git's history doesn't show these, so nothing is guessed. Where a file is line for line the same as in an earlier result that isn't accepted, the later result says so before the owner accepts it. That leaves out pictures, and results too long to show whole |
| Revision and environment | `d4bad17b`, macOS 27.0, Git 2.54.0 |
| Recheck when | One is met in use |

### Git settings that name a program, open until hosted crew can start

| Field | Record |
|---|---|
| Applies to | `keep` and `together` in `desktop/work.cjs`, and the merge in `desktop/merge.cjs` |
| Observed | Run in a throwaway project. A crew member's copy shares the project's own Git config, which can name a clean filter (`filter.*.clean`) or a merge driver (`merge.*.driver`). With both planted, `keep` started the program as a result was reported, before anyone accepted it. The app's merge started a planted merge driver, and so did `git merge-tree`, which `mergeTree` in `desktop/work.cjs` now runs with Git's own in its place. All of it is outside the crew's sandbox |
| Interpretation | From the security review. Today it gives no new access: whoever can plant one already runs commands as the owner's user. With hosted crew the app runs outside the guard that keeps the key from a session, so a planted program could read the key |
| Condition | Closed before `providerBlocked` in `desktop/crew-runtime.cjs` is lifted. Note the project's filter and merge settings when a crew copy is made, where crew can't write, with included files followed. If they changed by the time work is reported or merged, run nothing, show the owner what would run and let them decide. Settings in the owner's global config count as theirs. Filters stay on, as Git LFS needs them |
| Revision and environment | `f5ecb652`, macOS 27.0, Git 2.54.0 |
| Recheck when | The test marked to do in `desktop/tests/landing-since.cjs` passes |

### One quiz answer lays the page out several times

| Field | Record |
|---|---|
| Applies to | `steady` in `workspace/browser/own-session.ts`, `settles.ts`, `beneathPlan` and `render` in `workspace/browser/development.ts`, and the tabs and side panel |
| Observed | Timed in the built app, in a hidden window with a stand-in First mate, 30 Voyages, 356 lines and about 770 entries, at load 3.1. Next is ready after 1.0 s, against 0.62 s at 10 Voyages, of which 0.6 s is the pause every question has. The window is busy for about 0.85 s of it, though the page is given one line. A profile shows most of that where the page is measured, in turn by the conversation, the Voyage beside it, the tabs and the buttons that settle |
| Interpretation | Each measures after another has changed something, so the browser lays the long page out again each time. Before the page was given only what changed, the same press took 10.5 s |
| Condition | Left for a change of its own: measure everything first, then change |
| Revision and environment | `3e2c91a3b`, timed with a script kept on the branch named quiz-speed, macOS 27.0 |
| Recheck when | A Ship has more than about 20 Voyages in one conversation |

## Findings documented elsewhere

| Finding | Home |
|---|---|
| A scripted gpui render must not show a window or take focus | [The app](development.md#the-app), and the comment on `open_main_window` in `crates/marlotte-app/src/main.rs` |
| Where to start reading each crate, and what governs it | [Where to start reading](development.md#where-to-start-reading) |
| Which code navigation tools work on this workspace | [Navigating the code](development.md#navigating-the-code) |
| `scripts/check-guidance` reads tracked files only | [Checks](development.md#checks) |
