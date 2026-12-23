import { icon } from '../components/module-menu'
import { when, type JournalView } from '../components/journal'
import type { Unfinished } from './unfinished'
import { node, press, REPORT, said, settle, unsent, type Report, type Reports, type ReportsPort } from './reports'
import { boxOf, noteMode } from './note-mode'
import { find, marksOf, partAt, ready, saying, screenOf, short, shown, standing, thingAt, type Kind, type Place, type Thing } from './things'

type Note = Report & { kind: Kind }
type Where = { view: () => JournalView | null; step: () => string | undefined; pages?: () => Promise<Map<string, string> | undefined>; go?: (key: string) => Promise<void> }

// Notes pinned to things, as the Engine keeps them. A marker sits over each thing, drawn apart from
// it, so no redraw loses one and nothing the app draws or compares is changed.
export function noting(root: HTMLElement, port: ReportsPort, drafts: Unfinished, at: Where) {
  let got: Reports | { state: 'failed' } = { state: 'ok', unreadable: 0, reports: [] }, notes: Note[] = [], open: { key: string; quote: string; again(): void } | undefined
  let pages: Map<string, string> | undefined
  const layer = node('div', '', 'noteMarks')
  root.append(layer)
  const marks = new Map<string, HTMLButtonElement>()
  const spotOf = (n: { key: string; quote: string; path: string }) => [n.key, n.quote, n.path].join('\n')
  // Where the one in the box is kept. A Page saved meanwhile has another name.
  const spotNow = (to: Aimed) => { to.place = { ...to.place, key: drafts.moved.get(to.place.key) ?? to.place.key }; return spotOf(to.place) }
  const idOf = (to: Aimed) => drafts.key(spotNow(to)) ?? to.id
  const on = (n: { key: string; quote?: string }) => notes.filter(x => x.key === n.key && x.quote === (n.quote ?? ''))
  const locate = (n: { key: string; quote: string }) => find(n, root, at.view(), at.step())
  // The part that was pressed, or the thing it was in once that part isn't drawn.
  function exactly(n: Note): HTMLElement | undefined {
    const thing = locate(n)
    if (!thing || !n.path) return thing
    let part: HTMLElement | null = null
    try { part = root.querySelector<HTMLElement>(n.path) } catch { /* a path from another build */ }
    return part && shown(part) && (n.kind === 'screen' || thing.contains(part)) ? part : thing
  }

  const SIZE = 20, WIDE = 34, EDGE = 6, GAP = 4
  const CONTROL = 'button,input,textarea,select,summary,a,img,svg'
  // `solid` is words or a picture: those of the thing itself aren't covered either.
  type Taken = { el: Element; r: DOMRect; solid: boolean }
  // What no marker covers: every word drawn, and every control.
  function drawn(): Taken[] {
    const all: Taken[] = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), range = document.createRange()
    while (walk.nextNode()) {
      const el = walk.currentNode.parentElement!
      if (!walk.currentNode.textContent!.trim() || layer.contains(el) || !shown(el)) continue
      range.selectNodeContents(walk.currentNode)
      for (const r of range.getClientRects()) if (r.width > 1 && r.bottom > 0 && r.top < innerHeight) all.push({ el, r, solid: true })
    }
    for (const el of root.querySelectorAll(CONTROL)) if (!layer.contains(el) && !el.closest('[data-life]') && shown(el)) all.push({ el, r: el.getBoundingClientRect(), solid: el.matches('svg,img') })
    return all
  }
  const holds = (el: Element) => el.closest('dialog,[popover],[data-deck],nav,main,main-host > header')
  // The box a marker is pinned to: a control, a scene or a line of a Page as it stands, and anything
  // else by its name, or by its heading.
  function boxFor(el: HTMLElement, n: { name: string }): DOMRect {
    const line = el.closest('[data-page-block]'), title = el.querySelector('[aria-label="Page title"]')
    if (line || title) return boxOf(line ?? title!)
    const own = el.matches(CONTROL + ',[data-life]') ? boxOf(el) : undefined
    if (own && !el.matches('button,summary,a')) return own
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), words = n.name.replace(/…$/, '')
    let named: Text | undefined, heading: Text | undefined
    while (!named && walk.nextNode()) {
      const at = walk.currentNode as Text, text = at.data.replace(/\s+/g, ' ').trim()
      if (!text || !shown(at.parentElement!)) continue
      if (words && text.includes(words)) named = at
      else if (at.parentElement!.closest('h1,h2,h3')) heading ??= at
    }
    const by = named ?? heading
    if (!by) return own ?? boxOf(el)
    const range = document.createRange()
    range.selectNodeContents(by)
    const said = [...range.getClientRects()].filter(r => r.width > 1).at(-1)
    // A row as wide as its column ends far from its words.
    return own && (!said || own.right - said.right < 2 * SIZE) ? own : said ?? boxOf(el)
  }
  // A marker hangs on the outside corner of its thing, or as near to it as covers nothing.
  function seat(el: HTMLElement, n: { name: string }, taken = drawn(), w = SIZE + GAP): DOMRect | undefined {
    const within = holds(el), b = boxFor(el, n), all = within?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight)
    const left = Math.max(0, all.left) + 2, top = Math.max(0, all.top) + 2, right = Math.min(innerWidth, all.right) - 2, low = Math.min(innerHeight, all.bottom) - 2
    // Hidden with its thing: scrolled away, or behind something else.
    if (b.bottom < top + 8 || b.top > low - 8 || b.right < left || b.left > right) return
    const over = document.elementsFromPoint(Math.max(left, Math.min(b.right - 3, right)), Math.max(top, Math.min(b.top + 3, low))).find(e => !layer.contains(e))
    if (over && holds(over) !== within && !over.contains(el)) return
    const put = (x: number, y: number) => new DOMRect(Math.round(Math.max(left, Math.min(x, right - w))), Math.round(Math.max(top, Math.min(y, low - SIZE))), w, SIZE)
    // `most` is how little of a picture or another control's edge can be under it, where there is no other room.
    const clear = (most: number) => (at: DOMRect) => !taken.some(t => {
      if (!t.solid && (most || t.el.contains(el) || el.contains(t.el))) return false
      const under = t.el.matches('svg,img') ? most : 0
      return t.r.left + under < at.right && t.r.right - under > at.left && t.r.top + under < at.bottom && t.r.bottom - under > at.top
    })
    const up = b.top + EDGE - SIZE, mid = b.top + (Math.min(b.height, 2 * SIZE) - SIZE) / 2
    const spots = [put(b.right - EDGE, up), put(b.right - w, up), put(b.right + GAP, b.top - EDGE), put(b.right + GAP, mid), put(b.right - EDGE, b.bottom - EDGE), put(b.left + EDGE - w, up)]
    const beyond: DOMRect[] = []
    for (let x = b.right + 2 * GAP; x < right - w; x += GAP) beyond.push(put(x, mid))
    return spots.find(clear(0)) ?? spots.find(clear(5)) ?? beyond.find(clear(0)) ?? spots[0]
  }
  let queued = false
  function draw() {
    if (queued) return
    queued = true
    requestAnimationFrame(() => { queued = false; place() })
  }
  // Notes whose markers would lie on each other share one, which counts them and lists them all.
  type Group = { at: DOMRect; notes: Note[]; spots: string[] }
  let groups: Group[] = []
  function place() {
    const spots = new Map<string, Note[]>(), taken = notes.length ? drawn() : []
    // One that is resolved has no marker. It is in the list.
    for (const n of notes) if (!n.resolved) spots.set(spotOf(n), [...spots.get(spotOf(n)) ?? [], n])
    groups = []
    for (const [spot, all] of spots) {
      const n = all[0], el = exactly(n), at = el && !el.closest('dialog') && seat(el, { name: n.part || n.name }, taken, all.length > 1 ? WIDE : undefined)
      // A marker can't be seen over a dialog. Its notes are in the list.
      if (at) groups.push({ at, notes: all, spots: [spot] })
    }
    const meet = (a: DOMRect, b: DOMRect) => a.left < b.right + 2 && a.right + 2 > b.left && a.top < b.bottom + 2 && a.bottom + 2 > b.top
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      const a = groups[i], b = groups[j]
      if (!meet(a.at, b.at)) continue
      groups[i] = { at: new DOMRect(Math.min(a.at.x, b.at.x), a.at.y, WIDE, SIZE), notes: [...a.notes, ...b.notes], spots: [...a.spots, ...b.spots] }
      groups.splice(j, 1)
      // The wider one can meet another.
      i = -1
      break
    }
    const kept = new Map(groups.map(g => [g.spots[0], g]))
    for (const [spot, b] of marks) if (!kept.has(spot)) { b.remove(); marks.delete(spot) }
    for (const [spot, { at: to, notes: all }] of kept) {
      let b = marks.get(spot)
      if (!b) {
        b = press('', () => { const g = groups.find(g => g.spots[0] === spot); if (g) show(g.notes[0], g) })
        b.innerHTML = icon('note') + '<span></span>'
        marks.set(spot, b)
        layer.append(b)
      }
      const state = all.map(n => standing(n, root, at.view(), pages).state)
      const count = b.querySelector('span')!, many = all.length > 1 ? String(all.length) : ''
      if (count.textContent !== many) count.textContent = many
      b.toggleAttribute('data-changed', state.some(s => s !== 'same'))
      b.toggleAttribute('data-answered', all.every(n => n.answers.length))
      b.setAttribute('aria-label', (all.length > 1 ? all.length + ' notes on ' : 'Note on ') + [...new Set(all.map(n => n.part || n.name))].join(', '))
      b.title = all.map(n => [n.words, n.answers.at(-1)?.text].filter(Boolean).join('\n')).join('\n\n').slice(0, 300)
      b.style.left = to.x + 'px'
      b.style.top = to.y + 'px'
    }
  }
  new MutationObserver(changes => { if (notes.length && changes.some(c => !layer.contains(c.target))) draw() })
    .observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'open', 'data-rail-open', 'data-rail-collapsed'] })
  document.addEventListener('scroll', draw, { capture: true, passive: true })
  window.addEventListener('resize', draw)
  new ResizeObserver(draw).observe(root.querySelector('main')!)

  type Aimed = { el: Element; name: string; id: string; place: Place }
  // What a press on `hit` is about, with all that goes with a note or a report on it.
  function aim(hit: Element): Aimed {
    const thing = thingAt(hit, root, at.view(), at.step()), whole = locate({ key: thing.key, quote: thing.quote ?? '' }), part = partAt(hit, root), v = ready(at.view())
    // The thing itself, when that or what is around it was pressed.
    const same = !part.path || (!!whole && part.el.contains(whole)), name = same ? thing.name : part.name || thing.name
    return { el: same ? whole ?? part.el : part.el, name, id: crypto.randomUUID(), place: {
      key: thing.key, kind: thing.kind, name: thing.name, quote: thing.quote ?? '', was: saying(thing, at.view()), part: same ? '' : name, path: same ? '' : part.path,
      screen: screenOf(root, at.view(), at.step()).name, marks: marksOf(hit, root), width: innerWidth, height: innerHeight,
      theme: document.documentElement.dataset.theme ?? '', voyage: v ? { title: v.voyage.title, slug: v.voyage.slug } : null } }
  }
  let boxed: Aimed | undefined
  const mode = noteMode<Aimed>(root, {
    aim,
    picture: to => port.picture(idOf(to)),
    keep: (to, words) => port.note(idOf(to), words, to.place),
    words(to) { boxed = to; return drafts.words(spotNow(to)) },
    wrote: (to, words) => drafts.set(spotNow(to), words, to.place, to.id),
    sent(to, words, kept) {
      // He left the box and has it open again: what it shows is settled as he sends it or leaves.
      if (boxed && boxed !== to && spotNow(boxed) === spotNow(to)) return { rest: '', next: to }
      const rest = drafts.sent(spotNow(to), idOf(to), kept.words ?? words, kept.before)
      void load()
      boxed = { ...to, id: crypto.randomUUID() }
      return { rest, next: boxed }
    },
    id: idOf,
    done() { boxed = undefined; merge() },
  })
  const add = (hit: Element, back?: HTMLElement) => mode.start(aim(hit), back)
  // Goes on with one he left, on the same thing and with the same place.
  function finish(n: Note, back?: HTMLElement) {
    const draft = drafts.all.get(spotOf(n))
    if (draft) mode.start({ el: exactly(n) ?? root, name: n.part || n.name, id: crypto.randomUUID(), place: draft.place }, back)
  }

  // What can be done with one whose thing is gone, or isn't found.
  function stray(n: Note, box: HTMLDialogElement, row: HTMLElement, why: string): HTMLElement {
    const line = node('div', '', 'does'), told = node('small', why, 'noteChanged'), draft = drafts.all.get(spotOf(n))
    const toShip = press('Send it to the Ship', () => {
      if (!draft) return
      const { voyage, quote } = draft.place, about = `On “${n.part || n.name}”${quote ? `, at “${quote}”` : ''}${voyage && n.kind !== 'voyage' && n.kind !== 'page' ? ` in ${voyage.title}` : ''}:\n`
      const place: Place = { ...draft.place, key: 'screen:home', kind: 'screen', name: 'Home', quote: '', was: '', part: '', path: '', screen: 'Home', marks: [], voyage: null }
      const to = spotOf(place), mine = about.slice(0, Math.max(0, 8000 - draft.words.length)) + draft.words, had = drafts.words(to)
      if (had.length + mine.length > 7998) { told.textContent = 'Finish the note you left on Home first.'; return }
      drafts.set(to, had ? had + '\n\n' + mine : mine, place, crypto.randomUUID())
      drafts.drop(spotOf(n))
      box.close()
      mode.start({ el: root, name: 'the Ship', id: crypto.randomUUID(), place })
    })
    const copy = press('Copy', () => {
      const words = node('textarea')
      words.value = n.words
      line.append(words)
      words.select()
      copy.textContent = document.execCommand('copy') ? 'Copied' : 'Not copied'
      words.remove()
      copy.focus()
    })
    let sure = false
    const discard = press('Discard', () => {
      if (!sure) { sure = true; discard.textContent = 'Discard for good'; return }
      drafts.drop(spotOf(n))
      row.remove()
      merge()
      box.querySelector('h2')?.focus()
    })
    line.append(toShip, copy, discard)
    const all = node('div')
    all.append(told, line)
    return all
  }

  // The notes on one thing, beside it, with what the crew answered. From a marker, those it stands for.
  function show(thing: { key: string; name: string; quote?: string }, group?: Group) {
    root.querySelector<HTMLElement>('[data-note-pop]')?.hidePopover()
    const quote = thing.quote ?? '', spots = group?.spots, several = !!spots && spots.length > 1, first = group?.notes[0], box = node('div', '', 'notePop'), inside = node('div'), back = document.activeElement as HTMLElement | null
    box.popover = 'auto'
    box.tabIndex = -1
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-label', several ? group!.notes.length + ' notes' : 'Notes on ' + thing.name)
    const plus = press('Add another', () => { const over = first ? exactly(first) : locate({ key: thing.key, quote }); box.hidePopover(); add(over ?? root, back ?? undefined) }), more = node('footer')
    more.append(plus)
    box.append(node('p', several ? group!.notes.length + ' notes here' : first?.part || thing.name, 'noteOn'), inside, ...(several ? [] : [more]))
    const fill = () => inside.replaceChildren(...(spots ? notes.filter(n => spots.includes(spotOf(n))) : on({ key: thing.key, quote })).map(n => {
      const el = node('article'), is = standing(n, root, at.view(), pages)
      if (is.said) el.append(node('p', is.said, 'noteChanged'))
      el.append(node('p', n.words, 'noteWords'), node('small', [n.number === null ? unsent(n) : 'Note ' + n.number, n.resolved ? 'Resolved' : '', several ? n.part || n.name : spots || n.part === n.name ? '' : n.part, when(n.at)].filter(Boolean).join(' · ')), ...n.answers.map(said))
      const end = got.state !== 'failed' && got.resolves && settle(n, port, () => void load())
      if (end) el.append(end)
      if (n.draft) el.append(press('Finish it', () => { box.hidePopover(); finish(n, back ?? undefined) }))
      return el
    }))
    fill()
    root.append(box)
    box.showPopover()
    box.focus({ preventScroll: true })
    // Under its thing, by its marker, so the thing stays in sight. Under the marker alone when the thing is a whole screen.
    const el = first ? exactly(first) : locate({ key: thing.key, quote }), whole = el && boxOf(el)
    const mark = group?.at ?? (el && seat(el, { name: thing.name })) ?? new DOMRect(whole?.x ?? 0, (whole?.y ?? 0) + 8, SIZE, 0)
    const by = whole && whole.height < innerHeight / 3 && whole.bottom > mark.bottom ? whole : mark
    const size = box.getBoundingClientRect(), under = innerHeight - by.bottom - 14, over = by.top - 14
    box.style.left = Math.max(8, Math.min(mark.x - 12, innerWidth - size.width - 8)) + 'px'
    // Kept by the edge nearest its thing, so it grows away from it.
    if (under >= size.height || under >= over) { box.style.top = Math.max(8, by.bottom + 6) + 'px'; box.style.maxHeight = Math.max(160, under) + 'px' }
    else { box.style.bottom = innerHeight - by.top + 6 + 'px'; box.style.maxHeight = Math.max(160, over) + 'px' }
    const mineNow = open = { key: thing.key, quote, again: fill }
    box.addEventListener('toggle', e => {
      if ((e as ToggleEvent).newState !== 'closed') return
      if (open === mineNow) open = undefined
      const held = box.contains(document.activeElement) || document.activeElement === document.body
      box.remove()
      if (held && back?.isConnected) back.focus({ preventScroll: true })
    })
  }

  // The way from a listed note or report to its thing.
  function way(r: Report, box: HTMLDialogElement, row: HTMLElement): HTMLElement | undefined {
    const { kind } = r
    if (!kind) return
    const n = { ...r, kind }, is = standing(n, root, at.view(), pages), go = press(r.draft ? 'Finish it' : 'Go to it', () => void reach(n, box, row)), line = node('div', '', 'does')
    if (r.draft && is.state === 'gone') return stray(n, box, row, is.said)
    go.dataset.noteGo = ''
    // The app opens another Voyage only from a real press of a button that names it.
    const slug = ['step', 'decision', 'handback', 'voyage'].includes(kind) ? n.key.split(':')[1] : undefined, v = at.view()
    if (slug && v?.state === 'ready' && v.voyage.slug !== slug) { go.dataset.voyageRow = ''; go.dataset.slug = slug }
    if (is.state === 'gone') go.disabled = true
    line.append(go, node('small', is.said, 'noteChanged'))
    return line
  }
  // Goes to the thing and opens its notes there. When it can't, the list stays and says so.
  async function reach(n: Note, box: HTMLDialogElement, from: HTMLElement) {
    if (!locate(n)) await at.go?.(n.key).catch(() => {})
    let el: HTMLElement | undefined
    for (let i = 0; i < 20 && !(el = locate(n)); i++) await new Promise(go => setTimeout(go, 50))
    if (!el && n.draft) return from.querySelector('[data-does]')?.replaceWith(stray(n, box, from, `Marlotte can’t find “${short(n.part || n.name)}”. It may be gone.`))
    if (!el) {
      const told = from.querySelector('[data-note-lost]') ?? node('small', '', 'noteLost')
      told.textContent = `It isn’t showing on ${n.screen} right now.`
      from.append(told)
      return
    }
    box.close()
    const main = root.querySelector('main')!, r = el.getBoundingClientRect(), page = main.getBoundingClientRect()
    // Only the page scrolls. scrollIntoView would also move the window's top bar.
    if (main.contains(el) && (r.top < page.top || r.bottom > page.bottom)) main.scrollTop += r.top - page.top - Math.max(16, (page.height - r.height) / 3)
    place()
    if (n.draft) finish(n)
    else if (n.type === 'note') show(n, groups.find(g => g.spots.includes(spotOf(n))))
  }

  async function load() {
    got = await port.list().catch(() => ({ state: 'failed' as const }))
    if (got.state !== 'failed') drafts.move(got.moved)
    merge()
    pages = notes.some(n => n.kind === 'page') ? await at.pages?.().catch(() => undefined) : undefined
    draw()
    open?.again()
    return listed()
  }
  // Those he has not finished are listed and marked with the rest.
  const unsentYet = (): Report[] => [...drafts.all].map(([key, { words, at, place }]) => ({ type: key === REPORT ? 'issue' : 'note', id: 'draft:' + key, number: null, words, at, refused: false, page: false, answers: [], draft: true,
    kind: place.kind, key: place.key, name: place.name, quote: place.quote, was: place.was, part: place.part, path: place.path, screen: place.screen }))
  const listed = () => got.state === 'failed' ? got : { ...got, reports: [...unsentYet().sort((a, b) => b.at.localeCompare(a.at)), ...got.reports] }
  function merge() {
    // One on its way is in the list already, as it went.
    if (got.state !== 'failed') for (const r of got.reports) for (const [spot, d] of [...drafts.all])
      if (d.key === r.id && !(boxed && spotNow(boxed) === spot)) drafts.sent(spot, r.id, r.words)
    const all = listed()
    notes = (all.state === 'failed' ? unsentYet() : all.reports).filter((r): r is Note => r.type === 'note' && !!r.kind)
    draw()
  }
  void drafts.loaded.then(load)
  return { on, show, add, aim, mode, way, load, count: () => { const all = listed(); return all.state === 'failed' ? 0 : all.reports.filter(r => !r.resolved).length } }
}
