# UX review: a cut-off action and unread messages, second look, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/slice-unsent |
| Build | f4e46679, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the first record (e6dfc2f4 on `review/slice-interrupted-ux`) and the author's four pictures |

## Summary

The words are right. A cut-off action reads as unfinished, one button says how many go, and Remove and Undo do what they say. The keyboard is the one real gap.

## Verdict

Changes required

One Major with a small fix. Nothing needs the owner.

## Findings

### UXR-20261224-slice-unsent-1: After Remove and Undo the keyboard leaves the message, and can end up nowhere

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Remove and Undo by keyboard |
| Issue | Pressing Remove puts the keyboard in the message box at the bottom, not on the Undo that has just appeared. Undo does the same. With words already in the message box, Remove leaves the keyboard nowhere, and Undo runs the same code: the next Tab starts from the top of the window. |
| Evidence | Remove pressed with Return, with the box empty and with "half a thought" in it, at both widths; Undo with it empty. In the source, `reply` won't focus a box that has words in it, and nothing else takes the keyboard |
| Authority | ux-review.md, G: focus restoration |
| User impact | To take back a slip he has to find his way up the conversation again |
| Correction | After Remove, focus that message's Undo. After Undo, focus its Remove. Neither needs the message box, so its guard against sending half-written words stays as it is |
| Acceptance criteria | Return on Remove, then Return again, puts the message back, with and without words in the box |
| Design system gap | No |

### UXR-20261224-slice-unsent-2: With every message removed, the way to sign in goes too

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Three removed |
| Issue | The last line then says only "Claude Code couldn't sign in: your claude.ai login expired." "Run claude auth login in Terminal" goes with the messages, though he is still signed out and his next message will fail. |
| Evidence | All three removed over the real session host, 1440 and 390 |
| Authority | ux-review.md, D: recovery |
| User impact | He is told what's wrong, and no longer how to fix it |
| Correction | Keep "Run claude auth login in Terminal." on the newest such line until something gets through, and leave out only the "then send…" part |
| Acceptance criteria | While signed out, the newest line always says what to run |
| Design system gap | No |

### UXR-20261224-slice-unsent-3: The same sign-in line stands three times, and stays after it's mended

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Three things wrong at once |
| Issue | "Claude Code couldn't sign in: your claude.ai login expired." comes under each message. Only the last helps. After all are sent, all three stay, and two of them stand together because the last message moves down. |
| Evidence | Three messages, then Send both again, 1440 and 390 |
| Authority | Editorial restraint amendment, repetition |
| User impact | The state looks worse than it is, and old trouble stays in the conversation |
| Correction | Show it once, under the newest message, while it's true. Once something gets through, leave one quiet line or none |
| Acceptance criteria | Three failures in a row show one sign-in line |
| Design system gap | No |

### UXR-20261224-slice-unsent-4: Remove is as strong as Send

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | Unread messages |
| Issue | Each unread message has a bordered button as large as Send all 3 again. With one cut-off action and three messages that's five boxes down the right side. |
| Evidence | 1440 and 390, both themes |
| Authority | ux-review.md, hierarchy |
| User impact | The one press that puts things right doesn't stand out |
| Correction | Draw Remove and Undo as plain text buttons with the same press area |
| Acceptance criteria | One bordered button for the unread messages |
| Design system gap | No |

### UXR-20261224-slice-unsent-5: "You chose not to send this again." can be shorter

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | A removed message, after a later one went |
| Issue | It is true, but a little pointed, and it sits forever under a message he no longer cares about. "Removed" was the word a moment before. |
| Evidence | Sent with one removed |
| Authority | Editorial restraint amendment |
| User impact | Small |
| Correction | "Removed. First mate was told to leave it.", which is also what happens, or only "Removed." |
| Acceptance criteria | The same word before and after |
| Design system gap | No |

## The first review's findings

