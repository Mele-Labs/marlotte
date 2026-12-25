// Redrawing part of a page someone is using.

// What says who is at work: a step's standing and holder, what is being done on it, the summary's lines, and a Voyage's state, in the list and under its title.
const LIGHTS = '.phase, [data-holder], [data-now-face], [data-now-live], [data-home-underway], [data-voyage-state], [data-home-report], [data-journal] > [data-meta]'
export const lights = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>(LIGHTS)].filter(el => !el.parentElement?.closest(LIGHTS))
const parsed = (html: string) => { const t = document.createElement('template'); t.innerHTML = html; return t.content }
const same = (a: Node, b: Node) => a.cloneNode(false).isEqualNode(b.cloneNode(false))

// Only what differs between the two, so an attribute a script has since set stays.
function attributes(live: Element, was: Element, now: Element) {
  for (const name of new Set([...was.getAttributeNames(), ...now.getAttributeNames()])) {
    const value = now.getAttribute(name)
    if (value === was.getAttribute(name)) continue
    if (value === null) live.removeAttribute(name)
    else live.setAttribute(name, value)
  }
}

/** Turns what was drawn from `was` into `now`, keeping every node that is the same in both, and the one in focus.
 * What a script has since added to a node stays with it, after the node's own. */
function morph(live: Element, was: ParentNode, now: ParentNode) {
  const have = [...live.childNodes], a = [...was.childNodes], b = [...now.childNodes]
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const el = have[i], next = b[i] && document.importNode(b[i], true)
    if (!a[i]) live.insertBefore(next, have[a.length] ?? null)
    else if (!b[i]) el?.remove()
    else if (a[i].isEqualNode(b[i])) continue
    else if (a[i] instanceof Element && el instanceof Element && b[i].nodeName === el.nodeName && (same(a[i], b[i]) || el.contains(document.activeElement))) {
      attributes(el, a[i] as Element, b[i] as Element)
      morph(el, a[i] as Element, b[i] as Element)
    }
    else if (el) el.replaceWith(next)
    else live.append(next)
  }
}

/** Redraws only the lights in `el`, which was drawn from `was`. False, with nothing done, when more than those differ.
 * `live` is given when what was drawn has since been moved about: its lights, in the order they were drawn. */
export function relight(el: HTMLElement, was: string, now: string, live = lights(el)): boolean {
  if (was === now) return true
  const from = parsed(was), to = parsed(now), a = lights(from), b = lights(to)
  if (a.length !== b.length || a.length !== live.length) return false
  const inside = (all: HTMLElement[]) => all.map(x => { const held = document.createDocumentFragment(); held.append(...x.childNodes); return held })
  const before = inside(a), after = inside(b)
  if (!from.isEqualNode(to)) return false
  live.forEach((x, i) => morph(x, before[i], after[i]))
  return true
}
