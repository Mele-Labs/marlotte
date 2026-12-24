// Wires one crew member's conversation: components/own-session.ts draws it, main runs it.
import { menuUnder } from './page-list'
import { byHand } from './settles'
import { ownCards, type CardHost } from './own-cards'
import { belowHTML, cardParts, pageNamed, pageNames, type CardPart } from '../components/own-cards'
import { onlyVoyageWords } from '../components/crew-conversation'
import { ownAboutHTML, ownBarHTML, ownMenuHTML, ownMenus, ownBoxHTML, ownHeadHTML, ownItemHTML, ownNoticeHTML, type OwnAbout, type OwnDraft, type OwnOpen, type OwnPicture, type OwnItem, type OwnPage, type OwnPort } from '../components/own-session'

// The one conversation with a crew member, wherever it is shown: Home, their page, or beside a Page.
// `place` moves it there. The host gives it a height and nothing else: what was said scrolls inside,
// and the message box stays at the foot. In the `box` view only the message box shows, until something
// is sent; then what was said takes the space above it and `then` tells the host. In the `beside` view it
// stands next to what the owner has open, and `then` closes it.
export function ownConversation(port: OwnPort, name: string, host: () => CardHost | undefined = () => undefined) {
  const el = document.createElement('article')
  el.dataset.own = name
  el.innerHTML = ownBoxHTML(name)
  const get = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!
  const head = get('[data-own-head]'), thread = get('[data-own-thread]'), notice = get('[data-own-notice]'), field = get<HTMLTextAreaElement>('textarea'),
    picks = get('[data-own-picks]'), offers = get('[data-own-offers]'), pictures = get('[data-own-pictures]'), feedback = get('[data-own-feedback]'),
    sendButton = get<HTMLButtonElement>('[data-own-act=send]'), stopButton = get<HTMLButtonElement>('[data-own-act=stop]')
  const items = new Map<string, OwnItem>(), rows = new Map<string, HTMLElement>(), opened = new Set<string>()
  let then: (() => void) | undefined
  const scroller = get('[data-own-scroll]'), tag = get('[data-own-about]')
  // `about` was given with the words. `open` is what stands beside the conversation, until the owner removes it.
  // `given` is what was open here when `about` was given, if anything was.
  let page: OwnPage | undefined, about: OwnAbout | undefined, given = '', open: OwnOpen | undefined, removed = '', last = 0, drew = 0, images: OwnPicture[] = [], pinned = true, reading: Promise<void> | undefined, again = false
  const shown = () => el.isConnected && !el.closest('[hidden]')
  // The lines that are cards, and what the Pages in them are called.
  let parts = new Map<string, CardPart[]>(), pages = new Map<string, string>()
  const cards = ownCards(host, { read: () => refresh(), write: () => field.focus(), shown: () => shown() && thread.checkVisibility() && document.visibilityState === 'visible',
    steady, near, toPlan, onward: () => { held = undefined; pinned = true; last = 0; follow() } })

  // The page follows its newest line until the owner scrolls away from it, or First mate asks them something. A new
  // quiz or plan is brought into view, its heading first, and what is said after it doesn't push it away.
  // `held` is that line, and `seen` those brought up before. What they can't see yet has a button, `below`.
  let held: string | undefined, seen = new Set<string>(), waiting = new Set<string>(), unseen: string | undefined
  const below = document.createElement('div')
  below.dataset.ownBelow = ''
  below.hidden = true
  scroller.after(below)
  const edge = () => { const top = scroller.getBoundingClientRect().top; return { top: top + head.offsetHeight + 16, foot: top + scroller.clientHeight - 16 } }
  const move = (by: number) => { scroller.scrollTop += by; last = scroller.scrollTop }
  const paintBelow = () => {
    const row = unseen && rows.get(unseen)
    if (!row || row.getBoundingClientRect().top < edge().foot - 24) unseen = undefined
    below.hidden = !unseen
    if (unseen) put(below, belowHTML(cards.waits(unseen)))
  }
  // A card that gets shorter as it is drawn moves the page too, and that is no word of theirs. Assistive technology
  // scrolls with no wheel or key, so a move with nothing drawn just before it is theirs as well.
  scroller.addEventListener('scroll', () => {
    if (!shown()) return
    if (Math.abs(scroller.scrollTop - last) > 1) {
      last = scroller.scrollTop
      if (byHand() || performance.now() - drew > 300) {
        held = undefined
        pinned = last + scroller.clientHeight >= scroller.scrollHeight - 24
      }
    }
    paintBelow()
  }, { passive: true })
  // The part of a line that asks, at the top of the view. A press on it needs the keyboard there too.
  const asks = (id: string) => rows.get(id)?.querySelector<HTMLElement>(cards.waits(id) === 'plan' ? '[data-own-plan]' : '[data-own-quiz]') ?? rows.get(id)
  function bring(id: string) {
    const at = asks(id)
    if (!at) return
    move(at.getBoundingClientRect().top - edge().top)
    held = id
    pinned = false
  }
  // Only as far as it takes to see all of it, or its start.
  function near(at: Element) {
    // The answers settled follow the conversation, as what comes next is under them.
    if (!shown() || (pinned && at.matches('[data-quiz]:not([data-question])'))) return
    const r = at.getBoundingClientRect(), { top, foot } = edge()
    if (r.top < top || r.bottom > foot) move(r.top < top || r.height > foot - top ? r.top - top : r.bottom - foot)
    held = at.closest<HTMLElement>('[data-own-item]')?.dataset.id
    pinned = false
    paintBelow()
  }
  // The plan's card, where First mate made it.
  function toPlan(slug: string): boolean {
    const id = [...parts].find(([id, p]) => { const i = items.get(id); return p.includes('plan') && i?.kind === 'tool' && i.card?.voyage === slug })?.[0], at = id && asks(id)
    if (!at) return false
    bring(id)
    paintBelow()
    at.querySelector<HTMLElement>('[id$=approve-title]')?.focus({ preventScroll: true })
    return true
  }
  // Drawn again, what they are looking at stays where it is.
  function steady(draw: () => void) {
    drew = performance.now()
    // Where a card that got shorter left the page, read now, as its scroll event can come late.
    if (pinned || !shown()) { draw(); if (!byHand()) last = scroller.scrollTop; return }
    const { top } = edge(), id = held ?? [...thread.children].find(x => x.getBoundingClientRect().bottom > top)?.getAttribute('data-id')
    const where = () => id ? rows.get(id)?.getBoundingClientRect().top : undefined, was = where()
    draw()
    const now = where()
    move(was === undefined || now === undefined ? 0 : now - was)
    paintBelow()
  }
  // What the last change brought.
  function arrive(fresh: string[]) {
    if (!shown() || !scroller.clientHeight || !page) return
    const on = document.activeElement, writing = thread.contains(on) && !!on!.closest('[data-question], [data-approve-form], section[data-waiting]')
    const now = new Set(page.order.filter(id => cards.waits(id)))
    // Answered: what comes of it is what they want to see next.
    if ([...waiting].some(id => !now.has(id) && (held === id || rows.get(id)?.contains(on)))) { held = undefined; pinned = true; last = 0 }
    waiting = now
    // One they have written past is one they have left.
    const said = page.order.map(id => { const i = items.get(id); return i?.kind === 'you' && !i.answers }).lastIndexOf(true)
    const next = page.order.slice(said + 1).filter(id => now.has(id) && !seen.has(id)).at(-1)
    for (const id of now) seen.add(id)
    if (next && !writing && (pinned || held)) bring(next)
    // At a question, more talk under it can wait. Only another thing that asks is worth a word.
    else unseen = next ?? unseen ?? (pinned || held ? undefined : fresh.find(id => rows.has(id) && items.get(id)?.kind !== 'you'))
    paintBelow()
  }
  below.onclick = () => {
    const id = unseen
    if (id && cards.waits(id)) { bring(id); asks(id)?.querySelector<HTMLElement>(':is([id$=quiz-title], [id$=approve-title])')?.focus({ preventScroll: true }) }
    else { held = undefined; pinned = true; last = 0; field.focus({ preventScroll: true }); follow() }
    paintBelow()
  }
  const follow = () => {
    if (!pinned || !shown()) return
    held = undefined
    // Nor while they answer a question here, which would move under them.
    if (thread.contains(document.activeElement) && document.activeElement!.closest('[data-question], [data-approve-form]')) { if (!byHand()) last = scroller.scrollTop; return }
    // Scrolled up since, though its event hasn't come yet.
    if (scroller.scrollTop < Math.min(last, scroller.scrollHeight - scroller.clientHeight) - 1 && byHand()) { pinned = false; return }
    scroller.scrollTop = scroller.scrollHeight
    last = scroller.scrollTop
    drew = performance.now()
  }

  new ResizeObserver(() => { follow(); paintBelow() }).observe(scroller)

  const put = (host: HTMLElement, html: string) => { if (host.dataset.drawn === html) return; host.dataset.drawn = html; host.innerHTML = html }
  // What a helper does is folded under its line. What waits for the owner never is.
  const above = (i?: OwnItem) => i?.kind === 'tool' && i.parent && i.ask?.state !== 'waiting' ? [...items.values()].find(x => x.kind === 'tool' && x.use === i.parent) : undefined
  function draw(id: string) {
    const i = items.get(id)
    if (!i || !page) return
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
        const dirty = new Set<string>(), known = new Set(items.keys())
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
        steady(() => {
        const there = new Set(next.order)
        for (const id of [...items.keys()]) if (!there.has(id)) { items.delete(id); rows.get(id)?.remove(); rows.delete(id); cards.drop(id) }
        // A line can become a card, or stop being one, because of another.
        const all = next.order.flatMap(id => items.get(id) ?? []), was = parts, named = pages
        parts = cardParts(all)
        pages = pageNames(all)
        for (const i of all) if (i.kind === 'tool' && (String(was.get(i.id)) !== String(parts.get(i.id)) || pageNamed(i, named) !== pageNamed(i, pages))) dirty.add(above(i)?.id ?? i.id)
        for (const id of dirty) draw(id)
        let at: Element | null = thread.firstElementChild
        for (const id of next.order) {
          const row = rows.get(id), i = items.get(id)
          if (!row || above(i)) continue
          if (row === at) at = at.nextElementSibling
          else thread.insertBefore(row, at)
        }
        })
        arrive(next.order.filter(id => !known.has(id)))
        put(head, ownHeadHTML(next, el.dataset.view === 'beside'))
        const words = ownNoticeHTML(next)
        put(notice, words)
        notice.hidden = !words
        // The one the keyboard is on is drawn again under it.
        const on = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-own-pick]')?.dataset.ownPick
        put(picks, ownBarHTML(next))
        if (menu) picker(menu.what)?.setAttribute('aria-expanded', 'true')
        if (on && el.contains(picks) && !picks.contains(document.activeElement)) picker(on)?.focus({ preventScroll: true })
        field.placeholder = `Message ${next.title}`
        field.setAttribute('aria-label', `Message ${next.title}`)
        el.dataset.state = next.state
        controls()
        follow()
      } while (again)
  }
  // ---- The message box ----
  // Main keeps it as it is written, words and pictures, and only main knows what was sent. This shows it.
  let kept = '', had = false, keeping = false, unkept = false, pressing = false, going: Pressed | undefined, pressed: Pressed[] = []
  const draft = (): OwnDraft => ({ text: field.value, ...(about ? { about } : {}), ...(images.length ? { pictures: images.filter(p => p.file).map(({ name, file }) => ({ name, file })) } : {}) })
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
    if (was.about && !about) say(was.about)
    if (was.text) field.value = [was.text, field.value].filter(Boolean).join('\n')
    if (was.missing) feedback.textContent = `${was.missing.join(', ')} ${was.missing.length === 1 ? 'is' : 'are'} missing from this Mac, so ${was.missing.length === 1 ? 'it' : 'they'} won’t be sent. Attach ${was.missing.length === 1 ? 'it' : 'them'} again.`
    if (was.unread) feedback.textContent = 'Marlotte couldn’t read the words you hadn’t sent. The file is still on this Mac.'
    paintPictures()
    controls()
  }, () => {})

  const busy = () => !!page && ['starting', 'working', 'waiting'].includes(page.state)
  function controls() {
    const words = !!field.value.trim() || images.length > 0, unsaid = onlyVoyageWords(field.value) && !images.length
    sendButton.disabled = !words || unsaid || !page
    // One button: Stop while it works, until there are words to send.
    sendButton.hidden = busy() && !words
    stopButton.hidden = !busy() || words
    void keep()
  }

  const refusals: Record<string, string> = { project: 'Choose a project first.', unsaved: 'Not sent: Marlotte couldn’t write it down on this Mac. Your words are still here.', busy: 'Stop the current turn first.', state: 'That’s no longer waiting.', cancelled: '' }
  async function act(request: { action: string; [more: string]: unknown }) {
    let out: Awaited<ReturnType<OwnPort['act']>>
    try { out = await port.act({ role: name, ...request }) } catch { out = false }
    feedback.textContent = out && out.ok ? '' : out && out.why ? out.why : out && out.refused !== undefined ? refusals[out.refused] ?? '' : 'That didn’t go through. Try again.'
    return !!out && !!out.ok
  }
  // One press is one answer. The card can be pressed again only if the answer didn't go.
  async function reply(row: HTMLElement, request: { action: string; [more: string]: unknown }) {
    const parts = [...row.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input')], on = parts.find(x => x === document.activeElement)
    for (const x of parts) x.disabled = true
    const ok = await act(request)
    if (!ok) for (const x of parts) x.disabled = false
    // Disabled, it loses the keyboard, now or when the page is next drawn. Never into something half
    // written, which a second Return would send.
    if (on && !(ok && (field.value || images.length)) && [document.body, on].includes(document.activeElement as HTMLElement)) (ok ? field : on).focus({ preventScroll: true })
  }
  // One press: the words and pictures that were there, and what it was about. `there` until its words in the box are changed.
  type Pressed = { text: string; images: OwnPicture[]; beside?: OwnOpen; there: boolean; saved?: ReturnType<NonNullable<OwnOpen['save']>> }
  const says = (p: Pressed) => p.images.length > 0 || !!p.text.trim() && !onlyVoyageWords(p.text)
  async function send(press: Pressed = { text: field.value, images, beside: tagged(), there: true }) {
    if (!says(press) || !page) return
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
    // Sending is reason enough to ask where. The words wait in the box, and what is there then is what goes.
    if (!page.project) {
      const chosen = await act({ action: 'project' })
      Object.assign(press, { text: field.value, images, there: true })
      if (!chosen || !says(press)) { going = undefined; pressed = []; return }
    }
    const { text, images: sent, beside } = press
    pressing = true
    const ok = await act({ action: 'send', text, pictures: sent.map(({ name, file, src }) => file ? { name, file } : { name, src }), ...(beside ? { about: beside } : {}) })
    pressing = false
    going = undefined
    // It is in the conversation now. What was added meanwhile is the next one's, and words he wrote over it stay whole.
    const off = press.there ? text.length : 0
    if (ok) {
      if (behind) feedback.textContent = 'Sent, but your latest changes to this Page aren’t saved. First mate reads the last saved version.'
      field.value = field.value.slice(off)
      images = images.filter(p => !sent.includes(p))
      kept = ''
      pinned = true
      last = 0
      if (el.dataset.view === 'box') { el.dataset.view = 'whole'; then?.() }
      // The next ones are about whatever is open then.
      say(undefined)
      paintPictures()
      offer()
    }
    controls()
    // What is left of each later press. Words he has changed since wait for him.
    pressed = !ok ? [] : pressed.filter(p => p.there).map(p => ({ ...p, text: p.text.slice(off), images: p.images.filter(x => !sent.includes(x)) })).filter(says)
    const next = pressed.shift()
    if (next) void send(next)
  }
  // The box changed from here on, so a press whose words reach past that is no longer what is there.
  function edited(from: number) {
    for (const p of [going, ...pressed]) if (p && (from < p.text.length || !field.value.startsWith(p.text))) p.there = false
  }
  field.addEventListener('beforeinput', () => edited(field.selectionStart))

  // ---- The menus under the box ----
  let menu: { el: HTMLElement; what: string } | undefined
  const picker = (what: string) => picks.querySelector<HTMLElement>(`[data-own-pick="${what}"]`)
  function shut(back = false) {
    if (!menu) return
    const { el: list, what } = menu
    menu = undefined
    list.remove()
    picker(what)?.setAttribute('aria-expanded', 'false')
    if (back) picker(what)?.focus()
  }
  function choose(what: 'project' | 'mode' | 'model') {
    const same = menu?.what === what
    shut()
    if (same || !page) return
    const list = document.createElement('div'), button = picker(what)!, { items: choices, label } = ownMenus(page)[what]
    list.dataset.blockMenu = ''
    list.setAttribute('role', 'menu')
    list.setAttribute('aria-label', label)
    list.innerHTML = ownMenuHTML(choices)
    get('[data-own-box]').append(list)
    const box = list.offsetParent!.getBoundingClientRect(), at = button.getBoundingClientRect()
    list.style.left = Math.max(0, Math.min(at.left - box.left, box.width - list.offsetWidth)) + 'px'
    list.style.top = 'auto'
    list.style.bottom = box.bottom - at.top + 4 + 'px'
    list.style.maxHeight = at.top - 48 + 'px'
    button.setAttribute('aria-expanded', 'true')
    menu = { el: list, what }
    const rows = [...list.children] as HTMLButtonElement[]
    rows.forEach((row, n) => {
      row.onpointermove = () => row.focus()
      row.onclick = ev => {
        ev.stopPropagation()
        const { act: action = what, value, on } = choices[n]
        shut(true)
        if (!on) void act({ action, value })
      }
    })
    list.addEventListener('keydown', ev => {
      const by = ({ ArrowDown: 1, ArrowUp: -1 } as Record<string, number>)[ev.key], now = rows.indexOf(document.activeElement as HTMLButtonElement)
      if (by) rows[(now + by + rows.length) % rows.length].focus()
      else if (ev.key === 'Home' || ev.key === 'End') rows.at(ev.key === 'Home' ? 0 : -1)!.focus()
      else if (ev.key === 'Escape') shut(true)
      else if (ev.key === 'Tab') return shut(true)
      else return
      ev.preventDefault()
      ev.stopPropagation()
    })
    list.addEventListener('focusout', ev => { if (menu?.el === list && !list.contains(ev.relatedTarget as Node) && ev.relatedTarget !== picker(what)) shut() })
    ;(rows.find(row => row.ariaChecked === 'true') ?? rows[0]).focus()
  }

  // ---- / for commands and @ for files ----
  let found: Array<{ value: string; about?: string }> = [], at = 0, from = 0, asking = 0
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
      next = (await port.files(name, file[1]).catch(() => [])).map(f => ({ value: '@' + (f.includes(' ') ? `"${f}"` : f) }))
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
    field.setRangeText(found[at].value + ' ', from, field.selectionStart, 'end')
    found = []
    paintOffers()
    controls()
  }

  // ---- Pictures ----
  function paintPictures() {
    pictures.replaceChildren(...images.map(({ src, name, file }, n) => {
      const one = document.createElement('div'), b = document.createElement('button'), img = document.createElement('img')
      b.type = 'button'
      b.setAttribute('aria-label', 'Remove ' + name)
      img.src = src
      img.alt = ''
      b.append(img)
      b.onclick = () => { images = images.filter((_, i) => i !== n); paintPictures(); controls(); field.focus() }
      one.append(b)
      if (!file) { const s = document.createElement('small'); s.textContent = 'This one can’t be kept. Send it before you quit.'; one.append(s) }
      return one
    }))
  }
  function add(files: Iterable<File>) {
    for (const f of files) if (/^image\/(png|jpeg|gif|webp)$/.test(f.type)) {
      const r = new FileReader()
      r.onload = async () => {
        const src = String(r.result), file = await port.draft.picture(src).catch(() => false as const)
        images = [...images, { src, name: f.name.slice(0, 200) || `Picture ${images.length + 1}`, ...(file ? { file } : {}) }]
        paintPictures()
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
    if (ev.key === 'Escape' && el.dataset.view === 'beside' && !found.length && !ev.isComposing) { ev.preventDefault(); return then?.() }
    if (ev.target instanceof HTMLInputElement && ev.key === 'Enter' && ev.target.matches('[data-own-reason]')) {
      ev.preventDefault()
      const id = ev.target.closest<HTMLElement>('[data-id]')?.dataset.id, message = ev.target.value
      if (id && message.trim()) void act({ action: 'answer', id, behavior: 'deny', message })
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
    if (!ev.repeat) void send()
  })
  el.addEventListener('input', ev => {
    if (ev.target === field) edited(field.value.length)
    ev.stopPropagation()
    if (ev.target !== field) return
    controls()
    follow()
    void offer()
  })
  el.addEventListener('paste', ev => { const files = ev.clipboardData?.files; if (files?.length) { ev.preventDefault(); add(files) } })
  el.addEventListener('dragover', ev => { if (ev.dataTransfer?.types.includes('Files')) ev.preventDefault() })
  el.addEventListener('drop', ev => { if (ev.dataTransfer?.files.length) { ev.preventDefault(); add(ev.dataTransfer.files) } })
  el.addEventListener('submit', ev => ev.preventDefault())
  el.addEventListener('change', ev => ev.stopPropagation())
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
    if (what) return choose(what as 'project' | 'mode' | 'model')
    const b = target.closest<HTMLButtonElement>('button[data-own-act]:enabled')
    if (!b) return
    const action = b.dataset.ownAct!, id = row?.dataset.id
    if (action === 'about') { removed = open ? key(open) : ''; say(undefined); return field.focus() }
    if (action === 'leave') return then?.()
    if (action === 'send') return void send()
    if (action === 'more') return menuUnder(document.querySelector<HTMLElement>('main-host')!, b, 'Conversation', [['New conversation', () => void act({ action: 'new' }), busy()]])
    if (action === 'answers' && id) {
      const i = items.get(id), answers: Record<string, string> = {}
      const all = i?.kind === 'tool' && Array.isArray(i.input.questions) ? i.input.questions as Array<{ question: string }> : []
      row!.querySelectorAll('fieldset').forEach((f, n) => {
        const picked = [...f.querySelectorAll<HTMLInputElement>('input:checked')].map(x => x.value), own = f.querySelector<HTMLInputElement>('[data-own-other]')!.value.trim()
        if (own) picked.push(own)
        if (picked.length) answers[all[n].question] = picked.join(', ')
      })
      if (Object.keys(answers).length < all.length) { feedback.textContent = 'Answer each question, or choose Skip.'; return }
      return void reply(row!, { action: 'answer', id, behavior: 'allow', answers })
    }
    if (['allow', 'always', 'deny'].includes(action) && id) return void reply(row!, { action: 'answer', id, behavior: action, message: row!.querySelector<HTMLInputElement>('[data-own-reason]')?.value })
    if (['again', 'drop', 'repeat'].includes(action) && id) return void reply(row!, { action, id })
    void act({ action }).then(() => { if (action === 'project') field.focus() })
  })
  port.changed(() => { if (shown()) void refresh() })
  const show = async () => { await refresh(); follow(); void port.act({ action: 'open', role: name }).catch(() => {}) }
  const key = (a: OwnOpen) => `${a.kind} ${a.key ?? a.id}`
  const within = () => !!open && el.dataset.view === 'beside'
  // Beside a page, that is what it is about, whatever was asked about before he opened it.
  const tagged = (): OwnOpen | undefined => !within() || about && given === key(open!) ? about : key(open!) !== removed ? open : undefined
  function tags() { const a = tagged(); put(tag, a ? ownAboutHTML(a, true) : '') }
  function say(next?: OwnAbout, from = '') { about = next; given = from; tags(); void keep() }
  return {
    el,
    place(host: HTMLElement, view: 'whole' | 'box' | 'beside' = 'whole', next?: () => void) {
      then = next
      el.dataset.view = view
      tags()
      if (el.parentElement === host) return
      host.replaceChildren(el)
      last = 0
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
