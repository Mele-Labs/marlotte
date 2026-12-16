# Marlotte — Design craftsmanship addendum v1.0

The owner approved this addendum's direction on 12 Dec 2026. Its normative contracts (DC01 to DC09) and its regression checks (DC-A01 to DC-A11) are kept below word for word. It is approved direction under [authority.md](authority.md), and it applies alongside the joint baseline's UX supplement ([joint-baseline/](joint-baseline/)). It does not amend the architecture, the delivery scope or any unresolved ADR, and it authorizes no production implementation and no paid probes.

## What the approval covers

| Part | Status |
|---|---|
| DC01 to DC09, as direction | Approved by the owner, 12 Dec 2026 |
| Exact specimen dimensions, such as the 36px roster slot in DC04 | Implementation candidates, not owner decisions. Nothing promotes them silently ([authority.md](authority.md#nothing-is-promoted-silently)) |
| Narrow-width targets in the checks | Candidate fixtures, not a new support commitment |
| The icon family | Unresolved. The specimens' icons are illustrative only |
| The throwaway prototype the checks were written against | A negative regression reference, not design authority |

## Where it ranks

It is listed with the approved amendments in [authority.md](authority.md#approved). Use the [art direction companion](art-direction/Marlotte-Art-Direction.md) under DC09. [Ledger version 22](design-ledger.md#visual-direction-version-22) records both approvals. Two questions remain open.

- **Against R03 and the accepted specimens.** Step 1 holds R03 plus explicitly approved, versioned amendments, but an amendment supersedes part of a baseline only through a ledger entry that names it. This addendum names no superseded part, and the ledger leaves the overlaps open. Where a contract here disagrees with R03, a tier-2 specimen or a ledger entry, name the conflict and ask ([authority.md](authority.md#when-a-decision-is-missing)). Known candidates: the uppercase eyebrow of the `voyage-header` in tier-2 specimen `02_foundational…` §1 ([voyage-slice-scope.md](voyage-slice-scope.md)) and the inspector's "Inspector" eyebrow ([components.md](components.md)) against DC01; `crew-art-fit`, which lets a pack choose `cover`, against DC04's contain fit.
- **Against the joint baseline.** The addendum applies alongside the UX supplement, but where the supplement itself ranks is still open ([authority.md](authority.md#missing)). This import does not place it.

## Using the checks in a review

The checks were written for the browser prototype. In a UX review of Marlotte they are the visual acceptance checks ([ux-review.md](ux-review.md#j-craftsmanship)): the reviewer runs each check that bears on the surface under review on native renders, and records the fields the checks' first line lists. Where a check names the prototype, such as DC-A04's three questions or DC-A11's running prototype, the reviewer runs it on the native equivalent and says so. Browser prototype evidence never stands as native acceptance.

Apply the [workspace refinements and regression cases](workspace-refinements.md) alongside these checks. The original clauses and identifiers below remain unchanged.

For conversations, [ledger v24](design-ledger.md#conversation-composition-version-24) extends the review obligations alongside the preserved text below. Check shared alignment (DC02), legibility and rhythm (DC03, DC05), meaningful feedback and disclosure (DC06–DC08) across lifecycle transitions. Under DC09, pair [CC01–CC06](conversation-composition.md#comparative-acceptance) geometry with independent visual judgment. Review the activity region's effect on surrounding layout separately from its pending internal design.

## The package

The package stays outside the repository, like the joint baseline's archive: `START_HERE.md`, `specimens.html` (static reference compositions with a theme toggle), `before/` (the owner's three regression screenshots) and `assets/` (seven unchanged crew portraits extracted from the prototype). Its `START_HERE.md` scoped the package to correcting the throwaway prototype; the owner's approval brings the contracts into this design authority. For a part kept outside, ask for it; don't reconstruct it.

| File | sha256 |
|---|---|
| `ADDENDUM.md` (below) | `5865caeef9686317e8e1e939b35b960d98831b1d53bac5d732b4b1d4228554cb` |
| `ACCEPTANCE.md` (below) | `f22ad2b79c60ee74c9214edd369c2e2f478f919903792e3f4facff965ce26b0b` |
| `START_HERE.md` | `ae4283841055face24990e72b415d0888aa0a0462e4e928da6def90a3ad46640` |
| `specimens.html` | `99941ae52b4a4fe706d7d01e74a579d8d403f8b1c658e8bdd80edc0b3c922462` |
| `before/consultation.webp` | `46a4df58fd4b7b13f440f7f3dc3cecc1118ef9e45aa019f829ed305769867742` |
| `before/crew.webp` | `7caf9e1ea93d75df4cdd903c55c56d3b1e313f2a466fe5bd88f144748f6978a3` |
| `before/navigation.webp` | `0ae0779b91e64936515e08965b634c63a89610a959c33639045c2b342860bc44` |

Below the line comes `ADDENDUM.md` after its title line, then a blank line, then `ACCEPTANCE.md` with its title set one heading level down. Every other character is the source's.

---

Owner-approved direction: typography, alignment, legibility, crew framing, hierarchy, contextual disclosure, editorial restraint and independent visual review. Exact specimen dimensions below are implementation candidates, not new owner decisions. Applies alongside Joint Baseline v1.0 UX Supplement 1; does not amend architecture, delivery scope or unresolved ADRs.

## Normative contracts
- DC01 Typography: sentence case, proportional UI text including counts, statuses and section headings. Use tabular numerals in proportional fonts where alignment matters. Monospace only for code, terminal, technical identifiers or genuinely technical data. No decorative uppercase eyebrows or tracking. Preserve literal acronyms and source text. Existing 14/20 prose ruling remains; do not change font registry independently.
- DC02 Alignment: shared navigation row owns icon, label and trailing metadata slots. Right-align metadata to a common inset; selection, hover, count changes and missing counts must not shift other slots. Crew rows use a fixed portrait slot, flexible text and fixed status slot; align status optically to portrait center, not to variable text baseline. No incidental separators or empty metadata placeholders.
- DC03 Legibility: full questions, answers, conditions, warnings, findings and substantive titles must wrap and grow vertically; never ellipsize task-critical content. Review submission shows exact question and selected answer, including conditions and revision changes. Compact secondary navigation may truncate only with accessible full text via keyboard and pointer. No horizontal clipping or overlap. Prefer stacking when columns become too narrow.
- DC04 Crew: use approved transparent portraits with contain fit, no forced circular clipping, arbitrary enlargement or distortion. Preserve role identity and silhouette. Candidate roster slot 36px; thread retains established 28pt identity gutter. Status indicates actual activity; do not spin idle indicators. Provide accessible status text.
- DC05 Composition: Above Deck leads with human intent, agent prose and rich outputs; Below Deck may be dense but remains readable. Use whitespace and type hierarchy before borders; no decorative leading edges, generic card walls or dotted editor canvas by default. Artifacts receive sufficient space for meaningful content, not uniform miniature widgets. Keep approved atmosphere contextual.
- DC06 Disclosure: one contextual rail; optional retained shortcuts, not mandatory feature inventory. Inspector only when relevant, dismissible, preserves context. Hide dimensions and technical metadata unless useful to current task. Contextual controls accessible by focus as well as hover. Do not remove meaningful intervention controls.
- DC07 Editorial restraint: remove redundant labels, instructions, badges and counts. Counts only when they help action or awareness. Preserve material consequences, uncertainty and evidence. System copy concise; agent prose expressive.
- DC08 Coherence: all projections derive from consistent scenario/domain state. Review counts, briefing claims, roster and artifact revisions agree or explicitly indicate staleness. Prior involvement qualifies independence; model diversity alone is not independence.
- DC09 Review: component compliance is necessary but not sufficient. Independent reviewer assesses assembled composition, both themes, actual screenshots, long content, selection/hover/focus and narrow layouts. Functional tests cannot waive visual findings. Use existing UX review workflow; no routine owner gate.

## Evidence and precedence
Source: owner screenshots in before/; prototype ZIP styles.css (eyebrow line 39; nav/crew/avatar rules around 93–113), data.js questions around 138–160; joint UX implementation contract sections Visual and interaction authority, Living thread and composer, Rich presentation and spatial contract, Updates and Labs. Existing requirements on contextual navigation, editorial restraint and visual review are reinforced, not newly invented. New explicit restrictions on uppercase/monospace, clipping, shared alignment and portrait framing clarify enforcement. DC08 reinforces existing provenance and continuity requirements. The prototype is a negative regression reference, not design authority. Exact icon family remains unresolved; specimen icons are illustrative only. No production implementation or paid probes authorized.

## Craftsmanship regression checks
Record pass/fail/not tested, screenshot, viewport, theme, component, finding ID, correction and independent reviewer verdict. Run at 1440×900 and narrower supported widths; narrow-width targets are candidate fixtures, not a new support commitment.

| ID | Test | Pass condition |
|---|---|---|
| DC-A01 | Audit visible headings, labels, counts, statuses | No decorative uppercase/mono; literal technical content exempt |
| DC-A02 | Navigation selected/unselected, 1/99/0 of 2/no count | Common icon/label origin and trailing edge; no movement or overlap |
| DC-A03 | Crew short/long activity, idle/running/waiting | Portrait and status slots aligned; no crop; status truthful |
| DC-A04 | Review all three exact prototype questions, long answers and conditions | Full text visible by wrapping; edit and submit remain reachable |
| DC-A05 | Long titles, warnings, findings, narrow panes | No task-critical clipping; full secondary text accessible |
| DC-A06 | Overview and thread in both themes | Primary content leads; no redundant eyebrows, card walls or permanently irrelevant inspector |
| DC-A07 | Workspace select/deselect, resize, expand | Content readable, controls contextual, no dimension metadata without relevant selection |
| DC-A08 | Consultation and review | Rich material has usable space; original assessments and disagreements lead |
| DC-A09 | Scenario before/after second review and revision arrival | Counts, briefing and review agree; independence qualified by provenance |
| DC-A10 | Theme switch, navigation, keyboard, focus, reduced motion | Existing functional behaviors retained; no new visual or state regressions |
| DC-A11 | Independent visual review of actual running prototype | Findings recorded and blocking/major defects corrected or explicitly dispositioned |

Capture matched before/after screenshots in both themes. Automated CSS/DOM checks can flag uppercase, overflow and slot geometry, but human optical review remains required. Do not claim production acceptance from browser prototype evidence.
