# UX review workflow

When a Job must get a UX review, how to get one, and what happens to the findings. What the reviewer judges is in [ux-review.md](ux-review.md); its record follows [ux-review-template.md](ux-review-template.md).

## When a review is required

Review significant new or changed artwork, including documentation artwork, under [AD01–AD08](art-direction/Marlotte-Art-Direction.md) in the existing DC09 review. Supply the collection reference and actual placement. Include both supported appearances and narrow variants where applicable. Record unavailable evidence and its limits. Documentation review cannot establish native acceptance.

An independent UX review is required for:

- a new user-facing feature;
- a new shared component;
- a significant layout change;
- a new navigation pattern;
- a new interaction or motion pattern;
- a change to design tokens or theme behaviour;
- agent conversation and tool presentations, including First mate's conversation surfaces;
- a change to loading, failure, cancellation or recovery;
- an accessibility-related interface change;
- any change that brings in a new visual or interaction convention.

A backend-only change needs no review unless it alters what a person sees or does.
A Job does not skip a required review because its own tests pass. Tests show the code does what the Job meant; the review asks whether that was the right thing for the person.
Functional tests never waive a visual finding, and component compliance alone does not pass a review ([craftsmanship addendum](craftsmanship-addendum.md), DC09).

For PR reviews, alerts, conversations and shared navigation, use the [workspace acceptance supplement](workspace-refinements.md#acceptance-and-regression-register). Carry each original example through correction and reinspection in the same finding. Record prototype observations separately from native results.

For assembled conversations, use the [v24 evidence requirements](conversation-composition.md#comparative-acceptance) at the first mounted integration and after changes to shared layout or reading behavior. Supply matched comparisons and measured transitions to the independent reviewer. Record the pending execution activity treatment separately. Keep the composition review moving.

Where First mate speaks to the person, the review also judges it against the [First mate communication contract](../contracts/first-mate-communication.md) ([A-008](../amendments/A-008-first-mate-communication.md), [ux-review.md, L](ux-review.md#l-first-mate-communication)). An owner-facing crew report needs no review each time. When First mate's briefing or decision format changes, or the owner refuses one, give the reviewer a sample as text evidence. The reviewer judges it under L only and needs no render.

These review docs are not themselves reviewed. Don't dispatch a UX review of `docs/design/ux-review*.md`, `docs/design/reviews/` or `.claude/agents/ux-reviewer.md`.

## Small or substantial

A change is **small** when all of these hold:

- it touches one surface, or one existing shared component;
- it adds no shared component, token, navigation pattern, motion or visual convention;
- it needs no new owner decision.

Anything else is **substantial**. A new shared component is always substantial.

The owner confirmed this definition on 10 Dec 2026 ([ledger v13](design-ledger.md#owner-rulings-2026-12-10-round-2)).

- Classify by impact, not by the size of the code change. A small code change to a widely shared component or a critical user workflow can still be substantial and get both reviews.
- The reviewer may reclassify work as substantial when it finds broader design implications. Its record says so and why, and the owning Job follows the substantial flow from there.
- The implementing agent classifies the work itself. Routine classifications never go to the owner; only a genuinely new design decision does ([authority.md](authority.md#when-a-decision-is-missing)).

The design lead added these three points on 10 Dec 2026 ([ledger v14](design-ledger.md#design-lead-clarifications-2026-12-10)).

## The editorial pass

No review is dispatched before the implementing agent has made this pass ([amendment §24](editorial-restraint-amendment.md#24-required-editorial-pass-before-review)). The reviewer is not the first editor.

- Look at the rendered surface: native `--shot` renders for an implementation, the rendered proposal for a proposal. Not the code.
- Ask §24's seven questions of every visible element: is it necessary, already said elsewhere, in the right place, as simple as it can be, the right word ([product-terminology.md](product-terminology.md)), a control that's needed, and treated in proportion to its importance?
- Remove or fix what fails, render again, and say what the pass changed in the review input's Editorial pass field.

Wording, labels, removing copy or containers and picking an established component are the agent's to decide; none goes to the owner ([§27](editorial-restraint-amendment.md#27-engineering-autonomy)).

## The flow

Substantial work is reviewed twice:

1. Make [the editorial pass](#the-editorial-pass) on the rendered proposal, then dispatch a proposal review before committing to the implementation approach.
2. Supply the proposed experience, the references and the component choices, as [the review input](#the-review-input) lists.
3. Resolve the Blocking findings, or get the owner's decision on each.
4. Implement with the shared design system ([components.md](components.md)).
5. Make [the editorial pass](#the-editorial-pass) on the native renders, then dispatch an independent implementation review on native evidence.
6. Resolve the findings.
7. Record the outcome.

Small work gets one implementation review: steps 4 to 7.

## Dispatch

Every review, proposal or implementation, small or substantial, uses a subagent of the implementing Job. Separate Armada Jobs are no longer used for reviews (owner, 10 Dec 2026, [ledger v13](design-ledger.md#owner-rulings-2026-12-10-round-2)). The reviewer is a separate agent from the implementer. It never edits the implementation unless it is explicitly assigned that work.

| Review | Mechanism | Independence |
|---|---|---|
| Any review: proposal or implementation, small or substantial, including a new shared component | A subagent of the implementing Job, given only the review input. In Claude, the `ux-reviewer` agent ([`.claude/agents/ux-reviewer.md`](../../.claude/agents/ux-reviewer.md)). In another harness, its own subagent, told to read [ux-review.md](ux-review.md). | Partial: a separate context, but the same Job and model family |
| Fallback, when no subagent can run | An explicit review checkpoint: the implementing agent stops, reads [ux-review.md](ux-review.md) and writes the record itself | None. The record says so. |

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
| Editorial pass | What [the editorial pass](#the-editorial-pass) removed or changed, on which renders |
| Composition evidence | Renders of the assembled surface, not only its components: Midnight and Fieldnotes, 1440×900 and the narrower widths in [ux-review.md](ux-review.md#evidence), long content, and selected, hovered and focused states. Which [craftsmanship checks](craftsmanship-addendum.md#craftsmanship-regression-checks) (DC-A01 to DC-A11) bear on the change |
| Reused | Shared components it uses, from [components.md](components.md) |
| New | Components or patterns it introduces |
| Limitations | What is known not to work or not to be built |
| Questions | What needs design judgment |

The reviewer checks the input against the repository's design authority. It does not rely on the implementer's summary alone.

## Resolving findings

The owning Job resolves each finding. A Blocking finding is resolved, or ruled on by the owner, before the work moves to the next step of [the flow](#the-flow).
A finding that needs a design decision goes to the owner as [authority.md](authority.md#when-a-decision-is-missing) describes; its status is `awaiting decision` until he rules.
A passing functional test never resolves or declines a visual finding. Blocking and Major craftsmanship findings are corrected or explicitly dispositioned (DC-A11); routine ones never go to the owner (DC09).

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
