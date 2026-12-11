# Marlotte — Editorial Restraint, Product Terminology & Interface Composition

The owner's permanent design system amendment, handed to engineering on 10 Dec 2026 and kept here word for word. It is approved direction under [authority.md](authority.md). It does not reorder the agreed Design Lab-first sequence. The product glossary it asks for is [product-terminology.md](product-terminology.md).

---

## Permanent design system amendment

### 1. Purpose

Establish a permanent standard for Marlotte's product language, interface copy, information architecture and visual composition.

Recent implementations have demonstrated excessive explanatory copy, redundant information, unnecessary visual elements and leakage of Armada Classic terminology into Marlotte.

These are design defects, not merely stylistic preferences.

This amendment applies to all engineering agents, design agents and independent UX reviewers, regardless of the underlying model.

Integrate this guidance into the existing repository-owned design authority and agent instructions. Do not treat it as a one-time correction to the application update experience.

### 2. Core design philosophy

Marlotte should feel designed, not narrated.

The interface should demonstrate the editorial restraint, precision and craftsmanship of a thoughtfully designed native macOS application while retaining the expressive capabilities of an advanced AI collaboration workspace.

Do not confuse completeness with quality.

Do not confuse additional explanation with improved usability.

Do not confuse additional visual elements with improved design.

Every visible element must earn its place through meaningful information, interaction or necessary context.

The preferred solution is often to remove something rather than introduce another component to explain or organize it.

### 3. Independent product identity

Marlotte is its own product.

It is not a reskinned Armada Classic interface.

Marlotte has its own:

- Product concepts.
- Domain model.
- Interaction philosophy.
- Visual language.
- Navigation architecture.
- Terminology.
- Presentation architecture.

Underlying services, compatibility layers, internal engineering orchestration and historical implementation terminology must not dictate Marlotte's user-facing product model.

The presentation boundary is responsible for translating underlying technical concepts into appropriate Marlotte concepts.

Do not expose an internal entity merely because it exists in the underlying system.

### 4. Canonical product terminology

Establish and maintain a canonical Marlotte product glossary within the existing design authority.

Use an existing terminology document if available. Otherwise, establish an appropriate document such as PRODUCT_TERMINOLOGY.md.

The following product vocabulary is established:

| Term | Meaning |
|---|---|
| Marlotte | The application and collaborative workspace |
| Crew | The agents collaborating with the user |
| Crew member | An individual agent |
| Voyage | A coordinated work initiative |
| Skiff | A focused work or collaboration space |
| Engine | The underlying agent communication, coordination and execution infrastructure |
| Above Deck | The primary human-centered collaborative experience |
| Below Deck | The technical perspective of the application |
| Engine Room | The dedicated technical inspection and management experience |
| Waterline | The transition between Above Deck and Below Deck |
| Design Lab | The integrated design inspection and review environment |
| Motion Lab | The motion and interaction review area within Design Lab |
| Artifact | A durable output produced or collected during work |
| Resource | Material available for use within a workspace |
| Reference | A link to supporting material, an artifact or evidence |
| Block | A spatial presentation unit within a workspace |
| Preview build | A temporary application build available for evaluation |

Use the following operational vocabulary according to its actual meaning:

- Assignment: work delegated to a crew member.
- Task: an actionable unit of work.
- Operation: a specific action being performed.
- Session: an execution or conversation session, qualified where necessary.

Reconcile these operational definitions with the existing Marlotte domain model and accepted specifications.

Do not introduce new domain entities merely to satisfy a terminology preference.

Where existing canonical definitions are more precise, preserve them.

### 5. Engine terminology

Engine is the canonical name for Marlotte's underlying agent communication, coordination and execution infrastructure.

Use **Engine**, not Fleet, Relay, Marlotte Engine or another alternate service name.

The Engine and Engine Room are distinct concepts.

The Engine provides the underlying capabilities.

The Engine Room provides the technical interface for inspecting and managing those capabilities, alongside other application-level diagnostics and technical utilities.

Appropriate technical terminology includes:

- Engine connection.
- Engine protocol.
- Engine events.
- Engine diagnostics.
- Engine health.
- Engine acknowledgment.
- Engine runtime.

