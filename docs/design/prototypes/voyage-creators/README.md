# Voyage artwork creators

Status: the reference for the app's scenery. The app's own copy of all three worlds is in `workspace/design/scenery/`. The creator screens, and choosing a world, are still a proposal: a Voyage in the app is Nautical until the Engine can keep the choice.

Open [index.html](index.html) in a browser. It runs from the file system and makes no network requests.

![A working Voyage with its illustration, ship and crew](captures/voyage-working-midnight-1440.png)

| View | What it does |
|---|---|
| Create | Edit, reroll or lock the illustration, the ship artwork, four crew portraits and the look they share |
| In a Voyage | Shows the set in working, no plan, at risk, on hold and done examples, at desktop, 390 and 360 widths |
| Gallery | Ten example sets. Open one to edit it |

A set belongs to one of three worlds: Nautical, Space or Forest. World is part of the config. Midnight and Fieldnotes are the interface's appearance, and changing one never changes the other.

The Voyages, people and steps shown are fixtures. Three small pictures are kept in [captures](captures). `tools/capture.cjs` makes the full set and a short walkthrough.

"Finish a step" belongs to the prototype's toolbar. It marks the next step done so the ship's movement can be seen. It is not a proposed product control.

The working example has a question waiting. Recording an answer changes only this page. ⌘⇧D moves to the question, ⌘↵ records the answer, ⌘Z and ⇧⌘Z undo and redo, and Escape closes an open trait.

## Config, version 1

```json
{
  "format": "marlotte.voyage-art",
  "version": 1,
  "seed": "kestrel",
  "rolls": { "scene": 1, "crew.3.species": 1 },
  "set": { "ship.hull": "outrigger", "crew.1.headwear": "straw" },
  "lock": ["ship.hull"]
}
```

| Field | Meaning |
|---|---|
| `world` | `space` or `forest`. Left out for Nautical, so configs saved before worlds existed read and write unchanged |
| `seed` | 1 to 48 characters. The same config always gives the same artwork |
| `rolls` | How many times a part (`scene`) or a trait (`crew.3.species`) has been rerolled |
| `set` | Traits with a chosen value |
| `lock` | Traits that rerolls leave alone. Every locked trait also has its value in `set` |

A trait's value comes from `set` when it is there. Otherwise it is drawn from a hash of the seed, the trait's name, its part's roll count and its own roll count. No trait's draw depends on another's, which is why one reroll cannot disturb the rest.

A new set may start with a few entries in `rolls`. They keep two crew members from sharing an animal or a clothing colour.

| Action | Changes | Keeps |
|---|---|---|
| Reroll a trait | That trait | Everything else |
| Reroll a part | Its unlocked traits, including edited ones | Other parts, locks |
| Reroll set | The seed and every unlocked trait | Locks |
| Edit a trait | That trait | Everything else |
| Change world | Every trait in the world tables below, to its counterpart | The seed, locks, animals, coats, faces, eyewear and clothing colours |

Import rejects unknown fields, worlds, traits, values and versions, and a value that belongs to another world. It leaves the current set in place.

Version 1 is frozen: its options and weights are held by [test/golden.v1.json](test/golden.v1.json). Adding an option would shift existing draws, so it needs a version 2 table beside the first.

The same file holds a hash of each drawing. The painted crew of decision 733 changed those hashes and no traits. After a deliberate redraw, write the file again and check that only hashes changed:

```bash
node tools/golden.cjs > test/golden.v1.json
```

### Traits

| Part | Trait | Values |
|---|---|---|
| `look` | `palette` | seaglass, lantern, heather, ember, frost, saltmarsh |
| | `emblem` | star, crescent, wave, fern, gull, sun, key |
| `scene` | `place` | headland, fjord, islands, marsh, ice, harbour, arches |
| | `landmark` | lighthouse, windmill, beacon, cabin, stones, pine, none |
| | `sky` | clear, banks, streaks, rays, flock, rain |
| | `light` | low, high, half, veiled |
| | `foreground` | rocks, grass, pines, reeds, open |
| | `side` | right, left |
| | `arrangement` | 1 to 999 |
| `ship` | `hull` | cutter, longship, junk, tug, barge, outrigger |
| | `rig` | sloop, ketch, battened, lateen, square, crabclaw, steam |
| | `house` | none, cabin, wheelhouse, glasshouse, canopy |
| | `cargo` | none, crates, tree, spyglass, lantern, barrels |
| | `paint` | ink, oxblood, pine, timber, chalk, plum, ochre |
| | `canvas` | cream, rust, ochre, sage, slate, rose |
| | `pattern` | plain, stripes, band, emblem, patched |
| `crew.1` to `crew.4` | `species` | cat, redpanda, deer, hedgehog, frog, walrus, puffin, mouse, ram |
| | `coat` | pale, warm, deep, cool |
| | `marking` | plain, blaze, freckles, patch |
| | `expression` | calm, bright, wry, focused |
| | `headwear` | none, peaked, watchcap, souwester, goggles, headscarf, straw |
| | `eyewear` | none, round, square |
| | `neckwear` | scarf, rollneck, oilskin, cape, kerchief |
| | `colour` | blue, violet, mint, amber, coral, sand, teal, berry |
| | `facing` | right, left |

