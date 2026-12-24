import { escape as e, icon } from '../design/ui'
import { typeName, when } from './journal'
import { OLD } from './pages'
import { readBlock, type PageList, type PagesPort, type PageTrouble } from '../application/page-editor'

// Finding words inside the Ship's Pages, drafts and Voyage records, for the command palette.
// Matching and ranking only: the records arrive already read, checked and redacted by the host.
export type ShipRecord = { seq: number; type: string; title: string; recorded: string; replaced: boolean; by?: number; lines: string[]; evidence: string[] }
export type SearchedVoyage = { slug: string; title: string; status: string; state: 'whole' | 'partial' | 'changing' | 'conflicting' | 'unreadable'
  records: ShipRecord[]; held?: number; expected?: number }
export type ShipRecords = { state: 'ready'; read: string; voyages: SearchedVoyage[] } | { state: 'unreachable' | 'unavailable' | 'outdated' }
export type Found = ShipRecord & { slug: string; voyage: string; status: string; draft?: string }

// Folding can change a text's length, so each folded character keeps where it came from.
// A letter is folded with its accents, so however an accent was typed it reads the same.
export function folded(s: string): { text: string; at: number[] } {
  if (/^[ -~]*$/.test(s)) return { text: s.toLowerCase(), at: Array.from({ length: s.length + 1 }, (_, i) => i) }
  let text = '', from = 0
  const at: number[] = []
  for (const [c] of s.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const f = c.normalize('NFKD').toLowerCase()
    for (let i = 0; i < f.length; i++) at.push(from)
    text += f
    from += c.length
  }
  at.push(from)
  return { text, at }
}
// The same text without the places, which is much quicker over a whole Page. A capital sigma
// is the one letter whose small form depends on its neighbours.
export const fold = (s: string) => s.normalize('NFKD').replace(/Σ/g, 'σ').toLowerCase()
export const words = (query: string) => [...new Set(fold(query).split(/\s+/).filter(Boolean))]

type Row = Found & { titled: string; body: string; source: string }
type Match = Row & { rank: number }
export function rows(voyages: SearchedVoyage[]): Row[] {
  return voyages.flatMap(v => v.records.map(r => ({ ...r, slug: v.slug, voyage: v.title, status: v.status,
    titled: fold(r.title), body: fold([...r.lines, ...r.evidence, typeName(r.type)].join('\n')), source: fold(v.title) })))
}

// A Page is one more result, under its own title and no Voyage's. A draft's own text stands
// for the Page it changes, so what the owner just wrote is what is found.
export function pageRow(p: { page: string; title: string; revision: number; saved_at: string; draft?: string }, paragraphs: readonly string[]): Row {
  const lines = paragraphs.map(text => readBlock(text).text)
  return { seq: p.revision, type: 'page', title: p.title, recorded: p.saved_at, replaced: false, lines, evidence: [], draft: p.draft,
    slug: p.page, voyage: '', status: '', titled: fold(p.title), body: fold(lines.join('\n')), source: '' }
}
export type FoundPages = { state: 'ok' | PageTrouble; unread: number; rows: Row[]; list: PageList }
// Every Page as it reads now. Each revision and each draft is read and prepared once, one Page
// at a time as its text arrives, so typing is never held up.
export function pageReader({ list, read, draft }: Pick<PagesPort, 'list' | 'read' | 'draft'>): () => Promise<FoundPages> {
  let known = new Map<string, Row>()
  return async () => {
    const listed = await list(), next = new Map<string, Row>(), covered = new Set(listed.drafts.map(d => d.page))
    const queue = [
      ...listed.drafts.map(d => ({ name: d.id + ':' + d.at, get: async () => {
        const said = await draft(d.id)
        return said.state === 'ok' ? pageRow({ page: d.page ?? d.id, title: d.title, revision: 0, saved_at: new Date(d.at).toISOString(), draft: d.id }, said.draft.parts.map(q => q.text)) : undefined
      } })),
      ...(listed.pages ?? []).filter(p => !covered.has(p.page) && !p.archived).map(p => ({ name: p.page + ':' + p.revision, get: async () => {
        const said = await read(p.page, p.revision)
        return said.state === 'ok' ? pageRow(p, said.version.paragraphs.map(q => q.text)) : undefined
      } }))]
    const all = queue.length
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let p; (p = queue.shift());) {
        const row = known.get(p.name) ?? await p.get().catch(() => undefined)
        if (row) next.set(p.name, row)
      }
    }))
    // What was read stays known while the Engine can't list it.
    known = listed.state === 'ok' ? next : new Map([...known, ...next])
    return { state: listed.state, unread: all - next.size, rows: [...next.values()], list: listed }
  }
}