Do not unnecessarily repeat Engine in ordinary operational copy.

For example:

| Avoid | Prefer |
|---|---|
| Waiting for the Engine to acknowledge your request | Awaiting acknowledgment |
| The Engine is currently disconnected | Connection lost |
| The Engine is attempting to reconnect | Reconnecting |
| The Engine has successfully accepted your request | Request accepted |
| The Engine is currently synchronizing your workspace | Synchronizing |

Mention the Engine explicitly when identifying the affected service is meaningful.

Do not hide important distinctions between Engine connectivity, local application state and other external services.

### 6. Armada Classic terminology boundary

**Job and Fleet are Armada Classic concepts. They are not Marlotte product concepts.**

Do not expose Job or Fleet as Marlotte user-facing entities, navigation destinations, status categories or organizing principles.

Examples of terminology corrections:

| Armada Classic terminology | Appropriate Marlotte terminology |
|---|---|
| Fleet | Engine |
| Fleet diagnostics | Engine diagnostics |
| Fleet connection | Engine connection |
| Fleet tool activity | Tool activity |
| Job preview | Preview build |
| Job feedback | Preview feedback |
| Job history | Build history, execution history or another appropriate concept |
| Job completed | Assignment completed, where applicable |
| Job failed | The specific operation or task that failed |
| Dispatch Job | Assign work, where applicable |
| Spawn agent | Assign work or start a session |
| Worker | Crew member, when referring to an agent |

Do not mechanically replace every occurrence of Job with Assignment.

An Armada Classic Job may correspond to different Marlotte concepts depending on its purpose.

Do not introduce a Marlotte Job entity under another name merely to preserve the Armada Classic domain model.

### 7. Technical compatibility exceptions

Existing Armada Classic compatibility contracts, backend types, protocol identifiers, historical records and raw diagnostics may retain their original terminology where required for technical accuracy.

Internal engineering orchestration may continue using Armada Classic terminology when referring to actual Armada Classic capabilities.

For example, dispatching an independent engineering review through Armada Classic may technically involve creating a Job. That does not make Job a Marlotte product concept.

Do not rewrite historical records or misrepresent raw diagnostic information.

Do not initiate a broad backend renaming exercise, service migration or protocol rewrite as part of this amendment.

Maintain an explicit distinction between:

- Marlotte product terminology.
- Underlying technical terminology.
- Armada Classic compatibility terminology.
- Internal engineering workflow terminology.

The user-facing presentation must follow Marlotte's product vocabulary.

### 8. Restraint in the maritime metaphor

Marlotte's maritime identity provides a meaningful product vocabulary and atmosphere.

It is not a requirement to invent maritime names for every application capability.

Use ordinary, familiar terminology for ordinary application concepts.

Prefer:

- Settings.
- Search.
- Documents.
- Feedback.
- Build history.
- Connection.
- Terminal.
- Retry.
- Save.
- Copy.
- Inspect.
- Download update.

Do not invent nautical synonyms merely for thematic consistency.

Do not introduce unnecessary metaphors into errors, confirmation dialogs, operational statuses or technical explanations.

Voyages, Skiffs, Crew, Above Deck, Below Deck and the Engine Room already establish a distinctive product identity.

The metaphor should make the product more understandable, not require users to learn an invented language.

### 9. System voice

Marlotte's system interface uses a precise, calm and economical voice.

System copy should be:

- Direct.
- Specific.
- Natural.
- Easily scanned.
- Appropriate to the user's current task.
- Free of unnecessary conversational framing.

Prefer concise labels and meaningful state descriptions over explanatory sentences when the meaning remains clear.

Avoid:

- Generic AI-generated language.
- Excessive reassurance.
- Redundant explanations.
- Unnecessary qualifiers.
- Conversational filler.
- Celebratory language for routine actions.
- Instructions that merely describe visible controls.
- Repeated onboarding explanations.
- Implementation rationale presented as interface copy.

Examples:

| Avoid | Prefer |
|---|---|
| You're currently running a preview | Preview build |
| Your document has been successfully saved | Saved |
| A newer Nightly build is now available for you to install | Nightly 62 available |
| Click here to view the execution details | Inspect execution |
| Would you like to try again? | Retry |
| Something went wrong while attempting to establish a connection | Connection lost |
| The crew is currently working on your request | 3 crew working |
| There are no resources available at this time | No resources |
| Your changes have been successfully applied | Changes applied |

