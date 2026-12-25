# UX review: tool calls in a conversation, proposal

| | |
|---|---|
| Date | 2026-12-24 |
| Stage | `proposal` |
| Owning Job | Branch `design/tool-calls` |
| Build | `design/tool-calls`, `docs/design/tool-calls/index.html`: ef7acd46 first, 4709f929 for the second look |
| Reviewer | Independent `ux-reviewer` subagent |
| Input | The dispatching brief, and `docs/design/tool-calls/README.md` |

## Summary

This is the right direction and a clear step up: one calm card, First mate's own words as headings, and a trail that makes 130 actions readable and reachable. At real speed it feels alive without fuss. It isn't ready to build from: the page jumps at the end of a turn, Stop hides what it cut off, and the trail and group names fail in Fieldnotes and in narrow or enlarged text.

## Verdict

Changes required at 4709f929, since made (see [Resolution](#resolution)). After the second look, one Major was left, in the prototype's page rather than the card, with two Minors ([second look](#second-look-4709f929)). The first look's text below is kept as it was written.

## Findings

### UXR-20261224-toolcalls-1: The page moves up 245 px under what is being read when the turn ends

| | |
|---|---|
| Kind | Quality |
| Severity | Blocking |
| Surface | Work card, closing |
| Issue | The live part of the card collapses above whatever is open or being read. Only a pointer resting on the card holds it. A person with a group open and the pointer elsewhere, or reading by keyboard, loses their place. The pointer case is not safe either: the answer arrives under the held card, and moving the pointer down to it closes the card and pulls the answer up as reading starts. |
| Evidence | Measured at 1440 x 900, `go=ask`, Allow once, open the count, open group 5, pointer in the left strip, let it end: group 5 goes from y 595 to 350 with scroll at 0. End frames taken at 1x show the answer rising after the pointer leaves the card. |
| Authority | Owner decision in the input: the page must not jump under what is being read. `conversation-composition.md`, Geometry and visual evidence (unexplained drift fails); CC04. Step 1. |
| User impact | It happens at the end of every long turn, at the moment people read most. |
| Correction | Hold what is being read in place. While the list is open, or focus is in the card, adjust the scroll by the height removed, or leave the live part standing until the list is closed. When it was held under the pointer and the answer has arrived, don't close on pointer leave. Close it when it is off screen, or at the next message or press. |
| Acceptance criteria | With a group open, and again with the pointer moved from the card to the answer, the first visible line keeps its y within 1 px through the end of the turn, with motion on and reduced. `check.cjs` measures both. |
| Design system gap | No |

### UXR-20261224-toolcalls-2: Stopping doesn't say which command was cut off, or that crew were stopped

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Work card, Stopped |
| Issue | The stopped card lists a web page that failed and a refusal from minutes earlier, and nothing about what Stop interrupted. The cut test run and the Engineer are only two hollow marks in the trail. Opened, their groups have no word for it either. After a restart, the same two lines are listed properly. |
| Evidence | `go=lookout`, press Stop: the text is "Stopped after 3:36", the forum page, the refusal, "Changed 21 files". `said()` and `troubles()` in `src/card.js` leave out the `cut` state. |
| Authority | `principles.md`, Human-centered agent activity (Cancellation); `ux-review.md`, D. Step 1. |
| User impact | A half-run build, commit or migration is the first thing someone needs to know after Stop. |
| Correction | List what was cut off first, as the restart state does: "Run every chart test, Cut off" and "Engineer was on: Carry a download on from where it was, Cut off". Add "1 cut off" to the group's line. |
| Acceptance criteria | After Stop with a command and a crew member running, both are named beside the count without opening anything, and their groups say so. |
| Design system gap | No |

### UXR-20261224-toolcalls-3: In Fieldnotes the lit marks almost disappear

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Trail |
| Issue | The mark for what is running is 1.41:1 against the card, and the one waiting on the person 2.13:1. Finished marks are 1.91:1 in Fieldnotes and 2.34:1 in Midnight. The most important marks are the faintest in Fieldnotes. Failed marks are fine at 5.31:1. A failure later put right differs from a finished mark by only 1.35:1 to 1.49:1, so it reads as red mostly by its height. |
| Evidence | Computed from the rendered colors at `go=ask`, both themes. See the Fieldnotes render of `go=test`. |
| Authority | `runtime-themes.md`, required non-text indicators at 3:1. Step 1. |
| User impact | In the light theme the trail doesn't show at a glance what is running or waiting. |
| Correction | Give running and waiting marks an edge in the theme's own `--lamp-frame` and `--lamp-call-edge`, which exist for this, keeping the warm fill. Darken finished marks to 3:1 on the card and the canvas. Put a small notch or outline on a mended failure so it isn't told by tint alone. |
| Acceptance criteria | Every state that means something is at least 3:1 on both backgrounds in both themes, and the running mark is the first thing seen in a Fieldnotes still. |
| Design system gap | No |

### UXR-20261224-toolcalls-4: Group names are squeezed out, and enlarged text is clipped

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Group lines, live lines, narrow and enlarged |
| Issue | The counts never wrap or shrink, so the name does. At 768 wide the third group's name runs to six lines in a 109 px column. At 150% text it has no width at all and leaves a 400 px blank with only the counts. At 800 wide and 130% it is 61 px. Live lines have a fixed 28 px height, so at 200% letters are cut and the command's lines overlap. The stacked layout exists, but follows the window's width, not the card's. |
| Evidence | `go=end` opened, name widths at 768: 109 px at 100%, 68 at 115%, 29 at 130%, 0 at 150%. `go=ask` at 1000 and 200%. Text was enlarged by overriding the font sizes, since the prototype has no text size control. |
| Authority | DC03 (stack when columns become too narrow; no clipping or overlap), DC-A05, CC06. Step 1. |
| User impact | The names are the heart of the proposal, and they are the first thing lost. In the app the conversation is often narrow in a wide window. |
| Correction | Stack by the card's own width (a container query), and give the name a minimum of about 60% of the line before the counts go under it. Size rows and the command's lines in units that follow the text. |
| Acceptance criteria | At 360, 536 and 720 px card widths, at 100%, 150% and 200% text, every group name reads in full in at most three lines at 100%, nothing overlaps and nothing is clipped. |
| Design system gap | No |

### UXR-20261224-toolcalls-5: The question takes away the words being typed and the keyboard's place

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Permission question |
| Issue | When the question arrives it replaces the box: a half-written message is gone and focus falls to the page. Pressing Allow once, Deny or Stop from the keyboard also drops focus to the page. At 390 wide the command shows 124 of its 254 px, cut through a line, with nothing saying there is more above Allow once. |
| Evidence | Typed "Also keep the pinned ones" at t=325 and let the question come: active element is the body, and after Allow the box is empty. Focus after each of the three buttons is the body. `ask` at 390 in both themes. |
| Authority | `workspace-refinements.md`, Show observed work (keep drafting available); CC05; DC03 and DC-A04. Step 1. |
| User impact | Lost words, a lost place, and approval of a command whose second half wasn't seen. |
| Correction | Keep the box and its words under the question, as the app's own page already does. After an answer return focus to the box. When the command is longer than its frame, say so ("Show the rest") before Allow once, which the app already has for a shortened request. |
| Acceptance criteria | A draft and its cursor survive a question and its answer. Focus is never on the page after a press. At 390 the whole command shows, or its hidden rest is named beside it. |
| Design system gap | No |

### UXR-20261224-toolcalls-6: A web page that refused leads the finished turn in red

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Work card, done |
| Issue | A forum page that answered 403 is the first line after nine good minutes. The README says the card keeps the existing rule for what failed, but that rule counts only commands, files, Pages, Voyages and helpers, not reading and searching. |
| Evidence | `go=end`. Compare `counts` in `workspace/components/turn-work.ts` on `desktop/long-work` with `unmended` in `src/card.js`. |
| Authority | The work card's own rule; `editorial-restraint-amendment.md` section 2. Step 1. |
| User impact | A red line on nearly every turn teaches people to ignore red. |
| Correction | Use the existing rule beside the count. Keep the page's failure in its group and its mark. |
| Acceptance criteria | The finished long turn shows only the refusal and the changed files. A command that failed for good still shows. |
| Design system gap | No |

### UXR-20261224-toolcalls-7: Some lines say something was done when it wasn't

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Action and group wording |
| Issue | "Opened forum.harbor-example.org, Didn't work" contradicts itself. By kind, "Ran 18 commands" includes the one that was not allowed, and "Opened 3 web pages" the one that refused. By kind the count is also said twice: "Ran 18 commands ... 18 actions", "Searched 11 times ... 11 actions". |
| Evidence | `go=end`, and `go=end&by=kind` opened. |
| Authority | `editorial-restraint-amendment.md` sections 11 and 17. The existing `groups()` leaves out what was refused. Step 1. |
| User impact | The words can't be taken at face value. |
| Correction | "Couldn't open forum.harbor-example.org", like "Didn't edit". Count only what was done. Drop the action count where the words already give it. |
| Acceptance criteria | No line pairs a past-tense success with a failure, and no group by kind counts what never ran or states one number twice. |
| Design system gap | No |

### UXR-20261224-toolcalls-8: The lantern still burns after the work is over

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Work card, held under the pointer |
| Issue | When the turn ends under the pointer, the lantern goes on moving beside the last heading, although the answer has arrived and Stop is gone. It lasts as long as the pointer rests there. |
| Evidence | Pointer on the card as the turn ends: 800 ms later the lamp is `think` with three running animations. |
| Authority | Motion only when something really happens (input); `principles.md`, Motion. Step 1. |
| User impact | It says First mate is still working when it isn't. |
| Correction | At the end, put out the lantern and change the count to "Worked for 9:21" at once. Hold only the height. |
| Acceptance criteria | No animation runs in the card after the turn ends, wherever the pointer is. |
| Design system gap | No |

### UXR-20261224-toolcalls-9: The trail rescales in jumps as it fills

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Trail |
| Issue | When the marks reach the edge they all shrink at once, by up to 17%, with no transition. At 1440 it happens once, at 116 actions. At 390 it happens five times and the end of the trail springs back about 50 px. The finished trail also stops short of the edge by an arbitrary amount (28 px at 1440, 80 px at 768), like something unfinished. |
| Evidence | Recorded `--k` over the whole turn: 1 to 0.85 at 1440, and 1, 0.85, 0.7, 0.6, 0.5, 0.42 at 390. |
| Authority | `ux-review.md`, E (layout shifts); the README's own table of what moves doesn't list it. Step 1. |
| User impact | It twitches for no reason a person can see, and looks like progress lost. |
| Correction | Ease the change over 180 ms, and list it in the README. When the turn is done, fit the trail to the full width once. |
| Acceptance criteria | Frames across a rescale show the marks closing up smoothly, and a finished trail of 130 ends at the card's edge. |
| Design system gap | No |

### UXR-20261224-toolcalls-10: Waiting on you is said twice in the card, and the command is shown twice

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Work card, waiting |
| Issue | The heading's right side and the action's line both say "Waiting on you", next to the calling lantern. The clipped command in the card repeats the full one in the question just below. |
| Evidence | `go=ask` at 1440 and 390, both themes. |
| Authority | `editorial-restraint-amendment.md` section 11, say a fact once. Step 1. |
| User impact | The one moment that needs the person is the busiest. |
| Correction | Keep it in the heading and let the line have its orange icon only. Leave the command out of the card while the question is open. |
| Acceptance criteria | One "Waiting on you" and one copy of the command on the screen. |
| Design system gap | No |

### UXR-20261224-toolcalls-11: What it is doing now is cut with dots on a narrow card

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Work card heading and crew lines |
| Issue | The heading is held to one line and ends in dots at 390 with larger text. Crew lines and long actions do too at 390 at normal size. The rest shows only when pointed at, which a keyboard can't do. |
| Evidence | `go=lookout` at 390, and at 390 with 150% text: "Two tests fail, so I'm fixin". The unknown row in Every kind and state at 1440. |
| Authority | DC03, DC-A05; no trailing dots (input). Step 1. |
| User impact | The sentence that explains the work can't be read. |
| Correction | Let the heading take two lines within the fixed height, giving up one old line. For the rest, fade the edge as commands already do, and make the full text reachable by focus. |
| Acceptance criteria | Headings of up to 90 characters read in full at 390. No system line ends in dots. |
| Design system gap | No |

### UXR-20261224-toolcalls-12: The lines that are happening can't be pressed

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Work card, live lines |
| Issue | Live actions, and the Engineer and Lookout at the foot, look like the lines that open elsewhere, but do nothing. To see what the Engineer is doing, a person must open the count, find the right group, then find the Engineer. |
| Evidence | `go=lookout`: the rows in `[data-log]` and `[data-beside]` are plain list items with no control. |
| Authority | `principles.md`, Above Deck and Below Deck (contextual inspection). Step 1. |
| User impact | The most natural press in the card has no answer. |
| Correction | Make a crew line, and the newest action, open its place in the list, as a mark does. |
| Acceptance criteria | Pressing the Engineer, by pointer and by Return, opens the Engineer's work. |
| Design system gap | No |

### UXR-20261224-toolcalls-13: The third action makes the page jump 250 px

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Two lines becoming a card |
| Issue | The first two actions are plain lines. At the third the card appears at full height in one frame, 56 px to 309 px. Its top is blank until the seventh action. |
| Evidence | `go=0&speed=1`, height recorded each frame, and the frame sequence. |
| Authority | `ux-review.md`, E. Step 1. |
| User impact | Nearly every turn that does any work starts with a lurch. |
| Correction | Grow it over 220 ms with the existing curve, from the two lines' own place, and jump only with motion reduced. |
| Acceptance criteria | Frames show the two lines staying put while the card opens around them. |
| Design system gap | No |

### UXR-20261224-toolcalls-14: Crew portraits are cut to a circle

| | |
|---|---|
| Kind | Compliance |
| Severity | Suggestion |
| Surface | Crew lines |
| Issue | The portraits have a round clip and cover fit, which trims the shoulders. At 22 px it is slight. |
| Evidence | 4x render of `go=lookout`, with and without the clip. `[data-face]` in `src/style.css`. |
| Authority | DC04, no forced circular clipping; contain fit. Step 1. |
| User impact | Small loss of silhouette, and a rule broken that the app will be checked for. |
| Correction | Drop the radius and use contain. |
| Acceptance criteria | Shoulders and ears are whole at 22 px in both themes. |
| Design system gap | No |

## Art direction within DC09

Expedition Crew portraits (Engineer, Lookout) and the nautical lantern, both the app's own, at 16 to 22 px. No new artwork.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Not tested: existing art reused unchanged | | |
| AD02 Environmental artwork | Not tested: none | | |
| AD03 Lighting and color | Fail for the trail's lamplight in Fieldnotes, `go=test`; pass for the lantern | Running marks fade into the card | UXR-20261224-toolcalls-3 |
| AD04 Character consistency | Pass, 4x render of `go=lookout`, apart from the round clip | Roles are recognizable at 22 px | UXR-20261224-toolcalls-14 |
| AD05 Brand composition | Not tested: no mark | | |
| AD06 Visual hierarchy | Pass, both themes at 1440: heading, then the running action, then crew, then the trail | Art doesn't compete with the words | |
| AD07 Collection coherence | Pass: lantern and portraits sit together in both themes | | |
| AD08 Customization independence | Not tested: other packs weren't rendered | | |

## Craftsmanship checks

Browser prototype renders. They are not native acceptance.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 No decorative capitals or code type | Pass | `end`, `kinds` | 1440 x 900 | Both | Card | None | |
| DC-A02 Navigation rows: icons, labels and counts line up and hold still | Not tested: no navigation | | | | | | |
| DC-A03 Crew: portraits and status slots line up, status true | Fail | `lookout`, `held-end` | 1440 x 900 | Both | Crew lines, lantern | 8, 14 | Put the lantern out at the end; no round clip |
| DC-A04 Questions and long answers: full text, edit and submit in reach | Fail | `ask` | 390 x 844 | Both | Question | 5 | Name the hidden rest; keep the draft |
| DC-A05 Long titles and narrow panes: nothing needed is cut off | Fail | `end`, `ask`, `lookout` | 768, 390, and enlarged text | Both | Group lines, heading | 4, 11 | Stack by the card's width |
| DC-A06 Main content leads, nothing repeated | Fail | `ask`, `end` | 1440 x 900 | Both | Card | 6, 7, 10 | Say it once; keep the failure rule |
| DC-A07 Workspace blocks: contents readable, controls in context | Not tested: no blocks | | | | | | |
| DC-A08 Consultation and review: room for the material, disagreements lead | Not tested: not on this surface | | | | | | |
| DC-A09 Counts, briefing and review agree after a change | Fail | `stopped`, `kind` | 1440 x 900 | Both | Count, groups | 2, 7 | Name what was cut; count what was done |
| DC-A10 Themes, keyboard, focus and reduced motion still work | Fail | `test`, `key-mark`, `jump` | 1440 x 900 | Both | Trail, question, card | 1, 3, 5 | As in the findings |
| DC-A11 Independent review of the running surface | This record, prototype only | | | | | | The built app needs its own |

For the conversation cases: CC04 fails (finding 1), CC05 fails (findings 2 and 5) and CC06 fails (finding 4). CC01 to CC03 weren't tested, as the box and transcript here belong to the prototype.

## Shared component assessment

- Reused: theme, lantern, icons, portraits, the rule for one steady height.
- Missing shared components: the trail is new. If accepted, register it with its states before it is used elsewhere.
- Bespoke where a shared one exists: the permission question. The app's own (`data-own-ask`) keeps the box and its draft, and should be used.

## Words and composition

- Product terminology: right. No Job, Fleet or invented nautical words. "Handed over a step" and "Voyage" icons fit.
- Editorial quality: plain and short. "Can't tell if it finished" and "You said no" are very good. Findings 6, 7 and 10.
- Visual composition: strong at 1440 and 1000. The finished state is compact, and the long list stays light. The live card's two clear zones, First mate above and crew below, read at once. Findings 4, 9, 13.
- Interaction quality: the trail is a pleasure to point along, exact by keyboard, and a press lands on the action with its command open. News in an open group doesn't move what is read. Findings 1, 5, 8, 12.
- Editorial pass: the input lists what it removed, and the renders show it.
- First mate communication (L): the headings and the closing answer are phone-readable, with the point first, and own up to what wasn't tried. The README's two choices for the owner are clear and carry a recommendation.

## Design decisions

- Existing approved requirements applied: one height, movement only from real events, one lantern first, "Waiting on you", no browser triangles, no invented progress. The trail draws nothing for what is to come and wasn't mistaken for a progress bar in the running states.
- Proposed refinements (not approved until the owner says so): the trail; groups named by First mate's words.
- New decisions needing the owner's approval: the README's two. I agree with both recommendations. The first should also tell him its cost, which the README gives only further up: First mate's short remarks stop being messages in the conversation, and are behind a press once the turn is done.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Every `go` state and every kind, in Midnight and Fieldnotes | |
| Widths | Yes | 1440, 1000, 768, 390 | 360, and the app's own pane widths |
| Interaction states | Yes | Pressed Allow, Deny, Stop, folds, marks; hovered marks and groups | Trackpad and touch |
| Assembled composition and long content | Yes | 130 actions live and finished; 3,415 lines of output open | A thread with several long turns |
| Visible copy | Yes | Read on the renders | |
| Contrast | Yes | Computed from rendered colors, both themes. Card text read is 5.05:1 or better | |
| Motion | Yes | Frame sequences at 1x for the start and end; positions, heights and trail scale recorded per frame, some at 4x and 20x | The app's own window |
| Keyboard and focus | Yes | Tab order, arrows, Home and Return on the trail, focus after each button | |
| Names and roles | In part | Trail's value text read; roles read in the source | The trail is a slider that also opens things on Return. How that is announced needs VoiceOver |
| Screen reader | No | | Unverified. The owner hasn't checked it with VoiceOver |
| Text scaling | In part | Font sizes overridden to 115%, 130%, 150% and 200% | The app's own text size |
| Reduce Motion | Yes | Render with it on, and `check.cjs` (no animations) | macOS setting itself |

`node docs/design/tool-calls/check.cjs` was run: 42 of 42 passed. None of the findings above is covered by it. Images are in the session's scratch folder, not the repository.

## Engineering handoff

1. Finding 1: keep the reading place at the end of a turn, both ways it is lost.
2. Finding 2: name what Stop cut off.
3. Finding 3: edges and darker finished marks.
4. Finding 4, with 11: stack by the card's width, and size lines with the text.
5. Finding 5: the app's own question, the draft and focus.
6. Findings 6 to 10 and 12 to 14: small and independent.
7. Add the checks named in 1, 3, 4 and 5 to `check.cjs`, then ask for a second look at those states.

## Independence

A separate subagent with its own context. It had the brief, the README, the source and the renders, not the implementer's conversation. The short background it was given held none of the design's reasoning.

## Second look, 4709f929

Looked at live again, both themes, at 1440, 1000, 800, 768 and 390 wide, 100% and 150% text, and with motion reduced. `check.cjs`: 57 of 57, but it doesn't catch finding 15.

The card is now good. The end of a turn is calm, Stop is honest, the marks read at a glance in both themes, and pressing the Engineer opens the Engineer's work. I'd be glad to see the owner get this once finding 15 is fixed.

| Finding | Status | What was seen |
|---|---|---|
| 1 | Resolved | With a group open the group keeps its y through the end. From the held card to the answer, the answer stays at y 506. Nobody near: the card closes first, then the answer comes in at its final place. With the page fix of 15 put in by hand, scrolling past the held card closes it with no movement. The case at the very bottom is 17 |
| 2 | Resolved | "Engineer was on: Carry a download on from where it was, Cut off" and "Run every chart test, Cut off" lead the list |
| 3 | Resolved | Finished marks 3.05:1 to 4.58:1. Running and waiting marks are clearly edged in Fieldnotes. The red tip on a mended failure reads by shape |
| 4 | Resolved | At 390, 768 and 800, at both text sizes, every name has the full width, three lines at most |
| 5 | Resolved | The draft and focus come back after Allow once and Deny. After Stop, focus is in the box. The length is said, and the cut line shows there is more. This is the app's own question. One thing to know in the app: words typed as the question arrives go into "say what to do instead", so a sentence can be split in two |
| 6 | Resolved | The finished turn shows only the refusal and the files |
| 7 | Resolved | "Ran 17 commands", "Opened 2 web pages, 1 failed", "Couldn't open" |
| 8 | Resolved | No animation runs after the end under the pointer, and the count changes at once |
| 9 | Resolved | The change of scale is eased, and a finished trail ends at the text's edge |
| 10 | Resolved | Said once, command shown once |
| 11 | Resolved | Two lines at 390 and 100%. Crew lines still end in dots there, but a press opens them, which is enough. The enlarged case is 16 |
| 12 | Resolved | By pointer and by Return. Focus stays on the line while it updates |
| 13 | Resolved | 56 to 309 px over about 200 ms |
| 14 | Resolved | Whole at 22 px |

### UXR-20261224-toolcalls-15: On a wide window the page itself scrolls, and Allow once can be off the screen

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | The prototype's page, wider than 760 |
| Issue | The conversation pane grows with its contents instead of scrolling, so the whole document scrolls and the message box leaves the screen. The question's buttons go with it. Keeping to the newest line and noticing that the card is out of sight both depend on the pane scrolling, so neither works at these widths. It was so in ef7acd46 too, and I missed it then. |
| Evidence | `go=ask` at 1440 x 600: the document is 777 px and Allow once ends at 690. At 1000 x 900 with 150% text, Allow once ends at 1010. `go=end` with two groups open: the document is 1,955 px. The pane's scroll and client heights are equal in each. |
| Authority | CC02 (the box's bottom edge stays fixed), DC-A04 (submit in reach). Step 1. |
| User impact | On a short window or with larger text the owner can miss the question. After opening a group in a long turn, the box is gone. |
| Correction | Give the body's row a floor of zero above 760 px too: `grid-template-rows: minmax(0, 1fr)`. I put this in by hand and the box, the buttons and the scrolling were right. |
| Acceptance criteria | At 1440 x 600 and at 1000 x 900 with 150% text the document is no taller than the window, and Allow once is on screen. `check.cjs` measures it, and repeats the reading checks of finding 1 with the pane really scrolling. |
| Design system gap | No |

### UXR-20261224-toolcalls-16: At 390 wide with 150% text the heading loses its last words, and half a line shows

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Work card heading, 390 wide, 150% text |
| Issue | The heading stops after two lines with nothing to say so. Beside "Waiting on you" it reads "Trying it on a phone with no". Under the heading a sliver of the next old line shows, cut through. |
| Evidence | `go=ask`, `go=60` and `go=lookout` with `text=1.5` at 390: the heading needs 101 or 135 px and has 68. The first old line shows 12 of its 42 px. |
| Authority | DC03, DC-A05. Step 1. |
| User impact | The one sentence that explains the work loses its meaning, at the size used by people who need larger text. |
| Correction | At that width put the time or "Waiting on you" on its own line under the heading, and allow a third line in the fixed height. Show only whole old lines. |
| Acceptance criteria | Every heading in the prototype reads in full at 390 with 150% text, and no line is cut through. |
| Design system gap | No |

### UXR-20261224-toolcalls-17: At the bottom of an open list, the arriving answer still moves what is read

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Open list, end of turn |
| Issue | Scrolling to the end of an open list turns following back on. When the answer arrives the pane follows it, and the open group moves up. |
| Evidence | 1440 x 700, with 15 fixed by hand, group 5 open and scrolled to the end: it goes from y 258 to 102. Scrolled part way, it stays at 475. |
| Authority | Owner decision in the input: the page must not jump under what is being read. Step 1. |
| User impact | Smaller than finding 1, and only at the bottom, but it is still a lost place. |
| Correction | Don't follow while the list is open. The app's return control can bring the person to the answer. |
| Acceptance criteria | The open group keeps its y at any scroll position when the turn ends. |
| Design system gap | No |

## Resolution

Findings 1 to 14: resolved at 4709f929, confirmed in the second look. Findings 15 to 17: fixed after the second look by the prototype's author, and held by `check.cjs` (64 of 64). The reviewer tried the fix for 15 by hand and has not looked at the finished fixes for 15, 16 and 17.
