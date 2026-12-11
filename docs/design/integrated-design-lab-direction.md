# Marlotte — Integrated Design Lab

The owner's corrective direction, handed to engineering on 10 Dec 2026 and kept here word for word. It is approved direction under [authority.md](authority.md). It supersedes the standalone Design Lab window as the design review experience. The window's engineering infrastructure is kept. The text as received stops partway through §10; the rest is added here when it arrives.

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

Simulated scenarios must be clearly identified as simulations.

Use production components and production motion behavior driven by isolated scenario fixtures

*(The text as received ends here.)*
