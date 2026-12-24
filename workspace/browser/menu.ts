import { icon, type Icon } from '../components/module-menu'
import { leadsTo } from './things'

// Every menu in the app: a right click's, a “More” button's, and the ones that open beside their items.
type Look = { icon?: Icon; svg?: string; name: string; end?: string; keys?: string; off?: boolean; on?: boolean; risk?: boolean; wrap?: boolean; waits?: boolean; edits?: boolean | 'kept' }
// `stays` is for one that works over Search as well as over the window, and `voyage` names the one it opens.
export type Act = Look & { run(): void; stays?: boolean; voyage?: string }
export type More = Look & { more(): MenuItem[]; find?: string }
export type MenuItem = Act | More | '-' | { head: string }
type At = { x: number; y: number; top?: number }

const EDGE = 8
const narrow = () => innerWidth < 768
const quietly = { preventScroll: true, focusVisible: false } as FocusOptions
const plainly = { preventScroll: true, focusVisible: true } as FocusOptions

// `head` names the thing the menu is for. `keys` says it was opened from the keyboard, so its first item is
// chosen. `back` gives the focus back before an item does its work, for one that opens something of its own.
// `done` runs once it has closed, whatever closed it. An item that `edits` changes the Page on screen, which
// the preload lets out as his own edit. One that is 'kept' only saves what he had already changed.
export function openMenu(root: HTMLElement, label: string, items: MenuItem[], at: At, { head = '', keys = false, back = false, from, done }: { head?: string; keys?: boolean; back?: boolean; from?: HTMLElement; done?: () => void } = {}) {
  from ??= document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : undefined
  const box = document.createElement('dialog'), levels: { el: HTMLElement; list: HTMLElement; opener?: HTMLButtonElement }[] = [], doors = new WeakMap<Element, (keys: boolean) => void>()
  box.dataset.moduleMenu = ''
  box.tabIndex = -1
  const quit = new AbortController(), on = { signal: quit.signal }
  let soon = 0, typing = 0, typed = '', last = { x: at.x, y: at.y }, over: Element | null = null
  const close = (home = true) => {
    clearTimeout(soon)
    quit.abort()
    box.close()
    box.remove()
    if (home && from?.isConnected) from.focus({ preventScroll: true })
    done?.()
  }
  const rowsOf = (el: Element) => [...el.querySelectorAll<HTMLButtonElement>('button:enabled')]

  function row(x: Act | More, depth: number) {
    const b = document.createElement('button'), name = document.createElement('span')
    b.type = 'button'
    b.tabIndex = -1
    b.disabled = !!x.off
    b.setAttribute('role', x.on === undefined ? 'menuitem' : 'menuitemradio')
    b.setAttribute('aria-label', x.name + (x.end ? ', ' + x.end : ''))
    if (x.on !== undefined) b.setAttribute('aria-checked', String(x.on))
    if (x.keys) b.setAttribute('aria-keyshortcuts', x.keys)
    if (x.risk) b.dataset.risk = ''
    if (x.edits) b.dataset.edits = x.edits === true ? '' : x.edits
    if (x.wrap) { b.dataset.wrap = ''; b.title = x.name }
    b.innerHTML = x.svg ?? (x.icon ? icon(x.icon) : '')
    name.textContent = x.name
    b.append(name)
    const mark = (tag: string, inside: string) => { const m = document.createElement(tag); m.setAttribute('aria-hidden', 'true'); m.innerHTML = inside; b.append(m); return m }
    if (x.end) { const m = mark('small', x.waits ? icon('diamond') : ''); m.append(x.end); if (x.waits) m.dataset.waits = '' }
    if (x.keys) mark('kbd', '').textContent = x.keys
    if (x.on) mark('i', icon('check'))
    if (!('more' in x)) { b.onclick = () => { close(back); x.run() }; return leadsTo(b, x.voyage) }
    mark('i', icon('chev'))
    b.setAttribute('aria-haspopup', 'menu')
    b.setAttribute('aria-expanded', 'false')
    doors.set(b, keys => {
      if (levels[depth + 1]?.opener !== b) open(x.more(), depth + 1, b, x)
      if (keys) enter(depth + 1)
    })
    b.onclick = e => doors.get(b)!(!e.detail || !!x.find)
    return b
  }
  const enter = (depth: number) => (levels[depth].el.querySelector('input') ?? rowsOf(levels[depth].list)[0])?.focus(plainly)

  // The first list is the dialog's own. The others stand beside the item that opened them, or in its
  // place in a narrow window, with a way back.
  function open(all: MenuItem[], depth: number, opener?: HTMLButtonElement, of?: More) {
    drop(depth)
    const el = depth ? document.createElement('div') : box, list = document.createElement('div'), title = of?.name ?? head
    if (depth) el.dataset.subMenu = ''
    if (depth && narrow()) {
      const b = row({ icon: 'back', name: title, run: () => {} }, depth)
      b.dataset.menuBack = ''
      b.setAttribute('aria-label', 'Back from ' + title)
      b.onclick = () => shut(depth)
      el.append(b)
    } else if (title && !depth) {
      const p = document.createElement('p')
      p.textContent = title
      p.setAttribute('aria-hidden', 'true')
      el.append(p)
    }
    const fill = (words: string) => {
      const w = words.trim().toLowerCase(), some = w ? all.filter(x => x !== '-' && 'name' in x && x.name.toLowerCase().includes(w)) : all
      list.replaceChildren(...some.map(x => x === '-' ? document.createElement('hr') : 'head' in x ? Object.assign(document.createElement('h3'), { textContent: x.head }) : row(x, depth)))
      if (!some.length) list.append(Object.assign(document.createElement('p'), { textContent: 'Nothing by that name' }))
    }
    if (of?.find) {
      const l = document.createElement('label'), input = document.createElement('input')
      l.innerHTML = icon('search')
      input.type = 'text'
      input.placeholder = of.find
      input.setAttribute('aria-label', of.find)
      input.autocomplete = 'off'
      input.spellcheck = false
      input.oninput = () => fill(input.value)
      l.append(input)
      el.append(l)
    }
    list.setAttribute('role', 'menu')
    list.setAttribute('aria-label', of?.name ?? label)
    fill('')
    el.append(list)
    levels[depth] = { el, list, opener }
    if (!depth) return
    opener!.setAttribute('aria-expanded', 'true')
    box.append(el)
    // Found by name, it keeps its size while the list shrinks.
    if (of?.find) el.style.width = el.offsetWidth + 'px'
    if (narrow()) box.dataset.inside = ''
    place(el, opener)
    // The first list is hidden behind it, and can't have the keyboard.
    if (narrow()) { el.tabIndex = -1; el.focus({ preventScroll: true }) }
  }
  function drop(depth: number) {
    for (const gone of levels.splice(depth)) if (gone.el !== box) gone.el.remove()
    if (depth < 2) delete box.dataset.inside
    levels.at(-1)?.list.querySelectorAll('[aria-expanded=true]').forEach(b => b.setAttribute('aria-expanded', 'false'))
  }
  // Back to the item that opened this list.
  function shut(depth: number) {
    const opener = levels[depth].opener
    drop(depth)
    opener?.focus(plainly)
  }
  function place(el: HTMLElement, opener?: HTMLElement) {
    const w = el.offsetWidth, h = el.offsetHeight, right = innerWidth - EDGE, low = innerHeight - EDGE
    let { x, y } = at
    if (opener && !narrow()) {
      const r = opener.getBoundingClientRect(), of = levels[levels.length - 2].el.getBoundingClientRect(), beside = of.right - 3
      x = beside + w > right ? of.left - w + 3 : beside
      y = r.top - 6
    } else if (opener) { const r = box.getBoundingClientRect(); x = r.left; y = r.top }
    else if (y + h > low && at.top !== undefined && at.top - h > EDGE) y = at.top - h
    el.style.left = Math.max(EDGE, Math.min(x, right - w)) + 'px'
    el.style.top = Math.max(EDGE, Math.min(y, low - h)) + 'px'
  }

  // The pointer chooses as the arrows do, one item at a time. On its way to an open list it may cross others.
  box.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return
    const b = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('button') : null, dx = e.clientX - last.x, dy = e.clientY - last.y
    last = { x: e.clientX, y: e.clientY }
    const same = over === b
    over = b
    if (!b) return
    const depth = levels.findIndex(l => l.list.contains(b)), sub = levels[depth + 1]
    if (depth < 0 || (same && document.activeElement === b) || sub?.opener === b) return
    const go = () => {
      if (!b.isConnected) return
      if (levels[depth + 1]) drop(depth + 1)
      if (!b.disabled) b.focus(quietly)
      if (doors.has(b) && !b.disabled && !narrow()) soon = window.setTimeout(() => { if (b.isConnected && b.matches(':hover')) doors.get(b)!(false) }, 90)
    }
    clearTimeout(soon)
    const toward = sub && (sub.el.getBoundingClientRect().left >= levels[depth].el.getBoundingClientRect().left ? dx : -dx)
    if (toward && toward > 0 && Math.abs(dy) < Math.abs(dx) * 2.5) soon = window.setTimeout(() => { if (b.matches(':hover')) go() }, 240)
    else go()
  })
  box.addEventListener('pointerleave', () => { if (levels.length === 1) box.focus({ preventScroll: true }) })

  const beyond = (e: MouseEvent) => {
    const r = box.getBoundingClientRect()
    return e.target === box && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
  }
  // The press that closes a menu does nothing else.
  box.onpointerdown = e => {
    if (e.button || !beyond(e)) return
    e.preventDefault()
    close()
    const spent = new AbortController(), once = { capture: true, signal: spent.signal }
    addEventListener('click', x => { spent.abort(); x.preventDefault(); x.stopImmediatePropagation() }, once)
    addEventListener('pointerdown', () => spent.abort(), once)
    setTimeout(() => spent.abort(), 1000)
  }
  box.onclick = e => e.stopPropagation()
  box.oncancel = e => { e.preventDefault(); close() }
  // Another right click elsewhere moves the menu there, as on any Mac.
  box.oncontextmenu = e => {
    e.preventDefault()
    e.stopPropagation()
    if (!beyond(e)) return
    close()
    document.elementFromPoint(e.clientX, e.clientY)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }))
  }
  box.onkeydown = e => {
    e.stopPropagation()
    const held = document.activeElement as HTMLElement, deep = levels.length - 1, found = levels.findIndex(l => l.el !== box ? l.el.contains(held) : l.list.contains(held)), here = found < 0 ? (narrow() ? deep : 0) : found
    const { el, list } = levels[here], all = rowsOf(list), n = all.indexOf(held as HTMLButtonElement), input = el === box ? null : el.querySelector('input'), field = held === input
    const to = (x?: HTMLElement | null) => { e.preventDefault(); clearTimeout(soon); if (x && here < deep) drop(here + 1); x?.focus(plainly) }
    if (e.key === 'Escape') { e.preventDefault(); return here ? shut(here) : close() }
    if (e.key === 'Tab') { e.preventDefault(); return close() }
    if (e.key === 'ArrowDown') return to(all[(n + 1) % all.length])
    if (e.key === 'ArrowUp') return to(n === 0 && input ? input : all.at(n < 0 ? -1 : n - 1))
    if (e.key === 'Enter' && field) { e.preventDefault(); return all[0]?.click() }
    if (field) return void (e.key === 'ArrowLeft' && !input!.value && (e.preventDefault(), shut(here)))
    if (e.key === 'Home') return to(all[0])
    if (e.key === 'End') return to(all.at(-1))
    if (e.key === 'ArrowRight' && doors.has(held)) { e.preventDefault(); return doors.get(held)!(true) }
    if (e.key === 'ArrowLeft' && here) { e.preventDefault(); return shut(here) }
    // Letters go to the item that starts with them, or into the search.
    const search = input ?? (levels[here + 1]?.opener === held ? levels[here + 1].el.querySelector('input') : null)
    if (e.key.length !== 1 || e.key === ' ' || e.metaKey || e.ctrlKey || e.altKey) return
    if (search) return search.focus(plainly)
    e.preventDefault()
    clearTimeout(typing)
    typed += e.key.toLowerCase()
    typing = window.setTimeout(() => { typed = '' }, 600)
    to(all.find(b => b.querySelector('span')!.textContent!.toLowerCase().startsWith(typed)))
  }
  addEventListener('resize', () => close(), on)

  open(items, 0)
  root.append(box)
  box.showModal()
  place(box)
  // Opened by the pointer, nothing is chosen yet.
  if (keys) rowsOf(levels[0].list)[0]?.focus(plainly)
  else box.focus({ preventScroll: true })
}