These examples establish an editorial voice, not mandatory wording for every situation.

Use language that accurately reflects the actual state.

### 10. System voice and agent voice are distinct

Do not apply system-copy restrictions indiscriminately to agent-authored content.

Agents may:

- Communicate conversationally.
- Provide detailed explanations.
- Explain technical tradeoffs.
- Compose rich documents.
- Create visual explanations.
- Produce custom interactive artifacts.
- Express uncertainty and reasoning appropriately.

The application shell, system controls, status indicators and operational feedback remain concise.

Agent-authored content should respect Marlotte terminology when referring to Marlotte product concepts.

Agents remain free to discuss external systems, underlying technical concepts and historical implementation details accurately.

Marlotte provides the structure. Agents provide the conversation.

Editorial restraint must not become a restriction on agent expression or the richness of agent-produced artifacts.

### 11. Information before explanation

Prefer presenting information structurally rather than explaining it through prose.

Use appropriate:

- Labels and values.
- Status indicators.
- Metadata.
- Visual relationships.
- Meaningful icons.
- Contextual controls.
- Progressive disclosure.

For example, instead of explaining the current release channel, running preview and return build in a paragraph, present the relevant information directly.

Preview build

Fieldnotes selection improvements

Channel: Nightly

Return to: Nightly 59

Do not repeat the same information in a title, badge, description and action.

Do not explain what an icon, label or control already makes evident.

Do not replace a short, clear sentence with an unnecessarily elaborate collection of cards or metadata fields.

Choose the simplest presentation that communicates the information effectively.

### 12. Default copy budgets

Use the following as editorial targets, not rigid truncation rules.

| Element | Default target |
|---|---|
| Button label | 1–4 words |
| Status label | 1–4 words |
| Section heading | 1–5 words |
| Tooltip | One short sentence |
| Empty state | Short heading and optional supporting sentence |
| Popover | Concise structured information |
| Confirmation dialog | Clear purpose, material consequences and explicit actions |
| Routine success feedback | In-place state change or compact receipt |
| Error feedback | Problem, impact and recovery action |

Avoid subtitles beneath self-explanatory headings.

Avoid introductory sentences that merely restate the purpose of the surface.

Avoid explanatory paragraphs beneath ordinary settings when their labels and values already communicate their purpose.

Longer content is appropriate when necessary for comprehension, accessibility, safety or informed consent.

Do not satisfy a word budget by hiding important consequences or making language ambiguous.

### 13. Progressive disclosure

Show information according to its relevance at the current moment.

Primary surfaces should communicate:

- What this is.
- What is happening.
- What requires attention.
- What the user can do next.

Secondary details should remain accessible through appropriate disclosure, inspection, contextual help or dedicated technical surfaces.

Do not place documentation, implementation rationale or repeated onboarding explanations inside persistent operational UI.

Use the Engine Room for deeper technical information where appropriate.

Do not hide information necessary for informed decisions behind optional disclosure.

Progressive disclosure is not an excuse to make important information difficult to discover.

### 14. Visual restraint and interface composition

Editorial restraint applies to visual composition as much as language.

Avoid:

- Excessive card nesting.
- Repeated headings.
- Unnecessary subtitles.
- Excessive badges and pills.
- Decorative icons without meaning.
- Walls of equally prominent controls.
- Redundant status indicators.
- Generic dashboard compositions.
- Unnecessary containers around simple content.
- Oversized headings for ordinary interface elements.
- Repeated primary actions.
- Excessive dividers.
- Permanent controls for rarely used capabilities.
- Large empty containers without a meaningful purpose.
- Nested permanent navigation rails.

Do not add visual elements merely to make a surface appear more complete.

Use hierarchy, alignment, typography and spacing before introducing additional containers or decorative treatments.

Prefer removing unnecessary elements over introducing new visual treatments to organize them.

A polished interface does not need to announce every section, label every relationship or enclose every piece of information.

### 15. Native application craftsmanship

