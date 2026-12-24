// What a stretch of work did is one line in a conversation, where the last of it was (components/turn-work.ts draws it).
// Here is which lines went into which, and drawing one again without losing what the owner had open, or their place.
import { spellHTML, spells, type Spell } from '../components/turn-work'
import { workOn, working, type Work } from '../components/waits'
import type { OwnItem, OwnPage, OwnTool } from '../components/own-session'

// What the conversation lends to it. `watched` is whether a card says what is being done, `above` the line one
// is part of, `edge` where its view begins and ends, and `letGo` and `follow` whether it moves with what comes.
type Lent = {
  el: HTMLElement; scroller: HTMLElement; thread: HTMLElement; items: ReadonlyMap<string, OwnItem>; rows: Map<string, HTMLElement>; opened: Set<string>
  page(): OwnPage | undefined; watched(): boolean; above(i?: OwnItem): OwnItem | undefined; draw(id: string): void; item(i: OwnTool, inner: OwnTool[]): string
  edge(): { top: number; foot: number }; move(by: number): void; moved(): void; letGo(): void; follow(): void
}
function drawnWork(d: Lent) {
  const { el, scroller, thread, items, rows, opened, page } = d
  // `within` is which one a line went into, and `again` those to draw again.
  let all: Spell[] = [], within = new Map<string, Spell>()
  const again = new Set<string>()
  let said = false
  const inner = (i: OwnTool) => [...items.values()].filter((x): x is OwnTool => x.kind === 'tool' && x.parent === i.use && x.ask?.state !== 'waiting')
  // Whether a card says what it is doing: the one over the message box, or the page's own beside this. Not one for what
  // comes after it.
  const brief = () => {
    if (!d.watched()) return false
    const here = el.querySelector<HTMLElement>('[data-own-work] > [data-work]')
    if (here) return here.dataset.work !== 'next'
    const its = document.querySelector('.journey [data-work-at] [data-work]')?.getBoundingClientRect(), r = el.getBoundingClientRect()
    return !!its?.width && (its.right <= r.left || its.left >= r.right)
  }
  // The line of an open list that is at its top, and how far down it that is.
  const reading = (list: HTMLElement) => {
    const top = list.getBoundingClientRect().top, at = [...list.querySelectorAll<HTMLElement>(':scope > ol > li')].find(x => x.getBoundingClientRect().bottom > top + 1)
    return at && { id: at.dataset.id!, from: at.getBoundingClientRect().top - top }
  }
  function draw(s: Spell) {
    const now = page()
    if (!now) return
    const w = s.on ? workOn(now, now.order.flatMap(id => items.get(id) ?? []), 'any') : undefined
    const html = spellHTML(s, now, { open: id => opened.has(id), item: i => d.item(i, inner(i)) }, working(w) ? w.doing ?? (w.plan ? 'Writing the plan' : undefined) : undefined, s.on && (said = brief()))
    const old = rows.get(s.id)
    if (old?.dataset.drawn === html) return
    const t = document.createElement('template')
    t.innerHTML = html
    const next = t.content.firstElementChild as HTMLElement
    next.dataset.drawn = html
    // The keyboard, and how far each list was scrolled, stay as they were.
    const on = old?.contains(document.activeElement) ? document.activeElement!.closest<HTMLElement>('[data-id]')?.dataset.id : undefined
    const down = new Map([...old?.querySelectorAll<HTMLElement>('[data-work-list]') ?? []].map(l => [l.closest<HTMLElement>('[data-id]')!.dataset.id, { top: l.scrollTop, at: reading(l) }]))
    old?.replaceWith(next)
    rows.set(s.id, next)
    for (const l of next.querySelectorAll<HTMLElement>('[data-work-list]')) {
      const was = down.get(l.closest<HTMLElement>('[data-id]')!.dataset.id)
      if (!was) continue
      l.scrollTop = was.top
      // One that failed since stands at the top, and pushes nothing they are reading.
      const line = was.at && l.querySelector(`:scope > ol > li[data-id="${CSS.escape(was.at.id)}"]`)
      if (line) l.scrollTop += line.getBoundingClientRect().top - l.getBoundingClientRect().top - was.at!.from
    }
    if (on) (next.dataset.id === on ? next : next.querySelector(`[data-id="${CSS.escape(on)}"]`) ?? next).querySelector<HTMLElement>('summary, button')?.focus({ preventScroll: true })
  }
  return {
    now: () => all.find(s => s.on)?.id,
    // In a list opened in the work being done, the line there that they see first.
    reading() {
      const { top, foot } = d.edge(), id = [...thread.querySelectorAll<HTMLElement>('[data-on] [data-work-list] > ol > li')].find(x => {
        const at = x.getBoundingClientRect().top
        return at >= Math.max(top, x.closest('[data-work-list]')!.getBoundingClientRect().top) && at < foot
      })?.dataset.id
      return id === undefined ? undefined : () => thread.querySelector(`[data-work-list] li[data-id="${CSS.escape(id)}"]`)
    },
    // To its end. Too low for all of the work being done, it is what it does now that shows, and the count that is left out.
    toEnd() {
      scroller.scrollTop = scroller.scrollHeight
      const live = thread.lastElementChild?.querySelector(':scope > [data-live-now]'), over = live ? d.edge().top - 8 - live.getBoundingClientRect().top : 0
      if (over > 0 && !el.querySelector('[data-own-work]')!.firstChild) scroller.scrollTop -= over
    },
    // For over the box: the conversation has what it is doing, among what it did.
    without(w: Work | undefined) {
      if (!working(w) || !all.some(s => s.on)) return w
      const { doing, ...rest } = w
      return rest
    },
    // Whether a card still says what it is doing.
    look() { if (all.some(s => s.on) && brief() !== said) for (const s of all) if (s.on) draw(s) },
    draw(id: string) { const s = all.find(s => s.id === id); if (s) draw(s); return !!s },
    // Whether a line went into one, which is then drawn with it.
    took(id: string) { const s = within.get(id); if (s) again.add(s.id); return !!s },
    // The row that stands where this line was said, if any does.
    row(id: string) { const s = within.get(id); return s ? s.host === id ? rows.get(s.id) : undefined : rows.get(id) },
    // Sorts the lines again, and draws those in `dirty`, those that went in or came out, and the work.
    sort(lines: readonly OwnItem[], now: OwnPage, cards: { has(id: string): boolean }, dirty: Set<string>) {
      const was = within, old = all
      all = spells(lines, now, cards)
      within = new Map(all.flatMap(s => [...s.folded].map(id => [id, s] as const)))
      for (const id of new Set([...was.keys(), ...within.keys()])) if (was.has(id) !== within.has(id)) dirty.add(id)
      for (const s of old) if (!all.some(x => x.id === s.id)) { rows.get(s.id)?.remove(); rows.delete(s.id) }
      for (const id of dirty) d.draw(id)
      for (const s of all) if (s.on || again.has(s.id) || !rows.has(s.id) || old.find(x => x.id === s.id)?.on || s.tools.some(i => dirty.has(i.id))) draw(s)
      again.clear()
    },
    // Draws the one a line, or a group in it, is part of. True when the line has a row of its own too.
    redraw(id: string) {
      const s = all.find(s => s.id === id.split('/')[0]) ?? all.find(s => s.tools.some(x => x.id === id))
      if (s) draw(s)
      return items.has(id) && !within.has(id)
    },
  }
}
export function foldedWork(d: Lent) {
  const { el, scroller, thread, items, rows, opened } = d, work = drawnWork(d)
  // What they open is what they want to read, so what comes next no longer moves the page, until they are at its end again.
  const letGo = () => { d.moved(); d.letGo() }
  // Draws a line opened or closed, by itself or in the work it is part of.
  function redraw(id: string) {
    const at = d.above(items.get(id))?.id ?? id
    if (work.redraw(at)) d.draw(at)
  }
  // All of what it is doing now, opened where it stands. False while that isn't here to open yet.
  function show() {
    const id = work.now()
    if (!id || !rows.get(id)?.isConnected) return false
    letGo()
    opened.add(id)
    redraw(id)
    const summary = rows.get(id)?.querySelector<HTMLElement>('summary')
    summary?.scrollIntoView({ block: 'center' })
    summary?.focus({ preventScroll: true })
    d.move(0)
    return true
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
    const now = el.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] ${n ? `[data-own-quote="${n}"] ` : ''}summary`)
    if (opened.has(key) && now && thread.contains(now)) {
      // What was opened is brought into view, as far as its own line stays there.
      d.moved()
      const { top, foot } = d.edge()
      d.move(Math.max(0, Math.min(now.parentElement!.getBoundingClientRect().bottom - foot, now.getBoundingClientRect().top - top)))
    } else shut()
    now?.focus({ preventScroll: true })
  }
  return {
    ...work, show,
    // A press on what opens. False for any other.
    pressed(target: Element) {
      const summary = target.closest('summary'), id = target.closest<HTMLElement>('[data-id]')?.dataset.id
      if (summary && thread.contains(summary) && !(summary.parentElement as HTMLDetailsElement).open) letGo()
      if (target.closest('[data-work-all-of]')) show()
      else if (summary && id && !summary.closest('[data-own-card], [data-own-long]')) turn(summary, id)
      else if (id && target.closest('[data-work-more]')) { letGo(); opened.add(id); redraw(id) }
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
