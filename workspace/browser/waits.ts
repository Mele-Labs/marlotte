// What First mate's session reports, read apart from its conversation, so a Voyage's page, the sidebar and Home can
// say it is at work with the conversation closed. The clock moves the words already drawn and draws nothing else.
import { clock, QUIET, quietWords, workOn, working } from '../components/waits'
import { released } from './released'
import type { OwnItem, OwnPage, OwnPort } from '../components/own-session'

export function watchWork(port: OwnPort, name: string, root: HTMLElement, changed: () => void) {
  const items = new Map<string, OwnItem>()
  let page: OwnPage | undefined, reading = false, again = false, asked = 0
  async function read() {
    if (reading) { again = true; return }
    reading = true
    try {
      do {
        again = false
        const next = await port.page(name, page?.rev ?? 0).finally(released), moved = next.rev !== page?.rev
        page = next
        for (const i of next.items) items.set(i.id, i)
        const there = new Set(next.order)
        for (const id of [...items.keys()]) if (!there.has(id)) items.delete(id)
        if (moved) changed()
        else for (const el of root.querySelectorAll<HTMLElement>('[data-work-quiet][data-heard]:not([data-heard=""])')) el.dataset.heard = next.heard ?? ''
      } while (again)
    } catch { /* what was last read stands until the next change */ } finally { reading = false }
  }
  const tick = () => {
    const now = Date.now()
    for (const el of root.querySelectorAll<HTMLElement>('[data-work-time][data-from]')) { const t = clock(now - Date.parse(el.dataset.from!)); if (el.textContent !== t) el.textContent = t }
    // Before it says nothing has come, it asks again: not everything the session sends changes what is shown.
    if (page?.heard && now - Date.parse(page.heard) >= QUIET - 2000 && now - asked >= 5000) { asked = now; void read() }
    for (const el of root.querySelectorAll<HTMLElement>('[data-work-quiet]')) { const t = quietWords(el.dataset.heard || undefined, now); if (el.textContent !== t) el.textContent = t }
  }
  port.changed(() => void read())
  setInterval(tick, 1000)
  void read()
  const all = () => page?.order.flatMap(id => items.get(id) ?? []) ?? []
  return { items: all, page: () => page, on: (what: Parameters<typeof workOn>[2]) => workOn(page, all(), what), at: (slug: string) => { const w = workOn(page, all(), { voyage: slug }); return working(w) ? w : undefined },
    stop: () => port.act({ role: name, action: 'stop' }), again: (id: string) => port.act({ role: name, action: 'repeat', id }), send: (id: string) => port.act({ role: name, action: 'again', id }) }
}
