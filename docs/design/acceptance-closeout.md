> Imported from `docs/design/acceptance-closeout.md` in *Marlotte Canonical UX Integration v1.0* (archive sha256 `c45e7d480a8882ed5eec45c002dee8030ab1a796ff388ad90c846c0374fd45a1`).
>
> - Source sha256: `bd8937427b4f00d1be7a68b333c7e932430eb32515d3f8c358e46a802b854b1d`
> - Import: verbatim
> - Removed: nothing
> - Status on import: see the Approved table and ledger version 22 in [authority.md](authority.md)

# Acceptance and independent review
Retain original IDs in joint-baseline/04_ACCEPTANCE_SOURCE_REGISTER.md, craftsmanship/ACCEPTANCE.md and original study archives. Do not sum overlapping registers or mark production tests passed. A-003 WE-T01–T13 are prospective, not executed here.

Require independent review of substantial proposals and actual rendered implementation; small existing-pattern changes may use one review per established workflow. Record scope, revision/build, authority, evidence, severity, correction, acceptance criteria, coverage and verdict; preserve dissent and original findings. Reviewer independence based on actual provenance, not role or model. No routine owner gate or recursive review. Evaluate both themes, narrow widths, long content, focus/hover/selection, keyboard, screen reader, text scaling, Reduce Motion, continuity and representative runtime conditions. Functional checks and screenshot similarity alone insufficient.

Additional UX scenarios (local trace labels, not replacements for A-003):
- SHX-A01: Ship without Voyages/agents: find file, create page, arrange work; no mandatory conversation.
- SHX-A02: switch Ship/Voyage and return; header identifies scope, draft/selection/focus/scroll/layout preserved, including supported relaunch recovery.
- SHX-A03: start general or explicitly targeted conversation; address/mention/add/delegate distinct; restricted history not automatically disclosed.
- SHX-A04: same crew identity active in three contexts; select identity, choose exact context, no broadcast or implicit execution grant.
- SHX-A05: create Voyage from conversation; original and exact cited revisions retained; no implicit grants/assignments/sessions.
- SHX-A06: Engine Room scope inherited; deliberate authorized scope change and return exact origin.
- SHX-A07: independent roots and cross-scope resource discovery; view removal not deletion or termination; no authority widening.
- SHX-A08: inspect command context before deliberate run; actual outcome referenceable; human terminal distinct from agent session.

All prospective production requirements; no new implementation authorization.

## Evidence dispositions
Voyage: four reported independent rounds, three rejects then approve with minors; 30/30 Chromium and 30/30 WebKit reported by implementer. W2 fixed widths after manual arrangement, n7 missing chart key, m15 toolbar suggestion not applied, X1 wording fixed after review, screen reader unverified. Full separate review package absent here; README and screenshots retained. README incorrectly says three rounds in one line; table records four. Do not edit frozen evidence.

Ship: six reports and individual dispositions included; final naming fix after review, Chromium only, screen reader output/text scaling/full motion unverified, session-only continuity, simulated resources/terminal/crew. m13 clipping rejected as canonical; other layout dispositions in ship-experience.md. Earlier 2x renders, round briefs and capture/check scripts absent. GPUI wording historical; web-first shell remains provisional. Neither prototype establishes production readiness.
