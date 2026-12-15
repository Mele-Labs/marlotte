# A-005: Qualified resume and evidence resolution

| Field | Value |
|---|---|
| Status | Accepted |
| Authorized | Owner, W1.4b-2, 14 December 2026 |
| Closes | None |
| Changes | docs/fleet/api.md |

## Change

This proposal defines an opt-in, isolated read profile called Q2. It applies only to separately enrolled stores. It grants no implementation, migration or deployment authority. Existing v1 behavior stays unchanged. K3–K8 remain open for their respective decisions and evidence. The profile cannot establish trust in the installed Engine.

### A · Continuation and ownership

One Engine owns one protected scope with one active writer. The host authenticates that writer and binds its durable enrollment to the Engine, history generation, scope and specific store object. Provision a protected local witness outside the store's copy and restore domain. It records that binding, a monotonically fenced ownership generation, the last sealed commit with its full ordered prefix commitment and at most one prepared successor. A reader retains its last verified boundary independently of new responses.

Enroll only by explicit authority over a fresh or verified staged snapshot. Never initialize a missing witness from the database on reopen. Verify the bound object before opening for effects and prevent substitution throughout use. Paths, caller labels, file modes, a lock beside the database and copied IDs cannot establish provenance. The host must prevent direct access, duplicate enrollment as the same writer and stale writes across copies. If it cannot, keep the domain closed.

Acquire exclusive ownership across the domain before recovery. Fence prior holders at every commit and release of data, including maintenance, recovery and adoption. Lease expiry alone cannot fence a stalled writer. Renew the fence on clean restart while preserving writer identity and history. Close admission, drain or invalidate outstanding work, persist a clean boundary and relinquish ownership on orderly stop. After interruption reconcile first. Rotation of the enrolled writer, replacement, restore and fork require revoking old authority, a fresh history and explicit resync. Retire only after all pending work and dependent references are accounted for. Preserve protected non-reuse evidence under the retention policy. Never recycle a retired identity.

**Limit of proof.** A simultaneous rollback of the store, witness, reader and every other trusted observation can be indistinguishable from a valid earlier restart. This profile proves continuity relative to surviving trusted evidence only. Known or suspected joint restore requires quarantine even if values agree. Stronger detection requires an independently surviving authority. Never claim absolute freshness.

### Durable transitions

Serialize changes affecting qualified results under the fence. Use an immutable transition ID bound to predecessor, successor, scope and ownership. A commitment covers the exact versioned ordered events, report revisions, attribution, labels and projection inputs. In the bounded profile compare full canonical values. A marker alone is insufficient.

1. Verify the sealed predecessor. Durably prepare its unique successor in the witness while retaining the predecessor. Block qualified reads and competing writes.
2. In one durable store transaction commit the matching marker, affected records, events, required receipt and deduplication evidence. Revalidate the committed result against the prepared values.
3. Atomically and durably replace the witness state with the matching seal. Only then acknowledge or serve. A lost acknowledgment leaves delivery uncertain. Reconcile by authenticated intent and receipt without resending.

After any cut reacquire exclusive control and inspect durable state, including journal recovery. A new fence may complete the exact prior intent after verifying its recorded ownership chain. It cannot invent a replacement transition.

|Witness and store under verified ownership|Only permitted outcome|
|---|---|
|Sealed, no intent, exact matching store and no contrary surviving evidence|Resume through that seal after reader verification.|
|Prepared, exact committed successor including receipt|Finish that seal once, then reconcile delivery.|
|Prepared, old store only|Hold. Clear only with independent positive proof of abort before commit and durable cancellation of that intent. Absence of a row proves nothing.|
|Torn or missing state, mismatched marker or prefix, multiple owners, regression or undecidable outcome|Quarantine affected scope, widen if uncertain, preserve evidence and require validated recovery.|

No atomic commit across stores is presumed. A failed sync or an interrupted recovery re-enters the same table. After any failed sync require fresh proof of durability for all affected state before sealing or serving. Rereading matching bytes cannot establish that proof. Hold affected mutations and qualified reads during quarantine. Reconcile possible acknowledged loss and outstanding effects before reopening. Resync alone cannot clear quarantine.

### B · Identity and exact resolution

A consequential reference carries immutable issuing origin including issuance history, an opaque logical ID unique in that origin, exact immutable revision and separate integrity evidence over versioned content, metadata, attribution and dependencies. Allocate once with the creation event. A number is local display data. Equal bytes, event position or number cannot select another record. Never reuse an identity after loss or expiry.

Require authorized membership in the verified snapshot and independently compare all four reference dimensions before releasing a report. Carry provenance through citations, assessments and decisions. Withhold unavailable, altered or expired revisions and invalidate dependent assessments until reverified. A fork may revalidate a pre-split reference only with independent ancestry evidence and exact membership. It inherits no right to continue the former history. Never rewrite an old citation on resync.

