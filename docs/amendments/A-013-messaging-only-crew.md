# A-013: Messaging-only roles for sessions already running

| Field | Value |
|---|---|
| Status | Accepted |
| Authorized | Owner, 22 Dec 2026, local implementation and the supervised dogfood trial below |
| Closes | None |
| Changes | docs/fleet/api.md, docs/fleet/recovery.md, docs/amendments/A-010-crew-messaging.md, docs/SOURCES.md |

This sets the local `--cfg crew_messaging` implementation contract for issue 44. It adds three operations and orders the existing claim commands so the owner can address a running Claude or Codex session through a messaging-only role. The default build, Nightly and installed app stay unchanged.

**Scope of acceptance.** For local implementation, [A-010](A-010-crew-messaging.md) governs registration, threads and verified upgrades. [A-011](A-011-delegated-authority.md) governs authority wherever they differ. Decision 2 supersedes A-011’s deferral for this purpose alone. The separate operational approval below covers only the named trial. It leaves all promotion gates in force.

## Change

### Three operations

All three accept only the owner's credential. They add no permission, credential, table or schema version.

| Operation | Input | Result |
|---|---|---|
| `authority.preview_messaging_limit` v1, read | `{role}` | `{role, title, blocked, proposal, pin}`. The proposal lists the role's rules before and after the limit. `pin` is its digest. When the limit cannot be applied, `blocked` gives the reason and the other two are null |
| `authority.limit_to_messaging` v1, mutating, key required | `{role, pin}` | `{role, authorizations, first_binding}` |
| `threads.post_to_holder` v1, mutating, key required, `threads.write` | `{expected: {ship, voyage, role, binding, epoch}, message}` | The reply `threads.post` gives |

**`authority.limit_to_messaging`** works only on a role that nobody has ever held. In one transaction it writes a standing, non-delegable, `prohibited` authorization from the owner for every default capability of that role except `threads`. It leaves `threads` to the default, `automatic`, which the first binding creates. Before it commits, it checks that the rules the first binding will produce equal the previewed ones. A failure at any write leaves nothing behind.

It refuses with `role_was_held` (an ended binding counts), `claim_pending`, `rules_exist` (any authorization row, including a revoked or expired one), `preview_changed`, `not_found` or `bad_input`.

**`threads.post_to_holder`** posts through `threads.post`, in the same transaction as its checks. The thread must belong to the expected Voyage and have exactly two participants, the owner and the expected role. The role's current binding and epoch must be the ones the owner was shown. Otherwise it refuses with `wrong_scope`, `wrong_participants` or `holder_changed`, and posts nothing.

### Claiming a role from a running session

The two steps marked new require this amendment’s preview and limit. Sending the first message also requires the guarded post.

```text
owner                              Engine                     running session
1  crew register  ---------------> role, no holder
2  preview (new)  ---------------> proposal and pin
3  limit (new)    ---------------> prohibitions stored
4  open a thread: owner + role --> thread
5                                  claim, code hash  <------- crew claim
6  compare claim id and code
7  crew.bind      ---------------> binding, epoch, rules
8                                  thread.posted  ----------> crew wait
```

1. The order matters. A claim made before step 3 makes the limit refuse. A claim already pending when rules change is retired, so the owner always approves the rules currently in force.
2. The session runs `marlotte crew claim` itself. The command makes the token, writes it to a private file under the Engine's home and sends only its SHA-256. The session prints the claim id and code.
3. A session Marlotte did not start always goes to the owner. No role may approve it, whatever its rules.
4. Claude and Codex use the same commands and the same checks. `provider` and `harness` are what the session says about itself and grant nothing.
5. A role that has ever been held cannot be narrowed by this amendment. Register a new role.

### How the session receives and answers

The session's own shell does all of it. Marlotte does not type into a terminal, drive a window or read a transcript.

| Step | Command | What it does |
|---|---|---|
| Wait | `marlotte crew wait --ship S --voyage V --binding FILE` | Checks this Voyage for unread messages before waiting for new activity. Treat the result as a hint and fetch the current inbox |
| Fetch | `marlotte threads inbox THREAD --ship S --voyage V --binding FILE` | Fetches the oldest unread message and records its delivery. Does not mark it read |
| Answer | `marlotte threads post THREAD --body - --reply-to MESSAGE --idempotency-key KEY --binding FILE` | Posts the reply from standard input. Keep the exact input and key until confirmed |
| Check uncertain reply | `marlotte threads read THREAD --key KEY --binding FILE` | Compare the reply target and body. Stop on mismatch or lookup error. If absent, retry only on explicit confirmation with identical input and key |
| Settle after confirmation | `marlotte threads mark-read THREAD --through MESSAGE --binding FILE` | Marks it read. The session then waits again |

- `FILE` is a path. The command reads the token from it and sends it over the Engine's local socket. The token is never an argument, an environment value or output. The CLI refuses a token file inside a provider's own folder.
- The Engine cannot wake an idle session. With no `crew wait` running, a message stays unread until the session's next command. The app may show delivered, read and whether a wait is open. It must not show that a session is working or will answer.
- `crew wait` reconnects after an Engine restart for up to 10 seconds. It exits with an error, and does not reconnect, when the session is replaced.
- A message is information from another party. It grants the session nothing, and the harness's own permission prompts still apply.

Whether each harness lets a long `crew wait` run, resumes the model when it ends, and allows the local socket and the token file from its sandbox is unknown. The first trial must show it for Claude and for Codex. If a harness cannot hold a wait, its session checks for messages when the owner prompts it. Turning a sandbox off is not an accepted workaround.

