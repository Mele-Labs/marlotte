# Design principles

**Owner direction, 2026-12-10.** The owner wrote the principles below as Marlotte's design direction. Each section quotes him word for word, then says how it reads against the existing docs.
Ledger entry `ux-review-capability` records them. Where they rank, and what holds when they disagree with an earlier decision, is in [authority.md](authority.md#where-these-principles-sit).
Each disagreement is numbered under [Disagreements to settle](#disagreements-to-settle).

## Product identity

> Marlotte is a serious native macOS workspace for human and AI collaboration, with a playful and distinctive expedition identity.
>
> Playful in identity. Serious in utility. Sophisticated in motion.
>
> The nautical metaphor should influence the application's organization, personality and interaction language without turning the application into a ship simulator.
>
> Avoid literal ship interiors, ocean backgrounds throughout working surfaces, decorative machinery, excessive glowing effects, gamification and theatrical animation.
>
> Illustrations and crew characters are intentional moments of personality, not substitutes for functional interface design.

Agrees with [DIRECTION.md](../DIRECTION.md) (Midnight is the flagship; Voyage, Skiff, Sitting and First mate stay as product terms; it kept Fleet too, which the [editorial restraint amendment](editorial-restraint-amendment.md#6-armada-classic-terminology-boundary) replaces with Engine in the interface) and with the illustration slots, which hold art in named places and collapse when it is absent ([`voyage-atmosphere-asset`](design-ledger.md#voyage-atmosphere-asset), [`voyage-atmosphere-art`](design-ledger.md#voyage-atmosphere-art)).
See disagreements 1 and 5.

## Above Deck and Below Deck

> Above Deck is the approachable, expressive everyday workspace where people organize work, collaborate with crew, make decisions and review outcomes.
>
> Below Deck is the technical presentation layer, including the dedicated Engine Room, where users inspect execution, terminals, runtime events, diagnostics, system vitals and underlying machinery.
>
> These are two presentations of the same underlying work and operational state.
>
> Above Deck: work with your crew.
>
> Below Deck: work with the machine.
>
> Technical depth should be available through contextual inspection without overwhelming the everyday workspace.

Agrees with the [Fleet contract](../contracts/fleet.md#observation-and-delivery), which exposes a Voyage's processes, sessions, logs and diagnostic records to clients. Above Deck, Below Deck and Engine Room are new terms; no earlier doc uses them.
See disagreement 2. Engine Room is also the Debug place from Debugging from day one in `docs/DECISIONS.md`: one place, named Engine Room (owner, 10 Dec 2026).

## Native craftsmanship

> Marlotte should feel like a carefully crafted native macOS application.
>
> Prioritize:
>
> - Responsive interaction.
> - Clear information hierarchy.
> - Thoughtful density.
> - Consistent geometry.
> - Comfortable typography.
> - Strong keyboard support.
> - Predictable navigation.
> - Accessible controls.
> - Excellent direct manipulation.
> - Restrained and purposeful motion.
>
> Do not accept generic browser-style controls simply because they use Marlotte's colors.

Agrees with R03 (system fonts first, SF Symbols, flat: [reference-index.md](reference-index.md#specimen-vs-specimen-and-contract-conflicts), conflicts D, F and H), with Rust, with a fast loop from data and Keys and macros in `docs/DECISIONS.md` (on `main`), and with the [app contract](../contracts/app.md#components-and-extensions)'s keyboard and pointer parity.

## Shared design system

> Features consume the shared Marlotte component library.
>
> They do not establish their own visual language.
>
> Before introducing a new button, dropdown, menu, card, status chip, composer, popover, inspector, progress indicator or other reusable control, inspect the existing component library and canonical specimens.
>
> If a shared component is missing, coordinate its implementation with the design system owner and register it in Design Lab.
>
> Avoid competing implementations across Jobs.

Agrees with the [app contract](../contracts/app.md#components-and-extensions) ("Reuse registered components across pages") and with Blocks of a kind in `docs/DECISIONS.md`. The library is [components.md](components.md); the canonical specimens are in [reference-index.md](reference-index.md#index-by-family). The design system owner is named in [ux-review-workflow.md](ux-review-workflow.md#who-owns-what).

## Human-centered agent activity

> Users should never have to wonder whether Marlotte received their action.
>
> Distinguish:
>
> - Immediate local interaction acknowledgment.
> - Pending dispatch.
> - Confirmed Fleet acceptance.
> - Actual execution.
> - Thinking or available reasoning summaries.
> - Tool activity.
> - Streaming responses.
> - Completion.
> - Failure.
> - Cancellation.
> - Reconnection.
> - Requests for human input.
>
> Do not claim operational states that are not supported by runtime evidence.
>
> Do not fabricate progress percentages, activity or success.

Agrees with the [Fleet contract](../contracts/fleet.md#observation-and-delivery) (resume from a cursor; surface an unresolved outcome rather than guess) and with the tier-2 streaming study, where live progress goes to interrupted or reconnecting and then to a durable receipt ([reference-index.md](reference-index.md#live-and-streaming)).

## Living threads

> Agent conversations are rich workspaces, not merely text transcripts.
>
> Where appropriate, present images, diagrams, documents, plans, code diffs, source excerpts, tool results, interactive questions, approvals and other artifacts directly in the thread.
>
> Meaningful intermediate results should become visible as work progresses.
>
> Tool-specific presentations should communicate the nature of the operation rather than using a generic spinner for every tool.
>
> Completed tool activity should settle into a durable, compact and inspectable record.
>
> Artifacts should be reusable across the workspace rather than trapped inside a conversation.

Agrees with the [app contract](../contracts/app.md#workspace) ("Render live results, inline images, durable resource links and saved evidence in threads") and with Artifacts are never lost and Crew talk as a chat in `docs/DECISIONS.md`.

## Evidence and source references

> When an agent references a file, line number, document, design or previous decision, the supporting evidence should be within reach.
>
> Prefer structured references with source identity, revision information, preserved excerpts and highlighted regions.
>
> Support contextual previews, embedded excerpts, navigation and deeper execution inspection.
>
> Distinguish original referenced evidence from subsequently modified source content.

Agrees with the durable references and revision history studies ([durable references](reference-index.md#resource-collections-and-durable-references), [revision history](reference-index.md#revision-history-and-evidence)), the [app contract](../contracts/app.md#workspace) (receipts open at the reviewed revision with a link to current) and [runtime themes](../contracts/runtime-themes.md#one-resolver-below-the-shared-component-library) (captured evidence keeps its original bytes).

## Motion

> Motion must never get in the way of work.
>
> Use motion to communicate acknowledgment, spatial relationships, state changes, content arrival and continuity.
>
> Prefer short, interruptible transitions and stable layouts.
>
> Direct manipulation follows the pointer immediately.
>
> Respect system and user Reduce Motion preferences.
>
> Avoid excessive looping, bouncing, confetti, artificial activity, repeated character reactions and unnecessary cinematic transitions.
>
> Character artwork is primarily static in the initial Expedition Crew release. Operational feedback belongs to native interface components.

Agrees with [`motion-curves-and-durations`](design-ledger.md#motion-curves-and-durations) (every motion interruptible, direct manipulation 0 ms; provisional) and [`type-and-motion-host-owned`](design-ledger.md#type-and-motion-host-owned) (macOS Reduce Motion is honoured).
Ruling, owner, 10 Dec 2026: Marlotte gets its own in-app Reduce Motion override (System, On, Off), defaulting to System, which follows macOS. Not built yet ([ledger](design-ledger.md#owner-rulings-2026-12-10-round-2)).
Ruling, owner, 10 Dec 2026: the working loop stays. Crew art is otherwise static, and an avatar may play a small bounded loop while working, as `docs/DECISIONS.md` says ([ledger](design-ledger.md#owner-rulings-2026-12-10)).
See disagreements 1 and 4.

## Themes and assets

> Appearance, crew and illustration packs are independently selectable.
>
> Theme switching preserves work, identity, drafts, focus, scroll position and user-selected layout.
>
> Host behavior depends on semantic roles and asset slots, not character species or specific artwork.
>
> Validate new components in both Midnight and Fieldnotes.
>
> Use canonical semantic tokens rather than hardcoded theme-specific colors.

Agrees with [runtime themes](../contracts/runtime-themes.md) (mix packs independently; a switch keeps focus, selection, drafts, scroll anchors, block identities and running work), with [crew packs](reference-index.md#crew-packs) (no species in Marlotte's source) and with Everything is a setting in `docs/DECISIONS.md` (every style value is a named token).

## Accessibility

> Accessibility is part of design quality, not a final optional pass.
>
> Validate:
>
> - Text and meaningful non-text contrast.
> - Visible keyboard focus.
> - Keyboard navigation.
> - Accessible names and roles.
> - Screen reader behavior.
> - Text scaling.
> - Reduce Motion.
> - Non-color state distinctions.
> - Focus restoration.
> - Appropriate hit areas.
>
> Preserve the approved reserved 24pt drag gutter and separate minimum 8pt resize hit area.

Agrees with [`drag-gutter-24`](design-ledger.md#drag-gutter-24) (the 24pt gutter is always reserved; `resize_hit_min` stays 8), `focus-ring-offset` in the [ledger](design-ledger.md#entries), the contrast minimums in [runtime themes](../contracts/runtime-themes.md#runtime-and-accessibility-budgets), and the [app contract](../contracts/app.md#components-and-extensions) (focus returns to the control that opened an inspector).
Ruling, owner, 10 Dec 2026: Marlotte gets an in-app text size setting, like the Reduce Motion override, and browser-style zoom shortcuts (Command+ and Command=, Command-, Command 0) change and reset it. Not built yet. Until it is, a reviewer still records text scaling as unavailable evidence, never as a pass ([ledger](design-ledger.md#text-size-setting)).
See disagreement 3.

## Editorial restraint and composition

> Marlotte should feel designed, not narrated.

The owner's permanent amendment of 10 Dec 2026 is [editorial-restraint-amendment.md](editorial-restraint-amendment.md), word for word; its words for things are in [product-terminology.md](product-terminology.md). For every system-owned surface it requires:

- **Every element earns its place** ([§2](editorial-restraint-amendment.md#2-core-design-philosophy)): information, interaction or needed context. Removing something beats adding a component to explain it.
- **A precise, calm, economical system voice** ([§9](editorial-restraint-amendment.md#9-system-voice)): no reassurance, filler, celebration of routine acts, captions for visible controls, or implementation rationale as copy.
- **Agent voice stays free** ([§10](editorial-restraint-amendment.md#10-system-voice-and-agent-voice-are-distinct), [§22](editorial-restraint-amendment.md#22-agent-presentation-extensibility)): these limits bind the shell, controls, statuses and feedback, never agent-authored content or custom artifacts. Agents still use Marlotte's terms for Marlotte's concepts.
- **Information before explanation** ([§11](editorial-restraint-amendment.md#11-information-before-explanation)): labels, values, status and structure before prose. Say a fact once, not in a title, badge, description and action.
- **Copy budgets** ([§12](editorial-restraint-amendment.md#12-default-copy-budgets)): targets, never truncation that hides a consequence.
- **Progressive disclosure** ([§13](editorial-restraint-amendment.md#13-progressive-disclosure)): what this is, what is happening, what needs attention, what to do next. Depth goes to inspection or the Engine Room; nothing a decision needs is hidden.
- **Visual restraint and native craft** ([§14](editorial-restraint-amendment.md#14-visual-restraint-and-interface-composition), [§15](editorial-restraint-amendment.md#15-native-application-craftsmanship)): hierarchy, alignment, type and spacing before containers, badges, dividers or decorative icons; approved shared components first.
- **Material risk stated plainly** ([§16](editorial-restraint-amendment.md#16-confirmation-and-risk-communication)), checked against what the code really does.
- **Truthful, compact receipts** ([§17](editorial-restraint-amendment.md#17-operational-feedback-and-receipts)): one acknowledgment, not toast plus badge plus line; errors give problem, impact and recovery.
- **Short display names over technical identities** ([§18](editorial-restraint-amendment.md#18-display-names-and-technical-identities)), with the original titles, ids and provenance kept within reach.

Agrees with Human-centered agent activity above and adds to it. Where a quote in this file says Fleet ("Confirmed Fleet acceptance"), the interface says Engine; the quote stays as the owner wrote it. The pass every agent makes before a review is in [ux-review-workflow.md](ux-review-workflow.md#the-editorial-pass), and what the reviewer judges in [ux-review.md](ux-review.md#i-words-and-composition).

## Disagreements to settle

Each holds as stated until the owner rules, and the ruling is recorded in the [design ledger](design-ledger.md). The rule that decides what holds is in [authority.md](authority.md#where-these-principles-sit).

1. **Crew art motion.** Settled, owner, 10 Dec 2026: the working loop stays. Crew art is otherwise static, and an avatar may play a small bounded loop while working, as `docs/DECISIONS.md` says. Recorded in [`owner-rulings-2026-12-10`](design-ledger.md#owner-rulings-2026-12-10).
2. **Engine Room and the Debug place.** Settled, owner, 10 Dec 2026: they are one place, named Engine Room. Recorded in [`owner-rulings-2026-12-10`](design-ledger.md#owner-rulings-2026-12-10).
3. **Text scaling.** Settled, owner, 10 Dec 2026: Marlotte gets an in-app text size setting, like the Reduce Motion override, with browser-style zoom shortcuts (Command+ and Command=, Command-, Command 0). Not built yet; its steps, range and persistence are for design. Until it is built, the earlier holding stands: a reviewer records text scaling as unavailable evidence, never as a pass. Recorded in [`text-size-setting`](design-ledger.md#text-size-setting).
4. **An in-app Reduce Motion preference.** Settled, owner, 10 Dec 2026: Marlotte gets its own in-app override (System, On, Off), defaulting to System, which follows macOS. Not built yet. Recorded in [`owner-rulings-2026-12-10-round-2`](design-ledger.md#owner-rulings-2026-12-10-round-2).
5. **The Voyage pane's ship.** Settled, owner, 10 Dec 2026: the ship stays. It moves only from real plan progress (steps done), never decoratively, and reviewers check it never moves without a real step done. Recorded in [`owner-rulings-2026-12-10-round-2`](design-ledger.md#owner-rulings-2026-12-10-round-2).
