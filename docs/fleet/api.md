# Marlotte's Fleet: API

How clients talk to Marlotte's Fleet: the operation catalogue, the wire, the event stream, reports and their retention. It implements [the Fleet contract](../contracts/fleet.md). The owner settled the choices below on 10 Dec 2026, in the quiz "Marlotte's Fleet: first slice".

| Choice | Ruling |
|---|---|
| Storage | One SQLite database; screenshots and logs as files beside it |
| Operations | Named, versioned operations on one route; CLI, API and agent tools come from one catalogue |
| Wire | HTTP with JSON; events over a WebSocket that resumes from a cursor; the caller's identity on every call |
| Listeners | A socket file on this Mac now. A network listener for Pocket and paired Macs is designed here and built next |
| Retention | Screenshots and logs go oldest first past 2 GB; whole reports go after 90 days and leave a one-line note. Both limits are settings |
| Startup | Always on as a login item; the CLI starts Fleet when it is missing |
| Report numbers | One count across all of Fleet |

This slice has no worktree operations. Fleet owns worktrees (see [the Fleet contract](../contracts/fleet.md)), and they arrive as `workspaces.*` operations and `workspace.*` events in the next slice.

## Quality targets

| Attribute | Target | Held by |
|---|---|---|
| Durable | A report Fleet acknowledged survives a crash or restart. A number is never reused. | SQLite in WAL mode, one transaction per call; restart test |
| One path | The CLI, the API and agent tools reach the same `dispatch`, so permissions, revision checks and receipts cannot differ by entry point | Same-result-and-receipt test |
| Evolvable | A new listener, operation or version adds to the API and changes nothing that exists | Versions on each operation; listeners only resolve the caller |
| Private | Only your account on this Mac can reach the socket. Every call records who made it | 0700 folder, 0600 socket, peer uid check; receipts |
| Ordered and resumable | A subscriber gets missed events in order with the same ids, then live ones. A gap is said, never hidden | Cursor replay; `subscription.gap` |
| Always there | Runs with the app closed, comes back if it dies, one instance at a time | launchd `KeepAlive` after a failure; start on first use; a lock file |
| Bounded | Disk stays under the retention limits; Fleet uses no CPU when idle | Retention sweep; no polling |
| Fast | `reports.list` and `reports.show` answer in under 50 ms; `reports.create` with a 5 MB screenshot in under 250 ms | Local socket; files outside the database |
| Readable | Every error has a stable code and a plain sentence. `--json` gives agents the reply exactly as the API sends it | Reply envelope |
| Modular | Small crates, so a code edit rebuilds and tests in seconds. No Fleet crate links gpui. A client links the wire types without compiling SQLite or the server | The crates below; warm rebuild-and-test of one crate under 15 s |
| Lean | Under 25 MB resident when idle and no CPU at all: Fleet wakes only for a call, an event to send or the hourly sweep. Nothing loads a whole table or log | No polling; paged reads; attachments written straight to file; cached statements; one database connection |

## Crates

| Crate | Holds | Depends on |
|---|---|---|
| `marlotte-fleet-api` | Wire types: call, reply, receipt, errors, caller, event envelope, each operation's name, version, permission and typed input and result with its schema | serde, schemars |
| `marlotte-fleet` | The store, `dispatch`, retention and the event log | `marlotte-fleet-api`, rusqlite |
| `marlotte-fleet-client` | Calls and the event stream over the socket, and starting Fleet when it is missing | `marlotte-fleet-api`, tokio, hyper |
| `marlotte-fleetd` | The service: listeners, the hourly sweep, the login item | `marlotte-fleet`, tokio, axum |
| `marlotte-cli` | The `marlotte` command | `marlotte-fleet-api`, `marlotte-fleet-client`, clap |

The app links `marlotte-fleet-api` and `marlotte-fleet-client` only.

## Where Fleet lives

| Path | What |
|---|---|
| `~/Library/Application Support/Marlotte/Fleet/` | Fleet's home, mode 0700. `MARLOTTE_FLEET_HOME` overrides it (tests use a temporary folder) |
| `fleet.sqlite` | Reports, events, receipts, settings |
| `reports/<number>/` | A report's screenshot and logs |
| `fleet.sock` | The socket file, mode 0600 |
| `fleet.lock` | Held while a Fleet runs, so a second one exits |
| `fleet.log` | Fleet's own log |
| `~/Library/LaunchAgents/com.marlotte.fleet.plist` | The login item, written by `marlotte-fleetd install` |

