# Putting an Engine store back from its backup

This runbook puts an Engine home's `fleet.sqlite` back to the copy the Engine made before a migration. You need only this repository, a Mac terminal and the tools macOS ships: `/usr/bin/sqlite3`, `shasum`, `lsof`, `launchctl`, `cp` and `mv`. It does not need a running Engine or a working `marlotte` command.

It is a guide. It decides nothing: the Engine's behaviour is in [api.md](api.md#where-the-engine-lives) and the migration rules in [A-009](../amendments/A-009-voyage-journal.md). A test in the Engine, `store::recovery`, runs every block marked `runbook:` below, in order, against a disposable home. If you change a block, run `scripts/heavy cargo test -p marlotte-engine recovery`.

**From schema 11, 10 or 9 back to an earlier crew schema, use `marlotte-fleetd rollback` instead.** Steps 1 to 6 are for the default build, whose stores go from schema 2 to 4. A crew store upgraded with `marlotte-fleetd upgrade` has a proven backup under `upgrade/`, and one command does the rest: stop the Engine (step 2), then follow [With `marlotte-fleetd upgrade` and `rollback`](#with-marlotte-fleetd-upgrade-and-rollback). Do not run steps 3 to 5 as well.

## Whose home is it

Decide this before anything else.

| Home | Who may restore it |
|---|---|
| The owner's everyday home, `~/Library/Application Support/Marlotte/Fleet`, used when `MARLOTTE_FLEET_HOME` is unset | Only with the owner's explicit authorization, given for this restore. It stops and changes his login item and his data. A standing approval or an earlier restore does not cover it |
| The dogfood home: the dedicated `MARLOTTE_FLEET_HOME` First mate keeps for building Marlotte in Marlotte, outside `~/Documents` and outside `~/Library/Application Support/Marlotte` ([DECISIONS.md, Owner rulings, 16 Dec 2026](../DECISIONS.md#owner-rulings-16-dec-2026)) | First mate, after writing down why, which backup and what the restore loses, in the Voyage's crew evidence under `.marlotte/crew/evidence/` |
| A disposable home under a temporary folder | Anyone working in it |

Never restore one home from another home's backup. A backup has no mark that says which home made it, so take it only from `backups/` inside the home you are restoring.

## When to use it

Use it when a newer build moved the store to a schema an older build cannot open, and you must go back to that older build. The older Engine refuses the newer store and stays down, and there is no downgrade ([A-009](../amendments/A-009-voyage-journal.md#compatibility-and-migration)). Use it too when the store fails `PRAGMA integrity_check` and a backup is the only clean copy.

Fix forward instead when any of these holds:

- The newer build runs and its fault can be fixed by a further build. Everything recorded since the backup stays where it is.
- Work recorded since the backup matters and cannot be recorded again. A restore takes it out of the live store (see [Work recorded after the backup](#work-recorded-after-the-backup)).
- `fleet.refused` gives a reason that is not about the store, such as a socket path that is too long or a listener that could not start. A restore does not help with those.

## 1. Find the home

Open Terminal and start a recovery shell. Every block below is written for it. If a check fails, the shell ends and you are back at your usual prompt; nothing after the failed check ran. Start the shell again, run this block again, and carry on from the step that failed.

```sh
/bin/sh -eu
```

For the dogfood home or a disposable home, set `MARLOTTE_FLEET_HOME` first, in the recovery shell: `export MARLOTTE_FLEET_HOME=/path/to/home`. For the everyday home, check that it is unset: `echo "${MARLOTTE_FLEET_HOME:-unset}"` prints `unset`.

<!-- runbook: find-home -->
```sh
FLEET="${MARLOTTE_FLEET_HOME:-$HOME/Library/Application Support/Marlotte/Fleet}"
test -d "$FLEET"
echo "Engine home: $FLEET"
ls -la "$FLEET"
```

Read the path it prints. If it is not the home you mean to restore, stop.

## 2. Stop the Engine

Quit the Marlotte app first, with Command-Q. Until the restore is finished, run no `marlotte` command other than the stop below: any client that finds no Engine starts one, and a newer Engine would migrate the store again.

Stop it in this order, and go to the next way only if the one before did not stop it. Some commands here fail when there is nothing to stop. That ends the recovery shell, which does no harm: start it again at step 1.

**With the command line.** This works when the CLI runs and the Engine answers.

```sh
marlotte engine stop
```

**The login item, for the everyday home only.** The login item `com.marlotte.fleet` runs only the everyday home, never a `MARLOTTE_FLEET_HOME`. An older Engine that refuses a newer store exits with a failure, so launchd starts it again and again until you take the item out. These commands change the owner's launchd setup: run them only under the authorization above.

```sh
launchctl print "gui/$(id -u)/com.marlotte.fleet"
launchctl bootout "gui/$(id -u)/com.marlotte.fleet"
launchctl disable "gui/$(id -u)/com.marlotte.fleet"
```

`print` shows whether it is loaded and its `pid`. `bootout` stops it and unloads it. `disable` keeps launchd from loading it again at the next login, in case the Mac restarts before you finish. Leave the file `~/Library/LaunchAgents/com.marlotte.fleet.plist` where it is. Step 6 turns the item back on.

**By process, as a last resort.** The running Engine holds `fleet.lock`. Find the process that holds it, ask it to stop, and wait up to 10 seconds:

```sh
/usr/sbin/lsof -t "$FLEET/fleet.lock"
kill -TERM <the pid it printed>
```

Use `kill -KILL` only if it is still there after 10 seconds. Never stop a process you did not find this way.

Then check that nothing holds the store:

<!-- runbook: check-stopped -->
```sh
held=$(/usr/sbin/lsof -t "$FLEET"/fleet.sqlite* "$FLEET/fleet.lock" 2>/dev/null || true)
if [ -n "$held" ]; then echo "Still held by process $held. Stop it first."; exit 1; fi
echo "Nothing holds the store."
```

## 3. Set the store aside

Move the store, its write-ahead log, its shared-memory file and the last refusal into a dated folder inside the home. Never delete any of them. The log can hold the newest committed work, and a log left beside a restored store would be applied to the wrong database.

<!-- runbook: set-aside -->
```sh
ASIDE="$FLEET/set-aside-$(date -u +%Y%m%d-%H%M%S)"
mkdir -m 700 "$ASIDE"
for f in fleet.sqlite fleet.sqlite-wal fleet.sqlite-shm fleet.refused; do
  if [ -e "$FLEET/$f" ]; then mv "$FLEET/$f" "$ASIDE/"; fi
done
ls -la "$ASIDE"
```

If you started the recovery shell again after this step, find the folder again with `ASIDE=$(ls -d "$FLEET"/set-aside-* | tail -1)`.

## 4. Pick and check the backup

Backups are `backups/fleet-schema<n>-<print>.sqlite`, where `<n>` is the schema the store had before the migration. Pick the schema the build you are going back to knows, then the newest copy of it. Every Engine before migration 4 knows schema 2, which is what the block sets. For a build that knows another schema, change `SCHEMA` in the block to that number. To use another copy, set `BACKUP` to its path before you run the block.

<!-- runbook: pick-backup -->
```sh
SCHEMA=2
BACKUP="${BACKUP:-$(ls -t "$FLEET"/backups/fleet-schema"$SCHEMA"-*.sqlite | head -1)}"
test -f "$BACKUP"
echo "Backup: $BACKUP"
```

`<print>` is the first 16 hex digits of the SHA-256 of the live `fleet.sqlite` at the moment the Engine copied it, not of the copy, or a ULID when the store's log could not be emptied first. The copy is written fresh with `VACUUM INTO`, so `shasum` of a backup does not match its name, and that is expected. Check the copy itself: it must pass its integrity check and hold the schema you picked. The block prints the copy's own SHA-256 so that step 5 can compare against it.

<!-- runbook: verify-backup -->
```sh
check=$(/usr/bin/sqlite3 -readonly "$BACKUP" 'PRAGMA integrity_check;')
echo "Integrity: $check"
test "$check" = ok
version=$(/usr/bin/sqlite3 -readonly "$BACKUP" 'PRAGMA user_version;')
echo "Schema: $version"
test "$version" = "$SCHEMA"
shasum -a 256 "$BACKUP"
```

## 5. Put it in place

Copy the backup beside the store under another name, check that the copy is the same bytes, then rename it into place. The backup stays in `backups/`.

<!-- runbook: restore -->
```sh
test ! -e "$FLEET/fleet.sqlite"
test ! -e "$FLEET/fleet.sqlite-wal"
cp "$BACKUP" "$FLEET/fleet.sqlite.restoring"
chmod 600 "$FLEET/fleet.sqlite.restoring"
test "$(shasum -a 256 < "$BACKUP")" = "$(shasum -a 256 < "$FLEET/fleet.sqlite.restoring")"
mv "$FLEET/fleet.sqlite.restoring" "$FLEET/fleet.sqlite"
```

Report numbers after the backup's last one will be handed out again, and the Engine clears a report's folder when it finds one under a number it is about to use. Move every report folder above the restored store's last number into the set-aside folder, so the next report cannot remove it.

<!-- runbook: report-folders -->
```sh
LAST=$(/usr/bin/sqlite3 -readonly "$FLEET/fleet.sqlite" "SELECT coalesce((SELECT seq FROM sqlite_sequence WHERE name = 'reports'), 0);")
mkdir -p "$ASIDE/reports"
for dir in "$FLEET"/reports/*; do
  n=${dir##*/}
  case "$n" in ''|*[!0-9]*) continue ;; esac
  if [ "$n" -gt "$LAST" ]; then mv "$dir" "$ASIDE/reports/"; fi
done
echo "Reports up to $LAST stay. Later report folders are in $ASIDE/reports."
```

Check the restored store:

<!-- runbook: verify-restored -->
```sh
test "$(/usr/bin/sqlite3 -readonly "$FLEET/fleet.sqlite" 'PRAGMA integrity_check;')" = ok
test "$(/usr/bin/sqlite3 -readonly "$FLEET/fleet.sqlite" 'PRAGMA user_version;')" = "$SCHEMA"
/usr/bin/sqlite3 -readonly "$FLEET/fleet.sqlite" "SELECT 'reports', count(*) FROM reports UNION ALL SELECT 'events', count(*) FROM events;"
```

## 6. Start the older build, and only the older build

A newer Engine that opens the restored store migrates it again and makes another backup. Make sure only the older build can start on this home.

**Which build.** After `marlotte-fleetd rollback`, use the older build named [there](#from-11-10-or-9-back-to-an-earlier-schema), not the one below. Schema 2 is what every Nightly before migration 4 knows. The newest of them is `build-22-c1877de`, a GitHub prerelease published on 17 Dec 2026, UTC. [nightly.yml](../../.github/workflows/nightly.yml) publishes a prerelease for each push to `main` that changes code, tagged `build-<run>-<sha7>`, with `Marlotte-<tag>.zip`, its `.sha256` and `manifest.json`. No workflow deletes releases, but nothing guarantees they are kept: a person can delete one. The app does not fetch updates by itself yet, so nothing replaces the older app behind you.

**The everyday home.** It needs the installed app of the older build, because only an installed `Marlotte.app` runs as the login item.

1. Find the app the login item runs: `plutil -extract ProgramArguments.0 raw ~/Library/LaunchAgents/com.marlotte.fleet.plist`. It prints `<app>/Contents/MacOS/marlotte-fleetd`.
2. Download `Marlotte-build-22-c1877de.zip` and `Marlotte-build-22-c1877de.zip.sha256` from the release page `https://github.com/Mele-Labs/marlotte/releases/tag/build-22-c1877de`, and check them with `shasum -a 256 -c Marlotte-build-22-c1877de.zip.sha256` in the folder you saved them to.
3. Move the newer `Marlotte.app` out of the way, for example to the Desktop as `Marlotte-newer.app`. Keep it. Unzip the older app into the place the newer one was.
4. Turn the login item back on: `launchctl enable "gui/$(id -u)/com.marlotte.fleet"`, then `launchctl bootstrap "gui/$(id -u)" ~/Library/LaunchAgents/com.marlotte.fleet.plist`.

If no Nightly at schema 2 can be found, leave the everyday home stopped with the restored store in place, and bring it to the owner. A build from source cannot stand in for it: `marlotte-fleetd install` refuses a development build, and a client will not start one on the everyday home. Making a signed app needs [scripts/bundle-app](../../scripts/bundle-app) and the release signing identity.

**The dogfood home or a disposable home.** Use the older build's own `marlotte`, which starts the `marlotte-fleetd` beside it. A Nightly's `Contents/MacOS/` has both. From source, build the same commit in a worktree of its own:

```sh
git worktree add ../marlotte-c1877de c1877de
cd ../marlotte-c1877de
scripts/heavy cargo build --release -p marlotte-engined -p marlotte-cli
```

Then always run `target/release/marlotte` from that worktree, with `MARLOTTE_FLEET_HOME` set, and no newer `marlotte` or app with that home. `c1877de` is the commit of `build-22-c1877de`; its Engine code is the same as `7c4b2da`.

## 7. Check it worked

With the older build: `marlotte reports list` starts the Engine and shows the reports from before the backup, and `marlotte engine status` then reports it running at the schema you restored. `fleet.refused` is not in the home. In the recovery shell, `/usr/bin/sqlite3 -readonly "$FLEET/fleet.sqlite" 'PRAGMA user_version;'` still prints the schema you restored. A newer number means a newer Engine opened it: stop again at step 2.

Keep the set-aside folder and every backup. Nothing prunes them.

## Work recorded after the backup

Everything the Engine committed between the backup and the stop is in the set-aside store and nowhere else: Voyage journal entries, reports and their folders, events, receipts, idempotency keys and settings changes. The restored store has none of it. The set-aside store is never changed by this runbook, and every command here opens it read-only.

These queries assume the set-aside store is at schema 4, with the journal. They open it read-only. SQLite cannot open a store in write-ahead-log mode read-only when its log file is missing, so when there is no `fleet.sqlite-wal`, which means everything is already in `fleet.sqlite`, they open it as `immutable`. Never use `immutable` while the log file is there: it skips the log, which may hold the newest entries.

List what is there:

<!-- runbook: after-backup-list -->
```sh
if [ -e "$ASIDE/fleet.sqlite-wal" ]; then SET_ASIDE="$ASIDE/fleet.sqlite"; else SET_ASIDE="file:$ASIDE/fleet.sqlite?immutable=1"; fi
/usr/bin/sqlite3 -readonly "$SET_ASIDE" <<SQL
ATTACH '$BACKUP' AS before;
SELECT 'voyage_entries', count(*) FROM main.voyage_entries
 WHERE seq > coalesce((SELECT seq FROM before.sqlite_sequence WHERE name = 'voyage_entries'), 0);
SELECT 'reports', count(*) FROM main.reports
 WHERE number > coalesce((SELECT seq FROM before.sqlite_sequence WHERE name = 'reports'), 0);
SELECT 'events', count(*) FROM main.events
 WHERE seq > coalesce((SELECT seq FROM before.sqlite_sequence WHERE name = 'events'), 0);
SELECT 'receipts', count(*) FROM main.receipts WHERE id NOT IN (SELECT id FROM before.receipts);
SELECT 'idempotency', count(*) FROM main.idempotency AS i WHERE NOT EXISTS (
  SELECT 1 FROM before.idempotency AS b
   WHERE b.caller_kind = i.caller_kind AND b.caller_id = i.caller_id AND b.key = i.key);
SELECT 'settings', count(*) FROM (SELECT key, value FROM main.settings EXCEPT SELECT key, value FROM before.settings);
SELECT 'key', i.caller_kind || ':' || i.caller_id, i.key, i.op, strftime('%Y-%m-%dT%H:%M:%SZ', i.at, 'unixepoch')
  FROM main.idempotency AS i WHERE NOT EXISTS (
  SELECT 1 FROM before.idempotency AS b
   WHERE b.caller_kind = i.caller_kind AND b.caller_id = i.caller_id AND b.key = i.key)
 ORDER BY i.at;
SQL
```

Export the journal entries, each with its idempotency key and the call it was recorded with, as JSON:

<!-- runbook: after-backup-export -->
```sh
/usr/bin/sqlite3 -readonly "$SET_ASIDE" > "$ASIDE/after-backup-entries.json" <<SQL
ATTACH '$BACKUP' AS before;
SELECT json_group_array(json_object(
  'seq', seq, 'id', id, 'voyage', voyage, 'kind', kind, 'level', level, 'trust', trust,
  'caller', caller_kind || ':' || caller_id,
  'occurred_at', strftime('%Y-%m-%dT%H:%M:%SZ', occurred_at, 'unixepoch'),
  'recorded_at', strftime('%Y-%m-%dT%H:%M:%SZ', recorded_at, 'unixepoch'),
  'supersedes', supersedes, 'refs', json(refs), 'body', json(body),
  'idempotency_key', key, 'call', json(call)))
FROM (SELECT * FROM main.voyage_entries
       WHERE seq > coalesce((SELECT seq FROM before.sqlite_sequence WHERE name = 'voyage_entries'), 0)
       ORDER BY seq);
SQL
echo "Exported to $ASIDE/after-backup-entries.json"
```

Keep `fleet.sqlite-wal` and `fleet.sqlite-shm` beside the set-aside store, and open it only as these blocks do. An empty file means no entries were recorded after the backup.

**What comes back, and how.**

| Work recorded after the backup | While the older build runs | When you move forward again |
|---|---|---|
| Voyage journal entries | Cannot come back. Schema 2 has no journal. They are in the export and the set-aside store | Record each again with `voyage.record`, as below. Or put the set-aside store itself back, as below |
| Reports | Cannot come back. There is no import. The rows are in the set-aside store and their folders in `$ASIDE/reports/` | Only by putting the set-aside store back |
| Events | Cannot come back | Only by putting the set-aside store back |
| Receipts | Cannot come back | Only by putting the set-aside store back |
| Settings changes | The older values are back. Set a value again by hand if you still want it | Same |
| Idempotency keys | Forgotten. See below | Forgotten, unless you put the set-aside store back |

**Recording journal entries again.** Only an Engine with the journal, schema 4 or later, can take them. Moving forward migrates the restored store again and makes a new backup. Then, for each entry in the export, in `seq` order:

- Call as the same caller with the same key: `marlotte --caller <caller> call voyage.record --input '<input>' --idempotency-key <idempotency_key>`.
- The input is the entry's `call.input`. Add `occurred_at` from the export if the input has none, or the entry takes the time you record it again.
- The entry gets a new `id`, a new `seq` and a new `recorded_at`, and its trust is asserted, as every journal entry is until callers are authenticated.
- An entry whose `supersedes` or `body.assignment` names an earlier entry from the export must name that entry's new `id` instead. Record the earlier one first and use the `id` it returns.
- An entry at level `supervised` cannot be recorded again: only the Engine writes that level. Note it in the Voyage's evidence instead.

**Putting the set-aside store back.** If you move forward again and nothing recorded on the older build since the restore needs keeping, stop the Engine, set the current store aside as in step 3, and copy the set-aside `fleet.sqlite`, `fleet.sqlite-wal` and `fleet.sqlite-shm` back into the home together. Move the report folders from `$ASIDE/reports/` back too. Everything recorded after the backup returns with its `id`, `seq`, report number and key. Everything recorded on the older build in between is then the work that is set aside.

**Numbers are handed out again.** The restored store continues from the backup's last numbers. The next event takes a `seq`, and the next report a number, that something recorded after the backup already had, with different content. A client that kept an event cursor from before the restore can miss events or read the new ones as old. Quit every client, the app and any `marlotte events follow`, before the restore, and start them again afterwards from a fresh read. A report number someone wrote down from after the backup now names a different report; the set-aside store has the original.

**Idempotency keys are forgotten.** A key used after the backup is not in the restored store. If a caller retries one of those calls with the same key, the Engine does it again as new work, rather than returning the first reply. Do not let anything retry blindly after a restore. Use the `key` lines from the list above to see which keys, callers and operations are affected, and settle each one by hand against the set-aside store.

**Report attachments.** Attachments are files, not part of the backup. Folders of reports after the backup are moved aside in step 5, or by `marlotte-fleetd rollback` itself. An attachment that retention removed after the backup stays removed, though the restored store still lists it.

## When a backup no longer checks out

The Engine, or `marlotte-fleetd upgrade`, can refuse with `its backup <path> no longer checks out`. A file with that backup's name is damaged or incomplete. Your store was not changed, and neither was the file. An older build that was stopped while it copied the store could leave one.

1. Stop the Engine, if it runs ([step 2](#2-stop-the-engine)).
2. Move the file the message names out of `backups/`, to a folder where you will keep it. Move with it any file whose name is the same plus `-journal`, `-wal` or `-shm`: a journal left behind would damage the new backup, so the Engine refuses while one is there. Do not delete it, and do not use it to restore: it is not a good copy.
3. Start the Engine, or run `upgrade`, again. It checks the store and makes a new backup before it migrates. If it says the store itself fails its integrity check, stop there and keep both files.

A file in `backups/` whose name ends in `.sqlite.partial` is a copy that was stopped before it was finished and checked. It is never a backup. The next run replaces the one it would have written itself. A `.sqlite.partial-journal` beside it belongs to it. Any other stays, blocks nothing, and can be deleted while no Engine or upgrade is running.

## With `marlotte-fleetd upgrade` and `rollback`

The crew-messaging pilot build has these two commands, and the default build has neither. The local implementation follows [A-010](../amendments/A-010-crew-messaging.md) and the authority rules below. [A-013](../amendments/A-013-messaging-only-crew.md#owner-decisions) authorizes no upgrade, rollback or live use. They do the work above for a home that build is about to migrate, without the manual steps. The pilot build's Engine never migrates a store that holds anything by itself: on a home below its schema it refuses to start, `refused` with `reason` `upgrade_required`, says to run `marlotte-fleetd upgrade --home H` first, and leaves the store as it was. It makes a new, empty store at its own schema directly, since there is nothing to back up. Both take the home's lock and refuse, changing nothing, while an Engine runs on it, so stop the Engine first (step 2). The Engine never runs these commands automatically. See [Whose home is it](#whose-home-is-it) for the general backup rules.

**Pages.** Schema 9, for [Pages](api.md#pages), is built on a branch and not approved for real data. Its build refuses a populated store at 8 as it does any older one, and `upgrade` takes it to 9. `rollback` restores 8, which has no Pages: every Page revision, sharing decision and save reply goes to the export as `page_version.jsonl`, `page_access.jsonl` and `page_receipt.jsonl`, and a later upgrade starts with no Pages.

**Ship decisions and rules.** Schema 10, for [Ship decisions](api.md#ship-decisions) and [rules](api.md#ship-rules), is on a branch too. A build with it takes a store from 8 or 9 to 10 in one `upgrade`. Going back to 9 or earlier takes them out of the store, and the export holds `ship_decision.jsonl`, `decision_draft.jsonl`, `ship_rule.jsonl`, `assignment_ship.jsonl`, `rule_plan.jsonl`, `rule_work.jsonl` and `rule_answer.jsonl` whole. A later upgrade starts with none of them, so save each decision again from its export before relying on it. The first call sent again under its own key saves it too: going back also takes out [the answers kept for those calls](#back-to-9-or-10-keeps-the-records). A Voyage's own decisions are in the journal and are not affected. An assignment made before the upgrade has no Ship, so planning it is refused with `needs_ship`: unless its work is handed back, record one that replaces it and names the Ship. One that lost its Ship by going back [gets it back](#back-to-9-or-10-keeps-the-records) instead. Two builds with different text for schema 10 refuse each other's stores.

**Where Pages belong, resolved reports, looks and layouts.** Schema 11 is on a branch too. `upgrade` takes a store from 4 to 10 there in one step, so a home at 9 gets schemas 10 and 11 together or neither. Going back from it to 9 or 10 is different from going back to an earlier schema: [the store keeps its records](#back-to-9-or-10-keeps-the-records).

**Crew authority.** Under [A-011](../amendments/A-011-delegated-authority.md), only the owner may run `upgrade` or `rollback`, from the app or outside any agent session. Rollback can restore broader privileges. The amendment requires both deny rules and sandbox read restrictions for protected paths. K6 remains open. The [API note](api.md#crew-authority) explains when these guarantees apply.

The command tests are `store::upgrade` in `marlotte-engine` and `tests/upgrade.rs` in `marlotte-engined`.

`marlotte-fleetd upgrade --home H` proves the backup before it migrates:

1. It runs `PRAGMA integrity_check` on the store and stops if it fails.
2. It writes `H/upgrade/<at>/store.backup` with `VACUUM INTO` and takes its SHA-256.
3. It copies the backup into a fresh scratch folder, opens it there, and compares it with the store: integrity, schema, the set of tables, and each table's row count and the SHA-256 of its rows read in primary-key order. A copy that differs in any of them stops the upgrade with `Upgrade stopped: the backup did not verify. Nothing was changed.`, and removes `H/upgrade/<at>` and the scratch folder, which is a copy of the owner's records; it prints the scratch folder's path.
4. It writes `H/upgrade/<at>/manifest.json`: the schemas it goes from and to, the backup's SHA-256 as `store_backup_sha256`, and each table's rows, largest rowid and hash. A table without rowids, as the rules' are, has null there.
5. It migrates under the Engine's own rules: one transaction, the usual copy in `backups/`, and a refusal that leaves the old schema and every record. Making that copy can fold the log a killed Engine left into the store, which changes its files and none of its records. Run it again once the cause is fixed; it proves a new backup.

When it finishes it prints the backup, and the exact command that goes back, with this build's own path. If that build's files move, run the same command from their new place. If rollbacks in this home kept any `store.post-upgrade`, it also says that Pages, messages, reports and other records made between an upgrade and its rollback may not be in the store now, and names each kept file. It opens none of them.

On a store already at the build's schema it says so and backs nothing up. The crew build still reconciles the private owner credential. A failure in that step can happen after the schema transaction has committed. Correct the reported problem and run the same upgrade again.

It refuses, changing nothing, while `H/fleet.sqlite.restoring` is in the home: see [After an older build's rollback](#after-an-older-builds-rollback). Every refusal before step 5 leaves the store's files as they were, a killed Engine's log included.

If the upgrade is stopped partway, run it again. It makes a new `H/upgrade/<at>`. A folder there with no complete `manifest.json` belongs to a run that never reached the migration, and `rollback` refuses it. The new run ignores it.

`marlotte-fleetd rollback --home H --to H/upgrade/<at>/store.backup --export DIR` goes back to that backup without losing what was recorded since:

Before a rollback, turn off any login item that runs a build at the newer schema on `H`, such as a crew-messaging pilot build, and keep it off until the older build runs there. Stopping the Engine is not enough: launchd starts it again. A pilot Engine that starts on `H` after the rollback refuses the store and stays down, so nothing runs on the home until the older build does. The commands for the everyday home's item are in [2. Stop the Engine](#2-stop-the-engine), under the authorization in [Whose home is it](#whose-home-is-it).

**Run it with the newer build's `marlotte-fleetd`, the one that did the upgrade.** `upgrade` prints the whole command, with that build's path, when it finishes: keep it. Do not use an older build's `rollback`. It refuses this upgrade's backup, and with the backup of an earlier upgrade it can lose the files attached to reports. If one was already used, see [After an older build's rollback](#after-an-older-builds-rollback) before any Engine runs on `H`.

1. It refuses a backup with no `manifest.json` beside it in `H/upgrade/`, or whose SHA-256 is not the one recorded. It reads the hash an older build recorded, as `backup_sha256`, and refuses a manifest that has both and they differ. It also refuses, before it opens the backup, when `store.backup-journal` or `store.backup-wal` is beside it: SQLite would apply that file to the backup and could empty it. Move the file the message names to a folder where you will keep it, leave `store.backup` where it is, and run the rollback again.
2. It writes to `DIR`, which must be new or empty, one `<table>.jsonl` per table with every row the backup does not hold, new or changed, as JSON objects. A table the backup lacks, and `settings`, go whole. For each table both hold, `<table>.removed.jsonl` lists every backup row the store no longer holds, such as a row retention deleted: those rows come back with the backup, and it prints how many. `DIR/manifest.json` records each file's rows and SHA-256. It reads the export back and checks every file. Any failure removes the export and leaves the store as it was.
3. It copies the backup to `H/upgrade/<at>/store.restoring` and checks its SHA-256. The backup and every copy it makes are readable by the owner alone.
4. It moves the files of every report made after the upgrade from `H/reports/<n>` to `H/upgrade/<at>/reports/<n>`. The older Engine gives those numbers out again, and it clears `H/reports/<n>` before it writes a new report `n`, so files left there would be deleted. The files of earlier reports stay where they are and open as before.
5. It keeps the store at `H/upgrade/<at>/store.post-upgrade`, for good, and puts the staged copy in its place in one step. The home always has a whole store: the upgraded one until this step, and the backup after it. So the older Engine cannot start on the restored store while files of later reports are still in `H/reports`.
6. It checks the restored store's integrity and that it holds what the backup holds, schema, tables, indexes, triggers and rows. It prints where the export, the kept store and the moved report files are, with the report numbers.

Before it changes anything it refuses, and says which path is in the way, when it could not move the report files safely:

- `DIR` is inside `H/reports` or `H/upgrade/<at>/reports`, so the export could move with the report files.
- `H/upgrade/<at>/reports` already exists and no rollback made it, or it already holds a folder with the same number.
- `H/reports`, one of the folders to move, or the place they go is a symbolic link.
- They are on different disks, so a folder could not be moved in one step.
- `H/upgrade` or `H/upgrade/<at>` is a symbolic link or on another disk than `H`, so the store could not be replaced in one step.
- `H/fleet.sqlite.restoring` exists. It is not this rollback's, which neither uses nor deletes it.

**If it is stopped at any point, run the same command again**, with the same `DIR`. It finishes, or says that the rollback already finished and changes nothing. Until the export is whole it is in `DIR.partial-<at>`, which the next run replaces. If the store changed between the two runs, because an Engine ran, the next run writes a new export to `DIR` and keeps the first as `DIR.earlier-<time>`. There is one exception: when the message says the backup could not be staged, use the `--export` it names.

A refusal also leaves the log a killed Engine left (`H/fleet.sqlite-wal`) as it was. The rollback folds it into the store only when it is about to replace the store, so the export and the kept store hold what was in it.

If you decide not to finish a stopped rollback, look for `H/upgrade/<at>/reports`. When `H/fleet.sqlite` is still at the newer schema, move the folders in it back to `H/reports` before you start the newer Engine, or those reports show without their files.

If the rollback already finished, it checks that the store is still the backup and the export still checks out; if the store changed since, it refuses and names the first difference.

### Back to 9 or 10 keeps the records

Every schema after 9 only adds tables. So when the backup is at 9 or 10, the same command does not put the backup in place. It copies the upgraded store, drops the added tables from the copy, checks that every other table still holds exactly what it held, and puts that copy in place in the same one step. The steps above differ in this:

- Every Page, message, Voyage, decision in a Voyage and report is still there, those made after the upgrade too. Sessions stay bound, report files stay in `H/reports` and numbers carry on. A repeat of a call whose record is still there gets its first reply.
- `DIR` holds `settings` and the added tables whole: `page_arrangement`, `report_state`, `ship_look` and `voyage_layout`, and from 9 also those of the Ship's decisions and rules. The whole upgraded store is kept as `store.post-upgrade`.
- The answers kept for the calls that wrote those tables go too, to `idempotency.jsonl`: `pages.arrange`, `reports.resolve`, `looks.set` and `layouts.set`, and from 9 also `decisions.save`, `decisions.draft`, `decisions.confirm`, `rules.save`, `rules.plan`, `rules.submit` and `rules.answer`, and `voyage.record` where it named a Ship. After the next upgrade, a repeat under the same key is made again as a new call, with the usual check of its `base`, so a success always means it is saved. An assignment stays in its Voyage without the Ship it named. The exact call that named it, sent again with its key, puts the Ship back on that assignment, handed back or not, and says so in `ship_restored`. It changes nothing once another assignment replaced that one. Only the caller that recorded it can send it, so once that crew member is released, record a replacement that names the Ship, unless the work is handed back.
- The older Engine can't show what was in them. The owner loses sight of which Mission or Voyage each Page belongs to, which Pages are archived (they are in its lists again), which reports are resolved, the chosen looks, how each Voyage's overview is arranged, and from 9 also the Ship's decisions and rules and which Ship each assignment named. Upgrading again starts with none of them. Nothing imports them back.
- The older Engine removes any report past `retention.report_max_age_days`, open or resolved, however new it is on the day you go back. So while the store keeps any report, the rollback raises that setting to 36500 and says what it was. Events are kept as long. It stays raised after a later upgrade: set it back then, with the command the rollback prints, not while the older Engine runs.

### After an older build's rollback

An older crew build such as `882a95a` has a `rollback` too. It stages its copy in the home, as `H/fleet.sqlite.restoring`, and leaves the files of later reports in `H/reports`, where its Engine deletes them as it gives their numbers out again. On a home this build upgraded:

| The store | What `882a95a`'s `rollback` does |
|---|---|
| At 9 or 10, with any upgrade's backup | Refuses and changes no record. It calls this build's manifest incomplete, and an earlier upgrade's goes to 8, not 9 or 10 |
| Back at 8, with this upgrade's backup | Refuses the same way |
| Back at 8, with the backup of an earlier upgrade it made itself, such as 4 to 8 | Rolls back to 4, its ordinary operation, and leaves later reports' files in `H/reports` |

The first row has two exceptions:

- Never put a `fleet.sqlite.restoring` in a home at 9 or 10 by hand, and if one is there do not run the older rollback: given the backup of an earlier 4 to 8 upgrade already rolled back once, and that rollback's export folder, `882a95a` takes the store from 9 or 10 to 4 and leaves later reports' files in `H/reports`.
- A manifest with the old `backup_sha256` key, as earlier development builds at schema 9 wrote, is one `882a95a` accepts: it goes back to 8, from 9 or 10, and leaves later reports' files in `H/reports`.

The Pages build, `4aee9d4b` at schema 9, is safe here: it took a store at 10 back to 8, exported every table and moved the later reports' files. Use the build that did the upgrade all the same.

**If an older build's rollback finished**, start no Engine on `H`. Run the same rollback once with this build, with the same `--to` and `--export`. It moves the files of later reports out of `H/reports` to `H/upgrade/<at>/reports`. If an Engine has written to the store since, it refuses, because the store is no longer the backup, and changes nothing. The numbers used since then have lost the earlier reports' files. Move every folder in `H/reports` that belongs to a later report and is still there to a folder where you will keep it, before the next report takes its number.

**If it was stopped partway**, `H/fleet.sqlite.restoring` is still in the home. While it is, `upgrade` refuses, and so does an Engine of this build that would make a new store: run again, the older rollback would go on over whatever store it found. [Restoring by hand](#5-put-it-in-place) makes a file of that name too: if that is where it came from, finish that restore instead.

1. Run the older rollback again with the build that started it, with the same `--to` and `--export`. If it says the export folder is not empty, give it a new, empty `--export`.
2. Before any Engine runs, run that same command once with this build. It moves the files of later reports.
3. Run `upgrade`.

You can give that rollback up instead, but only if `H/fleet.sqlite` is still the store it was rolling back. Look in the folder that its `--to` backup is in:

| `H/fleet.sqlite` | `store.post-upgrade` in that folder | What to do |
|---|---|---|
| There, at the newer schema | No | Finish the rollback, or give it up: move `H/fleet.sqlite.restoring` to a folder where you will keep it, never delete it, and run `upgrade`. Every record and report file stays |
| There | Yes | Finish the rollback. Your records are in `store.post-upgrade`, and an Engine made the store in the home since |
| Not there, or empty | Either | Finish the rollback |

If an Engine made a new, empty store in the home after the older rollback stopped, that Engine numbered its reports from 1 and cleared each number's folder first. Open the earlier reports with those numbers and check their files. A deleted file is not in the export or the backup.

A store already at this build's schema opens with the file there. Only `rollback` refuses then: move the file to a folder where you will keep it, and run it again.

### What leaves the live store

This is for going back to 8 or earlier. For 9 or 10 see [above](#back-to-9-or-10-keeps-the-records).

Everything recorded since the upgrade: messages and threads, reports, crew bindings, Voyage entries, approvals, settings changes, events and receipts, as well as Pages. All of it is in the export and in `store.post-upgrade`, except report files, which are in `H/upgrade/<at>/reports`. Nothing imports any of it back.

- A request made after the upgrade and sent again is new work: the message is posted twice, once in the export and once in the live store. If you do not know whether a request went through, look in the export and do not send it again.
- A session bound after the upgrade is refused and must claim its role again. A session it replaced can work again, so end it if it should not.
- Numbers are given out again. The next report has the number of the first one made after the upgrade ([Work recorded after the backup](#work-recorded-after-the-backup)).
- A file that retention removed after the upgrade stays removed, though the restored store still lists it.

### Disk space

Measured on a made-up home with 12,002 messages and a 125 MB store. Free this much on the home's disk first:

| Step | Free space it needs | What stays |
|---|---|---|
| `upgrade` | 3 times the store | `store.backup`, and the copy in `backups/` |
| `rollback` | 1 time the store, plus the export | `store.post-upgrade` and the export |
| Upgrade, rollback and upgrade again | | The home is about 6.2 times the store |

Moving report files takes no space. Nothing prunes `upgrade/` or `backups/`.

### From 11, 10 or 9 back to an earlier schema

The older build must know the schema the upgrade started from. `upgrade` prints it, and it is `from` in `H/upgrade/<at>/manifest.json`.

| Going back | The older build |
|---|---|
| 11 to 10 | One at 10, with [Ship rules](api.md#ship-rules) and without `pages.arrange` |
| 11 or 10 to 9 | The Pages build, `4aee9d4b`. `882a95a` refuses a store at 9 |
| 11, 10 or 9 to 8 | One that knows 8, such as `882a95a` |

A home that went 8 to 9 to 10 in two upgrades goes back to 8 in two rollbacks, both with the newest build: first with the backup of the upgrade from 9, then with the one from 8.

Set `MARLOTTE_FLEET_HOME` in every shell you use here, as each block does. Unset, `marlotte` and `marlotte-fleetd` use the everyday home. `rollback` and `upgrade` use only the `--home` they are given.

1. Turn off any login item that runs the newer build on `H`, quit the app, and quit every `marlotte events follow`: one that finds no Engine can start one, and its cursor is wrong after a rollback. Then stop the Engine with the newer build's `marlotte`, or as in [step 2](#2-stop-the-engine):

   ```sh
   export MARLOTTE_FLEET_HOME=/path/to/home
   /path/to/newer/marlotte engine stop
   ```

2. Run the rollback command that `upgrade` printed. It has this form, with the newer build's `marlotte-fleetd`. Keep what it prints.

   ```sh
   export MARLOTTE_FLEET_HOME=/path/to/home
   /path/to/newer/marlotte-fleetd rollback --home "$MARLOTTE_FLEET_HOME" --to "$MARLOTTE_FLEET_HOME/upgrade/<at>/store.backup" --export /path/to/new/folder
   ```

3. Get the older crew build for `H` from the table above. The steps for `c1877de` and `build-22` above are for schema 2: those builds refuse a store at 8 or 9. From source, build it in a worktree of its own with the crew setting. This is for 8; for 9 put `4aee9d4b` in place of `882a95a`:

   ```sh
   git worktree add ../marlotte-882a95a 882a95a
   cd ../marlotte-882a95a
   RUSTFLAGS="--cfg crew_messaging" scripts/heavy cargo build --release -p marlotte-engined -p marlotte-cli
   ```

4. Start it on `H` from that worktree, and check it. `reports list` starts the `marlotte-fleetd` beside that `marlotte`. `engine status` starts nothing: with no Engine it prints that none is running and exits 2. The Home line must name `H`, and the Build line must end in the schema you went back to. A build from source has a Build line too: it reads, for example, `dev dev, commit dev, schema 8`, so it does not say which commit runs. Then open a report from before the upgrade and check that its files are there.

   ```sh
   export MARLOTTE_FLEET_HOME=/path/to/home
   target/release/marlotte reports list
   target/release/marlotte engine status
   ```

**Upgrading again.** Quit the app and every `marlotte events follow`, stop the older Engine with its own `marlotte`, and run `upgrade` with the newer build:

```sh
export MARLOTTE_FLEET_HOME=/path/to/home
/path/to/older/marlotte engine stop
/path/to/newer/marlotte-fleetd upgrade --home "$MARLOTTE_FLEET_HOME"
/path/to/newer/marlotte reports list
/path/to/newer/marlotte engine status
```

It makes a new `H/upgrade/<at>` with a new backup and prints a new rollback command. Use that one from then on: an earlier `<at>` is refused while the store is at the newer schema. The Build line then ends in the newer build's schema, 11 for one with `pages.arrange`. What the older store could not hold does not come back: it stays in that export and that `store.post-upgrade`. Follow events again from a fresh read.

The crew build keeps the owner's credential in `H/private/owner.token` (0600), in a directory accessible only to the owner (0700). Use the real home directory. A linked home is refused before acquiring a lock. Only the app's main process presents the owner credential. Crew commands require role bindings except for the initial claim.

At startup and on explicit upgrade the Engine checks the private and legacy files against the store. A matching private file wins. A matching legacy file is moved into the private directory if necessary. The Engine flushes the private copy before retiring the legacy file and repeats cleanup after an interruption. Missing or mismatched credentials trigger an audited replacement. An unsafe path or I/O error stops startup. The replacement reason is recorded in `crew_owner_replaced` and `crew.owner_replaced`, and reported at start or upgrade. Reopen the app after replacement.

Rollback leaves the private directory and session binding files in place. Do not copy credentials between locations. A restored older crew build may mint its own legacy credential. On re-upgrade the restored store determines which credential is current, and migrated grants remain held for review. A pre-isolation schema-7 executable can recreate legacy access even without a schema change. Keep it out of automatic startup and verify the intended binary before enabling crew. File placement alone cannot isolate programs running under the same macOS account. Hosted sessions also require the protected-path rules and sandbox checks.

The rolled-back store must then be run only by a build at its schema (step 6): a pilot build refuses it until `upgrade` runs again.