Marlotte is a native macOS application.

Its system interface should not resemble a generic AI-generated web dashboard.

Prefer established native interaction patterns and approved Marlotte components.

Pay particular attention to:

- Compact, legible controls.
- Appropriate information density.
- Consistent alignment.
- Intentional typography.
- Restrained semantic color.
- Predictable keyboard interaction.
- Clear focus behavior.
- Contextual menus and popovers.
- Appropriate control sizing.
- Efficient use of available space.

Do not introduce a new visual treatment for a problem already solved by an approved shared component.

Do not use visual novelty as a substitute for usability.

Do not interpret native craftsmanship as a requirement to eliminate Marlotte's expressive visual identity.

### 16. Confirmation and risk communication

Conciseness must not come at the expense of informed consent.

Explicitly communicate material consequences involving:

- Data loss.
- Destructive actions.
- External side effects.
- Security and permissions.
- Financial consequences.
- Application restarts.
- Irreversible operations.
- Recovery limitations.

Use clear, specific language.

Do not bury risks in reassuring paragraphs.

Do not make unsupported promises about persistence, recovery or successful execution.

Where consequences can be expressed structurally, prefer structured information with concise risk explanations.

Verify actual implemented behavior before describing it.

A confirmation dialog should answer the user's decision, not explain the entire underlying architecture.

### 17. Operational feedback and receipts

Successful routine actions generally require minimal acknowledgment.

Prefer in-place state changes or compact receipts where appropriate.

Do not generate paragraphs celebrating successful execution.

Do not repeat the same confirmation through a toast, inline message, badge and status indicator.

Errors should identify:

1. The actual problem.
2. Its relevant impact.
3. The available recovery action.

Distinguish operational states truthfully.

For example:

- Pending.
- Awaiting acknowledgment.
- Delayed.
- Running.
- Needs input.
- Completed.
- Failed.
- Stopping.
- Stopped.
- Unknown.

Do not claim confirmed execution merely because a request was submitted.

Do not claim successful cancellation before confirmation.

Do not convert uncertainty into failure because a timer expired.

Do not manufacture progress or activity.

These requirements apply to both Above Deck and Below Deck, with different levels of technical detail appropriate to each experience.

### 18. Display names and technical identities

Distinguish human-facing display names from underlying technical identities.

A long engineering work title, branch name, execution identifier or generated description should not automatically become the primary heading of a compact interface.

Support concise display names where appropriate.

Preserve access to:

- Original titles.
- Canonical identifiers.
- Build provenance.
- Technical references.
- Execution identities.
- Relevant source information.

Do not silently alter canonical identifiers or lose access to the original information.

Do not expose internal orchestration terminology merely because it is available in the underlying data model.

### 19. Application update and preview experience

Apply these principles to the application update and preview experience as the first corrective review.

Use Preview build, not Job preview.

The primary preview surface should communicate:

- Preview identity.
- Relevant release channel.
- Available update information.
- How to return to the previous build.
- How to provide feedback.

Do not repeatedly explain the underlying preview architecture.

Do not repeat the fact that a preview is running when the surface already identifies it as a preview.

Do not repeatedly explain feedback routing.

Do not present a full engineering work description as the primary title of a compact popover.

Keep technical build identifiers, provenance and feedback routing accessible through appropriate details and inspection.

Material restart, persistence and rollback consequences belong in the relevant confirmation flow.

Verify data backup and rollback semantics before finalizing confirmation copy.

Do not imply that all changes made during a preview will survive rollback if restoring a backup can discard them.

Preserve the established distinction between release channels and temporary preview builds.

Do not expose Armada Classic concepts as Marlotte product entities.

### 20. Example — preview confirmation

The following illustrates the intended editorial direction.

It is not a mandatory layout or a substitute for verifying actual behavior.

**Try preview**

Fieldnotes selection improvements

Marlotte will restart and attempt to restore your windows.

Channel: Nightly

Return to: Nightly 59

Data backup: Before restart

Changes made during the preview may be lost if rollback requires restoring the backup.

Cancel / Restart into preview

The important qualities are:

- Clear purpose.
- Concise identity.
- Structured information.
- Explicit material risk.
- Clear actions.
- No repeated architectural explanation.

