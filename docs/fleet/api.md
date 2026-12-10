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

## Quality targets

| Attribute | Target | Held by |
|---|---|---|
| Durable | A report Fleet acknowledged survives a crash or restart. A number is never reused. | SQLite in WAL mode, one transaction per call; restart test |
| One path | The CLI, the API and agent tools reach the same `dispatch`, so permissions, revision checks and receipts cannot differ by entry point | Same-result-and-receipt test |
| Evolvable | A new listener, operation or version adds to the API and changes nothing that exists | Versions on each operation; listeners only resolve the caller |
| Private | Only your account on this Mac can reach the socket. Every call records who made it | 0700 folder, 0600 socket, peer uid check; receipts |
| Ordered and resumable | A subscriber gets missed events in order with the same ids, then live ones. A gap is said, never hidden | Cursor replay; `subscription.gap` |
| Always there | Runs with the app closed, comes back if it dies, one instance at a time | launchd `KeepAlive`; start on first use; a lock file |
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

An operation is a name, a version, a permission, a JSON Schema for its input and one for its result. `catalogue.list` returns them all, and the CLI and agent tools are built from that list.

| Operation | Version | Permission | Does |
|---|---|---|---|
| `catalogue.list` | 1 | none | Every operation with its schemas |
| `fleet.status` | 1 | none | Version, home, uptime, report count, store size, current cursor |
| `reports.create` | 1 | `reports.write` | Saves a report and returns its number |
| `reports.list` | 1 | `reports.read` | Reports newest first, one line each |
| `reports.show` | 1 | `reports.read` | One report in full, or the note left when it was removed |
| `events.since` | 1 | `events.read` | Events after a cursor, in order |
| `settings.get` | 1 | `settings.read` | Fleet's settings and their defaults |
| `settings.set` | 1 | `settings.write` | Changes one setting |

Names are a plural noun and a verb. A change that would break a client adds a version (`reports.show` v2) and keeps the old one answering.

### Calling an operation

Every operation is one route:

```http
POST /v1/call
Marlotte-Caller: agent:job-8b03ffe6
Content-Type: application/json

{ "op": "reports.show", "v": 1, "input": { "report": 142 }, "idempotency_key": null }
```

`v` may be left out for the newest version. `idempotency_key` is optional on any call that changes something: a repeat with the same key and the same caller returns the first reply and its receipt, and changes nothing.

The reply always has this shape, whatever happened:

```json
{ "ok": true,  "result": { … }, "receipt": { "id": "rc_01JF…", "op": "reports.show", "v": 1, "caller": { … }, "at": "2026-12-10T21:04:11Z" } }
{ "ok": false, "error": { "code": "not_found", "message": "There is no report 9999." }, "receipt": { … } }
```

HTTP status is 200 for any reply Fleet produced, including errors, so a client reads one shape. Transport faults (a body that is not JSON) are 400.

| Error code | When |
|---|---|
| `unknown_op` | No operation of that name or version |
| `bad_input` | The input does not match the operation's schema; `message` names the field |
| `forbidden` | The caller lacks the operation's permission |
| `not_found` | No such thing has ever existed |
| `stale_revision` | The input names a revision that is no longer current. Carries `current_revision`, and `prior_decision` when there was one: `{ decision, revision, by, at }`, `decision` being `approved` or `declined` |
| `refused` | Fleet will not do it; carries `reason` |
| `too_large` | An attachment is over 25 MB |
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

On the socket, a connection from another macOS user is refused before any call. The `Marlotte-Caller` header names the kind and id (`person:owner` when absent). A socket caller holds every permission. Permissions exist from the start so the network listener can grant less.

Every call, refused or not, writes a receipt naming the operation, version, caller, time and outcome. Receipts are kept for 90 days.

## Reports

A report is what someone sends about Marlotte: a note, and the diagnostics a Report key gathers ([DECISIONS.md](../DECISIONS.md), "Debugging from day one").

`reports.create` input:

