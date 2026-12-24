import { escape } from '../design/ui'
import { harbor } from '../design/scenery/harbor'
import type { Picture, Piece, Theme } from '../design/scenery/paint'
import { place, type PlaceKind } from '../design/scenery/place'
import { scene, type Scene } from '../design/scenery/scene'
import { voyageSet, type VoyageSet, type World } from '../design/scenery/traits'
export type { World }

// The app's scenery. Each function gives an empty, decorative host to put in a page's markup.
// browser/life.ts draws the picture in it, for the theme on show, and keeps it moving.

// The Nautical world needs no name: it is the one a Voyage or a Ship has until someone chooses another.
const inWorld = (world?: World) => world && world !== 'nautical' ? ` data-world="${world}"` : ''

/** Home's own scene, in the Ship's world: the harbor, a dock in orbit, or a village in the trees. `short`
 * is composed for about 200 points of height: the whole ship, and open space at the lower left. */
export const harborScene = (world?: World, height?: 'short') => `<div class="life" data-life="harbor"${inWorld(world)}${height ? ` data-height="${height}"` : ''} aria-hidden="true"></div>`

/** A Voyage's own scene, ship and crew, always the same for that Voyage. The ship stands as far along
 * as the steps that are really done: verified or accepted, never just reported. Without `steps` the
 * record is incomplete, and the ship stays where it was last known to be. */
export const voyageArt = (v: { slug: string; done?: number; steps?: number; world?: World }) =>
  `<div class="life" data-life="voyage" data-of="${escape(v.slug)}"${inWorld(v.world)}${v.steps === undefined ? '' : ` data-way="${v.steps ? (v.done ?? 0) / v.steps : 0}"`} aria-hidden="true"></div>`

/** The same Voyage's ship at rest, small, for a row in a list. */
export const voyageThumb = (slug: string, world?: World) => `<div class="life" data-life="mark" data-of="${escape(slug)}"${inWorld(world)} aria-hidden="true"></div>`

/** A Mission's own place, in its Voyages' world, for about 200 points of height. Up to three of its
 * Voyages' ships lie there together, each as it looks on its own page. Where they lie says nothing of progress. */
export const missionScene = (m: { slug: string; voyages: string[]; world?: World }) =>
  `<div class="life" data-life="mission" data-of="${escape([m.slug, ...m.voyages.slice(0, 3)].join(' '))}"${inWorld(m.world)} data-height="short" aria-hidden="true"></div>`

/** The crew member who keeps an empty place, passing the time beside the action that starts things. */
export const emptyPlace = (kind: PlaceKind) => `<div class="life" data-life="place" data-of="${kind}" aria-hidden="true"></div>`

export type Drawn = Picture & {
  /** Where the ship may stand, as shares of the width from its middle, in percent. */
  berth?: { from: number; to: number; rest: number }
}
// Home away from the water: where vehicles come in, and what stands beside them.
const HOMES: Record<Exclude<World, 'nautical'>, Partial<Record<'look' | 'scene' | 'ship', Record<string, string>>>> = {
  space: { look: { palette: 'nebula', emblem: 'northstar' }, scene: { place: 'dock', landmark: 'none', sky: 'worlds', light: 'low', foreground: 'void', side: 'right' }, ship: { hull: 'courier', rig: 'solarkite', house: 'bubble', cargo: 'telescope', paint: 'plum', canvas: 'cream', pattern: 'emblem' } },
  forest: { look: { palette: 'firefly', emblem: 'oakleaf' }, scene: { place: 'treetown', landmark: 'none', sky: 'mist', light: 'half', foreground: 'clearing', side: 'right' }, ship: { hull: 'caravan', rig: 'bowtop', house: 'none', cargo: 'lamppost', paint: 'pine', canvas: 'cream', pattern: 'emblem' } },
}
function homeSet(world: Exclude<World, 'nautical'>): VoyageSet {
  const set = voyageSet('home', world), own = HOMES[world]
  return { ...set, look: { ...set.look, ...own.look }, scene: { ...set.scene, ...own.scene }, ship: { ...set.ship, ...own.ship } }
}

/** The band of a scene around its ship. It carries on past both sides, turned about at each, so it can be
 * as wide as the page. */
