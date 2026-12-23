import { icon } from '../design/ui'
import { groups, groupsHTML, type Item } from '../components/palette'

const LIMIT = 40
// ⌘K: one field that goes anywhere in the Ship, runs a command, or finds words in what was written.
// `items` is what can be named, `texts` where words are found, and `read` refreshes both.
// `gaps` says what could not be read, in words.
export function palette(root: HTMLElement, from: { items(): Item[]; texts(query: string): Item[]; read(): Promise<void>; gaps(): string[]; blank(query: string): Item[] }) {
  const box = document.createElement('dialog')
  box.dataset.palette = ''
  box.setAttribute('aria-label', 'Search and commands')
  box.innerHTML = `<label>${icon('search')}<input id="palette-field" type="text" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"
    aria-label="Search and commands" placeholder="Search, go to, or run a command" autocomplete="off" spellcheck="false" maxlength="160"></label>
    <div id="palette-list" role="listbox" aria-label="Results"></div><p role="status" data-told></p>`
  root.append(box)
  const field = box.querySelector('input')!, list = box.querySelector<HTMLElement>('#palette-list')!, told = box.querySelector<HTMLElement>('[data-told]')!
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
    let all = groups(from.items(), found.slice(0, LIMIT), query, id => visited.get(id) ?? 0)
    const none = !all.length
    if (none && !waiting) all = [{ name: 'Commands', items: from.blank(query.trim()) }]
    shown = all.flatMap(g => g.items)
    const html = groupsHTML(all, query)
    if (html !== drawn) drawn = list.innerHTML = html
    mark(keep)
    const said = [none ? waiting ? 'Looking…' : `Nothing matches “${query.trim()}”.` : found.length > LIMIT ? `${LIMIT} of ${found.length.toLocaleString()} places in the text. Add a word to narrow it.` : '', ...from.gaps()].filter(Boolean).join(' ')
    if (told.textContent !== said) told.textContent = said
  }
  async function refresh() {
    const mine = ++reading
    waiting = true
    await from.read().catch(() => {})
    if (mine !== reading) return
    waiting = false
    if (box.open) draw(active)
  }

  // Where the owner was: closing gives the caret and the selection back as well as the focus.
  let was: Range | undefined
  function open(query = '', at = '') {
    if (box.open) return field.select()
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
    if (!was?.startContainer.isConnected || !document.activeElement?.matches('[contenteditable]')) return
    const chosen = getSelection()
    chosen?.removeAllRanges()
    chosen?.addRange(was)
    was = undefined
  })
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
    const row = (ev.target as Element).closest<HTMLElement>('[role=option]')
    if (row && row.dataset.item !== active) mark(row.dataset.item!)
  }
  box.onclick = ev => {
    if (ev.target === box) return box.close()
    const row = (ev.target as Element).closest<HTMLElement>('[role=option]'), item = row && shown.find(i => i.id === row.dataset.item)
    if (!item) return
    box.close()
    // Run inside the press: a Voyage opens only from one.
    item.run()
  }
  return { open, toggle: () => box.open ? box.close() : open(), query: () => field.value, active: () => active,
    changed() { if (box.open) void refresh() },
    visited(id: string) { visited.set(id, visited.size && Math.max(...visited.values()) + 1 || 1) } }
}
