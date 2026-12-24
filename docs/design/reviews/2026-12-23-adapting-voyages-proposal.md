# UX review: Voyages that adapt, proposal

| | |
|---|---|
| Date | 2026-12-23 |
| Stage | `proposal` |
| Owning Job | design/adapting-voyages |
| Build | `docs/design/adapting-voyages` at b93a3dc0 |
| Reviewer | `ux-reviewer` subagent |
| Input | The coordinator's message, the proposal's README and its clickable prototype on invented data |

## Summary

The rescue is the best part: on Home at 1440 he reads what broke, what First mate already did and the one thing that needs him, without scrolling. Follow-up hangs from its step and leaves the approved plan alone, and an ordinary Voyage shows none of it. The weak part is the promise to turn a release off, made at the moment he decides, which holds only while his Mac is awake and a session runs.

## Verdict

Changes required at b93a3dc0. At 9f221923: approved with findings 7 and 8, both minor (see Resolution)

## Findings

### UXR-20261223-adapting-voyages-1: Release: "First mate turns it off without asking" is a promise the README takes back

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | Release |
| Issue | He is told this at the moment he lets 20 members, then 1,240, have the change. It is true only while a crew session runs and the Mac is awake, and it needs a timer that doesn't exist. The README says so and calls an alert in the service itself the real safety net. The question says neither. After it, a small grey line says "Every 10 minutes while this Mac is awake" and leaves out the session. No moment in the story shows the watch stopped. |
| Evidence | Turn swaps on for 20 members, Turn swaps on for everyone, Release and Lookout; README, After release |
| Authority | AGENTS.md, never promise background work that nothing runs; true state |
| User impact | He shuts the laptop believing swaps are guarded. They aren't, and members lose bookings. |
| Correction | Put the limit of the promise in the question: "While this Mac is awake and First mate is running." Say whether the service can switch itself off, and recommend that first. Draw the state where nothing is reading, on Home and the Voyage: "Not watched since 6:10 PM. Swaps are still on for 20 members." Until regular reading exists, offer only "First mate reads the numbers when you ask". |
| Acceptance criteria | No question, card or step promises a watch that stops when he closes the Mac, and the stopped watch is drawn. |
| Design system gap | No |

### UXR-20261223-adapting-voyages-2: Answers: every "no" gets the same reply, and it's wrong

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Answers |
| Issue | "Leave them out" for the follow-up steps, "Not yet" for the release and the second choice on the other questions all say "First mate has your answer and will ask again tomorrow." He declined the steps. He didn't ask to be asked again, and nothing runs that would ask. |
| Evidence | Chose the second answer to the follow-up and the release questions; read in story code for the others |
| Authority | First mate communication contract, nothing asked that is already decided; AGENTS.md, background work |
| User impact | Saying no doesn't work, which is what makes an assistant tiring. |
| Correction | Write the outcome of each second answer: "Left out. They stay in Surveyor's report." "Swaps stay off. Turn them on here when you're ready." Draw what the lost bookings look like when the desk calls first, and a rule kept only for this fix. |
| Acceptance criteria | Each answer has its own true outcome, and a declined thing isn't asked again unless something changed. |
| Design system gap | No |

### UXR-20261223-adapting-voyages-3: Home and sidebar: a Voyage held by a rescue says Running

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Home and sidebar |
| Issue | While swaps are off and the release step is on hold, Home's card for Class swaps says "Running", and the sidebar has the running mark. After "Not yet" it says the same with nothing going on. |
| Evidence | Home and sidebar at Swaps start failing, and after Not yet |
| Authority | True state in AGENTS.md; DC-A09 |
| User impact | The rescue card says stopped and the card below says running. |
| Correction | Say "Held for a rescue" on the card and in the sidebar, or name the follow-up that carries on. |
| Acceptance criteria | During a rescue no screen says the held Voyage is running, except for work that really is. |
| Design system gap | No |

