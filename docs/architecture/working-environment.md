> Imported from *Marlotte Working Environment and Resource Continuity Architecture Addendum v1.0* (12 Dec 2026), which the owner approved on 12 Dec 2026. Adopted by [A-003](../amendments/A-003-working-environment.md).
>
> - Source sha256: `d334059249127734dc4ccf552941c6422580a94f0f81dce422515ae36f1658fa`
> - Import: verbatim
> - Removed: nothing
> - Status on import: owner direction. Roadmap placements are progressive direction, not additions to the Slice 2 gate. Every WE-T scenario is unexecuted. No ADR, finding or gap changes status

# Marlotte — Working Environment and Resource Continuity
Version 1.0 | 2026-12-12 | Owner-approved product and architecture directions; formal ADR statuses unchanged

## Authority and scope
The owner approved Ship terminology, independent Ship-level work, external files in place, human-operated and constrained execution environments, first-class collaborative pages, progressive delivery, and multiple scoped working roots. This addendum records those directions and proposes detailed implementation contracts and acceptance scenarios. It supplements the joint baseline; it does not replace its four slices, nine evolution obligations, eight UX requirements or integrated acceptance scenario. Slice 2 remains the minimum differentiated milestone. No E0 or application implementation is authorized. D-01 remains open; all 52 findings and 19 gaps remain open; K9 source recovery remains outstanding. No ADR promotion.

## Canonical model
A Ship is the persistent place where humans and agents do work: shared resources, knowledge, crew, Workspaces and Voyages. A Voyage is a focused objective or ongoing body of work within a Ship. An Engine provides underlying coordination and execution infrastructure. A Workspace arranges resources and interactive experiences, not their storage or ownership. A Ship is not a repository, directory, Engine or execution environment. Meaningful Ship work requires neither a Voyage nor a conversation. Use ordinary terminology for files, pages, repositories, terminals and technical projects.

Examples: Marlotte itself is a Ship; a work initiative may bind one whole repository and selected directories in another repository. A Ship may have no repository at all. Multiple Ships may reference overlapping resources, subject to explicit authority. No one-to-one mapping, permission inheritance, database hierarchy or process topology is prescribed.

## Roadmap and traceability
Placements are accepted progressive direction, with exact slice scope subject to planning; not additions to the existing mandatory Slice 2 gate. References identify relevant prior conceptual contracts, not verified original ADR wording.

| ID | Capability and existing coverage | Gap / prerequisite | Candidate delivery |
|---|---|---|---|
| WE-01 | File exploration, source inspection, contextual opening; P04.1 external resources and anchors | Scoped roots, safe resolution, observed revisions, external changes | S1 referenced inspection; S2 explorer and comparison; S3–4 lightweight editing evaluation |
| WE-02 | Universal keyboard quick-open; P03.3 retrieval | Shared permission-aware discovery across Ship/Voyage | S1 basic discovery; S2 quick-open; later ranking |
| WE-03 | Actionable command presentations; P03.1 execution, P04.1 mediation | Exact command basis, human authority, environment and durable outcome | S1 command evidence; S2 deliberate execution; later reusable actions |
| WE-04 | Human interactive terminals; P03.1 supervision | PTY/input/attachment lifecycle, isolation and scrollback | Preserve seams early; S3 terminal capability; S4 broader environments |
| WE-05 | Resource discovery and organization; P03.3, P04.1, G16 | Ship-level collections and direct creation | S1 basic collections; S2 search, organization and sharing; later intelligent organization |
| WE-06 | Collaborative pages and knowledge; P02.3, P04.1 | First-class editable content, drafts, revisions and attribution | S1 basic persistent pages; S2 rich editing and agent contributions; S3–4 advanced concurrency |
| WE-07 | Resource continuity; P04.1, G08/G16 | Ownership, association, sharing, promotion and archive semantics | S1 identity/lifecycle; S2 cross-Voyage sharing; later cross-Engine continuity |
| WE-08 | Composable working environments; P04.1, P06, G06/G15 | Ship Workspaces using shared presentation contracts | S1 shared host; S2 flexible Voyage Workspaces; S3 Ship Workspaces; S4 advanced composition |

