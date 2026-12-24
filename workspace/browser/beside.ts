// The conversation with First mate beside what the owner has open: a Page, a Voyage or a Mission.
// It is the same conversation as everywhere else, moved here while it shows.
import type { OwnAbout, OwnOpen } from '../components/own-session'

type Conversation = { el: HTMLElement; place(host: HTMLElement, view: 'beside', close: () => void): void; beside(about?: OwnOpen): void; start(given?: { text?: string; about?: OwnAbout }): void }
export function attachBeside(root: HTMLElement, o: { talk(): Conversation | undefined; open(): OwnOpen | undefined; elsewhere(): void }) {
  const main = root.querySelector('main')!, button = root.querySelector<HTMLButtonElement>('[data-beside-toggle]')!
  const host = document.createElement('aside')
  host.dataset.beside = ''
  host.id = 'beside'
  host.setAttribute('aria-label', 'Conversation with First mate')
  host.hidden = true
  main.after(host)
  // Until he says, it stands beside a Voyage wherever there is room for both. What he chose then stays while he goes
  // from one place to the next, and through places it doesn't stand beside.
  let chosen: boolean | undefined, from: Element | null = null
  const BOTH = 950
  const room = () => main.parentElement!.clientWidth - root.querySelector<HTMLElement>('nav')!.offsetWidth
  function sync() {
    const about = o.open(), talk = o.talk(), shows = !!about && !!talk && (chosen ?? (about.kind === 'Voyage' && room() >= BOTH))
    button.hidden = !about || !talk
    button.setAttribute('aria-expanded', String(shows))
    host.hidden = !shows
    if (!shows) return
    talk.beside(about)
    if (!host.contains(talk.el)) talk.place(host, 'beside', close)
  }
  function close() {
    const back = host.contains(document.activeElement)
    chosen = false
    sync()
    if (back) (from instanceof HTMLElement && from.isConnected && from.getClientRects().length ? from : main).focus({ preventScroll: true })
  }
  function toggle() {
    if (!o.open() || !o.talk()) return o.elsewhere()
    if (!host.hidden) return close()
    from = document.activeElement
    chosen = true
    sync()
    o.talk()!.start()
  }
  // With something he picked in what is open, ready to be asked about.
  function discuss(about: OwnOpen, text?: string) {
    if (!o.open() || !o.talk()) return
    if (host.hidden) from = document.activeElement
    chosen = true
    sync()
    o.talk()!.start({ text, about })
  }
  button.onclick = toggle
  new ResizeObserver(sync).observe(main.parentElement!)
  new MutationObserver(sync).observe(main, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] })
  // A title is typed in a field, which changes nothing the observer sees.
  main.addEventListener('input', sync)
  sync()
  return { host, toggle, discuss, sync }
}
