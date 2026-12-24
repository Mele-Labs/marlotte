// One small panel under what opened it: the app's own menu, with room for more than names. From the
// databases prototype (design/databases), without its table parts.
import { e, icon } from '../components/role-model'

const root = () => document.querySelector<HTMLElement>('main-host')!
export type Panel = { box: HTMLDialogElement; close(back?: boolean): void; place(): void }
export function panel(at: Element, label: string, html: string, closed?: () => void): Panel {
  const from = document.activeElement as HTMLElement | null, box = document.createElement('dialog'), r = at.getBoundingClientRect()
  box.dataset.moduleMenu = box.dataset.rolePanel = ''
  box.setAttribute('aria-label', label)
  box.innerHTML = html
  let done = false
  const close = (back = true) => {
    if (done) return
    done = true
    box.remove()
    if (back && from?.isConnected) from.focus({ preventScroll: true })
    closed?.()
  }
  box.oncancel = ev => { ev.preventDefault(); close() }
  box.onclick = ev => { ev.stopPropagation(); if (ev.target === box) close() }
  root().append(box)
  box.showModal()
  // Where there is more room, and again once it is filled.
  const place = () => {
    box.style.maxHeight = ''
    const { width, height } = box.getBoundingClientRect(), below = innerHeight - r.bottom - 12
    const down = height <= below || below > r.top
    box.style.maxHeight = (down ? below : r.top - 12) + 'px'
    box.style.left = Math.max(8, Math.min(r.left, innerWidth - width - 8)) + 'px'
    box.style.top = (down ? r.bottom + 4 : Math.max(8, r.top - Math.min(height, r.top - 12) - 4)) + 'px'
  }
  place()
  return { box, close, place }
}
export type Item = { name: string; what?: string; on?: boolean; hint?: string; mark?: string; run(): void }
export function choose(at: Element, label: string, items: Item[], closed?: () => void) {
  const p = panel(at, label, `<div role="menu" aria-label="${e(label)}">` + items.map((x, i) => `<button type="button" role="menuitemradio" data-n="${i}" aria-checked="${!!x.on}">${x.mark ?? ''}<span>${e(x.name)}${x.what ? `<small>${e(x.what)}</small>` : ''}</span>${x.hint ? `<i>${e(x.hint)}</i>` : ''}${x.on ? icon('check') : ''}</button>`).join('') + '</div>', closed)
  const all = [...p.box.querySelectorAll('button')]
  all[Math.max(0, items.findIndex(x => x.on))]?.focus()
  p.box.addEventListener('click', ev => { const b = (ev.target as Element).closest('button'); if (b) { p.close(); items[Number(b.dataset.n)].run() } })
  p.box.onkeydown = ev => {
    const i = all.indexOf(document.activeElement as HTMLButtonElement), to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[ev.key]
    if (to === undefined) return
    ev.preventDefault()
    all[(to + all.length) % all.length].focus()
  }
  return p
}
