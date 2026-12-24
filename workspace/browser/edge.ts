// The line at the side of something in the window, which sizes it: dragged, stepped by a key, or put back.
// The sidebar has one, and the conversation beside the work (beside.ts).
import { railKey, railWidth, type RailBounds } from '../components/rail'

export type Edge = {
  // It names the parts: `--desk-<id>` is the width, `data-<id>-edge` the line, `data-<id>-resizing` a drag on the root.
  id: string; label: string; of: HTMLElement
  // The way the line is dragged to make it wider: 1 when it is on the right of what it sizes, -1 on the left.
  grows: 1 | -1
  // Read each time, because the room there is can change.
  bounds(): RailBounds
  // The saved width, and saving one. `save` says whether it was.
  kept(): number | undefined
  save(width: number): Promise<boolean>
  // A failed save, once the saved width is back.
  failed?(): void
}
// Returns how to paint it: the saved width for this Mac, else the fluid default.
export function attachEdge(root: HTMLElement, { id, label, of: panel, grows, bounds, kept, save: keep, failed }: Edge) {
  const edge = document.createElement('div')
  edge.tabIndex = 0
  edge.setAttribute(`data-${id}-edge`, '')
  for (const [k, v] of Object.entries({ role: 'separator', 'aria-orientation': 'vertical', 'aria-controls': panel.id, 'aria-label': label })) edge.setAttribute(k, v)
  grows > 0 ? panel.after(edge) : panel.before(edge)
  const current = () => Math.round(panel.getBoundingClientRect().width)
  function paint(width = kept()) {
    const { min, max } = bounds()
    // A width saved in a larger window is kept as it is, and shown as wide as there is room for.
    if (typeof width === 'number') root.style.setProperty('--desk-' + id, Math.min(max, Math.max(min, width)) + 'px')
    else root.style.removeProperty('--desk-' + id)
    const now = current() || width || min
    edge.setAttribute('aria-valuemin', String(min))
    edge.setAttribute('aria-valuemax', String(max))
    edge.setAttribute('aria-valuenow', String(now))
    edge.setAttribute('aria-valuetext', `${now} points`)
  }
  // One write at a time, the latest width last. A failed write puts the saved width back,
  // so a width that wasn't saved never looks saved.
  let saving = false, next: number | undefined
  const save = async (width: number) => {
    next = width
    if (saving) return
    saving = true
    while (next !== undefined) {
      const value = next
      next = undefined
      if (value === kept()) continue
      if (!await keep(value)) {
        next = undefined
        paint()
        failed?.()
      }
    }
    saving = false
  }
  let drag: { x: number; from: number; width: number } | undefined
  edge.addEventListener('pointerdown', ev => {
    if (ev.button !== 0) return
    ev.preventDefault()
    edge.setPointerCapture(ev.pointerId)
    drag = { x: ev.clientX, from: current(), width: current() }
    root.toggleAttribute(`data-${id}-resizing`, true)
    // A drag doesn't focus the edge, so Escape is heard on the window while the drag lasts.
    window.addEventListener('keydown', cancel, true)
  })
  const cancel = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape' || !drag) return
    ev.preventDefault()
    ev.stopPropagation()
    end(false)
  }
  edge.addEventListener('pointermove', ev => {
    if (!drag) return
    drag.width = railWidth(drag.from, (ev.clientX - drag.x) * grows, bounds())
    paint(drag.width)
  })
  const end = (keep: boolean) => {
    if (!drag) return
    const { width } = drag
    drag = undefined
    window.removeEventListener('keydown', cancel, true)
    root.removeAttribute(`data-${id}-resizing`)
    if (keep) void save(width)
    else paint()
  }
  edge.addEventListener('pointerup', () => end(true))
  // A double press, or Return, puts it back to the width it has until someone sizes it.
  const reset = () => { root.style.removeProperty('--desk-' + id); const width = railWidth(current(), 0, bounds()); paint(width); void save(width) }
  edge.addEventListener('dblclick', reset)
  edge.addEventListener('pointercancel', () => end(false))
  // A held key steps the width as it repeats; it is saved once, when the key comes up.
  let stepped: number | undefined
  edge.addEventListener('keydown', ev => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return
    if (ev.key === 'Enter') { ev.preventDefault(); if (!ev.repeat) reset(); return }
    const width = railKey(current(), grows > 0 ? ev.key : { ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft' }[ev.key] ?? ev.key, bounds())
    if (width === null) return
    ev.preventDefault()
    paint(width)
    stepped = width
  })
  const settle = () => {
    if (stepped !== undefined) void save(stepped)
    stepped = undefined
  }
  edge.addEventListener('keyup', settle)
  edge.addEventListener('blur', settle)
  window.addEventListener('resize', () => paint())
  // Shown again, or given another room, the line says the width it has now.
  new ResizeObserver(() => { if (!drag && stepped === undefined) paint() }).observe(panel)
  paint()
  return paint
}
