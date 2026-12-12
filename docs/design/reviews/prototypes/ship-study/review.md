> Imported from `marlotte-ship-study-review/README.md` in the Ship study prototype's independent review archive, kept outside the repository (archive sha256 `89eab48db77fd9ac4a9f55feae12a580c71e2af75010c8ea8e3363d2289ff7f5`).
>
> - Source sha256: `e40eee6d0fdabac184f6bea805dd5554317862ce77415a463a1225a971268d8b`
> - Import: verbatim
> - Removed: nothing
> - Status on import: evidence only: prototype review records, not UX review records and not design authority (see [README.md](../README.md)). Links to renders, screenshots, validation logs and scripts point into the archive and do not resolve here

# Ship Experience Study: evidence

| What | Where |
|---|---|
| The owner's request, restated | [brief.md](brief.md) |
| Contracts summary, limitations and open questions | [SHIP-STUDY.md](SHIP-STUDY.md) |
| Findings and dispositions, all rounds | [rounds/dispositions.md](rounds/dispositions.md) |
| Each review round's brief and report | `rounds/round-N-brief.md`, `rounds/round-N-report.md` (rounds 1 to 6) |
| Current screens: 22 scenario steps × Midnight and Fieldnotes × 1440, 1180 and 1024 | [screens/](screens/), named `{theme}-{width}-{step}.png` |
| Targeted renders | `screens/check-*.png`: mention menu placement, Fieldnotes hover, new page title |
| Earlier rounds' screens | `screens-round-1/` to `screens-round-5/` |
| Capture and check scripts (Playwright, headless Chromium) | [scripts/](scripts/). `capture.js <outdir> <theme> <width>` takes the scenario; `round-N-checks.js` are the checks each round was sent with |

The study itself is `marlotte-ship-study.zip`, a static site. Serve its folder with any static server (for example `python3 -m http.server 8794`) and open `index.html`. It needs no network access.

Scenario steps covered: enter the Ship, open a page, open a file, talk to Navigator, reach an objective, deliberately start a Voyage, switch Voyages, return with context preserved.
