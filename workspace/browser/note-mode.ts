import { going, node, type Sent } from './reports'
import { areaNow, linesOf, sceneAt, type Area } from './things'

// What a note is on: the element that is outlined, what to call it, and the area he dragged across, if he did.
// `comment` is one on the words of a Page.
export type Aim = { el: Element; name: string; place: { area?: Area; blocks?: string[] }; comment?: boolean }
export function outline(at: Aim, root: HTMLElement) {
  if (at.place.area) return areaNow(at.el, at.place.area, root)
  const all = (at.place.blocks?.length ?? 0) > 1 ? linesOf(at.place.blocks, root).map(boxOf) : []
  if (!all.length) return boxOf(at.el)
  const x = Math.min(...all.map(r => r.left)), y = Math.min(...all.map(r => r.top))
  return new DOMRect(x, y, Math.max(...all.map(r => r.right)) - x, Math.max(...all.map(r => r.bottom)) - y)
}
function called(box: HTMLElement, field: HTMLTextAreaElement, { name, comment }: Aim) {
  for (const el of [box, field]) el.setAttribute('aria-label', (comment ? 'Comment on ' : 'Note on ') + name)
  field.placeholder = comment ? 'Write a comment' : 'Write a note'
}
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

// Whether its name can be read on it already.
function says(el: Element, name: string): boolean {
  let all = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : ''
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) if (walk.currentNode.parentElement!.checkVisibility({ visibilityProperty: true }) && !walk.currentNode.parentElement!.closest('.visually-hidden')) all += ' ' + walk.currentNode.textContent
  const plain = (text: string) => text.replace(/\s+/g, '')
  return plain(all).includes(plain(name.replace(/…$/, '')))
}

// A press whose mode ended while it was down is over once it is let go and its click has passed.
function letGo() {
  const off = new AbortController(), on = { capture: true, signal: off.signal }, end = () => setTimeout(() => off.abort())
  // Before the ones that stop it, or it never hears that the button is up.
  for (const name of ['pointerup', 'pointercancel']) window.addEventListener(name, end, on)
  for (const name of ['pointerup', 'mousedown', 'mouseup', 'click', 'auxclick', 'contextmenu', 'dragstart']) window.addEventListener(name, e => { e.preventDefault(); e.stopImmediatePropagation() }, on)
  // Let go outside the window, with nothing to say so.
  window.addEventListener('pointermove', e => { if (!e.buttons) off.abort() }, on)
  window.addEventListener('pointerdown', () => off.abort(), on)
}

