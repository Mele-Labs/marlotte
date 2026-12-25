// What a turn did stands in its conversation as one card while it goes on, and as quiet lines after (components/
// turn-work.ts says what goes where, and components/ship-card.ts draws it). Here is which lines went into which, drawing
// one again without losing what the owner had open or their place, and what a press does.
import { stateOf } from '../components/actions'
import { doneHTML, groupsOf, liveHTML, partHTML, rowHTML, type Draw } from '../components/ship-card'
import { among, failures, plain, spells, type Part, type Spell } from '../components/turn-work'
import { workOn, working, type Work } from '../components/waits'
import { broke, chores, type OwnItem, type OwnPage, type OwnTool } from '../components/own-session'
import { calm, patch, shipCard, slides } from './ship-card'
import { carry } from './settles'

// What the conversation lends to it. `watched` is whether a card says what is being done, `heard` the session's last word,
// `above` the line one is part of, `edge` where its view begins and ends, and `letGo` and `follow` whether it moves with
// what comes.
type Lent = {
  el: HTMLElement; scroller: HTMLElement; thread: HTMLElement; items: ReadonlyMap<string, OwnItem>; rows: Map<string, HTMLElement>; opened: Set<string>
  page(): OwnPage | undefined; heard(): string | undefined; watched(): boolean; above(i?: OwnItem): OwnItem | undefined; draw(id: string): void; called(i: OwnTool): string | undefined
  edge(): { top: number; foot: number }; move(by: number): void; moved(): void; letGo(): void; follow(): void
}
const element = (html: string) => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstElementChild as HTMLElement }
const lineOf = (id: string) => `[data-id="${CSS.escape(id)}"]`

// Whether a card says what it is doing: the one over the message box, or the page's own beside this. Not one for what
// comes after it.
const brief = (d: Lent) => {
  if (!d.watched()) return false
  const here = d.el.querySelector<HTMLElement>('[data-own-work] > [data-work]')
  if (here) return here.dataset.work !== 'next'
  const its = document.querySelector('.journey [data-work-at] [data-work]')?.getBoundingClientRect(), r = d.el.getBoundingClientRect()
  return !!its?.width && (its.right <= r.left || its.left >= r.right)
}
function put(rows: Lent['rows'], id: string, html: string): HTMLElement {
  const old = rows.get(id)
  if (old?.dataset.drawn === html) return old
  const next = element(html), row = old ?? next, on = old?.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined
  if (old) patch(old, next)
  // What had the keyboard went, so the keyboard is on the count, which is always there.
  if (on && !row.contains(document.activeElement)) (row.contains(on) ? on : row.querySelector<HTMLElement>('[data-work-count]'))?.focus({ preventScroll: true })
  row.dataset.drawn = html
  rows.set(id, row)
  return row
}
// With the pointer or the keyboard on a row, says when both have left it.
function leaves(row: HTMLElement, then: () => void) {
  const leave = () => {
    if (row.matches(':hover') || row.querySelector(':focus-visible')) return
    row.removeEventListener('pointerleave', leave); row.removeEventListener('focusout', soon)
    then()
  }, soon = () => setTimeout(leave)
  row.addEventListener('pointerleave', leave); row.addEventListener('focusout', soon)
}
// In a list opened in the work being done, the line there that they see first.
function reading(d: Lent) {
  const { top, foot } = d.edge(), line = [...d.thread.querySelectorAll<HTMLElement>('[data-on] :is([data-work-groups], [data-work-list]) > li')].find(x => { const at = x.getBoundingClientRect().top; return at >= top && at < foot })
  return line && (() => line.isConnected ? line : undefined)
}

