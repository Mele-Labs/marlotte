import { icon, type Icon } from '../components/module-menu'
import { when } from '../components/journal'
import { node, press } from './reports'

type Build = { tag: string; label: string }
type Offer = Build & { builtAt: string; changes: string[] }
// What was written that a way back leaves behind. `more` is something else that these counts don't cover.
type Written = { pages: number; voyages: number; messages: number; reports: number; decisions: number; rules: number; more: boolean }
export type UpdateView = {
  state: 'idle' | 'checking' | 'downloading' | 'preparing' | 'waiting' | 'closing' | 'counting'
  build: Build
  offer: Offer | null
  // Why the last check or press came to nothing.
  problem: string | null
  progress: { bytes: number; total: number } | null
  held: { crew: string[]; words: boolean } | null
  // Set on a new build's first launch.
  finished: { label: string } | null
  previous: Build | null
  // Counted, and waiting for a yes to exactly `state`. `kept` names the data to bring back, or null for a way back to
  // `previous`. The Engine is stopped until that yes or `cancel`. With `copied`, the copy from that time goes in whole and
  // all since is set aside. Without it, `written` is only what the older build can't hold, and the rest stays.
  leaving: { written: Written; state: string | null; copied: string | null; kept: string | null } | null
  // A build didn't start, and `label` was put back.
  recovery: { message: string; label: string } | null
  // `label` was put back and its data wasn't, so it can't open what is here.
  returns?: boolean
  // Data that a failed way back set aside. It is named until it is brought back, whatever is dismissed.
  aside: string | null
  // `back` when this build can open it.
  kept: { name: string; at: string; back: boolean }[]
  builds: Offer[]
  history: { op: 'install' | 'revert' | 'recovered' | 'failed'; build: string | null; label: string | null; time: string; outcome: 'ok' | 'failed'; cause: string | null }[]
}
export type UpdatesPort = {
  read(): Promise<UpdateView>
  watch(fn: (view: UpdateView) => void): () => void
  // Rejects with a sentence to show.
  act(verb: 'check' | 'update' | 'cancel' | 'count' | 'back' | 'countKept' | 'bringBack' | 'dismiss', argument?: unknown): Promise<UpdateView>
}

