import { sends } from '../application/preferences'
import type { OwnAbout, OwnItem, OwnPicture } from '../components/own-session'
import { hintOf, markedName, namesOf, othersOf, pictureHTML, plainName } from '../components/picture-marks'
import { CARRIES } from './own-pictures'
import { board } from './picture-board'
import { atBox, FULL, keeper, type Keeper, type Place } from './picture-keeper'
export { picturesOf, type Coming } from './picture-keeper'

// A picture opened large, to draw on and send back. What is drawn is never in the picture it is drawn on: the marked one is
// a new picture in the message box, and is kept there as any other (own-pictures.ts), from the first line drawn. The words
// are the message box's own.
type Box = {
  to: { name: string; title: string }
  sending: { name: string; ready: boolean }
  // What is written and isn't on its way yet, and the pictures that are.
  words: string
  going: OwnPicture[]
}
type Host = Place & {
  box(): Box
  how(): Parameters<typeof sends>[1]
  // These words in place of those, which were the last of what is written.
  write(words: string, was: string): void
  // What was sent has gone, or is in the box again.
  settled(): Promise<unknown>
  // `outside` when it was opened from a page that isn't the conversation, which stays open then.
  send(outside?: From): void
  done(): void
}
// Opened from outside the conversation: what it is of, and `back` puts the keyboard where it was.
export type From = { about?: OwnAbout; sending(): void; back(): void }

const loaded = (src: string) => new Promise<HTMLImageElement>((go, no) => { const i = new Image(); i.onload = () => go(i); i.onerror = no; i.src = src })

function show(host: Host, kept: Keeper, from: HTMLElement | From): Promise<boolean> {
  const box = host.box(), layer = document.createElement('dialog')
  layer.dataset.markPicture = ''
  layer.setAttribute('aria-label', plainName(kept.name))
  layer.tabIndex = -1
  layer.innerHTML = pictureHTML(box.to, box.sending.name)
  ;(document.querySelector('.development') ?? document.body).append(layer)
  const get = <T extends HTMLElement>(s: string) => layer.querySelector<T>(s)!
  const canvas = get<HTMLCanvasElement>('canvas'), words = get<HTMLTextAreaElement>('textarea'), says = get('[data-mark-says]'), count = get('[data-mark-count]')
  const tools = get('[data-mark-tools]'), hint = get('[data-mark-hint]'), others = get('[data-mark-others]'), send = get<HTMLButtonElement>('[type=submit]'), clear = get<HTMLButtonElement>('[data-mark-act=clear]'), undoes = get<HTMLButtonElement>('[data-mark-act=undo]')
  const lines = () => kept.all.at(-1)!, look = getComputedStyle(layer), inks = { pen: look.getPropertyValue('--mark-pen'), edge: look.getPropertyValue('--mark-edge') }
  const pen = board(canvas, kept.image, inks, lines, line => { kept.all.push([...lines(), line]); changed() }, () => {
    const now = hintOf(pen.more(), matchMedia('(pointer: coarse)').matches), at = hint.querySelector('span')!
    if (at.textContent !== now) at.textContent = now
  })
  let going = false, sent = false, wrote = false, line = box.words
  const said = (why: string) => { says.textContent = why; stands() }

  function stands() {
    const n = lines().length, { sending, going: on } = host.box(), pictures = host.pictures().filter(p => p !== kept.now()), beside = pictures.filter(p => !on.includes(p)).length, full = !kept.now() && pictures.length >= CARRIES
    canvas.setAttribute('aria-label', n ? markedName(kept.name, lines()) : kept.name)
    tools.hidden = kept.all.length < 2
    hint.hidden = !tools.hidden
    clear.disabled = !n
    // Ready once there is something to say of this picture, whatever else is in the message.
    if (full) says.textContent = FULL
    others.hidden = !beside || full
    others.textContent = othersOf(beside)
    // Dimmed and never disabled: the button under a press keeps the keyboard, or the next Escape isn't this window's.
    send.ariaDisabled = String(going || !sending.ready || full || !n && !kept.now() && !words.value.trim())
    send.ariaLabel = send.title = going ? 'Sending' : sending.name
  }
  function changed() {
    const n = lines().length
    stands()
    pen.paint()
    count.textContent = n === 1 ? '1 mark' : n ? `${n} marks` : 'No marks'
    kept.keep()
  }
  function undo() {
    if (kept.all.length < 2) return
    kept.all.pop()
    changed()
    if (tools.hidden || clear.disabled && layer.querySelector(':focus') === clear) layer.focus()
  }
  async function go() {
    if (send.ariaDisabled === 'true') return
    if (words.value.trim()) kept.along()
    kept.retry()
    going = true
    stands()
    // Never without the marks that are in sight. It isn't put away before that is known.
    const slow = setTimeout(() => { says.textContent = 'Adding your marks first' }, 300), safe = await kept.safe()
    clearTimeout(slow)
    going = false
    says.textContent = kept.why()
    stands()
    if (!safe || !layer.open) return
    sent = true
    layer.close()
  }
  const grow = () => { words.style.height = 'auto'; words.style.height = words.scrollHeight + 'px' }
  words.value = box.words
  words.addEventListener('input', () => { host.write(words.value, line); line = words.value; wrote = true; stands(); grow() })
  layer.addEventListener('submit', ev => { ev.preventDefault(); void go() })
  layer.addEventListener('click', ev => {
    const what = (ev.target as Element).closest<HTMLElement>('[data-mark-act]')?.dataset.markAct
    if (what === 'back' && !going) layer.close()
    if (what === 'undo') undo()
    if (what === 'clear') { kept.all.push([]); undoes.focus(); changed() }
  })
  layer.addEventListener('cancel', ev => { if (going) ev.preventDefault() })
  layer.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && going) ev.preventDefault()
    if (ev.target === words && sends(ev, host.how())) { ev.preventDefault(); if (!ev.repeat) void go() }
    if (ev.target !== words && !ev.metaKey && !ev.ctrlKey && !ev.altKey && pen.key(ev.key)) ev.preventDefault()
    if (ev.target !== words && ev.metaKey && !ev.shiftKey && ev.key.toLowerCase() === 'z') { ev.preventDefault(); undo() }
  })
  // The app around it has its own keys and presses, and Escape there stops the crew.
  for (const name of ['keydown', 'click', 'input', 'submit', 'paste', 'pointerdown', 'pointerup']) layer.addEventListener(name, ev => ev.stopPropagation())
  layer.showModal()
  layer.focus()
  kept.seen(said, inks)
  said(kept.why())
  grow()
  return new Promise(over => layer.addEventListener('close', () => {
    // Put away with words about it, they are in the message, and so is it.
    if (!sent && wrote && words.value.trim()) kept.along()
    kept.unseen()
    pen.end()
    layer.remove()
    const outside = from instanceof HTMLElement ? undefined : from
    if (sent) { host.send(outside); outside?.sending() }
    if (outside) outside.back()
    else if (from instanceof HTMLElement && !sent && from.isConnected) from.focus({ preventScroll: true })
    else host.done()
    over(sent)
  }))
}

