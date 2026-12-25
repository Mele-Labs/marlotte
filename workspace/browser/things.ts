import { stands, type Stood } from './stands'
import { person, statusText as stepStatus, tabNames, type JournalView, type Tab } from '../components/journal'

// What a press landed on: a record the Engine keeps, a Page, or a named part of the screen.
// `key` finds it again after a redraw or a restart. `name` is what the owner is shown.
export type Kind = 'step' | 'decision' | 'handback' | 'role' | 'mission' | 'voyage' | 'page' | 'item' | 'part' | 'screen'
// Where a note or a report was written: the thing, the smaller part of it that was pressed, and the window.
export type Place = { key: string; kind: Kind; name: string; quote: string; was: string; part: string; path: string; screen: string; marks: string[][]
  width: number; height: number; theme: string; voyage: { title: string; slug: string } | null; area?: Area; blocks?: string[]; revision?: string; nth?: [number, number] }
export type Box = { x: number; y: number; width: number; height: number }
// What he dragged across, in the window as it was then: the area, the box of the thing it belongs to, and what was inside.
export type Area = { box: Box; around: Box; inside: { name: string; path: string }[] }
// On a Page, `quote` is the paragraph it landed on and `block` is that line's key. In a conversation, `message` is the message's own name in it.
export type Thing = { key: string; kind: Kind; name: string; quote?: string; block?: string; message?: string }
type Ready = Extract<JournalView, { state: 'ready' }>
export const ready = (view: JournalView | null): Ready | undefined => view?.state === 'ready' ? view : undefined

export const short = (s: string, most = 80) => s.length > most ? s.slice(0, most - 1).trimEnd() + '…' : s
// The words of an element as a reader sees them, without its counts, states and hidden text.
export function wordsOf(el: Element | null | undefined): string {
  if (!el) return ''
  const copy = el.cloneNode(true) as Element
  copy.querySelectorAll('.visually-hidden,svg,kbd,small,[data-count],[data-home-state],[data-face],[data-monogram],[role=group]').forEach(x => x.remove())
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
}
export function labelOf(el: Element): string {
  const by = el.getAttribute('aria-labelledby')?.split(' ').map(id => wordsOf(document.getElementById(id))).join(' ').trim()
  return short(by || el.getAttribute('aria-label') || wordsOf(el.querySelector('h1,h2,h3')))
}
// The Voyage a thing is in, by its key.
export function voyageIn(key: string): string | undefined {
  const [kind, a, b] = (key.startsWith('part:') ? key.slice(5, key.lastIndexOf(':')) : key).split(':')
  return ['voyage', 'step', 'decision', 'handback'].includes(kind) ? a : kind === 'screen' ? b : undefined
}
// The app opens another Voyage only from a real press of a button that names it, as its row does (inspection-preload.cjs).
// 'way' is for one that isn't drawn as a row.
export function leadsTo<B extends HTMLElement>(b: B, voyage: string | undefined): B {
  if (voyage) { b.dataset.voyageRow = 'way'; b.dataset.slug = voyage }
  return b
}
export const shown = (el: Element) => el.checkVisibility({ visibilityProperty: true })

const main = (root: HTMLElement) => root.querySelector('main')!
const sectionShown = (root: HTMLElement) => [...main(root).children].find((el): el is HTMLElement => el instanceof HTMLElement && el.tagName === 'SECTION' && shown(el))
// The part of the window that says where the owner is, for a report and for a note on a whole screen.
export function screenOf(root: HTMLElement, view: JournalView | null, step: string | undefined): Thing {
  const el = sectionShown(root), named = el && labelOf(el)
  if (!el || el.matches('.private')) return { key: 'screen:home', kind: 'screen', name: 'Home' }
  const page = el.querySelector<HTMLElement>('[data-page-editor]')
  if (page) return pageOf(page)
  if (el.matches('.pages')) return { key: 'screen:pages', kind: 'screen', name: 'Pages' }
  // A Voyage with a conversation on it is still the Voyage.
  const role = el.matches('.journey') ? undefined : el.querySelector<HTMLElement>('[data-crew-page]')?.dataset.crewPage ?? el.dataset.crewPage ?? el.querySelector<HTMLElement>('[data-own]')?.dataset.own
  if (role) return { key: 'role:' + role, kind: 'role', name: person(role) }
  const v = ready(view), at = el.querySelector<HTMLElement>('[data-view]:not([data-voyage-views] *,[data-own])')?.dataset.view ?? el.dataset.view
  if (v && el.matches('.journey')) {
    if (at === 'step' && step) return stepOf(v, step)
    if (at && at !== 'overview') return { key: `screen:${at}:${v.voyage.slug}`, kind: 'screen', name: at === 'sitting' ? 'Sitting' : tabNames[at as Tab] ?? named }
    return { key: 'voyage:' + v.voyage.slug, kind: 'voyage', name: v.voyage.title }
  }
  return { key: 'screen:' + (el.id || el.className || 'other'), kind: 'screen', name: named || 'This screen' }
}

