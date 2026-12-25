# Planning for more than the happy path

Status: proposed by First mate, 25 December. Tried on paper and corrected the same day, then corrected again after an independent UX review. The lists, the checks and the instructions are built (`desktop/plan-lines.cjs`). Whether plans get better with them has not been measured. The owner's words are in [product decisions](../../DECISIONS.md#owner-rulings-23-dec-2026).

The owner asked what Marlotte can learn from [deep plan](https://github.com/rickykoter/seamux/blob/main/deep-plan/SKILL.md), a planning skill for coding agents. Read for this: its `SKILL.md`, and its references on the plan's shape, on decisions, contracts and risks, on loops, and on asking with pictures. Its reference on checks was read later, for the corrections below. Its scenarios and policy references were not read. Nothing was run and no code or text is taken from it.

## What the paper test changed

Three real goals were planned twice, as First mate plans today and under this proposal: [the paper test](paper-test.md). One agent wrote both, so it is weak evidence. [The prototype](plan.html) shows the result for the design lab. It is the app's own plan drawn with practice data, with the two lists added. It leaves out the sidebar, the scene above the title and the conversation, and its buttons do nothing.

| Was | Now | Why |
|---|---|---|
| Two "short" lists, with no limit | One or two lines each, three at most, and none that repeats a step or an answer the owner gave | Four and two lines nearly doubled the plan's length, and two only repeated a step |
| All nine situations for each step | "Two at once" and "afterwards" only where they can happen | They were noise in most cases |
| "What exists already" meant stored work and older versions | Copies too: receipts, backups, drafts, and what an agent has read | "Gone for good" would have been false |
| Nothing checked that a result can be true when it is accepted | A result that needs an update or a later step says so | The design lab promised a component in a catalogue that only an update changes |
| A put-off question becomes a limit the owner sees | Only if no step rests on it. Otherwise it is answered first or asked | A limit can't excuse a step that may not work |
| Touching stored data made a goal large | Changing or removing stored data does | Keeping something new would have made the design lab large |
| Separate crew members look into unknowns before the plan | Helpers inside First mate's own session, which only read | Marlotte starts only First mate and Engineer, and no step starts before an approval |
| Consequence questions came on top | They take the place of a quiz question, within the five a quiz holds | One of them was already the best quiz question |
| A small change got nothing | Still nothing for the owner. The crew try the likeliest way it breaks | The small goal had one, and it was the builder's to find |
| First mate names the size it picked | Only for a large goal | On a small one it is one more line to read |
| Where it is stored was open | It fits in the plan's references, with four changes that must come with it | See below |

The UX review then changed the lists. Each has one job, limits moved out of "If something goes wrong", and two of the design lab's lines went into its steps, as they changed what those steps give.

## What Marlotte does today

Read in `desktop/goal.cjs` and `desktop/tools-server.cjs`: First mate is told to read related decisions, ask only what would change the plan, write "the fewest steps that get there", and list what it assumed. Every step must say what the owner will see when it is done. Nothing asks what happens when a step goes wrong, and no program checks for it.

Seen in the owner's practice Voyage "Design lab for new components", 25 December:

- Three good questions, then a plan of three steps 36 seconds after the last answer.
- Each step describes the feature working. None says what happens when a drawing fails, none of the designs is any good, Marlotte closes halfway, or the built component differs from the one picked.
- First mate put off one question, when the lab shows outside development builds. It is only in the note for the crew. The owner isn't shown it.

## What to learn

| Deep plan | In Marlotte |
|---|---|
| The goal itself is questioned first, with the strongest case for something simpler | On a large goal, the first quiz question may offer the smaller version, or say why the goal may not fix the problem |
| The code is read before anything is drafted, and each fact names where it was read | First mate looks before it asks. The plan's Page keeps what was checked apart from what is assumed |
| Choices that are hard to reverse always go to the person | Stored data, money, an outside service, access and anything others rely on are always asked, even when First mate has a favourite |
| A risk can't be left hanging: accept it, handle it in the plan, or find out first | Every situation found ends in one of four places (below) |
| Each piece of work says how it will be proven before it starts | A step says how the crew will show that it works, including one thing going wrong |
| What is left out is written down, with why and how it could come later | "What this won't do" on the plan, so a cut never looks like an oversight |
| The simplest approach is named, with why it wasn't taken | One line on the Page |
| Questions about consequences test whether the person and the plan agree | On large plans only, one or two quiz questions such as "Marlotte closes while designs are being drawn. What do you find when you return?" A different answer means the plan or the understanding is wrong, and First mate settles which |
| A bug starts with two or more explanations, and a check that fails before the fix | The same, for a Voyage that fixes something |
| Some things can be checked only after the work is in place | The result says what is still to check, and when. Not checked is never shown as passed or failed |
| A later piece can undo what an earlier one proved | The last step checks the owner's goal as a whole, and not only its own result |
| Three failed fixes in a row stop the work and reopen the plan | The step goes on hold and First mate looks at the plan again, without a fourth try |

## The situations to go through

First mate goes through these for the plan as a whole, looks closer at a step where one applies, and keeps only what does:

1. **Nothing there yet:** first use, an empty list, nothing found.
2. **It fails:** at the start, halfway, or with only part of it done.
3. **It is interrupted:** Marlotte closes, the Mac sleeps, the network goes.
4. **It is slow, large or many:** what shows while waiting, and what gives way first.
5. **The result is wrong or unwanted:** how the owner sees it, changes it or goes back.
6. **Two things at once**, where that can happen: two crew members, two windows, an edit during a save.
7. **What exists already:** stored work and every copy of it, older versions, and other parts that rely on it.
8. **Access, private things and cost:** who can see or do it, what leaves the Mac, and what it uses up.
9. **Afterwards**, for something that runs by itself: how anyone notices that it has stopped working, and how it is turned off.

Then one question of every step: can what it promises be true when the owner is asked to accept it?

Each situation that applies ends in exactly one place:

| Where | When |
|---|---|
| In a step | The plan handles it, and the step's result says so |
| A question to the owner | The answer changes the plan, or is hard to reverse |
| A step that finds out first | Nobody knows yet, and the rest depends on it |
| What this won't do | It is accepted. The owner sees it before approving |

An open question that First mate puts off is shown to the owner under "What this won't do", never only in a note for the crew. If a step rests on the answer, it can't be put off: First mate finds out before the plan, asks, or makes it the first part of that step.

## What the owner sees

The plan stays short. Under its steps are at most two lists, and each has one job:

| List | Holds | Its second line |
|---|---|---|
| If something goes wrong | Only what the plan handles | What the owner keeps, or can do next |
| What this won't do | Limits and things left out, which the owner lives with if they approve | Why, or what to do instead |

One or two lines in a list is usual, and three is the most. A list with nothing in it isn't drawn. Everything else is on the plan's Page.

What gets a line:

- **A line is a promise.** First mate may write one only if the app already keeps it or a step will. Whoever takes the step has to make it true, and shows that it is.
- The owner would meet it, and it could change their yes.
- It is about this plan. A line that would be true of any plan is left out.
- A limit that changes what a step gives the owner goes in that step, and not in a list.
- What a step already says is left out. So is what the owner chose in the quiz, which is under Decided.
- An unanswered question is never a line. It is answered before the plan, asked, or made the first part of a step.
- The words name a step only where they can't be understood without it. The stored line always names its step, for the checks.

For the practice Voyage, step 2 now starts with "Engineer first checks that Marlotte can keep takes, and asks you before changing how it stores things." Step 3 ends with "It joins the catalogue the next time Marlotte updates." Then:

> **If something goes wrong**
> - A take fails, or Marlotte closes while takes are being made. Finished takes stay. You can start the others again.
>
> **What this won't do**
> - Show Design Lab to other people. Only your own Marlotte has it for now.

The last line holds only if step 1 puts the lab in the owner's own Marlotte. An [earlier direction](../integrated-design-lab-direction.md) shows the lab in development and preview builds first. The app the owner has installed is not marked as a development build when it runs (`desktop/package.mjs:301` at `53e345c28`), so "only development copies have it" could mean that they don't have it either.

### On the Plan tab

The lists come after the steps and before Approve. Pictures: the design lab at [1200](renders/plan-1200-midnight.png) and [390](renders/plan-390-fieldnotes.png), [Delete a Page](renders/plan-delete-1200-fieldnotes.png) as the app draws it, and [a plan of one step](renders/plan-one-1200-midnight.png), which has no lists and gains nothing. Each is in [the folder](renders) in both themes and at both widths.

### On First mate's plan card

| When | What the card shows |
|---|---|
| The plan's Voyage is open beside it | One line and "Read the plan", as today. No lists, as Approve isn't there |
| The whole card, with Approve | The steps, both lists in the same words and order as on the Plan tab, "Read the plan's Page", then Approve. The lists are never folded and never replaced by a count |
| The plan changed | "What changed" above Approve, as on the Plan tab, with the changed steps and lines only |
| Approved | One line, as today. The lists are inside its fold, with the steps |

The lists use the card's own text sizes, with no box or rule of their own. Pictures: [390 wide](renders/card-390-midnight.png), and [beside another Voyage](renders/card-beside-340-midnight.png) at 340, the narrowest the conversation goes. `workspace/tools/plan-lines-press.cjs` draws all four rows.

## How deep to go

| Goal | Planning |
|---|---|
| A quick reply or a small change | None added. Before reporting, whoever does it tries the likeliest way it breaks |
| A few steps, easy to undo | Go through the situations. Show only what the owner should know |
| Large, hard to reverse, changing or removing stored data, or about money or access | The above, plus helpers in First mate's session that look into what is unknown, one that looks for gaps before the owner sees the plan, and a consequence question in the quiz |

First mate says so when it treats a goal as large. The owner can ask it to go deeper on any goal.

First mate opens the method when it needs it, as the playbook "Plan a big goal" (`desktop/playbooks.cjs`). A small change skips it, so what holds for every plan is in its starting instructions (`desktop/goal.cjs`), and the tools below refuse what a program can tell.

## What a program can hold

- `voyage_plan` takes the situations with where each one ended, and refuses a plan with one that ended nowhere or that names a step it doesn't have.
- `voyage_handoff` refuses an unanswered question while the plan waits for approval, unless the quiz holds it or the plan shows it in the same words.
- `voyage_plan` refuses a fourth line in a list, and a plan too big to leave room for a hold. One that was already that long can stay so, but not grow.
- A program can't tell whether the situations are the right ones, or whether a line repeats a step. That is what the second look is for on large plans.

## Where it is kept

The lines fit in the plan entry's references, as the reason for a hold does, with no change to the stored format. Read in the code at `53e345c28`, and since then run against a throwaway Engine with First mate's own tools, and with an app from before the lists (`desktop/tests/plan-lines-engine.cjs`).

| Question | Answer | Where |
|---|---|---|
| Does the Engine take them? | Yes. A reference is a kind and any text of 1 to 1024 bytes, with no line breaks and no space at either end | `crates/marlotte-engine/src/journal.rs:1152-1174` |
| How many? | 32 for each entry. The app reads up to 64 | `journal.rs:1153`, `desktop/journal.cjs:111` |
| How much in all? | 4096 bytes for the whole entry, steps and references together. Past that the plan is refused | `crates/marlotte-engine-api/src/voyage.rs:12`, `journal.rs:158-163` |
| Does the plan's own body have room for a new field? | No. An Engine refuses a field it doesn't know, so that would be a format change | `voyage.rs:163-184` |
| Does an older app keep them? | Yes. Each new version of the plan carries over every reference it doesn't know (*run*) | `desktop/plan-hold.cjs:13` |
| Does it show them? | Not on the plan. In the history of an ended Voyage each one adds the words "url reference" (*run*) | `desktop/past-voyages.cjs:353-361` |

The design lab plan is about 1,300 bytes without the lists and 1,600 with them, encoded as a hold's reason is. Delete a Page, with four lines, is 1,000 and 1,700. A hold's reason may take 800 more and goes in the same entry, so two of the longest fit beside the lists and three don't. A plan so full that a step can't be put on hold is worse than a plan without lists. So `voyage_plan` keeps at least 1 KB free. Four of the longest holds overflow the design lab plan even without the lists.

Four changes came with it. The file references are to the code before them:

1. **Approval must cover the lines, in the same change that adds the lists.** If a line changes after an approval, the owner is asked again. Today a plan counts as the same if its steps are the same (`desktop/plan-approval.cjs:15`, `:21`), so a limit could be changed after the owner's yes without asking again (*run*). "What changed" shows the changed lines and no others (`workspace/components/plan-approval.ts:40`, `:50`).
2. **Both places that show a whole plan draw them.** The conversation draws its own list of steps, with Approve under it (`workspace/components/own-cards.ts:63`).
3. **The crew are told.** A step's message holds only its title and result (`desktop/handover.cjs:223`), and `voyage_read` gives back only steps and the Page (`desktop/tools-server.cjs:267`).
4. **Lines go with their step.** An older app carries them over even when it drops or rewords the step they name. So a line whose step is gone isn't shown, and First mate is told.

An older app also lets the owner approve a plan without showing its limits. Nothing in the format can prevent that.

## Not taken

The command line, a go-ahead for every step, word limits, and a compulsory quiz on every plan. The owner chose one approval for a plan and a quiz only when it matters, and both stay.

## Checking that it helps

Plan the same few real goals with and without this, and compare: situations found before approval, plans changed after work began, results sent back, time to a plan, and tokens. The practice Voyage's goal is the first. The paper test measured none of these except situations found and the length of the plan.
