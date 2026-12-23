import { escape as e, icon } from '../design/ui'
import { when } from './journal'

// Search across every Voyage of the Ship. Matching, ranking and markup only: the
// records arrive already read, checked and redacted by the desktop host.
export type ShipRecord = { seq: number; type: string; title: string; recorded: string; replaced: boolean; lines: string[]; evidence: string[] }
export type SearchedVoyage = { slug: string; title: string; status: string; state: 'whole' | 'partial' | 'changing' | 'conflicting' | 'unreadable'
  records: ShipRecord[]; held?: number; expected?: number }
export type ShipRecords = { state: 'ready'; read: string; voyages: SearchedVoyage[] } | { state: 'unreachable' | 'unavailable' | 'outdated' }
export type Found = ShipRecord & { slug: string; voyage: string; status: string }

const NAMES: Record<string, string> = { decision: 'Decision', plan: 'Plan', assignment: 'Assignment', result: 'Result',
  acceptance: 'Acceptance', evidence: 'Evidence', voyage: 'Voyage', handoff: 'Handoff' }
export const FILTERS: [string, string][] = [['all', 'All'], ['decision', 'Decisions'], ['plan', 'Plans'], ['assignment', 'Assignments'],
  ['result', 'Results'], ['acceptance', 'Acceptances'], ['evidence', 'Evidence']]
export const PAGE = 100

// Folding can change a text's length, so each folded character keeps where it came from.
function folded(s: string): { text: string; at: number[] } {
  let text = '', from = 0
  const at: number[] = []
  for (const c of s) {
    const f = c.normalize('NFKC').toLowerCase()
    for (let i = 0; i < f.length; i++) at.push(from)
    text += f
    from += c.length
  }
  at.push(from)
  return { text, at }
}
const fold = (s: string) => folded(s).text
export const words = (query: string) => [...new Set(fold(query).split(/\s+/).filter(Boolean))]

type Row = Found & { titled: string; body: string; source: string }
export function rows(voyages: SearchedVoyage[]): Row[] {
  return voyages.flatMap(v => v.records.map(r => ({ ...r, slug: v.slug, voyage: v.title, status: v.status,
    titled: fold(r.title), body: fold([...r.lines, ...r.evidence, NAMES[r.type] ?? ''].join('\n')), source: fold(v.title) })))
}

// Every word has to be somewhere in the record or its Voyage's title. A title match
// comes first, then the record's own words, then the Voyage's; the newest first in each.
export function search(all: Row[], query: string): Row[] {
  const terms = words(query)
  const rank = (r: Row) => terms.every(t => r.titled.includes(t)) ? 0 : terms.every(t => r.titled.includes(t) || r.body.includes(t)) ? 1 : 2
  return all.filter(r => terms.every(t => r.titled.includes(t) || r.body.includes(t) || r.source.includes(t)))
    .map(r => ({ r, rank: rank(r), at: Date.parse(r.recorded) }))
    .sort((a, b) => a.rank - b.rank || b.at - a.at || b.r.seq - a.r.seq).map(x => x.r)
}
// Evidence is a check, or any record that names a file or a pull request.
export const isOf = (r: ShipRecord, type: string) => type === 'all' || r.type === type || (type === 'evidence' && r.evidence.length > 0)

export function marked(s: string, terms: string[]): string {
  const { text, at } = folded(s)
  const spans: [number, number][] = []
  for (const t of terms) for (let i = text.indexOf(t); i >= 0; i = text.indexOf(t, i + t.length))
    // A match that ends inside one character takes the whole character.
    spans.push([at[i], at.find((n, j) => j >= i + t.length && n > at[i + t.length - 1])!])
  spans.sort((a, b) => a[0] - b[0])
  let html = '', end = 0
  for (const [from, to] of spans) {
    if (to <= end) continue
    const start = Math.max(from, end)
    html += e(s.slice(end, start)) + '<mark>' + e(s.slice(start, to)) + '</mark>'
    end = to
  }
  return html + e(s.slice(end))
}

