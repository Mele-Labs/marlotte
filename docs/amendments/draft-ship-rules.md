# Draft: Ship rules in the Engine

| Field | Value |
|---|---|
| Status | Proposed. No number yet: Architecture allocates it |
| Authorized | - |
| Closes | None |
| Changes, if accepted | docs/fleet/api.md, docs/contracts/agents.md, docs/amendments/A-009-voyage-journal.md and A-011-delegated-authority.md by a new record |

It carries out "Rule enforcement is part of Marlotte" and "Programs catch drift" in [DECISIONS.md](../DECISIONS.md). The first slice is built in the `crew_messaging` build and works on disposable homes only. Its operations are in [api.md](../fleet/api.md#ship-rules).

## Records

| Record | Holds | Written by |
|---|---|---|
| Rule | One plain sentence, the owner's exact words, their source, the areas it covers, how it is held (a named check, a reviewer, or nothing yet) and whether it is watching, enforced or retired | Owner only |
| Plan | For one journal assignment: who does the work, what it will do, which areas it may touch, who checks that | First by a role with `assignments.manage` that isn't doing the work. After that, owner only |
| Work | What it sits on, and each touched item's SHA-256 before and after | The assignment's holder |
| Answer | The rule and its wording, the exact work, the outcome, the evidence, the proved caller, the receipt | The role the rule names, or the plan's reviewer when it names none. Never the holder |

Work is ready when it stays inside its plan, a reviewer says it does only what the plan says, and every enforced rule that applies holds. An answer counts only for the same rule wording and the same work. A judgement depends on the touched items, so unrelated changes leave it standing. A run also depends on what the work sits on. A failed run stands until the work or the rule changes. A reviewer can correct a judgement, and every answer is kept. A rule no program holds goes to the assignment's reviewer. The owner is needed only to change or relax a rule, or to change a recorded plan.

**Reused:** owner and binding credentials, `voyage.read`, `voyage.write` and `assignments.manage`, receipts and idempotency, the journal's assignments and decisions, and the append-only tables Pages use. No new permission.

## What needs the owner

1. **Refusing.** The goal is that the Engine refuses. The slice only reports, because these accepted lines would change. Asked for: approval of all three, for assignments in a Ship with rules.

   | Operation | Would refuse, naming the rule | Line that changes |
   |---|---|---|
   | `voyage.record`, kind `handback` | Handing work over as ready while a rule does not hold. A handback of unfinished work needs its own mark, since `outcome` is free text | [api.md, `voyage.record`](../fleet/api.md#voyagerecord): a handback needs only an assignment of that Voyage |
   | `voyage.record`, kind `acceptance` | Accepting an assignment whose exact work is not ready | The same table: an acceptance needs only an assignment of that Voyage. A new version of the operation, under A-009 |
   | `authority.use` for `external.merge` | Merging work that is not ready, in any mode | A-011, [Merges](A-011-delegated-authority.md#merges): a sixth fact beside its five. A missing fact today asks the owner. This one would refuse |

   Any of them can be avoided today by a caller the Engine cannot prove, while [K6](../SOURCES.md) is open. So refusing also needs `voyage.record` to turn away unproved callers for these assignments. An assignment also needs its Ship recorded, or one planned nowhere would escape.
2. **Who judges old evidence.** [agents.md](../contracts/agents.md) says First mate judges which evidence still applies. For rules, the Engine would decide. First mate would still judge everything else.
3. **Storage.** Schema 10 adds four tables. One `upgrade` run goes from 8 to 10, so Pages and rules can share one request, if rules land before the owner is asked. They keep separate numbers because a store may already hold 9, and its SQL is frozen.
4. **One decision record.** See below. Add it to schema 10 before that upgrade.
5. **Who runs checks.** A new trust boundary. See below.

## What the design needs that is not built

From `design/ship-rules` (`379ef1a9`). Dates on rules and answers are built. The rest is listed only:

- a limit as a number with its unit, changed as a number
- each rule's state across the Ship, and which plans follow it
- the history of stops. Answers are kept, but nothing lists them
- a request to change a rule: the new limit, what follows from each answer, the step it pauses. Only the owner answers it
- an exception for one plan. Today a rule changes for the whole Ship
- what a new rule would have blocked in past work, with false alarms

The design shows an unheld rule as unchecked and lets it pass. Here `watching` does that, and `enforced` sends it to the reviewer.

## One Ship decision for rules, quizzes and plans

The goal-to-result design (branch `design/goal-to-result`, `f4ec9e77`) and rules need the same thing: a decision that outlives its Voyage. Proposed: `{ ship, decision, revision, question, words, asked_in?, replaces? }`, append-only.

- **Written** only with the owner's credential, including when a quiz answer is confirmed. A crew member can draft one, which counts for nothing until the owner confirms it.
- **Replaced** by the next revision, or by another decision that names it. Earlier ones stay readable.
- **Followed** by name and revision, from a rule or a plan. When one is replaced, the Engine lists the rules and plans on the old revision. It changes none of them.

Until then a rule's source is a resolved journal decision the owner recorded, whose words the Engine copies, or the owner's words given with the rule. Related needs, not designed here: a plan's assumptions, its linked Page, and a step paused by an open decision.

## Who runs a check

The Engine should never run a Ship's command: it holds the store and the owner's credential. Proposed: a separate runner process with its own credential, which can only fetch a check to run and report its result. It builds a fixed copy of the exact work, computes the digests itself, and runs the check there without network access or the owner's files. A file the check did not declare is hidden, so a missing declaration fails instead of giving a stale pass. Until it exists, a run is what a crew member reports, and the interface must say "reported by", never "checked by Marlotte".

A run may be reused only while these match: input content, names and modes; the command and its definition; the runner; tool versions; declared environment; system and architecture. Keep the role, the time and every failing check's name. Guard against undeclared reads, edits undone during a run, backdated files, exit 0 with failed or zero checks, flaky passes and damaged records. Compare failing names with the same check on the exact starting point, and refuse when the count rises or the run crashed. The script version (`722ed1b0`) reported 106 s falling to 0.35 s for two unchanged suites. I did not rerun it.

## Drift that got past the script version

| Case | Here |
|---|---|
| A worker widened its own plan | Refused, tested |
| An unrelated addition in an allowed file | Every assignment carries the plan question, tested. Its answer is only as good as the reviewer |
| A reviewer answered for a program | Refused, tested |
| An unknown area needed no plan | Everything outside the plan is refused, tested |
| An invented owner decision, or misquoted words | Refused, and words are copied, tested. A bad one-sentence summary is still possible |
| Renamed or new items missed a rule | Both names count, and a new item brings in every rule marked uncertain, tested. How noisy that is, is unknown |
| The check was edited to always pass | Its digest is part of the rule, tested as a reported value only |
| The real wiring was removed and the check still passed | **Open.** Require each check to fail on a known bad example |
| A rule that blocks honest work | A rule can watch first, tested. **Open:** replay it over past work and show how often it would have blocked |

Also open: a holder who leaves an item out or gives false digests; one session holding two roles, so the Engine proves the reviewer's role is another, not that someone else is behind it; results that depend on the date or on system files; a Voyage that names no Ship, so an assignment can be planned in the wrong one; a rule whose source decision was later replaced; a flaky failed run, which stands until something changes.

## Starting tools for a crew member

Measured by First mate: 50,800 starting tokens for a general agent, 12,700 to 17,800 for a role with a short tool list. The list belongs to the **role**, as a default in its Ship. An assignment may add a tool for its own duration. [agents.md](../contracts/agents.md) partly covers this: it says to expose assignment tools and discover project tools on demand. It also keeps the native harness experience by default and asks every reduction to name the profile behind it. So a short list is a named profile with a way to get more. It grants nothing and is not a security limit. Making it the default for every Ship needs the owner.

## Compatibility and migration

The default build serves none of this and stays at schema 4. `rollback` from 10 restores the earlier store and exports the rules tables whole. Nothing is imported back.
