# Decisions

Proposed. A design and a working prototype on invented data. Nothing here is built in the app or the Engine.

Open [the prototype](prototype/index.html), one file that works from any folder, or watch [the clip](renders/decisions.mp4) (under 30 seconds).

## Where decisions live

| Place | What you see |
|---|---|
| The Ship | One row in the sidebar, **Decisions**, under Search. The list has an "Is it kept?" column, filled for every decision |
| A Voyage | A Decisions block, with what it follows from the Ship and what was decided in it. Each step says "Follows 2 decisions" |
| A Page | A decision quoted live. Change the decision and the Page says the new words |
| A conversation | A draft under the line you said, and answers that point at decisions |

⌘K finds them too. The list is the database block from `design/databases`, locked.

## Is it being kept?

This replaces "What follows it". Under your words, one decision answers four questions in order:

1. **Is it kept?** One sentence with its proof, and the next move when there is one.
2. **What is working from it?** Steps and pull requests, who is on them, and the part each carries out, quoted from the plan or the change.
3. **Where is it written?** Pages that quote it, with the line before the quote.
4. **What came of it?** Finished work, folded to one line.

After a change, your old and new words show once. Each thing still on the old ones has one line and one button, such as "Update the rule", which shows its new wording before you agree. Every check is listed by name.

The same mark and words are used in the list, a Voyage, a Page, a step and a conversation. A finished step says "Inspector said 1 decision is kept", or "Followed 1 decision" when nobody said so.

| It says | Only when | Can Marlotte know it? |
|---|---|---|
| **Kept in** pull request 217 | Every check passed there, and Marlotte read the result itself. Pull requests with no result yet are named | **Needs building:** read GitHub's results, and tie each check to a rule |
| **Partly checked** | Some of your words have no check, and it says which | **Needs building:** a rule says which of your words it covers. First mate proposes that and you see it when you save the rule |
| **Broken by** pull request 213 | A check failed there, and Marlotte read it | **Needs building,** as for Kept |
| **Inspector says it's kept** | A crew member looked, or reported a run. The tick is broken, and it says Marlotte didn't see it | **Today, as a report.** The Engine proves who said it and never that it ran |
| **Not checked since** 3 Dec | The work changed after the last check | **Today, as a report:** crew hand in what changed |
| **Checked against your old words** | A rule still follows an earlier wording | **Today:** the Engine's `behind` |
| **Not checked yet** | A rule exists with no answer | **Today** |
| **Nobody checks this** | Something uses it and no rule does. You can ask First mate for a test, or have someone look | **Today** for steps. Pages and pull requests need links |
| **Nothing uses this yet** | No rule, step, pull request or Page. You can ask First mate where it applies | The same |

"Today" means the Engine source at the storage upgrade already proposed for your next copy; the app calls none of it yet. So the first version can never say "Kept". Its best is "Inspector says it's kept".

A result is about one pull request, so it never says "on main". Reading results on main goes past what you approved for GitHub, and would need your yes.

### The versions compared

![Three versions, with three things using a decision](renders/compare-three.fieldnotes.png)

| Version | Nothing uses it | Three things | Forty things |
|---|---|---|---|
| **The answer first** (chosen) | Says so, and offers a move | Problem, difference and button in view | Still answers in the first line. Long groups fold |
| Part by part: your sentence split, each part with what keeps it | Repeats your words | Good at showing a part nobody checks | Short, but hides most of the work |
| A drawing of the links | Two empty ends | Shows what is joined, not whether it works | 1,900 px of lines, with the check off screen |

Only the first answers the question before you read a list. The other comparisons are in [renders](renders).

## Changing one

Before you save, each thing that uses the decision says what will happen to it. A step goes on hold until you approve a new plan. A rule is checked as it is until you agree to its new words. A pull request is reviewed again. A Page shows the new words, or what replaced them. Finished work stays.

## Making one

**A finished quiz saves your answers by itself.** Each arrives at the top of Decisions and in its Voyage. You can change or end it later. Each choice is a sentence that makes sense alone: "Ask before each download", never "No".

You can also say "make that a decision", or select words in a Page. The crew only drafts, and a draft doesn't count until you save it.

## When one may be wrong

First mate can think a decision no longer fits, or that two disagree. That comes after what is known, with a reason. Two that disagree stand side by side, with a wording that keeps both offered first where there is one, such as "Only on Wi-Fi, except tide times", for you to edit. Keeping only one says which stops counting and what that allows, and has Undo until you leave the page. A step that follows both waits for you. Age is never a reason, nothing changes by itself, and a reason you turned down isn't raised again.

## The crew, and records you already have

A crew member gets the decisions their step follows in full, and can search for more. First mate can draft decisions from a file, each with its line number. You save a section at a time. The file doesn't change.

## Order to build

1. **With the Engine as it is.** The place, search in the app, change and replace, ⌘K, and every answer marked "Today" above for rules and steps. Quiz answers are saved as Ship decisions when the quiz finishes; that save is being added to `desktop/slice`.
2. **Proof.** Read GitHub's results for pull requests (`engine/read-pull-requests` has begun), tie a check to a rule and a pull request to a decision. "Kept" and "Broken" arrive here.
3. **An event when a decision changes, and search in the Engine.**
4. **One storage change,** in the upgrade after your next copy: undoing a replacement (the Engine can't today), which words a rule covers, Page links, crew's drafts of a rule's new wording, areas, reasons, ending one, declined drafts, suggestions, original dates and sources.
5. **Bringing a record in.**

**Open:** whether Marlotte's own `docs/DECISIONS.md` is written from the Engine's record. It will be asked at step 5, and nothing here depends on a yes.

## Checked

`prototype/check.cjs` presses through the prototype in hidden Chromium in both themes, at 390 wide and with 500 more decisions. A copy of the one file, in another folder, was pressed through in Firefox 162. Not done: a second design review of the changes made after the first, a screen reader, the Mac app, and a real Engine. The proofs, suggestions and conflict are invented. Rebuild with `prototype/build.mjs`.
