# UX review: Crew conversations (ledger v29), proposal

| | |
|---|---|
| Date | 2026-12-17 |
| Stage | `proposal` |
| Owning Job | UX Principal, on `design/briefing-v28` |
| Build | Branch `design/briefing-v28` at 780de6e, plus the uncommitted v29 changes to `docs/design/design-ledger.md`, `docs/design/design-ledger.json` and `docs/design/desktop-composition.md`, and the untracked renders `docs/design/references/desktop/v29-*.png` |
| Reviewer | `ux-reviewer` subagent |
| Input | The dispatch message. It points to the v29 ledger entries (`crew-in-rail`, `crew-conversation`, `crew-permission-in-conversation`, `quit-with-crew-working`), `desktop-composition.md` § Crew conversations (version 29), the mock `.marlotte/crew/evidence/crew-enrollment/mock/crew.html` and `crew.css`, 23 renders, and the host plan `.marlotte/crew/briefs/d3-plan.md` |

## Summary

The composition is calm and uses Marlotte's language well. One rail, one notice slot, an inline card in the thread, both themes clean, no Job or Fleet leakage. But the words around the session claim more than the host plan delivers, on exactly the points a person uses to trust it: what is kept, who checks the role, who records a permission answer, and which login runs the crew. The role claim approval also sits on a conversation page, where the enrollment record rules approval controls out. The direction is right, but it can't be approved until the state copy is true to the host and the approval placement is settled.

## Verdict

Changes required

## Findings

Blocking first. IDs use the template's `UXR-YYYYMMDD-SURFACE-N` form, as every other 2026-12-17 row in `findings.md` does. The dispatch asked for bare "NN" numbers, and none exist for this date.

### UXR-20261217-crew-v29-1: The source disclosure and state copy claim more than the host enforces

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | `crew-conversation`: source disclosure, reopen notice, lost notice, quit sheet, sign-in page |
| Issue | Each sentence below states as fact something the host plan contradicts or leaves open:<br>1. "Role: … Marlotte checks the role on every Engine request." Host rule 3 has the host verify the role at start, at resume and before each owner turn. `voyage.*` attribution is asserted, and a child process can call `marlotte call --caller anything`.<br>2. "Kept: The Engine records what the session did: ids, counts and states. This conversation isn't stored, so it's gone when the session ends." The Engine records only what the role writes to it. The audit rows (ids, counts, state names) are the host's. Claude Code keeps its own transcript, and Resume depends on it (resume by provider session id). H3 puts crew transcripts in the owner's `~/.claude/projects`.<br>3. The reopen notice says "The conversation isn't kept, so earlier messages aren't shown" and then offers Resume, which continues that kept transcript.<br>4. The quit sheet says "Their conversations aren't kept. What the Engine recorded is."<br>5. "Runs: Claude Code, started by Marlotte on this Mac, with its own sign-in", and the sign-in page's "Marlotte keeps its sign-in apart from your own Claude Code." H1 uses one provider profile for every role, and H3 recommends the owner's own Claude login as the interim ("Using your Claude login"). The sign-in flow is still open.<br>6. "Last thing the Engine recorded: 11:29 · read 6 files" and "10:39 · drafted 1 file". The Engine doesn't record tool counts. The host's audit rows aren't Engine records. |
| Evidence | `v29-midnight-1440-source-open.png`, `-reopen.png`, `-lost.png`, `-quit.png`, `-signin.png`; `crew.html` lines 77–80, 89–90, 125, 134; `.marlotte/crew/briefs/d3-plan.md` (host rule 3, H1, H3, audit rows, resume, "Engine: nothing new") |
| Authority | Charter: "Show the true state. Never invent progress or a provider capability"; principles (truthful state); `status-glyphs` (v28) Stale is defined against what the Engine recorded. Authority step: accepted contracts and the host plan the design must present, over an `open` ledger entry |
| User impact | The person decides what to tell a role, and whether to trust its writes, from these lines. They would believe the conversation leaves no trace on disk when it does, that every Engine call is role-checked when it isn't, and that the crew is signed in separately from their own account when the interim may be the same login. |
| Correction | Make each line true to the host as planned, and short. For example:<br>- Role: "Checked when the session starts, resumes, and before each message you send."<br>- Kept: "Claude Code keeps this conversation on this Mac. The Engine keeps only what Architecture records there."<br>- Reopen: drop "isn't kept". Say what Resume does ("Resume continues the conversation") and why earlier messages aren't shown, if that stays true.<br>- Quit: name what stops, not what is or isn't kept, or state it in the corrected terms.<br>- Runs and sign-in: hold the copy until H3 is ruled. Then say "Using your Claude login" or the separate sign-in, whichever ships.<br>- Last recorded: only name an Engine record (a revision, a decision) or label the line as the session's activity, not the Engine's. |
| Acceptance criteria | Every state sentence in the v29 entries, `desktop-composition.md` and the mock maps to a named host fact in `d3-plan.md` or an Engine read. A re-review compares them line by line and finds no claim of every-request checking, no "isn't kept", no separate sign-in while H3 is open, and no Engine attribution for host audit data. |
| Design system gap | No |

### UXR-20261217-crew-v29-2: The role claim approval is on the conversation page

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | `crew-conversation`, claim notice (Decline / Allow) |
| Issue | The Decline and Allow controls that grant Architecture to a session sit in the notice slot directly above agent-rendered thread content. The enrollment record rules: "No approval control appears in a Conversation, a Voyage, a web view or anything an agent can drive (§8.10). In this design the band and the Crew section exist only in the native main window." The brief's §8.9 says "No approval or authority control is reachable from agent-facing or web content." The notice also shows the code as a compare ("the session shows the same code"), but the record makes the code small and secondary for a session Marlotte started (§8.2), and nothing on the page shows the session's copy to compare. "Allow" doesn't say what it grants. |
| Evidence | `v29-midnight-1440-claim.png`, `v29-fieldnotes-1024-claim.png`, my 768px render of `?s=claim`; `crew.html` line 84; `.marlotte/crew/evidence/crew-enrollment/record.md` lines 13–20, 34; `.marlotte/crew/briefs/enrollment.md` line 245 |
| Authority | Enrollment plan and record (owner-directed E1, accepted plan) over an `open` ledger entry |
| User impact | Authority is granted from inside a surface the agent fills. A role's message can put look-alike text and buttons next to the real control, and the person learns to grant roles from a chat. |
| Correction | Keep the claim's approval in the Needs you band and the Crew section, as the record places it. On the conversation page, show a pointer notice ("Architecture is waiting for you to approve its claim" with "Review" that opens the band card). Name what is granted on the button ("Give Architecture to this session"). Show the code small and secondary, or drop it for sessions Marlotte started. If the UX Principal wants approval on this page, that reverses §8.10 and needs the owner's ruling. Record it as a design decision; don't assume it. |
| Acceptance criteria | No render of the conversation page has an enabled control that grants, declines or takes a role. The approval appears only in the band or the Crew section, or an owner ruling that amends §8.10 is cited in the ledger entry. |
| Design system gap | No |