## The operation catalogue

An operation is a name, a version, a permission, a JSON Schema for its input and one for its result. `catalogue.list` returns them all, and the CLI and agent tools are built from that list. Each entry is `{ name, v, permission, mutating, input_schema, result_schema }`; `mutating` is true for an operation that changes something, and `permission` is null for one that needs none.

| Operation | Version | Permission | Does |
|---|---|---|---|
| `catalogue.list` | 1 | none | Every operation with its schemas |
| `fleet.status` | 1 | none | Version, home, uptime, report count, store sizes, current cursor |
| `reports.create` | 1 | `reports.write` | Saves a report and returns its number |
| `reports.list` | 1 | `reports.read` | Reports newest first, one line each |
| `reports.show` | 1 | `reports.read` | One report in full, or the note left when it was removed |
| `events.since` | 1 | `events.read` | Events after a cursor, in order |
| `settings.get` | 1 | `settings.read` | Fleet's settings and their defaults |
| `settings.set` | 1 | `settings.write` | Changes one setting |

Names are a plural noun and a verb. A change that would break a client adds a version (`reports.show` v2) and keeps the old one answering.

`fleet.status` returns:

| Field | Meaning |
|---|---|
| `version` | The Fleet library's version |
| `home` | Fleet's home folder |
| `pid` | The running Fleet's process id |
| `uptime_ms` | Milliseconds since this Fleet opened its store |
| `reports` | `{ latest, count }`: the newest number issued, removed or not (null before the first), and the reports kept |
| `attachment_bytes` | Screenshots and logs kept, not counting removed ones |
| `database_bytes` | `fleet.sqlite` and its write-ahead log |
| `cursor` | The cursor of the newest event |

### Calling an operation

> Amended by [A-005](../amendments/A-005-qualified-reads.md) for the isolated Q2 profile only.

> Amended by [A-006](../amendments/A-006-protected-interaction.md) for the separately enabled protected text interaction only. Legacy operations and Q2 stay unchanged.

Every operation is one route:

```http
POST /v1/call
Marlotte-Caller: agent:job-8b03ffe6
Content-Type: application/json

{ "op": "reports.show", "v": 1, "input": { "report": 142 }, "idempotency_key": null }
```

`v` may be left out for the newest version. `idempotency_key` is optional on any call that changes something. A repeat with the same key and the same caller returns the first reply and its receipt, writes no new receipt and changes nothing.

#### What a client skips

Fleet may add to what it sends without a new version: a new field in a result or in an event's `data`, a new event type, or a new operation. A client ignores a field it does not know, passes over an event type it does not know, and keeps the cursor moving past it. A new value in a closed list, such as a new attachment kind, is not additive: it comes with a new version of the operation or event. Fleet still refuses an unknown field at the top level of an operation's input with `bad_input`, so a misspelt field is caught. A field inside an input's nested object, such as `build`, is ignored when Fleet does not know it, because the same object appears in results.

- Only a successful reply is remembered. A call that failed runs again when sent again.
- Fleet compares the repeat with the first call: `op`, `v` and `input`, as canonical JSON with every object's keys sorted, so key order does not matter. A repeat that differs in any of them is `refused` with `reason` `idempotency_key_reused`. A key Fleet stored before it kept the input (schema version 1) is compared on `op` and `v` only.
- Fleet forgets a key after 90 days.

The reply always has this shape, whatever happened:

```json
{ "ok": true,  "result": { … }, "receipt": { "id": "rc_01JF…", "op": "reports.show", "v": 1, "caller": { … }, "at": "2026-12-10T21:04:11Z", "outcome": "ok" } }
{ "ok": false, "error": { "code": "not_found", "message": "There is no report 9999." }, "receipt": { …, "outcome": "not_found" } }
{ "ok": false, "error": { "code": "bad_input", "message": "The input needs part.line.", "field": "part.line" }, "receipt": { …, "outcome": "bad_input" } }
```

The receipt's `outcome` is `ok`, or the error's `code`.

