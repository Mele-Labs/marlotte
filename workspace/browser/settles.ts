// A press meant for what stood there before must not answer for the owner, nor play a command. So nothing that does takes a
// press in the first moment after it is drawn, or after it moved by anything but their own scrolling. The one rule
// for all of it: a new button that answers or runs something is added here. One that only tries again has `data-again`, and it
// takes every press, as does one that only opens the plan.
const ANSWERS = 'button:is([data-quiz-press]:not([data-again]), [data-sitting-action], [data-crew-action=answer], [data-own-act=allow], [data-own-act=always], [data-own-act=deny], [data-own-act=answers], [data-own-act=instead], [data-own-act=run]), :is([data-quiz-foot], [data-approve-foot]) button:not([data-to-plan], [data-quiz-open])'
export const MOMENT = 600
const NEAR = 8
// Each by its own markup. One that he turned on by choosing or writing is the same one.
const named = (b: Element) => b.outerHTML.replace(/ (?:disabled|data-settling)=""| aria-disabled="[a-z]*"/g, '')
// For as long as one takes no press it looks unready, from the first time it is drawn, and not again when drawn anew where it
// stood. One that is unready for its own reasons is left as it is.
function shows(b: Element, soon: boolean) {
  if (soon === b.hasAttribute('data-settling') || (soon && b.ariaDisabled === 'true')) return
  if (soon) { b.setAttribute('aria-disabled', 'true'); b.setAttribute('data-settling', '') }
  else for (const name of ['aria-disabled', 'data-settling']) b.removeAttribute(name)
}

const seen = (b: Element) => b.checkVisibility({ visibilityProperty: true })

// Each by its own markup, as the page is drawn again around it: where it is, since when, and when it was drawn.
type Spot = { x: number; y: number; top: number; shape: string; foot: boolean; at: number; drawn: number }
// How far everything around a button is scrolled, and how large all of that is. A line that comes, goes or grows changes the size.
function around(b: Element) {
  let top = 0, shape = ''
  // The row under a conversation comes and goes as they scroll, and takes its room from the foot: nothing in it moves.
  for (let x = b.parentElement; x; x = x.parentElement) { const under = x.nextElementSibling as HTMLElement | null; top += x.scrollTop; shape += `${x.clientHeight + (under?.matches('[data-own-below]') ? under.offsetHeight : 0)}/${x.scrollHeight} ` }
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
// When their scroll began, and when anything around a button last changed its size, or the app itself scrolled it.
let began = 0, stirred = 0
let spots = new Map<string, Spot[]>(), changed = true, scrolled = false, reached = -Infinity, until = 0, soon = false, frame = 0
// What he is writing in, from before a key's change to after everything it did.
let form: Element | null = null
function look(pressing = false, wrote: Element | null = null) {
  const now = performance.now(), next = new Map<string, Spot[]>()
  soon = false
  for (const b of document.querySelectorAll<HTMLElement>(ANSWERS)) {
    if (!seen(b)) { shows(b, false); continue }
    const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, key = named(b), was = spots.get(key) ?? [], { top, shape } = around(b), foot = atFoot(b)
    if (was.length && !was.some(s => s.shape === shape)) stirred = now
    const same = was.find(s => Math.hypot(s.x - x, s.y - y) <= NEAR)
    // Their own scrolling, whatever else it sets on the page, as long as nothing has come, gone or grown since it began. If
    // something has, nobody can tell which of the two moved the button.
    const went = same || stirred >= began || !(scrolled || byHand()) ? undefined : was.find(s => byScroll(s, x, y, top, foot)), had = same ?? went ?? was[0]
    // Moved with nothing drawn since, it was their own scrolling, or it slid there some time ago. Moved by what they write in
    // the same form, it is theirs too. So is Back wherever it moves on its question, as it answers nothing.
    const theirs = !!went || b.matches('[data-quiz-back]') || wrote?.contains(b) || !changed && (scrolled || pressing)
    if (same) { same.shape = shape; if (Math.hypot(same.x - x, same.y - y) < .5) Object.assign(same, { top, foot }) }
    const spot = same ?? { x, y, top, shape, foot, at: had && theirs ? had.at : now, drawn: had?.drawn ?? now }
    if (!same && spot.at === now) until = now + MOMENT
    next.set(key, [...next.get(key) ?? [], spot])
    const early = now - spot.at < MOMENT
    soon ||= early
    shows(b, early)
  }
  spots = next
  changed = scrolled = false
}
// Whether they are scrolling now, and not the page as it is drawn.
let dragging = false
const reach = () => { if (!byHand()) began = performance.now(); reached = performance.now() }
export const byHand = () => dragging || performance.now() - reached < 200
// What was drawn may still slide into place, so it is followed for a moment.
const follow = () => { frame = 0; look(); if (soon || performance.now() < until) watch() }
const watch = () => { frame ||= requestAnimationFrame(follow) }
/** Scrolls for the app, to follow news or to show something: not their own scrolling, even in the middle of it. */
export function carry(scroller: Element, to: number) {
  const was = scroller.scrollTop
  scroller.scrollTop = to
  if (Math.abs(scroller.scrollTop - was) > 1) { stirred = performance.now(); moved() }
}
const moved = () => { changed = true; until = performance.now() + MOMENT; watch() }

// Around one change of his to a form: where things stood before it, so that what anything else moved is told apart, and after.
const writes = (event: Event) => {
  const at = event.target as Element
  if (event.type === 'click' && !at.matches?.('input')) return
  form = at.closest?.('[data-quiz], [data-approve]') ?? at.closest?.('form') ?? null
  if (form) look()
}
export const wrote = () => { if (form) look(false, form); form = null; moved() }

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
  look()
}

export function guardAnswers() {
  // Before it is painted.
  const drawn = () => { const now = performance.now(); for (const b of document.querySelectorAll(ANSWERS)) if (!spots.get(named(b))?.some(s => now - s.at >= MOMENT) && seen(b)) shows(b, true) }
  new MutationObserver(() => { drawn(); moved() }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
  for (const type of ['resize', 'load']) window.addEventListener(type, moved, true)
  // On its way up: a listener before the page editor's own would let it see the browser's typing as someone else's edit.
  window.addEventListener('input', wrote)
  for (const type of ['beforeinput', 'click']) window.addEventListener(type, writes, true)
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
    if (!event.isTrusted || !b) return
    if (event.detail < 2 && settled(b, !event.detail)) return shows(b, false)
    event.preventDefault()
    event.stopImmediatePropagation()
  }, true)
  moved()
}
/** Whether a button pressed in here is still disabled by that press, until the page is drawn again. */
export function spentIn(pane: HTMLElement) {
  const pressed = new Set<Element>()
  pane.addEventListener('click', e => { const b = (e.target as Element).closest('button'); if (b) pressed.add(b) }, true)
  return { spent: () => [...pressed].some(b => b.isConnected && b.matches(':disabled, [aria-disabled=true]:not([data-settling])')), redrawn: () => pressed.clear() }
}