### UXR-20261217-crew-v29-3: The permission card credits the Engine with the answer and lacks the unknown outcome

| | |
|---|---|
| Kind | Compliance |
| Severity | Blocking |
| Surface | `crew-permission-in-conversation` (action card, authority variant) |
| Issue | The ledger and composition say the card settles "once the Engine records the answer", with a Receipt link, and the host facts table lists "The Engine's recorded answer and its receipt". The host plan answers Allow once / Deny over the stdio control channel, and the Engine records nothing new. The card has no state for "answer sent, then the session was lost". The plan tests that case and requires "unknown". The action card's refused and offline states aren't mapped. "As for every authority card" and "authority variant: no default, no ⌘↵" have no registered source in `components.md`. |
| Evidence | `v29-midnight-1440-ask.png`, `-allowed.png`; `crew.html` lines 99–104; `desktop-composition.md` v29 build-from and host facts tables; `d3-plan.md` (control channel, "Engine: nothing new", test "answer then death shows unknown") |
| Authority | `components.md` action card (states and receipts); charter "End in an explicit outcome and a receipt. Reconcile an unknown outcome." DP-6 (owner ruling 16 Dec) |
| User impact | The person reads "Receipt" as Engine-backed proof that something was allowed or refused. If the session dies just after Allow, the card shows "Allowed once" when nobody knows whether the tool ran. |
| Correction | Attribute the outcome to what holds it: "Allowed once at 11:35", with a host record link labelled for what it is, not an Engine receipt, unless the host plan adds an Engine write. Add the states: answer sent but not confirmed ("Sent · waiting for the session"), session lost after the answer ("Outcome unknown: the session ended after you answered. Nothing was resent."), and the session stopped asking (already there). Register the authority variant (no default, no ⌘↵, equal buttons) in `components.md` under the action card, citing DP-6 and the enrollment record. |
| Acceptance criteria | The ledger entry and mock name the host as the recorder. Renders exist for sent, lost-after-answer and closed. `components.md` lists the variant, and the ledger cites it. |
| Design system gap | Yes: the authority variant of the action card isn't registered |

### UXR-20261217-crew-v29-4: Header, rail and card disagree about state

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | `crew-conversation` header and `crew-in-rail` |
| Issue | 1. In `-allowed.png` the header still reads "Waiting on you", the rail keeps the diamond and Stop is still there, while the card says "Allowed once". The card title keeps the attention diamond after it settles. I reproduced this in the running mock: after Allow once, the header still says "Waiting on you since 11:34", and the rail glyph's label is "Waiting on you".<br>2. In `-claim.png` the header says "Working" with the running glyph, while the rail shows the diamond for Architecture.<br>3. In `-given.png` the header says "Stopped" with an empty ring, while the rail shows Blocked.<br>"Stopped" and "Stopping" aren't in the ledger's state words. |
| Evidence | Renders named above; headless mock run (focus and state probe), output noted under Validation coverage |
| Authority | DC08 coherence across projections; `status-glyphs` (v28): the diamond is the only attention glyph and means the person is needed |
| User impact | The person can't tell whether they still owe an answer. A diamond that stays after the answer trains them to ignore it. |
| Correction | Derive the header state, rail glyph and card from one state. Once answered, the header returns to Working, the rail drops the diamond, and the card title drops it too (use the settled glyph). During a claim the rail and header show the same thing. Add "Stopped" to the state words with its glyph, or use an existing word. |
| Acceptance criteria | In every v29 render, the header word, header glyph and rail glyph agree, and the diamond shows only while an answer is owed. |
| Design system gap | No |

### UXR-20261217-crew-v29-5: "Briefing only" states a prompt-held restriction as enforced, and collides with Home's briefing

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | Role notices: unbound, held, given, engine, claim |
| Issue | "It can read the briefing, but it can't act as Architecture", "reads the briefing only". The host plan holds "briefing only" in the host state machine against host turns only. A child process can still call the Engine with any `--caller`. "Briefing" is also the v28 name for Home's First mate briefing, and "the brief" and "the Voyage brief" appear elsewhere on Ship-level pages. |
| Evidence | `-unbound.png`, `-held.png`, `-given.png`, `-engine.png`; `crew.html` lines 84–88; `d3-plan.md` (host rule 3, `voyage.*` asserted) |
| Authority | Charter (true state); product terminology (one meaning per word); v28 `home-briefing` |
| User impact | The person believes a session without the role can't change anything. It can still run tools and write files. |
| Correction | Say what Marlotte does, not what the session can't do: "Marlotte won't send it your messages as Architecture until the role is back." Use a word other than "briefing" for the role's starting context, such as "role notes" or "the role's instructions", or name the document. |
| Acceptance criteria | No v29 copy says a session "can't act". "Briefing" means only Home's briefing across v28 and v29. |
| Design system gap | No |

### UXR-20261217-crew-v29-6: A message sent to a role that isn't running looks sent

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | `crew-conversation`, not started and starting |
| Issue | "Your first message starts it" with the thread showing "You 11:40" while the session is still starting. H2 says that when the role isn't running, the view says so and offers Start: "Nothing is queued, so the owner's text isn't sent later by surprise." What happens to the message if the start fails isn't specified. The not-started page also says it twice ("Your first message starts it" and "Nothing here yet. Architecture starts when you send a message…"). |
| Evidence | `-none.png`, `-starting.png`, `-working.png`; `d3-plan.md` H2 |
| Authority | Host plan H2; charter: tell local state from confirmed state |
| User impact | The person thinks the role has their message. If the start fails, it silently never arrives. |
| Correction | Follow H2: a Start button, or a send that shows the message as "Not sent yet · starting Architecture" until the session confirms it, and returns it to the composer with a reason if the start fails. State it once. |
| Acceptance criteria | A render of start failure shows the person's text kept and the reason given. The starting render doesn't style the message as delivered. |
| Design system gap | No |

### UXR-20261217-crew-v29-7: Empty roster invents behaviour and offers no action

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | `crew-in-rail` empty state and Crew page |
| Issue | "The Engine adds crew roles when a Voyage needs them. Each one appears here, and you can talk to it." H1 says an empty roster shows a single "Start First mate" action, and the app never invents roles. The page has no action. The rail reads "No one yet" while the page reads "No crew yet". The "Crew" eyebrow repeats the breadcrumb, and v28 ruled "No eyebrow". |
| Evidence | `-empty.png`; `crew.html` lines 35, 50, 127–128; `d3-plan.md` H1 |
| Authority | Host plan H1; v28 desk layout (no eyebrow); editorial restraint |
| User impact | A dead end: the person is told to wait for something that won't happen. |
| Correction | Heading "No crew yet", one line if any is needed, and a primary "Start First mate". The rail and page use the same words. Remove the eyebrow (the sign-in page too). |
| Acceptance criteria | The empty render has one action, no invented behaviour and no eyebrow. |
| Design system gap | No |