const stepOf = (v: Ready, id: string): Thing =>
  ({ key: `step:${v.voyage.slug}:${id}`, kind: 'step', name: v.steps.find(s => s.id === id)?.title ?? id })
function pageOf(el: HTMLElement): Thing {
  const d = el.dataset, id = d.pageOf || d.pageEditor || d.page || d.draft!
  const title = el.querySelector<HTMLInputElement | HTMLTextAreaElement>('[aria-label="Page title"]')?.value ?? wordsOf(el.querySelector('strong') ?? el)
  return { key: 'page:' + id, kind: 'page', name: short(title.trim()) || 'Untitled' }
}

export const wordsIn = (block: Element) => (block.querySelector('[data-words]')?.textContent ?? '').replace(/\s+/g, ' ').trim()
const quoteOf = (block: Element) => wordsIn(block).slice(0, 160)
export type Commented = { key: string; quote: string; blocks?: string[]; revision?: string; nth?: [number, number] }
// Where a comment stands in the Page on screen: the lines it is on, and where in their words. Nothing when that Page isn't open.
export function stoodOn(n: Commented, root: HTMLElement): { lines: HTMLElement[]; state: Stood['state']; from?: number } | undefined {
  const id = n.key.slice('page:'.length), all = [...root.querySelectorAll<HTMLElement>('main [data-page-editor]')].filter(shown), on = (e: HTMLElement) => [...e.querySelectorAll<HTMLElement>('[data-page-block]')]
  const page = all.find(e => e.dataset.pageEditor === id || e.dataset.page?.split(':')[0] === id || e.closest<HTMLElement>('[data-page-of]')?.dataset.pageOf === id) ?? all.find(e => on(e).some(x => n.blocks?.includes(x.dataset.paragraph!)))
  if (!page || !n.blocks?.length) return
  const lines = on(page), { at, state, from } = stands(n, lines.map(x => ({ id: x.dataset.paragraph ?? '', text: x.querySelector('[data-words]')?.textContent ?? '' })))
  return { lines: at.map(i => lines[i]), state, from }
}
export const linesOf = (n: Commented, root: HTMLElement) => stoodOn(n, root)?.lines ?? []

// Each result the Voyage still shows, by its own entry and its assignment's.
const handbacks = (v: Ready) => [...v.steps.flatMap(s => s.assignment ? [{ title: s.title, a: s.assignment }] : []), ...(v.earlier ?? []).map(x => ({ title: v.steps.find(s => s.id === x.step)?.title ?? 'an earlier step', a: x.assignment }))]
  .flatMap(({ title, a }) => a.handback ? [{ title, ids: [a.handback.entry, a.entry] }] : [])
