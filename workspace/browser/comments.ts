import { icon } from '../components/module-menu'
import { comments, node, press, type ReportsPort } from './reports'
import { boxOf } from './note-mode'
import type { Passage } from './passage'
import { released } from './released'
import { tight } from './stands'
import { talkBox } from './comment-box'
import { threads as talking, whole, type At, type Mate, type Note, type Save, type Talk, type Threads } from './comment-threads'
export type { Mate } from './comment-threads'
import { linesOf, stoodOn, wordsIn } from './things'
import type { Unfinished } from './unfinished'

// The letters `from` to `to` of these lines, spaces left out.
function rangeOf(lines: HTMLElement[], from: number, to: number) {
  const range = document.createRange()
  let past = 0, begun = false
  for (const line of lines) {
    const words = line.querySelector('[data-words]')
    if (!words) continue
    const walk = document.createTreeWalker(words, NodeFilter.SHOW_TEXT)
    for (let at = walk.nextNode() as Text | null; at; at = walk.nextNode() as Text | null) for (let i = 0; i < at.data.length; i++) {
      if (/\s/.test(at.data[i])) continue
      if (past === from) { range.setStart(at, i); begun = true }
      if (++past === to && begun) { range.setEnd(at, i + 1); return range }
    }
  }
}

// Under its words or over them, at the side its mark is on. It keeps to its place as it grows. In a narrow window it is at the
// foot, and its words are brought into sight above it.
function seat(lines: HTMLElement[], box: HTMLElement) {
  if (!lines.length) return
  const main = lines[0].closest('main')!, low = box.getBoundingClientRect(), all = lines.map(boxOf)
  const y = Math.min(...all.map(r => r.top)), by = new DOMRect(0, y, 0, Math.max(...all.map(r => r.bottom)) - y)
  if (matchMedia('(max-width: 47.99em)').matches) {
    const top = main.getBoundingClientRect().top + 8, floor = innerHeight / 2 - 12
    main.scrollTop += y < top || by.height > floor - top ? y - top : Math.max(0, by.bottom - floor)
    return
  }
  const under = innerHeight - by.bottom - 14, over = by.top - 14
  box.style.left = Math.max(8, Math.min(lines[0].getBoundingClientRect().right, innerWidth - low.width - 8)) + 'px'
  if (under >= Math.min(320, innerHeight / 2) || under >= over) { box.style.top = Math.max(8, by.bottom + 6) + 'px'; box.style.maxHeight = Math.max(160, under) + 'px' }
  else { box.style.bottom = innerHeight - by.top + 6 + 'px'; box.style.maxHeight = Math.max(160, over) + 'px' }
}

const SIZE = 20, GAP = 4
// The mark says how many there are, and whether something waits for him there.
function label(b: HTMLElement, notes: Note[], root: HTMLElement) {
  const remarks = notes.filter(n => !n.draft), count = b.querySelector('span')!, many = remarks.length > 1 ? String(remarks.length) : ''
  if (count.textContent !== many) count.textContent = many
  b.toggleAttribute('data-changed', notes.some(n => stoodOn(n, root)?.state !== 'same'))
  b.toggleAttribute('data-answered', notes.some(n => n.answers.length))
  b.setAttribute('aria-label', (many ? many + ' comments on ' : 'Comment on ') + [...new Set(notes.map(n => n.part || n.name))].join(', '))
  b.title = [...notes].reverse().map(n => [n.words, n.answers.at(-1)?.text].filter(Boolean).join('\n')).join('\n\n').slice(0, 300)
}
// At the end of its line, out of the text's way. Hidden with it: scrolled away, or behind something else.
function stand(b: HTMLElement, line: HTMLElement, ours: (e: Element) => boolean) {
  const main = line.closest('main')!.getBoundingClientRect(), r = line.getBoundingClientRect(), y = r.top + (Math.min(r.height, 1.5 * SIZE) - SIZE) / 2
  const over = document.elementsFromPoint(r.left + 1, Math.max(main.top, r.top + 1)).find(e => !ours(e))
  b.hidden = y < main.top || y + SIZE > main.bottom || !over || !line.closest('main')!.contains(over)
  b.style.left = Math.round(Math.min(r.right + GAP, main.right - Math.max(SIZE, b.offsetWidth) - 4)) + 'px'
  b.style.top = Math.round(y) + 'px'
}

// What the open ones are on: their words tinted, and a block without any outlined.
function painter(root: HTMLElement, threads: Threads, talks: () => Talk[]) {
  const tint = new Highlight()
  CSS.highlights.set('commented', tint)
  const rings = node('div', '', 'commentRings')
  root.append(rings)
  return () => {
    tint.clear()
    const boxes: DOMRect[] = []
    for (const t of talks()) {
      const on = threads.standsOn(t), lines = on?.lines ?? []
      if (!lines.length) continue
      const all = whole({ ...t.place }, lines) || on!.from === undefined
      for (const line of all ? lines : []) {
        const range = rangeOf([line], 0, tight(wordsIn(line)).length)
        if (range) tint.add(range)
        else boxes.push(boxOf(line))
      }
      const range = !all && rangeOf(lines, on!.from!, on!.from! + tight(t.first?.quote ?? t.place.quote).length)
      if (range) tint.add(range)
    }
    rings.replaceChildren(...boxes.map(r => {
      const el = node('div', '', 'noteHere'), x = Math.max(2, r.left - 3), y = Math.max(2, r.top - 3)
      Object.assign(el.style, { left: x + 'px', top: y + 'px', width: Math.min(innerWidth - 2, r.right + 3) - x + 'px', height: Math.min(innerHeight - 2, r.bottom + 3) - y + 'px' })
      return el
    }))
  }
}

