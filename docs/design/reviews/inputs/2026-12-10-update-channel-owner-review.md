# Update channel and Job preview: owner design review, 2026-12-10

The owner's design review of the update channel and Job preview proposal, as he sent it to the Update Delivery Job (b800fea2) on 2026-12-10, kept word for word. It is owner direction for this feature and an input to its UX reviews.

---

## Marlotte — Update Channel Design Review

The update channel and Job preview design direction is approved. The bottom-of-sidebar build strip is the right placement, and contextual feedback tied to an exact build is particularly valuable.

Please continue implementation with the following design refinements.

## 1. Build strip

Retain the compact build strip at the bottom of the sidebar, above crew presence.

Distinguish the three primary states through both iconography and semantic color, not color alone:

- **Up to date:** Quiet, neutral presentation with an appropriate status icon.
- **Update available:** Sea-glass accent and a clear update indicator.
- **Running Job preview:** Amber accent and a distinct preview indicator.

Keep the strip compact and consistent with the existing sidebar components. Avoid unnecessary badges, persistent animation or additional visual noise.

Clicking the build identity should open an update popover rather than immediately triggering an update.

## 2. Update popover

The popover should provide:

- Current installed build.
- Available newer build.
- Release notes or a concise change summary.
- Download, install and restart actions as appropriate.
- Release channel selection.
- Access to build history.
- Relevant recovery actions when an update fails.

Use progressive disclosure. Everyday users should see the information needed to make a decision without being overwhelmed by technical build metadata.

## 3. Shared Marlotte dropdown and controls

The updater must consume the shared Marlotte design system components rather than introduce its own visual language.

Use the shared dropdown/select and menu components for update channel selection.

Do not introduce a generic full-width pill-shaped dropdown or a bespoke updater-specific selector.

The intended dropdown treatment is:

- Compact, approximately 32pt control height.
- Restrained rectangular geometry.
- 6pt corner radius in Midnight, with theme-specific radius bindings where appropriate.
- Content-appropriate width rather than filling all available space.
- Single-line label and value where space permits.
- Clear chevron affordance.
- Selected option indicated by a checkmark.
- Semantic surface, hover, pressed and selection tokens.
- Canonical 2pt focus ring with 2pt offset.
- Keyboard navigation, typeahead, Escape dismissal and focus restoration.
- Theme-aware menu surfaces and accessible contrast.

Reconcile these proposed dimensions against the canonical component specifications.

If the native dropdown/select component has not been implemented yet, coordinate with the Design Lab Job to establish it as a reusable design system primitive. Do not create a competing implementation.

Register its relevant states in Design Lab, including rest, hover, pressed, focused, expanded, selected, disabled and unavailable.

The same shared-component requirement applies to buttons, popovers, text areas, checkboxes, status chips, progress indicators and feedback receipts.

## 4. Release channels versus Job previews

Treat release channels and Job previews as separate concepts.

A release channel represents the user's ongoing update preference, such as Stable or Nightly.

A Job preview represents a temporary build being evaluated for a specific Job.

When running a Job preview:

- Clearly communicate that the user is running a preview.
- Identify the owning Job and the purpose of the preview.
- Preserve the user's selected release channel.
- Provide an obvious action to return to the regular installed build.
- Do not silently replace an actively evaluated preview with a newly available Nightly.
- Preserve relevant workspace state when entering or leaving a preview.
- Expose detailed branch, commit and build identity through progressive disclosure.

Users should never feel trapped inside an experimental build.

## 5. Feedback experience

The proposed contextual feedback workflow is approved.

Keep the feedback panel focused on the user's observation rather than technical metadata.

The primary presentation should contain:

- A clear indication of the build or Job receiving feedback.
- A comfortable multiline feedback composer.
- Optional screenshot attachment with an actual image preview.
- A concise summary of the current workspace context.
- Cancel and Send feedback actions.
- Clear submission and delivery feedback.

Automatically associate the relevant technical metadata:

- Build identity and channel.
- Owning Job, where applicable.
- Branch and commit.
- Build artifact digest.
- Current workspace and screen.
- Window dimensions.
- Active appearance theme.
- Other relevant environment details.

Technical metadata should be expandable rather than dominating the initial presentation.

Capture the workspace screenshot before opening the feedback panel so the feedback UI itself is not included in the capture.

Show the actual captured image and allow the user to inspect or remove it before submission. Make it clear what information will be sent.

Preserve the feedback draft if submission fails or connectivity is interrupted.

For Job previews, route feedback to the owning Job. For regular builds, make the intended feedback destination clear.

## 6. Update lifecycle and motion

Use the shared Marlotte action-feedback and operation-receipt patterns.

Support meaningful states for:

- Checking for updates.
- Update available.
- Downloading.
- Verifying.
- Ready to install.
- Installing.
- Restart required.
- Installation complete.
- Failure.
- Recovery or rollback.

Acknowledge user actions immediately, even when the underlying operation is delayed.

Do not imply that an operation has been accepted, completed or verified until the underlying system confirms it.

Use determinate progress only when actual progress is available. Otherwise, use a restrained indeterminate activity indicator with meaningful status text.

Prevent accidental duplicate submissions.

Motion should be subtle, interruptible and consistent with the shared motion system. Respect Reduce Motion and avoid blocking unrelated workspace interaction.

Preserve drafts and workspace state across updates and restarts wherever possible.

## 7. Above Deck and Below Deck

The updater should align with our emerging Above Deck / Below Deck presentation architecture.

Above Deck presents the human-facing experience:

- Current build.
- Available updates.
- Release notes.
- Preview identity.
- Download and installation status.
- Restart and recovery actions.
- Feedback submission.

Below Deck, in the future Engine Room, exposes the underlying machinery:

- Channel manifests.
- Complete build identity.
- Artifact digests and verification results.
- Download and installation transactions.
- Update logs.
- Preview activation and restoration.
- Feedback receipts and delivery diagnostics.
- Failure and recovery information.

These are two presentations of the same underlying operations, not separate update systems.

Do not build a separate Engine Room implementation as part of this Job. Preserve the relevant structured information so it can be presented there later.

## 8. Engineering safety and reliability

The visual approval does not constitute approval of the updater's underlying security or installation architecture.

Engineering should independently validate:

- Build authenticity and integrity verification.
- Safe installation and replacement.
- Compatibility with existing application data.
- Recovery from interrupted installations.
- Preview isolation where necessary.
- Reliable rollback or restoration.
- Preservation of user preferences and workspace data.

Please document any limitations or unresolved architectural decisions.

## 9. Design system integration and validation

Coordinate with the existing Design Lab Job.

Use canonical semantic tokens, shared components and the approved design precedence rules. Do not introduce a separate updater-specific theme, component library or interaction language.

Validate the update experience in both Midnight and Fieldnotes.

Add reusable specimens for:

- Build strip states.
- Update popover.
- Release channel dropdown.
- Job preview presentation.
- Feedback composer.
- Download and installation progress.
- Failure and recovery.
- Feedback submission receipts.

Include keyboard interaction, focus restoration, accessible contrast, narrow sidebar widths and Reduce Motion in the validation.

## 10. Scope

The overall design direction is approved. Continue the current update channel implementation.

These refinements should improve the existing proposal without unnecessarily expanding its scope or interrupting the main Design Lab implementation.

Where shared components are missing, coordinate ownership and implementation rather than duplicating them.

At the next design checkpoint, provide native screenshots or a runnable preview showing the build strip, update popover, channel selector, Job preview and feedback workflow in both themes.

Identify any provisional design decisions, missing shared components and implementation limitations that require further review.
