import type { JournalView } from '../components/journal'
import { deck, type DeckPort } from './deck'
import { noting } from './notes'
import type { Mate } from './comments'
import { unfinished } from './unfinished'
import { node, press, REPORT, reporting, sidePanel, type ReportsPort } from './reports'
import { sceneAt, screenOf, thingAt, type Thing } from './things'
import type { PagesPort } from '../application/page-editor'
import type { CrewView } from '../components/crew-conversation'
import { icon, type Icon } from '../components/module-menu'
import type { OwnAbout } from '../components/own-session'
import { after, groups, openMenu, type MenuItem } from './menu'
import { asking, thingMenus } from './thing-menus'

// Text that can be written in has the Mac's own menu.
const outside = 'input,textarea,select,video,[contenteditable=true],[contenteditable=plaintext-only],[data-module-menu],dialog:is([data-panel],[data-sheet]),[data-deck],[data-note-pop]'

export type Command = { id: string; title: string; icon: Icon; keys?: string; also?: string; run(): void }

// The menu on any part of the window. An item is here only once it does what it says.
export function moduleActions(root: HTMLElement, read: () => JournalView | null, currentStep: () => string | undefined, port: {
  reports?: ReportsPort
  deck?: DeckPort
  // The page of blocks that is on screen, and the one under the pointer, with what a right-click on it offers.
  blocks?: (hit: Element) => { customize: string; add(): void; adds(at?: { x: number; y: number }): MenuItem[] } | undefined
  // Opens the sidebar's own menu.
  sidebar?: () => void
  // What another part of the app can do with what was pressed, such as pinning it.
  adds?: (hit: Element, thing: Thing) => MenuItem[]
  crew?: () => CrewView | undefined
  page?: PagesPort['read']; mate?: () => Mate | undefined
  latest?: PagesPort['latest']
  listed?: Parameters<typeof deck>[2]['listed']
  ship?: () => string
  paragraph?(line: string): string | undefined
  line?(paragraph: string): string | undefined
  message?: Parameters<typeof deck>[2]['message']
  naming?: Parameters<typeof deck>[2]['naming']
  pages?: () => Promise<Map<string, string> | undefined>
  go: (key: string) => Promise<void>
  ask?: (role: string, about: OwnAbout) => void
  items?: (page: string) => MenuItem[][]
}) {
  const all = port.reports, drafts = all && unfinished(all), report = all && reporting(root, all, drafts!, back => void feedback(back))
  const notes = all && noting(root, all, drafts!, { view: read, step: currentStep, pages: port.pages, page: port.page, go: port.go, mate: port.mate, replies: n => told(n), leaving: on => leave.setAttribute('aria-pressed', String(on)) })
  // The way in, always in sight, and beside it what the crew answered since he looked.
  const leave = press('', () => notes!.mode.start()), replies = press('', () => void feedback(leave))
  function told(n: number) {
    replies.hidden = !n
    const word = n === 1 ? ' reply' : ' replies'
    replies.innerHTML = `${icon('note')}${n}<span>${word}</span>`
    replies.setAttribute('aria-label', n + word)
  }
  if (notes) {
    leave.dataset.noteStart = ''
    leave.innerHTML = icon('note')
    leave.title = 'Leave notes (⌥⌘N)'
    leave.setAttribute('aria-label', 'Leave notes')
    leave.setAttribute('aria-pressed', 'false')
    leave.setAttribute('aria-keyshortcuts', 'Alt+Meta+N')
    replies.dataset.noteReplies = ''
    replies.title = 'New from your crew, on your notes'
    told(0)
    root.querySelector('[data-beside-toggle]')!.before(replies, leave)
  }
  const inspect = press('', () => below!.toggle(screenOf(root, read(), currentStep()), inspect))
  const below = port.deck && deck(root, port.deck, { view: read, step: currentStep, crew: () => port.crew?.(), page: port.page, pages: port.latest, listed: port.listed, ship: port.ship, paragraph: port.paragraph, line: port.line, message: port.message, naming: port.naming, notes: () => notes?.all() ?? [], go: port.go, turned: on => inspect.setAttribute('aria-pressed', String(on)) })
  if (below) {
    inspect.dataset.deckStart = ''
    inspect.innerHTML = icon('layers')
    inspect.title = 'Below Deck (⌥⌘I)'
    inspect.setAttribute('aria-label', 'Below Deck')
    inspect.setAttribute('aria-pressed', 'false')
    inspect.setAttribute('aria-keyshortcuts', 'Alt+Meta+I')
    root.querySelector('[data-beside-toggle]')!.before(inspect)
  }
  let shown: (() => void) | undefined
  all?.changed(() => void notes!.load().then(() => shown?.()))

  // His notes and his reports in one place, with what the crew answered.
  async function feedback(back?: HTMLElement) {
    if (!report || !notes) return
    const { box, title, body } = sidePanel(root, 'Notes and reports', back)
    title.focus()
    const fresh = new Set<string>()
    const draw = async () => {
      const got = await notes.load(), into = node('section')
      if (!box.isConnected) return
      const top = body.scrollTop, was = new Set([...body.querySelectorAll<HTMLElement>('li:has(> details[open])')].map(li => li.dataset.id))
      report.fill(into, got, () => void draw(), (r, row) => { row.dataset.id = r.id; return r.draft && r.type === 'issue' ? press('Finish it', () => { box.close(); void report.open(drafts!.all.get(REPORT)!.place, back) }) : notes.way(r, box, row) })
      into.querySelectorAll<HTMLElement>('li').forEach(li => { if (was.has(li.dataset.id)) li.querySelector('details')!.open = true })
      const first = !fresh.size
      for (const r of notes.unseen()) fresh.add(r.id)
      const news = [...into.querySelectorAll<HTMLElement>('li')].filter(li => fresh.has(li.dataset.id!))
      for (const li of news) li.querySelector('[data-reply]:last-of-type > small')!.append(Object.assign(document.createElement('strong'), { textContent: ' · New' }))
      body.replaceChildren(into)
      body.scrollTop = top
      if (first && news[0]) body.scrollTop += news[0].getBoundingClientRect().top - body.getBoundingClientRect().top
      if (got.state !== 'failed') notes.see(got.reports)
    }
    const mine = shown = () => void draw()
    box.addEventListener('close', () => { if (shown === mine) shown = undefined })
    await draw()
  }

  // The commands work on what the pointer is on, or else on what has the keys.
  let pointer: { x: number; y: number } | undefined
  addEventListener('pointermove', e => { pointer = { x: e.clientX, y: e.clientY } }, { capture: true, passive: true })
  document.documentElement.addEventListener('pointerleave', () => { pointer = undefined })
  addEventListener('keydown', e => { if (e.key === 'Tab' || e.key.startsWith('Arrow')) pointer = undefined }, true)
  function pointed(): Element {
    const under = pointer && document.elementsFromPoint(pointer.x, pointer.y).find(e => root.contains(e) && !e.closest('[data-note-marks],dialog,[popover],[data-deck]'))
    const held = document.activeElement
    return (under && pointer ? sceneAt(under, pointer.x, pointer.y) : undefined) ?? (held && root.contains(held) && !held.closest('dialog,[popover],[data-deck]') ? held : root)
  }
  const back = () => document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : undefined
  // The page of blocks on screen.
  const arranged = () => { const on = [...root.querySelector('main')?.children ?? []].find(x => x.checkVisibility() && port.blocks!(x)); return on && port.blocks!(on) }
  // For the Mac's menus, the keyboard and the command palette alike.
  const commands: Command[] = [
    ...(report && notes ? [
      { id: 'report', title: 'Report an issue', icon: 'flag' as const, keys: '⇧⌘R', also: 'bug problem broken wrong feedback', run: () => void report.open(notes.aim(pointed()).place, back()) },
      { id: 'note', title: 'Leave notes', icon: 'note' as const, keys: '⌥⌘N', also: 'add a note annotate comment pin feedback', run: () => notes.mode.toggle() },
      { id: 'feedback', title: 'Notes and reports', icon: 'review' as const, also: 'annotations comments issues bugs feedback list crew replies', run: () => void feedback(back()) },
    ] : []),
    ...(below ? [{ id: 'deck', title: 'Below Deck', icon: 'layers' as const, keys: '⌥⌘I', also: 'inspect records raw session tool calls logs engine health debug', run: () => below.toggle(thingAt(pointed(), root, read(), currentStep()), back()) }] : []),
    ...(port.blocks ? [{ id: 'customize', get title() { return arranged()?.customize ?? 'Customize Home' }, icon: 'grip' as const, also: 'add a block hide show move order size layout section arrange', run: () => arranged()?.add() }] : []),
    ...(port.sidebar ? [{ id: 'sidebar', title: 'Customize sidebar', icon: 'sidebar' as const, also: 'pin hide show move order section arrange how many', run: () => port.sidebar!() }] : []),
  ]

  const ask = asking({ crew: () => port.crew?.(), ask: (role, about) => port.ask?.(role, about) })
  const does = thingMenus(root, { view: read, step: currentStep, crew: () => port.crew?.(), go: port.go, ask: (role, about) => port.ask?.(role, about), page: id => port.items?.(id) ?? [] })
  // What every menu ends with: a note on the thing, what is known of it, and a report. What is only the app's comes after,
  // where no thing was pressed.
  function on(hit: Element, thing: Thing = thingAt(hit, root, read(), currentStep()), from?: HTMLElement, page = false): MenuItem[] {
    const mine = page && thing.block ? notes?.commentsOn(thing.block) ?? [] : notes?.on(thing) ?? []
    return [
      ...(notes ? [
        ...(mine.length ? [{ icon: page ? 'comment' as const : 'note' as const, name: mine.length > 1 ? `Show ${mine.length} ${page ? 'comments' : 'notes'}` : page ? 'Show comment' : 'Show note', run: () => page ? notes.showComments(mine) : notes.show(thing) }] : []),
        ...(page ? [] : [{ icon: 'plus' as const, name: mine.length ? 'Add another note' : 'Add a note', stays: true, run: () => notes.add(hit, from) }]),
      ] : []),
      ...(below ? [{ icon: 'layers' as const, name: 'Below Deck', keys: '⌥⌘I', run: () => below.open(thing, from?.checkVisibility() ? from : back()) }] : []),
      ...(report && notes ? [{ icon: 'flag' as const, name: 'Report an issue', keys: '⇧⌘R', stays: true, run: () => void report.open(notes.aim(hit).place, from) }] : []),
    ]
  }
  function show(hit: Element, at?: { x: number; y: number }) {
    const thing = thingAt(hit, root, read(), currentStep())
    const from = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement
      : hit.closest<HTMLElement>('button,summary,[tabindex]') ?? undefined
    const spot = (hit.closest('button,summary,[role=treeitem]') ?? hit).getBoundingClientRect()
    const items = groups(...does(thing), port.adds?.(hit, thing) ?? [], port.blocks?.(hit)?.adds(at) ?? [], on(hit, thing, from),
      !['screen', 'part'].includes(thing.kind) ? [] : (report && notes ? [{ icon: 'note', name: 'Leave several notes', run: () => notes.mode.start() },
        { icon: 'review', name: 'Notes and reports', ...(notes.count() ? { end: String(notes.count()) } : {}), run: () => void feedback(from) }] : []) as MenuItem[])
    // Search closes before anything that would happen behind it.
    const search = hit.closest('[data-palette]')
    if (items.length) openMenu(root, 'Actions for ' + thing.name, search ? after(() => search.dispatchEvent(new Event('leave')), items) : items, at ?? { x: spot.left, y: spot.bottom, top: spot.top }, { head: thing.kind === 'screen' ? '' : thing.message ? 'Message' : thing.name, keys: !at, back: true, from })
  }
  root.addEventListener('contextmenu', e => {
    if (!(e.target instanceof Element) || e.defaultPrevented || e.target.closest(outside)) return
    e.preventDefault()
    show(sceneAt(e.target, e.clientX, e.clientY), { x: e.clientX, y: e.clientY })
  })
  root.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.isComposing || !(e.target instanceof Element) || e.target.closest('[data-module-menu],dialog:is([data-panel],[data-sheet]),[data-deck]')) return
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      e.preventDefault()
      e.stopPropagation()
      show(e.target)
    }
  }, true)
  // Chosen from the Mac's own menu, which opened at a point the pointer has left since.
  let asked: typeof pointer
  root.addEventListener('contextmenu', e => { asked = { x: e.clientX, y: e.clientY } }, true)
  const here = (id: 'note' | 'deck') => {
    pointer = asked
    if (id === 'note') notes?.add(pointed(), back())
    else below?.open(thingAt(pointed(), root, read(), currentStep()), back())
  }
  return { commands, on, ask, here, comments: () => notes?.comments() ?? false, comment: notes?.comment, unkept: () => drafts?.unkept() ?? false, close: async () => await drafts?.close() ?? true }
}
