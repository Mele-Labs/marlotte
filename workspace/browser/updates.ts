import { icon, type Icon } from '../components/module-menu'
import { when } from '../components/journal'
import { shownCode } from '../components/command'
import { node, press } from './reports'

type Build = { tag: string; label: string }
// What went wrong, as the updater sorts it. `details` is its own text, for a closer look.
export type Problem = { kind: string; details?: string | null; name?: string; needed?: number; free?: number }
type Offer = Build & { builtAt: string; changes: string[] }
// What was written that a way back leaves behind. `more` is something else that these counts don't cover.
type Written = { pages: number; voyages: number; messages: number; reports: number; decisions: number; rules: number; more: boolean }
export type UpdateView = {
  state: 'idle' | 'checking' | 'downloading' | 'preparing' | 'waiting' | 'closing' | 'counting'
  build: Build
  offer: Offer | null
  // Why the last check or press came to nothing.
  problem: Problem | null
  progress: { bytes: number; total: number } | null
  /** `silent`: a page doesn't answer, so nothing says whether it has words unsaved. `runs`: the commands the owner played that still run, and in whose conversation. */
  held: { crew: string[]; runs?: { role: string; id: string; command: string }[]; merging?: boolean; words: boolean; silent?: boolean } | null
  // What it waits to do, while `waiting`.
  waitingFor?: 'restart' | 'count' | null
  // That count is for data set aside, which would be brought back.
  bringing?: boolean
  // Set on a new build's first launch.
  finished: { label: string } | null
  previous: Build | null
  // Counted, and waiting for a yes to exactly `state`. `kept` names the data to bring back, or null for a way back to
  // `previous`. The Engine is stopped until that yes or `cancel`. With `copied`, the copy from that time goes in whole and
  // all since is set aside. Without it, `written` is only what the older build can't hold, and the rest stays. With
  // `resends`, the older build may still send messages he removed, or that First mate already had.
  leaving: { written: Written; state: string | null; copied: string | null; kept: string | null; resends?: boolean } | null
  // The build `failed` didn't start, and `label` was put back. `unseen` until this window has shown it by itself.
  recovery: { kind: string; label: string; failed?: string | null; unseen?: boolean } | null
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
  // Where it rejects, the view's `problem` says why.
  act(verb: 'check' | 'update' | 'cancel' | 'count' | 'back' | 'countKept' | 'bringBack' | 'seen' | 'dismiss', argument?: unknown): Promise<UpdateView>
}

