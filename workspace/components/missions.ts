import { escape as e, icon } from '../design/ui'
import { emptyPlace, missionScene } from './life'
import { when, decisionCount, diamond, journalStatus, journalWaiting, voyageRow, voyageState, type JournalView, type Listed } from './journal'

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
export function missionRail(id: string, waits: boolean | 'previous', count = 0): string {
  return `${icon('folder')}<span>${e(id)}</span><span data-rail-end>${count ? `<small data-decision-count>${diamond}${count}<span class="visually-hidden"> ${count === 1 ? 'decision' : 'decisions'}</span></small>` : ''}${!count && waits ? `<span data-rail-waits>${diamond}<span class="visually-hidden">, ${waits === 'previous' ? 'Needed you when last viewed' : 'Needs you'}</span></span>` : ''}<span data-rail-fold aria-hidden="true">${icon('chev')}</span></span>`
}

// What main may add to a listed Voyage about its Mission and steps. All optional: anything
// missing, malformed or contradictory is left unsaid, never guessed.
type Activity = { running: number; done: number; total: number; held: number; current?: string; at?: string }
type Reported = Listed & { missionTitle?: string; missionGoal?: string; activity?: Activity }
const whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0
function activity(v: Reported): Activity | undefined {
  const a = v.activity
  if (!a || ![a.running, a.done, a.total, a.held].every(whole) || a.running + a.done + a.held > a.total) return
  return a
}
// One value only when every Voyage that reports it agrees.
function agreed(all: Reported[], key: 'missionTitle' | 'missionGoal'): string {
  const said = [...new Set(all.map(x => x[key]?.trim()).filter((x): x is string => !!x))]
  return said.length === 1 ? said[0] : ''
}
// What a Voyage adds to the Mission, from its own report: steps running, on hold, done.
function contribution(v: Reported, anyReport: boolean): string {
  const a = activity(v)
  if (!a) return anyReport && v.status === 'open' ? '<small data-contribution="unreported">Steps not reported</small>' : ''
  if (!a.total) return '<small data-contribution="none">No steps recorded</small>'
  const counts = [a.running ? a.running + (a.at ? ' marked in progress' : ' running') : '', a.held ? a.held + ' on hold' : '', a.done + ' of ' + a.total + ' steps reported done'].filter(Boolean)
  const current = a.running && a.current?.trim() ? '<span data-current>' + (a.at ? when(a.at) : 'Current step') + ' · ' + e(a.current.trim()) + '</span>' : ''
  return '<small data-contribution="' + (a.running ? 'active' : a.held ? 'held' : 'quiet') + '">' + counts.join(' · ') + current + '</small>'
}
// The one Voyage to open first, only from what is recorded: the Voyage shown when something
// in it waits on the owner, else the first with decisions listed, else the first with a step running.
function leadOf(all: Reported[], shown: string, waits: string): string {
  return (waits ? all.find(x => x.slug === shown) : undefined)?.slug ?? all.find(x => (x.waiting ?? 0) > 0)?.slug
    ?? all.find(x => !activity(x)?.at && (activity(x)?.running ?? 0) > 0)?.slug ?? ''
}
// The Mission at a glance: who needs the owner, what runs, what is held, what doesn't report.
function summary(all: Reported[]): string {
  const count = (f: (x: Reported) => boolean) => all.filter(f).length
  const asks = count(x => (x.waiting ?? 0) > 0), active = count(x => (activity(x)?.running ?? 0) > 0)
  const held = count(x => x.status === 'held' || (!activity(x)?.at && (activity(x)?.held ?? 0) > 0 && !all.some(v => activity(v)?.at))), done = count(x => x.status === 'done')
  const silent = count(x => x.status === 'open' && !activity(x))
  const said = [all.length + (all.length === 1 ? ' Voyage' : ' Voyages'), asks ? asks + (asks === 1 ? ' needs you' : ' need you') : '',
    active && !all.every(v=>v.planNote) ? active + (all.some(v => activity(v)?.at) ? ' marked in progress' : ' active') : '', held ? held + ' on hold' : '', done ? done + ' done' : '',
    silent ? (silent === all.length ? 'Steps not reported' : silent + ' without step reports') : '']
  return '<p data-mission-summary>' + said.filter(Boolean).join(' · ') + '</p>'
}

// Voyage rows by slug, the shown one marked, the one to open first named once.
const rows = (all: Reported[], shown: string, lead: string) => {
  const anyReport = all.some(x => !!activity(x))
  return all.map(v => {
    const extra = v.planNote ? '<small data-contribution>'+e(v.planNote)+'</small>' : (v.slug === lead ? '<small data-lead-tag>Start here</small>' : '') + contribution(v, anyReport)
    // The row's own words stay exactly as before; what it contributes follows them.
    const row = voyageRow(v, [voyageState(v), v.waiting ? decisionCount(v.waiting) : ''].filter(Boolean).join(' · '))
    return `<button type="button" id="group-voyage-${e(v.slug)}" data-voyage-row data-slug="${e(v.slug)}"${v.slug === shown ? ' aria-current="true"' : ''}${v.slug === lead ? ' data-mission-lead' : ''}>${extra ? row.replace('</span>', extra + '</span>') : row}</button>`
  }).join('')
}

export function missionHTML(v: JournalView | null, id: string): string {
  const all: Reported[] | undefined = v?.voyages && grouped(v.voyages).missions.get(id)
  const known = v?.voyages && !(v.state === 'ready' && v.lost)
  const shown = v?.state === 'ready' ? v.voyage.slug : ''
  const waits = all?.some(x => x.slug === shown) ? journalWaiting(v) : ''
  const title = all ? agreed(all, 'missionTitle') : '', goal = all ? agreed(all, 'missionGoal') : ''
  return `<section class="journey" data-journal="mission" tabindex="-1" aria-labelledby="mission-title">
    <button type="button" id="mission-home" data-back>${icon('back')}<span>Home</span></button>
    <p data-eyebrow>Mission${all?.some(v => v.indexMission) ? '' : title ? ' · '+e(id) : ''}</p>
    <h1 id="mission-title" tabindex="-1">${e(title || id)}</h1>
    ${goal ? `<p data-mission-goal><span>Outcome</span> ${e(goal)}</p>` : ''}
    ${known ? '' : `<p role="status">${journalStatus(v)}</p>`}
    ${waits ? `<p data-voyage-waiting>${waits}</p>` : ''}
    ${all ? `<h2>Voyages</h2>${summary(all)}<div data-voyage-list>${rows(all, shown, leadOf(all, shown, waits))}</div>` : v?.voyages ? emptyPlace('voyages') + '<p>No Voyages recorded in this Mission.</p>' : ''}
    ${all ? missionScene({ slug: id, voyages: all.map(v => v.slug) }) : ''}
  </section>`
}

// On a Voyage's overview: the way back to the Mission it is recorded in.
export function missionBack(id: string, title?: string): string {
  return `<button type="button" id="voyage-mission" data-back data-mission="${e(id)}">${icon('back')}<span>${e(title || id)}</span></button>`
}