// One element's own meaning, or nothing: then the element around it is asked.
function own(el: HTMLElement, root: HTMLElement, view: JournalView | null, step: string | undefined): Thing | undefined {
  const d = el.dataset, v = ready(view)
  // What waits on Home is what its Open leads to.
  const opens = el.matches('[data-home-needs] li') && el.querySelector<HTMLElement>('[data-open-sitting],[data-open-handback],[data-quiz-open],[data-slug],[data-open-asker],[data-home-continue]')
  if (opens) return own(opens, root, view, step)
  const entry = d.decision || d.need || d.openSitting || d.openHandback || d.evidence
  if (v && entry) {
    const asked = v.decisions.find(x => x.entry === entry)
    if (asked) return { key: `decision:${v.voyage.slug}:${entry}`, kind: 'decision', name: short(asked.question.split('\n', 1)[0]) }
    // A row carries the assignment's entry, and a record the handback's own.
    const back = handbacks(v).find(x => x.ids.includes(entry))
    if (back) return { key: `handback:${v.voyage.slug}:${back.ids[0]}`, kind: 'handback', name: 'Work on ' + back.title }
  }
  const talk = (d.ownItem === 'you' || d.ownItem === 'role') && el.closest<HTMLElement>('[data-own]')?.dataset.own
  if (talk) return { key: 'role:' + talk, kind: 'role', name: person(talk), message: d.id }
  const role = d.dutyRole || d.crewPage || d.own || d.crewRail || d.homeRole || d.openAsker
  if (role) return { key: 'role:' + role, kind: 'role', name: person(role) }
  // A step's card under Needs you is what waits there, such as its result, wherever on it the press was.
  const waits = el.matches('[data-now-card]') && el.closest<HTMLElement>('[data-need]'), asked = waits && own(waits, root, view, step)
  if (asked) return asked
  if (v && ('homeContinue' in d || 'journeyRow' in d)) return { key: 'voyage:' + v.voyage.slug, kind: 'voyage', name: v.voyage.title }
  const id = d.routeStep || d.openStep || (el.matches('article, [data-now-card]') ? d.step : undefined) || (d.view === 'step' && !el.closest('nav') ? step : undefined) || (d.result && v?.steps.find(s => s.assignment?.entry === d.result)?.id)
  if (v && id) return stepOf(v, id)
  const mission = d.railMission || d.mission
  if (mission) return { key: 'mission:' + mission, kind: 'mission', name: v?.voyages?.find(x => x.scope === 'mission:' + mission)?.missionTitle || short(wordsOf(el.querySelector('[data-row]') ?? el)) || mission }
  const slug = d.voyageRow === 'way' ? undefined : d.slug || d.quizOpen
  if (slug) return { key: 'voyage:' + slug, kind: 'voyage', name: v?.voyages?.find(x => x.slug === slug)?.title ?? (short(wordsOf(el)) || slug) }
  if (d.pageBlock) {
    const page = el.closest<HTMLElement>('[data-page-editor]'), quote = quoteOf(el)
    return page ? { ...pageOf(page), block: d.pageBlock, ...(quote ? { quote } : {}) } : undefined
  }
  if (d.pageEditor || d.page || d.draft) return pageOf(el)
  if (el.matches('nav [role=treeitem], [data-ship-tools] button')) {
    const name = short(wordsOf(el))
    if (name) return { key: 'item:' + (d.place || d.view || name), kind: 'item', name }
  }
  const is = (selector: string): boolean => el.matches(selector)
  if (is('nav')) return { key: 'part:nav', kind: 'part', name: 'Sidebar' }
  if (is('main-host > header')) return { key: 'part:header', kind: 'part', name: 'Top bar' }
  // The section with the screen's own title is the screen, not a part of it.
  if (is('main section') && el.parentElement !== main(root) && !el.querySelector('h1')) {
    const name = labelOf(el), mark = Object.keys(d)[0]
    if (name && mark) return { key: `part:${screenOf(root, view, step).key}:${mark}`, kind: 'part', name }
  }
}
export function thingAt(hit: Element, root: HTMLElement, view: JournalView | null, step: string | undefined): Thing {
  for (let el: Element | null = hit; el && el !== root; el = el.parentElement) {
    const found = el instanceof HTMLElement && own(el, root, view, step)
    if (found) return found
    // A dialog is its own thing. What lies under it is not what was pressed.
    if (el.matches('dialog')) { const name = labelOf(el) || 'Dialog'; return { key: 'part:dialog:' + name, kind: 'part', name } }
  }
  return screenOf(root, view, step)
}

// A scene takes no presses, so one on it lands on what it is drawn in.
export function sceneAt(hit: Element, x: number, y: number): Element {
  if (!hit.matches('main,section')) return hit
  return [...hit.querySelectorAll('[data-life]:not([data-life=mark],[data-life=place])')].find(el => {
    const r = el.getBoundingClientRect()
    return shown(el) && x >= r.left && x < r.right && y >= r.top && y < r.bottom
  }) ?? hit
}

