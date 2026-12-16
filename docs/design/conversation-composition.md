# Conversation alignment and composition

[Design ledger v24](design-ledger.md#conversation-composition-version-24) · [Authority](authority.md#approved) · [Workspace refinements](workspace-refinements.md#show-observed-work)

The owner approved these relationships on 15 December 2026 after comparing the Study 08 prototype, the mounted D2.2-C2 desktop and the UX correction. Apply them to assembled conversations wherever the shared surface appears. This amendment governs presentation and review only. It grants no implementation, provider, publication or delivery authority.

## Reading and writing surfaces

**Shared anchors.** Use the workspace content origin established by the surrounding desktop. The conversation heading, leading edge of the participant identity slot and outer leading edge of the composer share that origin. Align the participant name, message body and the start of the participant's activity region on the reading column after the identity gutter. Retain that column when an identity is repeated or absent. Align feedback with its owning composer edge or text inset. Use a shared inset for each intentional level, including lists, evidence and code. A responsive change may move the whole group together. Avoid additional per-row offsets from borders, padding, scrollbars or focus clearance.

**Stable composer.** Anchor the writing surface to the bottom of the available conversation pane, including when the thread is empty. Keep its bottom inset stable while composing, sending, waiting, working, responding, completing, interrupting and recovering. The transcript fills the remaining space above it and scrolls independently. A short thread leaves free space above the composer. A long thread cannot push it below the viewport. Grow a multiline editor upward to a bounded height, then scroll the editor internally. Preserve the caret, recipient, sharing scope and Send control. Allow controls to wrap at compact sizes. Keep a readable, scrollable transcript and visible keyboard focus even with enlarged text.

**Reading continuity.** When following the latest exchange, show a short completed reply in full if it fits. For a longer reply, reveal its opening once, including the speaker when space permits. If the first block itself overflows, show its start. Never jump straight to the conclusion or take keyboard focus. A person reading earlier material, selecting text or inspecting evidence takes priority over automatic following. Preserve their visible passage and offset, selection and active end, open evidence and individual code scroll positions across arrival and reflow. Re-anchor to the same content when wrapping changes. Keep the independent draft, editor selection and scroll intact. Apply the same protection to incremental responses wherever supported. This rule does not require an incremental rendering feature.

**Return to latest.** Offer an explicit, keyboard-reachable return only when there is later content out of view. Activation reaches the current end and restores following. Hide the action when already there. Claim new activity only for genuinely unseen arrival. Scrolling up, resizing and expanding old evidence can expose a return path without creating new activity. Keep the action clear of selectable content, focus indicators and controls.

**Feedback.** Keep draft feedback with the writing surface and execution evidence with its exchange. Retire routine save confirmations promptly. Avoid independent status rows, duplicate acknowledgements and repeated instructions. Make clear which draft or action a problem affects. Preserve consequential disclosure, uncertainty, failure, retained work and the available recovery action for as long as needed. Keep them readable, accessible and distinguishable from routine feedback. Reflow long notices inside available space without displacing the composer offscreen or obscuring the transcript.

**Vertical rhythm.** Use shared spacing roles for the gap between speakers, the closer relationship of a name to its message, the intervals within prose, lists and code, the proximity of actions to their content and the separation of the transcript from the writing surface. Give each gap one owner. Prevent first or last block margins and optional feedback from doubling gaps. Fit content by wrapping and redistributing available space. Preserve these relationships through text scaling, both appearances and changes of state.

## Execution activity is a separate decision

The owner rejected the current visual grouping of provider identity, “Message sent”, the disclosure indicator and Stop. UX owns its replacement. Neither C2 nor the comparison's proposed rendering is a visual precedent for that grouping. The shared column governs the outer activity region only. Its internal layout, glyphs, copy, styling and placement of controls remain outside this approval.

Keep the existing [activity obligations](workspace-refinements.md#show-observed-work), including truthful state, accessible intervention, independent drafting and reduced-motion clarity. Preserve predictable access to Stop across disclosure changes. Test the surrounding layout now with the available region collapsed and expanded. Record its internal presentation as pending separately. The new activity treatment can be reviewed later without holding the rest of this correction.

## Comparative acceptance

Extend [DC09](craftsmanship-addendum.md#using-the-checks-in-a-review) in the existing review record. Compare the approved relationships, the last mounted baseline and the revised mounted build at matched viewports and equivalent states. Label missing reference states and use the rule as the comparator. Preserve the prior capture when correcting a finding. Never substitute a prototype or a component score for independent inspection of the running desktop.

| Case | Sequence to capture | Required result |
|---|---|---|
| CC01 · DC-A05, DC-A06 | Empty thread, initial typing, multiline growth to overflow, then contraction | Shared origins and reading column persist. Only the editor grows upward. Controls and transcript stay usable. |
| CC02 · DC-A06, DC-A10 | Immediately after Send, waiting, confirmed execution with an independent draft, disclosure closed and open | Outgoing text appears once. Immediate input stays in the new draft. The composer’s bottom edge stays fixed as transcript length or disclosure changes. Transcript content may reflow. |
| CC03 · DC-A05, DC-A06 | Short reply, then a completed answer several viewports long with a heading, paragraphs, list and overflowing code | Show the short reply and the long answer's opening. Preserve hierarchy and spacing. Return reaches the end and disappears. |
| CC04 · DC-A07, DC-A10 | Read earlier text during execution, select a passage, expand evidence and scroll code. Complete a later reply, then resize. | Preserve the reading anchor, selection, expansion and code offsets. Test ordinary scrolling and reflow without incoming work for false new-activity claims. |
| CC05 · DC-A09, DC-A10 | Interrupt with a new draft, show an uncertain result, reconcile, then recover or reopen where supported | Distinguish draft persistence from execution. Keep material status and recovery accessible without duplicate labels or misleading success. |
| CC06 · DC-A05, DC-A10, DC-A11 | Compare the assembled sequence across appearances, full and compact desktop widths, enlarged text and reduced motion | No clipped focus, covered content, collapsed transcript or offscreen actions. The stationary presentation communicates the same information. |

Run CC01–CC05 in Midnight and Fieldnotes at full and compact widths. Include enlarged typography and reduced motion across the sequence, including their combination at the smallest supported size. Keep intermediate responsive widths from the [review brief](ux-review.md#evidence). Use 360 × 420 at 150% as a regression fixture for the observed collapse. Fixture dimensions do not prescribe layout constants or change supported sizes. Mark any unavailable state or interaction untested with a reason.

### Geometry and visual evidence

Record revision, surface, viewport, display scale, text scale, appearance, motion setting, content fixture and input method. Pair screenshots with measurements from the same state. Capture the transition as well as the settled result so a temporary jump cannot pass unnoticed.

- Relative to the same pane, record horizontal offsets for the heading, identity slot, name, prose, activity region, composer and feedback. Compare each against its declared shared origin or inset. Record gaps by spacing role, including the first and last formatted blocks.
- Record the distance from the pane's bottom to the composer's bottom. Compare before and after each transition at fixed viewport and settings. Hold draft height constant to isolate state changes. Check multiline growth separately. Record transcript height, editor overflow, visible controls and overlap.
- Record the first visible content anchor and its offset, answer opening visibility, selection endpoints, open evidence, code scroll offsets and return control state. Verify the result after activating return. Avoid retaining private content in measurements.
- Report expected relationship, measured change and explanation. Declare any rounding tolerance with units and scale before comparison. Unexplained drift, lost content or obstruction fails the affected case. A passing measurement never overrides an independent visual finding.

## Source and limits

The private comparison `Marlotte-Alignment.html` (SHA-256 `fed59752f71ca61d4c2ebed437ee47953236728602fe6ef80e27be0941088ea1`) shows drafting, waiting and arrival. The mounted C2 example moves the composer as history grows and opens a long answer partway through code. Use those failures for regression. The comparison's exact coordinates, dimensions, spacing values, labels, focus treatment and sample controls are illustrative. The owner-approved rules above are sufficient without access to the private file.

Retain the existing identity gutter and focus decisions, semantic tokens, customization and [precedence](authority.md#precedence). This amendment changes no frozen source, earlier ledger entry, disputed use or interaction authority.
