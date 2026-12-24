// Waiting out a press, so that nothing is drawn again under it.

let down = false, presses = 0
const waiting: (() => void)[] = []
const free = () => { down = false; for (const go of waiting.splice(0)) go() }
// The click comes after the release, so what waits goes once it has been handled, or in a moment when there is none.
const release = () => { const mine = presses; setTimeout(() => { if (mine === presses) free() }) }
const press = () => { presses++; down = true }
window.addEventListener('pointerdown', press, true)
for (const name of ['pointerup', 'pointercancel', 'contextmenu']) window.addEventListener(name, release, true)
// A release the page never heard of, such as one over a native menu.
window.addEventListener('pointermove', e => { if (down && !e.buttons) release() }, true)
window.addEventListener('keydown', e => { if (e.key === ' ' && !e.repeat && (e.target as Element).closest?.('button, summary, input:is([type=radio], [type=checkbox])')) press() }, true)
window.addEventListener('keyup', e => { if (e.key === ' ') release() }, true)
window.addEventListener('blur', free)
window.addEventListener('click', free)

/** Once nothing is held down. A press lands only if what it began on is still there at its end, so whatever draws
 * what it has just read waits here first: `await released()`, or `.finally(released)` on the read. */
export const released = (): Promise<void> | undefined => down ? new Promise(go => waiting.push(go)) : undefined

// A letter half written, such as an accent waiting for the one it goes on. Drawn again under it, a box would lose it.
let writing: Element | undefined
const after = new Map<Element, () => void>()
const go = (el: Element) => { const draw = after.get(el); after.delete(el); draw?.() }
window.addEventListener('compositionstart', e => { writing = e.target as Element }, true)
window.addEventListener('compositionend', () => {
  writing = undefined
  // Its last letter comes after this.
  setTimeout(() => { if (!writing) for (const el of [...after.keys()]) go(el) })
}, true)
// The next question on its way in. Drawn again under it, it would jump.
const sliding = (el: Element) => [...el.querySelectorAll('[data-step] [data-quiz-step]')].flatMap(x => x.getAnimations()).filter(a => a.playState === 'running')
/** In from the way it comes, once. */
export const slide = (quiz: HTMLElement, step: string) => {
  quiz.dataset.step = step
  void Promise.allSettled(quiz.getAnimations({ subtree: true }).map(a => a.finished)).then(() => { delete quiz.dataset.step })
}
/** The question on its way in here is in its place at once. */
export const arrived = (el: Element) => { for (const a of sliding(el)) a.finish() }
/** Whether nothing may be drawn again in here just now. Then `draw` goes once it may. */
export const midway = (el: Element, draw: () => void) => {
  const wrote = !!writing && el.contains(writing), on = sliding(el)
  if (!wrote && !on.length) return false
  after.set(el, draw)
  // Out of sight nothing moves, so it isn't waited for long. Nor is it drawn under a press.
  if (!wrote) void Promise.race([Promise.allSettled(on.map(a => a.finished)), new Promise(done => setTimeout(done, 400))]).then(released).then(() => { arrived(el); go(el) })
  return true
}