### Receipts and replay

| Case | Outcome |
|---|---|
| Same key, same input, limit | The first reply, also after the role has a holder. Nothing is written |
| New key after a successful limit | `rules_exist` |
| Same key, guarded post already made | The first outcome, also after the holder was replaced. No second message |
| Guarded post refused | A refusal receipt. The key is not remembered, so a corrected post may use it |
| Guarded post confirmation lost | Look up the original key first. If absent, require explicit retry with the same input, selected session and key |

### What survives a replacement

A replacement is a new claim that the owner approves. The old binding ends and the new one starts in one commit, with the epoch raised by one.

| State | New session |
|---|---|
| Role, title and standing rules, including the messaging limit | Inherits them. Nothing is widened |
| Threads, message bodies, unread and read state | Inherits them, including messages the earlier session already fetched |
| The role's post keys and their outcomes | Can read and settle them |
| Other idempotency replies of the earlier binding | Cannot see them |
| One-time approvals and open requests of the earlier binding | Revoked and withdrawn |
| The earlier token | Stops working in the same commit. Its file stays on disk and opens nothing |
| The earlier provider conversation, working files and unposted drafts | Never in the Engine, so they do not move |
| The owner's draft addressed to the earlier session | Refused with `holder_changed`. The app keeps the text and asks the owner to address it again |

### No privilege expansion

- The limit only adds prohibitions. It cannot make any capability more automatic.
- The guarded post can do nothing the owner's `threads.post` cannot. It adds reasons to refuse.
- A role, a session or an asserted caller gets `forbidden` from all three.
- The limit binds the role's credential. It does not contain the process. While [K6](../SOURCES.md) is open, code running as the same macOS user can call the Engine without a credential and keep the base permissions, including `voyage.write`, and can read files that user can read. The interface must say "this role can only send messages", never that the session is confined.

## Why

The owner wants to talk to any crew role from the app (issue 44). Ordinary roles get `voyage.write` by default, and rules can be changed only one at a time, so a role could be claimed halfway through being narrowed. A single operation removes that gap. The guarded post covers the time between the owner reading who holds a role and pressing send.

The smaller alternative is to use the existing operations alone. It leaves both races open, and the second one can put the owner's private words in front of a session the owner never saw.

## Owner decisions

On 22 Dec 2026 the owner approved local implementation, then approved a supervised messaging trial in the existing dogfood Engine. That approval applies to the two sessions below. It grants no standing permission to repeat an upgrade, bind another session or enable desktop execution.

The two bound CLI sessions exchanged requests and replies through the Engine. The owner compared each full claim ID and code before binding. The trial established CLI messaging. It does not establish that a packaged desktop can run a development session, recover a live replacement or enforce process isolation.

| | Decision | Outcome | Needed before |
|---|---|---|---|
| 1 | Accept this amendment for local `crew_messaging` implementation only | Approved for local implementation only | Implementation |
| 2 | Apply A-010 and A-011 to the local pilot now | Approved for that scope. Promotion still requires [P1 to P6](A-010-crew-messaging.md#promotion-conditions) and separate approval | Implementation |
| 3 | Accept that the limit binds the role and not the process while K6 is open | Approved for supervised use on the owner's own Mac. Require P5 before any wider claim | First use |
| 4 | Accept that a replacement session can read the role's earlier conversation | Approved. For a private subject, register a new role | First use |
| 5 | Use the present code before P3. It is 32 bits and derived from the claimant's own hash | Approved for the trial if the owner compares the whole claim id as well, which the Engine makes. Require P3 before promotion | First use |
| 6 | Authorize the trial by name: the build, the upgrade of the dogfood Engine, one Claude session and one Codex session, and permission for each to run the commands above | Approved for the verified dogfood upgrade to `882a95a` after backup and rollback checks, Codex First mate and Claude Engineering, messaging only on subscription usage. No overage | Live use |

## Compatibility and migration

No schema, stored format or existing operation changes. The limit writes ordinary authorization rows and the guarded post writes ordinary messages, so an Engine without these operations still reads and enforces both. A client offers them only when the Engine lists all three. An Engine that lacks them refuses the call, and the app must not fall back to separate rule changes or to `threads.post`.

### Verification sequence

1. Decisions 1 and 2 are recorded above.
2. Move the three operations from test code into the `crew_messaging` build, with their existing tests. Add them to `docs/fleet/api.md` and show that the default build lists none of them.
3. Get an independent review. The change touches authority.
4. Run the whole sequence on a disposable Engine with synthetic sessions, including a restart, a lost reply and a replacement.
5. With decisions 3 to 6, upgrade the dogfood Engine using the verified upgrade and keep its backup.
6. Verify the two bound sessions can exchange messages. Exercise replacement on a disposable Engine. Live replacement requires separate authorization.
7. Add roles only after both have worked. Promotion beyond the pilot build is a separate decision.

### Rollback

| Problem | Action | What is kept |
|---|---|---|
| One session misbehaves | The owner releases its binding. The credential ends in that commit | Role, limit and messages |
| An operation is faulty | Install the previous pilot build, if it is on the same schema. The app stops offering the operations | Everything. The prohibitions stay in force |
| The upgrade itself is faulty | The owner runs the verified `rollback`, with an export of what came after the backup | The backup, and an export of later work. The restored store has no role, limit, message or key made after the backup |

After a store rollback, do not resend a guarded post whose outcome was unknown: its key is forgotten, so it would be a new message. Check the export first. The first two actions remove no prohibition, message or receipt. A role limited by mistake is left unused and a new one registered.
