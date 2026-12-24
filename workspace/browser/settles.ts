// A press meant for what stood there before must not answer for the owner, nor play a command. So nothing that does takes a
// press in the first moment after it is drawn, or after it moved by anything but their own scrolling. The one rule
// for all of it: a new button that answers or runs something is added here.
const ANSWERS = 'button:is([data-quiz-press], [data-sitting-action], [data-crew-action=answer], [data-own-act=allow], [data-own-act=always], [data-own-act=deny], [data-own-act=answers], [data-own-act=instead], [data-own-act=run]), :is([data-quiz-foot], [data-approve-foot]) button'
export const MOMENT = 600
const NEAR = 8
// Each by its own markup. One that he turned on by choosing or writing is the same one.
const named = (b: Element) => b.outerHTML.replace(' disabled=""', '')

// Each by its own markup, as the page is drawn again around it: where it is, since when, and when it was drawn.
type Spot = { x: number; y: number; top: number; shape: string; foot: boolean; at: number; drawn: number }
// How far everything around a button is scrolled, and how large all of that is. A line that comes, goes or grows changes the size.
function around(b: Element) {
  let top = 0, shape = ''
  for (let x = b.parentElement; x; x = x.parentElement) { top += x.scrollTop; shape += `${x.clientHeight}/${x.scrollHeight} ` }
  return { top, shape }
}
// Whether its row is held at the foot of what scrolls, where it stays until its own place is reached.
function atFoot(b: Element): boolean {
  const row = b.closest('[data-quiz-foot], [data-approve-foot]')
  if (!row || getComputedStyle(row).position !== 'sticky') return false
  let x = row.parentElement
  while (x && !/auto|scroll/.test(getComputedStyle(x).overflowY)) x = x.parentElement
  return !!x && Math.abs(row.getBoundingClientRect().bottom - x.getBoundingClientRect().top - x.clientTop - x.clientHeight) <= 1
}
// It went as far as the page scrolled, or less when it came off the foot or onto it on the way.
const byScroll = (from: Spot, x: number, y: number, top: number, foot: boolean) => {
  const up = from.y - y, by = top - from.top
  return !!by && Math.abs(from.x - x) <= NEAR && (Math.abs(up - by) <= NEAR || (from.foot !== foot && up * by >= 0 && Math.abs(up) <= Math.abs(by)))
}
// When their scroll began, and when anything around a button last changed its size.
let began = 0, stirred = 0
let spots = new Map<string, Spot[]>(), changed = true, scrolled = false, reached = -Infinity, until = 0, frame = 0
function look(pressing = false) {
  const now = performance.now(), next = new Map<string, Spot[]>()
  for (const b of document.querySelectorAll<HTMLElement>(ANSWERS)) if (b.checkVisibility({ visibilityProperty: true })) {
    const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, key = named(b), was = spots.get(key) ?? [], { top, shape } = around(b), foot = atFoot(b)
    if (was.length && !was.some(s => s.shape === shape)) stirred = now
    const same = was.find(s => Math.hypot(s.x - x, s.y - y) <= NEAR)
    // Their own scrolling, whatever else it sets on the page, as long as nothing has come, gone or grown since it began. If
    // something has, nobody can tell which of the two moved the button.
    const went = same || stirred >= began || !(scrolled || byHand()) ? undefined : was.find(s => byScroll(s, x, y, top, foot)), had = same ?? went ?? was[0]
    // Moved with nothing drawn since, it was their own scrolling, or it slid there some time ago.
    const theirs = !!went || !changed && (scrolled || pressing)
    if (same) { same.shape = shape; if (Math.hypot(same.x - x, same.y - y) < .5) Object.assign(same, { top, foot }) }
    const spot = same ?? { x, y, top, shape, foot, at: had && theirs ? had.at : now, drawn: had?.drawn ?? now }
    if (!same && spot.at === now) until = now + MOMENT
    next.set(key, [...next.get(key) ?? [], spot])
  }
  spots = next
  changed = scrolled = false
}
// Whether they are scrolling now, and not the page as it is drawn.
let dragging = false
const reach = () => { if (!byHand()) began = performance.now(); reached = performance.now() }
export const byHand = () => dragging || performance.now() - reached < 200
// What was drawn may still slide into place, so it is followed for a moment.
const follow = () => { frame = 0; look(); if (performance.now() < until) watch() }
const watch = () => { frame ||= requestAnimationFrame(follow) }
const moved = () => { changed = true; until = performance.now() + MOMENT; watch() }

// Whether this button takes a press now. The keyboard is on a button wherever it moves, so for a key only when it was
// drawn counts.
export function settled(b: Element, key = false): boolean {
  look(true)
  const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2
  const spot = spots.get(named(b))?.find(s => Math.hypot(s.x - x, s.y - y) <= NEAR)
  return !spot || performance.now() - (key ? spot.drawn : spot.at) >= MOMENT
}

// What is asked here is another thing now, though its buttons may look the same: their moment starts again.
export function renew(region: Element) {
  for (const b of region.querySelectorAll(ANSWERS)) spots.delete(named(b))
  moved()
}

export function guardAnswers() {
  new MutationObserver(moved).observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
  for (const type of ['resize', 'load']) window.addEventListener(type, moved, true)
  // On its way up: a listener before the page editor's own would let it see the browser's typing as someone else's edit.
  window.addEventListener('input', moved)
  // A scroll bar is held for as long as it is dragged.
  window.addEventListener('pointerdown', event => { const at = event.target as HTMLElement; dragging = at.scrollHeight > at.clientHeight && event.offsetX >= at.clientWidth; if (dragging) began = performance.now() }, true)
  window.addEventListener('pointerup', () => { dragging = false }, true)
  for (const type of ['wheel', 'touchmove']) window.addEventListener(type, reach, { capture: true, passive: true })
  // A key that writes or presses something scrolls nothing.
  window.addEventListener('keydown', event => {
    const at = event.target as Element, writes = at.closest?.('input, textarea, select, [contenteditable]')
    if (event.key === 'Tab' || (!writes && /^(Arrow|Page|Home$|End$)/.test(event.key)) || (event.key === ' ' && !writes && !at.closest?.('button, a, summary'))) reach()
  }, true)
  // Nor a key still held down from before.
  window.addEventListener('keydown', event => { if (event.repeat && ['Enter', ' '].includes(event.key) && (event.target as Element).closest?.(ANSWERS)) { event.preventDefault(); event.stopImmediatePropagation() } }, true)
  window.addEventListener('scroll', () => { if (byHand()) { scrolled = true; watch() } else moved() }, { capture: true, passive: true })
  // Out of sight nothing is measured. What is there when they come back is new to them.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { spots.clear(); moved() } })
  window.addEventListener('click', event => {
    const b = (event.target as Element).closest?.(ANSWERS)
    // Nor does the rest of a double-click, however slow.
    if (!event.isTrusted || !b || (event.detail < 2 && settled(b, !event.detail))) return
    event.preventDefault()
    event.stopImmediatePropagation()
  }, true)
  moved()
}
