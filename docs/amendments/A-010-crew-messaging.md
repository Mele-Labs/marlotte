# A-010: Crew registration, threads and the verified upgrade

| Field | Value |
|---|---|
| Status | Proposed |
| Authorized | - |
| Closes | None |
| Changes | docs/fleet/api.md, docs/fleet/recovery.md, docs/SOURCES.md |

> **Local pilot implementation.** Under [A-013, decisions 1 and 2](../amendments/A-013-messaging-only-crew.md#owner-decisions), authorized on 22 Dec 2026, this text governs local pilot implementation together with [A-011](../amendments/A-011-delegated-authority.md). A-011 replaces the fixed permissions, `crew.admin`, owner token location and CLI owner fallback below. A-013 adds messaging-only limits and guarded posts. Broader acceptance remains proposed. All six [promotion conditions](#promotion-conditions) remain. See [current pilot scope](../fleet/api.md#crew-authority).

The following baseline records the pilot merged in pull request 37 (`782dd9f`) behind `--cfg crew_messaging`. References to the implementation and pending acceptance below describe that baseline on 17 Dec 2026. The [owner’s rulings](#conflicts-and-the-owners-rulings) settle CM1 to CM9. The local implementation decision leaves the default build, Nightly and the installed app unchanged.

## Change

### Callers and credentials

**Headers.** A socket request names at most one of `Marlotte-Caller`, `Marlotte-Owner` and `Marlotte-Binding`. Two of them, a repeated token header, or a token that is empty or not plain text is 400 `bad_input`. The socket still rejects a different macOS user first, before any token is read. A token is sent as plain text. The listener trims surrounding whitespace, hashes it with SHA-256 and passes only the hex digest on. Neither the token nor its hash is logged. A repeated `Marlotte-Caller` is not refused; its first value is taken.

**The owner token.** When a store reaches schema 5, the Engine makes a token from 32 random bytes, keeps only its SHA-256 in `crew_owner`, and writes the token to `<home>/owner.token`, mode 0600, through a new file renamed into place, after the migration commits. On every start it compares the file, trimmed, with the stored hash. If the row is missing, the file is missing or they disagree, it makes a new token, replaces the row, records `crew_owner_replaced` with the time and a reason (`no_row`, `no_file` or `mismatch`), emits `crew.owner_replaced` with the reason in the same commit, writes the file, and logs the reason to `fleet.log`. The old token stops working with that commit. The Engine does not open without a matching row and file.

**Binding tokens.** A session makes its own token and sends only the SHA-256 in `crew.claim`. The CLI writes the token to a 0600 file in a 0700 folder before it sends the claim, so a lost reply loses no token, and never prints it. A hash already used by any claim or binding is refused (`token_used`). The owner's `crew.bind` makes that hash the role's credential.

**Resolving the caller.** `dispatch` checks a presented credential before anything else, the operation's existence included. A caller presenting a credential holds no permission until this check. The event stream, `GET /v1/events`, resolves a presented credential the same way but outside `dispatch`; how it differs is stated below.

| Presented | Matches | Caller | Grants |
|---|---|---|---|
| `Marlotte-Owner` | The stored owner hash | `person:owner`, authenticated | Every base permission, plus `crew.admin`, `threads.read` and `threads.write` |
| `Marlotte-Owner` | Anything else | `person:unauthenticated` | `forbidden`, `reason` `unknown_owner_token` |
| `Marlotte-Binding` | A live binding | `agent:<role>@<ship>`, with `binding` and `epoch` | `events.read`, `voyage.read`, `voyage.write`, `threads.read`, `threads.write` |
| `Marlotte-Binding` | An ended binding | As above | `forbidden`, `reason` `binding_ended` |
| `Marlotte-Binding` | No binding | The asserted caller | `forbidden`, `reason` `unknown_binding` |
| None, or `Marlotte-Caller` | - | Asserted, as today (`person:owner` by default) | Every base permission. Never `crew.admin` or `threads.*` |

**Inside the write transaction.** Two checks run in the transaction that would commit a call through `dispatch`:

- A binding caller's binding must still be live at that epoch. A bind or release that commits first makes the call `forbidden`, `reason` `binding_ended`, and nothing is written.
- An asserted caller whose id is `<name>@<ship>`, compared without case, naming a role registered in that Ship is `forbidden`, `reason` `role_registered`. This applies to every operation through `dispatch` in the pilot build except `crew.roles` and `crew.claim`. Asserted ids that name no registered role work as before.

Both checks run after the early idempotency replay. A key whose reply was stored before the role was registered, under the same asserted id, still replays that reply.

**The event stream.** The stream never runs `role_registered`. An asserted caller naming a registered role, with no token, opens the stream and is filtered as an unauthenticated reader. A refused credential on the stream is a 403 with no receipt.

**Refusal receipts.** A refused credential leaves a refusal receipt. For a binding caller, every refusal receipt also names the SHA-256 of the call's idempotency key (`key_sha256`), so the role's next holder can tell what was refused when the reply was lost. Receipts for refused credentials through `dispatch` are bounded by a rate counted in memory per minute and reset when the Engine restarts: at most 5 for one presented token, and at most 60 for one refusal reason across all tokens. Past either cap, the call is still refused, nothing is stored, the reply's receipt has an empty `id`, and the error's `receipt` detail names the cap reached. Stored refusal receipts are otherwise bounded only by receipt retention.

**Idempotency.** The Engine's stored replies for a binding caller are kept under the binding, not under the role or its asserted id. A replacing holder never receives the earlier holder's stored replies, and an asserted caller cannot claim them. `threads.post` is the exception. It de-duplicates on the role and the key, `(from_party, key)`, so a replacing holder that sends a key the earlier holder used gets the earlier holder's message and `seq` back, or `idempotency_key_reused`. `threads.read { key }` likewise finds the earlier holder's message. A replacing holder can therefore see and settle the earlier holder's posts (see CM2).

### Roles: `crew.*`

All version 1. A role is `(ship, name)` with its own id, `cr_…`. `ship` and `name` are lowercase slugs: letters, digits and hyphens, 1 to 64 characters, not starting or ending with a hyphen. The store holds the same rule for the role name; the Engine checks the Ship name. Seven presets are offered first: `first-mate`, `navigator`, `bosun`, `carpenter`, `lookout`, `surveyor`, `quartermaster`. Any other slug is accepted as an ordinary name. A role, once registered, is kept for the Ship's life. A name grants nothing; only a live binding does.

| Operation | Permission | Key | Does |
|---|---|---|---|
| `crew.roles { scope?, presets? }` | None | No | Lists roles with the live holder and pending claims. Every caller, unauthenticated readers included, sees each holder's and claimant's declared provider, harness and label. A pending claim's `code` is shown to the authenticated owner only. With `presets: true`, also lists the seven presets |
| `crew.register { scope, role, title }` | `crew.admin` | Yes | Registers a role. Malformed input is `bad_input`. A name already used in the Ship is `refused`, `role_exists` |
| `crew.claim { scope, role, provider, harness, label, token_sha256 }` | None | Yes | Records a pending claim, `cl_…`, and returns it with its `code`: the first 8 hex digits of the hash, as `7F3A-91C2`. A new claim expires the role's earlier pending claim. An unknown role is `not_found`. `provider`, `harness` and `label` are declared and never verified |
| `crew.bind { claim, code }` | `crew.admin` | Yes | Binds a pending claim whose code matches, ignoring case and hyphens. In one commit, it ends the role's live binding (`replaced`), makes binding `bd_…` at the next epoch, and marks the claim bound. Refusals: `code_mismatch`, `claim_declined`, `stale_epoch` for a claim already bound or expired, and `not_found` |
| `crew.release { binding, reason }` | The binding's holder, or `crew.admin` | Yes | Ends the binding (`released`). Anyone else is `forbidden`. An ended binding is `refused`, `binding_ended` |

Events: `crew.claimed { claim, role, code, provider, label }`, `crew.bound { role, binding, epoch, replaced? }`, `crew.released { role, binding, reason }` and `crew.owner_replaced { reason }`.

### Threads: `threads.*`

All version 1. A thread, `th_…`, is a conversation between the owner and roles. It is kept in the Engine's own tables, apart from the Voyage journal. Its scope is fixed when it opens: a Ship, or a Voyage that exists, named with its Ship. A party is `owner` or a role id. A role takes part through its live binding, so a replacing holder inherits the role's threads and unread messages. Only the authenticated owner and live bindings are parties. Anyone else is `forbidden`, `reason` `not_a_party`. The owner may read any thread, whether or not it is a party, and is told `not_found` when the thread does not exist. For a role, a thread it is not in and a thread that does not exist get the same refusal, `forbidden`, `reason` `not_participant`.

| Operation | Permission | Key | Does |
|---|---|---|---|
| `threads.open { with, subject, scope }` | `threads.write` | Yes | Opens a thread with roles, `{ ship, role }`, or `"owner"`. The caller always takes part. A role opens threads only within its own Ship; another Ship is `out_of_scope`. Subject: one line, at most 200 characters. An unknown Voyage is `refused`, `unknown_voyage` |
| `threads.post { thread, kind, body, refs?, reply_to?, corrects? }` | `threads.write` | Required | Appends a message, `ms_…`, with the next `seq` in the thread. `kind` is `message`, `request` or `proposal`. Body: 1 to 4096 bytes. At most 32 refs, of the journal's closed kinds, with an optional title. `corrects` names the caller's own earlier message, which stays; another's message is `forbidden`, `reason` `not_author`. The same key and call return the first message. The same key with another call is `refused`, `idempotency_key_reused` |
| `threads.list { unread?, scope? }` | `threads.read` | No | The caller's threads, most recent activity first, with unread counts and who sent them |
| `threads.read { thread, after?, limit?, key? }` | `threads.read` | No | Messages with each recipient's delivered and read state. The owner may read a thread it is not in. Records delivery to the caller's party on first fetch. `limit` 1 to 500, 100 by default. `key` finds the message the caller's role posted with that key, by any holder, to settle an unknown outcome before resending with the same key |
| `threads.mark_read { thread, through }` | `threads.read` | No | Marks the caller's messages read through one message. Read never moves backwards; `moved` is false when nothing changed |

`threads.read` and `threads.mark_read` record delivery and read state, but they are registered as reads: they take no idempotency key, so a retry is not de-duplicated. Each call leaves an ordinary receipt, as any operation does.

Events: `thread.opened { thread, subject, with }`, and `thread.posted { thread, message, seq, kind, from, to }`, which never carries the body. `crew.listening { role, binding, listening }` is recorded when a binding's first event stream opens and when its last one closes. On start, every binding last recorded as listening is recorded as not listening. Nothing else records it: there is no heartbeat.

### Reading events in the pilot build

`events.since` and the event stream show each reader what its credential allows. Cursors stay global, so a filtered page can be short or empty while `next_cursor` moves on.

| Reader | Sees |
|---|---|
| The authenticated owner | Every event |
| A live binding | Thread events of its own threads, and every other event except `crew.claimed` |
| Anyone else, such as `app:observer` | Every event except thread events, with the `code` removed from `crew.claimed` |

A binding's stream closes with 1008 `binding_ended` once the binding is replaced or released, and sends nothing after it.

### Storage: schema 5

Schema 5 adds these tables and changes no existing table or row:

| Table | Holds | Kept |
|---|---|---|
| `crew_owner` | One row: the owner token's SHA-256 | Replaced by upsert, only as described above. The Engine enforces this; no trigger protects the row |
| `crew_owner_replaced` | Each replacement's time and reason | Append-only |
| `crew_role` | Roles, with the slug rule as a `CHECK` | Append-only |
| `crew_claim` | Claims and their token hashes, unique | Decided once: `pending` to `bound`, `declined` or `expired`; never deleted |
| `crew_binding` | Bindings, epochs and token hashes, unique | Ended once, `released` or `replaced`; never deleted |
| `crew_thread`, `crew_thread_party` | Threads, their fixed scope and parties. A `CHECK` ties a Voyage scope to a Voyage id; the Engine checks the Voyage exists when the thread opens | Append-only |
| `crew_message` | Messages, unique per `(thread, seq)` and per `(from_party, key)`, with the canonical call | Append-only. A message from a binding is refused by the store unless that binding is live at that epoch |
| `crew_message_state` | Delivered and read, per message and party. Also `ack` and `resolve`, reserved: no operation writes them | Each field set once |
| `crew_agreement` | Reserved for agreements to proposals | Append-only. No operation writes it yet |

Triggers refuse every update, delete or replacing insert that the table's rule forbids. No token is stored, only SHA-256 digests. A default build reserves schema 5 and refuses a store at 5 as `schema_newer` before changing anything.

### Upgrade, verification and rollback

A pilot Engine never moves a store that holds anything to schema 5 by itself. On such a store it refuses to start: `refused`, `reason` `upgrade_required`, naming `marlotte-fleetd upgrade --home <home>`. It writes the reason to `fleet.refused`, exits 0 and leaves the store byte-identical, its journal mode included. It makes a new, empty store at schema 5 directly.

Both commands exist only in the pilot build. Both take the home's lock and refuse while an Engine runs on the home, changing nothing but the lock file they create when the home has none.

`marlotte-fleetd upgrade --home H`:

1. Runs the store's integrity check.
2. Writes `H/upgrade/<at>/store.backup` with `VACUUM INTO`, readable by the owner alone, and takes its SHA-256.
3. Restores the backup into a scratch folder and compares it with the store: integrity, the schema number, the schema as `sqlite_master` records it (tables, indexes, triggers and views), and each table's row count and row hash in primary-key order. Any difference stops the upgrade with "the backup did not verify". It removes what the run wrote and leaves the store unchanged.
4. Writes `H/upgrade/<at>/manifest.json`: the schemas from and to, the backup's SHA-256, and each table's rows, largest rowid and hash.
5. Migrates under the Engine's own rules: one transaction, nothing changed on failure. A failed migration keeps the verified backup and manifest and says to run `upgrade` again.

`marlotte-fleetd rollback --home H --to BACKUP --export DIR`:

1. Refuses a backup without its manifest in `H/upgrade/`, or whose SHA-256 differs from the one recorded.
2. Exports every row the backup does not hold to `DIR/<table>.jsonl`, and every backup row the store no longer holds to `DIR/<table>.removed.jsonl`, with a manifest of each file's rows and SHA-256. It reads the export back and checks it.
3. Stages a copy of the backup and checks its hash, moves the post-upgrade store and its log to `H/upgrade/<at>/store.post-upgrade`, kept for good, and puts the staged backup in place. It then checks the restored store's integrity, contents and schema.
4. Is resumable. A rerun finishes an interrupted rollback, keeps and exports any store an Engine made in the window, or confirms a finished one without changing anything.

Nothing in the export is imported back. `owner.token` and session token files stay in the home after a rollback. They match nothing in the restored store.

### Corrections to the crew-messaging plan

The private crew-messaging plan proposed this design. Where it and the merged code differ, this amendment follows the code:

- **C1.** The plan called the pilot "additive: existing operations unchanged". It is not. An asserted caller naming a registered role is refused on every operation through `dispatch`, and a presented credential is checked before the operation's existence.
- **R15.** A malformed role or Ship name is `bad_input`, not `invalid_input`. No `invalid_input` code exists.
- **Claim codes.** The `code` of a pending claim goes to the authenticated owner only, in `crew.roles` and in `crew.claimed`. The plan listed claims "with codes" and showed `crew.claimed` to unfiltered readers.

## Conflicts and the owner's rulings

The owner ruled on all nine on 17 Dec 2026: "Accept all nine (Recommended)". First mate recorded it as a decision in the dogfood Engine's `crew-messaging` Voyage journal, entry `ve_01MA1YR48R2S2ZDN95F5M0CMDR`, seq 356, which holds the full resolution text. The last column gives each ruling. A ruling settles its conflict. It does not accept this amendment, which stays Proposed until the owner accepts it as a whole.

| ID | Ruling or source | What the code does | The decision needed | Owner's ruling, 17 Dec 2026 |
|---|---|---|---|---|
| CM1 | O14: "references connecting decisions to their original discussions" | Nothing links them. No operation agrees to a proposal or writes `crew_agreement`. A message's refs and a journal entry's refs both use the closed kinds commit, branch, file, pr and url, so neither can name the other (plan C10). The plan defers this to slice 2 | Accept the pilot without it, with slice 2 owing it, or hold acceptance until it exists | Accepted without the links for the pilot. Slice 2 owes them (P1) |
| CM2 | O12: "Bind credentials to the current role holder"; K6 | Keys bind only `crew.admin`, `threads.*` and callers that choose to present one. Any same-user process that sends no header keeps every base permission, `voyage.write` included, under any id that names no registered role. Same-user code can also read `owner.token` and session token files. Replacement revokes the earlier holder's credential, but `threads.post` keys and `threads.read { key }` are per role, so a replacing holder sees and settles the earlier holder's post outcomes | Accept per-role keys as scoped to crew and threads while K6 stays open, or require that the base operations stop trusting asserted callers first. Say whether O12 accepts settling post outcomes per role rather than per holder | Accepted while K6 is open: per-role keys scoped to crew and threads, and post outcomes settled per role. Engine-wide sign-in fixes it with K6 (P5) |
| CM3 | O13: "Require verified backups before upgrading" | Only the schema 5 upgrade is verified by restore. The default build's start-time migration (A-009) still backs up, checks the copy's integrity and schema, and migrates without restoring it to compare | Whether O13 covers every schema migration or only the pilot's | O13 covers every schema migration. Full restore-and-compare verification is owed for every upgrade (P2) |
| CM4 | O15: "Per Ship, standard presets"; the [glossary](../design/product-terminology.md) and D-03 fix seven crew roles; the [design ledger](../design/design-ledger.md#crew-role-portraits) holds custom roles open, as does [design authority](../design/authority.md) (custom crew roles, pointing to [`crew-and-voyage-art-generation`](../design/design-ledger.md#crew-and-voyage-art-generation)) | Any lowercase slug is accepted as a role name, with the seven as presets | Confirm that free names are allowed, and amend the glossary to match (plan C4). Settling CM4 also closes the open row in design authority and the ledger | Free role names, with the seven as presets. The glossary is amended (P6) |
| CM5 | [API](../fleet/api.md#caller-and-permissions): `Marlotte-Caller` is taken as asserted identity, and `dispatch` checks the operation first | An asserted caller naming a registered role is refused on every operation through `dispatch`. A credential is checked before the operation exists. The event stream is exempt: it never runs `role_registered`, so such a caller reads it as an unauthenticated reader. The early idempotency replay runs before the in-transaction checks, so a reply stored before a role was registered still replays | Accept the change to existing operations, the stream's exemption and the replay order, or require the code to change | Accepted for the pilot |
| CM6 | [API](../fleet/api.md#reading-events): the stream and `events.since` are Engine-wide for `events.read` | Readers are filtered by credential. A caller without a token, the app's observer included, sees no thread events. A binding stream closes with a new code, 1008 | Accept per-reader filtering and the new close code (plan C2) | Per-reader filtering and the 1008 close accepted. The app gets its own credential later (P4) |
| CM7 | K5: authenticated refusals leave receipts, and the flood is bounded | Through `dispatch`, refused credentials leave receipts up to 5 a minute per token and 60 a minute per reason. The cap is a rate held in memory and reset when the Engine restarts; stored receipts are otherwise bounded only by receipt retention. Past the rate, a reply carries a receipt with no id and nothing is stored. A credential refused on the event stream leaves no receipt at all | Accept this rate as the K5 bound for credentials, and the stream's missing receipts, or require the code to change | The in-memory rate accepted as the K5 bound for credentials |
| CM8 | [docs/crew-registry.md](../crew-registry.md) and [First mate startup](../crew/README.md#first-mate-startup) | A second registry and inbox now exist in the Engine beside the private crew host. Both stay until parity (plan C5, C8) | Accept two registries until parity, and say what parity means | Two registries accepted until parity |
| CM9 | O12: "Bind credentials to the current role holder" | `crew.claim` needs no permission and no credential, so any same-user process can claim any role. Each new claim expires the role's pending claim, so a later claim takes the place of the legitimate session's. The owner's only check before `crew.bind` is the code: the first 8 hex digits, 32 bits, of a hash the claimant chooses. Anyone who sees a session's code can search for a token whose hash matches it in about 2^32 SHA-256 tries | Accept an open claim and a 32-bit visual check while K6 is open, or require a longer code, a code the claimant cannot choose (an Engine-chosen value), or a rate bound on claims | Before promotion, a longer bind code that the Engine chooses and the claimant cannot (P3) |

## Promotion conditions

The rulings leave work owed. The pilot is not promoted out of the `crew_messaging` cfg until each condition is met:

| ID | From | Condition |
|---|---|---|
| P1 | CM1, O14 | Decisions link back to the discussions they came from: an operation records agreement to a proposal, and a journal entry and a thread message can refer to each other |
| P2 | CM3, O13 | Every schema migration, the default build's start-time migration included, verifies its backup by restoring it and comparing, as `upgrade` does, and stops on a mismatch |
| P3 | CM9, O12 | `crew.bind` checks a longer code that the Engine chooses and the claimant cannot, in place of 8 hex digits of a claimant-chosen hash |
| P4 | CM6 | The app reads events with its own credential, so it can see what its reader is allowed to see |
| P5 | CM2, K6 | Engine-wide sign-in: base operations stop trusting asserted callers, which also settles K6 |
| P6 | CM4 | On acceptance, [product-terminology.md](../design/product-terminology.md) (Crew member) states free role names with the seven as presets, and the open custom-roles rows in [design authority](../design/authority.md) and the [design ledger](../design/design-ledger.md#crew-and-voyage-art-generation) are closed |

P6 is not done in this change. Under [A-007](A-007-documentation-governance.md) and the [amendment rules](README.md#rules), maintained documents state a rule once its amendment is accepted, so the glossary changes with acceptance, not before.

## Why

The owner ruled on four questions for crew messaging, recorded by First mate in the dogfood Engine's `crew-messaging` Voyage journal (seq 160, 164, 165, 166):

- **O12**: "Yes, per-role keys. Bind credentials to the current role holder and revoke them upon replacement."
- **O13**: "Yes, after tests pass. Require verified backups before upgrading, automatically stop if verification fails, and preserve post-upgrade records before rollback."
- **O14**: "Their own place. Keep conversations within the Engine, separate from the Voyage journal, with references connecting decisions to their original discussions. Support Ship-level conversations independently of Voyages."
- **O15**: "Per Ship, standard presets (Recommended)".

The pilot carries them out as above, except where the conflicts above say otherwise. It merged behind the cfg without an amendment, and one accepted text, the [API's refused-store paragraph](../fleet/api.md#running-the-engine), then described pilot behaviour as if it were current. This amendment gives that behaviour a proposed contract and marks the API text as pilot-only. Quoting the rulings here also puts them in the repository: until now they were recorded only in the dogfood Engine and in private crew evidence.

## Compatibility and migration

The default build is unchanged and stays at schema 4. A store at schema 5 is refused by every default build, which leaves it as it was. The way back from 5 is `rollback`, with records written since the upgrade exported and the post-upgrade store kept.

The dogfood Engine runs the pilot build on its own home, installed with the owner's authorization on 17 Dec 2026. No other home is at schema 5.

Promotion means accepting this amendment, meeting the [promotion conditions](#promotion-conditions), removing the cfg and deciding how the daily home moves to 5. CM1 to CM9 are ruled; acceptance is still the owner's separate decision. On acceptance, the API specification states each rule directly and the pilot markers come out.

Implementation gaps that need no ruling:

- `upgrade` also leaves the Engine's own start-time copy in `backups/`, checked for integrity and schema only. It duplicates the verified backup.
- No operation declines a claim, though the store has the state. A claim expires when the next claim arrives.
- A Voyage records no Ship, so the Engine cannot check that a Voyage-scoped thread's Ship is the Voyage's.
- Tokens are bound to one home, and no Engine id is carried (K8, plan C7).

Number A-010 was allocated by Architecture on 17 Dec 2026 after checking the register, every local branch, every worktree and the open pull requests.

## Proposed: First mate's grants

> **Draft, not accepted.** Written on 23 Dec 2026 to carry out the owner's ruling of that day in [DECISIONS.md](../DECISIONS.md#owner-rulings-23-dec-2026), "First mate can do everything a Claude Code session can". The text above stands until the owner accepts these lines.

In "Resolving the caller", add to the row for a live binding: when the binding's role is `first-mate`, the grants also hold `reports.read`. No other role's do. It is shown the reports whose `attached` names its Ship, and those that name none.

`pages.list`, `pages.read` and `pages.save` take no permission. The Engine admits the owner and the live First mate of the Ship the call names, and records either as the writer of what it saves. [A-011](A-011-delegated-authority.md#proposed-first-mates-pages-and-reports) has the authorization each call runs under.
