// What a stretch of work did is one line in a conversation, where the last of it was (components/turn-work.ts draws it).
// Here is which lines went into which, and drawing one again without losing what the owner had open, or their place.
import { spellHTML, spells, type Spell } from '../components/turn-work'
import { workOn, working } from '../components/waits'
import type { OwnItem, OwnPage, OwnTool } from '../components/own-session'

type Lent = { items: ReadonlyMap<string, OwnItem>; rows: Map<string, HTMLElement>; opened: ReadonlySet<string>; page(): OwnPage | undefined; brief(): boolean; item(i: OwnTool): string }
export function foldedWork({ items, rows, opened, page, brief, item }: Lent) {
  // `within` is which one a line went into, and `again` those to draw again.
  let all: Spell[] = [], within = new Map<string, Spell>()
  const again = new Set<string>()
  let said = false
  // The line of an open list that is at its top, and how far down it that is.
  const reading = (list: HTMLElement) => {
    const top = list.getBoundingClientRect().top, at = [...list.querySelectorAll<HTMLElement>(':scope > ol > li')].find(x => x.getBoundingClientRect().bottom > top + 1)
    return at && { id: at.dataset.id!, from: at.getBoundingClientRect().top - top }
  }
  function draw(s: Spell) {
    const now = page()
    if (!now) return
    const w = s.on ? workOn(now, now.order.flatMap(id => items.get(id) ?? []), 'any') : undefined
    const html = spellHTML(s, now, { open: id => opened.has(id), item }, working(w) ? w.doing ?? (w.plan ? 'Writing the plan' : undefined) : undefined, s.on && (said = brief()))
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
    // One is being worked on now.
    on: () => all.some(s => s.on),
    now: () => all.find(s => s.on)?.id,
    // Whether the page still says beside it what it is doing.
    look() { if (all.some(s => s.on) && brief() !== said) for (const s of all) if (s.on) draw(s) },
    draw(id: string) { const s = all.find(s => s.id === id); if (s) draw(s); return !!s },
    // Whether a line went into one, which is then drawn with it.
    took(id: string) { const s = within.get(id); if (s) again.add(s.id); return !!s },
    // The row that stands where this line was said, if any does.
    row(id: string) { const s = within.get(id); return s ? s.host === id ? rows.get(s.id) : undefined : rows.get(id) },
    // Sorts the lines again, and adds to `dirty` those that went in or came out. What it gives back draws the work.
    sort(lines: readonly OwnItem[], now: OwnPage, cards: { has(id: string): boolean }, dirty: Set<string>) {
      const was = within, old = all
      all = spells(lines, now, cards)
      within = new Map(all.flatMap(s => [...s.folded].map(id => [id, s] as const)))
      for (const id of new Set([...was.keys(), ...within.keys()])) if (was.has(id) !== within.has(id)) dirty.add(id)
      for (const s of old) if (!all.some(x => x.id === s.id)) { rows.get(s.id)?.remove(); rows.delete(s.id) }
      return () => {
        for (const s of all) if (s.on || again.has(s.id) || !rows.has(s.id) || old.find(x => x.id === s.id)?.on || s.tools.some(i => dirty.has(i.id))) draw(s)
        again.clear()
      }
    },
    // Draws the one a line, or a group in it, is part of. True when the line has a row of its own too.
    redraw(id: string) {
      const s = all.find(s => s.id === id.split('/')[0]) ?? all.find(s => s.tools.some(x => x.id === id))
      if (s) draw(s)
      return items.has(id) && !within.has(id)
    },
  }
}
