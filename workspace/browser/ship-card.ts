// What moves in the card a turn is at work in (components/ship-card.ts draws it), and how it is drawn again without
// losing what is in it. Everything here moves once, when something has happened: an action begins, a helper is sent, the
// turn ends. With motion reduced nothing does.
import { drawing } from '../components/life'
import { fitOf, type Fit } from '../components/ship-card'

// Under this many letters wide it is drawn narrow, here and in blocks/work.css.
const EASE = 'cubic-bezier(.2, 0, 0, 1)', NARROW = 32, em = (el: Element) => parseFloat(getComputedStyle(el).fontSize) || 15
export const calm = () => { const { reduce } = document.documentElement.dataset; return reduce === 'on' || reduce !== 'off' && matchMedia('(prefers-reduced-motion: reduce)').matches }

// ---- Drawn again ----
// What a script set, or the owner opened where nothing here keeps it, stays.
const theirs = (el: Element, name: string) => name === 'style' || name === 'data-found' || name === 'open' && !el.parentElement?.hasAttribute('data-id')
const key = (n: Node) => n instanceof HTMLElement ? n.dataset.id : undefined
const alike = (a: Node, b: Node) => a.nodeName === b.nodeName && !key(a) && (!(a instanceof Element && b instanceof Element) || a.getAttributeNames()[0] === b.getAttributeNames()[0])
// What fills itself (browser/life.ts, and the picture here) is only put in anew when it is another.
const filled = (el: Element) => el.hasAttribute('data-lamp') || el.hasAttribute('data-ship-picture')
export function patch(live: Element, next: Element) {
  if (filled(live) && next.getAttributeNames().some(n => next.getAttribute(n) !== live.getAttribute(n))) return live.replaceWith(next.cloneNode(true))
  for (const n of live.getAttributeNames()) if (!next.hasAttribute(n) && !theirs(live, n)) live.removeAttribute(n)
  for (const n of next.getAttributeNames()) if (live.getAttribute(n) !== next.getAttribute(n) && !theirs(live, n)) live.setAttribute(n, next.getAttribute(n)!)
  if (filled(live)) return
  let at = live.firstChild
  for (const want of [...next.childNodes]) {
    const k = key(want), is = k ? [...live.children].find(x => key(x) === k) : at && alike(at, want) ? at : undefined
    if (!is) { live.insertBefore(want.cloneNode(true), at); continue }
    if (is !== at) live.insertBefore(is, at)
    at = is.nextSibling
    if (is instanceof Element) patch(is, want as Element)
    else if (is.nodeValue !== want.nodeValue) is.nodeValue = want.nodeValue
  }
  while (at) { const gone = at; at = at.nextSibling; gone.parentNode!.removeChild(gone) }
}

// ---- The ship, on its own water ----
// The part of the picture around the ship. The water is laid end to end with its own mirror, so it never runs out.
let pictures = 0
function picture(of: string) {
  const theme = document.documentElement.dataset.theme === 'fieldnotes' ? 'fieldnotes' as const : 'midnight' as const
  const d = drawing(of ? 'voyage' : 'harbor', of || 'harbor', theme)!, home = !of, id = `ship-goes-${++pictures}`
  const at = home ? 0 : 24 * d.berth!.rest, ship = d.pieces.find(p => p.loop === 'ship'), by = home ? 0 : ship!.box[1] + 310
  const art = d.pieces.filter(p => !['cloud', 'gull'].includes(p.loop ?? '')).map((p, n, all) => {
    if (home) return p.loop === 'mid' || p.loop === 'near' ? `<g data-goes="${p.loop}">${p.art}</g>` : p.art
    if (p.loop === 'far' || p.loop === 'mid') return `<g data-goes="${p.loop}"><g id="${id}-${n}">${p.art}</g><use href="#${id}-${n}" transform="matrix(-1 0 0 1 4800 0)"/><use href="#${id}-${n}" transform="translate(4800 0)"/></g>`
    if (p.loop?.startsWith('ship')) return `<g transform="translate(${at} 0)">${p.loop === 'ship' ? `<g data-ship>${p.art}</g>` : p.art}</g>`
    return n === all.length - 1 ? '' : p.art
  }).join('')
  // Beside little text it is a narrow picture: the ship in the middle, with more sky and water.
  const top = Math.max(0, by - 520)
  return { theme, home, wide: home ? '222 -6 520 212' : `${1200 + at - 420} ${by - 312} 1000 396`, slim: home ? '330 -6 210 212' : `${1200 + at - 235} ${top} 470 ${800 - top}`, html: `<svg preserveAspectRatio="xMidYMid slice" focusable="false">${art}</svg>` }
}
// Small movements rest ten seconds, so a quick stretch of work doesn't keep the corner of an eye busy.
const REST = 10_000
const FAR: Record<string, number> = { far: 9, mid: 26, near: 34 }

