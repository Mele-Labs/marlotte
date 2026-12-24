// Wires one crew member's conversation: components/own-session.ts draws it, main runs it.
import { menuUnder } from './menu'
import { restOn, ANSWER } from './command'
import { ownPlays } from './own-plays'
import { released } from './released'
import { sends } from '../application/preferences'
import { quietHints } from './hints'
import { longQuotes } from './long-quotes'
import { MOMENT, renew, settled } from './settles'
import { ownCards, type CardHost } from './own-cards'
import { belowHTML, cardParts, pageNamed, pageNames, type CardPart } from '../components/own-cards'
import { foldedWork } from './folded-work'
import { owedTo, steadyClock, type Waits, workLineHTML, workOn, working as atWork } from '../components/waits'
import type { Unsent } from '../components/plan-approval'
import { onlyVoyageWords } from '../components/crew-conversation'
import type { Message } from '../components/about'
import { ownAboutHTML } from '../components/own-said'
import { ownAskHTML, ownAsks, ownBarHTML, ownBoxHTML, ownFolderHTML, ownHeadHTML, ownInBox, ownItemHTML, ownLaterHTML, ownMenuHTML, ownMessage, ownNoticeHTML, ownNowHTML, ownPictureHTML, ownPieceHTML, ownQuestions, ownStateWords, type OwnAbout, type OwnDraft, type OwnOpen, type OwnPicture, type OwnPiece, type OwnItem, type OwnPage, type OwnPort, type OwnTool } from '../components/own-session'

