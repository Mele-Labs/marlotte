// Wires one crew member's conversation: components/own-session.ts draws it, main runs it.
import { menuUnder } from './menu'
import { copyText, paintRun, time, typedKey, openRest, restOn, ANSWER } from './command'
import { icon, type OwnRun } from '../components/command'
import { sends } from '../application/preferences'
import { onlyVoyageWords } from '../components/crew-conversation'
import { ownAboutHTML, ownBarHTML, ownMenuHTML, ownMenus, ownBoxHTML, ownHeadHTML, ownItemHTML, ownNoticeHTML, ownFolderHTML, type OwnAbout, type OwnDraft, type OwnOpen, type OwnPicture, type OwnItem, type OwnPage, type OwnPort } from '../components/own-session'

// The one conversation with a crew member, wherever it is shown: Home, their page, or beside a Page.
// `place` moves it there. The host gives it a height and nothing else: what was said scrolls inside,
// and the message box stays at the foot. In the `box` view only the message box shows, until something
// is sent; then what was said takes the space above it and `then` tells the host. In the `beside` view it
// stands next to what the owner has open, and `then` closes it. In the `block` view it is part of a Voyage's page.
export function ownConversation(port: OwnPort, name: string, how: () => Parameters<typeof sends>[1]) {
  const el = document.createElement('article')
  el.dataset.own = name
  el.innerHTML = ownBoxHTML(name)
  const get = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!
  const head = get('[data-own-head]'), thread = get('[data-own-thread]'), notice = get('[data-own-notice]'), field = get<HTMLTextAreaElement>('textarea'),
    picks = get('[data-own-picks]'), offers = get('[data-own-offers]'), pictures = get('[data-own-pictures]'), feedback = get('[data-own-feedback]'), unread = get('[data-own-unread]'),
    sendButton = get<HTMLButtonElement>('[data-own-act=send]'), stopButton = get<HTMLButtonElement>('[data-own-act=stop]')
  const items = new Map<string, OwnItem>(), rows = new Map<string, HTMLElement>(), opened = new Set<string>()
  let then: (() => void) | undefined
  const scroller = get('[data-own-scroll]'), tag = get('[data-own-about]')
  // `about` was given with the words. `open` is what stands beside the conversation, until the owner removes it.
  // `given` is what was open here when `about` was given, if anything was.
  let page: OwnPage | undefined, about: OwnAbout | undefined, given = '', open: OwnOpen | undefined, removed = '', last = 0, images: OwnPicture[] = [], pinned = true, reading = false, again = false
  const shown = () => el.isConnected && !el.closest('[hidden]')

  // The page follows its newest line until the owner scrolls away from it.
  scroller.addEventListener('scroll', () => { if (shown()) pinned = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 24 }, { passive: true })
  // Once a command is played it follows that command instead, so its output and its Stop stay in view.
  let watched: HTMLElement | undefined
  const watch = (block?: HTMLElement) => { watched = block; if (block) { pinned = false; last = scroller.scrollTop } }
  const follow = () => {
    if (!shown()) return
    if (watched) {
      if (!watched.isConnected || Math.abs(scroller.scrollTop - last) > 1) { watched = undefined; return }
      const all = scroller.getBoundingClientRect(), it = watched.getBoundingClientRect()
      if (it.bottom > all.bottom) scroller.scrollTop += Math.min(it.bottom - all.bottom, it.top - all.top - head.offsetHeight)
      last = scroller.scrollTop
      return
    }
    if (!pinned) return
    // Scrolled up since, though its event hasn't come yet.
    if (scroller.scrollTop < Math.min(last, scroller.scrollHeight - scroller.clientHeight) - 1) { pinned = false; return }
    scroller.scrollTop = scroller.scrollHeight
    last = scroller.scrollTop
  }

  new ResizeObserver(follow).observe(scroller)
  // Its title stays at the top, so what the keyboard moves to stops below it.
  new ResizeObserver(() => { thread.style.setProperty('--own-head', `${head.offsetHeight}px`) }).observe(head)

  const put = (host: HTMLElement, html: string) => { if (host.dataset.drawn === html) return; host.dataset.drawn = html; host.innerHTML = html }
  // What a helper does is folded under its line. What waits for the owner never is.
  const above = (i?: OwnItem) => i?.kind === 'tool' && i.parent && i.ask?.state !== 'waiting' ? [...items.values()].find(x => x.kind === 'tool' && x.use === i.parent) : undefined
  // The last time each command was played, by the message it is in. A run is drawn in that command's block.
  const runs = new Map<string, OwnRun>(), runKey = (of: string, block: number) => `${of} ${block}`
  let ticking: ReturnType<typeof setInterval> | undefined
  const blocks = (row: HTMLElement) => {
    const i = items.get(row.dataset.id!)
    return i?.kind !== 'role' ? [] : [...row.querySelectorAll<HTMLElement>('[data-own-block]')].flatMap(block => { const run = runs.get(runKey(i.kept ?? i.id, Number(block.dataset.ownBlock))); return run ? [{ block, run }] : [] })
  }
  const paint = (row: HTMLElement) => { for (const { block, run } of blocks(row)) paintRun(block, run, { open: opened.has(run.id) }) }
  // A long command that was opened stays open.
  const restKey = (id: string, b: Element) => `${id} rest ${[...b.closest('[data-id]')!.querySelectorAll('[data-own-code]')].indexOf(b.closest('[data-own-code]')!)}`
  function tick() {
    const on = [...runs.values()].some(run => run.running)
    if (on) ticking ??= setInterval(() => { if (shown()) for (const row of rows.values()) for (const { block, run } of blocks(row)) if (run.running) time(block, run) }, 1000)
    else { clearInterval(ticking); ticking = undefined }
  }
  // The button that comes in place of the one just pressed with the keyboard.
  let turned: { id: string; act: string } | undefined
  // Where the keyboard goes when its button has gone. Never into something half written, which a second Return would
  // send: then it stays on the message.
  function rest(row: HTMLElement) {
    if (!field.value && !images.length) return field.focus({ preventScroll: true })
    row.tabIndex = -1
    row.focus({ preventScroll: true })
  }
  function draw(id: string) {
    const i = items.get(id)
    if (!i || !page || i.kind === 'run') return
    const inner = i.kind === 'tool' ? [...items.values()].filter(x => above(x) === i) : []
    const t = document.createElement('template')
    t.innerHTML = ownItemHTML(i, page, opened.has(id), inner, x => opened.has(x), i.kind === 'event' || i.kind === 'you' ? page.order.flatMap(id => items.get(id) ?? []) : [])
    const next = t.content.firstElementChild as HTMLElement, old = rows.get(id)
    const held = old?.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined, whole = !!held && held === old, onBlock = held?.closest<HTMLElement>('[data-own-block]')?.dataset.ownBlock
    if (old) old.replaceWith(next)
    rows.set(id, next)
    for (const b of next.querySelectorAll<HTMLElement>('[data-own-act=rest]')) if (opened.has(restKey(id, b))) openRest(b)
    paint(next)
    // Remove and Undo take each other's place, and so does the keyboard. A line drawn again keeps it on the same button.
    const button = (act?: string) => act ? next.querySelector<HTMLElement>(`[data-own-act="${act}"]`) : null, other = turned?.id === id ? button(turned.act) : null
    const same = onBlock === undefined ? undefined : next.querySelector<HTMLElement>(`[data-own-block="${onBlock}"]`)
    if (other) { turned = undefined; other.focus({ preventScroll: true }) }
    else if (same) restOn(same)
    else if (whole) rest(next)
    // Never from a line he answers on, where more of the answer may be coming.
    else if (held && onBlock === undefined && turned?.id !== id && !next.querySelector('[data-waiting]')) {
      const again = button(held.dataset.ownAct)
      if (again) again.focus({ preventScroll: true })
      else if (held.matches(`${ANSWER}, summary`)) next.querySelector('summary')?.focus({ preventScroll: true })
      else rest(next)
    }
  }
  async function refresh() {
    if (reading) { again = true; return }
    reading = true
    try {
      do {
        again = false
        const next = await port.page(name, page?.rev ?? 0)
        const before = page?.state, worked = page?.works
        page = next
        const dirty = new Set<string>(), played = new Set<string>()
        for (const i of next.items) {
          items.set(i.id, i)
          if (i.kind === 'run') {
            const key = runKey(i.of, i.block), was = runs.get(key)
            if (!was || was.id === i.id || was.at <= i.at) runs.set(key, i)
            played.add(i.of)
            continue
          }
          const parent = above(i)
          dirty.add(parent?.id ?? i.id)
          if (parent) { rows.get(i.id)?.remove(); rows.delete(i.id) }
        }
        // A message still waiting says what it waits for.
        if (before !== next.state) for (const i of items.values()) if (i.kind === 'you' && i.queued) dirty.add(i.id)
        // The folder by each button is where it would run now.
        if (worked !== next.works) for (const i of items.values()) if (i.kind === 'role' && i.commands?.length) dirty.add(i.id)
        // The last of several says what goes for all.
        if (next.items.some(i => i.kind === 'you')) for (const i of items.values()) if (i.kind === 'you' && (i.unsent || i.unsure || i.queued)) dirty.add(i.id)
        // What to do about a failed sign-in goes by what was sent since.
        if (next.items.some(i => i.kind === 'you' || i.kind === 'event')) for (const i of items.values()) if (i.kind === 'event' && i.event === 'signed-out') dirty.add(i.id)
        const there = new Set(next.order)
        let lost = false
        for (const id of [...items.keys()]) if (!there.has(id)) { lost ||= !!rows.get(id)?.contains(document.activeElement); items.delete(id); rows.get(id)?.remove(); rows.delete(id) }
        for (const id of dirty) draw(id)
        if (played.size) for (const [id, row] of rows) { const i = items.get(id); if (i?.kind === 'role' && !dirty.has(id) && played.has(i.kept ?? id)) paint(row) }
        tick()
        let at: Element | null = thread.firstElementChild
        for (const id of next.order) {
          const row = rows.get(id), i = items.get(id)
          if (!row || above(i)) continue
          if (row === at) at = at.nextElementSibling
          else thread.insertBefore(row, at)
        }
        // Once the Engine has a press, it is a line of its own in place of the one the keyboard was on.
        const newest = lost && next.order.filter(id => items.get(id)?.kind === 'you').at(-1)
        if (newest) rest(rows.get(newest)!)
        put(head, ownHeadHTML(next, el.dataset.view === 'beside', next.order.flatMap(id => items.get(id) ?? [])))
        get('[data-lamp-load]').hidden = !next.reading
        put(get('[data-own-folder]'), ownFolderHTML(next))
        const words = ownNoticeHTML(next)
        put(notice, words)
        notice.hidden = !words
        // Said once, for all of them.
        const ran = next.order.map(id => items.get(id)).some(i => i?.kind === 'run' && i.unsent && !i.running)
        unread.textContent = ran ? `${next.title} reads what you ran with your next message.` : ''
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
    } finally { reading = false }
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
    sendButton.disabled = !words || unsaid || !page?.project
    // One button: Stop while it works, until there are words to send.
    sendButton.hidden = busy() && !words
    stopButton.hidden = !busy() || words
    void keep()
  }

  const refusals: Record<string, string> = { project: 'Choose this Ship’s folder first.', unkept: 'Marlotte couldn’t write that down on this Mac, so nothing changed.', unsaved: 'Not sent: Marlotte couldn’t write it down on this Mac. Your words are still here.', busy: 'Stop the current turn first.', state: 'That’s no longer waiting.', cancelled: '', 'no-folder': 'It didn’t run: the folder it works in isn’t there.', gone: 'It didn’t run: the folder it showed isn’t there any more. It now shows where it would run.', moved: 'It didn’t run: that isn’t the folder it works in any more. It now shows which one is.', 'prompt-gone': 'Not sent: the command had stopped asking.', unrecorded: 'It didn’t run: Marlotte’s Engine isn’t answering, so it couldn’t be recorded. Try again in a moment.' }
  async function act(request: { action: string; [more: string]: unknown }) {
    let out: Awaited<ReturnType<OwnPort['act']>>
    try { out = await port.act({ role: name, ...request }) } catch { out = false }
    feedback.textContent = out && out.ok ? '' : out && out.why ? out.why : out && out.refused !== undefined ? refusals[out.refused] ?? '' : 'That didn’t go through. Try again.'
    return !!out && !!out.ok
  }
  // One press is one answer. The card can be pressed again only if the answer didn't go.
  async function reply(row: HTMLElement, request: { action: string; [more: string]: unknown }) {
    const parts = [...row.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input')], on = parts.find(x => x === document.activeElement)
    const item = items.get(row.dataset.id ?? ''), turns = ({ drop: 'undo', undo: 'drop' } as Record<string, string>)[request.action]
    turned = on && turns && item?.kind === 'you' && !item.stuck ? { id: item.id, act: turns } : undefined
    const stays = !!turned
    for (const x of parts) x.disabled = true
    const ok = await act(request)
    if (ok && stays) return
    turned = undefined
    if (!ok) for (const x of parts) x.disabled = false
    // Disabled, it loses the keyboard, now or when the page is next drawn.
    if (!on || ![document.body, on].includes(document.activeElement as HTMLElement)) return
    if (!ok) return on.focus({ preventScroll: true })
    // Never from a line he answers on.
    if (on.matches(ANSWER)) return
    const sent = [...items.values()].filter(i => i.kind === 'you').at(-1)
    rest(rows.get(row.dataset.id!) ?? (sent && rows.get(sent.id)) ?? row)
  }
  // One press: the words and pictures that were there, and what it was about. `there` until its words in the box are changed.
  type Pressed = { text: string; images: OwnPicture[]; beside?: OwnOpen; there: boolean; saved?: ReturnType<NonNullable<OwnOpen['save']>>; held?: number }
  const says = (p: Pressed) => p.images.length > 0 || !!p.text.trim() && !onlyVoyageWords(p.text)
  async function send(press: Pressed = { text: field.value, images, beside: tagged(), there: true }) {
    if (!says(press) || !page) return
    if (!page.project) { feedback.textContent = refusals.project; return }
    // First mate reads a Page from the Engine, so what is written there goes first. Asked for in the press itself.
    // The save outlasts the press, so main is told of it by what this gives.
    if (!press.saved && press.beside?.save) { press.saved = press.beside.save(); press.held = port.hold?.(name) }
    // Pressed again before main has answered the last one: it goes next.
    if (going) { pressed.push(press); return }
    going = press
    let behind = false
    if (press.saved) {
      feedback.textContent = 'Saving this Page first'
      ;({ about: press.beside, behind } = await press.saved.catch(() => ({ about: undefined, behind: true })))
      feedback.textContent = press.beside ? '' : 'Not sent: this Page couldn’t be saved, so First mate can’t read it. Your words are still here.'
      if (!press.beside) { going = undefined; pressed = []; return }
    }
    const { text, images: sent, beside } = press
    pressing = true
    const ok = await act({ action: 'send', text, pictures: sent.map(({ name, file, src }) => file ? { name, file } : { name, src }), ...(beside ? { about: beside } : {}), ...(press.held ? { held: press.held } : {}) })
    pressing = false
    going = undefined
    // It is in the conversation now. What was added meanwhile is the next one's, and words he wrote over it stay whole.
    const off = press.there ? text.length : 0
    if (ok) {
      if (behind) feedback.textContent = 'Sent, but your latest changes to this Page aren’t saved. First mate reads the last saved version.'
      field.value = field.value.slice(off)
      images = images.filter(p => !sent.includes(p))
      kept = ''
      watch()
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
  // The browser says this of typing that the box doesn't take, too.
  field.addEventListener('beforeinput', () => { if (!field.readOnly) edited(field.selectionStart) })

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

  // ---- Commands ----
  const playing = (block: HTMLElement) => { const i = items.get(block.closest<HTMLElement>('[data-id]')!.dataset.id!); return i?.kind === 'role' ? runs.get(runKey(i.kept ?? i.id, Number(block.dataset.ownBlock))) : undefined }
  async function play(block: HTMLElement) {
    const button = block.querySelector<HTMLButtonElement>('[data-own-act=run]')
    if (!button || button.ariaBusy === 'true' || playing(block)?.running) return
    button.ariaBusy = 'true'
    watch(block)
    await act({ action: 'run', id: block.closest<HTMLElement>('[data-id]')!.dataset.id!, block: Number(block.dataset.ownBlock), folder: block.dataset.ownWorks })
    button.ariaBusy = null
  }

  // Its own keys and presses: the crew page around it has others for the same names.
  el.addEventListener('keydown', ev => {
    // The window's own: this conversation, and the sidebar.
    if (ev.metaKey && ['j', '\\'].includes(ev.key.toLowerCase())) return
    ev.stopPropagation()
    const block = (ev.target as Element).closest<HTMLElement>('[data-own-block]'), run = block && playing(block)
    if (block && !ev.isComposing) {
      const keys = (ev.target as HTMLElement).dataset.ownType === 'keys' && typedKey(ev), field = ev.target as HTMLInputElement
      if (ev.key === 'Enter' && ev.metaKey) { ev.preventDefault(); if (!ev.repeat && !run?.running) void play(block); return }
      if (ev.key === 'c' && ev.ctrlKey && run?.running) { ev.preventDefault(); return void act({ action: 'halt', id: run.id }) }
      if (keys && run) { ev.preventDefault(); return void act({ action: 'type', id: run.id, text: '', key: keys, asks: 'keys' }) }
      if (field.dataset.ownType && ev.key === 'Enter' && run) { ev.preventDefault(); const text = field.value; field.value = ''; return void act({ action: 'type', id: run.id, text, asks: field.dataset.ownType }) }
    }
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
    if (!sends(ev, how())) return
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
    if (summary && row) {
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
    const block = b.closest<HTMLElement>('[data-own-block]'), run = block && playing(block)
    if (action === 'copy') {
      const ok = copyText(b.dataset.text!)
      b.innerHTML = icon(ok ? 'check' : 'copy')
      feedback.textContent = ok ? 'Copied' : 'It couldn’t be copied. Select it and press ⌘C.'
      if (ok) setTimeout(() => { b.innerHTML = icon('copy'); if (feedback.textContent === 'Copied') feedback.textContent = '' }, 1500)
      return
    }
    // The second press of a double click isn't another run.
    if (action === 'run' && block) return void (ev.detail < 2 && play(block))
    if (action === 'halt' && run) return void act({ action, id: run.id })
    if (action === 'fold' && block && run) { watch(block); opened.has(run.id) ? opened.delete(run.id) : opened.add(run.id); return paintRun(block, run, { open: opened.has(run.id) }) }
    if (action === 'rest' && id) { opened.add(restKey(id, b)); if (block) watch(block); return openRest(b) }
    if (action === 'about') { removed = open ? key(open) : ''; say(undefined); return field.focus() }
    if (action === 'leave') return then?.()
    if (action === 'send') return void send()
    if (action === 'more') return menuUnder(document.querySelector<HTMLElement>('main-host')!, b, 'Conversation', [['New conversation', () => void act({ action: 'new' }), busy() || !page?.session]])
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
    if (['again', 'drop', 'undo', 'repeat'].includes(action) && id) return void reply(row!, { action, id })
    void act({ action }).then(() => { if (['project', 'retry'].includes(action)) field.focus() })
  })
  port.changed(() => { if (shown()) void refresh() })
  const show = async () => { await refresh(); follow(); void port.act({ action: 'open', role: name }).catch(() => {}) }
  const key = (a: OwnOpen) => `${a.kind} ${a.key ?? a.id}`
  const within = () => !!open && ['beside', 'block'].includes(el.dataset.view!)
  // Beside a page, or in a Voyage's block, that is what it is about, whatever was asked about before he opened it.
  const tagged = (): OwnOpen | undefined => !within() || about && given === key(open!) ? about : key(open!) !== removed ? open : undefined
  function tags() { const a = tagged(); put(tag, a ? ownAboutHTML(a, true) : '') }
  function say(next?: OwnAbout, from = '') { about = next; given = from; tags(); void keep() }
  return {
    el,
    place(host: HTMLElement, view: 'whole' | 'box' | 'beside' | 'block' = 'whole', next?: () => void) {
      then = next
      el.dataset.view = view
      tags()
      if (el.parentElement === host) return
      host.replaceChildren(el)
      if (watched) { watch(); pinned = true }
      last = 0
      void show()
    },
    // What the owner has open beside it, or the Voyage it is a block of. Another one brings the tag back.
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