// The marks an element and those around it carry, nearest first, for finding the code that drew it.
export function marksOf(hit: Element, root: HTMLElement): string[][] {
  const found: string[][] = []
  for (let el: Element | null = hit; el && el !== root && found.length < 6; el = el.parentElement) {
    const names = [...el.attributes].flatMap(({ name, value }) => name.startsWith('data-') ? [name] : name === 'id' ? ['#' + value]
      : name === 'class' ? value.split(/\s+/).filter(Boolean).map(c => '.' + c) : []).filter(s => s.length <= 80).slice(0, 24)
    if (names.length) found.push(names)
  }
  return found
}

// Where a thing is drawn now, the main part of the window before the sidebar. Nothing when it isn't.
export function find(at: Commented, root: HTMLElement, view: JournalView | null, step: string | undefined): HTMLElement | undefined {
  // Notes left before the tabs name the pages there were then.
  const key = at.key.replace(/^(part:)?screen:quiz:/, '$1screen:questions:').replace(/^(part:)?screen:review:/, '$1screen:results:')
  const [kind, ...rest] = key.split(':'), v = ready(view), id = (s: string) => CSS.escape(s)
  const pick = (selector: string) => {
    const all = [...root.querySelectorAll<HTMLElement>(selector)].filter(shown)
    return all.find(el => el.closest('main')) ?? all.find(el => el.closest('[data-beside]')) ?? all[0]
  }
  if (kind === 'step' || kind === 'decision' || kind === 'handback') {
    const [slug, which] = rest
    if (v?.voyage.slug !== slug) return
    if (kind === 'step') return (step === which ? pick('main [data-view=step]') : undefined) ??
      pick(`article[data-step="${id(which)}"],[data-now-card][data-step="${id(which)}"] > [data-now-says],[data-route-step="${id(which)}"]:not([data-duty-role]),[data-open-step="${id(which)}"]`)
    const ids = handbacks(v).find(x => x.ids.includes(which))?.ids ?? [which], any = (names: string[]) => names.flatMap(a => ids.map(x => `[data-${a}="${id(x)}"]`)).join()
    const row = pick(any(['decision', 'need', 'evidence'])) ?? pick(any(['open-sitting', 'open-handback']))
    return row?.closest<HTMLElement>('[data-home-needs] li') ?? row
  }
  if (kind === 'role') return pick(['crew-page', 'own', 'duty-role', 'home-role', 'crew-rail'].map(a => `[data-${a}="${id(rest[0])}"]`).join())
  if (kind === 'mission') return pick(`[data-mission="${id(rest[0])}"],[data-rail-mission="${id(rest[0])}"]`)
  // A way there isn't where it is drawn.
  if (kind === 'voyage') return pick((v?.voyage.slug === rest[0] ? '[data-home-continue],[data-view=overview]:not(nav *,[data-voyage-views] *),[data-journal=ready]:not([data-view]),[data-journey-row],' : '') + `button[data-slug="${id(rest[0])}"]:not([data-voyage-row=way])`)
  if (kind === 'page') {
    const page = pick(`[data-page-of="${id(rest[0])}"],[data-page-editor="${id(rest[0])}"]`)
    // Its own block, whatever it says now.
    const on = page && stoodOn(at, root)
    if (on?.lines[0]) return on.lines[0]
    if (page && at.quote && !on) {
      // The same words, or the paragraph they were added to or cut from.
      const blocks = [...page.querySelectorAll<HTMLElement>('[data-page-block]')], words = (b: Element) => quoteOf(b)
      return blocks.find(b => words(b) === at.quote) ?? blocks.find(b => words(b).includes(at.quote) || (words(b).length > 11 && at.quote.includes(words(b)))) ?? page
    }
    if (page) return page
    return pick(`[data-page="${id(rest[0])}"],[data-draft="${id(rest[0])}"]`)
  }
  if (kind === 'item') return [...root.querySelectorAll<HTMLElement>('nav [role=treeitem],[data-ship-tools] button')].filter(shown)
    .find(el => own(el, root, view, step)?.key === at.key)
  if (at.key === 'part:nav') return pick('nav')
  if (at.key === 'part:header') return pick('main-host > header')
  if (at.key.startsWith('part:dialog:')) return [...root.querySelectorAll<HTMLElement>('dialog')].filter(shown).find(el => (labelOf(el) || 'Dialog') === at.key.slice(12))
  const here = screenOf(root, view, step).key
  if (kind === 'screen') return here === key ? sectionShown(root) : undefined
  // A part is named by the screen it is on, then by its own mark.
  const cut = key.lastIndexOf(':'), mark = key.slice(cut + 1)
  if (kind === 'part' && here === key.slice(5, cut)) return pick(`main [data-${mark.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}]`)
}

