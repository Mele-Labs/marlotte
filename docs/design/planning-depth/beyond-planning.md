# What else deep plan can teach Marlotte

Status: proposed by First mate, 25 December, answering the owner: "What else can we learn from that deep plan." Nothing here is built or decided. Planning itself is in [Planning for more than the happy path](README.md).

Read for this: [deep plan's](https://github.com/rickykoter/seamux/tree/main/deep-plan) adapting guide, its README, and its references on checks, scenarios, policy, families, observability and watching a pull request. Nothing was run. Marlotte's side was read in its designs, most of them on their own branches and not built.

## Worth taking

| Idea | What Marlotte has | What it would add |
|---|---|---|
| **Someone uses the result before the owner does.** A separate agent writes walk-throughs from the approved plan, the builder never sees them, and another agent runs the app and tries them, keeping pictures or a video | `design/crew-at-once` has a second crew member read the result. Nobody uses it | Faults that reading and the builder's own tests miss. It needs a safe way to run a project's code, which is a separate yes |
| **A correction becomes a lesson.** What the owner had to correct is kept as a suggested rule and settled when the work closes: keep, join to another, or drop | Ship rules are designed. A rule is drafted after a rescue, not after an ordinary correction or a result sent back | The owner says something once |
| **Findings outside the step are parked.** They go neither into the work nor out of sight, and must be settled before the plan closes | No place for them. The crew are told to leave other steps alone | Bugs and ideas noticed on the way aren't lost, and steps don't grow |
| **Choices with pictures.** A question about layout or flow shows each choice | Quiz choices are words only | Quicker and surer answers about anything visual |
| **Read how someone works before proposing rules.** The adapting guide looks at the person's existing plans, asks where planning goes wrong for them, and takes its limits from their own history | Onboarding is prototyped, without this | A new Ship starts with rules that fit it, each with the evidence for it |
| **A pass belongs to the exact work it ran on.** Later work marks it old, and it is run again before new work builds on it | `design/connected` has "Changed since it was checked". Nothing applies it from one step to the next | A later step can't quietly break an earlier one |

Two smaller ones: a check that finds nothing to look at hasn't passed; and what can be checked only once the work is in place stays on a list until somebody has looked.

## Later, and the owner's to decide

**How far work goes by itself, by area.** Each part of a project has a level, from "ask at every step" to "put it in when every check passes". A higher level is first only watched: Marlotte shows what it would have done. Today accepting work is always the owner's, so this would change a ruling.

## Asking so that the answer can't be misread

The owner asked about this on 25 December, after a question of First mate's went wrong. It asked for approval to read pull requests "and nothing else". The "Yes" was then recorded as a limit the owner wanted.

Deep plan has two kinds of question, and its strict wording rules are for the second:

| Kind | Its rules |
|---|---|
| A choice to make | One question at a time. Two or more real choices. What each leads to. A picture or an example when it is about shape or flow. The choice is kept with its reason and what was turned down |
| A check that the plan and the person agree | Ask what would happen, not what was chosen. A program refuses hints such as "recommended" or "obviously", "all of the above", a right answer that is the longest, choices of very different length, and a question that gives its answer away |

Marlotte's quiz already has a reason for each question, what each choice means, a recommendation with its reason, and room for the owner's own words. To add:

1. **One decision in each question.** A limit such as "only", "never" or "nothing else" is a decision of its own. It is asked, or left out.
2. **Every choice says what it rules out**, when it rules something out.
3. **Choices are told the same way**, at about the same length, so that the recommended one doesn't win by having more said for it.
4. **The recommendation stays, in its own place.** A check of the plan never has one.
5. **Only what was asked and answered is a decision.** What First mate reads into an answer is shown as its own assumption, where the owner can correct it.

`quiz_ask` refuses "all of the above" and its like, and a choice more than twice as long as the next longest and over 60 characters longer. The most uneven of the practice Voyage's three questions was 1.4 times and 45 characters, so all three pass, as do the quizzes in the tests except one written to be too long.

Limiting words are left to the instructions. "Only" is in a choice of one of those three questions, and in several of the tests' quizzes, and each time it is a fair choice. A check of the question's own words alone would refuse none of them, but none has such a word, so that shows nothing. The rest is First mate's to get right.

## Decided since

On 25 December the owner answered two points this page had left out. Both are in [product decisions](../../DECISIONS.md):

- **A go-ahead for each step** becomes a choice for each Ship.
- **An agent that changes pull requests** is wanted. The crew may do it. From deep plan it is worth keeping that a round of fixes is limited to three, that a failure on the main branch isn't blamed on the pull request, and that each push says what it changed and how to undo it.

## Not taken

A quiz that must be passed, scores with a pass mark, and word limits. The owner chose a quiz only when it matters.

## Suggested order

1. Parked findings and lessons from corrections. Both are small, and both answer what the owner has had to repeat.
2. Pictures in quiz choices.
3. Someone who uses the result, with the design for reviews by a second crew member.
4. The rest with the designs they belong to.
