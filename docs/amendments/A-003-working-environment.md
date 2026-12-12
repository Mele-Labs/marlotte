# A-003: Ships, scoped working roots and resource continuity

| Field | Value |
|---|---|
| Status | Accepted |
| Authorized | Owner, approval of the *Working Environment and Resource Continuity Architecture Addendum v1.0*, including Ship terminology and multiple independently scoped working roots, 12 Dec 2026 |
| Closes | - |
| Changes | docs/architecture/working-environment.md, docs/architecture/README.md, docs/architecture/joint-delivery.md, docs/architecture/evolution.md, docs/architecture/decisions.md, docs/architecture/candidate-scope.md, docs/DIRECTION.md, docs/DECISIONS.md, docs/contracts/app.md, docs/contracts/agents.md, docs/contracts/fleet.md |

## Change

[docs/architecture/working-environment.md](../architecture/working-environment.md) becomes part of the architecture specification. It is the addendum, version 1.0 of 12 Dec 2026, imported verbatim. It is the only place that states the canonical model, the roadmap WE-01 to WE-08, the foundational obligations WE-F01 to WE-F09, the acceptance scenarios WE-T01 to WE-T13, the E0 constraints and the open implementation decisions. Every other file points to it and does not repeat them.

The text below stays as written in each source. Each one carries a pointer here and is read as follows.

| Source, as written | Read now as | From |
|---|---|---|
| [DIRECTION.md](../DIRECTION.md): Marlotte is "a project workspace", and a Voyage is "a subproject" | The product-level place is a Ship. A Voyage is a focused objective or ongoing body of work within a Ship. Ship work needs neither a Voyage nor a conversation | Canonical model, WE-F01 |
| DIRECTION.md: "Set up a project and its repositories" | Set up a Ship and bind its working roots: whole repositories, selected directories, standalone files, other resources, or none | WE-F09, WE-T13 |
| [app contract](../contracts/app.md): "A project can hold several Voyages that share documents and repositories" | A Ship holds Voyages, and its resources are shared by reference, without duplication | WE-F02, WE-T02 |
| app contract: add a repository, "Edit folder scope" | Each is a working root bound to the Ship. Binding is association, not a grant. A selected folder gives no access to its parent, its siblings, Git metadata or history, or execution | WE-F09, WE-T12 |
| app contract and [DECISIONS.md](../DECISIONS.md), "Artifacts are never lost": filed in the originating Voyage, searchable across the project | Filing in a Voyage is an association, not ownership. Resources and pages can be made at Ship level with no Voyage. Archiving a Voyage keeps the Ship's shared resources. Search is a permission-aware projection | WE-F02, WE-F05, WE-F06, WE-T01, WE-T03 |
| [agent contract](../contracts/agents.md): project defaults, project Home, the project's authority. "Project tools" is technical and unchanged | The Ship's. A command an agent recommends grants nothing | WE-F04 |
| [Fleet contract](../contracts/fleet.md): "project state" | Ship state. The Engine provides coordination and execution infrastructure and is not a Ship. Human terminals share its appropriate supervision and admission primitives without being provider attempts | Canonical model, WE-F04 |
| Fleet contract: one worktree for each Voyage, Skiff or crew member | Unchanged for a whole-repository root. How it applies to a Ship bound to selected directories is open: K10 in [the source map](../SOURCES.md#open-conflicts) | WE-F09, open decisions |
| [Joint delivery](../architecture/joint-delivery.md): the four slices and the vocabulary | WE-01 to WE-08 place their capabilities across S1 to S4 as progressive direction. They add nothing to the S2 gate. Ship joins the vocabulary | Roadmap |
| [Evolution](../architecture/evolution.md): the nine obligations | WE-F01 to WE-F09 and WE-T01 to WE-T13 extend them and replace none | Acceptance trace |
| [Decision ledger](../architecture/decisions.md) | No status changes. G06, G08, G15 and G16 stay open | Authority and scope |
| [Candidate E0 scope](../architecture/candidate-scope.md) | Nothing joins the envelope. Review each increment against the E0 constraints | E0 constraints |

### Ship and project

| Word | Means | Examples |
|---|---|---|
| Ship | The product-level place where people and agents work. Product text before 12 Dec 2026 calls it a project | "Project Home", "project defaults", "a project can hold several Voyages" |
| project, repository, directory | The ordinary technical words, unchanged | A Cargo or Git project, "the project's private signing identity", `--setting-sources project` |

Read "project" as Ship only where it names that place. Don't rename code, wire names, CLI output, imported records or historical text.

## Why

The owner approved the addendum's directions on 12 Dec 2026: Ship terminology, Ship-level work independent of Voyages, external files in place, human-operated and constrained execution environments, first-class collaborative pages, progressive delivery and multiple scoped working roots. The addendum supplements the joint baseline. Its four slices, nine evolution obligations, eight UX requirements and integrated acceptance scenario stand, and Slice 2 remains the minimum differentiated milestone.

## Compatibility and migration

Documentation only. No code, wire format, storage format or migration changes, and no implementation is authorized: no E0 or application work, ADR promotion, paid probe or release.

- The wire API already makes the Voyage optional: an event's `voyage` may be null, and a report's `voyage` is optional ([api](../fleet/api.md)). That is consistent with WE-F01. The wire has no Ship identifier, and this adds none.
- D-01 stays open. All 52 findings and 19 gaps stay open. K9 is outstanding.
- The roadmap's P and G references point to the packages and gaps in [docs/architecture/](../architecture/README.md). They are not original ADR wording, which is missing (K9). Nothing here reconstructs it.
- The UX-owned glossary and design specs keep their wording until UX integrates this direction after prototype evaluation: V2 in [the source map](../SOURCES.md#open-conflicts).
- The architecture specification becomes version 1.2.
