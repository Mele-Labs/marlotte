import { sends } from '../application/preferences'
import type { OwnAbout, OwnItem, OwnPicture } from '../components/own-session'
import { CARRIES, hintOf, markedName, othersOf, pictureHTML, plainName, type Line } from '../components/picture-marks'
import { board, draw } from './picture-board'

export { CARRIES }

// A picture opened large, to draw on and send back. What is drawn is never in the picture it is drawn on: the marked one is
// a new picture in the message box, and is kept there as any other (own-pictures.ts), from the first line drawn. The words
// are the message box's own.
type Box = {
  to: { name: string; title: string }
  sending: { name: string; ready: boolean }
  words: string
  pictures: OwnPicture[]
}
type Host = {
  box(): Box
  how(): Parameters<typeof sends>[1]
  put(all: OwnPicture[]): void
  write(words: string): void
  // The app doesn't close before this is over.
  awaits(on: Promise<void>): void
  // What was sent has gone, or is in the box again.
  settled(): Promise<unknown>
  file(src: string): Promise<string | false>
  // `outside` when it was opened from a page that isn't the conversation, which stays open then.
  send(outside?: From): void
  done(): void
}
// Opened from outside the conversation: what it is of, and `back` puts the keyboard where it was.
export type From = { about?: OwnAbout; sending(): void; back(): void }
// `now` is what the message box has of it: the picture as it came, or with its marks. `all` is each state of the drawing, for Undo.
type Work = { src: string; name: string; came?: OwnPicture; now?: OwnPicture; all: Line[][] }

// No more than the record takes, nor than every provider does, for one picture.
const MOST = 5_000_000
// The thinnest a mark is in what is sent, in the picture's own points.
const THIN = 3
const loaded = (src: string) => new Promise<HTMLImageElement>((go, no) => { const i = new Image(); i.onload = () => go(i); i.onerror = no; i.src = src })
const read = (b: Blob) => new Promise<string>((go, no) => { const r = new FileReader(); r.onload = () => go(String(r.result)); r.onerror = no; r.readAsDataURL(b) })

// The picture with its marks, looked at for size once they are on it. Smaller rather than not at all.
async function marked(image: HTMLImageElement, src: string, lines: readonly Line[], look: CSSStyleDeclaration): Promise<string | undefined> {
  const jpeg = src.startsWith('data:image/jpeg')
  let by = Math.min(1, 8000 / Math.max(image.naturalWidth, image.naturalHeight))
  for (let n = 0; n < 6; n++) {
    const c = document.createElement('canvas'), pen = c.getContext('2d')
    c.width = Math.max(1, Math.round(image.naturalWidth * by))
    c.height = Math.max(1, Math.round(image.naturalHeight * by))
    if (!pen) return
    const type = jpeg || n ? 'image/jpeg' : 'image/png'
    if (type === 'image/jpeg' && !jpeg) { pen.fillStyle = look.getPropertyValue('--mark-edge'); pen.fillRect(0, 0, c.width, c.height) }
    pen.drawImage(image, 0, 0, c.width, c.height)
    draw(pen, lines, c.width, c.height, look, THIN * by)
    const blob = await new Promise<Blob | null>(go => c.toBlob(go, type, .92)), out = blob && await read(blob)
    if (out && out.length <= MOST) return out
    if (n || jpeg) by *= .75
  }
}