### UXR-20261223-adapting-voyages-4: Voyage at 1024 and 390: Lookout's chart comes before everything

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Voyage at 1024 and 390 |
| Issue | In a narrow window the side column moves above the release and the plan. At 1024 the small chart grows to the full width, so one line and a dot fill half the screen. On the rescue, "What happened" and the plan come after "Rescue for" and Conversation. |
| Evidence | Class swaps and the rescue at 1024 and 390, both themes |
| Authority | DC-A06; docs/design/principles.md |
| User impact | What broke and what was done, which he needs in seconds, is a scroll away. |
| Correction | Keep the order of the wide page: Needs you, what happened, release, plan, then the side column. Keep the chart its small size. |
| Acceptance criteria | At 390 the rescue shows the question and what happened before anything else. |
| Design system gap | No |

### UXR-20261223-adapting-voyages-5: Rescue: a crew conversation that isn't in the list of what exists

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Rescue |
| Issue | "Between the crews" lets him write to two crews on different Voyages at once, and Engineer answers. The table of what the records need has no line for it, so he can't tell whether it works today. |
| Evidence | Finding the cause, Between the crews; README, What the records need |
| Authority | AGENTS.md, say how you know each claim |
| User impact | He would approve something without knowing it has to be built. |
| Correction | Say in the README what this uses today and what is missing. If it is new, leave it for later: "What happened" already tells the story. |
| Acceptance criteria | Everything on the rescue page is listed as working today or as to be built. |
| Design system gap | No |

### UXR-20261223-adapting-voyages-6: The end keeps the whole apparatus, and a few words are off

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | The end keeps the whole apparatus, and a few words are off |
| Issue | A closed Voyage still shows the release line, a chart and "0, off at 2". "Off at 2" and "3 when swaps went off" have to be worked out. The rescue says "Under way again" about a Voyage that is closed. "Follow-up" breaks over two lines at 390. The limit of 2 failures is the same for 20 members and for 1,240. |
| Evidence | Closed, both Voyages; follow-up at 390; the question for everyone |
| Authority | Editorial restraint amendment |
| User impact | The last thing he sees is an instrument panel for something finished. |
| Correction | When closed, one line: "On for everyone since 12 Dec. 412 swaps, 1 failed." Write "Turns off at 2". Let each stage name its own limit. |
| Acceptance criteria | A closed Voyage shows no gauge, and each number says what it means. |
| Design system gap | No |

## Art direction within DC09

The red tug, the rain and the tow line were compared with the Voyage pictures already in the app, not with a curated set of references.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 to AD08 | Partly: the tug and the held ship read at once as a rescue in both themes and at 1024. At 390 the held ship is cropped from Home's card and half cut on the rescue | The link between the two is lost on a narrow window | Keep both ships in the frame at 390, and retest |

## Craftsmanship checks

Pictures were taken from the prototype in a hidden browser at 1440 by 800, 1024 by 800 and 390 by 844, in Midnight and Fieldnotes. They are not kept in the repository.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | Home, Voyage | 1440 | Both | Labels, counts | None | None |
| DC-A03 | Not tested | | | | | | |
| DC-A05 | Fail | Follow-up heading | 390 | Midnight | Heading | 6 | Don't break the word |
| DC-A06 | Fail | Class swaps, rescue | 1024, 390 | Both | Order | 4 | Same order as the wide page |
| DC-A09 | Fail | Home and sidebar during a rescue; rescue after closing | All | Both | Status, linked Voyage | 3, 6 | Say held. True state |
| DC-A10 | Pass | Answering by key | 1440 | Midnight | Focus lands on the outcome | None | None |
| DC-A02 | Not tested | | | | | | |
| DC-A04 | Not tested | | | | | | |
| DC-A07 | Not tested | | | | | | |
| DC-A08 | Not tested | | | | | | |
| DC-A11 | This review | | | | | | |

Corrected 2026-12-24. DC-A03 held a Voyage's state, but it checks the status of crew. Two places that disagree are DC-A09. Finding 3 cited a wrong check as authority, now corrected. No finding's severity and no verdict changed.

## Shared component assessment

