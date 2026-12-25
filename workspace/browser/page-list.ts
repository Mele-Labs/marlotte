import { groups, openMenu, type MenuItem } from './menu'
import { released } from './released'
import { wordsOf } from './things'
import type { ListedPage, PageList, PagesPort } from '../application/page-editor'
import { pageName, pageRows, placeId, RAIL_PAGES, railPageHTML, type HeldDraft, type ListRow } from '../components/pages'
import { expand, railHeadHTML, rove } from '../components/rail'

// A group's name in the sidebar, with the + that adds to it.
export function railHead(...what: Parameters<typeof railHeadHTML>): HTMLLIElement {
  const li = document.createElement('li')
  li.setAttribute('role', 'none')
  li.dataset.railLabel = ''
  li.innerHTML = railHeadHTML(...what)
  return li
}

// The Ship's Pages as listed now, read once for the sidebar, Home and the palette. `port` is the
// host's own, and tells this list when a draft or a Page changed.
export type PageStore = ReturnType<typeof pageStore>
export function pageStore(host: PagesPort) {
  let list: PageList | undefined, asking = 0
  const told = new Set<(list: PageList) => void>()
  async function refresh() {
    const mine = ++asking
    const next = await host.list().catch((): PageList => ({ state: 'unavailable', drafts: [], unreadable: null }))
    // New rows push the ones below them out from under a press.
    await released()
    if (mine !== asking) return
    list = next
    for (const tell of told) tell(next)
  }
  const then = <A extends unknown[], R>(run: (...a: A) => Promise<R>, changes: (...a: A) => boolean = () => true) => (...a: A) => {
    const said = run(...a)
    if (changes(...a)) void said.finally(() => void refresh()).catch(() => {})
    return said
  }
  // A draft is kept every second while he writes. Only a new title changes a row.
  const titles = new Map<string, string>()
  const port: PagesPort = { ...host, discard: then(host.discard), useSaved: then(host.useSaved), save: then(host.save),
    keep: then(host.keep, draft => titles.get(draft.id) !== draft.title && !!titles.set(draft.id, draft.title)) }
  // The editor asks for newer Pages for every list. This one asks only for a list it doesn't have.
  window.addEventListener('focus', () => { if (list?.state !== 'ok') void refresh() })
  function hear(pages: ListedPage[]) {
    if (list?.state !== 'ok') return void refresh()
    if (JSON.stringify(list.pages) === JSON.stringify(pages)) return
    list = { ...list, pages }
    for (const tell of told) tell(list)
  }
  // What the editor still holds, which knows best how its own Pages stand.
  let held: () => HeldDraft[] = () => []
  const all = () => pageRows(list ?? { state: 'ok', drafts: [], unreadable: 0 }, held())
  return { port, refresh, hear, rows: () => all().filter(r => !r.archived), archived: () => all().filter(r => r.archived),
    // Whether the Engine can hold where a Page belongs.
    places: () => !!list?.places,
    hold(from: () => HeldDraft[]) { held = from },
    listen(tell: (list: PageList) => void) { told.add(tell); if (list) tell(list); return () => void told.delete(tell) } }
}

type Back = { label: string; run(): void }
type Pages = { at(): { id: string; page: string | null } | undefined; openPage(page: string, from?: Back): unknown; openDraft(id: string, from?: Back): unknown }
export const openRow = (pages: Pages, r: Pick<ListRow, 'draft' | 'page'>, from?: Back) => r.draft ? pages.openDraft(r.draft, from) : pages.openPage(r.page!, from)

