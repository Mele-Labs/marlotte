# UX review: what became of each message, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/slice-unsent |
| Build | 17e8edc4, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message and the [last record](2026-12-24-slice-unsent-implementation.md) |

## Summary

The five earlier findings are fixed. Remove and Undo keep the keyboard on the message, and three failed messages now look calm. "Can't tell" is plain and doesn't alarm. It doesn't yet say that sending again is safe, and Send again still loses the keyboard when words are waiting in the box.

## Verdict

Approved with nonblocking refinements

From the design side it can land. One of the branch's own tests fails on this commit and passes on the two before it (Validation coverage). The builder should settle that before landing. Nothing needs the owner.

## The last review's findings

| ID | Now | What I saw |
|---|---|---|
| UXR-20261224-slice-unsent-1 | Resolved | Return on Remove goes to that message's Undo, and Return again goes back to Remove, with and without words in the box |
| UXR-20261224-slice-unsent-2 | Resolved | With all three removed, the line still says to run `claude auth login`. Seen in the page check, not in the real app |
| UXR-20261224-slice-unsent-3 | Resolved | Three failures show one line, and it goes once a message gets through |
| UXR-20261224-slice-unsent-4 | Resolved | Remove and Undo are plain text. Send all 3 again is the one bordered button |
| UXR-20261224-slice-unsent-5 | Resolved | "Removed. First mate was told to leave it." |

## Does he know in one look?

| State | What it says | Has First mate got it? | What to do |
|---|---|---|---|
| Waiting | First mate reads this next | Clear: not yet | Nothing. See 9 for several |
| Unread | First mate hasn't read these. They go with your next message. | Clear: no | Clear |
| Not sent | Not sent. | Clear: no | Clear: Send again or Remove |
| Can't tell | Marlotte can't tell whether First mate has this. | Clear, and honest | Partly. See 7 |
| No answer | No answer. | Clear enough: it had it | Clear: Ask again |
| Removed | Removed. It won't go with your next message. | Clear, except after "can't tell". See 8 | Clear: Undo |
| Stopped | You stopped this turn | Clear | Nothing. What waited went next |

## Findings

### UXR-20261224-slice-unsent-6: Send again and Ask again lose the keyboard when there are words in the box

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Send again and Ask again by keyboard, with words in the message box |
| Issue | The keyboard ends up nowhere. The next Tab comes back to the same place in the conversation, which is why this isn't Major. Once, after Ask again, it landed in the box with the half-written words. A second Return there would send them, which is what the code sets out to prevent. |
| Evidence | Nowhere in 14 of 14 presses of Send again on an unread message and 24 of 24 of Ask again, in the real app. In the box once, and I couldn't make it happen again. With the box empty it goes to the box, as it should. In the source, `draw` gives the keyboard to the box without looking for words in it |
| Authority | ux-review.md, G: focus restoration |
| User impact | He presses Return and loses his place |
| Correction | With words in the box, put the keyboard on the message that was sent. Make `draw` keep the same guard as `reply` |
| Acceptance criteria | After Send again and Ask again, with words in the box, the keyboard is on that message, and a second Return sends nothing |
| Design system gap | No |

### UXR-20261224-slice-unsent-7: "Can't tell" doesn't say that sending again is safe

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | A message Marlotte can't tell about |
| Issue | The natural worry is that First mate does it twice. Marlotte already handles that: it tells First mate to check what is done first. The page doesn't say so. It also doesn't say that this one, unlike an unread one, won't go by itself. |
| Evidence | The app was killed with two messages waiting, then opened again, 1440 and 390, both themes. What First mate was given on Send again was read |
| Authority | ux-review.md, D: recovery |
| User impact | He hesitates, or thinks his next message carries it |
| Correction | "Marlotte can't tell whether First mate has this. Send it again, and First mate checks what's done first." With several, say the second sentence only under the last. "Ask again, and First mate looks at what's there first" already works this way |
| Acceptance criteria | The line says what Send again does |
| Design system gap | No |

