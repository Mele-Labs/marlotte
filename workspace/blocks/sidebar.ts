import { itemOf, popMenu, type MenuItem, type MenuRow } from '../browser/menu'
import { railHead } from '../browser/page-list'
import { rove } from '../components/rail'
import { icon } from '../design/ui'
import { FEW, moved, sidebars, usualRail, type Rail, type Sidebars } from '../application/preferences'
import type { KeptPort } from './here'
import { latest } from './latest'
import { toaster } from './toast'

// The sidebar arranged where it stands, with the same handle, keys, menus and Undo as the blocks beside it. Each
// part of the app still draws its own rows under its own heading. This puts the headings in his order, says how many
// rows show, and draws what he pinned. What needs him, what is open and who is working is never left out.
// A pin is named as a note names the same thing: `voyage:tides`, `page:pg_1`, `mission:harbor`.
export type Pinned = { name: string; html: string; here: boolean; open(): void }
type Row = MenuRow | MenuItem
const BLANK = '<svg width="16" height="16" aria-hidden="true"></svg>'
const WAITS = '[data-diamond], [data-lamp=wait], [data-crew-glyph=attention]'
// What stays however few show, though not in a hidden section: what is open, and where crew are at work.
const STAYS = '[aria-current], [data-working-now], [data-lamp=go], [data-lamp=review], [data-now]'
const SHOW = [3, 8, 15]
const within = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))

