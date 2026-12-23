# Product terminology

The words Marlotte's interface uses, and where other words may appear. It answers §4 to §8 of the owner's [editorial restraint amendment](editorial-restraint-amendment.md) (10 Dec 2026) and carries its authority: step 1 in [authority.md](authority.md#precedence).
Where an existing doc defined a term more precisely, that definition is kept and cited, as §4 asks. The design system owner ([ux-review-workflow.md](ux-review-workflow.md#who-owns-what)) keeps this file.

The [Ship vocabulary review](authority.md#ship-vocabulary-review) settled [V2](../SOURCES.md#settled). Use Ship for the persistent environment in the [working model](../architecture/working-environment.md#canonical-model). Keep technical names such as Xcode project.

## Product vocabulary

| Term | Means | Kept from |
|---|---|---|
| Marlotte | The application where people work with agents | [DIRECTION.md](../DIRECTION.md) |
| Ship | The persistent collaborative working environment for people, Crew, resources, Workspaces and optional Voyages. A Ship can have zero or more independently scoped working roots. Association grants no access | [app contract](../contracts/app.md) |
| Workspace | An arrangement of views, resources and working context. It owns no underlying content. Work directly in a Ship without creating a Voyage or starting a conversation | [Working environment](../architecture/working-environment.md#canonical-model) |
| Crew | The agents collaborating with the person | [Crew packs](reference-index.md#crew-packs) |
| Crew member | One agent, in one of the seven crew roles (First mate, Navigator, Bosun, Carpenter, Lookout, Surveyor, Quartermaster) | [Crew packs](reference-index.md#crew-packs) |
| First mate | An optional crew role that helps the person and Crew agree on outcomes and plans, and brings decisions to the person | [agent contract](../contracts/agents.md) |
| Mission | A body of work within a Ship that holds Voyages. Ships contain Missions, which contain Voyages, and each Ship can arrange them to suit its work. Containment grants no access (from the [working model](../architecture/working-environment.md#canonical-model), not the ruling itself). The Engine knows a Mission only as a [crew registry](../crew-registry.md) scope so far | Owner ruling, 16 Dec 2026, recorded in [DECISIONS.md](../DECISIONS.md#owner-rulings-16-dec-2026) ([A-008](../amendments/A-008-first-mate-communication.md)) |
| Voyage | An optional objective or ongoing body of work within a Mission, or directly in the Ship where a Ship has no Missions. It can include long periods of human work | [DIRECTION.md](../DIRECTION.md) |
| Skiff | A standalone agent session that may link back to a Voyage, its source and evidence, and shares results back on request | [agent contract](../contracts/agents.md#working-an-assignment) |
| Sitting | Where the person reviews evidence and decides | [DIRECTION.md](../DIRECTION.md), [agent contract](../contracts/agents.md) |
| Decision | Something the owner has settled for a Ship, kept where people and crew can find it. The screen is called Decisions. It holds rules and choices | [Goal to result](goal-to-result/README.md#decisions), proposed |
| Rule | A decision that limits all work in the Ship. It says whether it holds and who checks it. "Not checked in a finished step" means work was finished without this rule being checked. "Not used yet" means no finished work has used it | [Goal to result](goal-to-result/README.md#decisions), proposed |
| Choice | A decision that is a one-off answer, such as a finished quiz answer, shown with its question. Later Voyages follow it. It has no check | [Goal to result](goal-to-result/README.md#decisions), proposed |
| Engine | The service that owns shared state, coordinates work and provides execution infrastructure. See the [Engine contract](../contracts/fleet.md) | Amendment §5 |
| Above Deck | The everyday, human-centred workspace: work with your crew | [principles.md](principles.md#above-deck-and-below-deck) |
| Below Deck | The technical perspective of the same work and state: work with the machine | [principles.md](principles.md#above-deck-and-below-deck) |
| Engine Room | The surface for technical inspection and management Below Deck. It is also the Debug place | [principles.md](principles.md#disagreements-to-settle), disagreement 2 |
| Waterline | The transition between Above Deck and Below Deck | [engine-room-direction.md](engine-room-direction.md#4-the-waterline-transition) |
| Design Lab | The design inspection and review place, inside the Engine Room | [integrated-design-lab-direction.md](integrated-design-lab-direction.md) |
| Motion Lab | The motion and interaction review area of the Design Lab | [integrated-design-lab-direction.md](integrated-design-lab-direction.md#d-motion-lab) |
| Artifact | A durable output with a stable identity and revision history. A Ship can hold it directly or associate it with Voyages. Artifacts are archived, never deleted. Search respects access and archiving a Voyage keeps shared resources available | [DECISIONS.md](../DECISIONS.md#artifacts-are-never-lost), [app contract](../contracts/app.md#workspace) |
| Resource | Material available for use in a workspace, with one identity and revision however it is shown | Amendment §4; [durable references](reference-index.md#resource-collections-and-durable-references) |
| Reference | A link to supporting material, an artifact or evidence, carrying source identity and revision, and an excerpt where there is one | Amendment §4; [principles.md](principles.md#evidence-and-source-references) |
| Block | A spatial presentation unit in a workspace: an instance of a registered kind with its own identity, placement, size and configuration, which outlives its plugin. In engineering every part is of a kind in a slot ([Blocks of a kind](../DECISIONS.md#blocks-of-a-kind)); in the interface, Block means the workspace unit | Amendment §4; [component interchange](../contracts/component-interchange.md) |
| Preview build | A temporary build available for evaluation, kept apart from release channels | Amendment §19; [ledger v19](design-ledger.md#voyage-slice-rulings-2026-12-10-round-2) |

## Operational vocabulary

Use each word for what it actually is (§4). None is a new entity.

| Term | Means | Kept from |
|---|---|---|
| Step | One step of a Voyage's approved plan revision | [agent contract](../contracts/agents.md) |
| Assignment | Work given to a crew member, usually a plan step. It keeps its checkpoint and evidence when the harness changes or a successor takes it over | [DIRECTION.md](../DIRECTION.md), [agent contract](../contracts/agents.md#working-an-assignment) |
| Task | Work for the person: shown in its Voyage, Home and My tasks with the step it holds up, at Whenever, Soon or Urgent. Crew work is an Assignment, not a Task | [agent contract](../contracts/agents.md#work-for-the-person) |
| Operation | One act, by the person or the crew, from the operation catalogue. It keeps one identity from the press to its receipt, Above Deck and Below Deck alike | [DECISIONS.md](../DECISIONS.md#debugging-from-day-one), [Engine contract](../contracts/fleet.md#ownership-and-recovery), [engine-room-direction.md](engine-room-direction.md#6-shared-operation-identity) |
| Session | An agent's execution or conversation session, qualified where it matters (agent session, execution session). Each is one row in the Engine Room | [DECISIONS.md](../DECISIONS.md#debugging-from-day-one) |

## Engine terms

Engine is the infrastructure; the Engine Room is the place that inspects it (§5). Technical copy may say: Engine connection, Engine protocol, Engine events, Engine diagnostics, Engine health, Engine acknowledgment, Engine runtime.
Name the Engine only where naming the service matters; ordinary status copy drops it ("Awaiting acknowledgment", "Connection lost", "Reconnecting"). §5 has the examples.

## Armada Classic words

Job and Fleet are Armada Classic concepts, never Marlotte product concepts (§6). Translate by meaning, not by search and replace: a Job may be an Assignment, a Preview build, a session or nothing the person needs to see.

| Armada Classic | Marlotte |
|---|---|
| Fleet | Engine |
| Fleet diagnostics | Engine diagnostics |
| Fleet connection | Engine connection |
| Fleet tool activity | Tool activity |
| Job preview | Preview build |
| Job feedback | Preview feedback |
| Job history | Build history, execution history or another concept that fits |
| Job completed | Assignment completed, where that is what it was |
| Job failed | The operation or task that failed |
| Dispatch Job | Assign work, where that is what it is |
| Spawn agent | Assign work, or start a session |
| Worker | Crew member, when it means an agent |
| Relay, Marlotte Engine | Engine |

Earlier owner directions and rulings ([engine-room-direction.md](engine-room-direction.md), [integrated-design-lab-direction.md](integrated-design-lab-direction.md), the [update channel owner review](https://github.com/Mele-Labs/marlotte/blob/4ef2f46a76f02f42acb74e1f2668b4a5d2ae60f1/docs/design/reviews/inputs/2026-12-10-update-channel-owner-review.md), ledger v19's "Marlotte's Fleet") retain their wording. Read Fleet as Engine when it refers to Marlotte’s service. Keep literal identifiers, quotations and Classic provenance intact. See [current direction](../DIRECTION.md).

## The four layers

Keep them apart (§7). The interface speaks only the first.

| Layer | Holds | May appear |
|---|---|---|
| Marlotte product | The words on this page | Every system-owned string a person reads: shell, navigation, controls, statuses, toasts, tooltips, menus, confirmations, empty states, Engine Room and Design Lab labels; copy that design docs specify; Design Lab specimen copy |
| Underlying technical | Protocol and code names: `marlotte-fleetd`, `marlotte-engine-api`, operations such as `fleet.status`, event types, cursors, idempotency keys, worktrees | Code, contracts and engineering docs. In the interface only at technical depth (the Engine Room, Build details), and only where the identifier itself is the information |
| Armada Classic compatibility | Classic's own records, types and ids, such as an Armada session id a preview was built from | Compatibility code, imported records, raw diagnostics, historical records. Shown in the interface only as provenance under details, naming Armada; never as a Marlotte entity, destination or status |
| Internal engineering workflow | Job, Armada session, dispatch, subagent, owning Job | AGENTS.md, review records, the UX review workflow, the ledger, commits and PRs. Never in the product |

Raw diagnostics and quoted records keep their original words. Don't rewrite them, and don't rename backends for this (§7).

## Ordinary words

Ordinary things get ordinary names (§8): Settings, Search, Documents, Feedback, Build history, Connection, Terminal, Retry, Save, Copy, Inspect, Download update.
Don't invent a nautical synonym for an application capability, and keep the metaphor out of errors, confirmations, operational statuses and technical explanations. The product terms above carry the identity.

> Amended by [A-004](../amendments/A-004-engine-terminology.md). Read the Marlotte service as Engine in code and contracts. Compatibility identifiers stay literal.