### UXR-20261217-crew-v29-8: The quit sheet misses the states that matter and doesn't trap focus

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | `quit-with-crew-working` |
| Issue | 1. It asks only when a role is "starting or working", so it silently stops a role that is waiting on the person with a permission open, or one with an answer in flight. The plan-quit record also asks for those, and has stopping, stuck and unconfirmed states. v29 doesn't reference them.<br>2. The step lines ("Updating the plan", "Writing the ruling", "Wiring the host") have no Engine or host source (enrollment §9 item 19).<br>3. "What the Engine recorded is." is a fragment, and it repeats finding 1's "kept" claim.<br>4. It doesn't say the roles can be resumed.<br>5. In the running mock, Tab leaves the sheet for the page behind it, and Escape doesn't cancel it. |
| Evidence | `-quit.png`, `v29-fieldnotes-1440-quit.png`; `crew.html` lines 131–136; headless run: Tab from "Stop crew and quit" reached BODY and then the ship switcher, and the sheet was still present after Escape |
| Authority | Plan-quit record; enrollment §9 item 19; macOS sheet behaviour (Escape cancels, focus contained); `ux-review.md` accessibility |
| User impact | The person quits while a role waits on them and loses a pending request without warning. Keyboard users can wander behind a modal they can't dismiss. |
| Correction | Ask when any role is starting, working, waiting on the person, or has an answer in flight. Cite the plan-quit record's stopping, stuck and unconfirmed states. Describe each role by its state word ("Working since 11:20", "Waiting on you"), not invented step text. Body: "Quitting stops them now. You can resume each one when you reopen Marlotte." Contain focus and make Escape cancel. |
| Acceptance criteria | Renders cover waiting-on-you and answer-in-flight. No step text without a source. A keyboard run shows focus contained and Escape cancelling. |
| Design system gap | No |

### UXR-20261217-crew-v29-9: "Hold it here instead" and "Take back" hide their consequence

| | |
|---|---|
| Kind | Quality |
| Severity | Major |
| Surface | Held and given notices |
| Issue | Both take the role from another live session. That session's Engine writes are then refused and its turn stops. Neither button nor the notice says so, and neither asks. "Hold it here instead" is styled `btn quiet`, unlike every other notice action. |
| Evidence | `-held.png`, `-given.png`; `crew.html` lines 86–87 |
| Authority | Enrollment record (handover is an approval, owner-visible); principles (consequence before commitment); components (button hierarchy) |
| User impact | One click silently stops Codex · Terminal's work mid-turn. |
| Correction | Name the effect: "Move Architecture here", with a line saying "Codex · Terminal stops working as Architecture." Route it through the same approval placement as finding 2. Use the standard button style. |
| Acceptance criteria | Renders show the consequence before the action, and both buttons have the same style as the other notice actions. |
| Design system gap | No |

### UXR-20261217-crew-v29-10: The permission card's description is the agent's words in system voice, and focus is lost after an answer

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | `crew-permission-in-conversation` |
| Issue | "Runs the Engine API tests in this worktree." comes from the tool input (the agent's own description), but it sits under the command in Marlotte's voice, on a security prompt. "Worktree" is a technical-layer word. In the running mock, pressing Allow once moves focus to BODY. The action card requires the card to hold focus, named by its new state. |
| Evidence | `-ask.png`; `crew.html` line 99; headless run: focus "Allow once" before Enter, BODY after Enter and after the outcome |
| Authority | `components.md` action card (focus after answer); enrollment §8.9 (agent content kept apart from authority); product terminology |
| User impact | A misleading description could make a destructive command look harmless. Keyboard and screen-reader users lose their place right after deciding. |
| Correction | Mark the description as the role's ("Architecture says: …") in the role's voice styling, or drop it and keep the command. Specify, and build in the mock, that focus moves to the card's outcome line after answering. |
| Acceptance criteria | The description is visibly attributed to the role or absent. A keyboard run shows focus on the card's outcome after answering. |
| Design system gap | No |

### UXR-20261217-crew-v29-11: Portraits clipped to a circle with cover fit

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | `crew-in-rail` row portrait and conversation header portrait |
| Issue | `.crow .av` and `.av.big` use `border-radius:50%; object-fit:cover`. The First mate portrait in the rail is visibly cropped at the edges. The quit sheet's copy of the same portrait isn't cropped. The shared `styles.css` `.av img` uses contain. |
| Evidence | `-ask.png`, `-claim.png` (rail, First mate row) compared with `-quit.png`; `crew.css` |
| Authority | DC04 (contain fit, no forced circular clipping) |
| User impact | The crew's identity art is damaged where it is seen most. |
| Correction | Use the shared avatar treatment (contain, no circular mask). Monogram circles for roles without art can stay. |
| Acceptance criteria | The First mate portrait matches between the rail, header and quit sheet, uncropped, in both themes. |
| Design system gap | No |

### UXR-20261217-crew-v29-12: Three left edges, and the 390 hang collapses

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `crew-conversation` composition |
| Issue | Content starts consistently at the shared desk start. Within it there are three edges: 0 (header portrait, composer, notice), 28 (thread and permission card) and 54 (header text and the source line). The ledger says "names and the header portrait share the edge", which isn't what is drawn: names sit at 28, the portrait at 0. Below 768 the thread hang is removed, so message bodies start at 0 and names at 28. |
| Evidence | `-ask.png`, `v29-midnight-390-ask.png`; `crew.css` (`.src{margin-left:54px}`, `.cm .prose{padding-left:28px}`, `.pcard{margin-left:28px}`) |
| Authority | `desk-layout-details` (v28); DC-A alignment checks; DC05 |
| User impact | A slightly unsettled column. At 390 the names look indented relative to their text. |
| Correction | Choose two edges: the 0 edge for header, notice, composer and portraits, and the 28 thread edge for names, bodies and the card, with the header text and source line also on 28 or 0. Correct the ledger sentence. At 390 keep names and bodies on the same edge. |
| Acceptance criteria | Measured edges in the renders match the ledger's stated edges at 1440, 1024 and 390. |
| Design system gap | No |

### UXR-20261217-crew-v29-13: Glyph meanings drift from v28

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | `crew-in-rail`, header state |
| Issue | The empty ring means both Not started and Waiting for your message, so the rail can't show which sessions are live. The Stale glyph is reused for Interrupted, whose meaning differs from v28 Stale (the Engine recorded a change after First mate's sentence). `.vdot.s-stale` is coloured ink-2, against the ledger's Muted. Lost uses Failed for an unknown outcome (suggestion: the person may read Failed as "it failed"). |
| Evidence | Rail in `-ask.png`, `-reopen.png`, `-lost.png`; `crew.css` `.vdot.s-stale` |
| Authority | `status-glyphs` (v28) |
| User impact | Glyphs stop meaning one thing each. |
| Correction | Give Idle-and-live its own treatment (for example the running ring without the dot), register Interrupted in `status-glyphs` or use Blocked, colour Stale Muted, and consider Blocked or a distinct unknown mark for Lost. |
| Acceptance criteria | `status-glyphs` lists every glyph v29 uses, with one meaning each, and the CSS matches the listed colours. |
| Design system gap | Yes: Idle and Interrupted states aren't in `status-glyphs` |