// The sidebar's Pages: the latest few of the Ship's own, each a press away, then the way to them all.
// A Mission's or a Voyage's are listed under it, by the rail that lists those: `filed` gives a place's
// rows, and `changed` says that one of them came, went or moved.
export function railPages(root: HTMLElement, tree: HTMLElement, store: PageStore, pages: Pages, changed: () => void, few: () => number = () => RAIL_PAGES) {
  const all = tree.querySelector<HTMLElement>('[data-ship-pages]')!, pane = root.querySelector<HTMLElement>('main > .pages')!
  const head = railHead('rail-pages', 'Pages', 'page', 'New Page')
  tree.append(head, all)
  const rows = new Map<string, HTMLElement>()
  let under = new Map<string, HTMLElement[]>(), was = ''
  function paint() {
    const here = pane.hidden ? undefined : pages.at()
    const list = store.rows(), by = new Map<string, ListRow[]>(), kept = new Set<string>()
    for (const r of list) { const at = r.place ? placeId(r.place) : 'ship'; by.set(at, [...by.get(at) ?? [], r]) }
    // The Page being read keeps a row, however old it is.
    const open = here && list.find(r => (r.draft && r.draft === here.id) || (r.page && r.page === here.page))
    const latest = (at: string) => { const all = by.get(at) ?? [], first = all.slice(0, at === 'ship' ? few() : RAIL_PAGES); return open && all.includes(open) && !first.includes(open) ? [...first, open] : first }
    const row = (r: ListRow, at: string) => {
      // A draft and the Page it becomes keep one row.
      const id = pageName(r), html = railPageHTML(r)
      kept.add(id)
      let li = rows.get(id)
      if (!li) {
        li = document.createElement('li')
        li.className = 'nav'
        li.tabIndex = -1
        li.setAttribute('role', 'treeitem')
        li.dataset.railPage = ''
        if (r.draft) li.dataset.draft = r.draft
        if (r.page) li.dataset.page = r.page
        li.onclick = () => void openRow(pages, r)
        rows.set(id, li)
      }
      // To file it, where the Engine can, or to pin it.
      li.draggable = !!r.page
      if (at === 'ship') { li.setAttribute('aria-describedby', 'rail-pages'); delete li.dataset.filed; li.removeAttribute('aria-level') }
      else { li.removeAttribute('aria-describedby'); li.dataset.filed = at }
      if (li.innerHTML !== html) li.innerHTML = html
      if (r === open) li.setAttribute('aria-current', 'page')
      else li.removeAttribute('aria-current')
      return li
    }
    let after: Element = head
    for (const r of latest('ship')) {
      const li = row(r, 'ship')
      if (after.nextElementSibling !== li) after.after(li)
      after = li
    }
    under = new Map([...by.keys()].filter(at => at !== 'ship').map(at => [at, latest(at).map(r => row(r, at))]))
    for (const [id, li] of rows) if (!kept.has(id)) { li.remove(); rows.delete(id) }
    if (after.nextElementSibling !== all) after.after(all)
    const now = JSON.stringify([[...under].map(([at, all]) => [at, all.map(li => li.dataset.page ?? li.dataset.draft)]), open && pageName(open)])
    if (now !== was) {
      const before = was
      was = now
      changed()
      // A Page newly opened is never folded away in its Mission.
      const fold = open && JSON.parse(before || '[]')[1] !== pageName(open) && rows.get(pageName(open))?.closest<HTMLElement>('[data-rail-mission][aria-expanded=false]')
      if (fold) expand(fold, true)
    }
    if (open || pane.hidden || pane.dataset.under) all.removeAttribute('aria-current')
    else all.setAttribute('aria-current', 'page')
    rove(tree)
  }
  store.listen(paint)
  new MutationObserver(paint).observe(pane, { childList: true, attributes: true, attributeFilter: ['hidden'] })
  paint()
  return { paint, filed: (at: string) => under.get(at) ?? [] }
}

// A Page row's menu, from its button or a right click, wherever the row is.
export function pageMenu(root: HTMLElement, does: { items(r: Pick<ListRow, 'draft' | 'page'>, row?: HTMLElement): MenuItem[][]; rest?(row: HTMLElement): MenuItem[][] }) {
  function show(row: HTMLElement, x: number, y: number, how: { keys?: boolean; top?: number } = {}) {
    const named = row.matches('[data-rail-page]') ? row : row.querySelector<HTMLElement>('[data-draft],[data-page]')!
    const name = wordsOf(row.querySelector('strong,[data-title]')) || 'this Page'
    openMenu(root, 'Actions for ' + name, groups(...does.items({ draft: named.dataset.draft, page: named.dataset.page }, row), ...does.rest?.(row) ?? []), { x, y, top: how.top }, { head: name, keys: how.keys })
  }
  const rowOf = (ev: Event) => (ev.target as Element).closest?.<HTMLElement>('li[data-rail-page], [data-page-list] > li')
  // Taken first, so the row's own press and the sidebar's never see it.
  root.addEventListener('click', ev => {
    const more = (ev.target as Element).closest<HTMLElement>('[data-page-actions]'), row = more && rowOf(ev)
    if (!row) return
    ev.stopPropagation()
    const at = more.getBoundingClientRect()
    show(row, at.left, at.bottom, { keys: !ev.detail, top: at.top })
  }, true)
  root.addEventListener('contextmenu', ev => {
    const row = rowOf(ev)
    if (!row) return
    ev.preventDefault()
    show(row, ev.clientX, ev.clientY)
  }, true)
  root.addEventListener('keydown', ev => {
    const row = (ev.key === 'ContextMenu' || (ev.key === 'F10' && ev.shiftKey)) && rowOf(ev)
    if (!row) return
    ev.preventDefault()
    ev.stopImmediatePropagation()
    const at = row.getBoundingClientRect()
    show(row, at.left, at.bottom, { keys: true, top: at.top })
  }, true)
}

// What is asked of a Page in a list is done once it is open, and only on the one asked for: it may not have opened, if they went elsewhere.
export function onPage(root: HTMLElement, own: Pages) {
  const there = (r: { draft?: string; page?: string }) => { const at = own.at(); return !!at && (r.page ? at.page === r.page : at.id === r.draft) }
  return {
    rename: (r: { draft?: string; page?: string }) => void Promise.resolve(openRow(own, r)).then(() => there(r) && root.querySelector<HTMLTextAreaElement>('.pages [aria-label="Page title"]')?.select()),
    // The draft opens, and its own Discard draft asks first.
    discard: (id: string) => void Promise.resolve(own.openDraft(id)).then(() => there({ draft: id }) && root.querySelector<HTMLButtonElement>('.pages [data-discard-draft]')?.click()),
  }
}
