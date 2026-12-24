import type { Preferences } from '../application/preferences'
import { catalog, chord, commands, free, operations, type Edit, type Id, type Scalar, type Scope } from '../model/preferences'
import { noticeRows } from './attention'
import { attention } from '../application/attention'
import { english, type Word } from '../model/words'
import { escape as e, icon, emblem, portrait } from '../design/ui'
import { ages, answers, fixed, rooms, rows, say, sections, worded, type Kept, type Row, type Section } from './settings-list'
import { find } from './settings-find'

const actions: Record<string, Word> = {
  'send-turn': 'send',
  'stop-turn': 'stop',
  'scope-turn': 'scope',
  'jump-turn': 'jump',
  'revise-turn': 'revise',
  'discard-turn': 'discard',
  search: 'search',
  menu: 'navigation',
  settings: 'settings',
}
// Draws in place, so what he is using is never replaced under his pointer or his keys.
const key = (n: Node) => n instanceof Element ? n.tagName + (n.getAttribute('data-k') ?? '') : '#' + n.nodeType
function match(into: Element, from: Element) {
  let at = into.firstChild
  for (const next of [...from.childNodes]) {
    let had = at
    while (had && key(had) !== key(next)) had = had.nextSibling
    if (!had) { into.insertBefore(next, at); continue }
    while (at !== had) { const gone = at!; at = gone.nextSibling; gone.remove() }
    at = had.nextSibling
    if (had.isEqualNode(next)) continue
    if (!(had instanceof Element) || !(next instanceof Element)) { had.nodeValue = next.nodeValue; continue }
    for (const a of [...had.attributes]) if (!next.hasAttribute(a.name)) had.removeAttribute(a.name)
    for (const a of next.attributes) if (had.getAttribute(a.name) !== a.value) had.setAttribute(a.name, a.value)
    match(had, next)
  }
  while (at) { const gone = at; at = gone.nextSibling; gone.remove() }
}
const put = (into: HTMLElement, html: string) => { const next = into.cloneNode(false) as HTMLElement; next.innerHTML = html; match(into, next) }