A `bad_input` message is a plain sentence with no JSON or Rust words in it and no backticks: `limit must be a whole number, such as 20.`, `report must be a whole number, such as 142.`, `The input has no field called colour.`, `build.channel must be text.`, `cursor must be a cursor Fleet gave you.` `field` names the input field it is about.

HTTP status is 200 for any reply Fleet produced, including errors, so a client reads one shape.

A request Fleet refuses before `dispatch` gets the same error object with no receipt, since nothing ran, under another status: `{ "ok": false, "error": { "code", "message", … } }`.

| Status | Code | When |
|---|---|---|
| 400 | `bad_input` | The body is not JSON, or not a call. The `Marlotte-Caller` header cannot be read. A stream's cursor is not in Fleet's form or is past the newest event (`field` `cursor`). A stream asks for `?voyage=`, which waits for the Voyage slice (`field` `voyage`). `GET /v1/events` without a WebSocket upgrade |
| 403 | `forbidden` | Another macOS user on the socket. A stream caller without `events.read` |
| 404 | `bad_input` | No such route, or the wrong method on one. Fleet serves `POST /v1/call`, `GET /v1/events` and `GET /v1/health` |
| 413 | `too_large` | A call body over 40 MB: a 25 MB attachment after base64, with room for the rest of the call |
| 500 | `internal` | Fleet failed while running the call or opening the stream |

An error object may carry details beside `code` and `message`: `field` and `reason` below, and `current_revision` and `prior_decision` on `stale_revision`.

| Error code | When |
|---|---|
| `unknown_op` | No operation of that name or version |
| `bad_input` | The input does not match the operation's schema or its limits. Carries `field`, the input's path such as `part.line` (empty when the input as a whole is wrong). Read `field`; `message` is a sentence for people |
| `forbidden` | The caller lacks the operation's permission |
| `not_found` | No such thing has ever existed |
| `stale_revision` | The input names a revision that is no longer current. Carries `current_revision`, and `prior_decision` when there was one: `{ decision, revision, by, at }`, `decision` being `approved` or `declined` |
| `refused` | Fleet will not do it; carries `reason`, such as `idempotency_key_reused` |
| `too_large` | An attachment is over 25 MB; carries `field`, the attachment's kind |
| `internal` | Fleet failed; `message` says what, and `fleet.log` has more |

### Caller and permissions

Each listener resolves who is calling before `dispatch` sees the call.

| Field | Meaning |
|---|---|
| `kind` | `person`, `agent`, `job`, `app` or `service` |
| `id` | Who, within that kind, such as `job-8b03ffe6` |
| `via` | `socket` now; `network` later |
| `uid` | The macOS user, from the socket's peer credentials |
| `device` | A paired device's id; network only |

On the socket, a connection from another macOS user is refused before any call, with 403 `forbidden`. The `Marlotte-Caller` header names the kind and id (`person:owner` when absent). A socket caller holds every permission. Permissions exist from the start so the network listener can grant less.

`dispatch` checks in this order: the operation exists, the caller holds its permission, the idempotency key, then the input. A caller without the permission gets `forbidden` whatever its input, so it learns nothing about the input's shape.

Every call, refused or not, writes a receipt naming the operation, version, caller, time and outcome. An idempotent repeat writes none: it returns the first call's receipt. Receipts are kept for 90 days.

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
| `fleet_log` | no | Fleet log lines as text. Empty text attaches nothing |
| `attached` | no | Other project context the person chose to attach, `[{ kind, id, title? }]` |

A report has to say something: with no note (or a note of only blank lines), no `screenshot`, no `wire_events`, no `fleet_log` and no `attached`, `reports.create` is `bad_input` with `field` `note` and the message `Say what happened: give a note, or attach a screenshot, wire events, a fleet log or a ref.` Nothing is saved.

The result is `{ "report": 142, "message": "Saved as report 142 in Marlotte's Fleet." }`. The app's Feedback footer shows that sentence.

`reports.show` returns the fields above (`build` is null when the report was sent with none, and `build.commit` is null when it had no commit) plus `report`, `created_at`, `sent_by` (the caller), `expired` (false) and `attachments`: each with `kind`, `media_type`, `bytes`, `path` and `pruned`, set to `{ at, note }` once retention removed it. `path` is absolute and readable on this Mac while `pruned` is null. Fleet returns the path, never the bytes. Network clients will read an attachment's bytes through an operation added with the network listener.

