# Draft: Ship decisions and rules in the Engine

| Field | Value |
|---|---|
| Status | Proposed. No number yet: Architecture allocates it |
| Authorized | - |
| Closes | None |
| Changes, if accepted | docs/fleet/api.md, docs/contracts/agents.md, docs/amendments/A-009-voyage-journal.md and A-011-delegated-authority.md by a new record |

It carries out "Rule enforcement is part of Marlotte" and "Programs catch drift" in [DECISIONS.md](../DECISIONS.md). The first slice is built in the `crew_messaging` build and works on disposable homes only. Its operations are in [api.md](../fleet/api.md#ship-decisions).

## Records

| Record | Holds | Written by |
|---|---|---|
| Decision | A question and the owner's exact words, where it was asked, and the decision it replaces | Owner only. A crew member's draft is kept apart and counts for nothing until the owner confirms it |
| Rule | One plain sentence, the decision and revision it comes from, the areas it covers, how it is held (a named check, a reviewer, or nothing yet; a role it names must be registered) and whether it is watching, enforced or retired | Owner only |
| Plan | For one journal assignment that names this Ship: who does the work, what it will do, which areas it may touch, which decisions it follows, which registered role checks that | First by a role with `assignments.manage` that isn't doing the work. After that, owner only |
| Work | What it sits on, and each touched item's SHA-256 before and after, with its mode where that changed. At most 10,000 items. None only when the holder says the work changed nothing | The assignment's holder |
| Answer | The rule and its wording, the exact work, the outcome, the evidence, the proved caller, the receipt | The role the rule names, or the plan's reviewer when it names none or that role did some of the work. Never a role that did |

Work is ready when it stays inside its plan, a reviewer says it does only what the plan says, and every enforced rule that applies holds. An answer counts only for the same rule wording and the same work. A judgement depends on the touched items, so unrelated changes leave it standing. A run also depends on what the work sits on. Every answer is kept.

**"Ready" is only a report until the host computes the work.** The holder names the items, their contents and the base. An item can be left out, a base invented, and work done but never presented. The Engine sees none of that. So every reply marks items, base and runs as reported, and by which role. The Engine catches one contradiction: work said to change nothing whose handback names commits.

**Who may answer for which work, under which plan**

- **Who.** A question goes to the role its rule names. It goes to the plan's reviewer when the rule names nobody or that role did some of the work. A role did some of it when it presented one of the same changes under any assignment, or presented work under this assignment or one it replaced. A yes counts only from a role this assignment asks, or the owner.
- **Which work.** An answer is about the work, not the assignment. So "broken" follows the work into every assignment until whoever said it takes it back, the owner answers, or the work or the rule's words change. Naming a friendlier reviewer, or listing the plan's areas again, gets nowhere. If its giver has since done some of the work, they can't take it back. Then the reviewer asked now, who did none of it, may answer after them, with a reason. That needs the giver's own proved act, so First mate can't cause it alone. A giver's role with nobody in it is different: First mate can empty a role, so the answer stands until the role is filled again.
- **Shown.** Changed work is asked about anew. Every earlier "broken" to the same question, with its reason, stays beside the new answer.
- **Which plan.** An assignment that replaces a planned one keeps what the plan says and the decisions it follows, and stays inside its areas. First mate can change who does or checks the work that way. More areas or other work needs the owner. The replaced assignment is never ready again.

A new or moved item brings in every rule, since the Engine can't tell what it is about. For a rule it can't place, the plan's reviewer may answer "does not apply", for that exact work, on record. A "broken" or a failed run stands over it, in either order.

The owner is needed to change or relax a rule, to let a plan do more, or to overrule a reviewer who won't take back "broken". Routine work needs none of these: a wrong reviewer is replaced by First mate, and a role that isn't registered is refused at once.

**A failed run and its limit.** A failed run stands for the same items on the same base until a later run there passes, or the check or the rule's words change. No judgement clears it. It stays shown after a pass, so a check run until it passes is visible, not refused. Names are compared in any case, and a base allows one spelling. A base that was made up, or a commit id cut short, still looks like another base.

**Names outside ASCII.** A letter such as é has two spellings, and joining them needs a library the Engine doesn't have. So such a name brings in every rule, and the reviewer can say which don't apply. What remains: respelling one makes the same work look like other work, so its answers are asked again, with the earlier "broken" shown only under the same or a replacing assignment. Who removed a respelled item is not recognised either, since nothing of it is left to compare.

**Reused:** owner and binding credentials, `voyage.read`, `voyage.write` and `assignments.manage`, receipts and idempotency, the journal's assignments and decisions (`voyage.record` takes an optional `ship` for an assignment, in this build only, kept beside the entry), and the append-only tables Pages use. No new permission.

## What needs the owner

1. **Refusing.** The goal is that the Engine refuses. The slice only reports, because these accepted lines would change. Asked for: approval of all three, and of the desktop change below them, for assignments in a Ship with rules.

   | Operation | Would refuse, naming the rule | Line that changes |
   |---|---|---|
   | `voyage.record`, kind `handback` | Handing work over as ready while a rule does not hold. A handback of unfinished work needs its own mark, since `outcome` is free text | [api.md, `voyage.record`](../fleet/api.md#voyagerecord): a handback needs only an assignment of that Voyage |
   | `voyage.record`, kind `acceptance` | Accepting an assignment whose exact work is not ready | The same table: an acceptance needs only an assignment of that Voyage. A new version of the operation, under A-009. Versions 1 and 2 must refuse too, or they stay a way round |
   | `authority.use` for `external.merge` | Merging work that is not ready, in any mode | A-011, [Merges](A-011-delegated-authority.md#merges): a sixth fact beside its five. A missing fact today asks the owner. This one would refuse, and so override a merge the owner allowed once, which A-011 says [still stands for that head](A-011-delegated-authority.md#merges). The owner must choose: rules win, or a one-time yes is an exception that is recorded |

   Any of them can be avoided today by a caller the Engine cannot prove, while [K6](../SOURCES.md) is open. So refusing also needs `voyage.record` to turn away unproved callers for these assignments. That changes a fourth line: the [desktop journal](../fleet/api.md#voyagebrief) sends the owner's acceptance as an asserted `person:owner`. The desktop must present the owner's credential first, or the owner is locked out. Nobody has traced whether it can today. An assignment that names no Ship can't be planned, so it is never ready, and refusing must cover it too.
2. **Who judges old evidence.** [agents.md](../contracts/agents.md) says First mate judges which evidence still applies. For rules, the Engine would decide. First mate would still judge everything else.
3. **Storage.** Schema 10 adds seven tables: two for decisions and five for rules. One of them, `assignment_ship`, holds an assignment's Ship beside its journal entry, so typed readers of the journal see no change. An assignment made before the upgrade has no Ship, and the upgrade doesn't guess one. Planning it is refused with `needs_ship`. Record one that replaces it, and that one takes the Ship it names, or the Ship of the bound role that records it.

   **Schema 10 can't change once a home anyone uses has it.** The store records the digest of the SQL, comments included, and an Engine with other text refuses to open it. The decision record is in it for that reason.

   **A gap in schema 9.** In the Page tables, a program that writes to the file directly can still replace a row by its hidden row number, past the append-only triggers. The Engine never does. Homes already use schema 9, so closing it takes a later schema. The rules tables don't have the gap. One `upgrade` run goes from 8 to 10, so Pages and rules can share one request, if rules land before the owner is asked. They keep separate numbers because a store may already hold 9, and its SQL is frozen.
4. **One decision record.** Built, see below. It is new shared state, so the owner accepts it with the numbered record.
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

The goal-to-result design (branch `design/goal-to-result`, `f4ec9e77`) and rules need the same thing: a decision that outlives its Voyage. It is built, append-only:

- **Written** only with the owner's credential. A crew member can draft one, such as a finished quiz answer. The owner confirms a draft exactly as it stands, or saves other words. Drafts have a table of their own, so none can be read as a decision by mistake.
- **From a Voyage.** A decision the owner resolved there with their credential becomes the Ship's with the same words and the entry it came from. One recorded for the owner by anyone else is refused, and the owner can save it themselves and name that entry. A question becomes one decision, however often its entry is superseded, so nothing is recorded twice. Crew who can't read that Voyage don't see where it was asked.
- **Replaced** by its next revision, or by another decision that names it. Every one stays readable.
- **Followed** by name and revision, from a rule or a plan. When one is replaced, reading it lists the rules and plans still behind. The Engine changes none of them, and nothing new may follow an old revision. Moving a plan on is the owner's, and its reviewer is then asked again.

Not built: turning down a draft, which stays listed until its decision moves on; ending a decision without another in its place; a plan's assumptions; its linked Page; a step paused by an open decision. `rules.ready` does not say that a rule or plan is behind, and an accepted assignment's plan is still listed as a follower.

**Room for more.** The owner is considering two other uses of these checks. Neither needs this SQL to change:

- Requirements: each could be a decision plus a rule that follows it, told apart by an optional field in the rule's JSON.
- A design library: its entries could be new tables in a later schema, each held by a rule whose areas and check name it.

## Who runs a check

The Engine should never run a Ship's command: it holds the store and the owner's credential. Proposed: a separate runner process with its own credential, which can only fetch a check to run and report its result. It builds a fixed copy of the exact work, computes the digests itself, and runs the check there without network access or the owner's files. A file the check did not declare is hidden, so a missing declaration fails instead of giving a stale pass. Until it exists, a run is what a crew member reports, and the interface must say "reported by", never "checked by Marlotte".

A run may be reused only while these match: input content, names and modes; the command and its definition; the runner; tool versions; declared environment; system and architecture. Keep the role, the time and every failing check's name. Guard against undeclared reads, edits undone during a run, backdated files, exit 0 with failed or zero checks, flaky passes and damaged records. Compare failing names with the same check on the exact starting point, and refuse when the count rises or the run crashed. The script version (`722ed1b0`) reported 106 s falling to 0.35 s for two unchanged suites. I did not rerun it.

## Drift that got past the script version

| Case | Here |
|---|---|
| A worker widened its own plan, or First mate widened it by replacing the assignment | Refused, tested |
| Another reviewer was asked after "broken" | "Broken" stands, tested |
| Work was passed on so its maker could review it | Refused, tested |
| An unrelated addition in an allowed file | Every assignment carries the plan question, tested. Its answer is only as good as the reviewer |
| A reviewer answered for a program | Refused, tested |
| An unknown area needed no plan | Everything outside the plan is refused, tested |
| An invented owner decision, or misquoted words | Refused, and words are read from the decision itself, tested. A bad one-sentence summary is still possible |
| Renamed or new items missed a rule | Both names count, and a new item brings in every rule marked uncertain, tested. The reviewer can say one does not apply, tested. How noisy that is, is unknown |
| The check was edited to always pass | Its digest is part of the rule, tested as a reported value only |
| The real wiring was removed and the check still passed | **Open.** Require each check to fail on a known bad example |
| A rule that blocks honest work | A rule can watch first, tested. **Open:** replay it over past work and show how often it would have blocked |

## Before refusing

The Engine must not refuse work on these answers until each of these holds:

1. Only the owner clears a "broken" whose giver was drawn into the work. Today the reviewer asked now can, once the giver presents any part of the same change under an assignment First mate gave them.
2. A separate runner reports passes, not a crew member.
3. The host computes the items, the base and who made each change.
4. The one who did the work and the one who answers for it are provably separate sessions.
5. Each check has been shown to fail on a known bad example.
6. Callers the Engine cannot prove are turned away, and the desktop presents the owner's credential, so the owner is not locked out.
7. A "broken" about the plan can't be shed by rewording. Today a new assignment for the same work with other words in `does` is asked about anew.

## Known limits

| Limit | Close before refusing? | Smallest fix |
|---|---|---|
| The holder names the items and digests, so one can be left out, falsified or put on a made-up base. Ready is only a report | Yes | The host computes the item list, modes and digests from the commit, and the base from the repository |
| A run's result is what a crew member reports | Yes | The separate runner below reports it |
| One provider session can hold two roles, so another role is proved and another reviewer is not | Yes, for reviews | Refuse when both bindings come from one provider session. This needs a session identity the Engine can prove. Nobody has checked that one exists |
| A check may be unable to fail | Per program rule, not for judged rules | Don't enforce a program rule until its check has failed on a known bad example |
| An unrelated new assignment escapes the plan, and any answer about the plan, of the one it really continues. "Broken" still follows the exact work there, but not changed work, nor other words in `does` | The rewording, yes: 7 above | Show plans that touch the same areas side by side. Its plan is still on record, and its reviewer still compares the work with it |
| A program writing straight to the store can add a decision or draft that is valid JSON but lacks fields. `decisions.list` names such a decision and lists the rest. Reading it, and listing drafts that include such a draft, still fail | No | The same naming in `decisions.drafts` |
| Work passed on without ever being presented hides who made it | With the first | The host names the author of each change it computes |

Also open: results that depend on the date or on system files; a flaky check, whose failure clears with a later pass and stays shown; two items whose names differ only by case, which count as one, as on this Mac. Finding who did the work reads everything the asked role ever presented in the Ship, which will need an index before a Ship's history is long.

## Starting tools for a crew member

Measured by First mate: 50,800 starting tokens for a general agent, 12,700 to 17,800 for a role with a short tool list. The list belongs to the **role**, as a default in its Ship. An assignment may add a tool for its own duration. [agents.md](../contracts/agents.md) partly covers this: it says to expose assignment tools and discover project tools on demand. It also keeps the native harness experience by default and asks every reduction to name the profile behind it. So a short list is a named profile with a way to get more. It grants nothing and is not a security limit. Making it the default for every Ship needs the owner.

## Compatibility and migration

The default build serves none of this and stays at schema 4. `rollback` from 10 restores the earlier store and exports the rules tables whole. Nothing is imported back.
