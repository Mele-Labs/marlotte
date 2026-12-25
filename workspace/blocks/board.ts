import { itemOf, popMenu, type MenuItem, type MenuRow } from '../browser/menu'
import { lights, relight } from '../browser/patch'
import { icon } from '../design/ui'
import { all, find, home, move, MOST, newId, put, reach, remove, reorder, restore, roomBeside, roomIn, showing, stacked, step, tall, TWELFTHS, widen, widths, type Arrangement, type Column, type Placed, type Spot } from './arrangement'
import { addedAway, nothing, type Host, type Kind } from './block'
import { drag, type Drag } from './drag'
import { overview, type Place } from './kinds'
import { arranging, type LayoutsPort } from './state'
import { latest } from './latest'
import { standOn, toaster, toastOver } from './toast'

// A page as blocks he can move, size, add and remove: the Voyage's overview, and Home. It knows no kind by name: what a
// block shows is its own folder's, and what there is on which page is the `Place` it is given. `pane` holds the overview, and is redrawn whenever the Voyage is read
// again; the blocks stay the same elements through it, so words being typed and a place being read stay.
const HEIGHTS = [['Compact height', 160], ['Standard height', 280], ['Tall height', 440]] as const
const BLANK = '<svg width="16" height="16" aria-hidden="true"></svg>'
const same = (a: Arrangement, b: Arrangement) => JSON.stringify(a) === JSON.stringify(b)
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, what: string, html = '') => {
  const el = document.createElement(tag)
  el.dataset[what] = ''
  el.innerHTML = html
  return el
}
type Row = MenuRow | MenuItem
type At = { x: number; y: number }
type Item = { el: HTMLElement; body: HTMLElement; inner: HTMLElement; handle: HTMLButtonElement; given: string; shows: ReturnType<Kind['show']> }