### C · Disclosure and independent work

Authenticate and authorize before protected discovery. Bind the session and each operation to the intended peer, principal, recipient, scope, sharing decision, projection, grant generation and fresh single-use request ID. Require whole-scope discovery and report read for exact lookup. Snapshot and replay additionally require events read. Each derivative requires its own authorization and inherits all source restrictions. Unknown classifications and unapproved sharing fail closed.

Use one protected dispatch policy. Refuse limited scope before inspecting page contents, even for empty or wholly readable pages. For callers lacking discovery or requested authority return one invariant denial with fixed status, headers and body across missing, malformed, mixed and present cases. Expose no payload, summary, ID, count, cursor, gap, existence hint, receipt or detailed error. Avoid data-dependent work before denial and assess timing separately.

Close legacy calls, lists, catalogues, health, status, live streams, exports and alternate CLI or tool paths into this domain. Protect logs, diagnostics, caches, backups and witness values equally. A client filter cannot repair disclosure. Treat protected data release as consequential access. Durably audit authorization before release, record authenticated refusals within bounded admission and keep receipts internal. Separate audit writes from replay positions. On required audit failure block disclosure and signal privately. Never imply receipt proves delivery.

Serialize final authorization and release against revocation. Recheck at client application. On withdrawal invalidate pending requests, close access to cached views and derivatives, and reject old replies even after equivalent grants return. Require fresh authorization and a fresh request. Already released bytes cannot be recalled. Preserve independently authorized drafts, selections and uncertain intents separately. Never infer command failure or retry permission from a read.

### D · Qualified reads

Negotiate a static profile. Before sending any saved position or reference, independently verify the intended enrollment, peer, authorized scope, recipient and sharing grant. Never send saved evidence to a candidate to discover whether it belongs there. Use an explicit version and one protected request path. Q2 admits only an authorized snapshot, events.since and reports.show. No public mutation or live subscription. The initial domain allows up to four immutable note reports and four corresponding creation events, at most 64 KiB of canonical snapshot data. Refuse unsupported data or overflow without truncation. Preserve existing retention obligations. If an expiry or maintenance transition cannot be safely represented, stop serving before expiry and require authorized lifecycle handling.

Bind each success to the operation, request context, codec, verified source, scope, history, writer and fresh committed head. Resolve a reference against that head or produce an authorized snapshot. For replay also bind the exact saved boundary and terminal cursor. Verify the independent high-water and entire saved prefix against one consistent sealed snapshot. Require complete ordered coverage to the head, each expected identity exactly once, with no gap, substitution, skipped event or unknown semantics. An empty suffix qualifies only with fresh positive proof of that same head.

Validate at origin before release and at the typed client before use. Permit one outstanding read per view. Superseding a read cancels its installation right. In one atomic operation compare the active enrollment, grant, unique pending request, prior view and checkpoint against their values at issue, require a nonregressing verified head, consume the installation right and install projection and checkpoint together or neither. Discard late replies even within the same grant. A separate lookup cannot advance the replay position. An interruption must leave the last verified pair intact and unavailable as current until revalidated. A durable client must recover that pair atomically before exposure. A derived view needs a separately authorized snapshot or a successfully installed projection. It cannot certify replay. Currency extends only through the verified boundary. Explicit resync constructs separate state from a newly authorized full snapshot.

### Isolated format proposed for qualification

Use a separate, host-bound private endpoint. The profile is a closed unit. No Q2 type or selector enters v1 negotiation or automatic migration. The following field sets are exhaustive for this bounded profile.

