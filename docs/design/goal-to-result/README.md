# Goal to result

A clickable design for Marlotte's main journey: give First mate a goal, approve the plan, follow the work, see the result, accept it or send it back. **Status: proposed.** It is a design, not app code, and no contract follows from it.

It extends the Home, Voyage overview and acceptance page in version 28 of the [design ledger](../design-ledger.md#the-briefing-version-28) (v28), which the owner approved. v28 wins unless the difference is listed [below](#differences-from-v28).

Every name, message, time, picture and result here is made up. The strip above the app says "Sample data" in every picture and is not part of the app.

Open [index.html](index.html) in a browser. It needs no server. The strip picks the screen, state, plan or result, theme and size. "Shows" switches between what works today and what is planned. "Time passes" brings the crew's side of the story, such as a plan arriving. The page links the app's own [theme.css](../../../workspace/design/theme.css) and art. [design.css](design.css) holds only what it adds.

## Screens

| Screen | What the owner does |
|---|---|
| Home | Asks First mate from the field at the foot, opens what needs them |
| Voyage overview | Sees what needs them, the plan, outcomes and decisions |
| Sitting | Answers a question, or approves a plan with its steps in view |
| Review | Looks at one finished step, its pictures and checks, then accepts it or sends it back |
| Quiz | Answers First mate's questions before it plans |
| Page | Writes in the plan's Page: why the plan is what it is |
| Decisions | Sees which of the Ship's rules hold and the choices already made, and changes one. See [Decisions](#decisions) |

Sitting and Review share one answer form: choose, add words, press "Record answer". Quiz and Page are described [below](#quizzes-and-the-plans-page).

The owner is asked after each finished step, as v28 has it. That is the design to build. The strip names which group a review belongs to:

| Label in the strip | Reviews |
|---|---|
| Approved, build this | One finished step: the first, the middle ones, the last, a failed check, two waiting, one that came back, a long plan, no pictures |
| Planned, needs data | A preview, a missing preview, risk and undo |
| Proposed, not approved | One ask for the whole Voyage |

"Approved" covers v28's ask after each step. The [differences from v28](#differences-from-v28) still need a review, and the parts below marked planned need data no record holds.

## Today and planned

"Today" is this design with only what the app and its records hold at `a8f65660`. Later work on `main` isn't compared. It is not a copy of the app's current step page. Live crew sessions inside the app are neither approved nor available, so the planned half is a proposal.

| | Today | Planned |
|---|---|---|
| Asking First mate from Home | Says it isn't possible and where to start First mate. No field, no button | v28's field. The goal is quoted back with its time |
| First mate's note on Home and Overview | Left out | Shown, and marked when it is older than the latest change |
| Crew in the rail and on steps | Names only, as text | Links to each role's conversation page, from the [v29](../reviews/2026-12-17-crew-conversation-v29.md) crew conversation design |
| Recording an answer | Recorded. "Marlotte can't message First mate yet, so tell First mate yourself." | Recorded. "First mate has your words." |
| Checks on a step | Counts, such as "1 of 2 checks failed". The commands are under "Evidence and checks" | A plain sentence each, and what wasn't checked |
| Pictures | On the Voyage overview, under "Visual evidence": a title, its journal number and a "Screenshot" button. None on the step | On the step they belong to, Before and Now, with a caption |
| When an item started waiting | "Asked" and the time, for decisions only | "Waiting since", for steps too |
| First mate's view of a step | Left out | "Recommended" beside Accept, or "No recommendation from First mate" |
| Receipt link | Left out | Shown after an answer is recorded |
| What it allows, Main risk, Undo | Left out | Each shown only when recorded. One sample step has them |
| Opening a preview | "No working preview yet.", only when one was expected | "Open preview", only when one was recorded |
| Adding an accepted result to the product | Not available, and says so. No button | Not designed here |

Accepting needs words today. As planned they are optional, as in v28. Nothing that waits for amendment A-011 appears: no "Accepted by First mate" and no "Since you looked".

## Quizzes and the plan's Page

These follow the owner's rulings of 23 December 2026, in [docs/DECISIONS.md](../../DECISIONS.md#owner-rulings-23-dec-2026). How they look and work is **proposed**. None of it exists today: with "Shows" on Today, each screen says so and has no button that does nothing.

| Moment | What happens |
|---|---|
| A clear goal | First mate goes straight to a plan. "First mate assumed" lists what it filled in |
| A goal that could mean different plans | A quiz, one question at a time. Each says what the answer changes. Earlier answers stay above it with "Change" |
| Own words | On a choose-one question, typing clears the choice, and choosing sets the words aside. On pick several, "Anything to add?" keeps both. First mate says how it understood them and what they add to the plan. "Yes" or "Say it another way" |
| The last answer | "Saves your answers as decisions for Studio Bookings." shows before it is pressed |
| Skipped | First mate goes with its own pick, listed as an assumption. Nothing is saved to the Ship |
| Left halfway | Answers are kept. Home and the Voyage say "2 of 3 answered", and "Continue" opens the next question |
| A question changed after it was answered | It is asked again with nothing chosen. The old answer is quoted and not counted |
| Finished | "Saved as decisions for Studio Bookings", with each answer as the decision it became and "Change" |
| Carried through | Every answer, picked or written, shows in the same words in the plan's step, in Decisions and in the result. One written in the owner's words is carried as written, with its question beside it in Decisions. A result with nothing to draw has no picture |
| A later Voyage | It follows the Ship's decisions and doesn't ask again, unless [something suggests one no longer fits](#when-an-earlier-decision-may-no-longer-fit). Its plan lists the rules that apply. With an older Engine it says "Already decided" |
| A choice changes | Its question is asked again, with what will happen beside "Save". See [Changing a choice](#changing-a-choice) |
| A rule changes | It applies to all work from now on. Finished work stays. Approved plans keep their steps. First mate asks if a step should change. Plans not yet approved are made again |
| Crew finds something that changes the plan | The steps it affects pause. The others carry on. One decision shows the new plan whole, with each step's standing |

A question is asked only when its answer changes the plan. Quiet hours don't, so they are listed under "First mate assumed". Once a rule holds them, the plan lists the rule instead.

**The Page is one continuous text.** It looks and behaves like the app's editor on `desktop/page-writing` (`workspace/browser/page-writer.ts`): title, headings, bullets, to-dos and quotes, with Enter, typed marks, paste and undo. [page.js](page.js) is a smaller copy of that behaviour for this design. It adds two kinds of block that editor doesn't have:

| Block | What it does |
|---|---|
| Sketch | Moves by its handle, dragged or with the arrow keys. Sketches next to each other share a row. Delete removes it and ⌘Z brings it back |
| Quiz answers | Linked from Decisions, so it shows the current answers. It moves the same way and is changed in Decisions |

**Approval covers the steps, not the Page.** Editing the Page after approval changes no step. The Page says so, and offers "Ask for a new plan". The approved plan stays until the owner approves another.

Choices left open in the design ledger, settled here as proposals:

| Open question | Proposal |
|---|---|
| Two or four pictures | Two sit side by side. Four are two by two, picture on the left |
| Narrow windows | One option in each row, with a small picture on the left |
| Text for a picture | Each picture says what it shows. Its button is "Enlarge" and that description. Enlarging never chooses |
| An option without a picture | "No picture" in the same place, so the options stay in line |

A quiz answer is saved with "Next", or "Finish" on the last. The [inline discussion](../../crew/inline-discussion.md) design says only "Record answer" submits. A quiz is a conversation, so it uses the lighter word. That design is only proposed, and now names this exception. "Discuss" sits beside it and never answers.

## Decisions

**None of this is built.** The strip says "Decisions aren't built" on every screen that shows them. It follows two rulings of 23 December 2026, "Programs catch drift" and "Rule enforcement is part of Marlotte", in [docs/DECISIONS.md](../../DECISIONS.md#owner-rulings-23-dec-2026). How it looks and works is **proposed**.

Decisions holds two kinds of thing the owner has settled:

| Kind | What it is | Shows |
|---|---|---|
| Rules | Limits on all work, such as "Reminders are at most 120 characters." | Whether each holds, and who checks it |
| Choices | One-off answers from a quiz, such as "Reminders arrive on the lock screen." | Its question and the answer. "Later Voyages follow these." Nothing checks them, so they have no state |

Two sample Ships go from goal to accepted result: Studio Bookings, and Garden Club, a newsletter with no software. "Ship" in the strip switches between them. Garden Club has one straight way through. Studio Bookings also draws the turns.

| Moment | What the owner sees |
|---|---|
| Every rule | What needs them, then Broken, "Not checked in a finished step", Kept, and "Not used yet" for a rule no finished work has used. Each says whether a program or the crew check it |
| One rule | Their own words, where it was decided, who checks it and how often it stopped work |
| Changing a rule | A limit is changed as a number. The consequence is the same everywhere: "Applies to all work from now on. Finished work stays." |
| A plan | How many apply, such as "3 rules apply", under its summary, and any that weren't checked. The list has only the rules its steps use. On a phone, "Change the plan?" shows only the count, so every choice stays in view |
| Work breaks a rule the crew can keep | It goes back to the crew, who keep the rule and carry on. The step says so in one line. Nothing appears under Needs you, on Home or in a notice |
| Keeping a rule would cost part of the goal | One question. Each answer says its limit and its cost. First mate recommends the narrowest exception, this Voyage or issue only. Only the owner can answer |
| A plan must grow | The existing "Change the plan?" question. Only the owner can approve it |
| No program holds a rule | A crew member who didn't do the work checks it before the work reaches the owner |
| Lookout finds a program that fits | Nothing to answer. The rule says "A program checks this" and since when. Lookout recommends it and First mate turns it on, only within what the owner already lets the Ship run. A program that needs new access is asked about once, as access, not once for each rule. Until it is answered, the rule still says "The crew check this". That question isn't drawn here, and must be before it is built |
| A new program finds finished work that breaks the rule | The rule is listed as Broken and the work goes to the crew |
| A result | The rules it kept and who checked each. If a check didn't run it says "Not checked" with the rule, and First mate doesn't recommend Accept. Accepting still needs no words, so the rule is named under the summary, and "with 1 rule not checked" stands beside "Record answer", on the receipt and on the accepted step. In Decisions the rule is under "Not checked in a finished step", with the step's name, until a check runs |

An older Engine shows no rules on a plan or result, and the Decisions screen says why.

### Changing a choice

The owner ruled that a finding that changes an approved plan pauses only the steps it affects, and he decides. A changed choice works the same way.

| Moment | What happens |
|---|---|
| Before he changes it | "First mate makes a new plan for you to approve. “Send the reminder” goes on hold until you decide." The step is named from the plan as it stands. When none is held, it says "Nothing goes on hold." |
| Saved | The approved plan stays. Accepted steps stay accepted, the steps the choice affects say "On hold", and the others carry on |
| The choice affects an accepted step | That step keeps its words and its result. The new plan adds a step to change it |
| The new plan is ready | "Approve the new plan?" He approves it, keeps the approved plan and his earlier choice, or asks for changes |
| He changes it back first | Work carries on from the approved plan |
| No plan is approved yet | First mate makes the plan again. Nothing is on hold |

A second changed choice after the new plan is approved isn't drawn, so Decisions shows no "Change" then.

### When an earlier decision may no longer fit

**Proposed, and none of it is built.** It answers the owner's ruling of 23 December 2026 that the quiz is where decisions that have gone stale are caught, in [docs/DECISIONS.md](../../DECISIONS.md#owner-rulings-23-dec-2026). "Goal" in the strip switches between the first goal and three later ones in each Ship: nothing in doubt, one decision in doubt, and several. [again.js](again.js) holds them.

Later work follows past decisions without asking. A decision is asked about again only when there is a sign. Age is never one.

| Sign | Who sees it | What the owner reads |
|---|---|---|
| A rule or plan still follows an earlier version of a decision | The Engine | "On April 20 you decided to keep phone numbers too. This rule still leaves them out." |
| Something the decision relied on was changed | The Engine | "Since April 14, students can also book on the website. They may not have the app." |
| Work keeps breaking it, or the owner keeps allowing exceptions | The Engine | "You've allowed a longer reminder 3 times since March." |
| The new goal seems to go against it | First mate, as an opinion | "I think this goal goes against your rule: …" It marks nothing in Decisions. The plan mentions it only when he skips the question |

How many exceptions make a sign is a Ship setting. It starts at 3. After "Keep it", the count starts again.

| Moment | What happens |
|---|---|
| The question | One more in the quiz, counted with the others. The title asks it, the line under it says what changed, then his earlier answer with its date, its Voyage and why. "Keep it", "Change it" or "It no longer applies". "Change it" says what First mate suggests. What each does shows beside the button once it is chosen |
| Keep | Work follows it as before. "This question won't come back unless something else changes." |
| Change | The new answer is picked, written or typed as a number in the same place. "Applies to all work from now on. Finished work stays." |
| No longer applies | Nothing follows it from now on. If the plan still needs an answer, First mate picks one and lists it under "First mate assumed" |
| Skipped | The decision still holds and the sign stays, so a later goal can ask. The quiz's last screen and the plan both say "You skipped this. Still followed, but it may no longer fit." and why. It is never listed as something First mate assumed |
| Several in doubt | At most two are asked, and only ones whose answer would change this plan. The ones that change the most steps come first, then the oldest sign |
| The rest | They still hold. The plan says "3 rules apply, 1 may no longer fit" and why. Decisions lists every one under "May no longer fit", where "Answer now" asks that question alone: "Still followed. First mate asks about two at most for each goal." Once answered, a decision this plan uses stays on the plan with his answer |
| None in doubt | Goal, quiz, plan and Voyage are as they were |
| On the plan | "Earlier decisions" lists the ones he was asked about: "You kept this", "You changed this" with what it was before, "You ended this" or "You skipped this" |
| In the Voyage | The same list, and a line under "Decided" for every answer he gives, in order. "Before" and "You ended" name what held just before that answer, never an older one. While a new plan waits, the approved plan keeps its answers and says "You have since ended it." or what he has since changed it to |
| Asked again after he changed or ended it | The question adds what he said today, and "Keep it" reads "Go back to the first answer" |
| In Decisions | Kept and changed ones stay in their place, marked. Ended ones move to "No longer apply". Each counts only the Voyages under way that still follow the earlier answer. Its page also names the finished ones, which stay as they are. After two changes the page shows the answer just before and the first one |
| Another Voyage under way follows it | The question says so before he saves. First mate asks on Home once the plan with the new answer is approved, never before: change its plan too, or let it finish as approved. What he records stands until he answers again. If he later changes the decision once more, the new question says what he chose before |
| Changed after the plan is approved | As in [Changing a choice](#changing-a-choice). The steps it affects go on hold, accepted ones stay, the others carry on, and one decision shows the new plan. If an affected step was already accepted, the new plan adds a step. Until he approves, the approved plan and its earlier answers stand. "Keep the approved plan" puts the earlier answer and its reason back, says so under "Decided", and undoes nothing else |

**Why he decided it** is kept with each decision, on its page in Decisions.

| Where it comes from | Shown as |
|---|---|
| The line the quiz showed under the answer he picked, word for word | "First mate's note", with "Edit". It is never in quotes. Saved without a change, it stays First mate's |
| What he types under "Why?", or in "Edit" | His words, in quotes |
| Neither | "Add why". Nothing is made up |

A new answer is marked the same way: "You chose" for one he picked, "You accepted" for First mate's wording left as it was, and "You wrote" only for his own words.

The first goal's quiz is unchanged, so this costs him nothing. "Why?" is asked only when a decision is in doubt, and is optional.

#### Data each sign needs

Compared with `ops/decisions.rs`, `ops/rules.rs` and `docs/amendments/draft-ship-rules.md` on branch `engine/rules` at `ff9ff90b`, which isn't on `main`. Read in the source, not seen at runtime.

| It needs | That branch has | No record holds |
|---|---|---|
| **Follows an earlier version** | Decisions have revisions and can replace one another. Reading one lists the rules and plans that follow it, and which are `behind` | A list of every one behind in a Ship. Plans there belong to one assignment, not a Voyage. An accepted assignment's plan is still listed, so finished work must be told apart |
| **Relied on something that changed** | `replaces`, between two decisions | What a decision relied on. First mate would propose the link when the answer is saved, and the Engine would then compare revisions. Only another decision can be compared, because the Engine can't see that the world changed |
| **Keeps being broken or excepted** | Every answer to a rule is kept, with its reason | A list or count of them across a Ship. An exception as a record of its own. The Ship setting for how many make a sign |
| **The goal goes against it** | Nothing | First mate's doubt, the decision and version it is about, and that it is an opinion |
| **Keep** | Nothing | The sign he was shown and his answer to it, so the same sign doesn't ask twice |
| **No longer applies** | A rule can be retired. The draft lists ending a decision without another in its place as not built | An ended decision, when and in which quiz |
| **Why** | The question and his exact words | The reason, who wrote it, and the option it was copied from |
| **What the plan does without it** | Nothing | A plan's assumptions |

Not drawn: accepting a later Voyage's steps and results, changing an answer again after its new plan is approved, and the screen for the exceptions setting.

### What the Engine's records lack for this

Compared with `ops/rules.rs` and `docs/amendments/draft-ship-rules.md` on branch `engine/rules`, unfinished and uncommitted on 23 December 2026. Read in the source, not seen at runtime.

| The screen needs | The records have |
|---|---|
| A limit and its unit, apart from the sentence | Only the sentence |
| When a rule was decided or changed, and whether the words were written or chosen | The words and their source |
| Every rule's state across the Ship | A state for one assignment at a time, from `rules.ready` |
| The plans that follow a rule | Proposed there, not built |
| How often a rule stopped work, and when a step went back | Answers are kept, but nothing lists them |
| A request to change a rule: the new limit, what each answer leads to and the step it pauses | Nothing |
| An exception for one plan | Nothing. The rule changes for the whole Ship or not at all |
| When a program started checking a rule, who turned it on, and what its trial found in finished work | A rule can be "watching". The trial on past work is listed as open |
| Which crew member checked a rule, and that they didn't do the work | Not compared |
| Whether finished work has used a rule yet | Not compared |

### Questions to settle

1. **A rule no program holds.** In the draft, only the owner can answer an enforced one, so each result would wait for them. Here a crew member who didn't do the work checks it first. If that check didn't run, the result still reaches the owner, marked "Not checked".
2. **"A program checks this."** The draft says that until a separate runner exists, a run is only what a crew member reports, and the interface must say so. These words are true only once that runner exists. "Checked by Surveyor" appears only when the Engine recorded Surveyor's check. Claim a separate checker only once the Engine can prove it.
3. **Sending work back.** The draft's Engine reports that work isn't ready and blocks nothing. Holding it needs the owner's approval of a contract change.
4. **How far a plan's limits reach.** [agents.md](../../contracts/agents.md) says a named defect "creates no implicit one-file fence". The draft refuses work outside the areas its plan names. Whether an approved plan is such a fence, and when an incidental edit needs the owner, is not settled here.

## Rules the screens follow

- A step says "In progress" only when the plan records it as running. Otherwise it says "Assigned", with the time.
- An answer never changes what it answered. Pictures, checks, preview and plan revision belong to one exact result and stay through every later state. The receipt says when a check failed.
- An unknown outcome says what the owner chose, and that Marlotte is checking. "Check again" reads. It never sends again.
- Words are kept under the exact plan or result they were written for. When a newer one arrives, they appear as a plain quote under "Your words, not recorded", with a button to use them.
- ⌘↵ records only from inside the answer form, never with a picture or the sidebar open. If the choice is out of view it scrolls to it and asks for a second press.
- The step names and counts come from the current plan: "Step 2 of 4", "2 steps left", and the steps the owner will be asked about next. Accept names up to two of them. With more it says "You'll be asked again after each of the other 7 steps."
- The last step's Accept says "It isn't in Studio Bookings yet", once. After it is accepted, nothing is asked again.
- "If you wait" shows only when this step is the only one holding another back. It goes once the owner has answered.
- Send back returns the step on the page. It stays open, and comes back with a new finish time, "You asked" and the owner's words, and nothing chosen.
- An answer that wasn't recorded says so and says why. The choice and the words stay.
- When an answer finishes while the owner is on another question, a short notice names it. The question, focus and typed words don't change.
- "Surveyor checked these" is said once, for independent checks of that exact version. The exception is marked "Checked by its builder".
- What it allows, Main risk and Undo appear only when there is something recorded to say.
- Approving a plan lets First mate assign its steps. The plan says what happens if the owner waits.
- Marlotte never writes a judgment for the owner.
- A plan or result that was replaced stops asking. Its title says so, with the way to the new one directly below.
- A name the rail cuts off shows in full on hover and keyboard focus.
- An unknown count or time is left out. It is never shown as zero.
- Commands, commits and changed files stay under "Evidence and checks". There are no diffs.

## What changed after the first review

The independent review of the first version required changes. The fixes, in today's wording:

| # | Finding | Fix |
|---|---|---|
| 1 | A failed check became a pass after an answer | The result is part of the address and survives every state. The receipt says "Accepted at 4:11 PM, with 1 check failed" |
| 2 | An unknown outcome claimed success | "You chose Accept at 3:12 PM. Checking whether it was recorded…" The same for Send back and for plans, with the owner's words kept |
| 3 | ⌘↵ acted from anywhere | It needs focus in the form, no dialog or sidebar, and a choice in view |
| 4 | Today's screens implied First mate was told | Every receipt and follow-up says Marlotte can't message First mate yet |
| 5 | Drafts leaked between revisions | One draft for each plan or result |
| 6 | Overview showed a different plan from the one approved | Overview shows the approved revision |
| 7 | The choice came late at 1024 and 390 | Needs you comes first. Record answer stays at the foot, with "Your answer" to jump to the choice |
| 8 | A failed check was easy to miss | Under the summary, first in Checked, and beside Accept |
| 9 | Overview had no way to a finished result | A Needs you item for each finished step. ⌘⇧D goes to the first, or to "Nothing needs you in this Voyage." |
| 10 | Three turns were missing | A question before planning, a failed step, and sending back one named step |
| 11 | Sizes ignored the app's scale | Page text, spacing and controls follow `--scale`, checked at 1.5 and 2 |
| 12 | The page worked under the open sidebar | The page is inert while the sidebar covers it |
| 13 | Needs you could grow without limit | Above five it shows four, then "Show all 6" |

Also taken: each picture dialog is named by its caption, a missing reason is tied to its field, no message is dated before anyone was assigned, a new Ship says where to start First mate, and rows are evenly spaced.

## What changed after the recheck

| # | Finding | Fix |
|---|---|---|
| D-1 | Accepting today didn't say First mate isn't told | The receipt and the accepted Overview both say so |
| D-2 | Today showed things no record holds | No recommendation, no plain sentence per check. A failure is "1 check failed" at the top, beside Accept and in the receipt |
| D-3 | A long Voyage name was cut in the rail | The full name shows on hover and keyboard focus. Escape hides it |
| D-4 | Home's lists were wider than its field | All are 744 px |
| D-5 | A replaced plan still asked for approval | "This plan was replaced", then what happened and "Open new plan". Results do the same |
| D-6 | A failed step looked ordinary in the rail | The Failed icon |
| D-7 | The Ask field was too short to press at 390 | At least 44 px |

Three states were added: two decisions open at once, What it allows with Main risk and Undo, and v28's ask after each step.

## What changed after the second recheck

The recheck passed D-1 to D-7 and asked for the ask after each step to be complete enough to build from.

| Finding | Fix | Pictures |
|---|---|---|
| The path jumped from step 2 to the whole Voyage | Every step is asked about in turn. Then the Voyage shows each one "Accepted by you" and asks nothing | `31`, `08`, `32`, `37`, `39` |
| v28's ask was drawn as second best | It is the default, labelled "Approved, build this". The two proposals have their own label and folder | `07`, `08`, `19`, `proposed/` |
| Nothing said how much was left | "Step 2 of 4", what comes after Accept, and "2 steps left" on the receipt | `08`, `10`, `32`, `37`, `41` |
| A step showed the whole Voyage's pictures | Only its own, with one line saying what they show | `31`, `08`, `32` |
| Three states were missing | A failed check, two steps waiting, and a step that came back | `09`, `42` to `44`, `12` |
| The whole-Voyage picture had an accepted step | Every step says "Reported done" | `proposed/02` |
| Today showed more than the app does | Matched to `a8f65660`: no pictures on the step, captions, waiting time, recommendation or Receipt link | `06`, `13`, `33` to `35`, `53` |
| Failure wording differed from the build | One sentence for each cause | `03`, `46` to `50` |
| The first receipt touched the next question | 24 px between them, and both answers under Decided | `51`, `52` |

An answer that wasn't recorded says one of these:

| Cause | Words |
|---|---|
| The first press couldn't be saved | Not recorded. This Mac couldn't save your answer. Try again. |
| A held answer couldn't be saved | Not recorded yet. This Mac couldn't save your answer. Marlotte will try again. |
| The Engine refused it | Not recorded. The Engine refused it. Try again if you still mean it. |
| Marlotte closed first | Not recorded. Marlotte closed before this finished. Try again if you still mean it. |
| The plan changed first | The plan changed at 9:31 AM, before your answer was recorded. |
| An earlier answer counts | Your earlier answer was recorded: "Approve". This one wasn't. |

## What changed after the end-to-end review

| Finding | Fix | Pictures |
|---|---|---|
| A quiz answer didn't reach the plan, the decisions or the result | All three read the same answer. "Only students who ask" now changes step 1 instead of promising a step the plan lacked | `124`, `125` |
| An accepted result's unchecked rule was listed as Kept | "Not checked", with the step's name, in the list and on the rule | `112` to `114` |
| Garden Club had no goal, quiz or Page | All drawn, with a result for each step | `118` to `123` |
| One-off choices were called rules | The screen is Decisions, with Rules and Choices | `80`, `111`, `115` |
| An unchecked rule wasn't on a phone's first screen | Named under the summary, and on the accepted step | `106`, `116`, `117` |
| A plan opened on a disabled "Record answer" | It says "Choose an answer" until something is chosen | `104` |

## What changed after the last recheck

| Finding | Fix | Pictures |
|---|---|---|
| Changing a choice erased the approved plan and the work under way | Only the steps it affects go on hold, and the new plan waits for the owner | `126` to `130` |
| An answer in the owner's words had lost its question | The question stands with each choice | `131`, `115`, `67` |
| "Not checked" and "Not tested yet" read alike | "Not checked in a finished step" and "Not used yet" | `112`, `113` |

"No pictures were recorded" is gone: a result without pictures shows none. A held step says "On hold" everywhere, as the app does.

## Differences from v28

| v28 | Here | Why |
|---|---|---|
| "In progress" for a step someone holds | "Assigned" unless the plan says running | An assignment doesn't prove work has started |
| No pictures on the acceptance page | Before and Now pictures under the byline. Planned | It is what the owner judges |
| Facts always include Why you're asked, What it allows, Main risk, Undo and If you wait | Each only when it says something recorded | No record supplies the middle three today, and the others often repeat the page |
| Accept says the step counts and what it allows goes live | The step counts, then what the owner is asked next. The last step adds "It isn't in Studio Bookings yet." | Adding it is a separate step |
| No count of steps on the acceptance page | "Step 2 of 4", and steps left on the receipt | The owner answers several times and should see the end |
| Outcomes name their step | The outcome alone | The plan beside it has the numbers |
| Byline names First mate | Names who held the step, and when it finished | That is what the handback records |
| Words alone can be the answer | On a plan or result, words need a choice. On other questions they don't | An acceptance or a return must be one or the other |
| Sitting always has a list of open decisions (v27) | The list shows when two or more are open | A list of one repeats the title, and a plan needs the width |
| The field at Home's foot is one size | Larger on a new Ship | There is nothing else on the page |
| Record answer is full width at 390 | It shares its row with "Your answer" while the choice is out of view | Otherwise nothing leads to the choice |
| Not covered | "Sent to First mate" under Home's heading until there is a reply | A goal just sent needs a place |
| Not covered | "Changed" and "New" marks on a plan's steps | The owner sees what a new plan did with their words |
| Rail has no crew | Crew group under Voyages | From v29 |

## States

| Screen | States |
|---|---|
| Home | Start, goal sent, quiz ready, quiz half done, plan ready, clear goal, plan that follows a decision, step on hold, choice changed, choice changed and plan ready, under way, two questions, step done, two steps done, step accepted, many waiting, sent back, every step accepted, nothing needs you, note is old, new Ship, not sent, loading, offline, couldn't load |
| Overview | No plan, quiz ready, plan ready, step on hold, choice changed, choice changed and plan ready, changes asked for, just approved, under way, no recent update, two questions during work, step done, two steps done, step accepted, step failed, reassigned, sent back, every step accepted, note is old, loading, offline, couldn't load. Proposed: every step done |
| Sitting and Review | Open, recording, answered offline, outcome unknown, couldn't save, couldn't save and will retry, Engine refused it, closed before it finished, changed while reading, earlier answer recorded, recorded, offline, nothing there, loading, couldn't load |
| Quiz | Open, reading your words, how First mate understood it, changed after you answered, couldn't save, offline, finished, nothing to ask, loading, couldn't load |
| Page | Before approval, after approval, edited after approval, asked for a new plan, couldn't save, offline, loading, couldn't load |
| A later goal | Nothing in doubt, one in doubt, several in doubt. Each from the goal to work under way. An answer changed during work: new plan on the way, new plan ready, approved, kept as it was, sent back |
| Decisions | All kept, one being fixed, one needs you, one not checked in a finished step, one rule or choice, changing it, changed, a program started, one rule with a program started, not used yet, couldn't save, none yet, offline, loading, couldn't load, an Engine without rules |

With two decisions open, the list sits left of the answer. In a narrower window it goes above, and below 768 it folds into one row with the chosen question and "1 of 2". Each answer is recorded on its own, then focus moves to the next.

## Keyboard

| Key | Does |
|---|---|
| ⌘↵ | Records the answer, goes to the next quiz question, saves a decision, or sends the message being written, from inside its form |
| ⌘⇧D | On Home, opens the oldest thing that needs the owner. In a Voyage, goes to its first Open button |
| ⌘\ | Shows or hides the rail |
| ⌘Z, ⌘⇧Z | On a Page, undoes and redoes |
| Escape | Hides a full name in the rail, then closes a picture or the open rail. Focus returns to where it was opened |
| Arrow keys | Move between options, Before and Now, and rail rows |

Below 1024 the rail opens over the page. Below 1200 Overview becomes one column: Needs you, plan, Outcomes so far, Decided. Below 768 targets are at least 44 px and key hints are hidden. At twice the size on a phone the foot scrolls with the page, because a fixed one would cover it.

Rail icons and row heights keep the app's fixed sizes at every scale.

## Components

| Reused | New |
|---|---|
| Frame, rail, path, buttons, keycap, status glyphs, portraits, connection notice, v28's Needs you list, acceptance page, plan rows, facts and answer form, v27's Sitting and its list | Before and Now pictures, plain check list, "Changed" and "New" marks, "Your words, not recorded", the notice that another answer was recorded, "Visual evidence" rows (in the app today), the quiz question with pictures, the question about an earlier decision with its change in place, the list of answers so far, the Page link on a plan, the Page's sketch and quiz answer blocks with their handle |

New shared components still need the [UX review](../ux-review-workflow.md). The preview button waits for the planned Preview lifecycle component.

## What the records hold

Read in `crates/marlotte-engine-api/src/voyage.rs` and `crates/marlotte-engine/src/journal.rs`, not seen at runtime.

- An acceptance that names no assignment covers the whole Voyage.
- A return names one assignment and one handback. An accepted assignment can't be returned.
- A need counts as met only when that step is done and accepted.
- Recording a decision starts nothing by itself. After approval, First mate assigns the steps.
- An open decision about a plan names the plan entry, its revision and whether it is current. That supports "The plan changed at 9:31 AM, before your answer was recorded."
- First mate's note carries a plan revision and a stale marker. Only the crew build serves it, per `ops.rs`. The first version of this page wrongly said there was no link.

| Screen | Missing today |
|---|---|
| Home | A goal sent to First mate, its delivery, and what answered it |
| Overview | Progress updates on an assignment |
| Review | A plain sentence for each check. What wasn't checked. Which step a picture belongs to, and whether it is before or now: the app has a title and a journal number for each, on the Voyage. A preview link. When a step started waiting. A recommendation. What it allows, Main risk and Undo |
| After | Whether an accepted result was added to the product |
| Quiz | All of it: the questions and their versions, options with pictures and descriptions, answers and skips, how First mate understood free text and whether the owner agreed |
| Page | Pages exist in the app. No record links one to a plan, or knows it was edited after that plan was approved |
| Decisions | A decision that belongs to the Ship, the answer it came from, the plans that follow it and the one it replaced. Decisions belong to one Voyage today |
| Assumptions | A plan's assumptions |
| Steps on hold | Which steps a finding or a changed choice affects, that they are on hold, and why |

### Open data questions

Planned parts wait on these. The app can work out the rest from the plan and the acceptances: the step's number, the steps left, what is asked next, and "If you wait".

1. Pictures belong to the Voyage. To show a step only its own, with Before and Now, each needs its step, its place and one line on what it shows.
2. "You asked" needs the earlier return. A return names the handback it answered, and that handback names its assignment. When the same assignment is handed back again, the words can be found. When the step was assigned to someone else, nothing links the two. The Engine's summary also keeps only the latest five handbacks.
3. No record says whether an accepted step was added to the product. "It isn't in Studio Bookings yet" is true when the last step is accepted, but nothing would tell the app to stop saying it, so no later screen repeats it.
4. "Your earlier answer was recorded" needs the words or choice of the earlier answer.
5. Accepting without words, as v28 has it, needs the owner's approval of a contract change before it can be built: [api.md](../../fleet/api.md) requires a `judgment`.
6. *Proposed, not approved.* One ask for the whole Voyage. A need counts as met only when its step is accepted, so steps that depend on others would never start. No record groups several handbacks into one result either.

7. A quiz needs a record per question and per answer. A changed question needs a new version, so the old answer can be shown and not counted.
8. A Ship decision needs a home outside any one Voyage. That is new shared state for the Engine.
9. "Followed by" needs each plan to name the decisions it used, at their versions.

### Contract changes to take to the owner

Nothing here changes a contract. Building it would need:

| Change | Where |
|---|---|
| Ship decisions as a kept record: who may write one, how one replaces another, how long both stay | A new record in the Engine contracts |
| Quiz questions, answers and confirmations | The same. [agents.md](../../contracts/agents.md) already states the behaviour |
| A plan revision that names its assumptions, its Page and the decisions it follows | The plan record |
| Page blocks for a sketch and for linked quiz answers | The Page format, which has text blocks only |
| What a decision relied on, why it was made, the sign that put it in doubt, an answer to that sign, and an end without a replacement | The decision record |
| A step put on hold by an open decision or a changed choice | The step's states. [agents.md](../../contracts/agents.md) already says affected steps are held |
| First mate receiving an answer | Not possible today |

## Conflicts between sources

1. v28 opens a Voyage's results in Review. The delivery milestone, not yet on `main`, reviews results in a Sitting. This follows v28.
2. The app's step page offers a list of changed files. The owner dropped code review, so here it stays under the evidence disclosure.
3. [Product terminology](../product-terminology.md) had no word for something the Ship has decided. It now has Decision, with Rule and Choice as its two kinds. A finished quiz answer is a choice.

## Pictures

In [renders/](renders). They illustrate the design. They are not a specification.

[renders/](renders) keeps 19 of them, to keep the repository small. The rest, and every one under `renders/proposed/`, are on the local branch `design/goal-to-result` at `908f79b3`. Each can also be reached from the strip in [index.html](index.html).

| Picture | Shows |
|---|---|
| `01-home-goal-sent`, `18-home-question` | A goal just sent, then First mate's question |
| `02-plan`, `03-plan-replaced`, `04-plan-new` | A plan, the same plan replaced while being read, and the new one |
| `05-work`, `06-work-today` | Work under way as planned, and as it is today |
| `31-step-1-ask`, `08-step-2-ask`, `32-step-3-ask`, `37-step-4-ask` | The ask after each step |
| `07-home-step-done`, `19-voyage-step-done` | A finished step waiting on Home and in the Voyage |
| `10-accepted`, `45-step-accepted-1024` | Step 2 accepted, and the Voyage afterwards at 1024 |
| `38-last-accepted`, `39-voyage-finished`, `40-voyage-finished-390` | The last step accepted, and the finished Voyage |
| `11-sent-back`, `21-voyage-sent-back`, `12-returned`, `54-returned-390` | A step sent back, then back with its change |
| `09-check-failed`, `23-accepted-check-failed` | A failed check, and accepting it anyway |
| `42-two-steps-waiting`, `43-two-steps-ask`, `44-two-steps-accepted` | Two finished steps at once |
| `41-long-plan` | Step 2 of 9 |
| `20-step-failed` | A failed step nobody is assigned to |
| `22-outcome-unknown`, `46-not-saved-390`, `47-will-retry-390`, `48-refused`, `49-closed-before-finished`, `50-earlier-answer` | Answers that weren't recorded, or not yet |
| `55-other-question-recorded`, `110-other-question-recorded-390` | The notice while the owner types an answer to another question |
| `29-sitting-two`, `30-sitting-two-390`, `51-sitting-next`, `52-both-decided` | Two open decisions, the first answered, and both under Decided |
| `13-home-today`, `25-home-new-ship`, `53-visual-evidence-today` | Home, a new Ship and the Voyage's pictures, with today's records |
| `33-check-failed-today`, `34-accept-today`, `35-accepted-today` | The ask, Accept's question and the receipt, with today's records |
| `26-home-many` | Six things waiting, at 1024 |
| `14` to `17` | Home, plan, work and step 2 at 390 |
| `24-step-2-ask-1024`, `27-step-2-ask-size-2` | Step 2 at 1024, and at twice the size |
| `28-risk-undo` | What it allows, Main risk and Undo. Planned |
| `36-rail-full-name` | A cut-off name shown in full on keyboard focus |
| `56-quiz-choose`, `57-quiz-pictures`, `58-quiz-pictures-390`, `59-quiz-several-390` | One choice, pictures, pictures at 390, and pick several |
| `60-quiz-two-pictures`, `61-quiz-four-pictures`, `62-quiz-four-pictures-390` | Two pictures, and four with one missing |
| `63-quiz-own-words`, `64-quiz-understood` | Own words on a choose-one question, and how First mate understood them |
| `108-quiz-several-understood` | A pick and added words, both kept |
| `65-quiz-half-done`, `66-quiz-changed` | A quiz left halfway, and a question that changed |
| `67-quiz-finished`, `68-quiz-finished-390` | The decisions saved to the Ship |
| `69-clear-goal` | A plan with First mate's assumptions and no quiz |
| `70-page`, `71-page-edited-390` | The plan's Page, and edited after approval |
| `109-page-writing` | New blocks typed in, and a sketch being dragged between them |
| `72-follows-a-decision` | A later plan that follows a rule already decided |
| `126-choice-warning-390`, `127-choice-changed`, `128-choice-changed-390`, `129-choice-new-plan`, `130-garden-choice-changed-390` | What changing a choice will do, the Voyage afterwards, and the new plan |
| `131-choice-own-words-390` | Decisions with a choice in the owner's words |
| `76-step-on-hold`, `77-plan-change`, `78-plan-change-390` | A step on hold while others carry on, and the new plan |
| `79-quiz-today` | The quiz screen with today's records |
| `80-decisions`, `111-decisions-390`, `81-rule`, `82-rule-change`, `115-choice` | A Ship's decisions, one rule, changing its limit, and one choice |
| `83-plan-rules` | A plan with only the rules that apply |
| `84-decisions-being-fixed`, `85-voyage-being-fixed`, `86-decisions-being-fixed-390` | A broken rule the crew are fixing |
| `87-rule-must-change`, `88-rule-must-change-390`, `89-voyage-rule-on-hold` | The one question a rule can raise, and the Voyage while it waits |
| `90-program-started`, `91-program-started-390` | A program now checks a rule, and found finished work that breaks it |
| `92-result-rules`, `105-rule-not-checked`, `106-rule-not-checked-390` | A step's result with the rules it kept, and one whose check didn't run |
| `104-plan-rules-390` | How many rules apply, on a plan's first screen |
| `112-decisions-not-checked`, `113-decisions-not-checked-390`, `114-rule-not-checked-detail` | Decisions with a rule that wasn't checked, and that rule |
| `116-accepted-not-checked`, `117-accepted-not-checked-390` | The Voyage after that result is accepted |
| `124-text-message-plan`, `125-text-message-result` | Another quiz answer, carried into the plan and the result |
| `107-rule-answered` | The question after it is answered |
| `93-garden-decisions`, `94-garden-plan`, `95-garden-being-fixed`, `96-garden-rule-must-change`, `97-garden-result` | The same for a Ship that isn't software |
| `118-garden-goal-sent`, `119-garden-quiz-pictures`, `120-garden-quiz-pictures-390`, `121-garden-quiz-finished-390`, `122-garden-page`, `123-garden-finished` | Garden Club's goal, quiz, Page and finished Voyage |
| `132-earlier-decision-390`, `133-garden-earlier-decision-390` | One decision in doubt, and changing one |
| `134-earlier-changed-plan-390`, `135-garden-skipped-plan` | A plan after a decision was changed, and one with two skipped and another that wasn't asked about |
| `136-may-no-longer-fit-390`, `137-garden-answer-changed-390` | Decisions with the ones that weren't asked about, and a Voyage after he ended a decision its approved plan used |
| `98-decisions-none`, `99-decisions-older-engine`, `100-decisions-today` | No decisions yet, an Engine without rules, and today |
| `101-decisions-1024`, `102-rule-must-change-size-1.5`, `103-decisions-390-size-2` | Decisions at 1024 and with larger text |

In `renders/proposed/` on that branch, **proposed and not approved**:

| Picture | Shows |
|---|---|
| `01-whole-voyage-ask`, `02-whole-voyage-ready` | One ask for the whole Voyage |