// Comments on the words of a Page, or on whole blocks of it. Each stands beside its line. Pressed, the whole of what was
// said there opens, with room for an answer.
export function conversations(root: HTMLElement, port: ReportsPort, drafts: Unfinished, at: At) {
  const layer = node('div', '', 'commentMarks'), marks = new Map<string, HTMLButtonElement>()
  root.append(layer)
  let open: { talks: Talk[]; again(): void; box: HTMLElement } | undefined, read = new Set<string>(), asked = new Set<string>(), heard: Mate | undefined

  const threads = talking(root, drafts, at), paint = painter(root, threads, () => open?.talks ?? [])
  // ---- Beside its line ----
  function draw(noteLayer: HTMLElement) {
    if (layer.nextSibling !== noteLayer) noteLayer.before(layer)
    paint()
    const groups = new Map<string, { notes: Note[]; line: HTMLElement }>()
    for (const n of at.all()) {
      const lines = comments(n) && !n.resolved ? linesOf(n, root) : []
      if (!lines.length) continue
      const g = groups.get(lines[0].dataset.pageBlock!)
      if (g) g.notes.push(n)
      else groups.set(lines[0].dataset.pageBlock!, { notes: [n], line: lines[0] })
    }
    for (const [key, b] of marks) if (!groups.has(key)) { b.remove(); marks.delete(key) }
    // In the order of the lines, for the keyboard and for who hears them read.
    let last: Element | undefined
    const lines = [...groups].sort(([, a], [, b]) => (a.line.compareDocumentPosition(b.line) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    for (const [key, { notes, line }] of lines) {
      let b = marks.get(key)
      if (!b) {
        b = press('', () => show(at.all().filter(n => comments(n) && !n.resolved && linesOf(n, root)[0]?.dataset.pageBlock === key)))
        b.innerHTML = icon('comment') + '<span></span>'
        marks.set(key, b)
      }
      if (b.previousElementSibling !== (last ?? null) || !b.isConnected) { if (last) last.after(b); else layer.prepend(b) }
      last = b
      label(b, notes, root)
      stand(b, line, el => layer.contains(el) || !!open?.box.contains(el))
    }
  }
  const start = (line: HTMLElement, passage: Passage, save: Save) => reveal([threads.begun(line, passage, save)], document.activeElement as HTMLElement | null, true)
  function show(notes: Note[], back = document.activeElement as HTMLElement | null) {
    const talks = threads.talksOf(notes)
    if (talks.length) reveal(talks, back, notes.every(n => n.draft))
  }
  function know() {
    const mate = at.mate()
    if (!mate) return
    if (heard !== mate) { heard = mate; mate.changed(() => { if (open) know() }) }
    void mate.read().finally(released).then(ids => { if (ids.length === read.size && ids.every(id => read.has(id))) return; read = new Set(ids); open?.again() }).catch(() => {})
  }
  function reveal(talks: Talk[], back: HTMLElement | null, write: boolean) {
    open?.box.hidePopover()
    const box = node('div', '', 'commentBox'), all = talks.map(t => talkBox({ root, port, drafts, at, threads, read: () => read, asked }, t))
    box.popover = 'auto'
    box.tabIndex = -1
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-label', 'Comments on ' + talks.map(t => t.place.part || t.place.name).join(', '))
    box.append(...all.map(s => s.el))
    // Presses in the box go no further, so nothing under it takes them for its own.
    for (const name of ['pointerdown', 'mousedown', 'click', 'keydown']) box.addEventListener(name, e => e.stopPropagation())
    const mine = open = { talks, box, again: () => all.forEach(s => s.fill()) }
    know()
    root.append(box)
    document.documentElement.toggleAttribute('data-commenting', true)
    box.showPopover()
    seat(talks.flatMap(t => threads.standsOn(t)?.lines ?? []), box)
    all[0].newest()
    paint()
    ;(write ? all[0].field : box).focus({ preventScroll: true })
    // Under its words, or over them. It keeps to its place as it grows, away from them.
    box.addEventListener('toggle', e => {
      if ((e as ToggleEvent).newState !== 'closed') return
      const held = box.contains(document.activeElement) || document.activeElement === document.body
      if (open === mine) { open = undefined; document.documentElement.removeAttribute('data-commenting') }
      box.remove()
      paint()
      // What he only began has its mark too.
      at.closed()
      const line = linesOf(talks[0].first ?? talks[0].place, root)[0]?.closest<HTMLElement>('[data-page-text]')
      // Its mark can be gone, once it is resolved. Then the text itself.
      if (held) (back?.isConnected && back !== document.body && back.checkVisibility() ? back : line)?.focus({ preventScroll: true })
    })
  }
  return {
    draw, start, show,
    // Those on one line of a Page.
    on: (block: string) => at.all().filter(n => comments(n) && !n.resolved && linesOf(n, root).some(l => l.dataset.pageBlock === block)),
    any: () => !!open || at.all().some(n => comments(n) && !n.resolved),
    writes: (spot: string) => !!open?.talks.some(t => threads.spotNow(t) === spot),
    again() { open?.again(); know() },
  }
}