### UXR-20261217-crew-v29-14: Repetition and jargon in state copy

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Header lines, notices, composer |
| Issue | Lost states the time and "unknown" twice, across the header ("Lost at 11:32 · outcome unknown") and the notice ("Contact lost at 11:32 … What that turn did is unknown"). The composer placeholder "Start the session again" doesn't match the buttons "Start again from the brief" and "Start from the brief". "Nothing is queued" is ambiguous to the person. "Hosted in this desktop · Role bound 09:12" uses technical words (desktop, bound) above deck. The thread's sample "Engine binding" is sample data and isn't judged. |
| Evidence | `-lost.png`, `-reopen.png`, `-engine.png`, `-ask.png`; `crew.html` lines 64, 74, 88–90, 119 |
| Authority | Editorial restraint amendment; product terminology |
| User impact | More reading for the same fact, and words the person doesn't use. |
| Correction | Header: "Lost at 11:32". The notice carries "unknown". Use one label for restart everywhere. "Nothing is queued" becomes "Messages you send now aren't sent later." Source line: "Runs on this Mac · Architecture since 09:12". |
| Acceptance criteria | Each fact appears once per state, and the source line has no technical-layer words. |
| Design system gap | No |

### UXR-20261217-crew-v29-15: At 390 a new request's answers sit under the composer

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `crew-permission-in-conversation`, narrow |
| Issue | In the 390 render the card's Deny and Allow once fall below the docked composer's top edge. The behaviour when a request arrives while scrolled isn't specified. |
| Evidence | `v29-midnight-390-ask.png` |
| Authority | `desk-layout-details` narrow rules; DC-A checks on obstruction |
| User impact | The person sees the request but not how to answer it. |
| Correction | Specify that a new request scrolls into view above the composer, and that the rail glyph and title point to it if the person has scrolled up. |
| Acceptance criteria | The 390 render shows both answers fully above the composer. |
| Design system gap | No |

### UXR-20261217-crew-v29-16: Quit and reopen references don't line up, and the reopen notice omits the turn's outcome

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | Reference set: quit and reopen |
| Issue | Quit lists First mate as working. On reopen First mate shows an empty ring rather than Interrupted. The reopen notice doesn't say the interrupted turn's outcome is unknown, or that files it already wrote stay. |
| Evidence | `-quit.png`, `-reopen.png`, `v29-fieldnotes-1440-reopen.png` |
| Authority | DC08 coherence; charter ("an interruption is not an undo") |
| User impact | The person may think quitting undid the work or that First mate finished cleanly. |
| Correction | Mark every role listed on quit as Interrupted on reopen. Add "What it was doing when Marlotte quit is unknown. Anything it already wrote stays." |
| Acceptance criteria | Quit and reopen references agree for every role listed. |
| Design system gap | No |

## Art direction within DC09

No new artwork. The surface uses the existing First mate portrait at rail and header sizes, and initials monograms for the other roles. The monograms under 12px are decorative and `aria-hidden`, as the dispatch notes. Significant art isn't affected, so AD01–AD08 aren't assessed beyond placement.

| Contract | Result and evidence | Consequence | Correction and retest |
|---|---|---|---|
| AD01 Illustration language | Not tested: no new illustration | None | None |
| AD02 Environmental artwork | Not tested: none present | None | None |
| AD03 Lighting and color | Not tested: no new artwork | None | None |
| AD04 Character consistency | Fail at placement: the First mate portrait is circle-cropped in the rail and header but whole in the quit sheet (`-ask.png` against `-quit.png`) | The same character reads differently across the app | UXR-20261217-crew-v29-11. Retest the rail, header and sheet in both themes |
| AD05 Brand composition | Pass: the emblem in the quit sheet is unaltered in both themes (`-quit.png`, `v29-fieldnotes-1440-quit.png`) | None | None |
| AD06 Visual hierarchy | Pass: portraits stay subordinate to names and state | None | None |
| AD07 Collection coherence | Not tested: no curated set involved | None | None |
| AD08 Customization independence | Not tested: no personal art choices | None | None |

## Craftsmanship checks

Proposal stage: judged on the mock renders, not on native Design Lab output.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | `v29-midnight-1440-ask.png` | 1440 | Midnight | Page content start | Content starts at the shared desk start, on every page | None |
| DC-A02 | Fail | `-ask.png`, `-390-ask.png` | 1440, 390 | Midnight | Thread and header edges | Three left edges; names and bodies part at 390 | UXR-20261217-crew-v29-12 |
| DC-A03 | Pass | `-ask.png` | 1440 | Both | Rail rows | Fixed portrait and status slots; text truncates with an ellipsis | None |
| DC-A04 | Fail | `-ask.png`, `-quit.png` | 1440 | Midnight | Avatar | Circular crop with cover fit | UXR-20261217-crew-v29-11 |
| DC-A05 | Pass | `-claim.png`, `-held.png` | 1440 | Midnight | Notice | One container above the thread, whitespace elsewhere | None |
| DC-A06 | Fail | `-allowed.png`, `-claim.png`, `-given.png` | 1440 | Midnight | Header, rail, card | State projections disagree | UXR-20261217-crew-v29-4 |
| DC-A07 | Fail | `-lost.png`, `-none.png`, `-empty.png` | 1440 | Midnight | Notices, empty page | Repetition, eyebrow, invented behaviour | UXR-20261217-crew-v29-7, -14 |
| DC-A08 | Pass | My 1024 render with a long role name and a long command | 1024 | Midnight | Header, permission card | Long title and command wrap cleanly in the code block | None |
| DC-A09 | Fail | `-390-ask.png` | 390 | Midnight | Permission card and composer | Answers under the composer | UXR-20261217-crew-v29-15 |
| DC-A10 | Pass | `v29-fieldnotes-*` | 1440, 1024 | Fieldnotes | All | Both themes are clean, and the diamond keeps its attention colour | None |
| DC-A11 | Not tested | None | None | None | Motion | Only the spinner moves, and the CSS stops it under Reduce Motion. Not observed at runtime | None |