`reports.list` takes `limit` (default 50, at most 1000; a value outside 1 to 1000 is `bad_input`), `before` (a report number, for paging) and `channel`. Each row has `report`, `created_at`, `channel`, `version`, `sent_by`, `summary`, `has_screenshot`, `expired` and `note`. `summary` is the note's first line that is not blank, cut to 120 characters on a character boundary and ending in `…` when it was cut; the note itself is kept whole. `channel` and `version` are null for a report sent with no build. A removed report's row has `channel`, `version`, `sent_by` and `summary` null, `has_screenshot` false, `expired` true and `note` set to the one-line note retention left (below), so a list needs no `reports.show` call to say what happened to it. `note` is null for a report still kept.

The result is `{ reports, next_before }`. `next_before` is the number to send as `before` for the next page, or null when no older report matches `channel`. Fleet reads one row more than `limit` to know, so a page that ends exactly at the oldest report has no next page.

### Retention

| Setting | Default | Rule |
|---|---|---|
| `retention.attachments_max_bytes` | 2147483648 (2 GB) | Past it, the oldest reports' screenshots and logs are removed, oldest first, until the total is under the limit |
| `retention.report_max_age_days` | 90 | A report older than this is removed whole |

`settings.get` returns `{ settings: [{ key, value, default }] }`. `settings.set { key, value }` changes one setting. `value` is a whole number from 1, and `retention.report_max_age_days` takes at most 36500; anything else is `bad_input` with `field` `value`, and a key Fleet does not have is `bad_input` with `field` `key`. The result is `{ key, value, previous }`, the same data as the `settings.changed` event.

Fleet sweeps after each `reports.create` and once an hour. The sweep also deletes events older than `retention.report_max_age_days`, oldest first. That is the only way events leave the log, and it is what gives a subscriber a gap. `settings.set` does not sweep, so a new limit applies from the next sweep. The sweep reads the time from Fleet's clock, which tests replace. A sweep that fails after a create is ignored: the report is saved and the hourly sweep tries again.

A removed attachment leaves `pruned: { at, note }`. A removed report keeps only its number, its dates and a one-line note, such as "Report 142 was removed on 10 Mar 2027 because it was older than 90 days." `reports.show 142` returns that note in `note`, with `expired: true`, `created_at` and `expired_at`, so a removed report never reads as one that never existed.

A sweep can get under the size limit partway through a report. A later sweep may then remove the rest of that report's attachments, and the report gets a second `report.pruned`.

## Events

Every change Fleet makes is an event in one ordered log.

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

`events.since { cursor?, limit? }` returns `{ events, next_cursor, gap? }`. With no cursor it starts at the oldest event kept. `limit` is 500 by default and at most 5000; a value outside 1 to 5000 is `bad_input`. A cursor that is not in Fleet's form, or is past the newest event, is `bad_input` with `field` `cursor`.

`next_cursor` is the cursor of the last event on the page. On an empty page it is the cursor that was sent, or `resume_cursor` after a gap (with no cursor sent, the cursor just before the oldest event kept), so a client can always send it back.

The stream is a WebSocket. It needs `events.read`, as `events.since` does:

```http
GET /v1/events?cursor=c_000000000000001f
Upgrade: websocket
```

Fleet sends every event after the cursor in order, then live events as they happen. Each message is one event envelope, or a control message.

Fleet refuses to open a stream with the error shape above: 400 `bad_input` for a bad cursor or `?voyage=`, 403 `forbidden` without `events.read`. Once open, Fleet closes it with:

| Close code | Reason | When |
|---|---|---|
| 1013 | "This stream fell behind; resume from your last cursor." | More than 256 live events waited for this subscriber |
| 1001 | "Fleet is stopping; resume from your last cursor." | Fleet is shutting down |

Either way, open a new stream from the last cursor seen. Replay sends what was missed, with the same ids.

When retention has removed events after the cursor, Fleet sends this first, then continues from `resume_cursor`:

```json
{ "type": "subscription.gap", "data": { "missed_from": "c_…", "resume_cursor": "c_…", "state": { "reports": { "latest": 142, "count": 97 } } } }
```

`missed_from` is the cursor the client sent. `resume_cursor` is the cursor of the last event retention removed, and replay continues after it. A cursor at or after that event gets no gap. A control message has no `id` and is never replayed. `state` is the current state of what the subscription covers, enough to redraw without replaying:

| Subscription | `state` |
|---|---|
| All of Fleet | `{ reports: { latest, count } }` |
| One Voyage (`?voyage=…`, with the Voyage slice) | `{ runs: [{ run, status, started_at?, output: [{ seq, check, result, text }] }], steps: [{ step, status, assignee?, depends_on }], presence?: { role, state, tracking, on, last_seen } }`. `output` holds only lines Fleet still keeps |

### Event types

Fleet emits these now:

| Type | `data` |
|---|---|
| `report.created` | `{ report, build, sent_by, summary, has_screenshot }`. `build` is null for a report sent with none. `summary` is the note's first line, cut as in `reports.list`. `has_screenshot` reads false for an event saved before the field existed |
| `report.pruned` | `{ report, attachments: [kind], note }` |
| `report.expired` | `{ report, note }` |
| `settings.changed` | `{ key, value, previous }`. Not emitted when the value is set to what it already is |

The Voyage slice (`docs/design/voyage-slice-scope.md`) proposes these, and Fleet will emit them when it runs checks, plans and crews. They are fixed here so the slice's fixture and Fleet agree.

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

## The network listener, next slice

Designed now so adding it changes no operation.

- **A second listener** on a TCP port, TLS only, with a certificate Fleet makes and keeps in the Keychain.
- **Pairing**: a device shows a code, the person confirms it on the Mac, and Fleet stores that device's public key with the permissions it grants. Pocket can be given `reports.read` and `events.read` alone.
- **Caller**: the listener resolves `{ kind, id, via: "network", device }` from the device's key and hands the same `dispatch` the same call. Permissions are checked there, as for the socket.
- **Bytes**: an `attachments.read` operation returns an attachment's bytes for clients that cannot read `path`.
- **Same routes**: `POST /v1/call` and `GET /v1/events`.

## Running Fleet

| Command | Does |
|---|---|
| `marlotte-fleetd` | Runs Fleet in the foreground |
| `marlotte-fleetd install` | Writes the login item and starts it through launchd |
| `marlotte-fleetd uninstall` | Stops it and removes the login item |
| `marlotte fleet status` | Says whether Fleet runs, where, and how full it is |

A client that finds no socket starts `marlotte-fleetd` itself: from beside its own binary, else from `PATH`. It waits up to 5 seconds for the socket. Two starts at once are safe: the second Fleet finds the lock held and exits.

The login item sets `KeepAlive` to `{ SuccessfulExit = false }`, so launchd restarts Fleet only after it fails. A Fleet that finds the lock held exits 0. With a plain `KeepAlive true`, launchd would restart that Fleet about every 10 seconds for as long as a client-started Fleet held the lock, and each restart would write to `fleet.log`. In exchange, a Fleet stopped cleanly stays down until the next login or the next client that starts it.

**After an update, the new app restarts Fleet when its binary changed.** While both bundles exist, the updater compares the sha256 of each one's `Contents/MacOS/marlotte-fleetd`, since a Nightly does not bump `version`. If they differ, the new app on its first healthy launch reads `fleet.status` and sends `SIGTERM` to the returned `pid` and then starts Fleet again the way any client does, from beside its own binary. This works whether launchd or a client started the old Fleet; `launchctl kickstart` would miss one a client started. Event streams close with 1001, and subscribers resume from their cursor. If Fleet can't be reached, nothing is stopped. Agents will run under keepers outside Fleet's process group (see [the Fleet contract](../contracts/fleet.md)), so this restart doesn't stop them.

`GET /v1/health` answers `{ "ok": true }` while Fleet runs. It writes no receipt and needs no permission.

## The CLI

`marlotte` is built from the catalogue: `marlotte <noun> <verb>` calls `<noun>.<verb>`, and each input field is a flag. A few verbs read better under another name.

