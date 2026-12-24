// What a role is beside its brief, and what makes it step in. The Page writer keeps the brief.
// A trigger is a Ship rule that a crew member holds: the same areas, the same exact work, the same answer.
// What it adds is the moment somebody is asked.
import { crew } from '../design/scenery/crew'
import { alike } from '../design/scenery/role'
import { scene } from '../design/scenery/scene'
import type { Theme } from '../design/scenery/paint'
import { optionsOf, voyageSet, type World } from '../design/scenery/traits'
import { escape as e, icon, roleFace, faces, type Icon } from '../design/ui'
import { nameOf, word } from './looks'

export { icon, e }
export type Traits = Record<string, string>
export type Look = { world: World | ''; t: Traits }
export type When = 'step' | 'opens' | 'pull'
export type Trigger = { id: string; on: boolean; when: When; areas: string[]; holds: boolean; since?: number; changed?: boolean }
export type Mode = 'alone' | 'asks' | 'no'
export type Role = { name: string; title: string; page: string; look: Look | null; model: string; may: Record<string, Mode>; triggers: Trigger[]; altered?: boolean; past?: { n: number; minutes: [number, number]; tokens: [number, number] }; fresh?: boolean }
export type Done = { id: string; title: string; where: string; by: string; at: number; files: string[]; pull?: number; first?: boolean }
export type Ask = { id: string; of: 'step' | 'pull'; on: string; role: string; by: string; for?: string; triggers: { role: string; id: string }[]; holds: boolean; files: string[]; commit: string; was?: string; at: number; chose?: number; cause?: string; skipped?: string
  state: 'reviewing' | 'found' | 'clear' | 'stuck' | 'skipped' | 'queued'; found?: string[]; new?: string[]; round: number }

export const ACTS: [string, string, string][] = [['write', 'Change Voyages and Pages', 'change Voyages and Pages'], ['message', 'Message the crew', 'message the crew'],
  ['assign', 'Assign work', 'assign work'], ['merge', 'Merge finished work', 'merge'], ['release', 'Release', 'release']]
export const MODES: [Mode, string][] = [['alone', 'By itself'], ['asks', 'Asks you'], ['no', 'No']]
export const list = (all: string[], and = 'and') => all.length < 2 ? all.join('') : all.slice(0, -1).join(', ') + ' ' + and + ' ' + all.at(-1)
export function mayWords(may: Role['may']): string {
  const of = (m: Mode) => ACTS.filter(([k]) => may[k] === m).map(([, , w]) => w), alone = of('alone'), asks = of('asks')
  const first = (s: string) => s && s[0].toUpperCase() + s.slice(1)
  return [alone.length ? first(list(alone)) : 'Nothing by itself', asks.length ? 'Asks before it can ' + list(asks, 'or') : ''].filter(Boolean).join('. ')
}

// ---- What a trigger covers ----
const under = (area: string, file: string) => file.toLowerCase().startsWith(area.toLowerCase())
export const covered = (areas: string[], files: string[]) => areas.length ? files.filter(f => areas.some(a => under(a, f))) : files
/** The finished work of last week it would have been asked about, newest first. Commits pushed while it was
 * still reading the last ones join the next review. */
export function wouldRun(t: Pick<Trigger, 'when' | 'areas'>, all: Done[], length = 9): { of: Done[]; hit: Done[] } {
  const of = all.filter(d => t.when === 'step' ? !d.pull : d.pull && (t.when === 'pull' || d.first)), hit: Done[] = [], last = new Map<number, number>()
  for (const d of [...of].sort((a, b) => a.at - b.at)) {
    if (!covered(t.areas, d.files).length) continue
    if (d.pull && d.at - (last.get(d.pull) ?? -Infinity) < length * 60e3) continue
    if (d.pull) last.set(d.pull, d.at)
    hit.push(d)
  }
  return { of, hit: hit.reverse() }
}
export const whenWords: Record<When, string> = { step: 'a step finishes', opens: 'a pull request opens', pull: 'a pull request opens or gets new commits' }
export const whatWords = (when: When, holds: boolean) => holds ? when === 'step' ? 'review it before the step counts as done' : 'review it before it can merge'
  : when === 'step' ? 'review it and report, without holding the step' : 'review it and report, without holding it'
export const areaWords = (areas: string[], most = 2) => !areas.length ? 'any file' : 'files in ' + (areas.length > most ? areas.slice(0, most).join(', ') + ` and ${areas.length - most} more` : list(areas))
export const sentence = (t: Trigger) => `When ${whenWords[t.when]} and it changed ${areaWords(t.areas)}, ${whatWords(t.when, t.holds)}.`

// ---- Looks ----
export const THEIRS = ['species', 'coat', 'marking', 'expression', 'headwear', 'eyewear', 'neckwear', 'colour']
export const traitName = (k: string, world: World) => nameOf(k, world)
export const optionName = (k: string, id: string) => word(k, id)
export const optionsFor = (k: string, world: World) => optionsOf('crew', world)[k]
export const WORLDS: [World, string][] = [['nautical', 'Nautical'], ['space', 'Space'], ['forest', 'Forest']]
/** The same member as a visitor from another world: each thing they wear becomes its counterpart there. */
export function dressed(t: Traits, from: World, to: World): Traits {
  const a = optionsOf('crew', from), b = optionsOf('crew', to)
  return { ...t, ...Object.fromEntries(Object.keys(a).filter(k => a[k].includes(t[k])).map(k => [k, b[k][a[k].indexOf(t[k])]])) }
}
export function rolled(seed: string, world: World): Traits {
  const set = voyageSet(seed, world)
  return { ...set.crew[0], facing: 'right', emblem: set.look.emblem }
}
export { alike }
const picture = (box: string, art: string) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" preserveAspectRatio="xMidYMid slice">${art}</svg>`)
export const portrait = (t: Traits) => picture('0 0 512 512', crew(t, t.emblem ?? 'star'))
/** Where they stand: a quiet corner of the world, with no ship in it. */
export function backdrop(world: World, theme: Theme): string {
  const set = voyageSet({ nautical: 'quay-3', space: 'quay-3', forest: 'quay-3' }[world], world), s = scene({ ...set, scene: { ...set.scene, side: 'right', light: 'half', sky: { nautical: 'streaks', space: 'worlds', forest: 'mist' }[world] } }, theme, 'bd')
  return picture('560 150 760 560', s.sky + s.clouds + s.waves.join('') + s.land + s.glints.join(''))
}
export const face = (name: string, title: string, size: string) => roleFace(name, `<span class="face" data-monogram data-size="${size}">${e(title[0] ?? '?')}</span>`, ` data-size="${size}"`)
export { faces }

// ---- What he sees when one steps in ----
export const board: { step(id: string): string; pulls(): string; ask(item: unknown): string
  /** Reviews that hold work and can't start, once for each cause: how many here, their lines under Needs you, and what he went on without. */
  held(voyage?: string): number; needs(): string; gone(): string } = { step: () => '', pulls: () => '', ask: () => '', held: () => 0, needs: () => '', gone: () => '' }
export const files = (n: number) => n + (n === 1 ? ' file' : ' files')
export const mark = (name: Icon) => icon(name)
