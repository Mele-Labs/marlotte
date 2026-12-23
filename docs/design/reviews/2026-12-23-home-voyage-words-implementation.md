# UX review: words on Home and the Voyage page, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | The desktop/mission-press builder |
| Build | `desktop/mission-press`, `0de55a1c`. The corrections have not been rechecked by the reviewer |
| Reviewer | An independent UX review, sent on by the coordinating session. The builder filed this record from that message; the reviewer did not write it |
| Input | The coordinator's message, outside the repository |

## Summary

The holder's portrait on Home's steps, "reported done" and the phone's single plan tally are right. Two wordings disagreed with the ledger. Both are corrected.

## Verdict

Changes required, on `0de55a1c`.

## Findings

The message gave no severities or kinds; those below are the builder's.

### UXR-20261223-home-voyage-words-1: A held step reads both On hold and Paused

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Home, Voyage overview |
| Issue | One held step read "On hold" in one place and "Paused" in another. "No reason recorded" depended on the step's outcome, which is not a reason. |
| Evidence | `pausedBy` in `workspace/components/journal.ts`; `workspace/tools/mission-press.cjs` had been changed to expect "Paused" |
| Authority | Ledger `status-glyphs`: On hold |
| User impact | Two words for one state read as two states, and the note claimed something the record doesn't say. |
| Correction | Home says the role, then "On hold". Under the Voyage's "On hold" heading a step adds only its role, or nothing. "No reason recorded" is gone. |
| Acceptance criteria | `mission-press.cjs`, Hold explanations: the words on Home and under the Voyage's heading |
| Design system gap | No |

### UXR-20261223-home-voyage-words-2: An open question sits under Submitted for review

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Voyage overview, read only |
| Issue | When nothing can be answered here, the list was headed "Submitted for review", open questions included. The check passed with that heading. |
| Evidence | `needsYou` in `workspace/components/journal.ts` |
| Authority | Ledger `voyage-overview-briefing`: the Voyage page has Home's rows |
| User impact | A question reads as finished work. |
| Correction | Home's headings: "Pending work" from a complete read, "Previous updates" otherwise. A question's note starts with "Decision requested". One list, oldest first. |
| Acceptance criteria | `mission-press.cjs`, Voyage briefing, asserts both headings; so do `desktop/tests/sitting.cjs` and `journal.cjs` for "Pending work" |
| Design system gap | No |

## Art direction within DC09

No art is affected.

## Craftsmanship checks

Not tested as DC-A rows. The relayed message gave no results for them.

## Shared component assessment

- Reused: Home's wait headings on the Voyage page.
- Missing shared components: None reported.
- Bespoke where a shared one exists: None reported.

## Words and composition

- Product terminology: None reported.
- Editorial quality: findings 1 and 2.
- Visual composition: None reported.
- Interaction quality: None reported.
- Editorial pass: not shown.
- First mate communication: not applicable.

## Design decisions

- Existing approved requirements applied: `status-glyphs`, `voyage-overview-briefing`.
- Proposed refinements: None.
- New decisions needing the owner's approval: None.

## Validation coverage

This is the builder's own coverage, except the "Not checked" items the message named.

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight at 390, Fieldnotes at 1440 | `mission-press.cjs` pictures | The other pairings: no picture was looked at |
| Widths | 390 and 1440 | `mission-press.cjs` | |
| Interaction states | Read only, incomplete read, held, answerable | `mission-press.cjs` | Hover: not tested |
| Assembled composition and long content | A plan of eight steps | `mission-press.cjs` | |
| Visible copy | The headings and notes above | Pictures and tests | |
| Contrast | None | | No colour changed |
| Keyboard and focus | None for this change | | Focus: not tested |
| Names and roles | None | | Not tested |
| Screen reader | None | | Not tested |
| Text scaling | None | | True text scaling not tested |
| Reduce Motion | None | | No motion changed |
| Packaged app | None | | Not tested: staged pages in headless Chromium only |

## Engineering handoff

None. A recheck of the corrections is the coordinator's to ask for.

## Independence

The reviewer was independent of the builder. The builder never saw the reviewer's own report, only the coordinator's message.

## Resolution

Findings 1 and 2 are resolved in the commit that adds this record.
