# Development

How to build, test and run each part of Marlotte as it exists today. For what is intended but not built, see the status table in the [README](../README.md#status). For how to work in this repository and when to escalate, see [AGENTS.md](../AGENTS.md).

Each command below has a mark. **Verified** means it was run from a clean checkout ([how](#how-this-page-was-verified)). **CI** means a workflow runs it today. **Read** means it was taken from the source and not run. **Unverified** means nobody has checked it.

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
| `python3` | Needed by one test in `crates/marlotte`. Also runs `scripts/check-guidance` and `scripts/check-engine-deps` | Verified with 3.14 |
| Network | The first build downloads crates from crates.io | Verified |

Optional: `gh` and `jq` are used only by the release workflows and the maintainers' `marlotte build offer`. Nothing else needs installing, and there is no configuration step after cloning.

## Build and test

```sh
cargo build --tests          # Verified, CI. About 2 minutes from cold on the verification Mac
cargo test                   # Verified, CI. 190 passed, 1 ignored
cargo test -p <crate>        # Verified with marlotte-fleet-api
```

While you work, test only the crate you touch. A full build or test run is heavy, so run it through `scripts/heavy`, as [AGENTS.md](../AGENTS.md#development-discipline) asks:

```sh
scripts/heavy cargo test     # Verified
```

`scripts/heavy` runs one heavy command at a time across every worktree of this repository on the Mac. It sets `CARGO_BUILD_JOBS=2` and `RUST_TEST_THREADS=2` unless they are already set, and waits for a lock in the shared git directory for up to `HEAVY_WAIT` seconds (default 3600). It is advisory: a command started without it isn't stopped. In CI it runs the command at once. It needs `/usr/bin/lockf`, so it works on macOS only.

The ignored test reaches GitHub. Some `marlotte-delivery` tests read this Mac's own state and skip when it is absent, so a local result can differ from CI's.

## Checks

Both run in CI on every push and pull request, before the build. Run them before you push.

```sh
scripts/check-guidance       # Verified, CI. Charter, source map and the paths cited in these docs
scripts/check-engine-deps    # Verified, CI. No Engine crate depends on a UI toolkit
```

`scripts/check-guidance` checks that every path these entry docs cite exists, and that each `-p <crate>` they name is a crate in the workspace. `scripts/check-engine-deps` reads declared dependencies with `cargo metadata`. Its header lists what it cannot see.

## Crates

The workspace is every folder in `crates/`.

| Crate | Part | Holds |
|---|---|---|
| `marlotte-fleet-api` | Engine | Wire types: calls, replies, receipts, callers, events and the operation catalogue. No I/O |
| `marlotte-fleet` | Engine | The store, dispatch, the event log and retention, as a library |
| `marlotte-fleet-client` | Engine | Calls and the event stream over the socket, and starting the Engine when none answers |
| `marlotte-fleetd` | Engine | The service: the socket listener, the event stream, the hourly sweep and the login item |
| `marlotte-cli` | Tools | The `marlotte` command |
| `marlotte-delivery` | Tools | The update logic, which the app does not yet call to fetch updates: the release feed, download and verification, snapshot, swap and roll back. No UI |
| `marlotte-app` | App | The app's executable: a window that names its build. From an installed bundle it also puts back a build that failed to start, restarts the Engine after an update and links the CLI |
| `marlotte` | App | The Voyage row and its interchange proof, drawn with gpui |

The app and the CLI reach the Engine only through `marlotte-fleet-api` and `marlotte-fleet-client`. [docs/fleet/api.md](fleet/api.md#crates) has the boundary rules for the Engine crates and the CLI.

Each part builds and tests on its own:

| Part | Test | Run |
|---|---|---|
| Engine | `cargo test -p marlotte-fleet-api -p marlotte-fleet -p marlotte-fleet-client -p marlotte-fleetd` | `cargo run -p marlotte-fleetd` (Verified) |
| CLI | `cargo test -p marlotte-cli` | `cargo run -p marlotte-cli -- <command>` (Verified) |
| App | `cargo test -p marlotte-app -p marlotte -p marlotte-delivery` | `cargo run -p marlotte-app` (Read; see [The app](#the-app)) |

## Run the Engine and the CLI

Use throwaway data. Set `MARLOTTE_FLEET_HOME` in every terminal you use:

```sh
export MARLOTTE_FLEET_HOME="$TMPDIR/marlotte-try"
cargo run -p marlotte-fleetd                                  # Verified. Foreground; Ctrl-C stops it (Read)
cargo run -p marlotte-cli -- fleet status                     # Verified
cargo run -p marlotte-cli -- reports send --note "hello"      # Verified
cargo run -p marlotte-cli -- reports list                     # Verified
cargo run -p marlotte-cli -- call catalogue.list --input '{}' # Verified
cargo run -p marlotte-cli -- events follow                    # CI tests only
```

`--json` prints each reply exactly as the Engine sent it, for agents. A command calls as `person:owner` unless `--caller` or `MARLOTTE_CALLER` names another caller, such as `agent:<id>`. [docs/fleet/api.md](fleet/api.md#the-cli) documents every command, its exit status and its failures.

If no Engine answers, any `marlotte` command starts `marlotte-fleetd` in the background. It looks for the binary beside its own, then on `PATH`. An Engine started this way keeps running after the command ends. To stop it, send `SIGTERM` to the `pid` that `marlotte fleet status --json` reports.

Don't run `marlotte-fleetd install` while you develop. It writes a real login item to `~/Library/LaunchAgents/com.marlotte.fleet.plist`, and `marlotte-fleetd uninstall` removes it.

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

A build from source reports itself as `dev`. Outside an installed bundle the app skips the updater, restarts no Engine and links no CLI. The UI stack for the full app shell is still under review (K1 in [SOURCES.md](SOURCES.md#open-conflicts), D-01 in [architecture/decisions.md](architecture/decisions.md)). This page will gain the shell's commands when that decision lands, and lists none until then.

The Design Lab, Motion Lab and Engine Room are approved direction ([Engine Room](design/engine-room-direction.md), [Design Lab](design/integrated-design-lab-direction.md)) and are not built. Commands for them in the design docs don't work yet.

Signing, bundling and publishing a build (`scripts/bundle-app`, the Nightly and promotion workflows, `marlotte build offer`) need the project's private signing identity. They are for maintainers only.

## Speeds

[AGENTS.md](../AGENTS.md#development-discipline) defines three speeds. Each runs only its own checks.

| Speed | When | What runs |
|---|---|---|
| Iterate | While you work, in your own worktree | `cargo test -p <crate>` for the crates you touch, and both check scripts |
| Integrate | A coherent change is ready: one pull request to `main` | The `ci` check, which `main` requires. A consequential change also gets an independent review |
| Release | Nightly after a code change reaches `main`. Beta and Stable by the owner's promotion | Signed build, migration checks and full validation |

A change to guidance only (Markdown, `docs/`, the check scripts, `scripts/heavy`) skips the build and test steps in CI and publishes no Nightly.

## Several worktrees and agents at once

- Give each agent or task its own git worktree and its own `MARLOTTE_FLEET_HOME`. Two Engines on one home are safe: the second finds the lock held and exits.
- Each worktree has its own `target/`, so each builds from scratch the first time.
- Run full builds and test runs through `scripts/heavy`, so worktrees take turns.

## Alongside Armada Classic

Some maintainers also run Armada Classic, an earlier product, on the same Mac. [Amendment A-001](amendments/A-001-classic-isolation.md) says that an agent Marlotte starts inherits nothing from Classic. The settings it lists for a clean session, such as the reviewer command in [AGENTS.md](../AGENTS.md#how-to-work), are proposed and unvalidated. They are not a security boundary: both products run as the same macOS user and can read the same files. If you don't run Classic, none of this applies to you.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `The Engine isn't running and can't start: marlotte-fleetd is neither beside marlotte nor on PATH.` Exit 2 | The CLI found no Engine and no binary to start | Build it with `cargo build -p marlotte-fleetd`, or start one with `cargo run -p marlotte-fleetd` |
| `Can't find a home folder: set MARLOTTE_FLEET_HOME.` Exit 2 (CLI), or `Neither MARLOTTE_FLEET_HOME nor HOME is set.` Exit 1 (Engine) | `HOME` is unset and so is `MARLOTTE_FLEET_HOME` | Set `MARLOTTE_FLEET_HOME` |
| `Another Fleet holds …/fleet.lock, so this one exits.` Exit 0 | An Engine is already running on that home | Use it, or pick another home |
| `Unknown command …` Exit 64 | A mistyped command | `cargo run -p marlotte-cli -- --help` |
| `heavy: another worktree is running a heavy command; waiting up to 3600s` | Another worktree holds the heavy lock | Wait, or set `HEAVY_WAIT` to wait less |
| The Engine fails to start on a long home path | macOS limits a socket path to about 100 bytes | Use a shorter `MARLOTTE_FLEET_HOME` |
| The interchange test in `marlotte` fails | `python3` is missing | Install Python 3 |

## How this page was verified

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

Not run: `cargo run -p marlotte-app` without `--smoke` (it shows a window), Ctrl-C on a foreground Engine, `marlotte-fleetd install`, `events follow`, a build with Rust 1.90, a build on macOS 14 or on an Intel Mac, and the first launch of a Nightly. When you change a command on this page, update its mark in the same change.
