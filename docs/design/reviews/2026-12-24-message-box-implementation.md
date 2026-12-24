# UX review: message box, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | The composer build |
| Build | `desktop/composer`, `3f20fb3f` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message. Design: `docs/design/message-composer/` on `design/message-composer` |

## Summary

One box is the right direction, and most of it is good: quiet at rest, the model by its real name, waiting messages in sight, and Home's line opening in place with the words intact. The state that matters most, being asked, is where it fails. Answers in progress can be lost, the keyboard misfires, and a permission request isn't plain about what has happened or what a press allows.

## Verdict

Changes required

One Blocking and seven Major findings. The owner hasn't formally chosen One box among the three directions. On its merits I would keep it: it is the calmest at rest and works in the narrow panel.

## Findings

### UXR-20261224-message-box-1: Words typed into an answer are lost when anything else changes

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Message box, `[data-own-box]` |
| Issue | A reply or choice in the asking box lives only in the drawn page. A second request arriving redraws the box, and the typed words and the chosen option are gone with no notice. The same happens to a reply when the request is withdrawn, and to an own-words answer after Next then Back. An option whose name has a comma isn't restored by Back either. |
| Evidence | Pressed: typed “Only run the two harbors, please”, a second permission arrived, the field was empty (`p-typed`, `p-second`). Question: option 1 and own words both gone. Withdrawn: gone. Back: own words gone and Answer off. `workspace/browser/own-session.ts`: `put(askBox, …)` in `asks` and `step`, whose markup changes with “1 of N”; `was.split(', ')`. |
| Authority | `principles.md`, Themes and assets and Human-centered agent activity (drafts survive); the review’s own test, that words being written are safe |
| User impact | Crew members ask for several things at once as a matter of course, so this will happen while the owner is typing. He writes the correction twice, or doesn’t notice and presses Allow. |
| Correction | Hold each request’s reply, choices and own-words text by its id and question, outside the markup, and restore them after every redraw. When a request is withdrawn with words in it, move them into the message box. |
| Acceptance criteria | Typed words and choices survive a second request arriving, Next and Back, and a withdrawal. A press check covers each. |
| Design system gap | No |

### UXR-20261224-message-box-2: Return after a number undoes the choice

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Message box, `[data-own-box]` |
| Issue | Pressing 2 chooses an option and moves the keyboard onto it. Return then presses the option again and unchooses it, though the Answer button’s tip says ↵. A single choice can be unchosen at all, which a radio never does. |
| Evidence | Pressed 2, then Return: both options unchecked, nothing sent (`q-num-return`). `pickOne` toggles for `role=radio`; Return outside the reply field isn’t handled. |
| Authority | `principles.md`, Native craftsmanship (strong keyboard support, predictable) |
| User impact | The quickest way to answer does nothing and hides that it did nothing. |
| Correction | Return on a chosen option answers. Pressing a chosen radio keeps it. Space still chooses. |
| Acceptance criteria | 2, Return answers a one-question request and moves to the next of several. |
| Design system gap | No |

### UXR-20261224-message-box-3: + writes into the hidden message while something is asked

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Message box, `[data-own-box]` |
| Issue | While a question or request has the box, + still works on the message behind it. It adds “@” to those words, opens the suggestions over the request, and Escape doesn’t close them, because the keyboard stays on +. The line above says those words are kept. |
| Evidence | Draft “Half a thought” became “Half a thought @” (`p-add`). `action === 'add'` has no check for `asked`. |
| Authority | `principles.md`, Human-centered agent activity; editorial amendment §15 |
| User impact | The message he was told is safe has changed when it comes back, and a list he can’t dismiss covers the conversation. |
| Correction | Hide + while something is asked. The model and permission buttons can stay. |
| Acceptance criteria | No + in the box while asked, and the message is byte for byte the same afterwards. |
| Design system gap | No |