export function sidebar(root: HTMLElement, tree: HTMLElement, kept: KeptPort, port: {
  // What a pin is now, or nothing while it isn't known, or is archived.
  thing(key: string): Pinned | undefined
  // Pages list as many as show, because the rest have a place of their own.
  pages(): number; relist(): void
}) {
  const nav = tree.closest<HTMLElement>('nav')!
  let all: Sidebars = {}, ship = '', opened = new Set<string>(), pointed = '', trying: { id: string; count: number } | undefined
  type Was = { rail: Rail; n: number }
  let undone: Was[] = [], done: Was[] = [], unkept = false, read = false, run = { id: '', at: 0 }, busy = false, held: { id: string; to: number; stop(): void } | undefined
  let dragging = '', drop: number | undefined
  const now = () => all[ship] ?? usualRail
  const line = document.createElement('li'), said = document.createElement('p'), hint = document.createElement('li')
  line.setAttribute('role', 'none')
  line.dataset.railLine = ''
  line.hidden = true
  said.setAttribute('role', 'status')
  said.className = 'visually-hidden'
  hint.setAttribute('role', 'none')
  hint.dataset.railNone = ''
  hint.textContent = 'Drop here to pin'
  // The way back when nothing is left to point at.
  const none = document.createElement('li')
  none.className = 'nav'
  none.tabIndex = -1
  none.setAttribute('role', 'treeitem')
  none.dataset.railAll = ''
  none.innerHTML = icon('sidebar') + '<span>Customize sidebar</span>'
  none.hidden = true
  none.onclick = () => customize(none)
  const say = (words: string) => { said.textContent = words }
  // Until he arranges it again, it says why it stands as it was made.
  const note = document.createElement('li')
  note.setAttribute('role', 'none')
  note.dataset.railNote = ''
  note.textContent = 'Marlotte couldn’t read how you arranged the sidebar, so it is as it was made.'
  let lost = false
  const news = () => { if (lost) heads()[0].before(note); else note.remove() }
  const pins = railHead('rail-pinned', 'Pinned')
  tree.querySelector('[data-rail-label]')!.before(pins)
  pins.after(hint)
  nav.append(said)
  const first = () => grips()[0] ?? none
  const toast = toaster(root, () => first().focus({ preventScroll: true }))

  // A heading and everything under it, up to the next heading.
  const heads = () => [...tree.children].filter((x): x is HTMLElement => x instanceof HTMLElement && x.dataset.railLabel !== undefined)
  const idOf = (head: HTMLElement) => head.firstElementChild!.id.slice(5)
  const headOf = (id: string) => heads().find(h => idOf(h) === id)
  const nameOf = (id: string) => headOf(id)?.firstElementChild?.textContent ?? ''
  const under = (head: HTMLElement) => {
    const list: HTMLElement[] = []
    for (let x = head.nextElementSibling as HTMLElement | null; x && x.dataset.railLabel === undefined; x = x.nextElementSibling as HTMLElement | null) if (x !== line && x !== none) list.push(x)
    return list
  }
  const shows = (el: HTMLElement) => !el.hidden && el.dataset.railPast === undefined
  const seen = () => heads().filter(shows)
  const grips = () => seen().map(h => h.querySelector<HTMLButtonElement>('[data-rail-grip]')!)
  // The rows that count: a Page under its Voyage goes with it.
  const isRow = (el: HTMLElement) => !el.matches('[data-rail-none], [data-crew-rail-empty], [data-ship-pages], [data-rail-more], [data-rail-size]')
  const rowsOf = (head: HTMLElement) => under(head).filter(isRow)
  const lead = (el: HTMLElement) => !el.dataset.filed && !el.hidden
  const total = (id: string) => id === 'pages' ? port.pages() : rowsOf(headOf(id)!).filter(lead).length
  const count = (id: string) => trying?.id === id ? trying.count : now().counts[id] ?? FEW[id] ?? 0
  const sizes = (id: string) => id !== 'pinned' && total(id) > 1

  // Each heading's own controls, made once.
  function dress(head: HTMLElement) {
    if (head.querySelector('[data-rail-grip]')) return
    const id = idOf(head), grip = document.createElement('button')
    grip.type = 'button'
    grip.dataset.railGrip = ''
    grip.tabIndex = -1
    grip.innerHTML = icon('grip')
    grip.setAttribute('aria-haspopup', 'menu')
    grip.setAttribute('aria-label', `Arrange ${nameOf(id)}`)
    grip.onpointerdown = ev => { if (ev.button === 0 && ev.isPrimary && !held) lift(id, grip, ev) }
    grip.onclick = ev => { ev.stopPropagation(); if (!ev.detail) more(id) }
    grip.onkeydown = ev => keys(id, ev)
    grip.onblur = () => { if (held?.id === id && !dragged) held.stop() }
    head.prepend(grip)
    // The heading's words stay first for what reads them.
    head.prepend(head.querySelector('span')!)
    if (id === 'pinned') return
    const rest = document.createElement('li'), size = document.createElement('li')
    rest.className = 'nav'
    rest.tabIndex = -1
    rest.setAttribute('role', 'treeitem')
    rest.setAttribute('aria-describedby', 'rail-' + id)
    rest.dataset.railMore = ''
    rest.innerHTML = icon('chevd') + '<span></span>'
    rest.onclick = () => { if (!opened.delete(id)) opened.add(id); paint() }
    size.setAttribute('role', 'none')
    size.dataset.railSize = ''
    size.innerHTML = '<span aria-hidden="true"></span>'
    size.onpointerdown = ev => { if (ev.button === 0 && ev.isPrimary && !held) pull(id, size, ev) }
    ;(under(head).at(-1) ?? head).after(rest, size)
  }
  // A Voyage's and a Mission's own menu, on a button he can see. A Page's row has one already.
  const doors = () => [...tree.querySelectorAll<HTMLButtonElement>('[data-rail-do]')]
  const rowOf = (el: Element) => { const li = el.parentElement!; return li.matches('[role=treeitem]') ? li : li.querySelector<HTMLElement>(':scope > [role=treeitem]')! }
  function door(li: HTMLElement) {
    let b = li.querySelector<HTMLButtonElement>(':scope > [data-rail-do]')
    if (!b) {
      b = document.createElement('button')
      b.type = 'button'
      b.dataset.railDo = ''
      b.title = 'Actions'
      b.setAttribute('aria-haspopup', 'menu')
      b.innerHTML = icon('more')
      b.onclick = ev => {
        ev.stopPropagation()
        // The menu a right-click on the row opens, or the one its keys do.
        const row = rowOf(b!), { left, bottom } = b!.getBoundingClientRect(), on = { bubbles: true, cancelable: true }
        row.dispatchEvent(ev.detail ? new MouseEvent('contextmenu', { ...on, clientX: left, clientY: bottom }) : new KeyboardEvent('keydown', { ...on, key: 'F10', shiftKey: true }))
      }
      // The keys here are the button's, and not the row's it stands in.
      b.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === ' ') ev.stopPropagation(); if (ev.key === 'ArrowLeft') { ev.preventDefault(); ev.stopPropagation(); rowOf(b!).focus() } }
      b.addEventListener('focusin', ev => ev.stopPropagation())
      li.append(b)
    }
    const row = rowOf(b), words = 'Actions for ' + ((row.querySelector(':scope > [data-row]') ?? row).querySelector(':scope > span:not([data-diamond], [data-lamp], [data-glyph-slot], [data-rail-end], .visually-hidden)')?.textContent ?? 'this')
    if (b.getAttribute('aria-label') !== words) b.setAttribute('aria-label', words)
  }
  // From a row, Tab goes to its own button.
  const stops = (on = tree.querySelector('[role=treeitem][tabindex="0"]')) => { for (const b of doors()) b.tabIndex = rowOf(b) === on ? 0 : -1 }
  const past = (el: HTMLElement, is: boolean) => el.toggleAttribute('data-rail-past', is)
  const place = (el: Element, after: Element | null) => { if (after ? after.nextElementSibling !== el : tree.firstElementChild !== el) tree.insertBefore(el, after ? after.nextElementSibling : tree.firstElementChild) }

  // Puts everything as he has it. It runs again after any part of the app draws its rows, and then changes nothing it finds in place.
  function paint() {
    if (busy) return
    busy = true
    const focused = tree.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined
    const rail = now()
    drawPins(rail)
    let after = heads()[0].previousElementSibling
    for (const head of heads()) dress(head)
    const list = heads().map(head => ({ head, id: idOf(head), all: under(head) }))
    for (const { head, all } of list.sort((a, b) => rail.order.indexOf(a.id) - rail.order.indexOf(b.id))) for (const el of [head, ...all]) { place(el, after); after = el }
    for (const { head, id, all } of list) {
      if (id === 'pinned') continue
      const away = rail.hidden.includes(id), most = opened.has(id) ? 0 : count(id)
      let n = 0, left = 0, any = false, leave = false
      for (const el of all.filter(isRow)) {
        if (lead(el)) {
          n++
          const needs = !!el.querySelector(WAITS)
          leave = !needs && (away || !!most && n > most && !el.matches(STAYS) && !el.querySelector(STAYS))
          any ||= !leave
          if (leave) left++
        }
        past(el, leave)
      }
      past(head, away && !any)
      for (const el of all.filter(x => !isRow(x) && !x.matches('[data-rail-more], [data-rail-size]'))) past(el, away)
      const rest = all.find(x => x.matches('[data-rail-more]')), size = all.find(x => x.matches('[data-rail-size]')), more = id !== 'pages' && !away && (left > 0 || opened.has(id) && !!count(id) && n > count(id))
      if (rest) {
        rest.hidden = !more
        rest.toggleAttribute('data-open', opened.has(id))
        const words = left ? `Show ${left} more` : 'Show fewer', on = rest.querySelector('span')!
        if (more && on.textContent !== words) on.textContent = words
      }
      if (size) { size.hidden = away || head.hidden || !sizes(id); size.toggleAttribute('data-rail-on', pointed === id) }
      head.toggleAttribute('data-rail-on', pointed === id)
    }
    pins.toggleAttribute('data-rail-on', pointed === 'pinned')
    none.hidden = seen().length > 0
    if (tree.lastElementChild !== none) tree.append(none)
    // What is open lights up once: in its usual place, or among the pins when that is out of sight.
    const lit = [...tree.querySelectorAll('[aria-current]')].some(x => !x.closest('[hidden], [data-rail-past]'))
    for (const [key, { row }] of drawn) row.toggleAttribute('data-here', !lit && !!port.thing(key)?.here)
    for (const el of tree.querySelectorAll<HTMLElement>('li:has(> [data-voyage-row]), [data-journey-row], [data-rail-mission], [data-pin^="mission:"]')) door(el)
    for (const el of tree.querySelectorAll<HTMLElement>('[data-slug], [data-journey-row], [data-rail-mission]')) if (!el.draggable) el.draggable = true
    // One handle is in the tab order, and the arrows go between them.
    const all4 = grips(), stop = all4.find(g => g === document.activeElement) ?? all4[0]
    for (const g of tree.querySelectorAll<HTMLElement>('[data-rail-grip]')) g.tabIndex = g === stop ? 0 : -1
    if (focused?.isConnected && document.activeElement !== focused && focused.checkVisibility()) focused.focus({ preventScroll: true })
    rove(tree)
    stops()
    watch.takeRecords()
    busy = false
  }
  const watch = new MutationObserver(paint)
  const watching = () => watch.observe(tree, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'aria-current', 'data-working-now', 'data-at-work', 'data-now'] })

  // What he pinned. It keeps its own place too, so these are second rows for the same things.
  const drawn = new Map<string, { li: HTMLElement; row: HTMLElement; html: string }>()
  function drawPins(rail: Rail) {
    let after: Element = pins
    const there = new Set<string>()
    for (const key of rail.pins) {
      const it = port.thing(key)
      if (!it) continue
      there.add(key)
      const kind = key.slice(0, key.indexOf(':')), id = key.slice(kind.length + 1)
      let had = drawn.get(key)
      if (!had) {
        const li = document.createElement('li'), row = kind === 'voyage' ? document.createElement('button') : li
        li.dataset.pin = key
        if (row !== li) {
          // The host changes Voyage only inside a real press of a row like this (openVoyage, development.ts).
          li.setAttribute('role', 'none')
          ;(row as HTMLButtonElement).type = 'button'
          row.dataset.voyageRow = ''
          row.dataset.slug = id
          li.append(row)
        }
        row.className = 'nav'
        row.tabIndex = -1
        row.id = 'rail-pin-' + key
        row.draggable = true
        row.setAttribute('role', 'treeitem')
        row.setAttribute('aria-describedby', 'rail-pinned')
        if (kind === 'page') { row.dataset.railPage = ''; row.dataset.page = id }
        if (kind === 'mission') row.dataset.mission = id
        row.addEventListener('click', ev => { ev.stopPropagation(); port.thing(key)?.open() })
        drawn.set(key, had = { li, row, html: '' })
      }
      if (had.html !== it.html) had.row.innerHTML = had.html = it.html
      place(had.li, after)
      after = had.li
    }
    for (const [key, { li }] of drawn) if (!there.has(key)) { li.remove(); drawn.delete(key) }
    pins.hidden = !there.size && !dragging
    hint.hidden = !!there.size || !dragging
  }
  const shownPins = () => now().pins.filter(key => drawn.has(key))

  const calm = () => root.dataset.reduce === 'on' || (root.dataset.reduce !== 'off' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  function slide(then: () => void) {
    if (calm()) return then()
    const was = new Map([...tree.children].map(x => [x, x.getBoundingClientRect()])), css = getComputedStyle(root)
    then()
    for (const el of tree.children) {
      const a = was.get(el), b = el.getBoundingClientRect()
      if (a?.height && b.height && Math.abs(a.top - b.top) > 1) el.animate([{ transform: `translateY(${a.top - b.top}px)` }, { transform: 'none' }], { duration: parseFloat(css.getPropertyValue('--t-standard')) || 0, easing: css.getPropertyValue('--ease').trim() || 'linear' })
    }
  }
  async function keep(next: Rail) {
    const more = all = { ...all, [ship]: next }, saved = await kept.save(JSON.stringify(more)).catch(() => false)
    // What he did since has all of it, and says how that went.
    if (all !== more) return
    ;[unkept, lost] = [!saved, lost && !saved]
    news()
    if (unkept) toast.show('The sidebar couldn’t be kept on this Mac.', [['Try again', () => void keep(now())]], 'trouble')
    else toast.hide('trouble')
  }
  // One change is one step of undo. A run of the same key on one heading is one change.
  function change(next: Rail, words: string, undo?: string, key = '') {
    const was = now()
    // Until his arrangement is read, there is nothing to change, and a save would write over it.
    if (!read || !ship || JSON.stringify(next) === JSON.stringify(was)) return
    if (!key || run.id !== key || performance.now() - run.at > 1000 || !latest.last(done.at(-1)?.n ?? 0)) done.push({ rail: was, n: latest.change() })
    run = { id: key, at: performance.now() }
    undone = []
    slide(() => { void keep(next); port.relist(); paint() })
    say(words)
    if (undo) toast.show(undo, [['Undo', () => back(false), '⌘Z']])
    else toast.hide()
  }
  function back(again: boolean): boolean {
    const field = document.activeElement as HTMLElement | null
    if (document.querySelector('dialog[open]') || field?.matches('input, textarea, [contenteditable]')) return false
    const next = (again ? undone : done).pop()
    if (!next) return false
    ;(again ? done : undone).push({ rail: now(), n: latest.turned() })
    run = { id: '', at: 0 }
    slide(() => { void keep(next.rail); port.relist(); paint() })
    toast.hide()
    say(again ? 'Done again' : 'Undone')
    return true
  }

  // Where a heading goes, counted among those that show.
  function reorder(id: string, to: number) {
    const others = seen().map(idOf).filter(x => x !== id), next = moved(now().order, id, others[to], others.at(-1))
    change({ ...now(), order: next }, `${nameOf(id)} moved, ${to + 1} of ${others.length + 1}`, `Moved “${nameOf(id)}”`)
  }
  const spot = (id: string) => seen().map(idOf).indexOf(id)
  function hide(id: string, away = true) {
    const { hidden } = now(), name = nameOf(id), stays = away ? rowsOf(headOf(id)!).filter(r => r.querySelector(WAITS)) : [], still = !stays.length ? '' : stays.length > 1 ? `${stays.length} stay while they need you.` : `${port.thing(keyOf(stays[0]))?.name || 'What needs you'} stays while it needs you.`
    if (id === 'pinned') return
    change({ ...now(), hidden: away ? [...hidden, id] : hidden.filter(x => x !== id) }, `${name} ${away ? 'hidden' : 'shown'}${still && '. ' + still}`, `${away ? 'Hid' : 'Showed'} “${name}”${still && '. ' + still}`)
    if (!document.activeElement || document.activeElement === document.body) (away ? first() : headOf(id)?.querySelector<HTMLElement>('[data-rail-grip]'))?.focus({ preventScroll: true })
  }
  function show(id: string, n: number, key = '') {
    const most = n >= total(id) && key ? 0 : n, words = most ? `${most} show` : 'All show'
    opened.delete(id)
    change({ ...now(), counts: { ...now().counts, [id]: most } }, `${nameOf(id)}, ${words.toLowerCase()}`, key ? undefined : `Sized “${nameOf(id)}”`, key)
  }

  // The handle's menu, a few words at a time, and under it what is true of the whole sidebar.
  const touch = () => matchMedia('(hover: none), (max-width: 47.99em)').matches
  const whole = (): Row[] => [
    ...now().hidden.filter(id => headOf(id) && !headOf(id)!.hidden).map(id => [`Show ${nameOf(id)}`, () => hide(id, false), false, icon('plus')] as Row),
    ['Put the sidebar back', () => change({ ...usualRail, pins: now().pins }, 'The sidebar is as it was made', 'Put the sidebar back'), JSON.stringify({ ...now(), pins: [] }) === JSON.stringify(usualRail), icon('reset')],
  ]
  const hinted = (): MenuItem[] => [...whole().map(itemOf), { name: `${touch() ? 'Use the dots on' : 'Point at'} a heading to move, size or hide it. Use a row’s menu to pin it.`, off: true, wrap: true, run() {} }]
  function menu(from: HTMLElement | undefined, label: string, rows: MenuItem[]) {
    const by = (from ?? seen()[0] ?? tree).getBoundingClientRect()
    popMenu(root, label, rows, by.left, by.bottom, { from, top: by.top, keys: !!from?.matches(':focus-visible') })
  }
  const customize = (from?: HTMLElement) => menu(from, 'Customize sidebar', hinted())
  const more = (id: string) => menu(headOf(id)!.querySelector<HTMLElement>('[data-rail-grip]')!, nameOf(id), does(id))
  function does(id: string): MenuItem[] {
    const to = spot(id), many = seen().length, name = nameOf(id), focus = () => headOf(id)?.querySelector<HTMLElement>('[data-rail-grip]')?.focus({ preventScroll: true })
    const rows = (all: MenuRow[]) => () => all.map(itemOf)
    return ([
      { icon: 'grip', name: 'Move', off: many < 2, more: rows([['Up', () => { reorder(id, to - 1); focus() }, to < 1], ['Down', () => { reorder(id, to + 1); focus() }, to >= many - 1]]) },
      ...(id === 'pinned' ? [] : [
        ...(sizes(id) && !now().hidden.includes(id) ? [{ svg: icon('resize'), name: 'How many show', more: () => [...SHOW, 0].map((n): MenuItem => ({ name: n ? String(n) : 'All', on: count(id) === n, run: () => { show(id, n); focus() } })) }] : []),
        now().hidden.includes(id) ? [`Show ${name}`, () => hide(id, false), false, icon('plus')] as Row : ['Hide', () => hide(id), false, icon('close')] as Row,
      ]),
      ...whole().filter(r => !Array.isArray(r) || r[0] !== `Show ${name}`),
    ] as Row[]).map(itemOf)
  }

  // The line where it will go: above the heading at `to`, or under the last.
  function draw(on: HTMLElement[], to: number, end: HTMLElement) {
    const zero = tree.getBoundingClientRect().top, y = on[to] ? on[to].getBoundingClientRect().top : end.getBoundingClientRect().bottom
    line.hidden = false
    line.style.setProperty('--at', y - zero + 'px')
    if (!line.isConnected) tree.append(line)
  }
  const foot = (head: HTMLElement) => under(head).filter(x => x.getClientRects().length && !x.matches('[data-rail-size]')).at(-1) ?? head
  let dragged = false
  function take(id: string, stop: () => void) {
    const head = headOf(id)!
    head.dataset.held = ''
    return held = { id, to: spot(id), stop: () => { stop(); delete head.dataset.held; line.hidden = true; held = undefined } }
  }
  function aim(id: string, to: number) {
    const others = seen().filter(h => idOf(h) !== id)
    held!.to = within(to, 0, others.length)
    draw(others, held!.to, foot(others.at(-1)!))
    if (held!.to === spot(id)) line.hidden = dragged
  }
  function put(id: string) {
    const { to, stop } = held!, from = spot(id)
    stop()
    if (to !== from) reorder(id, to)
    headOf(id)!.querySelector<HTMLElement>('[data-rail-grip]')!.focus({ preventScroll: true })
  }
  // A press that doesn't move opens the menu, as it does on a block.
  function lift(id: string, grip: HTMLElement, down: PointerEvent) {
    down.preventDefault()
    grip.focus({ preventScroll: true })
    grip.setPointerCapture(down.pointerId)
    let copy: HTMLElement | undefined, y = down.clientY, frame = 0
    const step = () => {
      frame = requestAnimationFrame(step)
      const box = nav.getBoundingClientRect(), up = box.top + 48 - y, low = y - box.bottom + 48
      if (up > 0 || low > 0) nav.scrollTop += up > 0 ? -Math.min(up, 48) / 5 : Math.min(low, 48) / 5
      copy!.style.setProperty('--by', y - down.clientY + 'px')
      const others = seen().filter(h => idOf(h) !== id)
      aim(id, others.filter(h => y > (h.getBoundingClientRect().top + foot(h).getBoundingClientRect().bottom) / 2).length)
    }
    const end = () => { grip.onpointermove = grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = null; cancelAnimationFrame(frame); copy?.remove(); dragged = false }
    grip.onpointermove = ev => {
      y = ev.clientY
      if (copy || Math.hypot(ev.clientX - down.clientX, y - down.clientY) < 4 || seen().length < 2) return
      const head = headOf(id)!, box = head.getBoundingClientRect()
      dragged = true
      copy = head.cloneNode(true) as HTMLElement
      for (const x of copy.querySelectorAll('[id]')) x.removeAttribute('id')
      copy.dataset.railLift = ''
      copy.inert = true
      copy.setAttribute('aria-hidden', 'true')
      copy.style.cssText = `--left:${box.left}px;--top:${box.top}px;--wide:${box.width}px`
      nav.append(copy)
      take(id, end)
      step()
    }
    grip.onpointerup = () => { if (held) return put(id); end(); more(id) }
    grip.onpointercancel = grip.onlostpointercapture = () => { if (held) held.stop(); else end() }
  }
  function keys(id: string, ev: KeyboardEvent) {
    if (ev.isComposing || ev.metaKey || ev.ctrlKey) return
    const by = ev.key === 'ArrowUp' ? -1 : ev.key === 'ArrowDown' ? 1 : 0, name = nameOf(id), used = () => { ev.preventDefault(); ev.stopPropagation() }
    if (held) {
      if (ev.key === 'Tab') return held.stop()
      used()
      if (ev.key === 'Escape') { held.stop(); say('Cancelled') }
      else if (dragged) return
      else if (ev.key === ' ' || ev.key === 'Enter') { if (!ev.repeat) put(id) }
      else if (by) { aim(id, held.to + by); line.scrollIntoView({ block: 'nearest' }); say(`${held.to + 1} of ${seen().length}`) }
      return
    }
    if (ev.key === ' ') { used(); if (!ev.repeat && seen().length > 1) { take(id, () => {}); aim(id, spot(id)); say(`${name} picked up. Arrows move it, Space puts it down, Escape cancels.`) } return }
    if (ev.key === 'Backspace' || ev.key === 'Delete') { used(); return hide(id) }
    if (!by) return
    used()
    if (!ev.altKey) { const all = grips(), to = all[all.findIndex(g => g === ev.currentTarget) + by]; to?.focus(); to?.scrollIntoView({ block: 'nearest' }); return }
    if (!sizes(id)) return say('All show')
    const n = total(id), from = count(id) && count(id) < n ? count(id) : n
    if (by > 0 && from === n) return say('All show')
    if (by < 0 && from === 1) return say('One is the least')
    show(id, from + by, 'count ' + id)
  }
  // The lower edge says how many show, a whole row at a time.
  function pull(id: string, size: HTMLElement, down: PointerEvent) {
    down.preventDefault()
    size.setPointerCapture(down.pointerId)
    const rows = rowsOf(headOf(id)!).filter(r => lead(r) && shows(r)), n = total(id), from = opened.has(id) || !count(id) ? n : Math.min(count(id), n)
    const box = rows.at(-1)!.getBoundingClientRect(), tall = (box.bottom - rows[0].getBoundingClientRect().top) / rows.length, top = nav.scrollTop
    opened.delete(id)
    size.dataset.held = ''
    const end = (save: boolean) => {
      size.onpointermove = size.onpointerup = size.onpointercancel = size.onlostpointercapture = null
      delete size.dataset.held
      const to = trying?.count
      trying = undefined
      if (save && to !== undefined && to !== count(id)) show(id, to)
      else { port.relist(); paint() }
    }
    size.onpointermove = ev => {
      const to = within(from + Math.round((ev.clientY - down.clientY + nav.scrollTop - top) / tall), 1, n), most = to === n ? 0 : to
      if (!trying && most === count(id) || trying?.count === most) return
      trying = { id, count: most }
      port.relist()
      paint()
      say(most ? `${most} show` : 'All show')
    }
    size.onpointerup = () => end(true)
    size.onpointercancel = size.onlostpointercapture = () => end(false)
  }

  // Pins: put there from a menu or by dragging the thing's own row, and moved among themselves.
  function pin(key: string, at = now().pins.length) {
    const name = port.thing(key)?.name ?? 'It', had = now().pins.includes(key)
    const rest = now().pins.filter(x => x !== key)
    // One for something that is gone makes room.
    if (rest.length >= 64) {
      const gone = rest.findIndex(x => !port.thing(x))
      if (gone < 0) return say('Pinned can’t hold any more')
      rest.splice(gone, 1)
      if (gone < at) at--
    }
    change({ ...now(), pins: [...rest.slice(0, at), key, ...rest.slice(at)] }, had ? `${name} moved` : `${name} pinned`, had ? `Moved “${name}”` : `Pinned “${name}”`)
  }
  function unpin(key: string) {
    const name = port.thing(key)?.name ?? 'It', inside = drawn.get(key)?.li.contains(document.activeElement)
    change({ ...now(), pins: now().pins.filter(x => x !== key) }, `${name} unpinned`, `Unpinned “${name}”`)
    if (inside || document.activeElement === document.body) (tree.querySelector<HTMLElement>('[role=treeitem][tabindex="0"]'))?.focus({ preventScroll: true })
  }
  const keyOf = (el: Element | null | undefined): string => {
    const row = el?.closest<HTMLElement>('[data-pin], [data-rail-page], [data-page-list] > li, [data-slug], [data-journey-row], [data-rail-mission]')
    if (!row) return ''
    const d = row.dataset, page = d.page ?? row.querySelector<HTMLElement>('[data-page]')?.dataset.page
    return d.pin ?? (row.matches('[data-rail-page], [data-page-list] > li') ? page ? 'page:' + page : '' : d.railMission ? 'mission:' + d.railMission : d.slug ? 'voyage:' + d.slug : shown())
  }
  let shown = () => ''
  // Where among the pins the pointer is, as a place in the whole list he pinned.
  function aimed(ev: DragEvent): number | undefined {
    const on = ev.target as Element
    if (!dragging || !(on.closest('[data-pin]') || pins.contains(on) || hint.contains(on) || on === line)) return
    const rows = shownPins().map(key => drawn.get(key)!.li), to = rows.filter(li => { const r = li.getBoundingClientRect(); return ev.clientY > (r.top + r.bottom) / 2 }).length
    if (rows.length) draw(rows, to, rows.at(-1)!)
    else hint.dataset.drop = ''
    return to
  }
  const settle = () => { line.hidden = true; delete hint.dataset.drop; drop = undefined }
  root.addEventListener('dragstart', ev => {
    const key = keyOf(ev.target as Element)
    if (ev.defaultPrevented || !key || !port.thing(key)) return
    ev.dataTransfer!.effectAllowed = 'move'
    ev.dataTransfer!.setData('text/plain', port.thing(key)!.name)
    // Showing Pinned moves the row that was taken, which would end the drag if it happened now.
    setTimeout(() => { dragging = key; paint() })
  })
  tree.addEventListener('dragover', ev => {
    drop = aimed(ev)
    if (drop === undefined) return settle()
    ev.preventDefault()
    ev.dataTransfer!.dropEffect = 'move'
  })
  tree.addEventListener('drop', ev => {
    const to = aimed(ev), key = dragging
    settle()
    if (to === undefined) return
    ev.preventDefault()
    dragging = ''
    const rows = shownPins(), over = rows[to]
    if (over === key) return paint()
    const rest = now().pins.filter(x => x !== key)
    pin(key, over ? rest.indexOf(over) : rest.length)
  })
  root.addEventListener('dragend', () => { settle(); if (dragging) { dragging = ''; paint() } })
  // A row that goes while it is dragged never says that the drag ended. The pointer only moves again once it has.
  root.addEventListener('pointermove', () => { if (dragging) { settle(); dragging = ''; paint() } })
  root.addEventListener('dragleave', ev => { if (dragging && !tree.contains(ev.relatedTarget as Node)) settle() })

  tree.addEventListener('keydown', ev => {
    const key = (ev.target as Element).closest<HTMLElement>('[data-pin]')?.dataset.pin, by = ev.key === 'ArrowUp' ? -1 : ev.key === 'ArrowDown' ? 1 : 0
    if (!key || !by || !ev.altKey || ev.metaKey || ev.ctrlKey) return
    ev.preventDefault()
    const rows = shownPins(), at = rows.indexOf(key), over = rows[at + by]
    if (!over) return say(by < 0 ? 'It is first' : 'It is last')
    pin(key, now().pins.filter(x => x !== key).indexOf(over) + (by > 0 ? 1 : 0))
    drawn.get(key)!.row.focus({ preventScroll: true })
  })
  tree.addEventListener('pointerover', ev => {
    if (held || ev.pointerType === 'touch') return
    let el = (ev.target as Element).closest<HTMLElement>('nav [role=tree] > li')
    while (el && el.dataset.railLabel === undefined) el = el.previousElementSibling as HTMLElement | null
    const id = el ? idOf(el) : ''
    if (id !== pointed) { pointed = id; paint() }
  })
  tree.addEventListener('pointerleave', () => { if (pointed) { pointed = ''; paint() } })
  tree.addEventListener('focusin', ev => { const on = ev.target as Element; if (on.matches('[data-rail-grip]')) paint(); else stops(on.closest('[role=treeitem]')) })
  latest.add({ turn: again => { const n = (again ? undone : done).at(-1)?.n ?? 0; return !again || latest.standing(n) ? n : 0 }, take: back })

  void Promise.all([kept.read(), kept.unread?.() ?? false]).catch(() => ['', true] as const).then(([value, gone]) => { all = sidebars(value); lost = gone; read = true; news(); port.relist(); paint() })
  kept.changed(value => { all = sidebars(value); lost = unkept = false; news(); undone = []; done = []; port.relist(); paint() })
  watching()
  return {
    // The Ship that is open, and the Voyage it shows.
    on(id: string, voyage: () => string) { shown = () => voyage() && 'voyage:' + voyage(); if (id !== ship) { ship = id; opened = new Set(); done = []; undone = []; port.relist() } paint() },
    few: (): number => count('pages') || Infinity,
    // Whether this Mac doesn't have something he arranged here yet.
    unkept: () => unkept, close: async () => { if (unkept) await keep(now()) },
    look: paint,
    // From a command, which can be given while the sidebar is away.
    customize() { if (!tree.checkVisibility()) root.querySelector<HTMLElement>('[data-rail-toggle]')?.click(); customize() },
    // For the right-click menu: the heading or row under it.
    at(hit: Element) {
      if (!nav.contains(hit)) return
      const head = hit.closest<HTMLElement>('[data-rail-label]'), id = head && idOf(head)
      return { customize: 'Customize sidebar', add: () => customize(), adds: (): MenuItem[] => [...(id ? [{ icon: 'grip' as const, name: `${id === 'pinned' || now().hidden.includes(id) ? 'Move or size' : 'Move, size or hide'} “${nameOf(id)}”`, more: () => does(id) }] : []),
        { icon: 'sidebar', name: 'Customize sidebar', more: hinted }] }
    },
    // What a thing's own menu offers, or nothing when it can't be pinned.
    pin(key: string): MenuItem[] {
      return now().pins.includes(key) ? [{ svg: icon('pin'), name: 'Unpin', run: () => unpin(key) }] : ship && port.thing(key) ? [{ svg: icon('pin'), name: 'Pin to sidebar', run: () => pin(key) }] : []
    },
  }
}
