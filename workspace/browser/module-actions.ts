import type { JournalView } from '../components/journal'
import { deck, type DeckPort } from './deck'
import { noting } from './notes'
import { unfinished } from './unfinished'
import { node, press, REPORT, reporting, sidePanel, type ReportsPort } from './reports'
import { sceneAt, thingAt } from './things'
import type { PagesPort } from '../application/page-editor'
import type { CrewView } from '../components/crew-conversation'
import { icon, type Icon } from '../components/module-menu'

// Text that can be written in has the Mac's own menu.
const outside = 'input,textarea,select,video,[contenteditable=true],[contenteditable=plaintext-only],[data-module-menu],dialog[data-panel],[data-deck],[data-note-pop]'

export type Command = { id: string; title: string; icon: Icon; keys?: string; also?: string; run(): void }

// The menu on any part of the window. An item is here only once it does what it says.
export function moduleActions(root: HTMLElement, read: () => JournalView | null, currentStep: () => string | undefined, port: {
  reports?: ReportsPort
  deck?: DeckPort
  // The page of blocks that is on screen, and the one under the pointer.
  blocks?: (hit: Element) => { customize: string; adds?: string; name?: string; add(at?: { x: number; y: number }): void; change?(at?: { x: number; y: number }): void } | undefined
  // Opens the sidebar's own menu, and what pinning a thing there is called now.
  sidebar?: () => void
  pin?: (key: string) => [name: string, run: () => void] | undefined
  crew?: () => CrewView | undefined
  page?: PagesPort['read']
  pages?: () => Promise<Map<string, string> | undefined>
  go: (key: string) => Promise<void>
}) {
  const all = port.reports, drafts = all && unfinished(all), report = all && reporting(root, all, drafts!, back => void feedback(back))
  const notes = all && noting(root, all, drafts!, { view: read, step: currentStep, pages: port.pages, go: port.go, replies: n => told(n), leaving: on => leave.setAttribute('aria-pressed', String(on)) })
  // The way in, always in sight, and beside it what the crew answered since he looked.
  const leave = press('', () => notes!.mode.start()), replies = press('', () => void feedback(leave))
  function told(n: number) {
    replies.hidden = !n
    const word = n === 1 ? ' reply' : ' replies'
    replies.replaceChildren(String(n), node('span', word))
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
  const below = port.deck && deck(root, port.deck, { view: read, step: currentStep, crew: port.crew ?? (() => undefined), page: port.page })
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

  function show(hit: Element, at?: { x: number; y: number }) {
    const thing = thingAt(hit, root, read(), currentStep())
    const from = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement
      : hit.closest<HTMLElement>('button,summary,[tabindex]') ?? undefined
    const spot = (hit.closest('button,summary,[role=treeitem]') ?? hit).getBoundingClientRect()
    const box = document.createElement('dialog')
    box.dataset.moduleMenu = ''
    box.tabIndex = -1
    const list = document.createElement('div')
    list.setAttribute('role', 'menu')
    list.setAttribute('aria-label', 'Actions for ' + thing.name)
    const close = () => {
      box.close()
      box.remove()
      if (from?.isConnected) from.focus({ preventScroll: true })
    }
    const item = (name: string, mark: Icon, run: () => void, end = '') => {
      const b = document.createElement('button')
      b.type = 'button'
      b.setAttribute('role', 'menuitem')
      b.tabIndex = -1
      b.innerHTML = icon(mark) + '<span></span>'
      b.querySelector('span')!.textContent = name
      if (end) b.append(Object.assign(document.createElement('small'), { textContent: end }))
      b.onclick = () => { close(); run() }
      // One choice at a time, whether the pointer or the arrows made it.
      b.onpointermove = e => { if (e.pointerType === 'mouse' && document.activeElement !== b) b.focus({ preventScroll: true, focusVisible: false } as FocusOptions) }
      b.onpointerleave = () => box.focus({ preventScroll: true })
      list.append(b)
    }
    if (thing.kind !== 'screen') {
      const heading = document.createElement('p')
      heading.textContent = thing.name
      heading.setAttribute('aria-hidden', 'true')
      box.append(heading)
    }
    const divide = () => list.append(document.createElement('hr'))
    if (report && notes) {
      const mine = notes.on(thing)
      if (mine.length) item(mine.length > 1 ? `Show ${mine.length} notes` : 'Show note', 'note', () => notes.show(thing))
      item(mine.length ? 'Add another note' : 'Add a note', 'plus', () => notes.add(hit, from))
      item('Leave several notes', 'note', () => notes.mode.start(), '⌥⌘N')
      divide()
      item('Report an issue', 'flag', () => void report.open(notes.aim(hit).place, from), '⇧⌘R')
      item('Notes and reports', 'review', () => void feedback(from), notes.count() ? String(notes.count()) : '')
    }
    const block = port.blocks?.(hit), pin = port.pin?.(thing.key)
    if (pin) { if (notes) divide(); item(pin[0], 'pin', pin[1]) }
    if (block) {
      if (notes || pin) divide()
      if (block.change) item(`Move or size “${block.name}”`, 'grip', () => block.change!(at))
      if (block.adds) item(block.adds, 'sidebar', () => block.add(at))
      else item('Add a block', 'plus', () => block.add(at))
    }
    if (below) { if (notes) divide(); item('Below Deck', 'layers', () => below.open(thing, from), '⌥⌘I') }
    box.append(list)

    box.oncancel = e => { e.preventDefault(); close() }
    const beyond = (e: MouseEvent) => {
      const r = box.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    box.onpointerdown = e => { if (e.button === 0 && beyond(e)) close() }
    // Another right-click elsewhere moves the menu there, as on any Mac.
    box.oncontextmenu = e => {
      e.preventDefault()
      e.stopPropagation()
      if (!beyond(e)) return
      close()
      const next = document.elementFromPoint(e.clientX, e.clientY)
      if (next && root.contains(next) && !next.closest(outside)) show(sceneAt(next, e.clientX, e.clientY), { x: e.clientX, y: e.clientY })
    }
    box.onkeydown = e => {
      if (e.key === 'Tab') { e.preventDefault(); return close() }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
      e.preventDefault()
      const all = [...list.querySelectorAll('button')], i = all.indexOf(document.activeElement as HTMLButtonElement), last = all.length - 1
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? last : e.key === 'ArrowDown' ? (i === last ? 0 : i + 1) : i <= 0 ? last : i - 1
      all[to].focus({ focusVisible: true } as FocusOptions)
    }
    root.append(box)
    box.showModal()
    // Opened by the pointer, nothing is chosen yet.
    if (at) box.focus({ preventScroll: true })
    else list.querySelector('button')!.focus({ focusVisible: true } as FocusOptions)
    const r = box.getBoundingClientRect(), { x, y } = at ?? { x: spot.left, y: spot.bottom }
    box.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'
    box.style.top = Math.max(8, y + r.height > innerHeight - 8 ? (at ? y : spot.top) - r.height : y) + 'px'
  }
  root.addEventListener('contextmenu', e => {
    if (!(e.target instanceof Element) || e.defaultPrevented || e.target.closest(outside)) return
    e.preventDefault()
    show(sceneAt(e.target, e.clientX, e.clientY), { x: e.clientX, y: e.clientY })
  })
  root.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.isComposing || !(e.target instanceof Element) || e.target.closest('[data-module-menu],dialog[data-panel],[data-deck]')) return
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      e.preventDefault()
      e.stopPropagation()
      show(e.target)
    }
  }, true)
  return { commands, unkept: () => drafts?.unkept() ?? false, close: async () => await drafts?.close() ?? true }
}
