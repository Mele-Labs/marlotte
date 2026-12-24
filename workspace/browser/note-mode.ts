import { node, type Sent } from './reports'
import { sceneAt } from './things'

// What the pointer is on: the element that is outlined, and what to call it.
export type Aim = { el: Element; name: string }
type Kept = Sent & { picture?: boolean }

// Where its outline goes. Words with no box of their own can stand in a row far wider than they are.
export function boxOf(el: Element): DOMRect {
  const all = el.getBoundingClientRect(), look = getComputedStyle(el), edge = [look.borderTopWidth, look.borderBottomWidth, look.borderLeftWidth, look.borderRightWidth]
  const inline = (e: Element) => getComputedStyle(e).display.startsWith('inline') && !e.matches('button,input,textarea,select,img')
  // A line of a Page, whatever stands before its words, up to where they end.
  const line = el.matches('[data-page-block]') && el.querySelector('[data-words]')
  if (line) {
    const words = boxOf(line)
    return new DOMRect(all.x, all.y, Math.min(all.right, words.right) - all.x, all.height)
  }
  const plain = look.backgroundImage === 'none' && /^rgba\(.*, 0\)$/.test(look.backgroundColor) && !edge.some(w => parseFloat(w))
  // A field shows no text to measure in place. One with no box, such as a Page's title, is measured by its font.
  if (plain && el instanceof HTMLTextAreaElement && el.value.trim()) {
    const pen = document.createElement('canvas').getContext('2d')!
    pen.font = look.font
    pen.letterSpacing = look.letterSpacing
    return new DOMRect(all.x, all.y, Math.min(all.width, Math.max(...el.value.split('\n').map(x => pen.measureText(x).width))), all.height)
  }
  if (!plain || !el.textContent?.trim() || ![...el.querySelectorAll('*')].every(inline)) return all
  const range = document.createRange()
  range.selectNodeContents(el)
  const words = range.getBoundingClientRect(), x = Math.max(all.x, words.x), y = Math.max(all.y, words.y)
  const right = Math.min(all.right, words.right), low = Math.min(all.bottom, words.bottom)
  return right > x && low > y ? new DOMRect(x, y, right - x, low - y) : all
}