## Shared component assessment

- Reused: the rail and its row pattern, the status glyphs, the action card (as a variant), the notice slot, the composer, the plan-quit sheet, the source disclosure as label/value pairs.
- Missing shared components: the action card's authority variant (no default, no ⌘↵, equal buttons) isn't in `components.md` (UXR-20261217-crew-v29-3).
- Bespoke where a shared one exists: the avatar treatment in `crew.css` departs from the shared contain-fit avatar (UXR-20261217-crew-v29-11). "Hold it here instead" uses a quiet button where the notice actions are standard (UXR-20261217-crew-v29-9).

## Words and composition

- Product terminology: crew roles are named as data, there is no Job or Fleet, and "session" is used correctly. Technical-layer words leak: "bound", "desktop" and "worktree" (UXR-20261217-crew-v29-10, -14). "Briefing" collides with v28 Home's briefing (UXR-20261217-crew-v29-5). No "supervised" or "online", as the host plan requires.
- Editorial quality: the copy is short and plain, but several sentences assert things that aren't true (UXR-20261217-crew-v29-1, -5, -7). Facts are stated twice in Lost and Not started (-6, -14).
- Visual composition: calm, with one notice and an inline card. Edges are uneven (-12), and the portrait is cropped (-11).
- Interaction quality: projections disagree (-4), focus is lost after an answer (-10), the quit sheet has no focus containment or Escape (-8), and consequential takeovers happen in one click (-9).
- Editorial pass: the input doesn't document one. Findings 6, 7 and 14 are what it would have caught.
- First mate communication (L, [A-008](../amendments/A-008-first-mate-communication.md)): only as far as First mate appears as a role in the rail and the quit sheet. The quit sheet's invented step text ("Updating the plan") would put words in First mate's mouth that no record supports (-8). Otherwise not applicable: no First mate prose is proposed.

## Design decisions

- Existing approved requirements applied: `status-glyphs` and `desk-layout-details` (v28), the action card (`components.md`), DP-6 (permission cards, 16 Dec ruling), the enrollment plan and record (E1, §8.2, §8.9, §8.10, §9), the plan-quit record, and the d3 host plan facts (H1, H2, host rule 3, the control channel).
- Proposed refinements (not approved until the owner says so): all four v29 ledger entries are `open`. My corrections are routine wording and composition fixes for the owning Job to make, not for the owner.
- New decisions needing the owner's approval: only if the UX Principal keeps role claim approval on the conversation page. That reverses the enrollment record's §8.10 placement (UXR-20261217-crew-v29-2). The sign-in copy waits on the open H3 recommendation. It isn't a new decision, but the copy can't be final before it.

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight and Fieldnotes | The 23 references, of which Fieldnotes covers claim, ask, quit and reopen | Fieldnotes for lost, given and empty: no reference |
| Widths | 1440, 1024, 800, 768, 390 | References, plus my own headless renders of the mock at 800, 768 and 1024 | Native widths: proposal stage, no Design Lab render |
| Interaction states | Ask, sending, allowed, denied, closed, claim, held, given, unbound, engine, lost, reopen, quit, starting, none, empty, signin | References and the mock's `s=` and `p=` parameters | Permission sent-but-unconfirmed and lost-after-answer: not designed |
| Assembled composition and long content | Long role name and long command at 1024 | Headless render with injected text | Long thread and many crew rows |
| Visible copy | Every string in the renders and in `crew.html` | Read line by line against `d3-plan.md` and the enrollment brief and record | None |
| Contrast | Not measured | None | No contrast tool run. The glyph and quiet text read clearly by eye in both themes, but that isn't a measurement |
| Keyboard and focus | Tab order on the claim page, overlay rail, permission answer, quit sheet | Headless Chromium (pinned Design Lab Playwright, hidden) driving the mock with the keyboard | Native app focus: no build |
| Names and roles | Rail row titles, glyph labels, Send, Show sidebar, Resize sidebar, notice `role=status`, thread `role=log`, card group, sheet `alertdialog` | DOM inspection in the headless run | The composer input has a placeholder only and no label. Noted, not ranked: the native build will name it |
| Screen reader | None | None | Unverified unless the owner checked it with VoiceOver |
| Text scaling | None | None | Unavailable: not honoured yet |
| Reduce Motion | Spinner stops | CSS media query read | Not observed at runtime |

`scripts/check-guidance` ran: "guidance: ok (544 tracked files)", exit 0. No Design Lab `--shot` or `--report` run: the surface is a browser mock at proposal stage, and no native view exists to render. No app window was opened.

## Engineering handoff

1. Rewrite the state copy against `d3-plan.md`, line by line (UXR-20261217-crew-v29-1, -5, -6, -7). Hold the sign-in and "Runs" copy until H3 is ruled.
2. Move role claim approval to the Needs you band and the Crew section, and leave a pointer on the conversation page. Or get the owner's ruling on §8.10 and cite it (-2, -9).
3. Fix the permission card: attribute the outcome correctly, add the sent and lost-after-answer states, attribute the description, keep focus on the card, and register the authority variant in `components.md` (-3, -10).
4. Drive the header, rail and card from one state (-4). Extend `status-glyphs` for Idle and Interrupted (-13).
5. Extend the quit sheet to waiting-on-you and answer-in-flight, drop invented step text, contain focus and support Escape (-8).
6. Fix the avatar fit, the left edges and the 390 card position. Remove the repetition (-11, -12, -14, -15, -16).
7. Re-render the references and request a re-review.

## Independence

Subagent (`ux-reviewer`), dispatched by the owning Job. I worked from the ledger, the composition doc, the mock, the renders and the host and enrollment plans. I didn't see the UX Principal's conversation or reasoning, and I didn't read another agent's scratch notes about v29.

## Resolution

The UX Principal folded in every finding in revision 2 of the mock and the ledger, then folded in First mate's hosting ruling (revision 3). The references were re-cut: 35 `v29-*` renders, no overflow, no page errors.