Engineering must verify the actual restart, backup and rollback behavior before adopting this wording.

### 21. Example — running preview

The persistent preview surface should be similarly restrained.

**Preview build**

Fieldnotes selection improvements

Nightly · Build 184

Nightly 62 available

Build details

Feedback / Back to Nightly 59

This is illustrative content.

Do not add paragraphs explaining each visible label.

Do not treat the example as a requirement to introduce unnecessary cards, icons or metadata rows.

Use the simplest approved component composition that communicates the required information.

### 22. Agent presentation extensibility

These editorial and composition requirements must not impose a ceiling on agent expression.

Native presentations remain preferred defaults, not mandatory output formats.

Marlotte supports the architectural direction of:

1. Native presentations.
2. Composable presentations.
3. Custom visual and interactive artifacts.

Agents must remain free to produce rich, detailed and bespoke content when the user's task warrants it.

A complex architectural explanation, interactive visualization or technical document may legitimately require substantial content.

Do not apply system button, heading or popover copy budgets to those artifacts.

Marlotte owns the host container, lifecycle, interaction boundaries, persistence and permissions.

Agents retain meaningful control over the internal composition and expression of their content.

### 23. Independent UX review requirements

Add editorial restraint, terminology consistency and visual economy to the permanent independent UX review criteria.

Reviewers must evaluate actual rendered interfaces, including visible copy.

Code inspection and verification of design tokens are insufficient.

For each surface, assess the following.

**Product terminology**

- Is the vocabulary consistent with Marlotte's conceptual model?
- Has Armada Classic terminology leaked into the interface?
- Are Engine and Engine Room used correctly?
- Has the nautical metaphor been overextended?
- Are technical identifiers presented at the appropriate depth?

**Editorial quality**

- Is the primary purpose immediately apparent?
- Can the user identify the next meaningful action?
- Is information repeated?
- Are unnecessary explanatory sentences present?
- Is prose compensating for poor information architecture?
- Can a paragraph become simpler structured information?
- Are material consequences communicated clearly?

**Visual composition**

- Are there unnecessary headings, cards, badges or controls?
- Is the hierarchy clear?
- Is the available space used appropriately?
- Does the interface demonstrate native craftsmanship?
- Could elements be removed without losing meaning or functionality?
- Are existing shared components being used appropriately?

**Interaction quality**

- Does the interface respond immediately where appropriate?
- Are operational states truthful?
- Are secondary details accessible?
- Does the interface preserve important context?
- Are keyboard and accessibility requirements respected?

Treat substantial unnecessary verbosity, visual clutter, repeated explanations and incorrect product terminology as actionable design defects.

Reviewers may require corrections without escalating routine wording and composition decisions to the product owner.

### 24. Required editorial pass before review

Every engineering agent implementing a user-facing surface must perform an editorial and compositional pass before requesting independent UX review.

Inspect the actual rendered interface.

For each visible element, ask:

- Does this communicate something necessary?
- Is that information already communicated elsewhere?
- Is this the right place to communicate it?
- Can it be expressed more simply?
- Is the terminology correct?
- Is the control necessary?
- Is the visual treatment proportionate to its importance?

Remove unnecessary content and structure before submitting the implementation for review.

Do not rely on the independent reviewer to perform the initial editorial cleanup.

The objective is to develop engineering agents that exercise design judgment independently.

### 25. Design Lab integration

Include editorial and terminology validation in the integrated Design Lab.

Specimens must use representative production copy rather than relying exclusively on placeholder content.

Validate:

- Realistic display titles.
- Status labels.
- Metadata.
- Action labels.
- Empty states.
- Confirmation dialogs.
- Error states.
- Long-content handling.
- Localization resilience.
- Progressive disclosure.
- Both approved appearance themes.

The Design Lab itself must follow these editorial and compositional standards.

Do not fill the Design Lab with explanatory paragraphs about its own functionality.

Keep deeper specifications available through dedicated review and inspection surfaces.

Where useful, introduce automated checks for explicitly prohibited terminology in system-owned user-facing strings.

Scope those checks appropriately.

Do not indiscriminately apply terminology checks to:

