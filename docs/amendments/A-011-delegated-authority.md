# A-011: Delegated authority for crew roles

| Field | Value |
|---|---|
| Status | Accepted |
| Authorized | Owner, 17 Dec 2026, dogfood Engine crew-messaging decision |
| Closes | None |
| Changes | docs/fleet/api.md, docs/amendments/A-010-crew-messaging.md, docs/SOURCES.md |

This sets how crew roles get authority to act in the Engine, in place of the fixed permission set and `crew.admin` in [A-010](A-010-crew-messaging.md). It applies to the `crew_messaging` build, as A-010 does. The owner accepted it on 17 Dec 2026, together with the defaults for merge, paid sessions and release promotion below (the owner's refinement, seq 408, supersedes the merge, paid and release parts of seq 407). **Implementation gap:** none of it is built yet. The authority-store work implements it, and until that lands the pilot behaves as A-010 describes.

## Change

### Capabilities and scopes

A capability is an action on a scope. A scope is `ship:<id>`, `voyage:<id>`, `role:<id>` or `app`. Capability names are open strings, `<area>.<verb>`. The Engine refuses an unknown capability, scope or mode with `bad_input`. It never treats one as granted.

A role holds a capability only through an authorization. A role's name grants nothing.

`crew.admin` is replaced by these capabilities:

| Capability | Covers |
|---|---|
| `voyage.read`, `voyage.write` | As [A-009](A-009-voyage-journal.md) |
| `threads` | `threads.*` |
| `assignments.manage` | Dispatch, hold and reassign work; start and stop sessions |
| `voyage.close` | Close a Voyage |
| `crew.bind` | Give a role to a session Marlotte started; replace or remove a holder |
| `crew.roles` | Register a role |
| `authority.delegate` | Give another role a capability the giver holds (see [Delegation](#delegation)) |
| `ship.settings` | Ship configuration |
| `app.settings` | Global application settings, scope `app` |
| `external.merge`, `external.paid_runs`, `external.release` | Actions outside the Engine that need a named authorization. The Engine records the authorization; the host performs the action |

### Modes

Every authorization has one mode.

| Mode | Interface name | Behaviour |
|---|---|---|
| `automatic` | Do it | Runs and is recorded |
| `notify` | Tell me after | Runs, is recorded, and emits `authority.used` for the owner |
| `approval_required` | Ask me first | Creates a request and waits. The owner allows it once or declines it |
| `prohibited` | Never | Refused with `prohibited`. The refusal has a receipt. No request is created |

A mode is a setting, never a fixed rule. The owner can change any mode, including `prohibited`.

### Authorizations

```
au_<ulid> {
  grantee: <role>, capability, scope, mode,
  kind: standing | one_time,
  source: default | owner | delegated,
  granted_by: owner | <role>@<epoch>, parent: au_<ulid>?,
  conditions?, not_after?, reason, created_at, revoked_at?, revoked_by?
}
```

- **Standing** lasts until it is revoked.
- **One-time** is consumed in the transaction that commits the action it allowed. A second use is refused with `authorization_used`. An unused one-time authorization ends when its request's binding ends, when a newer request supersedes it, or at `not_after`, 24 hours after it is given, whichever comes first.
- **Revocation** commits at once. It cascades in the same transaction to every authorization whose `parent` chain leads to it. A call that depended on a revoked authorization is refused in its write transaction with `authorization_revoked`, the same check as `binding_ended`.
- **Conditions** are typed per capability and checked at the commit that uses the authorization. A condition the Engine doesn't know fails closed. Merges and paid sessions use them (below).
- **Defaults.** When a role is first bound, the Engine creates its default authorizations, `source: default`, from the table below. Other roles get `voyage.*` and `threads` as `automatic`, and everything else `prohibited`.

| First mate | Mode |
|---|---|
| `voyage.*`, `threads`, `assignments.manage` | `automatic` |
| `voyage.close`, `crew.bind` (sessions Marlotte started), `crew.roles`, `authority.delegate`, `ship.settings` | `notify` |
| `app.settings` | `approval_required` |
| `external.merge`, routine changes, under the merge conditions | `notify` |
| `external.merge`, consequential changes | `approval_required` |
| `external.paid_runs` | None until the owner establishes one (below) |
| `external.release` | `approval_required`. The owner may delegate it later |

A claim from a session Marlotte didn't start, and any change to a role's own rules, always go to the owner.

### Merges

First mate merges a routine change and tells the owner afterwards. The Engine allows `external.merge` in `notify` mode only when the request records all of these for the exact head commit being merged:

- **CI:** every required check passed.
- **Reviews:** every required independent review is complete.
- **Findings:** no blocking finding is unresolved.
- **Classification:** routine (below).

The host gathers these facts from the pull request at that head commit and records them in the request, with refs. The Engine checks that the facts are present, name the same head commit, and that none fails. It doesn't query the forge itself. The host merges only that head commit, and never with an override of a required check. A missing or failing fact makes the request `approval_required`; it is never treated as routine.

**Consequential changes** are `approval_required`. A change is consequential if any of these holds:

1. It touches a path on the Ship's consequential list. For this repository the defaults are `crates/marlotte-engine/src/store/` (schema and migrations), the authority and credential modules as they are added, `docs/amendments/`, `docs/contracts/`, `docs/fleet/`, `docs/DIRECTION.md`, `docs/DECISIONS.md`, `docs/design/principles.md` and `.github/workflows/`. The list is Ship data in the Engine, so the check doesn't depend on the host.
2. The pull request has the label `consequential`.
3. First mate declares it consequential: it touches permissions, security, stored data or previously approved product direction.
4. A reviewer's finding marks it consequential.

First mate's declaration, routine or consequential, and its one-line reason are recorded in the request and its receipt. Any of the four marks it consequential. A declaration of routine never overrides a path, a label or a finding. Shortening the consequential list, or removing a label, is an escalation and needs the owner.

**The charter.** This doesn't relax it. A standing authorization that names `external.merge` is the named authorization the charter requires for merging. Required checks are never bypassed.

### Paid sessions

A paid session needs a standing `external.paid_runs` authorization with conditions `{ provider, account?, budget: { unit, limit, period: month | none } }`, on a Ship scope.

- **Establishing** one, or raising its limit, is an escalation. Only the owner allows it.
- **Within the budget** a session starts in the authorization's mode, `notify` by default.
- **Usage** is append-only: `usage { authorization, session, amount, unit, source, recorded_at }`. The host records the provider's reported usage for each session as it arrives. The counted total is the sum for the current period.
- **Exceeding:** a start is refused with `budget_exceeded` when the counted total has reached the limit. The refusal creates an `approval_required` request to raise or extend the budget. When a running session reaches the limit, the host holds new turns and raises the same request. The host doesn't stop a turn already in progress, so the counted total can pass the limit by at most that turn.

### Release promotion

`external.release` is `approval_required` by default. The owner can delegate it later by changing its mode. Only the owner can.

**Expiry.** `not_after` is stored from the start. Enforcing idle expiry and renewal is later work and needs no schema change.

### Requests

Claims and escalations share one record:

```
rq_<ulid> {
  kind: bind | grant | mode | external,
  role, capability?, scope?, mode?, rule, session facts, code?,
  state: pending | allowed | declined | withdrawn | superseded | expired,
  decided_by?, receipt?
}
```

`rule` names the authorization and mode that sent the request. A claim is a request of kind `bind`. A request is `withdrawn` when its session's binding ends or the session exits, and `superseded` when a newer claim arrives for the same role. A claim from a session Marlotte didn't start always goes to the owner with its code.

### Escalation

Escalation is a role gaining a capability or scope it doesn't hold, or any mode moving toward `automatic`. Only the owner can allow it. No role can allow its own escalation. The owner can't delegate the allowing of First mate's escalations to First mate. Any other attempt is refused with `escalation_requires_owner`.

### Delegation

A role holding `authority.delegate` may give another role an authorization within these limits. Breaking any of them is refused with `escalation_requires_owner`.

| Limit | Rule |
|---|---|
| Subset | Only a capability the giver holds, at a scope no wider than its own |
| Mode | No more automatic than the giver's own mode for that capability |
| Depth | A delegated authorization can't be delegated again unless the owner allows it |
| Rules | The giver sets the mode only on authorizations it gave. It can't change an owner-set rule or any role's own modes |
| Revocation | Revoking the giver's authorization revokes what it delegated, in the same commit |

### Attribution and audit

- Every receipt names the acting caller (`agent:<role>@<ship>`), its `binding` and `epoch`, the `authorization` it used, and the `rule` it ran under (mode and source).
- The owner is named as actor only when the owner acted. Owner receipts also carry `owner_channel` (`file` now, `signed` later), so changing the owner channel adds a value and migrates no record.
- No operation acts on behalf of the owner, and no agent is ever given an owner credential.
- A reversal is a new idempotent operation whose receipt names `reverses: <receipt>`. It is refused with `stale` if the target changed since. Nothing is rolled back or deleted.
- Receipts, authorizations and requests are append-only. `authority.history { role?, capability?, since?, cursor? }` reads them by cursor.

### Operations, refusals and events

- Operations, all version 1:
  - `authority.grant`, `authority.set_mode`, `authority.revoke`, `authority.request`, `authority.decide`
  - `authority.history`, `authority.requests { state? }` (oldest first), `authority.done { since? }` (notify-mode uses)
  - `crew.roster`: per role, its state, holder, `since`, listening, `last_reconnect_at`, and each capability with scope and mode.
- Refusals:
  - `prohibited`, `authorization_used`, `authorization_revoked`, `escalation_requires_owner`, `budget_exceeded`
  - `request_changed`, `request_closed`, `holder_changed`
- Events: `authority.used`, `authority.requested`, `authority.decided`, `authority.request_closed { state }`.

### The interim owner channel

The owner token moves from `<home>/owner.token` to `<home>/private/owner.token`. The `private/` folder is 0700 and the file is 0600. Only the app's main process reads it; the renderer never does. The crew CLI never falls back to the owner credential: a crew command without a binding is an error, and `marlotte call` sends the caller's binding.

Agents are kept from Engine-private paths in two ways. Hosted crew run with deny rules on `private/`, on other roles' binding files and on `fleet.sqlite*`. Outside Claude Code sessions get the same rules from the project settings.

**What this doesn't stop.** A program running as the same user without those rules can still read the file. That includes a Codex session unless its sandbox is shown to deny the path. [K6](../SOURCES.md#open-conflicts) stays open. The planned replacement is signed application identity: the Engine accepts owner operations only from the signed app, and the file is retired. That replacement needs its own amendment after the signing experiment reports.

## Why

The owner directed, on 17 Dec 2026, that Marlotte's authorization model enable trustworthy autonomy. Authority is configurable and scoped, with four modes, standing and one-time authorizations, revocation and an audit history. No agent impersonates the owner, and no blanket restriction is permanent. Escalation needs the owner's independent approval.

A-010's fixed binding set gave a role either too little to manage work or, through `crew.admin`, everything. It also had no record of which authority an action ran under. This amendment removes A-010's provisional ideas of a "never grantable" set, a declared-scope check, token rotation on every start and hidden provisional roles. Each cost the owner approvals and mitigated little.

## Compatibility and migration

- **Schema.** Schema 6 is additive over A-010's schema 5. Each live binding's permission set becomes standing authorizations, `source: owner`, reason `migrated`. Claims become requests of kind `bind`. No record is removed.
- **Upgrade and rollback.** Use A-010's verified `upgrade` and `rollback`. A schema-5 Engine refuses a schema-6 store as `schema_newer`. Rolling back restores the verified backup and exports every authorization, request and usage row it doesn't hold, so nothing is lost. The restored Engine remints `<home>/owner.token` by A-010's start rule. While rolled back there are no authority operations, and the app can't answer requests.
- **Clients.**
  - The `Marlotte-Owner`, `Marlotte-Binding` and `Marlotte-Caller` headers are unchanged.
  - Callers that relied on `crew.admin` need the matching capability.
  - The CLI's fallback from a role to the owner is removed.
- **Tests.** Every mode, one-time consumption and expiry, cascade revocation of an in-flight call, delegation limits, escalation refusal, attribution on every receipt, and merge conditions (each missing or failing fact, each of the four consequential marks, a head commit that moved), budget refusal and the hold at the limit, and migration and rollback from a schema-5 fixture that keep every record.