const RESTART = 'Update and restart'
// How many changes the popover lists. The page has them all.
const FEW = 4
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const list = (all: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(all)
const megabytes = (n: number) => (n / 1e6).toFixed(n < 1e7 ? 1 : 0)
// Rounded up, so that freeing this much is enough.
const room = (n: number) => n > 95e7 ? `${(Math.ceil(n / 1e8) / 10).toFixed(1).replace('.0', '')} GB` : `${Math.max(1, Math.ceil(n / 1e7)) * 10} MB`
const names = (crew: string[], title: (name: string) => string) => `${list(crew.map(title))} ${crew.length === 1 ? 'is' : 'are'} still working.`

// One plain sentence for each kind of failure, and one for any kind not known here. Never the updater's own text.
export function problemSays(p: Problem, v: Pick<UpdateView, 'build' | 'offer'>): string {
  const it = v.offer?.label ?? 'The new build'
  switch (p.kind) {
    case 'offline': return 'Marlotte couldn’t look for a newer build. Try again later.'
    case 'interrupted': return 'The download stopped. Try again to carry on from there.'
    case 'noRoom': return `There isn’t enough room on this Mac. ${p.needed! > p.free! ? `Free up about ${room(p.needed! - p.free!)}` : 'Free up some space'} and try again.`
    case 'damaged': return `${it} arrived damaged, so it wasn’t installed. Try again.`
    case 'notMarlotte': return `${it} couldn’t be confirmed as Marlotte, so it wasn’t installed.`
    case 'noEarlier': return 'There’s no earlier build to go back to.'
    case 'writtenSince': return 'Something was written since you looked, so look again.'
    case 'underWay': return 'Another update is under way. Try again once it’s finished.'
    case 'engineStopped': return 'Marlotte’s Engine didn’t start again. Nothing was changed. Restart Marlotte to go on.'
    case 'dataGone': return 'Your data isn’t where it should be, so nothing was changed. Quit Marlotte and open it again.'
    case 'engineBusy': return 'Your data is still in use, so nothing was changed. Try again in a moment.'
  }
  if (p.kind in LET_GO) return LET_GO[p.kind]!
  // What happened isn't known, so nothing more is said of it.
  return `That didn’t work. You’re still on ${v.build.label}.`
}
// The window was closed on what it asked, which cancelled it (desktop/updates.cjs). The row says that much, until it is read.
// `name` is the data that was to be brought back.
const CANCELLED = 'Cancelled, nothing changed'
const LET_GO: Record<string, string> = {
  notBroughtBack: 'You closed or hid the window, so the data set aside wasn’t brought back. It’s still on this Mac.',
  notGoneBack: 'You closed or hid the window, so Marlotte didn’t go back. Nothing was changed.',
  notPutBack: 'You closed or hid the window, so your data wasn’t put back. Nothing was changed.',
}
const letGo = (v: UpdateView) => !!v.problem && v.problem.kind in LET_GO
// What to press when no build is ready: what was let go, or a look for one.
const next = ({ problem, previous, returns }: UpdateView): { text: string; verb: 'check' | 'count' | 'countKept'; argument?: string } =>
  problem?.kind === 'notBroughtBack' && problem.name ? { text: 'Bring back the data set aside', verb: 'countKept', argument: problem.name }
    : problem?.kind === 'notGoneBack' && previous ? { text: `Go back to ${previous.label}`, verb: 'count' }
      : problem?.kind === 'notPutBack' && returns ? { text: 'Put it back', verb: 'count' } : { text: 'Check again', verb: 'check' }
// What closing the popover puts away. The counting stopped the Engine: closed without a yes, it starts again. Waiting goes on,
// and the popover opens when there is a question. What was let go has been read by then, and isn't said again.
const lapses = (v: UpdateView) => v.state === 'counting' || (!!v.leaving && v.state !== 'closing' && v.state !== 'waiting') || (v.state === 'idle' && letGo(v))
// Something to look at again. Nothing went wrong.
const calms = (p: Problem) => p.kind === 'writtenSince' || p.kind in LET_GO

// What the row at the foot of the sidebar says. It stands for its state by icon and words, never by colour alone.
export function strip(v: UpdateView): { mark: Icon; words: string; tone?: 'ready' | 'trouble' } {
  const to = v.offer?.label ?? 'a build'
  if (v.state === 'downloading') return { mark: 'running', words: `Getting ${to}` }
  if (v.state === 'preparing') return { mark: 'running', words: `Checking ${to}` }
  if (v.state === 'waiting') return { mark: 'held', words: v.waitingFor === 'count' ? v.held?.crew.length ? 'Waiting for your crew' : v.held?.runs?.length ? 'Waiting for your command' : v.held?.merging ? 'Waiting for accepted work' : 'Waiting for your crew' : 'Waiting to restart' }
  if (v.state === 'closing') return { mark: 'running', words: 'Restarting' }
  if (v.state === 'counting') return { mark: 'running', words: 'Checking your data' }
  if (v.leaving) return { mark: 'held', words: 'Waiting for your answer' }
  if (letGo(v)) return { mark: 'held', words: CANCELLED }
  if (v.recovery) return { mark: 'reset', words: `Back on ${v.recovery.label}`, tone: 'trouble' }
  if (v.problem) return { mark: 'refused', words: 'Update problem', tone: 'trouble' }
  // Before a newer build, which comes most days, until it is back.
  if (canTake(v)) return { mark: 'held', words: 'Data set aside' }
  if (v.offer) return { mark: 'update', words: `${v.offer.label} ready`, tone: 'ready' }
  return { mark: 'done', words: v.finished ? `Updated to ${v.finished.label}` : v.build.label }
}

const canTake = (v: UpdateView) => !!v.aside && v.kept.some(k => k.name === v.aside && k.back)

// The counts, as lines. Nothing when nothing would be left.
export function leftBehind(w: Written): string[] {
  const lines = ([[w.pages, 'Page'], [w.voyages, 'Voyage'], [w.messages, 'message'], [w.reports, 'note or report'], [w.decisions, 'decision'], [w.rules, 'rule']] as const)
    .filter(([n]) => n).map(([n, one]) => n > 1 && one === 'note or report' ? `${n} notes or reports` : many(n, one))
  return w.more ? [...lines, lines.length ? 'Other changes that Marlotte can’t count' : 'Changes that Marlotte can’t count'] : lines
}

export function waitingFor(held: UpdateView['held'], title: (name: string) => string, counting = false): string[] {
  const crew = held?.crew ?? [], runs = held?.runs?.length ?? 0, words = 'Some of your changes aren’t saved yet.'
  const going = [...(crew.length ? [names(crew, title)] : []), ...(runs ? [runs === 1 ? 'A command you ran is still going.' : `${runs} commands you ran are still going.`] : []), ...(held?.merging ? ['Accepted work is going into your project.'] : [])]
  const finish = !crew.length && runs + (held?.merging ? 1 : 0) === 1 ? 'it finishes' : 'they finish'
  if (counting) return [`${going.join(' ') || 'Your crew is still working.'} When ${finish}, you’ll see what would be set aside.`]
  if (going.length && held?.words) return [...going, words, `Marlotte restarts when ${going.length > 1 ? 'all of that is' : 'both are'} done.`]
  return going.length ? [`${going.join(' ')} Marlotte restarts when ${finish}.`] : held?.words ? [words + ' Marlotte restarts when they are.'] : held?.silent ? ['Marlotte’s window isn’t answering. Marlotte restarts when it does.'] : []
}

// Beside a command that runs, “Cancel” would read as ending that.
const stays = (v: UpdateView) => v.waitingFor !== 'count' ? 'Don’t restart' : v.bringing ? 'Don’t bring it back' : v.returns ? 'Don’t put it back' : 'Don’t go back'
// Each command that is waited for, and the way to it: only the owner can end one that never ends.
function playing(runs: { role: string; id: string; command: string }[], does: (text: string, run: () => void, name: string) => HTMLElement, show: (role: string, id: string) => void): HTMLElement[] {
  if (!runs.length) return []
  const ul = node('ul', '', 'updatesRuns')
  ul.append(...runs.map(({ role, id, command }) => {
    const li = node('li'), code = node('code'), b = does('Show', () => show(role, id), 'run ' + id)
    code.innerHTML = shownCode(command.length > 200 ? command.slice(0, 200) + '…' : command)
    b.setAttribute('aria-label', `Show ${command.slice(0, 80)}`)
    li.append(code, b)
    return li
  }))
  return [ul]
}

// Updates, from the foot of the sidebar. `enter` puts the page shown away, or refuses.
export function attachUpdates(root: HTMLElement, port: UpdatesPort, { enter, title, toRun }: { enter(): Promise<boolean>; title(name: string): string; toRun(role: string, id: string): void }) {
  const nav = root.querySelector('nav')!, main = root.querySelector('main')!
  const foot = node('button', '', 'updates'), box = node('div', '', 'updatesPop'), told = node('p', '', 'updatesTold'), pane = node('section')
  let view: UpdateView | undefined, drawn = '', busy = false, refused = false, said = false, asked = false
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
    refused = false
    draw()
    try { view = await (argument === undefined ? port.act(verb) : port.act(verb, argument)) }
    catch { refused = true; view = await port.read().catch(() => view) }
    busy = false
    draw()
  }
  const does = (text: string, run: () => void, name: string, primary = false) => {
    const b = press(text, run, primary)
    b.dataset.does = name
    // Pressed once. Only a way out stays open meanwhile, and the way to a command that is waited for.
    if (busy && name !== 'cancel' && !name.startsWith('run ')) b.disabled = true
    return b
  }
  const bullets = (all: string[]) => { const ul = node('ul'); ul.append(...all.map(x => node('li', x))); return ul }
  const row = (...all: HTMLElement[]) => { const el = node('div', '', 'updatesDo'); el.append(...all); return el }
  const cancel = (text = 'Cancel') => does(text, () => void act('cancel'), 'cancel')

  function inside(v: UpdateView): HTMLElement[] {
    const h = (text: string) => node('h2', text), p = (text: string) => node('p', text)
    const problem = v.problem ?? (refused ? { kind: 'unknown' } : null), calm = !!problem && calms(problem)
    const failed = problem ? [node('p', problemSays(problem, v), calm ? '' : 'failed'), ...(calm || !problem.details ? [] : [closer(problem.details)])] : []
    failed[0]?.setAttribute('role', 'alert')
    if (v.state === 'checking') return [h(v.build.label), p('Looking for a newer build')]
    if (v.state === 'counting') return [h('Checking your data'), row(cancel())]
    if (v.state === 'closing') return [h('Restarting'), p('Marlotte closes now and opens again by itself.')]
    if (v.state === 'waiting') return [h(strip(v).words), ...waitingFor(v.held, title, v.waitingFor === 'count').map(p), ...playing(v.held?.runs ?? [], does, (role, id) => { box.hidePopover(); toRun(role, id) }), row(cancel(stays(v)))]
    if (v.state === 'downloading' || v.state === 'preparing') {
      const to = v.offer?.label ?? 'the new build', bar = node('progress'), much = node('small')
      bar.setAttribute('aria-label', 'Downloaded')
      if (v.state === 'preparing') return [h(`Checking ${to}`), row(cancel())]
      return [h(`Getting ${to}`), ...(v.progress ? [bar, much] : []), row(cancel())]
    }
    if (v.leaving) return asking(v, v.leaving, h, p, failed)
    if (v.recovery) {
      const { label } = v.recovery, away = (text: string, primary = false) => does(text, () => { box.hidePopover(); void act('dismiss') }, primary ? 'primary' : 'dismiss', primary)
      const what = h(v.recovery.failed ? `${v.recovery.failed} didn’t start` : 'The update didn’t start')
      // Not after a failed way back, where that is an older build.
      const gone = v.recovery.failed && !v.aside ? [p(`${v.recovery.failed} won’t be offered again.`)] : []
      if (v.returns) return [what, p(`Your data is safe on this Mac, but ${label} can’t open it yet.`), ...gone, ...failed, row(does('Put it back', () => void act('count'), 'primary', true)), ...more(v, false)]
      return [what, p(v.aside ? 'Nothing is lost. You’re seeing an older copy of your work. The newer one is on this Mac.' : `Your work is safe. You’re on ${label} again.`), ...gone, ...failed,
        row(...(canTake(v) ? [away('Not now'), does('Bring it back', () => void act('countKept', v.aside), 'primary', true)] : [away('OK', true)])), ...more(v, false)]
    }
    if (v.offer) {
      const { offer } = v, rest = offer.changes.length - FEW
      return [h(`${offer.label} is ready`), node('small', `You have ${v.build.label}`), ...(letGo(v) ? [] : failed),
        ...(offer.changes.length ? [bullets(offer.changes.slice(0, FEW))] : []), ...(rest > 0 ? [node('small', `${many(rest, 'more change')} in Build history`)] : []), ...(letGo(v) ? failed : []),
        row(does(RESTART, () => void act('update', offer.tag), 'primary', true)), ...more(v)]
    }
    return [h(v.finished ? `Updated to ${v.finished.label}` : v.build.label), ...(failed.length ? failed : v.finished ? [] : [p('This is the newest build.')]),
      row(does(next(v).text, () => void act(next(v).verb, next(v).argument), 'primary')), ...more(v, !letGo(v) || v.problem?.kind === 'notBroughtBack', v.problem?.kind !== 'notBroughtBack')]
  }
  // A yes to exactly what was counted. Anything written since asks again with the new counts.
  function asking(v: UpdateView, { written, state, copied, kept, resends }: NonNullable<UpdateView['leaving']>, h: (t: string) => HTMLElement, p: (t: string) => HTMLElement, failed: HTMLElement[]): HTMLElement[] {
    const lines = leftBehind(written), to = v.previous?.label, at = v.kept.find(k => k.name === kept)?.at
    return kept
      ? [h('Bring back the data set aside' + (at ? ` ${when(at)}` : '') + '?'), ...failed, ...(lines.length ? [p('This takes its place, and is set aside instead:'), bullets(lines)] : [p('Nothing you have now is missing from it.')]),
        row(does('Keep what’s here', () => void act('cancel'), 'cancel'), does('Bring it back and restart', () => void act('bringBack', { name: kept, state }), 'primary', true))]
      : [h(to ? `Go back to ${to}?` : 'Put your data back?'), ...failed,
        p(copied ? `None of your work is deleted. Your data goes back to how it was ${when(copied)}.` + (lines.length ? ' What changed since is set aside on this Mac:' : ' Nothing was written since.')
          : lines.length ? `None of your work is deleted. ${to ?? v.build.label} can’t open these, so they’re set aside on this Mac:` : 'Everything you wrote stays.'),
        ...(lines.length ? [bullets(lines)] : []), ...(lines.length && !copied ? [p('Everything else stays.')] : []),
        ...(resends ? [p(`${to ?? 'The older version'} may send messages you removed, and may send some again that First mate already had, together with your next one.`)] : []),
        // Going back skips this build for good, and the older one can't open what is set aside.
        ...(to || lines.length ? [p([to ? `${v.build.label} won’t be offered again.` : '', lines.length ? 'What’s set aside stays on this Mac until a newer build can open it.' : ''].filter(Boolean).join(' '))] : []),
        row(does(to ? `Stay on ${v.build.label}` : 'Not now', () => void act('cancel'), 'cancel'), does(to ? 'Go back and restart' : 'Put it back and restart', () => void act('back', state), 'primary', true))]
  }
  // The updater's own text, for whoever wants it.
  function closer(text: string): HTMLElement {
    const el = node('details')
    el.append(node('summary', 'Details'), node('small', text))
    return el
  }
  function more(v: UpdateView, back = true, aside = true): HTMLElement[] {
    const el = node('footer')
    // Said after the notice about it was put away, for as long as it is so.
    if (aside && !v.recovery && canTake(v)) el.append(does('Bring back the data set aside', () => void act('countKept', v.aside), 'aside'))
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
      ...part('Earlier', v.history.map(r => line(`${past[r.op][r.outcome === 'ok' ? 0 : 1]} ${r.label ?? 'a build'}`, when(r.time), undefined, r.cause ? closer(r.cause) : undefined)))]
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
    refused = false
    if (view && lapses(view)) void act('cancel')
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

  // Two things open this by themselves, once each and wherever the sidebar is: a build that didn't start, and the
  // question he went on waiting for, since the Engine is stopped until he answers it.
  function unasked() {
    const question = !!view?.leaving && !asked, failure = !said && !!view?.recovery?.unseen && view.state === 'idle' && !view.leaving
    asked = !!view?.leaving
    if (!question && !failure || box.matches(':popover-open')) return
    // Whoever is typing keeps the keyboard.
    box.autofocus = !document.activeElement?.matches('input, textarea, [contenteditable]')
    show()
    box.autofocus = true
    if (failure) { said = true; void port.act('seen').catch(() => {}) }
  }
  port.watch(v => { view = v; draw(); unasked() })
  void port.read().then(v => { view ??= v; draw(); unasked() }, () => {})
  return {
    page: () => void open(),
    // From the Mac's menu and the command palette.
    check: () => { show(); if (view?.state === 'idle' && !view.leaving && !view.recovery) void act('check') },
  }
}