### Worlds

Space and Forest replace the values below. Traits not listed keep the values above. Each value's counterpart sits at the same position in every world, with the same weight, so changing world and back returns the same set.

| Trait | Space | Forest |
|---|---|---|
| `look.palette` | nebula, reddust, starlight, eclipse, icemoon, aurora | moss, maple, bluebell, birchbark, snowpine, firefly |
| `look.emblem` | northstar, eclipsed, comet, orbit, rocket, ringed, spiral | acorn, toadstool, quill, oakleaf, paw, berries, spruce |
| `scene.place` | crater, spires, asteroids, dunes, shards, dock, giant | woodridge, falls, birches, glade, snowwood, treetown, oldgiants |
| `scene.landmark` | observatory, dish, navbeacon, lander, crystals, gardendome, none | firetower, watermill, campfire, cottage, cairn, oldoak, none |
| `scene.sky` | stars, nebula, starriver, aurora, meteors, worlds | open, clouds, mist, sunbeams, swallows, drizzle |
| `scene.foreground` | boulders, prisms, truss, starreeds, void | mossrocks, ferns, trunks, toadstools, clearing |
| `ship.hull` | courier, whale, hauler, pod, saucer, twinhull | caravan, logcart, stump, gourd, handcart, sledge |
| `ship.rig` | solarkite, wings, fan, reflector, balloon, tailfin, ringdrive | bowtop, tents, leafsail, mushroomtop, banners, paperlantern, stovepipe |
| `ship.house` | none, bubble, bridge, plantdome, lookout | none, hut, treehouse, fernhouse, porch |
| `ship.cargo` | none, canisters, sprout, telescope, signal, probe | none, baskets, sapling, beehive, lamppost, firewood |
| `crew.N.headwear` | none, missioncap, commscap, helmet, starvisor, headset, ringhat | none, rangerhat, acorncap, mushroomcap, headlamp, leafcrown, feathercap |
| `crew.N.neckwear` | flightsuit, pressuresuit, stationjacket, starmantle, harness | shawl, cableknit, fieldvest, leafcape, satchel |

The value names are held by [test/art.test.cjs](test/art.test.cjs). Space and Forest drawings have no golden hashes yet. Add them once the artwork is accepted.

## Motion

| Part | When it moves |
|---|---|
| Water, star dust or mist; points of light; working portraits | While a crew member is working |
| Ship, spacecraft or wagon | Once, when a plan step becomes Done. A wagon's wheels turn for that distance |
| Everything else | Never |

On a Voyage with a plan, the ship's place along the open water is the share of steps that are Done. "Reported done" does not count. Without a plan, the ship keeps the place the arrangement drew.

With motion reduced, nothing moves and a finished step shows the ship in its new place. Reduce motion has System, On and Off, and System follows the Mac. It covers all three views.

## Open-ended Voyages

A Voyage with no plan shows its Mission and its health where the others show progress. Health is a word, a shape and a reason. "Healthy" and "At risk" are proposed words, because the product documents do not define any for a Voyage.

## Files

| File | Contents |
|---|---|
| [core.js](core.js) | Config, traits, rerolls, locks, import and export |
| [art-crew.js](art-crew.js), [art-scene.js](art-scene.js) | The drawn parts, as SVG |
| [world-space.js](world-space.js), [world-forest.js](world-forest.js) | What Space and Forest replace: clothing, emblems, palettes, vehicles and places |
| [app.js](app.js), [app.css](app.css), [fixtures.js](fixtures.js) | The prototype's interface and its example Voyages |

All artwork is drawn in this folder except the First mate portrait, which the page reads from `workspace/design/art/`.

## Checks

Needs Node. The browser tests and captures also need an existing Playwright and headless Chromium. Nothing is installed.

```bash
node --test test/art.test.cjs
```

```bash
PW_MODULE=/path/to/playwright PW_CHROME=/path/to/chrome-headless-shell node --test test/app.browser.cjs
```

```bash
PW_MODULE=/path/to/playwright PW_CHROME=/path/to/chrome-headless-shell node tools/capture.cjs
```

## Differences from accepted direction

- The `voyage-illustrations` ledger entry keeps Voyage artwork static. The owner has since allowed moving water during active work, and ship movement only on plan progress (decision 732). The ledger is not updated here.
- The generated crew follow the softly painted Expedition crew (decision 733). They are drawn as SVG, so their paint is an approximation of the Expedition portraits.
- "Ship" is also a product concept. The interface says "Ship artwork", "Spacecraft artwork" or "Wagon artwork", and the config never creates or names an Engine record.
- The ledger's open questions about generating crew and Voyage art stay open.
