# Draft: One upgrade for Pages, places, notes, looks, layouts, decisions and rules

| Field | Value |
|---|---|
| Status | Proposed. No number yet: Architecture allocates it |
| Authorized | - |
| Closes | None |
| Changes, if accepted | docs/fleet/api.md, docs/fleet/recovery.md, and A-010 and A-011 by a new record |

This asks the owner to approve one storage upgrade, to schema 11, on one home: the trial app's, which starts at 9. The dogfood home stays as it is and needs its own yes. It carries out his rulings of [23 Dec 2026](../DECISIONS.md#owner-rulings-23-dec-2026) on Pages, on organising them under Missions and Voyages, and on what First mate may do. Until he accepts it, the upgrade stays on disposable homes. Everything here was read in the code at `a848f7ca`, and for `ship_restored` in the change after it, unless a line says it was tested.

It takes over the storage, upgrade and way-back parts of [draft-ship-rules.md](draft-ship-rules.md): its items 3 and 4 and its last section. The rest of that draft stays, because it asks for things this upgrade doesn't do: refusing work, a runner for checks, and starting tools.

## For the owner

| | In plain words |
|---|---|
| **What the upgrade adds** | Pages with every version kept. Each Page can sit under the Ship, a Mission or a Voyage, and can be archived and brought back. Notes and reports stay open until resolved, and can be reopened. A chosen look for the Ship and each Voyage. How you arrange each Voyage's overview. The Ship's decisions in your own words, and rules that follow them. Rules report. They don't block anything yet |
| **What stays the same** | Your messages, Voyages, reports and crew. Nothing is deleted by the upgrade |
| **Going back, for the trial home, which starts at 9** | Every Page, message, Voyage and report stays, those made after the upgrade too. You lose sight of where Pages belong, which are archived (they show in lists again), which notes are resolved, the looks, how each Voyage's overview is arranged, the Ship's decisions and rules, and which Ship an assignment named |
| **Going back, for a home that starts at 8 or earlier. Not asked for here** | The home returns to how it was just before the upgrade. **Everything made since is out of sight**: Pages, messages, Voyage entries and reports. It's kept, but nothing puts it back |
| **What is kept where** | In the home's `upgrade` folder: the backup from before, and after going back the whole upgraded store. In the export folder you name: what the older version can't show, as readable text. Nothing cleans these up |
| **Old reports** | After the upgrade, an open report never expires, and a resolved one goes 90 days after it was resolved. Going back to 9 or 10 lifts the 90-day limit, so the older version removes none |
| **Commands only you may run** | `marlotte-fleetd upgrade` and `marlotte-fleetd rollback`, with the Engine stopped, outside any agent session |
| **Things only you can do inside Marlotte** | Save or confirm a Ship decision, save a rule, and share a Page with a crew member |

Upgrading again after going back does not bring back what went out of sight. Both commands refuse while an Engine runs on the home, but they can't tell who typed them. Keeping agents away from those two commands rests on the [deny rules and sandbox in A-011](A-011-delegated-authority.md#the-interim-owner-channel).

## What it covers

