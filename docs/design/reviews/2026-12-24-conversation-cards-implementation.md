# UX review: Voyages, quizzes and plans in the conversation, implementation

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `implementation` |
| Owning Job | desktop/conversation-cards |
| Build | 69e4975c, on a clean copy |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message and the commit |

## Summary

Changes first, for two things. This is a big step: a goal now becomes a Voyage, a quiz and a plan he can approve, all in one conversation, and it reads well. But after his last answer the plan arrives out of sight, and at 1440 the Voyage card is the narrowest thing in the conversation.

## Verdict

Changes required

## Findings

### UXR-20261224-conversation-cards-1: The plan arrives out of sight, and so does the question at 390

| | |
|---|---|
| Kind | Interaction |
| Severity | Major |
| Surface | The plan arrives out of sight, and so does the question at 390 |
| Issue | After the last answer the conversation stops following. In the real app at 1440 the plan landed at 1196 pixels, with the message box at 796, and the page sat back at the top. Nothing says there is more below. What he sees is the quiz card saying "Your plan is ready" with a green "Read the plan", and that button leaves the conversation for the Voyage's page. At 390 it is the other way round: a two-line reply after the quiz pushes the question itself under First mate's name, so he sees choices with no question. |
| Evidence | The real app in a hidden window from goal to approval; the staged pages, both widths |
| Authority | The owner: "the building of a voyage is awful"; `docs/design/principles.md` |
| User impact | The approval that the whole conversation leads to is the one thing he doesn't see. |
| Correction | When the quiz is settled, follow the conversation again. When a quiz or a plan arrives, bring its heading to the top of the view, and let nothing said after it push that away. In the conversation, "Read the plan" goes to the plan card below. |
| Acceptance criteria | From a goal, by pointer and by keys, at 1440 and 390: the question's heading and later the plan's heading and first step are in view when they arrive, with nobody scrolling. |
| Design system gap | No |

### UXR-20261224-conversation-cards-2: At 1440 the Voyage card is the narrowest card in the conversation

| | |
|---|---|
| Kind | Composition |
| Severity | Major |
| Surface | At 1440 the Voyage card is the narrowest card in the conversation |
| Issue | It is Home's small tile: about 295 pixels wide in a 920 pixel column, with the name broken over two lines beside "Not started". The quiz and the plan under it are three times as wide. His goal, "Nobody forgets a class.", is on the Voyage's page but not on the card. At 390 the same card fills the width and looks right. |
| Evidence | 1440, both themes, staged and in the real app |
| Authority | The owner: "It started a voyage and didn't even show me a rich card" |
| User impact | It is a real card now, with its own scene, but at his window size it reads as a thumbnail and not as the thing that was just made. |
| Correction | Use Home's wide card, the one with the scene on the right and "Open Voyage", and put the goal under the name. |
| Acceptance criteria | At 1440 the card is as wide as the quiz and the plan, shows the goal, and the name fits on one line. |
| Design system gap | No |

### UXR-20261224-conversation-cards-3: His answers are shown twice

| | |
|---|---|
| Kind | Editorial |
| Severity | Minor |
| Surface | His answers are shown twice |
| Issue | The quiz card lists every answer. Right under it a message from him, "My answers for …", lists them all again. With three questions it fills most of the view, and it is what pushes the plan away. |
| Evidence | Staged and in the real app, both widths |
| Authority | `docs/design/editorial-restraint-amendment.md`, repetition |
| User impact | More to read, and nothing new in it. |
| Correction | Show that message as one line, "You answered 3 questions", that opens to what was sent. |
| Acceptance criteria | After a quiz each answer is on the page once. |
| Design system gap | No |

### UXR-20261224-conversation-cards-4: The quiz doesn't fold once the plan is there

| | |
|---|---|
| Kind | Composition |
| Severity | Minor |
| Surface | The quiz doesn't fold once the plan is there |
| Issue | An approved plan folds to one line. The settled quiz stays open above it with every answer, "Your plan is in the Voyage." and a green "Read the plan", also after he has approved it. |
| Evidence | Both widths, both themes |
| Authority | `docs/design/editorial-restraint-amendment.md` |
| User impact | A finished thing keeps the strongest button on the page. |
| Correction | Fold it as the plan does: "3 answers", opening to them with Change. No button once a plan is there. |
| Acceptance criteria | After approval the conversation has no green button left. |
| Design system gap | No |

### UXR-20261224-conversation-cards-5: The card says "Not started" after a step has started

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The card says "Not started" after a step has started |
| Issue | After approval the line says "Started Write the message" and the sidebar says "1 active". The Voyage card, and Home's, still say "Not started". It goes by whether a crew member has been given a step, and here none had. The stand-in marks a step as running without giving it to anyone. |
| Evidence | The real app with the stand-in |
| Authority | `docs/design/principles.md`, true state |
| User impact | Two answers to the same question in one conversation. |
| Correction | Call it Running once any step is running, as the sidebar does. |
| Acceptance criteria | With one step running, the card, Home and the sidebar say the same. |
| Design system gap | No |

