// A card (components/card.ts) over the page: beside the row it is about on the Mac, from the bottom on a phone. What is
// behind it is out of reach until it closes, by Escape, a press outside, its Close, or on a phone a drag down. It is as tall as what
// is in it. When that is more than the window, all of it scrolls together, so no choice is hidden inside the card.
const EDGE = 12, FAR = 90, narrow = () => innerWidth < 768

export type Sheet = {
  box: HTMLElement
  // Draws it again, keeping the caret, or closes it once there is nothing to draw.
  draw(): void
  close(): void
}

/** Opens one. `draw` gives the card, or nothing once what it is about is gone. `from` finds the row or button it is about each time,
 * as that may have been drawn again, and gets the focus back. `press` has every press on a button in it. `drawn` runs after each
 * time it was drawn, `before` just before, for words being written, and `done` once it is closed, whatever closed it. */
export function openSheet(root: HTMLElement, { draw, from, press, before, drawn, done }: {
  draw(): string | undefined; from(): HTMLElement | null; press(b: HTMLButtonElement): void
  before?(box: HTMLElement): void; drawn?(box: HTMLElement): void; done?(): void
}): Sheet {
  const over = document.createElement('dialog'), box = document.createElement('div'), quit = new AbortController(), on = { signal: quit.signal }
  over.dataset.sheet = ''
  over.append(box)
  box.dataset.sheetBox = ''
  box.tabIndex = -1
  let html: string | undefined, row: HTMLElement | null = null
  const close = () => {
    if (quit.signal.aborted) return
    quit.abort()
    row?.removeAttribute('data-sheet-from')
    over.close()
    over.remove()
    done?.()
    from()?.focus({ preventScroll: true })
  }
  // Beside its row, as far right as that goes, and wholly on screen where it fits.
  const place = () => {
    const at = from()
    if (at !== row) row?.removeAttribute('data-sheet-from')
    row = at
    row?.setAttribute('data-sheet-from', '')
    if (narrow()) return void box.removeAttribute('style')
    const r = row?.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight
    box.style.left = Math.max(EDGE, Math.min((r?.right ?? (innerWidth + w) / 2) - w, innerWidth - w - EDGE)) + 'px'
    box.style.top = Math.max(EDGE, Math.min((r?.top ?? (innerHeight - h) / 2) - 40, innerHeight - h - EDGE)) + 'px'
  }
  const paint = () => {
    const next = draw()
    if (next === undefined) return close()
    if (next === html) return place()
    before?.(box)
    const held = box.contains(document.activeElement) ? document.activeElement as HTMLElement : null, field = held instanceof HTMLTextAreaElement ? held : null
    const caret = field && [field.selectionStart, field.selectionEnd] as const
    html = next
    box.innerHTML = '<i data-sheet-grab aria-hidden="true"></i><button type="button" data-sheet-close>Close</button>' + html
    over.setAttribute('aria-labelledby', box.querySelector('[data-card-title]')?.id ?? '')
    drawn?.(box)
    place()
    const again = held && (held.id ? document.getElementById(held.id) : null)
    ;(again ?? box).focus({ preventScroll: true })
    if (caret && again instanceof HTMLTextAreaElement) again.setSelectionRange(...caret)
  }

  over.onclick = event => {
    event.stopPropagation()
    const b = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button:enabled') : null
    if (b?.dataset.sheetClose !== undefined) close()
    else if (b) press(b)
  }
  // A press outside only closes it, once it is let go, so it can't fall through to what is behind.
  let outside = false
  over.addEventListener('pointerdown', event => { outside = event.target === over && !event.button && event.offsetX < over.clientWidth })
  over.addEventListener('click', event => { if (outside && event.target === over) close() })
  over.oncancel = event => { event.preventDefault(); close() }
  // The window's own keys stay out of it.
  over.onkeydown = event => event.stopPropagation()

  // Pulled down by its top, a sheet goes with the finger, and closes when it went far enough.
  let grip: { id: number; y: number } | undefined
  const pull = (event: PointerEvent) => Math.max(0, event.clientY - grip!.y)
  box.addEventListener('pointerdown', event => {
    if (!narrow() || event.button || !(event.target as Element).closest('[data-sheet-grab], [data-card-who]') || (event.target as Element).closest('button')) return
    grip = { id: event.pointerId, y: event.clientY }
    box.setPointerCapture(event.pointerId)
  })
  box.addEventListener('pointermove', event => { if (grip?.id === event.pointerId) box.style.translate = `0 ${pull(event)}px` })
  for (const end of ['pointerup', 'pointercancel'] as const) box.addEventListener(end, event => {
    if (grip?.id !== event.pointerId) return
    const far = end === 'pointerup' && pull(event) > FAR
    grip = undefined
    box.style.translate = ''
    if (far) close()
  })
  addEventListener('resize', place, on)

  root.append(over)
  over.showModal()
  paint()
  return { box, draw: paint, close }
}
