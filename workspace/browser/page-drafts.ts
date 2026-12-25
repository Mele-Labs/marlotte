import { loading } from '../components/lamp'
import {
  insertBlock,
  joinPage,
  linksTo,
  newPage,
  pageParts,
  renamePage,
  pageSave,
  restorePage,
  settlePage,
  type PageDocument,
  type PageDraft,
  type PageFound,
  type ListedPage,
  type PageList,
  type PagePlace,
  type PageSaid,
  type PagesPort,
  type PageVersion,
} from '../application/page-editor'
import { emptyPlace } from '../components/life'
import { rove } from '../components/rail'
import { follow, type Chosen, type Passage } from './passage'
import { released } from './released'
import { leadsTo } from './things'
import { element, SIGNED, tooLong, writer, type Editing, type Linked, type Place, type Step } from './page-writer'
import type { OwnOpen } from '../components/own-session'
import type { MenuItem } from './menu'
import { archivedHTML, awayHTML, backHTML, conflictHTML, wroteIt, discardAsk, isGone, listTold, LOOKING, newPageHTML, notSaved, pageRows, pageRowsHTML, pagesRailHTML, replaced, twoVersions, unread } from '../components/pages'
const button = (name: string, run: () => void) => {
  const b = element('button', name)
  b.type = 'button'
  b.onclick = run
  return b
}
// ⌘Z, or ⇧⌘Z for redo.
const undoKey = (e: KeyboardEvent) => (e.metaKey || e.ctrlKey) && !e.altKey && !e.isComposing && e.key.toLowerCase() === 'z'

// The two fields a Page is written in.
const WRITING = '[data-page-text],[aria-label="Page title"]'

type Page = Editing & { id: string; source: string }
// Without a Pages host: drafts in this window only.
export function pageDrafts(root: HTMLElement, tools: HTMLElement) {
  const sheet = element('dialog')
  sheet.dataset.pageLibrary = ''
  sheet.setAttribute('aria-label', 'Pages')
  const sidebar = element('aside'),
    area = element('section'),
    list = element('div')
  const search = element('input')
  search.type = 'search'
  search.placeholder = 'Find a page'
  search.setAttribute('aria-label', 'Find a page')
  const close = button('Close', () => sheet.close())
  const info = element('p', 'Drafts stay in this window only. Copy your work before quitting. Nothing is sent.')
  const pages: Page[] = []
  let selected: Page | undefined
  let steps: Omit<ReturnType<typeof writer>, 'title' | 'body' | 'tools'> | undefined
  sheet.addEventListener('keydown', (e) => {
    if (e.target === search || !steps || !undoKey(e)) return
    e.preventDefault()
    ;(e.shiftKey ? steps.redo : steps.undo)()
  })
  function index() {
    const q = search.value.trim().toLowerCase()
    list.replaceChildren()
    for (const page of pages) {
      if (
        q &&
        ![page.doc.title, page.source, ...page.doc.blocks.map((b) => b.text)].some((s) =>
          s.toLowerCase().includes(q),
        )
      )
        continue
      const link = button(page.doc.title || 'Untitled', () => open(page))
      if (page === selected) link.setAttribute('aria-current', 'page')
      list.append(link)
    }
    if (q && !list.childElementCount) list.textContent = 'No matching pages'
  }

  function open(page: Page) {
    selected = page
    area.dataset.localPage = page.id
    index()
    const { title, body, tools: _, ...own } = writer(page, index, { list: async () => [], open() {} })
    steps = own
    const copy = button('Select Markdown', () => {
      const text = element('textarea')
      text.readOnly = true
      text.setAttribute('aria-label', 'Markdown to copy')
      const doc = page.doc
      let parts
      try {
        parts = pageSave(doc.title.trim() ? doc : renamePage(doc, 'Untitled')).change.paragraphs
      } catch {
        parts = doc.blocks.map((b) => b.original ?? b.text)
      }
      text.value = [
        '# ' + (doc.title || 'Untitled'),
        page.source,
        ...parts.map((p) => (typeof p === 'string' ? p : p.text)),
      ]
        .filter(Boolean)
        .join('\n\n')
      steps = undefined
      area.replaceChildren(
        button('Back to page', () => open(page)),
        text,
      )
      text.rows = 12
      text.select()
    })
    area.replaceChildren(title)
    if (page.source) area.append(element('small', page.source))
    area.append(body, copy)
    if (!sheet.open) sheet.showModal()
    if (page.doc.title) own.focus()
    else title.focus()
  }
  function create(title = '', source = '') {
    search.value = ''
    const page = { id: crypto.randomUUID(), source, doc: insertBlock(newPage('draft', title), 0, 'paragraph'), past: [], ahead: [] }
    pages.unshift(page)
    open(page)
  }
  search.oninput = index
  sidebar.append(
    element('h2', 'Pages'),
    button('+ New page', () => create()),
    search,
    list,
  )
  const bar = element('header')
  bar.append(info, close)
  sheet.append(bar, sidebar, area)
  root.append(sheet)
  area.append(
    element('h2', 'Create your first page'),
    button('+ New page', () => create()),
  )
  tools.prepend(
    button('Pages', () => {
      sheet.showModal()
      search.focus()
    }),
  )
  return create
}

// One Page being written. `saved` is the text of the revision it stands on, unknown for a
// draft reopened from this Mac. `kept` is the text last kept on this Mac.
type Writing = Editing & {
  id: string
  page: string | null
  base: number
  // Where a new one was begun.
  place?: PagePlace
  saved?: string
  // That revision, once it was read here.
  ground?: PageVersion
  // The revision its draft on this Mac still stands on, after a newer one was joined into it.
  from?: number
  // Who has just changed it, for a moment.
  news?: string
  kept?: string
  // This Mac may hold a draft of it.
  filed: boolean
  // Said about the last action, until the next edit.
  note: string
  // Why nothing was pasted, discarded or taken, until the next edit.
  told?: string
  // The last failed save's note.
  missed?: string
  failed: boolean
  pending: boolean
  // The Engine can't save Pages until it is updated.
  old?: boolean
  // The Engine no longer has its Page, so its text can only be saved as a new one.
  gone?: boolean
  // It is being saved as a new Page, which is said once it is.
  anew?: boolean
  sending?: Promise<void>
  // That save is his own press, so it is spoken of.
  pressed?: boolean
  // The next save by itself, and when the words it is for were first written.
  due?: number
  since?: number
  // When the first of the words not saved yet was written.
  unsaved?: number
  // How many saves in a row have failed, and when the next may go.
  misses: number
  after: number
  // It has words from before, which only an edit or a press of Save may send.
  asks?: boolean
  // He is being asked whether to discard it.
  asking?: boolean
  // The host is asked to drop a draft that reads as the saved text again.
  tidying?: Promise<void>
  // The owner is discarding it, or taking the saved version.
  leaving?: boolean
  conflict?: PageVersion
  // The two versions are shown in place of the text.
  comparing?: boolean
  // Where he was writing when they were.
  left?: Left
}
// A place in the text, and the blocks it was among, by which it is found again in another version.
type Left = { place?: Place; blocks: PageDocument['blocks']; scroll: number }
function find({ place, blocks }: Left, doc: PageDocument): Place | undefined {
  if (!place) return
  const spot = ({ key, at }: Place['focus']) => {
    if (!key) return { key, at }
    const i = blocks.findIndex((b) => b.key === key)
    // The same block, or else the nearest that is still there, the one before first.
    for (let by = 0; by < blocks.length; by++) for (const b of by ? [blocks[i - by], blocks[i + by]] : [blocks[i]]) {
      const to = b && (doc.blocks.find((x) => x.key === b.key) ?? doc.blocks.find((x) => b.id && x.id === b.id))
      if (to) return { key: to.key, at: by ? (blocks.indexOf(b) < i ? to.text.length : 0) : Math.min(at, to.text.length) }
    }
    const to = doc.blocks[Math.min(Math.max(i, 0), doc.blocks.length - 1)]
    return { key: to.key, at: Math.min(at, to.text.length) }
  }
  return { anchor: spot(place.anchor), focus: spot(place.focus) }
}
type Back = { label: string; run: () => void }
const wording = (title: string, texts: readonly string[]) => JSON.stringify([title, texts])
const textOf = (w: Writing) => wording(w.doc.title, pageParts(w.doc).map((p) => p.text))
const dirty = (w: Writing) => w.pending || !!w.conflict || w.saved !== textOf(w)
// Its words are saved, or kept on this Mac.
const held = (w: Writing) => !dirty(w) || w.kept === textOf(w)
// Safe to let go of: nothing under way or still to come either.
const safe = (w: Writing) => !w.sending && w.due === undefined && held(w)
// The Engine takes no Page without a title, so its words wait on this Mac for one.
const untitled = (w: Writing) => !w.pending && dirty(w) && !w.doc.title.trim()
// It can be saved without asking him anything.
const ready = (w: Writing) => dirty(w) && !w.sending && !w.leaving && !w.asking && !w.old && !w.gone && !w.conflict && w.from === undefined && !untitled(w) && (w.pending || !tooLong(w.doc))
const sent = ({ id, page, base, doc }: Writing): PageDraft => ({ id, page, base, title: doc.title, parts: pageParts(doc) })
// There is no saved text to go back to, so all of it is a draft.
const markGone = (w: Writing, both = false) => {
  w.gone = true
  w.saved = undefined
  w.note = w.missed = notSaved({ state: 'refused', code: 'not_found' })
  if (both) w.note += ' Both versions are drafts on this Mac.'
}
// What is said now is why a save failed.
const missed = (w: Writing) => !!w.note && w.note === w.missed
const settle = (w: Writing, page: string | null, base: number, ids: Map<string, string | null>) => {
  const moved = w.page !== page || w.base !== base
  w.page = page
  w.base = base
  w.doc = settlePage(w.doc, ids, moved)
  // Undoing past a save gives text for the revision it now stands on.
  for (const steps of [w.past, w.ahead]) for (const s of steps) s.doc = settlePage(s.doc, ids, moved)
}
// How much undo is held for Pages put away, all together.
const HELD = 32 * 1024 * 1024
// The steps of a history that fit, nearest first, and about what they take in memory.
// Steps share most of their text, which counts once.
function fit({ doc, past, ahead }: Editing) {
  const seen = new Set<unknown>()
  const add = (thing: unknown, size: number) => (seen.has(thing) ? 0 : (seen.add(thing), size))
  const weigh = (d?: PageDocument) => !d ? 0 : d.blocks.reduce((sum, b) => sum + 8 + add(b, 100) + add(b.text, 2 * b.text.length), add(d.title, 2 * d.title.length))
  let size = weigh(doc), steps = 0
  for (; steps < Math.max(past.length, ahead.length); steps++) {
    const more = weigh(past.at(-1 - steps)?.doc) + weigh(ahead.at(-1 - steps)?.doc)
    if (size + more > HELD) break
    size += more
  }
  const near = (all: Step[]) => all.slice(Math.max(0, all.length - steps))
  return { doc, past: near(past), ahead: near(ahead), size }
}
// Typing is kept at least this often, so a crash loses no more than this. It is also how long
// the text rests before it counts as kept.
const KEEP = 1000
const KEEPING = 'Keeping a draft…'
// A Page saves by itself when the owner has stopped writing for this long, or has written for
// the longest without stopping. Each save is a version the Engine keeps for good, and the
// draft on this Mac has the words until then.
const PAUSE = 10_000, LONGEST = 120_000
// How long words may stand unsaved, with nothing known to be wrong, before he is told.
const LATE = 180_000
// After a failed save, how long until the next.
const GAPS = [5_000, 15_000, 30_000, 60_000, 120_000, 300_000]
// How long a quit waits for a save. The draft has the words, and the host the save's key.
const QUIT = 2000
// Saving tells nobody, so the Engine is asked what is new: when the window is come back to, when a
// Page is opened, when something here says a Page has changed, and this often while the window can
// be seen. It files a receipt for every question.
const LOOK = 60_000
// How soon a newer text already heard of is tried again, when he was in the middle of something.
const SOON = 1_000
// First mate is the only one but the owner who may save a Page.
const WHO = (by?: string) => by?.startsWith('agent:first-mate@') ? 'First mate' : undefined
const STOPPED = 'Marlotte has stopped saving. Copy your text before you quit.'

