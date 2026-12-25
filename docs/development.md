# Development

How to build, test and run each part of Marlotte as it exists today. For what is intended but not built, see the status table in the [README](../README.md#status). For how to work in this repository and when to escalate, see [AGENTS.md](../AGENTS.md).

Each command below has a mark. **Verified** means it was run from a clean checkout ([how](#how-this-page-was-verified)). **CI** means a workflow runs it today. **Read** means it was taken from the source and not run. **Unverified** means nobody has checked it.

For a local Voyage without Electron, see [Run the Engine without a window](headless.md).

For local discovery across sessions, see [the offline crew registry](crew-registry.md). Check reported presence, ownership and the original receipts separately. The [offline wake exercise](crew-registry.md#signal-a-waiting-adapter-offline) lets a waiting local process receive a note ID from First mate. Verify the recipient, the pending note and the separate acknowledgment. Live provider resume remains disabled.

## Start an assignment

Identify the revision you will change and the behaviour you can demonstrate there. The commands on this page describe the checkout that supplied their evidence. A design specimen, a passing example and a shipping capability answer different questions.

| Question | Read first |
|---|---|
| What is binding? | [Sources](SOURCES.md), especially [open conflicts](SOURCES.md#open-conflicts), then the named contract and its amendments. Use the [architecture specification](architecture/README.md) for package responsibilities, [findings](architecture/findings.md) and [readiness](architecture/readiness.md). An experiment cannot close a finding. |
| Who owns the work? | [Working environment](architecture/working-environment.md#canonical-model) and [A-004](amendments/A-004-engine-terminology.md). A Ship can span repositories or have none. A Voyage focuses work within it. The Engine coordinates. Keep stored keys, wire names, executable names and historical citations stable. Read older product-level uses of Project as Ship. Keep technical uses of project ([V2](SOURCES.md#settled)). |
| What should people see? | [Design precedence](design/authority.md#precedence), [components](design/components.md), [workspace refinements](design/workspace-refinements.md) and the [UX review workflow](design/ux-review-workflow.md). Check the [missing decisions](design/authority.md#missing) before choosing a value. |
| Can I run it? | Check the assignment's authorization, this revision's entry points, [trial limits](engineering-notes.md#conversation-and-desktop-evidence) and [remaining dependencies](engineering-notes.md#historical-dependencies). A previous run conveys no permission. |

### Apply Voyage lessons

Start with current contracts, settings and applicable tests. Record the revision, outcome, inputs, integrator, destination, receiver, limits and reviews in the brief or PR. Refer to the [improvement backlog](voyage-lessons.md) only to investigate a specific gap. Never load it as routine assignment context. Link evidence in its permitted location.

Plan routine fixes and rechecks through acceptance within the authorized budget. Protect independent review time. A failed build does not require a new decision while correction authority and capacity remain. A closed assignment or spent grant stays closed. If a review blocks one step, preserve its revision and continue unrelated authorized work. Coordinate ownership of shared files before integration. Request the next UX criteria early enough to test the assembled experience before extending it.

Keep automation in the background through startup, helpers and relaunch. Reserve foreground checks for an attended window with purpose, operator, expected disruption and duration. A hidden render cannot prove physical input, visible focus or assistive interaction.

### Developing Marlotte with Marlotte

The delivery goal is one implementation assignment at a time, with ordinary external development and repair always possible. Use the following distinctions when reviewing a candidate.

1. **Prepare.** Record the base revision, allowed inputs, intended checks, resource owner and limits. Use a managed worktree with private writable state. A worktree isolates edits but gives a process no filesystem or network confinement.
2. **Implement and preview.** The Engine owns candidate identity, decisions and receipts. The execution host supervises on-demand workers. Keep drafts and outstanding changes recoverable if the app or Engine stops. Offer an isolated preview tied to the exact candidate as soon as it is available. Label stale previews after an edit.
3. **Verify and adopt.** Exercise focused checks during iteration. Record failures, corrections and cumulative resource use. Pin the integrated revision for qualification. Independent verification starts from that same revision with separate writable resources and its own observations. Adopting a compatible integrated build is a deliberate step. Previewing it must leave the working installation and its recovery route intact.
4. **Recover externally.** If the workspace fails, stop further dispatch. From an external editor or terminal use `git worktree list --porcelain`, `git status --short --branch --untracked-files=all`, `git diff` and `git diff --cached` in the relevant checkout. Inspect required ignored material separately. Recover work into a fresh checkout using the preserved revision, index and working files. Compare both diffs and verify drafts before resuming. Never infer permission to repeat an external action from a missing receipt.

**Open obligations.** Verify persistence and resume against the actual store and its history. A matching cursor alone cannot establish continuity across restored or divergent stores. Preserve independent evidence of origin and exact revision. Read K3–K8 before assuming durability, deduplication or identity guarantees. K9 lists unavailable originals. Do not reconstruct their authority from summaries. Under K10, access to a selected directory does not grant its parent or repository history.

This is a review sequence for the delivery goal. The [current app](#the-app) does not demonstrate the whole loop. The trusted workstation choice for ordinary conversations leaves the execution requirements for untrusted candidate code and native builds unchanged.

### Adding a configurable feature

Apply [Everything is a setting](DECISIONS.md#everything-is-a-setting) as each feature lands. Before adding the first use of a preference, identify its stable semantic key, type, default, validation, permitted scopes, update timing and migration behaviour. Keep policy, grants, credentials, protocol constants and integrity constraints outside preference resolution.

- Inspect the effective value and its source. In the portable implementation a permitted device override takes precedence over a personal application value, then the default. Reset removes only the chosen override. Test an explicit value equal to the default separately from inheritance. Engine, Ship, Voyage and crew scopes require their own authority and inheritance rules before use.
- Add every new preference and every new word to `later` in `workspace/model/preferences.ts`. An older copy of the app refuses all its preferences when they hold one it doesn't know, so these are kept in a file of their own, `choices`, which that copy leaves alone. `node --test desktop/tests/choices.cjs` opens one profile with both copies, and fails when a new one is not named.
- Resolve editable words by ID. In-place renaming must keep routes, history, selections and receipts intact. Bind styles to [theme tokens](contracts/runtime-themes.md), individual motion settings to their effects and shortcuts to commands. Test reduced motion, key conflicts and renamed labels at enlarged text sizes.
- Test live changes, reopening, invalid or newer profiles, interrupted saves and competing edits. Preserve drafts and recoverable original bytes on failure. Check the rendered surface against [editorial restraint](design/editorial-restraint-amendment.md) before independent UX review. Review the portable interaction first and the actual desktop host separately. Record remaining gaps in literal checks and native behaviour.

## Prerequisites

| Need | Value | Mark |
|---|---|---|
| macOS | 15 on Apple silicon | CI (`.github/workflows/ci.yml`, `macos-15`) |
| macOS | A newer release on Apple silicon | Verified |
| macOS | 14.0, the minimum the app bundle declares (`scripts/bundle-app`) | Unverified |
| macOS | Intel Macs | Unverified |
| Rust | 1.98.1, installed with Homebrew, no rustup | Verified |
| Rust | 1.90, the `rust-version` every crate declares | Unverified. No build has used 1.90 |
| Xcode | Command Line Tools only. Full Xcode isn't needed, because gpui compiles its shaders at run time (`crates/marlotte/Cargo.toml`) | Verified |
| `python3` | Needed by one test in `crates/marlotte`. Also runs `scripts/check-guidance`, `scripts/check-engine-deps` and `scripts/check-limits` | Verified with 3.14 |
| Network | The first build downloads crates from crates.io | Verified |

### Linux

Linux can run the guidance and crate-boundary checks and the [portable D3-C2 controls](../scripts/d3-c2/README.md#portable-controls). It cannot build or run the app, package, sign or check installed providers; those stay on the Mac. Verified on x86_64 Linux with Rust 1.97.0 (rustup), Git 2.43 and Python 3.13:

| Need | Value | Mark |
|---|---|---|
| `flock` | For `scripts/heavy` | Verified |
| `ps`, `lsof` | For the D3-C2 supervisor and its release | Verified |
| Offline Cargo home | `cargo fetch --locked` once into a private `CARGO_HOME` outside every worktree, about 1.6 GiB; see [Offline Cargo home](../scripts/d3-c2/README.md#offline-cargo-home). Then `CARGO_HOME=… CARGO_NET_OFFLINE=true scripts/check-engine-deps` | Verified |
| Building `marlotte` or `marlotte-app` | gpui on Linux needs system libraries nobody has listed | Unverified |

Optional: `gh` and `jq` are used only by the release workflows and the maintainers' `marlotte build offer`. Nothing else needs installing, and there is no configuration step after cloning.

## Build and test

```sh
cargo build --tests          # Verified, CI. About 2 minutes from cold on the verification Mac
cargo test                   # Verified, CI. 190 passed, 1 ignored
cargo test -p <crate>        # Verified with marlotte-engine-api
```

While you work, test only the crate you touch. A full build or test run is heavy, so run it through `scripts/heavy`, as [AGENTS.md](../AGENTS.md#development-discipline) asks:

```sh
scripts/heavy cargo test     # Verified
```

`scripts/heavy` runs one heavy command at a time across every worktree of this repository on one machine. It sets `CARGO_BUILD_JOBS=2` and `RUST_TEST_THREADS=2` unless they are already set, and waits for a lock in the shared git directory for up to `HEAVY_WAIT` seconds (default 3600). It is advisory: a command started without it isn't stopped. In CI it runs the command at once. On macOS it uses `/usr/bin/lockf`. Elsewhere it uses `flock` from util-linux (Verified on Linux: contention message, timeout exit 1, free acquisition). It coordinates one machine only, never several.

A walk of the app isn't heavy, because it mostly waits. `scripts/lane build` takes the heavy turn for the build alone, and `scripts/lane walk` runs the walk beside other work. While memory isn't short, one walk may always run, and another starts when two cores are free. [check-conversation](../scripts/check-conversation) shows how: in the build's turn it copies what it built, the app's source and the tests, and it walks those copies. Start such a check by itself, without `scripts/heavy` in front. The checks that run what is in `target/` itself still need `scripts/heavy` in front, for the whole of their run.

`scripts/shared-build <base> <ship> <target folder> <new folder>` gives a check its Engine, CLI and crew bridge, with a copy of the app and its tests from the same moment. Use it in place of `scripts/assemble-desktop build`, and without `scripts/heavy` in front. Worktrees with the same committed Rust share one build, so only the first of them takes the heavy turn. It keeps the three used last in `marlotte-builds` in the shared Git folder, which can be deleted. What is built for a person to use never comes from there.

`scripts/room` measures what is free when it is asked. The limit is 70% of the processor when nobody has touched the Mac for ten minutes and 35% otherwise. No walk starts with less than a quarter of memory free. What already runs is never stopped.

The ignored test reaches GitHub. Some `marlotte-delivery` tests read this Mac's own state and skip when it is absent, so a local result can differ from CI's.

## Checks

Both run in CI on every push and pull request, before the build. Run them before you push.

```sh
scripts/check-guidance       # Verified, CI. Charter, source map and the paths cited in these docs
scripts/check-engine-deps    # Verified, CI. No Engine crate depends on a UI toolkit
```

`scripts/check-guidance` checks that every path these entry docs cite exists, and that each `-p <crate>` they name is a crate in the workspace. It also checks that CI runs every crate with code behind `cfg(crew_messaging)` or `cfg(voyage_offline)` with that flag. It reads tracked files only, so `git add` a new file before you run it (Verified). `scripts/check-engine-deps` reads declared dependencies with `cargo metadata`. Its header lists what it cannot see.

## Crates

The workspace is every folder in `crates/`.

| Crate | Part | Holds |
|---|---|---|
| `marlotte-engine-api` | Engine | Wire types: calls, replies, receipts, callers, events and the operation catalogue. No I/O |
| `marlotte-engine` | Engine | The store, dispatch, the event log and retention, as a library |
| `marlotte-engine-client` | Engine | Calls and the event stream over the socket, and starting the Engine when none answers |
| `marlotte-engined` | Engine | The service: the socket listener, the event stream, the hourly sweep and the login item |
| `marlotte-github` | Engine | Reads pull requests, their checks and their deployments through the Mac's own `gh`, and nothing else. No operation uses it yet |
| `marlotte-cli` | Tools | The `marlotte` command |
| `marlotte-delivery` | Tools | The update logic, which the app does not yet call to fetch updates: the release feed, download and verification, snapshot, swap and roll back. `marlotte-update`, its helper for the desktop app, is documented in `crates/marlotte-delivery/src/helper.rs`. No UI |
| `marlotte-app` | App | The app's executable: a window that names its build. From an installed bundle it also puts back a build that failed to start, restarts the Engine after an update and links the CLI |
| `marlotte` | App | The Voyage row and its interchange proof, drawn with gpui |

### Where to start reading

Each entry point was read in the source at the commit that added this table. A symbol can move; find it with `rg`, as [Navigating the code](#navigating-the-code) shows.

| Crate | Start at | Governed by |
|---|---|---|
| `marlotte-engine-api` | `catalogue` in `crates/marlotte-engine-api/src/ops.rs`; `Call`, `Reply` and `Receipt` in `crates/marlotte-engine-api/src/protocol.rs` | [Engine API](fleet/api.md). Conflicts are open: see [SOURCES.md](SOURCES.md#open-conflicts) |
| `marlotte-engine` | `Engine::open`, `Engine::dispatch` and `Engine::subscribe` in `crates/marlotte-engine/src/engine.rs` | [Engine contract](contracts/fleet.md), [Engine API](fleet/api.md). Conflicts are open, K3 among them: see [SOURCES.md](SOURCES.md#open-conflicts) |
| `marlotte-engine-client` | `EngineClient::connect_or_start` and `EngineClient::call` in `crates/marlotte-engine-client/src/lib.rs` | [Engine API](fleet/api.md) |
| `marlotte-engined` | `main` in `crates/marlotte-engined/src/main.rs`, then `Server::run` in `crates/marlotte-engined/src/server.rs`; the routes in `crates/marlotte-engined/src/routes.rs` | [Engine contract](contracts/fleet.md), [Running the Engine](fleet/api.md#running-fleet). Conflicts are open: see [SOURCES.md](SOURCES.md#open-conflicts) |
| `marlotte-github` | `Reader` in `crates/marlotte-github/src/reader.rs`; every request in `crates/marlotte-github/src/request.rs` | The approval in [product decisions](DECISIONS.md), [Engine API](fleet/api.md#crates) |
| `marlotte-cli` | `main` in `crates/marlotte-cli/src/main.rs` | [The CLI](fleet/api.md#the-cli) |
| `marlotte-delivery` | `Updater` and `Parts` in `crates/marlotte-delivery/src/lib.rs` | Direction only, no detailed contract. See below |
| `marlotte-app` | `main` in `crates/marlotte-app/src/main.rs`; `Launch` in `crates/marlotte-app/src/lib.rs` | [App contract](contracts/app.md). The UI stack is open: K1 in [SOURCES.md](SOURCES.md#open-conflicts) |
| `marlotte` | `crates/marlotte/src/voyage_row_fixture.rs`, `crates/marlotte/src/interchange_fixture.rs` | [Component interchange](contracts/component-interchange.md) |

`marlotte-delivery` has accepted architectural direction but no detailed implementation contract:

| What | Where | Status |
|---|---|---|
| Independently versioned components, with verified staged updates and explicit recovery | P08-R03 in the [decision ledger](architecture/decisions.md). Consistent local backups: P02.1-R01–04 there | Accepted. [Package 08](architecture/packages/08-delivery-evolution.md) still calls its directions pending, and the ledger decides |
| Running agents survive an Engine restart caused by installing an update | `docs/contracts/fleet.md:13` | Accepted. K2 is open on how it is worded; the behaviour stands |
| Stage tested builds for an explicit Update, with Revert | `docs/contracts/app.md:23` | Accepted |
| Channels and enrollment, signed builds, staging, drain, health check and recovery. Binary rollback, schema migration and data restore kept apart. Versioning and compatibility | A21-C04 and A21-C05 in [Package 08](architecture/packages/08-delivery-evolution.md) | Proposed reasoning |
| The prior Engine's update backup and rollback path is unsafe. Gate: before the first update | F-ENG-04 in [findings](architecture/findings.md) | Open |
| Updater snapshot and rollback, and macOS update and rollback | INV-A01-003 and P02-INV-001 in the [decision ledger](architecture/decisions.md) | Outstanding |
| How builds are published and promoted | `.github/workflows/nightly.yml`, `.github/workflows/promote.yml` | Practice, not a contract |

No contract yet says how channel enrollment, staging, the data snapshot, binary rollback against data restore, or compatibility windows must behave. Until one does, the crate's behaviour is held by its tests and the direction above.

Going back keeps builds and data apart. The snapshot before a switch copies the Engine's store through SQLite, so a running Engine is safe to copy, and checks both the store and the copy. The check reads the structure and the indexes. It cannot see a changed value in a column no index holds, so a store damaged that way is copied as it is.

Going back on the same schema leaves the data alone. When a later build upgraded the store, going back brings back the store from the last snapshot the older build can open. Settings, drafts and pictures stay as they are. `Updater::revert` refuses and says what was written since, in counts for the person to read and as the store's exact `state`. `revert_with_data` goes on only while the store is in that same state. Calls, counters and who is connected are left out of it, because reading or closing the app changes them. The newer store is set aside in `Updates/kept/`, which nothing removes, and `bring_back` returns to it.

Two stores, or two builds, change places in one step (`renameat` with an exchange, so both sit on one APFS volume). No Engine that starts meanwhile finds an empty home. The builds go first: the older one refuses newer data, where the newer one would upgrade the older. What the person agreed to is written before either step. `on_launch` reads it, ends what a kill cut short, and otherwise leaves nothing that acts later. A caller opens no data before it returns, or after it fails. `crates/marlotte-delivery/src/kill.rs` kills the updater after every step. Before changing any of this, also run it on a full disk, which takes about 100 seconds: `cargo test -p marlotte-delivery --lib a_full_disk -- --ignored`. Neither simulates losing power.

An update has one start to open its window in. The next start puts the earlier build back and the updater then skips the new one, whether the first start failed or was only slow, and when the person quit it halfway. So a good update can be lost to a busy Mac. The app says what its button will do (`desktop/opening.cjs`). Counting a slow start apart from a failed one is not built.

The installed app checks its folder before it shows any window, because nothing may be written in a folder it may still refuse, and Electron writes in its own folder as soon as it has a window. On a very busy Mac nothing shows until that check ends, 3 minutes at most, and quitting doesn't work meanwhile. The small window (`desktop/opening.cjs`) covers what comes after.

The app and the CLI reach the Engine only through `marlotte-engine-api` and `marlotte-engine-client`. [docs/fleet/api.md](fleet/api.md#crates) has the boundary rules for the Engine crates and the CLI.

Each part builds and tests on its own. The Engine and CLI crates also hold crew code that these commands leave out: run their tests again with `RUSTFLAGS="--cfg crew_messaging"`, [as below](#speeds).

| Part | Test | Run |
|---|---|---|
| Engine | `cargo test -p marlotte-engine-api -p marlotte-engine -p marlotte-engine-client -p marlotte-engined -p marlotte-github` | `cargo run -p marlotte-engined` (Read) |
| CLI | `cargo test -p marlotte-cli` | `cargo run -p marlotte-cli -- <command>` (Verified) |
| App | `cargo test -p marlotte-app -p marlotte -p marlotte-delivery` | `cargo run -p marlotte-app` (Read; see [The app](#the-app)) |

## Navigating the code

| To find | Use | Cost | Mark |
|---|---|---|---|
| Where a name is defined or used | `rg -n 'fn dispatch' crates` | None | Verified |
| A crate's direct dependencies | `cargo tree -p marlotte-app --depth 1 -e normal --offline` | No compile, once crates are downloaded | Verified |
| The workspace graph as JSON | `cargo metadata --no-deps --format-version 1` | No compile | Verified |
| Whether the crate boundaries hold | `scripts/check-engine-deps` | No compile | Verified, CI |
| Whether the desktop app packs every file it loads | `scripts/check-packed-files`, which `scripts/check-engine-deps` also runs | No compile, under a second | Verified, CI |
| Why a line changed | `git log -L`, then `gh pr view <number>` for the change note | None | Verified |
| A crate's API as HTML | `scripts/heavy cargo doc --no-deps -p marlotte-engine-api` | Compiles the crate's dependencies | Read |
| Definitions, references and types | rust-analyzer, in an editor or a harness's language-server tool | Background compiling, below | Unverified on this workspace |
| Call graphs and impact | GitNexus, if you already use it | Builds a local index | Unverified. An optional experiment, not validated for Marlotte |

At about 13,000 lines of Rust, `rg` and the crate tables above answer most questions.

What follows is inferred from rust-analyzer's documented defaults and was not measured here. A language server compiles in the background, outside `scripts/heavy`. When it loads the workspace, it runs the build scripts and proc macros, gpui's among them. After each save it runs `cargo check` again, in the worktree's own `target/`, so a `cargo` command you start can wait on the build-directory lock until the check ends. Don't hold the heavy lock for a language server's lifetime: it would block every other worktree's heavy commands for as long as the server stays open. To keep the cost down, run a server in the worktree you are working in, not in every worktree at once.

GitNexus, or any other indexer, stays local. Don't commit its index, its configuration or any edit it makes to instruction files such as `AGENTS.md`. What it reports is an interpretation of the code, not a source.

## Compatibility

[A-004](amendments/A-004-engine-terminology.md) applies to the Engine contract and API at their original links. For source builds, replace the old marlotte-fleet package prefix with marlotte-engine, including the daemon package. These private workspace packages have no published Rust compatibility layer. The daemon still builds as `marlotte-fleetd`. Use the same home and login item across versions.

| Current CLI | Also accepted | Stable boundary |
|---|---|---|
| `engine status` | `fleet status` | `fleet.status` v1, no startup for a status check |
| `reports send --engine-log` | `--fleet-log` | `fleet_log` in calls and attachments |
| `build offer --session` | `--job` | Armada provenance in `job` and `job_title`. The caller kind `job` stays distinct |

Parse codes and fields for automation. Human-readable sentences may vary. A replay can return an older sentence unchanged.

## Run the Engine and the CLI

Use throwaway data. Set `MARLOTTE_FLEET_HOME` in every terminal you use:

```sh
export MARLOTTE_FLEET_HOME=/tmp/marlotte-try                  # Short: $TMPDIR can pass the socket's 103 bytes
cargo run -p marlotte-engined                                  # Read. Foreground; Ctrl-C stops it (Read)
cargo run -p marlotte-cli -- engine status                     # Read
cargo run -p marlotte-cli -- reports send --note "hello"      # Verified
cargo run -p marlotte-cli -- reports list                     # Verified
cargo run -p marlotte-cli -- call catalogue.list --input '{}' # Verified
cargo run -p marlotte-cli -- events follow                    # CI tests only
```

`--json` prints each reply exactly as the Engine sent it, for agents. A command calls as `person:owner` unless `--caller` or `MARLOTTE_CALLER` names another caller, such as `agent:<id>`. In the crew-messaging build, `marlotte call` acts as a bound role instead when `--binding <file>` or `MARLOTTE_BINDING_FILE` names its token file, for every op, and refuses `--caller` alongside either. [docs/fleet/api.md](fleet/api.md#the-cli) records the original commands, exit statuses and failures.

If no Engine answers, a command that needs a connection starts `marlotte-fleetd` in the background. It looks for the binary beside its own, then on `PATH`. An Engine started this way keeps running after the command ends. To stop it, run `marlotte engine stop`.

Without `MARLOTTE_FLEET_HOME`, a client refuses to start a `marlotte-fleetd` that is not inside an installed `Marlotte.app`, so a client never starts a development build on the daily home. Running `marlotte-fleetd` directly is not guarded, so always set `MARLOTTE_FLEET_HOME` first. `marlotte-fleetd install` refuses a development build, and refuses whenever `MARLOTTE_FLEET_HOME` is set. Don't run it while you develop: from an installed app it writes a real login item to `~/Library/LaunchAgents/com.marlotte.fleet.plist`, and `marlotte-fleetd uninstall` removes it.

### Where data lives

| What | Where |
|---|---|
| Engine home | `MARLOTTE_FLEET_HOME`, else `~/Library/Application Support/Marlotte/Fleet/` |
| In the home | `fleet.sqlite`, the socket `fleet.sock`, the lock `fleet.lock`, report attachments in `reports/`, and `fleet.log` when the Engine runs in the background (started by the CLI or the login item) |
| App data and updates | `~/Library/Application Support/Marlotte/`. Only an installed build uses it |
| CLI link | `~/.local/bin/marlotte`, made by an installed build |

The default home is the daily instance's. Never point development or tests at it.

## The app

```sh
cargo build -p marlotte-app            # Verified
cargo run -p marlotte-app -- --smoke   # Verified. Opens the window hidden, prints the build as JSON and quits
cargo run -p marlotte-app -- --hidden  # Read. Opens the window without showing it or taking focus
cargo run -p marlotte-app              # Read. Opens a window that names the build
```

A script or agent that runs the app, or any gpui render, more than once uses `--hidden` or `--smoke`. A window that shows itself or takes focus pulls the person at the Mac out of their work each time. A new scripted mode opens its window with `show` and `focus` off and calls `cx.activate` only when it shows the window, as `main` and `open_main_window` in `crates/marlotte-app/src/main.rs` do.

A build from source reports itself as `dev`. Outside an installed bundle the app skips the updater, restarts no Engine and links no CLI. The UI stack for the full app shell is still under review (K1 in [SOURCES.md](SOURCES.md#open-conflicts), D-01 in [architecture/decisions.md](architecture/decisions.md)). This page will gain the shell's commands when that decision lands, and lists none until then.

The Design Lab, Motion Lab and Engine Room are approved direction ([Engine Room](design/engine-room-direction.md), [Design Lab](design/integrated-design-lab-direction.md)) and are not built. Commands for them in the design docs don't work yet.

Signing, bundling and publishing a build (`scripts/bundle-app`, the Nightly and promotion workflows, `marlotte build offer`) need the project's private signing identity. They are for maintainers only.

### The development desktop

Marlotte Development is the Electron development application in `desktop/`, presenting the conversation built from `workspace/`. It is a development tool. It does not settle the production UI stack (K1).

Each profile's location is resolved at run time by `desktop/location.cjs`, independently of packaging. Read in the source:

| Kind | Root | Override |
|---|---|---|
| `development` | `~/Library/Application Support/Marlotte Development/`, persistent | None |
| `preview`, `test` | `<base>/preview`, `<base>/test`, disposable | The caller's absolute base |

A disposable root never equals, contains or sits inside the development root, Marlotte's production data in `~/Library/Application Support/Marlotte/`, or an Engine home named by `MARLOTTE_FLEET_HOME`. Those locations are derived from the user's home as well as from the application data folder the caller passes, because the Engine finds its default home from `HOME`. Paths are compared after resolving links and without regard to case or Unicode normalization. A dangling link is refused. The application data folder must be a real path: called directly, `identify` reports the development root inside a linked one as `unsafe`; at startup the host refuses it earlier as `location`.

`identify` in `desktop/profile.cjs` assesses a root before writing anything. It creates a write-once `profile` identity, canonical JSON with the profile's kind and data schema, only in an empty root or one holding nothing but its own abandoned `profile.pending-<hex>` scratch, which it removes. A refusal (`wrong-kind`, `refuse-newer-data`, `migration-required`, `unknown-format`, `unreadable`, `unrecognized`, `unsafe`) leaves an existing root exactly as found. A root with no identity that holds anything else, a Finder `.DS_Store` included, is `unrecognized`: it is never adopted, and nothing in it is deleted. A compatible identity beside a `profile.pending-<hex>` entry that is neither one of its links nor this module's own scratch is `unsafe`, for `assess` and `identify` alike. `unavailable` means the root could not be created; at startup it also covers any file system error, such as a full disk. `interrupted` means concurrent calls repeatedly removed this call's record before it was published: call again. A damage verdict is reported only when two consecutive reads agree, so a concurrent initialization is not mistaken for damage. An interrupted initialization recovers on the next call. Publication uses a hard link, so it never replaces an identity that already exists. The identity must stay a private, single-link file, so a restore has to keep mode 0600. This decides only whether a build may use the data. Binary rollback, schema migration and data restoration stay separate, and F-ENG-04 remains open.

The host uses this at startup through `desktop/startup.cjs`. Read in the source; not yet run on a Mac:

| Build | Profile it opens |
|---|---|
| A plain `dev` build | The persistent development profile, only when `identify` returns `compatible` |
| A `dev` build with a trial, and every `preview` or `test` build | A disposable root in the slot's folder under its `/private/tmp/d21-*` base, or for `scripts/try-marlotte`, which is written in for days, `~/.marlotte-trial/d21-crew-<name>`. Harnesses seed control files there before launch, so a root with no identity is allowed and gets none. When an identity is present, `assess` must return `compatible` for the build's kind and schema: a development identity, a linked or malformed identity, an unsafe pending entry or a mismatch is refused. The location, the parent folder and the private-folder check apply as for development |

Startup order, in `launch` in `desktop/startup.cjs`, which `desktop/main.cjs` carries out:

1. Point Chromium's paths at a private holding folder outside protected data, even when `TMPDIR` points there. Electron's default data folder for this app is the development profile itself, so it is never left in place. If no holding folder can be made, print `{"refused":"unavailable","certainty":"uncertain","stage":"initial"}` on standard error and exit 4 before anything opens.
2. Decide. Refuse a root whose parent folder is a link. For development, resolve the location again immediately before creating the root, then `identify`. A changed location creates nothing. A file system error such as a full disk is a refusal, never a crash. On a refusal here, the notice reuses the holding folder only while it is the same folder; otherwise a new one, or with none, exit 4 with `"stage":"before-lock"`.
3. Only when the decision is to open, move Chromium's paths to the profile and take the single-instance lock. A second instance moves its paths back to its holding folder and exits 0.
4. Check again, read only, before any application records open: the same identity, or for a disposable root the same absence of one. If this check refuses, the person's data is not opened. Chromium's single-instance lock files were created in the root when the lock was taken; releasing the lock in step 5 removes them.
5. After the recheck refuses, release the single-instance lock, then move Chromium's paths back to the holding folder, reused only while it is still the same folder this process created (same device and inode), private and outside protected data, or else a new one. If neither is possible, print the same diagnostic with `"stage":"after-lock"` and exit 4.
6. On any refusal, open nothing. Show a warning with Quit as the only action, and exit with 3 for a confirmed mismatch or 4 when the profile could not be checked. Silent builds print the outcome as JSON on standard error instead. On every exit path, cleanup removes only holding folders this process created and can still verify: the same device and inode, a private real folder outside protected data. It renames the folder aside and checks it again before removing it. Anything swapped in meanwhile is preserved: put back where possible, otherwise left under its `.release-<hex>` name, which cleanup reports. A folder that cannot be verified, such as a replacement directory or a link at the holding path, is preserved. Known limits, which need a racing process of the same user and Node offers no file-descriptor-relative removal to close: a swap between the second check and the removal, or between creating the folder and recording its identity, is not detected; and putting a folder back replaces an empty directory that took its place.

The notice states only what the verdict establishes and offers no remedy. Every variant ends with "Startup stopped before your workspace opened." followed by the folder's path when it is known. A diagnostic on standard error names the verdict, certainty and stage, never a path.

Open limitation: when no holding folder can be made, startup exits 4 with no notice, so a person who opened the app from Finder sees it quit silently. A notice would itself need a safe folder for Chromium. This is recorded in the UX findings.

A plain `dev` build opens the persistent development profile on this Mac, from any worktree. While you iterate, run `test` or `preview` builds, which use disposable roots. Launching a plain `dev` build is a deliberate use of that profile.

`desktop/recover.mjs` keeps its manifest, digest and signature checks, and selects a development build only when the profile is absent, empty or compatible, under the same parent-folder and pending-entry rules as startup. It reads the profile and never creates, repairs, migrates or restores it. Profiles under `/private/tmp` are never imported. Installation, update, rollback and restoration remain separate steps on a Mac.

These checks run on Linux and macOS without Electron or packaging. Set `TMPDIR` to a private directory first.

| Command | Needs | Mark |
|---|---|---|
| `node desktop/tests/location.cjs` | Node | Verified on Linux with Node 24.21.0 |
| `node desktop/tests/startup.cjs` | Node | Verified on Linux with Node 24.21.0 |
| `node desktop/tests/profile.cjs` | Node and `tsc`, which it runs itself | Verified on Linux with Node 24.21.0 and TypeScript 7.0.2 |
| `node desktop/tests/markdown.cjs` | Node and `tsc`, which it runs itself | Verified on Linux, same versions |

`node --test 'desktop/tests/*.cjs'` runs the rest, with `tsc` on `PATH` and macOS for the sandbox tests. Files that need more than the source say so and are reported as skipped, which means not run, never passed: `scripts/check-walks` runs them. A file that needs a built Engine or app has to say "not run: needs ... that [WALK=<name>] scripts/check-<name> builds", and one that names no command makes that script fail. The few it leaves out, and why, are listed at its top.

### The owner's notes and reports

A note (⌥⌘N, then click anything) and an issue (⇧⌘R, or the right-click menu) are each one `reports.create` in the Engine ([api.md](fleet/api.md)). The app keeps no copy. One the Engine hasn't confirmed waits in `report-outbox-v1`, in the Ship's host folder, and is sent again with the same idempotency key. The app shows a number only after the Engine's receipt. A note on a Page that isn't saved yet waits there too, because a sent report never changes. It goes with the Page's own ID as soon as the Page has one.

What the owner has written and not sent is kept as they type in `report-drafts-v1`, in the same folder, by the thing each note is on. It is there when they open that thing or the app again, and it is listed as Not finished. A build from before notes on areas lists one left on an area, but Finish it does nothing there. Its words stay, and a build that knows areas goes on with it. Only a real press in the box or on its button sends it: the preload allows one send for each, of the words the box held at the press. The native host refuses a report that names only other Ships. Resolve and Reopen are `reports.resolve`, shown only when the Engine's catalogue lists it. A resolved note leaves its marker and stays in the list.

`note` holds the owner's words, `part` what was clicked and the source line that draws it, `voyage` the one in view. The picture, the app's log and the Engine's log are attachments. What looks like a secret is taken out of what the app collects. The owner's own words are never changed. `attached` says the rest, in this order:

| `kind` | `id` | `title` |
|---|---|---|
| `note` or `issue` | the idempotency key | |
| `screen` | the screen's name | |
| the thing's kind, such as `step` or `page` | its key, such as `step:<voyage>:<step>` | its name |
| `ship` | the Ship | |
| `window` | its size, `1440x900` | the theme |
| `element`, when a smaller part was clicked | its path in the window | its name |
| `quote`, on a paragraph | its words then | |
| `was`, on a step | its status then | |
| `source`, for each further line | `file:line` | |

First mate reads and answers them with its own binding, once the owner has bound it:

```sh
export MARLOTTE_BINDING_FILE=<token file from `marlotte crew claim`> MARLOTTE_FLEET_HOME=<the Engine's home>
marlotte --json call reports.list
marlotte --json call reports.show --input '{"report":12}'    # `attachments` gives the picture's path
marlotte threads open --ship marlotte --with owner --subject "Notes and reports"
marlotte threads post th_… --body "Report 12: Fixed in build abc123."
```

The `Report 12:` at the start puts the answer on that note within a few seconds, while the app is open. `marlotte reports list` and `reports show` ignore the binding. A report has no state, so it can't be edited or resolved, and it expires with the others ([api.md](fleet/api.md)). Never commit a report's contents: this repository is public.

### Below Deck

Right-click anything and choose Below Deck, or press ⌥⌘I. It only reads: a Voyage's entries and `fleet.status` from the Engine, a Page's saved versions, the end of `fleet.log`, and the record Claude Code keeps in `~/.claude/projects` of a session that the app's own host folder names. A view asks for a Voyage or a role, never a path. Each question to the Engine leaves a receipt, so the Engine tab and a Page ask every ten seconds, and only while they are open.

The panel names who made a thing, what it is joined to and what changed it, each from a record that says so (`workspace/components/about.ts`). Where a gap would mislead it says “Not recorded”. It never works a cause out from times or from words that look alike. A Page is read as its newest 30 versions and its first. `scripts/heavy scripts/check-deck-native` feeds it from a disposable Engine.

Every menu is drawn by `workspace/browser/menu.ts`. What a right click offers on each kind of thing is in `workspace/browser/thing-menus.ts`, and an item the app can't do is left out. Text that can be written in keeps the Mac's own menu (`desktop/edit-menu.cjs`), with spelling first.

### Customize

Home is made of blocks, as a Voyage's overview is (`workspace/blocks`). Point at a block for its handle: drag it, or press it to move, size or hide the block. Add a block, or a right-click, brings a hidden one back where it was. How Home stands is kept for each Ship on this Mac, in a `blocks` file of its own beside the preferences (`desktop/profile.cjs`), so an older build still opens those. The `sections` file from the Customize before it is only read: its order and hidden parts hold until something changes, and its sizes and spacing are left behind. Needs you and From the crew can't be hidden. The Engine keeps how a Voyage's page stands. Where a block taken off it stood is kept here, in an `away` file: without it, that block comes back at the end.

The sidebar is arranged the same way (`workspace/blocks/sidebar.ts`). Point at a heading for its handle: drag it to move the section, or press it to move it, hide it or choose how many rows show. The edge under a section does the last one too. A Page, Voyage or Mission is pinned from the “…” button on its row, from its right-click menu or by dragging its row to Pinned, and Option-Up and Option-Down move it there. Whatever needs him, is open or is being worked on shows however few rows he chose, and in a hidden section what needs him still shows. With every section hidden, one Customize sidebar row is left. Each part of the app draws its own rows under its own heading, and `sidebar.ts` only orders, limits and repeats them. The choices are kept for each Ship on this Mac, in a `sidebar` file of their own. `workspace/tools/sidebar-press.cjs` presses all of it.

⌘Z takes back the last change wherever it was, by one order the sidebar, Home and the Voyage share (`workspace/blocks/latest.ts`). A block that fails says so in its own place and leaves the rest of the page. A `blocks` or `sidebar` file that can't be read is said in one line and set aside whole at the next change. How Voyages were arranged in the Customize before this one is not carried over, and its file is left as it is.

Every menu here is the shared one (`workspace/browser/menu.ts`). A page of blocks or the sidebar gives the right-click menu its own items through `adds`.

## Speeds

[AGENTS.md](../AGENTS.md#development-discipline) defines four speeds. Each runs only its own checks.

| Speed | When | What runs |
|---|---|---|
| Iterate | While you work, in your own worktree | `cargo test -p <crate>` for the crates you touch, and both check scripts. If a crate names `crew_messaging`, run it again as `RUSTFLAGS="--cfg crew_messaging" cargo test --locked -p <crate>`: without the flag its crew tests compile to nothing and report `0 passed`, ok. `marlotte-crew-bridge` also needs `--features node`. Never the full set of press scripts or desktop tests on a branch whose base hasn't landed: run only what the change touches, and the full set once the base is in `main`. By the commands logged in the night of 23 December 2026, 42 of the 66 full sets run on branches had work under them that hadn’t landed |
| Land | A coherent change is ready: merge it into local `main`, with no pull request | The local checks for what it touches. A consequential change also gets an independent review |
| Publish | Often, from local `main` ([owner ruling](DECISIONS.md#owner-rulings-23-dec-2026)): one batched pull request | The `ci` check, which GitHub requires on `main` |
| Release | Nightly after a code change reaches `main` on GitHub. Beta and Stable by the owner's promotion | Signed build, migration checks and full validation |

A change to guidance only (Markdown, `docs/`, the check scripts, `scripts/heavy`) skips the build and test steps in CI and publishes no Nightly.

## Landing in main

Local `main` is the branch in this Mac's repository. Every worktree shares it, so a landed change is available to every agent at once, with no push.

1. Merge local `main` into your branch and resolve conflicts there. Keep both sides' landed work.
2. Run the local checks for what changed, on the merged result, with `scripts/check-reports-native` every time. [When each check runs](#when-each-check-runs) names the others. Record a failure that `main` already has; never hide it.
3. Commit, then run `scripts/check-limits --at HEAD --base main`. Land only when it exits 0.
4. Run `git push . HEAD:main` in your worktree. The `.` means this repository, so nothing leaves the Mac. Git refuses if `main` moved meanwhile; go back to step 1. Never force it.
5. First mate tells the running agents, who merge `main` at their next safe point.

`scripts/check-limits` in step 3 holds files and functions to [limits.json](../limits.json). It takes a few seconds and names each file or function, the limit and what to do. A third rule counts how often product files outside `desktop/agents/<agent>/` name a provider, which starts at what was there on 24 Dec 2026 and may only go down (`scripts/measure-names`). Nothing makes anyone run it, so a landing that skips the step is caught only by CI, when `main` is next published.

- It needs Lizard at the version in `scripts/lizard.txt`: `uv tool install "$(cat scripts/lizard.txt)"`. Without it, or with another version, the check exits 2 and says "could not check". That is never a pass, so don't land on it.
- After making something smaller, run it with `--record FILE...` and commit the lower cap. A renamed file, or a function moved to another file, carries its cap the same way; name both files at once for a move, even if one is gone. Without files, `--record` lowers every cap in the repository, including room that open branches still need.
- When two finished branches each grew the same thing, their sum can pass its cap. First mate, while landing the second, runs `scripts/check-limits --raise "why" FILE...` and commits the result. It raises the caps to exactly today's sizes, refuses anything `main` doesn't have yet, and keeps the reason in `limits.json`. The landing run and CI print each raise as `RAISED`. Nobody else raises a cap. The check can't tell a raise written into `limits.json` by hand, so read each `RAISED` line.
- CI compares with the last published `main`, so it sees several landings as one change. Raises and recorded moves hold there too. A file renamed and then rewritten across several landings may no longer look like a rename to Git, and CI then reports its cap as new.

To offer what landed as an update to the installed Marlotte on this Mac, run `scripts/offer-build --data <dir> --identity <name>`. It is a step of its own and nothing runs it for you. It builds only the tip of local `main`, in a clone of its own, after every check in `scripts/build-checks` has passed there, and does nothing when the app did not change. The checks that passed are signed into the app, which takes no build whose offer says otherwise. It installs nothing. A check added to `ci.yml` goes into `scripts/build-checks` too, and `desktop/tests/offer-build.cjs` fails until it does.

Don't check `main` out in a worktree, because Git would then refuse step 4. To undo a landed change, revert it with a new commit. Landing installs nothing and touches no Engine home. The remote copy on GitHub can be behind, so compare with local `main`.

### When each check runs

Nothing starts these by itself, and CI runs none of them. Whoever lands runs those whose condition holds. Whoever makes a release also runs those that say so.

| Check | Run it |
|---|---|
| `scripts/check-reports-native` | At every landing, beside the presses. It takes the heavy turn only if the Rust or its settings changed since its last build in that worktree |
| `scripts/check-older-engine` | When `crates/` changed, with a worktree of `main`. Before a release also with one at schema 10 |
| `scripts/check-pages-native` | When the Engine, the bridge or `desktop/pages-main.cjs` changed |
| `scripts/check-opener-native` | When the addon, the enrollment or `desktop/crew-startup.cjs` changed, and before a release |
| `scripts/check-dialogue-addon` | When the addon or the bridge changed |
| `scripts/check-crew-offline` | When the offline crew list changed |
| `scripts/check-walks` | Before a release, and when the real app's behaviour changed. It runs every walk of the real app side by side, and the two below too |
| `scripts/check-pages-desktop` | When Pages, the bridge or an upgrade changed, and before a release |
| `scripts/check-blocks-packaged` | Before a release. It is the only one that opens the signed app |

Read the top of a script before its first run. It says what it needs.

## Several worktrees and agents at once

- Give each agent or task its own git worktree and its own `MARLOTTE_FLEET_HOME`. Two Engines on one home are safe: the second finds the lock held and exits.
- Each worktree has its own `target/`, so each builds from scratch the first time.
- Run full builds and test runs through `scripts/heavy`, so worktrees take turns.

### Ownership and closeout

Keep short-lived work in managed assignment storage. Distinguish immutable dependency inputs, private incremental output, deliverables and private evidence. Reuse a warm build within the same assignment while the toolchain, target, profile, features, flags and dependency inputs remain compatible. Recheck invalidation after changes. Compare clean and warm results before relying on reuse. An independent check must establish its own result.

Record who owns each checkout, process group, temporary profile and output. Reserve capacity for cleanup and external recovery. Stop at the authorized limit. Use background checks that leave the desktop undisturbed. The heavy lock coordinates expensive commands across worktrees. It cannot establish ownership or reclaim a crashed worker.

At handoff distinguish implementation, verification, acceptance and closure. If testing an improvement, report its ID, observed result, uncertainty and next owner. For recurring friction, [check the existing mechanism first](voyage-lessons.md#using-a-lesson). Preserve open obligations across handoffs. Count only observed interruptions, waits and repeated work. Leave missing measurements unknown.

At closeout, record the following in the handback.

- Exact revision, outstanding edits, required ignored files, drafts, evidence location and reproduction inputs. Preserve independent review findings and distinguish what ran from what was inferred.
- Exit and descendant evidence, drained output, released locks and residual uncertainty. A completed turn, a local exit and verified resource release are separate observations.
- Which resources are active, retained for recovery, or reproducible. Check references, manifests, nested resources, filesystem boundaries and link sharing before estimating reclaimable space. A clean checkout may still be required by a verifier.
- Verify recovery before requesting retirement. A Git revision alone omits uncommitted state. A second copy on the same disk cannot prove recovery after disk loss. Preserve the original if verification is incomplete. Cleanup needs its own authority.

For Marlotte, keep maintained instructions and contracts in this repository, implementation history in Git and sensitive evidence in private storage. Other Ships choose their own knowledge destinations and repository practices. Ownership, recoverability and verified release apply across Ships.

## Alongside Armada Classic

Some maintainers also run Armada Classic, an earlier product, on the same Mac. [Amendment A-001](amendments/A-001-classic-isolation.md) says that an agent Marlotte starts inherits nothing from Classic. The settings it lists for a clean session, such as the reviewer command in [AGENTS.md](../AGENTS.md#how-to-work), are proposed and unvalidated. They are not a security boundary: both products run as the same macOS user and can read the same files. If you don't run Classic, none of this applies to you.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `The Engine isn't running and can't start: marlotte-fleetd is neither beside marlotte nor on PATH.` Exit 2 | The CLI found no Engine and no binary to start | Build it with `cargo build -p marlotte-engined`, or start one with `cargo run -p marlotte-engined` |
| `Can't find a home folder: set MARLOTTE_FLEET_HOME.` Exit 2 (CLI), or `Neither MARLOTTE_FLEET_HOME nor HOME is set.` Exit 1 (Engine) | `HOME` is unset and so is `MARLOTTE_FLEET_HOME` | Set `MARLOTTE_FLEET_HOME` |
| `Another Engine holds …/fleet.lock, so this one exits.` Exit 0 | An Engine is already running on that home | Use it, or pick another home |
| `Unknown command …` Exit 64 | A mistyped command | `cargo run -p marlotte-cli -- --help` |
| `heavy: another worktree is running a heavy command; waiting up to 3600s` | Another worktree holds the heavy lock. A heavy command run inside another waits on itself | Wait, or set `HEAVY_WAIT` to wait less. Don't nest `scripts/heavy`; a script that may be run inside it uses `scripts/lane build` |
| `heavy: needs /usr/bin/lockf or flock` Exit 69 | Neither lock tool is installed | On Linux, install util-linux |
| `no matching package named … found` from `scripts/check-engine-deps` offline | The Cargo home has no downloaded crates | Provision an offline Cargo home |
| `… its socket … would be N bytes, longer than the 103 macOS allows.` Exit 2 | The home path is too long for a socket | Use a shorter `MARLOTTE_FLEET_HOME`, such as `/tmp/mf-try` |
| `… is not inside an installed Marlotte.app, so it does not run on this Mac's own Engine home …` Exit 2 | `MARLOTTE_FLEET_HOME` is unset, so the client would start a development build on the daily home | Set `MARLOTTE_FLEET_HOME` to a disposable folder |
| `fleet.sqlite has schema N, newer than this Engine knows (M).` | A newer Engine wrote the store | Run that newer build, or use another home |
| The interchange test in `marlotte` fails | `python3` is missing | Install Python 3 |

## How this page was verified

These historical commands use the package names at the cited revisions. For current names see [Crates](#crates).

From a clean clone of `main` at `23ee2f9`, on 12 Dec 2026. The Mac was on a macOS release newer than CI's, on Apple silicon, with Command Line Tools only (no Xcode), Homebrew Rust 1.98.1 and Python 3.14. A separate `CARGO_HOME` kept the Mac's own Cargo setup untouched. Every Engine run used a throwaway `MARLOTTE_FLEET_HOME`.

| Command | Result |
|---|---|
| `scripts/check-guidance` | `guidance: ok (170 tracked files)` |
| `scripts/check-engine-deps` | `engine deps: ok (4 Engine crates, 2 app crates, 2 unchecked)` |
| `scripts/heavy cargo build --tests` | Exit 0 in 121 s, crates downloaded |
| `scripts/heavy cargo test` | Exit 0 in 8 s: 190 passed, 1 ignored |

| `scripts/heavy cargo test -p marlotte-fleet-api` | Exit 0 |
| `scripts/heavy cargo build -p marlotte-app` | Exit 0 in 41 s after the build above |
| `marlotte-app --smoke` | `{"build":"dev","channel":"dev","commit":"unknown"}`, exit 0 |
| `marlotte-fleetd` in the foreground on a throwaway home | Logs `Fleet is listening on …/fleet.sock.` and serves the CLI commands below |
| `cargo run -p marlotte-fleetd` with an Engine already on the home | Lock message, exit 0 |
| `marlotte fleet status`, `reports send`, `reports list`, `call catalogue.list`, with an Engine running | Exit 0. The catalogue lists 8 operations |
| `marlotte fleet status` with no Engine and no `marlotte-fleetd` to start | Not-running message, exit 2 |
| `marlotte fleet status` with `HOME` and `MARLOTTE_FLEET_HOME` empty | Home-folder message, exit 2 |

The commands marked Verified in [Navigating the code](#navigating-the-code) were run later, at `1706a07`, in a worktree with no `target/`. None of them compiled anything.

Not run: `cargo run -p marlotte-app` without `--smoke` (it shows a window), Ctrl-C on a foreground Engine, `marlotte-fleetd install`, `events follow`, a build with Rust 1.90, a build on macOS 14 or on an Intel Mac, and the first launch of a Nightly. When you change a command on this page, update its mark in the same change.

## Development resource checks

**Engineering evidence and proposed regression obligations.** The offline D3-C2 example at `96ab511d3d620030f87308e39f28016685c3f610` exercised the Marlotte desktop baseline `ec1b41f54a38176673ab06744ee2e05e3cd37469`. C-A4.0 made the baseline an [enrolled revision](../scripts/d3-c2/README.md#enroll-one-revision), removed its fixed path fence, added explicit repair attempts and whole-source recovery, and separated [portable controls](../scripts/d3-c2/README.md#portable-controls) from macOS packaging. These references describe local candidate history. No harness execution, installation or publication is enabled here. The [agent contract](contracts/agents.md#harness-capabilities-and-voyage-continuity) describes the proposed application to assignments.

- Give each active assignment an exclusive writable root, target, preview profile and recovery record. Track owner, machine, identity, capacity floor, lease, retention purpose and dependents. Keep working state while a review, repair or handoff needs it. Protect checkpoints outside disposable roots. Reuse compatible private intermediates across edits. Share only verified immutable inputs by default. Independent verification starts with fresh writable resources.
- Resolve packaging archives and tools from maintained manifests, lockfiles and digest checks in configurable local storage. Recheck inputs and signed outputs. Bind the preview to the candidate, profile and slot. Changes to toolchain, flags, target, dependencies, trust or location require compatibility checks. Keep an external last-known-good recovery path. Never treat a disposable preview as adoption.
- Label live disk and memory observations as estimates. Count hard links once, avoid following links and count disappearing descendants during active samples. Stop on loss of root identity, hard errors or capacity violations. Require strict settled measurements of the owned root, evidence and input seed separately after exit and drainage. Count shared inputs only once across assignments. Report allocated and available bytes separately.
- Before retirement, prove exclusive ownership, filesystem identity, inactivity, descendant reclamation and recovery availability. Preserve staged, unstaged and other unique material separately. A committed candidate bundle and its prerequisite base do not recover separate working edits. Compare exact bytes including trailing whitespace. Stop and reconcile partial cleanup before any further removal. Hold unknown outcomes without repeating effects. Record explicit release, measured result and retained assets.

**Regression scenarios.** Compare cold, unchanged, Rust-only and presentation-only builds including fresh product counts. Expect compatible UI edits to reuse verified Rust helpers. Recheck repeat packaging and a tampered input. Force concurrent creation and deletion between enumeration and stat, deny a read and replace a root. Cancel during compilation, test and unpack. Kill an editor after a partial change. Recover without the application, verify both diffs and refuse a stale preview. Exercise an active clean checkout, linked resources and an independent fresh run. For harness updates, replay old and new events, check partial discovery and safe fallback, then require separate evidence for new executable effects.

### Trusted repository qualification

For an enrolled whole repository, verify ordinary multi-file navigation, edits, native formatting, checks, local Git inspection and continuation on the managed branch. Inspect all changes, including new, staged, unstaged and relevant ignored files. Preserve prior user work and retain unexplained changes for review. Check native restrictions on Git metadata, dependency caches, network and approvals on the chosen version. Keep independent verification with a fresh writable target and a pinned candidate. A harness's build result is evidence of its run only.

Exercise the same operation through a shell, a hook, a delegated worker and an integration where applicable. Confirm an authorized local operation works, a consequential effect without authority is held, native refusal is honored and an unknown outcome is reconciled without replay. Use controlled substitutes for consequential effects. Test unaffected personal capabilities alongside Classic exclusions and show the actual reason if they cannot coexist. Keep protected text, selected-root, offline and untrusted cases distinct. No greeting-specific path, command string, profile serialization or preview format defines ordinary development eligibility.

### Above Deck contract checks

Run `node workspace/tools/ux-contracts.cjs` with Node 24 and `tsc` before a UI handback. It first looks for names that nothing defines, which `node workspace/tools/undefined-names.cjs` does alone in about a second. CI runs it on source. Desktop packaging runs it on the emitted components before staging. Failures name the rule, source and expected correction. Add a failing case before fixing a regression. No model, browser, network or Engine is needed for these cases.

Home pairs people with current work. A registration alone proves no activity. Paused work names its task and any recorded prerequisite. A dependency alone does not establish who paused the task or why. Only a current, actionable owner request belongs in Needs you. Keep connection diagnostics Below Deck and history in navigation. Test navigation, motion preferences and focus by pressing the staged UI too. Source checks alone cannot establish that shortcuts work or that the screen is understandable.

### Owner test window on macOS

Use the locally sealed **Marlotte Development** application for owner testing. A source run through stock Electron appears as Electron in the Dock, even with a Marlotte window title. Keep one visible test session. Check for the previous process before opening a replacement. Hiding its window leaves the process running. Preserve drafts before a normal quit and verify exit before relaunching.

For a read-only test, pass `--named-status SHIP` instead of `--crew-status SHIP` to the journal packager, with slot `real`, profile `test` and privately verified STOCK_ZIP and PACK_TOOLS as in `scripts/d3-c2/README.md`. Check the emitted code directory hash with codesign, then launch the executable in place with `--build-marlotte`. This temporary application contains no crew launcher, sender, owner credential or installed update. The local draft Pages in this window do not survive quitting.
