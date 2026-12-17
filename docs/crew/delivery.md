# Delivery: usable increments on a production path

The owner set this direction on 17 Dec 2026, recorded in the dogfood Engine (Voyage `desktop-sitting`, seq 404). It applies to every crew role and every assignment. It changes no contract. Where an accepted contract says more, the contract wins.

## The rule

Marlotte targets production quality. Don't take a shortcut that creates an expensive migration, weakens a foundational contract or closes off a future capability. Start using Marlotte as early as possible and let real use decide what comes next.

Build the smallest implementation that works and is consistent with the intended architecture. Keep the extension points, write down each temporary limitation, and keep a clear path to the production version. A complete working experience comes before any one infrastructure system finished on its own.

## Sort every prerequisite three ways

Every proposal, plan and brief puts each prerequisite in exactly one column.

| Design correctly now | Implement before dogfooding | Implement or refine through dogfooding |
|---|---|---|
| Anything expensive to change later: wire and storage shapes, identities, authority and attribution, receipts, the meaning of a state | The minimum for the milestone's experience to work end to end without bypassing a contract | Everything else: polish, tuning, breadth, hardening that real use will inform |

Every temporary limitation in the middle column gets one line saying what it is, what risk it leaves and what replaces it. Put that line in the brief or the pull request, and repeat it in the session report until it is gone.

A prerequisite in the left column is a design to settle, and the build can still wait. Settling the design is not a reason to delay the milestone.

## Who protects what

| Role | Protects | Asks of every increment |
|---|---|---|
| Architecture | The product's long-term integrity | Will this cost a migration, break a guarantee or close off a capability? |
| UX Principal | The experience | Is the assembled journey usable, and is anything shown that isn't true? |
| Engineering | Usable increments | Does it work end to end, with tests, on the agreed architecture? |
| First mate | The balance, and getting the product into the owner's hands | Is this the shortest sound path to the next real session? |

## No extra planning cycles

Once a plan sorts its prerequisites and names its slices, build from it. Go back to planning only for a genuine blocker:
- a contract the work cannot satisfy;
- a change to a guarantee, trust boundary or product concept, which goes to the owner;
- evidence that invalidates the design.

A new idea, a nicer abstraction or a restriction nobody asked for is not a blocker. Put it in the third column.

Weigh each restriction the same way. Name the risk it mitigates, what it costs the owner in use, what it costs to build, and whether a Claude or Codex harness protection already covers it. Keep it only if it earns its place.

## Milestone: a real development session inside Marlotte

The owner opens Marlotte, works with First mate and crew on a real change to Marlotte, and lands it. The session is the test, and its findings drive the next increment.

### Acceptance criteria

Report each as two facts, as the [First mate brief](first-mate.md#brief-the-owner) requires: did it happen, and did it meet the criterion.

1. The owner starts First mate from the app. No Terminal step, and no agent reads the owner's credential.
2. The owner states an outcome, First mate proposes a plan, and the owner approves it in the app.
3. First mate dispatches at least one crew assignment. The Engine records it, and the owner can see its progress without refreshing.
4. Each permission request either runs within delegated authority or reaches the owner as an action card. Nothing is bypassed.
5. Every Engine write is attributed to the acting role's own identity, never to the owner. A crew assignment names its holder, even while crew run as First mate's subagents.
6. The owner reviews the evidence in a Sitting and lands or returns the work.
7. Quitting asks first and then stops. Reopening shows the true state, and nothing recorded is lost.
8. The session report covers each measure below.

### What the session measures

| Measure | Recorded as |
|---|---|
| UX | The owner's notes, and every point where they left the app to get something done |
| Agent effectiveness | Outcome reached or not, rework rounds, and review findings |
| Autonomy | How often the owner was interrupted, and whether each interruption needed their judgment |
| Reliability | Crashes, unknown outcomes, reconciliations and lost or duplicated records |
| Context consumption | Tokens per role, taken from the harness's own usage reports |
| Coordination overhead | Engine entries, messages and time spent coordinating, set against time spent on the change |

### Prerequisites

| Prerequisite | Column | Note |
|---|---|---|
| First mate hosted by the desktop supervisor, permission prompts as action cards | Before | In review |
| Capability, grant and attribution records; action modes (automatic, with notification, approval required, prohibited) | Design now | Architecture's enrollment plan, revision 3 |
| The default delegation for First mate, the escalation card, crew identities without Terminal steps | Before | The smallest slice of that plan |
| The Sitting | Before | In progress |
| Token and interruption counts in the session record | Before | From the harness's usage reports |
| Crew run as First mate's own harness subagents, recorded as Engine assignments | Before | Temporary: subagents act under First mate's identity. Separately supervised crew sessions replace it |
| Signed app identity, Touch ID, expiry and renewal, sandbox tuning | Through dogfooding | Signing starts as a bounded local experiment |
| Pull request events and clash detection, Inspector checks in the app, mode editing, audit view | Through dogfooding | Designed with the work above, built as use shows the need |