### UXR-20261224-message-box-4: Escape in a reply stops all the work and drops the words

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Message box, `[data-own-box]` |
| Issue | Typing what to do instead and pressing Escape stops the whole turn, withdraws the request and discards the reply. Nothing there says so: the Stop tip is on another control. |
| Evidence | `act: stop` sent from the reply field, request shown as “No longer needed”, box empty (`p-esc`). |
| Authority | `principles.md`, Accessibility and Native craftsmanship; UXR 1 above |
| User impact | Escape usually means “leave this field”. Here it costs the turn and the words. |
| Correction | In the reply field the first Escape leaves the field and keeps the words. Escape from the request itself, or a second press, may stop. |
| Acceptance criteria | One Escape while typing a reply sends nothing and loses nothing. |
| Design system gap | No |

### UXR-20261224-message-box-5: Stop’s tip says esc where esc does something else

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Message box, `[data-own-box]` |
| Issue | With the conversation open on Home, or beside a Voyage, Escape closes the conversation and the work goes on. The Stop button there still says “Stop esc”. |
| Evidence | Home: tip in `home-stop-tip`; Escape pressed while working closed the conversation and no stop was sent. The same branch covers `beside` in `own-session.ts`. |
| Authority | `DECISIONS.md`, Every control does what its name says; `principles.md`, truthful states |
| User impact | He presses Escape to stop something, the conversation disappears, and it looks stopped. It isn’t. |
| Correction | Name the shortcut only where it works: leave “esc” out of the tip in those two views, or give Stop a shortcut that works in all of them. |
| Acceptance criteria | In every view, the shortcut in the tip does what the tip says. |
| Design system gap | No |

### UXR-20261224-message-box-6: A request says it is already running, and says the command twice

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Message box, `[data-own-box]` |
| Issue | A command without a description is headed “Running rm -rf build …” while it waits for permission, above the same command in full. An edit is headed “Editing …”. |
| Evidence | `perm-long`, `perm-edit`. `toolLine` uses the running words when `ask.state` is waiting. |
| Authority | Editorial amendment §2 and §11 (say a fact once); `principles.md`, do not claim states not supported by evidence |
| User impact | The one moment he must know nothing has happened yet, the heading says it has. |
| Correction | Head a waiting request with what it wants: “Run this command?”, “Edit harbor-time-zones.ts?”. Show the command once, in the block. |
| Acceptance criteria | No waiting request uses “Running” or “Editing”, and no command appears twice. |
| Design system gap | No |

