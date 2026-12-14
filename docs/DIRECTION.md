# Marlotte product direction

> Terminology (owner's amendment, 10 Dec 2026): everything a person reads calls the execution service the **Engine**. Fleet stays its engineering and contract name, and Job is never a Marlotte product concept. See [product-terminology.md](design/product-terminology.md) and [editorial-restraint-amendment.md](design/editorial-restraint-amendment.md).

Marlotte is a project workspace for people working with agents. Fleet is its execution service. A Voyage is a subproject. It can span weeks of design discussion, investigation and delivery, including periods when the next action belongs to a person. A Skiff is an independent agent session that can optionally link back to a Voyage.

> Amended by [A-003](amendments/A-003-working-environment.md): the place this file calls a project is a Ship. A Voyage is a focused objective or body of work within a Ship, and Ship work needs no Voyage. A Ship binds its own working roots: whole repositories, selected directories, files, other resources or none. See [working-environment.md](architecture/working-environment.md).

## First complete journey

Set up a project and its repositories, land on Home, and choose whether to explore or start a Voyage. Work with the First mate to agree outcomes and approve a specific plan revision. Follow one crew assignment, review its evidence in a Sitting and land eligible work. A second journey revises the plan while unaffected crew continue. A third reopens the project after a quiet week and finds the current state, saved decisions and original evidence.

## Architecture and acceptance

Build the service interface so a CLI, agent or replaceable UI can exercise the same journey. Keep one component interchange for HTML references and native rendering. Verify a bounded theme switch, a project plugin contributing a tool and block, and a Design Lab composition against the approved design. Use Marlotte’s own redesign as the representative Voyage. The proofs and production implementation remain distinct milestones.

The [Fleet contract](contracts/fleet.md) covers execution, observation and delivery. The [app contract](contracts/app.md) covers workspace behavior. The [agent contract](contracts/agents.md) covers planning, human tasks and evidence. The [component interchange](contracts/component-interchange.md) and [runtime themes](contracts/runtime-themes.md) govern host and renderer behavior. Midnight is the flagship visual direction. Naming the product Marlotte leaves Fleet, Voyage, Skiff, Sitting and First mate intact.

## Decision record

These pinned records preserve the pre-rename wording. They distinguish owner decisions, design recommendations and exploratory proofs. A proof in the archive does not establish a shipped capability in Marlotte.

- [Product plan](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md)
- [Working model](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/WORKING-MODEL.md)
- [Foundations](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/FOUNDATIONS.md)
- [Discovery rulings](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/VOYAGE-DISCOVERY-HANDOFF.md)
- [Design reply](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/design/engineering-handoff-v3/design-reply-2026-12-09.md)
- [Engineering handoff](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/design/engineering-handoff-v3/START-HERE.md)
- [Terminology and open naming decisions](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/TERMINOLOGY.md)

> Amended by [A-004](amendments/A-004-engine-terminology.md). Read the Marlotte service as Engine in code and contracts. Compatibility identifiers stay literal.