// How long the Engine keeps resolved notes, in days, and how much room their pictures and logs may take, in
// bytes. No `age` when this Engine never deletes a note.
export type Keeping = { state: string; age?: number; room?: number }
export type NotesPort = { read(): Promise<Keeping>; save(which: 'age' | 'room', value: number): Promise<{ state: string }> }
// What is said under a row, and what he can do about it. `value` is what one of them gives back or asks for.
type Note = { say: string; acts?: [string, string][]; value?: Scalar; asks?: true }
export function settings(root: HTMLElement, p: Preferences, draft: () => void) {
  const w = p.word,
    text = (id: Word) => e(w(id))
  const box = () => root.querySelector<HTMLDialogElement>('dialog.prefs')!
  const get = <T extends HTMLElement>(s: string) => box().querySelector<T>(s)
  let target: HTMLElement | undefined,
    restoreSelection: (() => void) | undefined,
    renaming = false
  let section: Section | 'changed' = 'appearance', query = '', listening: Id | undefined, naming: Word | undefined, onscreen = false, base = 0, crewed = true
  let port: NotesPort | undefined, keeping: Keeping | undefined
  // What What I've changed shows, so a row stays while he is there, also once it is back as it was.
  let kept = new Set<string>()
  const notes = new Map<string, Note>()
  // A choice typed letter by letter for the Engine's two waits for Return, or for him to leave it.
  let typed: { id: Kept; value: number } | undefined, typing = false, lettered = 0

  // ---- What there is, and what it is now ----
  const keeps = (id: string): id is Kept => id === 'notesAge' || id === 'notesRoom'
  const noted = () => !!port && keeping?.state !== 'unsupported'
  // The desktop can't yet rename every name it shows, so it offers renaming none. No reply arrives with a
  // movement there either, so it lists no setting for one.
  const desktop = root.classList.contains('development')
  const offered = () => sections.filter(({ id }) => !(desktop && id === 'labels') && (id !== 'behavior' || crewed) && (id !== 'notes' || noted()) && (id !== 'notices' || !!attention.now()))
  const list = () => rows.filter((r) => !(desktop && r.id === 'answer') && offered().some((s) => s.id === r.section) && (r.id !== 'notesAge' || keeping?.state !== 'ok' || keeping.age !== undefined))
  const names = () => desktop ? [] : Object.keys(english) as Word[]
  const now = (id: Row['id']): Scalar | undefined => id === 'notesAge' ? keeping?.age : id === 'notesRoom' ? keeping?.room : p.get(id)
  const initial = (id: Row['id']): Scalar => id === 'notesAge' ? 90 : id === 'notesRoom' ? 2 * 1024 ** 3 : catalog[id].initial
  const altered = (r: Row) => now(r.id) !== undefined && now(r.id) !== initial(r.id)
  const renamed = (id: Word) => w(id) !== english[id]
  function option(id: Row['id'], v: Scalar): string {
    if (keeps(id)) return worded(id, v as number)
    const d = catalog[id]
    return d.kind === 'choice' ? w(d.options.find(([x]) => x === v)![1]) : d.kind === 'scale' ? v + '%' : d.kind === 'binding' ? '⌘' + v : String(v)
  }
  function values(id: Row['id']): Scalar[] {
    // One that isn't in the list was set some other way, and stays among the choices.
    if (keeps(id)) { const v = now(id), all: Scalar[] = id === 'notesAge' ? ages : rooms; return v === undefined || all.includes(v) ? all : [...all, v].sort((a, b) => Number(a) - Number(b)) }
    const d = catalog[id]
    return d.kind === 'choice' ? d.options.map(([v]) => v) : d.kind === 'scale' ? Array.from({ length: (d.max - d.min) / d.step + 1 }, (_, i) => d.min + i * d.step) : []
  }
  const shut = (id: string) => keeps(id) ? keeping?.state !== 'ok' : !!p.problem()

  // ---- Changing one ----
  // One at a time, in the order he made them.
  let last: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(fn: () => Promise<T>): Promise<T> => { const next = last.then(fn, fn); last = next; return next }
  const commit = (edit: Edit, from?: number) => inTurn(() => p.commit(edit, from ?? p.profile().revision))
  // What he sees is what changes, wherever it was set before.
  const scope = (id: Id): Scope => catalog[id].allowed.includes('device') ? 'device' : 'application'
  // What he last asked the Engine for, so its own change is never taken for someone else's.
  const mine = new Map<Kept, Scalar>()
  async function set(id: Row['id'], value: Scalar): Promise<string | undefined> {
    if (!keeps(id)) { const issue = await commit({ scope: scope(id), id, value }); return issue && (issue === 'stale' ? say.elsewhere : w(issue)) }
    const was = now(id)
    return inTurn(async () => {
      // Set somewhere else meanwhile, it isn't written over.
      await look()
      if (now(id) !== was && now(id) !== mine.get(id)) return keeping?.state === 'ok' ? say.elsewhere : say.away
      mine.set(id, value)
      const saved = await port!.save(id === 'notesAge' ? 'age' : 'room', value as number).catch(() => ({ state: 'unknown' }))
      await look()
      return saved.state === 'ok' ? undefined : saved.state === 'unknown' ? say.unknown : saved.state === 'unavailable' ? say.away : say.unsaved
    })
  }
  const look = async () => { keeping = await port!.read().catch(() => ({ state: 'unavailable' })); draw() }
  const rowOf = (id: string) => rows.find((r) => r.id === id)!
  // Less of either deletes, so it asks first.
  const deletes = (id: string, value: Scalar) => keeps(id) && Number(value) < Number(now(id) ?? 0)
  // The Engine deletes at its next sweep, within the hour. Until then, keeping as much as before keeps them all.
  const going = new Map<string, { from: number; until: number }>()
  const due = (id: string) => { const x = going.get(id); return x && Date.now() < x.until ? x : undefined }
  const leaving = (id: string) => { const x = due(id); return !!x && keeps(id) && Number(now(id) ?? x.from) < x.from }
  async function change(r: Row, value: Scalar, sure = false, back = false) {
    const was = now(r.id)
    if (typed?.id === r.id) typed = undefined
    notes.delete(r.id)
    if (was === undefined || value === was) return
    if (deletes(r.id, value) && !sure) {
      notes.set(r.id, { say: r.id === 'notesAge' ? say.older(say.days(value as number)) : say.fuller(option(r.id, value)), acts: [['keep', say.keep(option(r.id, was))], ['sure', say.sure]], value, asks: true })
      return tell(notes.get(r.id)!.say)
    }
    const issue = await set(r.id, value)
    if (sure && now(r.id) === value) going.set(r.id, { from: Math.max(Number(was), due(r.id)?.from ?? 0), until: Date.now() + 3_600_000 })
    if (issue) notes.set(r.id, { say: issue })
    else if (back) notes.set(r.id, { say: '', acts: [['undo', say.undo]], value: was })
    else if (r.later) notes.set(r.id, { say: r.later })
    tell(issue ?? `${w(r.word)}: ${option(r.id, value)}. ${leaving(r.id) ? say.going : back ? '' : r.later ?? ''}`)
  }
  const tell = (said: string) => { const el = get('[role=status]'); if (el) el.textContent = said }

  // ---- Rows ----
  const button = (k: string, action: string, id: string, label: string, more = '') => `<button type="button" data-k="${k}" data-cfg="${action}"${id ? ` data-id="${id}"` : ''}${more}>${label}</button>`
  // The preload lets through only the number that the choice or the button he pressed names.
  const holds = (id: string, v?: Scalar) => keeps(id) && v !== undefined ? ` data-holds="${v}"` : ''
  const samples = () => '<div class="samples">' + (['midnight', 'fieldnotes'] as const).map((mode) =>
    `<button type="button" data-k="${mode}" data-mode="${mode}" aria-pressed="${p.get('theme') === mode}" data-theme="${mode}"${shut('theme') ? ' disabled' : ''}>
      <span class="sample"><span>${emblem(mode)}<i></i><i></i><i></i><i></i></span>
      <span><b>${text('conversations')}</b><span class="example">${portrait('surveyor', 'S', !!p.get('art'))}${text('message')}</span><i></i></span></span>
      <span>${text(mode)}${p.get('theme') === mode ? icon('check') : ''}</span></button>`).join('') + '</div>'
  function editor(r: Row): string {
    const value = typed?.id === r.id ? typed.value : notes.get(r.id)?.asks ? notes.get(r.id)!.value : now(r.id), name = text(r.word), no = shut(r.id) ? ' disabled' : ''
    if (!keeps(r.id) && catalog[r.id].kind === 'binding') return button('c', 'listen', r.id, listening === r.id ? e(say.press) : `<kbd>${e(option(r.id, value!))}</kbd>`,
      ` data-control="${r.id}" aria-label="${name}: ${listening === r.id ? e(say.orEscape) : e(option(r.id, value!))}"${listening === r.id ? ' data-listening' : ''}${no}`)
    if (r.on) return `<button type="button" role="switch" data-k="c" data-cfg="flip" data-id="${r.id}" data-control="${r.id}" aria-checked="${value === true}" aria-label="${name}"${no}><i></i></button>`
    const all = values(r.id)
    return `<select data-k="c" data-control="${r.id}" aria-label="${name}" data-now="${value === undefined ? '' : all.indexOf(value)}"${no}>${all.map((v, i) => `<option value="${i}"${holds(r.id, v)}>${e(option(r.id, v))}</option>`).join('')}</select>`
  }
  function note(id: string, back: string): string {
    const n = notes.get(id) ?? (back ? { say: '', acts: [['back', back] as [string, string]] } : undefined)
    const going = !n?.asks && leaving(id) ? `<span data-k="going">${e(say.going)}</span>` : ''
    return n || going ? `<p data-k="note" data-note${n?.asks ? ' data-asks' : ''}>${n?.say ? `<span>${e(n.say)}</span>` : ''}${going}${(n?.acts ?? []).map(([does, label]) => button(does, does, id, e(label), (does === 'keep' ? '' : holds(id, does === 'back' ? initial(id as Row['id']) : n!.value)) + (shut(id) ? ' disabled' : ''))).join('')}</p>` : ''
  }
  // `back` is the way to how it was, for what he has changed.
  function row(r: Row, back = false): string {
    const under = note(r.id, back && altered(r) ? `${say.goBack} “${option(r.id, initial(r.id))}”` : ''), name = `<strong>${text(r.word)}</strong>`
    if (r.id === 'theme') return `<div data-k="theme" data-row="theme" role="group" aria-label="${text('theme')}">${name}${samples()}${under}</div>`
    return `<div data-k="${r.id}" data-row="${r.id}"><div data-k="line" data-line><div data-words>${name}${r.about ? `<small>${e(r.about)}</small>` : ''}</div><div data-set>${editor(r)}</div></div>${under}</div>`
  }
  function nameRow(id: Word): string {
    const mine = renamed(id), at = 'word.' + id, no = p.problem() ? ' disabled' : ''
    return `<div data-k="${at}" data-row="${at}"><div data-k="line" data-line><div data-words><strong>${text(id)}</strong></div><div data-set>${naming === id
      ? `<input data-k="in" data-alias type="text" maxlength="120" value="${text(id)}" aria-label="${e(say.newName + ' ' + english[id])}">${button('save', 'save', at, text('save'))}${button('cancel', 'cancel', at, text('cancel'))}`
      : button('c', 'word', at, text('rename'), ` aria-label="${text('rename')} ${text(id)}"${no}`)}</div></div>${naming === id ? note(at, '') : note(at, mine ? `${say.goBack} “${english[id]}”` : '')}</div>`
  }
  const title = (id: Section | 'changed') => text(id)
  function body(id: Section): string {
    const mine = list().filter((r) => r.section === id)
    if (id === 'labels') {
      const all = names(), first = all.filter((x) => renamed(x) || kept.has('word.' + x))
      return `<div data-k="point" data-line><div data-words><strong>${e(say.point)}</strong><small>${e(say.pointAbout)}</small></div><div data-set>${button('c', 'pick', '', e(say.choose), p.problem() ? ' disabled' : '')}</div></div>`
        + (first.length ? `<h3 data-k="yours">${e(say.yours)}</h3>${first.map(nameRow).join('')}` : '') + `<h3 data-k="theirs">${e(say.theirs)}</h3>${all.filter((x) => !first.includes(x)).map(nameRow).join('')}`
    }
    if (id === 'notices') return noticeRows().map((x) => x.html).join('')
    if (id === 'motion') return row(mine[0]) + `<p data-k="still" data-intro data-still>${e(say.still)}</p>` + mine.slice(1).map((r) => row(r)).join('')
    if (id === 'keys') return mine.map((r) => row(r)).join('') + `<h3 data-k="fixed">${e(say.keysFixed)}</h3><dl data-k="fixed-keys">${fixed.filter(there).map((x) => `<div><dt>${e(x.name)}</dt><dd><kbd>⌘${e(x.key)}</kbd></dd></div>`).join('')}</dl>`
    return mine.map((r) => row(r)).join('')
  }
  const there = (x: { needs?: string }) => !x.needs || (x.needs === 'crew' ? crewed : x.needs === 'notices' ? !!attention.now() : x.needs === 'mac' ? desktop : noted())
  // Rows from several sections, under the name of each.
  const grouped = (all: Row[], words: Word[], back: boolean) => [...new Set(all.map((r) => r.section))].map((id) => part(id, all.filter((r) => r.section === id).map((r) => row(r, back)).join(''))).join('') + (words.length ? part('labels', words.map(nameRow).join('')) : '')
  const part = (id: Section, inside: string) => `<section data-k="${id}" data-group="${id}" aria-label="${title(id)}">${button('go', 'go', id, title(id) + icon('chev'), ' data-go')}${inside}</section>`
  function content(): string {
    const trouble = (p.problem() ? `<p data-k="trouble" data-away role="alert">${icon('refused')}<span>${e(w(p.problem()!))}</span></p>` : '')
      + (keeping?.state !== 'ok' && keeping && !query.trim() && (section === 'notes') ? `<p data-k="away" data-away role="alert">${icon('unknown')}<span>${e(say.away)}</span></p>` : '')
    const heading = (inside: string) => `<h2 data-k="title" data-title tabindex="-1">${inside}</h2>`
    if (query.trim()) {
      const all = find(query, list(), (r) => ({ name: w(r.word) + ' ' + english[r.word], also: r.also, choices: values(r.id).map((v) => option(r.id, v)).join(' '), section: w(r.section) + ' ' + sections.find((s) => s.id === r.section)!.also }))
      const told = find(query, answers.filter(there), (a) => ({ name: a.name, also: a.ask, choices: '', section: '' }))
      const words = find(query, names(), (id) => ({ name: w(id) + ' ' + english[id], also: 'rename label name', choices: '', section: '' })).slice(0, 4), heard = find(query, noticeRows(), (x) => ({ name: x.name, also: x.also, choices: '', section: w('notices') })), any = all.length + told.length + words.length + heard.length
      return heading(any ? e(say.found) : text('none')) + trouble + (any ? '' : `<p data-k="only" data-intro>${e(say.only)}</p>${button('all', 'all', '', e(say.all))}`)
        + told.map((a) => `<div data-k="a${e(a.name)}" data-answer>${a.go ? button('go', 'go', a.go, text('changed') + icon('chev'), ' data-go') : `<strong>${e(a.name)}</strong>`}<p>${e(a.say)}</p></div>`).join('') + grouped(all, words, false) + (heard.length ? part('notices', heard.map((x) => x.html).join('')) : '')
    }
    const back = button('list', 'list', '', icon('back') + `<span>${text('settings')}</span>`, ' data-back')
    if (section === 'changed') {
      const all = list().filter((r) => kept.has(r.id)), words = names().filter((x) => kept.has('word.' + x)), heard = noticeRows().filter((x) => kept.has('notices.' + x.id))
      return back + heading(title('changed')) + trouble + (all.length + words.length + heard.length ? grouped(all, words, true) + (heard.length ? part('notices', heard.map((x) => x.html).join('')) : '') : `<p data-k="nothing" data-intro>${e(say.nothing)}</p>`)
    }
    return back + heading(title(section)) + trouble + body(section)
  }

  // ---- Drawing it ----
  function draw() {
    const el = box(), pane = get('[data-list]')
    if (!el.open || !pane) return
    if (!offered().some((s) => s.id === section)) section = 'appearance'
    const searching = !!query.trim()
    el.dataset.view = searching ? 'found' : el.dataset.view === 'list' ? 'list' : 'section'
    put(get('[data-sections]')!, offered().map(({ id, icon: mark }) => `<button type="button" data-k="${id}" data-section="${id}"${section === id && !searching ? ' aria-current="true"' : ''} tabindex="${section === id ? 0 : -1}">${icon(mark)}<span>${title(id)}</span></button>`).join(''))
    get('#pref-title')!.textContent = w('settings')
    const filter = get<HTMLInputElement>('[data-filter]')!
    filter.placeholder = w('filter')
    filter.setAttribute('aria-label', w('filter'))
    put(pane, content())
    for (const x of pane.querySelectorAll<HTMLSelectElement>('select[data-now]')) x.value = x.dataset.now!
  }
  const inRow = (id: string, what: string) => [...box().querySelectorAll<HTMLElement>('[data-list] [data-row]')].find((x) => x.dataset.row === id)?.querySelector<HTMLElement>(what)
  // What he pressed may be gone once it has worked. The keys then stay in its row.
  function redraw(id: string, to = '') {
    draw()
    if (to) inRow(id, to)?.focus({ preventScroll: true })
    else if (box().open && !get(':focus')) (inRow(id, '[data-set] :is(select, button, input):not(:disabled), [data-mode][aria-pressed=true]') ?? get('[data-title]'))?.focus({ preventScroll: true })
  }
  // A question puts the keys on keeping, never on deleting: a second press then deletes nothing.
  const settle = (id: string, to = '') => redraw(id, notes.get(id)?.asks ? '[data-cfg=keep]' : to)
  const enter = () => { const now = typed; if (now) void change(rowOf(now.id), now.value).then(() => settle(now.id)) }
  function clean() {
    listening = naming = typed = undefined
    notes.clear()
  }
  function go(id: Section | 'changed', focus = false) {
    clean()
    section = id
    query = get<HTMLInputElement>('[data-filter]')!.value = ''
    kept = new Set([...list().filter(altered).map((r) => r.id), ...names().filter(renamed).map((x) => 'word.' + x), ...noticeRows().filter((x) => x.altered).map((x) => 'notices.' + x.id)])
    box().dataset.view = 'section'
    draw()
    get('[data-list]')!.scrollTop = 0
    if (focus) get('[data-title]')!.focus({ preventScroll: true })
  }
  function filterTo(value: string) {
    clean()
    query = value
    box().dataset.view = query.trim() ? 'found' : slim() ? 'list' : 'section'
    draw()
    get('[data-list]')!.scrollTop = 0
    const n = box().querySelectorAll('[data-list] :is([data-row], [data-answer])').length
    tell(!query.trim() ? '' : n ? `${n} ${n === 1 ? say.one : say.many}` : w('none'))
  }
  // Narrow, the list and the section take turns.
  const slim = () => getComputedStyle(box()).getPropertyValue('--prefs-turns').trim() === '1'

  function pick(value: boolean) {
    renaming = value
    root.toggleAttribute('data-renaming', value)
    const hint = root.querySelector<HTMLElement>('[data-rename-hint]')!
    hint.hidden = !value
    hint.querySelector('span')!.textContent = w('renameHint')
    hint.querySelector('button')!.textContent = w('done')
  }
  function forgetSelection() {
    restoreSelection = undefined
  }
  function open(id?: Word, from?: HTMLElement) {
    if (box().open) return
    if (p.problem()) id = undefined
    target = from ?? root.querySelector<HTMLElement>('[data-do=settings]')!
    forgetSelection()
    if (target instanceof HTMLTextAreaElement) {
      const editor = target
      const { value, selectionStart, selectionEnd, selectionDirection, scrollTop, scrollLeft } = editor
      restoreSelection = () => {
        if (editor.value !== value) return
        editor.setSelectionRange(selectionStart, selectionEnd, selectionDirection)
        editor.scrollTop = scrollTop
        editor.scrollLeft = scrollLeft
      }
    }
    pick(false)
    box().showModal()
    if (port) void look()
    onscreen = !!id
    go(id ? 'labels' : section)
    base = p.profile().revision
    if (id) {
      naming = id
      kept.add('word.' + id)
      draw()
      alias()?.select()
    } else if (slim()) {
      box().dataset.view = 'list'
      get('[data-section]')!.focus()
    } else get('[data-section][aria-current]')!.focus()
  }
  const alias = () => get<HTMLInputElement>('[data-alias]')
  function focusControl(control?: HTMLElement | null) {
    if (
      !control || !root.contains(control) || control.closest('[inert]') ||
      control.matches(':disabled') || !control.checkVisibility({ visibilityProperty: true }) ||
      (control.tabIndex < 0 && !control.hasAttribute('tabindex') && !control.isContentEditable)
    ) return false
    control.focus({ preventScroll: true })
    return true
  }
  function close() {
    box().close()
    if (focusControl(target)) restoreSelection?.()
    else if (!focusControl(root.querySelector<HTMLElement>('[data-do=settings]'))) draft()
    forgetSelection()
    clean()
    onscreen = false
  }
  // Escape undoes one thing at a time, and then closes.
  function cancel() {
    if (listening) { const id = listening; listening = undefined; return redraw(id) }
    if (typed) { const id = typed.id; typed = undefined; return redraw(id) }
    // A question goes first, while the keys are in it, and nothing is deleted.
    const asked = get(':focus')?.closest<HTMLElement>('[data-row]')?.dataset.row
    if (asked && notes.get(asked)?.asks) { notes.delete(asked); return redraw(asked) }
    if (naming && !onscreen) { const id = 'word.' + naming; naming = undefined; notes.delete(id); return redraw(id, '[data-cfg=word]') }
    if (query && !naming) { const field = get<HTMLInputElement>('[data-filter]')!; field.value = ''; filterTo(''); return field.focus() }
    close()
  }
  // From the menus and keys, with Settings open or not.
  async function update(edit: Edit) {
    const issue = await commit(edit)
    if (issue && issue !== 'stale' && !box().open) open()
    draw()
  }
  async function rename(id: Word, value: string, from: number) {
    const at = 'word.' + id
    const issue = await commit(operations.rename(at as `word.${Word}`, value), from)
    if (issue) {
      base = p.profile().revision
      notes.set(at, { say: issue === 'stale' ? say.elsewhere : issue === 'invalid' ? say.letter : w(issue) })
      tell(notes.get(at)!.say)
      return redraw(at, '[data-alias]')
    }
    notes.delete(at)
    kept.add(at)
    naming = undefined
    if (onscreen) return close()
    tell(say.renamed + ' ' + value)
    redraw(at, '[data-cfg=word]')
  }

  // ---- Keys for a shortcut ----
  async function press(id: Id, ev: KeyboardEvent) {
    if (['Meta', 'Shift', 'Alt', 'Control'].includes(ev.key)) return
    listening = undefined
    const r = rowOf(id)
    if (ev.key === 'Escape') return redraw(id)
    const one = chord(ev.key), value = (ev.shiftKey && one !== '+' ? '⇧' : '') + one, name = '⌘' + (ev.altKey ? '⌥' : '') + value
    const other = commands.find((x) => x !== id && p.get(x) === value), held = fixed.find((x) => x.key === (ev.altKey ? '⌥' : '') + value && there(x))
    const no = !ev.metaKey || ev.ctrlKey || ev.key.length !== 1 ? say.hold : other ? `${name} ${say.is} “${w(rowOf(other).word)}”. ${say.first}` : held ? `${name} ${say.is} “${held.name}”.`
      : ev.altKey || !/^⇧?[A-Z]$|^[0-9+-]$/.test(value) ? say.letters : !free.includes(value) ? `${name} ${say.busy}` : ''
    if (no) { notes.set(id, { say: no }); tell(no) } else await change(r, value)
    redraw(id)
  }

  function handle(b: HTMLElement) {
    const action = b.dataset.cfg!, id = b.dataset.id ?? '', r = rowOf(id), wants = notes.get(id)?.value, after = () => settle(id)
    if (listening && action !== 'listen') listening = undefined
    if (action === 'close') close()
    if (action === 'list') { box().dataset.view = 'list'; clean(); draw(); get(`[data-section=${section}]`)!.focus() }
    if (action === 'go') go(id as Section, true)
    if (action === 'all') { const field = get<HTMLInputElement>('[data-filter]')!; field.value = ''; filterTo(''); field.focus() }
    if (action === 'pick') { close(); pick(true) }
    if (action === 'word') {
      notes.delete(id)
      naming = id.slice(5) as Word
      base = p.profile().revision
      draw()
      alias()!.select()
    }
    if (action === 'save') void rename(naming!, alias()!.value.trim(), base)
    if (action === 'cancel') cancel()
    if (action === 'listen') { listening = listening === id ? undefined : id as Id; notes.delete(id); redraw(id) }
    if (action === 'flip') void change(r, b.getAttribute('aria-checked') !== 'true').then(after)
    if (action === 'sure') void change(r, wants!, true).then(after)
    if (action === 'keep') { notes.delete(id); redraw(id) }
    if (action === 'undo') void change(r, wants!).then(after)
    if (action === 'back' && id.startsWith('word.')) { const word = id.slice(5) as Word; onscreen = false; void rename(word, english[word], p.profile().revision) }
    else if (action === 'back') {
      const other = commands.find((x) => x !== id && p.get(x) === initial(r.id))
      if (other) { notes.set(id, { say: `⌘${initial(r.id)} ${say.is} “${w(rowOf(other).word)}”. ${say.first}` }); tell(notes.get(id)!.say); redraw(id) }
      else void change(r, initial(r.id), false, true).then(() => settle(id, '[data-cfg=undo]'))
    }
  }
  function attach() {
    const el = box()
    el.innerHTML = `<aside><h2 id="pref-title"></h2><input type="search" data-filter autocomplete="off" spellcheck="false"><div data-sections role="group" aria-labelledby="pref-title"></div></aside>
      <div data-list></div><button type="button" data-cfg="close" aria-label="${text('close')}">${icon('close')}</button><div role="status"></div>`
    el.onclick = (ev) => {
      ev.stopPropagation()
      if (ev.target === el) return close()
      const b = (ev.target as Element).closest<HTMLElement>('button')
      if (b?.dataset.section) go(b.dataset.section as Section, slim())
      else if (b?.dataset.mode) void change(rowOf('theme'), b.dataset.mode).then(() => redraw('theme'))
      else if (b?.dataset.cfg) handle(b)
    }
    el.oninput = (ev) => { const field = ev.target as HTMLInputElement; if (field.hasAttribute('data-filter')) filterTo(field.value) }
    el.onchange = (ev) => {
      const control = ev.target as HTMLSelectElement
      if (control.tagName !== 'SELECT' || !control.dataset.control) return
      const r = rowOf(control.dataset.control!), value = values(r.id)[control.selectedIndex]
      if (typing && keeps(r.id)) { notes.delete(r.id); typed = { id: r.id, value: value as number }; return draw() }
      void change(r, value).then(() => settle(r.id))
    }
    el.onpointerdown = () => { typing = false }
    el.oncancel = (event) => {
      event.preventDefault()
      cancel()
    }
    el.addEventListener('focusout', (ev) => {
      // Where he went stays where he is.
      if (typed && (ev.target as HTMLElement).dataset.control === typed.id) { const { id, value } = typed; void change(rowOf(id), value).then(draw) }
      if (!listening || (ev.relatedTarget as HTMLElement | null)?.dataset.id === listening) return
      listening = undefined
      draw()
    })
    el.onkeydown = (event) => {
      event.stopPropagation()
      if (event.isComposing || event.keyCode === 229) return
      if (listening) { event.preventDefault(); return void press(listening, event) }
      const on = event.target as HTMLElement, field = get<HTMLInputElement>('[data-filter]')!
      if (on.tagName === 'SELECT') {
        // A letter picks from the closed list. A space does too in the middle of a name, and else opens it.
        const letter = event.key.length === 1 && !event.metaKey && (event.key !== ' ' || event.timeStamp - lettered < 1000)
        if (letter) lettered = event.timeStamp
        if (letter || ['ArrowDown', 'ArrowUp', ' '].includes(event.key)) typing = letter
        if (typed && (event.key === 'Enter' || event.key === 'Tab' && deletes(typed.id, typed.value))) { event.preventDefault(); return enter() }
      }
      if (event.metaKey && chord(event.key) === 'F') {
        event.preventDefault()
        if (slim()) el.dataset.view = 'list'
        field.focus()
        return field.select()
      }
      if (event.key === 'Enter' && on.hasAttribute('data-alias')) {
        event.preventDefault()
        if (!event.repeat) void rename(naming!, (on as HTMLInputElement).value.trim(), base)
      } else if (on === field && query.trim() && ['ArrowDown', 'Enter'].includes(event.key)) {
        event.preventDefault()
        get('[data-list] :is([data-row], [data-answer]) :is(select, button, input):not(:disabled)')?.focus()
      } else if (on.dataset.section && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault()
        const all = [...el.querySelectorAll<HTMLElement>('[data-section]')], at = all.indexOf(on)
        const next = all.at(event.key === 'Home' ? 0 : event.key === 'End' ? -1 : (at + (event.key === 'ArrowDown' ? 1 : -1)) % all.length)!
        if (!slim()) go(next.dataset.section as Section)
        next.focus()
      }
    }
  }
  function apply() {
    root.dataset.reduce = String(p.get('reduce'))
    for (const key of ['feedback', 'press', 'identity', 'answer', 'underway', 'atwork', 'sending', 'loading'] as const)
      root.toggleAttribute('data-no-' + key, !p.get(key))
    root.dataset.focus = String(p.get('focus'))
    for (const el of root.querySelectorAll<HTMLElement>('[data-word]'))
      el.textContent = w(el.dataset.word as Word)
    for (const el of root.querySelectorAll<HTMLElement>('[data-aria]'))
      el.setAttribute('aria-label', w(el.dataset.aria as Word))
    for (const el of root.querySelectorAll<HTMLInputElement>('[data-recipient]'))
      el.placeholder = el.dataset.recipient ? w('message') + ' ' + el.dataset.recipient : w('message') + '…'
    for (const el of root.querySelectorAll<HTMLElement>('[data-do]')) {
      const key =
        el.dataset.do === 'swap-turn' ? (el.dataset.rename as Word) : actions[el.dataset.do!]
      if (!key) continue
      el.dataset.rename = key
      if (el.querySelector('svg')) {
        el.title = w(key)
        el.setAttribute(
          'aria-label',
          w(key) === english[key] ? w(key) : w(key) + ' · ' + english[key],
        )
      } else el.textContent = w(key)
    }
    for (const title of root.querySelectorAll<HTMLElement>('nav button [data-word]')) {
      const key = title.dataset.word as Word
      const button = title.closest('button')!
      const label = w(key)
      button.setAttribute(
        'aria-label',
        label === english[key] ? label : label + ' · ' + english[key],
      )
    }
    for (const hint of root.querySelectorAll<HTMLElement>('[data-hint]')) hint.textContent = '⌘' + p.get('search')
    draw()
  }
  // Without a crew there is nothing under Conversations to set.
  function crew(has: boolean) {
    if (crewed === has) return
    crewed = has
    if (!box().open) return
    draw()
    if (!get(':focus')) get('[data-section][aria-current]')?.focus()
  }
  // Notes and reports are the Engine's, and so is how long it keeps them.
  function keepsNotes(notes: NotesPort | undefined) {
    port = notes
    draw()
  }
  function invoke(node: Element) {
    const el =
      node.closest<HTMLElement>('button, [role=treeitem]')?.querySelector<HTMLElement>('[data-word]') ??
      node.closest<HTMLElement>('[data-rename],[data-word],[data-aria]')
    if (!el) return
    const dynamic = node.closest<HTMLElement>('[data-do]')?.dataset.do
    const key = ((dynamic && actions[dynamic]) ||
      (el.dataset.rename ?? el.dataset.word ?? el.dataset.aria)) as Word
    open(key, el.closest<HTMLElement>('button, textarea, [role=treeitem]') ?? el)
  }
  root.addEventListener(
    'click',
    (event) => {
      if (!renaming) return
      event.preventDefault()
      event.stopImmediatePropagation()
      if ((event.target as Element).closest('[data-done]')) {
        pick(false)
        target?.focus()
        return
      }
      invoke(event.target as Element)
    },
    true,
  )
  root.addEventListener(
    'keydown',
    (event) => {
      // Held, it would press what is drawn in place of what it pressed. A new line may be held.
      if (event.repeat && event.key === 'Enter' && !event.isComposing && !event.shiftKey && !(p.get('send') === 'command' && !event.metaKey && (event.target as Element).matches('textarea'))) {
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }
      if (root.querySelector('dialog[open]')) return
      if (event.isComposing || event.keyCode === 229) {
        if (renaming) event.stopImmediatePropagation()
        return
      }
      if (renaming && event.key === 'Escape') {
        pick(false)
        event.preventDefault()
        return
      }
      if (renaming && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }
      if (renaming && (event.target as Element).closest('[data-done]')) return
      if ((event.key === 'F2' && !desktop) || (renaming && ['Enter', ' '].includes(event.key))) {
        event.preventDefault()
        event.stopImmediatePropagation()
        if (!event.repeat) invoke(event.target as Element)
      }
    },
    true,
  )
  attention.openSettings = () => { section = 'notices'; open(undefined, root.querySelector<HTMLElement>('[data-notices]') ?? undefined) }
  attention.redraw = draw
  return { attach, apply, open, update, forgetSelection, crew, keepsNotes }
}
