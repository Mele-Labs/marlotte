# Discuss a decision or artifact where it appears

Proposed for component interchange v2, 22 Dec 2026. Design only. The [accepted interchange](../contracts/component-interchange.md) and [Needs you layout](../design/design-ledger.md#needs-you-top-band) stay unchanged.

## Needs you

On 23 Dec 2026 First mate read the owner's call for refinement as fewer words here. The desktop shows Discuss, and Dismiss in a menu. Discuss covers what Explain and Clarify did, by asking First mate: it opens their conversation about the item, ready to write in, and sends nothing until the owner does. It is left out where First mate can't be asked. First mate can bring in whoever raised the item; the rules below for writing to that person directly, and the table, are the earlier proposal.

Keep the question, options, draft and **Record answer** visible.

| Action | What happens |
|---|---|
| Explain | Show the available rationale, evidence and consequences for this revision. If missing, offer to ask First mate why. Opening it sends nothing. |
| Discuss | Open First mate's conversation with the item attached, ready for the owner's words. Nothing is sent until the owner sends it there. |
| Clarify | The same, with a request to reword the question or explain the result already written. |
| Dismiss | Collapse this item for me at this revision. Keep a visible pending row and Reopen. A new revision returns to attention. Never hide a blocker from the count, clear a request or change its deadline. |

Only **Record answer** submits the current decision through its own authorized operation. One exception, for First mate's quiz before a plan: **Next** submits that question's answer and **Finish** the last one, which says first that the answers become decisions. Discussion cannot approve, deny, execute or resolve anything. A stale answer stays a draft for comparison.

## One discussion across views

Offer **Discuss** on every interactive artifact and on addressable fragments such as a table row, a chart point or a quiz option. A conversation, saved Page, Voyage, Inbox or Sitting opens the same discussion for the same source revision, fragment and audience. Return to the invoking view and selection. A later revision links back to prior discussion without inheriting an answer.

Use the existing component registry. The trusted host binds the following context outside author-controlled content.

- **Source** includes Ship, source lineage, immutable revision and the originating Voyage when one exists. For live data pin the displayed data revision too.
- **Fragment** uses source `instance_id` and optional stable part ID or data key. Omit the fragment for the whole artifact. Resolve a Page copy through its saved mapping. Never guess from text, position or a matching ID in another document.
- **Origin** comes from authenticated authorship at that revision, including role, binding and epoch. Preserve the original attribution when a role changes hands. A component cannot select its recipient.
- **Audience** identifies the owner and one Ship role, the exact thread and the holder shown before Send. Show that future holders of the role may read its history. Keep private Page notes, unrelated messages and unselected material out of the preview and payload.

## When circumstances change

If the original holder has left, keep the draft and label the original author. Offer the current holder as a new recipient only after showing the change and getting an explicit choice. For an unknown author or vacant role, offer an authorized crew picker. Never silently route to First mate, a group or another Ship. If no safe destination exists, explain why and keep the draft local.

Recheck source access, placement, fragment, audience and sharing authority on Send. An unavailable revision, revoked access or changed target stops sending. Offer a fresh preview where possible. The recipient needs independent permission to open the source. A reference grants none.

For the [local pilot](../amendments/A-013-messaging-only-crew.md#three-operations), require an exact owner and role thread and a guarded post checking Ship, Voyage, binding and epoch at commit. Recover uncertain sends by checking the original receipt and key before any retry. Never fall back to ordinary posting. A source without a supported scope or durable fragment reference stays preview-only until an approved mapping exists. The [thread contract](../amendments/A-010-crew-messaging.md#threads-threads) has a closed reference set. This proposal adds no wire fields.

The host owns the composer and Send. Chat components interact locally, mods affect appearance only, and sandboxed plugins receive no thread access, credentials or send capability through these controls.

## Proof before adoption

Verify that two Page copies find the same original fragment after sorting, a revised quiz rejects an old answer, dismissal leaves a blocker pending, and replacement between preview and Send delivers nothing. Check revoked access, missing provenance, a lost reply, and a plugin attempting to supply its own audience. Verify keyboard return and draft preservation in each case.