| Finding | What changed |
|---|---|
| 1 | Every claim now matches the host plan. Role: checked at start, at resume and before each message. Kept: Claude Code keeps the conversation on this Mac; the Engine keeps only what the role records. Runs: "using your Claude login", which the owner settled on 17 Dec 2026. The reopen notice no longer says the conversation isn't kept. The quit sheet drops the "kept" fragment. "Last thing the Engine recorded" lines are gone |
| 2 | The notice holds no approval. A claim reads "Waiting for you to approve its claim" with "Go to Needs you"; the code is compared there (record §8.10) |
| 3 | No receipt. The host keeps the answer. Outcomes: sending, sent and waiting, allowed, denied, stopped asking, changed, and unknown after an Allow. The authority variant is registered in `components.md` |
| 4 | One state function drives header, rail and card. After Allow once the role reads Working; claim reads Waiting on you everywhere; Given reads Given to another session everywhere. Stopping and Stopped are now ledger state words (hosting ruling) |
| 5 | "Briefing only" is gone. Notices say the session can still talk but the Engine won't take its work as the role |
| 6 | Nobody holds this offers Start Architecture; the composer is disabled until the session runs. Nothing is queued |
| 7 | Empty roster: "No crew yet" in rail and page, "Start First mate", no eyebrow |
| 8 | Quit asks for starting, working, waiting on you and answers in flight; rows use state words; the body says each can be resumed; focus is contained and Escape cancels |
| 9 | "Move Architecture here" says the other session stops working as the role and that the owner approves the move in Needs you |
| 10 | The reason is quoted as the role's: "Architecture says: …". The outcome line takes focus |
| 11 | Portraits use contain, no circle mask |
| 12 | Two edges, 0 and 28, kept at every width |
| 13 | Idle and Unknown glyphs added. Lost uses Unknown. Interrupted uses Blocked, not Stale. Stale is Muted again |
| 14 | Lost states the time once; composer placeholders match the buttons; "Hosted on this Mac" replaces the technical label |
| 15 | A waiting card scrolls into view above the composer |
| 16 | Roles the quit sheet listed read Interrupted on reopen; the notice says the outcome is unknown and what it wrote stays |

Statuses move to `resolved` when the independent recheck confirms them.

## Recheck

| | |
|---|---|
| Date | 2026-12-17 |
| Build | Branch `design/briefing-v28` at 780de6e, with the uncommitted v29 changes (revision 3 of the mock, the ledger, the JSON, `desktop-composition.md`, the `action-card` (authority) row in `components.md`) and the 35 re-cut `v29-*` references |
| Reviewer | `ux-reviewer` subagent, the same reviewer role, in a fresh context |
| Input | The dispatch message, First mate's hosting ruling as relayed in it, and the coordinator's later note that the owner chose their own Claude login. I checked the login choice against `.marlotte/crew/briefs/d3-plan.md` ("H3 settled (owner, 2026-12-17): use the owner's normal Claude login now, shown as 'Using your Claude login'"), so I judged the Runs row and the sign-in page as settled copy |

### Verdict

Approved with nonblocking refinements