const FULL = `One message can carry ${CARRIES} things. Take one out first.`
// Puts what is drawn into the message box: one after another, and only the newest of what was drawn meanwhile. `says` is
// told why it can't or isn't safe there, or nothing, and `lost` whether the marks in sight aren't in the message.
function keeper(host: Host, work: Work, image: HTMLImageElement, look: CSSStyleDeclaration, says: (why: string) => void) {
  let on: Promise<void> | undefined, again = false, lost = false, along = false
  async function one() {
    const lines = work.all.at(-1)!, src = lines.length || along && work.src.length > MOST ? await marked(image, work.src, lines, look) : along ? work.src : work.came?.src
    if (again) return
    lost = true
    if (lines.length && !src) return says('This picture is too large to send with marks on it.')
    const file = src && await host.file(src).catch(() => false as const)
    const next = src ? { src, name: lines.length ? markedName(work.name, lines) : work.name, ...(file ? { file } : {}) } : undefined
    const all = host.box().pictures, at = work.now ? all.indexOf(work.now) : -1
    if (at < 0 && next && all.length >= CARRIES) return says(FULL)
    host.put(at < 0 ? [...all, ...(next ? [next] : [])] : all.flatMap((p, n) => n !== at ? [p] : next ? [next] : []))
    work.now = next
    lost = false
    says(!next || file ? '' : 'This can’t be kept on this Mac. Send it before you quit.')
  }
  async function write() { while (again) { again = false; await one() } }
  const keep = () => { again = true; if (!on) { on = write().finally(() => { on = undefined }); host.awaits(on) } }
  return {
    keep,
    // Words about a picture go with it, though nothing is drawn on it.
    along() { if (work.now || along) return; along = true; keep() },
    async safe() { await on; return !lost },
  }
}

function show(host: Host, work: Work, image: HTMLImageElement, from: HTMLElement | From): Promise<boolean> {
  const box = host.box(), layer = document.createElement('dialog')
  layer.dataset.markPicture = ''
  layer.setAttribute('aria-label', plainName(work.name))
  layer.tabIndex = -1
  layer.innerHTML = pictureHTML(box.to, box.sending.name)
  ;(document.querySelector('.development') ?? document.body).append(layer)
  const get = <T extends HTMLElement>(s: string) => layer.querySelector<T>(s)!
  const canvas = get<HTMLCanvasElement>('canvas'), words = get<HTMLTextAreaElement>('textarea'), says = get('[data-mark-says]'), count = get('[data-mark-count]')
  const tools = get('[data-mark-tools]'), hint = get('[data-mark-hint]'), others = get('[data-mark-others]'), send = get<HTMLButtonElement>('[type=submit]'), clear = get<HTMLButtonElement>('[data-mark-act=clear]'), undoes = get<HTMLButtonElement>('[data-mark-act=undo]')
  const lines = () => work.all.at(-1)!, kept = keeper(host, work, image, getComputedStyle(layer), why => { says.textContent = why; stands() })
  const pen = board(canvas, image, lines, line => { work.all.push([...lines(), line]); changed() }, () => {
    const now = hintOf(pen.more(), matchMedia('(pointer: coarse)').matches), at = hint.querySelector('span')!
    if (at.textContent !== now) at.textContent = now
  })
  let sent = false, wrote = false

  function stands() {
    const n = lines().length, { sending, pictures } = host.box(), beside = pictures.filter(p => p !== work.now).length, full = !work.now && beside >= CARRIES
    canvas.setAttribute('aria-label', n ? markedName(work.name, lines()) : work.name)
    tools.hidden = work.all.length < 2
    hint.hidden = !tools.hidden
    clear.disabled = !n
    // Ready once there is something to say of this picture, whatever else is in the message.
    if (full) says.textContent = FULL
    others.hidden = !beside || full
    others.textContent = othersOf(beside)
    send.disabled = !sending.ready || full || !n && !work.now && !words.value.trim()
  }
  function changed() {
    const n = lines().length
    stands()
    pen.paint()
    count.textContent = n === 1 ? '1 mark' : n ? `${n} marks` : 'No marks'
    kept.keep()
  }
  function undo() {
    if (work.all.length < 2) return
    work.all.pop()
    changed()
    if (tools.hidden) layer.focus()
  }
  async function go() {
    if (send.disabled || sent) return
    sent = true
    if (words.value.trim()) kept.along()
    // Never without the marks that are in sight.
    sent = await kept.safe()
    if (sent) layer.close()
  }
  const grow = () => { words.style.height = 'auto'; words.style.height = words.scrollHeight + 'px' }
  words.value = box.words
  words.addEventListener('input', () => { host.write(words.value); wrote = true; stands(); grow() })
  layer.addEventListener('submit', ev => { ev.preventDefault(); void go() })
  layer.addEventListener('click', ev => {
    const what = (ev.target as Element).closest<HTMLElement>('[data-mark-act]')?.dataset.markAct
    if (what === 'back') layer.close()
    if (what === 'undo') undo()
    if (what === 'clear') { work.all.push([]); undoes.focus(); changed() }
  })
  layer.addEventListener('keydown', ev => {
    if (ev.target === words && sends(ev, host.how())) { ev.preventDefault(); if (!ev.repeat) void go() }
    if (ev.target !== words && !ev.metaKey && !ev.ctrlKey && !ev.altKey && pen.key(ev.key)) ev.preventDefault()
    if (ev.target !== words && ev.metaKey && !ev.shiftKey && ev.key.toLowerCase() === 'z') { ev.preventDefault(); undo() }
  })
  // The app around it has its own keys and presses, and Escape there stops the crew.
  for (const name of ['keydown', 'click', 'input', 'submit', 'paste', 'pointerdown', 'pointerup']) layer.addEventListener(name, ev => ev.stopPropagation())
  layer.showModal()
  layer.focus()
  stands()
  grow()
  return new Promise(over => layer.addEventListener('close', () => {
    // Put away with words about it, they are in the message, and so is it.
    if (!sent && wrote && words.value.trim()) kept.along()
    pen.end()
    layer.remove()
    const outside = from instanceof HTMLElement ? undefined : from
    if (sent) { host.send(outside); outside?.sending() }
    if (outside) outside.back()
    else if (from instanceof HTMLElement && !sent && from.isConnected) from.focus({ preventScroll: true })
    else host.done()
    // What was drawn last is in the message by then.
    void kept.safe().then(() => over(sent))
  }))
}

