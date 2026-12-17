# UX review: workspace continuity, implementation

| Field | Value |
|---|---|
| Date | 2026-12-16 |
| Stage | Implementation · retrospective reconciliation, includes study follow-ups |
| Owning Job | Desktop integration, with the responsible area named per finding |
| Build | local-a/i2-multifile at 8c11180. Historical evidence pins are identified separately. |
| Reviewer | UX Principal, retrospective checkpoint |
| Input | Owner request to preserve open findings and make regression checks repeatable. Local hidden proof, study notes and renderer comparisons. |

## Summary

Home, review, assignment and receipt inspection have bounded offline evidence. Separate prototype, desktop, live qualification and tooling findings survive that result. Historical temporary evidence below is identified by case and reproduced observations so losing a local file cannot imply acceptance.

## Verdict

**Changes required.** The approval recovery issue blocks reliable recovery. The composite evidence gap blocks visual acceptance of the viewer. Neither finding reverses the separate offline rehearsal results.

## Findings

Each correction below is the retest criterion. Area names indicate responsibility for follow-up. Study questions remain proposals. Source precedence follows [authority](../authority.md), the [ledger](../design-ledger.md), [craftsmanship checks](../craftsmanship-addendum.md), [workspace cases](../workspace-refinements.md) and [conversation criteria](../conversation-composition.md). The reference catalogue informs comparisons. No new product decision is authorized.

### UXR-20261216-workspace-1 · Evidence inspector composite

| Field | Value |
|---|---|
| Kind | Evidence |
| Severity | Blocking |
| Surface | Evidence inspector composite · Desktop |
| Issue and user impact | The host and child are in separate captures. Header clearance alone cannot exclude clipping or an obscured Close control. |
| Evidence | 8c11180 · desktop/artifact.cjs resize, desktop/tests/build.cjs inspector and preview captures |
| Authority or comparison basis | DC-A05/07/08 · host wrapper 03 |
| Correction and acceptance criteria | Capture the actual combined window at compact and desktop sizes in both themes. Resize while open, enlarge both content and chrome, wrap a long title and operate Close and Escape. Show full header and unobscured controls. Hold composed acceptance. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-2 · Unmatched approval intent

| Field | Value |
|---|---|
| Kind | Quality |
| Severity | Blocking |
| Surface | Unmatched approval intent · Engine and Desktop |
| Issue and user impact | An interruption after persisting intent but before sending can leave the owner blocked across reopens. Current guidance preserves the profile but offers no protected resolution. |
| Evidence | 01d20f6 recovery review and recovery.log, 8c11180 desktop/build.cjs project and act |
| Authority or comparison basis | v23 decisions and DC-A09 |
| Correction and acceptance criteria | Interrupt separately before send and after commit. Reopen twice. Show an actionable reconciliation route or the recorded decision with the same ID, no duplicate effect, and a persistent hold for conflicts. Never advise resending. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-3 · Review context lost on refresh

| Field | Value |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Review context lost on refresh · Desktop |
| Issue and user impact | Replacing the pane can lose disclosure, focused control or selected report text while a grant or account state changes. |
| Evidence | 8c11180 workspace/browser/development.ts attachJourney update |
| Authority or comparison basis | v23 return, DC-A07/10 |
| Correction and acceptance criteria | Open report, select text and expire a grant. Keep the same permitted revision, disclosure, anchor, selection and focus. If replaced or revoked, explain it without silently showing other evidence. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-4 · Evidence keyboard and reading continuity

| Field | Value |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Evidence keyboard and reading continuity · Desktop |
| Issue and user impact | The opener assertion alone does not prove entry, tab traversal, scroll, draft selection or return through native child boundaries. |
| Evidence | 0a85243 and 8c11180 desktop/tests/build.cjs preview, close and receipt paths |
| Authority or comparison basis | DC-A07/08/10 |
| Correction and acceptance criteria | Record Tab into and out of the viewer, Escape and pointer Close. Compare exact prior focus, source, scroll anchor and draft selection. Repeat with the original trigger removed. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-5 · Preview expiry and failure recovery

| Field | Value |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Preview expiry and failure recovery · Desktop |
| Issue and user impact | A healthy preview can disappear at 15 seconds. The current host gives no advance time warning and groups several failures. |
| Evidence | 8c11180 desktop/artifact.cjs timer and workspace/browser/development.ts dismiss |
| Authority or comparison basis | DC-A05/08/09 |
| Correction and acceptance criteria | Explain the limit before inspection. Exercise expiry, crash, missing bytes and withdrawn access. Offer accurate recovery, clear stale messages and keep verification independent. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-6 · Evidence loss versus Voyage loss