### UXR-20261224-slice-unsent-8: Removing a "can't tell" message sounds surer than Marlotte is

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Remove on a message Marlotte can't tell about |
| Issue | "Removed. It won't go with your next message." is the line for a message First mate never had. Here First mate may have it, and may have acted on it. The doubt goes from the page the moment he presses Remove. |
| Evidence | Remove, then a later message, 1440 |
| Authority | AGENTS.md: show the true state |
| User impact | He may think it's as if he never sent it |
| Correction | "Removed. If First mate has it, your next message says to leave it." That is what happens |
| Acceptance criteria | The two kinds of removed message don't share a line until a later message has gone |
| Design system gap | No |

### UXR-20261224-slice-unsent-9: Two messages both say "First mate reads this next"

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Two or more waiting while First mate works |
| Issue | Only the first is next. |
| Evidence | Two sent during a long turn, 1440 |
| Authority | Editorial restraint amendment, repetition |
| User impact | Small |
| Correction | Say it once under the last: "First mate reads these next" |
| Acceptance criteria | One such line however many wait |
| Design system gap | No |

## Is it still calm?

Yes. Three unread messages take one bordered button and one line about signing in. Two "can't tell" messages each keep their own button, because each is his own choice. With an unanswered message above them that makes three bordered buttons, which is as many as I'd want.

## Art direction within DC09

No artwork changed.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: nothing new to compare | None seen | None |

## Craftsmanship checks

The commit's own app was run hidden, beside a disposable Engine, with a stand-in for Claude Code. This is not the packaged Mac app. Pictures are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | Conversation | 1440, 390 | Both | Small lines | | |
| DC-A02 | Pass | Conversation | 1440, 390 | Both | Bubbles and buttons | | |
| DC-A03 | Pass | Each state above | 1440, 390 | Both | States | 7 and 8 are refinements | |
| DC-A05 | Pass | Longest lines wrap | 390 | Both | Text | | |
| DC-A06 | Pass | Several at once | 1440, 390 | Both | Composition | | |
| DC-A10 | Fail | Send again, Ask again | 1440 | Midnight | Keyboard | 6 | Keep it on the message |
| DC-A04, DC-A07, DC-A08, DC-A09 | Not tested: not touched by this change | | | | | | |
| DC-A11 | This review | | | | | The one Major finding is fixed | |

## Shared component assessment

- Reused: the bubble, the small line and the button.
- Missing shared components: None.
- Bespoke where a shared one exists: None.

## Words and composition

- Product terminology: no wrong terms.
- Editorial quality: findings 7, 8 and 9.
- Visual composition: no findings.
- Interaction quality: finding 6.
- Editorial pass: the input doesn't say one was made.
- First mate communication: not applicable. These are Marlotte's words.

## Design decisions

- Existing approved requirements applied: show the true state; every control does what its name says.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | The real app | Two waiting messages, and Remove on a "can't tell" one, in one theme only |
| Widths | 1440 by 900, 390 by 844 | The same | Between them |
| Interaction states | Waiting, unread, not sent, can't tell, no answer, removed, told to leave it, stopped | The Engine paused, the app killed, sign-in failing | An action cut off by a kill, and "can't tell whether this was recorded" |
| Visible copy | All of those | Read | |
| Contrast | No | | Not measured. No colours were added |
| Keyboard and focus | Yes | Return on Remove, Undo, Send again and Ask again, with and without words | The focus ring, which a hidden window doesn't draw |
| Names and roles | No | | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | No | | Nothing new moves |

Tests run by the reviewer:

- `node workspace/tools/palette-press.cjs`: 62 checks pass, none fail.
- `node --test desktop/tests/own-session.cjs`: 64 pass, 2 fail, 1 skipped.
  - "with the disk full after Return, what says Not sent was not sent, before and after a restart" failed 9 times in 9 here, and passed once each on f4e46679 and 48935999. It expects the press to be kept as asked, and finds none kept. With that one line taken out of a temporary copy, the rest passes: the message shows once and the Engine has it once. So what he sees was right.
  - "each session's tools answer as its own role…" failed on a time limit, on this commit and on f4e46679. The Mac was very busy, and it passed in an earlier run. I read it as load, not this change.

## Engineering handoff

1. Settle the disk-full test before landing. If the press is rightly cleared now, say why in the test.
2. The keyboard after Send again and Ask again (6).
3. The words for "can't tell", before and after Remove (7, 8), and for several waiting (9).

## Independence

A subagent of the coordinating session, with its own context. It ran the app itself and changed nothing in the branch.

## Resolution

Findings 1 to 5 are resolved. 6 to 9 are open.