export function pictureMarks(host: Host) {
  let works: Work[] = []
  const holds = (w: Work) => !!w.now && host.box().pictures.includes(w.now)
  // One of the message box, or one in the conversation. One that has marks in the box already goes on from them.
  async function open(picture: OwnPicture, own: boolean, from: HTMLElement | From): Promise<'sent' | 'left' | 'kept' | undefined> {
    works = works.filter(holds)
    let work = works.find(w => own ? w.now === picture : !w.came && w.src === picture.src)
    if (!work) works.push(work = { src: picture.src, name: picture.name, ...(own ? { came: picture, now: picture } : {}), all: [[]] })
    const image = await loaded(work.src).catch(() => undefined)
    if (!image) return
    const sent = await show(host, work, image, from)
    if (sent) await host.settled()
    return !holds(work) ? sent ? 'sent' : undefined : sent ? 'left' : 'kept'
  }
  return {
    open: (picture: OwnPicture, from: From) => open(picture, false, from),
    // Whether this one, opened from outside, is in the message now.
    holds: (src: string) => works.some(w => !w.came && w.src === src && holds(w)),
    // A press on a picture in the box or in the conversation, whose lines `item` gives.
    pressed(target: Element, item: (id: string) => OwnItem | undefined): boolean {
      const from = target.closest<HTMLElement>('[data-own-picture-open]'), n = from?.dataset.ownPictureOpen, id = target.closest<HTMLElement>('[data-id]')?.dataset.id, i = id ? item(id) : undefined
      if (!from || !n) return false
      const picture = !id ? host.box().pictures[+n] : i?.kind === 'you' && i.images?.[+n] ? { src: i.images[+n], name: i.pictures?.[+n] ?? 'Picture' } : undefined
      if (picture) void open(picture, !id, from)
      return true
    },
  }
}
