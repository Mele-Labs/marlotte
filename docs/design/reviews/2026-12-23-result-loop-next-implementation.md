# UX review: from a finished step to acceptance, implementation

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `implementation` |
| Owning Job | desktop/result-loop-next |
| Build | 9db8ba77, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the branch and the first review |

## Summary

Changes first, for one thing. The ordinary path is clear and quiet: what was made, what changed, what First mate checked, that nobody else has checked it, then a filled Accept beside Send back. All eleven earlier findings are resolved. But once a step is given out again, an older result keeps the same Accept.

## Verdict

Changes required

## Findings

### UXR-20261223-result-loop-next-1: Step page: an older result keeps a full Accept after the work moved on

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Step page |
| Issue | When a step was given out again before he accepted the older result, both results show a filled Accept. After he asked for "Leave drafts out", the page says "Sent back. The next result will show here", yet the only button accepts "It counts drafts too". When the next result comes, two filled Accepts are on the page. The Voyage lists "Review earlier work" first, with the filled Open. |
| Evidence | Step page with a second assignment sent back, then answered, and the Voyage, 1440 and 390, both themes. The reviewer recorded the second assignment on the test Engine |
| Authority | `docs/design/principles.md`, true state |
| User impact | He can accept the work he just asked to have changed, and accepted work can't be sent back. |
| Correction | Fold older results under the newest. Keep any Accept for them inside, plain, and list the newest first on the Voyage. |
| Acceptance criteria | A step page never shows more than one filled Accept, and it belongs to the newest result. |
| Design system gap | No |

### UXR-20261223-result-loop-next-2: Step page: the history tells itself twice and has two First results

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Step page |
| Issue | Once accepted work has changed again, the accepted result is folded at the top as "First result" and shown again in full at the foot. The real first result is there too, also called "First result". |
| Evidence | Claimed state, 1440 and 390, both themes |
| Authority | Editorial restraint amendment, repetition |
| User impact | He reads the same result twice and can't tell which came first. |
| Correction | One list in order, each result once. |
| Acceptance criteria | Each result appears once, and only the oldest is called First result. |
| Design system gap | No |

### UXR-20261223-result-loop-next-3: Step page: "Engineer says you accepted this" is lost among four sentences

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Step page |
| Issue | The line reads "Changed after you accepted it. Engineer says you accepted this. It's finished and waiting for you. Nobody else has checked it yet." It never says that Marlotte has no acceptance from him. |
| Evidence | Claimed state, 1440 and 390, both themes |
| Authority | `docs/design/principles.md`, true state |
| User impact | Two sentences say he accepted something, and mean different things. |
| Correction | Say "Engineer says you accepted this, but you haven't here. Accept it if you agree." Leave out the change line in this state. |
| Acceptance criteria | The line says whose claim it is and what he can do, in two sentences. |
| Design system gap | No |

### UXR-20261223-result-loop-next-4: Unsent card: neither button leads, and the page contradicts itself

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Unsent card |
| Issue | First mate hasn't started, so sending again fails, but Open First mate and Send to First mate look alike. The filled button on the page is Ask First mate for a plan. The sidebar says Needs you while the page says "Nothing needs you in this Voyage". |
| Evidence | Print the posters, 1440 and 390, both themes |
| Authority | UX review rubric, recovery |
| User impact | He may press Send again and get the same answer. |
| Correction | Fill Open First mate while it hasn't started, and Send once it has. Drop "Nothing needs you" while the card shows. |
| Acceptance criteria | One button on the card leads, and page and sidebar agree. |
| Design system gap | No |

### UXR-20261223-result-loop-next-5: Home: the lost answers row names no answer

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Home |
| Issue | "2 earlier answers may not have reached First mate" offers only Dismiss. It doesn't say which answers, or how to find out. |
| Evidence | Home row, alone and among seven, 1440 and 390, both themes, rendered with an invented host |
| Authority | UX review rubric, recovery |
| User impact | He can only dismiss a worry. |
| Correction | Name them, or let him open First mate from the row. |
| Acceptance criteria | From the row he can reach the answers or First mate. |
| Design system gap | No |

### UXR-20261223-result-loop-next-6: Send back: the missing words push the button away

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Send back |
| Issue | With an empty box, "Say what should change." appears between the box and the buttons and moves them down a line. That isn't confusing at 1440. At 390 the button is already half under the window's foot, and then leaves it. |
| Evidence | Empty Send back, 1440 and 390, both themes |
| Authority | UX review rubric, errors |
| User impact | On a narrow window the button disappears as he presses it. |
| Correction | Keep room for the line, and scroll the whole form into view when it opens. |
| Acceptance criteria | At 390 by 844 both buttons are in view before and after an empty press. |
| Design system gap | No |

