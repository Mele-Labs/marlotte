# Planning for more than the happy path

Status: proposed by First mate, 25 December. Not built. The owner's words are in [product decisions](../../DECISIONS.md#owner-rulings-23-dec-2026).

The owner asked what Marlotte can learn from [deep plan](https://github.com/rickykoter/seamux/blob/main/deep-plan/SKILL.md), a planning skill for coding agents. Read for this: its `SKILL.md`, and its references on the plan's shape, on decisions, contracts and risks, on loops, and on asking with pictures. Its checks, scenarios and policy references were not read. Nothing was run and no code or text is taken from it.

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
| What is left out is written down, with why and how it could come later | "Not in this Voyage" on the plan, so a cut never looks like an oversight |
| The simplest approach is named, with why it wasn't taken | One line on the Page |
| Questions about consequences test whether the person and the plan agree | On large plans only, one or two quiz questions such as "Marlotte closes while designs are being drawn. What do you find when you return?" A different answer means the plan or the understanding is wrong, and First mate settles which |
| A bug starts with two or more explanations, and a check that fails before the fix | The same, for a Voyage that fixes something |
| Three failed fixes in a row stop the work and reopen the plan | The step goes on hold and First mate looks at the plan again, without a fourth try |

## The situations to go through

First mate goes through these for each step and keeps only what applies:

1. **Nothing there yet:** first use, an empty list, nothing found.
2. **It fails:** at the start, halfway, or with only part of it done.
3. **It is interrupted:** Marlotte closes, the Mac sleeps, the network goes.
4. **It is slow, large or many:** what shows while waiting, and what gives way first.
5. **The result is wrong or unwanted:** how the owner sees it, changes it or goes back.
6. **Two things at once:** two crew members, two windows, an edit during a save.
7. **What exists already:** stored work, older versions, and other parts that rely on it.
8. **Access, private things and cost:** who can see or do it, and what it uses up.
9. **Afterwards:** how anyone notices that it has stopped working, and how it is turned off.

Each one that applies ends in exactly one place:

| Where | When |
|---|---|
| In a step | The plan handles it, and the step's result says so |
| A question to the owner | The answer changes the plan, or is hard to reverse |
| A step that finds out first | Nobody knows yet, and the rest depends on it |
| Known limit | It is accepted. The owner sees it before approving |

An open question that First mate puts off is shown to the owner under known limits. It is never only in a note for the crew.

## What the owner sees

The plan stays short. Under its steps are at most two short lists, "If something goes wrong" and "Not in this Voyage", each line naming the step that handles it. The rest is on the plan's Page. A list with nothing in it isn't drawn.

For the practice Voyage it could read:

> **If something goes wrong**
> - None of the designs is right: say what's off and ask for another round. Earlier rounds stay. *Step 2*
> - Marlotte closes while designs are being drawn: finished ones are kept, and the rest can be started again. *Step 2*
> - A component like it already exists: you're shown it before anything new is drawn. *Step 2*
> - The built component differs from your pick: both are shown side by side before you accept. *Step 3*
>
> **Not in this Voyage**
> - Reviewing motion. You chose later.
> - Showing the lab outside development builds. Not decided yet.

## How deep to go

| Goal | Planning |
|---|---|
| A quick reply or a small change | None added |
| A few steps, easy to undo | Go through the situations. Show only what the owner should know |
| Large, hard to reverse, or touching stored data, money or access | The above, plus separate crew members who look into what is unknown, a second crew member who looks for gaps before the owner sees the plan, and the consequence questions |

First mate names the size it picked, and the owner can ask it to go deeper.

## What a program can hold

- `voyage_plan` takes the situations with where each one ended, and refuses a plan with one that ended nowhere or that names a step it doesn't have.
- A question marked as put off in a handoff is refused unless the plan shows it.
- A program can't tell whether the situations are the right ones. That is what the second crew member is for on large plans.

Where this is stored is open. A plan's references already carry the reason for a hold without a format change, and may do for this too. A new stored field needs the owner's yes.

## Not taken

The command line, a go-ahead for every step, word limits, and a compulsory quiz on every plan. The owner chose one approval for a plan and a quiz only when it matters, and both stay.

## Checking that it helps

Plan the same few real goals with and without this, and compare: situations found before approval, plans changed after work began, results sent back, time to a plan, and tokens. The practice Voyage's goal is the first.
