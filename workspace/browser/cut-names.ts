import { railTip } from '../components/rail'

// A name the window has no room for, whole, over its own place: when it is pointed at, and when the
// keyboard reaches it. One tip for the sidebar, the lists, the cards and the tabs, and only for a name
// that is cut off. The name itself is read whole already, so the tip is for the eye.
const ROW = '[role=treeitem], [role=option], [role=menuitem], button, a, summary, li'

// What is cut off to one line, or to two.
function cut(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement) || el.isContentEditable || el.clientWidth < 2) return false
  const s = getComputedStyle(el), lines = Number(s.webkitLineClamp)
  return s.textOverflow === 'ellipsis' && s.overflowX !== 'visible' && el.scrollWidth > el.clientWidth || el.matches('[data-mission-parent]') && el.scrollWidth > el.clientWidth ||
    lines > 0 && lines < 3 && el.scrollHeight > el.clientHeight + 1
}
// The cut-off name under `at`, else the first in its row. A row inside another keeps its own.
function nameAt(at: Element | null): HTMLElement | undefined {
  const row = at?.closest(ROW)
  for (let el = at; el; el = el === row ? null : el.parentElement) if (cut(el)) return el
  return row ? Array.from(row.querySelectorAll('*')).find((el): el is HTMLElement => el.closest(ROW) === row && cut(el)) : undefined
}

const ink = (el: Element) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect() }
// What stands under the name in its own row, such as how much of a Voyage is verified.
function second(name: HTMLElement, box: DOMRect): HTMLElement | undefined {
  const row = name.closest(ROW), at = name.getBoundingClientRect()
  return row ? Array.from(row.querySelectorAll('*')).find((el): el is HTMLElement => el instanceof HTMLElement && el.closest(ROW) === row && !name.contains(el) && !el.contains(name) &&
    !el.firstElementChild && !!el.textContent!.trim() && el.checkVisibility() && ink(el).top >= at.bottom - 2 && ink(el).top < box.bottom && Math.abs(ink(el).left - at.left) < 5) : undefined
}
// The foot of the lowest line of text that `y` cuts through, between `left` and `right`.
function sliced(left: number, right: number, y: number): number {
  let foot = y
  for (let x = left + 1; x < right; x += 12) {
    const el = document.elementFromPoint(x, y)
    for (const n of el?.childNodes ?? []) if (n.nodeType === Node.TEXT_NODE && n.nodeValue!.trim()) {
      const r = document.createRange()
      r.selectNodeContents(n)
      for (const line of r.getClientRects()) if (line.top < y - 1 && line.bottom > y && line.left < right && line.right > left) foot = Math.max(foot, line.bottom)
    }
  }
  return foot
}

// Under the last line of a link, or over its first where there is no room.
function beside(tip: HTMLElement, link: HTMLElement) {
  const box = tip.getBoundingClientRect(), at = [...link.getClientRects()].at(-1)!, below = at.bottom + 4 + box.height < window.innerHeight
  tip.style.left = Math.max(4, Math.min(at.left, window.innerWidth - box.width - 4)) + 'px'
  tip.style.top = (below ? at.bottom + 4 : link.getClientRects()[0].top - box.height - 4) + 'px'
}

// A link's words are the crew's, so they prove nothing about where it goes. `placeOf` gives the real name of that place,
// from the Ship itself, and it is shown under the link in the same way.
const LINK = 'button[data-in-app]'

