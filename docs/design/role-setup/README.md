# Setting up a role, and what makes it step in

Status: proposed. The pictures and the clip are from the prototype, on invented data.

Open [prototype/index.html](prototype/index.html), or watch [the clip](renders/role-setup.mp4) (24 s). [Pictures](renders) are in both themes.

## The page

A crew member's page is a Page with their character beside it. The title is their name and the text is their brief. Under the title are the model they run on and what they may do: by itself, after asking you, or not at all. **Triggers** follow the brief. You get there from **Set up** in their conversation, or from **New crew member** in the sidebar, which rolls a character and offers five short briefs.

A trigger is a sentence with three parts you can press:

> When **a step finishes** and it changed **files in engine/store/ and engine/migrations/**, **review it before the step counts as done**.

- **When:** a step finishes, a pull request opens, or one opens or gets new commits.
- **Files:** any, or folders and files from the project, with how many match now.
- **What then:** hold the step or merge until the review is in, or only report.

Under it is last week: "Would have run 4 times", dots by day, and the list. A new trigger is off. Turning it on is your permission for it to start reviews on your Claude account, and nothing asks again.

## A trigger is a Ship rule

A program or a crew member holds a rule, and a crew member who holds one is asked. Ship rules already have the files, the blocking, the holder and an answer tied to exact work, and nobody who did the work can give it. Only the moment to ask is new. Separate triggers would need all of that twice.

| In the sentence | In the rule |
|---|---|
| When | `moment`, new |
| Files | `areas` |
| Hold, or only report | `standing`: enforced or watching |
| Off | `standing`: retired |
| Your words | the decision it came from |

## When one fires

The step or pull request gets one line: who, how it stands, and whether it holds. The line opens the review, which has the files, the commit, the trigger and the findings.

| What happens | What you see |
|---|---|
| Two triggers of one crew member match | One review. It holds if either would |
| Files under review change | The same review reads what changed. The rest still counts |
| Other files change | The review stands |
| Commits arrive during a pull request's review | One next review covers them all |
| The crew member is busy | "Inspector reviews this next" |
| It finds something | The findings, and "Engineer is fixing both" |
| It can't start and work waits | **Needs you**, on Home, the Voyage and the sidebar, once for the cause: "Inspector can't start: Claude Code is signed out. 2 steps and #218 wait." with **Try again** and **Go on without it** |
| It would review its own work | Another reviewer in the plan reads it. If there is none, you pick |

**Go on without it** is in the menu of every review that holds work. The step then counts as done and stays marked as skipped, and you can undo it. Holding a merge works only for merges made through Marlotte.

A review is not a step or a pull request, so it can't set off a trigger. A fix is new work and is reviewed again. If the same finding returns, First mate should bring it to you.

Not drawn: commits arriving mid-review, repeat rounds, picking a reviewer, and a closed app.

## What it costs

Each review is a real session on your Claude account. The page shows what was measured: "7 reviews last week. Inspector's last 8 reviews took 3 to 9 minutes and 40,000 to 190,000 tokens each." After a trigger is added or changed it says "Would come to about 8 reviews a week". Claude Code doesn't say what share of your subscription that is. There is no limit unless you ask for one.

## Without First mate remembering

The Engine matches the files and records the request together with the hand-back or push. The app then starts the crew member. If the app is closed, the request waits in the Engine.

| | Today | To build |
|---|---|---|
| Rules and answers | Built, on test data only. They block nothing | `moment`, and real blocking |
| A finished step | The hand-back is recorded and every window told | Matching, and the request |
| Which files changed | The crew member reports them | The app reads them from Git |
| Pull requests | Nothing reads them | The GitHub reading planned with databases (`design/databases`) |
| Starting a session | When you write to a crew member | For a waiting request |
| Role | Name and capabilities. Only First mate has a real brief, in the app's code | Brief, look and model on the role |
| Last week | Finished steps, without their files | Files kept from then on. Older steps are read from Git, or left out and counted |

**Storage:** `moment` on rules; review requests with their work, state and result; the files of each hand-back; and a role's brief, look and model. All can join the one upgrade planned after your next copy.

## What Classic got wrong

Its Triggers had no condition on files, so each ran every time or was skipped by hand. They lived in files that counted only once merged, and were edited far from the work. They hung off Jobs, so when Jobs went, nothing fired and nobody was told. I kept the hold shown on the step, going on without it, and its short reviewer briefs.

## Order to build

1. **The role page**, used by every session of that role.
2. **Triggers on finished steps, reporting only**, with last week.
3. **Holding a step**, with Needs you, once Ship rules may block.
4. **Pull requests**, after the pull request view can read them.

`prototype/build.mjs` builds the prototype from the app's own code and [the page](prototype/src), `check.cjs` presses a copy of it, in Firefox too, and `renders.cjs` takes the pictures.
