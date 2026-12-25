# Contributing

Contributions are welcome, from people and from coding agents.

Marlotte is early. Most of the product is specified and not yet built ([status](README.md#status)), and the architecture baseline does not yet authorize production feature work ([readiness](docs/architecture/readiness.md)). Fixes, tests and documentation corrections are the most useful contributions today. Talk to us before starting a new Engine or app feature.

## Set up

Follow [docs/development.md](docs/development.md). On a Mac with Rust and the Command Line Tools, `scripts/heavy cargo build --tests` and `scripts/heavy cargo test` are the whole setup. Whenever you run the Engine, give it throwaway data with `MARLOTTE_FLEET_HOME`.

## Find something to work on

- Open issues on [GitHub](https://github.com/Mele-Labs/marlotte/issues).
- A command, path or claim in the docs that turns out to be wrong. Fix it, or open an issue.
- A place where the code doesn't do what its contract says. [docs/SOURCES.md](docs/SOURCES.md) lists every contract. A few known gaps are listed there under Open conflicts. Read the row before you change that code.

## Changes that need no approval

Send these straight as a pull request:

- a bug fix that makes code match its contract
- tests
- a refactor inside one crate
- a documentation fix
- wording, names and module structure

## Discuss these first

Open an issue that describes the problem and the change you have in mind before you write it, when the change would:

- change a guarantee or decision in a contract or in the [architecture baseline](docs/architecture/README.md)
- touch a security boundary: authority, a credential, a permission or a network listener
- add a dependency, or change a wire or storage format
- change a product concept or behaviour
- change what a person sees or does

See also the table in [AGENTS.md](AGENTS.md#decide-or-escalate). A contract changes only through an [amendment](docs/amendments/README.md) that the owner accepts. For design and UX, [docs/design/authority.md](docs/design/authority.md) says which source wins.

## Make the change

- Read the sources your change touches first. Use the product's words from [docs/design/product-terminology.md](docs/design/product-terminology.md).
- Add focused tests, including the failure cases. Never weaken an assertion to make a test pass.
- Before you push, run `cargo test -p <crate>` for each crate you touched, again with `RUSTFLAGS="--cfg crew_messaging"` if the crate names that flag, then `scripts/check-guidance` and `scripts/check-engine-deps`. Run a full build or test run through `scripts/heavy`.
- Update the docs your change affects in the same pull request: a command in [docs/development.md](docs/development.md), a row of the README's status table, or an entry in [docs/SOURCES.md](docs/SOURCES.md).

## Submit it

Open one pull request to `main` for one coherent change. The `ci` check must pass, and a maintainer merges.

In the description, cover the parts listed in [AGENTS.md](AGENTS.md#how-to-work): Intent, Contracts touched, Risk, Tests run, Evidence and Residual issues. A routine fix needs a line for each. For each test, give the exact command and its result. Say how you know each claim: you ran it, read it in the source, or inferred it. Don't claim a check you didn't run.

A change to what a person sees or does needs a UX review before it lands. [docs/design/ux-review-workflow.md](docs/design/ux-review-workflow.md) says when, and how to get one.

## Report evidence and concerns

- When code and a contract disagree, or two sources disagree, say so in the issue or pull request and name both. Don't settle it in code.
- A concern about the design or the architecture is welcome as an issue. Link the source and your evidence.
- This repository is public. Keep secrets, credentials, personal details, private paths and raw provider output out of issues, pull requests, logs and fixtures.

## Coding agents

[AGENTS.md](AGENTS.md) is the charter for agents and people alike, and `CLAUDE.md` is a link to it. Some of it describes the maintainers' own setup, such as running Marlotte beside Armada Classic. If that isn't your setup, skip those parts.

## Security

There is no private channel for vulnerability reports yet. Formal reporting is deferred until public release. Until then, don't put vulnerability details in a public issue, pull request or comment.

## Licence

This repository has no licence yet ([README](README.md#licence)). Choosing one is the owner's decision. Until then, nothing here grants permission to use, copy, modify or redistribute the code.
