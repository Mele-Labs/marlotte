import { menuUnder } from '../browser/page-list'
import { icon } from '../design/ui'
import { all, find, fromLayout, home, move, MOST, newId, put, reach, readable, remove, reorder, roomBeside, roomIn, settled, showing, stacked, step, tall, toLayout, TWELFTHS, widen, widths, type Arrangement, type Layout, type Placed, type Spot } from './arrangement'
import type { Host, Kind } from './block'
import { drag, type Drag } from './drag'
import { keeper, type LayoutsPort, type Standing } from './keep'
import { kinds, usual } from './kinds'
import { toaster } from './toast'

// The Voyage's overview as blocks he can move, size, add and remove. It knows no kind by name: what a
// block shows is its own folder's. `pane` holds the overview, and is redrawn whenever the Voyage is read
// again; the blocks stay the same elements through it, so words being typed and a place being read stay.
const kindOf = (name: string) => kinds.find(k => k.kind === name)
const least = (name: string) => kindOf(name)?.width ?? 3
const shortest = (name: string) => kindOf(name)?.height.least ?? 80
const nameOf = (name: string) => kindOf(name)?.name ?? 'Block'
const HEIGHTS = [['Compact height', 160], ['Standard height', 280], ['Tall height', 440]] as const
const BLANK = '<svg width="16" height="16" aria-hidden="true"></svg>'
const same = (a: Arrangement, b: Arrangement) => JSON.stringify(a) === JSON.stringify(b)
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, what: string, html = '') => {
  const el = document.createElement(tag)
  el.dataset[what] = ''
  el.innerHTML = html
  return el
}
type Item = { el: HTMLElement; body: HTMLElement; inner: HTMLElement; handle: HTMLButtonElement; given: string; shows: ReturnType<Kind['show']> }
// `own` is whether it is arranged for itself, and `newer` whether by a version this one can't read.
type Voyage = { now: Arrangement; past: Arrangement[]; ahead: Arrangement[]; read: boolean; own: boolean; newer: boolean; standing: Standing; keep?: ReturnType<typeof keeper> }

