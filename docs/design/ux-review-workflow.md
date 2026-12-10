# UX review workflow

When a Job must get a UX review, how to get one, and what happens to the findings. What the reviewer judges is in [ux-review.md](ux-review.md); its record follows [ux-review-template.md](ux-review-template.md).

## When a review is required

An independent UX review is required for:

- a new user-facing feature;
- a new shared component;
- a significant layout change;
- a new navigation pattern;
- a new interaction or motion pattern;
- a change to design tokens or theme behaviour;
- agent conversation and Fleet tool presentations;
- a change to loading, failure, cancellation or recovery;
- an accessibility-related interface change;
- any change that brings in a new visual or interaction convention.

A backend-only change needs no review unless it alters what a person sees or does.
A Job does not skip a required review because its own tests pass. Tests show the code does what the Job meant; the review asks whether that was the right thing for the person.

These review docs are not themselves reviewed. Don't dispatch a UX review of `docs/design/ux-review*.md`, `docs/design/reviews/` or `.claude/agents/ux-reviewer.md`.

## Small or substantial

A change is **small** when all of these hold:

- it touches one surface, or one existing shared component;
- it adds no shared component, token, navigation pattern, motion or visual convention;
- it needs no new owner decision.

Anything else is **substantial**. A new shared component is always substantial.

## The flow

Substantial work is reviewed twice:

1. Dispatch a proposal review before committing to the implementation approach.
2. Supply the proposed experience, the references and the component choices, as [the review input](#the-review-input) lists.
3. Resolve the Blocking findings, or get the owner's decision on each.
4. Implement with the shared design system ([components.md](components.md)).
5. Dispatch an independent implementation review on native evidence.
6. Resolve the findings.
7. Record the outcome.

Small work gets one implementation review: steps 4 to 7.

## Dispatch

The reviewer is a separate agent or Job from the implementer. It never edits the implementation unless it is explicitly assigned that work.

| Review | Mechanism | Independence |
|---|---|---|
| Proposal review of substantial UI; any review of a new shared component | A separate Armada Job, started with `start_another_job` (Armada MCP). `armada job dispatch` on the command line fails until `armada.yml` reaches `main`. | Full: its own session, slot and context, and none of the implementer's reasoning |
| Implementation review of small work | A subagent of the implementing Job, given only the review input. In Claude, the `ux-reviewer` agent ([`.claude/agents/ux-reviewer.md`](../../.claude/agents/ux-reviewer.md)). In another harness, its own subagent, told to read [ux-review.md](ux-review.md). | Partial: a separate context, but the same Job and model family |
| Implementation review of substantial UI | The `ux-reviewer` subagent, as for small work (owner, 10 Dec 2026) | Partial: a separate context, but the same Job and model family |
| Fallback, when neither can run | An explicit review checkpoint: the implementing agent stops, reads [ux-review.md](ux-review.md) and writes the record itself | None. The record says so. |

Every record states which mechanism produced it. Never claim independence that was not achieved.

## The review input

Give the reviewer, in the dispatch prompt or a file it names:

| Field | Holds |
|---|---|
| Change | What is changing |
| Problem and workflow | The person's problem, and the workflow the change intends |
| Stage | `proposal` or `implementation` |
| Owning Job | The Job that implements it |
| Build | Branch, and commit or build |
| Authority | The specs, ledger entries and specimens it rests on ([authority.md](authority.md), [reference-index.md](reference-index.md)) |
| Evidence | Screenshots, `--shot` and `--report` output, Design Lab ids and states, or for a proposal the document or sketch |
| Reused | Shared components it uses, from [components.md](components.md) |
| New | Components or patterns it introduces |
| Limitations | What is known not to work or not to be built |
| Questions | What needs design judgment |

The reviewer checks the input against the repository's design authority. It does not rely on the implementer's summary alone.

## Resolving findings

The owning Job resolves each finding. A Blocking finding is resolved, or ruled on by the owner, before the work moves to the next step of [the flow](#the-flow).
A finding that needs a design decision goes to the owner as [authority.md](authority.md#when-a-decision-is-missing) describes; its status is `awaiting decision` until he rules.

A finding's status in [reviews/findings.md](reviews/findings.md):

| Status | Means |
|---|---|
| `open` | Not yet addressed |
| `awaiting decision` | Waits on the owner |
| `resolved` | Fixed, and the record names the commit, or answered by a ruling |
| `declined` | Not taken. The record says why and who decided. |

## Recording

- The reviewer writes its record and its findings rows, as [reviews/README.md](reviews/README.md) describes.
- The record lands on the branch of the change it reviewed, so the review travels with the work.
- When the findings are settled, the owning Job fills in the record's Resolution section and updates each row's status. That is step 7.

## Feedback to the design system

Before writing a finding, the reviewer searches [reviews/findings.md](reviews/findings.md) for the same issue. Found once before, it is a possible design system gap: inconsistent dropdowns, different pending-action feedback, error chips, popover spacing, focus-ring behaviour or tool activity across features.
The reviewer marks the finding as a design system gap and routes it to the design system owner, not to each feature in turn. The design system owner then:

1. makes the shared component or the spec correction, with a ledger entry if it is a new design decision;
2. registers the component and its states in the Design Lab's `CATALOGUE` and adds its row to [components.md](components.md);
3. points the features at it.

## Who owns what

| Who | Owns |
|---|---|
| Design system owner | `docs/design/`, the [ledger](design-ledger.md), the registry, the Design Lab, [components.md](components.md), the AGENTS.md section "Design and UX review", and design system gaps. Today that is the Job that set up this workflow (Armada session `3cffcbec`). |
| Owning Job | The review input, dispatch, resolving findings and the outcome |
| Reviewer | Its record and its rows in [reviews/findings.md](reviews/findings.md), nothing else |
| Owner | Every new design decision |
