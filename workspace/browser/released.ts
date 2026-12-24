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
window.addEventListener('keydown', e => { if (e.key === ' ' && !e.repeat && (e.target as Element).closest?.('button, summary')) press() }, true)
window.addEventListener('keyup', e => { if (e.key === ' ') release() }, true)
window.addEventListener('blur', free)
window.addEventListener('click', free)

/** Once nothing is held down. A press lands only if what it began on is still there at its end, so whatever draws
 * what it has just read waits here first: `await released()`, or `.finally(released)` on the read. */
export const released = (): Promise<void> | undefined => down ? new Promise(go => waiting.push(go)) : undefined
