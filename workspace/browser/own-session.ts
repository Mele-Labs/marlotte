// Wires one crew member's conversation: components/own-session.ts draws it, main runs it.
import { menuUnder, noteUnder } from './page-list'
import { ownCards, type CardHost } from './own-cards'
import { cardParts, pageNamed, pageNames, type CardPart } from '../components/own-cards'
import { onlyVoyageWords } from '../components/crew-conversation'
import { ownAboutHTML, ownAskHTML, ownAsks, ownBarHTML, ownBoxHTML, ownFolderHTML, ownHeadHTML, ownInBox, ownItemHTML, ownLaterHTML, ownMayHTML, ownMenuHTML, ownMessage, ownNoticeHTML, ownNowHTML, ownPictureHTML, ownPieceHTML, ownQuestions, type OwnAbout, type OwnDraft, type OwnOpen, type OwnPicture, type OwnPiece, type OwnItem, type OwnPage, type OwnPort } from '../components/own-session'

// The one conversation with a crew member, wherever it is shown: Home, their page, or beside a Page.
// `place` moves it there. The host gives it a height and nothing else: what was said scrolls inside,
// and the message box stays at the foot. In the `box` view only the message box shows, until something
// is sent; then `then` tells the host, which gives it room. In the `here` view it is
// opened in place, under a line that already says who this is, and in the `beside` view it stands next to what the owner has
// open. `then` closes both. `things` are what @ can name besides files.
export function ownConversation(port: OwnPort, name: string, host: () => CardHost | undefined = () => undefined, things: () => Array<{ href: string; name: string; what: string }> = () => []) {
  const el = document.createElement('article')
  el.dataset.own = name
  el.innerHTML = ownBoxHTML(name)
  const get = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!
  const head = get('[data-own-head]'), thread = get('[data-own-thread]'), notice = get('[data-own-notice]'), field = get<HTMLTextAreaElement>('textarea'),
    picks = get('[data-own-picks]'), offers = get('[data-own-offers]'), pieceRow = get('[data-own-pieces]'), askBox = get('[data-own-ask]'), chooser = get<HTMLInputElement>('input[type=file]'), feedback = get('[data-own-feedback]'),
    sendButton = get<HTMLButtonElement>('[data-own-act=send]'), laterButton = get<HTMLButtonElement>('[data-own-act=later]')
  const items = new Map<string, OwnItem>(), rows = new Map<string, HTMLElement>(), opened = new Set<string>()
  let then: (() => void) | undefined
  const scroller = get('[data-own-scroll]'), tag = get('[data-own-about]')
  // `about` was given with the words. `open` is what stands beside the conversation, until the owner removes it.
  // `given` is what was open here when `about` was given, if anything was.
  let page: OwnPage | undefined, about: OwnAbout | undefined, given = '', open: OwnOpen | undefined, removed = '', last = 0, images: OwnPicture[] = [], pieces: OwnPiece[] = [], pinned = true, reading: Promise<void> | undefined, again = false
  const shown = () => el.isConnected && !el.closest('[hidden]')
  // The lines that are cards, and what the Pages in them are called.
  let parts = new Map<string, CardPart[]>(), pages = new Map<string, string>()
  const cards = ownCards(host, { read: () => refresh(), write: () => field.focus(), shown: () => shown() && document.visibilityState === 'visible' })

  // The page follows its newest line until the owner scrolls away from it.
  scroller.addEventListener('scroll', () => { if (shown()) pinned = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 24 }, { passive: true })
  const follow = () => {
    if (!pinned || !shown()) return
    // Nor while they answer a question here, which would move under them.
    if (thread.contains(document.activeElement) && document.activeElement!.closest('[data-question], [data-approve-form]')) return
    // Scrolled up since, though its event hasn't come yet.
    if (scroller.scrollTop < Math.min(last, scroller.scrollHeight - scroller.clientHeight) - 1) { pinned = false; return }
    scroller.scrollTop = scroller.scrollHeight
    last = scroller.scrollTop
  }

  new ResizeObserver(follow).observe(scroller)

  const put = (host: HTMLElement, html: string) => { if (host.dataset.drawn === html) return; host.dataset.drawn = html; host.innerHTML = html }
  // What a helper does is folded under its line. What waits for the owner never is.
  const above = (i?: OwnItem) => i?.kind === 'tool' && i.parent && i.ask?.state !== 'waiting' ? [...items.values()].find(x => x.kind === 'tool' && x.use === i.parent) : undefined
  // In the message box, not in the conversation: what is asked of the owner now, and what waits its turn.
  const elsewhere = (i?: OwnItem) => ownInBox(i) || i?.kind === 'you' && !!i.later
  function draw(id: string) {
    const i = items.get(id)
    if (!i || !page) return
    if (elsewhere(i)) { rows.get(id)?.remove(); rows.delete(id); return }
    const card = i.kind === 'tool' && parts.get(id), old = rows.get(id)
    if (card) {
      const el = cards.put(i, card, pageNamed(i, pages))
      // It stays where it is while what it says changes.
      if (old?.contains(el)) return
      const row = document.createElement('li')
      Object.assign(row.dataset, { ownItem: 'card', id })
      row.append(el)
      old?.replaceWith(row)
      return void rows.set(id, row)
    }
    cards.drop(id)
    const inner = i.kind === 'tool' ? [...items.values()].filter(x => above(x) === i) : []
    const t = document.createElement('template')
    t.innerHTML = ownItemHTML(i, page, opened.has(id), inner, x => opened.has(x), i.kind === 'event' ? page.order.flatMap(id => items.get(id) ?? []) : [], x => pageNamed(x, pages))
    const next = t.content.firstElementChild as HTMLElement | null
    // What it did for itself isn't shown.
    if (!next) { old?.remove(); return void rows.delete(id) }
    const held = old?.contains(document.activeElement)
    if (old) old.replaceWith(next)
    rows.set(id, next)
    // The line answered is gone from under the keyboard, so the message box takes it.
    if (held && !next.querySelector('[data-waiting]')) field.focus({ preventScroll: true })
  }
  function refresh(): Promise<void> {
    if (reading) { again = true; return reading }
    return reading = read().finally(() => { reading = undefined })
  }
  async function read() {
      do {
        again = false
        const next = await port.page(name, page?.rev ?? 0)
        const before = page?.state
        page = next
        const dirty = new Set<string>()
        for (const i of next.items) {
          items.set(i.id, i)
          const parent = above(i)
          dirty.add(parent?.id ?? i.id)
          if (parent) { rows.get(i.id)?.remove(); rows.delete(i.id) }
        }
        // A message still waiting says what it waits for.
        if (before !== next.state) for (const i of items.values()) if (i.kind === 'you' && i.queued) dirty.add(i.id)
        // What to do about a failed sign-in goes by what was sent since.
        if (next.items.some(i => i.kind === 'you' || i.kind === 'event')) for (const i of items.values()) if (i.kind === 'event' && i.event === 'signed-out') dirty.add(i.id)
        const there = new Set(next.order)
        for (const id of [...items.keys()]) if (!there.has(id)) { items.delete(id); rows.get(id)?.remove(); rows.delete(id); cards.drop(id) }
        // A line can become a card, or stop being one, because of another.
        const all = next.order.flatMap(id => items.get(id) ?? []), was = parts, named = pages
        parts = cardParts(all)
        pages = pageNames(all)
        for (const i of all) if (i.kind === 'tool' && (String(was.get(i.id)) !== String(parts.get(i.id)) || pageNamed(i, named) !== pageNamed(i, pages))) dirty.add(above(i)?.id ?? i.id)
        for (const id of dirty) draw(id)
        for (const i of next.items) if (i.kind === 'tool' && i.name === 'mcp__marlotte__voyage_create' && !i.running && !i.error && i.card?.state === 'open') host()?.made?.(i.card.voyage, i.at)
        let at: Element | null = thread.firstElementChild
        for (const id of next.order) {
          const row = rows.get(id), i = items.get(id)
          if (!row || above(i)) continue
          if (row === at) at = at.nextElementSibling
          else thread.insertBefore(row, at)
        }
        put(head, ownHeadHTML(next, el.dataset.view === 'beside'))
        put(get('[data-own-folder]'), ownFolderHTML(next))
        const words = ownNoticeHTML(next)
        put(notice, words)
        notice.hidden = !words
        // The one the keyboard is on is drawn again under it.
        const on = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-own-pick]')?.dataset.ownPick
        put(picks, ownBarHTML(next))
        if (menu) { picker(menu.what)?.setAttribute('aria-expanded', 'true'); fill() }
        // The keyboard stays with the box when what it was on goes.
        const on2 = get('[data-own-now]').contains(document.activeElement) || get('[data-own-later]').contains(document.activeElement)
        put(get('[data-own-now]'), ownNowHTML(next, all))
        put(get('[data-own-later]'), ownLaterHTML(next, all))
        if (on2 && document.activeElement === document.body) field.focus({ preventScroll: true })
        asks(all)
        if (on && el.contains(picks) && !picks.contains(document.activeElement)) picker(on)?.focus({ preventScroll: true })
        hint()
        field.setAttribute('aria-label', `Message ${next.title}`)
        el.dataset.state = next.state
        controls()
        follow()
      } while (again)
  }
  // ---- The message box ----
  // Main keeps it as it is written, words and pictures, and only main knows what was sent. This shows it.
  let kept = '', had = false, keeping = false, unkept = false, pressing = false, going: Pressed | undefined, pressed: Pressed[] = []
  const draft = (): OwnDraft => ({ text: field.value, ...(about ? { about } : {}), ...(pieces.length ? { pieces } : {}), ...(images.length ? { pictures: images.filter(p => p.file).map(({ name, file }) => ({ name, file })) } : {}) })
  async function keep() {
    if (keeping || !had) return
    keeping = true
    // While Send is pressed main has it all, and says when the box is empty.
    for (let now = draft(); !pressing && JSON.stringify(now) !== kept; now = draft()) {
      if (await port.draft.keep(name, now).catch(() => false) !== true) {
        if (!unkept) feedback.textContent = 'Marlotte can’t keep these words on this Mac. Copy them before you quit.'
        unkept = true
        break
      }
      kept = JSON.stringify(now)
      unkept = false
    }
    keeping = false
  }
  // Read once, before anything is kept, so what was there is never written over unread.
  void port.draft.read(name).then(was => {
    had = true
    images = [...was.pictures, ...images]
    pieces = [...was.pieces ?? [], ...pieces]
    if (was.about && !about) say(was.about)
    if (was.text) field.value = [was.text, field.value].filter(Boolean).join('\n')
    if (was.missing) feedback.textContent = `${was.missing.join(', ')} ${was.missing.length === 1 ? 'is' : 'are'} missing from this Mac, so ${was.missing.length === 1 ? 'it' : 'they'} won’t be sent. Attach ${was.missing.length === 1 ? 'it' : 'them'} again.`
    if (was.unread) feedback.textContent = 'Marlotte couldn’t read the words you hadn’t sent. The file is still on this Mac.'
    paintPieces()
    controls()
  }, () => {})

  const busy = () => !!page && ['starting', 'working', 'waiting'].includes(page.state), working = () => page?.state === 'working' || page?.state === 'waiting'
  function controls() {
    const words = !!field.value.trim() || images.length + pieces.length > 0, unsaid = onlyVoyageWords(field.value) && !images.length && !pieces.length
    sendButton.disabled = laterButton.disabled = !words || unsaid || !page?.project
    // While it works, Stop is on the line above. What is written can go now, or wait until it's done.
    const name = working() ? 'Add now' : 'Send'
    sendButton.setAttribute('aria-label', name)
    sendButton.dataset.tip = name + '  ↵'
    sendButton.hidden = !!asked || busy() && !words
    laterButton.hidden = !!asked || !working() || !words
    host()?.writing?.(field.value)
    void keep()
  }

  const refusals: Record<string, string> = { project: 'Choose this Ship’s folder first.', unsaved: 'Not sent: Marlotte couldn’t write it down on this Mac. Your words are still here.', busy: 'Stop the current turn first.', state: 'That’s no longer waiting.', cancelled: '' }
  async function act(request: { action: string; [more: string]: unknown }) {
    let out: Awaited<ReturnType<OwnPort['act']>>
    try { out = await port.act({ role: name, ...request }) } catch { out = false }
    feedback.textContent = out && out.ok ? '' : out && out.why ? out.why : out && out.refused !== undefined ? refusals[out.refused] ?? '' : 'That didn’t go through. Try again.'
    return !!out && !!out.ok
  }
  // One press is one try. What was pressed can be again only if it didn't go.
  async function once(row: HTMLElement, request: { action: string; [more: string]: unknown }) {
    const parts = [...row.querySelectorAll('button')], on = parts.find(x => x === document.activeElement)
    for (const x of parts) x.disabled = true
    const ok = await act(request)
    if (!ok) for (const x of parts) x.disabled = false
    // Disabled, it loses the keyboard, now or when the page is next drawn. Never into something half
    // written, which a second Return would send.
    if (on && !(ok && (field.value || images.length || pieces.length)) && [document.body, on].includes(document.activeElement as HTMLElement)) (ok ? field : on).focus({ preventScroll: true })
  }
  // One press: the words and pictures that were there, and what it was about. `there` until its words in the box are changed.
  type Pressed = { text: string; images: OwnPicture[]; pieces: OwnPiece[]; later?: boolean; beside?: OwnOpen; there: boolean; saved?: ReturnType<NonNullable<OwnOpen['save']>> }
  const says = (p: Pressed) => p.images.length + p.pieces.length > 0 || !!p.text.trim() && !onlyVoyageWords(p.text)
  const now = (later?: boolean): Pressed => ({ text: field.value, images, pieces, beside: tagged(), there: true, ...(later ? { later } : {}) })
  async function send(press: Pressed = now()) {
    if (!says(press) || !page) return
    if (!page.project) { feedback.textContent = refusals.project; return }
    // Pressed again before main has answered the last one: it goes next.
    // First mate reads a Page from the Engine, so what is written there goes first. Asked for in the press itself.
    press.saved ??= press.beside?.save?.()
    if (going) { pressed.push(press); return }
    going = press
    let behind = false
    if (press.saved) {
      feedback.textContent = 'Saving this Page first'
      ;({ about: press.beside, behind } = await press.saved.catch(() => ({ about: undefined, behind: true })))
      feedback.textContent = press.beside ? '' : 'Not sent: this Page couldn’t be saved, so First mate can’t read it. Your words are still here.'
      if (!press.beside) { going = undefined; pressed = []; return }
    }
    const { text, images: sent, pieces: given, beside, later } = press
    pressing = true
    const ok = await act({ action: 'send', text: ownMessage(text, given), ...(later ? { later } : {}), pictures: sent.map(({ name, file, src }) => file ? { name, file } : { name, src }), ...(beside ? { about: beside } : {}) })
    pressing = false
    going = undefined
    // It is in the conversation now. What was added meanwhile is the next one's, and words he wrote over it stay whole.
    const off = press.there ? text.length : 0
    if (ok) {
      if (beside?.kind === 'New Voyage') host()?.began?.()
      if (behind) feedback.textContent = 'Sent, but your latest changes to this Page aren’t saved. First mate reads the last saved version.'
      field.value = field.value.slice(off)
      images = images.filter(p => !sent.includes(p))
      pieces = pieces.filter(p => !given.includes(p))
      kept = ''
      pinned = true
      last = 0
      if (el.dataset.view === 'box') then?.()
      // The next ones are about whatever is open then.
      say(undefined)
      paintPieces()
      offer()
    }
    controls()
    // What is left of each later press. Words he has changed since wait for him.
    pressed = !ok ? [] : pressed.filter(p => p.there).map(p => ({ ...p, text: p.text.slice(off), images: p.images.filter(x => !sent.includes(x)), pieces: p.pieces.filter(x => !given.includes(x)) })).filter(says)
    const next = pressed.shift()
    if (next) void send(next)
  }
  // The box changed from here on, so a press whose words reach past that is no longer what is there.
  function edited(from: number) {
    for (const p of [going, ...pressed]) if (p && (from < p.text.length || !field.value.startsWith(p.text))) p.there = false
  }
  field.addEventListener('beforeinput', () => edited(field.selectionStart))

  // ---- What it asks ----
  // One thing at a time, in the box, with a field of its own: what the owner had half written waits behind it.
  let asked: { id: string; n: number; answers: Record<string, string>; kept: boolean } | undefined
  const askedItem = () => { const i = asked && items.get(asked.id); return ownAsks(i) ? i : undefined }
  const reply = () => askBox.querySelector<HTMLTextAreaElement>('[data-own-words]')
  function asks(all: readonly OwnItem[]) {
    const waits = all.filter(ownAsks), i = waits.find(x => x.id === asked?.id) ?? waits[0], had = asked?.id
    if (!i !== !asked || i && i.id !== asked!.id) asked = i && { id: i.id, n: 0, answers: {}, kept: !!field.value.trim() || images.length + pieces.length > 0 }
    const from = document.activeElement, here = askBox.contains(from), typing = from === field
    put(askBox, i && page ? ownAskHTML(i, page, asked!.n, waits.length - 1, asked!.kept) : '')
    askBox.hidden = !i
    askBox.setAttribute('aria-label', i && page ? `${page.title} needs your answer` : '')
    get('[data-own-frame]').toggleAttribute('data-asking', !!i)
    // Return would have sent what he was writing, so the keyboard goes to the question and not into its field.
    if (i && i.id !== had && (typing || here)) askBox.focus({ preventScroll: true })
    // Never into something half written, which a second Return would send. Tab goes on.
    else if (!i && here) (field.value || images.length || pieces.length ? get('[data-own-frame]') : field).focus({ preventScroll: true })
  }
  const chosen = () => [...askBox.querySelectorAll<HTMLElement>('[data-own-choice][aria-checked=true]')].map(b => b.dataset.ownChoice!)
  function ready() {
    const go = askBox.querySelector<HTMLButtonElement>(':is([data-own-act=answers], [data-own-act=instead])')
    if (go) go.disabled = !reply()?.value.trim() && !chosen().length
  }
  function pickOne(b: HTMLElement) {
    const on = b.ariaChecked !== 'true'
    if (b.role === 'radio') for (const x of askBox.querySelectorAll('[data-own-choice]')) x.setAttribute('aria-checked', 'false')
    b.setAttribute('aria-checked', String(on))
    ready()
  }
  function step(n: number) {
    const i = askedItem()
    if (!i || !page) return
    asked!.n = n
    put(askBox, ownAskHTML(i, page, n, page.order.filter(id => ownAsks(items.get(id))).length - 1, asked!.kept))
    const was = asked!.answers[ownQuestions(i)[n].question]
    if (was !== undefined) for (const b of askBox.querySelectorAll<HTMLElement>('[data-own-choice]')) if (was.split(', ').includes(b.dataset.ownChoice!)) b.setAttribute('aria-checked', 'true')
    ready()
    askBox.focus({ preventScroll: true })
  }
  function answer() {
    const i = askedItem(), words = reply()?.value.trim() ?? ''
    if (!i) return
    const all = ownQuestions(i), q = all[asked!.n]
    if (!q) { if (words) void settle({ action: 'answer', id: i.id, behavior: 'deny', message: words }); return }
    // His own words take the place of the one choice, and go with several.
    const said = [...(words && !q.multiSelect ? [] : chosen()), ...(words ? [words] : [])]
    if (!said.length) return
    asked!.answers[q.question] = said.join(', ')
    if (asked!.n < all.length - 1) return step(asked!.n + 1)
    void settle({ action: 'answer', id: i.id, behavior: 'allow', answers: asked!.answers })
  }
  // One press is one answer. It can be pressed again only if the answer didn't go.
  async function settle(request: { action: string; [more: string]: unknown }) {
    const parts = [...askBox.querySelectorAll<HTMLButtonElement | HTMLTextAreaElement>('button, textarea')].filter(x => !x.disabled), on = parts.find(x => x === document.activeElement)
    for (const x of parts) x.disabled = true
    if (on) askBox.focus({ preventScroll: true })
    if (await act(request)) return
    for (const x of parts) x.disabled = false
    on?.focus({ preventScroll: true })
  }

  // ---- The menus under the box ----
  let menu: { el: HTMLElement; what: 'mode' | 'model'; more: boolean } | undefined
  const picker = (what: string) => picks.querySelector<HTMLElement>(`[data-own-pick="${what}"]`)
  function shut(back = false) {
    if (!menu) return
    const { el: list, what } = menu
    menu = undefined
    list.remove()
    picker(what)?.setAttribute('aria-expanded', 'false')
    if (back) picker(what)?.focus()
  }
  // Drawn again when what it shows has changed, with the keyboard where it was.
  function fill() {
    if (!menu || !page) return
    const html = ownMenuHTML(page, menu.what, menu.more), on = menu.el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset : undefined
    if (menu.el.dataset.drawn === html) return
    put(menu.el, html)
    if (on) (menu.el.querySelector<HTMLElement>(`[data-own-set="${on.ownSet}"][data-value="${CSS.escape(on.value ?? '')}"]:enabled`) ?? choices()[0])?.focus({ preventScroll: true })
  }
  const choices = () => [...menu!.el.querySelectorAll<HTMLButtonElement>('button:enabled')]
  function choose(what: 'mode' | 'model') {
    const same = menu?.what === what, button = picker(what)
    shut()
    if (same || !page || !button) return
    const list = document.createElement('div')
    list.dataset.blockMenu = ''
    list.dataset.ownMenu = what
    list.setAttribute('role', 'menu')
    list.setAttribute('aria-label', what === 'mode' ? `What ${page.title} does without asking` : 'Model')
    menu = { el: list, what, more: false }
    fill()
    get('[data-own-box]').append(list)
    const box = list.offsetParent!.getBoundingClientRect(), at = button.getBoundingClientRect()
    list.style.left = Math.max(0, Math.min(at.left - box.left, box.width - list.offsetWidth)) + 'px'
    list.style.top = 'auto'
    list.style.bottom = box.bottom - at.top + 4 + 'px'
    list.style.maxHeight = at.top - 48 + 'px'
    button.setAttribute('aria-expanded', 'true')
    list.addEventListener('pointermove', ev => (ev.target as Element).closest<HTMLElement>('button:enabled')?.focus({ preventScroll: true }))
    list.addEventListener('click', ev => {
      ev.stopPropagation()
      const b = (ev.target as Element).closest<HTMLButtonElement>('button:enabled')
      if (!b || !menu) return
      if ('ownMore' in b.dataset) { const n = choices().indexOf(b); menu.more = true; fill(); return choices()[n]?.focus() }
      const action = b.dataset.ownSet!, value = b.dataset.value
      // A level is often tried against another, so the menu stays for it.
      if (action !== 'effort') shut(true)
      if (b.ariaChecked !== 'true') void act({ action, value }).then(refresh)
    })
    list.addEventListener('keydown', ev => {
      const all = choices(), now = document.activeElement as HTMLButtonElement, across = !!now.closest('[data-own-levels]')
      const by = ({ ArrowDown: 1, ArrowUp: -1, ...(across ? { ArrowRight: 1, ArrowLeft: -1 } : {}) } as Record<string, number>)[ev.key]
      if (by) {
        // Up and Down pass over the levels, which stand side by side, as one.
        const stops = across && /Up|Down/.test(ev.key) ? all.filter(b => b === now || !b.closest('[data-own-levels]')) : across ? all.filter(b => b.closest('[data-own-levels]')) : all.filter(b => !b.closest('[data-own-levels]') || b.ariaChecked === 'true')
        stops[(stops.indexOf(now) + by + stops.length) % stops.length].focus()
      } else if (ev.key === 'Home' || ev.key === 'End') all.at(ev.key === 'Home' ? 0 : -1)!.focus()
      else if (ev.key === 'Escape' || ev.key === 'Tab') { shut(true); if (ev.key === 'Tab') return }
      else return
      ev.preventDefault()
      ev.stopPropagation()
    })
    list.addEventListener('focusout', ev => { if (menu?.el === list && ev.relatedTarget && !list.contains(ev.relatedTarget as Node) && ev.relatedTarget !== picker(what)) shut() })
    ;(choices().find(b => b.ariaChecked === 'true') ?? choices()[0])?.focus()
  }
  document.addEventListener('pointerdown', ev => { if (menu && !menu.el.contains(ev.target as Node) && !picker(menu.what)?.contains(ev.target as Node)) shut() })

  // ---- / for commands and @ for anything it can be given ----
  type Offer = { value: string; about?: string; piece?: OwnPiece; picture?: true }
  let found: Offer[] = [], at = 0, from = 0, asking = 0
  async function offer() {
    const mine = ++asking, left = field.value.slice(0, field.selectionStart)
    const slash = /^\/([\w:-]*)$/.exec(left), file = /(?:^|\s)@([^\s@]*)$/.exec(left)
    let next: typeof found = []
    if (slash && page) {
      from = 0
      const q = slash[1].toLowerCase()
      next = page.commands.filter(c => c.name.toLowerCase().includes(q)).sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q))).slice(0, 12).map(c => ({ value: '/' + c.name, about: c.about }))
    } else if (file) {
      from = left.length - file[1].length - 1
      const q = file[1].toLowerCase(), named = things().filter(t => t.name.toLowerCase().includes(q)).slice(0, q ? 6 : 3)
      const files = (await port.files(name, file[1]).catch(() => [])).slice(0, q ? 12 : 5)
      next = [...(q ? [] : [{ value: 'Picture from this Mac', picture: true as const }]),
        ...named.map(t => ({ value: t.name, about: t.what, piece: { kind: 'link' as const, name: t.name, text: `[${t.name.replace(/[[\]\n]/g, ' ').trim() || t.what}](${t.href})` } })),
        ...files.map(f => ({ value: f, about: 'File', piece: { kind: 'file' as const, name: f.split('/').at(-1)!, text: '@' + (f.includes(' ') ? `"${f}"` : f) } }))]
    }
    if (mine !== asking) return
    found = next
    at = 0
    paintOffers()
  }
  function paintOffers() {
    offers.hidden = !found.length
    offers.replaceChildren(...found.map((f, n) => {
      const li = document.createElement('li')
      li.id = `${offers.id}-${n}`
      li.setAttribute('role', 'option')
      li.setAttribute('aria-selected', String(n === at))
      li.append(f.value)
      if (f.about) { const s = document.createElement('small'); s.textContent = f.about; li.append(s) }
      li.onmousedown = ev => { ev.preventDefault(); at = n; take() }
      return li
    }))
    if (found.length) { field.setAttribute('aria-activedescendant', `${offers.id}-${at}`); offers.children[at].scrollIntoView({ block: 'nearest' }) }
    else field.removeAttribute('aria-activedescendant')
  }
  function take() {
    const { value, piece, picture } = found[at]
    field.setRangeText(piece || picture ? '' : value + ' ', from, field.selectionStart, 'end')
    edited(from)
    found = []
    if (piece && !pieces.some(p => p.text === piece.text)) { pieces = [...pieces, piece]; paintPieces() }
    if (picture) chooser.click()
    paintOffers()
    controls()
  }

  // ---- Pictures, files, places in Marlotte and long text ----
  let peeked: OwnPiece | undefined
  function paintPieces() {
    if (peeked && !pieces.includes(peeked)) peeked = undefined
    pieceRow.innerHTML = images.map(ownPictureHTML).join('') + pieces.map((p, n) => ownPieceHTML(p, n, p === peeked)).join('')
    if (peeked) { const text = document.createElement('pre'); text.tabIndex = 0; text.textContent = peeked.text; pieceRow.append(text) }
  }
  chooser.addEventListener('change', () => { add(chooser.files ?? []); chooser.value = ''; field.focus() })
  function add(files: Iterable<File>) {
    for (const f of files) if (/^image\/(png|jpeg|gif|webp)$/.test(f.type)) {
      const r = new FileReader()
      r.onload = async () => {
        const src = String(r.result), file = await port.draft.picture(src).catch(() => false as const)
        images = [...images, { src, name: f.name.slice(0, 200) || `Picture ${images.length + 1}`, ...(file ? { file } : {}) }]
        paintPieces()
        controls()
        follow()
      }
      r.readAsDataURL(f)
    }
  }

  // Its own keys and presses: the crew page around it has others for the same names.
  el.addEventListener('keydown', ev => {
    // The window's own: this conversation, and the sidebar.
    if (ev.metaKey && ['j', '\\'].includes(ev.key.toLowerCase())) return
    ev.stopPropagation()
    // Beside a Page, Escape puts the conversation away and leaves the work going.
    if (ev.key === 'Escape' && ['beside', 'here'].includes(el.dataset.view!) && !found.length && !ev.isComposing) { ev.preventDefault(); return then?.() }
    if (ev.altKey && !ev.metaKey && !ev.ctrlKey && (ev.code === 'KeyM' || ev.code === 'KeyP')) { ev.preventDefault(); return choose(ev.code === 'KeyM' ? 'model' : 'mode') }
    if (askBox.contains(ev.target as Node)) {
      const at = ev.target as HTMLElement, options = [...askBox.querySelectorAll<HTMLElement>('[data-own-choice]')], by = ({ ArrowDown: 1, ArrowUp: -1 } as Record<string, number>)[ev.key]
      if (at === reply()) { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); if (!ev.repeat) answer() } }
      else if (/^[1-9]$/.test(ev.key) && options[+ev.key - 1]) { ev.preventDefault(); pickOne(options[+ev.key - 1]); options[+ev.key - 1].focus() }
      else if (by && options.length) { ev.preventDefault(); options[at === askBox ? by > 0 ? 0 : options.length - 1 : (options.indexOf(at) + by + options.length) % options.length].focus() }
      if (ev.key === 'Escape' && busy()) { ev.preventDefault(); void act({ action: 'stop' }) }
      return
    }
    if (ev.target !== field) return
    if (found.length && !ev.isComposing) {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); at = (at + (ev.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length; return paintOffers() }
      if (ev.key === 'Tab' || (ev.key === 'Enter' && !ev.shiftKey && field.value.slice(from, field.selectionStart) !== found[at].value)) { ev.preventDefault(); return take() }
      if (ev.key === 'Escape') { ev.preventDefault(); found = []; return paintOffers() }
    }
    if (ev.key === 'Escape' && busy()) { ev.preventDefault(); return void act({ action: 'stop' }) }
    if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return
    ev.preventDefault()
    if (!ev.repeat) void send(now(ev.altKey && working()))
  })
  el.addEventListener('input', ev => {
    if (ev.target === field) edited(field.value.length)
    ev.stopPropagation()
    if (ev.target === reply()) return ready()
    if (ev.target !== field) return
    controls()
    follow()
    void offer()
  })
  el.addEventListener('paste', ev => { const files = ev.clipboardData?.files; if (files?.length) { ev.preventDefault(); return add(files) }
    // Long text stands apart, so what the owner writes about it stays in sight.
    const text = ev.clipboardData?.getData('text/plain') ?? ''
    if (ev.target !== field || text.length <= 600 && text.split('\n').length <= 8) return
    ev.preventDefault()
    pieces = [...pieces, { kind: 'text', text, name: 'Pasted text' }]
    paintPieces()
    controls()
  })
  el.addEventListener('dragover', ev => { if (ev.dataTransfer?.types.includes('Files')) ev.preventDefault() })
  el.addEventListener('drop', ev => { if (ev.dataTransfer?.files.length) { ev.preventDefault(); add(ev.dataTransfer.files) } })
  el.addEventListener('submit', ev => ev.preventDefault())
  el.addEventListener('change', ev => ev.stopPropagation())
  async function may() {
    const out = await port.act({ action: 'may', role: name }).catch(() => false as const), more = head.querySelector<HTMLElement>('[data-own-act=more]')
    if (!out || !out.may) { feedback.textContent = 'Marlotte’s Engine isn’t answering, so this can’t be shown now.'; return }
    if (more && page) noteUnder(document.querySelector<HTMLElement>('main-host')!, more, `What ${page.title} may do`, ownMayHTML(page.title, out.may))
  }
  // Nothing is drawn inside a line until it is opened: some hold a lot.
  el.addEventListener('click', ev => {
    ev.stopPropagation()
    const target = ev.target as Element
    const summary = target.closest('summary'), row = target.closest<HTMLElement>('[data-id]')
    if (summary && row && !summary.closest('[data-own-card]')) {
      ev.preventDefault()
      const id = row.dataset.id!, i = items.get(id)
      opened.has(id) ? opened.delete(id) : opened.add(id)
      draw(above(i)?.id ?? id)
      return el.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] summary`)?.focus({ preventScroll: true })
    }
    const what = target.closest<HTMLElement>('button[data-own-pick]:enabled')?.dataset.ownPick
    if (what) return choose(what as 'mode' | 'model')
    const shot = target.closest<HTMLElement>('[data-own-picture-drop]')?.dataset.ownPictureDrop
    if (shot) { images = images.filter((_, n) => n !== +shot); paintPieces(); controls(); return field.focus() }
    const option = target.closest<HTMLElement>('[data-own-choice]:enabled'), drop = target.closest<HTMLElement>('[data-own-piece-drop]')?.dataset.ownPieceDrop, peek = target.closest<HTMLElement>('[data-own-peek]')?.dataset.ownPeek
    if (option) return pickOne(option)
    if (drop) { pieces = pieces.filter((_, n) => n !== +drop); paintPieces(); controls(); return field.focus() }
    if (peek) { peeked = peeked === pieces[+peek] ? undefined : pieces[+peek]; paintPieces(); return pieceRow.querySelector<HTMLElement>(`[data-own-peek="${peek}"]`)?.focus() }
    const b = target.closest<HTMLButtonElement>('button[data-own-act]:enabled')
    if (!b) return
    const action = b.dataset.ownAct!, id = row?.dataset.id
    if (action === 'about') { removed = open ? key(open) : ''; say(undefined); return field.focus() }
    if (action === 'leave') return then?.()
    if (action === 'send' || action === 'later') return void send(now(action === 'later'))
    if (action === 'add') {
      const at = field.selectionStart
      field.focus()
      field.setRangeText((at && !/\s/.test(field.value[at - 1]) ? ' ' : '') + '@', at, field.selectionEnd, 'end')
      edited(at)
      controls()
      return void offer()
    }
    if (action === 'more') return menuUnder(document.querySelector<HTMLElement>('main-host')!, b, 'Conversation', [['New conversation', () => void act({ action: 'new' }), busy() || !page?.session],
      // Where the work happens is the Ship's, so it is here and not in the box.
      ...(page?.project && page.git !== false ? [[(page.direct ? 'Work in a separate copy' : 'Work in your own files') + (page.session ? ', in a new conversation' : ''), () => void act({ action: 'place', value: page!.direct ? 'copy' : 'project' }), busy()] as [string, () => void, boolean]] : []),
      ...(page?.project ? [[`Change this Ship’s folder (${page.name_of_project})`, () => void act({ action: 'project' }), busy()] as [string, () => void, boolean]] : []),
      [`What ${page!.title} may do`, () => void may()]])
    if (action === 'read') return then?.()
    if (action === 'back') return step(asked!.n - 1)
    if (action === 'answers' || action === 'instead') return answer()
    if (['allow', 'always', 'deny'].includes(action) && asked) return void settle({ action: 'answer', id: asked.id, behavior: action })
    if (['again', 'drop', 'repeat'].includes(action) && id) return void once(row!, { action, id })
    void act({ action }).then(() => { if (action === 'project') field.focus() })
  })
  // Put away, it is still read while a new Voyage waits in it to be recorded.
  port.changed(() => { if (shown() || host()?.awaited?.()) void refresh() })
  const show = async () => { await refresh(); follow(); void port.act({ action: 'open', role: name }).catch(() => {}) }
  const key = (a: OwnOpen) => `${a.kind} ${a.key ?? a.id}`
  const within = () => !!open && el.dataset.view === 'beside'
  // Beside a page, that is what it is about, whatever was asked about before he opened it.
  const tagged = (): OwnOpen | undefined => !within() || about && given === key(open!) ? about : key(open!) !== removed ? open : undefined
  const hint = () => { if (page) field.placeholder = tagged()?.kind === 'New Voyage' ? 'What do you want to get done?' : `Message ${page.title}` }
  function tags() { const a = tagged(); put(tag, a ? ownAboutHTML(a, true) : ''); hint() }
  function say(next?: OwnAbout, from = '') { about = next; given = from; tags(); void keep() }
  return {
    el,
    place(host: HTMLElement, view: 'whole' | 'box' | 'here' | 'beside' = 'whole', next?: () => void) {
      then = next
      el.dataset.view = view
      tags()
      if (el.parentElement === host) return
      // Moved with the keyboard in it, it keeps it.
      const on = el.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined
      shut()
      host.replaceChildren(el)
      last = 0
      pinned = true
      on?.focus({ preventScroll: true })
      void show()
    },
    // The Voyages moved, so their cards may have too.
    voyages: () => cards.redraw(),
    // What the owner has open beside it. Another one brings the tag back.
    beside(next?: OwnOpen) {
      if (next && open && key(next) !== key(open)) removed = ''
      open = next
      tags()
    },
    // Ready to write in, about something if it is given. Words already there are kept, below the new ones.
    start({ text, about }: { text?: string; about?: OwnAbout } = {}) {
      if (about) say(about, within() ? key(open!) : '')
      if (text && !field.value.includes(text)) { field.value = [text, field.value].filter(Boolean).join('\n'); edited(0) }
      controls()
      field.focus()
      field.setSelectionRange(field.value.length, field.value.length)
    },
  }
}