const PAST = 500, BAND = 470
// Where a Mission's ships lie: how far along, how large, and how far back. The first is nearest.
const BERTHS = [[960, 1, 0], [560, .72, 40], [1290, .62, 52]]
function strip(s: Scene, ships?: Scene[]): Drawn {
  const b = s.boxes, y = 345 - s.by, w = 2400 + PAST * 2
  const still = ([bx, by, bw, bh]: Piece['box'], art: string, loop?: string): Piece => ({ box: [bx + PAST, by + y, bw, bh], loop, art: `<g transform="translate(${PAST} ${y})">${art}</g>` })
  const wide = (art: string, [, by, , bh]: Piece['box'] = [0, -y, 0, BAND], loop?: string): Piece => {
    const id = 'ml-strip-' + ++drawings
    return { box: [0, by + y, w, bh], loop, art: `<g id="${id}" transform="translate(${PAST} ${y})">${art}</g><use href="#${id}" transform="matrix(-1 0 0 1 ${PAST * 2} 0)"/><use href="#${id}" transform="matrix(-1 0 0 1 ${(PAST + 2400) * 2} 0)"/>` }
  }
  const part = (n: number) => n * 2400 / w
  return { w, h: BAND, berth: { from: part(s.berth.from), to: part(s.berth.to), rest: part(s.berth.rest) }, pieces: [
    wide(s.sky), ...(s.clouds ? [wide(s.clouds, b.clouds, 'cloud')] : []), wide(s.waves[0], b.waves, 'far'), wide(s.waves[1], b.waves, 'mid'),
    wide(s.land), ...s.glints.map(art => still(b.glints, art, 'shimmer')), ...ships ? ships.map((v, i) => {
      const [x, k, up] = BERTHS[i], at = `translate(${x - 1200 * k} ${s.by - up - v.by * k}) scale(${k})`
      return still([x - 280 * k, s.by - up - 310 * k, 560 * k, 390 * k], `<g transform="${at}">${v.vessel}${v.wash}</g>`)
    }).reverse() : [still(b.vessel, s.vessel, 'ship'), still(b.wash, s.wash, 'ship wash')],
  ] }
}

let drawings = 0
export function drawing(kind: string, of: string, theme: Theme, world: World = 'nautical', short = false): Drawn | undefined {
  if (kind === 'harbor' && world === 'nautical') return harbor(theme, short)
  if (kind === 'place') return place(of as PlaceKind, theme)
  if (kind === 'mission') {
    const [slug, ...voyages] = of.split(' '), own = voyageSet(slug, world), id = () => 'ml-voyage-' + ++drawings
    return strip(scene({ ...own, scene: { ...own.scene, side: 'right' } }, theme, id()), voyages.map(v => scene(voyageSet(v, world), theme, id())))
  }
  if (kind !== 'voyage' && kind !== 'mark' && kind !== 'harbor') return
  const s = scene(kind === 'harbor' && world !== 'nautical' ? homeSet(world) : voyageSet(of, world), theme, 'ml-voyage-' + ++drawings), box = [0, 0, 2400, 800] as const
  if (kind === 'mark') {
    const at = 24 * s.berth.rest
    return { w: 840, h: 600, pieces: [{ box: [0, 0, 840, 600], art: `<g transform="translate(${-780 - at} -130)">${s.sky}${s.clouds}${s.waves.join('')}${s.land}${s.glints.join('')}<g transform="translate(${at} 0)">${s.vessel}${s.wash}</g></g>` }] }
  }
  if (short) return strip(s)
  const b = s.boxes
  return { w: 2400, h: 800, berth: s.berth, pieces: [
    { box, art: s.sky }, ...(s.clouds ? [{ box: b.clouds, loop: 'cloud', art: s.clouds }] : []),
    { box: b.waves, loop: 'far', art: s.waves[0] }, { box: b.waves, loop: 'mid', art: s.waves[1] },
    { box, art: s.land }, ...s.glints.map(art => ({ box: b.glints, loop: 'shimmer', art })),
    { box: b.vessel, loop: 'ship', art: s.vessel }, { box: b.wash, loop: 'ship wash', art: s.wash }, { box: b.front, art: s.front },
  ] }
}
