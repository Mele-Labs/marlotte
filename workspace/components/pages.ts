import { escape as e, icon } from '../design/ui'
import { readBlock, type ListedPage, type PageList, type PageSaid, type PageTrouble, type PageVersion } from '../application/page-editor'
import { when } from './journal'

// The Pages list, the words for where a Page stands, and two versions side by side.
// Markup and copy only. A title or text is always escaped, never read as markup.
export const pagesRailHTML = icon('page') + '<span>Pages</span>'
export const backHTML = (label: string) => icon('back') + '<span>' + e(label) + '</span>'
const named = (title: string) => title.trim() || 'Untitled'

const trouble: Record<PageTrouble, string> = { unavailable: 'The Engine isn’t answering.', unsupported: 'This Engine is older than Pages needs.',
  refused: 'The Engine refused.' }
const refusals: Record<string, string> = { too_large: 'This Page is too long. Shorten it or split it in two.',
  bad_input: 'The Engine doesn’t accept this title or text.', not_found: 'The Engine no longer has this Page.' }
export function notSaved(said: Pick<PageSaid, 'state' | 'code' | 'pending'>): string {
  const { state, code = '' } = said
  const why = state === 'refused' ? refusals[code] ?? trouble.refused : state === 'unavailable' || state === 'unsupported' ? trouble[state] : ''
  if (said.pending) return ('Not confirmed as saved. ' + why).trim()
  return 'Not saved. ' + (state === 'unkept' ? 'Marlotte couldn’t keep a copy on this Mac first.' : why || 'Try again.')
}

// A draft still being written or saved, which the list on disk may not have yet.
export type HeldDraft = { id: string; page: string | null; title: string; note: string }
type ListRow = { title: string; note: string; page?: string; draft?: string; at: number }
export function pageRows(list: PageList, held: HeldDraft[]): ListRow[] {
  const here = new Set(held.map(h => h.id))
  const drafts: ListRow[] = [
    ...held.map(h => ({ title: h.title, note: h.note, draft: h.id, page: h.page ?? undefined, at: Infinity })),
    ...list.drafts.filter(d => !here.has(d.id)).map(d => ({ title: d.title, draft: d.id, page: d.page ?? undefined, at: d.at,
      note: d.pending ? 'Not confirmed as saved' : d.conflict ? 'Two versions to choose from' : 'Draft on this Mac' })),
  ]
  const covered = new Set(drafts.map(d => d.page))
  const saved = (list.pages ?? []).filter(p => !covered.has(p.page)).map((p: ListedPage): ListRow =>
    ({ title: p.title, note: 'Saved ' + when(p.saved_at), page: p.page, at: Date.parse(p.saved_at) }))
  return [...drafts, ...saved].sort((a, b) => b.at - a.at)
}
export function pageRowsHTML(rows: ListRow[]): string {
  return rows.map(r => `<li><button type="button" ${r.draft ? `data-draft="${e(r.draft)}"` : `data-page="${e(r.page!)}"`}>
    <strong>${e(named(r.title))}</strong><small>${e(r.note)}</small></button></li>`).join('')
}
// What the list can't show, or that there is nothing yet. Empty when the list is whole.
export function listTold(list: PageList | undefined, rows: number): string[] {
  if (!list) return ['Reading your Pages…']
  const n = list.unreadable
  return [
    list.state === 'ok' ? rows || n !== 0 ? '' : 'No Pages yet.' : trouble[list.state] + ' Saved Pages can’t be shown.',
    n === null ? 'Drafts on this Mac couldn’t be read.' : n === 1 ? 'A draft on this Mac couldn’t be read. Its file is still there, unchanged.'
      : n ? `${n} drafts on this Mac couldn’t be read. Their files are still there, unchanged.` : '',
  ].filter(Boolean)
}

function versionHTML(name: string, title: string, texts: readonly string[], action: string): string {
  return `<article><h2>${name}</h2>${action}<h3>${e(named(title))}</h3>${texts.map(readBlock).map(b =>
    `<p data-kind="${b.kind}">${b.kind === 'to-do' ? `<span role="img" aria-label="${b.done ? 'Done' : 'To do'}">${b.done ? '☑' : '☐'}</span> ` : ''}${e(b.text)}</p>`).join('')}</article>`
}
export function conflictHTML(id: string, title: string, texts: readonly string[], saved: PageVersion): string {
  return `<div data-page-versions><h1 tabindex="-1">Choose a version</h1>
    <p>This Page was saved somewhere else after you began. The version you don’t choose is kept as a draft on this Mac.</p>
    <div>${versionHTML('Your draft', title, texts, `<button type="button" data-page-save="${e(id)}" data-mine="true">Save my draft</button>`)}
    ${versionHTML('Saved version', saved.title, saved.paragraphs.map(p => p.text), '<button type="button" data-use-saved>Use the saved version</button>')}</div></div>`
}
