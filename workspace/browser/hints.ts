// A picture's name shows over it (data-tip) once it is pointed at for a moment or reached with the keyboard. Pressing or
// writing puts it away, so it never covers their words, until they point at another or leave this one and come back.
let on = false
export function quietHints() {
  if (on) return
  on = true
  const root = document.documentElement
  let over = '', left = '', x = 0, y = 0
  const quiet = () => { left = over; root.dataset.hints = 'off' }, back = () => { delete root.dataset.hints }
  window.addEventListener('pointermove', event => {
    // The page moving under a mouse that lies still is not pointing.
    if (event.clientX === x && event.clientY === y) return
    x = event.clientX; y = event.clientY
    over = (event.target as Element).closest?.('[data-tip]')?.getAttribute('data-tip') ?? ''
    if (over !== left) { left = ''; back() }
  }, { capture: true, passive: true })
  window.addEventListener('pointerdown', quiet, true)
  window.addEventListener('input', quiet)
  window.addEventListener('keydown', event => { if (event.key === 'Tab') back(); else if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) quiet() }, true)
}
