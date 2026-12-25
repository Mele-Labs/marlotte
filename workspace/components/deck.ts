import { person, when, type JournalView } from './journal'

type Ready = Extract<JournalView, { state: 'ready' }>
type Step = Ready['steps'][number]
type Source = { level?: string | null; by?: string; outside?: boolean; agent?: boolean; at?: string }
type Ref = { hash?: string }
export type DeckKey = { step?: string; role?: string; decision?: string; kind: string }
type Row = [string, string]

const statusText = new Map([['waiting', 'Not started'], ['queued', 'Queued'], ['running', 'In progress'], ['done', 'Done'], ['failed', 'Failed'], ['held', 'On hold']])
const voyageText = new Map([['open', 'Open'], ['held', 'On hold'], ['done', 'Done'], ['archived', 'Archived']])

const status = (s: string) => statusText.get(s) ?? `Unknown (${s})`

// Who wrote something, by name. The raw entry has it as it was written.
export function called(caller: string): string {
  // A role bound to its Ship is `agent:first-mate@ship`.
  const id = caller.slice(caller.indexOf(':') + 1).replace(/@.*$/, '')
  return caller === 'owner' || caller.startsWith('person:') ? 'You' : person(id)
}

// Who wrote an entry as the Engine keeps it. Any program on this Mac can write under the owner's name.
export const writer = (caller: string) => caller.startsWith('person:') ? 'Under your name' : called(caller)

function source(s: Source): string {
  const parts = [s.level ?? 'unknown level']
  if (s.outside) parts.push('under your name, not pressed here')
  else if (s.by) parts.push(`by ${called(s.by)}`)
  if (s.at) parts.push(when(s.at))
  return parts.join(', ')
}

function refCounts(refs: Ref[]): string {
  const by = new Map<string, number>()
  for (const r of refs) by.set(r.hash ?? 'unchecked', (by.get(r.hash ?? 'unchecked') ?? 0) + 1)
  const detail = [...by].map(([k, n]) => `${n} ${k}`).join(', ')
  return detail ? `${refs.length} (${detail})` : '0'
}

function stepFacts(v: Ready, id: string, rows: Row[]) {
  const step = v.steps.find(s => s.id === id)
  if (!step) { rows.push(['Step', `Missing (${id})`]); return }
  rows.push(['Step', `${step.title} (${step.id})`], ['Status', status(step.status)])
  if (!step.requires) rows.push(['Prerequisites', 'Not recorded'])
  else if (!step.requires.length) rows.push(['Prerequisites', 'None'])
  else rows.push(['Prerequisites', step.requires.map(r => {
    const p = v.steps.find(s => s.id === r)
    return p ? `${p.title} (${status(p.status)})` : `${r} (missing)`
  }).join('; ')])
  rows.push(['Role', step.role ? person(step.role) : 'Not recorded'], ['Step source', source(step)])
  if (step.checkHistoryUnavailable) rows.push(['Check history', 'Unavailable'])
  const a = step.assignment
  if (!a) { rows.push(['Assignment', 'None']); return }
  const holder = person(a.holder.alias ?? a.holder.role) + (a.holder.provider ? `, ${a.holder.provider}` : '')
  rows.push(['Holder', holder], ['Assignment source', source(a)])
  if (a.step !== step.id) rows.push(['Assignment step', `Mismatch (${a.step})`])
  if (a.changed) rows.push(['Assignment state', 'Stale: changed since recorded'])
  if (a.unknown) rows.push(['Assignment state', 'Stale: outcome unknown'])
  if (a.failed) rows.push(['Failure', `Reported by ${called(a.failed.ranBy)}${a.failed.other ? ' on another assignment' : ''}, ${source(a.failed)}`])
  const h = a.handback
  if (h) {
    rows.push(['Handback', h.seq === undefined ? h.entry : `${h.entry} (seq ${h.seq})`],
      ['Handback contents', `${h.claims.length} claims, ${h.commits.length} commits, ${h.refs.length} refs`], ['Handback source', source(h)])
    if (h.returned) rows.push(['Handback returned', source(h.returned)])
  } else rows.push(['Handback', 'None'])
  const checks = a.checks
  if (checks.length) {
    const passed = checks.filter(c => c.exit === 0).length
    const indep = checks.filter(c => c.independent).length
    const by = [...new Set(checks.map(c => called(c.ranBy)))].join(', ')
    rows.push(['Verification', `${checks.length} checks, ${passed} passed, ${checks.length - passed} failed, ${indep} independent`], ['Checked by', by])
  } else rows.push(['Verification', 'No checks'])
  rows.push(['Accepted', a.claimed ? `Not by you. ${called(a.claimed.by!)} says you did, ${source(a.claimed)}` : a.accepted?.own ? `By You, ${source(a.accepted)}` : a.accepted?.outside ? source(a.accepted) : a.accepted ? `By ${called(a.accepted.acceptedBy)}, ${source(a.accepted)}` : 'Not accepted'])
  const refs: Ref[] = [...(h?.refs ?? []), ...checks.flatMap(c => c.refs)]
  if (refs.length) rows.push(['Evidence', refCounts(refs)])
}

