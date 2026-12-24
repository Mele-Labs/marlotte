import type { Arranged, PageChange, PagePlace } from '../application/page-editor'
import { matching, type Item } from '../components/palette'
import { placeId, placePagesHTML, type ListRow } from '../components/pages'
import { expand } from '../components/rail'
import { openRow, type PageStore } from './page-list'
import { palette } from './palette'

// Where a Page can go, named as he knows it. `ship` is the Ship's own name.
export type Places = { ship(): string; all(): Item[]; shown(): string; open(place: PagePlace): void }
export const samePlace = (a: PagePlace, b: PagePlace) => a.kind === b.kind && (a.kind === 'ship' || a.id === (b as { id: string }).id)
type Pages = Parameters<typeof openRow>[0] & { refresh(): Promise<void>; beneath?(): string | undefined; create(title?: string, source?: string, at?: PagePlace, from?: { label: string; run(): void }): unknown }

// Moving a Page to its Ship, a Mission or a Voyage, and archiving it, from its menu or by dragging.
// Every change can be undone. None of it is offered when the Engine can't hold it.
export function pagePlaces(root: HTMLElement, store: PageStore, pages: Pages, places: Places) {
  const nav = root.querySelector<HTMLElement>('nav')!
  const name = (p: PagePlace) => places.all().find(i => i.id === placeId(p))?.title ?? (p.kind === 'ship' ? places.ship() : p.kind === 'mission' ? 'a Mission' : 'a Voyage')

  // What just happened, with the way back. It waits while it is pointed at or holds the focus.
  const told = document.createElement('div')
  told.dataset.pageTold = ''
  told.hidden = true
  told.innerHTML = '<p role="status"></p><button type="button">Undo</button>'
  root.append(told)
  const said = told.querySelector('p')!, undo = told.querySelector('button')!
  let timer = 0, from: HTMLElement | undefined
  const settle = () => { clearTimeout(timer); timer = window.setTimeout(() => told.matches(':hover, :focus-within') ? settle() : close(), 10000) }
  function close() {
    clearTimeout(timer)
    const held = told.contains(document.activeElement)
    told.hidden = true
    if (held) (from?.isConnected ? from : root.querySelector<HTMLElement>('main h1'))?.focus({ preventScroll: true })
  }
  function tell(words: string, back?: () => void) {
    // The row that was pressed is gone with the Page, so the focus goes to the way back.
    const lost = !document.activeElement || document.activeElement === document.body
    told.hidden = false
    said.textContent = words
    undo.hidden = !back
    undo.onclick = () => { back?.() }
    if (back && lost) undo.focus({ preventScroll: true })
    settle()
  }
  told.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.stopPropagation(); close() } })

  const why = (state: Arranged['state']) => state === 'unknown' ? 'Not confirmed. See where the Page is before you try again.'
    : (state === 'unavailable' ? 'The Engine isn’t answering.' : state === 'unsupported' ? 'This Engine needs an update first.' : 'The Engine refused.') + ' Nothing changed.'
  const does = (r: ListRow, change: PageChange) => change.kind === 'move' ? `Moved to ${name(change.place)}` : change.kind === 'archive' ? 'Archived' : `Restored to ${name(r.place!)}`
  async function arrange(r: ListRow, change: PageChange, undoing = false) {
    const next = await store.port.arrange!(r.page!, r.number!, change).catch((): Arranged => ({ state: 'unknown' }))
    await Promise.all([store.refresh(), pages.refresh()])
    if (next.state !== 'arranged') {
      const now = next.arrangement
      return tell(now ? `This Page had just ${now.archived ? 'been archived' : 'been moved to ' + name(now.place)}. Nothing changed.` : why(next.state))
    }
    // It stays in sight: a folded Mission opens on what was just filed in it.
    const fold = nav.querySelector(`[data-filed][data-page="${CSS.escape(r.page!)}"]`)?.closest<HTMLElement>('[data-rail-mission][aria-expanded=false]')
    if (fold) expand(fold, true)
    const back: PageChange = change.kind === 'move' ? { kind: 'move', place: r.place! } : { kind: change.kind === 'archive' ? 'unarchive' : 'archive' }
    tell(undoing ? 'Undone' : does(r, change), undoing ? undefined : () => void arrange({ ...r, number: next.arrangement!.number }, back, true))
  }

  // Move to: the Ship, then its Missions and Voyages, found by name.
  let moving: ListRow | undefined
  const chooser = palette(root, {
    items: () => places.all().map(i => {
      const here = placeId(moving!.place!) === i.id
      return { ...i, ...(here && { note: 'It’s here now' }), run: () => { if (!here) void arrange(moving!, { kind: 'move', place: placeOf(i.id) }) } }
    }),
    groups: (all, query) => {
      const found = query.trim() ? matching(all, query) : all
      return found.length ? [{ name: 'Places', items: found }] : []
    },
    texts: () => [], read: async () => {}, gaps: () => [], blank: () => [],
  }, { id: 'move', label: 'Move to', placeholder: 'Move to a Mission or Voyage' })

  const find = (r: { draft?: string; page?: string }) => [...store.rows(), ...store.archived()].find(x => r.page ? x.page === r.page : x.draft === r.draft)
  function menu(named: { draft?: string; page?: string }, row: HTMLElement): [string, () => void][] {
    const r = store.places() ? find(named) : undefined
    if (!r?.page || r.number === undefined) return []
    from = row.matches('li[tabindex]') ? row : row.querySelector<HTMLElement>('button') ?? undefined
    if (r.archived) return [['Restore', () => void arrange(r, { kind: 'unarchive' })]]
    return [['Move to', () => { moving = r; chooser.open('', '', from) }], ['Archive', () => void arrange(r, { kind: 'archive' })]]
  }
  root.addEventListener('click', ev => {
    const page = (ev.target as Element).closest<HTMLElement>('button[data-restore]')?.dataset.restore, r = page && find({ page })
    if (r) void arrange(r, { kind: 'unarchive' })
  })

  // A Voyage's or a Mission's own Pages, where it has room for them.
  let hosts: HTMLElement[] = [], at: PagePlace = { kind: 'ship' }
  // Plans' Pages the list didn't have, each looked for once: another program can make one without this window being told.
  const sought = new Set<string>()
  const here = () => pages.beneath?.()
  const paint = () => hosts.forEach(paintOne)
  function paintOne(host: HTMLElement) {
    if (!host.isConnected) return
    host.hidden = !store.places()
    // The text being written under it is a Page of its own once it is saved. Then there is another to make.
    host.toggleAttribute('data-first', !!here() && !store.rows().some(r => r.page === here()))
    const html = host.hidden ? '' : placePagesHTML(store.rows().filter(r => (samePlace(r.place!, at) || !!r.page && r.page === host.dataset.planPage) && !(at.kind === 'voyage' && here() && [r.page, r.draft].includes(here()))), at.kind === 'voyage' && !here() ? 'No Pages in this Voyage yet.' : '')
    if (host.innerHTML === html) return
    const held = host.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined
    const again = held && (held.id ? '#' + held.id : held.dataset.page ? `[data-page="${held.dataset.page}"]` : 'button')
    host.innerHTML = html
    if (again) (host.querySelector<HTMLElement>(again) ?? host.querySelector('button'))?.focus({ preventScroll: true })
  }
  function fill(into: Iterable<HTMLElement>, place: PagePlace) {
    hosts = [...into]
    at = place
    for (const { dataset: { planPage: page } } of hosts) if (page && store.places() && !sought.has(page) && !find({ page })) {
      sought.add(page)
      void store.refresh()
    }
    for (const host of hosts) host.onclick = ev => {
      const b = (ev.target as Element).closest<HTMLElement>('button'), back = { label: name(place), run: () => places.open(place) }
      if (!b || b.dataset.pageActions !== undefined) return
      ev.stopPropagation()
      if (b.dataset.newPage !== undefined) void pages.create('', '', place, back)
      else if (b.dataset.page || b.dataset.draft) void openRow(pages, b.dataset, back)
    }
    paint()
  }
  store.listen(paint)

  // Dragging a Page's row onto a place in the sidebar.
  let held: ListRow | undefined, over: HTMLElement | undefined, unfold = 0
  function onto(ev: DragEvent): { row: HTMLElement; place: PagePlace } | undefined {
    let row = (ev.target as Element).closest<HTMLElement>('[role=treeitem], [data-rail-label]')
    // Over a Page that is filed somewhere, the place is the one it is filed in.
    const filed = row?.dataset.filed && placeOf(row.dataset.filed)
    if (filed && filed.kind !== 'ship') row = nav.querySelector<HTMLElement>(filed.kind === 'mission' ? `[data-rail-mission="${CSS.escape(filed.id)}"]` : filed.id === places.shown() ? '[data-journey-row]' : `[data-slug="${CSS.escape(filed.id)}"]`)
    if (!row || !held?.place) return
    const place: PagePlace | undefined = row.dataset.railMission ? { kind: 'mission', id: row.dataset.railMission }
      : row.dataset.slug ? { kind: 'voyage', id: row.dataset.slug } : row.hasAttribute('data-journey-row') && places.shown() ? { kind: 'voyage', id: places.shown() }
      : row.matches('[data-rail-page], [data-ship-pages]') || row.querySelector(':scope > #rail-pages') ? { kind: 'ship' } : undefined
    return place && !samePlace(place, held.place) ? { row, place } : undefined
  }
  function mark(row?: HTMLElement) {
    if (row === over) return
    over?.removeAttribute('data-drop')
    clearTimeout(unfold)
    over = row
    row?.setAttribute('data-drop', '')
    // A folded Mission opens under a Page held over it, to reach its Voyages.
    if (row?.getAttribute('aria-expanded') === 'false') unfold = window.setTimeout(() => expand(row, true), 600)
  }
  root.addEventListener('dragstart', ev => {
    const row = (ev.target as Element).closest?.<HTMLElement>('li[data-rail-page], [data-page-list] > li')
    if (!row || !store.places()) return
    const named = row.matches('[data-rail-page]') ? row : row.querySelector<HTMLElement>('[data-draft],[data-page]')!, r = find(named.dataset)
    if (!r?.page || r.number === undefined || r.archived) return ev.preventDefault()
    held = r
    ev.dataTransfer!.effectAllowed = 'move'
    ev.dataTransfer!.setData('text/plain', r.title)
    root.setAttribute('data-page-held', '')
  })
  root.addEventListener('dragover', ev => {
    const to = held && nav.contains(ev.target as Node) ? onto(ev) : undefined
    mark(to?.row)
    if (!to) return
    ev.preventDefault()
    ev.dataTransfer!.dropEffect = 'move'
  })
  nav.addEventListener('drop', ev => {
    const to = held && onto(ev)
    if (!to) return
    ev.preventDefault()
    void arrange(held!, { kind: 'move', place: to.place })
  })
  root.addEventListener('dragend', () => { mark(); held = undefined; root.removeAttribute('data-page-held') })
  return { menu, fill, paint, name }
}
const placeOf = (id: string): PagePlace => {
  const [kind, ...rest] = id.split(' ')
  return kind === 'ship' ? { kind } : { kind: kind as 'mission' | 'voyage', id: rest.join(' ') }
}