| Field | Value |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Evidence loss versus Voyage loss · Desktop and Engine |
| Issue and user impact | A missing original withdrew the entire Voyage in the earlier joined test. The status of unaffected work is unclear. |
| Evidence | a683cee integration review, desktop/inspection.cjs monitor and lost |
| Authority or comparison basis | DC-A08/09 · v23 provenance |
| Correction and acceptance criteria | Withdraw one artifact. Remove protected bytes immediately and explain what remains known. Show unaffected authorized results where safe. Demonstrate failure never releases work. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-7 · Revision and contributor identity

| Field | Value |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Revision and contributor identity · Desktop |
| Issue and user impact | The fixed example has verified results but transport aliases and step-only disclosure keys do not establish identity for replacement workers or attempts. |
| Evidence | workspace/components/journey.ts person and journeyHTML, desktop/voyage.cjs |
| Authority or comparison basis | DC-A03/08/09 |
| Correction and acceptance criteria | Use two attempts with identical titles. Bind contributor and originals to exact generation, receipt, scope and revision. Keep the cited attempt or explain its loss. Reject stale claims. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-8 · Mounted conversation continuity

| Field | Value |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Mounted conversation continuity · Desktop |
| Issue and user impact | Earlier offline composition and DOM focus checks leave native input, IME and VoiceOver unverified. |
| Evidence | 973ff18 conversation review handoff and docs/design/conversation-composition.md |
| Authority or comparison basis | v24 CC01–06, DC-A10 |
| Correction and acceptance criteria | Repeat the six matched cases on the packaged surface. Record input, geometry, focus, draft and anchor before and after each transition. Keep VoiceOver explicitly unverified until tested by the owner. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-9 · Execution activity grouping

| Field | Value |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Execution activity grouping · Conversation UX |
| Issue and user impact | The earlier grouping of provider, Message sent, disclosure and Stop was rejected. A replacement is unconfirmed. |
| Evidence | v24 execution activity exclusion and UX handoff for 973ff18 |
| Authority or comparison basis | v24 · separate owner direction |
| Correction and acceptance criteria | Demonstrate running, stopping, failure and recovery while drafting. Verify status, actor and reachable controls without disturbing reading. Record the accepted replacement separately. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-10 · Settings feedback and conflict ownership

| Field | Value |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Settings feedback and conflict ownership · Desktop |
| Issue and user impact | Scope and save feedback can be ambiguous across Settings, conflicting edits and delayed writes. The previous focus-only fix did not clear these concerns. |
| Evidence | D2.1 review handoff, workspace/browser/development.ts placeFeedback and hold |
| Authority or comparison basis | v23 scope and DC-A05/09/10 |
| Correction and acceptance criteria | Change scope with a pending save. Induce a conflict and check the edited object, location, last confirmed state and next action remain explicit. Ensure transient feedback stays with its owner. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-11 · Automatic draft recovery

| Field | Value |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Automatic draft recovery · Desktop |
| Issue and user impact | Private note recovery in the isolated profile does not establish recovery for pending edits and conflicting windows across the broader desktop. |
| Evidence | D2.1 handoff, 01d20f6 desktop/tests/build.cjs note case |
| Authority or comparison basis | DC-A09/10 · v24 independent drafting |
| Correction and acceptance criteria | Interrupt a pending save, reopen in the same profile and test a second writer. Keep both versions accessible, preserve selection and never convert private text into a message. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-12 · Scoped Home study follow-through

| Field | Value |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Scoped Home study follow-through · UX |
| Issue and user impact | The first study flattened dependencies, omitted scope-specific guidance and reset reading location. Later study source contains corrections. The assembled correction still needs independent reinspection. |
| Evidence | 16 Dec Ship Home study, home, next and render, against 01d20f6 plan |
| Authority or comparison basis | DC-A07/09/10 · study direction only |
| Correction and acceptance criteria | Verify step 3 is independent, step 4 follows 2 and 3, and three scopes have distinct grounded guidance. Answer a decision and return to the same draft and anchor in each theme. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-13 · Tools study and actual skill provenance