export function deckFacts(v: JournalView | null, key: DeckKey): Row[] {
  const rows: Row[] = [['Module', key.kind]]
  if (!v) { rows.push(['Read', 'Missing']); return rows }
  if (v.state !== 'ready') { rows.push(['Read', v.read ? `${v.state}, ${v.read}` : v.state]); return rows }
  const health = [v.read || 'Read time unavailable']
  if (v.lost) health.push(`stale: ${v.lost}`)
  if (v.partial) health.push('partial')
  if (v.omitted > 0) health.push(`${v.omitted} omitted`)
  if (v.reconciled) health.push('reconciled')
  rows.push(['Read', health.join(', ')])
  rows.push(['Voyage', `${v.voyage.title} (${v.voyage.slug})`], ['Voyage status', voyageText.get(v.voyage.status) ?? `Unknown (${v.voyage.status})`])
  rows.push(['Revision', v.revision === undefined ? 'Not recorded' : String(v.revision)])
  if (key.step !== undefined) stepFacts(v, key.step, rows)
  if (key.decision !== undefined) {
    const d = v.decisions.find(x => x.entry === key.decision)
    if (!d) rows.push(['Decision', `Missing (${key.decision})`])
    else rows.push(['Decision', d.seq === undefined ? d.entry : `${d.entry} (seq ${d.seq})`], ['Options', String(d.options.length)],
      ['Waiting on', d.waiting ? called(d.waiting) : 'Not recorded'], ['Decision source', source(d)])
  }
  if (key.role !== undefined && !key.step) {
    const mine = v.steps.filter((s: Step) => s.role === key.role || s.assignment?.holder.role === key.role)
    if (!mine.length) rows.push(['Role', `Missing (${key.role})`])
    else rows.push(['Role', person(key.role)], ['Steps', `${mine.length}: ${mine.map(s => `${s.title} (${status(s.status)})`).join('; ')}`])
  }
  return rows
}

// The Engine's own entry, as it keeps it.
export type Entry = { id: string; seq: number; kind: string; body: Record<string, unknown>; level: string; trust: string; caller: string;
  // Under the owner's name, and not pressed in this app. Not the Engine's: main adds it.
  outside?: true
  // The result an acceptance was about. Not the Engine's either.
  covers?: string
  occurred_at: string; recorded_at: string; supersedes?: string; refs?: { kind: string; id: string; sha256?: string }[]; key?: string }
export type SessionRow = { at: number; size: number; kind: 'you' | 'says' | 'thinks' | 'tool' | 'result' | 'system' | 'raw'; time?: string; side?: boolean
  text?: string; name?: string; use?: string; file?: string; command?: boolean; failed?: boolean; added?: number; removed?: number }

const kinds = new Map([['voyage', 'Voyage'], ['plan', 'Plan'], ['assignment', 'Assignment'], ['decision', 'Decision'], ['handback', 'Handback'],
  ['verification', 'Check'], ['acceptance', 'Acceptance'], ['handoff', 'Handoff'], ['return', 'Sent back']])
