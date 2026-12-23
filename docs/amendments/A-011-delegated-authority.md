# A-011: Delegated authority for crew roles

| Field | Value |
|---|---|
| Status | Accepted |
| Authorized | Owner, 17 Dec 2026, dogfood Engine crew-messaging decision |
| Closes | None |
| Changes | docs/fleet/api.md, docs/fleet/recovery.md, docs/amendments/A-010-crew-messaging.md, docs/SOURCES.md |

This sets how crew roles get authority to act in the Engine, in place of the fixed permission set and `crew.admin` in [A-010](A-010-crew-messaging.md). It applies to the `crew_messaging` build, as A-010 does. The owner accepted it on 17 Dec 2026, with the defaults for merges, paid sessions and release promotion below. The owner's words are quoted under [Why](#why).

**When it takes effect.** A-011 rests on A-010, which is still proposed. Its guarantees take effect when A-010 is accepted and the pilot is promoted. Until then the authority-store work builds against this text, and the pilot behaves as A-010 describes. **Implementation gap:** none of A-011 is built yet.

## Change

### Capabilities and scopes

A capability is an action on a scope. A scope is `ship:<id>`, `voyage:<id>`, `role:<id>` or `app`. Capability names are `<area>.<verb>`.

**Unknown values.** The Engine keeps a registry of capabilities, scope kinds, modes, authorization kinds and sources, request kinds, condition kinds, budget periods and `owner_channel` values. A value that isn't in the registry is unknown. A write that names one is refused with `bad_input`. A stored record that holds one, for example after a downgrade, grants nothing: the check treats it as absent.

**No authorization.** A role holds a capability only through an authorization. A role's name grants nothing. A call with no authorization for its capability and scope is refused with `forbidden`, `reason` `no_authorization`, and has a receipt. No request is raised automatically. The role may raise one with `authority.request`, which is an escalation and goes to the owner.

`crew.admin` is replaced by these capabilities:

| Capability | Covers |
|---|---|
| `voyage.read`, `voyage.write` | As [A-009](A-009-voyage-journal.md) |
| `threads` | `threads.*` |
| `assignments.manage` | Dispatch, hold and reassign work; start and stop sessions |
| `voyage.close` | Close a Voyage |
| `narrative.write` | Record the Ship's and each Voyage's narrative (`narratives.record`). Held by the role, never by a session, binding or provider |
| `crew.bind` | Give a role to a session Marlotte started; replace or remove a holder (see [Escalation](#escalation)) |
| `crew.roles` | Register a role |
| `authority.delegate` | Give another role a capability the giver holds (see [Delegation](#delegation)) |
| `ship.settings` | Ship configuration |
| `app.settings` | Global application settings, scope `app` |
| `external.merge`, `external.paid_runs`, `external.release` | Actions outside the Engine that need a named authorization. The Engine records the authorization and each use; the host performs the action |

### Modes

Every authorization has one mode. The modes are ordered, from least to most automatic: `prohibited`, `approval_required`, `notify`, `automatic`.

| Mode | Interface name | Behaviour |
|---|---|---|
| `automatic` | Do it | Runs and is recorded |
| `notify` | Tell me after | Runs, is recorded, and emits `authority.used` for the owner |
| `approval_required` | Ask me first | Creates a request and waits: the call is refused with `approval_required`, naming the request. The owner allows it once or declines it |
| `prohibited` | Never | Refused with `prohibited`. The refusal has a receipt, within CM7's rate bound (below). No request is created |

A mode is a setting, never a fixed rule. The owner can change any mode, including `prohibited`.

### Authorizations

```
au_<ulid> {
  grantee: <role>, capability, scope, mode,
  kind: standing | one_time,
  source: default | owner | delegated | migrated,
  granted_by: owner | <role>@<epoch>, parent: au_<ulid>?,
  conditions?, request?: rq_<ulid>, subject_digest?,
  not_after?, held?, replaces?: au_<ulid>,
  reason, created_at, revoked_at?, revoked_by?
}
```

- **Standing** lasts until it is revoked.
- **One-time** comes from an allowed request. It carries that `request` and the `subject_digest` of what was allowed: for a merge the repository, pull request and head commit; for a paid session the provider, account, amount and session id; for a release the artifact's digest. A use whose subject differs is refused with `request_changed`. It is consumed in the transaction that commits the use it allowed. A second use is refused with `authorization_used`. An unused one-time authorization ends at the first of these:
  - its request's binding ends: it is revoked with `revoked_by: binding_ended`;
  - `not_after`, 24 hours after it is given: a use after that is refused with `authorization_expired`.

  While an unused one-time authorization exists for a role, capability, scope and subject, a new request for that subject is refused with `request_closed`. The owner's yes is never withdrawn by an agent. A one-time authorization can't be replaced, only revoked.
- **Replacement.** An authorization row is never edited, apart from setting `revoked_at` and `revoked_by` once. A mode change, a clamp or a release from hold revokes the row, with `revoked_by` naming that operation, and creates a successor in the same commit whose `replaces` names it. A successor copies every field of the row it replaces except the one its operation changes. Replacement isn't a revocation for the cascade: the row's descendants are replaced in the same commit, each successor's `parent` naming its parent's successor. A call in flight across a replacement fails closed with `authorization_revoked` and is retried against the successor.
- **Revocation** commits at once. It cascades in the same transaction to every authorization whose `parent` chain leads to it. A call that depended on a revoked authorization is refused in its write transaction with `authorization_revoked`, the same check as `binding_ended`.
- **Conditions** are typed per capability and checked at the commit that uses the authorization. A condition kind that isn't in the registry fails closed. Merges and paid sessions use them (below).
- **One-time** authorizations made by `authority.decide` have mode `notify`: the owner said yes once, and is told when it ran.
- **Held** authorizations exist but grant nothing until the owner reviews them (see [Compatibility and migration](#compatibility-and-migration)). A use is refused with `authorization_held`. The owner releases one by replacing it with a successor that isn't held.
- **Expiry.** `not_after` is stored from the start. Enforcing idle expiry and renewal is later work and needs no schema change.
- **Ship scope in the pilot.** A Voyage records no Ship yet, so `ship:<id>` covers every Voyage in the Engine. This holds only while one Engine holds one Ship. If roles are registered for more than one Ship, a `ship:` authorization no longer covers any `voyage:` scope: such a call needs a Voyage-scoped authorization or is refused `no_authorization`. Recording a Voyage's Ship lifts this.

### Defaults

When a role is first bound, the Engine creates its default authorizations, `source: default`, from the table below.

| First mate | Mode |
|---|---|
| `voyage.*`, `threads`, `assignments.manage` | `automatic` |
| `narrative.write`, standing, scope `ship:<id>` | `automatic`. Held at migration like every default, until the first-binding card releases it. A handoff rebinds the role, so the row stays the same |
| `voyage.close`, `crew.bind` (sessions Marlotte started), `crew.roles`, `authority.delegate`, `ship.settings` | `notify` |
| `app.settings` | `approval_required` |
| `external.merge`, routine changes, under the merge conditions | `notify` |
| `external.merge`, consequential changes | `approval_required` |
| `external.paid_runs` | None until the owner establishes one (below) |
| `external.release` | `approval_required`. Only the owner can change it |

Every other role gets `voyage.*` and `threads` as `automatic`, and `external.release` as `approval_required`, so that it can ask. Everything else is `prohibited`.

A claim from a session Marlotte didn't start, and any change that moves a role's own rules toward `automatic`, always go to the owner.

### Merges

First mate merges a routine change and tells the owner afterwards. The Engine allows `external.merge` in `notify` mode only when the use records all of these facts for the exact head commit being merged and the base commit it was checked against:

1. **CI:** every required check passed.
2. **Reviews:** every required independent review is complete.
3. **Findings:** no blocking finding is unresolved.
4. **Scope:** the change belongs to an authorized assignment or Voyage, named by a ref.
5. **Classification:** routine (below).

**Who gathers the facts.** The host gathers the facts from the forge at that head commit and records them with refs. The requesting role never supplies them. The Engine checks that every fact is present, that each names the same head and base commit, and that none fails. It doesn't query the forge itself. A missing or failing fact makes the use `approval_required`; it is never treated as routine. The facts and refs are carried on `authority.used`.

**Land.** The owner's answer on a merge card is two writes in order: `authority.decide` for the request, then the Voyage journal's `acceptance` (or, on Return, `authority.decide` declined then a `return`) naming the request and the decision's receipt. An unknown outcome on either is looked up before anything is sent again, and the decision isn't undone if the journal write fails. When the head changes, the pending request is closed and nothing is granted. A new request for the new head is raised only once the host has gathered facts there, and none is raised while a required check fails. A routine merge has no request, and its acceptance is the record.

**How the host merges.** The host merges only that head commit, with the forge's head-commit match (`gh pr merge --match-head-commit <head>`), and never with an override of a required check. Before merging, the host checks that the base branch is still at the recorded base commit. If it has moved, the facts are stale and the host gathers them again for the new base. If they still pass and the pull request's diff is unchanged, meaning an identical patch-id of `git diff <base>...<head>`, the use goes ahead, and an owner's one-time allowance for that head still stands: the base is in the recorded facts, not in the one-time subject. Otherwise the use is `approval_required` again. A use under a one-time allowance re-checks facts 1 to 4 at use; the classification isn't asked again. Marlotte doesn't rely on the forge's strict up-to-date setting for this. The forge credential that merges should be held outside agent sessions. **Gap:** today agents use the owner's own `gh` and SSH credentials, so a session could merge without the Engine. Nothing in this amendment stops that. It stays open beside [K6](../SOURCES.md#open-conflicts) until the merge credential moves to the host. **Gap:** A-010 gives the host no caller identity of its own, so the Engine can't yet tell the host from a role, and "the requesting role never supplies the facts" can't be enforced. `authority.use`, `authority.outcome` and `authority.usage` become host-only once that identity exists.

**Consequential changes** are `approval_required`. A change is consequential if any of these holds:

1. It touches a path on the Ship's consequential list. A renamed file is checked against both its old and its new path. The list is Ship data in the Engine. For this repository the defaults are `crates/marlotte-engine/src/store/` (schema and migrations), the authority and credential modules as they are added, `docs/amendments/`, `docs/contracts/`, `docs/fleet/`, `docs/DIRECTION.md`, `docs/DECISIONS.md`, `docs/design/principles.md`, `.github/workflows/` and `.claude/settings*.json`. Including all of `docs/fleet/` and `docs/contracts/` is a deliberate default: every contract change asks the owner.
2. The pull request has the label `consequential`.
3. First mate declares it consequential: it touches permissions, security, stored data or previously approved product direction.
4. A reviewer's finding marks it consequential.

First mate's declaration, routine or consequential, and its one-line reason are recorded in the use and its receipt. Any of the four marks it consequential. A declaration of routine never overrides a path, a label or a finding. Narrowing the consequential list is an escalation (below). The label counts when it is on the pull request as the host gathers the facts. Removing it isn't controlled: while agents use the owner's forge account, the forge can't say who removed it.

**The charter.** This doesn't relax it. A standing authorization that names `external.merge` is the named authorization the charter requires for merging. Required checks are never bypassed.

### Paid sessions

A paid session needs a standing `external.paid_runs` authorization with conditions `{ provider, account?, budget?: { unit, limit, period: month | none } }`, on a Ship scope.

- **Establishing** one, or raising its limit, is an escalation. Only the owner allows it.
- **Within the budget** a session starts in the authorization's mode, `notify` by default.
- **Usage** rows are never deleted or changed: `usage { authorization, session, amount, unit, source, recorded_at }`. The host records each session's usage from the provider's reports, never the session's own role. The counted total is the sum for the current period, against the root authorization of any delegated chain.
- **Exceeding:** a start is refused with `budget_exceeded` when the counted total has reached the limit. The refusal raises an `approval_required` request to raise or extend the budget. When a running session reaches the limit, the host holds its new turns and raises the same request. The host doesn't stop a turn already in progress, so the counted total can pass the limit by at most one in-flight turn per concurrent session.
- **No budget.** By the owner's ruling of 17 Dec 2026 ("Why do we need a cap? We don't have a cap here."), a paid authorization may have no budget. That means no limit and no `budget_exceeded`, and usage is still recorded. Unknown usage, or a usage write that fails, doesn't hold the session; the app shows that the session's usage wasn't recorded. Adding a budget later is an escalation, as establishing one is.
- **Fails closed** (with a budget). Usage that is unknown, still missing when the host's usage poll for that turn completes, or in a unit that isn't the budget's holds the session and raises a request. It is never counted as zero.

### Release promotion

`external.release` is `approval_required` by default. The owner can delegate it later by changing its mode. Only the owner can: no role can delegate release.

### Uses and outcomes of external actions

The Engine never performs an external action. For `external.*`:

1. The host records the use with `authority.use { capability, scope, subject, facts }`. The Engine checks the authorization, consumes a one-time authorization in the same commit, and returns a use receipt. This happens before the host acts.
2. The host acts, then records the outcome with `authority.outcome { use, outcome: succeeded | failed | unknown, refs }`. A use with no outcome 15 minutes after it was recorded is `unknown`. It is computed when read, by one rule shared by every read and by the reconcile check before a new use. No event fires when the 15 minutes pass.
3. An `unknown` outcome is reconciled, never requested again. For a merge, the host checks whether the head commit is on the base branch. For a paid session, it reads the provider's usage. For a release, it reads the release channel. The reconciled outcome is recorded as a new outcome naming the earlier one.

### Requests

Claims and escalations share one record:

```
rq_<ulid> {
  kind: bind | grant | mode | external,
  role, capability?, scope?, mode?, subject?, facts?, conditions?,
  rule, session facts, code?,
  state: pending | allowed | declined | withdrawn | superseded | expired,
  not_after, decided_by?, receipt?
}
```

- `rule` names the authorization and mode that sent the request. `subject` and `facts` are what the owner is asked about, such as a merge's head commit and its recorded facts. `conditions` are those proposed for the authorization, such as a budget.
- A claim is a request of kind `bind`.
- **Withdrawn:** its session's binding ends or the session exits.
- **Superseded:** while it is pending, a newer request arrives for the same role, capability, scope and subject. A request that is no longer pending is never superseded.
- **Expired:** still pending at `not_after`, 24 hours after it was raised.
- A claim from a session Marlotte didn't start always goes to the owner with its code.

### Escalation

Escalation is any of these, for any role:

- gaining a capability or scope it doesn't hold;
- a mode of its own authorizations moving toward `automatic`;
- loosening a condition (budget, period, provider, account or `not_after`);
- a one-time authorization becoming standing;
- narrowing the Ship's consequential list.

Only the owner can allow an escalation. No role can allow its own. Any other attempt is refused with `escalation_requires_owner`.

Not escalation:

- **Delegation within the limits** below. The receiving role gains only what the giver already holds.
- **Lowering one's own mode** toward `prohibited`, which any role may do.
- **Revoking one's own authorization**, except one whose mode is `prohibited`. Revoking a `prohibited` row can lift a block, so it is an escalation.

**Binding is checked as escalation.** Anyone but the owner who binds a session to role R is refused with `escalation_requires_owner` if any of R's authorizations, counting the defaults that binding would create, exceed the caller's own: by capability, scope, mode or conditions. `crew.bind` can't be delegated without the owner.

### Delegation

A role holding `authority.delegate` may give another role an authorization within these limits. Breaking any of them is refused with `escalation_requires_owner`.

| Limit | Rule |
|---|---|
| Subset | Only a capability the giver holds, at a scope no wider than its own |
| Mode | No more automatic than the giver's own mode for that capability |
| Conditions | Never looser than the parent's: same provider and account, a limit no higher, a period no longer, `not_after` no later. Usage under a delegated paid authorization counts against the root budget |
| Kind | Standing only, from a standing parent. One-time authorizations can't be delegated |
| External | `external.*` is delegated only at `approval_required`. Release is never delegated by a role |
| Depth | A delegated authorization can't be delegated again unless the owner allows it |
| Rules | The giver sets the mode only on authorizations it gave. It can't move an owner-set rule, or any role's own modes, toward `automatic`. A delegation to a role that holds a `prohibited` authorization for the same capability on a scope that covers the delegated one is refused, because it would move that role's own mode toward `automatic` |

- `parent` is the giver's authorization for the same capability that the delegation was checked against.
- **Revoking** a parent revokes its children in the same commit.
- **Narrowing** a parent's mode or scope clamps its children in the same commit, by replacement. A child's successor has a mode no more automatic than the parent's new mode. A child whose scope falls outside the parent's new scope is revoked.
- **Revoking `authority.delegate`** stops further delegation but doesn't cascade. What was delegated hangs from the capability authorizations, not from `authority.delegate`. The owner revokes those directly, or revokes the parent.

### Attribution and audit

- Every receipt names the acting caller (`agent:<role>@<ship>`), its `binding` and `epoch`, the `authorization` it used, and the `rule` it ran under (mode and source).
- The owner is named as actor only when the owner acted. Owner receipts also carry `owner_channel` (`file` now, `signed` later), so changing the owner channel adds a value and migrates no record.
- No operation acts on behalf of the owner, and no agent is ever given an owner credential.
- A reversal is a new idempotent operation whose receipt names `reverses: <receipt>`. It is refused with `stale` if the target changed since. Nothing is rolled back or deleted.
- Receipts, authorizations, requests, uses, outcomes and usage are never deleted. A receipt, use, outcome or usage row never changes. An authorization's only change is setting `revoked_at` and `revoked_by` once; every other change is a successor row (see Replacement). A request's `state`, `decided_by` and `receipt` are set once, when it leaves `pending`, and never changed again. `authority.history { role?, capability?, since?, cursor? }` reads them by cursor. In the pilot no retention period applies to them: they, and any receipt they refer to, are exempt from the receipt pruning described in api.md. A retention period for authority history needs an owner-authorized amendment before promotion.

### Operations, refusals and events

- Operations, all version 1:
  - `authority.grant`, `authority.set_mode` (by replacement), `authority.revoke`, `authority.request`, `authority.decide`
  - `authority.use`, `authority.outcome`, `authority.usage`: the host's, and host-only once the host has a caller identity (see the gap under Merges)
  - `authority.history`, `authority.requests { state? }` (oldest first), `authority.done { since? }` (notify-mode uses)
  - `crew.roster`: per role, its state, holder, `since`, listening, `last_reconnect_at`, and each capability with scope and mode.
- Refusals:

| Refusal | When |
|---|---|
| `forbidden`, `reason` `no_authorization` | No authorization for the capability and scope |
| `prohibited` | The authorization's mode is `prohibited` |
| `authorization_used` | A one-time authorization was already consumed |
| `authorization_revoked` | The authorization was revoked or replaced before the use committed, including by its binding ending |
| `escalation_requires_owner` | A non-owner attempted an escalation, or broke a delegation limit |
| `budget_exceeded` | A paid start when the counted total has reached the limit |
| `request_changed` | The use's subject differs from what the owner allowed |
| `request_closed` | A decision or withdrawal names a request that is no longer `pending`, or a new request names a subject that already has an unused one-time authorization |
| `holder_changed` | A decision allows a `bind` request for a role whose holder changed after the request was raised. (A request whose own session's binding ended is withdrawn, and a decision on it gets `request_closed`.) |
| `authorization_held` | The authorization is held for the owner's review |
| `approval_required` | The authorization's mode is `approval_required`. The call raised a request, named with the authorization in the refusal. This refusal always names a pending request |
| `outcome_unknown` | A use of the same subject (the same pull request, paid session or release) while an earlier use's outcome is `unknown`. It names that `use`. The host reconciles and records the outcome it finds, then may use again |
| `facts_failing` | A use under a one-time allowance whose merge facts 1 to 4 no longer pass. It names the failing facts and the authorization. No request is raised, and the allowance stays unused until its `not_after` |
| `authorization_expired` | A one-time authorization was used after its `not_after` |
| `stale` | A reversal names a target that changed since the receipt it reverses |
| `bad_input` | A write names a value not in the Engine's registry, or is malformed |

- Refusal receipts are rate-bounded as in [A-010](A-010-crew-messaging.md)'s CM7: up to 5 a minute per token and 60 a minute per reason. Past that, the reply carries a receipt with no id and nothing is stored.
- Events: `authority.used` (with facts and refs for external uses), `authority.requested`, `authority.decided`, `authority.request_closed { state }`, `authority.outcome`.

### The interim owner channel

The owner token moves from `<home>/owner.token` to `<home>/private/owner.token`. The `private/` folder is 0700 and the file is 0600. Only the app's main process reads it; the renderer never does. The schema-7 migration removes the old-location file once the new one is written and flushed. If a crash leaves both files, the next start removes the old one before it serves. The crew CLI never falls back to the owner credential: a crew command without a binding is an error, and `marlotte call` sends the caller's binding.

**Protected paths.** `<home>/private/`, `<home>/owner.token`, other roles' binding files and `fleet.sqlite*`. Agents are kept from them in two layers, and both are required:

1. **Deny rules.** These cover the protected paths, plus running `marlotte-fleetd upgrade` and `marlotte-fleetd rollback`. Hosted crew get them from the host, and outside Claude Code sessions from the project settings.
2. **The harness sandbox's file-system read denial** for the same paths. A deny rule alone doesn't stop `cat` in a shell command.

**Who may roll back.** A rollback restores A-010's broader authority, `crew.admin` included. Only the owner may run `upgrade` or `rollback`, from the app or from outside any agent session.

**What this doesn't stop.** A program running as the same user without both layers can still read the file. That includes a hosted session whose sandbox is off or bypassed, and a Codex session unless its sandbox is shown to deny the path. **Gap:** for sessions the crew host doesn't run, both layers come from project settings, which an agent can edit in its own worktree. `.claude/settings*.json` is on the consequential list, but a local edit takes effect without a merge. The interim mitigation is managed settings, or protecting writes to those files. [K6](../SOURCES.md#open-conflicts) stays open. The planned replacement is signed application identity: the Engine accepts owner operations only from the signed app, and the file is retired. That replacement needs its own amendment after the signing experiment reports.

## Why

The owner's direction, 17 Dec 2026, recorded in the dogfood Engine (seq 403):

> "I want to correct our architectural direction before we introduce more restrictions.
>
> Marlotte exists to take work off my plate. Its security and authorization model should enable trustworthy autonomy while preserving the capabilities and efficiencies of the underlying Claude and Codex harnesses.
>
> I support protecting credentials, authenticating identities, preventing impersonation and requiring independent approval for privilege escalation.
>
> I do not support permanently preventing crew members from performing administrative actions that I explicitly authorize.
>
> First mate should be capable of managing Ship settings, crew membership, assignments, configuration and operational decisions within delegated authority. Global application settings are a separate scope, but even there I should be able to authorize First mate to make a requested change.
>
> Have Architecture revisit the permissions model around configurable, scoped capabilities. Support automatic execution, execution with notification, approval-required actions and prohibited actions. Support standing and one-time authorizations, revocation and an audit history.
>
> An agent must never need to impersonate me to perform an action I have authorized.
>
> Approve investigating signed application identity and a bounded local signing experiment. Approve sandboxing Engine-private data provided it preserves normal harness functionality. Do not adopt permanent blanket restrictions on settings or crew administration.
>
> Evaluate each additional restriction against the actual risk it mitigates, its effect on usability, its implementation cost and whether an existing harness protection already addresses it.
>
> Keep enrollment and desktop development moving. I don't want us to turn building an agent orchestration application into an endless security infrastructure project.
>
> The acceptance criterion is that I can delegate an outcome to First mate and trust it to manage the work independently until my judgment is genuinely needed."

The owner's answers, 17 Dec 2026 (seq 407). Each answer was a choice in the app; the questions are paraphrased.

| Question | Answer |
|---|---|
| Keep the owner key in a private file that only the app reads until signing lands, with the stated residual risk? | "Accept for now" |
| First mate's defaults for merging, paid-account sessions and release promotion? | "Merge: tell me after" |
| Authorize this contract change? | "Authorize it" |

The owner's refinement, 17 Dec 2026 (seq 408). It supersedes the merge, paid-session and release parts of seq 407:

> "First mate may merge routine changes within approved scope once CI passes, required independent reviews are complete, and blocking findings are resolved. Notify me afterwards. Escalate consequential changes to permissions, security, stored data or previously approved product direction. Paid sessions should support standing authorization per Ship, provider and usage budget. Ask me when establishing or exceeding that authorization, not for every individual session. Release promotion requires my explicit approval by default, with the ability to delegate it later."

A-010's fixed binding set gave a role either too little to manage work or, through `crew.admin`, everything. It also had no record of which authority an action ran under. This amendment removes four of A-010's provisional ideas. Each cost the owner approvals and mitigated little:

- a "never grantable" set;
- a declared-scope check;
- token rotation on every start;
- hidden provisional roles.

## Compatibility and migration

- **Schema.** Schema 7, in the `crew_messaging` build only, is additive over schema 6 (the narratives store, also crew-only), which is additive over A-010's schema 5. A schema number means one set of tables in every build. A default build keeps 5, 6 and 7 reserved and refuses a store at any of them as `schema_newer`, as A-010 says for 5, leaving it unchanged.
  - Each live binding's permissions become standing authorizations with `source: migrated`, never `owner`. Each permission maps to the capabilities it covered, at the mode First mate's default gives that capability, or `notify` where there's no default. `crew.admin` maps to `crew.bind` and `crew.roles` only.
  - Claims become requests of kind `bind`. No record is removed.
- **Roles already bound.** A role bound at migration keeps its migrated authorizations. It gets defaults only for capabilities none of them covers. A default never replaces or widens a migrated row.
- **Held at the first upgrade.** Every migrated authorization, of every role, and every default created for a role already bound, is `held` from the first upgrade to schema 7, not only on upgrading again. The first-binding card is the owner's review: it lists each role's held rows and releases them in one action, by replacement with successors that aren't held. Until then those roles' calls are refused with `authorization_held`.
- **First mate.** First mate's defaults go to the role named `first-mate`. The name chooses a default profile and grants nothing by itself. Binding is checked as escalation, so only the owner can bind it.
- **Upgrade.**
  - Use A-010's verified `upgrade`. A schema-7 Engine refuses a store at 5 or 6 with `upgrade_required`, as A-010 does for schema 4.
  - The migration writes `<home>/private/owner.token`, flushes it, then removes `<home>/owner.token`.
- **Rollback.**
  - Use A-010's verified `rollback`, run by the owner only (see [Who may roll back](#the-interim-owner-channel)). An Engine at 5 or 6 refuses a schema-7 store as `schema_newer`.
  - Rolling back restores the verified backup. It exports every authorization, request, use, outcome and usage row the backup doesn't hold, so nothing is lost.
  - The restored Engine mints an owner token at `<home>/owner.token` by A-010's start rule. That happens only because the old file is gone. It never reads the `private/` file.
  - While rolled back there are no authority operations, and the app can't answer requests.
- **Upgrading again after a rollback.** Nothing from the export is restored silently.
  - The Engine knows it is upgrading again when `H/upgrade/` holds an earlier `store.post-upgrade` whose manifest records an upgrade to schema 7.
  - The rows below 7 migrate afresh and are `held`, as at the first upgrade.
  - No paid session starts until the owner establishes its budget again.
  - Importing the export is a separate, owner-run step.
- **Clients.**
  - The `Marlotte-Owner`, `Marlotte-Binding` and `Marlotte-Caller` headers are unchanged.
  - Callers that relied on `crew.admin` need the matching capability.
  - The CLI's fallback from a role to the owner is removed.
- **Tests.**
  - Modes and authorizations: every mode and the mode order; one-time consumption, subject mismatch and expiry; a new request refused while an unused allowance exists for its subject; one-time replacement refused; replacement on mode change, clamp and release from hold, with every other field copied; revoking a grandchild's root after a mode change and after a clamp; a call in flight across a replacement refused and retried against the successor; cascade revocation of an in-flight call; clamping children when a parent narrows.
  - Escalation and delegation: every delegation limit, each escalation refusal, binding refused when the role, with its defaults, exceeds the binder; one-time delegation refused; and `forbidden` with no authorization.
  - Merges: each missing or failing fact, each of the four consequential marks, a renamed path, a head commit that moved, and a base branch that moved with the facts still passing and with them failing, a changed patch-id, and facts 1 to 4 re-checked under a one-time allowance.
  - External uses: use before action, each outcome, and reconciling `unknown` without a new request.
  - Paid sessions: budget refusal, the hold at the limit, and failing closed on unknown usage or a unit mismatch.
  - Attribution on every receipt.
  - Migration, rollback and upgrading again from schema-5 and schema-6 fixtures: every record kept, the old token file removed, every role's migrated rows and defaults held at the first upgrade and again after a rollback.

## Proposed: First mate's Pages and reports

> **Draft, not accepted.** Written on 23 Dec 2026 to carry out the owner's ruling of that day in [DECISIONS.md](../DECISIONS.md#owner-rulings-23-dec-2026), "First mate can do everything a Claude Code session can". The text above stands until the owner accepts these lines.

Add to the capability table:

| Capability | Also covers, for the role `first-mate` only |
|---|---|
| `voyage.read` | `reports.list` and `reports.show` of reports that name its own Ship or none, `pages.list` and `pages.read` of every revision in its own Ship |
| `voyage.write` | `pages.save` in its own Ship to create, edit and restore. Sharing a Page stays the owner's |

- No capability, default or stored row is added. First mate's existing `voyage.*` authorizations decide, so a hold, a Never or a messaging-only limit applies to these calls too.
- "A role's name grants nothing" changes to: a role's name grants nothing, but it decides what `voyage.read` and `voyage.write` cover for `first-mate`. Only the owner binds that role. The Engine takes the name from the binding's row.
- Another role's binding never reaches these calls through either capability. It reads only a Page revision the owner shared with it.