export function board(root: HTMLElement, pane: HTMLElement, lent: Omit<Host, 'part'>, port?: LayoutsPort) {
  const grid = make('div', 'board'), line = make('div', 'boardLine'), said = make('p', 'boardSaid'), note = make('p', 'boardNote'), tools = make('div', 'boardTools')
  const plus = make('button', 'boardAdd', icon('plus') + '<span>Add a block</span>')
  grid.dataset.columns = ''
  line.hidden = true
  said.setAttribute('role', 'status')
  said.className = 'visually-hidden'
  plus.type = 'button'
  plus.setAttribute('aria-haspopup', 'menu')
  tools.append(plus)
  grid.append(tools, note, line, said)
  const narrow = matchMedia('(max-width: 74.99em)'), scroller = pane.closest('main')!
  const voyages = new Map<string, Voyage>(), items = new Map<string, Item>(), toast = toaster(root, () => (items.get(last)?.handle ?? plus).focus({ preventScroll: true }))
  // `start` is what every Voyage he hasn't arranged shows: the Ship's own, or the design's.
  let start = usual, shipNewer = false
  let at: Voyage | undefined, slug = '', parts: Element[] = [], held: Drag | undefined, pulling: (() => void) | undefined, run = { id: '', at: 0 }, last = ''
  const host: Host = { ...lent, part: name => parts.find(el => el.hasAttribute('data-' + name)) }
  const say = (words: string) => { said.textContent = words }
  // What a newer version arranged is shown as the default, and isn't arranged from here.
  const newer = () => at?.newer ? 'A newer version of Marlotte arranged this page. Update Marlotte to see it that way, or to change it.'
    : shipNewer && at && !at.own ? 'A newer version of Marlotte arranged this Ship’s default. Update Marlotte to see it, or to change this page.' : ''
  const can = () => !!port && !!at?.read && !newer()
  const busy = () => !!held || !!pulling

  // A block with nothing to show takes no room, and has no handle.
  // Out of sight, nothing has a height, and what was known still holds.
  const mark = () => {
    if (!grid.getClientRects().length) return
    for (const [id, { el, body, inner }] of items) {
      const kind = kindOf(el.dataset.kind!), none = inner.querySelector(':scope > [data-board-empty]')
      none?.remove()
      // One he put there himself says that it is empty.
      if (kind?.empty && !inner.offsetHeight && !find(usual, id)) inner.append(none ?? make('div', 'boardEmpty', `<h2>${kind.name}</h2><p>${kind.empty}</p>`))
      el.toggleAttribute('data-unseen', !inner.offsetHeight)
      cut(body)
    }
  }
  // An edge with more past it fades, so a block made shorter never looks like all there is.
  const cut = (body: HTMLElement) => {
    body.toggleAttribute('data-above', !!body.style.height && body.scrollTop > 1)
    body.toggleAttribute('data-below', !!body.style.height && body.scrollHeight - body.scrollTop - body.clientHeight > 1)
  }
  let marking = 0
  const seen = new ResizeObserver(() => { marking ||= requestAnimationFrame(() => { marking = 0; mark() }) })
  // What he calls it: a Page's block by its Page, any other by its kind.
  const called = (id: string) => { const kind = kindOf(find(at!.now, id)!.kind); return (!kind?.once && items.get(id)?.inner.querySelector('h2')?.textContent) || kind?.name || 'Block' }
  const unseen = (id: string) => !!items.get(id)?.el.hasAttribute('data-unseen')

  function item(id: string): Item {
    const had = items.get(id)
    if (had) return had
    const block = find(at!.now, id)!, kind = kindOf(block.kind), el = make('section', 'boardBlock')
    el.dataset.boardBlock = id
    el.dataset.kind = block.kind
    const handle = make('button', 'boardHandle', icon('grip')), body = make('div', 'boardBody'), inner = make('div', 'boardInner'), edge = make('div', 'boardEdge')
    handle.type = 'button'
    handle.title = kind?.copies ? 'Drag to move, Option-drag to copy, press for more' : 'Drag to move, press for more'
    handle.setAttribute('aria-label', `Move or change ${nameOf(block.kind)}`)
    handle.setAttribute('aria-haspopup', 'menu')
    handle.setAttribute('aria-keyshortcuts', (kind?.copies ? 'Space Alt+Space' : 'Space') + ' Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown')
    body.append(inner)
    body.onscroll = () => cut(body)
    el.append(handle, body, edge)
    handle.onpointerdown = ev => { if (ev.button === 0 && can()) lift(id, ev) }
    handle.onclick = ev => { if (!ev.detail) more(id) }
    handle.onkeydown = ev => keys(id, ev)
    handle.onkeyup = ev => { if (ev.key === ' ') ev.preventDefault() }
    handle.onfocus = () => { last = id }
    handle.onblur = () => { if (held?.by === 'keys') held.cancel() }
    edge.onpointerdown = ev => { if (ev.button === 0 && can()) stretch(id, edge, ev) }
    edge.ondblclick = () => change(tall(at!.now, id, 0), `${nameOf(block.kind)} fits its contents`)
    const made = fill({ el, body, inner, handle }, block)
    items.set(id, made)
    return made
  }
  function fill(it: Omit<Item, 'given' | 'shows'>, block: Placed): Item {
    const { inner } = it
    seen.observe(inner)
    return Object.assign(it, { given: JSON.stringify(block.shows), shows: kindOf(block.kind)?.show(inner, host, block.shows) ?? { draw() { inner.innerHTML = '<p role="status">This version of Marlotte can’t show this block.</p>' } } })
  }
  // Another part chosen for it. The block stays, with new insides.
  function refill(it: Item, block: Placed) {
    it.shows.close?.()
    seen.unobserve(it.inner)
    const inner = make('div', 'boardInner')
    it.inner.replaceWith(inner)
    it.inner = inner
    fill(it, block)
  }

  // Puts every block in its place, moving only those out of it. A moved block keeps its scroll and focus.
  const into = (parent: Element, el: Element, before: Element | null) => {
    if (el.parentElement === parent && el.nextElementSibling === before) return
    const p = parent as Element & { moveBefore?(el: Element, before: Element | null): void }
    if (p.moveBefore && el.isConnected && parent.isConnected) p.moveBefore(el, before)
    else parent.insertBefore(el, before)
  }
  function place() {
    if (!at) return
    const shown = narrow.matches ? stacked(at.now) : at.now, fresh: Item[] = []
    for (const [id, it] of items) if (find(at.now, id)?.kind !== it.el.dataset.kind) { it.shows.close?.(); seen.unobserve(it.inner); it.el.remove(); items.delete(id) }
    grid.toggleAttribute('data-fixed', !can())
    grid.toggleAttribute('data-one', narrow.matches)
    note.textContent = newer()
    note.hidden = !note.textContent
    shown.forEach((row, r) => {
      let rowEl = grid.querySelectorAll<HTMLElement>(':scope > [data-board-row]')[r]
      if (!rowEl) grid.insertBefore(rowEl = make('div', 'boardRow'), line)
      const own = widths(row), usualSplit = row.length === 2 && row.some(c => !c.width)
      rowEl.toggleAttribute('data-usual', usualSplit)
      row.forEach((column, n) => {
        let el = rowEl.children[n] as HTMLElement | undefined
        if (!el) {
          rowEl.append(el = make('div', 'boardColumn'))
          const split = make('div', 'boardSplit')
          split.onpointerdown = ev => { if (ev.button === 0 && can()) stretchColumn(split, ev) }
          el.append(split)
        }
        el.style.setProperty('--w', String(own[n]))
        column.blocks.forEach((b, i) => {
          const known = items.has(b.id), it = item(b.id)
          into(el, it.el, el.querySelectorAll(':scope > [data-board-block]')[i] === it.el ? it.el.nextElementSibling : el.querySelectorAll(':scope > [data-board-block]')[i] ?? el.querySelector(':scope > [data-board-split]'))
          it.body.style.height = b.height ? b.height + 'px' : ''
          if (known && it.given !== JSON.stringify(b.shows)) refill(it, b)
          else if (known) return
          fresh.push(it)
        })
      })
    })
    grid.querySelectorAll<HTMLElement>(':scope > [data-board-row]').forEach((rowEl, r) => {
      if (!shown[r]) return rowEl.remove()
      ;[...rowEl.children].slice(shown[r].length).forEach(el => el.remove())
    })
    for (const it of fresh) it.shows.draw()
    mark()
    return fresh
  }

  // ---- Changing it ----
  const calm = () => root.dataset.reduce === 'on' || (root.dataset.reduce !== 'off' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  const speed = () => { const css = getComputedStyle(root); return { duration: parseFloat(css.getPropertyValue('--t-standard')) || 0, easing: css.getPropertyValue('--ease').trim() || 'linear' } }
  // Blocks slide from where they were, the one dropped from under the pointer.
  function slide(run: () => void, from?: { id: string; rect: DOMRect }) {
    if (calm()) return run()
    const was = new Map([...items].map(([id, it]) => [id, it.el.getBoundingClientRect()]))
    if (from) was.set(from.id, from.rect)
    run()
    const timing = speed()
    for (const [id, it] of items) {
      const a = was.get(id), b = it.el.getBoundingClientRect()
      if (!b.height) continue
      if (!a) it.el.animate([{ opacity: 0 }, { opacity: 1 }], timing)
      else if (a.height && (Math.abs(a.left - b.left) > 1 || Math.abs(a.top - b.top) > 1))
        it.el.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)`, zIndex: id === from?.id ? 1 : 0 }, { transform: 'none', zIndex: id === from?.id ? 1 : 0 }], timing)
    }
  }
  function set(next: Arrangement, from?: Parameters<typeof slide>[1]) {
    at!.now = next
    slide(() => void place(), from)
    // While a new default is on its way, what matches the old one is his own, or it would change under him.
    at!.own = !same(next, start) || !ship?.settled()
    at!.keep?.save(at!.own ? toLayout(next) : null)
  }
  // One change is one step of undo. A run of the same key on one block is one change.
  function change(next: Arrangement, words: string, more: { undo?: string; from?: Parameters<typeof slide>[1]; run?: string } = {}) {
    if (!at || !can() || same(next, at.now)) return
    const joins = !!more.run && run.id === more.run && performance.now() - run.at < 1000
    run = { id: more.run ?? '', at: performance.now() }
    if (!joins) at.past = [...at.past.slice(-49), at.now]
    at.ahead = []
    set(next, more.from)
    say(words)
    if (more.undo) toast.show(more.undo, [['Undo', () => undo(false), '⌘Z']])
    else if (!joins && at.standing === 'kept') toast.hide()
  }
  function undo(again: boolean): boolean {
    const field = document.activeElement as HTMLElement | null
    if (!at || !can() || busy() || !grid.getClientRects().length || document.querySelector('dialog[open]') || field?.matches('input, textarea, [contenteditable]')) return false
    const from = again ? at.ahead : at.past, to = again ? at.past : at.ahead, next = from.pop()
    if (!next) return false
    to.push(at.now)
    run = { id: '', at: 0 }
    const id = field?.closest<HTMLElement>('[data-board-block]')?.dataset.boardBlock
    set(next)
    if (at.standing === 'kept') toast.hide()
    if (id) items.get(id)?.handle.focus({ preventScroll: true })
    say(again ? 'Done again' : 'Undone')
    return true
  }
  const describe = (spot: Spot, rest: Arrangement) => {
    if (spot.in === 'row') return 'A row of its own'
    if (spot.in === 'side') return spot.column ? 'A new column on the right' : 'A new column on the left'
    const row = rest[spot.row], blocks = row[spot.column].blocks.filter(b => !unseen(b.id))
    const side = row.length < 2 ? '' : (row.length === 2 ? ['Left', 'Right'] : ['Left', 'Middle', 'Right'])[spot.column]
    const n = row[spot.column].blocks.slice(0, spot.at).filter(b => !unseen(b.id)).length + 1
    return side ? `Column ${side}, position ${n} of ${blocks.length + 1}` : `Position ${n} of ${blocks.length + 1}`
  }

  // ---- Moving ----
  // A copy is a second view of the same thing, with its own place and size.
  function begin(id: string, by: Drag['by'], ev?: PointerEvent, copying = false, first?: DOMRect) {
    const one = narrow.matches, list = one ? stacked(at!.now) : at!.now
    const own = find(list, id)!, block = copying ? { ...own, id: newId(at!.now), place: 0 } : own, rest = copying ? list : remove(list, id), it = items.get(id)!, name = called(id)
    const refused = copying ? uncopied(id) : undefined
    toast.hide()
    held = drag({
      by, copying, refused, one, id, el: it.el, grid, line, scroller, rest, start: copying ? below(list, id) : home(list, id), pointer: ev, first,
      block: other => items.get(other)?.el, unseen,
      room: (row, n) => n === undefined ? roomBeside(row, block.kind, least) : roomIn(row, n, block.kind, least),
      aimed: spot => { if (by === 'keys') say(describe(spot, rest)) },
      end(spot, from) {
        held = undefined
        if (copying) {
          if (!spot) {
            say(refused ? `${name}. ${refused}` : 'Cancelled')
            follow()
          }
          else change(one ? reorder(put(at!.now, block, below(at!.now, id), least), all(put(rest, block, spot, least)).map(b => b.id)) : put(at!.now, block, spot, least),
            `${name} copied. ${describe(spot, rest)}`, { undo: `Copied “${name}”`, from: from && { id: block.id, rect: from } })
          const now = items.get(block.id) ?? it
          now.handle.focus({ preventScroll: true })
          if (by === 'keys' && spot) now.el.scrollIntoView({ block: 'nearest' })
          return
        }
        const next = !spot || JSON.stringify(spot) === JSON.stringify(home(list, id)) ? at!.now : one ? reorder(at!.now, all(put(rest, block, spot, least)).map(b => b.id)) : move(at!.now, id, spot, least)
        if (same(next, at!.now)) {
          slide(() => {}, from && { id, rect: from })
          say(spot ? `${name} stays where it was` : 'Cancelled')
          follow()
        } else change(next, `${name} moved. ${describe(spot!, rest)}`, { undo: `Moved “${name}”`, from: from && { id, rect: from } })
        it.handle.focus({ preventScroll: true })
        if (by === 'keys' && spot) it.el.scrollIntoView({ block: 'nearest' })
      },
    })
    return held
  }
  const uncopied = (id: string) => !kindOf(find(at!.now, id)!.kind)?.copies ? 'Can’t be copied' : all(at!.now).length >= MOST ? 'This page is full' : undefined
  // A press that doesn't move opens the menu, as it does on a Page. Option makes it a copy, for as long
  // as it is held.
  function lift(id: string, down: PointerEvent) {
    const { handle } = items.get(id)!
    down.preventDefault()
    handle.focus({ preventScroll: true })
    handle.setPointerCapture(down.pointerId)
    let moving: Drag | undefined, last = down
    const first = items.get(id)!.el.getBoundingClientRect()
    const turn = (copying: boolean) => {
      if (moving && (held !== moving || moving.copying === copying)) return
      moving?.stop()
      moving = begin(id, 'pointer', down, copying, first)
      if (copying) say(uncopied(id) ?? 'Copy')
    }
    const option = (ev: KeyboardEvent) => { if (moving && ev.key === 'Alt') { turn(ev.type === 'keydown'); moving.to(last.clientX, last.clientY) } }
    document.addEventListener('keydown', option, true)
    document.addEventListener('keyup', option, true)
    const stop = () => {
      handle.onpointermove = handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = null
      document.removeEventListener('keydown', option, true)
      document.removeEventListener('keyup', option, true)
    }
    handle.onpointermove = ev => {
      last = ev
      if (!moving && Math.hypot(ev.clientX - down.clientX, ev.clientY - down.clientY) < 4) return
      turn(ev.altKey)
      moving!.to(ev.clientX, ev.clientY)
    }
    handle.onpointerup = () => { stop(); if (!moving) more(id); else if (held === moving) moving.drop() }
    handle.onpointercancel = handle.onlostpointercapture = () => { stop(); if (held === moving) moving?.cancel() }
  }
  function keys(id: string, ev: KeyboardEvent) {
    if (!can() || ev.isComposing) return
    const arrow = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as const)[ev.key], block = find(at!.now, id)!, name = called(id)
    const done = () => { ev.preventDefault(); ev.stopPropagation() }
    if (held) {
      done()
      if (held.by !== 'keys') { if (ev.key === 'Escape') held.cancel(); return }
      if (ev.key === ' ' || ev.key === 'Enter') { if (!ev.repeat) held.drop() }
      else if (ev.key === 'Escape') held.cancel()
      else if (arrow) {
        const to = step(held.rest, block.kind, held.spot, arrow, least, unseen)
        if (!narrow.matches || to.in === 'column' && (arrow === 'up' || arrow === 'down')) held.aim(to)
      }
      return
    }
    if (ev.code === 'Space' && ev.altKey) {
      done()
      if (ev.repeat) return
      const refused = uncopied(id)
      if (refused) return say(`${name}. ${refused}`)
      begin(id, 'keys', undefined, true)
      return say(`${name}, a copy picked up. Arrows move it, Space puts it down, Escape cancels.`)
    }
    if (ev.key === ' ') { done(); if (!ev.repeat) { begin(id, 'keys'); say(`${name} picked up. Arrows move it, Space puts it down, Escape cancels.`) } return }
    if (ev.key === 'Backspace' || ev.key === 'Delete') { done(); return drop(id) }
    if (!ev.altKey || ev.metaKey || ev.ctrlKey || !arrow) return
    done()
    if (arrow === 'up' || arrow === 'down') {
      const kind = kindOf(block.kind), now = block.height || Math.round(items.get(id)!.body.offsetHeight / 4) * 4
      const height = Math.max(shortest(block.kind), now + (arrow === 'up' ? -1 : 1) * (ev.shiftKey ? 40 : 4))
      return change(tall(at!.now, id, height), `Height ${height}`, { run: 'height ' + id })
    }
    if (narrow.matches) return say('Widths change in a wider window')
    const spot = where(at!.now, id), row = at!.now[spot.row], w = widths(row)[spot.column]
    change(widen(at!.now, spot.row, spot.column, w + (arrow === 'left' ? -1 : 1), least), 'Width changed', { run: 'width ' + id })
    const wide = widths(at!.now[spot.row])[spot.column]
    say(wide === w ? 'As far as it goes' : `Width ${wide} of ${TWELFTHS}`)
  }
  function where(a: Arrangement, id: string) {
    const row = a.findIndex(r => r.some(c => c.blocks.some(b => b.id === id)))
    return { row, column: a[row].findIndex(c => c.blocks.some(b => b.id === id)) }
  }

  // ---- Sizing ----
  // One pointer drag on an edge: `to` each frame, then `end` once, or `undone` on Escape.
  function pull(edge: HTMLElement, down: PointerEvent, to: (dx: number, dy: number) => void, end: () => void, undone: () => void) {
    down.preventDefault()
    edge.setPointerCapture(down.pointerId)
    const top = scroller.scrollTop
    grid.dataset.pulling = edge.matches('[data-board-edge]') ? 'height' : 'width'
    edge.dataset.on = ''
    let last: PointerEvent | undefined, frame = 0
    const paint = () => { frame = 0; if (last) to(last.clientX - down.clientX, last.clientY - down.clientY + scroller.scrollTop - top) }
    const stop = (finish: () => void) => {
      cancelAnimationFrame(frame)
      edge.onpointermove = edge.onpointerup = edge.onpointercancel = edge.onlostpointercapture = null
      document.removeEventListener('keydown', escape, true)
      delete grid.dataset.pulling
      delete edge.dataset.on
      pulling = undefined
      finish()
      follow()
    }
    const escape = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); stop(undone) } }
    document.addEventListener('keydown', escape, true)
    pulling = () => stop(undone)
    edge.onpointermove = ev => { last = ev; frame ||= requestAnimationFrame(paint) }
    edge.onpointerup = () => stop(() => { paint(); end() })
    edge.onpointercancel = edge.onlostpointercapture = () => stop(undone)
  }
  function stretch(id: string, edge: HTMLElement, down: PointerEvent) {
    const it = items.get(id)!, block = find(at!.now, id)!, from = it.body.offsetHeight, floor = shortest(block.kind)
    let height = block.height
    pull(edge, down, (_, dy) => { it.body.style.height = (height = Math.max(floor, Math.round((from + dy) / 4) * 4)) + 'px'; cut(it.body) },
      () => change(tall(at!.now, id, height), `${nameOf(block.kind)}, height ${height}`), () => void place())
  }
  function stretchColumn(split: HTMLElement, down: PointerEvent) {
    const el = split.parentElement!, rowEl = el.parentElement!, r = [...grid.querySelectorAll(':scope > [data-board-row]')].indexOf(rowEl), n = [...rowEl.children].indexOf(el)
    const row = at!.now[r], gap = parseFloat(getComputedStyle(rowEl).columnGap), part = (rowEl.clientWidth + gap) / TWELFTHS
    const cols = [...rowEl.children] as HTMLElement[], from = cols.map(c => (c.offsetWidth + gap) / part), [low, high] = reach(row, n, least), next = cols[n + 1]
    // Whatever the design's own split is, the pointer starts from where the edge is now.
    let w = from[n]
    const paint = (all: number[]) => { rowEl.removeAttribute('data-usual'); cols.forEach((c, i) => c.style.setProperty('--w', String(all[i]))) }
    pull(split, down, dx => {
      w = Math.max(low, Math.min(high, from[n] + dx / part))
      paint(from.map((x, i) => i === n ? w : i === n + 1 ? from[n] + from[i] - w : x))
    }, () => {
      if (Math.abs(w - from[n]) < .02) return void place()
      const was = cols.map(c => c.offsetWidth), before = widths(row), to = Math.round(w)
      // The nearest twelfth, even when that is the width the row already counts as having.
      const sized = widen(row.some(c => !c.width) ? at!.now.map((x, i) => i !== r ? x : x.map((c, k) => ({ ...c, width: before[k] }))) : at!.now, r, n, to, least)
      change(sized, `Width ${to} of ${TWELFTHS}`)
      if (!calm()) cols.forEach((c, i) => c.offsetWidth !== was[i] && (i === n || c === next) && c.animate([{ flexBasis: was[i] + 'px' }, { flexBasis: c.offsetWidth + 'px' }], speed()))
    }, () => void place())
  }

  // ---- Adding and removing ----
  function drop(id: string) {
    const block = find(at!.now, id)!, kind = kindOf(block.kind), name = called(id)
    if (kind?.stays) return say(`${name} can move, and always stays on the page`)
    const order = all(stacked(at!.now)).filter(b => !unseen(b.id)), next = order[order.findIndex(b => b.id === id) + 1] ?? order.at(-2)
    change(remove(at!.now, id), `${name} removed`, { undo: `Removed “${name}”` })
    if (next) items.get(next.id)?.handle.focus({ preventScroll: true })
  }
  async function add(kind: Kind, after?: string) {
    const voyage = at, shows = kind.choose ? await kind.choose(host) : {}
    if (!shows || !at || at !== voyage || !can()) return (after && items.get(after)?.handle || plus).focus({ preventScroll: true })
    // One that is there with nothing to show gives way to the one he asked for.
    const old = kind.once && all(at.now).find(b => b.kind === kind.kind), base = old ? remove(at.now, old.id) : at.now, id = newId(at.now)
    const under = after && find(base, after) ? after : undefined
    const want = under ? below(base, under) : roomiest(base)
    // A row with no room for it gets one of its own after it.
    const spot: Spot = want.in === 'column' && !roomIn(base[want.row], want.column, kind.kind, least) ? { in: 'row', row: want.row + 1 } : want
    let next = put(base, { id, kind: kind.kind, shows, height: kind.height.first, place: 0 }, spot, least)
    if (narrow.matches) {
      const order = all(stacked(next)).map(b => b.id).filter(x => x !== id)
      order.splice(under ? order.indexOf(under) + 1 : order.length, 0, id)
      next = reorder(next, order)
    }
    change(next, `${kind.name} added`, { undo: `Added “${kind.name}”` })
    const it = items.get(id)!
    it.el.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' })
    it.handle.focus({ preventScroll: true })
  }
  async function choose(id: string) {
    const voyage = at, block = find(at!.now, id)!, name = called(id), shows = await kindOf(block.kind)!.choose!(host, block.shows)
    if (at !== voyage || !find(at!.now, id)) return
    if (shows) change(showing(at!.now, id, shows), `${name} changed`, { undo: `Changed “${name}”` })
    items.get(id)!.handle.focus({ preventScroll: true })
  }
  const below = (a: Arrangement, id: string): Spot => { const { row, column } = where(a, id); return { in: 'column', row, column, at: a[row][column].blocks.findIndex(b => b.id === id) + 1 } }
  // The end of the last row's shortest column, which is where there is room.
  function roomiest(a: Arrangement): Spot {
    if (!a.length) return { in: 'row', row: 0 }
    const row = a.length - 1, ends = a[row].map(c => Math.max(0, ...c.blocks.map(b => items.get(b.id)!.el.getBoundingClientRect().bottom))), column = ends.indexOf(Math.min(...ends))
    return { in: 'column', row, column, at: a[row][column].blocks.length }
  }
  // A menu speaks of the Voyage it was opened on, and does nothing to another.
  function menu(button: HTMLElement, label: string, rows: Parameters<typeof menuUnder>[3]) {
    const voyage = at
    menuUnder(root, button, label, rows.map(([name, act, ...rest]) => [name, () => { if (at === voyage) act() }, ...rest] as typeof rows[number]))
  }
  function adding(button: HTMLElement, after?: string) {
    const have = new Set(all(at!.now).filter(b => !unseen(b.id)).map(b => b.kind)), full = all(at!.now).length >= MOST
    const more = kinds.filter(k => !(k.once && have.has(k.kind)) && (!k.choose || lent.pages))
    menu(button, 'Add a block', [...more.map(k => [k.name, () => void add(k, after), full, icon(k.icon)] as Parameters<typeof menuUnder>[3][number]),
      ...(after ? [] : [
        ['Return to the default', () => change(start, 'Back to the default', { undo: 'Back to the default' }), shipNewer || same(at!.now, start), icon('reset')],
        // Once this Ship has a default of its own, the design's is still here.
        ...(same(start, usual) ? [] : [['Use Marlotte’s arrangement', () => change(usual, 'Marlotte’s arrangement', { undo: 'Back to Marlotte’s arrangement' }), same(at!.now, usual), icon('reset')]]),
        ['Make this the Ship’s default', () => makeDefault(at!.now), shipNewer || same(at!.now, start), icon('check')],
      ] as Parameters<typeof menuUnder>[3])])
  }
  plus.onclick = () => adding(plus)
  function more(id: string) {
    if (!can()) return
    const it = items.get(id)!, block = find(at!.now, id)!, kind = kindOf(block.kind), name = called(id)
    menu(it.handle, name, [
      ...(kind?.rechoose && lent.pages ? [[kind.rechoose, () => void choose(id), false, icon('page')] as Parameters<typeof menuUnder>[3][number]] : []),
      ['Add below', () => adding(it.handle, id), false, icon('plus')],
      ['Fit its contents', () => change(tall(at!.now, id, 0), `${name} fits its contents`), !block.height, block.height ? BLANK : icon('check')],
      ...HEIGHTS.map(([label, height]) => [label, () => change(tall(at!.now, id, height), `${name}, ${label}`), height < shortest(block.kind) || block.height === height, block.height === height ? icon('check') : BLANK] as Parameters<typeof menuUnder>[3][number]),
      ...(kind?.stays ? [] : [['Remove', () => drop(id), false, icon('close')] as Parameters<typeof menuUnder>[3][number]]),
    ])
  }

  // ---- Keeping it ----
  // What every Voyage he hasn't arranged shows. It changes here once the Engine has it.
  let shipNow: Standing = 'kept'
  const ship = port && keeper(port, undefined, (now, saved) => {
    shipNow = now
    if (now !== 'kept') return trouble()
    toast.hide('trouble')
    const before = start
    begins(saved ?? null)
    toast.show('Voyages you haven’t arranged now start like this', [['Undo', () => makeDefault(before)]])
    say('Made the Ship’s default')
    trouble()
  })
  const makeDefault = (next: Arrangement) => ship!.save(same(next, usual) ? null : toLayout(next))
  // A new default. Every Voyage he hasn't arranged shows it, and none is saved for it.
  function begins(layout: Layout | null) {
    shipNewer = !readable(layout)
    start = layout && !shipNewer ? whole(layout) : usual
    follow()
  }
  function follow() {
    for (const voyage of voyages.values()) {
      if (voyage.own || voyage === at && busy()) continue
      const moved = !same(voyage.now, start)
      voyage.now = start
      if (voyage === at) moved ? slide(() => void place()) : place()
    }
  }
  function told(voyage: Voyage, now: Standing) {
    voyage.standing = now
    if (now === 'conflict' && voyage.keep!.newer()) voyage.newer = true
    if (voyage !== at) return
    if (voyage.newer) place()
    trouble()
  }
  // What the Engine has for a Voyage, which is none, one to show, or one this version can't read.
  function shows(voyage: Voyage, layout: Layout | null) {
    voyage.own = !!layout
    voyage.newer = !readable(layout)
    voyage.now = layout && !voyage.newer ? whole(layout) : start
  }
  type Mine = [name: string, run: () => void]
  // One thing at a time: this Voyage's, then the Ship's.
  function trouble() {
    const voyage = at!, now = voyage.standing
    if (now === 'kept' && shipNow === 'conflict') return toast.show(ship!.newer() ? 'A newer version of Marlotte arranged the Ship’s default too, so yours can’t be kept.' : 'The Ship’s default was changed somewhere else too.', [...(ship!.newer() ? [] : [['Use mine', () => ship!.mine()] as Mine]), ['Keep theirs', () => {
      shipNow = 'kept'
      begins(ship!.others())
    }]], 'trouble')
    if (now === 'kept' && shipNow === 'unsaved') return toast.show('The Ship’s default isn’t saved. The Engine isn’t answering.', [['Try again', () => ship!.mine()]], 'trouble')
    if (now === 'kept') return toast.hide('trouble')
    if (now === 'unsaved') return toast.show('This arrangement isn’t saved. The Engine isn’t answering.', [['Try again', () => voyage.keep!.mine()]], 'trouble')
    toast.show(voyage.newer ? 'A newer version of Marlotte arranged this page too, so your change can’t be kept.' : 'This page was arranged somewhere else too.', [...(voyage.newer ? [] : [['Keep mine', () => voyage.keep!.mine()] as Mine]), ['Use theirs', () => {
      voyage.standing = 'kept'
      voyage.past.push(voyage.now)
      voyage.ahead = []
      shows(voyage, voyage.keep!.others())
      slide(() => void place())
      say('Now arranged as it is elsewhere')
    }]], 'trouble')
  }
  // What must always be there is, whoever wrote the arrangement.
  function whole(layout: Layout): Arrangement {
    let a = settled(fromLayout(layout), least, shortest)
    for (const k of kinds) if (k.stays && !all(a).some(b => b.kind === k.kind)) a = put(a, { id: newId(a), kind: k.kind, shows: {}, height: 0, place: 0 }, { in: 'row', row: 0 }, least)
    return a
  }
  function open(next: string) {
    if (slug === next && at) return
    leave()
    for (const it of items.values()) { it.shows.close?.(); seen.unobserve(it.inner); it.el.remove() }
    items.clear()
    toast.hide('trouble')
    toast.hide()
    run = { id: '', at: 0 }
    slug = next
    at = voyages.get(next)
    if (at) {
      trouble()
      return look(at)
    }
    const voyage: Voyage = at = { now: start, past: [], ahead: [], read: false, own: false, newer: false, standing: 'kept' }
    voyages.set(next, voyage)
    if (port) voyage.keep = keeper(port, next, now => told(voyage, now))
    trouble()
    look(voyage)
  }
  // Reads what the Engine has, and takes it unless something here isn't saved yet.
  function look(voyage: Voyage) {
    const first = !voyage.read
    if (!voyage.keep || !voyage.keep.settled() || busy()) return
    if (first) {
      grid.dataset.reading = ''
      setTimeout(() => delete grid.dataset.reading, 300)
    }
    void voyage.keep.read(ship, () => voyage !== at || !busy()).then(kept => {
      if (voyage === at) delete grid.dataset.reading
      if (kept?.ship) begins(kept.ship.layout)
      if (!kept?.own) return
      const was = voyage.now
      voyage.read = true
      shows(voyage, kept.own.layout)
      if (voyage !== at) return
      if (first || same(was, voyage.now)) place()
      else slide(() => void place())
    })
  }
  function leave() {
    held?.cancel()
    pulling?.()
    for (const it of items.values()) it.shows.away?.()
    toast.hide()
  }

  narrow.addEventListener('change', () => { held?.cancel(); place() })
  window.addEventListener('focus', () => { if (at && grid.isConnected) look(at) })
  document.addEventListener('keydown', ev => {
    if (!(ev.metaKey || ev.ctrlKey) || ev.altKey || ev.key.toLowerCase() !== 'z' || ev.defaultPrevented) return
    if (undo(ev.shiftKey)) ev.preventDefault()
  })
  // Home and other places can take the conversation while this is out of sight.
  new MutationObserver(() => { if (grid.isConnected) { if (pane.hidden) leave(); else for (const it of items.values()) it.shows.draw() } }).observe(pane, { attributes: true, attributeFilter: ['hidden'] })

  const keepers = () => [ship, ...[...voyages.values()].map(v => v.keep)].filter(k => !!k)
  return {
    undo,
    // Whether the Engine doesn't have something he arranged yet.
    unkept: () => keepers().some(k => !k.settled()),
    close: async () => (await Promise.all(keepers().map(k => k.close()))).every(Boolean),
    // The crew came, went or changed. A block that shows one of them looks again.
    refresh() { if (grid.getClientRects().length) for (const it of items.values()) it.shows.draw() },
    // Draws the overview around the blocks. Anything else in the pane replaces them.
    draw(html: string, voyage?: string) {
      const t = document.createElement('template')
      t.innerHTML = html
      const next = t.content.firstElementChild as HTMLElement, columns = voyage === undefined ? undefined : next.querySelector('[data-columns]')
      if (!columns || voyage === undefined) {
        if (grid.isConnected) leave()
        return pane.replaceChildren(t.content)
      }
      parts = [...columns.children]
      const now = grid.parentElement
      if (now && grid.isConnected && slug === voyage) {
        // The blocks never leave the page, so a caret in one stays.
        for (const { name } of [...now.attributes]) if (!next.hasAttribute(name)) now.removeAttribute(name)
        for (const { name, value } of [...next.attributes]) if (now.getAttribute(name) !== value) now.setAttribute(name, value)
        for (const child of [...now.childNodes]) if (child !== grid) child.remove()
        let after = false
        for (const child of [...next.childNodes]) {
          if (child === columns) after = true
          else if (after) now.append(child)
          else now.insertBefore(child, grid)
        }
      } else {
        columns.replaceWith(grid)
        pane.replaceChildren(next)
      }
      open(voyage)
      const fresh = new Set(place())
      for (const it of items.values()) if (!fresh.has(it)) it.shows.draw()
      mark()
    },
  }
}
