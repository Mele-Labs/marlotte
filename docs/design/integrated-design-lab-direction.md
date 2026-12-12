# Marlotte — Integrated Design Lab

The owner's corrective direction, handed to engineering on 10 Dec 2026 and kept here word for word. It is approved direction under [authority.md](authority.md). It supersedes the standalone Design Lab window as the design review experience. The window's engineering infrastructure is kept. The engineering response is [integrated-design-lab-assessment.md](integrated-design-lab-assessment.md).

---

## Corrective design and engineering handoff

### 1. Current assessment

The current standalone Design Lab interface is not accepted as the intended design review experience.

Although the existing implementation may provide useful engineering infrastructure, its visible experience resembles a component debugging harness rather than a polished design and interaction review environment.

Specific deficiencies observed in the current implementation include:

- Poor information architecture and visual hierarchy.
- Excessive use of equally prominent rectangular controls.
- Component states presented as navigation rather than contextual controls.
- Inefficient use of the available preview canvas.
- Comparisons between non-equivalent reference and native specimens.
- Insufficient component discovery and organization.
- No adequate visible motion review experience.
- Insufficient attention to the visual craftsmanship expected of Marlotte.

Preserve useful underlying infrastructure. This is a correction of the experience, integration and review methodology, not a request to discard functioning engineering work.

### 2. Product intent

The Design Lab is a first-class Marlotte capability for inspecting, comparing, validating and reviewing the actual native application.

Think of it as a combination of:

- A comprehensive component catalogue.
- A native design inspection utility.
- An interactive application experience gallery.
- A motion and interaction playground.
- A visual acceptance and UX review environment.

It must be useful to the product owner, engineering agents and independent UX reviewers.

The Design Lab itself must demonstrate the quality, consistency and craftsmanship of the design system it is intended to validate.

It must not look or behave like a generic internal administration panel.

### 3. Application integration

The Design Lab's permanent home is inside Marlotte, within the Engine Room (Below Deck).

It is not a separate application.

Reuse the main Marlotte application shell, navigation infrastructure, appearance runtime, typography, component registry, asset packs and motion infrastructure.

The Design Lab must instantiate the same production components used by the actual application. Do not create parallel implementations that merely resemble production components.

The existing standalone harness may remain as an optional engineering utility if useful for isolated development or automated testing. It is not the primary Design Lab deliverable.

Do not make integration dependent on completing the entire Engine Room first. Establish the appropriate application route and shared shell integration now, using the existing navigation architecture wherever possible.

The Design Lab should initially be exposed through development and preview capabilities. Its broader production availability can be decided later.

### 4. Navigation architecture — one shared sidebar

Do not introduce nested permanent left rails.

Marlotte should have one shared application sidebar whose content adapts to the current navigation context.

The three relevant contexts are:

**Above Deck**

> Amended by [A-004](../amendments/A-004-ship-terminology.md): Project navigation is Ship navigation.

- Project navigation.
- Voyages.
- Skiffs.
- Resources.
- Crew and collaborative work.

**Engine Room**

- Operational overview.
- Execution sessions.
- Fleet and connectivity.
- Tools and events.
- Plugins.
- System health.
- Build history and diagnostics.
- Design Lab.

**Design Lab**

- Foundations.
- Component catalogue.
- Application experiences.
- Motion Lab.
- Design specifications and reviews.

These contexts occupy the same physical navigation region.

When entering the Design Lab from the Engine Room, replace the sidebar's navigation content with the Design Lab catalogue.

Provide a clear return action to the Engine Room.

Preserve navigation state independently for each context, including selected items, expansion state and scroll position.

Do not reset the user's Above Deck workspace when entering or leaving the Design Lab.

Support collapsible navigation and full canvas review.

The application shell should remain coherent throughout these transitions.

General design principle: navigation depth must not translate into increasing horizontal space consumption.

### 5. Design Lab information architecture

Organize the Design Lab into five primary areas.

#### A. Foundations

Provide inspectable representations of the underlying design system:

- Semantic appearance tokens.
- Surface hierarchy.
- Typography.
- Spacing and sizing.
- Borders and dividers.
- Focus treatments.
- Semantic status colors.
- Motion tokens and easing curves.
- Crew packs.
- Illustration packs.
- Asset resolution and fallback behavior.