- Agent-authored content.
- Raw diagnostics.
- External source material.
- Compatibility-layer records.
- Historical technical records.
- Internal engineering orchestration.

Automated checks supplement independent visual and editorial review. They do not replace it.

### 26. Design authority and repository integration

Integrate this amendment into the existing repository-owned:

- Design authority.
- Design principles.
- Product terminology glossary.
- Engineering agent instructions.
- Design agent instructions.
- Independent UX review workflow.
- UX review templates and acceptance criteria.
- Design Lab review methodology.

Use existing documents and structures wherever possible.

Do not create a competing design system.

Preserve the established authority hierarchy.

R03 and explicitly approved amendments remain canonical.

Accepted component specimens govern component appearance, geometry and interaction states.

Theme and pack specifications govern their assigned semantic responsibilities.

This amendment establishes approved editorial, terminology and composition requirements. It does not authorize unrelated changes to established visual or interaction specifications.

Where older design documents use Fleet or Job as Marlotte product concepts, reconcile those references with the newly approved terminology.

Preserve historical reference artifacts and document the applicable terminology amendment rather than silently modifying frozen accepted assets.

### 27. Engineering autonomy

Engineering agents are expected to apply these principles independently.

Do not ask the product owner to approve:

- Routine wording changes.
- Ordinary label selection.
- Removal of redundant explanations.
- Use of established terminology.
- Routine shared component selection.
- Removal of unnecessary visual containers.
- Ordinary editorial corrections.
- Appropriate progressive disclosure.

Use the established independent UX review process to resolve routine design questions.

Escalate only genuine material product decisions, unresolved authority conflicts or changes to the product's conceptual model.

The design system should enable good decisions, not create a new approval bottleneck.

### 28. Implementation sequence

Apply this amendment incrementally.

1. Reconcile and establish the canonical product terminology glossary.
2. Integrate editorial and compositional requirements into the existing design authority.
3. Update engineering and design agent instructions.
4. Update independent UX review criteria.
5. Review the application update and preview experience.
6. Correct user-facing Armada Classic terminology.
7. Provide before-and-after rendered evidence.
8. Integrate the requirements into the Design Lab.
9. Apply the standards to new user-facing implementation work.
10. Correct existing surfaces as they undergo normal review.

Coordinate with existing implementation owners.

Do not interrupt the agreed Design Lab-first implementation priority.

Do not perform a broad backend migration or unrelated application redesign.

### 29. Acceptance criteria

This amendment is successfully integrated when:

- Engine is consistently used as Marlotte's infrastructure name.
- Engine and Engine Room remain distinct concepts.
- Job and Fleet are not exposed as Marlotte product concepts.
- A canonical product terminology glossary exists within the design authority.
- Engineering and design agents reference the glossary and editorial requirements.
- Independent UX reviews explicitly evaluate terminology, editorial quality and visual composition.
- The application preview experience demonstrates meaningful reduction in unnecessary copy and structure.
- Material risks and operational behavior remain accurately communicated.
- Design Lab specimens use representative production copy.
- New user-facing work follows these standards without requiring routine product-owner intervention.

Compilation and functional correctness alone are insufficient evidence of acceptance.

Provide actual rendered interface evidence.

### 30. Requested engineering response

Provide a concise assessment covering:

- Existing documentation that will be updated.
- Canonical terminology glossary location.
- Identified user-facing terminology conflicts.
- Editorial and compositional issues in the current preview experience.
- Changes to the independent UX review workflow.
- Design Lab integration.
- Implementation ownership and sequence.
- Any genuine unresolved product decisions.

Proceed autonomously with routine corrections.

Do not return an unnecessarily elaborate proposal or reopen settled terminology decisions.

## Final principles

Marlotte is its own product.

The Crew collaborates with the user.

The Engine powers the experience.

The Engine Room makes the underlying machinery observable.

The Design Lab makes design quality observable.

Use familiar language for familiar actions and distinctive product terminology only where it adds meaning.

Keep system interfaces concise while preserving expressive freedom for agents.

The best interface is not the one that explains the most.

It is the one that makes important things immediately understandable, keeps deeper information accessible and gets out of the user's way.

Marlotte should feel designed, not narrated.
