import { icon } from '../components/module-menu'
import { when, type JournalView } from '../components/journal'
import type { OwnOpen } from '../components/own-session'
import type { Unfinished } from './unfinished'
import { comments, kept, node, numbered, press, REPORT, said, settle, unsent, type Report, type Reports, type ReportsPort } from './reports'
import { boxOf, noteMode, outline } from './note-mode'
import { find, insideOf, linesOf, marksOf, partAt, ready, saying, sceneAt, screenOf, short, shown, standing, thingAt, wordsIn, type Area, type Box, type Kind, type Place, type Thing } from './things'

type Note = Report & { kind: Kind }
type Where = { view: () => JournalView | null; step: () => string | undefined; pages?: () => Promise<Map<string, string> | undefined>; go?: (key: string) => Promise<void>; replies?: (n: number) => void; leaving?: (on: boolean) => void }

// Notes on things, as the Engine keeps them. While he leaves notes, a marker sits by each thing that has
// one. At any other time nothing is drawn over the app but the outline of the one he has open.
export function noting(root: HTMLElement, port: ReportsPort, drafts: Unfinished, at: Where) {
  let got: Reports | { state: 'failed' } = { state: 'ok', unreadable: 0, reports: [] }, notes: Note[] = [], open: { key: string; quote: string; again(): void; at(): DOMRect | undefined; ring: HTMLElement } | undefined
  let pages: Map<string, string> | undefined
  const layer = node('div', '', 'noteMarks')
  root.append(layer)
  const marks = new Map<string, HTMLButtonElement>()
  // An area is a spot of its own, so words left on one are never in the box of another.
  // All that is said on the same blocks of a Page has one spot, whatever words were picked.
  const spotOf = (n: { key: string; quote: string; path: string; area?: Area | null; blocks?: string[] }) => [n.key, n.blocks?.length && !n.path && !n.area ? n.blocks.join() : n.quote, n.path, ...(n.area ? [Object.values(n.area.box).join()] : [])].join('\n')
  // Where the one in the box is kept. A Page saved meanwhile has another name.
  const spotNow = (to: Aimed) => { to.place = { ...to.place, key: drafts.moved.get(to.place.key) ?? to.place.key }; return spotOf(to.place) }
  const idOf = (to: Aimed) => drafts.key(spotNow(to)) ?? to.id
  const on = (n: { key: string; quote?: string; blocks?: string[] }) => notes.filter(x => x.key === n.key && (x.blocks?.length && n.blocks?.length ? x.blocks.some(b => n.blocks!.includes(b)) : x.quote === (n.quote ?? '')))
  const locate = (n: { key: string; quote: string; blocks?: string[] }) => find(n, root, at.view(), at.step())
  // The part that was pressed, or the thing it was in once that part isn't drawn.
  function exactly(n: Note): HTMLElement | undefined {
    const thing = locate(n)
    if (!thing || !n.path) return thing
    let part: HTMLElement | null = null
    try { part = root.querySelector<HTMLElement>(n.path) } catch { /* a path from another build */ }
    return part && shown(part) && (n.kind === 'screen' || thing.contains(part)) ? part : thing
  }

  const boxIs = (n: Note) => { const el = exactly(n); return el && outline({ el, name: n.name, place: { area: n.area ?? undefined, blocks: n.blocks } }, root) }
  const choosing = () => document.documentElement.dataset.noting === 'choose'

  const SIZE = 20, WIDE = 34, EDGE = 6, GAP = 4
  const CONTROL = 'button,input,textarea,select,summary,a,img,svg'
  // `solid` is words or a picture: those of the thing itself aren't covered either.
  type Taken = { el: Element; r: DOMRect; solid: boolean }
  // What no marker covers: every word drawn, and every control. Not the mode's own words, which come and go.
  function drawn(): Taken[] {
    const all: Taken[] = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), range = document.createRange()
    while (walk.nextNode()) {
      const el = walk.currentNode.parentElement!
      if (!walk.currentNode.textContent!.trim() || layer.contains(el) || el.closest('[data-note-mode]') || !shown(el)) continue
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
  function seat(el: HTMLElement, n: { name: string; area?: DOMRect }, taken = drawn(), w = SIZE + GAP): DOMRect | undefined {
    const within = holds(el), b = n.area ?? boxFor(el, n), all = within?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight)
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
  // Beside the lines of a Page its comments stay in sight, at the end of the first one, out of the text's way.
  const beside = (n: Note) => comments(n) && !n.resolved && !n.area
  function edge(n: Note): DOMRect | undefined {
    const [line] = linesOf(n.blocks, root), page = line?.closest('main')?.getBoundingClientRect()
    if (!line || !page) return
    const r = line.getBoundingClientRect(), x = Math.min(r.right + GAP, page.right - SIZE - 2), y = r.top + (Math.min(r.height, 1.5 * SIZE) - SIZE) / 2
    if (y < page.top || y + SIZE > page.bottom) return
    const over = document.elementsFromPoint(r.left + 1, r.top + 1).find(e => !layer.contains(e))
    return over && line.closest('main')!.contains(over) ? new DOMRect(Math.round(x), Math.round(y), SIZE, SIZE) : undefined
  }
  let queued = false
  function draw() {
    if (queued) return
    queued = true
    requestAnimationFrame(() => { queued = false; place() })
  }
  // Notes whose markers would lie on each other share one, which counts them and lists them all.
  type Group = { at?: DOMRect; notes: Note[]; spots: string[] }
  let groups: (Group & { at: DOMRect })[] = []
  function place() {
    if (open) {
      const r = open.at()
      open.ring.hidden = !r
      if (r) {
        const x = Math.max(2, r.left - 3), y = Math.max(2, r.top - 3)
        Object.assign(open.ring.style, { left: x + 'px', top: y + 'px', width: Math.min(innerWidth - 2, r.right + 3) - x + 'px', height: Math.min(innerHeight - 2, r.bottom + 3) - y + 'px' })
      }
    }
    const spots = new Map<string, Note[]>(), taken = choosing() && notes.length ? drawn() : []
    // One that is resolved has no marker. It is in the list.
    const all = notes.filter(n => !n.resolved && (choosing() || beside(n)))
    for (const n of all) spots.set(spotOf(n), [...spots.get(spotOf(n)) ?? [], n])
    groups = []
    for (const [spot, all] of spots) {
      const n = all[0], el = exactly(n), at = !choosing() ? edge(n) : el && !el.closest('dialog') && seat(el, { name: n.part || n.name, area: n.area ? boxIs(n) : undefined }, taken, all.length > 1 ? WIDE : undefined)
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
      b.toggleAttribute('data-beside-line', !choosing())
      b.setAttribute('aria-label', (all.length > 1 ? all.length + (all.every(comments) ? ' comments on ' : ' notes on ') : comments(all[0]) ? 'Comment on ' : 'Note on ') + [...new Set(all.map(n => n.part || n.name))].join(', '))
      b.title = all.map(n => [n.words, n.answers.at(-1)?.text].filter(Boolean).join('\n')).join('\n\n').slice(0, 300)
      // With a number it is wider, and still inside the Page.
      b.style.left = (choosing() || !many ? to.x : Math.min(to.x, (exactly(all[0])?.closest('main')?.getBoundingClientRect().right ?? innerWidth) - b.offsetWidth - 2)) + 'px'
      b.style.top = to.y + 'px'
    }
  }
  new MutationObserver(changes => { if ((open || choosing() || notes.some(beside)) && changes.some(c => !layer.contains(c.target) && !(c.target instanceof Element && c.target.closest('[data-note-mode]')))) draw() })
    .observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'open', 'data-rail-open', 'data-rail-collapsed'] })
  document.addEventListener('scroll', draw, { capture: true, passive: true })
  window.addEventListener('resize', draw)
  new ResizeObserver(draw).observe(root.querySelector('main')!)

  // `now` is the place as it was measured for the picture.
  // `save` puts what he has written there in the Engine first, and says what the comment is on there.
  type Aimed = { el: Element; name: string; id: string; place: Place; now?: Place; comment?: boolean; save?: NonNullable<OwnOpen['save']> }
  // What a press on `hit` is about, with all that goes with a note or a report on it.
  function aim(hit: Element): Aimed {
    const thing = thingAt(hit, root, at.view(), at.step()), whole = locate({ key: thing.key, quote: thing.quote ?? '' }), part = partAt(hit, root), v = ready(at.view())
    // The thing itself, when that or what is around it was pressed.
    const same = !part.path || (!!whole && part.el.contains(whole)), name = same ? thing.name : part.name || thing.name
    return { el: same ? whole ?? part.el : part.el, name, id: crypto.randomUUID(), place: {
      key: thing.key, kind: thing.kind, name: thing.name, quote: thing.quote ?? '', ...(thing.blocks ? { blocks: thing.blocks } : {}), was: saying(thing, at.view()), part: same ? '' : name, path: same ? '' : part.path,
      screen: screenOf(root, at.view(), at.step()).name, marks: marksOf(hit, root), width: innerWidth, height: innerHeight,
      theme: document.documentElement.dataset.theme ?? '', voyage: v ? { title: v.voyage.title, slug: v.voyage.slug } : null } }
  }
  const top = (x: number, y: number) => sceneAt(document.elementsFromPoint(x, y).find(e => !e.closest('[data-note-marks],[data-note-mode]') && root.contains(e)) ?? root, x, y)
  function measured(el: Element, area: DOMRect, inside = insideOf(root, area, top)): Area {
    const whole = (r: DOMRect): Box => ({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) })
    return { box: whole(area), around: whole(el.getBoundingClientRect()), inside: inside.slice(0, 12).map(({ name, path }) => ({ name, path })) }
  }
  // Words he goes on with may have been left in a window of another size.
  const today = ({ el, name, place }: Aimed): Place => ({ ...place, width: innerWidth, height: innerHeight, theme: document.documentElement.dataset.theme ?? '',
    ...(place.area ? { area: measured(el, outline({ el, name, place }, root)) } : {}) })
  // The same for an area. It belongs to the smallest thing that holds all it takes in.
  function across(area: DOMRect): Aimed {
    const inside = insideOf(root, area, top)
    let over = inside[0]?.el ?? top(area.x + area.width / 2, area.y + area.height / 2)
    for (const { el } of inside) while (!over.contains(el)) over = over.parentElement!
    const to = aim(over)
    to.place.area = measured(to.el, area, inside)
    return to
  }
  let boxed: Aimed | undefined
  const mode = noteMode<Aimed>(root, {
    aim,
    across,
    mark(hit) {
      // The button that starts leaving notes ends it too.
      if (hit.closest('[data-note-start]')) return () => {}
      const b = hit.closest('[data-note-marks] button'), g = b && groups.find(g => marks.get(g.spots[0]) === b)
      return g ? () => show(g.notes[0], g) : undefined
    },
    knows: () => notes.some(n => !n.draft),
    // At once, so no marker is in the picture that goes with a note.
    turn() { place(); at.leaving?.(true) },
    picture(to) { to.now = today(to); return port.picture(idOf(to)) },
    // Its own key: a Page saved meanwhile has another name.
    keep: async (to, words) => { const id = idOf(to), on = await standsOn(to); return port.note(id, words, { ...to.now ?? to.place, ...on, key: to.place.key }) },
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
    done() { boxed = undefined; merge(); place(); at.leaving?.(false) },
  })
  const add = (hit: Element, back?: HTMLElement) => mode.start(aim(hit), back)
  const linesAt = (keys: string[]) => [...root.querySelectorAll<HTMLElement>('main [data-page-block]')].filter(x => keys.includes(x.dataset.pageBlock!))
  // The ids and the revision the Engine knows the lines by as it goes, and the words in them there. New ones have theirs once they are saved.
  async function standsOn(to: Aimed): Promise<Partial<Place>> {
    if (to.save) {
      const { passage } = (await to.save().catch(() => undefined))?.about ?? {}
      if (!passage) return {}
      const quote = passage.words ? passage.text.replace(/\s+/g, ' ').trim() : linesOf(passage.blocks, root).map(wordsIn).filter(Boolean).join(' ')
      return { ...(quote ? { quote: quote.slice(0, 160), part: short(quote) } : {}), ...(passage.blocks.length ? { blocks: passage.blocks } : {}), ...(passage.revision ? { revision: String(passage.revision) } : {}) }
    }
    const revision = linesOf(to.place.blocks, root)[0]?.closest<HTMLElement>('[data-page-editor]')?.dataset.page?.split(':')[1]
    return /^\d+$/.test(revision ?? '') ? { revision } : {}
  }
  // On the words of a Page he picked, or on whole blocks of it.
  function comment(line: HTMLElement, { text, keys, words }: { text: string; keys: string[]; words?: true }, save: NonNullable<OwnOpen['save']>) {
    const to = aim(line), lines = linesAt(keys), ids = lines.map(x => x.dataset.paragraph!).filter(Boolean), said = words ? text.replace(/\s+/g, ' ').trim() : lines.map(wordsIn).filter(Boolean).join(' ')
    const { blocks: _, ...place } = to.place
    mode.start({ ...to, name: short(said), comment: true, save, place: { ...place, quote: said.slice(0, 160), part: short(said), path: '', ...(ids.length ? { blocks: ids } : {}) } }, document.activeElement as HTMLElement)
  }
  // Goes on with one he left, on the same thing and with the same place.
  function finish(n: Note, back?: HTMLElement) {
    const draft = drafts.all.get(spotOf(n))
    if (draft) mode.start({ el: exactly(n) ?? root, name: n.part || n.name, id: crypto.randomUUID(), place: draft.place, comment: comments(n) }, back)
  }

  // What can be done with one whose thing is gone, or isn't found.
  function stray(n: Note, box: HTMLDialogElement, row: HTMLElement, why: string): HTMLElement {
    const line = node('div', '', 'does'), told = node('small', why, 'noteChanged'), draft = drafts.all.get(spotOf(n))
    const toShip = press('Send it to the Ship', () => {
      if (!draft) return
      const { voyage, quote } = draft.place, about = `On “${n.part || n.name}”${quote ? `, at “${quote}”` : ''}${voyage && n.kind !== 'voyage' && n.kind !== 'page' ? ` in ${voyage.title}` : ''}:\n`
      const place: Place = { ...draft.place, key: 'screen:home', kind: 'screen', name: 'Home', quote: '', was: '', part: '', path: '', screen: 'Home', marks: [], voyage: null, area: undefined }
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

  // The notes on one thing, beside it and with it outlined, and what the crew answered. From a marker or
  // the list, those it stands for.
  function show(thing: { key: string; name: string; quote?: string; blocks?: string[] }, group?: Group) {
    root.querySelector<HTMLElement>('[data-note-pop]')?.hidePopover()
    const quote = thing.quote ?? '', spots = group?.spots, several = !!spots && spots.length > 1, first = group?.notes[0] ?? on(thing).find(comments), talk = !!first && comments(first), box = node('div', '', 'notePop'), inside = node('div'), back = document.activeElement as HTMLElement | null
    box.popover = 'auto'
    box.tabIndex = -1
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-label', several ? group!.notes.length + ' notes' : (talk ? 'Comments on ' : 'Notes on ') + (first?.part || thing.name))
    const plus = press(talk ? 'Comment' : 'Add another', () => { const over = first ? exactly(first) : locate({ key: thing.key, quote }), area = first?.area && boxIs(first); box.hidePopover(); if (area) mode.start(across(area), back ?? undefined); else if (talk && over) mode.start({ el: over, name: first!.part || first!.name, id: crypto.randomUUID(), comment: true, place: { ...aim(over).place, quote: first!.quote, part: first!.part, path: '', blocks: first!.blocks } }, back ?? undefined); else add(over ?? root, back ?? undefined) }), more = node('footer')
    more.append(plus)
    box.append(node('p', several ? group!.notes.length + ' notes here' : first?.part || thing.name, 'noteOn'), inside, ...(several ? [] : [more]))
    // Comments read down, as they were said.
    const mine = () => { const all = spots ? notes.filter(n => spots.includes(spotOf(n)) && (choosing() || !talk || !n.resolved || seenHere.has(n.id))) : on({ key: thing.key, quote, blocks: thing.blocks }); for (const n of all) seenHere.add(n.id); return talk ? all.reverse() : all }
    const seenHere = new Set<string>()
    const fill = () => { see(mine()); inside.replaceChildren(...mine().map(n => {
      const el = node('article'), is = standing(n, root, at.view(), pages)
      if (is.said) el.append(node('p', is.said, 'noteChanged'))
      el.append(node('p', n.words, 'noteWords'), node('small', [n.number === null ? unsent(n) : talk ? '' : numbered(n), n.resolved ? 'Resolved' : '', n.resolved && got.state !== 'failed' && got.age ? kept(got.age) : '', several && !talk ? n.part || n.name : talk || spots || n.part === n.name ? '' : n.part, when(n.at)].filter(Boolean).join(' · ')), ...n.answers.map(said))
      const end = got.state !== 'failed' && got.resolves && settle(n, port, () => void load())
      if (end) el.append(end)
      if (n.draft) el.append(press('Finish it', () => { box.hidePopover(); finish(n, back ?? undefined) }))
      return el
    })) }
    fill()
    root.append(box)
    box.showPopover()
    box.focus({ preventScroll: true })
    // Under its thing, by its marker, so the thing stays in sight. Under the marker alone when the thing is a whole screen.
    const spot = () => { if (first) return boxIs(first); const el = locate({ key: thing.key, quote }); return el && boxOf(el) }
    const el = first ? exactly(first) : locate({ key: thing.key, quote }), whole = spot(), ring = node('div', '', 'noteHere')
    const mark = group?.at ?? (el && seat(el, { name: thing.name, area: first?.area ? whole : undefined })) ?? new DOMRect(whole?.x ?? 0, (whole?.y ?? 0) + 8, SIZE, 0)
    const by = !(talk && group && !choosing()) && whole && whole.height < innerHeight / 3 && whole.bottom > mark.bottom ? whole : mark
    const size = box.getBoundingClientRect(), under = innerHeight - by.bottom - 14, over = by.top - 14
    box.style.left = Math.max(8, Math.min(by === whole && !group?.at ? whole!.x - 3 : mark.x - 12, innerWidth - size.width - 8)) + 'px'
    // Kept by the edge nearest its thing, so it grows away from it.
    if (under >= size.height || under >= over) { box.style.top = Math.max(8, by.bottom + 6) + 'px'; box.style.maxHeight = Math.max(160, under) + 'px' }
    else { box.style.bottom = innerHeight - by.top + 6 + 'px'; box.style.maxHeight = Math.max(160, over) + 'px' }
    layer.append(ring)
    const mineNow = open = { key: thing.key, quote, again: fill, at: spot, ring }
    place()
    box.addEventListener('toggle', e => {
      if ((e as ToggleEvent).newState !== 'closed') return
      ring.remove()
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
    const main = root.querySelector('main')!, r = n.area && boxIs(n) || el.getBoundingClientRect(), page = main.getBoundingClientRect()
    // Only the page scrolls. scrollIntoView would also move the window's top bar.
    if (main.contains(el) && (r.top < page.top || r.bottom > page.bottom)) main.scrollTop += r.top - page.top - Math.max(16, (page.height - r.height) / 3)
    if (n.draft) finish(n)
    else if (n.type === 'note') show(n, { notes: [n], spots: [spotOf(n)] })
  }

  // How many answers to each he has seen, kept on this Mac. One he has open, or that the list shows, is seen.
  let seen: Record<string, number> = {}
  const unseen = () => got.state === 'failed' ? [] : got.reports.filter(r => r.number !== null && r.answers.length > (seen[r.number] ?? 0))
  function see(all: Report[]) {
    const now = all.filter(r => unseen().includes(r)).map(r => [r.number, r.answers.length])
    if (!now.length) return
    Object.assign(seen, Object.fromEntries(now))
    void port.see(seen).catch(() => false)
    at.replies?.(unseen().length)
  }

  async function load() {
    const [all, had, keeps] = await Promise.all([port.list().catch(() => ({ state: 'failed' as const })), port.seen().catch(() => ({})), port.keeping().catch(() => undefined)])
    got = all.state === 'failed' ? all : { ...all, age: keeps?.age }
    for (const [n, count] of Object.entries(had)) seen[n] = Math.max(count, seen[n] ?? 0)
    if (got.state !== 'failed') drafts.move(got.moved)
    merge()
    pages = notes.some(n => n.kind === 'page') ? await at.pages?.().catch(() => undefined) : undefined
    draw()
    open?.again()
    at.replies?.(unseen().length)
    return listed()
  }
  // Those he has not finished are listed and marked with the rest.
  const unsentYet = (): Report[] => [...drafts.all].map(([key, { words, at, place }]) => ({ type: key === REPORT ? 'issue' : 'note', id: 'draft:' + key, number: null, words, at, refused: false, page: false, answers: [], draft: true,
    kind: place.kind, key: place.key, name: place.name, quote: place.quote, blocks: place.blocks, was: place.was, part: place.part, path: place.path, screen: place.screen, area: place.area }))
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
  return { on, all: () => notes, show, add, aim, mode, comment, comments: () => got.state === 'ok' || got.state === 'unavailable', way, load, unseen, see, count: () => { const all = listed(); return all.state === 'failed' ? 0 : all.reports.filter(r => !r.resolved).length } }
}
