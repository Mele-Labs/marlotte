import { released } from './released'
import { groups, groupsHTML, paletteHTML, type Group, type Item } from '../components/palette'

const LIMIT = 40
// ⌘K: one field that goes anywhere in the Ship, runs a command, or finds words in what was written.
// `items` is what can be named, `texts` where words are found, and `read` refreshes both.
// `gaps` says what could not be read, in words.
export function palette(root: HTMLElement, from: { items(): Item[]; texts(query: string): Item[]; read(): Promise<void>; gaps(): string[]; blank(query: string): Item[]; groups?(items: Item[], query: string): Group[] },
  as = { id: 'palette', label: 'Search and commands', placeholder: 'Search, go to, or run a command' }) {
  const box = document.createElement('dialog')
  box.dataset.palette = ''
  box.setAttribute('aria-label', as.label)
  box.innerHTML = paletteHTML(as)
  root.append(box)
  const field = box.querySelector('input')!, list = box.querySelector<HTMLElement>('[role=listbox]')!, told = box.querySelector<HTMLElement>('[data-told]')!
  let shown: Item[] = [], active = '', drawn = '', reading = 0, waiting = false
  const visited = new Map<string, number>()
  const options = () => [...list.querySelectorAll<HTMLElement>('[role=option]')]

  function mark(id: string, reveal = false) {
    const all = options(), at = Math.max(0, all.findIndex(o => o.dataset.item === id))
    all.forEach((o, i) => o.setAttribute('aria-selected', String(i === at)))
    active = all[at]?.dataset.item ?? ''
    if (all[at]) field.setAttribute('aria-activedescendant', all[at].id)
    else field.removeAttribute('aria-activedescendant')
    // The first row brings its heading with it.
    if (reveal && at === 0) list.scrollTop = 0
    else if (reveal) all[at]?.scrollIntoView({ block: 'nearest' })
  }
  function draw(keep = '') {
    const query = field.value, found = query.trim() ? from.texts(query) : []
    let all = from.groups ? from.groups(from.items(), query) : groups(from.items(), found.slice(0, LIMIT), query, id => visited.get(id) ?? 0)
    const none = !all.length
    const blank = none && !waiting ? from.blank(query.trim()) : []
    if (blank.length) all = [{ name: 'Commands', items: blank }]
    shown = all.flatMap(g => g.items)
    const html = groupsHTML(all, query, as.id)
    if (html !== drawn) drawn = list.innerHTML = html
    mark(keep)
    const said = [none ? waiting ? 'Looking…' : `Nothing matches “${query.trim()}”.` : found.length > LIMIT ? `${LIMIT} of ${found.length.toLocaleString()} places in the text. Add a word to narrow it.` : '', ...from.gaps()].filter(Boolean).join(' ')
    if (told.textContent !== said) told.textContent = said
  }
  async function refresh() {
    const mine = ++reading
    waiting = true
    await from.read().catch(() => {}).finally(released)
    if (mine !== reading) return
    waiting = false
    if (box.open) draw(active)
  }

  // Where the owner was: closing gives the caret and the selection back as well as the focus.
  let was: Range | undefined
  // `back` is where it goes when nothing was chosen, for one opened from a menu that is gone.
  let last: HTMLElement | undefined, chose = false
  function open(query = '', at = '', back?: HTMLElement) {
    if (box.open) return field.select()
    last = back
    chose = false
    const chosen = getSelection()
    was = chosen?.rangeCount && document.activeElement?.matches('[contenteditable]') ? chosen.getRangeAt(0).cloneRange() : undefined
    field.value = query
    void refresh()
    draw(at)
    box.showModal()
    field.select()
    mark(active, true)
  }
  box.addEventListener('close', () => {
    // Opened from the sidebar where it has closed since, the focus goes to the button that opens it.
    if (!chose && last?.isConnected) (last.checkVisibility() ? last : root.querySelector<HTMLElement>('[data-rail-toggle]') ?? last).focus({ preventScroll: true })
    if (!was?.startContainer.isConnected || !document.activeElement?.matches('[contenteditable]')) return
    const chosen = getSelection()
    chosen?.removeAllRanges()
    chosen?.addRange(was)
    was = undefined
  })
  // Something else is about to open in its place.
  box.addEventListener('leave', () => { chose = true; box.close() })
  field.oninput = () => { draw(); list.scrollTop = 0 }
  field.onkeydown = ev => {
    if (ev.isComposing || ev.metaKey || ev.ctrlKey || ev.altKey) return
    const all = options(), at = all.findIndex(o => o.dataset.item === active)
    if (ev.key === 'Enter') {
      // Focus moves to the row before Return does its work, so Return presses that row itself.
      if (ev.repeat || !all[at]) return ev.preventDefault()
      return all[at].focus({ preventScroll: true })
    }
    const to = ev.key === 'ArrowDown' ? at + 1 : ev.key === 'ArrowUp' ? at - 1 : undefined
    if (to === undefined || !all.length) return
    ev.preventDefault()
    mark(all[(to + all.length) % all.length].dataset.item!, true)
  }
  list.onmousedown = ev => ev.preventDefault()
  list.onmousemove = ev => {
    // Rows drawn under a resting pointer aren't pointed at.
    if (!ev.movementX && !ev.movementY) return
    const row = (ev.target as Element).closest<HTMLElement>('[role=option]')
    if (row && row.dataset.item !== active) mark(row.dataset.item!)
  }
  box.onclick = ev => {
    if (ev.target === box) return box.close()
    const row = (ev.target as Element).closest<HTMLElement>('[role=option]'), item = row && shown.find(i => i.id === row.dataset.item)
    if (!item) return
    chose = true
    box.close()
    // Run inside the press: a Voyage opens only from one.
    item.run()
  }
  return { open, toggle: (back?: HTMLElement) => box.open ? box.close() : open('', '', back), query: () => field.value, active: () => active,
    changed() { if (box.open) void refresh() },
    visited(id: string) { visited.set(id, visited.size && Math.max(...visited.values()) + 1 || 1) } }
}
