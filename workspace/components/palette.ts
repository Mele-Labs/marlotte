import { escape as e, icon, type Icon } from '../design/ui'
import { ago } from './journal'
import { pageLine, pageWhen, type ListRow } from './pages'
import { typeName } from './journal'
import { fold, marked, passage, words, type Found } from './ship-search'

// The command palette's rows: what they say, which match and in what order. Markup and matching only.
export type Item = {
  id: string; title: string; icon: Icon
  // A Voyage's own state in place of the icon.
  mark?: string
  // What it is or where it is, on the right; its keys instead, for a command that has some.
  note?: string; keys?: string
  command?: boolean
  // Other words it answers to, and when it last changed.
  also?: string; at?: number
  page?: ListRow; voyage?: string; record?: Found
  run(): void }
export type Group = { name: string; items: Item[] }

// 0 when the title starts with what was typed, 1 when each word starts one of its words, 2 when
// they are only in it, 3 when another of its words is needed.
function score(item: Item, query: string, terms: string[]): number | undefined {
  const title = fold(item.title), all = title + ' ' + fold(item.also ?? '')
  if (!terms.every(t => all.includes(t))) return
  if (title.startsWith(fold(query).trim())) return 0
  const starts = title.split(/[^\p{L}\p{N}]+/u)
  return terms.every(t => starts.some(w => w.startsWith(t))) ? 1 : terms.every(t => title.includes(t)) ? 2 : 3
}
export function matching(items: Item[], query: string): Item[] {
  const terms = words(query)
  return items.flatMap(item => { const n = score(item, query, terms); return n === undefined ? [] : [{ item, n }] })
    .sort((a, b) => a.n - b.n || (b.item.at ?? 0) - (a.item.at ?? 0)).map(x => x.item)
}

// What to show for what was typed: before anything is, the recent things and then the commands.
export function groups(items: Item[], texts: Item[], query: string, recent: (id: string) => number): Group[] {
  const things = items.filter(i => !i.command), commands = items.filter(i => i.command)
  if (!query.trim()) return shown([
    { name: 'Recent', items: things.filter(i => i.at !== undefined || recent(i.id)).sort((a, b) => recent(b.id) - recent(a.id) || (b.at ?? 0) - (a.at ?? 0)).slice(0, 6) },
    { name: 'Commands', items: commands }])
  const go = { name: 'Go to', items: matching(things, query).slice(0, 8) }, act = { name: 'Commands', items: matching(commands, query).slice(0, 6) }
  const terms = words(query), best = (g: Group) => g.items.length ? score(g.items[0], query, terms)! : 9
  return shown([...best(act) < best(go) ? [act, go] : [go, act], { name: 'In the text', items: texts }])
}
const shown = (all: Group[]) => all.filter(g => g.items.length)

function itemHTML(item: Item, query: string, at: string): string {
  const terms = words(query), title = marked(item.title.trim() || 'Untitled', terms)
  const text = item.record && passage(item.record, terms)
  const where = item.record && !item.page ? [typeName(item.record.type), item.record.voyage, ago(Date.parse(item.record.recorded))].filter(Boolean).join(' · ') : ''
  const line = item.page ? pageLine(item.page, title) : `${item.mark ?? icon(item.icon)}<strong>${title}</strong>`
  // A Voyage opens only from a real press of its own button (preload.cjs).
  return `<button type="button" role="option" tabindex="-1" id="${at}" data-item="${e(item.id)}"${item.voyage ? ` data-voyage-row data-slug="${e(item.voyage)}"` : ''}${item.page?.page ? ` data-page="${e(item.page.page)}"` : item.page?.draft ? ` data-draft="${e(item.page.draft)}"` : ''} aria-selected="false">${line}
    ${item.keys ? `<kbd>${e(item.keys)}</kbd>` : item.page && !text ? pageWhen(item.page) : where || item.note ? `<small>${e(where || item.note!)}</small>` : ''}
    ${text ? `<span data-passage>${marked(text, terms)}</span>` : ''}</button>`
}
export const paletteHTML = ({ id, label, placeholder }: { id: string; label: string; placeholder: string }) => `<label>${icon('search')}<input id="${id}-field" type="text" role="combobox" aria-expanded="true" aria-controls="${id}-list" aria-autocomplete="list"
  aria-label="${label}" placeholder="${placeholder}" autocomplete="off" spellcheck="false" maxlength="160"></label>
  <div id="${id}-list" role="listbox" aria-label="Results"></div><p role="status" data-told></p>`
export function groupsHTML(all: Group[], query: string, id = 'palette'): string {
  let at = 0
  return all.map((g, i) => `<div role="group" aria-labelledby="${id}-group-${i}"><h3 id="${id}-group-${i}">${g.name}</h3>${g.items.map(item => itemHTML(item, query, id + '-' + at++)).join('')}</div>`).join('')
}
