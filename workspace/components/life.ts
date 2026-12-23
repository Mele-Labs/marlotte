import { escape } from '../design/ui'
import { harbor } from '../design/scenery/harbor'
import type { Picture, Theme } from '../design/scenery/paint'
import { place, type PlaceKind } from '../design/scenery/place'
import { scene } from '../design/scenery/scene'
import { voyageSet, type VoyageSet, type World } from '../design/scenery/traits'
export type { World }

// The app's scenery. Each function gives an empty, decorative host to put in a page's markup.
// browser/life.ts draws the picture in it, for the theme on show, and keeps it moving.

// The Nautical world needs no name: it is the one a Voyage or a Ship has until someone chooses another.
const inWorld = (world?: World) => world && world !== 'nautical' ? ` data-world="${world}"` : ''

/** Home's own scene, in the Ship's world: the harbor, a dock in orbit, or a village in the trees. */
export const harborScene = (world?: World) => `<div class="life" data-life="harbor"${inWorld(world)} aria-hidden="true"></div>`

/** A Voyage's own scene, ship and crew, always the same for that Voyage. The ship stands as far along
 * as the steps that are really done: verified or accepted, never just reported. Without `steps` the
 * record is incomplete, and the ship stays where it was last known to be. */
export const voyageArt = (v: { slug: string; done?: number; steps?: number; world?: World }) =>
  `<div class="life" data-life="voyage" data-of="${escape(v.slug)}"${inWorld(v.world)}${v.steps === undefined ? '' : ` data-way="${v.steps ? (v.done ?? 0) / v.steps : 0}"`} aria-hidden="true"></div>`

/** The same Voyage's ship at rest, small, for a row in a list. */
export const voyageThumb = (slug: string, world?: World) => `<div class="life" data-life="mark" data-of="${escape(slug)}"${inWorld(world)} aria-hidden="true"></div>`

/** The crew member who keeps an empty place, passing the time beside the action that starts things. */
export const emptyPlace = (kind: PlaceKind) => `<div class="life" data-life="place" data-of="${kind}" aria-hidden="true"></div>`

export type Drawn = Picture & {
  /** Where the ship may stand, as shares of the width from its middle, in percent. */
  berth?: { from: number; to: number; rest: number }
}
// Home away from the water: where vehicles come in, and what stands beside them.
const HOMES: Record<Exclude<World, 'nautical'>, Partial<Record<'look' | 'scene' | 'ship', Record<string, string>>>> = {
  space: { look: { palette: 'nebula', emblem: 'northstar' }, scene: { place: 'dock', landmark: 'none', sky: 'worlds', light: 'high', foreground: 'void', side: 'right' }, ship: { hull: 'courier', rig: 'solarkite', house: 'bubble', cargo: 'telescope', paint: 'plum', canvas: 'cream', pattern: 'emblem' } },
  forest: { look: { palette: 'firefly', emblem: 'oakleaf' }, scene: { place: 'treetown', landmark: 'none', sky: 'mist', light: 'high', foreground: 'clearing', side: 'right' }, ship: { hull: 'caravan', rig: 'bowtop', house: 'none', cargo: 'lamppost', paint: 'pine', canvas: 'cream', pattern: 'emblem' } },
}
function homeSet(world: Exclude<World, 'nautical'>): VoyageSet {
  const set = voyageSet('home', world), own = HOMES[world]
  return { ...set, look: { ...set.look, ...own.look }, scene: { ...set.scene, ...own.scene }, ship: { ...set.ship, ...own.ship } }
}

let drawings = 0
export function drawing(kind: string, of: string, theme: Theme, world: World = 'nautical'): Drawn | undefined {
  if (kind === 'harbor' && world === 'nautical') return harbor(theme)
  if (kind === 'place') return place(of as PlaceKind, theme)
  if (kind !== 'voyage' && kind !== 'mark' && kind !== 'harbor') return
  const s = scene(kind === 'harbor' && world !== 'nautical' ? homeSet(world) : voyageSet(of, world), theme, 'ml-voyage-' + ++drawings), box = [0, 0, 2400, 800] as const
  if (kind === 'mark') {
    const at = 24 * s.berth.rest
    return { w: 840, h: 600, pieces: [{ box: [0, 0, 840, 600], art: `<g transform="translate(${-780 - at} -130)">${s.sky}${s.clouds}${s.waves.join('')}${s.land}${s.glints.join('')}<g transform="translate(${at} 0)">${s.vessel}${s.wash}</g></g>` }] }
  }
  const b = s.boxes
  return { w: 2400, h: 800, berth: s.berth, pieces: [
    { box, art: s.sky }, ...(s.clouds ? [{ box: b.clouds, loop: 'cloud', art: s.clouds }] : []),
    { box: b.waves, loop: 'far', art: s.waves[0] }, { box: b.waves, loop: 'mid', art: s.waves[1] },
    { box, art: s.land }, ...s.glints.map(art => ({ box: b.glints, loop: 'shimmer', art })),
    { box: b.vessel, loop: 'ship', art: s.vessel }, { box: b.wash, loop: 'ship wash', art: s.wash }, { box: b.front, art: s.front },
  ] }
}
