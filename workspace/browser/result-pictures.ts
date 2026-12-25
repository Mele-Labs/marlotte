import type { OwnAbout, OwnPicture } from '../components/own-session'
import { pencilHTML } from '../components/picture-marks'
import type { From } from './picture-marks'

// `left` came back to the message, and `kept` was put away there and not sent.
type Became = 'sent' | 'left' | 'kept'
type Maker = { name: string; title: string; picture(p: OwnPicture, from: From): Promise<Became | undefined>; holds(src: string): boolean }

// The pictures and videos of a result, each read once. A picture opens large, to draw on and send to whoever made it, and
// what became of that is said under it for as long as the app is open.
export function resultPictures(pane: HTMLElement, read: (ticket: string) => Promise<string | { src?: string } | null>, crew: { maker(name: string): Maker | undefined; open(): OwnAbout | undefined; talk(name: string): void }) {
  const shots = new Map<string, Promise<string | undefined>>(), srcs = new Map<string, string>(), told = new Map<string, { to: Maker; how: 'sending' | Became; src: string }>()
  // The picture the keyboard is on. The page is drawn again with news, and then it goes back there.
  let on: string | undefined
  document.addEventListener('focusin', ev => {
    const at = ev.target as HTMLElement
    if (at !== pane) on = at.matches('[data-picture-open]') ? at.closest<HTMLElement>('[data-result-picture]')?.dataset.resultPicture : undefined
  })
  // The same of one that is only a button, among the evidence of a Voyage. Each has a row, and the line stands in it.
  const buttons = () => [...pane.querySelectorAll<HTMLElement>('button[data-visual]')]
  const slots = () => [...pane.querySelectorAll<HTMLElement>('[data-result-picture]')]
  // The same line for as long as the page keeps it, so it is read out when it changes.
  function lineOf(place: HTMLElement) {
    const row = place.closest<HTMLElement>('figure, [data-recording]')!, ticket = place.dataset.resultPicture ?? place.dataset.visual!, had = [...row.querySelectorAll<HTMLElement>('[data-picture-went]')].find(x => x.dataset.pictureWent === ticket)
    if (had) return had
    const line = document.createElement('p')
    line.dataset.pictureWent = ticket
    line.setAttribute('role', 'status')
    row.append(line)
    return line
  }
  function say(place: HTMLElement) {
    const line = lineOf(place), ticket = line.dataset.pictureWent!, t = told.get(ticket)
    // Sent since, or taken out of the message.
    if (t && (t.how === 'left' || t.how === 'kept') && !t.to.holds(t.src)) told.delete(ticket)
    if (!t || !told.has(ticket)) return line.replaceChildren()
    line.textContent = t.how === 'sending' ? `Sending to ${t.to.title}` : t.how === 'sent' ? `Sent to ${t.to.title}.` : t.how === 'left' ? `It didn’t go. It’s back in your message to ${t.to.title}.` : `Not sent yet. It’s in your message to ${t.to.title}.`
    if (t.how === 'sending') return
    const go = document.createElement('button')
    go.type = 'button'
    go.textContent = 'Open the conversation'
    go.onclick = ev => { ev.stopPropagation(); crew.talk(t.to.name) }
    line.append(' ', go)
  }
  async function large(ticket: string, picture: OwnPicture, to: Maker, about?: OwnAbout) {
    const places = () => [...slots().filter(s => s.dataset.resultPicture === ticket), ...buttons().filter(b => b.dataset.visual === ticket)]
    const tell = (how: 'sending' | Became) => { told.set(ticket, { to, how, src: picture.src }); for (const p of places()) say(p) }
    // The page may have been drawn again since.
    const back = () => places().map(p => p.matches('button') ? p : p.querySelector<HTMLElement>('[data-picture-open]')).find(b => b?.checkVisibility())?.focus({ preventScroll: true })
    const how = await to.picture(picture, { about, sending: () => tell('sending'), back })
    if (how) tell(how)
    else for (const p of places()) say(p)
  }
  function open(slot: HTMLElement, src: string) {
    const { resultPicture: ticket = '', name = '', by = '', entry, said = '' } = slot.dataset, to = crew.maker(by), open = crew.open()
    if (to) void large(ticket, { src, name }, to, open?.kind === 'Voyage' ? { kind: 'Result', id: `${entry} in Voyage ${open.id}`, name: said } : open)
  }
  // The same picture as before the page was drawn again, so nothing on it moves.
  const before = new Map<string, HTMLImageElement | HTMLVideoElement>()
  function mediaOf(ticket: string, kind: string | undefined, name: string, src: string) {
    const had = before.get(ticket)
    if (had && !pane.contains(had)) return had
    const media = document.createElement(kind === 'video' ? 'video' : 'img')
    if (media instanceof HTMLVideoElement) { media.controls = true; media.preload = 'metadata' } else media.alt = name
    media.src = src
    before.set(ticket, media)
    return media
  }
  function fill(slot: HTMLElement, src: string) {
    const { resultPicture: ticket = '', kind, name = '', by = '' } = slot.dataset
    if (slot.querySelector('video, [data-picture-open]')) return say(slot)
    const media = mediaOf(ticket, kind, name, src)
    if (media instanceof HTMLVideoElement || !crew.maker(by)) return slot.replaceChildren(media)
    const press = document.createElement('button'), again = on === ticket
    press.type = 'button'
    press.dataset.pictureOpen = ''
    press.setAttribute('aria-label', `Open ${name} to draw on it`)
    press.append(media)
    press.insertAdjacentHTML('beforeend', pencilHTML)
    press.onclick = ev => { ev.stopPropagation(); open(slot, src) }
    slot.replaceChildren(press)
    if (again && [null, document.body, pane].includes(document.activeElement as HTMLElement | null)) press.focus({ preventScroll: true })
    say(slot)
  }
  return {
    // One among the evidence, which First mate kept. False when there is nobody to send it to, so it is only shown.
    evidence(ticket: string, name: string, src: string): boolean {
      const to = crew.maker('first-mate')
      if (to) void large(ticket, { src, name }, to, crew.open())
      return !!to
    },
    draw() {
      for (const b of buttons()) if (told.has(b.dataset.visual!)) say(b)
      if (!slots().some(s => s.dataset.resultPicture === on)) on = undefined
      for (const slot of slots()) {
        const ticket = slot.dataset.resultPicture!, ready = srcs.get(ticket)
        if (ready) { fill(slot, ready); continue }
        if (!shots.has(ticket)) shots.set(ticket, read(ticket).then(got => (typeof got === 'string' ? got : got?.src) || undefined, () => undefined))
        void shots.get(ticket)!.then(src => {
          if (src) { srcs.set(ticket, src); return fill(slot, src) }
          shots.delete(ticket)
          slot.textContent = 'This picture can’t be shown now.'
        })
      }
    },
  }
}
