# Engine API

<a id="marlottes-fleet-api"></a>

This guide describes the local reports service, eight operations and four emitted event types. The [Engine contract](../contracts/fleet.md) sets the wider direction. See the [open conflicts](../SOURCES.md#open-conflicts) for implementation gaps. The original service decisions date to 10 Dec 2026.

| Choice | Ruling |
|---|---|
| Storage | One SQLite database; screenshots and logs as files beside it |
| Operations | Named, versioned operations on one route; CLI, API and agent tools come from one catalogue |
| Wire | HTTP with JSON; events over a WebSocket that resumes from a cursor; the caller's identity on every call |
| Listeners | Local socket only. Network access is a proposal |
| Retention | Screenshots and logs go oldest first past 2 GB; whole reports go after 90 days and leave a one-line note, and in the crew-messaging build only once resolved. Both limits are settings |
| Startup | Optional login item. Most CLI commands can start the Engine on demand |
| Report numbers | One sequence per Engine store |

There are no worktree operations. The [worktree requirements](../contracts/fleet.md#worktrees) leave selected-directory containment open.

## Separate capabilities

The catalogue below describes v1. Neither of these separately authorized capabilities changes v1, grants access to an installed store or makes the other capability available.

- **Qualified reads.** For an explicitly enrolled store, authenticate one writer and bind scope, object and history to an independent witness. A matching event position alone cannot establish continuity. Hold ambiguous recovery. Resolve the exact authorized revision with its integrity evidence before disclosing it. The isolated format remains a proposal. See [A-005](../amendments/A-005-qualified-reads.md) for the complete Q2 requirements.
- **Protected text interaction.** Submit one authenticated intent to its authorized recipient. The Engine binds a single release to the actual write. A missing confirmation leaves the outcome unresolved. Do not resend automatically. Interrupt the exact assignment and observe only authorized evidence. A local exit or Stop request cannot establish remote completion. See [A-006](../amendments/A-006-protected-interaction.md) for authorization, limits, durable receipts and recovery.

**Crew messaging** is limited to the local `--cfg crew_messaging` pilot for implementation. It includes role registration, per-role keys, an owner token, conversations, First mate’s narratives and the authority store. In that build, asserted callers that name a registered role are refused on every operation through `dispatch`, though not on the event stream.

### Crew authority

On 22 Dec 2026 the owner approved [A-013 decisions 1 and 2](../amendments/A-013-messaging-only-crew.md#owner-decisions) for local implementation only. [A-010](../amendments/A-010-crew-messaging.md) governs the pilot together with [A-011](../amendments/A-011-delegated-authority.md), which supersedes A-010’s fixed permissions, `crew.admin`, owner token location and CLI fallback to owner. A-011’s original deferral and implementation note predate this decision. The pilot includes the schema-7 authority store and checks authorizations on crew calls. The default build remains at schema 4. Promotion still requires P1 through P6 and separate approval.

A-011 specifies role capabilities, scope, modes, delegation, receipts and the interim owner channel. A paid authorization may omit a budget. The amendment still requires usage accounting. Neither this reference nor the presence of the store grants permission to run a session. See [recovery](recovery.md) for the protected paths and rollback risks.

#### Messaging-only roles

The local pilot must list and serve these [A-013 operations](../amendments/A-013-messaging-only-crew.md#three-operations) only with `crew_messaging`. All three require the owner credential. Both mutations require an idempotency key. No new permission, credential or schema is introduced.

| Operation | Version | Input | Outcome |
|---|---|---|---|
| `authority.preview_messaging_limit` | 1 | `{role}` | Read the role, title and proposed rules before and after limiting it, with a digest pin. A blocked preview gives the reason and null proposal and pin |
| `authority.limit_to_messaging` | 1 | `{role, pin}` | For a never-held role with no pending claim or prior rules, verify the preview and atomically prohibit every default except `threads`. Return `{role, authorizations, first_binding}`. First binding supplies the automatic `threads` default |
| `threads.post_to_holder` | 1 | `{expected: {ship, voyage, role, binding, epoch}, message}` | Requires `threads.write`. Verify the Ship, Voyage, exact owner and role participants, current binding and epoch in the posting transaction. Return the `threads.post` reply |

Offer this flow only if all three operations are listed. Refuse a stale preview or holder. Never substitute separate rule edits or ordinary `threads.post`. Independent review and disposable verification remain required before first use. The [separate trial approval](../amendments/A-013-messaging-only-crew.md#owner-decisions) covered the existing dogfood Engine upgrade and two named CLI sessions only. It grants no desktop rollout or additional bindings.

#### First mate's reads and Pages

By the [owner's ruling of 23 Dec 2026](../DECISIONS.md#owner-rulings-23-dec-2026), the live binding of the role `first-mate` can also make these calls. The lines to add to A-010 and A-011 are [drafted](../amendments/A-011-delegated-authority.md#proposed-first-mates-pages-and-reports) and not yet accepted.

| Call | Runs under First mate's authorization for |
|---|---|
| `reports.list`, `reports.show` | `voyage.read` on its Ship |
| `pages.list`, `pages.read` | `voyage.read` on its Ship |
| `pages.save` to create, edit or restore | `voyage.write` on its Ship |
| `looks.list`, `layouts.list` | `voyage.read` on its Ship |
| `pages.arrange`, `looks.set`, `layouts.set`, `reports.resolve` | `voyage.write` on its Ship |

- Every First mate holds both authorizations by default, so an existing binding needs no change. One that is held, set to Never or limited to messaging refuses these calls too. An exact retry of a call already answered still gets its first reply, and writes nothing.
- The Engine reads the role and Ship from the binding's row, never from the name a caller gives. Any other role's binding is `forbidden` for reports, `pages.list` and `pages.save`. A released or replaced First mate is refused with `binding_ended`, also when the release lands while its call waits.
- A report has no Ship field. When its `attached` holds refs of kind `ship`, only the First mates of those Ships are shown it: `reports.list` leaves it out for the others and `reports.show` answers them `not_found`. A report that names no Ship, and the note left when one is removed, go to every First mate. The sender writes the refs, so this sorts reports and is not a guarded boundary. The event `report.created` still goes to every live binding, with the note's first line.
- First mate cannot create a report. It answers one with `threads.post`.

## Quality targets

These are requirements and validation goals. K3 remains open. An acknowledged report can be lost and its number reused. WAL and a restart test alone do not establish durability. The store now asks the drive to flush its cache on every commit and checkpoint (`fullfsync` and `checkpoint_fullfsync`), which F-ENG-05 asks for. Whether that closes K3 is unproven: K3 stays open until power-loss evidence shows the guarantee holds. K6 also remains open. Same-user access cannot establish authority.

| Attribute | Target | Held by |
|---|---|---|
| Durable | A report the Engine acknowledged survives a crash or restart. A number is never reused. | SQLite in WAL mode with `synchronous = FULL` and `F_FULLFSYNC` on each commit, one transaction per call; restart test |
| One path | The CLI, the API and agent tools reach the same `dispatch`, so permissions, revision checks and receipts cannot differ by entry point | Same-result-and-receipt test |
| Evolvable | A new listener, operation or version adds to the API and changes nothing that exists | Versions on each operation; listeners only resolve the caller |
| Private | Scope and authenticate the caller | Check socket ownership, caller authority and receipts separately |
| Ordered and resumable | A subscriber gets missed events in order with the same ids, then live ones. A gap is said, never hidden | Cursor replay; `subscription.gap` |
| Always there | Runs with the app closed, comes back if it dies, one instance at a time. A store it refuses keeps it down and says why, rather than restarting into the same refusal | launchd `KeepAlive` after a failure; start on first use; a lock file; `fleet.refused` |
| Bounded | Disk stays under the retention limits; the Engine uses no CPU when idle | Retention sweep; no polling |
| Fast | `reports.list` and `reports.show` answer in under 50 ms; `reports.create` with a 5 MB screenshot in under 250 ms | Local socket; files outside the database |
| Readable | Every error has a stable code and a plain sentence. `--json` gives agents the reply exactly as the API sends it | Reply envelope |
| Modular | Small crates, so a code edit rebuilds and tests in seconds. No Engine crate links gpui. A client links the wire types without compiling SQLite or the server | The crates below; warm rebuild-and-test of one crate under 15 s |
| Lean | Under 25 MB resident when idle and no CPU at all: the Engine wakes only for a call, an event to send or the hourly sweep. Nothing loads a whole table or log | No polling; paged reads; attachments written straight to file; cached statements; one database connection |

## Crates

| Crate | Holds | Depends on |
|---|---|---|
| `marlotte-engine-api` | Wire types: call, reply, receipt, errors, caller, event envelope, each operation's name, version, permission and typed input and result with its schema | serde, schemars |
| `marlotte-engine` | The store, `dispatch`, retention and the event log | `marlotte-engine-api`, rusqlite |
| `marlotte-engine-client` | Calls and the event stream over the socket, and starting the Engine when it is missing | `marlotte-engine-api`, tokio, hyper |
| `marlotte-engined` | The service: listeners, the hourly sweep, the login item | `marlotte-engine`, tokio, axum |
| `marlotte-cli` | The `marlotte` command | `marlotte-engine-api`, `marlotte-engine-client`, clap |
| `marlotte-github` | Eight fixed reads through the Mac's own `gh`: the pull requests, and for one of them its description, comments, reviews, review comments, changed files, checks and deployments. No operation uses it yet | serde |

The app may reach the Engine only through `marlotte-engine-api` and `marlotte-engine-client`. The daemon package produces the installed executable `marlotte-fleetd`.

`marlotte-github` is the only code that uses the owner's GitHub sign-in, and [his approval](../DECISIONS.md) covers reading pull requests, their checks and their deployments. A request for anything else there needs his approval first. A crew session can rewrite a checkout's `origin`, so a read also needs the repository the Engine recorded for the Ship, and refuses a checkout that belongs to another. The Engine does not keep that record yet, so no operation can offer these reads: the value they need has no constructor. The record needs a schema change, and [K10](../SOURCES.md#open-conflicts) is open on how a Ship binds its roots.

<a id="where-fleet-lives"></a>

## Where the Engine lives

| Path | What |
|---|---|
| `~/Library/Application Support/Marlotte/Fleet/` | The Engine's home, mode 0700. `MARLOTTE_FLEET_HOME` overrides it (tests use a temporary folder) |
| `fleet.sqlite` | Reports, events, receipts, settings, the Voyage journal |
| `backups/fleet-schema<n>-<print>.sqlite` | A checked copy of `fleet.sqlite` at schema `<n>`, made before a migration. `<print>` is the first 16 hex digits of the store file's SHA-256, or a ULID when the store's log could not be emptied first. Folder mode 0700, files 0600. Kept; nothing prunes them yet. A name ending in `.sqlite.partial` is a copy that was never finished |
| `reports/<number>/` | A report's screenshot and logs |
| `fleet.sock` | The socket file, mode 0600 |
| `fleet.lock` | Held by the running Engine to exclude a second instance |
| `fleet.log` | The Engine's own log |
| `fleet.refused` | Why the Engine last refused to start: its socket path is too long, it refused its store, or it could not listen. Written before it exits, removed once it listens |
| `~/Library/LaunchAgents/com.marlotte.fleet.plist` | The login item, written by `marlotte-fleetd install` |

## The operation catalogue

An operation is a name, a version, a permission, a JSON Schema for its input and one for its result. `catalogue.list` returns them all, and the CLI and agent tools are built from that list. Each entry is `{ name, v, permission, mutating, input_schema, result_schema }`; `mutating` is true for an operation that changes something, and `permission` is null for one that needs none.

| Operation | Version | Permission | Does |
|---|---|---|---|
| `catalogue.list` | 1 | none | Every operation with its schemas |
| `fleet.status` | 1 | none | Version, build, home, uptime, report count, store sizes, current cursor |
| `reports.create` | 1 | `reports.write` | Saves a report and returns its number |
| `reports.list` | 1 | `reports.read` | Reports newest first, one line each |
| `reports.show` | 1 | `reports.read` | One report in full, or the note left when it was removed |
| `reports.list`, `reports.show` | 2 | `reports.read` | Version 1 with whether each report is [open or resolved](#open-and-resolved-reports). Crew-messaging build only |
| `reports.resolve` | 1 | none; see [Open and resolved reports](#open-and-resolved-reports) | Resolves a report or opens it again. Crew-messaging build only |
| `events.since` | 1 | `events.read` | Events after a cursor, in order |
| `settings.get` | 1 | `settings.read` | The Engine's settings and their defaults |
| `settings.set` | 1 | `settings.write` | Changes one setting |
| `voyage.record` | 1, 2 | `voyage.write` | Appends one entry to a Voyage's journal. Version 2 adds the kind `return` |
| `voyage.brief` | 1, 2, 3 | `voyage.read` | A Voyage's current state, folded from its journal, in at most 8 KB. Version 2 may name `return` in `last_kind`. Version 3 adds `underway` |
| `voyage.list` | 1 | `voyage.read` | Every Voyage, most recently recorded first |
| `voyage.entries` | 1, 2 | `voyage.read` | A Voyage's entries in order, a page at a time. Version 2 adds `return` entries |
| `narratives.record` | 1 | `narrative.write` | Appends the owner-facing line for the Ship or one Voyage. Crew-messaging build only |
| `narratives.latest` | 1 | `voyage.read` | The newest narrative for a subject, and whether the journal has moved past it. Crew-messaging build only |
| `pages.read` | 1, 2, 3 | none; see [Pages](#pages) | One Ship Page at a revision, newest by default. Version 2 adds who saved it, version 3 where it belongs. Crew-messaging build only |
| `pages.save` | 1 | none; see [Pages](#pages) | Creates, edits, restores or shares a Page. Crew-messaging build only |
| `pages.list` | 1, 2 | none; see [Pages](#pages) | A Ship's Pages at their newest revision, a page at a time. Version 2 adds who saved it. Version 3 adds where each belongs and leaves archived ones out. Crew-messaging build only |
| `pages.arrange` | 1 | none; see [Pages](#pagesarrange) | Moves, archives or unarchives a Page. Crew-messaging build only |
| `looks.set`, `looks.list` | 1 | none; see [Looks](#looks) | The chosen look of a Ship and its Voyages. Crew-messaging build only |
| `layouts.set`, `layouts.list` | 1 | none; see [Layouts](#layouts) | How each Voyage's overview is arranged. Crew-messaging build only |

Names are a plural noun and a verb. A change that would break a client adds a version (`reports.show` v2) and keeps the old one answering.

`fleet.status` returns:

| Field | Meaning |
|---|---|
| `version` | The Engine library's version |
| `home` | The Engine's home folder |
| `pid` | Process ID of the running Engine |
| `uptime_ms` | Milliseconds since the Engine opened its store |
| `reports` | `{ latest, count }`: the newest number issued, removed or not (null before the first), and the reports kept |
| `attachment_bytes` | Screenshots and logs kept, not counting removed ones |
| `database_bytes` | `fleet.sqlite` and its write-ahead log |
| `cursor` | The cursor of the newest event |
| `build` | `{ build, channel, commit }` from the bundle's `Contents/Resources/build.json`; `dev` for a binary outside an installed `Marlotte.app` |
| `fleetd_sha256` | The sha256 of the running `marlotte-fleetd` |
| `schema` | The store's schema version |

`build`, `fleetd_sha256` and `schema` identify the build that is running, not the Engine: a new build on the same home is the same Engine, and two homes can run the same build. They are optional, and an older Engine leaves them out. A client that finds a build other than the one it would start says so and goes on calling; a mismatch never refuses a call. The Engine's own identity is not settled (K8), so `fleet.status` carries no Engine id.

### Calling an operation

Every operation is one route:

```http
POST /v1/call
Marlotte-Caller: agent:job-8b03ffe6
Content-Type: application/json

{ "op": "reports.show", "v": 1, "input": { "report": 142 }, "idempotency_key": null }
```

`v` may be left out for the newest version. `idempotency_key` is optional on any call that changes something. While a successful reply is retained, a matching repeat by that caller returns the same reply and receipt without another mutation or receipt.

#### What a client skips

The Engine may add to what it sends without a new version: a new field in a result or in an event's `data`, a new event type, or a new operation. A client ignores a field it does not know, passes over an event type it does not know, and keeps the cursor moving past it. It also passes over an event whose `v` it does not know, and keeps the cursor moving past it. A new value in a closed list, such as a new attachment kind, is not additive: it comes with a new version of the operation or event. The Engine still refuses an unknown field at the top level of an operation's input with `bad_input`, so a misspelt field is caught. A field inside an input's nested object, such as `build`, is ignored when the Engine does not know it, because the same object appears in results.

#### Idempotency and receipts

- Only a successful reply is remembered. A call that failed runs again when sent again.
- The Engine compares the repeat with the first call: `op`, `v` and `input`, as canonical JSON with every object's keys sorted, so key order does not matter. A repeat that differs in any of them is `refused` with `reason` `idempotency_key_reused`. A key the Engine stored before it kept the input (schema version 1) is compared on `op` and `v` only.
- The implementation forgets keys after 90 days. K4 requires durable deduplication for consequential retries and refusal of expired ordinary retries. Never blindly repeat an unknown outcome.
- `voyage.record` requires a key and keeps it, with the canonical call, in the entry itself. Its repeats are answered from the journal for as long as the entry exists, after the 90 days too. Within the 90 days a repeat gets the first reply, receipt included; after them it gets the same `{ id, seq }` under a new receipt, and nothing new is recorded or announced.

Replies from `dispatch` include a receipt. Pre-dispatch errors use the separate envelope below.

```json
{ "ok": true,  "result": { … }, "receipt": { "id": "rc_01JF…", "op": "reports.show", "v": 1, "caller": { … }, "at": "2026-12-10T21:04:11Z", "outcome": "ok" } }
{ "ok": false, "error": { "code": "not_found", "message": "There is no report 9999." }, "receipt": { …, "outcome": "not_found" } }
{ "ok": false, "error": { "code": "bad_input", "message": "The input needs part.line.", "field": "part.line" }, "receipt": { …, "outcome": "bad_input" } }
```

The receipt's `outcome` is `ok`, or the error's `code`.

A `bad_input` message is a plain sentence with no JSON or Rust words in it and no backticks: `limit must be a whole number, such as 20.`, `report must be a whole number, such as 142.`, `The input has no field called colour.`, `build.channel must be text.`, `cursor must be a cursor the Engine gave you.` `field` names the input field it is about.

HTTP status is 200 for any reply from `dispatch`, including errors, so a client reads one shape.

A request the Engine refuses before `dispatch` gets the same error object with no receipt, since nothing ran, under another status: `{ "ok": false, "error": { "code", "message", … } }`.

| Status | Code | When |
|---|---|---|
| 400 | `bad_input` | The body is not JSON, or not a call. The `Marlotte-Caller` header cannot be read. A stream's cursor is not in the Engine's form or is past the newest event (`field` `cursor`). A stream asks for `?voyage=`, which waits for the Voyage slice (`field` `voyage`). `GET /v1/events` without a WebSocket upgrade |
| 403 | `forbidden` | Another macOS user on the socket. A stream caller without `events.read` |
| 404 | `bad_input` | No such route, or the wrong method on one. The Engine serves `POST /v1/call`, `GET /v1/events` and `GET /v1/health` |
| 413 | `too_large` | A call body over 40 MB: a 25 MB attachment after base64, with room for the rest of the call |
| 500 | `internal` | The Engine failed while running the call or opening the stream |

An error object may carry details beside `code` and `message`: `field` and `reason` below, and `current_revision` and `prior_decision` on `stale_revision`.

| Error code | When |
|---|---|
| `unknown_op` | No operation of that name or version |
| `bad_input` | The input does not match the operation's schema or its limits. Carries `field`, the input's path such as `part.line` (empty when the input as a whole is wrong). Read `field`; `message` is a sentence for people |
| `forbidden` | The caller lacks the operation's permission |
| `not_found` | No such thing has ever existed |
| `stale_revision` | The input names a revision that is no longer current. Carries `current_revision`, and `prior_decision` when there was one: `{ decision, revision, by, at }`, `decision` being `approved` or `declined` |
| `refused` | The Engine will not do it; carries `reason`, such as `idempotency_key_reused` |
| `too_large` | An attachment is over 25 MB; carries `field`, the attachment's kind |
| `internal` | The Engine failed; `message` says what, and `fleet.log` has more |

### Caller and permissions

Each listener resolves who is calling before `dispatch` sees the call.

| Field | Meaning |
|---|---|
| `kind` | `person`, `agent`, `job`, `app` or `service` |
| `id` | Who, within that kind, such as `job-8b03ffe6` |
| `via` | `socket` now; `network` later |
| `uid` | The macOS user, from the socket's peer credentials |
| `device` | A paired device's id; network only |

The local socket rejects a different macOS user with 403 `forbidden`. Today the server gives a same-user connection every permission and takes `Marlotte-Caller` as asserted identity (default `person:owner`). This is the K6 gap. Identity must be authenticated and authority scoped. The legacy `job` kind grants nothing by itself.

`dispatch` checks in this order: the operation exists, the caller holds its permission, the idempotency key, then the input. A caller without the permission gets `forbidden` whatever its input, so it learns nothing about the input's shape.

Today successful calls store receipts for 90 days, replay returns the original receipt and refusal recording is best effort. Pre-dispatch errors have no receipt. K5 requires receipts for consequential mutations, access and authenticated refusals, with bounded refusal traffic. Ordinary reads need no durable receipt.

## Reports

A report is what someone sends about Marlotte: a note, and the diagnostics a Report key gathers ([DECISIONS.md](../DECISIONS.md), "Debugging from day one").

`reports.create` input:

| Field | Required | Meaning |
|---|---|---|
| `note` | no | What the person wrote. Blank lines at the start and end are dropped when it is saved, and the lines inside are kept as written |
| `build` | no | `{ version, channel, commit? }` of the Marlotte that sent it. `version` and `channel` are required when `build` is sent; `commit` is not. A report from no particular build, such as one sent from a terminal, leaves it out and stores none |
| `part` | no | `{ id, file, line }` of the part the Report key was pressed on. When sent, all three are required |
| `voyage` | no | `{ id, title }` of the Voyage in view. When sent, both are required |
| `screenshot` | no | `{ media_type, data }`, base64 PNG or JPEG. The first bytes of `data` must be those of `media_type` (PNG `89 50 4E 47 0D 0A 1A 0A`, JPEG `FF D8 FF`), else `bad_input` with `field` `screenshot.data` |
| `wire_events` | no | Recent wire events, JSON lines as text. Empty text attaches nothing |
| `fleet_log` | no | Engine log lines as text. Empty text attaches nothing |
| `attached` | no | Other Ship context the person chose to attach, `[{ kind, id, title? }]` |

A report has to say something: with no note (or a note of only blank lines), no `screenshot`, no `wire_events`, no `fleet_log` and no `attached`, `reports.create` is `bad_input` with `field` `note` and the message `Say what happened: give a note, or attach a screenshot, wire events, an Engine log or a ref.` Nothing is saved.

The result is `{ "report": 142, "message": "Saved as report 142 in Marlotte's Engine." }`. The feedback footer is design direction.

`reports.show` returns the fields above (`build` is null when the report was sent with none, and `build.commit` is null when it had no commit) plus `report`, `created_at`, `sent_by` (the caller), `expired` (false) and `attachments`: each with `kind`, `media_type`, `bytes`, `path` and `pruned`, set to `{ at, note }` once retention removed it. `path` is absolute and readable on this Mac while `pruned` is null. The Engine returns the path, never the bytes.

`reports.list` takes `limit` (default 50, at most 1000; a value outside 1 to 1000 is `bad_input`), `before` (a report number, for paging) and `channel`. Each row has `report`, `created_at`, `channel`, `version`, `sent_by`, `summary`, `has_screenshot`, `expired` and `note`. `summary` is the note's first line that is not blank, cut to 120 characters on a character boundary and ending in `…` when it was cut; the note itself is kept whole. `channel` and `version` are null for a report sent with no build. A removed report's row has `channel`, `version`, `sent_by` and `summary` null, `has_screenshot` false, `expired` true and `note` set to the one-line note retention left (below), so a list needs no `reports.show` call to say what happened to it. `note` is null for a report still kept.

The result is `{ reports, next_before }`. `next_before` is the number to send as `before` for the next page, or null when no older report matches `channel`. The Engine reads one row more than `limit` to know, so a page that ends exactly at the oldest report has no next page.

### Retention

| Setting | Default | Rule |
|---|---|---|
| `retention.attachments_max_bytes` | 2147483648 (2 GB) | Past it, the oldest reports' screenshots and logs are removed, oldest first, until the total is under the limit |
| `retention.report_max_age_days` | 90 | A report older than this is removed whole. In the crew-messaging build, only a [resolved](#open-and-resolved-reports) one is, this long after it was last resolved |

`settings.get` returns `{ settings: [{ key, value, default }] }`. `settings.set { key, value }` changes one setting. `value` is a whole number from 1, and `retention.report_max_age_days` takes at most 36500; anything else is `bad_input` with `field` `value`, and a key the Engine does not have is `bad_input` with `field` `key`. The result is `{ key, value, previous }`, the same data as the `settings.changed` event.

The Engine sweeps after each `reports.create` and once an hour. The sweep also deletes events older than `retention.report_max_age_days`, oldest first. That is the only way events leave the log, and it is what gives a subscriber a gap. `settings.set` does not sweep, so a new limit applies from the next sweep. The sweep reads the time from the Engine's clock, which tests replace. A sweep that fails after a create is ignored: the report is saved and the hourly sweep tries again.

A removed attachment leaves `pruned: { at, note }`. A removed report keeps only its number, its dates and a one-line note, such as "Report 142 was removed on 10 Mar 2027 because it was older than 90 days." In the crew-messaging build it ends "because it was resolved more than 90 days ago." `reports.show 142` returns that note in `note`, with `expired: true`, `created_at` and `expired_at`, so a removed report never reads as one that never existed.

A sweep can get under the size limit partway through a report. A later sweep may then remove the rest of that report's attachments, and the report gets a second `report.pruned`.

### Open and resolved reports

Crew-messaging build only, at schema 11 and not approved for real data. A report is open until someone resolves it, and an open one never expires. The size limit still applies: past it, an open report can lose its screenshot and logs, never its note.

`reports.resolve { report, resolved }` needs an idempotency key. `resolved` true resolves the report and false opens it again. The owner's credential may call it, and the live [First mate](#first-mates-reads-and-pages) for a report it can read. It returns what holds now, `{ report, state, state_by, state_at }`: `state` is `open` or `resolved`, and `state_by` (`kind:id`) and `state_at` say who last changed it and when, null for a report nobody has resolved. Resolving one that is already resolved records nothing and names whoever resolved it, so two people who do it at once get the same answer. A removed report is `refused` with `reason` `report_removed`.

`reports.list` version 2 adds those three fields to each row, null for a removed report, and takes `state` to list only open or only resolved ones. `reports.show` version 2 adds them too. Version 1 of each answers as before. A call that names no version gets the newest.

## Voyage journal

A Voyage's journal is an append-only list of entries: the record of what was planned, assigned, decided, handed back, checked and accepted. The Engine keeps it in `fleet.sqlite` (schema 4 and later) for the Voyage's life. No operation, retention sweep or setting changes or removes an entry; the store refuses an update, a delete or an insert that would replace one. A correction is a new entry that `supersedes` the old one. [A-009](../amendments/A-009-voyage-journal.md) records these guarantees.

The Engine does not yet supervise this work. Every entry carries `trust: "asserted"`: the caller said it, and the caller's identity is asserted too (K6). Each entry also says how closely the Engine was involved, in `level`:

| `level` | Meaning |
|---|---|
| `external` | Done outside Marlotte, such as a terminal session, and written down afterwards |
| `recorded` | Done by Marlotte's crew and recorded as it happened |
| `supervised` | Run by the Engine itself. A caller cannot record it: `refused` with `reason` `supervised_is_engine_only` |

### `voyage.record`

Input, all fields at the top level; an unknown one is `bad_input`:

| Field | Required | Meaning |
|---|---|---|
| `voyage` | yes | The Voyage's slug: lowercase letters, digits and hyphens, at most 64, starting with a letter or digit |
| `kind` | yes | One of the entry kinds below |
| `body` | yes | The kind's body, below. An unknown field inside it is `bad_input` with `field` `body.<name>` |
| `level` | yes | `external` or `recorded` |
| `occurred_at` | no | RFC 3339 time it happened. Defaults to when the Engine recorded it |
| `supersedes` | no | The id of an earlier entry of the same Voyage and kind that this one replaces. An entry is replaced at most once |
| `ship` | no | Crew-messaging build only, and only for an `assignment`: the Ship whose [rules](#ship-rules) it follows. Kept beside the entry and never part of it |
| `refs` | no | Evidence, at most 32: `[{ kind, id, sha256? }]`. `kind` is `commit`, `branch`, `file`, `pr` or `url` |

The call must carry an `idempotency_key` (`marlotte call --idempotency-key`) of 1 to 128 printable ASCII characters with no spaces; without one, or with another, it is `bad_input` with `field` `idempotency_key`. The same caller sending the same key and call again gets the first result and nothing new is recorded. The same key with a different call is `refused` with `reason` `idempotency_key_reused`.

The result is `{ id, seq }`: `id` is `ve_<ulid>`, and `seq` is the entry's place in the whole journal, which only grows. In the crew-messaging build it also has `ship_restored`, the Ship's name, when a repeat put back a Ship that [going back to an older schema](recovery.md#back-to-9-or-10-keeps-the-records) had dropped from its assignment.

Entry kinds and their bodies (`?` marks an optional field; an optional list may be left out):

| `kind` | `body` |
|---|---|
| `voyage` | `{ title, goal?, status, scope? }`. `status` is `open`, `held`, `done` or `archived`. `scope` is `ship` (the default) or `mission:<slug>` |
| `plan` | `{ revision, steps: [{ id, title, outcome?, role?, needs?, status }] }`. `status` is `waiting`, `queued`, `running`, `done`, `failed` or `held`; `needs` lists step ids |
| `assignment` | `{ step, holder: { role, alias?, provider?, harness? }, worktree?, branch?, baseline? }` |
| `decision` | `{ question, options?, recommendation?, status, resolution?, source?, waiting_on? }`. `status` is `requested` or `resolved` |
| `handback` | `{ assignment, outcome, commits?, claims? }` |
| `verification` | `{ assignment, candidate, command, exit_code, run_by, independent }`. At least one of its `refs` must carry a `sha256`, which should be the run's log; else `bad_input` with `field` `refs`. The Engine checks only that one is there |
| `acceptance` | `{ assignment?, accepted_by, judgment, residual? }` |
| `handoff` | `{ from, in_flight?, next, questions? }`, at most 1 KB |
| `return` | `{ assignment, handback, reason }`: the handback was sent back without acceptance. Version 2 only; version 1 refuses it with `bad_input`, `field` `kind` |

Rules:

- A Voyage begins with its first `voyage` entry. Any other kind for a Voyage that has none is `not_found`. That first entry fixes the scope; a later `voyage` entry naming another scope is `bad_input` with `field` `body.scope`. The latest `voyage` entry gives the title, goal and status.
- `assignment` in a `handback`, `verification`, `acceptance` or `return` must be the id of an `assignment` entry of the same Voyage, else `bad_input` with `field` `body.assignment`.
- An entry is superseded at most once; supersede the newest in its chain. A second is `refused` with reason `already_superseded`, and `details.successor` names the entry that superseded it. A repeat of the first supersede with its own key still gets its first result.
- `handback` in a `return` must be the id of a `handback` of that assignment that nothing superseded, else `bad_input` with `field` `body.handback`. An assignment with an `acceptance` that nothing superseded cannot be returned: `refused` with `reason` `already_accepted`. Any live handback of the assignment may be returned, not only the newest. A `return` may be superseded only by another `return` naming the same assignment and handback, which replaces its reason; one naming another is `bad_input` with `field` `body.assignment` or `body.handback`. A return cannot be withdrawn. An assignment stays open until an `acceptance` names it.
- The whole input may be at most 4096 bytes, and a `handoff` body at most 1024: `too_large`. Refer to longer evidence with `refs`.
- A ref's `id` is 1 to 1024 characters, with no space at either end and no control characters. `sha256`, when given, is 64 lowercase hex digits; the Engine stores it and does not read the file.
- A ref that names a path on this Mac may not point into a provider's private store: `~/.claude`, `~/.codex`, `$CLAUDE_CONFIG_DIR` or `$CODEX_HOME`. That is `refused` with `reason` `provider_store`. A `file` ref is a path. So is a `file:` URL in a ref of any kind (`file:///path`, `file://localhost/path` or `file:/path`, percent-decoded), and any other ref whose `id` starts with `/` or `~`. The Engine follows symlinks before it works out `..`, compares names without case, and also compares each folder's identity with the stores', which finds a store reached through a firmlink such as `/System/Volumes/Data`.
- An `id` starting with `$`, in a ref of any kind, a path with `~user`, a relative path with `..`, a `file:` URL for another host or without an absolute path, and bad percent-encoding are `bad_input`.
- Two things the check cannot see. A hard link to a single file inside a store looks like any other file. And `$CLAUDE_CONFIG_DIR` and `$CODEX_HOME` are read from the Engine's own environment, so a store a provider was pointed at only in a shell's environment is known by its default place alone.

Each recorded entry emits `voyage.recorded`: version 2 of the event for a `return`, version 1 for every other kind.

### Reading the journal

`voyage.entries { voyage, kind?, key?, after?, limit? }` returns `{ entries, next_after? }`, oldest first. Version 2 adds `return`; version 1 leaves those entries out, and a version 1 `kind` of `return` is `bad_input` with `field` `kind`. `after` is a `seq`; `limit` is 100 by default, 1 to 500. `next_after` is there when more entries may follow. An unknown Voyage is `not_found`. Each entry:

`{ id, seq, voyage, kind, body, level, trust, caller, occurred_at, recorded_at, supersedes?, refs?, key }`

`caller` is `kind:id`. `key` is the idempotency key it was recorded with, so a caller can find its own entry after an unknown outcome with `voyage.entries { voyage, key }` before it tries again. Keys are per caller, so `key` finds only an entry the calling caller wrote; another caller's key finds nothing.

In a crew build a Voyage writer is the particular binding, even when the displayed role stays the same. An authenticated owner and an ordinary socket caller displaying `person:owner` also have separate keys. Earlier entries without proof of the writer remain visible in normal history. A keyed read always omits entries with ambiguous old labels. A retry can return the original cached reply. Once that reply is unavailable the retry is refused with `writer_unverified`. Inspect the history before deciding whether new work is needed. A narrative uses the role-wide rule below.

`voyage.list { scope? }` returns `{ voyages }`, most recently recorded first. Each is a summary:

`{ voyage, scope, title, goal?, status, level, entries, through, last_recorded_at, started?, waiting? }`

`level` is the lowest of its entries' levels, `entries` how many there are, and `through` the highest `seq`. `started` is true once any `assignment` has been recorded. `waiting` counts the live decisions still `requested` with `waiting_on` `owner`. Both were added without a new version: an Engine from before them leaves them out, and a client reads a missing field as unknown, never as `false` or 0.

### `voyage.brief`

`voyage.brief { voyage }` folds the journal into what a person or agent needs to pick the Voyage up, in at most 8192 bytes of JSON. Superseded entries are left out.

| Field | What |
|---|---|
| `voyage` | The summary above |
| `plan?` | `{ entry, revision, steps }`: the plan with the highest revision |
| `assignments` | Open assignments, newest first, at most 8: those with no `acceptance`. A returned assignment stays open. Each `{ entry, step, holder, branch?, baseline?, level, last_kind, last_recorded_at }`, where `last_*` is the newest entry about it. In version 1 that is the newest of the kinds version 1 knows, so never a `return` |
| `decisions` | Decisions still `requested`, newest first, at most 8: `{ entry, question, recommendation?, waiting_on? }` |
| `handbacks` | The newest 5 handbacks: `{ entry, assignment, outcome, refs, checks, returned? }`, with up to 4 refs and up to 3 `checks` from verifications of the same assignment, each `{ entry, run_by, exit_code, independent }`. `returned`, `{ entry, reason }`, is the newest `return` of this handback, in both versions |
| `handoff?` | The newest handoff: `{ entry, caller, recorded_at, from, in_flight, next, questions }` |
| `omitted` | `{ steps, assignments, decisions, handbacks }`: how many the brief left out |

Version 3 adds `underway`: one row per open assignment in `assignments`, in the same order, while the Voyage's status is `open` or `held`; empty otherwise. Each row is `{ assignment, voyage, voyage_title, step, step_title?, role, state, since, waiting_on? }`. `state` is the first of these that holds:

| `state` | When | `since` |
|---|---|---|
| `failed`, `held` | The current plan has the step at that status | The oldest plan in the unbroken run of plans with the step at that status |
| `finished` | A live `handback` of the assignment has no `return` | That handback's `recorded_at` |
| `blocked` | A step in the step's `needs` is not met. A need is met only when the current plan has it `done` and a live `acceptance` names an assignment for it. `waiting_on` lists the unmet ids | The start of the unbroken run, over plans and acceptances, in which a need has been unmet |
| `running` | Otherwise | The newest of the assignment's `recorded_at` and its latest `return`'s |

`since` is always an Engine `recorded_at`, never a client's clock. For `failed`, `held` and `blocked` it is never earlier than the assignment: a run that began before the step was assigned counts from the assignment's `recorded_at`. A run that breaks and resumes starts again. The rows count toward the 8 KB: the rest of the brief is fitted in what they leave, and a row whose assignment the fit leaves out goes with it and gives its room back.

Text in a brief is cut on a character boundary and ends in `…`: titles and branches at 120 characters, questions, goals and outcomes at 280, names, labels and the handoff's `caller` at 80. When the brief is still over 8 KB, the section furthest over its share loses an item, counted in `omitted`, until it fits: the plan its last step, the others their oldest item. `voyage.entries` always has the whole entry.

The desktop journal view reads `voyage.list` and `voyage.brief` at version 1, `voyage.entries` at version 2, and the event stream as `app:observer`, with `voyage.read` and `events.read` only. It writes when the owner answers, accepts, sends back, closes a Voyage or opens one again. For the first three: `voyage.record` version 2 as `person:owner`, at level `recorded`, of a resolved `decision` that supersedes the requested one, an `acceptance`, or a `return` of the handback it showed, with an idempotency key it stores before it sends. An acceptance or a return applies only to the handback the owner was shown. If a newer live handback has arrived, that handback was sent back, the owner's own acceptance already covers it, or for a return a live `acceptance` names the assignment, it records nothing and says so. An answer to a decision that names a plan is checked against that plan first, as described below. It reads a return refused with `reason` `already_accepted`, or `bad_input` with `field` `body.handback`, the same way. An unknown outcome is looked up with `voyage.entries { voyage, key }` version 2 as `person:owner` before anything is sent again. An answer that can't be stored isn't sent, and the view says so. When how a send ended can't be stored, it is stored on a later refresh. An action the restart finds still being sent is never sent by itself, whether or not its send began. It is looked up by its key, and if it isn't found the view says it wasn't recorded and gives the owner's words back. One not yet sent because the Engine was away still goes when the Engine answers. An action that wasn't recorded is kept with its words over any number of restarts, until it is pressed again, it is found, or its question or handback is no longer open. Pressed again with the same words, it goes under the same key, so the Engine records it once. With different words it takes a new key, after the earlier one is looked up. If an acceptance or a send-back that was cut off reaches the journal between that lookup and the new send, both are recorded, because the Engine takes a second acceptance or return. It refuses a second answer to a decision. An Engine without `voyage.entries` version 2 answers `unknown_op`, and the view, before it has read a journal, says the Engine is too old for it. The caller is asserted, not authenticated. Today a same-user socket grants every permission (K6), so this is the client's discipline, not yet the Engine's.

The owner closes a Voyage with a `voyage` entry that supersedes the live one, with its title and goal unchanged and `status` `done`, and opens a closed one again the same way with `open`. It is recorded as `person:owner` at level `recorded` through `voyage.record` version 2. Before closing, the desktop reads the whole journal again. It records nothing when an entry came after what was on show, when a step isn't accepted, or when a question waits for the owner. Open follow-ups don't stop it. The page names them before the press. The key comes from the superseded entry, so a press whose outcome is unknown can be made again and is recorded once, and it isn't stored. If something else superseded that entry first, nothing is recorded and the page says it changed.

By a provisional convention, a decision that asks the owner about a plan names that `plan` entry's id in its `refs`, as `{ kind: "url", id: "ve_…" }`. This stretches what a `url` ref is for. No crew role should use it until it is settled, and a ref kind of its own would be a wire change. The desktop checks it, not the Engine:

| When the owner answers | What the desktop does |
|---|---|
| The named plan is in force: live, with the highest revision, then the newest | Sends the answer |
| Another plan has replaced it | Records nothing, and says the plan changed |
| The whole journal was read and has no entry with that `ve_` id | Records nothing, and says the plan can't be found |
| The journal is too long to read whole | Records nothing, and says it couldn't check. This holds for every answer, whether or not it names a plan |
| The refs name no entry, or a known one that isn't a plan | Checks no plan |

The check runs just before `voyage.record`, and the Engine doesn't repeat it. A plan that replaces the named one between the two doesn't stop the answer, which is then recorded. It answers the question about the revision it named, and is never approval of the newer plan: the view says the plan has changed since. An answer sent before it was found to be too late can still reach the journal, and so can an answer, acceptance or send-back cut off when the app stopped. Neither is sent again by itself, only looked up by its key, once on each refresh that reaches the Engine, until ten lookups haven't found it. While the journal then shows the question or handback settled, or a newer handback, it is looked up once more each time the journal changes, or what settled it does, the first time before the view says how it ended: recorded if it is found, and otherwise settled by someone else. One that is found but can't be stored as recorded is looked up again on the next refresh. One the Engine refused can't be recorded late, so its key isn't looked up. If the named plan comes back into force while the question is open, the owner can answer again. The earlier answer, if it was sent, is looked up once more before the new one goes, however often it was looked up before. If it was recorded, the new one is not sent.

An `acceptance` names an assignment, and a handback can still be recorded after it. The desktop therefore keeps, with its proof of the owner's press, what the press was for and which handback and step were on show. An entry counts as the owner's only when the Engine recorded it as `person:owner` with that press's key, words and target. The desktop calls only that handback accepted. A handback recorded later waits for the owner again. When the plan gives that step another title or outcome, the desktop shows both wordings and asks the owner to accept again. A `person:owner` acceptance with no proof of a press is shown as accepted, never as the owner's. One a crew member records with `accepted_by` naming the owner is shown as what that crew member says, and the result still waits. Neither takes the owner's own Accept away. Once a step is given out again, what was reported for it before is history: it can be read, but the desktop and First mate's tools count only the newer work, and the desktop neither accepts nor sends back the older. One limit: the proofs are lines in a private file of the app, so a program running as the same macOS user can add one, and it counts from the app's next start. An assignment once accepted still can't be returned, so the desktop offers no send-back there.

A handback's `file` refs ending `.png` or `.mp4` are listed with it as pictures and videos. The desktop opens one only while it is an ordinary file inside the configured repository, reached through no link, at most 16 MB, with the recorded SHA-256 and really a PNG or MP4, and at most 12 for each handback. Each is `ready`, `missing`, `changed` or `refused`, with a reason. The screen opens it by ticket, and the file is checked again in full. The branch or worktree a record names never widens where files are read from, so evidence in a worktree outside the repository is `refused`.

## Narratives

A narrative is the line the owner reads about the Ship or one Voyage: what First mate says is happening, in its own words. Narratives are in the crew-messaging build only, under the [local pilot contract](#crew-authority). A default build serves neither operation and answers both with `unknown_op`, so a client shows Home without the line. The crew build keeps every narrative in `fleet.sqlite` (schema 6) in the append-only `narratives` table; the store refuses an update, a delete or an insert that would replace one. Only the newest per subject is read.

Who may write and read: `narratives.record` needs `narrative.write`. The `first-mate` role holds it, never a provider, harness, session or key: any binding of that role writes, and a binding of another role is `forbidden`. The role is the one the Engine reads from the binding's registration, never a name the caller sends. A handoff binds the role again; the old binding is ended and refused `binding_ended`, and the new one writes with no new grant. The owner also holds it. An asserted caller never does, whatever id it gives, so `agent:first-mate@marlotte` sent as `MARLOTTE_CALLER` is `forbidden`: First mate writes with `marlotte call --binding <file>`, or with `MARLOTTE_BINDING_FILE` set. A narrative records its caller, `agent:first-mate@<ship>` for the role, and in the store the binding that wrote it. Which narrative is newest and whether it is stale never depend on the binding: one written before a handoff stays the newest until the next is written. Idempotency keys are the role's, so a key reused with the same input across a handoff returns the first narrative under a new receipt for the new binding. `narratives.latest` needs `voyage.read`, which every binding holds.

### `narratives.record`

`narratives.record { subject, title?, line, next?, basis_seq, plan_revision? }` needs `narrative.write` and an idempotency key, and returns `{ id, seq }`.

| Field | Rule |
|---|---|
| `subject` | `ship`, or `voyage:<slug>` for a Voyage that exists (else `not_found`) |
| `title` | The Ship only, 1 to 80 characters. The Ship's first narrative needs one; a later one without it keeps the last title |
| `line` | 1 to 200 characters, not only spaces. The only prose, and the only part that can go stale |
| `next` | `{ voyage, step }`: a pointer to the step to pick up next. For a Voyage subject it must be that Voyage. The step must be in the Voyage's current plan |
| `basis_seq` | The journal `seq` the writer read up to. It must be no higher than the journal's newest and no lower than the subject's newest narrative's, else `stale_revision` with `current_revision` the journal's newest `seq` |
| `plan_revision` | Required for a Voyage, refused for the Ship. It must equal the Voyage's current plan revision, else `stale_revision` with `current_revision` that revision. A Voyage with no plan is `bad_input` |

A wrong shape is `bad_input` naming the field. The same key and input return the first narrative; the same key with another input is `refused` with `reason` `idempotency_key_reused`. Each recorded narrative emits `narrative.recorded`.

### `narratives.latest`

`narratives.latest { subject }` returns `{ narrative, stale, next }`, each null when there is none.

- `narrative` is `{ id, seq, subject, title?, line, basis_seq, plan_revision?, caller, recorded_at }`. For the Ship, `title` is the newest title given.
- `stale` is the first milestone in the journal after `basis_seq`, as `{ kind, entry, step?, voyage, recorded_at }`, or null while there is none. For the Ship every Voyage counts. Milestones are live entries only: a plan with a higher revision than the narrative's (for the Ship, any plan), an `acceptance`, a `return`, a `decision` resolved, and a `decision` requested with `waiting_on` `owner`. `step` is set for an acceptance and a return.
- `next` is the narrative's pointer while that step is still `waiting` or `queued` in the current plan and no live assignment names it; otherwise null.

## Pages

A Page is a document the owner or First mate writes in a Ship. Pages are built on a branch, in the crew-messaging build only, and are not approved for real data: no amendment yet covers their operations or schemas 9 and 11. A default build serves none of the operations and answers each with `unknown_op`.

Who may call:

| Caller | `pages.list`, `pages.arrange` | `pages.read` | `pages.save` |
|---|---|---|---|
| The owner's credential | Any Ship | Any revision | Every change |
| The live [First mate](#first-mates-reads-and-pages) of the Ship | Its Ship | Any revision in its Ship | `create`, `edit` and `restore` in its Ship. A `share` is `forbidden`, `reason` `owner_only` |
| Another crew member's binding | `forbidden` | Only the exact revision the owner shared with it, which it must name. Anything else is `not_found` | `forbidden` |
| An asserted caller | `forbidden` | `forbidden` | `forbidden` |

A draft the owner has not saved is not in the Engine, so no crew member can read it.

### `pages.save`

`pages.save { ship, change }` needs an idempotency key and returns `{ id, page, revision, conflict? }`. `change` is one of:

| `kind` | Fields | Outcome |
|---|---|---|
| `create` | `title`, `paragraphs` (texts) | A new Page at revision 1 |
| `edit` | `page`, `base`, `title`, `paragraphs` as `{ id?, text }` | The next revision. A paragraph kept from the base sends its `id` |
| `restore` | `page`, `base`, `revision` | The next revision, holding what `revision` held |
| `share` | `page`, `base`, `reader` as `{ binding, epoch }`, `allow` | Shares revision `base` with one binding, or withdraws it. Later revisions are not shared |

- `base` is the revision the writer started from. When the Page has moved past it, an `edit` or `restore` saves no revision. The reply is `ok` with `conflict` `{ base, current, proposed }`, both texts whole, and `revision` the current one. Check for `conflict` before treating a save as saved. The store keeps the reply, so neither text is lost.
- The Engine records who saved each revision, from the caller's credential: `person:owner` or `agent:first-mate@<ship>`. First mate's stale save conflicts as the owner's does.
- The same key and input return the first reply, also after a restart. A key belongs to its writer: another writer that sends it is `refused` with `reason` `idempotency_key_reused`. The same key with another input is `refused` with `reason` `idempotency_key_reused`. After a lost reply, send the same call with the same key.
- A Page holds at most 256 paragraphs, 256 title characters and 64 KiB, else `too_large`.
- Saving emits no event.

### `pages.read`

`pages.read { ship, page, revision? }` returns `{ ship, page, revision, title, paragraphs }`, each paragraph `{ id, text }`. Version 2 adds `saved_by`, as `kind:id`, and `saved_at` for that revision.

### `pages.list`

`pages.list { ship, limit?, before? }` returns `{ pages, next_before }`. Each row is `{ page, title, revision, saved_at }` at the Page's newest revision, without its text. Version 2 adds `saved_by`. `limit` is 1 to 1000, 50 by default.

Rows are in the order of their ids, newest first, which an edit never changes. To read on, send `next_before` as `before`; it is null when no Page follows.

Version 3 adds `arrangement` to each row and leaves archived Pages out. `archived` asks for them: `hide` (the default), `include` or `only`. `place` lists only the Pages that belong exactly there, so a Mission's list has none of its Voyages' Pages. Versions 1 and 2 keep listing archived Pages, unmarked. `pages.read` version 3 adds the Page's `arrangement` now, whichever revision is read, and null for a crew member the owner shared one revision with.

### `pages.arrange`

`pages.arrange { ship, page, base, change }` needs an idempotency key and returns `{ id, page, arrangement, conflict? }`.

- An `arrangement` is `{ number, place, archived, by, at }`. `place` is `{ kind: "ship" }`, `{ kind: "mission", id }` or `{ kind: "voyage", id }`. A Page nobody has moved or archived is at `number` 0, belongs to its Ship, and has `by` and `at` null.
- `change` is `{ kind: "move", place }`, `{ kind: "archive" }` or `{ kind: "unarchive" }`. Each makes the next number and is kept with who made it and when. None touches the Page's text or revisions, and an archived Page still reads and saves.
- `base` is the `number` the change was made from. When the Page has moved past it, nothing changes, and the reply is `ok` with the current `arrangement` and `conflict` `{ base, proposed }`. A change to what already holds records nothing.
- A Voyage that does not exist, or a Mission no Voyage names in its `scope`, is `not_found`. One of another Ship is `refused` with `reason` `other_ship`.
- The journal records no Ship for a Voyage. The Engine knows one from the crew member who wrote the Voyage's record, or from an assignment that names a Ship. A Voyage with neither, such as one only the owner wrote, can be used by any Ship.

## Looks

How a Ship and each of its Voyages is drawn, when someone chose it. Same build, schema and callers as `pages.arrange`. With none saved, the app draws from the id.

- `looks.set { ship, voyage?, base, look }` needs an idempotency key. Without `voyage` it is the Ship's own. `look` null clears the choice, and must be sent. It returns `{ id, saved, conflict? }`. `saved` is `{ voyage, number, look, by, at }` as it holds now. A stale `base` changes nothing and returns `conflict` `{ base, proposed }`.
- `looks.list { ship, limit?, after? }` returns `{ looks, next_after }`: the Ship's own first, with `voyage` null, then its Voyages' by slug. One that was cleared is listed with a null `look`. `limit` is 1 to 1000, 200 by default.
- A look is `{ v, parts }`. `v` is the artwork's version, from 1. `parts` holds 1 to 32 named parts, such as `world`, `scene`, `vessel` and `crew`, each `{ choice, locked }`. A `choice` is a text, a set of named texts, or a list of at most 32 such sets. A look is at most 4 KiB as JSON, else `too_large`.
- The Engine checks that shape and size and reads no name or value in it, so new artwork needs no new Engine.

## Layouts

How a Voyage's overview is arranged, when someone arranged it. Same build, schema and callers as `pages.arrange`. A layout holds only names and gives no access: what each block shows is read with the usual calls, as the reader.

- `layouts.set { ship, voyage?, base, layout }` needs an idempotency key. Without `voyage` it is the layout new Voyages in the Ship start from. `layout` null returns to the default, and must be sent. It returns `{ id, saved, conflict? }`. `saved` is `{ voyage, number, layout, by, at }` as it holds now. A stale `base` changes nothing and returns `conflict` `{ base, proposed }`.
- `layouts.list { ship, voyage?, limit?, after? }` returns `{ layouts, next_after }`: the Ship's own first, with `voyage` null, then its Voyages' by slug. With `voyage` it is the Ship's own and that one's. One that went back to the default is listed with a null `layout`. `limit` is 1 to 100, 20 by default.
- A layout is `{ v, blocks }`. `v` is the arrangement's version, from 1. `blocks` holds at most 32, each `{ id, kind, shows, column, order, width, height }` with an `id` of its own. `shows` names what the block shows, each a text or a list of texts, such as `{ page, paragraphs: [...] }`. The four numbers are whole, 0 to 9999, in the app's own units. An id, kind or name is 1 to 64 letters, digits, hyphens or underscores, and a value 1 to 256 bytes. A layout is at most 16 KiB.
- The Engine checks that shape and size and reads no name or value in it, so a new kind of block needs no new Engine. A block may name something that is gone or that the reader can't open: the app shows that in the block.
- The Engine copies nothing into a new Voyage. The app uses the Voyage's layout, or the Ship's, or its own.

## Ship decisions

What the owner has decided for a Ship, recorded once. Rules and plans point to it by name and revision. Same build, schema and approval as [Ship rules](#ship-rules), and the same callers: the owner's credential, or a binding in that Ship. No event is emitted.

| Operation | Who | Input and result |
|---|---|---|
| `decisions.save` | Owner | `{ ship, decision, base, from, replaces? }`. `base` is 0 for a new decision. Returns a record |
| `decisions.draft` | Crew, with `voyage.write` | `{ ship, decision, base, question, words, asked_in?, replaces? }`. Returns `{ draft, proposes, drafted_by, drafted_at }`. It is not a decision |
| `decisions.confirm` | Owner | `{ ship, draft }`. Saves exactly what was drafted. Returns a record |
| `decisions.list` | Owner, or `voyage.read` | `{ ship, after? }`. The latest revision of each decision that nothing has replaced, by name, 50 at a time: `{ decisions, unreadable?, next_after }`. `unreadable` names, as `{ decision, revision }`, any whose stored record is damaged |
| `decisions.read` | Owner, or `voyage.read` | `{ ship, decision, revision? }`. Any revision, replaced or not. Returns a record |
| `decisions.drafts` | Owner, or `voyage.read` | `{ ship, before? }`. Drafts waiting for the owner, newest first, 50 at a time: `{ drafts, next_before }` |

- A record is `{ decision, latest, replaced_by?, followed_by, followers }`. `decision` is `{ decision, revision, question, words, asked_in?, replaces?, draft?, decided_at }`. `question` and `words` are 1 to 4,096 bytes each and read back byte for byte.
- `from` is `{ kind: "owner", question, words, asked_in? }`, or `{ kind: "voyage", entry }` for a current resolved decision entry recorded with the owner's credential, whose question and resolution the Engine copies. `asked_in` is the id of a decision entry in a Voyage the caller may read, and is returned as `{ voyage, entry }`. A role without `voyage.read` on that Voyage gets the decision without `asked_in`, and naming such an entry is `not_found`, as for an id that does not exist. An entry and those it supersedes or that supersede it ask one question, which has one decision in a Ship, replaced or not. Another is `refused`, `already_recorded`, naming the one in force, unless it `replaces` that one.
- `replaces` is `{ decision, revision }`, another decision of this Ship at its latest revision. That one can then change no more, and saving it is `refused`, `replaced`, with its `successor`. Earlier revisions and replaced decisions stay readable.
- `followed_by` lists each rule in force, and each plan of an assignment nothing has replaced, as `{ kind, name, follows, behind }`. It includes those that follow a decision this one replaced. `behind` is true for one on an earlier revision or a replaced decision. Those come first, at most 200, and `followers` counts all. The Engine changes none of them.
- A draft stops being listed, and can't be confirmed, once its decision has moved past its `base`.
- Refusals carry a `reason`: `stale_revision`, `replaced`, `already_recorded`, `not_the_owners_decision`, `not_a_draft`.

## Ship rules

A Ship's rules, and whether an assignment's exact work meets those that apply. In the crew-messaging build only, at schema 10, and not approved for real data: the [draft amendment](../amendments/draft-ship-rules.md) lists what the owner must settle. A default build answers each with `unknown_op`. The Engine runs no check, reads no file and blocks nothing yet: it reports.

Every call needs the owner's credential or a binding in that Ship. Another Ship's role and an asserted caller get `forbidden`.

| Operation | Who | Input and result |
|---|---|---|
| `rules.save` | Owner | `{ ship, rule, base, statement, source, areas, held_by, standing }`. `base` is 0 for a new rule. Returns the rule with the owner's `words`, read from its decision |
| `rules.list` | Owner, or `voyage.read` | `{ ship, assignment? }`. With an assignment, only the rules that apply, and its plan |
| `rules.plan` | `assignments.manage`, never the holder. A change is the owner's | `{ ship, assignment, base, does, areas, reviewer, follows? }`. `assignment` is a journal entry that names this Ship. Its holder and `reviewer` are registered roles |
| `rules.submit` | The holder, with `voyage.write` | `{ ship, assignment, work: { on, parts } }`. A part is `{ name, was?, before?, after?, mode? }`, contents as SHA-256 and `mode` as `{ before, after }`, such as `100755`. `parts` holds at most 10,000, and is empty only with `changed_nothing: true`. `on` is lowercase letters, digits and hyphens, such as a whole commit id. Returns `{ work }` |
| `rules.answer` | The role the rule names, with `voyage.write`, or the owner. Never a role that did any of the work | `{ ship, assignment, rule, revision, work, outcome, evidence }`. `outcome` is `holds`, `broken` or `not_run`, or `does_not_apply` or `applies` for an uncertain rule |
| `rules.ready` | Owner, or `voyage.read` | `{ ship, assignment, work? }`. Returns `{ ready, needs, plan_revision, work, reported, rules }`. Give `work` to ask about exactly what you are about to use |

- `source`, and each of a plan's `follows`, at most 64, is `{ decision, revision }`: a [decision](#ship-decisions) of this Ship at its latest revision, or one the rule or plan already follows. Neither keeps a copy of the words.
- `held_by` is `{ kind: "program", role, command, check }`, `{ kind: "reviewer", role }` or `{ kind: "nothing" }`. The role it names answers. It must be registered. Where it names none, or one that did any of the work, the plan's `reviewer` does, so a rule never waits for the owner to check work. A role did some of the work if it presented one of the same changes under any assignment, or presented work under this one or one it replaced. `rules.ready` gives the role as `answerer`, or null when everyone named did some: replace the assignment and name another reviewer. A program rule takes only `evidence` of kind `ran` with the same `check`, even from the owner.
- `reported` lists what the Engine was only told, as `{ what, reported_by }`: `items`, `base`, and `run of <rule>`. Show it wherever `ready` is shown.
- An assignment is planned only in the Ship its `ship` names. For a bound role the Engine fills in that role's Ship, and for a replacement the earlier one's. Naming another is `refused`, `other_ship`.
- An assignment that replaces a planned one keeps that plan's `does` and `follows` and stays inside its `areas`, unless the owner plans it. The replaced one is never ready and takes no work or answers.
- `standing` is `watching`, `enforced` or `retired`. A watching rule is shown and blocks nothing.
- Every assignment also carries `only-the-plan`, answered by the plan's `reviewer`. A `broken` to it follows the same `does`. A yes also needs the plan to follow the same decisions.
- An area covers itself and everything under it, in any case. A new or moved item, or a name outside ASCII, brings in every rule, with `uncertain` set where the area does not show that it applies. For such a rule the plan's `reviewer` may answer `does_not_apply`, and take it back with `applies`.
- A rule's `state` is `holds`, `broken`, `stale`, `unanswered` or `does_not_apply`. A yes counts only from a role this assignment asks, or the owner. A `broken` counts for the same work under every assignment until whoever said it answers `holds`, or the owner answers. Where its giver has since done some of the work, a later answer from the role asked now ends it. A failed run stands for that exact work until a later run passes, whatever a reviewer answers. All answers are kept. `why` is what the deciding answer saw, and `earlier` every other `broken` to the same question, newest first. `needs` says in plain words what is missing. Ready is not accepted.
- Refusals carry a `reason`: `stale_revision`, `needs_plan`, `own_work`, `not_the_holder`, `not_yours_to_answer`, `needs_the_program`, `check_changed`, `nothing_proved`, `work_changed`, `holder_unregistered`, `role_unregistered`, `needs_ship`, `other_ship`, `replaced`, `scope_is_settled`, `changed_something`, `escalation_requires_owner`.
- No event is emitted.

## Events

Every change the Engine makes is an event in one ordered log.

```json
{ "id": "ev_01JF3K…", "cursor": "c_000000000000001f", "at": "2026-12-10T21:04:11Z", "type": "report.created", "v": 1, "voyage": null, "data": { … } }
```

| Field | Meaning |
|---|---|
| `id` | Stable. A replayed event keeps its id; clients drop an id they have seen |
| `cursor` | Opaque: store it and send it back. Never parse or compare it |
| `at` | RFC 3339, UTC |
| `type` | A singular noun and a past verb |
| `v` | The version of that type's `data` |
| `voyage` | The Voyage it belongs to, as a reference `{ kind, id, title? }`, or null |
| `data` | The payload. Envelope fields never sit beside it |

### Reading events

`events.since { cursor?, limit? }` returns `{ events, next_cursor, gap? }`. With no cursor it starts at the oldest event kept. `limit` is 500 by default and at most 5000; a value outside 1 to 5000 is `bad_input`. A cursor that is not in the Engine's form, or is past the newest event, is `bad_input` with `field` `cursor`. A typed incompatible-cursor refusal remains proposed (K7). Engine identity remains open (K8).

`next_cursor` is the cursor of the last event on the page. On an empty page it is the cursor that was sent, or `resume_cursor` after a gap (with no cursor sent, the cursor just before the oldest event kept), so a client can always send it back.

The stream is a WebSocket. It needs `events.read`, as `events.since` does:

```http
GET /v1/events?cursor=c_000000000000001f
Upgrade: websocket
```

The Engine sends every event after the cursor in order, then live events as they happen. Each message is one event envelope, or a control message.

The Engine refuses to open a stream with the error shape above: 400 `bad_input` for a bad cursor or `?voyage=`, 403 `forbidden` without `events.read`. Once open, the Engine closes it with:

| Close code | Reason | When |
|---|---|---|
| 1013 | "This stream fell behind; resume from your last cursor." | More than 256 live events waited for this subscriber |
| 1001 | "The Engine is stopping; resume from your last cursor." | The Engine is shutting down |

Either way, open a new stream from the last cursor seen. Replay sends what was missed, with the same ids.

When retention has removed events after the cursor, the Engine sends this first, then continues from `resume_cursor`:

```json
{ "type": "subscription.gap", "data": { "missed_from": "c_…", "resume_cursor": "c_…", "state": { "reports": { "latest": 142, "count": 97 } } } }
```

`missed_from` is the cursor the client sent. `resume_cursor` is the cursor of the last event retention removed, and replay continues after it. A cursor at or after that event gets no gap. A control message has no `id` and is never replayed. `state` is the current state of what the subscription covers, enough to redraw without replaying:

| Subscription | `state` |
|---|---|
| Engine-wide | `{ reports: { latest, count } }` |
| One Voyage (`?voyage=…`, proposal only) | `{ runs: [{ run, status, started_at?, output: [{ seq, check, result, text }] }], steps: [{ step, status, assignee?, depends_on }], presence?: { role, state, tracking, on, last_seen } }`. `output` holds only lines the Engine still keeps |

### Event types

The Engine emits these now:

| Type | `data` |
|---|---|
| `report.created` | `{ report, build, sent_by, summary, has_screenshot }`. `build` is null for a report sent with none. `summary` is the note's first line, cut as in `reports.list`. `has_screenshot` reads false for an event saved before the field existed |
| `report.pruned` | `{ report, attachments: [kind], note }` |
| `report.expired` | `{ report, note }` |
| `settings.changed` | `{ key, value, previous }`. Not emitted when the value is set to what it already is |
| `voyage.recorded` | `{ entry, seq, voyage, kind, level, caller }`. The envelope's `voyage` is `{ kind: "voyage", id: <slug> }`. Read the entry with `voyage.entries`. Version 2, the same shape, is sent only for a `return`, the kind version 1 does not have |
| `narrative.recorded` | `{ narrative, seq, subject, basis_seq, caller }`. For a Voyage subject the envelope's `voyage` names it. Read it with `narratives.latest` |

### Proposed Voyage events

These are fixture examples from the [Voyage study](../design/voyage-slice-scope.md). They are outside the implemented protocol.

| Type | `data` |
|---|---|
| `run.accepted` | `{ run }` |
| `run.started` | `{ run, started_at }` |
| `run.output` | `{ run, seq, check, result, text }`; `result` is `running`, `ok` or `failed` |
| `run.unresolved` | `{ run }` |
| `run.finished` | `{ run, outcome, duration_ms, counts: { passed, failed, skipped } }`; `outcome` is `passed` or `failed` |
| `run.cancelled` | `{ run, by }` |
| `step.updated` | `{ step, status, assignee, depends_on }`; `status` is `waiting`, `queued`, `running`, `done`, `failed` or `held` |
| `evidence.recorded` | `{ evidence, step, revision }` |
| `approval.requested` | `{ approval, step, revision, sitting }` |
| `approval.recorded` | `{ approval, revision, by }` |
| `plan.revised` | `{ revision }` |
| `crew.presence` | `{ role, state, tracking, on, last_seen }`; `state` is `idle`, `working`, `waiting-for-you` or `offline` |

Approving is the operation `approvals.approve { approval, revision }`. A stale revision replies `stale_revision`; the recorded approval arrives as `approval.recorded`.

Conventions for every event:

- In event data and in results, a reference to anything (`approval`, `run`, `step`, `by`, `assignee`, `tracking[]`, `on`, `sitting`, `evidence`) is `{ kind, id, title? }`. A client draws `title`, or kind and id without one.
- In an operation's input, the thing acted on is its plain id, such as `approvals.approve { approval: "ap_…", revision }`.
- Times are RFC 3339 UTC. Durations are whole milliseconds, named `_ms`.
- Enumerated values are lowercase with hyphens.

<a id="the-network-listener-next-slice"></a>

## Proposed network listener

**Proposal only.** No network listener, pairing or grant is authorized here.

Design goal for future review is operation compatibility.

- **A second listener** on a TCP port, TLS only, with a certificate the Engine makes and keeps in the Keychain.
- **Pairing**: a device shows a code, the person confirms it on the Mac, and the Engine stores that device's public key with the permissions it grants. Pocket can be given `reports.read` and `events.read` alone.
- **Caller**: the listener resolves `{ kind, id, via: "network", device }` from the device's key and hands the same `dispatch` the same call. Permissions are checked there, as for the socket.
- **Bytes**: an `attachments.read` operation returns an attachment's bytes for clients that cannot read `path`.
- **Same routes**: `POST /v1/call` and `GET /v1/events`.

<a id="running-fleet"></a>

## Running the Engine

| Command | Does |
|---|---|
| `marlotte-fleetd` | Runs the Engine in the foreground |
| `marlotte-fleetd install` | Writes the login item and starts it through launchd |
| `marlotte-fleetd uninstall` | Stops it, and any Engine a client started on the same home, and removes the login item |
| `marlotte engine status` | Says whether the Engine runs, where, which build, and how full it is |
| `marlotte engine stop` | Stops the Engine on this Mac |
| `marlotte engine restart` | Stops the Engine and starts it again the way it had been started |

A client that finds no socket starts `marlotte-fleetd` itself: from beside its own binary, else from `PATH`. It waits until the Engine answers or its process ends, up to 30 seconds. An Engine still alive after that is left to finish, as it may be moving its store to a newer schema, and the client says it is still starting, never that it can't start. `engine restart` waits the same way. Two starts at once are safe: the second Engine finds the lock held and exits 0, and only the start whose Engine answers reports that it started one. When the Engine that held the lock was on its way out, the client starts one once more. If the Engine exits with a failure, or exits 0 having written `fleet.refused` after the start, the client reports the reason from `fleet.refused` at once. A home whose socket path would pass the 103 bytes macOS allows is refused before anything runs.

**Only an installed app runs on this Mac's own home.** On `~/Library/Application Support/Marlotte/Fleet/`, a client starts, and `install` installs, only a `marlotte-fleetd` inside an installed `Marlotte.app`: `Contents/MacOS/` with `Contents/Resources/build.json` beside it. `install` also refuses while `MARLOTTE_FLEET_HOME` is set, because the login item runs only that home. Both say to set `MARLOTTE_FLEET_HOME` to a disposable folder. This keeps a client from starting a binary `cargo` built on the daily home and its data. Running `marlotte-fleetd` directly, in the foreground, is not guarded. Connecting to an Engine that already runs is never refused.

`engine stop` and `engine restart` are local process control, not operations: no catalogue entry, no MCP tool and no socket call carries them, so they go through no dispatch, permission or receipt. They act as the macOS user who runs them, on the home that user's `MARLOTTE_FLEET_HOME` names. Stop sends `SIGTERM` to the `pid` that `fleet.status` returns and waits up to 10 seconds for `fleet.lock` to be free; an Engine that keeps the lock is an error, never a reason to start a second one. Once that `pid` is gone, a lock still held is another Engine's, which a start brought up in between.

The login item sets `KeepAlive` to `{ SuccessfulExit = false }`, so launchd restarts the Engine only after it fails. A second instance exits successfully when the lock is held. This avoids repeated launches. A clean stop lasts until login or the next client start.

**A store the Engine refuses keeps it down.** Before it moves `fleet.sqlite` to a newer schema, the Engine runs `PRAGMA integrity_check`, empties the store's log into the file, and copies the store with `VACUUM INTO` to `backups/fleet-schema<n>-<print>.sqlite.partial`, named for the file's content. It flushes the copy, checks its integrity and schema, takes `.partial` off its name and flushes the folder, so a run stopped partway leaves nothing under a backup's name. The next run on the same content replaces that `.partial` file and no other. Then it applies every pending migration in one transaction. If any step fails it changes nothing, removes a copy that failed its check, and keeps a good one. When a copy of the same content is already there, from an earlier start that was refused, the Engine checks that copy and uses it instead of making another; if it no longer checks out, the migration is `refused` and the copy is left as it is ([what to do](recovery.md#when-a-backup-no-longer-checks-out)). A refused migration names SQLite's message, never the migration's SQL. It refuses a store with a newer schema, and schema 3, which is kept for the qualified-read store ([A-005](../amendments/A-005-qualified-reads.md)), before it changes anything in it, its journal mode included. Each of these is `refused` with `reason` `migration_refused`, `schema_newer` or `schema_reserved`.

A schema number means one set of tables in every build. The default build stays at 4 and refuses a store at 5 or higher as `schema_newer`; `schema_reserved` is for a reserved number below a build's newest, which today is 3. Only the pilot, a build with `--cfg crew_messaging` under the [local pilot contract](#crew-authority), uses 1, 2, 4, 5, 6, 7. The local experimental build also includes provisional schema 8 for crew structure and provisional schema 9 for [Pages](#pages) and provisional schema 10 for [Ship decisions](#ship-decisions) and [rules](#ship-rules), both built on a branch and not approved for real data. Provisional schema 11, on a branch too, adds `page_arrangement`, `report_state`, `ship_look` and `voyage_layout`, each an append-only history with who and when, and changes no existing table. Schema 9 adds `page_version`, one row per revision with who saved it and when; `page_access`, each sharing decision; and `page_receipt`, each save's call and reply. All three are append-only and it changes no existing table. A-013 adds no schema and authorizes no migration. Schema 7 adds the [authority store](#crew-authority). Schema 6 adds the `narratives` table and a migration ledger, `schema_migrations { id, name, digest, applied_at }`, one row per migration applied: its number, its name and the SHA-256 of its SQL. It records no build. Migration 6 writes rows for the migrations already applied, then its own; each later migration writes its row in its own transaction. The pilot refuses a store above its newest schema as `schema_newer` before it reads the ledger. From schema 6 up to its newest, the ledger must record exactly the pilot's migrations up to the store's schema: a migration it does not have is `refused` with `reason` `schema_unknown_migration` and `migrations` listing their numbers; one missing, one it has with other SQL, or a store at 6 without a ledger, is `refused` with `reason` `schema_mismatch` and `migration` naming it. Each refusal leaves the file as it was. When the pilot is promoted, the default build applies the same migrations in the same order. At startup the pilot refuses any populated store below its current schema as `upgrade_required`, naming `marlotte-fleetd upgrade --home <home>`, the only way to that schema ([recovery.md](recovery.md)). It creates an empty store at its current schema directly. The Engine writes the reason to `fleet.refused` and exits 0, so the login item does not restart it into the same refusal and another backup. A client start reports that reason. Each client start tries the store again and is refused again, at the cost of an integrity check and, for a failed migration, a check of the copy it already has; it makes no new copy unless the store changed. The store opens again only once the cause is fixed, for example a new Engine or a repaired store. Any other failure to start exits 1, and launchd restarts it. See [A-009](../amendments/A-009-voyage-journal.md). To put a home back on its backup by hand, with no Engine running, follow [recovery.md](recovery.md).

**After an update, the new app restarts the Engine when its binary changed.** While both bundles exist, the updater compares the sha256 of each one's `Contents/MacOS/marlotte-fleetd`, since a Nightly does not bump `version`. If they differ, the new app on its first healthy launch restarts the Engine as `marlotte engine restart` does:

1. Read the `pid` from `fleet.status`, and the pid launchd runs `gui/<uid>/com.marlotte.fleet` as, from `launchctl print`.
2. If launchd's pid is not the status `pid`, check that a client could start the new binary on this home, as below. If it could not, refuse and stop nothing. This check cannot foresee a refusal the new Engine makes only once it runs, such as a newer schema; that Engine is left stopped and its reason is reported from `fleet.refused`. Otherwise send `SIGTERM` to the status `pid` and wait, bounded, for `fleet.lock` to be free.
3. If launchd's pid was the status `pid`, start it again with `launchctl kickstart`, and report the reason in `fleet.refused` if that Engine refuses to start. An Engine launchd is holding back (`state = spawn scheduled`), or another that holds the lock by then, is still starting, not a failed restart. Otherwise start it the way any client does, from beside the new binary.
4. Check that the Engine now answering has the pid this restart started and that its `fleetd_sha256` is the new binary's. A mismatch is reported, not hidden.

The rule follows who started the old Engine, because only that keeps it supervised. Kickstarting just because the job is loaded would start launchd's copy while a client-started Engine still answered, or leave a client-started one unsupervised; spawning one launchd ran would put the new Engine outside launchd's `KeepAlive`. launchd is asked only about this Mac's own home. Event streams close with 1001, and subscribers resume from their cursor. If the Engine can't be reached, nothing is stopped. Keeper isolation is a [future requirement](../contracts/fleet.md#keeper-and-recovery). Update recovery remains under investigation.

`GET /v1/health` answers `{ "ok": true }` while the Engine runs. It writes no receipt and needs no permission.

## The CLI

Wire names, persisted keys and executable names remain literal.

These CLI commands map to catalogue operations and local actions. Older clients can still use `fleet status`, `--fleet-log` and `--job` for `engine status`, `--engine-log` and `--session` respectively.

| Command | Operation |
|---|---|
| `marlotte reports send --note … --screenshot shot.png` | `reports.create` |
| `marlotte reports list` | `reports.list` |
| `marlotte reports show 142` | `reports.show` |
| `marlotte events follow [--cursor c_… \| --from-start]` | The WebSocket stream |
| `marlotte engine status` | `fleet.status` |
| `marlotte call <op> --input '{…}' [--idempotency-key KEY]` | Any operation. `--idempotency-key` sends the call's `idempotency_key`; `voyage.record` requires one |
| `marlotte build offer --name … [--title …] [--session …] [--no-publish]` | None: it builds a preview of the app and makes no Engine call (see [Build offer](#build-offer)) |

Output is written for people. `--json` prints the reply exactly as the API sent it, for agents.

### Exit status and failures

| Status | Meaning |
|---|---|
| 0 | `ok` is true, or `events follow` was stopped with Ctrl-C |
| 1 | An error reply, or the Engine refused the request before running it |
| 2 | The Engine could not be reached or started, or `events follow` lost its stream because the Engine stopped |
| 64 | The command was wrong and nothing was sent: an unknown flag, a missing or empty value, a report that says nothing, a `--caller` that is not `KIND:ID` |

Under `--json`, every failure is one object on stdout and stderr stays empty. An error reply or a refusal is printed as the Engine sent it. A failure that never reached the Engine is the same shape with a code only the CLI uses:

```json
{"ok":false,"error":{"code":"usage","message":"--caller must be KIND:ID, such as agent:8b03ffe6. KIND is person, agent, job, app or service."}}
```

| `error.code` | Where it comes from | Status |
|---|---|---|
| an Engine code, such as `not_found` | The Engine | 1 |
| `usage` | The CLI, CLI-only | 64 |
| `not_answering` | The CLI, CLI-only: the Engine accepts connections and gave no answer in 10 seconds to a call that changes nothing, or didn't open its event stream. `engine stop` and `engine restart` then stop and start nothing | 2 |
| `outcome_unknown` | The CLI, CLI-only: a call that can change something was sent and no answer came, in 10 seconds or because the connection broke. Whether it was done isn't known. Look before sending it again, or repeat it with the same `idempotency_key`. Not 2, which says nothing was sent | 1 |
| `unreachable` | The CLI, CLI-only: no home folder, the Engine not running and not startable, or the stream ended because the Engine stopped | 2 |
| `starting` | The CLI, CLI-only: the Engine was started and is alive, but did not answer within 30 seconds, or `engine status`, `engine stop` or `engine restart` found one that holds its lock and doesn't answer yet. It was left to finish | 2 |
| `failed` | The CLI, CLI-only: a step of `build offer` failed, such as cargo, `scripts/bundle-app` or `gh` | 1 |

`usage`, `unreachable`, `starting`, `not_answering`, `outcome_unknown` and `failed` are not in the API's error codes: the Engine never sends them. Without `--json`, the message is the only thing on stderr, after `Starting the Engine…` when a start took more than 3 seconds. `ok` is the first key of every failure object, the Engine's included.

When `events follow --json` ends because the Engine stopped, stderr stays empty and the `unreachable` error also carries `cursor`, the last cursor it read (or the one it started from), or null when a replay read nothing:

```json
{"ok":false,"error":{"code":"unreachable","message":"The Engine stopped, so the stream ended.","cursor":"c_000000000000002a"}}
```

Every message the CLI prints, the Engine's included, is plain text with no backticks. Where a command follows, it comes after a colon: `List them: marlotte call catalogue.list`.

A command that was wrong prints one sentence on stderr, with no usage block, and under `--json` the same sentence as the `usage` message. It says what to give or where to look, never clap's own words:

| Wrong | Says |
|---|---|
| `--limit abc` | `--limit must be a whole number, such as 20.` |
| `reports show abc` | `REPORT must be a report number, such as 142.` |
| `--build-version 1` alone | `--build-version needs --channel, such as --channel beta.` |
| `--commit ""` | `--commit can't be empty.` |
| `reports list --bogus` | `Unknown flag --bogus. See: marlotte reports list --help` |
| `reports lst` | `Unknown command lst. A similar subcommand exists: list. See: marlotte reports --help` |

`--help` and `--version` print as clap writes them. Each command's help ends with a "Global options" heading holding `--json` and `--caller`.

A `--caller` or `MARLOTTE_CALLER` that is not `KIND:ID` fails with status 64 before any call is made. An error that names an input field names the flag instead for typed commands when its sentence begins with the field, such as `--limit must be from 1 to 1000.`; `marlotte call` keeps the API's sentence and adds a `Field:` line.

### Reports

- `marlotte reports send` has no build unless one is given: `--build-version` and `--channel` go together, `--commit` is optional, and an empty value is refused with status 64. `reports list --channel ""` is refused the same way.
- A send with no `--note` (or a blank one) and no `--screenshot`, `--wire-events`, `--engine-log` or `--attach` exits 64 with `Say what happened: give --note, --screenshot or both.`, before any file is read. A report with no build shows no `Build` line and no `Build` column in `list`.
- After a send it prints `Saved as report N in Marlotte's Engine. Read it: marlotte reports show N`. The API's `message` is unchanged.
- `list` says how to read the next page only when older rows exist: `Older reports: marlotte reports list --before N --limit L --channel C`, carrying the `--limit` and `--channel` of the page just shown. It reads `next_before` from the reply.
- A row of an expired report shows the note `reports.list` returned for it. The CLI makes no extra `reports.show` call.
- A row with a screenshot and no note reads `Screenshot, no note.`
- `list` shows the time alone for today's reports at every width, and cuts `From` to 16 characters with `…`.
- Under 80 columns `list` drops the `Build` column. Under 50 it takes two lines per report: `#  When  From`, then the summary wrapped to the width and indented under `When`.
- An empty Engine answers `reports list` and `reports show N` alike: `No reports yet. Send one: marlotte reports send --note "…"`. `show` exits 1, as for any missing report.
- `show` for a number that does not exist says `There is no report 999. The newest is 19: marlotte reports list`.

### Following events

- With no `--cursor`, `events follow` starts live: it reads the head from `fleet.status` (`cursor`) and opens the stream after it, so nothing older is printed.
- `--from-start` replays every event the Engine still keeps, then prints a dim `Live from here.` (to stderr under `--json`) before the first new event. `--cursor` and `--from-start` are exclusive.
- A time on an earlier day reads `10 Dec 16:45:39`; one from today is the time alone.
- A `report.created` line reads `report 2 from agent:ux (dev): Screenshot, no note.`: the sender, the channel when the report has a build, then the summary, or `Screenshot, no note.` or `No note.` when there is none.
- Ctrl-C ends it with status 0. Either way it ends, it prints on stderr where to pick up: `Stopped after c_…. To pick up from here: marlotte events follow --cursor c_…`. If no event arrived, the cursor is the one it started from.
- The Engine closing the stream with 1001 (stopping) ends it with status 2, as does the stream ending without a close code. It prints `The Engine stopped, so the stream ended.` and then the pick-up line above, both on stderr; under `--json`, see the `cursor` above. 1013 (fell behind) and a broken connection reopen the stream from the last cursor, without a message.
- A cursor the Engine refuses gets the sentence the Engine sent plus `Leave out --cursor to start live, or use --from-start for the oldest kept event.`

### Build offer

`marlotte build offer` builds and signs a Preview build of Marlotte.app from the current worktree. Its Armada session identifies the source. It makes no Engine call.

1. It stamps the build `preview-<first 8 session characters>-<sha7>` on the `preview` channel, builds `marlotte-app`, `marlotte-engined` and `marlotte-cli` in release, and runs `scripts/bundle-app` into `<target>/offer/`.
2. It adds `job`, `job_title` and `name` to the manifest, then hands the zip and manifest to this Mac's app in `~/Library/Application Support/Marlotte/Updates/offers/<build>/`. The preview list and install experience are design targets.
3. Unless `--no-publish` is given, it publishes the same zip, its `.sha256` and the manifest with `gh release create <build> --prerelease --target <commit>`, titled `Preview build: <name>`. The notes hold the full title and the commit.

| Flag | Meaning |
|---|---|
| `--name` | Required. The short name the person reads, 1 to 4 words |
| `--title` | The full title, shown only under Build details. Defaults to the last commit's subject |
| `--session` | The Armada session ID. Defaults to the id in a branch named `armada/session-<id>` |
| `--no-publish` | Build and hand it to this Mac only |

Every refusal comes before anything is built, with status 64:

| Wrong | Says |
|---|---|
| No `--name` | `A preview needs a short name of 1 to 4 words: marlotte build offer --name <short>` |
| `--name` of 5 words | `--name is 5 words, and a preview's name is 1 to 4; put the rest in --title.` |
| On `main` with no `--session` | `The branch main doesn't name an Armada session, as armada/session-<id> does. Name one: marlotte build offer --session <id>` |
| Publishing a commit not on origin | `Commit 1b20889 isn't on origin yet, so GitHub can't make a release of it. Push it first: git push origin HEAD` |
| Uncommitted changes in the worktree, untracked files included (`git status --porcelain` prints anything) | `This worktree has uncommitted changes, so the build would not match its commit. Commit or stash them first.` |

cargo's and the script's output, and each step as it starts, go to stderr even under `--json`, so stdout holds only the result: `{"ok":true,"result":{"build":…,"job":…,"name":…,"title":…,"commit":…,"zip":…,"size":…,"sha256":…,"offer":…,"published":…}}`.

### Other commands

- `marlotte call catalogue.list` prints one row per operation: name, version, `reads` or `writes`, and the permission it needs. `--json` prints the full reply.
- `marlotte engine status` with the Engine stopped prints `The Engine isn't running. Run marlotte reports list to start it. To keep it running after a restart: marlotte-fleetd install` and exits 2. When `marlotte-fleetd` cannot be found, it prints `The Engine isn't running and can't start: marlotte-fleetd is neither beside marlotte nor on PATH.` instead, with Home and Socket but no `install` hint, since installing would not help. Any other command that cannot start the Engine says the same sentence and exits 2.
- `marlotte call <op> --op-version N` runs version N of an operation; the newest when left out.
- A Voyage entry or a narrative is written with `marlotte call voyage.record` or `marlotte call narratives.record --binding <file>`, its input as `--input` JSON and an `--idempotency-key` the writer keeps, so a retry after an unknown outcome records it once.
- In the crew-messaging build, `marlotte call --binding <file>` acts as the role whose token the file holds, and so does every `marlotte call` while `MARLOTTE_BINDING_FILE` is set, whatever the op: a binding holds no `reports.*` or `settings.*`, so those are `forbidden`. Other commands, such as `marlotte reports list`, are unchanged by the variable. `--caller` with a binding, from either, is a usage error and nothing is sent: an idempotency key is the caller's, so a retry that changed identity would record twice. `MARLOTTE_CALLER` is ignored while a binding is named. A token file that is missing, unreadable, empty, over 4 KiB or not visible ASCII is a usage error naming the file and whether `--binding` or `MARLOTTE_BINDING_FILE` named it, never what it holds.
- Errors from the operating system are plain sentences, such as `Can't read /tmp/shot.png: permission denied.`, without `(os error N)`.


Decision history · [A-004](../amendments/A-004-engine-terminology.md) · [A-007](../amendments/A-007-documentation-governance.md) · [A-009](../amendments/A-009-voyage-journal.md) · [A-010](../amendments/A-010-crew-messaging.md) · [A-011](../amendments/A-011-delegated-authority.md) · [A-013](../amendments/A-013-messaging-only-crew.md) (local pilot implementation only)
