# Sources

Where Marlotte's contracts and decisions live, and how far each one binds. Paths are from the repository root. `scripts/check-guidance` fails CI when a path here stops existing, or when a contract or decision record exists that this map does not list.

| Status | Means |
|---|---|
| Accepted | Current. Build to it. |
| Accepted, conflict open | Current, except that a later owner direction disagrees with the named part. Don't build on that part without the owner. See Open conflicts below. |
| Historical | Kept as written as a record. It is not current direction. |
| Proposed | Not decided. |
| Evidence | Shows what was observed. It is never the source of a decision. |

## Product and decisions

| Path | Status | Governs |
|---|---|---|
| [docs/DIRECTION.md](DIRECTION.md) | Accepted | Product direction, the first journey, product vocabulary |
| [docs/DECISIONS.md](DECISIONS.md) | Accepted, conflict open (K1) | The owner's decisions of 6 to 10 Dec 2026 and the rules that come from them |
| [HANDOFF.md](../HANDOFF.md) | Historical, 9 Dec 2026 | Start-up notes for the rebuild. Some lines are out of date, such as "Not here yet: … a CLAUDE.md" |

## Contracts

| Path | Status | Governs |
|---|---|---|
| [docs/contracts/fleet.md](contracts/fleet.md) | Accepted, conflict open (K2) | The Engine's ownership, recovery, worktrees and keeper |
| [docs/fleet/api.md](fleet/api.md) | Accepted, conflicts open (K3 to K7) | The Engine's wire API, quality targets and crate boundaries |
| [docs/contracts/app.md](contracts/app.md) | Accepted | The app and workspace |
| [docs/contracts/agents.md](contracts/agents.md) | Accepted, amended by A-001 | Crew, assignments, work for the person, and agents building the product |
| [docs/contracts/component-interchange.md](contracts/component-interchange.md) | Accepted | The component interchange format: media, plugin views and shared states |
| [docs/contracts/runtime-themes.md](contracts/runtime-themes.md) | Accepted | Runtime themes and packs |

## Design and UX

[docs/design/authority.md](design/authority.md) decides which design source wins and holds the status of every design spec. This map does not repeat it.

| Path | Status | Governs |
|---|---|---|
| [docs/design/authority.md](design/authority.md) | Accepted | Design precedence, and the status index of every spec |
| [docs/design/design-ledger.md](design/design-ledger.md) | Accepted, the record | Every design amendment, ruling and open question |
| [docs/design/principles.md](design/principles.md) | Accepted, owner direction | The owner's design principles, with the disagreements still to settle |
| [docs/design/editorial-restraint-amendment.md](design/editorial-restraint-amendment.md) | Accepted, permanent amendment of 10 Dec 2026 | Product language, interface copy and composition, and engineering autonomy (§27) |
| [docs/design/product-terminology.md](design/product-terminology.md) | Accepted | The words the interface uses |
| [docs/design/components.md](design/components.md) | Accepted | Which shared components exist, are planned or are only specified |
| [docs/design/ux-review-workflow.md](design/ux-review-workflow.md) | Accepted | When a change needs a UX review, and how to get one |
| [docs/design/reviews/](design/reviews/) | Evidence | Past UX review records |

Some design specs cite code, assets and review records under `crates/marlotte/` and `docs/design/` that arrive with the rest of the UX work. Until they do, a cited path that is missing is not an error in the spec. Don't recreate it.

## Build, checks and release

| Path | What |
|---|---|
| [Cargo.toml](../Cargo.toml) | The workspace, lints (`unsafe_code = "forbid"`) and the dev profile |
| [.github/workflows/ci.yml](../.github/workflows/ci.yml) | CI on every push to main and every pull request |
| [.github/workflows/nightly.yml](../.github/workflows/nightly.yml) | Signed nightly prerelease on every push to main that touches code |
| [.github/workflows/promote.yml](../.github/workflows/promote.yml) | Manual promotion to Beta or Stable |
| [scripts/bundle-app](../scripts/bundle-app) | Builds the app bundle |
| [scripts/check-guidance](../scripts/check-guidance) | Checks this map and the charter |
| [scripts/check-engine-deps](../scripts/check-engine-deps) | Checks the crate boundaries. Its header lists what it cannot see |
| [scripts/heavy](../scripts/heavy) | Runs one heavy command at a time across the worktrees on a Mac |

