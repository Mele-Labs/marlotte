# Marlotte app

A Ship holds shared resources and can contain several Voyages. Each Voyage is an objective or ongoing body of work. The app presents Engine operations and events. Replacing the UI must preserve durable work. Design for an active crew, a person organizing work and someone returning after a quiet week. Marlotte’s redesign is the representative Voyage. [Product plan](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md)

This contract sets requirements. The [current shell](../development.md#the-app) is a build window. D-01 is unresolved.

## Workspace

A Workspace arranges resources and interactions without owning their storage. People can work directly in a Ship, with no Voyage or conversation. Bind zero or more working roots independently, including directories, files and other resources. Association grants no authority. A selected directory implies no access to parents, siblings, Git metadata, history or execution. From first launch, offer to add an existing repository, clone one or create one. Edit folder scope after adding it. Identify what each setup gap blocks. Missing test credentials need not prevent coding. Confirm idle repository removal and offer Undo. For a repository in use, offer to stop the linked work before removal. Home offers starting work or exploring. Navigate to a Voyage or Sitting and traverse history with Command-[ and Command-]. [Working model](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/WORKING-MODEL.md)

Keep one document identity across pages and Voyages. Create pages and other artifacts at Ship level. When created in a Voyage, file them there by association and allow moving them. Share by reference and retain shared resources when the Voyage is archived. Preserve paragraph links across moves and renames, show each file’s changelog, and open receipts at the reviewed revision with a link to current. A conflicting paragraph save preserves the first save and returns both texts. Render live results, inline images, durable resource links and saved evidence in threads. Search returns permitted documents with matching passages and their source Voyage when applicable. [Document journey](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PRODUCT-PLAN.md#find-the-work-after-the-voyage-ends)

## Components and extensions

Reuse registered components across pages. Resolve words through language files, appearance through semantic tokens and artwork through semantic slots. Share accessible names, keyboard operations and focus behavior across renderers. Use the existing [interchange](component-interchange.md) and [runtime themes](runtime-themes.md). Midnight supplies the flagship built-in appearance.

Give blocks reserved handles, continuous resize feedback within legal bounds, and identical keyboard and pointer placement destinations. Commit one undo entry per drag and none on cancellation. Preserve reading order at narrow widths. Return focus to the originating control when an inspector closes. [Design reply](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/design/engineering-handoff-v3/design-reply-2026-12-09.md)

Enable plugins per Ship and let the person place contributed destinations. Support movable live blocks, cards and links. Plugin-created pages live beside personal Voyage pages. Surface import in the command palette and Voyage Add menu. Group incoming revisions in one Inbox item and offer a reply in the Voyage. Preserve historical evidence when a plugin disappears. [Engineering handoff](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/design/engineering-handoff-v3/START-HERE.md)

**Acceptance.** Exercise the same redesign Voyage in all three workspace situations. Verify pointer and keyboard behavior, focus, accessible names, reduced motion, layout persistence and screenshot fidelity against a pinned design. Stage tested builds for an explicit Update with Revert. [Foundations](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/FOUNDATIONS.md) · [Updates](https://github.com/Mele-Labs/armada/blob/f3766b3acc/crates/armada-mac/PREVIEW-UPDATES.md)

Decision history · [A-003](../amendments/A-003-working-environment.md) · [A-004](../amendments/A-004-engine-terminology.md) · [A-007](../amendments/A-007-documentation-governance.md)