| Field | Value |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Tools study and actual skill provenance · Tools UX |
| Issue and user impact | The R3 example uses handcrafted preview text and sample data. It cannot establish which sources are searched, who wrote a summary or why installation is unavailable. |
| Evidence | Study 09 R3 Initial and Target, 16 Dec owner walkthrough |
| Authority or comparison basis | DC-A08/09 · study direction only |
| Correction and acceptance criteria | Repeat discovery on two sources. Check origin, eligibility and authored versus generated content. Open the exact instruction file and supporting originals. Keep this separate from selection regression results. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-14 · Tools installation and use continuity

| Field | Value |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Tools installation and use continuity · Tools UX |
| Issue and user impact | The old single-provider, fixed-recipient journey cannot demonstrate the agreed Ship controls, multiple attachments or actual use. |
| Evidence | Study 09 R3 and owner walkthrough through step 39 |
| Authority or comparison basis | v23 routing and DC-A09/10 · proposed workflow |
| Correction and acceptance criteria | Demonstrate install with no enabled Ship, enable one Ship, restrict providers, choose conversation, attach two skills and show each outcome. Recheck with visible removable attachments. Verify later messages do not inherit them. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-15 · Permission, account and dispatch boundaries

| Field | Value |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | Permission, account and dispatch boundaries · Desktop |
| Issue and user impact | Offline fixtures cannot establish real account identity, cancellation or changed-account behavior. An account check alone confers no work authority. |
| Evidence | 8c11180 desktop/tests/agent-connection.cjs and desktop/tests/build.cjs |
| Authority or comparison basis | DC-A09/10 · v23 decisions |
| Correction and acceptance criteria | Run synthetic state and stale receipt checks. Verify no provider action offline and no work on account confirmation. Keep attended identity, native confirmation and changed tenant behavior explicitly outstanding until separately authorized. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-16 · Voyage step number typography

| Field | Value |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Voyage step number typography · Desktop |
| Issue and user impact | The renderer renders nontechnical list positions in monospace. This gives ordinary indices the treatment of code. |
| Evidence | 8c11180 workspace/design/theme.css .step-number and UX Lab journey cases |
| Authority or comparison basis | DC01 · DC-A01 |
| Correction and acceptance criteria | Use proportional UI type and tabular numerals where alignment matters. Reinspect two-digit indices in both themes and rerun the typography probe. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-17 · Import action and next divider

| Field | Value |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Import action and next divider · Desktop |
| Issue and user impact | The lower edge of Add Architecture review meets the next step divider. The action reads as part of the next row. |
| Evidence | 8c11180 hidden desktop 2-plan.png, SHA-256 ec28a614f2a2df37c7666f4ee673377a7a969eb3c6d87cc4f35e2d1d3b1e1fdf |
| Authority or comparison basis | DC-A05/06 · design judgment |
| Correction and acceptance criteria | Give the action clearance using a shared spacing token. Verify focus ring and spacing before step 2 at narrow and full width. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-18 · Comparison discovery and result attribution

| Field | Value |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Comparison discovery and result attribution · Desktop |
| Issue and user impact | The prior Page labels direction points below without naming the assignment. The distinction between a contributor report and the independent check can get lost. |
| Evidence | a683cee Page labels review and workspace/components/journey.ts journeyHTML |
| Authority or comparison basis | DC-A08/09 |
| Correction and acceptance criteria | Locate Navigator’s comparison directly from the summary. Label contributor report and independent check separately and keep repeated disclosures uniquely named. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-19 · Private rich viewer metadata and Close

| Field | Value |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Private rich viewer metadata and Close · Evidence UX |
| Issue and user impact | In the earlier private viewer the compact Close label split across lines and revision labels varied. Later desktop host geometry covers a different implementation. |
| Evidence | 16 Dec viewer-VD7rbn compact and host observations |
| Authority or comparison basis | DC-A05/08 |
| Correction and acceptance criteria | If retained, keep Close intact, use consistent evidence revision wording and repeat at enlarged text. Otherwise record retirement of the fixture. |
| Design system gap | No confirmed shared gap |

### UXR-20261216-workspace-20 · UX Lab independent validation