All three Blocking findings are fixed on the renders and in the running mock. Every state line now matches a host fact. Approval no longer appears in the conversation. The permission card credits the host, not the Engine, and has the unknown outcome. What remains: one part of finding 4 (the diamond stays on a settled card), one new Major (the thread says "Stopped by you" when the stop wasn't confirmed), and editorial refinements. These are routine fixes for the UX Principal. None goes to the owner. The four entries stay `open` until the owner approves them. This verdict doesn't change that.

### Per finding

I judged each one on my own re-render of all 35 references (`c29.cjs` into a scratch folder: no overflow, no page errors) and a headless keyboard run of the mock. I didn't rely on the Resolution table.

| Finding | Result | What I saw |
|---|---|---|
| 1 | Confirmed | Source disclosure (`-source-open.png`): Runs "Claude Code on this Mac, started by Marlotte, using your Claude login" matches H3 as settled. Kept "Claude Code keeps this conversation on this Mac. The Engine keeps only what Architecture records there" is true to H3's accepted residual. Role is "Checked when the session starts, when it resumes, and before each message you send" (host rule 3). No "isn't kept" anywhere, the quit sheet has no "kept" fragment, and no "Last thing the Engine recorded" lines remain |
| 2 | Confirmed | `-claim.png`, `-390-claim.png`: the notice has only "Go to Needs you" and "You compare its code and approve it in Needs you". No enabled control on any conversation render grants, declines or takes a role. "Ask to hold" and "Move here" request a change, and the owner approves it in Needs you |
| 3 | Confirmed | No Receipt. The outcomes are sending, "sent, waiting for Architecture", allowed, denied, stopped asking, changed and unknown after an Allow (`-sent.png`, `-unknown.png`, `-changed.png`). `components.md` registers the authority variant, and the ledger cites it |
| 4 | Not confirmed (partly fixed) | The header, rail and card now agree. In the keyboard run, "Waiting on you" became "Working" in the header and the rail label as soon as the answer was sent, and claim and Given agree everywhere. But the card title keeps the attention-coloured diamond after it settles: `.pch svg` is `--attention` (rgb 227,180,125) in the allowed, denied, closed, changed and unknown states (`-allowed.png`, `-unknown.png`). The acceptance criterion "the diamond shows only while an answer is owed" is not met. Remaining fix: on a settled card the title takes no glyph, or the outcome's glyph, in Muted |
| 5 | Confirmed | "Briefing only" and "can't act" are gone. The notices say "You can still talk to this session … the Engine won't take its work as Architecture", which is true to host rule 3 |
| 6 | Confirmed | `-none.png`: "Nobody holds Architecture." with a primary "Start Architecture". The composer is disabled with "Start Architecture to send a message". `-startfail.png`: "Nothing was sent." Nothing is queued, as H2 requires. The starting page sends no message |
| 7 | Confirmed | `-empty.png`, `v29-fieldnotes-1440-empty.png`: "No crew yet" in both the rail and the page, one primary "Start First mate", no eyebrow (H1). The lede ("First mate keeps the plan and brings in the rest of the crew as Voyages need them") is consistent with H1's "or by First mate under `crew.roles`" |
| 8 | Confirmed, with a gap carried to -21 | `-quit.png`, `-quitask.png`: the rows use state words, the body says each role can be resumed, and the waiting row says "Its request closes unanswered". Keyboard run: Cancel has initial focus, Tab and Shift-Tab cycle Cancel and "Stop crew and quit" only, and Escape removes the sheet. The answer-in-flight case is in the ledger text but has no row words and no render (-21) |
| 9 | Confirmed | `-held.png`, `v29-fieldnotes-1440-given.png`: "Move Architecture here" in the standard button style, with "Codex · Terminal stops working as Architecture. You approve the move in Needs you." under it |
| 10 | Confirmed | "Architecture says: 'Run the Engine API tests.'", and "worktree" is gone. Keyboard run: focus on "Allow once" → Enter → the card while sending → `.pco` "Allowed once at 11:35 · sent, waiting for Architecture" → `.pco` "Allowed once at 11:35". Deny by pointer ends on `.pco` "Denied at 11:35" |
| 11 | Confirmed | The First mate portrait is whole at contain fit, with no circle mask, in the rail (zoomed 3x, both themes), the header and the sheet |
| 12 | Confirmed | Measured left edges: 306/334 at 1440, 16/44 at 390. The header, source line, notice, composer and message portraits are on the first edge, and the names, bodies, tool lines and card on the second. They match the ledger sentence |
| 13 | Confirmed | The v29 rail table lists Idle and Unknown as additions, Lost uses Unknown, Interrupted uses Blocked (Muted), and `.vdot.s-stale` is Muted. The v28 `status-glyphs` table itself is rightly left unedited while v29 is `open`. See -22 on how legible Idle is |
| 14 | Confirmed | Lost states its time once, in the header ("Lost at 11:32"). The composer placeholders match the buttons. "Hosted on this Mac" replaces the technical label. The ask-then-lost case adds a new repetition (-18) |
| 15 | Confirmed | At 390 the card's answers end at 741 and the composer starts at 772. `scrollIntoView` and `scroll-margin-bottom` keep a waiting card above the composer |
| 16 | Confirmed | `v29-fieldnotes-1440-reopen.png`: First mate and Desktop builder (both listed in the quit sheet) read Interrupted, as does Architecture. The notice says the outcome is unknown and that what it wrote stays |

The hosting ruling is reflected honestly. There is one session per role, and "Hosted on this Mac" names no shared session. "Nobody holds this" offers Start, and an empty roster offers "Start First mate". Nothing beyond the live session's thread is shown or promised. The state words cover all seven supervisor states (Waiting for your message, Starting, Working, Waiting on you, Stopping, Stopped, Lost). A stop that can't be confirmed reads "May still be running", never Stopped, in the header, the rail and the notice. "Lost" says nothing was resent. No cap or usage UI. The exception in the thread is -17.

### New findings

#### UXR-20261217-crew-v29-17: The thread says "Stopped by you" when the stop wasn't confirmed

| | |
|---|---|
| Kind | Compliance |
| Severity | Major |
| Surface | `crew-conversation`, May still be running (and Stopped) |
| Issue | In `-stopunsure.png` the header reads "May still be running" and the notice "Marlotte couldn't confirm Architecture stopped", while the last thread line reads "Stopped by you · 11:41" (`crew.html`, `tail.stopunsure`). The page asserts and denies the stop at once. The line also uses the terminal glyph, so a person's action reads as a tool the role ran |
| Evidence | `v29-midnight-1440-stopunsure.png`, `-stopped.png`; `crew.html` thread `tail` |
| Authority | Hosting ruling ("a stop that can't confirm the process is gone shows 'may still be running'"); the ledger's own rule "A stop that can't confirm the process is gone reads 'May still be running', never Stopped"; charter, true state |
| User impact | A person scanning the thread sees "Stopped" and trusts that nothing is running, which is exactly what this state exists to deny |
| Correction | In May still be running, the line records the action, not the result: "You pressed Stop · 11:41". Keep "Stopped by you" only once the stop is confirmed. Draw it as an event line without the terminal glyph (no glyph, or the stop icon), in both states |
| Acceptance criteria | No render in which the state isn't Stopped contains the word "Stopped". The stop line has no tool glyph |
| Design system gap | No |

#### UXR-20261217-crew-v29-18: Ask then lost states "unknown" and "Nothing was resent" twice

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `crew-permission-in-conversation`, unknown outcome under the Lost notice |
| Issue | `-unknown.png`: the notice reads "What that turn did is unknown. Nothing was resent." and the card's outcome reads "The session ended before it said what happened. Nothing was resent." Two boxes on one screen say the same two facts |
| Evidence | `v29-midnight-1440-unknown.png` |
| Authority | Editorial restraint amendment (say a fact once); UXR-20261217-crew-v29-14's acceptance criterion "Each fact appears once per state" |
| User impact | More reading for the same fact, in a moment that is already alarming |
| Correction | The card says only what is particular to it: "Allowed once at 11:35. Outcome unknown." The notice carries "Nothing was resent" |
| Acceptance criteria | In the ask-then-lost render, "Nothing was resent" appears once |
| Design system gap | No |

#### UXR-20261217-crew-v29-19: The role's standing is stated three times when a notice shows

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | `crew-conversation` state line, source line and role notice: claim, unbound, held, given |
| Issue | Claim: "Waiting on you" (header), "Claim waiting for you" (source line), "Waiting for you to approve its claim" (notice title), then "approve it in Needs you" twice in the notice. Given: "Given to another session", "Given to Codex · Terminal", "Architecture moved to Codex · Terminal", with the holder named three times. The source line also joins with "·" a name that contains "·" ("Hosted on this Mac · Given to Codex · Terminal"), so it reads as three parts |
| Evidence | `-claim.png`, `-held.png`, `v29-fieldnotes-1440-given.png`, `-unbound.png` |
| Authority | Editorial restraint amendment; DC-A07 |
| User impact | The page spends three lines on one fact before it reaches the conversation |
| Correction | When a role notice shows, the source line reads "Hosted on this Mac" alone. The notice is the one place for the standing. In the claim notice, drop "You compare its code and approve it in Needs you." or the body's second sentence. "Go to Needs you" already says where |
| Acceptance criteria | Each standing is stated once outside the header state line in claim, unbound, held and given |
| Design system gap | No |

#### UXR-20261217-crew-v29-20: "Start from the brief" names a thing the person can't identify

| | |
|---|---|
| Kind | Compliance |
| Severity | Minor |
| Surface | Lost, Stopped and reopen actions, and their composer placeholders |
| Issue | "The brief" is the host plan's word for the role's starting instructions. It isn't in `product-terminology.md`, nothing on the page shows what it is, and "brief" already means a Voyage's brief elsewhere. Finding 5 removed "briefing" for this collision. "Brief" brings it back |
| Evidence | `-lost.png`, `-stopped.png`, `-reopen.png`; placeholder "Start from the brief to send a message" |
| Authority | Product terminology (one meaning per word); UXR-20261217-crew-v29-5 |
| User impact | The person can't tell what the button discards or keeps against Resume |
| Correction | Say what it does: "Start a new session" (placeholder: "Start a new session to send a message"), beside Resume where both apply |
| Acceptance criteria | No v29 copy uses "brief" for the role's starting context |
| Design system gap | No |

#### UXR-20261217-crew-v29-21: The quit sheet has no words for an answer in flight, and focus after Cancel isn't specified

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | `quit-with-crew-working` |
| Issue | The ledger asks the sheet to appear when "a role has an answer in flight", but specifies no row words and has no render for it. After Escape or Cancel the mock leaves focus on BODY (keyboard run), and the ledger doesn't say where focus returns |
| Evidence | `-quit.png`, `-quitask.png`; headless keyboard run |
| Authority | UXR-20261217-crew-v29-8 acceptance criteria (renders cover answer in flight); macOS sheet behaviour |
| User impact | The builder has to invent the line that tells the person their Allow may not land |
| Correction | Add the row, for example "Allowed once at 11:35, not yet confirmed. Quitting may leave its outcome unknown.", and a render. State that Cancel returns focus to what had it before the sheet |
| Acceptance criteria | A render shows the answer-in-flight row. The ledger names the focus return |
| Design system gap | No |

#### UXR-20261217-crew-v29-22: Idle and Working are hard to tell apart at 12 pt

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | `crew-in-rail`, Idle glyph |
| Issue | At 1x in the rail, Idle (a faint ring around a 1.9 hollow ring, Ink 2) and Running (a faint ring around a 2.5 filled dot) read almost the same. In `-ask.png`, UX Principal and First mate look alike until zoomed |
| Evidence | `v29-midnight-1440-ask.png`; my 3x crops of the rail in both themes |
| Authority | `status-glyphs` (one meaning each; colour never alone) |
| User impact | The person can't tell at a glance which roles are busy |
| Correction | Make Idle visibly different in shape: the faint outer ring only, or a solid ring with no centre. Check it at 1x in both themes |
| Acceptance criteria | Idle and Running can be told apart in a 1x rail render |
| Design system gap | No |

### Craftsmanship checks (recheck)

Proposal stage: judged on mock renders, not native Design Lab output.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | Pass | `-ask.png` | 1440 | Midnight | Page start | Shared desk start | None |
| DC-A02 | Pass | `-ask.png`, `-390-ask.png` | 1440, 390 | Midnight | Edges | Two measured edges at each width | None |
| DC-A03 | Pass | Rail crops | 1440 | Both | Rail rows | Fixed portrait and glyph slots | None |
| DC-A04 | Pass | Rail crops, `-quit.png` | 1440 | Both | Avatar | Contain, no mask | None |
| DC-A05 | Pass | `-claim.png`, `-ask.png` | 1440 | Midnight | Notice, card | One notice and one card, nothing else boxed | None |
| DC-A06 | Fail | `-allowed.png`, `-unknown.png`, `-stopunsure.png` | 1440 | Midnight | Card title, thread | Settled card keeps the diamond; thread says Stopped when unconfirmed | UXR-20261217-crew-v29-4, -17 |
| DC-A07 | Fail (minor) | `-claim.png`, `-given.png`, `-unknown.png` | 1440 | Both | Source line, notices | Standing and outcome repeated | UXR-20261217-crew-v29-18, -19 |
| DC-A08 | Pass | `-1024-ask.png`, `-390-ask.png` | 1024, 390 | Midnight | Title, command | Wraps cleanly, no overflow in any of 35 renders | None |
| DC-A09 | Pass | `-390-ask.png`, `-390-claim.png` | 390 | Midnight | Card, notice, composer | Answers above the composer; 44pt targets | None |
| DC-A10 | Pass | `v29-fieldnotes-*` | 1440, 1024 | Fieldnotes | All | Clean; the diamond keeps its attention colour | None |
| DC-A11 | Not tested | None | None | None | Motion | Spinner only; the Reduce Motion rule was read in CSS, not observed | None |

### Words, composition, First mate communication

- Terminology: no Job, Fleet, "supervised", "online", "bound" or "worktree". "Brief" is the one left (-20).
- Editorial: much tighter than the first pass. The rest is repetition (-18, -19).
- Composition: calm and consistent in both themes. In Stopped, Resume and "Start from the brief" sit in the thread at the 28 edge, while Lost and reopen put theirs in a notice. That is a deliberate choice in the ledger, and I note it without ranking it.
- First mate communication (L): First mate appears only as a rail row and a quit-sheet row, with state words and no invented step text. Otherwise not applicable.

### Validation coverage (recheck)

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Midnight; Fieldnotes for ask, claim, lost, given, empty, reopen and quit | My re-render of all 35 references, read by eye | Fieldnotes for stopunsure (I rendered it at 1024 but didn't rank it separately) |
| Widths | 1440, 1024, 768, 390 | References plus my 768 claim render | Native widths: no build |
| States | All 20 screens and the 8 request states | Mock `s=` and `p=` parameters; text extraction per state | Answer in flight in the quit sheet: not designed (-21) |
| Keyboard and focus | Allow once by Enter, Deny by pointer, quit sheet Tab, Shift-Tab and Escape | Headless Chromium driving the mock, reading `document.activeElement` | Native focus: no build |
| Names | Rail glyph labels match the header words for every role | DOM read | Screen reader: unverified, the owner hasn't checked it with VoiceOver |
| Contrast | Not measured | None | No contrast tool run |
| Text scaling | None | None | Unavailable |
| Reduce Motion | CSS rule read | None | Not observed |

No Design Lab `--shot` or `--report` run: this is an HTML mock, and no native view exists. No app window was opened. All rendering was headless Chromium.

### Engineering handoff (recheck)

1. Drop the diamond from a settled card's title (-4).
2. In May still be running, record the action, not "Stopped"; give the stop line an event glyph (-17).
3. Remove the repetitions (-18, -19) and rename "Start from the brief" (-20).
4. Add the answer-in-flight quit row and the focus return (-21). Consider a more distinct Idle glyph (-22).

None of these needs the owner. The four entries stay `open` until the owner approves the design.

## Refinements (revision 4)

The owner asked for these before approving. First mate accepted the five places the design departs from the D3 host plan. The UX Principal folded in the open findings in revision 4 of the mock (commit a834666) and re-cut the references: 36 `v29-*` renders, no overflow, no page errors.

| Finding | What changed |
|---|---|
| 4 | The diamond shows before the card's question only while an answer is owed. Once answered or closed, the question takes the tool glyph, and the outcome line carries its own |
| 17 | May still be running ends with the event line "You pressed Stop". "Stopped by you" appears only once the stop is confirmed. Both are event lines with no glyph |
| 18 | The card reads "Allowed once at 11:35. Outcome unknown." The Lost notice alone says nothing was resent |
| 19 | While a role notice shows, the source line reads "Hosted on this Mac" alone. The claim notice drops its line about Needs you; its button says it |
| 20 | "Start from the brief" is now "Start a new session", and the placeholder is "Start a new session to send a message" |
| 21 | New answer-in-flight quit row, "Allowed once at 11:35, not yet confirmed. Quitting may leave its outcome unknown.", with its render `v29-midnight-1440-quitsent.png`. Cancel and Escape return focus to what had it before the sheet |
| 22 | Idle is a ring crossed by a short bar, with no centre dot, so it can't read as Running. The dashed ring was not used: it already means "Done, First mate will accept" |

These are routine refinements of an approved verdict, so they were not sent back for another review. Not checked: contrast, a screen reader, Reduce Motion and native renders, as before.