Support comparison between approved appearance themes.

Distinguish semantic tokens from resolved values.

Where appropriate, provide contrast measurements and accessibility validation.

#### B. Component catalogue

Provide a searchable, categorized catalogue of actual production components.

Representative categories include:

- Controls and inputs.
- Navigation.
- Typography and content.
- Collections and resource presentations.
- Workspace blocks.
- Drag and resize interactions.
- Crew identity and portraits.
- Living conversations.
- Agent activity.
- Action and decision cards.
- Artifact presentations.
- Source references.
- Feedback and shared states.
- Application updates.

Use the existing component registry and design authority index as the basis for the catalogue.

Do not invent a parallel component taxonomy if an appropriate canonical one already exists.

Each component should have a dedicated specimen review surface.

#### C. Application experiences

Provide complete compositions and representative workflows, rather than only isolated components.

Examples include:

- Voyage workspace.
- Skiff and conversation experiences.
- Resource collections.
- Workspace arrangement and editing.
- Crew coordination.
- Application update experience.
- Above Deck and Below Deck navigation.
- Contextual execution inspection.
- Engine Room experiences as they become available.

These experiences should use production components with representative fixtures.

Clearly distinguish implemented experiences, partial implementations and future design references.

Do not imply that an experience is implemented merely because an accepted reference exists.

#### D. Motion Lab

Provide a dedicated environment for reviewing animation, responsiveness, transitions and event-driven interaction.

Motion Lab is an integrated area of the Design Lab, not another standalone application.

It must support deterministic scenario playback using the actual native presentation and motion infrastructure.

Detailed motion requirements are defined below.

#### E. Specifications and reviews

Provide convenient access to:

- Canonical design authority.
- Accepted component specimens.
- Approved amendments.
- Component specifications.
- Implementation status.
- Known discrepancies.
- Independent UX review findings.
- Acceptance criteria.
- Relevant build and revision information.

Reuse existing repository-owned design documentation and review infrastructure.

Do not create a second competing source of design authority.

### 6. Component review experience

Selecting a component should open a focused review surface containing:

- Component name.
- Purpose and description.
- Canonical reference.
- Production implementation identity.
- Relevant review controls.
- Native preview.
- Reference comparison where available.
- Supported states and variants.
- Relevant token and specification information.
- Known discrepancies and review status.

Use contextual review modes such as:

- Preview.
- Compare.
- States.
- Specification.

These are proposed organizational modes, not a requirement to introduce unnecessary tabs for every component.

Controls should be relevant to the selected specimen.

For example, a compact collection row does not need the same controls as a full Voyage composition or a motion scenario.

Avoid presenting every global setting, state and variant as an equally prominent button.

Use established native controls, compact menus, segmented controls, contextual toolbars and progressive disclosure where appropriate.

### 7. Reference-to-native comparison

Reference comparison is a core Design Lab capability.

Comparisons must be meaningful.

The accepted reference and native implementation must use equivalent:

- Component identity.
- Content and fixture data.
- Appearance theme.
- Component state.
- Variant.
- Logical dimensions.
- Relevant asset configuration.

Do not compare unrelated components simply because they share a general visual category.

For example, a compact document collection row must not be presented as the reference for a structurally different Voyage row.

Support stacked and side-by-side comparison where appropriate.

Provide synchronized comparison controls for dimensions, theme and relevant states.

Where an exact equivalent reference is unavailable, identify the limitation explicitly.

Do not substitute a loosely related reference and present it as a valid fidelity comparison.

Reference assets must remain traceable to the accepted design authority and approved amendments.

Do not modify frozen accepted reference artifacts to make them match the current implementation.

### 8. Preview canvas and space utilization

The review canvas should be the dominant area of the Design Lab.

Small components should receive appropriately sized, fit-to-content preview surfaces.

Do not place a single compact row inside a largely empty full-composition-sized canvas unless the review explicitly requires that context.

Full application compositions should support:

- Fit to window.
- Actual logical dimensions.
- Explicit viewport presets.
- Zoom where appropriate.
- Full canvas review.

Support the established 1440×900 logical composition size and other relevant responsive widths.

