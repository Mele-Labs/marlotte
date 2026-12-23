import {
  changeBlock,
  insertBlock,
  newPage,
  pageParts,
  removeBlock,
  renamePage,
  pageSave,
  restorePage,
  settlePage,
  type BlockKind,
  type PageDocument,
  type PageDraft,
  type PageFound,
  type PageList,
  type PageSaid,
  type PagesPort,
  type PageVersion,
} from '../application/page-editor'
import { rove } from '../components/rail'
import { backHTML, conflictHTML, discardAsk, isGone, listTold, LOOKING, notSaved, pageRows, pageRowsHTML, pagesRailHTML, replaced, unread } from '../components/pages'
const labels: Record<BlockKind, string> = {
  paragraph: 'Paragraph',
  heading: 'Heading',
  bullet: 'Bullet',
  'to-do': 'To-do',
  quote: 'Quote',
}
const kinds = Object.keys(labels) as BlockKind[]
const element = <K extends keyof HTMLElementTagNameMap>(tag: K, label = '') => {
  const el = document.createElement(tag)
  el.textContent = label
  return el
}
const button = (name: string, run: () => void) => {
  const b = element('button', name)
  b.type = 'button'
  b.onclick = run
  return b
}

// A Page's own undo: the text before each change, with the caret on both sides of it.
// The title's key is ''.
type Place = { key: string; from: number; to: number }
type Step = { doc: PageDocument; before: Place; after: Place }
type Editing = { doc: PageDocument; past: Step[]; ahead: Step[] }
const STEPS = 500, PAUSE = 1000
// Typed at the start of a paragraph, these change its type.
const typed: Record<string, BlockKind> = { '# ': 'heading', '- ': 'bullet', '[] ': 'to-do', '> ': 'quote' }
// The same at the start of a pasted line, or as a Page is saved.
function readLine(line: string): { kind?: BlockKind; text: string; done?: boolean } {
  const [mark, , box] = /^\s*(- \[([ xX])\] |\[\] |## |[#>-] )/.exec(line) ?? []
  if (!mark) return { text: line }
  const sign = mark.trimStart()
  return { kind: box ? 'to-do' : typed[sign] ?? 'heading', text: line.slice(mark.length), done: /x/i.test(box ?? '') }
}
// The Engine's own limits, with room for what it stores beside the text.
const BLOCKS = 256, BYTES = 65536 - 512
const tooLong = (doc: PageDocument) => new TextEncoder().encode(JSON.stringify([doc.title,
  ...pageParts(doc).map((p) => ({ id: 'para_' + 'x'.repeat(26), text: p.text }))])).length > BYTES

// A title and its blocks. Every edit is one step of undo, or joins the typing before it.
// With `refused`, a paste the Engine could never save is left out whole, and that is called.
function writer(on: Editing, changed: () => void, refused?: () => void) {
  const title = element('input')
  title.placeholder = 'Untitled'
  title.setAttribute('aria-label', 'Page title')
  title.value = on.doc.title
  const body = element('div')
  let run: { key: string; kind: string; at: number; time: number } | undefined
  let composing = false
  function change(doc: PageDocument, before: Place, after: Place, joins = false) {
    if (joins && on.past.length) on.past.push({ ...on.past.pop()!, after })
    else on.past.push({ doc: on.doc, before, after })
    if (on.past.length > STEPS) on.past.shift()
    on.ahead = []
    on.doc = doc
    changed()
  }
  function step(from: Step[], to: Step[], side: 'before' | 'after') {
    const last = composing ? undefined : from.pop()
    if (!last) return
    to.push({ ...last, doc: on.doc })
    // Keys are never used twice, even for a block that undo took away.
    on.doc = { ...last.doc, next: Math.max(last.doc.next, on.doc.next) }
    title.value = on.doc.title
    render(last[side])
    changed()
  }
  const undo = () => step(on.past, on.ahead, 'before')
  const redo = () => step(on.ahead, on.past, 'after')
  // A change of structure is always its own step.
  function shape(doc: PageDocument, before: Place, after: Place) {
    change(doc, before, after)
    render(after)
  }
  function listen(field: HTMLInputElement | HTMLTextAreaElement, key: string, edit: (text: string) => PageDocument, then?: (e: InputEvent) => void) {
    const at = (): Place => ({ key, from: field.selectionStart ?? 0, to: field.selectionEnd ?? 0 })
    let before = at(), first = false
    field.addEventListener('beforeinput', (ev) => {
      const e = ev as InputEvent
      if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
        e.preventDefault()
        ;(e.inputType === 'historyUndo' ? undo : redo)()
      } else if (!composing) before = at()
    })
    // Text composed with an input method is one step, however many keys it took.
    field.addEventListener('compositionstart', () => { composing = first = true; before = at() })
    field.addEventListener('compositionend', () => { composing = false; run = undefined })
    field.addEventListener('input', (ev) => {
      const e = ev as InputEvent, kind = e.inputType, now = at()
      const joins = composing ? !first : !!run && run.key === key && run.kind === kind &&
        before.from === before.to && before.from === run.at && e.timeStamp - run.time < PAUSE
      first = false
      run = !composing && (kind === 'insertText' || kind.startsWith('deleteContent')) ? { key, kind, at: now.from, time: e.timeStamp } : undefined
      change(edit(field.value), before, now, joins)
      before = now
      if (!composing) then?.(e)
    })
  }
  // The caret goes to `at` when it is given.
  function render(at?: Place) {
    run = undefined
    body.replaceChildren()
    for (const [i, b] of on.doc.blocks.entries()) {
      const text = () => on.doc.blocks[i].text
      const place = (from: number): Place => ({ key: b.key, from, to: from })
      const line = element('div')
      line.dataset.pageBlock = b.key
      line.dataset.blockKind = labels[b.kind]
      const picker = element('select')
      picker.setAttribute('aria-label', 'Block ' + (i + 1) + ' type')
      for (const kind of kinds) picker.add(new Option(labels[kind], labels[kind]))
      picker.value = labels[b.kind]
      picker.onchange = () => shape(changeBlock(on.doc, b.key, kinds[picker.selectedIndex], text()), place(text().length), place(text().length))
      const field = element('textarea')
      field.rows = 1
      field.placeholder = b.kind === 'paragraph' ? 'Start writing…' : b.kind === 'bullet' ? 'List item' : labels[b.kind]
      field.setAttribute('aria-label', labels[b.kind] + ' ' + (i + 1))
      field.value = b.text
      listen(field, b.key, (value) => changeBlock(on.doc, b.key, b.kind, value), (e) => {
        const mark = field.value.slice(0, field.selectionStart), kind = typed[mark]
        if (b.kind === 'paragraph' && e.inputType === 'insertText' && e.data === ' ' && kind)
          shape(changeBlock(on.doc, b.key, kind, field.value.slice(mark.length)), place(mark.length), place(0))
      })
      // Pasted lines become blocks, in one step of undo. Blank ones hold no text.
      // In a list, lines go on as items only when none of them has a mark of its own.
      field.onpaste = (e) => {
        const raw = (e.clipboardData?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n')
        const { selectionStart: from, selectionEnd: to, value } = field, head = value.slice(0, from), tail = value.slice(to)
        const several = raw.includes('\n'), lines = raw.split('\n').filter((x) => x.trim()).map(readLine)
        if (composing || !(several || (!head && lines[0]?.kind))) return
        e.preventDefault()
        const rows = lines.length ? lines : [{ text: '' }]
        // After other text, a line with a mark, or one after a break, is a block of its own.
        if (head && (rows[0].kind || !raw.split('\n')[0].trim())) rows.unshift({ text: '' })
        // So is the text after a last line with a mark, which keeps its own type.
        if (tail && rows.at(-1)!.kind) rows.push({ text: '' })
        if (refused && on.doc.blocks.length + rows.length - 1 > BLOCKS) return refused()
        const last = rows.length - 1, marked = rows.some((row) => row.kind), listed = b.kind === 'to-do' || b.kind === 'bullet'
        // The block goes on where its own text does, with its tick: the one it has now, as ticking doesn't render.
        const own = !head && tail ? last : 0, ticked = on.doc.blocks[i].done
        let doc = on.doc
        rows.forEach((row, n) => {
          const joined = (!n && !!head) || (n === last && !!tail)
          const kind = row.kind ?? (joined || (!marked && (listed || n === own)) ? b.kind : 'paragraph')
          const text = (n ? '' : head) + row.text + (n === last ? tail : ''), done = joined && b.kind === 'to-do' ? ticked : !!row.done
          doc = n === own ? changeBlock(doc, b.key, kind, text, done) : insertBlock(doc, i + n, kind, text, done)
        })
        if (refused && tooLong(doc)) return refused()
        const at = rows[last].text.length + (last ? 0 : head.length)
        shape(doc, { key: b.key, from, to }, { key: doc.blocks[i + last].key, from: at, to: at })
      }
      field.onkeydown = (e) => {
        if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
        const { selectionStart: start, selectionEnd: end, value } = field
        const beside = (key: string, step: number) => body.querySelectorAll('textarea')[e.key === key ? i + step : -1]
        const up = !start && !end ? beside('ArrowUp', -1) : undefined
        const down = start === value.length ? beside('ArrowDown', 1) : undefined
        if (e.key === 'Enter') {
          e.preventDefault()
          const listed = b.kind === 'to-do' || b.kind === 'bullet', now = { key: b.key, from: start, to: end }
          // An empty item ends its list.
          if (listed && !value) return shape(changeBlock(on.doc, b.key, 'paragraph', ''), now, now)
          // The block stays with its text, and so does its tick: before that, the new one goes above.
          const above = !start && end < value.length
          const doc = insertBlock(changeBlock(on.doc, b.key, b.kind, above ? value.slice(end) : value.slice(0, start), above || start ? undefined : false), above ? i : i + 1, listed ? b.kind : 'paragraph', above ? '' : value.slice(end))
          shape(doc, now, { key: doc.blocks[i + 1].key, from: 0, to: 0 })
        } else if (e.key === 'Backspace' && !start && !end && b.kind !== 'paragraph') {
          // At its start, a block loses its mark first.
          e.preventDefault()
          shape(changeBlock(on.doc, b.key, 'paragraph', value), place(0), place(0))
        } else if (e.key === 'Backspace' && !start && !end && i) {
          // Then it joins the one before it.
          e.preventDefault()
          const last = on.doc.blocks[i - 1], from = last.text.length
          shape(removeBlock(value ? changeBlock(on.doc, last.key, last.kind, last.text + value) : on.doc, b.key), place(0), { key: last.key, from, to: from })
        } else if (up || down) {
          e.preventDefault()
          ;(up ?? down)!.focus()
        }
      }
      line.append(picker)
      if (b.kind === 'to-do') {
        const check = element('input')
        check.type = 'checkbox'
        check.checked = b.done
        check.setAttribute('aria-label', 'Completed task ' + (i + 1))
        check.onchange = () => {
          run = undefined
          change(changeBlock(on.doc, b.key, b.kind, text(), check.checked), place(text().length), place(text().length))
        }
        line.append(check)
      }
      line.append(field)
      body.append(line)
    }
    if (at) {
      const field = at.key ? [...body.children].find((x) => (x as HTMLElement).dataset.pageBlock === at.key)?.querySelector('textarea') : title
      field?.focus()
      field?.setSelectionRange(at.from, at.to)
    }
  }
  listen(title, '', (value) => renamePage(on.doc, value))
  title.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      body.querySelector('textarea')?.focus()
    }
  }
  render()
  const add = button('+ Add block', () => {
    const doc = insertBlock(on.doc, on.doc.blocks.length, 'paragraph'), last = on.doc.blocks.at(-1)
    shape(doc, last ? { key: last.key, from: last.text.length, to: last.text.length } : { key: '', from: 0, to: 0 }, { key: doc.blocks.at(-1)!.key, from: 0, to: 0 })
  })
  return { title, body, add, undo, redo }
}
// ⌘Z, or ⇧⌘Z for redo.
const undoKey = (e: KeyboardEvent) => (e.metaKey || e.ctrlKey) && !e.altKey && !e.isComposing && e.key.toLowerCase() === 'z'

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
  let steps: { undo(): void; redo(): void } | undefined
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
    const { title, body, add, ...own } = writer(page, index)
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
    area.append(body, add, copy)
    if (!sheet.open) sheet.showModal()
    if (page.doc.title) body.querySelector('textarea')?.focus()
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
  saved?: string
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
  // The host is asked to drop a draft that reads as the saved text again.
  tidying?: Promise<void>
  // The owner is discarding it, or taking the saved version.
  leaving?: boolean
  conflict?: PageVersion
}
type Back = { label: string; run: () => void }
const wording = (title: string, texts: readonly string[]) => JSON.stringify([title, texts])
const textOf = (w: Writing) => wording(w.doc.title, pageParts(w.doc).map((p) => p.text))
const dirty = (w: Writing) => w.pending || !!w.conflict || w.saved !== textOf(w)
// Safe to let go of: nothing under way, and any unsaved text is kept on this Mac.
const safe = (w: Writing) => !w.sending && (!dirty(w) || w.kept === textOf(w))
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
// the text rests before the status speaks of it, so that doesn't change on every key.
const KEEP = 1000
const KEEPING = 'Keeping a draft…'

