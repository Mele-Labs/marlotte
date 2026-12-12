# Product terminology

The words Marlotte's interface uses, and where other words may appear. It answers §4 to §8 of the owner's [editorial restraint amendment](editorial-restraint-amendment.md) (10 Dec 2026) and carries its authority: step 1 in [authority.md](authority.md#precedence).
Where an existing doc defined a term more precisely, that definition is kept and cited, as §4 asks. The design system owner ([ux-review-workflow.md](ux-review-workflow.md#who-owns-what)) keeps this file.

## Product vocabulary

| Term | Means | Kept from |
|---|---|---|
| Marlotte | The application and collaborative workspace: a project workspace for people working with agents | [DIRECTION.md](../DIRECTION.md) |
| Project | Holds several Voyages, which share its documents and repositories | [app contract](../contracts/app.md) |
| Crew | The agents collaborating with the person | [Crew packs](reference-index.md#crew-packs) |
| Crew member | One agent, in one of the seven crew roles (First mate, Navigator, Bosun, Carpenter, Lookout, Surveyor, Quartermaster) | [Crew packs](reference-index.md#crew-packs) |
| First mate | The crew member who agrees outcomes and the plan with the person and brings decisions to them | [agent contract](../contracts/agents.md) |
| Ship | The persistent place where people and crew work. It has independently scoped working roots: whole repositories, selected directories, standalone resources and non-software material. Not a repository, filesystem root, Engine or execution environment | [product-model.md](product-model.md), [A-003](../architecture/working-environment.md) |
| Voyage | A subproject: a coordinated work initiative that can span weeks of discussion, investigation and delivery, including stretches where the next action is the person's | [DIRECTION.md](../DIRECTION.md) |
| Skiff | A standalone agent session that may link back to a Voyage, its source and evidence, and shares results back on request | [agent contract](../contracts/agents.md#working-an-assignment) |
| Sitting | Where the person reviews evidence and decides | [DIRECTION.md](../DIRECTION.md), [agent contract](../contracts/agents.md) |
| Engine | The infrastructure for agent communication, coordination and execution. Technically, Marlotte's own service, `marlotte-fleetd`, specified in [the Fleet contract](../contracts/fleet.md); its code and contract keep the name Fleet (§7) | Amendment §5 |
| Above Deck | The everyday, human-centred workspace: work with your crew | [principles.md](principles.md#above-deck-and-below-deck) |
| Below Deck | The technical perspective of the same work and state: work with the machine | [principles.md](principles.md#above-deck-and-below-deck) |
| Engine Room | The technical inspection and management place, Below Deck. It is also the Debug place | [principles.md](principles.md#disagreements-to-settle), disagreement 2 |
| Waterline | The transition between Above Deck and Below Deck | [engine-room-direction.md](engine-room-direction.md#4-the-waterline-transition) |
| Design Lab | The design inspection and review place, inside the Engine Room | [integrated-design-lab-direction.md](integrated-design-lab-direction.md) |
| Motion Lab | The motion and interaction review area of the Design Lab | [integrated-design-lab-direction.md](integrated-design-lab-direction.md#d-motion-lab) |
| Artifact | A durable output of work (pages, sketches, drafts, quizzes, plans, screenshots). It keeps a stable id, is filed in the Voyage that made it and can move, is searchable across the project, and is archived, never deleted | [DECISIONS.md](../DECISIONS.md#artifacts-are-never-lost), [app contract](../contracts/app.md#workspace) |
| Resource | Material available for use in a workspace, with one identity and revision however it is shown | Amendment §4; [durable references](reference-index.md#resource-collections-and-durable-references) |
| Reference | A link to supporting material, an artifact or evidence, carrying source identity and revision, and an excerpt where there is one | Amendment §4; [principles.md](principles.md#evidence-and-source-references) |
| Block | A spatial presentation unit in a workspace: an instance of a registered kind with its own identity, placement, size and configuration, which outlives its plugin. In engineering every part is of a kind in a slot ([Blocks of a kind](../DECISIONS.md#blocks-of-a-kind)); in the interface, Block means the workspace unit | Amendment §4; [component interchange](../contracts/component-interchange.md) |
| Preview build | A temporary build available for evaluation, kept apart from release channels | Amendment §19; [ledger v19](design-ledger.md#voyage-slice-rulings-2026-12-10-round-2) |

> Amended by [A-004](../amendments/A-004-ship-terminology.md): Marlotte is a workspace of Ships, not "a project workspace". Read Project as Ship where it names the product place, and a Voyage as a focused body of work within a Ship, not a subproject. Technical uses of project are unchanged.

## Operational vocabulary

Use each word for what it actually is (§4). None is a new entity.

| Term | Means | Kept from |
|---|---|---|
| Step | One step of a Voyage's approved plan revision | [agent contract](../contracts/agents.md) |
| Assignment | Work given to a crew member, usually a plan step. It keeps its checkpoint and evidence when the harness changes or a successor takes it over | [DIRECTION.md](../DIRECTION.md), [agent contract](../contracts/agents.md#working-an-assignment) |
| Task | Work for the person: shown in its Voyage, Home and My tasks with the step it holds up, at Whenever, Soon or Urgent. Crew work is an Assignment, not a Task | [agent contract](../contracts/agents.md#work-for-the-person) |
| Operation | One act, by the person or the crew, from the operation catalogue. It keeps one identity from the press to its receipt, Above Deck and Below Deck alike | [DECISIONS.md](../DECISIONS.md#debugging-from-day-one), [Fleet contract](../contracts/fleet.md#ownership-and-recovery), [engine-room-direction.md](engine-room-direction.md#6-shared-operation-identity) |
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

Earlier owner directions and rulings ([engine-room-direction.md](engine-room-direction.md), [integrated-design-lab-direction.md](integrated-design-lab-direction.md), the [update channel owner review](reviews/inputs/2026-12-10-update-channel-owner-review.md), ledger v19's "Marlotte's Fleet") and [DIRECTION.md](../DIRECTION.md), which kept Fleet as a product term, stay as written. Read their Fleet as the Engine and their Job preview as a Preview build; in the interface the table above wins.

## The four layers

Keep them apart (§7). The interface speaks only the first.

| Layer | Holds | May appear |
|---|---|---|
| Marlotte product | The words on this page | Every system-owned string a person reads: shell, navigation, controls, statuses, toasts, tooltips, menus, confirmations, empty states, Engine Room and Design Lab labels; copy that design docs specify; Design Lab specimen copy |
| Underlying technical | Protocol and code names: `marlotte-fleetd`, `crates/marlotte/src/fleet/`, ops such as `approvals.approve` and `fleet.status`, event types, cursors, idempotency keys, worktrees | Code, contracts and engineering docs. In the interface only at technical depth (the Engine Room, Build details), and only where the identifier itself is the information |
| Armada Classic compatibility | Classic's own records, types and ids, such as an Armada session id a preview was built from | Compatibility code, imported records, raw diagnostics, historical records. Shown in the interface only as provenance under details, naming Armada; never as a Marlotte entity, destination or status |
| Internal engineering workflow | Job, Armada session, dispatch, subagent, owning Job | AGENTS.md, review records, the UX review workflow, the ledger, commits and PRs. Never in the product |

Raw diagnostics and quoted records keep their original words. Don't rewrite them, and don't rename backends for this (§7).

## Ordinary words

Ordinary things get ordinary names (§8): Settings, Search, Documents, Feedback, Build history, Connection, Terminal, Retry, Save, Copy, Inspect, Download update.
Don't invent a nautical synonym for an application capability, and keep the metaphor out of errors, confirmations, operational statuses and technical explanations. The product terms above carry the identity.