Make it possible to temporarily hide the navigation sidebar and nonessential review controls.

Optional inspectors should appear only when requested or relevant.

Do not permanently reserve multiple columns for information that is rarely needed.

Clearly communicate the difference between the specimen's logical dimensions and the scaled preview shown to the reviewer.

Do not silently alter a component's geometry to make a comparison fit.

### 9. Appearance and asset controls

The Design Lab must support the actual Marlotte appearance and asset architecture.

Include appropriate controls for:

- Midnight.
- Fieldnotes.
- Supported future appearance themes.
- Crew pack selection.
- Character art enablement.
- Illustration pack selection.
- Illustration behavior that follows appearance.
- Reduce Motion.

Organize these controls according to their purpose and relevance.

Do not expose every setting as a permanent top-level button.

Appearance, crew and illustration packs remain independent concerns.

Theme switching must preserve specimen state, fixture data and review context.

Specimen-level appearance overrides should not unexpectedly change the user's actual workspace appearance.

Clearly distinguish local review overrides from application-wide settings.

Respect the approved asset resolution and fallback contracts.

### 10. Motion Lab requirements

The Motion Lab must allow reviewers to evaluate actual native interaction behavior over time.

A collection of static state buttons is not sufficient.

Provide:

- Scenario selection.
- Play and pause.
- Replay and reset.
- Timeline scrubbing.
- Playback speed controls.
- Current elapsed time.
- Scenario duration.
- Relevant event markers.
- Reduce Motion validation.
- Appearance theme switching.
- Interactive scenarios requiring user input.
- Deterministic reset behavior.

Where useful, expose:

- Motion token identity.
- Duration.
- Easing curve.
- Event sequence.
- Before and after states.
- Transition interruption behavior.
- Relevant component and execution identities.

Distinguish motion duration from the simulated duration of a Fleet operation.

Changing playback speed or scrubbing the timeline must not initiate real Fleet requests or modify actual project data.

> Amended by [A-004](../amendments/A-004-ship-terminology.md): actual project data is actual Ship data.

Simulated scenarios must be clearly identified as simulations.

Use production components and production motion behavior driven by isolated scenario fixtures.

Do not build an unrelated animation implementation solely for the Design Lab.

### 11. Motion scenario catalogue

The Motion Lab should accommodate the approved Marlotte motion families.

#### Interaction feedback

- Hover and press.
- Selection.
- Focus.
- Immediate local acknowledgment.
- Menu and popover transitions.
- Action confirmation.

#### Spatial interactions

- Block drag and drop.
- Flat lift drag previews.
- Move and copy semantics.
- Insertion targets.
- Source placeholders.
- Continuous resizing.
- Invalid drop feedback.
- Keyboard alternatives.
- Undo and recovery.

#### Navigation

- Waterline transition.
- Above Deck and Below Deck navigation.
- Contextual execution inspection.
- Returning to the previous workspace context.

#### Agent activity

- Local submission acknowledgment.
- Waiting for Fleet.
- Delayed acknowledgment.
- Confirmed execution.
- Thinking and reasoning activity where supported.
- Tool activity.
- Response and content arrival.

#### Fleet tool presentations

- Discovery.
- Planning.
- Delegation.
- Execution.
- Verification.
- Artifact creation.
- Other reusable presentation families.

#### Living artifacts

- Image arrival.
- Progressive document construction.
- Diagram and visualization construction.
- Interactive prototype initialization.
- Custom presentation lifecycle.
- Durable artifact resolution.

#### Parallel crew activity

- Grouped delegation.
- Independently updating crew activity.
- Intermediate results.
- Independent delivery.
- Consolidated findings.
- Quiet, Balanced and Detailed visibility.

Balanced is the approved default.

#### Interruptions and recovery

- Delayed Fleet acknowledgment.
- Human input requests.
- Tool failure.
- Retry.
- Scoped cancellation.
- Agent redirection.
- Connectivity interruption.
- Reconnection.
- State reconciliation.

A consolidated motion specification and Motion Lab reference package will follow separately.

Do not invent missing motion specifications or treat illustrative prototype artwork as canonical component designs.

Establish the review infrastructure now and populate it incrementally as approved motion specifications become available.

