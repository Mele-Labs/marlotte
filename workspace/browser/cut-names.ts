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

export function attachCutNames(root: HTMLElement) {
  const tip = document.createElement('div')
  tip.dataset.nameTip = ''
  tip.setAttribute('aria-hidden', 'true')
  // Over a dialog too.
  tip.popover = 'manual'
  root.append(tip)
  let timer = 0, over: HTMLElement | undefined, keyed: HTMLElement | undefined
  const showing = () => tip.matches(':popover-open')
  const hide = () => {
    clearTimeout(timer)
    keyed = undefined
    if (showing()) tip.hidePopover()
  }
  const show = (name: HTMLElement) => {
    clearTimeout(timer)
    if (!name.isConnected) return hide()
    // The name's own type and ink, so the whole of it lands where the cut-off part was.
    const type = getComputedStyle(name)
    tip.style.font = type.font
    tip.style.letterSpacing = type.letterSpacing
    tip.style.color = type.color
    tip.textContent = name.textContent!.trim()
    if (!showing()) tip.showPopover()
    const pad = getComputedStyle(tip), box = tip.getBoundingClientRect(), nav = name.closest('nav')
    const at = railTip(name.getBoundingClientRect(), { left: 0, top: 0, width: box.width, height: box.height,
      padLeft: parseFloat(pad.paddingLeft) + parseFloat(pad.borderLeftWidth), padTop: parseFloat(pad.paddingTop) + parseFloat(pad.borderTopWidth) },
      { top: nav?.getBoundingClientRect().top ?? 0, right: window.innerWidth, bottom: window.innerHeight })
    tip.style.left = at.left + 'px'
    tip.style.top = at.top + 'px'
  }
  const reach = (el: Element | null) => {
    const name = nameAt(el)
    if (!name) return hide()
    show(name)
    keyed = name
  }
  // Pointing waits a moment, as the Mac's own tips do. From one tip to the next it doesn't.
  root.addEventListener('pointerover', ev => {
    if (ev.pointerType === 'touch') return
    const name = nameAt(ev.target as Element)
    if (name === over) return
    over = name
    if (!name) return hide()
    if (showing()) return show(name)
    clearTimeout(timer)
    timer = window.setTimeout(() => show(name), 500)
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
  // The keyboard can bring a name into view. Its tip follows it, and a tip that was pointed at goes.
  root.addEventListener('scroll', () => { const name = keyed; if (name) show(name); else hide(); keyed = name }, true)
  window.addEventListener('blur', hide)
}