export function attachCutNames(root: HTMLElement, placeOf: (address: string) => string | undefined) {
  const realName = (el: HTMLElement) => el.matches(LINK) ? placeOf(el.dataset.inApp!) : undefined
  const tipped = (at: Element | null) => { const link = at?.closest<HTMLElement>(LINK); return link && realName(link) ? link : nameAt(at) }
  const tip = document.createElement('div')
  tip.dataset.nameTip = ''
  tip.setAttribute('aria-hidden', 'true')
  // Over a dialog too.
  tip.popover = 'manual'
  root.append(tip)
  let timer = 0, over: HTMLElement | undefined, keyed: HTMLElement | undefined, at = { x: -1, y: -1 }
  const showing = () => tip.matches(':popover-open')
  const hide = () => {
    clearTimeout(timer)
    timer = 0
    keyed = undefined
    if (showing()) tip.hidePopover()
  }
  const show = (name: HTMLElement) => {
    clearTimeout(timer)
    timer = 0
    if (!name.isConnected) return hide()
    const real = realName(name)
    if (real) {
      name.ariaDescription = real
      tip.removeAttribute('style')
      tip.textContent = real
      if (!showing()) tip.showPopover()
      return beside(tip, name)
    }
    // The name's own type and ink, so the whole of it lands where the cut-off part was.
    const type = getComputedStyle(name)
    tip.style.font = type.font
    tip.style.letterSpacing = type.letterSpacing
    tip.style.color = type.color
    tip.textContent = name.textContent!.trim()
    if (!showing()) tip.showPopover()
    tip.style.paddingBottom = ''
    const pad = getComputedStyle(tip), nav = name.closest('nav'), place = () => { const box = tip.getBoundingClientRect(); return railTip(name.getBoundingClientRect(), { left: 0, top: 0, width: box.width, height: box.height,
      padLeft: parseFloat(pad.paddingLeft) + parseFloat(pad.borderLeftWidth), padTop: parseFloat(pad.paddingTop) + parseFloat(pad.borderTopWidth) },
      { top: nav?.getBoundingClientRect().top ?? 0, right: window.innerWidth, bottom: window.innerHeight }) }
    const put = () => { const at = place(); tip.style.left = at.left + 'px'; tip.style.top = at.top + 'px'; return tip.getBoundingClientRect() }
    let box = put()
    // The line under it is said again, so the tip never cuts through it.
    const under = second(name, box)
    if (under) {
      const line = document.createElement('div'), look = getComputedStyle(under)
      line.style.font = look.font
      line.style.color = look.color
      line.textContent = under.textContent!.trim()
      tip.append(line)
      box = put()
    }
    // Nor through the rows below, when the name takes more than one line.
    for (let i = 0; i < 3; i++) {
      const foot = sliced(box.left, Math.min(box.right, nav?.getBoundingClientRect().right ?? box.right), box.bottom)
      if (foot <= box.bottom) break
      tip.style.paddingBottom = parseFloat(pad.paddingBottom) + foot + 2 - box.bottom + 'px'
      box = put()
    }
  }
  const reach = (el: Element | null) => {
    const name = tipped(el)
    if (!name) return hide()
    show(name)
    keyed = name
  }
  const wait = () => {
    clearTimeout(timer)
    timer = window.setTimeout(() => { over = tipped(document.elementFromPoint(at.x, at.y)); if (over) show(over); else hide() }, 250)
  }
  root.addEventListener('pointermove', ev => { at = { x: ev.clientX, y: ev.clientY } }, { passive: true })
  // Pointing waits a moment, as the Mac's own tips do. From one tip to the next it doesn't.
  root.addEventListener('pointerover', ev => {
    if (ev.pointerType === 'touch') return
    const name = tipped(ev.target as Element)
    if (name === over) return
    over = name
    at = { x: ev.clientX, y: ev.clientY }
    if (!name) return hide()
    if (showing()) return show(name)
    wait()
  })
  root.addEventListener('pointerleave', () => { over = undefined; hide() })
  root.addEventListener('focusin', ev => { if ((ev.target as Element).matches(':focus-visible:not(input, textarea, [contenteditable])')) reach(ev.target as Element) })
  root.addEventListener('focusout', hide)
  root.addEventListener('click', hide)
  // Search and the pickers keep the focus in their field while the arrows move through the names.
  root.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') return hide()
    const field = ev.target as Element
    if (!/^(Arrow(Up|Down)|Home|End)$/.test(ev.key) || !field.hasAttribute('aria-activedescendant')) { if (field.matches('input, textarea, [contenteditable]')) hide(); return }
    requestAnimationFrame(() => reach(document.getElementById(field.getAttribute('aria-activedescendant') ?? '')))
  })
  // The keyboard can bring a name into view. Its tip follows it, and a tip that was pointed at goes. One still to come
  // waits until nothing moves, and is for what is under the pointer then.
  root.addEventListener('scroll', () => { const name = keyed; if (name) show(name); else if (timer) wait(); else hide(); keyed = name }, true)
  window.addEventListener('blur', hide)
}
