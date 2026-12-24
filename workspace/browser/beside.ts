// The conversation with First mate beside what the owner has open: a Page, a Voyage or a Mission.
// It is the same conversation as everywhere else, moved here while it shows.
import type { OwnOpen } from '../components/own-session'

type Conversation = { el: HTMLElement; place(host: HTMLElement, view: 'beside', close: () => void): void; beside(about?: OwnOpen): void; start(): void }
// Which of the two the window shows. A narrow one has room for one, so there `both` is the conversation.
type Shows = 'talk' | 'both' | 'page'
export function attachBeside(root: HTMLElement, o: { talk(): Conversation | undefined; open(): OwnOpen | undefined; elsewhere(): void; waits(): boolean }) {
  const main = root.querySelector('main')!, button = root.querySelector<HTMLButtonElement>('[data-beside-toggle]')!, sides = root.querySelector<HTMLElement>('[data-beside-switch]')!
  const host = document.createElement('aside')
  host.dataset.beside = ''
  host.id = 'beside'
  host.setAttribute('aria-label', 'Conversation with First mate')
  host.hidden = true
  main.after(host)
  const narrow = matchMedia('(max-width: 47.99em)')
  // It stays wanted while the owner goes from one Page to the next, and through places it doesn't stand beside.
  // Once it was, the choice of sides stays in the title bar, so putting one away never takes the way back with it.
  let shown: Shows = 'page', used = false, from: Element | null = null
  function sync() {
    const about = o.open(), talk = o.talk(), can = !!about && !!talk, shows = can && shown !== 'page'
    button.hidden = !can || used
    sides.hidden = !can || !used
    host.hidden = !shows
    root.toggleAttribute('data-beside-only', shows && shown === 'talk')
    if (can) {
      const on = narrow.matches && shown === 'both' ? 'talk' : shown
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
    shown = next
    used ||= next !== 'page'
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
  const toggle = () => shown !== 'page' && !host.hidden ? close() : open()
  button.onclick = toggle
  sides.onclick = event => {
    const next = (event.target as Element).closest<HTMLElement>('button')?.dataset.side as Shows | undefined
    if (next) show(next)
  }
  narrow.addEventListener('change', sync)
  new MutationObserver(sync).observe(main, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] })
  // A title is typed in a field, which changes nothing the observer sees.
  main.addEventListener('input', sync)
  sync()
  return { host, toggle, open, sync, shows: () => !host.hidden }
}