### 12. Agent presentation extensibility

The Design Lab and Motion Lab must accommodate Marlotte's approved presentation philosophy.

Native presentations are preferred defaults, not limits on agent expression.

The presentation architecture should accommodate:

1. Native presentations.
2. Composable presentations.
3. Custom visual and interactive artifacts.

Agents must not be restricted to a fixed collection of simplistic output widgets.

The Design Lab should eventually allow review of custom presentations within their actual host containers, including relevant lifecycle, resizing, theme context, accessibility, isolation and failure behavior.

Do not interpret the initial catalogue of artifact types as an exhaustive list of permitted agent outputs.

Marlotte owns the host integration and operational boundaries. Agents retain meaningful freedom over their content and visual expression.

### 13. Fixture and runtime isolation

Design Lab review must not accidentally affect real work.

Provide isolated fixtures and deterministic event sources for specimen review.

Ensure that:

- Preview interactions do not execute real commands unless explicitly operating in an authorized live inspection mode.
- Simulated agent activity does not create real Jobs.
- Motion playback does not submit Fleet requests.
- Theme and state testing does not mutate unrelated workspace data.
- Resetting a specimen restores its fixture state.
- Multiple reviewers can reproduce the same scenario.
- Real runtime inspection is clearly distinguishable from simulated review.

Use shared production presentation models and components wherever possible.

Isolation must occur at the appropriate data and execution boundaries, not by duplicating the UI implementation.

### 14. Future contextual component inspection

Support a future developer-mode capability to inspect actual application components directly from their production context.

For example, a developer-mode context menu may expose an Inspect in Design Lab action.

This should navigate to the corresponding component specimen and relevant information, including:

- Component identity.
- Current appearance.
- Resolved semantic tokens.
- Supported states.
- Canonical reference.
- Known implementation discrepancies.
- Relevant asset configuration.

Preserve the user's original workspace context and provide a clear return path.

This should follow the same contextual inspection philosophy established for execution inspection.

Do not clutter ordinary user-facing context menus with developer-only controls.

This capability is not required for the initial Design Lab correction, but the architecture should not prevent it.

### 15. Visual craftsmanship

The Design Lab must follow Marlotte's approved design language.

Pay particular attention to:

- Native macOS typography and control behavior.
- Clear information hierarchy.
- Intentional spacing.
- Compact, legible controls.
- Appropriate information density.
- Semantic use of color.
- Restrained borders.
- Consistent focus treatments.
- Thoughtful empty states.
- Keyboard accessibility.
- Appropriate responsive behavior.
- Efficient use of the available canvas.

Preserve R03 and approved amendments.

Do not introduce unrelated visual effects, generic dashboard styling or new design tokens merely to decorate the Design Lab.

Avoid:

- Walls of equally prominent buttons.
- Excessive pills and badges.
- Unnecessary permanent navigation columns.
- Oversized empty preview containers.
- Debug labels presented as primary user-facing content.
- Inconsistent component styling.
- Misleading reference comparisons.
- Decorative nautical or machinery imagery.

The Design Lab should feel like a carefully designed technical capability within Marlotte, not a separate utility assembled from generic controls.

### 16. Design authority

Preserve the established design authority hierarchy.

R03 and explicitly approved design amendments remain canonical.

Accepted tier-2 component specimens govern component appearance, geometry and interaction states.

Theme and pack specifications govern their assigned semantic responsibilities, including token resolution, asset resolution and permitted theme-specific variation.

Do not silently change precedence or reinterpret previously accepted designs.

Where a genuine conflict exists, document it and follow the established resolution process.

This handoff establishes new approved direction for Design Lab integration, navigation and review workflows. It does not authorize unrelated redesigns.

### 17. Independent UX review

Apply the established autonomous UX review workflow.

This correction is substantial work and requires independent review at two stages:

**Stage 1 — Design proposal review**

Before substantial implementation, provide a coherent visual proposal covering:

- Integration into the Marlotte application shell.
- Single-sidebar contextual navigation.
- Component catalogue.
- Component review experience.
- Reference comparison.
- Full canvas review.
- Motion Lab.
- Appearance and specimen controls.

