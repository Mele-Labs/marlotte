import type { Session } from '../application/session'
import { move, resize, referenceName } from '../model/ship'
import { button as b, icon, escape as e } from '../design/ui'

export function board(app: Session) {
  const l = app.layout()
  return (
    '<span role="status" class="announcement"></span>' +
    b('undo', 'Undo layout') +
    l.order
      .map((id) => {
        const page = app.ship.pages.find((p) => p.id === l.materials[id])!
        const label = referenceName(page)
        return `<section data-block="${e(id)}" style="height:${l.sizes[id] ?? 160}px">
 <div class="tools">${b('move:' + id, icon('grip'), 'Move ' + label + ' with up or down arrows', 'handle')}
 ${b('ref:' + page.id, e(label) + ' · ' + e(page.revision))}
 ${b('copy:' + id, icon('plus'), 'Another view of ' + label)}
 ${b('hide:' + id, icon('close'), 'Close view of ' + label)}</div><p>${e(page.body)}</p>
 ${b('size:' + id, '', 'Resize ' + label + ' with up or down arrows', 'resize')}</section>`
      })
      .join('')
  )
}

export function bindBoard(root: HTMLElement, app: Session, draw: () => void) {
  const blocks = [...root.querySelectorAll<HTMLElement>('[data-block]')]
  for (const [index, el] of blocks.entries()) {
    const id = el.dataset.block!
    const text = el.querySelector('p')!
    const key = JSON.stringify(['view', app.state.voyage, id])
    text.scrollTop = app.state.scroll[key] ?? 0
    text.onscroll = () => {
      if (!text.isConnected || app.state.uncertain) return
      app.state.scroll[key] = text.scrollTop
      app.save()
    }
    for (const grip of el.querySelectorAll<HTMLButtonElement>('.handle,.resize')) {
      const drag = grip.classList.contains('handle')
      const layout = app.layout(),
        height = el.offsetHeight
      const sized = (value: number) =>
        resize(layout, id, Math.max(Number.parseFloat(getComputedStyle(el).minHeight) || 120, value))
      const announce = (text: string) => {
        root.querySelector('.announcement')!.textContent = text
      }
      const finish = (next: typeof layout, copy = false) => {
        if (copy && drag) {
          const serial = layout.serial + 1,
            key = 'view-' + serial
          const order = [...layout.order]
          order.splice(next.order.indexOf(id) + (next.order.indexOf(id) >= index ? 1 : 0), 0, key)
          next = {
            ...layout,
            order,
            serial,
            materials: { ...layout.materials, [key]: layout.materials[id] },
            sizes: { ...layout.sizes, [key]: height },
          }
        }
        app.arrange(next)
        draw()
        announce(
          next === layout
            ? 'Cancelled'
            : drag
              ? copy
                ? 'View copied'
                : 'Moved to position ' + (next.order.indexOf(id) + 1)
              : 'Height ' + next.sizes[id],
        )
        const handles = root.querySelectorAll<HTMLButtonElement>('.handle,.resize')
        ;[...handles].find((h) => h.dataset.do === grip.dataset.do)?.focus()
      }
      let copying = false
      let pending: typeof layout | undefined
      grip.onkeydown = (ev) => {
        if ([' ', 'Enter'].includes(ev.key)) {
          ev.preventDefault()
          if (pending) finish(pending, copying || ev.altKey)
          else {
            copying = drag && ev.altKey
            pending = layout
            el.dataset.held = 'true'
            announce('Use arrows, Enter to commit or Escape to cancel')
          }
          return
        }
        if (ev.key === 'Escape' && pending) {
          ev.preventDefault()
          finish(layout)
          return
        }
        if (!['ArrowUp', 'ArrowDown'].includes(ev.key)) return
        ev.preventDefault()
        const delta = ev.key === 'ArrowUp' ? -1 : 1
        const base = pending ?? layout
        const next = drag
          ? move(base, id, base.order.indexOf(id) + delta)
          : sized((pending && pending !== layout ? pending.sizes[id] : height) + delta * 16)
        if (!pending) {
          finish(next, ev.altKey)
          return
        }
        pending = next
        const at = next.order.indexOf(id)
        if (drag)
          blocks.forEach(
            (n, k) =>
              (n.dataset.drop = k === at && at !== index ? (at > index ? 'after' : 'before') : ''),
          )
        else el.style.height = next.sizes[id] + 'px'
        announce(drag ? 'Position ' + (at + 1) : 'Height ' + next.sizes[id])
      }
      grip.onpointerdown = (ev) => {
        if (ev.button !== 0) return
        el.dataset.held = 'true'
        const y = ev.clientY
        grip.setPointerCapture(ev.pointerId)
        let next = layout
        const rect = el.getBoundingClientRect()
        let lift: HTMLElement | undefined
        grip.onpointermove = (m) => {
          if (drag) {
            if (!lift) {
              lift = el.cloneNode(true) as HTMLElement
              lift.removeAttribute('data-block')
              lift.removeAttribute('data-held')
              lift.inert = true
              lift.className = 'lift'
              lift.style.width = rect.width + 'px'
              root.append(lift)
              lift.querySelector('p')!.scrollTop = text.scrollTop
              el.classList.add('origin')
            }
            lift.dataset.operation = m.altKey ? 'Copy' : 'Move'
            lift.style.left = rect.left + m.clientX - ev.clientX + 'px'
            lift.style.top = rect.top + m.clientY - y + 'px'
          }
          if (drag) {
            const dest = blocks.filter(
              (node) =>
                node !== el && m.clientY > node.getBoundingClientRect().top + node.offsetHeight / 2,
            ).length
            next = move(layout, id, dest)
            blocks.forEach((node, k) => {
              node.dataset.drop = k === dest && dest !== index ? (dest > index ? 'after' : 'before') : ''
            })
          } else {
            next = sized(height + m.clientY - y)
            el.style.height = next.sizes[id] + 'px'
          }
        }
        const cancel = () => finish(layout)
        grip.onpointercancel = cancel
        grip.onlostpointercapture = () => {
          if (grip.onpointermove) cancel()
        }
        grip.onkeydown = (k) => {
          if (k.key === 'Escape') cancel()
        }
        grip.onpointerup = (up) => {
          grip.onpointermove = null
          finish(next, up.altKey && !!lift)
        }
      }
    }
  }
}