// The place he goes to last wins: a Page still opening doesn't, once he pressed another or went anywhere else.
// He goes there when he presses it, so a Voyage still opening from before doesn't come up either.
function lastPressed(gone: () => () => boolean) {
  let presses = 0
  return { elsewhere() { presses++ }, pressed() { const mine = ++presses, still = gone(); return () => mine === presses && still() } }
}

// The owner's Pages in the main area: the list, and one Page being written. `leaving`
// puts the page shown away, or refuses.
export function attachPages(root: HTMLElement, port: PagesPort, voyages: { list(): { slug: string; title: string }[]; open(slug: string): boolean; planOf(page: string): Promise<string[]>; gone(): () => boolean }, leaving: (wanted: () => boolean) => Promise<boolean>, heard: (pages: ListedPage[]) => void, where?: (place: PagePlace) => string, mate?: { can(): boolean; discuss(about: OwnOpen): void; more?(line: HTMLElement): MenuItem[]; comments?(): boolean; comment?(line: HTMLElement, passage: Passage, save: NonNullable<OwnOpen['save']>): void }) {
  const get = (s: string) => root.querySelector<HTMLElement>(s)!
  const main = get('main'), home = get('.private'), path = get('.current')
  const others = [get('.private'), get('.page'), ...root.querySelectorAll<HTMLElement>('section.journey, section.crew')]
  const pane = element('section')
  pane.className = 'pages'
  pane.hidden = true
  pane.setAttribute('aria-label', 'Pages')
  main.append(pane)
  // The rest of a double click, or of a held Enter, never answers a question the first press put there.
  pane.addEventListener('click', (e) => {
    if (e.detail > 1 && (e.target as Element).closest('[data-ask] button,[data-choices] button,button[data-new]')) e.stopPropagation()
  }, true)
  pane.addEventListener('keydown', (e) => {
    if (e.repeat && (e.key === 'Enter' || e.key === ' ') && (e.target as Element).matches('button')) e.preventDefault()
  })
  const link = element('li')
  link.className = 'nav'
  link.tabIndex = -1
  link.setAttribute('role', 'treeitem')
  link.dataset.shipPages = ''
  link.innerHTML = pagesRailHTML
  ;(root.querySelector('nav [data-ship-find]') ?? get('nav [data-place=home]')).after(link)

  // Every Page whose text this Mac can't be trusted with yet, and the one shown.
  const live = new Map<string, Writing>()
  // The undo of Pages put away, until the app quits. The one put away last is last.
  const histories = new Map<string, Editing & { base: number; saved?: string; size: number }>()
  function remember(w: Writing) {
    const { past, ahead, base, saved } = w
    if (!past.length && !ahead.length) return
    const id = w.page ?? w.id
    histories.delete(id)
    histories.set(id, { ...fit(w), base, saved })
    let total = [...histories.values()].reduce((sum, h) => sum + h.size, 0)
    for (const [old, h] of histories) {
      if (total <= HELD) return
      histories.delete(old)
      total -= h.size
    }
  }
  // Undo goes on only from the very text and revision it was left at.
  function recall(w: Writing) {
    const id = w.page ?? w.id, was = histories.get(id)
    histories.delete(id)
    const now = pageParts(w.doc), then = was && pageParts(was.doc)
    // A block deleted and written again as it was had no id of its own yet, and takes the saved one.
    if (was?.base === w.base && was.doc.title === w.doc.title && then!.length === now.length &&
      then!.every((p, i) => p.text === now[i].text && (p.id ?? now[i].id) === now[i].id && (!w.filed || p.key === now[i].key))) {
      Object.assign(w, { doc: was.doc, past: was.past, ahead: was.ahead, saved: was.saved ?? w.saved })
      if (w.page && then!.some((p, i) => p.id !== now[i].id)) settle(w, w.page, w.base, new Map(then!.map((p, i) => [p.key, now[i].id!])))
    }
    return w
  }
  let shown: Writing | undefined
  let back: Back | undefined
  let list: PageList | undefined
  let asked = 0, turn = 0
  const { pressed, elsewhere } = lastPressed(voyages.gone)
  let refreshStatus = () => {}
  // Who saved each version that met a draft. The version itself doesn't say, so it is asked for once.
  const writers = new Map<string, string | undefined>()
  function wrote(w: Writing): string | undefined {
    const { page, revision } = w.conflict!, key = page + ':' + revision
    const by = writers.get(key) ?? list?.pages?.find((p) => p.page === page && p.revision === revision)?.by
    if (by || writers.has(key)) return by
    writers.set(key, undefined)
    void port.read(page, revision).then((said) => {
      if (said.state !== 'ok' || !said.by) return
      writers.set(key, said.by)
      if (w !== shown || w.conflict?.page !== page || w.conflict.revision !== revision) return
      refreshStatus()
      const why = pane.querySelector('[data-why]'), who = pane.querySelector('[data-wrote]')
      if (why && who) [why.textContent, who.textContent] = [twoVersions(w.base, w.conflict, said.by), wroteIt(said.by)]
    }, () => {})
  }
  let steps: Omit<ReturnType<typeof writer>, 'title' | 'body' | 'tools'> | undefined

  // Drafts are kept one at a time, in order.
  let keeping = Promise.resolve()
  let timer = 0, rest = 0, timed: Writing | undefined
  const keep = (w: Writing) => (keeping = keeping.then(async () => {
    const text = textOf(w)
    if ((w.kept !== text || w.from !== undefined) && (dirty(w) || w.kept !== undefined)) {
      const { base } = w
      let said = await port.keep(sent(w), w.from).catch(() => undefined)
      // Something else has saved or dropped the draft of that name, so these words get their own.
      if (said?.state === 'stale' && !w.sending && !w.tidying) {
        renew(w)
        said = await port.keep(sent(w)).catch(() => undefined)
      }
      if (said?.state === 'kept') {
        w.kept = text
        w.filed = true
        // Another revision may have been joined meanwhile.
        if (w.from !== undefined) {
          w.from = w.base === base ? undefined : base
          if (w.due === undefined) again(w)
        }
      }
      w.failed = said?.state !== 'kept' && !w.sending && !w.tidying
    }
    if (!dirty(w) && w.filed && !w.sending && !w.failed) tidy(w)
    settled(w)
  }))
  // Back to the saved text: no draft is left behind, once the Engine shows it still has that
  // Page. Nothing waits for its answer, and until then the text is on this Mac.
  function tidy(w: Writing) {
    const { page, base } = w
    w.tidying ??= port.discard(w.id).catch(() => undefined).then((said) => {
      w.tidying = undefined
      if (said?.state === 'dropped') renew(w)
      // A save made meanwhile can have put the text on another Page, or a later revision.
      else if (isGone(said) && w.page === page) markGone(w)
      else if (said?.state === 'earlier' && w.page === page && w.base === base) w.saved = undefined
      // A draft that stays is the text on screen.
      else if (!dirty(w) && w.kept !== textOf(w)) w.kept = ''
      if (w.kept !== textOf(w) && (dirty(w) || w.kept !== undefined)) void keep(w)
      settled(w)
    })
  }
  // The host never takes text for a draft that was dropped, so what follows is a new one.
  function renew(w: Writing) {
    live.delete(w.id)
    w.id = crypto.randomUUID()
    w.kept = undefined
    w.from = undefined
    w.filed = false
    live.set(w.id, w)
  }
  function settled(w: Writing) {
    if (w !== shown && !w.tidying && safe(w) && live.get(w.id) === w) {
      live.delete(w.id)
      remember(w)
    }
    if (w === shown) refreshStatus()
    else if (!shown && !pane.hidden) drawRows()
  }
  // Only for the draft being typed in: another one's save leaves its words to be kept.
  const hush = (w = timed) => {
    if (w !== timed) return
    clearTimeout(timer)
    clearTimeout(rest)
    timer = rest = 0
  }
  const soon = (w: Writing) => {
    if (timed !== w) hush()
    timed = w
    timer ||= setTimeout(() => {
      timer = 0
      void keep(w)
    }, KEEP)
    clearTimeout(rest)
    rest = setTimeout(() => {
      rest = 0
      refreshStatus()
    }, KEEP)
  }
  const now = (w: Writing) => {
    hush(w)
    return keep(w)
  }
  const cancel = (w: Writing) => {
    clearTimeout(w.due)
    w.due = undefined
  }
  function arm(w: Writing, wait: number) {
    cancel(w)
    w.due = setTimeout(() => {
      w.due = undefined
      // Half a word from an input method is not one to keep.
      if (w === shown && steps?.composing()) arm(w, KEEP)
      else {
        auto(w)
        // One put away is let go of when there was nothing to send.
        if (!w.sending) void keep(w)
      }
    }, Math.max(wait, w.after - Date.now()))
  }
  // Only words not saved yet are sent, and only for a Page still held here.
  function auto(w: Writing) {
    cancel(w)
    w.since = undefined
    if (live.get(w.id) === w && ready(w)) save(w, false, false, false)
  }
  // Takes up the saves that something else stopped.
  const again = (w: Writing) => { if (ready(w) && !w.asks) arm(w, KEEP) }
  function written(w: Writing) {
    // An edit is what lets a save go by itself.
    w.asks = false
    w.since ??= Date.now()
    arm(w, Math.min(PAUSE, w.since + LONGEST - Date.now()))
  }
  // Said only when the text on disk is the text on screen.
  const onMac = (w: Writing) => (w !== shown || !rest) && w.kept === textOf(w)
  // True once every unsaved word is kept. A save under way is waited for first.
  async function flush() {
    hush()
    const late = new Promise<void>((go) => setTimeout(go, QUIT))
    await Promise.all([...live.values()].map(async (w) => {
      // A save under way may leave words written since, which get one more.
      for (let i = 0; i < 2 && w.sending; i++) {
        await Promise.race([w.sending, late])
        if (w.from === undefined) continue
        // Someone else's edit was joined into it.
        await keep(w)
        auto(w)
      }
      cancel(w)
      await keep(w)
      if (held(w) || !w.tidying) return
      await w.tidying
      await keep(w)
    }))
    return [...live.values()].every(held)
  }

  // What the owner is writing keeps the focus: no notice takes it.
  const writingNow = () => pane.contains(document.activeElement) && document.activeElement!.matches(WRITING)
  // Called from the press itself, which is what lets the save through, or not `pressed`, when
  // the host lets out only what he has just written. That one is not spoken of.
  function save(w: Writing, mine = false, fresh = false, pressed = true) {
    if (stopped) return
    if (w.sending && pressed && !w.pressed) {
      w.pressed = true
      refreshStatus()
    }
    if (w.sending || w.leaving || w.old || (w.gone && !fresh)) return
    // Its draft has to stand on the joined text first, and is then saved by itself.
    if (w.from !== undefined) return void now(w)
    if (!mine && !w.pending) {
      if (!w.doc.title.trim()) {
        w.told = 'Add a title to save.'
        refreshStatus()
        return writingNow() ? undefined : pane.querySelector<HTMLElement>('[aria-label="Page title"]')?.focus()
      }
      if (!dirty(w)) return
    }
    hush(w)
    cancel(w)
    w.since = undefined
    if (w.gone) {
      w.gone = false
      w.anew = true
      settle(w, null, 0, new Map())
    }
    if (pressed) {
      w.note = ''
      w.told = undefined
    }
    w.pressed = pressed
    w.filed = true
    const text = textOf(w)
    w.sending = port.save(sent(w), mine).catch((): PageSaid => ({ state: 'unknown', pending: true })).then((said) => {
      w.sending = undefined
      const from = w.conflict, spoken = w.pressed
      if (!pressed && said.state === 'unsent') {
        // Nothing was asked of the Engine.
        if (said.wait === undefined) w.asks = true
        else arm(w, said.wait)
        void keep(w)
        return
      }
      const failed = said.pending || ['unavailable', 'unknown', 'unkept', 'stale'].includes(said.state)
      w.after = failed ? Date.now() + GAPS[Math.min(w.misses++, GAPS.length - 1)] : (w.misses = 0)
      if (said.state === 'saved' && said.version && said.keys) {
        const { version, keys } = said
        made.set(w.id, version.page)
        settle(w, version.page, version.revision, new Map(keys.map((key, i) => [key, version.paragraphs[i].id])))
        w.saved = wording(version.title, version.paragraphs.map((p) => p.text))
        w.ground = version
        own.set(version.page, version.revision)
        w.pending = false
        w.conflict = undefined
        w.kept = undefined
        w.unsaved = undefined
        w.asks = false
        const rest = spoken && dirty(w) ? ', except what you wrote since.' : ''
        w.note = w.anew ? 'Saved as a new Page' + rest : rest ? 'Saved' + rest : from ? 'Saved. The other version is a draft on this Mac.' : ''
        w.anew = false
      } else {
        if (said.draft) settle(w, said.draft.page, said.draft.base, new Map(said.draft.parts.map((p) => [p.key, p.id])))
        // The desktop gives what the two began from only when they join.
        w.conflict = said.state === 'conflict' ? (said.from && !from ? undefined : said.current) : ['unsent', 'unkept', 'stale'].includes(said.state) ? from : undefined
        w.pending = said.pending ?? w.pending
        if (said.state === 'conflict' && said.current && said.by) writers.set(said.current.page + ':' + said.current.revision, said.by)
        w.note = w.missed = said.state === 'conflict' ? '' : notSaved(said)
        w.old = said.state === 'unsupported'
        w.gone = false
        // The version shown is a draft by now, so the owner is told why they are asked again.
        if (from && said.state === 'conflict' && said.current) w.note = replaced(from, said.current)
        if (w.page && isGone(said)) markGone(w, !!from)
        // It was to be a new Page, and its own came back.
        if (w.anew && w.page) {
          w.anew = false
          w.note = w.missed = 'Not saved. The Engine has this Page again, so you can save to it.'
        }
      }
      // Someone saved it first. What they changed elsewhere in it is joined with his, which then goes out.
      if (said.from && said.current && !from) {
        if ((w === shown || textOf(w) === text) && joined(w, said.from, said.current, said.by)) return void now(w)
        // He has gone on, or is in the middle of something. His words are sent again as they are then.
        return void arm(w, SOON)
      }
      // The host may have moved the draft on, so this text is kept again.
      if (dirty(w) && !w.conflict) w.kept = undefined
      const asks = !stopped && !!w.conflict && !from && spoken && !writingNow()
      w.comparing = !!w.conflict && (asks || w.comparing)
      if (w === shown && (from || asks)) draw(true)
      if (ready(w)) {
        if (failed) arm(w, 0)
        else if (said.state === 'saved') w === shown && !pane.inert ? written(w) : auto(w)
      }
      void keep(w)
      if (!shown && !pane.hidden) void refresh()
    })
    refreshStatus()
  }

  function draw(focus = false) {
    if (shown) drawPage(shown, focus)
    else drawList(focus)
  }
  // Nothing saved or kept since is on this Mac, whatever was answered at the time.
  let stopped = false
  function statusOf(w: Writing) {
    if (stopped) return STOPPED
    // Trouble with the text itself is never hidden.
    const also = w.failed || w.old || w.pending || missed(w)
    return w.told && !busy(w) ? w.told + (also ? ' ' + standing(w) : '') : standing(w)
  }
  const over = (w: Writing) => dirty(w) && tooLong(w.doc)
  // A save by itself changes nothing on screen until it is answered.
  const busy = (w: Writing) => !!w.sending && !!w.pressed
  // Something stands between his words and the Engine that waiting won't settle, or hasn't yet.
  const trouble = (w: Writing) => w.failed || w.pending || !!w.old || missed(w) || !!w.gone || !!w.conflict || over(w)
  const asks = (w: Writing) => dirty(w) && !!w.asks && onMac(w) && !untitled(w) && !trouble(w)
  const late = (w: Writing) => w.unsaved !== undefined && Date.now() - w.unsaved >= LATE
  function standing(w: Writing) {
    if (busy(w)) return 'Saving…'
    if (w.failed) return 'Not saved, and Marlotte couldn’t keep a draft on this Mac. Copy your text before you quit.'
    if (w.old) return (w.pending ? 'Not confirmed as saved. ' : '') + 'This Engine needs an update before it can save Pages.' +
      (onMac(w) ? ' Your draft is safe on this Mac.' : '') + ' After the update, open this Page again to save.'
    if (w.pending) return (w.note || 'Not confirmed as saved.') + (onMac(w) ? ' Your text is safe on this Mac. Trying again won’t make a second copy.' : '')
    if (w.conflict && steps) return 'Not saved. ' + twoVersions(w.base, w.conflict, wrote(w)) + (onMac(w) ? ' Your draft is safe on this Mac.' : '')
    if (w.note) return w.note + (missed(w) && onMac(w) ? ' Your draft is safe on this Mac.' : '')
    if (over(w)) return 'This Page is too long to save. Shorten it or split it in two.' + (onMac(w) ? ' Your draft is safe on this Mac.' : '')
    if (asks(w)) return 'Draft on this Mac. Press Save to save this Page.'
    if (w.news) return w.news
    // Words on their way to the Engine are not spoken of, unless they are long about it.
    if (dirty(w)) return untitled(w) ? 'Add a title to save.' : !trouble(w) && !late(w) ? '' : (late(w) ? 'Not saved yet.' : '') + (onMac(w) ? (late(w) ? ' ' : '') + 'Draft on this Mac' : '')
    return w.page ? 'Saved' : ''
  }
  // The Voyages whose plan is explained here, each a way to it. The way back may already be one.
  const plans = element('span')
  plans.dataset.planOf = ''
  function planned() {
    const page = shown?.page
    if (plans.dataset.planOf !== (page ?? '')) plans.replaceChildren()
    plans.dataset.planOf = page ?? ''
    if (page) void voyages.planOf(page).catch((): string[] => []).then((slugs) => {
      if (shown?.page !== page) return
      const found = voyages.list().filter((v) => slugs.includes(v.slug) && v.title !== back?.label)
      const ways = found.map((v) => leadsTo(button('Plan for ' + v.title, () => voyages.open(v.slug)), v.slug))
      if (ways.map((b) => b.outerHTML).join() !== [...plans.children].map((b) => b.outerHTML).join()) plans.replaceChildren(...ways)
    })
  }
  function drawPage(w: Writing, focus: boolean) {
    const compared = !!w.conflict && !!w.comparing
    if (compared && steps) w.left = { place: steps.where(), blocks: w.doc.blocks, scroll: main.scrollTop }
    steps = undefined
    const box = element('div')
    const bar = element('div')
    bar.dataset.pagesBar = ''
    const home = back ?? { label: 'Pages', run: () => void visit() }
    const leave = button('', home.run)
    leave.dataset.back = ''
    leave.innerHTML = backHTML(home.label)
    const status = element('p')
    status.setAttribute('role', 'status')
    status.id = 'page-status'
    const press = button('Save', () => {
      if (!w.conflict) return save(w, false, w.gone)
      w.comparing = true
      draw(true)
    })
    // Nothing is chosen, and the text is as it was left.
    const resume = button('Keep writing', () => {
      if (w.sending || w.leaving) return
      w.comparing = false
      draw(true)
    })
    // Asked first, on a line of its own. The button's place stays empty until it is answered,
    // so nothing is ever under the press that asked.
    const drop = button('Discard draft', () => {
      const mine = ++looking
      w.told = undefined
      refreshStatus()
      const put = (said?: PageFound) => {
        question.textContent = discardAsk(said, w.base)
        agreed = said?.state === 'ok' ? said.version.revision : true
        out.style.visibility = ''
      }
      drop.style.visibility = 'hidden'
      w.asking = true
      ;(status.hasAttribute('data-long') && steps ? state : bar).append(ask)
      stay.focus()
      if (!w.page || w.gone) return put()
      question.textContent = LOOKING
      out.style.visibility = 'hidden'
      void port.read(w.page).catch((): PageFound => ({ state: 'unavailable' })).then((said) => {
        // An answer to a question since closed says nothing.
        if (mine !== looking || !ask.isConnected) return
        if (isGone(said)) markGone(w)
        put(said)
        refreshStatus()
      })
    })
    drop.dataset.discardDraft = ''
    let looking = 0, agreed: number | true = true
    const question = element('span')
    question.id = 'discard-question'
    question.setAttribute('aria-live', 'polite')
    const stay = button('Keep draft', () => { if (!w.leaving) closeAsk() })
    const out = button('Discard', () => {
      if (w.leaving) return
      if (agreed !== true) question.textContent = 'Going back…'
      for (const b of [stay, out]) b.setAttribute('aria-disabled', 'true')
      void discard(w, agreed, closeAsk)
    })
    stay.setAttribute('aria-describedby', 'discard-question')
    const ask = element('div')
    ask.dataset.ask = ''
    const answers = element('div')
    answers.append(stay, out)
    ask.append(question, answers)
    const settleAsk = () => {
      drop.style.visibility = ''
      for (const b of [stay, out]) b.removeAttribute('aria-disabled')
      ask.remove()
      w.asking = false
      again(w)
    }
    const closeAsk = () => {
      const held = ask.contains(document.activeElement)
      settleAsk()
      if (held) drop.focus()
    }
    // Escape is Keep draft, and goes no further. While the draft is going it does nothing.
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.isComposing || !(compared || ask.isConnected)) return
      e.preventDefault()
      e.stopPropagation()
      if (compared) resume.click()
      else if (!w.leaving) closeAsk()
    })
    let field: HTMLElement | undefined
    const write = () => (field?.matches('textarea') ? field.focus({ preventScroll: true }) : steps?.focus(0, true))
    box.addEventListener('focusout', (e) => { if ((e.target as Element).matches(WRITING)) field = e.target as HTMLElement })
    // Leaving the text keeps it at once.
    box.addEventListener('focusout', () => setTimeout(() => {
      if (timer && w === shown && !(document.hasFocus() && document.activeElement?.matches(WRITING))) void now(w)
    }))
    let heard = ''
    let overdue = 0
    refreshStatus = () => {
      clearTimeout(overdue)
      w.unsaved = dirty(w) ? w.unsaved ?? Date.now() : undefined
      if (w.unsaved !== undefined && !late(w)) overdue = setTimeout(() => { if (w === shown) refreshStatus() }, w.unsaved + LATE - Date.now())
      // Whether this Mac has every word not saved yet.
      box.dataset.draft = !dirty(w) ? '' : onMac(w) ? 'kept' : 'keeping'
      const said = statusOf(w)
      const calm = !status.hasAttribute('data-note') && heard !== 'Saving…'
      // A press of Save leaves the button where it is until it is answered.
      const long = stopped || (busy(w) ? status.hasAttribute('data-long') : asks(w) || w.failed || w.pending || !!w.old || !!w.told || missed(w) || !!w.gone || (!!w.conflict && (!!steps || !!w.note)) || over(w))
      if (status.textContent !== said) {
        // Nothing is read out while typing, nor the same news again after every pause.
        // Nor that a Page is a draft and then saved, over and over, as it is written.
        const quiet = !stopped && (!said || (calm && !long && !w.note && !w.told && !busy(w)) || (!!rest && (!w.note || w.gone) && !w.told)) && said !== w.news
        status.setAttribute('aria-live', quiet || said === heard ? 'off' : 'polite')
        if (!quiet) heard = said
        status.textContent = said
      }
      status.toggleAttribute('data-note', stopped || !busy(w) && (w.failed || w.pending || !!w.old || !!w.note || !!w.told || (!!w.conflict && !!steps) || over(w)))
      status.toggleAttribute('data-long', long)
      status.toggleAttribute('data-stopped', stopped)
      // A draft on its way to the Engine needs nothing from him. One that can't get there does.
      const needs = !stopped && dirty(w) && !busy(w) && (trouble(w) || asks(w))
      status.toggleAttribute('data-unsaved', needs)
      status.toggleAttribute('data-trouble', needs && trouble(w))
      box.dataset.pageEditor = press.dataset.pageSave = w.id
      box.dataset.pageOf = w.page ?? ''
      box.dataset.page = w.page + ':' + w.base
      const put = awayHTML(w.page && list?.pages?.find((p) => p.page === w.page && p.archived) ? w.page : '')
      if (away.innerHTML !== put) away.innerHTML = put
      steps?.name()
      press.textContent = w.pending ? 'Try again' : w.conflict ? 'Compare versions' : w.gone ? 'Save as a new Page' : 'Save'
      press.toggleAttribute('data-new', !!w.gone || !!w.conflict)
      press.classList.toggle('primary', !!w.conflict && !w.pending)
      if (w.gone || w.conflict) press.setAttribute('aria-describedby', status.id)
      else press.removeAttribute('aria-describedby')
      // With nothing to save there is no Save, and the caret goes back to the text.
      const idle = stopped || (!!w.conflict && !steps) || !(dirty(w) || w.sending)
      // A press of Save stays under his hand until it is answered.
      const holds = document.activeElement === press, off = idle || !!w.old || !(needs || (busy(w) && holds))
      if (off && holds && (stopped || !w.conflict)) write()
      press.hidden = off
      if (busy(w)) press.setAttribute('aria-disabled', 'true')
      else press.removeAttribute('aria-disabled')
      drop.hidden = stopped || !(needs || untitled(w)) || w.pending || !!w.sending || !!w.conflict
      // A draft just saved, or being saved, is no longer there to ask about.
      if (drop.hidden && ask.isConnected) {
        const held = ask.contains(document.activeElement)
        settleAsk()
        if (held) write()
      }
    }
    // One he put away says so while it is open, with the way back.
    const away = element('span')
    away.dataset.pageAway = ''
    const does = element('div')
    does.dataset.draftDoes = ''
    does.append(...(compared ? [resume] : [drop, press]))
    const state = element('div')
    state.dataset.pageState = ''
    state.append(status, does)
    bar.append(leave, away, plans)
    planned()
    if (compared) bar.append(state)
    // More presses where the button was leave focus on the answer.
    for (const el of [bar, state]) el.addEventListener('mousedown', (e) => { if (ask.isConnected && !(e.target as Element).closest('button')) e.preventDefault() })
    box.append(bar)
    if (compared && w.conflict) {
      const choice = element('div')
      choice.innerHTML = conflictHTML(w.id, w.doc.title, pageParts(w.doc).map((p) => p.text), w.base, w.conflict, wrote(w))
      choice.querySelector<HTMLButtonElement>('[data-page-save]')!.onclick = () => save(w, true)
      choice.querySelector<HTMLButtonElement>('[data-use-saved]')!.onclick = () => void takeSaved(w)
      // Down the Page a place at a time, in your draft and then in the saved version.
      const [, saved] = choice.querySelectorAll('article'), mine = (el: Element) => !saved.contains(el)
      const passages = [...choice.querySelectorAll<HTMLElement>('[data-differs]')].sort((a, b) => Number(a.dataset.differs) - Number(b.dataset.differs) || Number(mine(b)) - Number(mine(a)))
      let at = -1
      for (const step of choice.querySelectorAll<HTMLButtonElement>('[data-step]')) step.onclick = () => {
        passages[at]?.removeAttribute('data-current')
        at = at < 0 && step.dataset.step === '-1' ? passages.length - 1 : (at + Number(step.dataset.step) + passages.length) % passages.length
        const passage = passages[at]
        passage.dataset.current = ''
        passage.scrollIntoView({ block: 'start' })
        const text = element('span', ': ' + [...passage.children].slice(1).map((x) => x.textContent).join(' '))
        text.className = 'visually-hidden'
        choice.querySelector('[data-place-said]')!.replaceChildren(`Place ${passage.dataset.differs} of ${passages.at(-1)!.dataset.differs}, ${mine(passage) ? 'your draft' : w.conflict!.revision < w.base ? 'older version' : 'saved version'}`, text)
      }
      // One difference in view as this opens needs no steps. Once shown they stay, so none goes from under a hand.
      const stepping = [...choice.querySelectorAll<HTMLElement>('[data-step]')]
      const watch = new ResizeObserver(() => {
        const top = main.getBoundingClientRect().top - main.scrollTop
        const away = choice.isConnected && passages.some((x) => x.getBoundingClientRect().bottom - top > main.clientHeight)
        if (away) for (const step of stepping) step.hidden = false
        if (away || !choice.isConnected) watch.disconnect()
      })
      if (stepping.some((step) => step.hidden)) watch.observe(main)
      box.append(choice)
      pane.replaceChildren(box)
      if (focus) {
        // The text may have been scrolled far down.
        main.scrollTop = 0
        choice.querySelector<HTMLElement>('h1')!.focus({ preventScroll: true })
      }
    } else {
      const { title, body, tools, ...own } = writer(w, () => {
        w.note = (w.gone && w.missed) || ''
        w.told = undefined
        written(w)
        soon(w)
        refreshStatus()
      }, { list: linked, open: (href) => void followLink(w, href) }, () => {
        w.told = 'Nothing was pasted. This Page would be too long to save. Paste less, or split it into two Pages.'
        refreshStatus()
      }, mate && { discuss: { can: mate.can, start: (passage) => mate.discuss(discussed(w, passage)) }, more: mate.more, comment: mate.comment && { can: () => !!mate.comments?.(), start: (passage) => commented(w, body, passage) } })
      steps = own
      // After the text, where a notice stands at the foot of the view.
      const foot = element('div')
      foot.append(state)
      box.append(title, body, tools, foot)
      pane.replaceChildren(box)
      const { left } = w
      w.left = undefined
      const place = left && find(left, w.doc)
      if (left) main.scrollTop = left.scroll
      if (focus && place) {
        own.select(place, true)
        own.reveal()
      } else if (focus) w.doc.title ? own.focus(0, true) : title.focus({ preventScroll: true })
    }
    refreshStatus()
  }

  // `agreed` is the revision the question offered, or true when it offered none. The host reads
  // the Page again before it drops anything; whatever it finds instead, the draft stays.
  async function discard(w: Writing, agreed: number | true, close: () => void) {
    if (stopped || w.sending || w.leaving) return
    w.leaving = true
    hush()
    const text = textOf(w)
    await keeping
    let said = w.filed || agreed === true ? await port.discard(w.id, agreed).catch(() => undefined) : undefined
    const dropped = said?.state === 'dropped'
    // Text this Mac never kept has no draft to drop, and its Page is read all the same.
    if (agreed !== true && (!w.filed || (said?.state === 'dropped' && !said.version))) {
      const read = await port.read(w.page!).catch((): PageFound => ({ state: 'unavailable' }))
      said = read.state !== 'ok' ? read : { state: read.version.revision < w.base && read.version.revision !== agreed ? 'earlier' : 'dropped', version: read.version }
    }
    w.leaving = false
    // Words written since the press are not what was discarded.
    const changed = textOf(w) !== text
    if (!changed && (said?.state === 'dropped' || (agreed === true && !w.filed))) {
      live.delete(w.id)
      if (w !== shown) return
      shown = undefined
      if (said?.state === 'dropped' && said.version) return show(recall(writing(said.version)))
      return visit()
    }
    if (dropped) renew(w)
    if (isGone(said)) markGone(w)
    else if (!changed) {
      if (!said || said.state === 'held' || said.state === 'failed') w.note = 'Couldn’t discard this draft. Try again.'
      else if (said.state !== 'dropped') w.told = said.state === 'earlier' ? 'The Engine now has an older version of this Page.' : unread(said.state)
    }
    await keep(w)
    if (w.told && onMac(w)) w.told += ' Your draft is safe on this Mac.'
    if (w !== shown) return
    close()
    refreshStatus()
  }
  async function takeSaved(w: Writing) {
    if (stopped || w.sending || w.leaving) return
    w.leaving = true
    await keep(w)
    const said = await port.useSaved(sent(w)).catch(() => undefined)
    w.leaving = false
    if (said?.state === 'ok') {
      live.delete(w.id)
      if (w !== shown) return
      const next = writing(said.version)
      next.note = 'Your version is a draft on this Mac.'
      next.left = w.left
      return show(next)
    }
    if (said?.state === 'earlier') {
      w.note = replaced(w.conflict!, said.version)
      w.conflict = said.version
    } else if (isGone(said)) {
      w.conflict = undefined
      markGone(w, true)
    } else {
      if (!said || said.state === 'failed') w.note = 'Couldn’t keep your draft on this Mac, so nothing changed. Try again.'
      else w.told = unread(said.state) + ' Nothing changed.' + (said.state === 'unsupported' ? '' : ' Try again.')
      return void (w === shown && refreshStatus())
    }
    if (w === shown) draw(true)
  }

  // Puts what someone else saved into the text he has open, or leaves all as it was and says no.
  function joined(w: Writing, ground: PageVersion, theirs: PageVersion, by: string | undefined): boolean {
    if (w === shown && (!steps || steps.busy())) return false
    const clean = !dirty(w), made = new Map<string, PageDocument['blocks'][number]>()
    // A draft that reads as the saved text is on its way out, and it goes first.
    if (clean && (w.filed || w.kept !== undefined)) return false
    const now = joinPage(ground, w.doc, theirs, made)
    if (!now || (tooLong(now.doc) && !(clean || tooLong(w.doc)))) return false
    // Undo takes back only what he did, so each step has their words in it too. It ends where that can't be.
    const history = (all: Step[]) => {
      const kept: Step[] = []
      for (const step of [...all].reverse()) {
        const doc = joinPage(ground, step.doc, theirs, made)?.doc
        if (!doc) break
        kept.unshift({ ...step, doc })
      }
      return kept
    }
    const { blocks } = w.doc, next = { doc: now.doc, past: history(w.past), ahead: history(w.ahead) }
    w.from ??= w.base
    w.base = theirs.revision
    w.saved = wording(theirs.title, theirs.paragraphs.map((p) => p.text))
    w.ground = theirs
    w.conflict = undefined
    w.comparing = false
    w.kept = undefined
    w.note = ''
    if (w === shown && steps) steps.takeIn(next, (place) => find({ place, blocks, scroll: 0 }, next.doc.blocks.length ? next.doc : blank(next.doc))!)
    else Object.assign(w, next)
    // Nothing of his is on this Mac to stand on it, and what he writes next is a new draft.
    if (!dirty(w) && !w.filed) renew(w)
    if (w === shown && steps && (now.changed.length || now.retitled || blocks.length !== now.doc.blocks.length)) {
      const who = WHO(by)
      steps.sign(now.changed, who ?? 'Changed elsewhere')
      const news = w.news = who ? who + ' changed this Page' : 'This Page was changed elsewhere'
      setTimeout(() => {
        if (w.news !== news) return
        w.news = undefined
        if (w === shown) refreshStatus()
      }, SIGNED)
    }
    if (w === shown) {
      refreshStatus()
      port.joined(sent(w))
    }
    return true
  }

  // Every saved Page as last heard of, whether or not the list of them was ever opened.
  let lastHeard: ListedPage[] | undefined
  // The newest revision of each Page heard of, and who has just saved one, for a moment.
  let known: Map<string, number> | undefined
  // The newest saved from here, which an answer on its way may not have yet.
  const own = new Map<string, number>()
  const news = new Map<string, string>()
  let looking = 0, looked = 0, asking = false, more = false, later = 0
  const seen = () => !stopped && document.visibilityState === 'visible'
  function pace() {
    clearTimeout(looking)
    if (seen()) looking = setTimeout(() => void look(), Math.max(0, looked + LOOK - Date.now()))
  }
  async function look() {
    // An answer on its way may be from before what this is asked for.
    if (asking) return void (more = true)
    asking = true
    do {
      more = false
      const said = await port.latest().catch(() => undefined)
      await released()
      looked = Date.now()
      if (said?.state === 'ok' && !stopped) {
        await hear(said.pages).catch(() => {})
        void takeUp()
      }
    } while (more)
    asking = false
    pace()
  }
  // Something in the app knows that a Page was saved. One answer covers the open Page and every list.
  function changed() {
    if (seen()) return void look()
    looked = 0
  }
  async function hear(pages: ListedPage[]) {
    const before = known, now = new Map(pages.map((p) => [p.page, p.revision]))
    known = now
    // Where one belongs can change with no new revision.
    if (list?.state === 'ok') list = { ...list, pages }
    lastHeard = pages
    heard(pages)
    // The first Page of the Voyage shown, just written by First mate, takes the place of the empty one under it.
    if (beneath && !beneath.page && shown && !shown.page && !dirty(shown) && !pane.contains(document.activeElement) && pages.some((p) => inVoyage(p, beneath!.voyage))) {
      const at = beneath
      lift()
      void under(at)
    }
    if (!shown && !pane.hidden) drawRows()
    const mine = (p: ListedPage) => p.by === 'person:owner' && [...live.values()].some((w) => w.sending)
    const fresh = before ? pages.filter((p) => p.revision > Math.max(before.get(p.page) ?? 0, own.get(p.page) ?? 0) && !mine(p)) : []
    if (fresh.length || (before && [...before.keys()].some((page) => !now.has(page)))) {
      for (const p of fresh) {
        const who = WHO(p.by) ?? (p.by ? 'Changed elsewhere' : 'Changed')
        news.set(p.page, who)
        setTimeout(() => {
          if (news.get(p.page) === who) news.delete(p.page)
          signRows()
        }, SIGNED)
      }
      signRows()
    }
    await catchUp()
  }
  // Takes what is newer into the open Page, now or as soon as he is done with what he is doing.
  async function catchUp() {
    clearTimeout(later)
    const w = shown
    if (stopped || !w?.page || w.conflict || (known?.get(w.page) ?? 0) <= w.base) return
    if (!still(w) || !(await takeIn(w, w.page, w.base))) later = setTimeout(() => void catchUp().catch(() => {}), SOON)
  }
  // Nothing else is under way with it.
  const still = (w: Writing) => w === shown && !w.sending && !w.leaving && !w.asking && !w.pending && !w.conflict && !w.old && !w.gone && !w.tidying && !w.comparing && !pane.inert && !!steps && !steps.busy() &&
    // A draft that reads as the saved text is on its way out, and it goes first.
    (dirty(w) || (!w.filed && w.kept === undefined))
  // False when he went on meanwhile, and it is to be tried again.
  async function takeIn(w: Writing, page: string, base: number) {
    const said = await port.read(page)
    if (said.state !== 'ok' || said.version.revision <= base) return true
    let { ground } = w
    if (ground?.revision !== base) {
      const from = await port.read(page, base)
      ground = from.state === 'ok' ? from.version : undefined
    }
    // He may have gone on, saved it or left it while these were read.
    if (!ground) return true
    if (!still(w) || w.page !== page || w.base !== base) return false
    // Where both changed one block, the next save finds that out, and he chooses.
    if (joined(w, ground, said.version, said.by)) void keep(w)
    return true
  }
  // The rows of Pages just saved by someone else, wherever they are listed.
  function signRows() {
    for (const el of root.querySelectorAll<HTMLElement>('[data-by-row]')) if (!news.has(el.dataset.page ?? '')) {
      delete el.dataset.byRow
    }
    for (const [page, who] of news) for (const el of root.querySelectorAll<HTMLElement>(`[data-page="${CSS.escape(page)}"]`)) el.dataset.byRow = who
    // The way to them all says it only for a Page with no row of its own, or one folded away. The sidebar may be closed.
    const listed = (page: string) => { const row = root.querySelector(`nav [data-rail-page][data-page="${CSS.escape(page)}"]`); return !!row && !row.closest('[aria-expanded=false]') }
    const first = [...news].find(([page]) => page !== shown?.page && !listed(page))
    if (first && (pane.hidden || shown)) link.dataset.byRow = first[1]
    else delete link.dataset.byRow
  }
  document.addEventListener('visibilitychange', pace)
  void look()

  const blank = (doc: PageDocument) => (doc.blocks.length ? doc : insertBlock(doc, 0, 'paragraph'))
  function writing(v?: PageVersion): Writing {
    const doc = blank(v ? restorePage(v.ship, v.title, v.paragraphs.map((p) => ({ key: p.id, ...p }))) : newPage('draft'))
    const w: Writing = { id: crypto.randomUUID(), page: v?.page ?? null, base: v?.revision ?? 0, doc, past: [], ahead: [], filed: false, note: '', failed: false, pending: false, misses: 0, after: 0 }
    w.saved = textOf(w)
    w.ground = v
    return w
  }
  // `still` leaves the focus and the scroll where they are.
  function show(w: Writing, still = false) {
    w.old = false
    w.told = undefined
    w.comparing = false
    live.set(w.id, w)
    shown = w
    if (!w.left && !still) main.scrollTop = 0
    draw(!still)
    // Words from before that never got there.
    again(w)
    void catchUp().catch(() => {})
  }
  function putAway() {
    const w = shown
    shown = undefined
    refreshStatus = () => {}
    steps = undefined
    if (!w) return
    w.left = undefined
    w.asking = false
    // At once, unless the last save failed and the next is waiting its turn.
    if (w.misses && ready(w)) arm(w, 0)
    else auto(w)
    void now(w)
  }
  // Shows this pane, or false when the page shown must stay or something newer was opened.
  async function enter(wanted = pressed()) {
    const mine = ++turn
    if (!(await leaving(() => mine === turn && wanted())) || mine !== turn) return false
    putAway()
    beneath = undefined
    delete pane.dataset.under
    pane.style.minHeight = ''
    pane.hidden = false
    for (const el of others) el.hidden = true
    path.removeAttribute('data-word')
    path.textContent = 'Pages'
    get('[data-crumb]').hidden = get('[data-crumb-gap]').hidden = true
    for (const el of root.querySelectorAll('[data-place],[data-link],nav [role=treeitem][aria-current]')) el.removeAttribute('aria-current')
    link.setAttribute('aria-current', 'page')
    rove(get('nav [role=tree]'))
    return true
  }

  // Pages save themselves, so a row says Draft only of one that couldn't be, or waits for his Save.
  const unsaved = () => [...live.values()].filter((w) => dirty(w) || w.sending).map((w) => ({ id: w.id, page: w.page, title: w.doc.title,
    pending: w.pending && !w.sending, place: w.place, trouble: stopped || trouble(w) || !!asks(w), note: w.failed ? 'Not saved' : undefined }))
  function drawRows() {
    const box = pane.querySelector<HTMLElement>('[data-page-list]')
    if (!box) return
    const all = pageRows(list ?? { state: 'ok', drafts: [], unreadable: 0 }, unsaved()), rows = all.filter((r) => !r.archived), put = all.filter((r) => r.archived)
    const html = pageRowsHTML(rows, where)
    const away = pane.querySelector<HTMLDetailsElement>('[data-archived]')!, kept = put.length ? archivedHTML(put, where) : ''
    if (away.innerHTML !== kept) {
      const held = away.contains(document.activeElement)
      away.innerHTML = kept
      if (held) (away.querySelector('summary') ?? pane.querySelector<HTMLElement>('h1'))!.focus({ preventScroll: true })
    }
    away.hidden = !put.length
    if (box.innerHTML !== html) {
      const at = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-page-list] button')?.dataset
      box.innerHTML = html
      if (at) row(at.draft, at.page)?.focus({ preventScroll: true })
    }
    signRows()
    box.hidden = !rows.length
    pane.querySelector<HTMLElement>('.life')!.hidden = !!rows.length || list?.state !== 'ok'
    pane.querySelector<HTMLElement>('[data-lamp-load]')!.hidden = !!list || stopped
    const told = stopped ? STOPPED : listTold(list, all.length).join(' '), said = pane.querySelector<HTMLElement>('[role=status]')!
    if (said.textContent !== told) said.textContent = told
    said.toggleAttribute('data-stopped', stopped)
    pane.querySelector<HTMLElement>('[data-again]')!.hidden = !list || list.state === 'unsupported' || (list.state === 'ok' && list.unreadable === 0)
  }
  const row = (draft?: string, page?: string) =>
    [...pane.querySelectorAll<HTMLElement>('[data-page-list] button')].find((b) => (draft && b.dataset.draft === draft) || (page && b.dataset.page === page))
  function drawList(focus: boolean) {
    const h1 = element('h1', 'Pages')
    h1.tabIndex = -1
    const head = element('div')
    head.dataset.pagesBar = ''
    const make = button('', () => void create())
    make.dataset.newPage = ''
    make.innerHTML = newPageHTML
    head.append(h1, make)
    const said = element('p')
    said.setAttribute('role', 'status')
    const again = button('Try again', () => void refresh())
    again.dataset.again = ''
    const box = element('ul')
    box.dataset.pageList = ''
    const away = element('details')
    away.dataset.archived = ''
    box.onclick = away.onclick = (e) => {
      const at = (e.target as Element).closest<HTMLElement>('button')?.dataset
      if (at?.draft) void openDraft(at.draft)
      else if (at?.page) void openPage(at.page)
    }
    pane.replaceChildren(head, said, again, box, away)
    said.insertAdjacentHTML('beforebegin', emptyPlace('pages') + loading())
    drawRows()
    if (focus) h1.focus({ preventScroll: true })
  }
  async function refresh() {
    const mine = ++asked
    await keeping
    await Promise.all([...live.values()].map((w) => w.tidying))
    const next = await port.list().catch((): PageList => ({ state: 'unavailable', drafts: [], unreadable: null }))
    await released()
    // An older answer never lands on a newer one.
    if (mine !== asked) return
    list = next
    if (!shown && !pane.hidden) drawRows()
    else if (shown) refreshStatus()
    await listed(next)
  }
  // The list says what is new as well as asking for that alone would.
  async function listed(next?: PageList) {
    if (next?.state !== 'ok' || !next.pages) return
    looked = Date.now()
    pace()
    await hear(next.pages)
  }
  // The list, with focus on the row just left when there is one.
  async function visit() {
    const from = shown
    if (!(await enter())) return
    back = undefined
    draw(true)
    main.scrollTop = 0
    await refresh()
    if (from && !shown && document.activeElement === pane.querySelector('h1')) row(from.id, from.page ?? undefined)?.focus()
  }
  function lost(text: string) {
    const said = pane.querySelector<HTMLElement>('[role=status]')
    if (!shown && said) said.textContent = text
  }
  // A Page that was gone may be back by the time its text is opened again.
  async function found(w: Writing) {
    const { page } = w
    if ((await port.read(page!).catch(() => undefined))?.state !== 'ok' || !w.gone || w.page !== page) return
    w.gone = false
    w.note = ''
    if (w === shown) refreshStatus()
  }
  // The Page each draft was saved as.
  const made = new Map<string, string>()
  function drafted({ draft: d, pending, conflict, his }: Extract<Awaited<ReturnType<PagesPort['draft']>>, { state: 'ok' }>): Writing {
    const doc = blank(restorePage('draft', d.title, d.parts))
    const w: Writing = { ...d, doc, past: [], ahead: [], filed: true, note: '', failed: false, pending, misses: 0, after: 0, conflict: conflict ?? undefined, asks: !his }
    w.kept = textOf(w)
    return w
  }
  // What he wrote before the app last closed goes out by itself, once the Engine answers.
  let waiting = true
  async function takeUp() {
    if (!waiting || stopped || pane.inert) return
    const now = await port.list().catch(() => undefined)
    if (now?.state !== 'ok' || !waiting) return
    waiting = false
    for (const d of now.drafts) {
      const busy = () => live.has(d.id) || (d.page !== null && [...live.values()].some((w) => w.page === d.page))
      if (!d.his || d.conflict || !d.title.trim() || busy()) continue
      const said = await port.draft(d.id).catch(() => undefined)
      // He may have opened it meanwhile, and then it goes from there.
      if (said?.state !== 'ok' || !said.his || said.conflict || busy() || stopped || pane.inert) continue
      const w = drafted(said)
      live.set(w.id, w)
      auto(w)
      await w.sending
      if (!w.sending) settled(w)
      // The Engine has gone again. That one is tried again by itself, and the rest after the next answer.
      if (w.misses) {
        waiting = true
        break
      }
    }
  }
  async function openDraft(id: string, from?: Back, wanted = pressed()): Promise<void> {
    let held = live.get(id)
    const said = held ? undefined : await port.draft(id).catch(() => ({ state: 'failed' as const }))
    // A row can outlast its draft: one just saved opens as its Page.
    if (!wanted()) return
    if (said?.state === 'gone' && made.has(id)) return openPage(made.get(id)!, from, wanted)
    if (!(await enter(wanted))) return
    back = from
    held ??= live.get(id)
    if (held) {
      show(held)
      void look()
      return held.gone ? found(held) : undefined
    }
    if (said?.state !== 'ok') {
      draw(true)
      await refresh()
      return lost(said?.state === 'gone' ? 'That draft is gone. It was saved or discarded.' : 'Couldn’t open that draft. Try again.')
    }
    show(recall(drafted(said)))
    void look()
  }
  // A Page with a draft on this Mac opens that draft, so there is never a second one.
  async function openPage(page: string, from?: Back, wanted = pressed()): Promise<void> {
    const held = [...live.values()].find((w) => w.page === page && w !== shown)
    if (held) return openDraft(held.id, from, wanted)
    await keeping
    const now = await port.list().catch(() => undefined)
    const draft = now?.drafts.find((d) => d.page === page)
    if (!wanted()) return
    if (draft) return openDraft(draft.id, from, wanted)
    const said = await port.read(page).catch(() => ({ state: 'unavailable' as const }))
    if (!wanted() || !(await enter(wanted))) return
    back = from
    if (said.state === 'ok') {
      show(recall(writing(said.version)))
      return listed(now)
    }
    draw(true)
    await refresh()
    lost('Couldn’t open that Page. Try again.')
  }
  // What a link can go to in Marlotte.
  async function linked(): Promise<Linked[]> {
    const said = await port.list().catch(() => undefined)
    return [...(said?.pages ?? []).filter((p) => !p.archived).map((p) => ({ href: 'marlotte:page/' + p.page, name: p.title, what: 'Page' })),
      ...voyages.list().map((v) => ({ href: 'marlotte:voyage/' + v.slug, name: v.title, what: 'Voyage' }))]
  }
  async function followLink(w: Writing, href: string) {
    const own = linksTo(href), name = w.doc.title.trim() || 'Untitled', was = back
    if (own && own.id === w.page) return
    if (own?.kind === 'page') return openPage(own.id, { label: name, run: () => void (w.page ? openPage(w.page, was) : openDraft(w.id, was)) })
    if (own ? voyages.open(own.id) : await port.follow(href).catch(() => false)) return
    w.told = own ? 'That Voyage isn’t in Marlotte any more.' : 'Couldn’t open that link.'
    if (w === shown) refreshStatus()
  }
  // In a Mission or a Voyage it belongs there from the start, and leads back to it.
  async function create(title = '', source = '', at?: PagePlace, from?: Back) {
    if (!(await enter())) return
    back = from
    const w = writing()
    if (at && at.kind !== 'ship') {
      // Unless this Mac kept that, it begins in the Ship and says so by where it is listed.
      if ((await port.place?.(w.id, at).catch(() => undefined))?.state === 'kept') w.place = at
    }
    if (title) w.doc = renamePage(source ? insertBlock(w.doc, 0, 'quote', source) : w.doc, title)
    show(w)
    if (title) {
      // These words came with the press that made the Page, and not from his hands.
      w.asks = true
      steps?.focus(source ? 1 : 0)
      void keep(w)
    }
  }
  link.onclick = () => void visit()
  const covered = () => !!root.querySelector('dialog[open]') || !!pane.closest('[inert]')
  // The Page shown takes ⌘Z, unless the caret is in some other text field.
  function undo(again: boolean) {
    const at = document.activeElement
    if (!steps || covered() || (at && !pane.contains(at) && at.matches('input,textarea,[contenteditable]'))) return false
    ;(again ? steps.redo : steps.undo)()
    return true
  }
  // Wherever the focus is, while a Page is open and nothing covers it.
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || !shown || covered() || (beneath && !pane.contains(document.activeElement))) return
    if (undoKey(e)) {
      if (undo(e.shiftKey)) e.preventDefault()
    } else if (e.key.toLowerCase() === 's' && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
      e.preventDefault()
      // It never makes a new Page, nor chooses between two versions.
      if (!e.repeat && !shown.conflict) save(shown)
    }
  })
  // A press on blank space leaves the caret where it is. Under the text, it goes to the end.
  main.addEventListener('mousedown', (e) => {
    const text = steps && !covered() ? pane.querySelector('[data-page-text]') : undefined
    if (!text || e.button || (e.target !== main && e.target !== pane && !(e.target as Element).matches('[data-page-editor]'))) return
    e.preventDefault()
    if (e.clientY >= text.lastElementChild!.getBoundingClientRect().bottom) steps!.end()
  })
  // Another page shown, by any route, puts Pages away with its text kept.
  const away = new MutationObserver(() => {
    if (pane.hidden || (beneath ? !get('section.journey').hidden : others.every((el) => el.hidden))) return
    if (beneath) lift()
    else putOff()
  })
  function putOff() {
    turn++
    elsewhere()
    lift()
  }
  // What is under a Voyage goes, and a Page being opened meanwhile still opens.
  function lift() {
    laid++
    putAway()
    beneath = undefined
    delete pane.dataset.under
    pane.style.minHeight = ''
    pane.hidden = true
    pane.replaceChildren()
    link.removeAttribute('aria-current')
    rove(get('nav [role=tree]'))
  }
  // A Voyage's text, written in place under the Voyage: the Page its plan names, or until there is one, the
  // first of its own Pages, or a new one that is made with the first words. Nothing that is being read moves for it,
  // and one with words of his own stays until he leaves the Voyage or closes the app. It is among the Voyage’s Pages after that.
  let beneath: { voyage: string; title: string; page?: string } | undefined
  let laid = 0
  const inVoyage = (p: { place?: PagePlace; archived?: boolean }, voyage: string) => p.place?.kind === 'voyage' && p.place.id === voyage && !p.archived
  async function under(at?: { voyage: string; title: string; page?: string }) {
    if (!at) return void (beneath && lift())
    if (beneath?.voyage === at.voyage) {
      if (beneath.page === at.page || pane.contains(document.activeElement)) return
      // His own turned out to be the plan's.
      if (shown?.page && shown.page === at.page) { beneath = at; pane.dataset.under = 'plan'; return }
      if (shown && !beneath.page && (shown.page || dirty(shown))) return
    }
    // The Page they came from goes at once, not when this one has been read.
    if (beneath || !pane.hidden) lift()
    const mine = ++laid, opened = turn, here: PagePlace = { kind: 'voyage', id: at.voyage }, belongs = (p: { place?: PagePlace; archived?: boolean }) => inVoyage(p, at.voyage)
    beneath = at
    await keeping
    const all = await port.list().catch(() => undefined), page = at.page ?? all?.pages?.filter(belongs).map((p) => p.page).sort()[0] // ids sort by when each was made
    const kept = all?.drafts.find((d) => page ? d.page === page : !d.page && belongs(d))
    let w = [...live.values()].find((w) => page ? w.page === page : !w.page && w.place && belongs(w))
    if (!w && kept) {
      const said = await port.draft(kept.id).catch(() => undefined)
      if (said?.state === 'ok') w = recall(drafted(said))
    } else if (!w && page) {
      const said = await port.read(page).catch(() => undefined)
      if (said?.state === 'ok') w = recall(writing(said.version))
    } else if (!w && all?.state === 'ok' && all.places) {
      w = writing()
      if ((await port.place?.(w.id, here).catch(() => undefined))?.state !== 'kept') w = undefined
      else {
        w.place = here
        w.doc = renamePage(w.doc, at.title)
        w.saved = textOf(w)
      }
    }
    if (mine !== laid || opened !== turn) return
    // Without one, the Voyage still has the way to its Pages.
    if (!w || get('section.journey').hidden) return void (beneath = undefined)
    back = undefined
    pane.dataset.under = at.page ? 'plan' : 'own'
    pane.toggleAttribute('data-same-title', w.doc.title.trim() === at.title.trim())
    pane.hidden = false
    show(w, true)
  }
  for (const el of others) away.observe(el, { attributes: true, attributeFilter: ['hidden'] })
  window.addEventListener('blur', () => { if (shown && timer) void now(shown) })
  window.addEventListener('focus', () => void (!pane.hidden && !shown ? refresh() : look()))
  // A Page as First mate is told of it. `save` is for the press of Send.
  function opened(w: Writing): OwnOpen & { save: NonNullable<OwnOpen['save']> } {
    const about = () => ({ kind: 'Page' as const, id: w.page ?? '', name: w.doc.title.trim() || (w.page ? 'Untitled' : 'New Page') })
    return { ...about(), key: w.id, async save() {
      // The Engine takes no Page without a title. This is the one the tag showed.
      if (!w.page && !w.doc.title.trim()) {
        w.doc = renamePage(w.doc, about().name)
        // In the field that is there: the preload lets out only what his own editor shows.
        const field = w === shown && pane.querySelector<HTMLTextAreaElement>('[aria-label="Page title"]')
        if (field) field.value = w.doc.title
      }
      const { saved } = w
      // A save under way may leave words written since, which get one more.
      for (let i = 0; i < 2 && dirty(w); i++) {
        if (ready(w)) save(w, false, false, false)
        await w.sending
      }
      return { about: w.page ? about() : undefined, behind: dirty(w) && (w.saved === saved || trouble(w) || !!w.asks) }
    } }
  }
  // A passage of it, read again each time it is asked for: the words as they are now, with the ids and the
  // revision they are in. Unsaved words are in none, so they go without one. The save gives new blocks their ids.
  function selected(from: Writing, { text, keys, words, at }: Passage): OwnOpen {
    // It may have been put away and opened again since.
    const its = () => live.get(from.id) ?? [...live.values()].find((w) => from.page && w.page === from.page) ?? from
    const ids = new Map<string, string>()
    let chosen: Chosen = { keys, words: !!words, start: at?.[0] ?? 0, end: at?.[1] ?? 0 }, seen = from.doc, now = text, all: PageDocument['blocks'] = []
    function look() {
      const w = its(), { doc } = w
      if (doc === seen && all.length) return w
      // Opened again, its blocks have new keys and the same ids.
      const again = new Map(chosen.keys.flatMap((k) => { const b = !doc.blocks.some((b) => b.key === k) && ids.has(k) && doc.blocks.find((b) => b.id === ids.get(k)); return b ? [[k, b.key] as const] : [] }))
      if (again.size) {
        seen = { ...seen, blocks: seen.blocks.map((b) => ({ ...b, key: again.get(b.key) ?? b.key })) }
        chosen = { ...chosen, keys: chosen.keys.map((k) => again.get(k) ?? k) }
      }
      chosen = follow(chosen, seen, doc)
      seen = doc
      all = doc.blocks.filter((b) => chosen.keys.includes(b.key))
      for (const b of all) if (b.id) ids.set(b.key, b.id)
      now = chosen.words ? all.map((b) => b.text.slice(b.key === chosen.keys[0] ? chosen.start : 0, b.key === chosen.keys.at(-1) ? chosen.end : undefined)).join('\n') : pageParts({ ...doc, blocks: all }).map((x) => x.text).join('\n')
      return w
    }
    const passage = () => {
      const w = look()
      return now.trim() ? { text: now, blocks: all.flatMap((b) => b.id ?? []), ...(chosen.words ? { words: true as const } : {}), ...(dirty(w) ? { behind: true as const } : w.base ? { revision: w.base } : {}) } : undefined
    }
    look()
    return {
      kind: 'Page', key: from.id,
      get id() { return opened(its()).id },
      get name() { return opened(its()).name },
      get passage() { const p = passage(); return p && { ...p, count: all.length } },
      get gone() { return !passage() },
      async save() {
        const { about, behind } = await opened(its()).save(), p = passage()
        return { about: about && { ...about, ...(p ? { passage: p } : {}) }, behind }
      },
    }
  }
  function commented(w: Writing, body: HTMLElement, passage: Passage) {
    const line = body.querySelector<HTMLElement>(`[data-page-block="${CSS.escape(passage.keys[0])}"]`)
    if (line) mate!.comment!(line, passage, selected(w, passage).save!)
  }
  function discussed(w: Writing, passage: Passage) {
    const about = selected(w, passage)
    // First mate reads it from the Engine, so what is written there is saved now, and kept with its revision.
    if (dirty(w)) void about.save!()
    return about
  }
  return {
    create, openPage: (page: string, from?: Back) => openPage(page, from), openDraft: (id: string, from?: Back) => openDraft(id, from), undo, changed, refresh, planned, under,
    // Puts the caret at a paragraph of the Page on screen, and brings it into view.
    goTo(paragraph: string) {
      const key = shown?.doc.blocks.find((b) => b.id === paragraph)?.key
      if (!key || !steps || covered()) return
      steps.select({ anchor: { key, at: 0 }, focus: { key, at: 0 } }, true)
      steps.reveal()
    },
    // The Page on screen, and every one whose words aren't all saved.
    // What is written under a Voyage is there to read, so the lists beside it leave it out.
    beneath: () => (beneath && !pane.hidden && shown ? shown.page ?? shown.id : undefined),
    at: () => beneath ? undefined : shown && { id: shown.id, page: shown.page }, held: unsaved,
    // A line of it by the Engine's own name for its paragraph, and the other way round. A line not saved yet has none.
    paragraph: (key: string) => shown?.doc.blocks.find((b) => b.key === key)?.id ?? undefined,
    line: (paragraph: string) => shown?.doc.blocks.find((b) => b.id === paragraph)?.key,
    // The Page shown. `save` is for the press of Send beside it.
    open: () => (pane.hidden || beneath || !shown ? undefined : opened(shown)),
    asks: () => !!steps && !covered() && steps.asks(), comments: () => !!steps && !covered() && steps.comments(),
    // The saved Pages as they were last heard of.
    listed: () => lastHeard,
    turns: () => (steps && !covered() ? steps.turns() : []),
    menu(id: string) {
      if (id === 'lost') this.lost()
      else if (steps && !covered()) id === 'discuss' ? steps.ask() : id === 'comment' ? steps.comment() : steps.turn(id.slice('turn:'.length))
    },
    // Nothing typed after the last keep can be lost to a quit.
    async close() {
      for (const w of [...live.values()]) auto(w)
      pane.inert = true
      return (await flush()) && !stopped
    },
    unkept: () => stopped || [...live.values()].some((w) => w.failed),
    lost() {
      stopped = true
      // There is no version left to choose, only his text to copy.
      if (shown?.comparing) {
        shown.comparing = false
        draw(true)
      } else if (shown) refreshStatus()
      else if (!pane.hidden) drawRows()
    },
    // A quit that stopped because a draft couldn't be kept shows that draft.
    resume() {
      pane.inert = false
      for (const w of live.values()) again(w)
      const w = [...live.values()].find((w) => w.failed)
      if (w && w !== shown) void openDraft(w.id)
    },
  }
}
