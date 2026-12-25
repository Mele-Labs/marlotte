import { escape as e, icon, worded } from '../design/ui'
import { diamond, freshRead, journalStatus, missionName, voyageCard, type JournalView, type Listed } from './journal'
import { emptyPlace, missionScene } from './life'

// Missions in the rail: the Voyages the Engine already lists, grouped by the
// scope it recorded on each. The Engine keeps no Mission record yet, so a Mission here is
// its ID and its Voyages. Decision counts come from the list, never from a guessed Mission state.
export type Groups = { missions: Map<string, Listed[]>; ship: Listed[]; other: Listed[] }

// The Engine's own rule for a Mission scope (marlotte-engine journal.rs). Anything else
// is not read as a Mission, and never as the Ship's.
export function missionOf(scope: string | undefined): string | undefined {
  return /^mission:([a-z0-9][a-z0-9-]{0,63})$/.exec(scope ?? '')?.[1]
}

// Every Voyage lands in exactly one group, in the list's own order.
function groupId(v?: Listed): string | undefined {
  if (v?.scope === 'ship' && v.indexMission) return missionOf('mission:' + v.indexMission)
  return missionOf(v?.scope)
}

export function grouped(voyages: Listed[]): Groups {
  const groups: Groups = { missions: new Map(), ship: [], other: [] }
  for (const v of voyages) {
    const id = groupId(v)
    if (id !== undefined) groups.missions.set(id, [...groups.missions.get(id) ?? [], v])
    else (v.scope === 'ship' ? groups.ship : groups.other).push(v)
  }
  return groups
}

// The Mission the Voyage shown is recorded in, if any.
export function shownMission(v: JournalView | null): string | undefined {
  return v?.state === 'ready' ? groupId(v.voyages?.find(x => x.slug === v.voyage.slug)) : undefined
}

// A Mission's own row in the rail. Its chevron folds it; the rest of the row opens its page.
// Folded, it still says that a Voyage inside waits on the owner.
export function missionRail(id: string, waits: boolean | 'previous', count = 0, what = count === 1 ? 'decision' : 'decisions'): string {
  return `${icon('folder')}<span>${e(id)}</span><span data-rail-end>${count ? `<small data-decision-count>${diamond}${count}<span class="visually-hidden"> ${what}</span></small>` : ''}${!count && waits ? `<span data-rail-waits>${diamond}<span class="visually-hidden">, ${waits === 'previous' ? 'Needed you when last viewed' : 'Needs you'}</span></span>` : ''}<span data-rail-fold aria-hidden="true">${icon('chevd')}</span></span>`
}

// What main may add to a listed Voyage about its Mission. Anything missing or contradictory is left unsaid.
type Reported = Listed & { missionTitle?: string; missionGoal?: string }
// One value only when every Voyage that reports it agrees.
function agreed(all: Reported[], key: 'missionTitle' | 'missionGoal'): string {
  const said = [...new Set(all.map(x => x[key]?.trim()).filter((x): x is string => !!x))]
  return said.length === 1 ? said[0] : ''
}
// A Mission's page: its own scene, what it is for, its Voyages as Home shows them, and First mate.
// The two hidden hosts are filled only when First mate can start a Voyage or be asked.
export function missionHTML(v: JournalView | null, id: string): string {
  const all: Reported[] | undefined = v?.voyages && grouped(v.voyages).missions.get(id)
  const known = v?.voyages && !(v.state === 'ready' && v.lost)
  const shown = v?.state === 'ready' ? v.voyage.slug : ''
  const actionable = v?.state === 'ready' && !!v.sitting && freshRead(v)
  const title = all ? agreed(all, 'missionTitle') : '', goal = all ? agreed(all, 'missionGoal') : ''
  return `<section class="journey" data-journal="mission" tabindex="-1" aria-labelledby="mission-title">
    ${missionScene({ slug: id, voyages: all?.map(v => v.slug) ?? [] })}
    <h1 id="mission-title" tabindex="-1">${e(title || missionName(id))}</h1>
    ${goal ? `<p class="voyage-goal" data-mission-goal>${worded(goal)}</p>` : ''}
    ${known ? '' : `<p role="status">${journalStatus(v)}</p>`}
    ${all ? `<section data-home-work aria-labelledby="mission-voyages"><div data-home-head><h2 id="mission-voyages">Voyages</h2><span data-mission-start hidden></span></div>
      <ul>${all.map(r => voyageCard(v, r, actionable, `id="group-voyage-${e(r.slug)}" data-voyage-row data-slug="${e(r.slug)}"${r.slug === shown ? ' aria-current="true"' : ''}`)).join('')}</ul></section>
    <div data-mission-with><section data-place-pages hidden></section><section data-voyage-ask hidden></section></div>` : v?.voyages ? emptyPlace('voyages') + '<p>No Voyages recorded in this Mission.</p>' : ''}
  </section>`
}

// On a Voyage's overview: the way back to the Mission it is recorded in.
export function missionBack(id: string, title?: string): string {
  return `<button type="button" id="voyage-mission" data-back data-mission="${e(id)}">${icon('back')}<span>${e(title || missionName(id))}</span></button>`
}