export function pictureMarks(host: Host) {
  let works: Keeper[] = [], open = false
  // One of the message box, or one in the conversation. One that has marks in the box already goes on from them, also while
  // they are being made.
  async function opened(picture: OwnPicture, own: boolean, from: HTMLElement | From): Promise<{ kept: Keeper; sent: boolean } | undefined> {
    if (open) return
    open = true
    try {
      works = works.filter(w => w.holds() || w.making() || w.lost())
      let kept = works.find(w => own ? w.had(picture) : !w.own && w.src === picture.src)
      if (!kept) {
        const image = await loaded(picture.src).catch(() => undefined)
        if (!image) return
        works.push(kept = keeper(host, { src: picture.src, name: picture.name, ...(own ? { came: picture } : {}) }, image))
      }
      const sent = await show(host, kept, from), was = kept
      // Put away with marks that couldn't be added, the box says why.
      if (!sent) void was.safe().then(safe => { if (!safe) host.say(atBox(was.why())) })
      return { kept, sent }
    } finally { open = false }
  }
  return {
    async open(picture: OwnPicture, from: From): Promise<'sent' | 'left' | 'kept' | undefined> {
      const done = await opened(picture, false, from)
      if (!done) return
      const { kept, sent } = done
      await (sent ? host.settled() : kept.safe())
      return !kept.holds() ? sent ? 'sent' : undefined : sent ? 'left' : 'kept'
    },
    // Whether this one, opened from outside, is in the message now.
    holds: (src: string) => works.some(w => !w.own && w.src === src && w.holds()),
    // Those that are still being made, which what is sent now waits for.
    making: () => works.filter(w => w.making()),
    drop(p: unknown) { for (const w of works) if (w.now() === p) w.drop() },
    // A press on a picture in the box or in the conversation, whose lines `item` gives.
    pressed(target: Element, item: (id: string) => OwnItem | undefined): boolean {
      const from = target.closest<HTMLElement>('[data-own-picture-open]'), n = from?.dataset.ownPictureOpen, id = target.closest<HTMLElement>('[data-id]')?.dataset.id, i = id ? item(id) : undefined
      if (!from || !n) return false
      const picture = !id ? host.pictures()[+n] : i?.kind === 'you' && i.images?.[+n] ? { src: i.images[+n], name: namesOf(i)[+n] ?? 'Picture' } : undefined
      if (picture) void opened(picture, !id, from)
      return true
    },
  }
}