const RESTART = 'Update and restart'
// How many changes the popover lists. The page has them all.
const FEW = 4
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const list = (all: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(all)
const megabytes = (n: number) => (n / 1e6).toFixed(n < 1e7 ? 1 : 0)
const sentence = (text: string) => /[.!?]$/.test(text) ? text : text + '.'

// What the row at the foot of the sidebar says. It stands for its state by icon and words, never by colour alone.
export function strip(v: UpdateView): { mark: Icon; words: string; tone?: 'ready' | 'trouble' } {
  const to = v.offer?.label ?? 'a build'
  if (v.state === 'downloading') return { mark: 'running', words: `Getting ${to}` }
  if (v.state === 'preparing') return { mark: 'running', words: `Checking ${to}` }
  if (v.state === 'waiting') return { mark: 'held', words: 'Waiting to restart' }
  if (v.state === 'closing') return { mark: 'running', words: 'Restarting' }
  if (v.state === 'counting') return { mark: 'running', words: 'Checking your data' }
  if (v.leaving) return { mark: 'held', words: 'Waiting for your answer' }
  if (v.recovery) return { mark: 'reset', words: `Back on ${v.recovery.label}`, tone: 'trouble' }
  if (v.problem) return { mark: 'refused', words: 'Update problem', tone: 'trouble' }
  if (v.offer) return { mark: 'update', words: `${v.offer.label} ready`, tone: 'ready' }
  if (v.aside) return { mark: 'held', words: 'Data set aside' }
  return { mark: 'done', words: v.finished ? `Updated to ${v.finished.label}` : v.build.label }
}

// The counts, as lines. Nothing when nothing would be left.
export function leftBehind(w: Written): string[] {
  const lines = ([[w.pages, 'Page'], [w.voyages, 'Voyage'], [w.messages, 'message'], [w.reports, 'note or report'], [w.decisions, 'decision'], [w.rules, 'rule']] as const)
    .filter(([n]) => n).map(([n, one]) => n > 1 && one === 'note or report' ? `${n} notes or reports` : many(n, one))
  return w.more ? [...lines, lines.length ? 'Other changes that Marlotte can’t count' : 'Changes that Marlotte can’t count'] : lines
}

export function waitingFor(held: UpdateView['held'], title: (name: string) => string): string[] {
  const crew = held?.crew.map(title) ?? []
  return [...(crew.length ? [`${list(crew)} ${crew.length === 1 ? 'is' : 'are'} still working. Marlotte restarts when they finish.`] : []),
    ...(held?.words ? ['Some of your words aren’t saved yet.'] : [])]
}

// Updates, from the foot of the sidebar. `enter` puts the page shown away, or refuses.
export function attachUpdates(root: HTMLElement, port: UpdatesPort, { enter, title }: { enter(): Promise<boolean>; title(name: string): string }) {
  const nav = root.querySelector('nav')!, main = root.querySelector('main')!
  const foot = node('button', '', 'updates'), box = node('div', '', 'updatesPop'), told = node('p', '', 'updatesTold'), pane = node('section')
  let view: UpdateView | undefined, drawn = '', busy = false, refused = ''
  foot.type = 'button'
  foot.setAttribute('aria-haspopup', 'dialog')
  box.popover = 'auto'
  box.tabIndex = -1
  box.autofocus = true
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-label', 'Updates')
  foot.popoverTargetElement = box
  told.setAttribute('role', 'status')
  told.className = 'visually-hidden'
  pane.className = 'builds'
  pane.hidden = true
  pane.setAttribute('aria-labelledby', 'builds-title')
  foot.hidden = true
  nav.append(foot, told)
  root.append(box)
  main.append(pane)

  async function act(verb: Parameters<UpdatesPort['act']>[0], argument?: unknown) {
    if (busy && verb !== 'cancel') return
    busy = true
    refused = ''
    draw()
    try { view = await (argument === undefined ? port.act(verb) : port.act(verb, argument)) }
    catch (error) { refused = sentence(String((error as Error)?.message ?? error).replace(/^Error invoking remote method '[^']*': (Error: )?/, '')); view = await port.read().catch(() => view) }
    busy = false
    draw()
  }
  const does = (text: string, run: () => void, name: string, primary = false) => {
    const b = press(text, run, primary)
    b.dataset.does = name
    // Pressed once. Only a way out stays open meanwhile.
    if (busy && name !== 'cancel') b.disabled = true
    return b
  }
  const bullets = (all: string[]) => { const ul = node('ul'); ul.append(...all.map(x => node('li', x))); return ul }
  const row = (...all: HTMLElement[]) => { const el = node('div', '', 'updatesDo'); el.append(...all); return el }
  const cancel = () => does('Cancel', () => void act('cancel'), 'cancel')

  function inside(v: UpdateView): HTMLElement[] {
    const h = (text: string) => node('h2', text), p = (text: string) => node('p', text)
    const failed = [...new Set([refused, v.problem ? sentence(v.problem) : ''])].filter(Boolean).map(x => { const el = node('p', x, 'failed'); el.setAttribute('role', 'alert'); return el })
    if (v.state === 'checking') return [h(v.build.label), p('Looking for a newer build')]
    if (v.state === 'counting') return [h('Checking your data'), row(cancel())]
    if (v.state === 'closing') return [h('Restarting'), p('Marlotte closes now and opens again by itself.')]
    if (v.state === 'waiting') return [h('Waiting to restart'), ...waitingFor(v.held, title).map(p), row(cancel())]
    if (v.state === 'downloading' || v.state === 'preparing') {
      const to = v.offer?.label ?? 'the new build', bar = node('progress'), much = node('small')
      bar.setAttribute('aria-label', 'Downloaded')
      if (v.state === 'preparing') return [h(`Checking ${to}`), row(cancel())]
      return [h(`Getting ${to}`), ...(v.progress ? [bar, much] : []), row(cancel())]
    }
    if (v.leaving) return asking(v, v.leaving, h, p, failed)
    if (v.recovery) {
      const { label } = v.recovery, away = (text: string, primary = false) => does(text, () => { box.hidePopover(); void act('dismiss') }, primary ? 'primary' : 'dismiss', primary)
      if (v.returns) return [h(v.recovery.message), ...failed, p(`${label} is running again, but can’t open your data until it’s put back the way it was.`), row(does('Put it back', () => void act('count'), 'primary', true)), ...more(v, false)]
      return [h(v.recovery.message), ...failed, p(`${label} is running again.` + (v.aside ? ' The data you had before is set aside on this Mac.' : ' Your data is on this Mac, and none of it was removed.')),
        row(...(canTake(v) ? [away('Not now'), does('Bring it back', () => void act('countKept', v.aside), 'primary', true)] : [away('OK', true)])), ...more(v, false)]
    }
    if (v.offer) {
      const { offer } = v, rest = offer.changes.length - FEW
      return [h(`${offer.label} is ready`), node('small', `You have ${v.build.label}`), ...failed,
        ...(offer.changes.length ? [bullets(offer.changes.slice(0, FEW))] : []), ...(rest > 0 ? [node('small', `${many(rest, 'more change')} in Build history`)] : []),
        row(does(RESTART, () => void act('update', offer.tag), 'primary', true)), ...more(v)]
    }
    return [h(v.finished ? `Updated to ${v.finished.label}` : v.build.label), ...(failed.length ? failed : v.finished ? [] : [p('This is the newest build.')]),
      row(does('Check again', () => void act('check'), 'primary')), ...more(v)]
  }
  const canTake = (v: UpdateView) => !!v.aside && v.kept.some(k => k.name === v.aside && k.back)
  // A yes to exactly what was counted. Anything written since asks again with the new counts.
  function asking(v: UpdateView, { written, state, copied, kept }: NonNullable<UpdateView['leaving']>, h: (t: string) => HTMLElement, p: (t: string) => HTMLElement, failed: HTMLElement[]): HTMLElement[] {
    const lines = leftBehind(written), to = v.previous?.label, at = v.kept.find(k => k.name === kept)?.at
    return kept
      ? [h('Bring back the data set aside' + (at ? ` ${when(at)}` : '') + '?'), ...failed, ...(lines.length ? [p('This takes its place, and is set aside instead:'), bullets(lines)] : [p('Nothing you have now is missing from it.')]),
        row(does('Keep what’s here', () => void act('cancel'), 'cancel'), does('Bring it back and restart', () => void act('bringBack', { name: kept, state }), 'primary', true))]
      : [h(to ? `Go back to ${to}?` : 'Put your data back?'), ...failed,
        ...(copied ? [p(`Your data goes back to how it was ${when(copied)}.` + (lines.length ? ' What changed since is set aside:' : ' Nothing was written since.'))]
          : [p(lines.length ? `${to ?? v.build.label} can’t open these, so they’re set aside:` : 'Everything you wrote stays.')]),
        ...(lines.length ? [bullets(lines), p((copied ? '' : 'Everything else stays. ') + 'What’s set aside stays on this Mac. A build that can open it can bring it back from Build history.')] : []),
        row(does(to ? `Stay on ${v.build.label}` : 'Not now', () => void act('cancel'), 'cancel'), does(to ? 'Go back and restart' : 'Put it back and restart', () => void act('back', state), 'primary', true))]
  }
  function more(v: UpdateView, back = true): HTMLElement[] {
    const el = node('footer')
    // Said after the notice about it was put away, for as long as it is so.
    if (!v.recovery && canTake(v)) el.append(does('Bring back the data set aside', () => void act('countKept', v.aside), 'aside'))
    if (back && v.previous) el.append(does(`Go back to ${v.previous.label}`, () => void act('count'), 'back'))
    el.append(does(v.kept.length ? 'Build history and data set aside' : 'Build history', () => { box.hidePopover(); void open() }, 'history'))
    return [el]
  }

  // Newest first: what is ready, what is here, data set aside, then what happened.
  function page(v: UpdateView): HTMLElement[] {
    const h1 = node('h1', 'Build history'), idle = v.state === 'idle' && !v.leaving
    h1.id = 'builds-title'
    h1.tabIndex = -1
    const part = (name: string, rows: HTMLElement[]) => { if (!rows.length) return []; const ul = node('ul'); ul.append(...rows); return [node('h2', name), ul] }
    const line = (name: string, note: string, b?: HTMLElement, below?: HTMLElement) => {
      const li = node('li'), text = node('div')
      text.append(node('strong', name), ...(note ? [node('small', note)] : []))
      li.append(text, ...(b && idle ? [b] : []), ...(below ? [below] : []))
      return li
    }
    const past = { install: ['Updated to', 'Couldn’t update to'], revert: ['Went back to', 'Couldn’t go back from'], recovered: ['Put back', 'Couldn’t put back'], failed: ['Didn’t start:', 'Didn’t start:'] }
    return [h1,
      ...part('Ready', v.builds.map(b => line(b.label, when(b.builtAt), b.tag === v.offer?.tag ? asks(RESTART, 'update', b.tag, 'ready', true) : undefined, b.changes.length ? bullets(b.changes) : undefined))),
      ...part('On this Mac', [line(v.build.label, 'Running now'), ...(v.previous ? [line(v.previous.label, 'The build before it', asks('Go back', 'count', undefined, 'goback'))] : [])]),
      ...part('Data set aside', [...v.kept].reverse().map(k => line(when(k.at), k.back ? '' : 'Needs a newer build than this one', k.back ? asks('Bring it back', 'countKept', k.name, 'kept ' + k.name) : undefined))),
      ...part('Earlier', v.history.map(r => line(`${past[r.op][r.outcome === 'ok' ? 0 : 1]} ${r.label ?? 'a build'}`, [when(r.time), r.cause ? sentence(r.cause) : ''].filter(Boolean).join(' · '))))]
  }
  // Pressed on the page, and answered in the popover.
  const asks = (text: string, verb: 'update' | 'count' | 'countKept', argument: unknown, name: string, primary = false) => does(text, () => { void act(verb, argument); show() }, name, primary)

  // Drawn again only when something other than the bytes changed, with the button in use kept in use.
  function fill(el: HTMLElement, all: HTMLElement[]) {
    const held = el.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined, name = held?.dataset.does
    el.replaceChildren(...all)
    if (!held) return
    const again = name && [...el.querySelectorAll<HTMLButtonElement>('[data-does]')].find(b => b.dataset.does === name && !b.disabled)
    ;(again || el.querySelector<HTMLElement>('h1') || el).focus({ preventScroll: true })
  }
  function draw() {
    if (!view) return
    const v = view, s = strip(v), { progress, ...rest } = v, part = progress && progress.total ? Math.floor(100 * progress.bytes / progress.total) : undefined
    const now = JSON.stringify([rest, !!progress, busy, refused])
    if (now !== drawn) {
      drawn = now
      foot.hidden = false
      foot.innerHTML = icon(s.mark) + '<span></span><small></small>'
      foot.querySelector('span')!.textContent = s.words
      if (s.tone) foot.dataset.tone = s.tone
      else delete foot.dataset.tone
      foot.setAttribute('aria-label', 'Updates: ' + s.words)
      const say = v.state === 'idle' && !s.tone && !v.finished ? '' : s.words
      if (told.textContent !== say) told.textContent = say
      if (box.matches(':popover-open')) { fill(box, inside(v)); place() }
      if (!pane.hidden) fill(pane, page(v))
    }
    if (part === undefined || v.state !== 'downloading') return
    foot.querySelector('small')!.textContent = part + '%'
    const bar = box.querySelector('progress')
    if (!bar) return
    bar.max = progress!.total
    bar.value = progress!.bytes
    bar.nextElementSibling!.textContent = `${megabytes(progress!.bytes)} of ${megabytes(progress!.total)} MB`
  }
  // Over the row it came from, or in the corner when the sidebar is away.
  function place() {
    const at = foot.getBoundingClientRect(), there = at.width && at.right > 0
    box.style.setProperty('--at-left', (there ? at.left : 0) + 'px')
    box.style.setProperty('--at-bottom', (there ? innerHeight - at.top : 0) + 'px')
  }
  box.addEventListener('beforetoggle', e => {
    if ((e as ToggleEvent).newState === 'open') { drawn = ''; if (view) box.replaceChildren(...inside(view)) }
  })
  box.addEventListener('toggle', e => {
    if ((e as ToggleEvent).newState === 'open') { place(); return draw() }
    refused = ''
    // The counting stopped the Engine. Closed without a yes, it starts again.
    if (view && (view.leaving || view.state === 'counting') && view.state !== 'closing' && view.state !== 'waiting') void act('cancel')
  })
  // Escape closes this, and not the sidebar under it.
  box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); box.hidePopover() } })
  window.addEventListener('resize', () => { if (box.matches(':popover-open')) place() })
  const show = () => { if (view && !box.matches(':popover-open')) box.showPopover() }

  async function open() {
    if (!view || !pane.hidden) return
    if (!(await enter())) return
    pane.hidden = false
    pane.replaceChildren(...page(view))
    // Pages puts itself away when it sees this one, with its text kept.
    for (const el of main.children) if (el instanceof HTMLElement && el !== pane && !el.matches('.pages')) el.hidden = true
    const at = root.querySelector<HTMLElement>('.current')!
    delete at.dataset.word
    at.textContent = 'Build history'
    root.querySelector<HTMLElement>('[data-crumb]')!.hidden = root.querySelector<HTMLElement>('[data-crumb-gap]')!.hidden = true
    for (const el of root.querySelectorAll('[data-place],[data-link],nav [role=treeitem][aria-current]')) el.removeAttribute('aria-current')
    main.scrollTop = 0
    pane.querySelector<HTMLElement>('h1')!.focus({ preventScroll: true })
  }
  // Another page shown, by any route, puts this one away.
  new MutationObserver(changes => {
    if (pane.hidden || !changes.some(c => c.target !== pane && c.target.parentNode === main && c.oldValue !== null && !(c.target as HTMLElement).hidden)) return
    pane.hidden = true
    pane.replaceChildren()
  }).observe(main, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['hidden'] })

  port.watch(v => { view = v; draw() })
  void port.read().then(v => { view ??= v; draw() }, () => {})
  return {
    page: () => void open(),
    // From the Mac's menu and the command palette.
    check: () => { show(); if (view?.state === 'idle' && !view.leaving && !view.recovery) void act('check') },
  }
}