| Schema | Adds | Contract text |
|---|---|---|
| 9 | `page_version`, `page_access`, `page_receipt` | [Pages](../fleet/api.md#pages) |
| 10 | `ship_decision`, `decision_draft`, `ship_rule`, `assignment_ship`, `rule_plan`, `rule_work`, `rule_answer` | [Ship decisions](../fleet/api.md#ship-decisions), [Ship rules](../fleet/api.md#ship-rules) |
| 11 | `page_arrangement`, `report_state`, `ship_look`, `voyage_layout` | [`pages.arrange`](../fleet/api.md#pagesarrange), [Open and resolved reports](../fleet/api.md#open-and-resolved-reports), [Looks](../fleet/api.md#looks), [Layouts](../fleet/api.md#layouts) |

- Each table is append-only and none changes an earlier table. In the Page tables a program writing to the file directly can still replace a row by its hidden row number. The Engine never does.
- The text of each schema can't change once a home the owner uses has it. An Engine with other text refuses the store.
- An assignment made before schema 10 has no Ship, and the upgrade guesses none. Planning it is refused with `needs_ship` until one that names the Ship replaces it. Going back to 9 also hides which Ship an assignment named. After the next upgrade, the exact call that named it, sent again with its key, puts it back and says so in `ship_restored`. It changes nothing once another assignment replaced that one, and nobody can send it once the crew member that did is released. One whose call named no Ship, because the Engine filled in the bound role's or the replaced assignment's, does not get it back.
- A Voyage only the owner wrote has no Ship on record, so any Ship may place a Page in it or set its look.
- Past 2 GB of attachments, an open report can still lose its screenshot and logs.
- **The Page limit is not in this.** A Page still holds at most 256 paragraphs (`MAX_PARAGRAPHS` in `crates/marlotte-engine/src/pages.rs`). Raising it to 1,000 is separate work and needs its own approval. The 1,000 in `pages.list` is how many Pages one list may return.

## Which homes it accepts

`upgrade` reads the schema first. It refuses, changing nothing, a store newer than 11, one at 3, and one from schema 6 up whose recorded migrations differ from this build's. The pending migrations then run in one transaction, after one checked backup.

| The home is at | What one `upgrade` does | Going back gives |
|---|---|---|
| 1 or 2 | The code accepts it and runs every migration to 11. The `upgrade` command itself was not tested from here | The backup |
| 4 | Adds 5 to 11: crew, narratives, authority, crew structure, then the three above. Makes the owner's credential | The backup |
| 5 or 6 | Adds the rest. Existing crew permissions are held until the owner reviews them, and the credential moves to `private/`, as A-011 says | The backup |
| 7 | Adds 8 to 11 | The backup |
| 8 | Adds 9, 10 and 11 | The backup |
| 9 | Adds 10 and 11 | The same store with every record 9 can hold |
| 10 | Adds 11, only if the home's schema 10 has this build's exact text. An earlier draft of 10 is refused as `schema_mismatch` | The same store with every record 10 can hold |
| 11 | Nothing to add. Says so and makes no backup | - |

**The trial app's home is at 9.** The coordinator read that from the header of its latest copy, 23 Dec 2026, 17:41 UTC. One `upgrade` adds 10 and 11, and going back keeps every record 9 can hold. This is the only home the request covers.

**The dogfood home is at 8, and is not in this request.** The coordinator read that from its file header too. It stays as it is. Upgrading it needs its own yes from the owner, in two steps: first to 9 with the build of `main` at `07537a2b`, then to 11 with this one. Going back from 11 then stops at 9 and keeps later work. In one step, going back would hide all of it. The cost is a second backup.

Tested: `upgrade` and `rollback` from each of 4 to 10; a home made by `main`'s Engine at 9 taken up, back, used, and up again, with every Page, message, Voyage and report compared; 20 kills during each command. On a made-up home with 1,000 Pages (13 MB) the upgrade took 1.5 s and going back 2.9 s in a debug build. [recovery.md](../fleet/recovery.md#disk-space) asks for free disk space of three times the store.

## Lines that change in A-010

Line numbers are those at `a848f7ca`. Lines 117, 118 and 120 stay.

**Line 106, last sentence**

Old:

> A default build reserves schema 5 and refuses a store at 5 as `schema_newer` before changing anything.

New:

> A default build refuses a store at any schema from 5 to 11 as `schema_newer` before changing anything.

**Line 110**

Old:

> A pilot Engine never moves a store that holds anything to schema 5 by itself. On such a store it refuses to start: `refused`, `reason` `upgrade_required`, naming `marlotte-fleetd upgrade --home <home>`. It writes the reason to `fleet.refused`, exits 0 and leaves the store byte-identical, its journal mode included. It makes a new, empty store at schema 5 directly.

New:

> A pilot Engine never moves a store that holds anything to its newest schema, 11, by itself. On such a store it refuses to start: `refused`, `reason` `upgrade_required`, naming `marlotte-fleetd upgrade --home <home>`. It writes the reason to `fleet.refused`, exits 0 and leaves the store byte-identical, its journal mode included. It makes a new, empty store at schema 11 directly.

**Line 116**

Old:

> 1. Runs the store's integrity check.

New:

> 1. Refuses, before any change, while an older build's `H/fleet.sqlite.restoring` is in the home, and a store whose schema or recorded migrations are not this build's. On a store already at the build's schema it makes no backup. Otherwise it runs the store's integrity check.

**Line 119**

Old:

> 4. Writes `H/upgrade/<at>/manifest.json`: the schemas from and to, the backup's SHA-256, and each table's rows, largest rowid and hash.

New:

> 4. Writes `H/upgrade/<at>/manifest.json`: the schemas from and to, the backup's SHA-256 as `store_backup_sha256`, and each table's rows, largest rowid and hash. A table without rowids has null there. A build that knows only the old name, `backup_sha256`, refuses the backup as incomplete.

**Line 124**

Old:

> 1. Refuses a backup without its manifest in `H/upgrade/`, or whose SHA-256 differs from the one recorded.

New:

> 1. Refuses a backup without its manifest in `H/upgrade/`, one whose SHA-256 differs from the one recorded, a manifest that records two different ones, or a backup with a `store.backup-journal` or `store.backup-wal` beside it. Refuses an export folder inside `H/reports` or `H/upgrade/<at>/reports`. Refuses when `H/upgrade` or `H/upgrade/<at>` is a symbolic link or on another disk than the home, and while `H/fleet.sqlite.restoring` is in the home. Going back to 8 or earlier, it also refuses report folders it cannot move safely: a symbolic link, another disk, or a place already taken. These refusals come before any change to the store, its log, the reports or the backup.

**Line 125**

Old:

> 2. Exports every row the backup does not hold to `DIR/<table>.jsonl`, and every backup row the store no longer holds to `DIR/<table>.removed.jsonl`, with a manifest of each file's rows and SHA-256. It reads the export back and checks it.

New:

> 2. Going back to 8 or earlier, exports every row the backup does not hold to `DIR/<table>.jsonl`, and every backup row the store no longer holds to `DIR/<table>.removed.jsonl`, with a manifest of each file's rows and SHA-256. It reads the export back and checks it. Going back to 9 or 10, it exports only what the older schema can't hold: every row of the tables added since, `settings`, and the answers kept for the calls that wrote those tables. It checks that export the same way.

**Line 126**

Old:

> 3. Stages a copy of the backup and checks its hash, moves the post-upgrade store and its log to `H/upgrade/<at>/store.post-upgrade`, kept for good, and puts the staged backup in place. It then checks the restored store's integrity, contents and schema.

New:

> 3. Stages the store that goes in place, at `H/upgrade/<at>/store.restoring`. Going back to 8 or earlier, that is a copy of the backup, checked by its hash. It then moves the attached files of every report numbered above the backup's last report from `H/reports/<n>` to `H/upgrade/<at>/reports/<n>`, kept for good, because the older Engine gives those numbers out again and clears their folders. Going back to 9 or 10, it is a copy of the upgraded store without the tables added since, their migration rows and the answers kept for the calls that wrote them. It checks that every other table holds what the upgraded store holds, and that the schema is the backup's. While any report is kept it raises `retention.report_max_age_days` to 36500, because the older Engine removes resolved and open reports alike. Report files stay where they are. In both cases it folds the post-upgrade store's log into it, keeps that store at `H/upgrade/<at>/store.post-upgrade`, for good, and replaces it with the staged one in one rename, so the home always has a whole store. It then checks the restored store's integrity, contents and schema.

**Line 127**

Old:

> 4. Is resumable. A rerun finishes an interrupted rollback, keeps and exports any store an Engine made in the window, or confirms a finished one without changing anything.

New:

> 4. Is resumable. A rerun finishes an interrupted rollback, or confirms a finished one. If the store changed between the runs, it writes a new export and keeps the earlier one as `DIR.earlier-<time>`. When the restored store has changed since a finished rollback, it refuses and changes nothing. After an older build's finished rollback, it moves the later report files that one left in the home. Rollback is run with the build that did the upgrade, whose `upgrade` prints the exact command.
>
> While an older build's unfinished rollback has left `H/fleet.sqlite.restoring` in the home, `upgrade`, and an Engine that would make a new store, refuse before any change; a store already at the build's schema opens. The owner may finish that older rollback, or give it up when `H/fleet.sqlite` is still there at the newer schema and the backup's folder has no `store.post-upgrade`: move `H/fleet.sqlite.restoring` to a folder where it is kept, never deleted, and run `upgrade`. In every other case, finish the rollback.

**Line 129**

Old:

> Nothing in the export is imported back. `owner.token` and session token files stay in the home after a rollback. They match nothing in the restored store.

New:

> Nothing in the export is imported back. The owner's credential and session token files stay in the home after a rollback. Going back to 9 or 10, they still match, and sessions stay bound. Going back to 8 or earlier, one made after the upgrade matches nothing in the restored store.
>
> After the next upgrade, a repeat of a call whose record a rollback to 9 or 10 took out is made again under the usual checks, or refused. It is never answered as saved. When rollbacks in the home kept any `store.post-upgrade`, `upgrade` ends by saying that records made between an upgrade and its rollback may not be in the store now, and names each kept file. A kept file it cannot check is named with the reason and never fails the upgrade.

## Lines that change in A-011

**Line 28**

Old:

> | `voyage.read`, `voyage.write` | As [A-009](A-009-voyage-journal.md) |

New:

> | `voyage.read`, `voyage.write` | As [A-009](A-009-voyage-journal.md). In the role's own Ship, `voyage.read` also covers `decisions.list`, `decisions.read`, `decisions.drafts`, `rules.list` and `rules.ready`, and `voyage.write` covers `decisions.draft`, `rules.submit` and `rules.answer`, for the roles each operation names |

**Line 30**

Old:

> | `assignments.manage` | Dispatch, hold and reassign work; start and stop sessions |

New:

> | `assignments.manage` | Dispatch, hold and reassign work; start and stop sessions; `rules.plan` in the role's own Ship, for work it doesn't do itself |

**Line 258**

Old:

> **Who may roll back.** A rollback restores A-010's broader authority, `crew.admin` included. Only the owner may run `upgrade` or `rollback`, from the app or from outside any agent session.

New:

> **Who may roll back.** Going back to schema 6 or earlier restores A-010's broader authority, `crew.admin` included. Going back to 7 or 8 restores the authorizations the backup holds. Going back to 9 or 10 leaves them as they are now. Only the owner may run `upgrade` or `rollback`, from the app or from outside any agent session.

**Line 309, last sentence**

Old:

> A default build keeps 5, 6 and 7 reserved and refuses a store at any of them as `schema_newer`, as A-010 says for 5, leaving it unchanged.

New:

> Schemas 8 to 11 are additive over it. A default build refuses a store at any of 5 to 11 as `schema_newer`, as A-010 says for 5, leaving it unchanged.

**Line 320**

Old:

> Rolling back restores the verified backup. It exports every authorization, request, use, outcome and usage row the backup doesn't hold, so nothing is lost.

New:

> Rolling back to 8 or earlier restores the verified backup. It exports every authorization, request, use, outcome and usage row the backup doesn't hold, so nothing is lost. Rolling back to 9 or 10 keeps all of those rows in the store.

**Line 322**

Old:

> While rolled back there are no authority operations, and the app can't answer requests.

New:

> While rolled back to 6 or earlier there are no authority operations, and the app can't answer requests.

**Line 325**

Old:

> The rows below 7 migrate afresh and are `held`, as at the first upgrade.

New:

> After going back to 6 or earlier, the rows below 7 migrate afresh and are `held`, as at the first upgrade. After going back to 7 or later, the authorizations are the ones already in the store, and the upgrade holds none of them.

**Line 326**

Old:

> No paid session starts until the owner establishes its budget again.

New:

> After going back to 6 or earlier, no paid session starts until the owner establishes its budget again. After going back to 7 or later, the store keeps the budgets its authorizations hold.

Lines 349 and 350 are themselves a [proposal](A-011-delegated-authority.md#proposed-first-mates-pages-and-reports), not accepted. It would be accepted with this one, as:

**Line 349**

Old:

> | `voyage.read` | `reports.list` and `reports.show` of reports that name its own Ship or none, `pages.list` and `pages.read` of every revision in its own Ship |

New:

> | `voyage.read` | `reports.list` and `reports.show` of reports that name its own Ship or none, `pages.list` and `pages.read` of every revision, and `looks.list` and `layouts.list`, in its own Ship |

**Line 350**

Old:

> | `voyage.write` | `pages.save` in its own Ship to create, edit and restore. Sharing a Page stays the owner's |

New:

> | `voyage.write` | `pages.save` in its own Ship to create, edit and restore, `pages.arrange`, `looks.set` and `layouts.set` there, and `reports.resolve` of a report it can read. Sharing a Page stays the owner's |

## What it adds to A-009

`voyage.record` takes an optional `ship` for an `assignment`, in the `crew_messaging` build only. The Engine keeps it in `assignment_ship`, beside the entry, so the journal's own records don't change. The reply has `ship_restored`, the Ship's name, only when a repeat put back one that going back had dropped. No line of A-009 is replaced.

## Lines that change in api.md

Old line numbers are `main`'s at `07537a2b`. The new text is already in this branch's api.md, marked there as not approved for real data. Only the sentences or cells that differ are shown.

**Line 13**

Old:

> Screenshots and logs go oldest first past 2 GB; whole reports go after 90 days and leave a one-line note.

New:

> Screenshots and logs go oldest first past 2 GB; whole reports go after 90 days and leave a one-line note, and in the crew-messaging build only once resolved.

**Added after line 54**

> | `looks.list`, `layouts.list` | `voyage.read` on its Ship |
> | `pages.arrange`, `looks.set`, `layouts.set`, `reports.resolve` | `voyage.write` on its Ship |

**Added after line 117**

> | `reports.list`, `reports.show` | 2 | `reports.read` | Version 1 with whether each report is [open or resolved](../fleet/api.md#open-and-resolved-reports). Crew-messaging build only |
> | `reports.resolve` | 1 | none; see [Open and resolved reports](../fleet/api.md#open-and-resolved-reports) | Resolves a report or opens it again. Crew-messaging build only |

**Line 127**

Old:

> 1, 2 | Version 2 adds who saved it.

New:

> 1, 2, 3 | Version 2 adds who saved it, version 3 where it belongs.

**Line 129**

Old: nothing.

New:

> Version 3 adds where each belongs and leaves archived ones out.

**Added after line 129**

> | `pages.arrange` | 1 | none; see [Pages](../fleet/api.md#pagesarrange) | Moves, archives or unarchives a Page. Crew-messaging build only |
> | `looks.set`, `looks.list` | 1 | none; see [Looks](../fleet/api.md#looks) | The chosen look of a Ship and its Voyages. Crew-messaging build only |
> | `layouts.set`, `layouts.list` | 1 | none; see [Layouts](../fleet/api.md#layouts) | How each Voyage's overview is arranged. Crew-messaging build only |

**Line 263**

Old:

> A report older than this is removed whole |

New:

> A report older than this is removed whole. In the crew-messaging build, only a [resolved](../fleet/api.md#open-and-resolved-reports) one is, this long after it was last resolved |

**Line 269**

Old:

> A removed report keeps only its number, its dates and a one-line note, such as "Report 142 was removed on 10 Mar 2027 because it was older than 90 days." `reports.show 142` returns that note in `note`, with `expired:

New:

> A removed report keeps only its number, its dates and a one-line note, such as "Report 142 was removed on 10 Mar 2027 because it was older than 90 days." In the crew-messaging build it ends "because it was resolved more than 90 days ago." `reports.show 142` returns that note in `note`, with `expired:

**Added after line 271**, whole: [Open and resolved reports](../fleet/api.md#open-and-resolved-reports). That text is the proposed text.

**Added after line 296**

> | `ship` | no | Crew-messaging build only, and only for an `assignment`: the Ship whose [rules](../fleet/api.md#ship-rules) it follows. Kept beside the entry and never part of it |

**Line 301**

Old: nothing.

New:

> In the crew-messaging build it also has `ship_restored`, the Ship's name, when a repeat put back a Ship that [going back to an older schema](../fleet/recovery.md#back-to-9-or-10-keeps-the-records) had dropped from its assignment.

**Line 421**

Old:

> no amendment yet covers their operations or schema 9. A default build serves none of the three operations and answers each with `unknown_op`.

New:

> no amendment yet covers their operations or schemas 9 and 11. A default build serves none of the operations and answers each with `unknown_op`.

**Line 425**

Old:

> `pages.list` |

New:

> `pages.list`, `pages.arrange` |

**Added after line 459**, whole: [pages.arrange](../fleet/api.md#pagesarrange), [Looks](../fleet/api.md#looks), [Layouts](../fleet/api.md#layouts), [Ship decisions](../fleet/api.md#ship-decisions), [Ship rules](../fleet/api.md#ship-rules). That text is the proposed text.

And before them:

> Version 3 adds `arrangement` to each row and leaves archived Pages out. `archived` asks for them: `hide` (the default), `include` or `only`. `place` lists only the Pages that belong exactly there, so a Mission's list has none of its Voyages' Pages. Versions 1 and 2 keep listing archived Pages, unmarked. `pages.read` version 3 adds the Page's `arrangement` now, whichever revision is read, and null for a crew member the owner shared one revision with.

**Line 594**

Old:

> The local experimental build also includes provisional schema 8 for crew structure and provisional schema 9 for [Pages](../fleet/api.md#pages), which is built on a branch and not approved for real data.

New:

> The local experimental build also includes provisional schema 8 for crew structure and provisional schema 9 for [Pages](../fleet/api.md#pages) and provisional schema 10 for [Ship decisions](../fleet/api.md#ship-decisions) and [rules](../fleet/api.md#ship-rules), both built on a branch and not approved for real data. Provisional schema 11, on a branch too, adds `page_arrangement`, `report_state`, `ship_look` and `voyage_layout`, each an append-only history with who and when, and changes no existing table.

## Lines that change in recovery.md

Old line numbers are `main`'s at `07537a2b`. The new text is already in this branch's recovery.md, marked there as not approved for real data. Only the sentences or cells that differ are shown.

**Line 7**

Old:

> **From schema 9 back to 8, use `marlotte-fleetd rollback` instead.** Steps 1 to 6 are for the default build, whose stores go from schema 2 to 4.

New:

> **From schema 11, 10 or 9 back to an earlier crew schema, use `marlotte-fleetd rollback` instead.** Steps 1 to 6 are for the default build, whose stores go from schema 2 to 4.

**Line 173**

Old:

> **Which build.** After `marlotte-fleetd rollback`, use the older build named `[there](#from-9-back-to-8)`, not the one below.

New:

> **Which build.** After `marlotte-fleetd rollback`, use the older build named [there](../fleet/recovery.md#from-11-10-or-9-back-to-an-earlier-schema), not the one below.

**Added after line 296**

> **Ship decisions and rules.** Schema 10, for [Ship decisions](../fleet/api.md#ship-decisions) and [rules](../fleet/api.md#ship-rules), is on a branch too. A build with it takes a store from 8 or 9 to 10 in one `upgrade`. Going back to 9 or earlier takes them out of the store, and the export holds `ship_decision.jsonl`, `decision_draft.jsonl`, `ship_rule.jsonl`, `assignment_ship.jsonl`, `rule_plan.jsonl`, `rule_work.jsonl` and `rule_answer.jsonl` whole. A later upgrade starts with none of them, so save each decision again from its export before relying on it. The first call sent again under its own key saves it too: going back also takes out [the answers kept for those calls](../fleet/recovery.md#back-to-9-or-10-keeps-the-records). A Voyage's own decisions are in the journal and are not affected. An assignment made before the upgrade has no Ship, so planning it is refused with `needs_ship`: unless its work is handed back, record one that replaces it and names the Ship. One that lost its Ship by going back [gets it back](../fleet/recovery.md#back-to-9-or-10-keeps-the-records) instead. Two builds with different text for schema 10 refuse each other's stores.
> **Where Pages belong, resolved reports, looks and layouts.** Schema 11 is on a branch too. `upgrade` takes a store from 4 to 10 there in one step, so a home at 9 gets schemas 10 and 11 together or neither. Going back from it to 9 or 10 is different from going back to an earlier schema: [the store keeps its records](../fleet/recovery.md#back-to-9-or-10-keeps-the-records).

**Line 306**

Old: nothing.

New:

> A table without rowids, as the rules' are, has null there.

**Added after line 346**, whole: [Back to 9 or 10 keeps the records](../fleet/recovery.md#back-to-9-or-10-keeps-the-records). That text is the proposed text.

**Line 353**

Old:

> At 9, with any upgrade's backup | It calls this build's manifest incomplete, and an earlier upgrade's goes to 8, not 9 |

New:

> At 9 or 10, with any upgrade's backup | It calls this build's manifest incomplete, and an earlier upgrade's goes to 8, not 9 or 10 |

**Line 359**

Old:

> - Never put a `fleet.sqlite.restoring` in a home at 9 by hand, and if one is there do not run the older rollback: given the backup of an earlier 4 to 8 upgrade already rolled back once, and that rollback's export folder, `882a95a` takes the store from 9 to 4 and leaves later reports' files in `H/reports`.

New:

> - Never put a `fleet.sqlite.restoring` in a home at 9 or 10 by hand, and if one is there do not run the older rollback: given the backup of an earlier 4 to 8 upgrade already rolled back once, and that rollback's export folder, `882a95a` takes the store from 9 or 10 to 4 and leaves later reports' files in `H/reports`.

**Line 360**

Old:

> it goes back to 8 and leaves later reports' files in `H/reports`.

New:

> it goes back to 8, from 9 or 10, and leaves later reports' files in `H/reports`.

**Added after line 360**

> The Pages build, `4aee9d4b` at schema 9, is safe here: it took a store at 10 back to 8, exported every table and moved the later reports' files. Use the build that did the upgrade all the same.

**Added after line 383**

> This is for going back to 8 or earlier. For 9 or 10 see [above](../fleet/recovery.md#back-to-9-or-10-keeps-the-records).

**Line 397**

Old:

> 2 times the store |

New:

> 3 times the store |

**Line 403**

Old:

> ### From 9 back to 8

New:

> ### From 11, 10 or 9 back to an earlier schema

**Added after line 403**

> The older build must know the schema the upgrade started from. `upgrade` prints it, and it is `from` in `H/upgrade/<at>/manifest.json`.
> | Going back | The older build |
> |---|---|
> | 11 to 10 | One at 10, with [Ship rules](../fleet/api.md#ship-rules) and without `pages.arrange` |
> | 11 or 10 to 9 | The Pages build, `4aee9d4b`. `882a95a` refuses a store at 9 |
> | 11, 10 or 9 to 8 | One that knows 8, such as `882a95a` |
> A home that went 8 to 9 to 10 in two upgrades goes back to 8 in two rollbacks, both with the newest build: first with the backup of the upgrade from 9, then with the one from 8.

**Line 421**

Old:

> Get the older crew build for `H`, one that knows schema 8, such as `882a95a`. those builds refuse a store at 8. From source, build it in a worktree of its own with the crew setting:

New:

> Get the older crew build for `H` from the table above. those builds refuse a store at 8 or 9. From source, build it in a worktree of its own with the crew setting. This is for 8; for 9 put `4aee9d4b` in place of `882a95a`:

**Line 429**

Old:

> The Home line must name `H`, and the Build line must end in `schema 8`. it reads `dev dev, commit dev, schema 8`, so it does not say which commit runs.

New:

> The Home line must name `H`, and the Build line must end in the schema you went back to. it reads, for example, `dev dev, commit dev, schema 8`, so it does not say which commit runs.

**Line 447**

Old:

> an earlier `<at>` is refused while the store is at 9. The Build line then ends in `schema 9`. What was recorded at 9 before the rollback does not come back:

New:

> an earlier `<at>` is refused while the store is at the newer schema. The Build line then ends in the newer build's schema, 11 for one with `pages.arrange`. What the older store could not hold does not come back:

## Wording that changes only on acceptance

Until then these stay as they are, because they are true.

| Where, in this branch | Now | Once accepted |
|---|---|---|
| api.md, Pages | "are built on a branch, in the crew-messaging build only, and are not approved for real data: no amendment yet covers their operations or schemas 9 and 11" | "are in the crew-messaging build only, under this amendment" |
| api.md, Open and resolved reports | "at schema 11 and not approved for real data" | "at schema 11, under this amendment" |
| api.md, Ship rules | "at schema 10, and not approved for real data: the draft amendment lists what the owner must settle" | "at schema 10, under this amendment. They report and refuse nothing: refusing is asked for in draft-ship-rules.md" |
| api.md, the schema paragraph | "both built on a branch and not approved for real data", "Provisional schema 11, on a branch too" | Schemas 9, 10 and 11 are named without "provisional", under this amendment |
| recovery.md, the paragraphs on schemas 9, 10 and 11 | "built on a branch and not approved for real data", "is on a branch too" | "in the crew-messaging build, under this amendment" |

"This amendment" becomes its number.

## Compatibility and migration

The default build stays at schema 4 and serves none of these calls. Existing calls keep answering as they do: `pages.read`, `pages.list`, `reports.list` and `reports.show` get new versions. A call that names no version gets the newest, which only adds fields, except that `pages.list` then leaves archived Pages out.

Accepting this needs an independent review of the code as it lands, a number from Architecture, and the lines above applied in the same change. It covers the trial app's home only, and the owner starts that upgrade himself.
