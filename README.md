# Marlotte

Marlotte is a workspace for people working with agents. Work happens in a Ship, the place that holds its resources, knowledge, crew and Voyages. A Ship can bind whole repositories, selected folders of others, or no repository at all. A Voyage is a focused objective within a Ship, and it can run for weeks of discussion, investigation and delivery. When present, the First mate agrees the outcome and the plan with you and brings decisions back to you. Each crew member works on its own assignment. You review the evidence and decide in a Sitting.

<!-- Reserved for UX: the canonical application showcase. Add it under docs/ so a README image change builds and publishes nothing. -->

Marlotte is early. Most of what this README describes is specified but not yet built. The [status table](#status) shows which parts exist today.

## How you work with the crew

| Word | Means |
|---|---|
| Crew | The agents working with you. Each crew member has a role, such as Navigator, Bosun or Lookout |
| First mate | An optional crew member who agrees outcomes and the plan with you and brings decisions to you |
| Ship | The place where you and the crew work: its resources, knowledge, crew and Voyages. Work in a Ship needs no Voyage |
| Voyage | A focused objective or ongoing body of work within a Ship. It can include stretches where the next action is yours |
| Workspace | Arranges resources and interactive experiences within a Ship. It does not own them |
| Skiff | A standalone agent session that can link back to a Voyage and share its results |
| Sitting | Where you review evidence and decide |
| Engine | Marlotte's own service, which keeps the shared state that the app and the crew work from |

The full vocabulary is in [docs/design/product-terminology.md](docs/design/product-terminology.md). It doesn't define Ship yet, and older docs say project for it; [docs/architecture/working-environment.md](docs/architecture/working-environment.md) defines it. The product direction is in [docs/DIRECTION.md](docs/DIRECTION.md).

<!-- Reserved for UX: crew portraits and an interaction demonstration of the first journey. -->

## Status

| Area | Built today | Intended |
|---|---|---|
| Engine | A local service, `marlotte-fleetd`. It runs one instance per home folder and listens on a socket that only your macOS user can open. It stores reports, settings and an event log in SQLite. It can install itself as a login item | Crew, assignments, worktrees and recovery: [Engine contract](docs/contracts/fleet.md), [wire API](docs/fleet/api.md) |
| Command line | `marlotte` sends, lists and shows reports, follows events, reports Engine status and calls any operation in the catalogue. `--json` output is for agents | Grows with the operation catalogue: [wire API](docs/fleet/api.md#the-cli) |
| App | A window that names its build. An installed build puts back the previous build if a new one fails to start, and links the `marlotte` command. The logic to fetch updates exists in `marlotte-delivery`, but the app doesn't use it yet | The workspace: [app contract](docs/contracts/app.md). The UI stack for the shell is still under review: K1 in [docs/SOURCES.md](docs/SOURCES.md#open-conflicts) and D-01 in the [decision ledger](docs/architecture/decisions.md) |
| Design system | The Voyage row, with a proof that it can be exchanged with an HTML prototype | [Design authority](docs/design/authority.md) |
| Crew and Voyages | Not built | [Agent contract](docs/contracts/agents.md) |
| Ships, working roots, pages and terminals | Not built | [Working environment](docs/architecture/working-environment.md) |

No release is Beta or Stable yet. Nightly builds are published as pre-releases on GitHub. They are self-signed with the project's own certificate, not notarised by Apple, so macOS asks you to approve the first launch.

## Quick start

To build from source, you need a Mac with Rust 1.90 or newer, the Xcode Command Line Tools and `python3`. [docs/development.md](docs/development.md#prerequisites) lists what has been verified.

```sh
git clone https://github.com/Mele-Labs/marlotte.git
cd marlotte
scripts/heavy cargo build --tests
scripts/heavy cargo test
```

`scripts/heavy` runs one heavy command at a time across the worktrees on your Mac ([why](docs/development.md#build-and-test)).

Try the Engine and the command line on throwaway data, using two terminals:

```sh
# Terminal 1: run the Engine in the foreground. Ctrl-C stops it.
export MARLOTTE_FLEET_HOME="$TMPDIR/marlotte-try"
cargo run -p marlotte-engined

# Terminal 2
export MARLOTTE_FLEET_HOME="$TMPDIR/marlotte-try"
cargo run -p marlotte-cli -- engine status
cargo run -p marlotte-cli -- reports send --note "hello"
cargo run -p marlotte-cli -- reports list
```

If you leave `MARLOTTE_FLEET_HOME` unset, the Engine uses `~/Library/Application Support/Marlotte/Fleet/`, which is where a real installation keeps its data.

## Platforms

| Platform | Status |
|---|---|
| macOS 15 on Apple silicon | Built and tested in CI |
| A newer macOS on Apple silicon, with Command Line Tools only | Built and tested from a clean checkout ([details](docs/development.md#prerequisites)) |
| macOS 14 | Declared as the app's minimum. Not tested |
| Intel Macs | Not tested |
| Windows, Linux | Not supported |

Parts of Marlotte use macOS directly: the Engine's login item is a launchd agent, and the app's update logic works on a macOS app bundle.

## Architecture

```text
 Marlotte app ──┐
                ├── marlotte-engine-client ── socket ── marlotte-engined (the Engine) ── SQLite
 marlotte CLI ──┘      marlotte-engine-api (wire types)
```

The Engine owns shared state. The app and the CLI only present and act on it, and reach it only through `marlotte-engine-api` and `marlotte-engine-client`. No Engine crate links a UI toolkit. CI checks the declared dependencies with `scripts/check-engine-deps`. [docs/development.md](docs/development.md#crates) lists every crate.

See [A-004](docs/amendments/A-004-engine-terminology.md) for the terminology decision and [compatibility](docs/development.md#compatibility) for installed names.

## Documentation

| Start here | For |
|---|---|
| [docs/development.md](docs/development.md) | Building, testing and running each part, and troubleshooting |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to contribute |
| [AGENTS.md](AGENTS.md) | The engineering charter, for people and coding agents |
| [docs/SOURCES.md](docs/SOURCES.md) | Every contract and decision record, and how far each binds |
| [docs/architecture/](docs/architecture/README.md) | The architecture baseline: decisions, findings and readiness |
| [docs/design/authority.md](docs/design/authority.md) | Which design source wins |

## Contributing

Contributions are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, finding work, and which changes to discuss before you start.

## Security

Formal vulnerability reporting is deferred until public release. Until then, don't post vulnerability details in a public issue. See [CONTRIBUTING.md](CONTRIBUTING.md#security).

## Licence

This repository has no licence. Nothing here grants permission to use, copy, modify or redistribute the code. The fonts in `crates/marlotte/design/fixtures/voyage-row/` carry their own SIL Open Font License files.