| Finding | Now |
|---|---|
| UXR-20261224-slice-interrupted-1, a cut-off change read as done | Resolved. After a real cut-off and a new start: "Starting the Voyage Reminders", Cut off, agreeing with the message above it |
| UXR-20261224-slice-interrupted-2, two Send again buttons | Resolved. One button under the last: "Send again", "Send both again", "Send all 3 again". The number follows Remove and Undo at once, and the messages went in order |

## What was asked

- **Short?** Yes. The longest is "A change to “Reminders” may be half made, and this got no answer. Ask again, and First mate looks at what's there first.", and it earns its length.
- **True?** Yes, each one checked against what the session host did. A removed message stayed out of what First mate was asked, apart from a note not to act on it.
- **Calm with three things wrong?** The sentences are. The page is less so, because of the repeated sign-in line (3) and the row of boxes (4).
- **"Removed. It won't go with your next message."** Good: what happened and what follows. It ends when a later message goes, and Undo goes with it.

## Art direction within DC09

No artwork changed.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Not tested: nothing new to compare | None seen | None |

## Craftsmanship checks

The page was staged from the commit and run in a hidden browser, joined to the commit's own session host with a stand-in for Claude Code. This is not the packaged Mac app. Pictures are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | Conversation | 1440, 390 | Both | Small lines | | |
| DC-A02 | Pass | Conversation | 1440, 390 | Both | Bubbles and buttons | | |
| DC-A03 | Pass | Cut off, unread, removed, sent | 1440, 390 | Both | States | | |
| DC-A05 | Pass | The longest lines wrap | 390 | Both | Text | | |
| DC-A06 | Pass | Conversation | 1440, 390 | Both | Composition | 3 and 4 are refinements | |
| DC-A10 | Fail | Remove and Undo | 1440, 390 | Both | Keyboard | 1 | Keep it on the message |
| DC-A04, DC-A07, DC-A08, DC-A09 | Not tested: not touched by this change | | | | | | |
| DC-A11 | This review | | | | | | |

## Shared component assessment

- Reused: the bubble, the small line and the button.
- Missing shared components: None.
- Bespoke where a shared one exists: None.

## Words and composition

- Product terminology: no wrong terms.
- Editorial quality: findings 3 and 5.
- Visual composition: finding 4.
- Interaction quality: findings 1 and 2.
- Editorial pass: the input doesn't say one was made.
- First mate communication: not applicable. These are Marlotte's words, not First mate's.

## Design decisions

- Existing approved requirements applied: show the true state; every control does what its name says.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | Midnight at 1440 and Fieldnotes at 390, pressed, and the author's pictures of the same two | Fieldnotes at 1440 and Midnight at 390 |
| Widths | 1440 by 900, 390 by 844 | The same | Between them |
| Interaction states | A real cut-off, three unread, one removed, put back, all removed, sent with one left out | Pressed over the session host | Pictures or a command among the unread; quitting between Remove and Undo, which the branch's tests do |
| Visible copy | All of it | Read | |
| Contrast | No | | Not measured. No colours were added |
| Keyboard and focus | Yes | Return on Remove, Undo and Send | |
| Names and roles | No | | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | No | | Nothing new moves |

`desktop/tests/own-session.cjs` was run twice by the reviewer on a busy Mac. The first run had one failure and the second had none. The failing test is this commit's "one that failed while the next was already waiting…". Alone it failed 4 times in 6. It reads First mate's reply as soon as the turn ends, and the reply was seen to come 33 to 75 milliseconds later. That is the test's timing, not something a person would see. It should wait for the reply.

## Engineering handoff

1. Focus Undo after Remove, and Remove after Undo (1).
2. Keep what to run while he's signed out (2), and show it once (3).
3. The buttons' weight and the last sentence (4, 5).
4. Make the new test wait for the reply.

## Independence

A subagent of the coordinating session, with its own context. It ran the session host and the page itself.

## Resolution

None yet.