// Point, click, type, Return. It works over anything the app shows, and nothing under it hears a press.
export function noteMode<T extends Aim>(root: HTMLElement, port: {
  aim(hit: Element): T
  picture(at: T): Promise<unknown>
  keep(at: T, words: string): Promise<Kept>
  // What he has written on this thing and not sent. Each change is kept as he makes it.
  words(at: T): string
  wrote(at: T, words: string): void
  // Words are safe. What he typed after them is returned, and the note it belongs to.
  sent(at: T, words: string, kept: Kept): { rest: string; next: T }
  id(at: T): string
  done(): void
}) {
  let stop: (() => void) | undefined

  // `only` takes one note on one thing. Otherwise he can leave several, until Escape.
  function start(only?: T, back?: HTMLElement) {
    stop?.()
    const layer = node('div', '', 'noteMode'), ring = node('div', '', 'noteRing'), tag = node('span', '', 'noteTag'), bar = node('p', '', 'noteBar'), box = node('div', '', 'noteWrite')
    const field = node('textarea'), hint = node('small', 'Return sends. Shift-Return is a new line.')
    const held = back ?? (document.activeElement instanceof HTMLElement ? document.activeElement : undefined)
    layer.popover = 'manual'
    bar.setAttribute('role', 'status')
    hint.setAttribute('role', 'status')
    field.rows = 1
    field.maxLength = 8000
    field.placeholder = 'Write a note'
    box.setAttribute('role', 'dialog')
    box.append(field, hint)
    box.hidden = true
    bar.hidden = !!only
    bar.textContent = 'Click anything to leave a note. Esc when you’re done.'
    layer.append(ring, tag, box, bar)
    let at: T | undefined, writing = false, done = false, saving = false, over = false

    // An open dialog makes all else unreachable, so this goes inside it.
    const attach = () => {
      const top = [...document.querySelectorAll<HTMLElement>('dialog:modal')].at(-1) ?? root
      if (layer.parentElement === top) return
      const focus = writing && !box.hidden
      top.append(layer)
      layer.showPopover()
      if (focus) field.focus({ preventScroll: true })
    }
    function draw() {
      if (over) return
      const r = at?.el.isConnected ? boxOf(at.el) : undefined
      ring.hidden = !r
      tag.hidden = !r || writing
      if (!r || !at) return
      // Kept inside the window, so a whole screen shows its outline too.
      const x = Math.max(2, r.left - 3), y = Math.max(2, r.top - 3), right = Math.min(innerWidth - 2, r.right + 3), low = Math.min(innerHeight - 2, r.bottom + 3)
      Object.assign(ring.style, { left: x + 'px', top: y + 'px', width: right - x + 'px', height: low - y + 'px' })
      if (tag.textContent !== at.name) tag.textContent = at.name
      tag.style.left = Math.max(2, Math.min(x, innerWidth - tag.offsetWidth - 4)) + 'px'
      tag.style.top = (y > tag.offsetHeight + 4 ? y - tag.offsetHeight - 3 : y + 4) + 'px'
      if (box.hidden) return
      const { offsetWidth: w, offsetHeight: h } = box
      box.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px'
      box.style.top = Math.max(8, low + h + 14 <= innerHeight ? low + 6 : y - h - 6 >= 8 ? y - h - 6 : innerHeight - h - 60) + 'px'
    }
    const point = (x: number, y: number) => {
      const hit = document.elementsFromPoint(x, y).find(e => !layer.contains(e) && !e.closest('[data-note-marks]') && root.contains(e)) ?? root
      at = port.aim(sceneAt(hit, x, y))
      draw()
    }
    async function write() {
      if (!at || writing) return
      writing = true
      const mine = at
      // He can type before the box is up, and it goes in the box.
      field.value = port.words(mine)
      field.dataset.noteWords = port.id(mine)
      bar.hidden = true
      draw()
      // The picture has the outline and none of this. It never holds the words up for long.
      const painted = new Promise<void>(go => requestAnimationFrame(() => requestAnimationFrame(() => go())))
      const pause = (ms: number) => new Promise<void>(go => setTimeout(go, ms))
      await Promise.race([painted, pause(80)])
      await Promise.race([port.picture(mine).catch(() => {}), pause(600)])
      if (over || at !== mine) return
      box.hidden = false
      box.setAttribute('aria-label', 'Note on ' + mine.name)
      field.setAttribute('aria-label', 'Note on ' + mine.name)
      hint.textContent = 'Return sends. Shift-Return is a new line.'
      delete hint.dataset.failed
      draw()
      field.focus({ preventScroll: true })
      if (done) { done = false; void save() }
    }
    async function save(then?: () => void) {
      if (!at || saving) return
      const words = field.value
      if (!words.trim()) { again(); return then?.() }
      saving = true
      const kept = await port.keep(at, words).catch((): Kept => ({ state: 'failed' }))
      saving = false
      const safe = kept.state === 'saved' || kept.state === 'waiting'
      const { rest, next } = safe ? port.sent(at, words, kept) : { rest: '', next: at }
      if (over) return
      if (!safe) {
        hint.textContent = kept.state === 'refused' ? 'The Engine wouldn’t take this note. Your words are still here.' : 'Not saved. Your words are still here. Press Return to try again.'
        hint.dataset.failed = ''
        draw()
        return
      }
      field.value = rest
      const how = kept.state === 'saved' ? `Note ${kept.number} saved${kept.before || kept.picture ? '' : ' without a picture'}.` : kept.state === 'waiting' && kept.page ? 'Note kept. It goes once this Page is saved.' : 'Marlotte can’t reach the Engine. Your note is kept, and goes when it’s back.'
      if (rest && !then) {
        at = next
        field.dataset.noteWords = port.id(at)
        delete hint.dataset.failed
        hint.textContent = kept.before ? how + ' You changed the words after that. Return sends these as a new note.' : how + ' These words came after it. Return sends them.'
        return draw()
      }
      again(kept.state === 'waiting' ? how : '')
      bar.textContent = how + ' Click the next thing, or press Esc.'
      then?.()
    }
    const again = (late = '') => {
      // One note alone has no bar to say it wasn't sent, so it says so and then goes.
      if (only) { if (late) { box.hidden = ring.hidden = true; bar.hidden = false; bar.textContent = late; at = undefined; setTimeout(() => { if (!over) stop?.() }, 4000); return } return stop?.() }
      writing = false
      box.hidden = true
      bar.hidden = false
      at = undefined
      draw()
    }

    const typing = (e: Event) => box.contains(e.target as Node)
    const swallow = (e: Event) => { if (typing(e)) return false; e.preventDefault(); e.stopImmediatePropagation(); return true }
    const off = new AbortController(), on = { capture: true, signal: off.signal }
    for (const name of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick', 'auxclick', 'contextmenu', 'dragstart']) window.addEventListener(name, swallow, on)
    // Presses in the box go no further than the box: a menu under it would take them for a press outside.
    for (const name of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'keydown']) box.addEventListener(name, e => e.stopPropagation())
    window.addEventListener('click', e => {
      if (!swallow(e)) return
      const next = () => { if (!over && !only) { point(e.clientX, e.clientY); void write() } }
      if (!writing) return next()
      // A press elsewhere keeps what he wrote and goes on to that thing.
      if (!box.hidden) void save(next)
    }, on)
    window.addEventListener('pointermove', e => { attach(); if (!writing && !only) point(e.clientX, e.clientY) }, on)
    window.addEventListener('focusin', e => { if (!writing && !only && e.target instanceof Element && !layer.contains(e.target)) { at = port.aim(e.target); draw() } }, on)
    window.addEventListener('keydown', e => {
      if (e.isComposing) return
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return stop?.() }
      if (e.key === 'Enter' && !e.shiftKey && !e.repeat && (writing ? typing(e) : at)) { e.preventDefault(); e.stopImmediatePropagation(); return void (writing ? save() : write()) }
      if (typing(e) || (e.key === 'Tab' && !writing)) return
      // What he types before the box is up goes in it.
      if (writing && box.hidden && !done && !e.metaKey && !e.ctrlKey) {
        if (e.key === 'Enter') { if (e.shiftKey) field.value += '\n'; else done = !!field.value.trim() }
        else if (e.key === 'Backspace') field.value = field.value.slice(0, -1)
        else if (e.key.length === 1) field.value += e.key
        port.wrote(at!, field.value)
      }
      swallow(e)
    }, on)
    window.addEventListener('scroll', draw, on)
    window.addEventListener('resize', draw, on)
    field.addEventListener('input', () => { if (at) port.wrote(at, field.value); draw() })
    const watch = new MutationObserver(all => { if (!layer.isConnected) attach(); else if (all.some(c => !layer.contains(c.target))) draw() })
    watch.observe(root, { subtree: true, childList: true })
    stop = () => {
      over = true
      off.abort()
      watch.disconnect()
      const mine = layer.contains(document.activeElement) || document.activeElement === document.body
      layer.remove()
      document.documentElement.removeAttribute('data-noting')
      stop = undefined
      port.done()
      if (mine && held?.isConnected) held.focus({ preventScroll: true })
    }
    document.documentElement.setAttribute('data-noting', '')
    attach()
    if (only) { at = only; draw(); void write() }
  }
  return { start, toggle: () => stop ? stop() : start() }
}
