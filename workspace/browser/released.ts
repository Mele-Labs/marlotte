// Waiting out a press, so that nothing is drawn again under it.

// `down` until what a press did has been done, and `pressing` only until its click.
let down = false, pressing = false, presses = 0, long: ReturnType<typeof setTimeout> | undefined
// Nobody holds a button this long to press it. From then on, what waits is drawn as if nothing were held.
const LONG = 10_000
const waiting: (() => void)[] = []
const free = () => { down = pressing = false; clearTimeout(long); for (const go of waiting.splice(0)) go() }
// The click comes after the release, and what it does comes after everything that hears it: a choice under its label, a
// section that opens. Both are over before a timer fires, so what waits goes then.
const release = () => { const mine = presses; setTimeout(() => { if (mine === presses) free() }) }
const press = () => { presses++; down = pressing = true; clearTimeout(long); long = setTimeout(free, LONG) }
window.addEventListener('pointerdown', press, true)
for (const name of ['pointerup', 'pointercancel', 'contextmenu']) window.addEventListener(name, release, true)
// A release the page never heard of, such as one over a native menu.
window.addEventListener('pointermove', e => { if (down && !e.buttons) release() }, true)
window.addEventListener('keydown', e => { if (e.key === ' ' && !e.repeat && (e.target as Element).closest?.('button, summary, input:is([type=radio], [type=checkbox])')) press() }, true)
window.addEventListener('keyup', e => { if (e.key === ' ') release() }, true)
// One with Return, while the mouse is still held on something else, is what they want now. It isn't kept waiting for that.
window.addEventListener('click', () => { pressing = false; if (down) release() }, true)
window.addEventListener('blur', free)

/** Once nothing is held down. A press lands only if what it began on is still there at its end, so whatever draws
 * what it has just read waits here first: `await released()`, or `.finally(released)` on the read. */
export const released = (): Promise<void> | undefined => down ? new Promise(go => waiting.push(go)) : undefined
/** A port whose answers and news come once nothing is held down, for whatever draws them as they come. */
export const afterPress = <T extends object>(port: T): T => new Proxy({ ...port }, { get(of, name) {
  const run = Reflect.get(of, name)
  if (typeof run !== 'function') return run
  if (name === 'changed') return (hear: (news: unknown) => void) => run.call(port, async (news: unknown) => { await released(); hear(news) })
  return (...given: unknown[]) => { const said = run.apply(port, given); return said instanceof Promise ? said.finally(released) : said }
} })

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
/** Whether nothing may be drawn again in here just now: a button is held, a letter is half written or the next question is
 * coming in. Then `draw` goes once it may. What a press does itself is drawn at once. */
export const midway = (el: Element, draw: () => void) => {
  const wrote = !!writing && el.contains(writing), on = sliding(el)
  if (!wrote && !on.length && !pressing) return false
  after.set(el, draw)
  // Out of sight nothing moves, so it isn't waited for long. Nor is it drawn under a press.
  if (!wrote) void Promise.race([Promise.allSettled(on.map(a => a.finished)), new Promise(done => setTimeout(done, 400))]).then(released).then(() => { arrived(el); go(el) })
  return true
}