The independent reviewer should assess the actual visual proposal, not merely its written description.

**Stage 2 — Native implementation review**

After implementation, review the actual rendered native experience.

Provide screenshots and interaction evidence from the running Marlotte application.

The reviewer must assess:

- Visual hierarchy.
- Component fidelity.
- Information architecture.
- Space utilization.
- Interaction quality.
- Navigation coherence.
- Accessibility.
- Theme consistency.
- Motion behavior.
- Review workflow effectiveness.

Do not substitute code inspection for visual validation.

Engineering agents should independently resolve routine design decisions using the established authority and review process.

Do not escalate ordinary spacing, control selection, component reuse or implementation details to the product owner unless a genuine material design decision is required.

### 18. Acceptance criteria

The corrected Design Lab is acceptable when the following can be demonstrated in the running native application:

1. The Design Lab is accessible within Marlotte through the appropriate application navigation context.
2. Entering the Design Lab does not introduce a second permanent left rail.
3. Returning to the Engine Room or Above Deck preserves the relevant navigation and workspace context.
4. Components can be discovered through an organized, searchable catalogue.
5. Selecting a component opens a focused and appropriately sized review surface.
6. Reference comparisons use equivalent component fixtures, themes, states and dimensions.
7. Native previews instantiate actual production components.
8. Small components do not waste the available canvas.
9. Full compositions can be reviewed at meaningful viewport sizes and in full canvas mode.
10. Appearance and asset controls are organized and preserve review state.
11. Motion scenarios support deterministic playback and meaningful interaction review.
12. Simulated scenarios cannot accidentally execute real work.
13. Both Midnight and Fieldnotes demonstrate appropriate visual consistency.
14. Keyboard navigation and Reduce Motion behavior are validated.
15. Known limitations and discrepancies are communicated explicitly.
16. Independent UX review evaluates actual rendered implementation evidence.
17. The Design Lab itself demonstrates Marlotte's expected level of native visual craftsmanship.

Compilation, working controls, automated tests and exposed component states are necessary engineering evidence, but they are not sufficient evidence of design acceptance.

### 19. Implementation approach

Coordinate this correction with the existing Marlotte implementation owners.

Do not discard useful infrastructure or interrupt unrelated vertical-slice work without coordination.

Recommended sequence:

1. Assess the existing Design Lab infrastructure and identify reusable production component fixtures.
2. Reconcile the integrated navigation architecture with the main Marlotte application shell.
3. Prepare the corrected visual proposal.
4. Dispatch independent UX proposal review.
5. Implement the integrated shell and single-sidebar navigation.
6. Establish the searchable catalogue and focused specimen review surfaces.
7. Correct reference-to-native comparison methodology.
8. Implement viewport and full canvas review capabilities.
9. Establish Motion Lab playback infrastructure.
10. Populate approved component and motion scenarios incrementally.
11. Conduct native visual and interaction validation.
12. Dispatch independent implementation UX review.
13. Resolve findings and provide acceptance evidence.

Use existing infrastructure and shared components wherever possible.

Do not expand this correction into a complete implementation of the Engine Room, a new Fleet service or an unrelated redesign of Marlotte.

### 20. Requested engineering response

Provide an initial assessment covering:

- What existing Design Lab infrastructure can be retained.
- How the Design Lab will integrate into the main application.
- How contextual single-sidebar navigation will be implemented.
- How production components will be instantiated in isolated fixtures.
- How reference equivalence will be established.
- How motion scenarios will use the production presentation infrastructure.
- Dependencies on the Engine Room and existing application architecture.
- Implementation sequence and ownership.
- Known limitations.
- Material unresolved decisions requiring product-owner input.

Then proceed with the visual proposal and independent UX review.

Do not request approval for routine decisions already covered by the design authority.

## Final principle

The Design Lab exists to make Marlotte's actual design quality observable, testable and reviewable.

It must be part of Marlotte, use Marlotte's real components and demonstrate Marlotte's visual craftsmanship.

It is not another application to maintain, not a collection of debugging controls and not a substitute for reviewing the actual native product.

The objective is a trustworthy design acceptance environment that enables engineering agents to independently deliver high-quality UX without requiring the product owner to supervise every implementation detail.