- Reused: Home, Needs you, the Sitting, plan steps, Voyage pictures, crew portraits.
- Missing shared components: the release line and Lookout's number. The README plans to use the database block for the second.
- Bespoke where a shared one exists: None.

## Words and composition

- Product terminology: no wrong terms. Rescue, Follow-up and Release are plain.
- Editorial quality: strong on Home and in the questions. Findings 2 and 6.
- Visual composition: strong at 1440. Finding 4 at narrower widths.
- Interaction quality: answering by key works, and focus follows. Finding 2.
- Editorial pass: the input doesn't say one was made.
- First mate communication: First mate's sentences lead with the outcome and ask one thing. Finding 2 is the exception.

## Design decisions

- Existing approved requirements applied: the owner's words and the working rules in product decisions, 23 December 2026.
- Proposed refinements (not approved until the owner says so): None.
- New decisions needing the owner's approval: None beyond the README's four questions. Question 1, turning a flag off by itself, should be put to him with the limit in finding 1.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Both | The address and the prototype's switch | |
| Widths | 1440, 1024, 390 | Fresh page at each, at the first failure and the search for the cause | Other moments at 1440 only |
| Interaction states | Moments 1 to 8, 10 and 11; first and second answers | Pressed answers to follow-up, both release questions; read the rest | The second answers for everyone, the rule, the bookings and closing were read in the story's code |
| Assembled composition and long content | One rescue, one follow-up, one ordinary Voyage | | Two rescues at once; many follow-ups |
| Visible copy | Every screen reached | Read as text and in pictures | |
| Contrast | No | | Not measured |
| Keyboard and focus | Home to answer to outcome | Return, Tab, Space, Command-Return | The crews' message box |
| Names and roles | Partly | Labels read at focus | |
| Screen reader | No | | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | | Unavailable: not honoured yet |
| Reduce Motion | Yes | Browser setting on: 24 animations became none on Home during the rescue, and every state still read | |

The prototype shows invented data and calls nothing, so timing, limits and anything behind the screen are the README's claims, not checked here.

## Engineering handoff

1. Make the turn-off promise true where he decides, and draw the stopped watch (1).
2. Give each "no" its own outcome (2).
3. Say held on Home and in the sidebar (3).
4. Keep the order in a narrow window (4).
5. Say whether crews can talk across Voyages today (5), then the small ones (6).

The first part of the README's order, linked Voyages with follow-up, the rescue and the held step, doesn't depend on finding 1.

## Independence

A subagent of the coordinating session, with its own context. It pressed the prototype itself. It read the README and the story's code, and used the builder's file only to find the browser.

## Resolution

Rechecked at 9f221923 on 23 December 2026, findings 1 to 5 only, by pressing the prototype at 1440, and at 1024 and 390 with Reduce Motion.

| Finding | Result |
|---|---|
| 1 | Resolved. All three release questions say the turn-off works only while the Mac is awake and First mate is running. The stopped watch is drawn on Home, the Voyage and the sidebar, with Start watching and Turn swaps off, and both work. The README says the timer has to be built |
| 2 | Resolved. Pressed the second answer to all seven questions. Each has its own outcome, and a button on the page to do it later |
| 3 | Resolved. During the rescue Home, the sidebar and the Voyage say On hold |
| 4 | Resolved. At 1024 and 390 the question, what happened, the release and the plan come before the side column, and the chart stays small |
| 5 | Resolved. The README says crews can share a thread in the Engine, read in code and not run, and that the app has neither the tool nor the place for it |
| 6 | Not rechecked |

Two small things came from the changes:

- **UXR-20261223-adapting-voyages-7** (Minor, Quality). While nobody is watching, the Voyage also says "Nothing needs you in this Voyage", and Home has no Needs you row, though he has a choice to make. Correction: count it under Needs you. Acceptance: no screen says nothing needs him while the watch is stopped.
- **UXR-20261223-adapting-voyages-8** (Minor, Quality). After "Only for this fix", the rescue has all four steps done and nothing waiting, but Home and the sidebar say "Running". Correction: say what it waits for, or Done. Acceptance: a rescue with every step done never says Running.