export const kindName = (kind: string) => kinds.get(kind) ?? kind
// What a kind may leave out, so an absence can be told.
const optional: Record<string, string[]> = { voyage: ['goal', 'scope'], assignment: ['worktree', 'branch', 'baseline'], decision: ['options', 'recommendation', 'resolution', 'source', 'waiting_on'],
  handback: ['commits', 'claims'], acceptance: ['assignment', 'residual'], handoff: ['in_flight', 'questions'] }
export const leftOut = (e: Entry) => (optional[e.kind] ?? []).filter(k => !(k in e.body)).map(k => k.replace('_', ' '))

const words = (v: unknown) => typeof v === 'string' ? v : ''
type Planned = { id: string; title: string }
const planned = (e: Entry): Planned[] => e.kind === 'plan' && Array.isArray(e.body.steps) ? e.body.steps as Planned[] : []
export function summary(e: Entry, all: Entry[]): string {
  const b = e.body
  if (e.kind === 'plan') return `Revision ${b.revision}, ${planned(e).length} steps`
  if (e.kind === 'assignment') {
    const title = [...all].reverse().flatMap(planned).find(s => s.id === b.step)?.title ?? words(b.step)
    return title + ' to ' + person(words((b.holder as { role?: string } | undefined)?.role))
  }
  if (e.kind === 'verification') return (b.exit_code === 0 ? 'Passed: ' : `Exit ${b.exit_code}: `) + words(b.command)
  if (e.kind === 'decision') return [words(b.question).split('\n', 1)[0], ...words(b.resolution).split('\n')].map(x => x.trim()).filter(Boolean).join(' · ')
  return words(b.title) || words(b.outcome) || words(b.judgment) || words(b.reason) || words(b.next) || kindName(e.kind)
}

function within(v: unknown, seen: (s: string) => void) {
  if (typeof v === 'string') seen(v)
  else if (v && typeof v === 'object') for (const x of Object.values(v)) within(x, seen)
}
// The entries this one names, and the entries that name it.
export function linked(e: Entry, all: Entry[]): { to: Entry[]; from: Entry[] } {
  const names = (x: Entry) => { const ids = new Set<string>(); within([x.body, x.supersedes, x.refs], s => ids.add(s)); return ids }
  const mine = names(e)
  return { to: all.filter(x => x !== e && mine.has(x.id)), from: all.filter(x => x !== e && names(x).has(e.id)) }
}
// The entries about one step, decision, handback or role: those that name it, and those that name them.
export function concerning(all: Entry[], kind: string, id: string): Entry[] {
  const found = new Set<Entry>()
  for (const e of all) {
    const b = e.body
    if (kind === 'step' ? b.step === id || planned(e).some(s => s.id === id)
      : kind === 'role' ? e.caller.replace(/@.*$/, '').endsWith(':' + id) || (b.holder as { role?: string } | undefined)?.role === id || planned(e).some(s => (s as Planned & { role?: string }).role === id) || b.run_by === id || b.accepted_by === id || b.from === id
        : e.id === id) found.add(e)
  }
  // A plan names every step, so what names a plan isn't about this one.
  for (let grew = true; grew;) {
    grew = false
    const ids = new Set([...found].filter(e => e.kind !== 'plan').map(e => e.id))
    for (const e of all) if (!found.has(e)) {
      let hit = false
      within([e.body, e.supersedes], s => { hit ||= ids.has(s) })
      if (hit) { found.add(e); grew = true }
    }
  }
  if (kind === 'decision' || kind === 'handback') for (const e of [...found]) for (const x of linked(e, all).to) found.add(x)
  return all.filter(e => found.has(e))
}

export const size = (n: number) => n < 1024 ? n + ' B' : n < 1024 * 1024 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1024 / 1024).toFixed(1) + ' MB'
export function lasted(ms: number): string {
  const s = Math.round(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60), d = Math.floor(h / 24)
  return ms < 1000 ? Math.round(ms) + ' ms' : s < 60 ? s + ' s' : m < 60 ? `${m} min ${s % 60} s` : h < 24 ? `${h} h ${m % 60} min` : `${d} d ${h % 24} h`
}
