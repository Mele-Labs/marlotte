# Marlotte art direction and visual coherence

**Owner-approved direction · 14 December 2026**

AD01–AD08 accompany the Design Craftsmanship Addendum DC01–DC09. UX maintains this guidance. See the [craftsmanship addendum](../craftsmanship-addendum.md) and [design ledger](../design-ledger.md#visual-direction-version-22). The decision preserves W1 scope and grants no implementation or publication authority.

## Decision

Review significant artwork in the composition where people encounter it. In README 0.11, a photographic coastline and illustrated crew suggested different worlds. Keeping the portraits fixed and illustrating the coast in 0.12 brought them together. The comparison establishes the art direction. It does not approve generated brand lettering as master artwork.

## Shared requirements

| ID | Requirement | What a reviewer should check |
|---|---|---|
| AD01 | Illustration language | Identify the collection’s reference artwork. Compare shape, texture, edges, shading and realism at intended display size. |
| AD02 | Environmental artwork | When a scene and crew belong to one collection, the characters should look at home in that setting. Compare them in reading order, even if they appear in separate sections. |
| AD03 | Lighting and color | Check that adjacent art shares a compatible treatment of light and color. Preserve readable text and meaningful state contrast in each supported appearance. |
| AD04 | Character consistency | Preserve identity, proportions and personality across expressions and poses within a collection. Verify silhouettes at compact sizes and retain DC04 framing. |
| AD05 | Brand composition | Check the mark and lettering against approved originals. Keep clear space around them and inspect the most visually complex area behind the text. |
| AD06 | Visual hierarchy | The primary message or task should be easy to find. Art must leave controls, focus indicators and evidence legible. |
| AD07 | Collection coherence | Review the assembled surface alongside its neighboring artwork and working UI. Apply DC09 to real renders in both appearances and at narrow widths. Record drift against a named reference. |
| AD08 | Customization independence | Allow distinct styles and deliberate mixing of appearance, crew and illustration packs. Preserve accessible role names, activity meaning and interaction behavior across combinations. |

Marlotte is responsible for stylistic coherence in the combinations it curates. People may deliberately combine contrasting styles. Aesthetic differences alone do not justify blocking a personal combination. Accessibility and accurate representation of work still apply.

## Expedition · Flagship reference collection

**Illustrated realism.** Use simplified shapes with enough depth to make a scene feel inhabited. Soft shading and selective texture carry the forms. Warm light picks out faces and edges against quieter surroundings. Expressions convey personality while leaving the work in focus.

The coast illustrates this treatment. Future scenes need no lighthouse, sunset or nautical setting. Other collections can establish their own visual language.

### Historical comparison

README 0.11 used fine photographic textures in the water, stone and clouds. Compare the level of detail with the portraits below.

![Historical lighthouse composition](references/hero-0.11.png)

![Expedition crew in Midnight](references/crew-midnight.png)

### Preferred direction

README 0.12 uses broader planes in the rocks, softer cloud edges and warm painted highlights. Compare it with the same crew.

![Illustrated lighthouse composition](references/hero-0.12.png)

![The same Expedition crew in Midnight](references/crew-midnight.png)

### In the workspace

Check how the characters read at working size. The environment should support the crew without competing with the composer. The README scene is documentation artwork and does not prescribe a workspace background.

![Midnight Ship Home](references/midnight-1180-home.png)

![Expedition crew in Fieldnotes](references/crew-fieldnotes.png)

![Fieldnotes Ship Home](references/fieldnotes-1180-home.png)

## Review and adoption

Use the existing DC09 review. For a significant new asset, include the reference, actual placement and relevant layout variants. Record the affected AD requirement and the visible consequence of any mismatch. Repeat the comparison after correction. Routine fixes stay with UX. Escalate changes to the identity of a collection or the scope of customization.

Both README compositions are decision evidence only. This decision grants no banner publication approval. Check the generated mark and type against approved brand sources before releasing the banner.

## Provenance

- Owner decision in the Marlotte UX Principal conversation following the README 0.12 comparison and the AD01–AD08 proposal on 14 December 2026.
- Existing guidance from marlotte-craftsmanship-review/standard/ADDENDUM.md and the independent visual packs direction in docs/contracts/runtime-themes.md.
- The historical banner is the original README 0.11 hero. The illustrated banner is the generated 0.12 adaptation. The unmodified Expedition strips come from the README 0.12 candidate.
- The Ship Home captures come from w11-review/after at 1180 pixels wide. They show the offline W1.1 host with synthetic data. They provide visual context only.
- Check the six original images against the [source manifest](SHA256SUMS) with `shasum -a 256 -c SHA256SUMS` from this directory.
