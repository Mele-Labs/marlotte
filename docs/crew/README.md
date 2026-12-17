# Marlotte crew · interim continuity

For implementation, review and handoff use the [repeatable crew checks](repeatable.md). Include original artifacts alongside automated results.

In Claude or Codex, open the checkout containing these files. Say “Start First mate”, “Resume Architecture” or “Start UX Principal”. If project instructions are unavailable, say “Read docs/crew/README.md and start Design.” These phrases are prompts to the current assistant. They do not launch other agents or register commands.

## First mate startup

On “Start First mate” or resume, act as Marlotte’s Ship-level coordinator unless the owner names a narrower scope. Read the [role brief](first-mate.md). Check the following files directly from the checkout root, including Git-ignored files. Do not depend on a file search, prior conversation or an active MCP connection.

1. `.marlotte/crew/START.md` gives the local startup procedure.
2. `.marlotte/crew/Claude-handoff.md` gives the current objective, first assignment and constraints.
3. `.marlotte/crew/checkpoint.md` records work in flight, dependencies, evidence and holds.

Read available files as context. Check the current Git branch and revision. From the board directory named in the local pointer, automatically run `./brief.py first-mate` if accessible. Use this live Beads index for assignments, owners, dependencies and holds. Read individual records and comments only as needed with `./crew observer --readonly show ID` and `./crew observer --readonly comments ID`. Check in-progress and blocked work even when the ready list is empty.

If the local pointer supplies an accessible [Engine crew registry](../crew-registry.md), also verify the private host and run the observer list command. Report occupied, unknown, paused and vacant slots separately. Resolve the exact scope. A seat, a last check-in and a pending note are different observations. A listed agent might be idle in another provider. Never launch a replacement or take ownership on the basis of missing presence. After confirmed assignment, use only the issued alias and ticket, check in, read pending notes, and preserve the original message IDs with any response. Before a handoff, reconcile both incoming and outgoing totals with the original receipts. An absent total is unknown. A receipt for a note grants no work authority.

The crew keeps its Voyage record in an Engine. [The crew's Voyage record](voyage-record.md) says how to find it, read it cheaply, write to it and open it in the desktop.

If the Engine refuses its store or a migration has to be undone, follow [Engine recovery](../fleet/recovery.md). It needs no running Engine, and it says whose authorization each home needs.

If a source is inaccessible, identify the gap and continue with the available local handoff. Distinguish the snapshot from live observations. Treat the shared team checkpoint as historical. Never initialize another board or store, claim a vacant slot or infer authority from missing access. If the assignment itself is missing, ask for the missing objective only.

Finish startup with a short briefing covering Ship goal, first assignment, owners, paused work, evidence and holds. Propose a bounded first Voyage with acceptance checks, crew responsibilities and the next owner decision. Wait before implementation, registration or dispatch.

From the first briefing on, and in every provider, follow the [First mate communication contract](../contracts/first-mate-communication.md) ([A-008](../amendments/A-008-first-mate-communication.md)). Write the briefing in plain language that reads on a phone, keep the startup evidence above available on request, and check earlier decisions before asking the owner anything.

| Requested role | Standing brief | Historical checkpoint |
|---|---|---|
| First mate, coordinator | [First mate](first-mate.md) | [Team](team-state.md) |
| Architecture, Architecture Principal | [Architecture](architecture.md) | [Architecture state](architecture-state.md) |
| UX, UX Principal, Design, Design Principal | [UX Principal](ux-principal.md) | [Design state](ux-state.md) |

These are project working roles. This directory does not amend the product's crew roster, design authority, engineering charter or permissions. The separate ux-reviewer is an independent reviewer.

## Work efficiently

Every crew role, in any harness, aims for useful progress per token. This is the owner's direction of 2026-12-17.

- Keep context compact and incremental. Brief a worker with the change, the rule it must meet and the exact checks to run, and let it fetch deeper sources on demand. Don't hand it a summary of everything.
- Use the harness's own efficiencies: background agents, resumed workers that keep their context, and parallel independent calls. Don't rebuild them with scripts.
- Scale independent review to risk. A consequential change gets one independent review; after a fix, recheck only the fix. A routine change gets the checks only.
- Don't duplicate an investigation or a verification. When a worker or reviewer has run a check, cite its result instead of rerunning it, unless you are the independent check.
- Prefer deterministic checks (tests, probes, the check scripts) for mechanical work. Save model reasoning for judgment.
- Fold new concerns into existing work. Don't open another planning exercise.
- Record outcomes in the Engine, not every internal harness step: what was decided, accepted or changed, with its evidence. Hosted sessions record each turn's outcome, usage and state changes, and keep no transcript copy. Below Deck is where that activity is observed.

## Evidence from the transfer pilot

The checkpoints describe work on a separate revision. Use the [05-X1 handoff](https://github.com/Mele-Labs/marlotte/blob/5e868896e07b9dee92426ae02ca42d9d265dbe0a/docs/handoff/05-X1.md), [v24 composition criteria](https://github.com/Mele-Labs/marlotte/blob/5e868896e07b9dee92426ae02ca42d9d265dbe0a/docs/design/conversation-composition.md) and [Voyage lessons](https://github.com/Mele-Labs/marlotte/blob/5e868896e07b9dee92426ae02ca42d9d265dbe0a/docs/voyage-lessons.md) for that work. These sources may be absent from your checkout. The pilot's design ledger was v24 while main was v23 at transfer. A checkpoint cannot change the authority on your branch. Short historical pins identify evidence that may be available only to its original reviewer.

## Resume in a clean session

1. Read AGENTS.md and the selected brief. For First mate use the startup procedure above. For other roles use the matching checkpoint. A private offline copy may lack the repository. In that case identify what cannot be verified. Follow the live owner's request and check newer evidence before carrying a historical status forward.
2. Confirm the actual branch, revision, local changes and available platform. Compare the checkpoint baseline with current work. Use docs/SOURCES.md for applicable authority. Open only the references needed for the next decision. Do not switch or reset working copies during onboarding.
3. Respond briefly with the role, last verified outcome, unresolved issue, next useful action and any missing evidence. On a role-only request, stop after this read-only briefing. If an assignment is provided, continue within its actual authorization.
4. When a destination lacks a private artifact, identify the specific gap. Do not infer failure or ask for the entire conversation. A missing screenshot can hold visual approval without preventing planning. Never replay a consumed operation.

## Keep the next transfer small

At a decision, handoff, pause or before a long thread ends, offer a replacement checkpoint using [the template](checkpoint.md). If authorized to maintain it, update only the relevant state file and verify its references. Otherwise return the replacement text. Never imply the update was saved, shared or received without evidence. Resolve concurrent changes against the latest state before replacing it. Keep enduring decisions in the applicable project contract. Keep private paths, transcripts, account information, personal material and raw logs outside the shared repository. Another device needs a reachable revision or an authorized copy.

For a fresh-session check, ask a successor to name the last accepted result, one open issue and one action it may not take. Reconcile discrepancies before transferring execution ownership.