## Art direction within DC09

No artwork changed in this build, so AD01 to AD08 were not tested.

## Craftsmanship checks

Pictures were taken from the app in a hidden window at 1440 by 900, 1024 by 768 and 390 by 844, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | not tested | Not kept | 1440, 390 | Both | Result | Not looked at on its own. |  |
| DC-A03 | not tested | Not kept | 1440, 390 | Both | Result | Not looked at on its own. |  |
| DC-A04 | not tested | Not kept | 1440, 390 | Both | Result | Not looked at on its own. |  |
| DC-A02 | not tested | Not kept | 1440, 390 | Both | Result | Not looked at on its own. |  |
| DC-A05 | fail | Not kept | 1440, 390 | Both | Result | Send back goes under the foot at 390. | Finding 6 |
| DC-A06 | fail | Not kept | 1440, 390 | Both | Result | The newest result leads, but an older one has the same button. | Finding 1 |
| DC-A07 | not tested | Not kept | 1440, 390 | Both | Result | Not looked at on its own. |  |
| DC-A08 | not tested | Not kept | 1440, 390 | Both | Result | Not looked at on its own. |  |
| DC-A09 | not tested | Not kept | 1440, 390 | Both | Result | Not looked at on its own. |  |
| DC-A10 | not tested | Not kept | 1440, 390 | Both | Result | Not looked at on its own. |  |
| DC-A11 | this review | Not kept | 1440, 390 | Both | Result |  |  |

Corrected 2026-12-24. DC-A01 held a remark about alignment, but it checks for decorative capitals and code type. DC-A03 held a remark about what is read first, which is DC-A06. DC-A03 checks crew portraits and status. DC-A04 held a remark about what fits at 390, which is DC-A05. DC-A04 checks questions and long answers. DC-A11 said not tested, though this review is that check. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: buttons, Needs you rows, the owner's bubble and the file changes view.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Earlier findings result-loop-1 to 11: 1 to 6 and 8 to 10 seen fixed in the pictures. For 4, a single status line still comes first, and Accept now leads. For 6, trying again now says when he tried; which button leads is finding 4 here, and the keyboard is held by the builder's test, not seen. 7 is held by the builder's test, which passed in this run. 11 was read in the source, not seen: the words now say "You accepted this" or "You sent this back" while it waits.
- "It was sent back" reads truly when nobody pressed it here, with the words below it.
- "Changed after you accepted it", with the old and the new words side by side, is clear in both themes and stacks well at 390.
- What is unsure: the page says that nobody else has checked the work. It has no place for a doubt the crew has, beyond the result's own words.
- Noise: a plan row still says "Assignment reported by First mate" and "Awaiting verification · Accepted by you" under "Accepted". The first two could go.
- Product terminology: no Job or Fleet.
- Editorial pass: the input shows none.
- First mate communication: the result card in conversation is short and has one button.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Pictures | |
| Widths | 1440, 1024 and 390 | Pictures | 1024 was taken but not judged closely |
| Interaction states | Result, empty and filled Send back, sent back, second result, accepted, changed, reworded, claimed, sent back elsewhere, not sent, replaced, lost answers | The real app in a hidden window, on a disposable Engine with an invented provider. Lost answers: staged page with an invented host | Dismiss wasn't proven |
| Assembled composition and long content | Home row among seven | Pictures | A long result |
| Visible copy | On those surfaces | Read | |
| Contrast | No | | Not measured |
| Keyboard and focus | The box takes the keyboard when Send back opens | The walk's own check | The rest |
| Browsers | Electron | | |
| Names and roles | No | | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | No | | Not tried |
| Builder's checks | acceptance.cjs 17 passed; sitting-press 211 and decide-press 70 passed | Run by the reviewer | The walk was the reviewer's own copy of conversation.cjs with extra pictures, stopped on request after the replaced answer. Its last parts didn't run, so it is not a pass |

The provider was a fake that follows a script, so a live crew's timing and words were not seen. The extra states were recorded on the test Engine by the reviewer.

## Engineering handoff

1. One filled Accept, for the newest result (1).
2. The rest in any order (2 to 6).

## Independence

A subagent of the coordinating session, with its own context. It ran the app itself. This is a second look, by the reviewer of the first.

## Resolution

