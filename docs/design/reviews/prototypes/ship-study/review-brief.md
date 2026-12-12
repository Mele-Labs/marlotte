> Imported from `marlotte-ship-study-review/brief.md` in the Ship study prototype's independent review archive, kept outside the repository (archive sha256 `89eab48db77fd9ac4a9f55feae12a580c71e2af75010c8ea8e3363d2289ff7f5`).
>
> - Source sha256: `d50f4b747fc06031e98a1c8a43f1ac25f504674ec3713a0412b667b880a2b9ce`
> - Import: curated: named lines redacted
> - Removed: local paths on line 3, 7, 49: the home folder written as `~/`, and the reviewer's scratch folder as `<reviewer scratch>/`
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Ship Experience Study refinement: the brief

This is the owner's request, restated from the pasted brief. The study it asks for is at `~/Development/marlotte-ship-study/`.

## Framing

Use the existing Ship study as the functional starting point. Use the corrected, independently reviewed Voyage prototype (`~/Development/marlotte-prototype/`, frozen) as the visual quality benchmark. Keep the original Voyage prototype intact as a regression reference.

## Owner feedback on the earlier Ship study

- Ship-first is right.
- It is unclear where the user is in the Ship and Voyage hierarchy.
- Starting a conversation feels unnatural.
- Choosing a crew member needs to be more intuitive.
- Ship-level compositions are less refined than the Voyage prototype.
- Address these holistically, not with isolated cosmetic fixes.

## SHX-01: Ship landing

A persistent place, not merely a dashboard or a directory of Voyages. Show an established Ship and a Ship with no Voyages. Consider restoring the previous context.

## SHX-02: Collaboration

The user can type immediately. Evaluate:

- First mate as the default recipient
- starting from a crew portrait
- a compact portrait recipient selector
- bringing crew into an existing discussion
- starting from a file, page or artifact
- discovering and resuming conversations

Reuse the established living-thread and composer design contracts. Do not introduce a separate, reduced Ship-level chat. Distinguish addressing a recipient, mentioning a crew member and adding a participant. A conversation must not automatically create a Voyage.

## SHX-03: Voyages

Prominent but not dominant. Show discovering and resuming, starting a new Voyage directly, and deliberately creating one from a conversation. Carry context forward without duplication. No mandatory multi-step creation wizard.

## SHX-04: Context and navigation

Persistent Ship identity and one contextual rail. The user should know which Ship they are in, the scope, the active Voyage, how to return to Ship work and how to switch. Avoid multiple permanent sidebars, redundant breadcrumbs and excessive navigation controls. Preserve drafts, selections, open resources and arrangements. The navigation composition remains a proposal.

## SHX-05: Shared material

Show opening a source file directly, pages and notes, artifacts, a simulated human terminal, a Ship Workspace, referencing Ship material from a Voyage, and quick-open across material. Multiple independently scoped working roots: the Ship is not one repository. No real filesystem, terminal or collaborative editing.

## Visual quality

Apply the craftsmanship contracts DC01–DC09 (`~/Development/marlotte-craftsmanship-review/standard/`). Reuse the Expedition crew portraits, tokens, branding, typography and components. Avoid decorative uppercase and monospace, card-heavy or dashboard compositions, cropped portraits, misaligned metadata, truncated task-critical content, irrelevant permanent controls, and redundant headings, labels and copy. The Ship must feel like part of the same premium application.

## Scenario

Marlotte is the Ship. Its Voyages are Engine architecture, Design system and Desktop shell.

1. Enter the Ship.
2. Resume or create a page.
3. Open a source file without entering a Voyage.
4. Start an informal conversation with Navigator.
5. Develop it into an objective.
6. Deliberately create a Voyage with context.
7. Switch to an existing Voyage.
8. Return to Ship work with context preserved.

Free exploration must also work.

## Validation

An independent UX reviewer inspects the rendered flows. The key test: orientation and starting a conversation are intuitive without instructions. Captures in Midnight and Fieldnotes at 1440, 1180 and 1024.

## Boundaries

This is the final focused Ship study before the design documentation closeout. No production code, no real provider integrations, no roadmap expansion, no reopening settled design decisions. Exploratory navigation, recipient selection and layout decisions are not canonical until reviewed.
