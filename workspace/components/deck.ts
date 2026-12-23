import type { JournalView } from './journal'

type Ready = Extract<JournalView, { state: 'ready' }>
type Step = Ready['steps'][number]
type Source = { level?: string | null; by?: string; agent?: boolean; at?: string }
type Ref = { hash?: string }
export type DeckKey = { step?: string; role?: string; decision?: string; kind: string }
type Row = [string, string]

const statusText = new Map([['waiting', 'Not started'], ['queued', 'Queued'], ['running', 'In progress'], ['done', 'Done'], ['failed', 'Failed'], ['held', 'On hold']])
const voyageText = new Map([['open', 'Open'], ['held', 'On hold'], ['done', 'Done'], ['archived', 'Archived']])

const status = (s: string) => statusText.get(s) ?? `Unknown (${s})`

function source(s: Source): string {
  const parts = [s.level ?? 'unknown level']
  if (s.by) parts.push(`by ${s.by}`)
  if (s.agent) parts.push('agent')
  if (s.at) parts.push(s.at)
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
  rows.push(['Role', step.role ?? 'Not recorded'], ['Step source', source(step)])
  if (step.checkHistoryUnavailable) rows.push(['Check history', 'Unavailable'])
  const a = step.assignment
  if (!a) { rows.push(['Assignment', 'None']); return }
  const holder = [a.holder.role, a.holder.alias, a.holder.provider].filter(Boolean).join(', ')
  rows.push(['Assignment', a.entry], ['Holder', holder], ['Assignment source', source(a)])
  if (a.step !== step.id) rows.push(['Assignment step', `Mismatch (${a.step})`])
  if (a.changed) rows.push(['Assignment state', 'Stale: changed since recorded'])
  if (a.unknown) rows.push(['Assignment state', 'Stale: outcome unknown'])
  if (a.failed) rows.push(['Failure', `Reported by ${a.failed.ranBy}${a.failed.other ? ' on another assignment' : ''}, ${source(a.failed)}`])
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
    const by = [...new Set(checks.map(c => c.ranBy))].join(', ')
    rows.push(['Verification', `${checks.length} checks, ${passed} passed, ${checks.length - passed} failed, ${indep} independent`], ['Checked by', by])
  } else rows.push(['Verification', 'No checks'])
  rows.push(['Accepted', a.accepted ? `By ${a.accepted.acceptedBy}, ${source(a.accepted)}` : 'Not accepted'])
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
      ['Waiting on', d.waiting ?? 'Not recorded'], ['Decision source', source(d)])
  }
  if (key.role !== undefined && !key.step) {
    const mine = v.steps.filter((s: Step) => s.role === key.role || s.assignment?.holder.role === key.role)
    if (!mine.length) rows.push(['Role', `Missing (${key.role})`])
    else rows.push(['Role', key.role], ['Steps', `${mine.length}: ${mine.map(s => `${s.title} (${status(s.status)})`).join('; ')}`])
  }
  return rows
}