- Static GET /q2/profile returns only the constant profile name Q2. Its definition fixes the entire codec and capability set. No per-store negotiation. POST /q2/call accepts UTF-8 JSON with exactly `v=2, op, request, principal, recipient, scope, epoch, projection, input`. Bind the verified peer and sharing decision in trusted session state. Match every claimed field against that state. The server admits each request ID once. Bind it to a unique session and invalidate outstanding IDs across reconnects.
- `snapshot` takes an empty object under explicit enrollment or resync authority. `events.since` takes `{prior}`. `reports.show` takes `{prior, reference}`. Projection must equal the requested operation. Prior and head use `{engine, history, writer, scope, commit, position}`. Position zero denotes genesis. Creation events begin at one. For a fresh report-only reader the host must independently issue a verified genesis prior for the authorized enrollment with boundary discovery, without revealing event data. Absent this authority or proof refuse lookup. This prior conveys no replay or snapshot rights. A commit token selects an exact protected prefix. A reference uses `{originEngine, originHistory, logical, revision, integrity}`. Integrity is a separate immutable token resolving to the exact protected canonical report value. It conveys no rights. The reader compares its retained expectation independently through the trusted verifier. The verifier returns only the authorized verdict for the submitted item or page. Never disclose witness contents or event prefixes to a report-only reader. Never accept token equality alone.
- Success returns `{v, op, request, epoch, head, result}` bound to the authenticated request. Snapshot result is an array of ordered rows, replay result is an array of only ordered rows following prior, lookup result is exactly `{report, reference}`. Each row binds `{position, event, reference, report}`. Use the v1 report and report.created event fields at 070b0ec8547eabade225a860dcd3c356df15f13f for note-only values, excluding unsupported variants. Validate event data against the report. No hidden source labels or unrelated history in lookup replies. Require trusted local verification of head and completeness independent of the response. A report-only recipient must also be allowed to discover returned boundary metadata.
- For protected calls use HTTP 200 for success, 403 with fixed `{"error":"Denied"}` for denial, 409 with only `{"error":code}` for authorized distinctions in the compatibility section. Treat disconnect, malformed or unbound response as interrupted locally. Use opaque independently allocated 128-bit IDs in lowercase hexadecimal for new identity tokens, unsigned decimal integers for position, version and epoch. Reject duplicate keys, unknown fields, inconsistent types, conflicting success and error fields and any mismatched binding. Canonical values use compact sorted-key UTF-8 JSON with original string values, no floating point, no normalization and one deterministic escaping convention (serde_json at the qualified pin).
- Create a dedicated Q2 schema with SQLite user_version 3 only in the isolated domain. Keep the v1 migration list unchanged. Require a Q2 format marker as well as the version. Store a singleton binding and current commit, one immutable row per position with unique event ID, logical identity and integrity token, and transactional receipt and intent records keyed by authenticated identity and intent. Keep independent protected witness state for the active binding, fence, seal, exact ordered values with restrictions and optional prepared transition. Keep the adoption selector in that same witness authority. Store each immutable value once per history in the witness with bounded prefix indexes. Never accumulate full snapshots per read or unbounded intent history. Refuse further admission before exhausting protected audit or recovery capacity. Preserve old sealed prefix associations while needed. Do not infer enrollment from a schema number. This is a logical schema for the bounded experiment only.

## Why

05-C3 A–D require continuity, distinct logical identity, recipient-specific disclosure and explicit compatibility. W1.3 observed six silent v1 substitutions and event summaries despite denied report access. W1.4a observed identical fourth reports and cursors across independent stores. Its in-memory guard rejected all seven substitutions and accepted an intact continuation. The shared-input rollback control also succeeded. Independent review confirmed the comparisons and identified the assumed witness, authorization and snapshot as limits. These findings establish no production enforcement.

## Compatibility and migration

|Pair or condition|Proposed disposition|
|---|---|
|v1 on legacy data|Existing contract only. No qualified status.|
|Q2 client on v1 or incomplete capabilities|Unsupported. Stop before sending protected inputs.|
|Old client, omitted version or numeric-only read on protected data|Refuse before lookup. No implicit newest version or fallback.|
|Q2 on Q2 with matching capabilities, authorization and proof|Only eligible combination. Strictly validate envelopes, bindings and results.|
|Unknown version, incompatible codec, ambiguous result or unknown event|Stop with no data or checkpoint advance. Never skip ahead.|

Within discovery authority distinguish Legacy, Unsupported, Foreign, Diverged, Behind, NoProof, Unavailable, Integrity, Gap, Coverage and Interrupted. These identify incompatible input, missing capabilities, another Engine, a changed history, a regressed head, absent proof, unavailable revision, altered values, retention loss, incomplete ordering and an interrupted read respectively. Denial takes precedence wherever details would disclose protected information. These rules replace v1 defaults for version selection, additive skipping, receipt exposure and cursor handling only within the proposed profile.

Quiesce work and check pending intents, owners, versions, rollback readers, permissions and capacity for the original, verified journal-consistent backup, staged copy, witness and recovery margin. Stop on unresolved work or inadequate resources. Keep the original closed and protected. Stage separately behind a newer schema guard and host exclusion of older binaries. No automatic upgrade on open. Reject unsupported rows and unproved lineage. Any explicit import gets fresh provenance without retroactive validation of legacy references.

Verify every staged row, policy and seal before explicit adoption. Persist the old and candidate bindings and adoption intent under the exclusive fence. Switch authority through a single durable active-generation selector only after the candidate is sealed. Recover an interrupted switch from the verified selector and matching generation. If ambiguous, preserve both and hold. Never serve both. Before adoption an abandoned stage may leave the verified original active. After adoption roll software back only to a compatible reader or repair forward. Never restore stale state to downgrade a binary.
