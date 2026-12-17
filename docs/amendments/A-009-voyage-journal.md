# A-009: The Voyage journal, and the store's migration safety

| Field | Value |
|---|---|
| Status | Accepted |
| Authorized | Owner, 16 Dec 2026: his approval, as recommended, of the dogfooding proposal's Voyage journal (OD2: four operations, one numbered migration, the `voyage.recorded` event, retention for the Voyage's life and the K3 fix on its write path, with an independent review), asserted entries (OD3), the backup and restart fix landing first (OD4), the command line as the sync transport with a read-only MCP connection (OD5) and the external backfill (OD7), recorded in DECISIONS.md, Owner rulings, 16 Dec 2026; and, the same day, his explicit approval of the two new permissions `voyage.read` and `voyage.write` and of merging this change |
| Closes | None |
| Changes | docs/fleet/api.md, docs/SOURCES.md |

## Change

**Retention.** A Voyage's journal entries are kept for the Voyage's life. They are append-only: the store refuses an update, a delete or an insert that would replace an entry. No sweep, setting or operation ages them out, and the 90-day event and report sweep does not touch them. A correction is a new entry that supersedes the old one. Removing a Voyage needs its own authorized operation; none exists.

**Durable deduplication for `voyage.record`.** `voyage.record` requires an idempotency key of 1 to 128 printable ASCII characters. The entry keeps the key and the canonical call for its life. A repeat by the same caller returns the first `{ id, seq }` and records nothing new: within 90 days with the first receipt, after them under a new receipt. A repeat with a different call is `refused` with `idempotency_key_reused`. `voyage.entries` with `key` settles an unknown outcome for the caller that wrote it. Every other operation keeps the 90-day window, and refusing an expired ordinary retry is still owed under K4.

**Permissions.** Two permissions join the closed list: `voyage.read` for `voyage.brief`, `voyage.list` and `voyage.entries`, and `voyage.write` for `voyage.record`. They grant nothing beyond the journal. A network caller holds them only when granted explicitly. A same-user socket caller holds every permission until K6 closes, so the split binds a read-only client by its own discipline, not yet by the Engine. Only the Engine records a `supervised` entry. Every entry is `asserted`, and so is the caller identity it names.

**Migration safety.** Before it moves `fleet.sqlite` to a newer schema, the Engine checks the store's integrity, copies it to `backups/`, flushes and checks the copy, then applies every pending migration in one transaction. If a step fails, the store is unchanged. A newer schema, and schema 3, which A-005 keeps for its isolated store, are refused before anything in the store changes. A refused store keeps the Engine down: it writes the reason to `fleet.refused` and exits 0, so launchd does not restart it into the same refusal, and a client start reports the reason. A refused start on an unchanged store reuses its checked copy. A copy that no longer checks out is kept, and the migration is refused.

**Durability.** Every commit and checkpoint asks the drive to flush its cache (`fullfsync`, `checkpoint_fullfsync`). This is the K3 fix on the journal's write path. K3 stays open until power-loss evidence shows the guarantee holds.

It carries K4 for `voyage.record` only. K3, K4 and K6 stay open. The operative text is in [the API specification](../fleet/api.md#voyage-journal).

## Why

On 16 Dec 2026 the owner approved building Marlotte in Marlotte, including a Voyage journal in the Engine with one storage migration, entries kept for the Voyage's life and an independent review before it lands, and a small backup and restart fix landing first. Retention, deduplication, permissions, migration safety and durability are guarantees of the Engine contract, so they are written here as well as in the specification.

The permissions follow from the approved operations. Each operation names a permission from a closed list, and the approved read-only MCP connection needs a grant that reads without writing. The split widens no caller's authority.

A-005 says "Keep the v1 migration list unchanged." That sentence sits in its isolated Q2 format, which also says no Q2 type or selector enters v1 automatic migration. It keeps the Q2 store out of the v1 list; it does not freeze the list against an authorized v1 migration. Migration 4 leaves 3 unused, and the Engine refuses a schema-3 store without reading anything into the number, as A-005 requires. There is no conflict.

## Compatibility and migration

Migration 4 adds the `voyage_entries` table and its triggers. No existing row changes. A store at schema 1 or 2 moves forward after its backup. There is no downgrade: an Engine older than this change refuses a schema-4 store with `internal` and exits 1, so launchd restarts it; the backup is the way back. An older client that starts an Engine on a refused store waits for its socket and times out, because it does not read `fleet.refused`. [docs/fleet/recovery.md](../fleet/recovery.md) gives the steps to put a store back on its backup and what becomes of the work recorded after it.

Implementation gaps: K3 is unproven; backups are never pruned and add a copy of the store per schema step and per changed store; attachments are not in the backup, and migration 4 does not touch them; `voyage.list` is not paged; the provider-store check on refs cannot see a hard link into a store.

The backup and restart fix lands in the same change as the journal, ahead of it in the branch except for the refusal exit, which follows the journal commit. Merged together, no Nightly carries migration 4 without the backup and the refusal exit, which is what the ruling's order protects. Number A-009 was allocated by Architecture on 16 Dec 2026 after checking the register, every local branch and every worktree.