### UXR-20261224-message-box-7: Always allow doesn’t say what it allows, and can be cut off

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Message box, `[data-own-box]` |
| Issue | The button carries Claude Code’s own rule, “Always allow Bash(npm test *)”. It doesn’t say in plain words what that covers, or where and for how long it holds. At 390 a long one is cut in the middle, with the rest only in a tooltip. |
| Evidence | `permission`, `perm-long` at 390: “Always allow Bash(rm -rf build), Bash(git push --”. `always()` in `desktop/own-session.cjs`; `[data-own-answers] button` clips. |
| Authority | DC03 (no consent text clipped); `first-mate-communication.md` (what approval allows, no internal identifiers); editorial amendment §16 |
| User impact | This is the one press here that lasts, and he can’t tell what he is agreeing to. |
| Correction | Say the scope on the button in words, such as “Always allow npm test”, with a line under the buttons naming the exact rule and where it is kept, from the suggestion’s own destination. Let it wrap. For several rules, “Always allow these 3” and list them. |
| Acceptance criteria | The whole of what is allowed, and for how long, can be read at 390 without pointing. |
| Design system gap | Possible: unclear lasting permission was found before in UXR-20261217-crew-always-4 and -10 |

### UXR-20261224-message-box-8: Never asks looks the same as Asks only if risky

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Message box, `[data-own-box]` |
| Issue | Three settings share one shield: Asks only if risky, Never asks, and Refuses what you haven’t allowed. The row shows only the icon. |
| Evidence | `modes-all`. `MODES` in `components/own-session.ts`. |
| Authority | `principles.md`, Accessibility (non-color state distinctions); the message composer design: the icon shows what First mate does without asking |
| User impact | With no words on the row, the least safe setting and a careful one can’t be told apart. |
| Correction | Give Never asks and Refuses their own icons. Show the words “Never asks” on the row for that one setting. |
| Acceptance criteria | Each setting has its own icon, and Never asks is readable without pointing. |
| Design system gap | No |

### UXR-20261224-message-box-9: The box repeats what the page already says

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Message box, `[data-own-box]` |
| Issue | While working, the same sentence is the last line of the conversation and the top of the box, under a header that says Working. While asking, “First mate is waiting for you” sits above the question and under “Needs your answer”. |
| Evidence | `working`, `waiting`, `question`, `permission` at both widths. The line costs 53 points; at 390 with four waiting messages the request starts two thirds down (`queue-asked`). |
| Authority | Editorial amendment §11 |
| User impact | The busiest state is the least calm. |
| Correction | While asking, drop the waiting line and put Stop on the question’s own row. While working, keep the line in the box and leave the header at its name on the full page. Fold more than two waiting messages to “4 waiting”. |
| Acceptance criteria | One sentence says what it is doing or waiting for. |
| Design system gap | No |

### UXR-20261224-message-box-10: Stop looks like an empty checkbox

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Message box, `[data-own-box]` |
| Issue | The Stop icon is a small outlined square, ten points across, with no edge of its own, at the far end of a wide row. |
| Evidence | `working`, `home-stop-tip`. |
| Authority | `principles.md`, Native craftsmanship |
| User impact | The one icon he needs in a hurry is the hardest to recognise. |
| Correction | Use a filled square, larger, in the normal text colour. |
| Acceptance criteria | Stop is recognisable without its tip in both themes. |
| Design system gap | No |

### UXR-20261224-message-box-11: A waiting message can’t be read in full

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Message box, `[data-own-box]` |
| Issue | A waiting message is one cut-off line, with no way to see the rest by pointer or keyboard. A request’s line in the box is cut the same way at 390. |
| Evidence | `queue-long`, `queue-asked`. No `title`, no press. |
| Authority | DC03, DC-A05 (full secondary text accessible); `DECISIONS.md`, first session: a name that is cut off shows in full when pointed at |
| User impact | Send now or Remove is a guess when several start alike. |
| Correction | Wrap to two lines, and press the message to see it all. |
| Acceptance criteria | The whole message is reachable by pointer and keyboard. |
| Design system gap | No |

### UXR-20261224-message-box-12: First mate’s open line covers the Ship’s name

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Message box, `[data-own-box]` |
| Issue | Pointed at, focused or open, the line’s background covers the tail of the “p” in the Ship’s name. |
| Evidence | `home-open`, `home-ten`, `home-foot-perm`, both themes. |
| Authority | DC02, DC-A05 (nothing overlapped) |
| User impact | It is the first thing on Home, and it looks broken after every press. |
| Correction | Move the line down by the overlap, or draw its background below the heading. |
| Acceptance criteria | No part of the heading is covered in any state. |
| Design system gap | No |

## Art direction within DC09

No artwork is added or changed. AD01 to AD08 not tested for that reason. Where the open line meets the Ship's name on Home is finding 12.

## Craftsmanship checks

Run on the staged desktop renderer in headless Chromium, not the packaged app.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | `ready`, `models`, `permission` | 1440, 390 | Both | Box, menus | Monospace only in commands and paths | None |
| DC-A02 | Not tested | | | | | Navigation isn't changed | |
| DC-A03 | Pass, in part | `working`, `question` | 1440, 390 | Both | Header and working line | Portrait whole, state truthful. Home's line kept “Available” because the stand-in crew doesn't change | |
| DC-A04 | Fail | `p-typed`, `p-second`, `q-num-return` | 1440 | Fieldnotes | Asking box | 1, 2. Questions and options wrap in full | 1, 2 |
| DC-A05 | Fail | `perm-long`, `queue-long`, `home-ten` | 390, 1440 | Both | Always allow, waiting messages, Home | 7, 11, 12 | 7, 11, 12 |
| DC-A06 | Fail | `working`, `question` | 1440, 390 | Both | Working line | 9 | 9 |
| DC-A07 | Not tested | | | | | No workspace blocks here | |
| DC-A08 | Not tested | | | | | No consultation or review here | |
| DC-A09 | Not tested | | | | | No review or revision here | |
| DC-A10 | Fail | `p-esc`, `home-stop-tip`, `tip-mode`, `focus-1` | 1440 | Both | Keyboard | 2, 4, 5. Focus ring, focus return from menus and reduced motion pass | 2, 4, 5 |
| DC-A11 | Fail | All | 1440, 390 | Both | All | This review | Retest after fixes |

CC01 to CC06 not tested: no baseline captures or packaged app were supplied.

## Shared component assessment

- Reused: the block menu, icon buttons, the suggestion list, message markup, colours and type.
- Missing shared components: none.
- Bespoke where a shared one exists: the tip drawn by `data-tip` is new. Other icon buttons in the same view, the header's and the pieces' Remove, still use the Mac's own `title`. Settle on one.

## Words and composition

- Product terminology: passes. Voyage, Page, Ship and First mate are used correctly. Claude Code's own rule syntax reaches a button (7).
- Editorial quality: names and menu text are short and plain. “Asks only if risky, Claude Code decides what counts as risky” is honest. Repetition is finding 9.
- Visual composition: calm at rest and with ten messages. The asking state is heavier than it needs to be.
- Interaction quality: menus, Option-M, Option-P, focus return, waiting messages, pieces and unsent words work well. Answering doesn't (1 to 5).
- Editorial pass: the input shows none.
- First mate communication: a request doesn't say what a lasting approval allows (7), and says work is under way when it isn't (6).

## Design decisions

- Existing approved requirements applied: icons in place of most words; talking from First mate's line; one box in every place.
- Proposed refinements (not approved until the owner says so): none beyond the findings.
- New decisions needing the owner's approval: the choice of One box is still his. It doesn't block these fixes.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Midnight and Fieldnotes renders | Not every state of my own in both |
| Widths | 1440, 390 | Renders | 1024 and 768 |
| Interaction states | Rest, working, waiting, stopped, question, permission, plan, pieces, failures, no folder, no sign-in | Real presses against a stand-in First mate | Live Claude Code, a real pasted picture, dropped files |
| Assembled composition and long content | Yes | Ten messages, a six-line message, long command, long edit, four waiting messages | |
| Visible copy | Yes | Read in the renders and text dumps | The notices for each start failure were read in the source only, except sign-in |
| Contrast | Yes | Computed: words 5.69 or more, box edge 3.02 (Midnight) and 3.75 (Fieldnotes) | |
| Keyboard and focus | Yes | Tab order, menus, Escape, Return, numbers | |
| Names and roles | In part | Names and roles read from the page | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried here |
| Reduce Motion | Yes | The tip's arrival is off | |

Sizes: every button in the box is at least 44 by 44 at both widths. The builder's own press check, run again by me on a fresh stage of this commit: 200 of 200 passed.

A Voyage was judged with the conversation opened beside it. The conversation as part of the Voyage's page is built on `desktop/voyage-blocks` and isn't in this commit.

Left out as asked: “What First mate may do”, and the Voyage, quiz, plan and Page cards.

## Engineering handoff

1. Hold answers in progress outside the drawn page (1). It also settles part of 4.
2. Fix the keys: Return, Escape, the Stop tip, and hide + while asked (2 to 5).
3. Rewrite the request's heading and lasting permission (6, 7).
4. Give each setting its own icon (8).
5. The Minor ones (9 to 12).
6. Add a press check for each of 1 to 5.

Pictures: `/private/tmp/claude-501/s/949202142160/scratchpad/ux-composer/shots/` and `…/builder/`, not kept in the repository.

## Independence

A subagent with its own context, given the build, the design and the owner's words. It read the implementer's commit message and code, not its reasoning.

## Resolution

Not yet filled in.