### UXR-20261224-conversation-cards-6: A Voyage with no plan offers two ways to begin, and one while the plan is being written

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | A Voyage with no plan offers two ways to begin, and one while the plan is being written |
| Issue | "Ask for a quiz" and "Plan it with First mate" stand on the same page. While "First mate is writing the plan now." shows, the box above still offers a quiz "before it plans". "Plan it with First mate" opens the conversation with "Please propose a plan for this Voyage." in the box, the cursor in it and Send lit green. That is clear enough to send. But the button says it plans, and nothing has been asked until he presses again. Back on the Voyage it still says "There's no plan yet." |
| Evidence | 1440 and 390, by keyboard |
| Authority | `docs/design/principles.md`, every button does what it names |
| User impact | One more press than the button promises, and a choice he can't judge. |
| Correction | Send the request on the press. Leave out "Ask for a quiz" once a plan is asked for or being written. |
| Acceptance criteria | One press on "Plan it with First mate" shows the request as sent. While the plan is written, nothing else is offered. |
| Design system gap | No |

### UXR-20261224-conversation-cards-7: Four Voyage tabs break inside words at 390

| | |
|---|---|
| Kind | Composition |
| Severity | Minor |
| Surface | Four Voyage tabs break inside words at 390 |
| Issue | "Overvie/w", "Sittin/g", "Qui/z" and "Revie/w", in both themes. |
| Evidence | 390, both themes, a Voyage with a Sitting and a quiz |
| Authority | DC-A05 |
| User impact | It looks broken on a narrow window. |
| Correction | Until the new tabs land, under 48em: `white-space: nowrap` on the tabs, and hide their icons. The reviewer tried it. All four fit on one line and end at 298 of 390 pixels. |
| Acceptance criteria | At 390 all four words are whole and nothing overflows. |
| Design system gap | No |

## Art direction within DC09

No artwork changed.

## Craftsmanship checks

Pictures were taken from the staged pages in a hidden browser and from the real app in a hidden window, at 1440 by 900 and 390 by 844, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | pass | Not kept | 1440, 390 | Both | conversation, Voyage | No decorative capitals or code type. |  |
| DC-A02 | not tested | Not kept | 1440, 390 | Both | conversation, Voyage | Not looked at on its own. |  |
| DC-A03 | not tested | Not kept | 1440, 390 | Both | conversation, Voyage | Not looked at on its own. |  |
| DC-A04 | fail | Not kept | 1440, 390 | Both | conversation, Voyage | At 390 a short reply pushes the question out of view, finding 1. |  |
| DC-A05 | fail | Not kept | 1440, 390 | Both | conversation, Voyage | The tabs at 390, finding 7. |  |
| DC-A06 | fail | Not kept | 1440, 390 | Both | conversation, Voyage | Answers repeated and the settled quiz left open, findings 3 and 4. |  |
| DC-A07 | not tested | Not kept | 1440, 390 | Both | conversation, Voyage | Not looked at on its own. |  |
| DC-A08 | not tested | Not kept | 1440, 390 | Both | conversation, Voyage | Not looked at on its own. |  |
| DC-A09 | not tested | Not kept | 1440, 390 | Both | conversation, Voyage | Not looked at on its own. |  |
| DC-A10 | pass | Not kept | 1440, 390 | Both | conversation, Voyage | Both themes, by keyboard and with Reduce Motion. |  |
| DC-A11 | this review | Not kept | 1440, 390 | Both | conversation, Voyage |  |  |

Corrected 2026-12-24. DC-A11 said pass, but its pass condition is that Major findings are fixed or answered, and they are open. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: Home's Voyage tile, the quiz, the plan approval and the Page card.
- Missing shared components: none.
- Bespoke where a shared one exists: none seen.

## Words and composition

- Quiz: the owner's complaint is answered. The question is the heading, the reason is under it, each choice has its own box with its meaning on a second line, and "Why First mate recommends this" stands apart. The same holds on Home, on the Voyage and in the Sitting.
- Plan: "Plan for …" names what is approved. Each step has its result and who does it. "Nothing has started. Approve starts step 1, Write the message. Design does it." says exactly what the press does. A skipped question is named there too.
- After approval the plan folds to "Approved · 2 steps" and opens again to the same steps, with who does each and its Page. Nothing he would want later is lost.
- Tool lines are quiet and in plain words. Only hidden housekeeping leaves no line, and First mate still says "Working". A line for an action that was cut off reads as done. That is a finding in the review of `df5240ce` and applies here.
- "Read the plan's Page" and the Page's own card open the same Page. Harmless.
- Product terminology: no Job or Fleet.
- Editorial pass: the input shows none.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | Pictures, each at both widths | |
| Widths | 1440 and 390 | Pictures | |
| Interaction states | Looking, starting, made, asked, answered, skipped, plan, change, approved, withdrawn, closed, gone, Engine away, no plan, writing a plan | Pressed and pictured | |
| Long content | Partly | A four-line reply after a quiz | A plan with many steps |
| Visible copy | On those surfaces | Read | |
| Contrast | No | | Not measured |
| Keyboard and focus | Answer with Space and ⌘↵, approve and "Plan it" with Return | Keys | A full tab order |
| Names and roles | No | | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Not tried |
| Reduce Motion | Yes | The staged walk ran with it on | |
| Checks run by the reviewer | `cards-press.cjs`: 139 of 139 passed. The reviewer's own walks, staged and in the real app | Run | `conversation.cjs`, `planning.cjs` and `mission-press.cjs` weren't run |

The app ran beside a disposable Engine with a stand-in for Claude Code, so no provider was called. What the stand-in says is not what a live First mate would say.

## Engineering handoff

1. What is in view when a quiz or a plan arrives (1).
2. The Voyage card at 1440 (2).
3. The repeated answers (3) and the quiz that stays open (4).
4. The state (5), the Voyage with no plan (6) and the tabs (7).

## Independence

A subagent of the coordinating session, with its own context. It ran and pressed the app itself. The Engine and bridge were built from an earlier commit with the same Engine crates.

## Resolution