const LONG = 220
// The part of the record that matched: the line with the most of the words, cut around the first.
export function passage(r: ShipRecord, terms: string[]): string {
  const lines = r.lines.map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
  if (!lines.length) return ''
  const score = (l: string) => { const f = fold(l); return terms.filter(t => f.includes(t)).length }
  const best = lines.reduce((a, b) => score(b) > score(a) ? b : a)
  if (best.length <= LONG) return best
  const { text, at } = folded(best)
  const first = Math.min(...terms.map(t => text.indexOf(t)).filter(i => i >= 0))
  let from = Number.isFinite(first) ? Math.max(0, at[first] - 60) : 0
  if (from) from = best.indexOf(' ', from) + 1 || from
  let to = Math.min(best.length, from + LONG)
  if (to < best.length) to = Math.max(best.lastIndexOf(' ', to), from + LONG / 2)
  return (from ? '… ' : '') + best.slice(from, to) + (to < best.length ? ' …' : '')
}

export const key = (r: { slug: string; seq: number }) => r.slug + '#' + r.seq
export function resultHTML(r: Found, terms: string[]): string {
  const text = passage(r, terms)
  return `<li><button type="button" data-voyage-row data-slug="${e(r.slug)}" data-found-key="${e(key(r))}">
    <small>${e(NAMES[r.type] ?? 'Record')} · ${e(when(r.recorded))}${r.replaced ? ' · Replaced later' : ''}</small>
    <strong>${marked(r.title, terms)}</strong>
    ${text ? `<span data-passage>${marked(text, terms)}</span>` : ''}
    ${r.evidence.length ? `<small>${marked(r.evidence.join(' · '), terms)}</small>` : ''}
    <small data-source>${icon('voyage')}${marked(r.voyage, terms)}</small></button></li>`
}

const names = (vs: SearchedVoyage[]) => vs.map(v => '“' + v.title + '”').join(', ')
const failure = { unreachable: 'The Engine isn’t answering.', unavailable: 'Marlotte couldn’t read the Ship’s records.',
  outdated: 'This Engine is older than Search needs.' }

// What is missing from the results, in words. Empty only when every Voyage was read whole.
export function gaps(voyages: SearchedVoyage[], failed?: keyof typeof failure, read?: string): string[] {
  const of = (state: SearchedVoyage['state']) => voyages.filter(v => v.state === state)
  return [
    failed ? failure[failed] + (read ? ' These records were read at ' + when(read) + '.' : '') : '',
    of('unreadable').length ? 'Couldn’t read ' + names(of('unreadable')) + (of('unreadable').length > 1 ? '. Their' : '. Its') + ' records aren’t in these results.' : '',
    ...of('partial').map(v => `Only ${v.held!.toLocaleString()} of ${v.expected!.toLocaleString()} records were read from ${names([v])}.`),
    of('changing').length ? names(of('changing')) + ' changed while being read. Newer records may be missing.' : '',
    of('conflicting').length ? 'Some records in ' + names(of('conflicting')) + ' disagree with each other.' : '',
  ].filter(Boolean)
}

export function countText(shown: number, total: number, query: string, type: string, whole: boolean): string {
  const kind = FILTERS.find(f => f[0] === type)![1].toLowerCase()
  const what = (n: number) => type === 'all' ? n === 1 ? 'record' : 'records' : n === 1 && type !== 'evidence' ? kind.replace(/s$/, '') : type === 'evidence' ? n === 1 ? 'record with evidence' : 'records with evidence' : kind
  const where = whole ? '' : ' in what could be read'
  if (!total) return whole ? 'Nothing is recorded in this Ship yet.' : 'No records to search.'
  if (!shown) return `No ${what(2)}${query.trim() ? ` match “${query.trim()}”` : ''}${where}.`
  return `${shown.toLocaleString()} ${what(shown)}${where}`
}

// A record opened from Search, on its Voyage's page. `full` shows the record itself, for a
// page that has no place of its own for it.
export function foundHTML(r: Found, full: boolean): string {
  return `<button type="button" data-back id="found-back">${icon('back')}<span>Back to Search</span></button>
    ${full ? `<section data-found aria-labelledby="found-title"><h2 id="found-title" tabindex="-1">${e(r.title)}</h2>
      <small>${e(NAMES[r.type] ?? 'Record')} · ${e(when(r.recorded))}${r.replaced ? ' · Replaced later' : ''}</small>
      ${r.lines.map(l => `<p>${e(l)}</p>`).join('')}
      ${r.evidence.length ? `<small>${r.evidence.map(e).join(' · ')}</small>` : ''}</section>` : ''}`
}
