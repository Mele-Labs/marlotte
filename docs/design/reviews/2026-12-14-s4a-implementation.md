# UX review: One offline question, implementation

| | |
|---|---|
| Date | 2026-12-14 |
| Stage | implementation |
| Owning Job | 05-S4-A |
| Build | local/s4a-workspace · dc6c991 / 347e2b3fb951, reinspected 8f9b647 / ef792342fb54 |
| Reviewer | s4ux, independent review subagent |
| Input | Dispatch and Marlotte-05S4/A/renders/{midnight,fieldnotes}-*.png, A/regression.log and workspace/tools/turn.cjs |

## Summary

The revised review distinguishes Codex from the Studio North account. The original question and late answer stay separate from the newer private draft. Both widths show readable recovery and keyboard focus after correction.

## Verdict

Approved

Applies to the offline browser example after reinspection. Initial verdict was Approved with nonblocking refinements.

## Findings

### UXR-20261214-s4a-2: Make selection errors specific

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | W1.2 review dialog |
| Issue | One 4 KiB prompt covers empty, whitespace-only and oversized selections. |
| Evidence | dc6c991, workspace/components/turn.ts:5 |
| Authority | Step 1, editorial-restraint-amendment.md §17, actionable recovery |
| User impact | The person cannot tell how far a multibyte selection exceeds the limit. |
| Correction | Prompt for text when empty. Show actual and permitted byte counts when oversized. |
| Acceptance criteria | Reject empty, whitespace and 4,100-byte selections with specific feedback and no send action. Keep 4,096 bytes reviewable. |
| Design system gap | No |

### Reinspection

The two review captures at dc6c991 show “To Codex · Studio North account” and a separate revision, satisfying UXR-20261214-s4a-1. For UXR-20261214-s4a-2, inspected the 6d82b24 change on 8f9b647. Both oversize captures show 4,100 versus 4,096 bytes, Return to draft and no send. Both limit captures show a visible ring around Simulate send after Tab. The passing turn script in A/regression.log covers the empty and whitespace prompts, Escape, focus assertions and both byte boundaries. The correction meets the criteria.

## Art direction within DC09

AD01–AD08 not tested. No artwork changed.

## Craftsmanship checks

M = Midnight 1180×900. F = Fieldnotes 360×740. State names denote both theme filenames. Initial review covered six pairs at dc6c991. Reinspection covered oversize and limit at 8f9b647.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | All reviewed | M, F | M, F | Type | Sentence case | — |
| DC-A02 | Not tested | — | — | — | Navigation | No navigation variants | — |
| DC-A03 | Not tested | — | — | — | Crew | No crew portraits | — |
| DC-A04 | Pass | review, limit | M, F | M, F | Review | Question wraps and actions remain reachable | — |
| DC-A05 | Pass | oversize, limit | M, F | M, F | Dialog | Byte count and long selection wrap | 6d82b24 |
| DC-A06 | Pass | All reviewed | M, F | M, F | Exchange | Primary content leads | — |
| DC-A07 | Not tested | — | — | — | Workspace | No workspace resizing | — |
| DC-A08 | Not tested | — | — | — | Consultation | No rich consultation | — |
| DC-A09 | Pass | stopping, reply | M, F | M, F | Receipt | Request and revision agree | — |
| DC-A10 | Pass | limit, oversize | M, F | M, F | Focus | Tab ring and Escape return verified | — |
| DC-A11 | Pass | All reviewed | M, F | M, F | Composition | Independent browser review | — |

## Shared component assessment

- Reused W1.2 composer, modal, buttons, article and simulation strip.
- Missing shared components — None identified.
- Bespoke where a shared one exists — None apparent.

## Words and composition

- Product terminology — No legacy terms. Technical identifiers stay secondary.
- Editorial quality — Stop requested and submission unconfirmed communicate different outcomes. See finding 2 for invalid selections.
- Visual composition — The divider separates editable text from the submitted revision. The dialog scrolls vertically at the limit.
- Interaction quality — Late reply wording avoids claiming a successful stop. Withdrawal hides the question, reply and draft.
- Editorial pass — Clarified recipient and account, preserved stop uncertainty, distinguished the draft and removed stale notice.

## Design decisions

- Existing approved requirements applied — Owner principles, editorial restraint, DC03 and DC09. Consulted accepted_04 composer and streaming references.
- Proposed refinements — UXR-20261214-s4a-2, routine wording.
- New decisions needing owner approval — None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | Browser captures | Native app outside scope |
| Widths | 1180 and 360 | M and F | Other widths and reversed pairing absent |
| Interaction states | Review, uncertainty, stopping, late reply, withdrawal and limits | Captures and supplied regression results | Hover absent |
| Assembled composition and long content | Yes | 4,096 unbroken bytes and oversized emoji | No native capture |
| Visible copy | Yes | Read all supplied frames for this review | — |
| Contrast | No | — | No measured evidence |
| Keyboard and focus | Partial | Tab ring and Escape restoration, turn.cjs and regression.log | Full traversal absent |
| Names and roles | Partial | Dialog and textarea labels in components/workspace.ts | Accessibility tree unverified |
| Screen reader | No | — | No owner VoiceOver check |
| Text scaling | No | — | Native scaling unavailable |
| Reduce Motion | No | — | No motion evidence |

## Engineering handoff

Retain the selection, keyboard and receipt regressions. Browser evidence establishes no native acceptance.

## Independence

A separate subagent in the same task and model family reviewed the dispatch and evidence without the implementer’s private reasoning. Independence is partial.

## Resolution

UXR-20261214-s4a-2 resolved in 6d82b24. The reviewer confirmed selection-specific feedback and visible Tab focus on 8f9b647.
