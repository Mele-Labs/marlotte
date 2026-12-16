# Workspace refinements from PR05 and Study 06

[Design ledger, version 23](design-ledger.md#workspace-refinements-version-23) · [Authority](authority.md) · [Regression register](#acceptance-and-regression-register)

These owner directions extend the [craftsmanship contracts](craftsmanship-addendum.md#normative-contracts) and [editorial restraint](editorial-restraint-amendment.md). Apply them to assembled surfaces. They grant no implementation, publication or delivery authority. The examples below describe expected behavior. They make no claim about shipped functionality.

## Composition

For conversations apply the [v24 composition contract](conversation-composition.md#reading-and-writing-surfaces). Keep the writing surface anchored and let history scroll independently. The [activity exclusion](conversation-composition.md#execution-activity-is-a-separate-decision) leaves the behavior below in force.

| Surface | Required behavior | Existing clauses |
|---|---|---|
| Header and collection | One element owns their shared boundary. Use spacing or a single separator. Remove parallel rules around empty space. Keep meaningful row separators and focus indicators. | DC05, DC07 |
| Navigation | Share icon, label and trailing metadata slots. Changing a count or state preserves optical center, row height, label inset and neighbor spacing. Avoid implicit extra grid tracks. | DC02 |
| Collections and review rail | Identify the work on the primary line. Group subordinate facts by meaning, align comparable fields and wrap long titles. Remove repeated headings, boilerplate and flat strings of metadata. Design the full queue independently of its Home summary. | DC01, DC03, DC05, DC07 |
| Alerts | Make the consequence easiest to read, the source quieter and one next action easiest to find. Keep dismissal visible and secondary. Give decisions priority over routine updates. | DC01, DC05, DC07 |
| Multi-crew threads | Keep portraits compact and intact. Reveal configured identity, role and actual assignment when available by pointer, keyboard and touch. Keep recipients and layout stable. | DC04, DC06 |
| Location | Present Ship, Voyage and current view in one top-row path. Distinguish switching Voyages from returning to remembered Ship work. Remove duplicate return rows and headings used solely for location. Keep every level reachable. | DC02, DC05, DC06 |

The earlier Ship return row is a historical layout example. Its remembered-place behavior still applies. Keep [existing precedence](authority.md#missing) for the disputed Voyage and Inspector eyebrows and pack-specific crew cropping. This direction neither changes pack fitting rules nor resolves a conflict about a particular specimen. Record a collision for UX and Architecture before altering that use. The joint supplement's rank remains open.

## Interaction

### Keep the active work in place

Editing, moving, excluding, restoring and inspecting preserve the active item, filters, expanded context, draft, selection, focus and scroll anchor. Keep undo near the affected element. For Voyage block moves the specific [D1 ruling](design-ledger.md#voyage-slice-rulings-2026-12-10) still governs. Preserve the bottom-center workspace toast and guaranteed ⌘Z path. Return focus when a temporary inspection closes. A Back link cannot repair forced navigation. Only an explicit navigation choice changes destinations.

### Review the evidence and its source

Opening a pull request spends no provider tokens. Start with author material and attributed GitHub observations. Identify the source of each grouping and claim. Separate requested reviewers from verified approval requirements, and leave unknown eligibility unknown. Crew analysis requires manual initiation with visible scope. Keep proposed comments and outcomes private until explicit submission.

In Your review, open the cited statement at the citation. Keep discussion, the source anchor, evidence-gathering steps and expandable file context accessible there. Distinguish code, public comments, private drafts and the proposed review summary. Place collapsed excluded drafts below included drafts. Keep review reachable and explain the next action and its destination before submission. Five minutes of personal review time is a usability target awaiting measurement.

### Reach the decision directly

Only a deliberate visit opens the notification center. Entries lead to their sources. Expand a Voyage decision in that Voyage. A banner or system alert leads directly to the relevant work. Opening it never grants access or sends an answer. Acknowledgement, resolution and return never detour through the center.

Under the accepted Study 06-A directions, preserve the difference between unseen information and an unresolved need. Seeing, dismissing, acknowledging or deferring a request leaves its resolution independent. Keep related requests together without hiding separate decisions. Recheck current authority and state before acting. If submission is uncertain, reconcile the original answer. An accepted answer alone proves no downstream execution.

### Show observed work

Keep activity inline and initially collapsed. Distinguish waiting from observed work at a glance, including with reduced motion. Expand to attributable steps. Preserve portraits during tool animation. Avoid fabricated progress, duplicated submitted text and operational identifiers as primary content. Keep drafting available during execution and after interruption.

## Acceptance and regression register

Use this supplement alongside the [original acceptance register](joint-baseline/acceptance-register.md) and [DC09 checks](craftsmanship-addendum.md#craftsmanship-regression-checks). The rows extend existing checks without renumbering them or adding coverage totals. All native cases below await execution.

| Surface and existing checks | Exercise | Required observation |
|---|---|---|
| Boundaries · DC-A05, DC-A06, DC-A10 | Search Pages with results, no matches and cleared input. Wrap the toolbar. Repeat the shared layout in Conversations, Artifacts and Engine Room. | Toolbar remains attached to its list. No doubled line, empty strip, overflow or lost focus cue. |
| Navigation · DC-A02, DC-A10 | Compare Home and Pull requests with no count, one and two digits, working and selected states. | Adjacent labels and rows stay aligned. The old 5.5 px shift inside a 32 px row describes a defect only. |
| Collections · DC-A01, DC-A05, DC-A06 | Scan titles alone in a single-item and mixed queue, including a long title in a narrow rail. | Identify the work, then distinguish author, repository and check state. The Home summary does not dictate queue layout. |
| Alert · DC-A01, DC-A05, DC-A09 | Show two tests blocked by one decision with long copy and in grayscale. | Consequence reads before Voyage attribution. The next action and dismissal are distinguishable without opening the log. |
| Crew · DC-A03, DC-A10 | Hover, focus and tap each portrait. Dismiss with Escape. | Identity and responsibility agree. No crop, layout shift, obscured message or recipient change. |
| Path · DC-A02, DC-A07, DC-A10 | Return from Voyage Workspace to a prior PR, then reopen the Voyage. Repeat with long names. | All levels stay reachable. Both places retain drafts, scroll and arrangement. |
| Review · DC-A05, DC-A07, DC-A08, DC-A10 | Open Jo’s example inside Your review. Repeat with worker discussion, archived accounts, removed lines and multiple comments on one file. Exclude, undo and restore a draft. | Citation opens locally with its source first. Filters, selection and reading position survive. Excluded drafts remain below included drafts. Submission target is clear. |
| Provenance · DC-A08, DC-A09 | Open a PR with requested reviewers and unknown requirements. Inspect activity before and after explicitly requesting analysis. | No inference on open. Claims retain sources, unknowns stay visible and drafts remain private. |
| Routing · DC-A07, DC-A09, DC-A10 | Leave a draft in another Voyage. Open the same decision locally, from a banner and from an OS alert. Dismiss, defer, acknowledge and revisit after withdrawal or resolution elsewhere. | Reach current authorized work directly. Preserve the draft and return location. No stale action or automatic trip to the center. |
| Decisions · DC-A09, DC-A10 | Send two crew requests for the same decision, then a separate decision. Lose the answer receipt, reopen the first request and reconcile. | Keep one shared need and one independent need. Preserve the pending answer without resubmission. Resolution of one leaves the other open. |
| Activity · DC-A03, DC-A09, DC-A10 | Compare waiting, confirmed work and interruption while drafting. Expand steps and repeat with reduced motion. | Evidence matches the state. Focus, draft and selection survive. Motion is never the only cue. |
| Conversation · DC-A05 through DC-A07, DC-A09 through DC-A11 | Run [CC01–CC06](conversation-composition.md#comparative-acceptance) from empty to recovery. | Compare shared anchors, composer stability, reading state, feedback and rhythm using measurements and independent visual inspection. |

Under DC-A11, independently inspect both Midnight and Fieldnotes at desktop and narrow widths using the [review workflow](ux-review-workflow.md). Include long content, selected, hovered and focused states, keyboard, pointer, applicable touch and reduced motion. Record the surface, rule, status, original example, correction, regression result and evidence together. Repeated failures require checking other users of the pattern. A passing component check cannot close a composition finding.

## Presentation candidates

PR05 and Study 06 illustrate possible treatments. A notification reaching the device does not prove anyone saw it. Verify discoverability with banners disabled. Marker shape and clearing behavior, exact global count, reminder and escalation timing, hover placement, initials, buttons, type sizes, widths, density and breadcrumb targets remain candidates. A stable destination label with a separate accessible marker is one option. Test counts against outstanding decisions and reminders against changed consequences. Neither example sets a delivery guarantee.

## Ship Design Library proposal

The [integrated Design Lab](integrated-design-lab-direction.md) stays in Engine Room with one sidebar that switches to the catalogue, remembered navigation contexts, full-canvas inspection and Motion Lab. Keep the existing [component identity](../contracts/component-interchange.md) and [decision record](../DECISIONS.md).

A dedicated study must decide whether a Ship can explicitly associate a library across Voyages. The proposed first step is read-only inspection in the existing catalogue. A Voyage could cite an exact component revision and compare a candidate while preserving part identity, source revision, permissions, states, tokens, notes, acceptance and comparison evidence. Keep the app's own appearance independent. No implicit adoption or execution of project code. Authoring, publication and cross-Ship reuse remain deferred.

## Source record

UX consolidated the owner feedback from the PR05 and Study 06 walkthroughs in the following external records. Hashes identify the reviewed inputs without publishing private material.

| Record | SHA-256 | Scope |
|---|---|---|
| Marlotte-Design-Contract-Refinements.md | `aa8919c6018faa92be56a7cb41a70723e0d781cfbb8e28b3db42040f19343032` | Source feedback, rules and acceptance examples |
| Pages-corrected.png | `1a03e277bd629d3da350f1f720d9afd769fd2717e4de0151b3c949f66acb3de2` | Corrected shared boundary. UX reports one separator, no intervening margin and no horizontal page overflow on the four named prototype surfaces at 1250 px Midnight and 390 px Fieldnotes. |
| Design-Lab-archive.png | `15afdf84b618796de7c2cfb66133e0c61f86af1cfd0e878ad695063d9528e88b` | Historical catalogue proposal from the readiness archive, 03-catalogue-component.midnight.png. No evidence of a shipped Lab or approval of Ship binding. |