export function board(root: HTMLElement, pane: HTMLElement, lent: Omit<Host, 'part' | 'again' | 'approve'> & { dress(): void }, port?: LayoutsPort, { kinds, usual, words, cover, was: stood, left, unread }: Place = overview) {
  const kindOf = (name: string) => kinds.find(k => k.kind === name)
  const least = (name: string) => kindOf(name)?.width ?? 3
  const shortest = (name: string) => kindOf(name)?.height.least ?? 80
  const share = (name: string) => kindOf(name)?.share ?? 1
  // The words of a heading, without a count beside them.
  const heading = (el?: Element | null) => [...el?.querySelector('h2')?.childNodes ?? []].filter(x => x.nodeType === Node.TEXT_NODE).map(x => x.textContent).join('').trim()
  // A block headed by what it holds goes by that, here or not.
  const nameOf = (name: string) => { const kind = kindOf(name); return kind?.headed && heading(document.getElementById(kind.headed)?.parentElement ?? named(parts, kind.headed)) || kind?.name || 'Block' }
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
  // One column when the page itself hasn't the room for more, whatever takes it: a small window, a wide sidebar or First
  // mate beside it. Out of sight it has no width, and stays as it was.
  const narrow = { matches: false }
  const fits = () => {
    if (!grid.offsetWidth) return false
    const was = narrow.matches
    narrow.matches = grid.offsetWidth < parseFloat(getComputedStyle(grid).getPropertyValue('--board-wide'))
    return was !== narrow.matches
  }
  const scroller = pane.closest('main')!
  const items = new Map<string, Item>(), toast = toaster(root, () => (items.get(last)?.handle ?? plus).focus({ preventScroll: true }))
  // How it is arranged, and everything that can happen to that, is state.ts. This draws it.
  const core = arranging(port, { usual, least, shortest, stays: kinds.filter(k => k.stays).map(k => k.kind) }, what => told(what))
  let drawn: Arrangement | undefined
  let slug = '', parts: Element[] = [], came = '', page = '', pristine: Element[] | undefined, drawing = false, held: Drag | undefined, pulling: (() => void) | undefined, run = { id: '', at: 0 }, last = ''
  const named = (all: Element[], name: string) => all.find(el => el.hasAttribute('data-' + name))
  const sections = (html: string) => { const t = document.createElement('template'); t.innerHTML = html; return [...t.content.querySelector('[data-columns]')!.children] }
  const host: Host = { ...lent, part: name => named(parts, name), again: name => named(pristine ??= sections(came), name),
    approve: () => all(core.now()).some(b => b.kind === 'plan') ? undefined : parts.find(el => el.matches('[data-plan-column]') && el.querySelector('[data-approve]')) }
  const say = (words: string) => { said.textContent = words }
  // What a newer version arranged is shown as the default, and isn't arranged from here.
  const newer = () => core.newer() ? 'A newer version of Marlotte arranged this page. Update Marlotte to see it that way, or to change it.'
    : core.shipNewer() && !core.own() ? 'A newer version of Marlotte arranged this Ship’s default. Update Marlotte to see it, or to change this page.' : unread?.() ? words.unread! : ''
  const { can } = core

  // A block with nothing to show takes no room, and has no handle.
  // Out of sight, nothing has a height, and what was known still holds.
  const mark = () => {
    if (!grid.getClientRects().length) return
    covering()
    for (const [id, { el, body, inner }] of items) {
      const kind = kindOf(el.dataset.kind!), none = inner.querySelector(':scope > [data-board-empty]')
      none?.remove()
      // One he put there himself says that it is empty.
      if (kind?.empty && !inner.offsetHeight && (inner.dataset.away ? none : !find(usual, id))) inner.append(nothing(inner, none, kind.name, inner.dataset.away || kind.empty))
      el.toggleAttribute('data-unseen', !inner.offsetHeight)
      cut(body)
      whole(id)
    }
    // Until there are two things on the page, there is nothing to arrange. A picture that says there is nothing yet isn't one.
    grid.toggleAttribute('data-lone', !core.own() && [...items].filter(([id, { inner }]) => !unseen(id) && !inner.querySelector('[data-empty-place]')).length < 2)
  }
  // An edge with more past it fades, so a block made shorter never looks like all there is.
  const cut = (body: HTMLElement) => {
    const sized = !!(body.style.height || body.style.maxHeight)
    body.toggleAttribute('data-above', sized && body.scrollTop > 1)
    body.toggleAttribute('data-below', sized && body.scrollHeight - body.scrollTop - body.clientHeight > 1)
  }
  // Where each row of a list ends, from the top of its block. Cards side by side are one row.
  const ends = ({ inner }: Item, rows: string) => {
    const top = inner.getBoundingClientRect().top
    return [...new Set([...inner.querySelectorAll(rows)].filter(x => x.getClientRects().length).map(x => Math.ceil(x.getBoundingClientRect().bottom - top)))].sort((a, b) => a - b)
  }
  // A list ends at the last whole row that fits, or its first, and says how many more there are. What is past that can't
  // be reached by the keyboard either. Gives the height it was given back, or 0 once all of it fits.
  function whole(id: string, height = find(core.now(), id)?.height ?? 0): number {
    const it = items.get(id)!, rows = kindOf(it.el.dataset.kind!)?.rows
    if (!rows) return height
    const at = ends(it, rows), end = at.filter(y => y <= height + 1).at(-1) ?? at[0], more = it.el.querySelector<HTMLButtonElement>(':scope > [data-board-more]')
    const past = !height || !at.length || end === at.at(-1) ? 0 : end, top = it.inner.getBoundingClientRect().top
    it.body.style.maxHeight = ''
    it.body.style.height = past ? past + 'px' : ''
    it.body.toggleAttribute('data-rows', !!past)
    let left = 0
    for (const x of it.inner.querySelectorAll<HTMLElement>(`${rows}, h3, p`)) {
      const out = !!past && x.getClientRects().length > 0 && x.getBoundingClientRect().top - top >= past - 1
      x.toggleAttribute('data-past', out)
      if (out && x.matches(rows)) left++
    }
    if (!left) more?.remove()
    else {
      const button = more ?? make('button', 'boardMore')
      button.textContent = `${left} more`
      button.setAttribute('aria-label', `${left} more in ${called(id)}`)
      if (!more) {
        button.type = 'button'
        button.onclick = () => { change(tall(core.now(), id, 0), `All of ${called(id)} shows`, { undo: `All of “${called(id)}” shows` }); it.handle.focus({ preventScroll: true }) }
        it.body.after(button)
      }
    }
    return past
  }
  // One row more or fewer, or nothing when there isn't one. 0 is all of it.
  function row(id: string, by: 1 | -1): number | undefined {
    const it = items.get(id)!, at = ends(it, kindOf(it.el.dataset.kind!)!.rows!), now = it.body.hasAttribute('data-rows') ? at.indexOf(it.body.offsetHeight) : at.length - 1, to = now + by
    return to < 0 || to >= at.length ? undefined : to === at.length - 1 ? 0 : at[to]
  }
  // What stands over the foot of the page, such as Home's message box. A block comes into view above it, and so does what
  // was just done.
  const covered = () => { const el = cover && pane.querySelector<HTMLElement>(cover); return el && el.childElementCount ? el.offsetHeight : 0 }
  function covering(toast = 0) {
    grid.style.setProperty('--board-cover', covered() + toast + 'px')
    standOn(root, covered())
  }
  const into = (el: HTMLElement) => {
    covering(toastOver(root))
    const room = scroller.clientHeight - covered() - toastOver(root)
    el.scrollIntoView({ block: el.offsetHeight > room ? 'start' : 'nearest', behavior: calm() ? 'auto' : 'smooth' })
  }
  let marking = 0
  const seen = new ResizeObserver(() => { marking ||= requestAnimationFrame(() => { marking = 0; mark() }) })
  // One that grows as things are said takes the page with it, so that what he is on stays where it was: the box he is
  // writing in, else the block under the pointer, else the one in the middle of the window.
  let spare = 0, owed = 0, opened = 0, pointer: { x: number; y: number } | undefined
  grid.addEventListener('pointermove', ev => { pointer = ev.pointerType === 'mouse' ? { x: ev.clientX, y: ev.clientY } : undefined })
  grid.addEventListener('pointerleave', () => { pointer = undefined; near() })
  // An edge shows when the pointer is close enough to be after it.
  const NEAR = 40
  function near(ev?: PointerEvent) {
    const at = (what: string) => ev && (ev.target as Element).closest<HTMLElement>(what), el = at('[data-board-block]'), column = at('[data-board-column]'), on = new Set<Element | null | undefined>()
    if (ev && el && el.getBoundingClientRect().bottom - ev.clientY < NEAR) on.add(el.querySelector(':scope > [data-board-edge]'))
    if (ev && column) {
      const box = column.getBoundingClientRect(), side = box.right - ev.clientX < NEAR ? column : ev.clientX - box.left < NEAR ? column.previousElementSibling : null
      on.add(side?.querySelector(':scope > [data-board-split]'))
    }
    for (const x of grid.querySelectorAll('[data-near]')) if (!on.has(x)) x.removeAttribute('data-near')
    for (const x of on) x?.setAttribute('data-near', '')
  }
  grid.addEventListener('pointermove', ev => { if (ev.pointerType === 'mouse') near(ev) })
  const room = (to: number) => { spare = Math.max(0, to); grid.style.paddingBottom = spare ? spare + 'px' : '' }
  const reading = () => {
    const field = document.activeElement, box = scroller.getBoundingClientRect(), at = field?.getBoundingClientRect()
    if (at && grid.contains(field) && at.bottom > box.top && at.top < box.bottom) return field
    const under = (x: number, y: number) => document.elementFromPoint(x, y)?.closest('[data-board-block]')
    return pointer && under(pointer.x, pointer.y) || under(box.left + box.width / 2, box.top + box.height / 2)
  }
  const was = new WeakMap<Element, { height: number; key: string }>()
  const growing = new ResizeObserver(entries => {
    for (const { target } of entries) {
      const body = target as HTMLElement, height = body.getBoundingClientRect().height, key = [body.offsetWidth, !!body.style.maxHeight, !!body.querySelector('[data-away]')].join(), had = was.get(body)
      was.set(body, { height, key })
      // As it is opened, or arranged, nothing has a place to keep yet.
      if (!had?.height || !height || had.key !== key || !body.style.maxHeight || held || pulling || performance.now() - opened < 1000) continue
      // What he was on is found as the page was, before this grew.
      body.style.height = had.height + 'px'
      const at = reading(), before = at?.getBoundingClientRect().top
      body.style.height = ''
      if (!at || before === undefined) continue
      const to = scroller.scrollTop + at.getBoundingClientRect().top - before + owed
      scroller.scrollTop = to
      // A page too short to scroll that far gets room at its foot, and loses it again as he scrolls back.
      if (to - scroller.scrollTop > 1) {
        room(spare + to + scroller.clientHeight)
        room(spare - (scroller.scrollHeight - scroller.clientHeight - to))
        scroller.scrollTop = to
      }
      // What rounding left goes into the next time, so that many small steps don't add up.
      owed = Math.abs(to - scroller.scrollTop) < 1 ? to - scroller.scrollTop : 0
    }
  })
  scroller.addEventListener('scroll', () => {
    if (spare) room(spare - Math.max(0, scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop))
  }, { passive: true })
  // What he calls it: a Page's block by its Page, any other by its kind.
  const called = (id: string) => { const kind = kindOf(find(core.now(), id)!.kind); return (!kind?.once && items.get(id)?.inner.querySelector('h2')?.textContent) || nameOf(find(core.now(), id)!.kind) }
  const unseen = (id: string) => !!items.get(id)?.el.hasAttribute('data-unseen')

  function item(id: string): Item {
    const had = items.get(id)
    if (had) return had
    const block = find(core.now(), id)!, kind = kindOf(block.kind), el = make('section', 'boardBlock')
    el.dataset.boardBlock = id
    el.dataset.kind = block.kind
    const handle = make('button', 'boardHandle', icon('grip')), body = make('div', 'boardBody'), inner = make('div', 'boardInner'), edge = make('div', 'boardEdge')
    handle.type = 'button'
    handle.title = kind?.copies ? 'Drag to move, Option-drag to copy, press for more' : 'Drag to move, press for more'
    handle.setAttribute('aria-label', `Move or change ${nameOf(block.kind)}`)
    handle.setAttribute('aria-haspopup', 'menu')
    handle.setAttribute('aria-keyshortcuts', (kind?.copies ? 'Space Alt+Space' : 'Space') + ' Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown')
    body.append(inner)
    if (kind?.fills) growing.observe(body)
    body.onscroll = () => cut(body)
    el.append(handle, body)
    if (!kind?.whole) el.append(edge)
    handle.onpointerdown = ev => { if (ev.button === 0 && can()) lift(id, ev) }
    handle.onclick = ev => { if (!ev.detail) more(id) }
    handle.onkeydown = ev => keys(id, ev)
    handle.onkeyup = ev => { if (ev.key === ' ') ev.preventDefault() }
    handle.onfocus = () => { last = id }
    handle.onblur = () => { if (held?.by === 'keys') held.cancel() }
    edge.onpointerdown = ev => { if (ev.button === 0 && can()) stretch(id, edge, ev) }
    edge.ondblclick = () => change(tall(core.now(), id, 0), `${nameOf(block.kind)} fits its contents`, resized(id))
    const made = fill({ el, body, inner, handle }, block)
    items.set(id, made)
    return made
  }
  // What it shows. One that fails says so in its own place, and the rest of the page goes on. It is made again when the
  // page is next drawn.
  function sound(inner: HTMLElement, { kind: name, shows }: Placed): Item['shows'] {
    const kind = kindOf(name)
    if (!kind) return { draw() { inner.innerHTML = '<p role="status">This version of Marlotte can’t show this block.</p>' } }
    let on: Item['shows'] | undefined
    const safely = (run: () => void) => { try { run(); return true } catch (e) { console.error(e); return false } }
    return {
      draw() {
        if (safely(() => { if (!on) inner.replaceChildren(); on ??= kind.show(inner, host, shows); on.draw() })) return
        const broken = on, failed = make('div', 'boardBroken', '<h2></h2><p role="status">Marlotte can’t show this right now.</p>')
        on = undefined
        safely(() => broken?.close?.())
        failed.firstElementChild!.textContent = nameOf(name)
        inner.replaceChildren(failed)
      },
      away: () => void safely(() => on?.away?.()),
      close: () => void safely(() => on?.close?.()),
    }
  }
  function fill(it: Omit<Item, 'given' | 'shows'>, block: Placed): Item {
    const { inner } = it
    seen.observe(inner)
    return Object.assign(it, { given: JSON.stringify(block.shows), shows: sound(inner, block) })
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
  const settleIn = (parent: Element, el: Element, before: Element | null) => {
    if (el.parentElement === parent && el.nextElementSibling === before) return
    const p = parent as Element & { moveBefore?(el: Element, before: Element | null): void }
    if (p.moveBefore && el.isConnected && parent.isConnected) p.moveBefore(el, before)
    else parent.insertBefore(el, before)
  }
  function place() {
    const now = drawn = core.now(), shown = narrow.matches ? stacked(now) : now, fresh: Item[] = []
    for (const [id, it] of items) if (find(now, id)?.kind !== it.el.dataset.kind) { it.shows.close?.(); seen.unobserve(it.inner); it.el.remove(); items.delete(id) }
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
          settleIn(el, it.el, el.querySelectorAll(':scope > [data-board-block]')[i] === it.el ? it.el.nextElementSibling : el.querySelectorAll(':scope > [data-board-block]')[i] ?? el.querySelector(':scope > [data-board-split]'))
          // A height from the Ship's default was set for another Voyage, so here it is only the most the block takes.
          if (kindOf(b.kind)?.whole) b = { ...b, height: 0 }
          const most = b.most || !core.own() && !kindOf(b.kind)?.fills
          it.body.style.height = b.height && !most ? b.height + 'px' : ''
          it.body.style.maxHeight = b.height && most ? b.height + 'px' : ''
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
    // One added or taken away can change what the others have.
    if (!drawing) for (const it of items.values()) if (!fresh.includes(it)) it.shows.draw()
    for (const it of fresh) it.shows.draw()
    if (fresh.length && !drawing) lent.dress()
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
  // His first change here makes the arrangement his, and nothing else moves: the default's height for a block is still
  // the most it takes, however much it holds by now.
  const snug = (next: Arrangement) => all(core.now()).reduce((a, b) => b.height && !kindOf(b.kind)?.fills && find(a, b.id)?.height === b.height ? tall(a, b.id, b.height, true) : a, next)
  // One change is one step of undo. A run of the same key on one block is one change.
  function change(next: Arrangement, words: string, more: { undo?: string; from?: Parameters<typeof slide>[1]; run?: string; returns?: boolean } = {}) {
    const was = core.now(), joins = !!more.run && run.id === more.run && performance.now() - run.at < 1000
    if (!can() || !more.returns && same(next, was)) return
    if (!core.own() && !more.returns) next = snug(next)
    if (more.returns) core.toDefault()
    else if (!core.change(next, joins)) {
      place()
      say('Nothing changed')
      return toast.show('This page can’t hold any more. Remove a block first.', [])
    }
    run = { id: more.run ?? '', at: performance.now() }
    slide(() => void place(), more.from)
    say(words)
    if (more.undo) toast.show(more.undo, [['Undo', () => undo(false), '⌘Z']])
    else if (!joins && core.standing() === 'kept') toast.hide()
  }
  function undo(again: boolean): boolean {
    const field = document.activeElement as HTMLElement | null
    if (!grid.getClientRects().length || document.querySelector('dialog[open]') || field?.matches('input, textarea, [contenteditable]')) return false
    const names = new Map([...items.keys()].map(id => [id, called(id)])), before = core.now(), did = again ? core.redo() : core.undo()
    if (!did) return false
    run = { id: '', at: 0 }
    if (did.state !== 'done') {
      const taken = again ? 'done again' : 'undone', name = did.state === 'theirs' && did.ids.map(id => names.get(id)).find(Boolean)
      const words = did.state === 'full' ? `That can’t be ${taken}, because the page would hold more than can be kept.` : `${name ? `“${name}”` : 'This page'} was changed somewhere else since, so that can’t be ${taken}.`
      say(words)
      toast.show(words, [])
      return true
    }
    const had = new Set(all(before).map(b => b.id)), back = all(core.now()).find(b => !had.has(b.id))?.id ?? field?.closest<HTMLElement>('[data-board-block]')?.dataset.boardBlock
    slide(() => void place())
    if (core.standing() === 'kept') toast.hide()
    if (back) items.get(back)?.handle.focus({ preventScroll: true })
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

  // Put down, he sees what came while he held it.
  function letGo() {
    core.release()
    sync()
  }

  // ---- Moving ----
  // A copy is a second view of the same thing, with its own place and size.
  function begin(id: string, by: Drag['by'], ev?: PointerEvent, copying = false, first?: DOMRect) {
    const one = narrow.matches, list = one ? stacked(core.now()) : core.now()
    const own = find(list, id)!, block = copying ? { ...own, id: newId(core.now()), place: 0 } : own, rest = copying ? list : remove(list, id), it = items.get(id)!, name = called(id)
    const refused = copying ? uncopied(id) : undefined
    toast.hide()
    core.hold()
    held = drag({
      by, copying, refused, one, id, el: it.el, grid, line, scroller, covered: covered(), rest, start: copying ? below(list, id) : home(list, id), pointer: ev, first,
      block: other => items.get(other)?.el, unseen,
      room: (row, n) => n === undefined ? roomBeside(row, block.kind, least) : roomIn(row, n, block.kind, least),
      aimed: spot => { if (by === 'keys') say(describe(spot, rest)) },
      end(spot, from) {
        held = undefined
        if (copying) {
          if (!spot) {
            say(refused ? `${name}. ${refused}` : 'Cancelled')
          }
          else change(one ? reorder(put(core.now(), block, below(core.now(), id), least, share), all(put(rest, block, spot, least, share)).map(b => b.id)) : put(core.now(), block, spot, least, share),
            `${name} copied. ${describe(spot, rest)}`, { undo: `Copied “${name}”`, from: from && { id: block.id, rect: from } })
          letGo()
          const now = items.get(block.id) ?? it
          now.handle.focus({ preventScroll: true })
          if (by === 'keys' && spot) now.el.scrollIntoView({ block: 'nearest' })
          return
        }
        const next = !spot || JSON.stringify(spot) === JSON.stringify(home(list, id)) ? core.now() : one ? reorder(core.now(), all(put(rest, block, spot, least, share)).map(b => b.id)) : move(core.now(), id, spot, least, share)
        if (same(next, core.now())) {
          slide(() => {}, from && { id, rect: from })
          say(spot ? `${name} stays where it was` : 'Cancelled')
        } else change(next, `${name} moved. ${describe(spot!, rest)}`, { undo: `Moved “${name}”`, from: from && { id, rect: from } })
        letGo()
        it.handle.focus({ preventScroll: true })
        if (by === 'keys' && spot) it.el.scrollIntoView({ block: 'nearest' })
      },
    })
    return held
  }
  const uncopied = (id: string) => !kindOf(find(core.now(), id)!.kind)?.copies ? 'Can’t be copied' : all(core.now()).length >= MOST ? 'This page is full' : undefined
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
    const arrow = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as const)[ev.key], block = find(core.now(), id)!, name = called(id)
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
      if (kindOf(block.kind)?.whole) return say(`${name} is as tall as what it holds`)
      if (kindOf(block.kind)?.rows) {
        const to = row(id, arrow === 'up' ? -1 : 1)
        if (to === undefined) return say(arrow === 'up' ? 'One row is the least' : 'All of it shows')
        return change(tall(core.now(), id, to), !to ? 'All of it shows' : arrow === 'up' ? 'One row fewer' : 'One row more', { run: 'height ' + id })
      }
      const kind = kindOf(block.kind), now = Math.round(items.get(id)!.body.offsetHeight / 4) * 4
      const height = Math.max(shortest(block.kind), now + (arrow === 'up' ? -1 : 1) * (ev.shiftKey ? 40 : 4))
      return change(tall(core.now(), id, height), `Height ${height}`, { run: 'height ' + id })
    }
    if (narrow.matches) return say('Widths change when the page has more room')
    wider(id, arrow === 'left' ? -1 : 1)
  }
  // The last column of a full row has only the one before it to trade with.
  function sized(id: string, by: number) {
    const now = core.now(), { row, column } = where(now, id), w = widths(now[row]), trades = column > 0 && column === w.length - 1 && w.reduce((a, b) => a + b, 0) > TWELFTHS - .01
    return trades ? widen(now, row, column - 1, w[column - 1] - by, least) : widen(now, row, column, w[column] + by, least)
  }
  function wider(id: string, by: number, chosen = false) {
    const width = () => { const { row, column } = where(core.now(), id); return widths(core.now()[row])[column] }, was = width()
    change(sized(id, by), 'Width changed', chosen ? resized(id) : { run: 'width ' + id })
    if (width() !== was) return say(`Width ${width()} of ${TWELFTHS}`)
    // A narrower one is held by its own blocks, and a wider one by those it would take from.
    const { row, column } = where(core.now(), id)
    if (!stuck(core.now()[row][by < 0 ? column : column + 1 < core.now()[row].length ? column + 1 : column - 1])) say('As far as it goes')
  }
  // Says which block keeps a column from being narrower.
  function stuck(column?: Column) {
    if (!column) return false
    const words = `${called(column.blocks.reduce((a, b) => least(b.kind) > least(a.kind) ? b : a).id)} can’t be narrower`
    say(words)
    toast.show(words, [])
    return true
  }
  function where(a: Arrangement, id: string) {
    const row = a.findIndex(r => r.some(c => c.blocks.some(b => b.id === id)))
    return { row, column: a[row].findIndex(c => c.blocks.some(b => b.id === id)) }
  }

  // ---- Sizing ----
  const resized = (id: string) => ({ undo: `Sized “${called(id)}”` })
  // One pointer drag on an edge: `to` each frame, then `end` once, or `undone` on Escape.
  function pull(edge: HTMLElement, down: PointerEvent, to: (dx: number, dy: number) => void, end: () => void, undone: () => void) {
    down.preventDefault()
    edge.setPointerCapture(down.pointerId)
    const top = scroller.scrollTop
    core.hold()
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
      letGo()
    }
    const escape = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); stop(undone) } }
    document.addEventListener('keydown', escape, true)
    pulling = () => stop(undone)
    edge.onpointermove = ev => { last = ev; frame ||= requestAnimationFrame(paint) }
    edge.onpointerup = () => stop(() => { paint(); end() })
    edge.onpointercancel = edge.onlostpointercapture = () => stop(undone)
  }
  function stretch(id: string, edge: HTMLElement, down: PointerEvent) {
    const it = items.get(id)!, block = find(core.now(), id)!, from = it.body.offsetHeight, floor = shortest(block.kind)
    let height = block.height
    if (kindOf(block.kind)?.rows) return pull(edge, down, (_, dy) => { height = whole(id, Math.max(1, from + dy)) },
      () => change(tall(core.now(), id, height), height ? `${called(id)}, height set` : `All of ${called(id)} shows`, resized(id)), () => void place())
    pull(edge, down, (_, dy) => { it.body.style.maxHeight = ''; it.body.style.height = (height = Math.max(floor, Math.round((from + dy) / 4) * 4)) + 'px'; cut(it.body) },
      () => change(tall(core.now(), id, height), `${nameOf(block.kind)}, height ${height}`, resized(id)), () => void place())
  }
  function stretchColumn(split: HTMLElement, down: PointerEvent) {
    const el = split.parentElement!, rowEl = el.parentElement!, r = [...grid.querySelectorAll(':scope > [data-board-row]')].indexOf(rowEl), n = [...rowEl.children].indexOf(el)
    const row = core.now()[r], gap = parseFloat(getComputedStyle(rowEl).columnGap), part = (rowEl.clientWidth + gap) / TWELFTHS
    const cols = [...rowEl.children] as HTMLElement[], from = cols.map(c => (c.offsetWidth + gap) / part), [low, high] = reach(row, n, least), next = cols[n + 1]
    // Whatever the design's own split is, the pointer starts from where the edge is now.
    let w = from[n], over: Column | undefined
    const paint = (all: number[]) => { rowEl.removeAttribute('data-usual'); cols.forEach((c, i) => c.style.setProperty('--w', String(all[i]))) }
    pull(split, down, dx => {
      const to = from[n] + dx / part, was = over
      w = Math.max(low, Math.min(high, to))
      over = to < low - .1 ? row[n] : to > high + .1 ? row[n + 1] : undefined
      if (over !== was && !stuck(over)) { say(''); toast.hide() }
      paint(from.map((x, i) => i === n ? w : i === n + 1 ? from[n] + from[i] - w : x))
    }, () => {
      if (Math.abs(w - from[n]) < .02) return void place()
      const was = cols.map(c => c.offsetWidth), before = widths(row), to = Math.round(w)
      // The nearest twelfth, even when that is the width the row already counts as having.
      const sized = widen(row.some(c => !c.width) ? core.now().map((x, i) => i !== r ? x : x.map((c, k) => ({ ...c, width: before[k] }))) : core.now(), r, n, to, least)
      change(sized, `Width ${to} of ${TWELFTHS}`, resized(row[n].blocks.find(b => !unseen(b.id))?.id ?? row[n].blocks[0].id))
      stuck(over)
      if (!calm()) cols.forEach((c, i) => c.offsetWidth !== was[i] && (i === n || c === next) && c.animate([{ flexBasis: was[i] + 'px' }, { flexBasis: c.offsetWidth + 'px' }], speed()))
    }, () => { if (over) toast.hide(); place() })
  }

  // ---- Adding and removing ----
  const stays = (b: Placed) => !!kindOf(b.kind)?.stays && all(core.now()).filter(x => x.kind === b.kind).length < 2
  function drop(id: string) {
    const block = find(core.now(), id)!, kind = kindOf(block.kind), name = called(id)
    if (stays(block)) { const why = `${name} ${words.stays[0].toLowerCase()}${words.stays.slice(1)}`; say(why); return toast.show(why, []) }
    const order = all(stacked(core.now())).filter(b => !unseen(b.id)), next = order[order.findIndex(b => b.id === id) + 1] ?? order.at(-2)
    // The last of a kind there is one of can go back where it stood.
    if (kind?.once && all(core.now()).filter(b => b.kind === block.kind).length < 2) left?.(slug, block.kind, core.now())
    change(remove(core.now(), id), kind?.once ? `${name} hidden` : `${name} removed`, { undo: kind?.once ? `Hid “${name}”` : `Removed “${name}”` })
    if (next) items.get(next.id)?.handle.focus({ preventScroll: true })
  }
  // `at` is where on the page he asked for it, when he pointed there.
  async function add(kind: Kind, after?: string, at?: number) {
    const voyage = slug, looking = after ? undefined : lookedAt(at), shows = kind.choose ? await kind.choose(host) : {}
    if (!shows || slug !== voyage || !can()) return (after && items.get(after)?.handle || plus).focus({ preventScroll: true })
    // One that is there with nothing to show gives way to the one he asked for.
    const old = kind.once && all(core.now()).find(b => b.kind === kind.kind), base = old ? remove(core.now(), old.id) : core.now()
    // One he took off goes back where it was, unless he asked for it somewhere or nothing that stood with it is left.
    const was = after || at !== undefined || all(base).some(b => b.kind === kind.kind) ? undefined : stood?.(slug, kind.kind), own = was && all(was).some(b => find(base, b.id)) ? all(was).find(b => b.kind === kind.kind) : undefined
    // Its own id again, unless another block has that by now. The design's own take no room on a Voyage with nothing to
    // show, and one he asks for says so instead, so there it is his.
    const id = own && !find(base, own.id) && !(left && kind.empty && find(usual, own.id)) ? own.id : !left && stood && find(usual, kind.kind) && !find(base, kind.kind) ? kind.kind : newId(core.now()), beside = after ?? looking?.id, under = beside && find(base, beside) ? beside : undefined
    let next: Arrangement
    if (was && own) next = restore(base, was.map(row => row.map(c => ({ ...c, blocks: c.blocks.map(b => b === own ? { ...b, id } : b) }))), id, least, share)
    else {
      // In one column he is looking at an order, not at the wide page's columns, so there it only goes where there is room.
      const by = narrow.matches && !after ? undefined : under
      const want = !by ? roomiest(base) : { ...below(base, by) } as Extract<Spot, { in: 'column' }>
      if (by && looking?.before && want.in === 'column') want.at--
      // Alone in its row, the one beside it gives the new one a row too. A row with no room for it does as well.
      const alone = !!by && !!looking && want.in === 'column' && base[want.row].length === 1 && base[want.row][0].blocks.length === 1
      const spot: Spot = want.in === 'column' && (alone || !roomIn(base[want.row], want.column, kind.kind, least)) ? { in: 'row', row: want.row + (looking?.before ? 0 : 1) } : want
      next = put(base, { id, kind: kind.kind, shows, height: kind.height.first, place: 0, ...(kind.fills && { most: true as const }) }, spot, least, share)
    }
    if (narrow.matches && !own) {
      const order = all(stacked(next)).map(b => b.id).filter(x => x !== id)
      order.splice(under ? order.indexOf(under) + (looking?.before ? 0 : 1) : order.length, 0, id)
      next = reorder(next, order)
    }
    const title = kind.once ? nameOf(kind.kind) : lent.pages?.rows().find(r => r.page === shows.page)?.title?.trim() || kind.name
    change(next, `${title} added`, { undo: `Added “${title}”` })
    const it = items.get(id)
    if (!it) return plus.focus({ preventScroll: true })
    ;(addedAway(it.inner, root, mark) ?? it.handle).focus({ preventScroll: true })
    into(it.el)
  }
  // The block he is looking at, in the middle of what shows of the page or where he pointed, and which side of it is
  // nearer. Nothing when the end of the page is in sight, which is where a new one goes then.
  function lookedAt(at?: number): { id: string; before: boolean } | undefined {
    const view = scroller.getBoundingClientRect(), low = view.top + scroller.clientHeight - covered(), y = at ?? (view.top + low) / 2
    const boxes = [...items].filter(([id]) => !unseen(id)).map(([id, it]) => ({ id, box: it.el.getBoundingClientRect() }))
    if (!boxes.length || at === undefined && boxes.every(b => b.box.bottom <= low)) return
    const off = (b: DOMRect) => Math.max(b.top - y, y - b.bottom, 0), near = boxes.reduce((a, b) => off(b.box) < off(a.box) ? b : a)
    // What stands first keeps its place, unless he pointed above it.
    const first = !boxes.some(b => b.box.top < near.box.top)
    return { id: near.id, before: (at !== undefined || !first) && y < (near.box.top + near.box.bottom) / 2 }
  }
  async function choose(id: string) {
    const voyage = slug, block = find(core.now(), id)!, name = called(id), shows = await kindOf(block.kind)!.choose!(host, block.shows)
    if (slug !== voyage || !find(core.now(), id)) return
    if (shows) change(showing(core.now(), id, shows), `${name} changed`, { undo: `Changed “${name}”` })
    items.get(id)!.handle.focus({ preventScroll: true })
  }
  const below = (a: Arrangement, id: string): Spot => { const { row, column } = where(a, id); return { in: 'column', row, column, at: a[row][column].blocks.findIndex(b => b.id === id) + 1 } }
  // The end of the last row's shortest column, which is where there is room.
  function roomiest(a: Arrangement): Spot {
    if (!a.length) return { in: 'row', row: 0 }
    const row = a.length - 1, ends = a[row].map(c => Math.max(0, ...c.blocks.map(b => items.get(b.id)!.el.getBoundingClientRect().bottom))), column = ends.indexOf(Math.min(...ends))
    return { in: 'column', row, column, at: a[row][column].blocks.length }
  }
  // A menu speaks of the Voyage and the block it was opened on, and does nothing to another or to one that is gone.
  function menu(button: HTMLElement, label: string, rows: MenuItem[], at?: At) {
    const box = button.getBoundingClientRect()
    popMenu(root, label, rows, at?.x ?? box.left, at?.y ?? box.bottom, { from: button, top: at ? undefined : box.top, keys: !at && button.matches(':focus-visible') })
  }
  function lasting(rows: Row[], id?: string): MenuItem[] {
    const voyage = slug, name = id && called(id)
    return rows.map((r): MenuItem => {
      const x = itemOf(r)
      return !(typeof x === 'object' && 'run' in x) ? x : { ...x, run: () => {
        if (slug !== voyage) return
        if (!id || find(core.now(), id)) return x.run()
        say(`${name} was removed somewhere else`)
        plus.focus({ preventScroll: true })
      } }
    })
  }
  const adding = (at?: At) => menu(plus, 'Add a block', addable(undefined, at), at)
  function addable(after?: string, at?: At): MenuItem[] {
    const have = new Set(all(core.now()).filter(b => !unseen(b.id) || !kindOf(b.kind)?.empty).map(b => b.kind)), full = all(core.now()).length >= MOST
    const more = kinds.filter(k => !(k.once && have.has(k.kind)) && (!k.choose || lent.pages) && (!k.can || k.can(host)))
    // The Pages list and one Page can stand together here.
    return lasting([...more.map(k => [k.choose ? `One ${k.name}` : nameOf(k.kind), () => void add(k, after, at?.y), full, icon(k.icon)] as Row),
      ...(after ? [] : [
        [words.reset, () => change(core.start(), words.wasReset, { undo: words.wasReset, returns: true }), core.shipNewer() || !core.own(), icon('reset')],
        ...(!words.everywhere ? [] : [
          // Once this Ship has a default of its own, the design's is still here.
          ...(same(core.start(), usual) ? [] : [['Use Marlotte’s arrangement', () => change(usual, 'Marlotte’s arrangement', { undo: 'Back to Marlotte’s arrangement' }), same(core.now(), usual), icon('reset')]]),
          [words.everywhere, () => makeDefault(), core.shipNewer() || same(core.now(), core.start()), icon('check')],
        ]),
        { name: matchMedia('(hover: none), (max-width: 47.99em)').matches ? 'Use the dots on a block to move, size or hide it.' : 'Point at a block to move, size or hide it.', off: true, wrap: true, run() {} },
      ] as Row[])], after)
  }
  plus.onclick = () => adding()
  // What a block can do, a few words at a time: where it goes, how big it is, and away.
  const more = (id: string) => can() && menu(items.get(id)!.handle, called(id), does(id))
  function does(id: string): MenuItem[] {
    const block = find(core.now(), id)!, kind = kindOf(block.kind)
    return lasting([
      ...(kind?.rechoose && lent.pages ? [[kind.rechoose, () => void choose(id), false, icon('page')] as Row] : []),
      { icon: 'grip', name: 'Move', more: () => moving(id) },
      ...(kind?.whole && narrow.matches ? [] : [{ svg: icon('resize'), name: 'Size', more: () => sizing(id) }]),
      { icon: 'plus', name: 'Add below', more: () => addable(id) },
      stays(block) ? { name: words.stays, off: true, wrap: true, run() {} } : [kind?.once ? 'Hide' : 'Remove', () => drop(id), false, icon('close')],
    ], id)
  }
  // The same places the arrow keys reach.
  function moving(id: string): MenuItem[] {
    const it = items.get(id)!, block = find(core.now(), id)!, one = narrow.matches, list = one ? stacked(core.now()) : core.now(), rest = remove(list, id), from = home(list, id)
    return lasting((['up', 'down', ...(one ? [] : ['left', 'right'])] as ('up' | 'down' | 'left' | 'right')[]).map(key => {
      const to = nudge(rest, block.kind, from, key), next = one ? reorder(core.now(), all(put(rest, block, to, least, share)).map(b => b.id)) : move(core.now(), id, to, least, share)
      return [key[0].toUpperCase() + key.slice(1), () => {
        change(next, `${called(id)} moved. ${describe(to, rest)}`, { undo: `Moved “${called(id)}”` })
        it.handle.focus({ preventScroll: true })
        into(it.el)
      }, same(next, core.now()) || one && to.in !== 'column'] as Row
    }), id)
  }
  // Up and down pass a whole row that has one block, where the arrow keys would stop inside it first.
  function nudge(rest: Arrangement, kind: string, from: Spot, key: 'up' | 'down' | 'left' | 'right'): Spot {
    if (from.in === 'row' && (key === 'up' || key === 'down')) {
      for (let row = from.row + (key === 'up' ? -1 : 1); row >= 0 && row <= rest.length; row += key === 'up' ? -1 : 1) {
        const over = rest[key === 'up' ? row : row - 1]
        if (over.some(c => c.blocks.some(b => !unseen(b.id)))) return { in: 'row', row }
      }
      return from
    }
    return step(rest, kind, from, key, least, unseen)
  }
  function sizing(id: string): MenuItem[] {
    const it = items.get(id)!, block = find(core.now(), id)!, name = called(id), back = () => it.handle.focus({ preventScroll: true })
    const height = (to: number, words: string) => { change(tall(core.now(), id, to), words, resized(id)); back() }
    const rows = (): Row[] => [
      ...([['Fewer rows', -1], ['More rows', 1]] as const).map(([label, by]) => { const to = row(id, by); return [label, () => height(to!, label), to === undefined, BLANK] as Row }),
      ['All rows', () => height(0, `All of ${name} shows`), !it.body.hasAttribute('data-rows'), it.body.hasAttribute('data-rows') ? BLANK : icon('check')],
    ]
    return lasting([
      ...(narrow.matches ? [] : ([['Narrower', -1], ['Wider', 1]] as const).map(([label, by]) => [label, () => { wider(id, by, true); back() }, same(sized(id, by), core.now()), BLANK] as Row)),
      ...kindOf(block.kind)?.whole ? [] : kindOf(block.kind)?.rows ? rows() : [['Fit its contents', () => height(0, `${name} fits its contents`), !block.height, block.height ? BLANK : icon('check')] as Row,
      ...HEIGHTS.map(([label, points]) => [label, () => height(points, `${name}, ${label}`), points < shortest(block.kind) || block.height === points && !block.most, block.height === points ? icon('check') : BLANK] as Row)],
    ], id)
  }

  // ---- Keeping it ----
  // Draws what changed without him.
  function sync() {
    if (!drawn || !grid.isConnected || held || pulling) return
    if (same(drawn, core.now())) return void place()
    slide(() => void place())
  }
  function told(what?: 'default') {
    const first = 'reading' in grid.dataset
    if (core.read()) delete grid.dataset.reading
    if (first && !held && !pulling) place()
    else sync()
    if (what) {
      toast.hide('trouble')
      toast.show('Voyages you haven’t arranged now start like this', [['Undo', () => {
        if (!core.undoDefault()) toast.show('The Ship’s default was changed somewhere else since, so that can’t be undone.', [])
      }]])
      say('Made the Ship’s default')
    }
    trouble()
  }
  function makeDefault() {
    if (!core.makeDefault(core.now())) toast.show('This page has more blocks than can be kept. Remove one first.', [])
  }
  type Mine = [name: string, run: () => void]
  // One thing at a time: this Voyage's, then the Ship's.
  function trouble() {
    const now = core.standing(), ship = core.shipStanding()
    if (now === 'kept' && ship === 'conflict') return toast.show(core.shipNewer() ? 'A newer version of Marlotte arranged the Ship’s default too, so yours can’t be kept.' : 'The Ship’s default was changed somewhere else too. Using yours replaces that one.', [...(core.shipNewer() ? [] : [['Use mine', () => core.mine('ship')] as Mine]), ['Keep theirs', () => {
      core.others('ship')
      sync()
      trouble()
    }]], 'trouble')
    if (now === 'kept' && ship === 'unsaved') return toast.show('The Ship’s default isn’t saved. The Engine isn’t answering.', [['Try again', () => core.mine('ship')]], 'trouble')
    if (now === 'kept') return toast.hide('trouble')
    if (now === 'unsaved') return toast.show(words.unsaved, [['Try again', () => core.mine('voyage')]], 'trouble')
    toast.show(core.newer() ? 'A newer version of Marlotte arranged this page too, so your change can’t be kept.' : 'This page was also arranged somewhere else. Keeping yours replaces that arrangement.', [...(core.newer() ? [] : [['Keep mine', () => core.mine('voyage')] as Mine]), ['Use theirs', () => {
      const was = core.now()
      core.others('voyage')
      sync()
      trouble()
      if (same(was, core.now())) return
      say('Now arranged as it is elsewhere')
      toast.show('Now arranged as it is elsewhere', [['Undo', () => undo(false), '⌘Z']])
    }]], 'trouble')
  }
  function open(next: string) {
    if (slug === next && drawn) return
    leave()
    for (const it of items.values()) { it.shows.close?.(); seen.unobserve(it.inner); it.el.remove() }
    items.clear()
    toast.hide('trouble')
    toast.hide()
    run = { id: '', at: 0 }
    slug = next
    opened = performance.now()
    room(0)
    core.open(next)
    trouble()
    if (!port || core.read()) return
    grid.dataset.reading = ''
    setTimeout(() => delete grid.dataset.reading, 300)
  }
  function leave() {
    held?.cancel()
    pulling?.()
    for (const it of items.values()) it.shows.away?.()
    toast.hide()
  }

  const fitting = new ResizeObserver(() => { if (!drawn || !fits()) return; held?.cancel(); pulling?.(); place() })
  // What scrolls stands over every block, so one that changes with it is still seen in the same frame.
  fitting.observe(scroller)
  window.addEventListener('focus', () => { if (grid.isConnected) void core.look() })
  latest.add({ turn: again => grid.getClientRects().length ? core.turn(again) : 0, take: undo })
  // Home and other places can take the conversation while this is out of sight.
  new MutationObserver(() => {
    if (!grid.isConnected) return
    if (pane.hidden) return leave()
    for (const it of items.values()) it.shows.draw()
    mark()
  }).observe(pane, { attributes: true, attributeFilter: ['hidden'] })

  // Draws the blocks from the sections there are now.
  function draws(id: string, dress: () => void) {
    pristine = undefined
    drawing = true
    fits()
    open(id)
    const fresh = new Set(place())
    for (const it of items.values()) if (!fresh.has(it)) it.shows.draw()
    drawing = false
    dress()
    mark()
  }

  return {
    // Another window changed what is kept.
    look: () => void core.look(),
    // For the right-click menu: the block under it, if it is on this page, and what can be done there.
    at(hit: Element) {
      if (!can() || 'lone' in grid.dataset || !pane.contains(hit) || !grid.getClientRects().length) return
      const id = hit.closest<HTMLElement>('[data-board-block]')?.dataset.boardBlock
      return { customize: words.customize, add: adding, adds: (at?: At): MenuItem[] => [...(id ? [{ icon: 'grip' as const, name: `${stays(find(core.now(), id)!) ? 'Move or size' : kindOf(find(core.now(), id)!.kind)?.once ? 'Move, size or hide' : 'Move, size or remove'} “${called(id)}”`, more: () => does(id) }] : []),
        { icon: 'plus', name: 'Add a block', more: () => addable(undefined, at) }] }
    },
    // Puts the blocks in `into`, showing sections other parts of the app draw. They stay the same elements, and only
    // their places are the board's.
    show(el: HTMLElement, id: string, sections: Element[]) {
      parts = sections
      if (grid.parentElement !== el) el.append(grid)
      draws(id, () => {})
    },
    // Whether the Engine doesn't have something he arranged yet.
    unkept: () => !core.settled(),
    close: core.close,
    // The crew came, went or changed. A block that shows one of them looks again.
    refresh() { if (grid.getClientRects().length) for (const it of items.values()) it.shows.draw() },
    // Turns only the lights that say who is at work, wherever he put the sections they are in, and in second views.
    // False, with nothing done, when more than those changed.
    relight(html: string): boolean {
      const on = grid.isConnected, around = on ? lights(pane).filter(x => !grid.contains(x)) : [], after = around.findIndex(x => grid.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING)
      if (!relight(pane, page, html, on ? [...around.slice(0, after < 0 ? undefined : after), ...parts.flatMap(x => lights(x)), ...after < 0 ? [] : around.slice(after)] : undefined)) return false
      if (page === html) return true
      page = html
      if (!on) return true
      came = html
      pristine = undefined
      const had = [...items.values()].map(it => it.inner.firstChild)
      for (const it of items.values()) it.shows.draw()
      if ([...items.values()].some((it, i) => it.inner.firstChild !== had[i])) lent.dress()
      return true
    },
    // Draws the overview around the blocks. Anything else in the pane replaces them. `dress` puts in what the app adds,
    // before a block with nothing in it is taken for an empty one.
    draw(html: string, voyage: string | undefined, dress: () => void) {
      const t = document.createElement('template')
      t.innerHTML = page = html
      const next = t.content.firstElementChild as HTMLElement, columns = voyage === undefined ? undefined : next.querySelector('[data-columns]')
      if (!columns || voyage === undefined) {
        if (grid.isConnected) leave()
        pane.replaceChildren(t.content)
        return dress()
      }
      parts = [...columns.children]
      came = html
      if (core.waits()) void core.look()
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
      draws(voyage, dress)
    },
  }
}