| Command | Operation |
|---|---|
| `marlotte reports send --note … --screenshot shot.png` | `reports.create` |
| `marlotte reports list` | `reports.list` |
| `marlotte reports show 142` | `reports.show` |
| `marlotte events follow [--cursor c_… \| --from-start]` | The WebSocket stream |
| `marlotte fleet status` | `fleet.status` |
| `marlotte call <op> --input '{…}'` | Any operation |
| `marlotte build offer --name … [--title …] [--job …] [--no-publish]` | None: it builds a preview of the app and calls no Fleet (see [Build offer](#build-offer)) |

Output is written for people. `--json` prints the reply exactly as the API sent it, for agents.

### Exit status and failures

| Status | Meaning |
|---|---|
| 0 | `ok` is true, or `events follow` was stopped with Ctrl-C |
| 1 | An error reply, or Fleet refused the request before running it |
| 2 | Fleet could not be reached or started, or `events follow` lost its stream because Fleet stopped |
| 64 | The command was wrong and nothing was sent: an unknown flag, a missing or empty value, a report that says nothing, a `--caller` that is not `KIND:ID` |

Under `--json`, every failure is one object on stdout and stderr stays empty. An error reply or a refusal is printed as Fleet sent it. A failure that never reached Fleet is the same shape with a code only the CLI uses:

```json
{"ok":false,"error":{"code":"usage","message":"--caller must be KIND:ID, such as job:8b03ffe6. KIND is person, agent, job, app or service."}}
```

| `error.code` | Where it comes from | Status |
|---|---|---|
| a Fleet code, such as `not_found` | Fleet | 1 |
| `usage` | The CLI, CLI-only | 64 |
| `unreachable` | The CLI, CLI-only: no home folder, Fleet not running and not startable, or the stream ended because Fleet stopped | 2 |
| `failed` | The CLI, CLI-only: a step of `build offer` failed, such as cargo, `scripts/bundle-app` or `gh` | 1 |

`usage`, `unreachable` and `failed` are not in the API's error codes: Fleet never sends them. Without `--json`, the message is the only thing on stderr. `ok` is the first key of every failure object, Fleet's included.

When `events follow --json` ends because Fleet stopped, stderr stays empty and the `unreachable` error also carries `cursor`, the last cursor it read (or the one it started from), or null when a replay read nothing:

```json
{"ok":false,"error":{"code":"unreachable","message":"The Engine stopped, so the stream ended.","cursor":"c_000000000000002a"}}
```

Every message the CLI prints, Fleet's included, is plain text with no backticks. Where a command follows, it comes after a colon: `List them: marlotte call catalogue.list`.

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
- A send with no `--note` (or a blank one) and no `--screenshot`, `--wire-events`, `--fleet-log` or `--attach` exits 64 with `Say what happened: give --note, --screenshot or both.`, before any file is read. A report with no build shows no `Build` line and no `Build` column in `list`.
- After a send it prints `Saved as report N in Marlotte's Fleet. Read it: marlotte reports show N`. The API's `message` is unchanged.
- `list` says how to read the next page only when older rows exist: `Older reports: marlotte reports list --before N --limit L --channel C`, carrying the `--limit` and `--channel` of the page just shown. It reads `next_before` from the reply.
- A row of an expired report shows the note `reports.list` returned for it. The CLI makes no extra `reports.show` call.
- A row with a screenshot and no note reads `Screenshot, no note.`
- `list` shows the time alone for today's reports at every width, and cuts `From` to 16 characters with `…`.
- Under 80 columns `list` drops the `Build` column. Under 50 it takes two lines per report: `#  When  From`, then the summary wrapped to the width and indented under `When`.
- An empty Fleet answers `reports list` and `reports show N` alike: `No reports yet. Send one: marlotte reports send --note "…"`. `show` exits 1, as for any missing report.
- `show` for a number that does not exist says `There is no report 999. The newest is 19: marlotte reports list`.

### Following events

- With no `--cursor`, `events follow` starts live: it reads the head from `fleet.status` (`cursor`) and opens the stream after it, so nothing older is printed.
- `--from-start` replays every event Fleet still keeps, then prints a dim `Live from here.` (to stderr under `--json`) before the first new event. `--cursor` and `--from-start` are exclusive.
- A time on an earlier day reads `10 Dec 16:45:39`; one from today is the time alone.
- A `report.created` line reads `report 2 from agent:ux (dev): Screenshot, no note.`: the sender, the channel when the report has a build, then the summary, or `Screenshot, no note.` or `No note.` when there is none.
- Ctrl-C ends it with status 0. Either way it ends, it prints on stderr where to pick up: `Stopped after c_…. To pick up from here: marlotte events follow --cursor c_…`. If no event arrived, the cursor is the one it started from.
- Fleet closing the stream with 1001 (stopping) ends it with status 2, as does the stream ending without a close code. It prints `The Engine stopped, so the stream ended.` and then the pick-up line above, both on stderr; under `--json`, see the `cursor` above. 1013 (fell behind) and a broken connection reopen the stream from the last cursor, without a message.
- A cursor Fleet refuses gets the sentence Fleet sent plus `Leave out --cursor to start live, or use --from-start for the oldest kept event.`

### Build offer

`marlotte build offer` builds and signs Marlotte.app from the current worktree, as a preview build of a Job's work that the person can try before it merges. It is the one command that calls no Fleet.

1. It stamps the build `preview-<job's first 8>-<sha7>` on the `preview` channel, builds `marlotte-app`, `marlotte-fleetd` and `marlotte-cli` in release, and runs `scripts/bundle-app` into `<target>/offer/`.
2. It adds `job`, `job_title` and `name` to the manifest, then hands the zip and manifest to this Mac's app in `~/Library/Application Support/Marlotte/Updates/offers/<build>/`. The app lists it under Preview builds beside published ones. Installing it copies the zip from disk, and the sha256 and signature are checked as for a download.
3. Unless `--no-publish` is given, it publishes the same zip, its `.sha256` and the manifest with `gh release create <build> --prerelease --target <commit>`, titled `Preview build: <name>`. The notes hold the full title and the commit.

| Flag | Meaning |
|---|---|
| `--name` | Required. The short name the person reads, 1 to 4 words |
| `--title` | The full title, shown only under Build details. Defaults to the last commit's subject |
| `--job` | The Job id. Defaults to the id in a branch named `armada/session-<id>` |
| `--no-publish` | Build and hand it to this Mac only |

Every refusal comes before anything is built, with status 64:

| Wrong | Says |
|---|---|
| No `--name` | `A preview needs a short name of 1 to 4 words: marlotte build offer --name <short>` |
| `--name` of 5 words | `--name is 5 words, and a preview's name is 1 to 4; put the rest in --title.` |
| On `main` with no `--job` | `The branch main doesn't name a Job, as armada/session-<id> does. Name one: marlotte build offer --job <id>` |
| Publishing a commit not on origin | `Commit 1b20889 isn't on origin yet, so GitHub can't make a release of it. Push it first: git push origin HEAD` |
| Uncommitted changes in the worktree, untracked files included (`git status --porcelain` prints anything) | `This worktree has uncommitted changes, so the build would not match its commit. Commit or stash them first.` |

cargo's and the script's output, and each step as it starts, go to stderr even under `--json`, so stdout holds only the result: `{"ok":true,"result":{"build":…,"job":…,"name":…,"title":…,"commit":…,"zip":…,"size":…,"sha256":…,"offer":…,"published":…}}`.

### Other commands

- `marlotte call catalogue.list` prints one row per operation: name, version, `reads` or `writes`, and the permission it needs. `--json` prints the full reply.
- `marlotte fleet status` with no Fleet running prints `The Engine isn't running. Any marlotte command starts it. To keep it running after a restart: marlotte-fleetd install` and exits 2. When `marlotte-fleetd` cannot be found, it prints `The Engine isn't running and can't start: marlotte-fleetd is neither beside marlotte nor on PATH.` instead, with Home and Socket but no `install` hint, since installing would not help. Any other command that cannot start the Engine says the same sentence and exits 2.
- `marlotte call <op> --op-version N` runs version N of an operation; the newest when left out.
- Errors from the operating system are plain sentences, such as `Can't read /tmp/shot.png: permission denied.`, without `(os error N)`.

> Amended by [A-004](../amendments/A-004-engine-terminology.md). Read the Marlotte service as Engine in code and contracts. Compatibility identifiers stay literal.