function drawnWork(d: Lent) {
  const { el, scroller, thread, items, rows, opened, page } = d
  let all: Spell[] = []
  // Each as it is told among the others, worked out once for all that is drawn of it.
  const told = new Map<string, OwnTool[]>(), ships = new WeakMap<HTMLElement, ReturnType<typeof shipCard>>(), stays = new Set<string>()
  const draws = (): Draw => ({ page: page()!, open: key => opened.has(key), called: d.called, inner: i => among([...items.values()].filter((x): x is OwnTool => x.kind === 'tool' && x.parent === i.use)) })
  const live = (s: Spell) => s.on || stays.has(s.id)
  const toolsOf = (s: Spell) => { let its = told.get(s.id); if (!its) told.set(s.id, its = among(s.tools)); return its }
  function drawPart(s: Spell, p: Part) { const its = new Map(toolsOf(s).map(i => [i.id, i])); put(rows, p.id, partHTML(p, p.fold.map(i => its.get(i.id) ?? i), draws(), s.cut)) }
  function drawShip(s: Spell) {
    const now = page()!, tools = toolsOf(s)
    if (!live(s)) return void put(rows, s.id, doneHTML(s, tools, draws()))
    // Its row is there from the start, as what fits in it goes by how wide that is.
    let row = rows.get(s.id)
    const first = !row
    if (!row) rows.set(s.id, row = element(`<li data-own-item="work" data-id="${s.id}" data-on></li>`))
    let ship = ships.get(row)
    if (!ship) ships.set(row, ship = shipCard(row, thread))
    const w = s.on ? workOn(now, now.order.flatMap(id => items.get(id) ?? []), 'any') : undefined, on = working(w) ? w : undefined
    put(rows, s.id, liveHTML(s, tools, draws(), { now: Date.now(), heard: d.heard(), doing: on?.plan ? 'Writing the plan' : on?.doing, stopping: now.stopping, brief: s.on && brief(d), over: !s.on, room: n => ship.room(n), held: first ? undefined : ship.held() }))
    ship.drawn(tools.length)
  }
  const draw = (s: Spell) => { if (!page()) return; for (const p of s.parts) if (!p.on && !p.few && p.host) drawPart(s, p); drawShip(s) }
  const drawnRows = (s: Spell) => [s.id, ...s.parts.filter(p => !p.on && !p.few && p.host).map(p => p.id)]
  // It ended with the pointer or the keyboard on the card. Once they have left it, it closes like any other.
  function stay(s: Spell, row: HTMLElement) {
    stays.add(s.id)
    leaves(row, () => {
      stays.delete(s.id)
      const now = all.find(x => x.id === s.id)
      if (!now) return
      drawShip(now)
      const at = rows.get(now.after) ?? rows.get([...now.parts].reverse().find(p => p.host)?.id ?? '')
      at?.after(row)
    })
  }
  // How what is there goes to where it stands next. Done once all of it is in its place.
  function settle(old: readonly Spell[], known: ReadonlySet<string>) {
    const was = old.find(s => s.on), now = was && all.find(s => s.id === was.id), row = was && rows.get(was.id)
    if (!was || !now || !row || !row.isConnected) return
    const over = !now.on, open = opened.has(was.id), top = row.getBoundingClientRect().top, slide = slides([...thread.children].slice(-6) as HTMLElement[])
    if (over && (row.matches(':hover') || row.querySelector(':focus-visible'))) stay(now, row)
    if (!over && all.flatMap(drawnRows).every(id => known.has(id))) return
    const on = row.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined
    queueMicrotask(() => {
      if (on?.isConnected && document.activeElement !== on) on.focus({ preventScroll: true })
      // A list they have open is what they read. The answer doesn't push it.
      if (over && open) { d.letGo(); d.move(row.getBoundingClientRect().top - top) }
      else slide([...all.flatMap(drawnRows)].filter(id => !known.has(id)).flatMap(id => rows.get(id) ?? []))
    })
  }
  return {
    now: () => all.find(s => s.on)?.id,
    draws, toolsOf, spell: (id: string) => all.find(s => s.id === id), has: (id: string) => all.find(s => s.tools.some(x => x.id === id) || s.inner.some(x => x.id === id)),
    reading: () => reading(d),
    // To its end. Too low for all of the work being done, it is what it does now that shows, and the count that is left out.
    toEnd() {
      const id = this.now(), scene = id && !opened.has(id) && rows.get(id)?.querySelector(':scope > [data-ship-scene]'), end = scroller.scrollHeight - scroller.clientHeight
      // How far over its view the work would begin at the end. Gone to in one step: two would count as moving each time.
      const over = scene ? d.edge().top - 8 - (scene.getBoundingClientRect().top - end + scroller.scrollTop) : 0
      carry(scroller, over > 0 && !el.querySelector('[data-own-work]')!.firstChild ? end - over : scroller.scrollHeight)
    },
    // For over the box: the conversation has what it is doing, among what it did.
    without(w: Work | undefined) {
      if (!working(w) || !all.some(s => s.on)) return w
      const { doing, ...rest } = w
      return rest
    },
    // Whether a card still says what it is doing, how much fits, and how long it has been.
    look() { for (const s of all) if (s.on) drawShip(s) },
    draw(id: string) { const s = all.find(s => s.id === id.split('/')[0]); if (s) draw(s); return !!s },
    // Whether a line went into one, which is then drawn with it.
    took: (id: string) => all.some(s => s.folded.has(id)),
    // A line that is one thing it did, drawn by itself.
    line(id: string) { const i = items.get(id); return i?.kind === 'tool' && plain(i) && i.name !== 'TodoWrite' && (!chores.has(i.name) || broke(i)) ? rowHTML(all.flatMap(toolsOf).find(x => x.id === id) ?? i, id, draws()) : undefined },
    // The rows that stand where this line was said: its own, or that of the part it closed, and the turn's.
    at(id: string): HTMLElement[] {
      const out: Array<HTMLElement | undefined> = []
      for (const s of all) if (s.folded.get(id)?.host === id) out.push(rows.get(s.folded.get(id)!.id))
      if (!d.above(items.get(id)) && !all.some(s => s.folded.has(id))) out.push(rows.get(id))
      for (const s of all) if ((stays.has(s.id) ? s.last : s.after) === id) out.push(rows.get(s.id))
      return out.filter(x => !!x)
    },
    // Sorts the lines again, and draws those in `dirty`, those that went in or came out, and the work.
    sort(lines: readonly OwnItem[], now: OwnPage, cards: { has(id: string): boolean }, dirty: Set<string>) {
      const old = all, was = new Set(old.flatMap(s => [...s.folded.keys()])), known = new Set(rows.keys()), before = new Map([...told].flatMap(([, its]) => its.map(i => [i.id, i.later] as const)))
      all = spells(lines, now, cards)
      for (const s of old) if (!all.some(x => x.id === s.id) || s.on || s.tools.length !== all.find(x => x.id === s.id)!.tools.length || [...s.tools, ...s.inner].some(i => dirty.has(i.id))) told.delete(s.id)
      const is = new Set(all.flatMap(s => [...s.folded.keys()]))
      for (const id of new Set([...was, ...is])) if (was.has(id) !== is.has(id)) dirty.add(id)
      settle(old, known)
      const stand = new Set(all.flatMap(drawnRows))
      for (const id of old.flatMap(drawnRows)) if (!stand.has(id)) { rows.get(id)?.remove(); rows.delete(id) }
      // One that failed is told as put right wherever it stands.
      for (const s of all) if (!told.has(s.id)) for (const i of toolsOf(s)) if (before.has(i.id) && before.get(i.id) !== i.later) dirty.add(i.id)
      for (const id of dirty) d.draw(id)
      for (const s of all) if (s.on || !old.find(x => x.id === s.id) || old.find(x => x.id === s.id)!.on || !rows.has(s.id) || [...s.tools, ...s.inner].some(i => dirty.has(i.id))) draw(s)
    },
  }
}
// Said once, as the card itself is read only when they go to it: its clock would be said each second.
function spoken(el: HTMLElement, thread: HTMLElement) {
  const aloud = document.createElement('p')
  aloud.dataset.shipSaid = ''
  aloud.setAttribute('role', 'status')
  el.append(aloud)
  new MutationObserver(() => {
    const card = thread.querySelector('[data-own-item=work][data-on]'), words = [card?.querySelector('[data-work-bad]')?.textContent, card?.querySelector('[data-late]') ? 'Nothing new for five minutes' : ''].filter(Boolean).join('. ')
    if (aloud.textContent !== words) aloud.textContent = words
  }).observe(thread, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-late', 'data-on'] })
}
// To the question itself, never to one of its buttons: Return pressed again must not answer it, or stop the work.
function reach(at: HTMLElement | null) {
  at?.scrollIntoView({ block: 'nearest' })
  if (at && !at.hasAttribute('tabindex')) at.tabIndex = -1
  at?.focus({ preventScroll: true })
}
export function foldedWork(d: Lent) {
  const { el, scroller, thread, items, opened } = d, work = drawnWork(d)
  // What they open is what they want to read, so what comes next no longer moves the page, until they are at its end again.
  const letGo = () => { d.moved(); d.letGo() }
  spoken(el, thread)
  // How long it has been is said each second, while that can be seen.
  setInterval(() => { if (work.now() && !document.hidden && el.getClientRects().length) work.look() }, 1000)
  new MutationObserver(() => work.look()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  // Draws a line opened or closed, by itself or in the work it is part of.
  function redraw(id: string) { const at = d.above(items.get(id))?.id ?? id; if (!work.draw(at)) d.draw(at.split('/')[0]) }
  const line = (id: string) => el.querySelector<HTMLElement>(lineOf(id))
  // Opens all of it at its newest part.
  function whole(s: Spell) {
    opened.add(s.id)
    const newest = groupsOf(s, work.toolsOf(s)).at(-1)
    if (newest) opened.add(newest.key)
    work.draw(s.id)
  }
  function count(id: string) {
    const s = work.spell(id)!
    letGo()
    if (opened.delete(id)) { work.draw(id); return shut() }
    whole(s)
    // While it goes on, the page stays with the newest until they move it.
    if (s.on) { d.follow(); work.toEnd() } else intoView(line(id)!.querySelector('[data-ship-foot]')!, line(id)!)
  }
  // What was opened is brought into view, as far as its own line stays there.
  function intoView(head: Element, all: Element) {
    const { top, foot } = d.edge()
    d.move(Math.max(0, Math.min(all.getBoundingClientRect().bottom - foot, head.getBoundingClientRect().top - top)))
  }
  // All of what it is doing now, opened where it stands. False while that isn't here to open yet.
  function show() {
    const id = work.now()
    if (!id || !line(id)) return false
    letGo()
    whole(work.spell(id)!)
    const button = line(id)?.querySelector<HTMLElement>('[data-work-count]')
    button?.scrollIntoView({ block: 'center' })
    button?.focus({ preventScroll: true })
    d.move(0)
    return true
  }
  // Straight to one thing it did, in its place among all of it. One that asks is answered in the box, or in its own card.
  function go(id: string) {
    const s = work.has(id), i = items.get(id)
    if (!s || i?.kind !== 'tool') return
    letGo()
    if (stateOf(i) === 'wait') return reach(el.querySelector<HTMLElement>('[data-own-ask]:not([hidden])') ?? line(id))
    const path: string[] = [id]
    for (let up = i.parent; up;) { const p = [...items.values()].find((x): x is OwnTool => x.kind === 'tool' && x.use === up); if (p) path.unshift(p.id); up = p?.parent }
    const group = groupsOf(s, work.toolsOf(s)).find(g => g.all.some(x => x.id === path[0]))
    if (!group) return
    opened.add(s.id).add(group.key)
    let key = group.key
    for (const id of path) opened.add(key += '/' + id)
    work.draw(s.id)
    const at = line(key)
    el.querySelector('[data-found]')?.removeAttribute('data-found')
    at?.setAttribute('data-found', '')
    at?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' })
    at?.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true })
  }
  // What failed, the newest first, and then the one before it.
  const last = new Map<string, string>()
  function bad(id: string) {
    const all = failures(work.toolsOf(work.spell(id)!)).reverse(), next = all[(all.findIndex(i => i.id === last.get(id)) + 1) % all.length]
    if (next) { last.set(id, next.id); go(next.id) }
  }
  // Closed at its end, it goes along with what comes again. A card opens and closes its own.
  function shut() {
    d.moved()
    if (scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 1) d.follow()
  }
  thread.addEventListener('toggle', ev => { const at = ev.target as HTMLDetailsElement; if (!at.open && at.closest('[data-own-card], [data-own-long]')) shut() }, true)
  // Nothing is drawn inside a line until it is opened: some hold a lot.
  function turn(summary: HTMLElement, id: string) {
    const n = summary.closest<HTMLElement>('[data-own-quote]')?.dataset.ownQuote, key = n ? id + ' ' + n : id
    opened.has(key) ? opened.delete(key) : opened.add(key)
    redraw(id)
    const now = el.querySelector<HTMLElement>(`${lineOf(id)} ${n ? `[data-own-quote="${n}"] ` : ''}summary`)
    if (opened.has(key) && now && thread.contains(now)) { d.moved(); intoView(now, now.parentElement!) } else shut()
    now?.focus({ preventScroll: true })
  }
  return {
    ...work, show,
    // A press on what opens. False for any other.
    pressed(target: Element) {
      const summary = target.closest('summary'), id = target.closest<HTMLElement>('[data-id]')?.dataset.id, press = target.closest<HTMLElement>('button'), ship = press?.closest<HTMLElement>('[data-own-item=work]')?.dataset.id
      if (summary && thread.contains(summary) && !(summary.parentElement as HTMLDetailsElement).open) letGo()
      if (target.closest('[data-work-all-of]')) show()
      else if (press && ship && press.matches('[data-work-count], [data-work-open]')) count(ship)
      else if (press && ship && press.matches('[data-work-bad]')) bad(ship)
      else if (press?.dataset.workGo) go(press.dataset.workGo)
      else if (summary && id && !summary.closest('[data-own-card], [data-own-long]')) turn(summary, id)
      else return false
      return true
    },
  }
}
// All First mate did in the work it is on, in its conversation, wherever that stands.
export function showWork(mate: { el: HTMLElement; showWork(): void }, side?: { open(): void }) {
  if (!mate.el.getClientRects().length) side?.open()
  mate.showWork()
}