const status = (s: string) => stepStatus.get(s) ?? s
// What a thing says of itself now, kept with a note so a later change can be told.
export function saying(thing: Thing, view: JournalView | null): string {
  const v = ready(view), [, slug, id] = thing.key.split(':')
  if (thing.kind !== 'step' || v?.voyage.slug !== slug) return ''
  const s = v.steps.find(x => x.id === id)
  return s ? status(s.status) : ''
}
export type Standing = { state: 'same' | 'changed' | 'gone'; said: string }
const same: Standing = { state: 'same', said: '' }
// Whether what a note is about has changed or gone. Only a whole record can say that something is gone.
export function standing(n: Commented & { kind: Kind; name: string; was: string }, root: HTMLElement, view: JournalView | null, pages?: Map<string, string>): Standing {
  const v = ready(view), [, a, b] = n.key.split(':')
  const gone = (said: string): Standing => ({ state: 'gone', said }), changed = (said: string): Standing => ({ state: 'changed', said })
  const renamed = (now: string | undefined, what: string) => now && now.trim() && short(now) !== short(n.name) ? changed(`This ${what} was “${n.name}”. It’s “${short(now)}” now.`) : same
  if (n.kind === 'page') {
    const open = root.querySelector(`[data-page-of="${CSS.escape(a)}"],[data-page-editor="${CSS.escape(a)}"]`)
    if (open && n.quote && n.blocks?.length) {
      const on = stoodOn(n, root)
      if (on?.state === 'gone') return gone(`Those words are gone. They were “${short(n.quote)}”`)
      if (on?.state === 'changed') return changed(`The words have changed. They were “${short(n.quote)}”`)
    } else if (open && n.quote && ![...open.querySelectorAll('[data-page-block]')].some(x => quoteOf(x) === n.quote)) return changed(`The words it was on have changed. They were “${short(n.quote)}”`)
    if (pages && !pages.has(a) && !open) return gone('This Page isn’t here any more.')
    return renamed(pages?.get(a), 'Page')
  }
  if (!v || v.lost || v.partial || (v.omitted && !v.reconciled)) return same
  if (n.kind === 'step' && v.voyage.slug === a) {
    const s = v.steps.find(x => x.id === b)
    if (!s) return gone('This step is no longer in the plan.')
    if (n.was && status(s.status) !== n.was) return changed(`It was “${n.was}” when you wrote this. It’s “${status(s.status)}” now.`)
    return renamed(s.title, 'step')
  }
  if (n.kind === 'decision' && v.voyage.slug === a) {
    const d = v.decisions.find(x => x.entry === b)
    // A note from before kept the reason in the name too.
    return d ? renamed(short(d.question) === short(n.name) ? d.question : d.question.split('\n', 1)[0], 'question') : changed('This question isn’t waiting any more.')
  }
  if (n.kind === 'handback' && v.voyage.slug === a)
    return handbacks(v).some(x => x.ids.includes(b)) ? same : gone('Newer work has taken its place.')
  if (n.kind === 'voyage' && v.voyages) {
    const x = v.voyages.find(x => x.slug === a)
    return x ? renamed(x.title, 'Voyage') : gone('This Voyage is no longer in the Ship.')
  }
  if (n.kind === 'mission' && v.voyages && !v.voyages.some(x => x.scope === 'mission:' + a)) return gone('This Mission is no longer in the Ship.')
  if (n.kind === 'role' && root.querySelector('[data-crew-rail]') && !root.querySelector(`[data-crew-rail="${CSS.escape(a)}"]`)) return gone('This role is no longer in the crew.')
  return same
}

