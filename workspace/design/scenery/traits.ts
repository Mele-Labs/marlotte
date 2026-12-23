// What a Voyage's artwork is made of, drawn from its identity. Ported from
// docs/design/prototypes/voyage-creators/core.js, config version 1, Nautical. Every trait is its own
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

export type VoyageSet = { look: Traits; scene: Traits; ship: Traits; crew: Traits[] }

export function voyageSet(seed: string): VoyageSet {
  const draw = (key: string, options: string, roll = 0) => {
    const weighed = options.split(' ').map(o => o.split(':')), h = hash([seed, key, 0, roll].join('|'))
    let at = h % weighed.reduce((n, [, w]) => n + Number(w ?? 1), 0)
    for (const [name, w] of weighed) { at -= Number(w ?? 1); if (at < 0) return name }
    return weighed[0][0]
  }
  const part = (name: string, table: Table): Traits => Object.fromEntries(Object.entries(table).map(([k, o]) => [k, draw(`${name}.${k}`, o)]))
  const crew = [1, 2, 3, 4].map(i => part('crew.' + i, CREW))
  // No two of a Voyage's crew share an animal or a clothing colour.
  for (const trait of ['species', 'colour']) {
    const used = new Set<string>()
    crew.forEach((c, i) => {
      for (let roll = 1; used.has(c[trait]); roll++) c[trait] = draw(`crew.${i + 1}.${trait}`, CREW[trait], roll)
      used.add(c[trait])
    })
  }
  return { look: part('look', LOOK), ship: part('ship', SHIP), crew,
    scene: { ...part('scene', SCENE), arrangement: String(1 + hash([seed, 'scene.arrangement', 0, 0].join('|')) % 999) } }
}
