// What a Voyage's artwork is made of, drawn from its identity. Ported from
// docs/design/prototypes/voyage-creators/core.js, config version 1. Every trait is its own
// draw from hash(seed, trait), so no trait depends on another. The tables are frozen: changing their
// order, weight or members changes the artwork every Voyage already has, so it needs a new version.
import { hash, type Traits } from './paint'

// An option drawn twice as often is followed by its weight.
type Table = Record<string, string>
const LOOK: Table = { palette: 'seaglass lantern heather ember frost saltmarsh', emblem: 'star crescent wave fern gull sun key' }
const SCENE: Table = {
  place: 'headland fjord islands marsh ice harbour arches', landmark: 'lighthouse:2 windmill:2 beacon:2 cabin:2 stones:2 pine:2 none',
  sky: 'clear banks streaks rays flock rain', light: 'low high half veiled', foreground: 'rocks grass pines reeds open', side: 'right left',
}
const SHIP: Table = {
  hull: 'cutter longship junk tug barge outrigger', rig: 'sloop ketch battened lateen square crabclaw steam',
  house: 'none cabin:2 wheelhouse:2 glasshouse:2 canopy:2', cargo: 'none crates tree spyglass lantern barrels',
  paint: 'ink oxblood pine timber chalk plum ochre', canvas: 'cream:2 rust ochre sage slate rose', pattern: 'plain stripes band emblem:2 patched',
}
const CREW: Table = {
  species: 'cat redpanda deer hedgehog frog walrus puffin mouse ram', coat: 'pale warm deep cool', marking: 'plain blaze freckles patch',
  expression: 'calm bright wry focused', headwear: 'none:2 peaked:2 watchcap:2 souwester:2 goggles:2 headscarf:2 straw:2',
  eyewear: 'none:5 round:2 square', neckwear: 'scarf rollneck oilskin cape kerchief', colour: 'blue violet mint amber coral sand teal berry', facing: 'right left',
}

/** Space and Forest replace some tables, option for option: the same number, in the same order, with the
 * same weights. So a Voyage has the same animals in every world, and going back returns the same set. */
export type World = 'nautical' | 'space' | 'forest'
const WORLDS: Record<World, Record<string, Table>> = {
  nautical: {},
  space: {
    look: { palette: 'nebula reddust starlight eclipse icemoon aurora', emblem: 'northstar eclipsed comet orbit rocket ringed spiral' },
    scene: { place: 'crater spires asteroids dunes shards dock giant', landmark: 'observatory:2 dish:2 navbeacon:2 lander:2 crystals:2 gardendome:2 none', sky: 'stars nebula starriver aurora meteors worlds', foreground: 'boulders prisms truss starreeds void' },
    ship: { hull: 'courier whale hauler pod saucer twinhull', rig: 'solarkite wings fan reflector balloon tailfin ringdrive', house: 'none bubble:2 bridge:2 plantdome:2 lookout:2', cargo: 'none canisters sprout telescope signal probe' },
    crew: { headwear: 'none:2 missioncap:2 commscap:2 helmet:2 starvisor:2 headset:2 ringhat:2', neckwear: 'flightsuit pressuresuit stationjacket starmantle harness' },
  },
  forest: {
    look: { palette: 'moss maple bluebell birchbark snowpine firefly', emblem: 'acorn toadstool quill oakleaf paw berries spruce' },
    scene: { place: 'woodridge falls birches glade snowwood treetown oldgiants', landmark: 'firetower:2 watermill:2 campfire:2 cottage:2 cairn:2 oldoak:2 none', sky: 'open clouds mist sunbeams swallows drizzle', foreground: 'mossrocks ferns trunks toadstools clearing' },
    ship: { hull: 'caravan logcart stump gourd handcart sledge', rig: 'bowtop tents leafsail mushroomtop banners paperlantern stovepipe', house: 'none hut:2 treehouse:2 fernhouse:2 porch:2', cargo: 'none baskets sapling beehive lamppost firewood' },
    crew: { headwear: 'none:2 rangerhat:2 acorncap:2 mushroomcap:2 headlamp:2 leafcrown:2 feathercap:2', neckwear: 'shawl cableknit fieldvest leafcape satchel' },
  },
}

export type VoyageSet = { world: World; look: Traits; scene: Traits; ship: Traits; crew: Traits[] }

export function voyageSet(seed: string, world: World = 'nautical'): VoyageSet {
  const tables = WORLDS[world], crewTable = { ...CREW, ...tables.crew }
  const draw = (key: string, options: string, roll = 0) => {
    const weighed = options.split(' ').map(o => o.split(':')), h = hash([seed, key, 0, roll].join('|'))
    let at = h % weighed.reduce((n, [, w]) => n + Number(w ?? 1), 0)
    for (const [name, w] of weighed) { at -= Number(w ?? 1); if (at < 0) return name }
    return weighed[0][0]
  }
  const part = (name: string, table: Table): Traits => Object.fromEntries(Object.entries(table).map(([k, o]) => [k, draw(`${name}.${k}`, o)]))
  const crew = [1, 2, 3, 4].map(i => part('crew.' + i, crewTable))
  // No two of a Voyage's crew share an animal or a clothing colour.
  for (const trait of ['species', 'colour']) {
    const used = new Set<string>()
    crew.forEach((c, i) => {
      for (let roll = 1; used.has(c[trait]); roll++) c[trait] = draw(`crew.${i + 1}.${trait}`, CREW[trait], roll)
      used.add(c[trait])
    })
  }
  return { world, look: part('look', { ...LOOK, ...tables.look }), ship: part('ship', { ...SHIP, ...tables.ship }), crew,
    scene: { ...part('scene', { ...SCENE, ...tables.scene }), arrangement: String(1 + hash([seed, 'scene.arrangement', 0, 0].join('|')) % 999) } }
}