const PARTS = 'button,a,summary,label,input,textarea,select,h1,h2,h3,p,li,dt,dd,pre,article,[data-now-card],img,table,[role=treeitem],[role=menuitem],[role=tab],[role=group],[data-page-block],dialog,nav,header,footer,section,aside,main,[data-life]'
// The element a press is about, smaller than its thing where it can be, and how to find it again.
export function partAt(hit: Element, root: HTMLElement): { el: Element; name: string; path: string } {
  const near = hit.closest(PARTS), el = near && near !== root && root.contains(near) ? near : hit
  const field = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.placeholder : ''
  const name = el === root ? '' : short(el.getAttribute('aria-label') || field || (el.matches('section,article,main,nav,header,footer,aside,dialog') ? labelOf(el) : wordsOf(el)))
  return { el, name, path: el === root ? '' : pathOf(el, root) }
}
// The named things an area takes in, the outermost of each. `top` is what shows at a point.
export function insideOf(root: HTMLElement, area: Box, top: (x: number, y: number) => Element): { el: Element; name: string; path: string }[] {
  const found: ReturnType<typeof partAt>[] = []
  for (const el of root.querySelectorAll(PARTS)) {
    if (found.some(x => x.el.contains(el)) || !shown(el)) continue
    const r = el.getBoundingClientRect(), left = Math.max(r.left, area.x), right = Math.min(r.right, area.x + area.width), y = Math.max(r.top, area.y), low = Math.min(r.bottom, area.y + area.height)
    if (right <= left || low <= y || (right - left) * (low - y) < .6 * r.width * r.height) continue
    // Behind a dialog, or scrolled out of its list, it is not what he sees there.
    if (!el.contains(top((left + right) / 2, (y + low) / 2))) continue
    // A row with no heading goes by its words.
    const part = partAt(el, root), name = part.name || (el.matches('article, [data-now-card]') ? short(wordsOf(el)) : '')
    if (name) found.push({ ...part, name })
  }
  return found
}
// Where an area is now. It goes with its thing, and is round what was inside once that thing has another size.
export function areaNow(el: Element, { box, around, inside }: Area, root: HTMLElement): DOMRect {
  const now = el.getBoundingClientRect()
  if (Math.abs(now.width - around.width) < 3 && Math.abs(now.height - around.height) < 3) return new DOMRect(box.x + now.x - around.x, box.y + now.y - around.y, box.width, box.height)
  const all = inside.flatMap(({ path }) => {
    let at: Element | null = null
    try { at = path ? root.querySelector(path) : null } catch { /* a path from another build */ }
    return at && shown(at) ? [at.getBoundingClientRect()] : []
  })
  if (!all.length) return now
  const x = Math.min(...all.map(r => r.left)), y = Math.min(...all.map(r => r.top))
  return new DOMRect(x, y, Math.max(...all.map(r => r.right)) - x, Math.max(...all.map(r => r.bottom)) - y)
}
// A message goes by its own name, which stays when others come before it.
export const messagePath = (id: string) => `li[data-id="${CSS.escape(id)}"]`
// The shortest way to say which element it is, from the marks the app draws it with.
function pathOf(el: Element, root: HTMLElement): string {
  const own = (x: Element) => {
    if (x instanceof HTMLElement && x.matches('[data-own] li[data-own-item][data-id]') && x.dataset.id) return messagePath(x.dataset.id)
    if (x.id && !/\d{3}/.test(x.id)) return '#' + CSS.escape(x.id)
    const mark = [...x.attributes].find(a => a.name.startsWith('data-'))
    return x.tagName.toLowerCase() + (mark ? `[${mark.name}${mark.value && mark.value.length <= 60 ? `="${CSS.escape(mark.value)}"` : ''}]` : '')
  }
  let path = ''
  for (let x: Element | null = el; x && x !== root; x = x.parentElement) {
    let step = own(x)
    const beside = [...x.parentElement!.children]
    if (beside.filter(y => y.matches(step)).length > 1) step = x.tagName.toLowerCase() + `:nth-of-type(${beside.filter(y => y.tagName === x!.tagName).indexOf(x) + 1})`
    path = path ? step + ' > ' + path : step
    if (path.length > 900) return ''
    if (root.querySelectorAll(path).length === 1) return path
  }
  return path
}
