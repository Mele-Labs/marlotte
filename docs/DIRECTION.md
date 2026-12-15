# Marlotte product direction

Marlotte is a workspace for people working with agents. A Ship is the persistent place for people, Crew, shared resources, Workspaces and Voyages. It can bind whole repositories, selected directories, files, other resources or none. A Workspace arranges views and working context without owning the resources it presents. A Voyage is a focused objective or ongoing body of work within a Ship. It may last weeks and include long periods of human work. A Skiff is a standalone agent session that can link to a Voyage.

The Engine owns shared state and coordinates execution. The Engine Room is the technical inspection and management area Below Deck. Use Ship for the product-level place. Technical uses of project remain valid. UX reconciliation of the [glossary](design/product-terminology.md) remains open under [V2](SOURCES.md#open-conflicts). This page describes accepted direction. See [implementation status](../README.md#status) for available capabilities.

## First complete journey

Set up a Ship and choose its working roots. From Home, work directly in the Ship, explore, or start a Voyage. Neither a conversation nor a Voyage is required. In the first coordinated journey, agree outcomes with a First mate and approve a specific plan revision. This role is optional. Follow one crew assignment, review its evidence in a Sitting and land eligible work. A second journey revises the plan while unaffected crew continue. A third reopens the Ship after a quiet week and finds the current state, saved decisions and original evidence.

## Architecture and acceptance

Build the service interface so a CLI, agent or replaceable UI can exercise the same journey. Keep one component interchange for HTML references and native rendering. Verify a bounded theme switch, a Ship plugin contributing a tool and block, and a Design Lab composition against the approved design. Use Marlotte’s own redesign as the representative Voyage. The proofs and production implementation remain distinct milestones.

The [Engine contract](contracts/fleet.md) covers execution, observation and delivery. The [app contract](contracts/app.md) covers workspace behavior. The [agent contract](contracts/agents.md) covers planning, human tasks and evidence. The [component interchange](contracts/component-interchange.md) and [runtime themes](contracts/runtime-themes.md) govern host and renderer behavior. Midnight is the flagship visual direction.

## Decision record

These pinned records preserve the pre-rename wording. They distinguish owner decisions, design recommendations and exploratory proofs. A proof in the archive does not establish a shipped capability in Marlotte.

- [Product plan](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md)
- [Working model](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/WORKING-MODEL.md)
- [Foundations](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/FOUNDATIONS.md)
- [Discovery rulings](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/VOYAGE-DISCOVERY-HANDOFF.md)
- [Design reply](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/design/engineering-handoff-v3/design-reply-2026-12-09.md)
- [Engineering handoff](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/design/engineering-handoff-v3/START-HERE.md)
- [Terminology and open naming decisions](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/TERMINOLOGY.md)


Decision history · [A-003](amendments/A-003-working-environment.md) · [A-004](amendments/A-004-engine-terminology.md) · [A-007](amendments/A-007-documentation-governance.md)
