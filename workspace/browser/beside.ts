// The conversation with First mate beside the work: a Page, a Voyage or a Mission, on the left of it.
// It is the same conversation as everywhere else, moved here while it shows. Whatever `open` answers with
// stands beside it with nothing more to do: the line between them (edge.ts), the switch in the title bar, the
// kept width, and one side at a time where there isn't room for two.
import { beside } from '../application/preferences'
import type { OwnAbout, OwnOpen } from '../components/own-session'

type Conversation = { el: HTMLElement; place(host: HTMLElement, view: 'beside', close: () => void): void; beside(about?: OwnOpen): void; start(given?: { text?: string; about?: OwnAbout }): void }
// Which of the two the window shows. A narrow one has room for one, so there `both` is the conversation.
type Shows = 'talk' | 'both' | 'page'
// The least of each side, and how far the line can always be moved where both are offered.
const LEAST = 340, WORK = 460, MOVES = 150
export const bothFit = (room: number) => room >= LEAST + WORK + MOVES
// What there is beside the sidebar, or in the whole window when the sidebar opens over it.
const shell = (root: HTMLElement) => root.querySelector<HTMLElement>('main')!.parentElement!
export function besideBounds(root: HTMLElement) {
  const nav = root.querySelector<HTMLElement>('nav')!, room = shell(root).clientWidth - (root.hasAttribute('data-rail-drawer') ? 0 : nav.offsetWidth)
  return { min: LEAST, max: Math.max(LEAST, Math.min(beside.max, room - WORK)) }
}
export function attachBeside(root: HTMLElement, o: { talk(): Conversation | undefined; open(): OwnOpen | undefined; elsewhere(): void; waits(): boolean; tuck(on: boolean): void }) {
  const main = root.querySelector('main')!, button = root.querySelector<HTMLButtonElement>('[data-beside-toggle]')!, sides = root.querySelector<HTMLElement>('[data-beside-switch]')!
  const host = document.createElement('aside')
  host.dataset.beside = ''
  host.id = 'beside'
  host.setAttribute('aria-label', 'Conversation with First mate')
  host.hidden = true
  main.after(host)
  const nav = root.querySelector<HTMLElement>('nav')!
  let rail = 0
  // Until he says, it stands beside a Voyage wherever there is room for both. What he chose then stays while he goes
  // from one place to the next, and through places it doesn't stand beside.
  // Once it was, the choice of sides stays in the title bar, so putting one away never takes the way back with it.
  let chosen: Shows | undefined, shown: Shows = 'page', used = false, from: Element | null = null
  function sync() {
    const about = o.open(), talk = o.talk(), can = !!about && !!talk
    shown = chosen ?? (about?.kind === 'Voyage' && bothFit(shell(root).clientWidth - (root.hasAttribute('data-rail-drawer') ? 0 : nav.offsetWidth)) ? 'both' : 'page')
    const shows = can && shown !== 'page'
    used ||= shows
    button.hidden = !can || used
    sides.hidden = !can || !used
    host.hidden = !shows
    const whole = shell(root).clientWidth, one = !bothFit(whole)
    // Its own width, which it still has while it is folded away.
    if (nav.offsetWidth && !root.hasAttribute('data-rail-drawer')) rail = nav.offsetWidth
    o.tuck(shows && shown === 'both' && !one && !root.hasAttribute('data-rail-collapsed') && !bothFit(whole - rail))
    root.toggleAttribute('data-beside-on', shows)
    root.toggleAttribute('data-beside-only', shows && (one || shown === 'talk'))
    if (can) {
      sides.querySelector<HTMLElement>('[data-side=both]')!.hidden = one
      const on = one && shown === 'both' ? 'talk' : shown
      for (const b of sides.querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.side === on))
      const page = sides.querySelector<HTMLElement>('[data-side=page]')!, words = about.kind === 'New Voyage' ? 'Voyage' : about.kind
      if (page.textContent !== words) page.textContent = words
      // Said on the side that is put away, when it is that one that wants something.
      const waits = !shows && o.waits(), mate = sides.querySelector<HTMLElement>('[data-side=talk]')!
      mate.toggleAttribute('data-waits', waits)
      if (waits) mate.setAttribute('aria-label', 'First mate, waiting for you')
      else mate.removeAttribute('aria-label')
    }
    if (!shows) return
    talk!.beside(about)
    if (!host.contains(talk!.el)) talk!.place(host, 'beside', close)
  }
  function show(next: Shows) {
    if (shown === 'page' && next !== 'page') from = document.activeElement
    chosen = next
    sync()
  }
  function close() {
    const back = host.contains(document.activeElement)
    show('page')
    if (back) (from instanceof HTMLElement && from.isConnected && from.getClientRects().length ? from : main).focus({ preventScroll: true })
  }
  // Opens it beside what is open, ready to write in.
  function open() {
    if (!o.open() || !o.talk()) return o.elsewhere()
    if (shown === 'page') show('both')
    o.talk()!.start()
  }
  // With something he picked in what is open, ready to be asked about.
  function discuss(about: OwnOpen, text?: string) {
    if (!o.open() || !o.talk()) return
    if (shown === 'page') show('both')
    o.talk()!.start({ text, about })
  }
  const toggle = () => shown !== 'page' && !host.hidden ? close() : open()
  button.onclick = toggle
  sides.onclick = event => {
    const next = (event.target as Element).closest<HTMLElement>('button')?.dataset.side as Shows | undefined
    if (next) show(next)
  }
  new ResizeObserver(sync).observe(shell(root))
  new MutationObserver(sync).observe(main, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] })
  // A title is typed in a field, which changes nothing the observer sees.
  main.addEventListener('input', sync)
  sync()
  return { host, toggle, open, discuss, sync, shows: () => !host.hidden }
}