| Field | Value |
|---|---|
| Kind | Evidence |
| Severity | Major |
| Surface | UX Lab independent validation · Design system |
| Issue and user impact | A scanner can miss uninstrumented controls and mistake a matching ID for reuse. Independent validation of the new tooling and board is pending. |
| Evidence | workspace/tools/ux-lab render and board tests, 16 Dec |
| Authority or comparison basis | DC-A11 · review workflow |
| Correction and acceptance criteria | Have a separate reviewer reproduce both Study 09 fault controls, Ship profile swap, missing metrics, screenshot and video limits. Inspect desktop and compact board. Never promote partial coverage to product acceptance. |
| Design system gap | No confirmed shared gap |

## Art direction within DC09

AD01–AD08 are untested here. No artwork collection changes. This reconciliation grants no artwork acceptance.

## Craftsmanship checks

| ID | Result | Evidence and remaining scope |
|---|---|---|
| DC-A01 | Finding | Step indices in Journey across the 24 synthetic cases, #16 |
| DC-A02 | Partial | Selected row semantics, fill, edge and detail on R3 in both themes. Native count and placement coverage remains separate. |
| DC-A03 | Partial | Fixture contributor attribution, #7 |
| DC-A04 | Not tested | No three-question surface in this path |
| DC-A05 | Partial | Compact wrapping, #1, #17 and #19 |
| DC-A06 | Partial | Actual desktop 2-plan and two-theme component fixtures, #17 |
| DC-A07 | Partial | Expansion and return, #3–4 |
| DC-A08 | Hold | Rich output and original evidence, #1, #5–7, #18 |
| DC-A09 | Hold | Receipts, multiple revisions and account states, #2, #6, #15 |
| DC-A10 | Partial | Private note return passed in 01d20f6. See #4 and #8–12. |
| DC-A11 | Outstanding | Independent assembled visual reinspection, #20 |

## Shared component assessment

- Reused: desktop shell, shared theme and navigation styles in the existing desktop path.
- Missing shared components: no exact provider status row ID was found. Review shared states and primitive helpers before proposing one.
- Bespoke where a shared one exists: compare the inline desktop plan markup with plan-step-row. A visually similar screenshot does not establish implementation reuse or a violation.

## Words and composition

- Product terminology: retain Ship, Voyage, First mate and an explicit goal.
- Editorial quality: distinguish a received review from a verified claim and an authorization.
- Visual composition: see #16 and #17.
- Interaction quality: reopen and viewer findings remain open.
- Editorial pass: this retrospective lacks the complete original input for every change. Missing inputs remain unverified.

## Design decisions

- Existing approved requirements applied: continuity, coherence and the authority order cited above.
- Proposed refinements: label, composition and recovery corrections in individual findings.
- New decisions needing owner approval: no new contract ruling made. Do not treat study directions as accepted implementation contracts.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes and widths | Partial | Midnight and Fieldnotes, Chromium fixtures at 1440, 1024, 768 and 360 and earlier desktop captures at 1180 and 420 | Full native matrix unavailable |
| Interaction states | Partial | Earlier scripted focus and return, local browser regressions | Live providers and all recovery paths outside this review |
| Assembled composition, long content and visible copy | Partial | Actual 2-plan screenshot and earlier reviews | Combined inspector and enlarged child missing |
| Contrast | Partial | Solid CSS estimates only | Paint, non-text contrast and composites need inspection |
| Keyboard, focus, names and roles | Partial | Browser accessibility tree, keyboard tests and saved desktop proof | Full keyboard traversal unverified |
| Screen reader | No | None | Requires owner VoiceOver evidence |
| Text scaling | Partial | Earlier enlarged host | Child scaling unproven |
| Reduce Motion | Partial | Browser fixtures request reduced motion | Matched native motion cases unavailable |

## Engineering handoff

Start with #1 and #2. Keep original cases and correcting revisions together. Execute the [lab instructions](../../../workspace/tools/ux-lab/README.md) on a synthetic fixture. Record actual command, build, viewport, measurement, evidence and independent retest. Only close a finding for its stated scope.

## Independence

No independent review of the reviewer's renderer changes or UX Lab. This is a record of prior observations, owner feedback and outstanding checks. Earlier inspection of others’ screenshots was separate from implementation. No native app was launched to create this record.

## Resolution

Open at entry. Do not reopen the earlier compact destination mismatch, missing goal, detached save line, concealed-note focus bug or D21-UX-01. Corrected evidence exists in the updated integration and private note tests. Receipt disclosure and alternate scenarios were added to desktop/tests/build.cjs. These checks do not resolve combined-window acceptance. The owning work records subsequent resolutions here.
