# UX review: a turn cut off, and messages sent while signed out, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/slice-interrupted |
| Build | df5240ce, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message and the commit |

## Summary

Changes first, for one line. The new message and its button are clear. But right under it the conversation still says the change was made.

## Verdict

Changes required

## Findings

### UXR-20261224-slice-interrupted-1: A change that was cut off still reads as done

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | A change that was cut off still reads as done |
| Issue | The message says "A change to "Reminders" may be half made". The line under it says "Started the Voyage Reminders". After a real cut-off and a restart the action comes back with no result, no error and not running, and the page words that as done. The builder's own pictures show both lines together. |
| Evidence | The session host closed in the middle of `voyage_create` and opened again, and the list of lines read; the builder's pictures at both widths and themes |
| Authority | `docs/design/principles.md`, true state |
| User impact | The two lines contradict each other at the one moment he needs to know. He may think the Voyage is there and not ask again. |
| Correction | When an action has no result and isn't running, word it as unfinished: "Starting the Voyage Reminders", with "Cut off" where "Now" goes. `desktop/conversation-cards` uses the same rule and needs it too. |
| Acceptance criteria | After a change is cut off and Marlotte opens again, no line says "Started", "Wrote", "Made" or "Changed" for it. One that did finish still does. |
| Design system gap | No |

### UXR-20261224-slice-interrupted-2: Two Send again buttons, and the lower one sends both

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Two Send again buttons, and the lower one sends both |
| Issue | Each unread message has its own Send again. The upper one sends only its own. The lower one also sends the one above it, and doesn't say so. The line at the end, "then send these again", half says it. |
| Evidence | The builder's pictures; the order proved by the branch's own session test |
| Authority | `docs/design/principles.md`, every button does what it names |
| User impact | He would want both to go, in the order he said them, so what happens is right. The button just doesn't tell him, and the second one is one more thing to decide. |
| Correction | Keep "First mate hasn't read this." on each, and put one button under the last: "Send both again", or "Send all 3 again". |
| Acceptance criteria | With two unread messages there is one button. It names how many go, and both go in order. |
| Design system gap | No |

## Art direction within DC09

No artwork changed.

## Craftsmanship checks

The pictures are the builder's, from staged pages at 1440 by 900 and 390 by 844, in Midnight and Fieldnotes. The reviewer took none. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | pass | Not kept | 1440, 390 | Both | conversation | No decorative capitals or code type. |  |
| DC-A02 | not tested | Not kept | 1440, 390 | Both | conversation | Not looked at on its own. |  |
| DC-A03 | not tested | Not kept | 1440, 390 | Both | conversation | Not looked at on its own. |  |
| DC-A04 | not tested | Not kept | 1440, 390 | Both | conversation | Not looked at on its own. |  |
| DC-A05 | pass | Not kept | 1440, 390 | Both | conversation | The message wraps in full at 390. |  |
| DC-A06 | not tested | Not kept | 1440, 390 | Both | conversation | Not looked at on its own. |  |
| DC-A07 | not tested | Not kept | 1440, 390 | Both | conversation | Not looked at on its own. |  |
| DC-A08 | not tested | Not kept | 1440, 390 | Both | conversation | Not looked at on its own. |  |
| DC-A09 | not tested | Not kept | 1440, 390 | Both | conversation | Not looked at on its own. |  |
| DC-A10 | not tested | Not kept | 1440, 390 | Both | conversation | Not looked at on its own. |  |
| DC-A11 | this review | Not kept | 1440, 390 | Both | conversation |  |  |

Corrected 2026-12-24. DC-A11 said pass, but its pass condition is that Major findings are fixed or answered, and they are open. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: the message bubble, the small line and the button.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- The one message is good: it says what may have happened, that no answer came, and what pressing the button does. One button, one read.
- "Ask again" and "Send again" are two different things and each is the right word.
- "Claude Code couldn't sign in: your claude.ai login expired." shows once per message. Only the last says what to do, which is right.
- Product terminology: no Job or Fleet.
- Editorial pass: the input shows none.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | The builder's pictures | |
| Widths | 1440 and 390 | The builder's pictures | |
| Interaction states | Cut off mid-change, cut off after a finished change, signed out with several messages | The session host, run and read back | Pressed only by the tests, not by hand on the page |
| Visible copy | Both states | Read | |
| Contrast | No | | Not measured |
| Keyboard and focus | No | | Both are ordinary buttons |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | No | | Nothing new moves |
| Checks run by the reviewer | `own-session.cjs`: 56 passed, none failed, one skipped as it needs the real program | Run | `conversation.cjs` wasn't run here |

The lines in those pictures were typed in by the builder. The reviewer ran the real session host to see that the same lines come back.

## Engineering handoff

1. The cut-off line (1).
2. One button (2).

## Independence

A subagent of the coordinating session, with its own context. It ran the session host itself. The session host ran with a stand-in for Claude Code.

## Resolution

