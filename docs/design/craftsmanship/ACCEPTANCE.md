> Imported from `docs/design/craftsmanship/ACCEPTANCE.md` in *Marlotte Canonical UX Integration v1.0* (archive sha256 `c45e7d480a8882ed5eec45c002dee8030ab1a796ff388ad90c846c0374fd45a1`).
>
> - Source sha256: `f22ad2b79c60ee74c9214edd369c2e2f478f919903792e3f4facff965ce26b0b`
> - Import: verbatim
> - Removed: nothing
> - Status on import: see the Approved table and ledger version 22 in [authority.md](../authority.md)

# Craftsmanship regression checks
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