| Field | Required | Meaning |
|---|---|---|
| `note` | no | What the person wrote |
| `build` | yes | `{ version, channel, commit }` of the Marlotte that sent it |
| `part` | no | `{ id, file, line }` of the part the Report key was pressed on |
| `voyage` | no | `{ id, title }` of the Voyage in view |
| `screenshot` | no | `{ media_type, data }`, base64 PNG or JPEG |
| `wire_events` | no | Recent wire events, JSON lines as text |
| `fleet_log` | no | Fleet log lines as text |
| `attached` | no | Other project context the person chose to attach, `[{ kind, id, title? }]` |

The result is `{ "report": 142, "message": "Saved as report 142 in Marlotte's Fleet." }`. The app's Feedback footer shows that sentence.

`reports.show` returns the fields above plus `report`, `created_at`, `sent_by` (the caller) and `attachments`: each with `kind`, `media_type`, `bytes`, `path` (readable on this Mac), and `pruned`, set to `{ at, note }` once retention removed it. Network clients will read an attachment's bytes through an operation added with the network listener.

`reports.list` takes `limit` (default 50), `before` (a report number, for paging) and `channel`. Each row has `report`, `created_at`, `channel`, `version`, `sent_by`, the note's first line, `has_screenshot`, and `expired` when it was removed.

### Retention

| Setting | Default | Rule |
|---|---|---|
| `retention.attachments_max_bytes` | 2147483648 (2 GB) | Past it, the oldest reports' screenshots and logs are removed, oldest first, until the total is under the limit |
| `retention.report_max_age_days` | 90 | A report older than this is removed whole |

Fleet sweeps after each `reports.create` and once an hour. A removed attachment leaves `pruned: { at, note }`. A removed report keeps only its number, its dates and a one-line note, such as "Report 142 was removed on 10 Mar 2027 because it was older than 90 days." `reports.show 142` returns that note with `expired: true`, so a removed report never reads as one that never existed.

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
| `voyage` | The Voyage it belongs to, or null |
| `data` | The payload. Envelope fields never sit beside it |

### Reading events

`events.since { cursor?, limit? }` returns `{ events, next_cursor, gap? }`. With no cursor it starts at the oldest event kept.

The stream is a WebSocket:

```http
GET /v1/events?cursor=c_000000000000001f
Upgrade: websocket
```

Fleet sends every event after the cursor in order, then live events as they happen. Each message is one event envelope, or a control message.

When retention has removed events after the cursor, Fleet sends this first, then continues from `resume_cursor`:

```json
{ "type": "subscription.gap", "data": { "missed_from": "c_…", "resume_cursor": "c_…", "state": { "reports": { "latest": 142, "count": 97 } } } }
```

A control message has no `id` and is never replayed. `state` is the current state of what the subscription covers, enough to redraw without replaying:

| Subscription | `state` |
|---|---|
| All of Fleet | `{ reports: { latest, count } }` |
| One Voyage (`?voyage=…`, with the Voyage slice) | `{ runs: [{ run, status, started_at?, output: [{ seq, check, result, text }] }], steps: [{ step, status, assignee?, depends_on }], presence?: { role, state, tracking, on, last_seen } }`. `output` holds only lines Fleet still keeps |

### Event types

Fleet emits these now:

| Type | `data` |
|---|---|
| `report.created` | `{ report, build, sent_by, summary }`. `summary` is the note's first line |
| `report.pruned` | `{ report, attachments: [kind], note }` |
| `report.expired` | `{ report, note }` |
| `settings.changed` | `{ key, value, previous }` |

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

## The CLI

`marlotte` is built from the catalogue: `marlotte <noun> <verb>` calls `<noun>.<verb>`, and each input field is a flag. A few verbs read better under another name.

| Command | Operation |
|---|---|
| `marlotte reports send --note … --screenshot shot.png` | `reports.create` |
| `marlotte reports list` | `reports.list` |
| `marlotte reports show 142` | `reports.show` |
| `marlotte events follow [--cursor c_…]` | The WebSocket stream |
| `marlotte fleet status` | `fleet.status` |
| `marlotte call <op> --input '{…}'` | Any operation |

Output is written for people. `--json` prints the reply exactly as the API sent it, for agents. Exit status is 0 when `ok` is true, 1 for an error reply, 2 when Fleet could not be reached.