## Open conflicts

Each row names text that stays as written until the owner approves an amendment ([docs/amendments/](amendments/README.md)). A change that touches the behaviour in a row says so in its change note. An accepted amendment moves its row to Settled below, and each file it changes gets a one-line pointer to it.

| ID | Where | What disagrees | Until it is settled |
|---|---|---|---|
| K1 | DECISIONS.md, "Rust, with a fast loop from data" | The owner is reviewing the app's UI stack. Later direction outside this file differs from this section. | Don't reopen or act on the stack question. Keep Engine work independent of any shell. |
| K2 | contracts/fleet.md:11, "Port Fleet Classic's session keeper" | The owner accepted the behaviour, not a verbatim port: agents survive a restart and replay from the last committed output. | Build the behaviour. Classic's acknowledge-before-commit and its lost spool do not carry over. |
| K3 | fleet/api.md:21, Durable | The guarantee does not hold today. An acknowledged report can be lost and its number reused. | Treat it as a known defect, and don't build on the guarantee. Fixing the code to meet the guarantee needs no addendum. It does need an authorization that covers it and an independent review. |
| K4 | fleet/api.md:107, keys forgotten after 90 days | Owner direction: consequential retries are deduplicated durably, and an expired ordinary retry is refused. | The change that implements it carries the addendum. |
| K5 | fleet/api.md:162 against :123, receipts | The two lines disagree with each other. Owner direction: consequential mutations, access and authenticated refusals leave receipts, ordinary reads need not, and the refusal flood is bounded. | As K4. |
| K6 | fleet/api.md:93 and :158, a socket caller holds every permission | Owner direction: running as the same user is not authority. | As K4. |
| K7 | fleet/api.md:226, a cursor not in Fleet's form is `bad_input` | Planned: a typed refusal for an incompatible cursor. | As K4. |
| K8 | Joint baseline, WS1 PROP-3: the Engine's identity | Not decided: `engine_id` with an epoch, or a lineage record. | Don't freeze the Engine's identity on the wire. Work that needs it stops and asks. |
| K9 | Joint baseline, gap G12: missing sources | The formal ADRs (ADR-001 to ADR-066), the DOM, DT, A01 and A02 records, the INV reports and the stage 4 to 6 sources are in no archive this map can cite. | Formal ADRs govern until amended, but their text is missing. If a change depends on one, say so in the change note and ask. Don't reconstruct it. |
| V1 | Fleet as a product word in DIRECTION.md and the contracts | The [editorial amendment](design/editorial-restraint-amendment.md) and [product terminology](design/product-terminology.md): the interface says Engine, and code and contracts keep Fleet. | Interface copy says Engine. Don't rename code or contracts for it. |

## Amendments

Each proposed or accepted amendment, from the day it is written. See [docs/amendments/](amendments/README.md).

| Path | Status | Changes |
|---|---|---|
| [docs/amendments/A-001-classic-isolation.md](amendments/A-001-classic-isolation.md) | Accepted, 12 Dec 2026. Its mechanisms are unvalidated candidates | docs/contracts/agents.md: agents Marlotte starts inherit nothing from Armada Classic |

## Settled

Conflicts closed by an accepted amendment. None yet.

| ID | Closed by |
|---|---|

## Outside this repository

The joint architecture baseline that applies is *Marlotte Joint Baseline v1.0, UX Supplement 1* (11 Dec 2026, sha256 `ca8b6e5ab9f517b3c9504e3c89b7fe2969cc435227ca4a90b1dd786ea01f60b0`). It is held outside the repository with the raw evidence behind it. Its decision ledger, evolution obligations and findings move into `docs/architecture/` when the owner approves the import. Until then, ask for the part you need, and don't reconstruct it from memory or old branches.