// A press that moves less than this is a click.
const DRAG = 12
// Point and click, or drag across an area, then type and press Return. It works over anything the app shows, and nothing under it hears a press.
export function noteMode<T extends Aim>(root: HTMLElement, port: {
  aim(hit: Element): T
  across(area: DOMRect): T
  // What a press does on a note he left, or on the button he came by. It ends this.
  mark(hit: Element): (() => void) | undefined
  // Whether he has left a note before, and knows how.
  knows(): boolean
  // He is choosing, or writing, or done.
  turn(): void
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
    bar.textContent = port.knows() ? 'Esc when you’re done.' : 'Drag across an area, or click anything. Esc when you’re done.'
    layer.append(ring, tag, box, bar)
    let at: T | undefined, writing = false, done = false, saving = false, over = false
    // The press that may become a drag, the area it has drawn, and a click that only ends one.
    let from: { x: number; y: number } | undefined, area: DOMRect | undefined, spent = false
    // A button is down, what a right click does once it is up, and the thing the tag was last asked about.
    let down = false, rest = 0, later: (() => void) | undefined, asked: T | undefined, told = false
    const turn = () => { document.documentElement.dataset.noting = writing || only ? 'write' : 'choose'; port.turn() }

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
      const r = area ?? (at?.el.isConnected ? outline(at, root) : undefined), drawn = !!area || !!at?.place.area, out = drawn ? 0 : 3
      ring.hidden = !r
      ring.toggleAttribute('data-area', drawn)
      if (at && (at.el !== asked?.el || at.name !== asked.name)) told = says(at.el, at.name)
      asked = at
      tag.hidden = !r || writing || drawn || told
      if (!r) return
      // Kept inside the window, so a whole screen shows its outline too.
      const x = Math.max(2, r.left - out), y = Math.max(2, r.top - out), right = Math.min(innerWidth - 2, r.right + out), low = Math.min(innerHeight - 2, r.bottom + out)
      Object.assign(ring.style, { left: x + 'px', top: y + 'px', width: right - x + 'px', height: low - y + 'px' })
      if (area || !at) return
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
      turn()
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
      called(box, field, mine)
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
      const left = going(field, words, rest)
      const how = kept.state === 'saved' ? `Note ${kept.number} saved${kept.before || kept.picture ? '' : ' without a picture'}.` : kept.state === 'waiting' && kept.page ? 'Note kept. It goes once this Page is saved.' : 'Marlotte can’t reach the Engine. Your note is kept, and goes when it’s back.'
      if (left && !then) {
        at = next
        field.dataset.noteWords = port.id(at)
        delete hint.dataset.failed
        hint.textContent = kept.before ? how + ' You changed the words after that. Return sends these as a new note.' : how + ' These words came after it. Return sends them.'
        return draw()
      }
      again(kept.state === 'waiting' ? how : '')
      bar.textContent = how + ' Esc when you’re done.'
      then?.()
    }
    const again = (late = '') => {
      // One note alone has no bar to say it wasn't sent, so it says so and then goes.
      if (only) { if (late) { box.hidden = ring.hidden = true; bar.hidden = false; bar.textContent = late; at = undefined; setTimeout(() => { if (!over) stop?.() }, 4000); return } return stop?.() }
      writing = false
      box.hidden = true
      bar.hidden = false
      at = undefined
      turn()
      draw()
    }
    // From one corner to the other, inside the window. Nothing while it is as small as a click.
    function between(a: { x: number; y: number }, e: PointerEvent) {
      const x = Math.max(0, Math.min(a.x, e.clientX)), y = Math.max(0, Math.min(a.y, e.clientY)), right = Math.min(innerWidth, Math.max(a.x, e.clientX)), low = Math.min(innerHeight, Math.max(a.y, e.clientY))
      return Math.max(right - x, low - y) < DRAG ? undefined : new DOMRect(x, y, right - x, low - y)
    }
    function take(drawn: DOMRect) {
      // A line drawn along some words has room for them.
      const wide = Math.max(DRAG, drawn.width), tall = Math.max(DRAG, drawn.height)
      at = port.across(new DOMRect(drawn.x - (wide - drawn.width) / 2, drawn.y - (tall - drawn.height) / 2, wide, tall))
      void write()
    }

    const typing = (e: Event) => box.contains(e.target as Node)
    const swallow = (e: Event) => { if (typing(e)) return false; e.preventDefault(); e.stopImmediatePropagation(); return true }
    const off = new AbortController(), on = { capture: true, signal: off.signal }
    for (const name of ['mousedown', 'mouseup', 'dblclick', 'auxclick', 'dragstart']) window.addEventListener(name, swallow, on)
    // Presses in the box go no further than the box: a menu under it would take them for a press outside.
    for (const name of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'keydown']) box.addEventListener(name, e => e.stopPropagation())
    // What a click does, and a right click, on `hit`. A press on a marker or on the button ends this, and keeps his words unsent.
    function press(hit: EventTarget | null, x: number, y: number, drawn?: DOMRect) {
      const shows = !drawn && hit instanceof Element && port.mark(hit)
      if (shows) { stop?.(); return shows() }
      const next = () => { if (over || only) return; if (drawn) return take(drawn); point(x, y); void write() }
      if (!writing) return next()
      // A press elsewhere keeps what he wrote and goes on to that thing.
      if (!box.hidden) void save(next)
    }
    window.addEventListener('pointerdown', e => {
      clearTimeout(rest)
      down = true
      later = undefined
      // Words he selects in the box can end outside it. That is no press elsewhere.
      spent = typing(e)
      area = undefined
      from = swallow(e) && e.button === 0 && !only && (!writing || !box.hidden) ? { x: e.clientX, y: e.clientY } : undefined
    }, on)
    window.addEventListener('pointerup', e => {
      swallow(e)
      const drawn = from && area, run = later
      from = later = undefined
      // Not before its click has passed.
      rest = window.setTimeout(() => { down = false; if (!over) run?.() })
      // While he writes, the click that follows keeps his words first.
      if (drawn && !writing) { area = undefined; spent = true; take(drawn) }
    }, on)
    const cancel = () => { spent = !!from; from = area = undefined; draw() }
    window.addEventListener('pointercancel', () => { down = false; later = undefined; cancel() }, on)
    window.addEventListener('contextmenu', e => {
      if (!swallow(e) || e.button !== 2 && !e.ctrlKey) return
      const run = () => press(e.target, e.clientX, e.clientY)
      from = area = undefined
      // The Mac asks for the menu as the button goes down. A note that opened then would close as it comes up.
      if (down) { spent = true; later = run } else run()
    }, on)
    window.addEventListener('click', e => {
      if (!swallow(e)) return
      down = false
      const drawn = area
      area = undefined
      if (spent) { spent = false; return draw() }
      press(e.target, e.clientX, e.clientY, drawn)
    }, on)
    window.addEventListener('pointermove', e => {
      attach()
      // Let go outside the window, with nothing to say so.
      if (from && !(e.buttons & 1)) cancel()
      if (!e.buttons) { down = false; later = undefined }
      if (from) { area = between(from, e); if (area || writing) return draw() }
      if (writing || only) return
      if (e.target instanceof Element && port.mark(e.target)) { at = undefined; return draw() }
      point(e.clientX, e.clientY)
    }, on)
    window.addEventListener('focusin', e => { if (!writing && !only && e.target instanceof Element && !layer.contains(e.target)) { at = port.mark(e.target) ? undefined : port.aim(e.target); draw() } }, on)
    window.addEventListener('keydown', e => {
      if (e.isComposing) return
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return area ? cancel() : stop?.() }
      if ((e.key === 'Enter' || e.key === ' ') && (!writing || !box.hidden) && e.target instanceof Element && port.mark(e.target)) return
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
      if (down) letGo()
      watch.disconnect()
      const mine = layer.contains(document.activeElement) || document.activeElement === document.body
      layer.remove()
      document.documentElement.removeAttribute('data-noting')
      stop = undefined
      port.done()
      if (mine && held?.isConnected) held.focus({ preventScroll: true })
    }
    turn()
    attach()
    if (only) { at = only; draw(); void write() }
  }
  return { start, toggle: () => stop ? stop() : start() }
}