// What was sent leaves the box, and nothing else: what he wrote after it stays, with the caret where it was in it.
export function sentFrom(field: HTMLTextAreaElement, sent: number) {
  const { selectionStart: from, selectionEnd: to, selectionDirection: way } = field
  field.value = field.value.slice(sent)
  field.setSelectionRange(Math.max(0, from - sent), Math.max(0, to - sent), way)
}
// The one conversation with a crew member, wherever it is shown: Home, their page, or beside a Page.
// `place` moves it there. The host gives it a height and nothing else: what was said scrolls inside,
// and the message box stays at the foot. In the `box` view only the message box shows, until something
// is sent; then `then` tells the host, which gives it room. In the `here` view it is
// opened in place, under a line that already says who this is, and in the `beside` view it stands next to what the owner has
// open. `then` closes both. In the `block` view it is part of a Voyage's page. `things` are what @ can name besides files.
export function ownConversation(port: OwnPort, name: string, how: () => Parameters<typeof sends>[1], host: () => CardHost | undefined = () => undefined, things: () => Array<{ href: string; name: string; what: string }> = () => [],
  // What the session holds now, also while this is put away and isn't read.
  known: () => { page?: OwnPage; items: readonly OwnItem[] } | undefined = () => undefined) {
  quietHints()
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
  let page: OwnPage | undefined, about: OwnOpen | undefined, given = '', open: OwnOpen | undefined, removed = '', last = 0, most = 0, images: OwnPicture[] = [], pieces: OwnPiece[] = [], pinned = true, reading: Promise<void> | undefined, again = false
  const shown = () => el.isConnected && !el.closest('[hidden]')
  // The lines that are cards, and what the Pages in them are called.
  let parts = new Map<string, CardPart[]>(), pages = new Map<string, string>()
  const cards = ownCards(host, { read: () => refresh(), write: text => {
    field.focus()
    if (text === undefined) return
    const at = field.value.length
    field.setSelectionRange(at, at)
    if (!text) return
    edited(at)
    field.setRangeText((at && !/\s$/.test(field.value) ? ' ' : '') + text, at, at, 'end')
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }, shown: () => shown() && thread.checkVisibility() && document.visibilityState === 'visible',
    steady, near, toPlan, onward: () => { onto(); follow() }, unsaid: slug => unsaid(slug) })
  // The plan waiting for a word goes back to the end when First mate has answered what was said since, so Approve is
  // under the answer. It is moved only then, and never while it writes.
  let planned: { id: string; after?: string } | undefined

  // The page follows its newest line until the owner scrolls away from it, or First mate asks them something. A new
  // quiz or plan is brought into view, its heading first, and what is said after it doesn't push it away.
  // `held` is that line, and `seen` those brought up before. What they can't see yet has a button, `below`.
  let held: string | undefined, seen = new Set<string>(), waiting = new Set<string>(), unseen: string | undefined
  const below = document.createElement('div')
  below.dataset.ownBelow = ''
  below.hidden = true
  scroller.after(below)
  const edge = () => { const top = scroller.getBoundingClientRect().top; return { top: top + head.offsetHeight + 16, foot: top + scroller.clientHeight - 16 } }
  // Where the page is, and the furthest it can go.
  const noted = () => { last = scroller.scrollTop; most = scroller.scrollHeight - scroller.clientHeight }
  const move = (by: number) => { scroller.scrollTop += by; noted() }
  // On to the newest line, wherever they are now.
  // Once a command is played it follows that command instead, so its output and its Stop stay in view.
  let watched: HTMLElement | undefined
  const watch = (block?: HTMLElement) => { watched = block; if (block) { held = undefined; pinned = false; noted() } }
  const onto = () => { watched = held = undefined; pinned = true; noted() }
  const paintBelow = () => {
    const row = unseen && rows.get(unseen)
    if (!row || row.getBoundingClientRect().top < edge().foot - 24) unseen = undefined
    below.hidden = !unseen
    if (unseen) put(below, belowHTML(cards.waits(unseen)))
  }
  // Whether they moved the page since it was last looked at, and so let go of what it follows. It is also moved with no
  // word of theirs: what got shorter leaves it at its end. How they moved it doesn't matter, as assistive technology and
  // the scroll bar use no wheel or key. Looked at before anything is drawn, as the event for it can come later.
  function moved() {
    if (!shown()) return
    const at = scroller.scrollTop, end = scroller.scrollHeight - scroller.clientHeight, up = at < last
    if (Math.abs(at - last) <= 1) return
    const shorter = up && end < most && at >= end - 1
    noted()
    if (shorter) return
    watched = held = undefined
    // The first of a scroll up is only a little way, and a reply being written would pull them back from it.
    pinned = at >= end - (up ? 1 : 24)
  }
  scroller.addEventListener('scroll', () => { moved(); paintBelow() }, { passive: true })
  // The part of a line that asks, at the top of the view. A press on it needs the keyboard there too.
  const asks = (id: string) => rows.get(id)?.querySelector<HTMLElement>(cards.waits(id) === 'plan' ? '[data-own-plan]' : '[data-own-quiz]') ?? rows.get(id)
  function bring(id: string) {
    const at = asks(id)
    if (!at) return
    move(at.getBoundingClientRect().top - edge().top)
    held = id
    watched = undefined
    pinned = false
  }
  // Only as far as it takes to see all of it, or its start.
  function near(at: Element) {
    // The answers settled follow the conversation, as what comes next is under them.
    if (!shown() || (pinned && at.matches('[data-quiz]:not([data-question])'))) return
    const r = at.getBoundingClientRect(), { top, foot } = edge()
    // Words of theirs on a question that is gone stay in view with the next one, if need be nearer the edges.
    const kept = at.closest('[data-own-quiz]')?.querySelector('[data-kept-words]')?.getBoundingClientRect(), high = top - 12, low = foot + 12
    if (kept && r.bottom - kept.top <= low - high) move(kept.top - Math.max(high, Math.min(kept.top, low - r.bottom + kept.top)))
    else if (r.top < top || r.bottom > foot) move(r.top < top || r.height > foot - top ? r.top - top : r.bottom - foot)
    held = at.closest<HTMLElement>('[data-own-item]')?.dataset.id
    pinned = false
    watched = undefined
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
    moved()
    if (pinned || !shown()) { draw(); noted(); return }
    const { top, foot } = edge(), id = held ?? [...thread.children].find(x => x.getBoundingClientRect().bottom > top)?.getAttribute('data-id')
    // In a list opened in the work being done, it is the line there.
    const line = held ? undefined : [...thread.querySelectorAll<HTMLElement>('[data-on] [data-work-list] > ol > li')].find(x => { const r = x.getBoundingClientRect(); return r.top >= Math.max(top, x.closest('[data-work-list]')!.getBoundingClientRect().top) && r.top < foot })?.dataset.id
    const where = () => (line ? thread.querySelector(`[data-work-list] li[data-id="${CSS.escape(line)}"]`) : id ? rows.get(id) : undefined)?.getBoundingClientRect().top, was = where()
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
    if ([...waiting].some(id => !now.has(id) && (held === id || rows.get(id)?.contains(on)))) onto()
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
    else { onto(); field.focus({ preventScroll: true }); follow() }
    paintBelow()
  }
  const follow = () => {
    moved()
    if (!shown()) return
    if (watched) {
      if (!watched.isConnected) { watched = undefined; return }
      const { top, foot } = edge(), it = watched.getBoundingClientRect()
      if (it.bottom > foot + 16) move(Math.min(it.bottom - foot - 16, it.top - top + 16))
      return
    }
    if (!pinned) return
    held = undefined
    // Nor while they answer a question here, which would move under them.
    if (thread.contains(document.activeElement) && document.activeElement!.closest('[data-question], [data-approve-form]')) return
    scroller.scrollTop = scroller.scrollHeight
    // Too low for all of the work being done, it is what it does now that shows, and the count that is left out.
    const live = thread.lastElementChild?.querySelector(':scope > [data-live-now]'), over = live ? edge().top - 8 - live.getBoundingClientRect().top : 0
    if (over > 0 && !get('[data-own-work]').firstChild) scroller.scrollTop -= over
    noted()
  }

  // Shown again, or made smaller: what came meanwhile is brought up, and what they are asked stays in view.
  new ResizeObserver(() => {
    work.look()
    // What the keyboard reaches is brought below the name at the top, never under it.
    scroller.style.scrollPaddingTop = head.offsetHeight + 16 + 'px'
    moved()
    arrive([])
    // What they are writing in stays where it is.
    const at = held && cards.waits(held) && !thread.contains(document.activeElement) && asks(held)
    if (at) near(at)
    follow()
    paintBelow()
  }).observe(scroller)
  // What First mate is doing gets longer by itself: a minute of nothing new is said under it.
  new ResizeObserver(() => follow()).observe(get('[data-own-work]'))

  const put = (host: HTMLElement, words: string) => { const html = how() === 'command' ? words.replaceAll('  ↵"', '  ⌘↵"') : words; if (host.dataset.drawn === html) return; host.dataset.drawn = html; host.innerHTML = html }
  // What a helper does is folded under its line. What waits for the owner never is.
  const above = (i?: OwnItem) => i?.kind === 'tool' && i.parent && i.ask?.state !== 'waiting' ? [...items.values()].find(x => x.kind === 'tool' && x.use === i.parent) : undefined
  // In the message box, not in the conversation: what is asked of the owner now, and what waits its turn.
  const elsewhere = (i?: OwnItem) => ownInBox(i) || i?.kind === 'you' && !!i.later
  const quotes = longQuotes(el), plays = ownPlays({ el, items, rows, opened, shown, watch, act: request => act(request) })
  // The button that comes in place of the one just pressed with the keyboard.
  let turned: { id: string; act: string } | undefined
  // Where the keyboard goes when its button has gone. Never into something half written, which a second Return would
  // send: then it stays on the message.
  function rest(row: HTMLElement) {
    if (!field.value && !images.length && !pieces.length) return field.focus({ preventScroll: true })
    row.tabIndex = -1
    row.focus({ preventScroll: true })
  }
  const itsOwn = (i: OwnItem) => i.kind === 'tool' ? [...items.values()].filter(x => x.kind === 'tool' && x.parent === i.use && x.ask?.state !== 'waiting') : []
  // The page's own card, with what it is doing, stands beside this and not above or under it.
  const pageSays = () => { const its = el.closest('.journey')?.querySelector('[data-work-at] [data-work]')?.getBoundingClientRect(), r = el.getBoundingClientRect(); return !!its?.width && (its.right <= r.left || its.left >= r.right) }
  const work = foldedWork({ items, rows, opened, page: () => page, brief: () => !!host()?.work?.() && (el.dataset.view === 'beside' || el.dataset.view === 'block' && pageSays()), item: i => ownItemHTML(i, page!, opened.has(i.id), itsOwn(i), x => opened.has(x), [], x => pageNamed(x, pages)) })
  function draw(id: string) {
    if (work.draw(id)) return
    const i = items.get(id)
    if (!i || !page || i.kind === 'run') return
    if (elsewhere(i) || work.took(id)) { rows.get(id)?.remove(); rows.delete(id); return }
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
    t.innerHTML = ownItemHTML(i, page, opened.has(id), inner, x => opened.has(x), i.kind === 'event' || i.kind === 'you' ? page.order.flatMap(id => items.get(id) ?? []) : [], x => pageNamed(x, pages))
    const next = t.content.firstElementChild as HTMLElement | null
    // What it did for itself isn't shown.
    if (!next) { old?.remove(); return void rows.delete(id) }
    const held = old?.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined, whole = !!held && held === old, onBlock = held?.closest<HTMLElement>('[data-own-block]')?.dataset.ownBlock
    if (old) old.replaceWith(next)
    rows.set(id, next)
    plays.drawn(id, next); quotes.drawn(next)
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
  function refresh(): Promise<void> {
    if (reading) { again = true; return reading }
    return reading = read().finally(() => { reading = undefined })
  }
  async function read() {
      do {
        again = false
        const next = await port.page(name, page?.rev ?? 0).finally(released)
        const before = page?.state, worked = page?.works
        page = next
        const dirty = new Set<string>(), played = new Set<string>(), known = new Set(items.keys())
        for (const i of next.items) {
          items.set(i.id, i)
          if (i.kind === 'run') { plays.take(i); played.add(i.of); continue }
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
        const all = next.order.flatMap(id => items.get(id) ?? [])
        steady(() => {
        const there = new Set(next.order)
        let lost = false
        for (const id of [...items.keys()]) if (!there.has(id)) { lost ||= !!rows.get(id)?.contains(document.activeElement); items.delete(id); rows.get(id)?.remove(); rows.delete(id); cards.drop(id) }
        // A line can become a card, or stop being one, because of another.
        const was = parts, named = pages
        parts = cardParts(all)
        pages = pageNames(all)
        for (const i of all) if (i.kind === 'tool' && (String(was.get(i.id)) !== String(parts.get(i.id)) || pageNamed(i, named) !== pageNamed(i, pages))) dirty.add(above(i)?.id ?? i.id)
        const workDrawn = work.sort(all, next, parts, dirty)
        for (const id of dirty) draw(id)
        workDrawn()
        if (played.size) for (const [id, row] of rows) { const i = items.get(id); if (i?.kind === 'role' && !dirty.has(id) && played.has(i.kept ?? id)) plays.paint(row) }
        plays.tick()
        const open = [...all].reverse().find(i => i.kind === 'tool' && parts.get(i.id)?.includes('plan') && cards.waits(i.id) === 'plan'), end = all.at(-1)
        if (!open) planned = undefined
        else if (planned?.id !== open.id) planned = { id: open.id }
        if (open && next.state === 'idle' && end !== open && all.slice(all.indexOf(open) + 1).some(i => i.kind === 'you' && !i.queued && !i.later)) planned!.after = end!.id
        if (open) cards.said(open.id, !!planned!.after)
        const order = planned?.after && next.order.includes(planned.after) ? next.order.filter(id => id !== planned!.id).flatMap(id => id === planned!.after ? [id, planned!.id] : id) : next.order
        let at: Element | null = thread.firstElementChild
        for (const id of order) {
          const row = work.row(id), i = items.get(id)
          if (!row || above(i)) continue
          if (row === at) at = at.nextElementSibling
          else thread.insertBefore(row, at)
        }
        // Once the Engine has a press, it is a line of its own in place of the one the keyboard was on.
        const newest = lost && next.order.filter(id => items.get(id)?.kind === 'you').at(-1)
        const row = newest && rows.get(newest)
        if (row) rest(row)
        })
        arrive(next.order.filter(id => !known.has(id)))
        put(head, ownHeadHTML(next, el.dataset.view === 'beside', next.order.flatMap(id => items.get(id) ?? []), next.state === 'idle' && within() && host()?.work?.() ? 'Sending' : ''))
        get('[data-lamp-load]').hidden = !next.reading
        put(get('[data-own-folder]'), ownFolderHTML(next))
        const words = ownNoticeHTML(next)
        put(notice, words)
        notice.hidden = !words
        plays.say(next)
        // The one the keyboard is on is drawn again under it.
        const on = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-own-pick]')?.dataset.ownPick
        put(picks, ownBarHTML(next))
        if (menu) { picker(menu.what)?.setAttribute('aria-expanded', 'true'); fill() }
        // The keyboard stays with the box when what it was on goes.
        const on2 = get('[data-own-now]').contains(document.activeElement) || get('[data-own-later]').contains(document.activeElement)
        nowLine(next, all)
        lists(all)
        if (on2 && document.activeElement === document.body) field.focus({ preventScroll: true })
        drawAsks(all)
        fit()
        if (on && el.contains(picks) && !picks.contains(document.activeElement)) picker(on)?.focus({ preventScroll: true })
        hint()
        field.setAttribute('aria-label', `Message ${next.title}`)
        el.dataset.state = next.state
        controls()
        follow()
      } while (again)
  }
  // What it is on, by the name of what the owner waits for when that is a Voyage's plan.
  let nowKey = '', workKey = ''
  const count = steadyClock()
  const still = (html: string) => html.replace(/>\d+(:\d\d)+</g, '><').replace(/Nothing new for [^<]+/, '')
  function nowLine(p: OwnPage, all: readonly OwnItem[]) {
    // In the Voyage's own page, the page says it where the plan will be.
    const card = within() && el.dataset.view !== 'block' ? host()?.work?.() : undefined, cardKey = still(card?.html ?? '')
    if (cardKey !== workKey) {
      const at = get('[data-own-work]'), on = at.contains(document.activeElement)
      workKey = cardKey
      put(at, card?.html ?? '')
      if (on) (at.querySelector<HTMLElement>('button') ?? field).focus({ preventScroll: true })
    }
    // Said there, it isn't said again over the box, unless First mate is on something else first.
    if (card && !(card.next && p.state === 'working')) { nowKey = ''; return put(get('[data-own-now]'), '') }
    const now = get('[data-own-now]'), w = workOn(p, all, 'any'), you = all.find(i => i.kind === 'you' && p.on?.includes(i.id)) ?? [...all].reverse().find(i => i.kind === 'you' && (i.queued || i.sending)), about = you?.kind === 'you' ? you.about : undefined
    const made = about?.kind === 'New Voyage' ? [...all].reverse().find((i): i is OwnTool => i.kind === 'tool' && i.name === 'mcp__marlotte__voyage_create' && i.at >= you!.at && !!i.card)?.card!.voyage : undefined
    const waits: Waits | undefined = p.name !== 'first-mate' ? undefined : about?.kind === 'New Voyage' && !made ? 'goal' : made ?? (about?.kind === 'Voyage' ? about.id : undefined) ? host()?.waits?.((made ?? about!.id), atWork(w) && !!w.plan) : undefined
    // The conversation has what it is doing, among what it did.
    if (atWork(w) && work.on()) delete w.doing
    const timed = count(waits + ' ' + (made ?? about?.id ?? ''), waits && you && atWork(w) ? { ...w, from: you.at } : w)
    const line = atWork(timed) ? workLineHTML(timed, waits, p.title, Date.now()) : `<span>${p.state === 'starting' ? 'Starting' : 'Working'}</span>`
    // The clock and the quiet line move by themselves (browser/waits.ts).
    const html = ownNowHTML(p, all, line, stops()), key = still(html)
    if (key === nowKey) return
    nowKey = key
    put(now, html)
  }
  // Where the conversation can be put away, Escape does that. Elsewhere it stops the work, and Stop says so.
  const stops = () => !['beside', 'here'].includes(el.dataset.view!)
  // What waits, with the lists and messages the owner has opened.
  const unfolded = new Set<string>()
  function lists(all: readonly OwnItem[]) {
    const box = get('[data-own-later]'), on = box.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined
    const id = on?.closest<HTMLElement>('[data-id]')?.dataset.id, same = on?.dataset.ownFold ? `[data-own-fold="${on.dataset.ownFold}"]` : id ? `[data-id="${CSS.escape(id)}"] ${on!.dataset.ownAct ? `[data-own-act=${on!.dataset.ownAct}]` : '[data-own-read-all]'}` : ''
    put(box, ownLaterHTML(page!, all, unfolded))
    if (same) (box.querySelector<HTMLElement>(same) ?? box.querySelector<HTMLElement>('[data-own-fold]'))?.focus({ preventScroll: true })
  }
  const unfold = (what: string) => { unfolded.has(what) ? unfolded.delete(what) : unfolded.add(what); lists(page!.order.flatMap(id => items.get(id) ?? [])) }
  // ---- The message box ----
  // Main keeps it as it is written, words and pictures, and only main knows what was sent. This shows it.
  let kept = '', had = false, keeping = false, unkept = false, pressing = false, going: Pressed | undefined, pressed: Pressed[] = []
  // What he has written to something that asks is his too. It ends with the app, so the words come back as his message.
  const halfSaid = () => [...replies.values()].filter(x => !x.sent || x.spare).flatMap(x => x.replies.map(q => q?.words ?? '')).filter(w => w.trim())
  const draft = (): OwnDraft => ({ text: [field.value, ...halfSaid()].filter(w => w.trim()).join('\n') || field.value, ...(about?.id ? { about: { kind: about.kind, id: about.id, name: about.name, ...(about.passage ? { passage: about.passage } : {}) } } : {}), ...(pieces.length ? { pieces } : {}), ...(images.length ? { pictures: images.filter(p => p.file).map(({ name, file }) => ({ name, file })) } : {}) })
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
    sendButton.hidden = !!asked && !writing || busy() && !words
    laterButton.hidden = !!asked && !writing || !working() || !words
    host()?.writing?.(field.value)
    tags()
    void keep()
  }

  const refusals: Record<string, string> = { project: 'Choose this Ship’s folder first.', unkept: 'Marlotte couldn’t write that down on this Mac, so nothing changed.', unsaved: 'Not sent: Marlotte couldn’t write it down on this Mac. Your words are still here.', busy: 'Stop the current turn first.', state: 'That’s no longer waiting.', changed: 'This request changed before your answer, so nothing was answered. Look at it again.', missing: 'Show the rest first.', cancelled: '', 'no-folder': 'It didn’t run: the folder it works in isn’t there.', gone: 'It didn’t run: the folder it showed isn’t there any more. It now shows where it would run.', moved: 'It didn’t run: that isn’t the folder it works in any more. It now shows which one is.', 'prompt-gone': 'Not sent: the command had stopped asking.', unrecorded: 'It didn’t run: Marlotte’s Engine isn’t answering, so it couldn’t be recorded. Try again in a moment.' }
  async function act(request: { action: string; [more: string]: unknown }, sent?: (id?: string) => void) {
    let out: Awaited<ReturnType<OwnPort['act']>>
    const was = feedback.textContent
    try { out = await port.act({ role: name, ...request }) } catch { out = false }
    if (out && out.ok) sent?.(out.id)
    // What was said meanwhile stays.
    if (!out || !out.ok || feedback.textContent === was) feedback.textContent = out && out.ok ? '' : out && out.why ? out.why : out && out.refused !== undefined ? refusals[out.refused] ?? '' : 'That didn’t go through. Try again.'
    return !!out && !!out.ok
  }
  // One press is one try. What was pressed can be again only if it didn't go.
  async function once(row: HTMLElement, request: { action: string; [more: string]: unknown }) {
    const parts = [...row.querySelectorAll('button')], on = parts.find(x => x === document.activeElement)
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
  type Pressed = { text: string; images: OwnPicture[]; pieces: OwnPiece[]; later?: boolean; beside?: OwnOpen; there: boolean; saved?: ReturnType<NonNullable<OwnOpen['save']>>; held?: number }
  const says = (p: Pressed) => p.images.length + p.pieces.length > 0 || !!p.text.trim() && !onlyVoyageWords(p.text)
  const now = (later?: boolean): Pressed => ({ text: field.value, images, pieces, beside: command(field.value) ? undefined : tagged(), there: true, ...(later ? { later } : {}) })
  async function send(press: Pressed = now()) {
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
      feedback.textContent = press.beside ? '' : `Not sent: this Page couldn’t be saved, so ${page.title} can’t read it. Your words are still here.`
      if (!press.beside) { going = undefined; pressed = []; return }
    }
    const { text, images: sent, pieces: given, beside, later } = press
    // All of it was taken out while the Page was saved.
    if (!says(press)) { going = undefined; pressed = []; return }
    pressing = true
    let mine: string | undefined
    const ok = await act({ action: 'send', text: ownMessage(text, given), ...(later ? { later } : {}), pictures: sent.map(({ name, file, src }) => file ? { name, file } : { name, src }), ...(beside ? { about: beside } : {}), ...(press.held ? { held: press.held } : {}) }, id => { mine = id })
    pressing = false
    going = undefined
    // It is in the conversation now. What was added meanwhile is the next one's, and words he wrote over it stay whole.
    const off = press.there ? text.length : 0
    if (ok) {
      if (beside?.kind === 'New Voyage') host()?.began?.(mine, beside.name)
      if (behind) feedback.textContent = `Sent, but your latest changes to this Page aren’t saved. ${page.title} reads the last saved version.`
      sentFrom(field, off)
      images = images.filter(p => !sent.includes(p))
      pieces = pieces.filter(p => !given.includes(p))
      kept = ''
      onto()
      if (el.dataset.view === 'box') then?.()
      // The next ones are about whatever is open then. What a command couldn’t take is still here.
      if (!command(text)) say(undefined)
      paintPieces()
      offer()
      // His message is out of the way, so what is asked can have the keyboard.
      if (asked && writing && !field.value) {
        const on = document.activeElement === field
        writes(false)
        if (on) { looked(); askBox.focus({ preventScroll: true }) }
      }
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
  // The browser says this of typing that the box doesn't take, too.
  field.addEventListener('beforeinput', () => { if (!field.readOnly) edited(field.selectionStart) })
  // Taken out of the box, and of every press that hasn't gone.
  function takeOut(x: OwnPicture | OwnPiece) {
    images = images.filter(p => p !== x)
    pieces = pieces.filter(p => p !== x)
    for (const p of [...(pressing ? [] : [going]), ...pressed]) if (p) { p.images = p.images.filter(i => i !== x); p.pieces = p.pieces.filter(i => i !== x) }
    feedback.textContent = ''
    paintPieces()
    controls()
    field.focus()
  }

  // ---- What it asks ----
  // One thing at a time, in the box, with a field of its own. What the owner had half written waits behind it, unless he
  // is in the middle of writing it: then it stays, with the keyboard, and what he types is never an answer.
  // What he has written and ticked for each, by question, is held here and not in the page, which is drawn again
  // whenever something else changes.
  type Reply = { choices: string[]; words: string }
  // `spare` is that the answer went without his words, so they go to the message box.
  // `key` is the one request it is for: the same call can be asked about again, with something else in it.
  type Asked = { key: string; id: string; request?: string; n: number; replies: Reply[]; sent?: boolean; spare?: boolean }
  const replies = new Map<string, Asked>()
  let asked: Asked | undefined, stepped = false, writing = false
  function writes(on: boolean) {
    if (writing === on) return
    writing = on
    get('[data-own-frame]').toggleAttribute('data-writing', on)
    const i = askedItem()
    if (i) drawAsked(i, page!.order.filter(id => ownAsks(items.get(id))).length - 1)
    controls()
  }
  const toEnd = (x: HTMLTextAreaElement) => { x.focus({ preventScroll: true }); x.setSelectionRange(x.value.length, x.value.length) }
  // A press that was meant for what stood there before must not answer what has only just appeared (settles.ts). Presses on
  // its buttons are held there, and a Return in the box, which is on none of them, here.
  const fresh = () => [...askBox.querySelectorAll('button')].some(b => !settled(b, true))
  const looked = () => { renew(askBox); stepped = false }
  // When what was asked went away under his hands: a Return or an Escape meant for it comes here.
  let goneAt = -MOMENT
  const left = () => performance.now() - goneAt < MOMENT
  const askedItem = () => { const i = asked && items.get(asked.id); return ownAsks(i) ? i : undefined }
  const reply = () => askBox.querySelector<HTMLTextAreaElement>('[data-own-words]')
  const chosen = () => [...askBox.querySelectorAll<HTMLElement>('[data-own-choice][aria-checked=true]')].map(b => b.dataset.ownChoice!)
  const note = () => { if (asked && reply()) asked.replies[asked.n] = { choices: chosen(), words: reply()!.value }; ready(); fit(); void keep() }
  // The box fits where it stands: in the conversation, or at the foot of Home under First mate's line, so who is asking is
  // in view. What is long gives way first, then the space between. Where that isn't enough the rest scrolls between Stop
  // and the answers.
  function fit() {
    size()
    // Too little of what was said to read is not shown: what is behind the name goes on to the box.
    const gap = asked && el.dataset.view === 'block' ? get('[data-own-scroll]').getBoundingClientRect().bottom - get('[data-own-head]').getBoundingClientRect().bottom : 0
    if (gap > 0 && gap < 48) el.style.setProperty('--own-gap', gap + 'px')
  }
  function size() {
    const main = el.closest('main'), view = el.dataset.view!, long = askBox.querySelector<HTMLElement>(':is([data-own-detail], [data-own-choices])'), keeps = askBox.querySelector<HTMLElement>('[data-own-keeps]')
    const set = (name: string, px?: number) => px === undefined ? el.style.removeProperty(name) : el.style.setProperty(name, Math.max(0, Math.floor(px)) + 'px'), at = askBox.scrollTop
    for (const name of ['data-own-tight', 'data-own-least']) askBox.removeAttribute(name)
    const block = view === 'block' ? el.closest<HTMLElement>('[data-board-body]') : null
    block?.style.removeProperty('--asks-for')
    set('--own-gap')
    if (!asked || !main || !shown()) { for (const name of ['--own-room', '--own-long', '--own-keeps', '--own-ask', '--own-said', '--own-top']) set(name); return }
    // Until he sizes the block, it is as tall as its name and all of what he would allow, with nothing between them.
    // What counts is how tall the block may be, and not how tall what is in it happens to be now.
    let grows = 0
    if (block?.style.maxHeight) {
      for (const name of ['--own-long', '--own-keeps', '--own-ask', '--own-said', '--own-top']) set(name)
      // Everything below what was said, with the space around the box.
      const foot = el.getBoundingClientRect().bottom - get('[data-own-scroll]').getBoundingClientRect().bottom
      const lead = el.getBoundingClientRect().top - block.getBoundingClientRect().top, all = Math.ceil(lead + get('[data-own-head]').offsetHeight + foot + 4)
      // What is long may scroll, though not below a few lines.
      const tall = Math.max(Math.min(all, parseFloat(block.style.maxHeight)), all - Math.max(0, (long?.offsetHeight ?? 0) - 120))
      block.style.setProperty('--asks-for', tall + 'px')
      grows = tall - lead - (foot - get('[data-own-box]').offsetHeight)
    }
    const line = view === 'box' ? main.querySelector('[data-home-mate]') : undefined, inside = ['box', 'here'].includes(view) ? main.getBoundingClientRect() : el.getBoundingClientRect()
    // On a Voyage who asks is named above the box, whole, unless the block is made too low for both.
    const name = view === 'block' ? get('[data-own-head]').offsetHeight : 0, above = (grows || inside.height) - name >= 300 ? name : 0
    const room = (grows || inside.height) - (line ? line.getBoundingClientRect().bottom - inside.top + main.scrollTop + 16 : above + 4), box = get('[data-own-box]')
    set('--own-room', room)
    set('--own-ask')
    const share = (least: number) => {
      const free = room - (box.offsetHeight - (long?.offsetHeight ?? 0) - (keeps?.offsetHeight ?? 0)), some = keeps ? Math.min(keeps.scrollHeight, Math.max(least, free * .4, free - (long?.scrollHeight ?? 0))) : 0
      set('--own-long', Math.max(least, free - some))
      set('--own-keeps', some)
    }
    share(40)
    // On Home the page itself scrolls, so the whole window is room enough.
    const most = line ? inside.height : room
    if (box.offsetHeight <= most) return
    askBox.setAttribute('data-own-tight', '')
    share(24)
    if (box.offsetHeight > most) {
      const left = () => most - (box.offsetHeight - askBox.offsetHeight), high = (part: string) => askBox.querySelector<HTMLElement>(part)?.offsetHeight ?? 0
      // Stop and the answers come before what is written, which scrolls in one line then.
      if (high('[data-own-asked]') + high('[data-own-answers]') + high('[data-own-reply]') > left()) askBox.toggleAttribute('data-own-least', true)
      const rest = left(), said = high('[data-own-reply]')
      set('--own-ask', rest); set('--own-top', high('[data-own-asked]'))
      // His own words are held in view too, when there is room for them under the answers.
      if (high('[data-own-asked]') + high('[data-own-answers]') + said <= rest) { askBox.setAttribute('data-own-tight', 'all'); set('--own-said', said) }
    }
    askBox.scrollTop = at
  }
  addEventListener('resize', () => { if (asked) fit() })
  // The board may lay its block out again after the window has changed, and another theme has other letters.
  let fitted = '', fitting = 0
  const laid = new ResizeObserver(() => {
    const now = [el.offsetWidth, head.offsetHeight].join()
    if (now === fitted) return
    fitted = now
    if (asked) fitting ||= requestAnimationFrame(() => { fitting = 0; if (asked) fit() })
  })
  laid.observe(el); laid.observe(head)
  function drawAsks(all: readonly OwnItem[]) {
    const keyOf = (x: OwnTool) => x.id + ' ' + (x.ask?.request ?? ''), waits = all.filter(ownAsks), i = waits.find(x => x.id === asked?.id) ?? waits[0], had = asked?.key
    const from = document.activeElement, here = askBox.contains(from), typing = from === field
    const answering = here && from === reply(), message = typing && !!field.value.trim()
    let moved = false
    for (const x of [...replies.values()]) if (!waits.some(w => keyOf(w) === x.key)) { replies.delete(x.key); if (!x.sent || x.spare) moved = giveBack(x) || moved; if (here && !x.sent) goneAt = performance.now() }
    if (i && !replies.has(keyOf(i))) replies.set(keyOf(i), { key: keyOf(i), id: i.id, request: i.ask!.request, n: 0, replies: [] })
    asked = i && replies.get(keyOf(i))
    const newly = asked?.key !== had
    if (asked && newly) {
      looked()
      delete askBox.dataset.drawn
      if (!message) { found = []; paintOffers() }
    }
    if (newly) writes(!!asked && (message || moved && answering))
    drawAsked(i, waits.length - 1)
    // Return would have sent what he was writing, so the keyboard goes to the question and not into its field.
    if (i && writing && moved && answering) toEnd(field)
    else if (i && !writing && newly && (typing || here)) askBox.focus({ preventScroll: true })
    // Still typing the answer: the rest of it goes after the words that moved.
    else if (!i && moved && answering) toEnd(field)
    // Never into something half written, which a second Return would send. Tab goes on.
    else if (!i && here) (field.value || images.length || pieces.length ? get('[data-own-frame]') : field).focus({ preventScroll: true })
    // On Home the box is part of a page that scrolls.
    if (i && newly && (typing || here) && ['here', 'box'].includes(el.dataset.view!)) get('[data-own-box]').scrollIntoView({ block: 'nearest' })
    void keep()
  }
  // Drawn again with what was written and ticked, and the keyboard and caret where they were.
  function drawAsked(i: OwnTool | undefined, more: number) {
    const html = i && page ? ownAskHTML(i, page, asked!.n, more, !writing && (!!field.value.trim() || images.length + pieces.length > 0), stops()) : ''
    askBox.hidden = !i
    askBox.setAttribute('aria-label', i && page ? `${page.title} needs your answer` : '')
    get('[data-own-frame]').toggleAttribute('data-asking', !!i)
    if (askBox.dataset.drawn === html) return
    const on = document.activeElement as HTMLElement, words = reply(), caret = on === words && words ? [words.selectionStart, words.selectionEnd] as const : undefined
    const same = !askBox.contains(on) || caret || askBox.dataset.request !== asked?.key ? '' : on.dataset.ownChoice !== undefined ? `[data-own-choice="${CSS.escape(on.dataset.ownChoice)}"]` : on.dataset.ownAct ? `[data-own-act=${on.dataset.ownAct}]` : ''
    const again = askBox.dataset.request === asked?.key
    put(askBox, html)
    if (!i) { delete askBox.dataset.request; return }
    askBox.dataset.request = asked!.key
    const was = asked!.replies[asked!.n]
    if (was) {
      reply()!.value = was.words
      for (const b of askBox.querySelectorAll<HTMLElement>('[data-own-choice]')) b.setAttribute('aria-checked', String(was.choices.includes(b.dataset.ownChoice!)))
    }
    ready()
    if (asked!.sent) for (const x of askBox.querySelectorAll<HTMLButtonElement | HTMLTextAreaElement>('button:not([data-own-act=stop]), textarea')) x.disabled = true
    if (again && caret) { reply()!.focus({ preventScroll: true }); reply()!.setSelectionRange(...caret) }
    else if (same) (askBox.querySelector<HTMLElement>(`${same}:enabled`) ?? askBox).focus({ preventScroll: true })
  }
  // No longer asked, or answered elsewhere: the owner's own words go to the message box, below what is there.
  function giveBack(x: Asked): boolean {
    const words = x.replies.map(q => q?.words ?? '').filter(w => w.trim()).join('\n')
    if (!words) return false
    field.value = [field.value, words].filter(v => v.trim()).join('\n')
    goneAt = performance.now()
    controls()
    feedback.textContent = `${x.spare ? '' : `${page?.title ?? 'It'} no longer needs that answer. `}What you wrote is in the message box.`
    return true
  }
  function ready() {
    const go = askBox.querySelector<HTMLButtonElement>(':is([data-own-act=answers], [data-own-act=instead])')
    if (go) go.disabled = !!asked?.sent || !reply()?.value.trim() && !chosen().length
  }
  // One of several stays chosen until another is.
  function pickOne(b: HTMLElement) {
    if (asked?.sent) return
    if (b.role === 'radio') for (const x of askBox.querySelectorAll('[data-own-choice]')) x.setAttribute('aria-checked', String(x === b))
    else b.setAttribute('aria-checked', String(b.ariaChecked !== 'true'))
    note()
  }
  function step(n: number) {
    const i = askedItem()
    if (!i || !page) return
    note()
    asked!.n = n
    // The last question's words are kept already, and the next has its own.
    delete askBox.dataset.drawn
    delete askBox.dataset.request
    drawAsked(i, page.order.filter(id => ownAsks(items.get(id))).length - 1)
    looked()
    stepped = true
    askBox.focus({ preventScroll: true })
  }
  function answer() {
    const i = askedItem()
    if (!i || asked!.sent) return
    note()
    const all = ownQuestions(i), { words: typed, choices } = asked!.replies[asked!.n], words = typed.trim()
    if (!all.length) { if (words) void settle({ action: 'answer', id: i.id, behavior: 'deny', message: words }); return }
    if (!words && !choices.length) return
    if (asked!.n < all.length - 1) return step(asked!.n + 1)
    // His own words take the place of the one choice, and go with several.
    const answers = Object.fromEntries(all.map((q, n) => { const { words, choices } = asked!.replies[n], own = words.trim(); return [q.question, [...(own && !q.multiSelect ? [] : choices), ...(own ? [own] : [])].join(', ')] }))
    void settle({ action: 'answer', id: i.id, behavior: 'allow', answers })
  }
  // One press is one answer. It can be pressed again only if the answer didn't go.
  // `spare` is that what he has written isn't part of it.
  async function settle(request: { action: string; [more: string]: unknown }, spare = false) {
    const mine = asked!
    if (mine.sent) return
    mine.sent = true
    mine.spare = spare
    const on = askBox.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined
    const parts = [...askBox.querySelectorAll<HTMLButtonElement | HTMLTextAreaElement>('button:not([data-own-act=stop]), textarea')].filter(x => !x.disabled)
    // Asked for first: whose press it was is only known in the press itself.
    const gone = act({ ...request, request: mine.request })
    for (const x of parts) x.disabled = true
    if (on) askBox.focus({ preventScroll: true })
    if (await gone) return
    mine.sent = false
    // Gone meanwhile. Spare words went to the message box when it did.
    if (!replies.has(mine.key)) return void (spare || giveBack(mine))
    if (asked !== mine) return
    for (const x of askBox.querySelectorAll<HTMLButtonElement | HTMLTextAreaElement>('button, textarea')) x.disabled = false
    ready()
    if (document.activeElement === askBox && on?.isConnected) on.focus({ preventScroll: true })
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
    // Its name stays in the sentence, where it was asked for, and what it stands for shows above.
    field.setRangeText(picture ? '' : (piece?.name ?? value) + ' ', from, field.selectionStart, 'end')
    edited(from)
    found = []
    if (piece && !pieces.some(p => p.text === piece.text) && room(pieces.length)) { pieces = [...pieces, piece]; paintPieces() }
    if (picture) chooser.click()
    paintOffers()
    controls()
  }

  // ---- Pictures, files, places in Marlotte and long text ----
  let peeked: OwnPiece | undefined
  // As many as one message can carry.
  const room = (n: number) => { if (n >= 20) feedback.textContent = 'One message can carry 20. Send this one first, or remove something.'; return n < 20 }
  function paintPieces() {
    if (peeked && !pieces.includes(peeked)) peeked = undefined
    pieceRow.innerHTML = images.map(ownPictureHTML).join('') + pieces.map((p, n) => ownPieceHTML(p, n, p === peeked)).join('')
    if (peeked) { const text = document.createElement('pre'); text.tabIndex = 0; text.textContent = peeked.text; pieceRow.append(text) }
  }
  chooser.addEventListener('change', () => { add(chooser.files ?? []); chooser.value = ''; field.focus() })
  function add(files: Iterable<File>) {
    // It would go into a message that can't be seen now.
    if (asked && !writing) { feedback.textContent = 'Answer this first, then add it to your message.'; return }
    for (const f of files) if (/^image\/(png|jpeg|gif|webp)$/.test(f.type)) {
      const r = new FileReader()
      r.onload = async () => {
        if (!room(images.length)) return
        const src = String(r.result), file = await port.draft.picture(src).catch(() => false as const)
        if (!room(images.length)) return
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
    if (plays.key(ev)) return
    // Out of the answer first, with its words kept. Only another Escape does more.
    if (ev.key === 'Escape' && ev.target === reply()) { ev.preventDefault(); if (!ev.isComposing) askBox.focus({ preventScroll: true }); return }
    if (ev.key === 'Escape' && ev.repeat) return ev.preventDefault()
    // Nor one meant for what stood there a moment ago, such as the list of files.
    if (ev.key === 'Escape' && !ev.isComposing && !(ev.target === field && found.length) && (asked && fresh() || left())) return ev.preventDefault()
    // Beside a Page, Escape puts the conversation away and leaves the work going.
    if (ev.key === 'Escape' && ['beside', 'here'].includes(el.dataset.view!) && !found.length && !ev.isComposing) { ev.preventDefault(); return then?.() }
    if (ev.altKey && !ev.metaKey && !ev.ctrlKey && (ev.code === 'KeyM' || ev.code === 'KeyP')) { ev.preventDefault(); return choose(ev.code === 'KeyM' ? 'model' : 'mode') }
    // What he types is never lost, and only a number that he means as an answer is one. Anything else is his own words: in
    // the answer's field once he has had time to see what is asked, and before that in his message.
    const on = ev.target as HTMLElement, frame = get('[data-own-frame]'), inAsk = askBox.contains(on), types = ev.metaKey ? ev.key === 'v' : !ev.ctrlKey && (ev.key.length === 1 || ['Dead', 'Process'].includes(ev.key))
    if (types && (inAsk && on !== reply() || on === frame) && !(ev.key === ' ' && on !== askBox && on !== frame)) {
      const picks = /^[1-9]$/.test(ev.key) && !!askBox.querySelectorAll('[data-own-choice]')[+ev.key - 1]
      if (!(inAsk && picks && !fresh() && !asked?.sent)) {
        if (inAsk && reply() && !asked?.sent && (stepped || !fresh())) return toEnd(reply()!)
        if (asked) writes(true)
        return toEnd(field)
      }
    }
    if (inAsk) {
      const at = ev.target as HTMLElement, options = [...askBox.querySelectorAll<HTMLElement>('[data-own-choice]')], by = ({ ArrowDown: 1, ArrowUp: -1 } as Record<string, number>)[ev.key]
      // Held down, it is still the press that came before.
      if (ev.key === 'Enter' && ev.repeat) return ev.preventDefault()
      const option = at.closest<HTMLElement>('[data-own-choice]')
      if (at === reply()) { if (sends(ev, how())) { ev.preventDefault(); if (!fresh()) answer() } }
      // Return chooses what isn't chosen, and answers with what is.
      else if (ev.key === 'Enter' && (option || at === askBox && options.length)) { ev.preventDefault(); if (option && option.ariaChecked !== 'true') pickOne(option); else if (!fresh()) answer() }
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
    if (!sends(ev, how())) return
    ev.preventDefault()
    if (!ev.repeat && !left()) void send(now(ev.altKey && working()))
  })
  el.addEventListener('input', ev => {
    if (ev.target === field) edited(field.value.length)
    ev.stopPropagation()
    if (ev.target === reply()) return note()
    if (ev.target !== field) return
    controls()
    if (asked) fit()
    follow()
    void offer()
  })
  el.addEventListener('paste', ev => { const files = ev.clipboardData?.files; if (files?.length) { ev.preventDefault(); return add(files) }
    // Long text stands apart, so what the owner writes about it stays in sight.
    const text = ev.clipboardData?.getData('text/plain') ?? ''
    if (ev.target !== field || text.length <= 600 && text.split('\n').length <= 8) return
    ev.preventDefault()
    if (!room(pieces.length)) return
    pieces = [...pieces, { kind: 'text', text, name: 'Pasted text' }]
    paintPieces()
    controls()
  })
  el.addEventListener('dragover', ev => { if (ev.dataTransfer?.types.includes('Files')) ev.preventDefault() })
  el.addEventListener('drop', ev => { if (ev.dataTransfer?.files.length) { ev.preventDefault(); add(ev.dataTransfer.files) } })
  el.addEventListener('submit', ev => ev.preventDefault())
  el.addEventListener('change', ev => ev.stopPropagation())
  // A line opened or closed, by itself or among the work it is part of.
  function redraw(id: string) {
    const at = above(items.get(id))?.id ?? id
    if (work.redraw(at)) draw(at)
  }
  // What they open is what they want to read, so what comes next no longer moves the page, until they are at its end again.
  const letGo = () => { moved(); held = undefined; pinned = false; noted() }
  // All of what it is doing now, opened where it stands.
  function showWork() {
    const id = work.now()
    if (!id) return
    letGo()
    opened.add(id)
    redraw(id)
    const summary = rows.get(id)?.querySelector<HTMLElement>('summary')
    summary?.scrollIntoView({ block: 'center' })
    summary?.focus({ preventScroll: true })
    noted()
  }
  // Nothing is drawn inside a line until it is opened: some hold a lot.
  el.addEventListener('click', ev => {
    ev.stopPropagation()
    const target = ev.target as Element
    const summary = target.closest('summary'), row = target.closest<HTMLElement>('[data-id]')
    if (summary && thread.contains(summary) && !(summary.parentElement as HTMLDetailsElement).open) letGo()
    if (target.closest('[data-work-all-of]')) return showWork()
    if (summary && row && !summary.closest('[data-own-card], [data-own-long]')) {
      ev.preventDefault()
      const id = row.dataset.id!, i = items.get(id), n = summary.closest<HTMLElement>('[data-own-quote]')?.dataset.ownQuote, key = n ? id + ' ' + n : id
      opened.has(key) ? opened.delete(key) : opened.add(key)
      redraw(id)
      moved()
      const now = el.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] ${n ? `[data-own-quote="${n}"] ` : ''}summary`)
      // What was opened is brought into view, as far as its own line stays there.
      if (opened.has(key) && now && thread.contains(now)) { const { top, foot } = edge(); move(Math.max(0, Math.min(now.parentElement!.getBoundingClientRect().bottom - foot, now.getBoundingClientRect().top - top))) }
      else if (scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 1) pinned = true
      return now?.focus({ preventScroll: true })
    }
    if (target.closest('[data-work-more]')) { letGo(); opened.add(row!.dataset.id!); return redraw(row!.dataset.id!) }
    const what = target.closest<HTMLElement>('button[data-own-pick]:enabled')?.dataset.ownPick
    if (what) return choose(what as 'mode' | 'model')
    const shot = target.closest<HTMLElement>('[data-own-picture-drop]')?.dataset.ownPictureDrop
    if (shot) return takeOut(images[+shot])
    const option = target.closest<HTMLElement>('[data-own-choice]:enabled'), drop = target.closest<HTMLElement>('[data-own-piece-drop]')?.dataset.ownPieceDrop, peek = target.closest<HTMLElement>('[data-own-peek]')?.dataset.ownPeek
    if (option) return pickOne(option)
    if (drop) return takeOut(pieces[+drop])
    if (peek) { peeked = peeked === pieces[+peek] ? undefined : pieces[+peek]; paintPieces(); return pieceRow.querySelector<HTMLElement>(`[data-own-peek="${peek}"]`)?.focus() }
    if (target.closest('[data-work-stop]')) return void act({ action: 'stop' })
    const fold = target.closest<HTMLElement>('[data-own-fold]')?.dataset.ownFold ?? (target.closest('[data-own-read-all]') ? row!.dataset.id : undefined)
    if (fold) return unfold(fold)
    const b = target.closest<HTMLButtonElement>('button[data-own-act]:enabled')
    if (!b) return
    const action = b.dataset.ownAct!, id = row?.dataset.id
    if (plays.press(ev, b, id)) return
    if (action === 'about') { if (!about?.passage && !about?.gone) removed = open ? key(open) : ''; say(undefined); return field.focus() }
    if (action === 'leave') return then?.()
    if (action === 'send' || action === 'later') return void send(now(action === 'later'))
    if (action === 'add') {
      if (asked && !writing) return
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
      ...(page?.project ? [[`Change this Ship’s folder (${page.name_of_project})`, () => void act({ action: 'project' }), busy()] as [string, () => void, boolean]] : [])])
    if (action === 'read') return then?.()
    // Nor the second press of a double-click, which was for what stood there before.
    if (action === 'stop' ? ev.detail > 1 : askBox.contains(b) && action !== 'read' && ev.detail > 1) return
    if (action === 'whole' && asked) return void act({ action, id: asked.id, request: asked.request })
    if (action === 'back') return step(asked!.n - 1)
    if (action === 'answers' || action === 'instead') return answer()
    if (['allow', 'always', 'deny'].includes(action) && asked) {
      note()
      // Claude Code is told why when the answer is no. Any other answer has no place for his words, nor has a question skipped.
      const words = asked.replies[asked.n]?.words.trim(), told = action === 'deny' && askedItem()?.name !== 'AskUserQuestion'
      return void settle({ action: 'answer', id: asked.id, behavior: action, ...(told && words ? { message: words } : {}) }, !told)
    }
    if (['again', 'drop', 'undo', 'repeat'].includes(action) && id) return void once(row!, { action, id })
    void act({ action }).then(() => { if (['project', 'retry'].includes(action)) field.focus() })
  })
  // Put away, it is still read while a new Voyage waits in it to be recorded.
  let missed = false
  port.changed(() => { if (shown() || host()?.awaited?.()) void refresh(); else missed = true })
  const show = async () => { await refresh(); follow(); void port.act({ action: 'open', role: name }).catch(() => {}) }
  const key = (a: OwnOpen) => `${a.kind} ${a.key ?? a.id}`
  const within = () => !!open && ['beside', 'block'].includes(el.dataset.view!)
  // Beside a page, or in a Voyage's block, that is what it is about, whatever was asked about before he opened it,
  // but not what he picked himself.
  const tagged = (): OwnOpen | undefined => !within() || about?.passage || about?.gone || about && given === key(open!) ? about : key(open!) !== removed ? open : undefined
  // What the owner has written that First mate hasn't got, or was stopped before it did. It is asked about before a plan
  // is approved, whatever the words are about.
  function unsaid(slug: string): { what: Unsent; go(): unknown } | undefined {
    if (field.value.trim() || images.length || pieces.length) return { what: 'typed', go: () => { field.focus(); void send(now()) } }
    const { page: at, items: all } = known() ?? { page, items: page?.order.flatMap(id => items.get(id) ?? []) ?? [] }, owes = owedTo(at, all, slug)
    if (!owes) return
    if ('waits' in owes) return { what: owes.on ? 'on' : 'waiting', go: () => { field.focus(); (rows.get(owes.waits) ?? el.querySelector(`[data-own-later] [data-id="${CSS.escape(owes.waits)}"]`))?.scrollIntoView({ block: 'nearest' }) } }
    return { what: { send: owes.send.length, ...(owes.undone ? { undone: true as const } : {}) }, async go() {
      field.focus()
      const you = owes.send.flatMap(id => { const i = all.find(i => i.id === id); return i?.kind === 'you' ? i : [] }), undone = you.filter(i => i.unanswered)
      for (const i of undone) if (!await act({ action: 'repeat', id: i.id })) return
      // Those never read go along with one asked again, and otherwise with the last of them.
      const unread = you.filter(i => i.unsent).at(-1)
      if (unread && !undone.length) await act({ action: 'again', id: unread.id })
      for (const i of you) if (i.stuck || i.later) await act({ action: 'again', id: i.id })
    } }
  }
  const hint = () => { if (page) field.placeholder = working() ? 'Add to what it’s doing' : tagged()?.kind === 'New Voyage' && !host()?.awaited?.() ? 'What do you want to get done?' : `Message ${page.title}` }
  function tags() { const a = tagged(); put(tag, a ? ownAboutHTML(a, true, command(field.value)) : ''); hint() }
  // A command is Claude Code's own and takes nothing else with it. Anything else that starts with "/" is his words.
  function command(text: string) { const [its = '', name] = /^\/(\S+)/.exec(text) ?? []; return page?.commands.some(c => c.name === name) ? its : '' }
  function say(next?: OwnOpen, from = '') { about = next; given = from; tags(); void keep() }
  return {
    el,
    message(id: string): Message | undefined {
      const i = items.get(id)
      return page && (i?.kind === 'you' || i?.kind === 'role') ? { role: name, title: page.title, at: i.at, mine: i.kind === 'you', text: i.text, ...(i.kind === 'you' && i.about ? { beside: i.about } : {}) } : undefined
    },
    place(host: HTMLElement, view: 'whole' | 'box' | 'here' | 'beside' | 'block' = 'whole', next?: () => void) {
      then = next
      el.dataset.view = view
      tags()
      cards.redraw()
      if (page) { nowLine(page, page.order.flatMap(id => items.get(id) ?? [])); const i = askedItem(); if (i) drawAsked(i, page.order.filter(id => ownAsks(items.get(id))).length - 1) }
      if (el.parentElement === host) return fit()
      looked()
      // Moved with the keyboard in it, it keeps it.
      const on = el.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined
      shut()
      host.replaceChildren(el)
      onto()
      on?.focus({ preventScroll: true })
      fit()
      void show()
    },
    // The Voyages moved, so their cards may have too.
    voyages: () => cards.redraw(),
    // What is being done for what stands beside it has changed.
    worked() {
      if (!page || !within()) return
      work.look()
      nowLine(page, page.order.flatMap(id => items.get(id) ?? []))
      const words = head.querySelector('[role=status]'), now = page.state === 'idle' && host()?.work?.() ? 'Sending' : ownStateWords(page)
      if (words && words.textContent !== now) words.textContent = now
      follow()
    },
    unsaid, showWork,
    // What the owner has open beside it, or the Voyage it is a block of. Another one brings the tag back.
    beside(next?: OwnOpen) {
      if (next && open && key(next) !== key(open)) removed = ''
      open = next
      // What he picked in it may have changed with it.
      tags()
      void keep()
      cards.redraw()
      // Put aside for the page, it wasn't read. It is again as it comes back.
      if (missed && shown()) { missed = false; void refresh() }
    },
    // Ready to write in, about something if it is given. Words already there are kept, below the new ones.
    start({ text, about }: { text?: string; about?: OwnOpen } = {}) {
      if (about) say(about, within() ? key(open!) : '')
      if (text && !field.value.includes(text)) { field.value = [text, field.value].filter(Boolean).join('\n'); edited(0) }
      controls()
      field.focus()
      field.setSelectionRange(field.value.length, field.value.length)
    },
  }
}
