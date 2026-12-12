# UX review: README presentation, proposal

| | |
|---|---|
| Date | 2026-12-12 |
| Stage | `proposal` |
| Owning Job | The canonical UX integration Job, branch `docs/canonical-ux-integration` |
| Build | `docs/canonical-ux-integration` at 198e365, against `origin/main` 9ba230a |
| Reviewer | `ux-reviewer` subagent of the owning Job |
| Input | The dispatch prompt: diff `git diff origin/main...HEAD -- README.md docs/assets/readme/`, the README kit extracted read-only at `scratchpad/uxi/pkg/readme-kit`, GFM renders in `scratchpad/uxi/shots2` and `scratchpad/uxi/shots3`, and a local preview of the current README |

## Summary

The merge is honest and restrained. The hero and crew strip lead, Status comes before any prototype capture, every capture is labelled as a simulated prototype in the image chrome and in its caption, and the verified sections are untouched. The open points are small ones about the wording: one repeated explanation, two loose terms, a caption that repeats its own capture, a hero alt that leaves out a visible line, and the tagline, which still needs the owner's confirmation as public copy.

## Verdict

Approved with nonblocking refinements

## Findings

No Blocking or Major findings.

### UXR-20261212-readme-1: Hero alt text omits a visible line

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | README hero, `docs/assets/readme/readme-hero.png` |
| Issue | The hero is an image of text with three lines: "Marlotte", "A crew for the work that continues." and "Collaborate. Leave. Return with clarity." The alt is "Marlotte: a crew for the work that continues", so it drops the third line. A reader who can't see the image gets less than one who can. |
| Evidence | `README.md` line 3; `docs/assets/readme/readme-hero.png` at full size; render `scratchpad/uxi/rev/r-dark-0.png` and `r-light-0.png` |
| Authority | principles.md, Accessibility ("part of design quality, not a final optional pass"); the kit's own direction asks for "meaningful alt text" (PRESENTATION_DIRECTION.md, Export conventions). Level 1 principle |
| User impact | People using a screen reader miss part of the hero's text, which is the first thing on the page |
| Correction | Make the alt match the image text: `alt="Marlotte. A crew for the work that continues. Collaborate. Leave. Return with clarity."` If UXR-20261212-readme-5 changes the raster, the alt follows the new image |
| Acceptance criteria | Every line of text in the hero raster is in its alt, in order, with no dash |
| Design system gap | No |

