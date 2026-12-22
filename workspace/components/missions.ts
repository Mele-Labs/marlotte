import { escape as e, icon } from '../design/ui'
import { decisionCount, diamond, journalStatus, journalWaiting, voyageRow, voyageState, type JournalView, type Listed } from './journal'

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
export function grouped(voyages: Listed[]): Groups {
  const groups: Groups = { missions: new Map(), ship: [], other: [] }
  for (const v of voyages) {
    const id = missionOf(v.scope)
    if (id !== undefined) groups.missions.set(id, [...groups.missions.get(id) ?? [], v])
    else (v.scope === 'ship' ? groups.ship : groups.other).push(v)
  }
  return groups
}

// The Mission the Voyage shown is recorded in, if any.
export function shownMission(v: JournalView | null): string | undefined {
  return v?.state === 'ready' ? missionOf(v.voyages?.find(x => x.slug === v.voyage.slug)?.scope) : undefined
}

// A Mission's own row in the rail. Its chevron folds it; the rest of the row opens its page.
// Folded, it still says that a Voyage inside waits on the owner.
export function missionRail(id: string, waits: boolean | 'previous', count = 0): string {
  return `${icon('folder')}<span>${e(id)}</span><span data-rail-end>${count ? `<small data-decision-count>${diamond}${count}<span class="visually-hidden"> ${count === 1 ? 'decision' : 'decisions'}</span></small>` : ''}${!count && waits ? `<span data-rail-waits>${diamond}<span class="visually-hidden">, ${waits === 'previous' ? 'Needed you when last viewed' : 'Needs you'}</span></span>` : ''}<span data-rail-fold aria-hidden="true">${icon('chev')}</span></span>`
}

// Voyage rows by slug, the shown one marked.
const rows = (all: Listed[], shown: string) => all.map(v =>
  `<button type="button" id="group-voyage-${e(v.slug)}" data-voyage-row data-slug="${e(v.slug)}"${v.slug === shown ? ' aria-current="true"' : ''}>${voyageRow(v, [voyageState(v), v.waiting ? decisionCount(v.waiting) : ''].filter(Boolean).join(' · '))}</button>`).join('')

export function missionHTML(v: JournalView | null, id: string): string {
  const all = v?.voyages && grouped(v.voyages).missions.get(id)
  const known = v?.voyages && !(v.state === 'ready' && v.lost)
  const shown = v?.state === 'ready' ? v.voyage.slug : ''
  const waits = all?.some(x => x.slug === shown) ? journalWaiting(v) : ''
  return `<section class="journey" data-journal="mission" tabindex="-1" aria-labelledby="mission-title">
    <button type="button" id="mission-home" data-back>${icon('back')}<span>Home</span></button>
    <p data-eyebrow>Mission</p>
    <h1 id="mission-title" tabindex="-1">${e(id)}</h1>
    ${known ? '' : `<p role="status">${journalStatus(v)}</p>`}
    ${waits ? `<p data-voyage-waiting>${waits}</p>` : ''}
    ${all ? `<h2>Voyages</h2><div data-voyage-list>${rows(all, shown)}</div>` : v?.voyages ? '<p>No Voyages recorded in this Mission.</p>' : ''}
  </section>`
}

// On a Voyage's overview: the way back to the Mission it is recorded in.
export function missionBack(id: string): string {
  return `<button type="button" id="voyage-mission" data-back data-mission="${e(id)}">${icon('back')}<span>${e(id)}</span></button>`
}
