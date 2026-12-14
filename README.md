# Marlotte

<a href="docs/assets/readme/hero.png"><img src="docs/assets/readme/hero.png" alt="Marlotte. A crew for the work that continues. Collaborate. Leave. Return with clarity. Open the full-size illustration."></a>

Marlotte is a macOS workspace for building software with AI agents. Come back to see what changed, who checked it and what needs your attention.

**In development.** The Engine and CLI run today. The workspace demos use simulated activity.

- [What works today](#status)
- [Build from source](#quick-start)
- [Guide for coding agents](AGENTS.md)

## Walkthrough — Fixing a sync bug in Tidewater

You’re working on Tidewater, a fictional field survey app. A researcher deletes a sample while a teammate edits it offline. When they reconnect, the deleted sample comes back.

You open Tidewater’s **Ship** in Marlotte. The app and sync repositories, field notes and crew are all here. You start a **Voyage** to fix the bug.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/design/art-direction/references/crew-midnight.png">
  <img src="docs/design/art-direction/references/crew-fieldnotes.png" width="100%" alt="The Expedition crew. First mate, Navigator, Bosun, Carpenter, Lookout, Surveyor and Quartermaster.">
</picture>

<details>
<summary>Expedition crew from left to right</summary>

- First mate
- Navigator
- Bosun
- Carpenter
- Lookout
- Surveyor
- Quartermaster

</details>

### Catch up with First mate

When you return to the Voyage, **First mate** shows you why the fix still needs review. All 214 of Tidewater’s tests passed on Carpenter’s revision 4, but Surveyor reviewed revision 3.

![Simulated Tidewater briefing in Midnight. First mate links the latest test run and a decision about conflicting edits.](docs/assets/readme/briefing.png)

[Compare Tidewater’s test runs in the Engine Room (15 s)](docs/assets/readme/return.mp4)

<details>
<summary>See the conversation and test results</summary>

![Simulated crew conversation. Carpenter reports 214 passing tests on revision 4. Surveyor says the earlier review covered revision 3.](docs/assets/readme/conversation.png)

![Simulated Engine Room. The original failure and the successful rerun appear in the same session.](docs/assets/readme/engine-room.png)

</details>

### Compare two views of the sync benchmark

The bug raises a related question. Can Tidewater keep edits to different fields without slowing down sync? You isolate field-level merging on the right and keep the full benchmark on the left.

![Midnight prototype. The right chart isolates field-level merge at 5,000 records. The left retains every series.](docs/assets/readme/views.png)

[Explore Tidewater’s sync benchmark (14 s)](docs/assets/readme/views.mp4)

### Decide how Tidewater handles conflicting edits

Now two researchers enter different pH readings for the same sample. Should Tidewater pick a reading or ask someone to resolve the conflict? Discuss it with First mate before you decide.

![Simulated consultation. A draft answer sits beside a discussion with First mate. The release scope is still open.](docs/assets/readme/consultation.png)

[Discuss the conflict with First mate (18 s)](docs/assets/readme/decision.mp4)

### Take the decision into a draft pull request

**Planned workflow.** Suppose you choose to ask the researcher. You let the crew read the field notes and change only the sync service and its tests. An agent adds a prompt for conflicting readings. Lookout coordinates independent review of that revision against the applicable standards.

You can leave mid-review and return to your evidence and unsent draft. Publishing requires separate approval of the exact change and destination.

## Make Marlotte your own

Themes are just the beginning. Our goal is to let you bring in a theme you found online or create your own, mix and match crew portraits and illustrations, and share your setup.

Extensions would let you add your own tools and workflows to a Ship.

**Prototype preview.** Two examples of the same Tidewater workspace. Theme imports and extensions are planned.

<p align="center">
  <a href="docs/assets/readme/workspace-midnight.png"><img width="49%" src="docs/assets/readme/workspace-midnight.png" alt="Midnight. The Tidewater prototype with two chart views, merge code and a sync diagram."></a>
  <a href="docs/assets/readme/workspace-fieldnotes.png"><img width="49%" src="docs/assets/readme/workspace-fieldnotes.png" alt="Fieldnotes. The same prototype workspace with its filters and pinned revision intact."></a>
</p>

## Status

| Area | What you can use today |
|---|---|
| Local Engine | Store reports, settings and an event log in SQLite. Start the Engine from source with `cargo run -p marlotte-engined`. [Engine API](docs/fleet/api.md) |
| Command line | Check Engine status, send and inspect reports, and follow events. The CLI also supports JSON output. |
| Mac app | Open a window that identifies its build. The first Ship workspace is being tested separately in a browser with simulated data. |
| Design system | Inspect the Voyage row and its prototype exchange example. [Design authority](docs/design/authority.md) |

Live agent work, workspace recovery and draft PR delivery are still in development.

No release is Beta or Stable yet. Nightly builds are published as pre-releases on GitHub. They are self-signed with the project's own certificate, not notarised by Apple, so macOS asks you to approve the first launch.

## Quick start

Build on a Mac with the Xcode Command Line Tools, Python 3 and Rust. The crates declare Rust 1.90 as the minimum. We verified the build with Rust 1.98.1. The first build downloads dependencies. [docs/development.md](docs/development.md#prerequisites) lists what has been verified.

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

The Engine owns shared state. The CLI reaches it through the Engine client and wire API.

- [Architecture overview](docs/architecture/README.md)
- [Crates](docs/development.md#crates)
- [Engine terminology](docs/amendments/A-004-engine-terminology.md)

## Documentation

- [Engineering charter for coding agents](AGENTS.md)
- [Development guide](docs/development.md)
- [Source authority](docs/SOURCES.md)
- [Design authority](docs/design/authority.md)
- [Ships and Voyages](docs/architecture/working-environment.md)

## Contributing

Contributions are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, finding work, and which changes to discuss before you start.

## Security

Formal vulnerability reporting is deferred until public release. Until then, don't post vulnerability details in a public issue. See [CONTRIBUTING.md](CONTRIBUTING.md#security).

## Licence

This repository has no licence. Nothing here grants permission to use, copy, modify or redistribute the code. The fonts in `crates/marlotte/design/fixtures/voyage-row/` carry their own SIL Open Font License files.