### UXR-20261212-readme-2: The introduction repeats the Prototypes lead and names the images a third way

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | README introduction, second paragraph |
| Issue | The introduction now ends "and the prototype pictures are throwaway browser studies, not the app." The Prototypes section opens by saying the same thing: "captures of two throwaway browser prototypes … None of it is built." Between them, the same images are called pictures, studies, captures and prototypes. Nothing above the Prototypes section could be mistaken for the app. The hero is plainly a documentation image, the crew strip shows portraits, and since the editorial move, Status comes before any capture. So the introduction's clause has nothing left to guard against. |
| Evidence | `README.md` line 7 and line 43; renders `scratchpad/uxi/rev/r-dark-0.png`, `r-dark-1500.png` and the light pair |
| Authority | Editorial restraint amendment §11 ("Do not repeat the same information"), §23 ("Is information repeated?"). Level 1 |
| User impact | The reader is told twice, in two vocabularies, that the pictures aren't the app. That's mild noise at the top of the page, and the shifting words make it seem as if there are two sets of images |
| Correction | Restore the introduction's last sentence to `The [status table](#status) shows which parts exist today.` The Prototypes lead stays the one place that says the captures aren't built. Call them captures wherever the README text refers to them as a set |
| Acceptance criteria | The README says the captures are not the app once, in the Prototypes lead. The words "pictures" and "studies" no longer name the set (the caption's proper name "Ship study" is fine) |
| Design system gap | No |

### UXR-20261212-readme-3: Prototypes lead: "None of it" and "crew targeting"

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | README, Prototypes section, first paragraph |
| Issue | "None of it is built" has no singular antecedent; it comes straight after "captures of two … prototypes". "Crew targeting" is the kit's shorthand. It isn't a word in product-terminology.md, and the accepted requirement calls this addressing (SHX-02, "Explicit addressing, mentions, participation and delegation") and recipient selection (SHX-D02) |
| Evidence | `README.md` line 43; render `scratchpad/uxi/rev/r-dark-1500.png` |
| Authority | product-terminology.md and ship-experience.md SHX-02, SHX-D02. Levels 1 and 4 |
| User impact | A newcomer can't tell what "crew targeting" refers to, so the sentence's warning about what's superseded loses its point |
| Correction | In README source: `These are captures of two throwaway browser prototypes with simulated activity. Nothing in them is built, and later decisions on navigation, how you address the crew and the Engine Room supersede some of what they show ([ship-experience.md](docs/design/ship-experience.md)). Their reviews are in [docs/design/reviews/prototypes/](docs/design/reviews/prototypes/README.md).` |
| Acceptance criteria | The lead uses no term outside product-terminology.md or plain English, and every pronoun has a clear antecedent |
| Design system gap | No |

### UXR-20261212-readme-4: The consultation caption repeats its capture

| | |
|---|---|
| Kind | Quality |
| Severity | Minor |
| Surface | README, Prototypes, consultation capture caption |
| Issue | The caption reads "A consultation with simulated questions. Nothing is sent until you submit." The capture itself shows "Nothing is sent until you submit." under "Review your answers", and the alt says "reviewed before anything is submitted". That's the same point three times. Caption text addressed to "you" in the present tense also reads like a guarantee of the product, when it describes a prototype |
| Evidence | `README.md` lines 61 to 63; `docs/assets/readme/voyage-midnight-consult-summary.png`; render `scratchpad/uxi/rev/r-dark-4500.png` |
| Authority | Editorial restraint amendment §11, §23. Level 1 |
| User impact | Repetition, plus a small risk of being read as a claim about built behaviour |
| Correction | Caption: "*A consultation with simulated questions.*" Keep the alt as it is |
| Acceptance criteria | The caption states only what the capture is and that it is simulated |
| Design system gap | No |

### UXR-20261212-readme-5: The tagline's publication as public copy is not recorded as approved

| | |
|---|---|
| Kind | Evidence |
| Severity | Minor |
| Surface | README hero tagline: "A crew for the work that continues." and "Collaborate. Leave. Return with clarity." |
| Issue | The kit (PRESENTATION_DIRECTION.md) and `docs/assets/readme/MANIFEST.md` both call the tagline proposed copy. Ledger version 22 accepts supersession.md, which says the v0.2 hero supersedes v0.1 "for documentation only". That accepts the image, but nothing records the owner accepting its words as the project's public line. The README is the public front page, so this would publish product positioning. Asked whether the tagline needs an on-page qualifier: no. It's a promise, not a capability claim; the next paragraph already says what's built; a "proposed" label on a hero would be clutter, and the kit keeps body copy in Markdown. What it needs is a recorded yes. The second line's "Leave." also reads abruptly as a standalone imperative, which is worth the owner's eye while he decides |
| Evidence | `docs/assets/readme/MANIFEST.md` hero row; kit PRESENTATION_DIRECTION.md, Editorial hierarchy; `docs/design/supersession.md` last paragraph; `docs/design/design-ledger.md`, Owner rulings (version 22) |
| Authority | Amendment §27: product positioning is the owner's decision, not routine wording. Level 1 |
| User impact | If the owner hasn't chosen these words, the first thing every visitor reads isn't his |
| Correction | Put the tagline to the owner at the joint Architecture and UX review, where the input says publication is already headed. If he declines it, publish without the hero until a raster with approved copy exists. The H1 carries the name |
| Acceptance criteria | The Resolution section of this record cites the owner's ruling on the tagline |
| Design system gap | No |

### UXR-20261212-readme-6: The workspace pair's caption names a detail too small to see

| | |
|---|---|
| Kind | Quality |
| Severity | Suggestion |
| Surface | README, Prototypes, Midnight and Fieldnotes workspace pair |
| Issue | At 49% each, the pair draws at about 480 px wide at a 1100 px page width, and about 150 px at 400 px. The theme contrast reads; nothing inside the captures does. The caption's second sentence, "Two independent views of one artifact sit side by side.", points at a detail the reader can't make out without opening the image |
| Evidence | Renders `scratchpad/uxi/rev/r-dark-3000.png`, `r-light-3000.png`, `narrow-dark-4500.png` |
| Authority | Kit PRESENTATION_DIRECTION.md, Export conventions ("inspect legibility at GitHub width"). Level 6, as a documentation derivative |
| User impact | The caption promises something the picture doesn't show at reading size |
| Correction | Either trim the caption to "*The workspace in Midnight and Fieldnotes.*" (the alt already carries the two views), or keep the sentence and accept that it describes the full-size image |
| Acceptance criteria | The caption describes only what is legible at README width, or the owning Job records why it keeps it |
| Design system gap | No |

## Craftsmanship checks

The README is GitHub-rendered Markdown, not a native Marlotte surface. The captures are frozen browser-prototype evidence, already reviewed in `docs/design/reviews/prototypes/`, and browser evidence is never native acceptance. So the DC checks don't bear on it; the one I could partly observe is noted.

| ID | Result | Screenshot | Viewport | Theme | Component | Finding | Correction |
|---|---|---|---|---|---|---|---|
| DC-A01 | not tested | — | — | — | — | No native surface. README copy itself has no decorative uppercase or monospace outside code | — |
| DC-A02 | not tested | — | — | — | — | No navigation in a README | — |
| DC-A03 | not tested | `rev/r-dark-0.png`, `rev/r-light-0.png` | 1100 | Both | Crew strip | Crop clause only, observed: the strip shows whole silhouettes at contain fit (Lookout's ears match `lookout.neutral.png`). No status slots exist here | — |
| DC-A04 | not tested | — | — | — | — | Needs the target application | — |
| DC-A05 | not tested | — | — | — | — | No native panes | — |
| DC-A06 | not tested | — | — | — | — | Captures are prototype evidence, not under review here | — |
| DC-A07 | not tested | — | — | — | — | As above | — |
| DC-A08 | not tested | — | — | — | — | As above | — |
| DC-A09 | not tested | — | — | — | — | As above | — |
| DC-A10 | not tested | — | — | — | — | No theme switch, keyboard or motion in a README | — |
| DC-A11 | not tested | — | — | — | — | Needs the target application | — |
| SHX-A01 to SHX-A08 | not tested | — | — | — | — | The README describes; it implements nothing. Its captions were checked against SHX-D01, D02 and D06 for superseded behaviour presented as built: none found | — |

## Shared component assessment

- Reused: none; no app component is involved. The crew strip uses the approved Expedition Crew v1 portraits unchanged.
- Missing shared components: none.
- Bespoke where a shared one exists: none.

## Words and composition

- Product terminology: Ship, Voyage, First mate, crew, Engine Room, Midnight and Fieldnotes are all used correctly. No Job, Fleet or other Armada Classic word in the added copy (`MARLOTTE_FLEET_HOME` and `fleet status` in the untouched Quick start are technical identifiers). The A-004 line is accurate: product-terminology.md now has a Ship row, and A-004 is accepted. "Crew targeting" is the one loose term (UXR-20261212-readme-3).
- Editorial quality: the captions are short, one line each, and each says "prototype" or "simulated". The kit requires that, and it isn't repetition: each image can be met on its own. The introduction's added clause is repetition (UXR-20261212-readme-2), and so is the consultation caption's second sentence (UXR-20261212-readme-4). "None of it" needs a referent (UXR-20261212-readme-3).
- Visual composition: the order works. Hero, a two-paragraph introduction, vocabulary, the crew strip without a heading of its own, Status, then Prototypes. Dropping the kit's "Meet your crew", "A place to work" and similar headings was right. The Prototypes section is the longest on the page (about 3,200 px at 1100 wide, five captures), but each capture shows a distinct concept named in the vocabulary table, and it sits after Status, so I judge it proportionate. On a light page, four of the five captures are dark slabs. The kit asks for both themes rather than auto-switching, and the paired workspace meets that. The H1 "Marlotte" sits right above the hero's wordmark; keep the H1 for document structure. The Ship home capture shows a Ship named "Marlotte" and comes from a different fixture than the Tidewater Voyage captures; the lead's "two … prototypes" covers that. At 400 px the hero's second line is a few pixels tall and unreadable, which is an inherent cost of text in a raster.
- Interaction quality: links only. The anchors `#status` and `#prototypes` resolve, and each added link's target exists in the worktree. No simulated or superseded behaviour is presented as built. The Ship caption disclaims final navigation, the lead names navigation, addressing and the Engine Room as partly superseded, the Engine Room caption ("opened from the Voyage") agrees with SHX-D06's scoped Engine Room, and Status still says Ships, Crew and Voyages are not built.
- Editorial pass: per the input, it rewrote the hero alt without a dash, cut the captions to one line, added the introduction's pointer to the prototypes, rewrote the terminology line for A-004, and moved Prototypes below Status. The renders it supplied in `shots2` predate the move (Prototypes sits under the crew strip there), so I re-rendered the current commit.

## Design decisions

- Existing approved requirements applied: product-terminology.md and A-004; SHX-D01, SHX-D02 and SHX-D06 (ship-experience.md) for what the captions must not present as built; supersession.md's acceptance of the v0.2 hero for documentation; DC04 and `crew-portrait-contain` for the crew strip; the kit's labelling rules (no video, no badges or claims, `<picture>` crew strips with a Fieldnotes fallback, both themes shown) as the documentation derivative.
- Proposed refinements (not approved until the owner says so): none beyond the findings, all routine and the owning Job's to make.
- New decisions needing the owner's approval: the hero tagline as the project's public copy (UXR-20261212-readme-5).

## Validation coverage

| Area | Checked | How | Not checked, and why |
|---|---|---|---|
| Themes | Yes | Headless Chromium with `preferredColorScheme` 0 and 1 against the local preview: `scratchpad/uxi/rev/r-{dark,light}-{0,1500,3000,4500,6000}.png`. The crew `<picture>` switches; the captures don't | github.com itself |
| Widths | Partly | 1100 and 400 px (`rev/narrow-*`) | The preview is GitHub's API HTML with approximate local CSS, not github.com's stylesheet. GitHub mobile and the GitHub app weren't rendered |
| Interaction states | No | — | Link hover and focus are GitHub's, not this change's |
| Assembled composition and long content | Yes | Full page, both themes, both widths | — |
| Visible copy | Yes | Every added string in README.md, every alt, and the text inside each image at full size | — |
| Contrast | No | — | Body text and captions are GitHub's colours. The images are rasters, and text inside the captures was reviewed with the prototypes |
| Keyboard and focus | No | — | GitHub's page; nothing in the change affects it |
| Names and roles | Yes | Alt text read in source against each image at full size. All accurate except the hero's (UXR-20261212-readme-1) | — |
| Screen reader | No | — | Unverified unless the owner checked it with VoiceOver |
| Text scaling | No | — | Unavailable: not honoured yet. Browser zoom wasn't checked either |
| Reduce Motion | N/A | No motion, video or GIF in the change | — |

Also checked: the sha256 of all nine images matches `MANIFEST.md` and the kit's `ASSET_MANIFEST.csv` (`shasum -a 256`); the diff leaves Status, Quick start, Platforms, Architecture, Documentation, Contributing, Security and Licence unchanged.

## Engineering handoff

1. Revert the introduction's added clause (UXR-20261212-readme-2).
2. Reword the Prototypes lead (UXR-20261212-readme-3) and the consultation caption (UXR-20261212-readme-4).
3. Make the hero alt carry all three lines (UXR-20261212-readme-1).
4. Decide on UXR-20261212-readme-6 and record the choice.
5. Put the tagline to the owner at the joint review, and record his ruling here (UXR-20261212-readme-5).
6. Re-render both themes after the edits. None of these needs a re-review.

## Independence

Subagent (`ux-review-workflow.md`, Dispatch): a separate context given only the review input, which read the diff, the kit, the authority docs and the images itself and made its own renders. It didn't see the implementer's reasoning beyond the input's summary. Same Job and model family, so independence is partial.

## Resolution

| Finding | Status | How |
|---|---|---|
| UXR-20261212-readme-1 | resolved | The hero alt now carries all three lines of the image, as the correction gives |
| UXR-20261212-readme-2 | resolved | The introduction's last sentence is restored to main's wording; the Prototypes lead calls the set captures |
| UXR-20261212-readme-3 | resolved | "Nothing in them is built", and "how you address the crew" in place of "crew targeting" |
| UXR-20261212-readme-4 | resolved | Caption trimmed to "A consultation with simulated questions." |
| UXR-20261212-readme-5 | awaiting decision | Put to the owner with the joint review |
| UXR-20261212-readme-6 | resolved | Caption trimmed to "The workspace in Midnight and Fieldnotes." |

All in the commit after 198e365 on `docs/canonical-ux-integration`.
