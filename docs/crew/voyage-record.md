# The crew's Voyage record

How a crew member finds the Voyage record the crew keeps in an Engine, reads it cheaply, writes to it, and opens it in the development desktop. Machine values (the home's path, the pinned CLI and its hash, where the Electron archive sits) stay in your private `.marlotte/crew/START.md`. Nothing here depends on a private evidence folder.

The journal's contract is [A-009](../amendments/A-009-voyage-journal.md) and the [Voyage operations in api.md](../fleet/api.md). The owner's dogfooding rulings are in [A-008](../amendments/A-008-first-mate-communication.md).

## Find the crew's Engine

The crew keeps its record in a dedicated Engine home, never in the owner's everyday home (`~/Library/Application Support/Marlotte/Fleet`). Your private startup file names that home and the pinned CLI to call it with, and gives the CLI's sha256. Check the hash before every session. Below, `$M` is that CLI and `$ME` your caller id.

If you have no startup file, ask the owner where the crew's Engine is. Do not search the disk for one and never point a development build at the everyday home. Discovery without a private file is not built yet; it is the `discovery` step of the Voyage `first-mate-handoff`.

## Who you are

Call with your own caller id: `agent:first-mate-claude` in Claude, `agent:first-mate-codex` in Codex, and so on for other roles and providers. The Engine accepts any id from the same macOS user and checks none of them (K6), so a borrowed id makes your reads and writes look like someone else's. The desktop shows the provider the caller id names, so a borrowed id also shows the wrong provider.

Once you hold a bound role, call with its token file instead: `--binding <token file>` in place of `--caller "$ME"`, or `MARLOTTE_BINDING_FILE` set. The Engine then identifies you as the role, such as `agent:first-mate@marlotte`, and only that role's binding writes the owner-facing narrative. The two together are refused, so the identity changes once, when you switch. Idempotency keys are the caller's: look a key up under the identity that wrote it before retrying under the other.

## Read it cheaply

```sh
"$M" call voyage.list  --caller "$ME" --json --input '{}'
"$M" call voyage.brief --caller "$ME" --json --input '{"voyage":"<slug>"}'
```

Start with the list and one brief. `voyage.brief` lists open assignments (those with no acceptance), decisions waiting and the latest handoff. Ask `voyage.entries` for one kind at a time (`{"voyage":"<slug>","kind":"decision"}`) rather than every entry of every Voyage. Read older handoff files only when the brief points at them. Every read leaves a receipt in the Engine.

## Write as you work

Record the plan, assignments, decisions, handbacks, verifications, acceptances and returns with `voyage.record` as the work happens, each with a fixed `--idempotency-key`. After an unknown outcome, look the key up with `voyage.entries {voyage, key}` before trying again. Every assignment names a holder. A handback says what was run; a verification says who ran it and whether that caller was independent. Both are asserted until callers are authenticated ([read-only access](../engineering-notes.md#read-only-access-to-the-engine-asked-for-versus-enforced)).

To send a handback back without accepting it, record a `return` naming the assignment, the handback and the reason. It needs `voyage.record` version 2, the newest. A returned assignment stays open until a later handback is accepted. A return cannot be withdrawn; superseding it records another return. To correct an entry, supersede the newest one in its chain; an entry is superseded once, and a second try is refused with `already_superseded`, naming the entry to supersede instead.

## Open it in the desktop

The development desktop can show one Voyage of the crew's record, read only. It needs a checkout of `main`, the pinned CLI, the crew's Engine already running (the view never starts one), and Electron 45.7.0 unpacked once from the verified archive. Nothing is downloaded.

Once, unpack Electron. The archive's sha256 must be `6ccded869a1211225ae94258a0988429fe02aedbdafd979e09fb91c9445a01b3`, the hash in the lockfile's npm package. The app is ad hoc signed, so `codesign --verify` fails and the hash is the check.

```sh
shasum -a 256 "$ZIP"
E=$(mktemp -d /private/tmp/d21-electron-XXXXXXXX)
ditto -x -k "$ZIP" "$E/dist"
```

Each time, stage the view and open it. `$W` is your checkout, `$M` the pinned CLI and `$HOME_DIR` the crew's Engine home, all from your startup file.

```sh
B=$(mktemp -d /private/tmp/d21-journal-XXXXXXXX)
node "$W/desktop/package.mjs" "$B" real test journal "$M" "$HOME_DIR" "$W" <voyage-slug>
P=$(mktemp -d /private/tmp/d21-profile-XXXXXXXX)
"$E/dist/Electron.app/Contents/MacOS/Electron" --user-data-dir="$P" "$B/real/src" --build-marlotte
```

- Leave off the slug to get the newest Voyage.
- The staging folder must be under `/private/tmp/d21-`; the app refuses any other. The packager refuses the everyday home.
- Restage after pulling. The staged copy does not update itself.
- It checks the Voyage every 2.5 seconds with one `voyage.list`, and reads the whole record again when the Voyage changes and at least once a minute. Each check leaves a receipt, so quit the window when you are not looking at it.

It shows the plan and its revision, who holds each step, handbacks with their checks and evidence, what waits on the owner, recent decisions and the handoff. It says who reported each thing ("Reported done", "Awaiting verification", "Outside Marlotte", "(not independent)"). It shows one Voyage per launch, it polls instead of following the Engine's events, and it cannot record anything yet: decide and accept in chat with First mate until the Sitting lands.