## Foundational obligations
- WE-F01: Ship-level work independent of Voyages; avoid mandatory Voyage IDs in unrelated operations.
- WE-F02: Resource ownership, association and access authority are distinct. Reference, share, promote and copy have different effects; no implicit duplication, transfer or grant expansion.
- WE-F03: Managed and external resources share reference semantics, not authority or storage. Distinguish logical identity, location, observed revision and captured evidence. External changes are not Engine commits. A digest is integrity evidence, not authority.
- WE-F04: Human and agent execution share appropriate supervision, admission, identity, output and recovery primitives; human terminals are not provider attempts. Separate command recommendation, authorization, operation, attempt and outcome. Expose exact command, working directory, environment, permissions and material consequences. Agent recommendations grant nothing. Terminal close detaches; termination is explicit. Agent input/read/control requires separate authority. Preserve truthful unknown outcomes and bounded output; no automatic replay of external effects.
- WE-F05: Pages are independently creatable and editable by humans and authorized agents. Durable drafts, meaningful revisions, attributed changes and stable semantic anchors where useful. Start with revision preconditions and explicit conflict handling; finer concurrency later. No universal CRDT or block database commitment.
- WE-F06: Discovery is a permission-aware derived projection. Quick-open, collections, contextual references and agent retrieval share contracts, not necessarily a single index. Prevent metadata, excerpt and cache disclosure; revalidate access. Typed/name/path/full-text first; semantic indexing when justified.
- WE-F07: Workspace/presentation lifecycle independent of resources and execution. Reuse host and layout contracts across Ship and Voyage; independent view state, pinned/live revisions, compatible updates, safe recovery. Displaying terminal output grants no input authority.
- WE-F08: Authority-qualified identities and explicit disclosure preserve federation. Initially single Engine where appropriate; remote live reference differs from imported copy. No inherited grants, global transactions or speculative federation infrastructure.
- WE-F09: Multiple independently scoped working roots. Bind an authorized environment and selected root(s), including whole repositories, subdirectories, standalone files and non-software resources. Association is not a grant. Selected directory does not imply parent, sibling, Git metadata, history or execution access. Resolve symlinks, traversal, renames, replacement and external modification safely at access time; enforce actual workload isolation, not UI filtering. Bound enumeration and watchers. Git inspection or commands requiring wider access must be separately authorized. Do not expose ambient filesystem or credentials to untrusted presenters. Support unavailable roots and explicit rebinding without silently retargeting historical evidence. No requirement to import whole repositories or build a new filesystem service.

## Prospective acceptance and evolution trace
All scenarios unexecuted; extend existing evolution obligations, do not replace them.
- WE-T01 (F01/F05): Create and reopen a Ship page before any Voyage exists.
- WE-T02 (F02): Two Voyages reference one Ship resource without duplication.
- WE-T03 (F02): Archive a Voyage without deleting shared Ship resources.
- WE-T04 (F03): External file changes while exact captured evidence remains inspectable or explicitly unavailable.
- WE-T05 (F04): Human deliberately executes recommended command; exact basis, authority and attributable result retained; lost acknowledgement does not duplicate effects.
- WE-T06 (F04/F07): Close and reopen terminal presentation without terminating or duplicating session; explicit termination and truthful recovery.
- WE-T07 (F05): Concurrent human/agent edits preserve compatible contributions and surface conflicts; no silent overwrite.
- WE-T08 (F06): Revocation prevents new disclosure via search, cached views and agent retrieval; previously disclosed bytes cannot be recalled.
- WE-T09 (F07): Independent views of one resource in Ship and Voyage Workspaces; later synchronized content preserves local interaction state.
- WE-T10 (F08): Cross-Engine reference without implicit authority transfer; partial outcomes and unavailable remote source explicit.
- WE-T11 (F07): New resource presentation type uses shared host without Workspace rewrite.
- WE-T12 (F09): One Ship binds repository A and two directories of repository B; unauthorized siblings, parent paths, symlink escapes and broader Git access denied by applicable enforcement. Overlapping Ships do not inherit one another's grants.
- WE-T13 (F01/F09): Non-software Ship with pages and documents works without repository or Voyage.

## E0 constraints, not implementation scope
Review future authorized increments for assumptions that every principal is crew, every scope is Voyage, every resource is Engine-owned, every execution is a provider session, or every reference is a local path. Preserve typed identity, grants, receipts, revision and ExecutionHost seams. Do not implement Ship registry, filesystem browser, terminal protocol, collaborative editor, indexing service or federation in E0 merely to anticipate future use.

## Open implementation decisions
Root binding representation and overlap policies; actual filesystem containment mechanisms and Git access; terminal authority profiles, PTY retention and sharing; page content schema and concurrency mechanism; indexing implementation; exact Ship Workspace placement; cross-Engine resource resolution. Resolve at relevant slice planning with evidence, not now. Preserve missing original ADRs rather than reconstruct them.

## Repository integration commission (Claude 1)
Owner has approved the directions above. Integrate this addendum as a bounded documentation change only, using existing repository guidance and current main (last reported ba76fe7; verify). Establish one authoritative location under docs/architecture or the existing amendment structure; assign the next available amendment identifier after checking the ledger. Preserve this version and provenance. Audit product direction, glossary, domain model, resource/artifact, persistence, retrieval, security, execution, presentation, Workspace, roadmap, evolution and acceptance contracts, README and SOURCES.md. Add concise pointers or targeted corrections wherever necessary; distinguish product-level Project from technical project/repository/directory. Preserve historical wording and mark supersession explicitly. Do not mechanically rename code or historical records. Identify unresolved conflicts and missing source dependencies; do not invent originals. Coordinate UX-owned changes with the UX lead; finalized design documentation and authority ledger remain a separate pending integration after prototype evaluation. Do not interrupt prototype or Electron qualification.

Use an assigned worktree, one coherent documentation PR, existing required CI and guidance checks. Inspect full diff for public disclosure safety. No compilation unless genuinely necessary, no release publication, no credential or ruleset changes, no paid probes, no E0 or shell implementation. Stop on consequential conflicts requiring new owner decisions. Return commit/PR, affected-specification trace matrix, verification results, omissions, outstanding UX integration and unchanged authorization/status record. Do not claim exhaustive reconciliation of missing K9 originals.