// The same items, with something done before each, except those that stay.
export const after = (first: () => void, all: MenuItem[]): MenuItem[] => all.map(x => x === '-' || 'head' in x ? x
  : 'more' in x ? { ...x, more: () => after(first, x.more()) } : x.stays ? x : { ...x, run: () => { first(); x.run() } })

// A line between the groups that have something in them.
export const groups = (...all: MenuItem[][]): MenuItem[] => all.filter(g => g.length).flatMap((g, i) => i ? ['-' as const, ...g] : g)

export type MenuRow = [name: string, run: () => void, off?: boolean, svg?: string]
type Row = MenuRow | MenuItem
export const itemOf = (r: Row): MenuItem => Array.isArray(r) ? { name: r[0], run: r[1], off: r[2], svg: r[3] } : r
// A small menu at a point, and the same one under the button that opens it.
export function popMenu(root: HTMLElement, label: string, items: Row[], x: number, y: number, how: Parameters<typeof openMenu>[4] & { top?: number } = {}) {
  openMenu(root, label, items.map(itemOf), { x, y, top: how.top }, how)
}
export function menuUnder(root: HTMLElement, button: HTMLElement, label: string, items: Row[], how: Parameters<typeof openMenu>[4] = {}) {
  const at = button.getBoundingClientRect(), by = window.event
  popMenu(root, label, items, at.left, at.bottom, { from: button, keys: by instanceof KeyboardEvent || (by instanceof MouseEvent && !by.detail), ...how, top: at.top })
}