// The owner's Pages in the main area: the list, and one Page being written. `leaving`
// puts the page shown away, or refuses.
export function attachPages(root: HTMLElement, port: PagesPort, leaving: () => Promise<boolean>) {
  const get = (s: string) => root.querySelector<HTMLElement>(s)!
  const main = get('main'), path = get('.current')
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
    const stands = (doc: PageDocument) =>
      JSON.stringify([doc.title, pageParts(doc).map((p) => [w.filed && p.key, p.id, p.text])])
    if (was?.base === w.base && stands(was.doc) === stands(w.doc))
      Object.assign(w, { doc: was.doc, past: was.past, ahead: was.ahead, saved: was.saved ?? w.saved })
    return w
  }
  let shown: Writing | undefined
  let back: Back | undefined
  let list: PageList | undefined
  let asked = 0, turn = 0
  let refreshStatus = () => {}
  let steps: { undo(): void; redo(): void } | undefined

  // Drafts are kept one at a time, in order.
  let keeping = Promise.resolve()
  let timer = 0, rest = 0
  const keep = (w: Writing) => (keeping = keeping.then(async () => {
    const text = textOf(w)
    if (w.kept !== text && (dirty(w) || w.kept !== undefined)) {
      const said = await port.keep(sent(w)).catch(() => undefined)
      if (said?.state === 'kept') {
        w.kept = text
        w.filed = true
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
  const hush = () => {
    clearTimeout(timer)
    clearTimeout(rest)
    timer = rest = 0
  }
  const soon = (w: Writing) => {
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
    hush()
    return keep(w)
  }
  // Said only when the text on disk is the text on screen.
  const onMac = (w: Writing) => (w !== shown || !rest) && w.kept === textOf(w)
  // True once every unsaved word is kept. A save under way is waited for first.
  async function flush() {
    hush()
    for (const w of [...live.values()]) {
      await w.sending
      await keep(w)
      if (safe(w) || !w.tidying) continue
      await w.tidying
      await keep(w)
    }
    return [...live.values()].every(safe)
  }

  // Called from the press itself, which is what lets the save through.
  function save(w: Writing, mine = false, fresh = false) {
    if (w.sending || w.leaving || w.old || (w.gone && !fresh)) return
    if (!mine && !w.pending) {
      if (!w.doc.title.trim()) {
        w.note = 'Add a title to save.'
        refreshStatus()
        return pane.querySelector<HTMLElement>('[aria-label="Page title"]')?.focus()
      }
      if (!dirty(w)) return
    }
    hush()
    if (w.gone) {
      w.gone = false
      w.anew = true
      settle(w, null, 0, new Map())
    }
    w.note = ''
    w.told = undefined
    w.filed = true
    w.sending = port.save(sent(w), mine).catch((): PageSaid => ({ state: 'unknown', pending: true })).then((said) => {
      w.sending = undefined
      const from = w.conflict
      if (said.state === 'saved' && said.version && said.keys) {
        const { version, keys } = said
        settle(w, version.page, version.revision, new Map(keys.map((key, i) => [key, version.paragraphs[i].id])))
        w.saved = wording(version.title, version.paragraphs.map((p) => p.text))
        w.pending = false
        w.conflict = undefined
        w.kept = undefined
        const rest = dirty(w) ? ', except what you wrote since.' : ''
        w.note = w.anew ? 'Saved as a new Page' + rest : rest ? 'Saved' + rest : from ? 'Saved. The other version is a draft on this Mac.' : ''
        w.anew = false
      } else {
        if (said.draft) settle(w, said.draft.page, said.draft.base, new Map(said.draft.parts.map((p) => [p.key, p.id])))
        w.conflict = said.state === 'conflict' ? said.current : ['unsent', 'unkept', 'stale'].includes(said.state) ? from : undefined
        w.pending = said.pending ?? w.pending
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
      // The host may have moved the draft on, so this text is kept again.
      if (dirty(w) && !w.conflict) w.kept = undefined
      if (w === shown && (from || w.conflict)) draw(true)
      void keep(w)
      if (!shown && !pane.hidden) void refresh()
    })
    refreshStatus()
  }

  function draw(focus = false) {
    if (shown) drawPage(shown, focus)
    else drawList(focus)
  }
  function statusOf(w: Writing) {
    // Trouble with the text itself is never hidden.
    const trouble = w.failed || w.old || w.pending || missed(w)
    return w.told && !w.sending ? w.told + (trouble ? ' ' + standing(w) : '') : standing(w)
  }
  function standing(w: Writing) {
    if (w.sending) return 'Saving…'
    if (w.failed) return 'Not saved, and Marlotte couldn’t keep a draft on this Mac. Copy your text before you quit.'
    if (w.old) return (w.pending ? 'Not confirmed as saved. ' : '') + 'This Engine needs an update before it can save Pages.' +
      (onMac(w) ? ' Your draft is safe on this Mac.' : '') + ' After the update, open this Page again to save.'
    if (w.pending) return (w.note || 'Not confirmed as saved.') + (onMac(w) ? ' Your text is safe on this Mac. Trying again won’t make a second copy.' : '')
    if (w.note) return w.note + (missed(w) && onMac(w) ? ' Your draft is safe on this Mac.' : '')
    if (dirty(w)) return onMac(w) ? 'Draft on this Mac' : KEEPING
    return w.page ? 'Saved' : ''
  }
  function drawPage(w: Writing, focus: boolean) {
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
    const press = button('Save', () => save(w, false, w.gone))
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
      bar.append(ask)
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
    }
    const closeAsk = () => {
      const held = ask.contains(document.activeElement)
      settleAsk()
      if (held) drop.focus()
    }
    // Escape is Keep draft, and goes no further. While the draft is going it does nothing.
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.isComposing || !ask.isConnected) return
      e.preventDefault()
      e.stopPropagation()
      if (!w.leaving) closeAsk()
    })
    let field: HTMLElement | undefined
    box.addEventListener('focusout', (e) => { if ((e.target as Element).matches('textarea,[aria-label="Page title"]')) field = e.target as HTMLElement })
    // Leaving the text keeps it at once.
    box.addEventListener('focusout', () => setTimeout(() => {
      if (timer && w === shown && !(document.hasFocus() && document.activeElement?.matches('.pages textarea, .pages [aria-label="Page title"]'))) void now(w)
    }))
    let heard = ''
    refreshStatus = () => {
      const said = statusOf(w)
      const long = !w.sending && (w.failed || w.pending || !!w.old || !!w.told || missed(w) || !!w.gone || (!!w.conflict && !!w.note))
      // While typing, a notice says less than it did but takes the same room, so the text holds still.
      if (!long || onMac(w)) status.style.minHeight = ''
      else if (status.hasAttribute('data-long')) status.style.minHeight ||= status.offsetHeight + 'px'
      if (status.textContent !== said) {
        // Nothing is read out while typing, nor the same news again after every pause.
        const quiet = said === KEEPING || (!!rest && (!w.note || w.gone) && !w.told)
        status.setAttribute('aria-live', quiet || said === heard ? 'off' : 'polite')
        if (!quiet) heard = said
        status.textContent = said
      }
      status.toggleAttribute('data-note', !w.sending && (w.failed || w.pending || !!w.old || !!w.note || !!w.told))
      status.toggleAttribute('data-long', long)
      status.toggleAttribute('data-unsaved', dirty(w) && !w.sending)
      box.dataset.pageEditor = press.dataset.pageSave = w.id
      press.textContent = w.pending ? 'Try again' : w.gone ? 'Save as a new Page' : 'Save'
      press.toggleAttribute('data-new', !!w.gone)
      if (w.gone) press.setAttribute('aria-describedby', status.id)
      else press.removeAttribute('aria-describedby')
      // With nothing to save there is no Save, and the caret goes back to the text.
      const idle = !!w.conflict || !(dirty(w) || w.sending)
      if ((w.old || (idle && !w.conflict)) && document.activeElement === press) (field ?? box.querySelector('textarea'))?.focus({ preventScroll: true })
      press.hidden = idle || !!w.old
      if (w.sending) press.setAttribute('aria-disabled', 'true')
      else press.removeAttribute('aria-disabled')
      drop.hidden = !dirty(w) || w.pending || !!w.sending || !!w.conflict
      // A draft just saved, or being saved, is no longer there to ask about.
      if (drop.hidden && ask.isConnected) {
        const held = ask.contains(document.activeElement)
        settleAsk()
        if (held) (field ?? box.querySelector('textarea'))?.focus({ preventScroll: true })
      }
    }
    const does = element('div')
    does.dataset.draftDoes = ''
    does.append(drop, press)
    bar.append(leave, status, does)
    // More presses where the button was leave focus on the answer.
    bar.addEventListener('mousedown', (e) => { if (ask.isConnected && !(e.target as Element).closest('button')) e.preventDefault() })
    box.append(bar)
    if (w.conflict) {
      const choice = element('div')
      choice.innerHTML = conflictHTML(w.id, w.doc.title, pageParts(w.doc).map((p) => p.text), w.base, w.conflict)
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
      const { title, body, add, ...own } = writer(w, () => {
        w.note = (w.gone && w.missed) || ''
        w.told = undefined
        soon(w)
        refreshStatus()
      }, () => {
        w.told = 'Nothing was pasted. This Page would be too long to save. Paste less, or split it into two Pages.'
        refreshStatus()
      })
      steps = own
      add.dataset.add = ''
      box.append(title, body, add)
      pane.replaceChildren(box)
      if (focus) (w.doc.title ? body.querySelector('textarea') ?? title : title).focus({ preventScroll: true })
    }
    refreshStatus()
  }

  // `agreed` is the revision the question offered, or true when it offered none. The host reads
  // the Page again before it drops anything; whatever it finds instead, the draft stays.
  async function discard(w: Writing, agreed: number | true, close: () => void) {
    if (w.sending || w.leaving) return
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
    if (w.sending || w.leaving) return
    w.leaving = true
    await keep(w)
    const said = await port.useSaved(sent(w)).catch(() => undefined)
    w.leaving = false
    if (said?.state === 'ok') {
      live.delete(w.id)
      if (w !== shown) return
      const next = writing(said.version)
      next.note = 'Your version is a draft on this Mac.'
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

  const blank = (doc: PageDocument) => (doc.blocks.length ? doc : insertBlock(doc, 0, 'paragraph'))
  function writing(v?: PageVersion): Writing {
    const doc = blank(v ? restorePage(v.ship, v.title, v.paragraphs.map((p) => ({ key: p.id, ...p }))) : newPage('draft'))
    const w: Writing = { id: crypto.randomUUID(), page: v?.page ?? null, base: v?.revision ?? 0, doc, past: [], ahead: [], filed: false, note: '', failed: false, pending: false }
    w.saved = textOf(w)
    return w
  }
  function show(w: Writing) {
    w.old = false
    w.told = undefined
    live.set(w.id, w)
    shown = w
    draw(true)
    main.scrollTop = 0
  }
  function putAway() {
    const w = shown
    shown = undefined
    refreshStatus = () => {}
    steps = undefined
    if (!w) return
    void now(w)
  }
  // Shows this pane, or false when the page shown must stay or something newer was opened.
  async function enter() {
    const mine = ++turn
    if (!(await leaving()) || mine !== turn) return false
    putAway()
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

  function drawRows() {
    const box = pane.querySelector<HTMLElement>('[data-page-list]')
    if (!box) return
    const held = [...live.values()].filter((w) => dirty(w) || w.sending).map((w) => ({ id: w.id, page: w.page, title: w.doc.title, pending: w.pending && !w.sending,
      note: w.sending ? 'Saving…' : w.failed ? 'Not saved' : onMac(w) ? 'Draft on this Mac' : KEEPING }))
    const rows = pageRows(list ?? { state: 'ok', drafts: [], unreadable: 0 }, held)
    const html = pageRowsHTML(rows)
    if (box.innerHTML !== html) {
      const at = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-page-list] button')?.dataset
      box.innerHTML = html
      if (at) row(at.draft, at.page)?.focus({ preventScroll: true })
    }
    box.hidden = !rows.length
    const told = listTold(list, rows.length).join(' '), said = pane.querySelector<HTMLElement>('[role=status]')!
    if (said.textContent !== told) said.textContent = told
    pane.querySelector<HTMLElement>('[data-again]')!.hidden = !list || list.state === 'unsupported' || (list.state === 'ok' && list.unreadable === 0)
  }
  const row = (draft?: string, page?: string) =>
    [...pane.querySelectorAll<HTMLElement>('[data-page-list] button')].find((b) => (draft && b.dataset.draft === draft) || (page && b.dataset.page === page))
  function drawList(focus: boolean) {
    const h1 = element('h1', 'Pages')
    h1.tabIndex = -1
    const head = element('div')
    head.dataset.pagesBar = ''
    const make = button('New Page', () => void create())
    make.dataset.newPage = ''
    head.append(h1, make)
    const said = element('p')
    said.setAttribute('role', 'status')
    const again = button('Try again', () => void refresh())
    again.dataset.again = ''
    const box = element('ul')
    box.dataset.pageList = ''
    box.onclick = (e) => {
      const at = (e.target as Element).closest<HTMLElement>('button')?.dataset
      if (at?.draft) void openDraft(at.draft)
      else if (at?.page) void openPage(at.page)
    }
    pane.replaceChildren(head, said, again, box)
    drawRows()
    if (focus) h1.focus({ preventScroll: true })
  }
  async function refresh() {
    const mine = ++asked
    await keeping
    await Promise.all([...live.values()].map((w) => w.tidying))
    const next = await port.list().catch((): PageList => ({ state: 'unavailable', drafts: [], unreadable: null }))
    // An older answer never lands on a newer one.
    if (mine !== asked) return
    list = next
    if (!shown && !pane.hidden) drawRows()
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
  async function openDraft(id: string, from?: Back) {
    const held = live.get(id), mine = turn
    const said = held ? undefined : await port.draft(id).catch(() => ({ state: 'failed' as const }))
    if (mine !== turn || !(await enter())) return
    back = from
    if (held) {
      show(held)
      return held.gone ? found(held) : undefined
    }
    if (said?.state !== 'ok') {
      draw(true)
      await refresh()
      return lost(said?.state === 'gone' ? 'That draft is gone. It was saved or discarded.' : 'Couldn’t open that draft. Try again.')
    }
    const { draft: d, pending, conflict } = said
    const doc = blank(restorePage('draft', d.title, d.parts))
    const w: Writing = { ...d, doc, past: [], ahead: [], filed: true, note: '', failed: false, pending, conflict: conflict ?? undefined }
    w.kept = textOf(w)
    show(recall(w))
  }
  // A Page with a draft on this Mac opens that draft, so there is never a second one.
  async function openPage(page: string, from?: Back) {
    const held = [...live.values()].find((w) => w.page === page && w !== shown)
    if (held) return openDraft(held.id, from)
    const mine = turn
    await keeping
    const now = await port.list().catch(() => undefined)
    const draft = now?.drafts.find((d) => d.page === page)
    if (mine !== turn) return
    if (draft) return openDraft(draft.id, from)
    const said = await port.read(page).catch(() => ({ state: 'unavailable' as const }))
    if (mine !== turn || !(await enter())) return
    back = from
    if (said.state === 'ok') return show(recall(writing(said.version)))
    draw(true)
    await refresh()
    lost('Couldn’t open that Page. Try again.')
  }
  async function create(title = '', source = '') {
    if (!(await enter())) return
    back = undefined
    const w = writing()
    if (title) w.doc = renamePage(source ? insertBlock(w.doc, 0, 'quote', source) : w.doc, title)
    show(w)
    if (title) {
      pane.querySelectorAll('textarea')[source ? 1 : 0]?.focus()
      void keep(w)
    }
  }
  // ⌘S never makes a new Page. When only that is left, it goes to the button that does, with
  // the reason in view, unless the owner has gone on writing.
  async function saveOrShow(w: Writing) {
    const text = textOf(w)
    save(w)
    await w.sending
    if (w !== shown || !w.gone || w.sending || covered() || textOf(w) !== text) return
    main.scrollTop = 0
    pane.querySelector<HTMLElement>('[data-page-save]')?.focus({ preventScroll: true })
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
    if (e.defaultPrevented || !shown || covered()) return
    if (undoKey(e)) {
      if (undo(e.shiftKey)) e.preventDefault()
    } else if (e.key.toLowerCase() === 's' && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
      e.preventDefault()
      if (!e.repeat && !shown.conflict) void saveOrShow(shown)
    }
  })
  // A press on blank space leaves the caret where it is. Under the text, it goes to the end.
  main.addEventListener('mousedown', (e) => {
    const last = steps && !covered() ? [...pane.querySelectorAll('textarea')].at(-1) : undefined
    if (!last || e.button || (e.target !== main && e.target !== pane && !(e.target as Element).matches('[data-page-editor]'))) return
    e.preventDefault()
    if (e.clientY < last.getBoundingClientRect().bottom) return
    last.focus()
    last.setSelectionRange(last.value.length, last.value.length)
  })
  // Another page shown, by any route, puts Pages away with its text kept.
  const away = new MutationObserver(() => {
    if (pane.hidden || others.every((el) => el.hidden)) return
    turn++
    putAway()
    pane.hidden = true
    pane.replaceChildren()
    link.removeAttribute('aria-current')
    rove(get('nav [role=tree]'))
  })
  for (const el of others) away.observe(el, { attributes: true, attributeFilter: ['hidden'] })
  window.addEventListener('blur', () => { if (shown && timer) void now(shown) })
  window.addEventListener('focus', () => { if (!pane.hidden && !shown) void refresh() })
  return {
    create, openPage, undo,
    // Nothing typed after the last keep can be lost to a quit.
    async close() {
      pane.inert = true
      return flush()
    },
    // A quit that stopped because a draft couldn't be kept shows that draft.
    resume() {
      pane.inert = false
      const w = [...live.values()].find((w) => w.failed)
      if (w && w !== shown) void openDraft(w.id)
    },
  }
}