// Every word has to be somewhere in the record or its Voyage's title. What still stands
// comes before what was replaced. In each, a title match comes first, then the record's
// own words, then those that lean on the Voyage's title, least first; the newest first.
export function search(all: Row[], query: string): Match[] {
  const terms = words(query)
  const rank = (r: Row) => terms.every(t => r.titled.includes(t)) ? 0 : 1 + terms.filter(t => !r.titled.includes(t) && !r.body.includes(t)).length
  return all.filter(r => terms.every(t => r.titled.includes(t) || r.body.includes(t) || r.source.includes(t)))
    .map(r => ({ ...r, rank: rank(r), at: Date.parse(r.recorded) }))
    .sort((a, b) => +a.replaced - +b.replaced || a.rank - b.rank || b.at - a.at || b.seq - a.seq)
}

// A replaced record gives way to the one that replaced it, when that is here too and matches
// at least as well.
export function listed(matched: Match[]): Match[] {
  const here = new Map(matched.map(r => [key(r), r.rank]))
  return matched.filter(r => r.by === undefined || !(here.get(key({ slug: r.slug, seq: r.by }))! <= r.rank))
}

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
  let best = lines[0], most = -1
  for (const l of lines) { const n = score(l); if (n > most) { best = l; most = n } }
  const { text, at } = folded(best)
  const first = Math.min(...terms.map(t => text.indexOf(t)).filter(i => i >= 0))
  // Only two lines show, so a match further in brings the cut with it.
  let from = Number.isFinite(first) && first > 60 ? at[first - 40] : 0
  const space = best.indexOf(' ', from)
  if (from && space >= 0 && space < at[first]) from = space + 1
  let to = Math.min(best.length, from + LONG)
  if (to < best.length) to = Math.max(best.lastIndexOf(' ', to), from + LONG / 2)
  return (from ? '… ' : '') + best.slice(from, to) + (to < best.length ? ' …' : '')
}

export const key = (r: { slug: string; seq: number }) => r.slug + '#' + r.seq
const names = (vs: SearchedVoyage[]) => vs.map(v => '“' + v.title + '”').join(', ')
const failure = { unreachable: 'The Engine isn’t answering.', unavailable: 'Marlotte couldn’t read the Ship’s records.',
  outdated: 'This Engine is too old to search Voyages.' }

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

export function pageGaps(found?: FoundPages): string[] {
  if (!found || (found.state === 'ok' && !found.unread)) return []
  return [found.state === 'ok' ? found.unread === 1 ? 'One Page couldn’t be read, so it isn’t in these results.' : `${found.unread.toLocaleString()} Pages couldn’t be read, so they aren’t in these results.`
    : found.state === 'unsupported' ? OLD + ', so they aren’t in these results.' : 'Saved Pages couldn’t be read, so they aren’t in these results.']
}

// A record opened from Search, on its Voyage's page. `full` shows the record itself, for a
// page that has no place of its own for it.
export function foundHTML(r: Found, full: boolean): string {
  return `<div data-found-bar><button type="button" data-back id="found-back">${icon('back')}<span>Back to search</span></button></div>
    ${full ? `<section data-found aria-labelledby="found-title"><h2 id="found-title" tabindex="-1">${e(r.title)}</h2>
      <small>${e(typeName(r.type))} · ${e(when(r.recorded))}${r.replaced ? ' · Replaced later' : ''}</small>
      ${r.lines.map(l => `<p>${e(l)}</p>`).join('')}
      ${r.evidence.length ? `<small>${r.evidence.map(e).join(' · ')}</small>` : ''}</section>` : ''}`
}

export const findHTML = icon('search') + '<span>Search</span><kbd data-hint aria-hidden="true">⌘K</kbd>'
