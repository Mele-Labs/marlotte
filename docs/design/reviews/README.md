# UX review records

One file per review, kept here for good. How reviews run is in [ux-review-workflow.md](../ux-review-workflow.md).

- **Name:** `YYYY-MM-DD-SURFACE-STAGE.md`, where SURFACE is a short lowercase slug (`build-strip`, or a `CATALOGUE` id) and STAGE is `proposal` or `implementation`. A second review of the same surface and stage on one day adds `-2`.
- **Form:** a copy of [ux-review-template.md](../ux-review-template.md), below its line.
- **Findings:** every finding gets a row in [findings.md](findings.md), the index of findings and their status. Its id, `UXR-YYYYMMDD-SURFACE-N`, never changes once written.
- **Edits:** the reviewer writes the record once. Afterwards only the owning Job adds to it, in its Resolution section.

`inputs/` keeps design inputs a review rests on that live nowhere else in the repository, such as an owner's design review sent to a Job, word for word and dated.

`prototypes/` keeps the independent reviews of the throwaway Ship and Voyage browser prototypes, as evidence only ([prototypes/README.md](prototypes/README.md)). Their findings are not in [findings.md](findings.md).