/** One card's own movement. `drawn` is called each time it was drawn, with how many actions have begun. */
export function shipCard(row: HTMLElement, thread: HTMLElement) {
  let own: ReturnType<typeof picture> | undefined, of = '', seen: number | undefined, went = 0, moved = -Infinity
  const hands = new Map<string, { n: number; moved: number }>()
  const rested = (x: { moved: number }) => { const now = performance.now(); if (now - x.moved < REST) return false; x.moved = now; return true }
  // Round to its start again, it is put there and not seen to go.
  const goes = (still: boolean) => {
    for (const g of row.querySelectorAll<SVGElement>('[data-goes]')) {
      const to = `translateX(${own!.home ? went % 2 * 9 : -(went * FAR[g.dataset.goes!] % 4800)}px)`, was = g.style.transform || 'none'
      g.style.transform = to
      if (!still && (own!.home || to !== 'translateX(0px)')) g.animate([{ transform: was }, { transform: to }], { duration: 1100, easing: 'cubic-bezier(.3, 0, .2, 1)' })
    }
  }
  function paint() {
    const host = row.querySelector<HTMLElement>('[data-ship-picture]')
    if (!host) return
    const theme = document.documentElement.dataset.theme === 'fieldnotes' ? 'fieldnotes' : 'midnight'
    if (!host.firstElementChild || own?.theme !== theme || of !== host.dataset.of) { of = host.dataset.of ?? ''; own = picture(of); host.innerHTML = own.html; goes(true) }
    const box = row.clientWidth && row.clientWidth <= NARROW * em(row) ? own!.slim : own!.wide, svg = host.firstElementChild!
    if (svg.getAttribute('viewBox') !== box) svg.setAttribute('viewBox', box)
  }
  function crew(first: boolean) {
    const there = new Set<string>()
    for (const b of row.querySelectorAll<HTMLElement>('[data-ship-hand]')) {
      const id = b.dataset.id!, n = Number(b.dataset.n), was = hands.get(id)
      there.add(id)
      if (!was) { hands.set(id, { n, moved: -Infinity }); if (!first && !calm()) b.animate([{ opacity: 0, translate: '-12px 0' }, { opacity: 1, translate: '0 0' }], { duration: 280, easing: EASE }) }
      else if (was.n !== n) { was.n = n; if (!calm() && rested(was)) b.firstElementChild!.animate([{ translate: '0 0' }, { translate: '0 -3px', offset: .35 }, { translate: '0 0' }], { duration: 420, easing: 'ease-in-out' }) }
    }
    for (const id of hands.keys()) if (!there.has(id) && !row.querySelector('[data-ship-more]')) hands.delete(id)
  }
  return {
    // How many helpers fit on the row, by its width and its letters.
    room: (n: number): Fit => { const at = row.querySelector('[data-ship-crew]'); return fitOf(n, (row.clientWidth || thread.clientWidth || 480) - 28, at ? em(at) : Math.max(12, em(row.isConnected ? row : thread) * .86)) },
    // Nobody changes places under the pointer or the keyboard.
    held: () => { const at = row.querySelector('[data-ship-crew]:is(:hover, :focus-within)'); return at ? [...at.querySelectorAll<HTMLElement>('[data-ship-hand]')].map(b => b.dataset.id!.slice('hand-'.length)) : undefined },
    drawn(n: number) {
      const first = seen === undefined, more = !first && n > seen!, was = { moved }
      seen = n
      paint()
      if (more && own && !calm() && rested(was)) {
        moved = was.moved
        went++
        goes(false)
        row.querySelector('[data-ship]')?.animate([{ rotate: '0deg' }, { rotate: '-1.6deg', offset: .35 }, { rotate: '0deg' }], { duration: 900, easing: 'ease-in-out' })
      }
      crew(first)
    },
  }
}

/** Where the lines were on the screen, and then each going from there to where it is now, once. */
export function slides(lines: readonly HTMLElement[]) {
  const was = new Map(lines.map(x => [x, x.getBoundingClientRect().top]))
  return (fresh: readonly HTMLElement[]) => {
    if (calm()) return
    for (const x of fresh) if (x.isConnected) x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280 })
    for (const [x, top] of was) {
      const by = x.isConnected ? top - x.getBoundingClientRect().top : 0
      if (Math.abs(by) > 1 && Math.abs(by) < innerHeight) x.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 280, easing: EASE })
    }
  }
}
