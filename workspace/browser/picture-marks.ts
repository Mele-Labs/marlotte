import { sends } from '../application/preferences'
import type { OwnItem, OwnPicture } from '../components/own-session'
import { markedName, pictureHTML, plainName, type Line, type Point } from '../components/picture-marks'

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
  // Whether one more fits with this many there. It says so when none does.
  room(n: number): boolean
  put(all: OwnPicture[]): void
  write(words: string): void
  // The app doesn't close before this is over.
  awaits(on: Promise<void>): void
  file(src: string): Promise<string | false>
  send(): void
  done(): void
}
// `now` is what the message box has of it: the picture as it came, or with its marks. `all` is each state of the drawing, for Undo.
type Work = { src: string; name: string; came?: OwnPicture; now?: OwnPicture; all: Line[][] }

// No more than the record takes, nor than every provider does, for one picture.
const MOST = 5_000_000
const loaded = (src: string) => new Promise<HTMLImageElement>((go, no) => { const i = new Image(); i.onload = () => go(i); i.onerror = no; i.src = src })
const read = (b: Blob) => new Promise<string>((go, no) => { const r = new FileReader(); r.onload = () => go(String(r.result)); r.onerror = no; r.readAsDataURL(b) })

// Drawn over what is there, the same on the screen and in the picture that is sent: one color with an edge around it, so
// it is seen on light, on dark and on that color.
function draw(pen: CanvasRenderingContext2D, lines: readonly Line[], w: number, h: number, look: CSSStyleDeclaration) {
  const wide = Math.max(w, h) * .0065
  pen.lineCap = pen.lineJoin = 'round'
  for (const [color, by] of [['--mark-edge', 1.9], ['--mark-pen', 1]] as const) for (const line of lines) {
    pen.strokeStyle = look.getPropertyValue(color)
    pen.lineWidth = wide * by
    pen.beginPath()
    pen.moveTo(line[0][0] * w, line[0][1] * h)
    for (let n = 1; n < line.length - 1; n++) pen.quadraticCurveTo(line[n][0] * w, line[n][1] * h, (line[n][0] + line[n + 1][0]) / 2 * w, (line[n][1] + line[n + 1][1]) / 2 * h)
    const end = line.at(-1)!
    pen.lineTo(end[0] * w, end[1] * h)
    pen.stroke()
  }
}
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
    draw(pen, lines, c.width, c.height, look)
    const blob = await new Promise<Blob | null>(go => c.toBlob(go, type, .92)), out = blob && await read(blob)
    if (out && out.length <= MOST) return out
    if (n || jpeg) by *= .75
  }
}

// The picture as large as there is room for, and the pen on it. `drew` is told of each line, once it is drawn.
function board(canvas: HTMLCanvasElement, image: HTMLImageElement, lines: () => readonly Line[], drew: (line: Line) => void) {
  const stage = canvas.parentElement!, pen = canvas.getContext('2d')!
  let line: Line | undefined, by: number | undefined, wide = 0, high = 0
  function paint() {
    if (!wide) return
    pen.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0)
    pen.clearRect(0, 0, wide, high)
    pen.drawImage(image, 0, 0, wide, high)
    draw(pen, line ? [...lines(), line] : lines(), wide, high, getComputedStyle(canvas))
  }
  function fit() {
    const room = getComputedStyle(stage), w = stage.clientWidth - parseFloat(room.paddingLeft) - parseFloat(room.paddingRight), h = stage.clientHeight - parseFloat(room.paddingTop) - parseFloat(room.paddingBottom)
    const size = Math.max(0, Math.min(w / image.naturalWidth, h / image.naturalHeight, 1))
    wide = image.naturalWidth * size
    high = image.naturalHeight * size
    canvas.style.width = wide + 'px'
    canvas.style.height = high + 'px'
    canvas.width = Math.round(wide * devicePixelRatio)
    canvas.height = Math.round(high * devicePixelRatio)
    paint()
  }
  const at = (ev: PointerEvent): Point => { const r = canvas.getBoundingClientRect(), to = (n: number) => Math.min(1, Math.max(0, n)); return [to((ev.clientX - r.x) / r.width), to((ev.clientY - r.y) / r.height)] }
  canvas.addEventListener('pointerdown', ev => {
    if (by !== undefined || !ev.isPrimary || ev.button) return
    ev.preventDefault()
    // The keyboard of a phone goes, so there is room to draw.
    canvas.closest('dialog')!.focus()
    by = ev.pointerId
    canvas.setPointerCapture(by)
    line = [at(ev)]
  })
  canvas.addEventListener('pointermove', ev => {
    if (ev.pointerId !== by || !line) return
    const all = ev.getCoalescedEvents()
    line.push(...(all.length ? all : [ev]).map(at))
    paint()
  })
  function over(ev: PointerEvent) {
    if (ev.pointerId !== by || !line) return
    const drawn = line, far = Math.max(...drawn.map(([x, y]) => Math.hypot((x - drawn[0][0]) * wide, (y - drawn[0][1]) * high)))
    by = line = undefined
    // A tap marks nothing, nor does what the system took over.
    if (ev.type === 'pointerup' && far >= 6) drew(drawn)
    else paint()
  }
  canvas.addEventListener('pointerup', over)
  canvas.addEventListener('pointercancel', over)
  const sizes = new ResizeObserver(fit)
  sizes.observe(stage)
  return { paint, end: () => sizes.disconnect() }
}

// Puts what is drawn into the message box: one after another, and only the newest of what was drawn meanwhile. `says` is
// told why it can't or isn't safe there, or nothing, and `lost` whether the marks in sight aren't in the message.
function keeper(host: Host, work: Work, image: HTMLImageElement, look: CSSStyleDeclaration, says: (why: string) => void) {
  let on: Promise<void> | undefined, again = false, lost = false
  async function one() {
    const lines = work.all.at(-1)!, src = lines.length ? await marked(image, work.src, lines, look) : work.came?.src
    if (again) return
    lost = true
    if (lines.length && !src) return says('This picture is too large to send with marks on it.')
    const file = src && await host.file(src).catch(() => false as const)
    const next = src ? { src, name: lines.length ? markedName(work.name, lines) : work.name, ...(file ? { file } : {}) } : undefined
    const all = host.box().pictures, at = work.now ? all.indexOf(work.now) : -1
    if (at < 0 && next && !host.room(all.length)) return says('One message can carry 20. Take something out of yours first.')
    host.put(at < 0 ? [...all, ...(next ? [next] : [])] : all.flatMap((p, n) => n !== at ? [p] : next ? [next] : []))
    work.now = next
    lost = false
    says(!next || file ? '' : 'This can’t be kept on this Mac. Send it before you quit.')
  }
  async function write() { while (again) { again = false; await one() } }
  return {
    keep() { again = true; if (!on) { on = write().finally(() => { on = undefined }); host.awaits(on) } },
    async safe() { await on; return !lost },
  }
}

function show(host: Host, work: Work, image: HTMLImageElement, from: HTMLElement) {
  const box = host.box(), layer = document.createElement('dialog')
  layer.dataset.markPicture = ''
  layer.setAttribute('aria-label', plainName(work.name))
  layer.tabIndex = -1
  layer.innerHTML = pictureHTML(box.to, box.sending.name)
  ;(document.querySelector('.development') ?? document.body).append(layer)
  const get = <T extends HTMLElement>(s: string) => layer.querySelector<T>(s)!
  const canvas = get<HTMLCanvasElement>('canvas'), words = get<HTMLTextAreaElement>('textarea'), says = get('[data-mark-says]'), count = get('[data-mark-count]')
  const tools = get('[data-mark-tools]'), hint = get('[data-mark-hint]'), send = get<HTMLButtonElement>('[type=submit]'), clear = get<HTMLButtonElement>('[data-mark-act=clear]'), undoes = get<HTMLButtonElement>('[data-mark-act=undo]')
  const lines = () => work.all.at(-1)!, kept = keeper(host, work, image, getComputedStyle(layer), why => { says.textContent = why })
  const pen = board(canvas, image, lines, line => { work.all.push([...lines(), line]); changed() })
  let sent = false

  function stands() {
    const n = lines().length
    canvas.setAttribute('aria-label', n ? markedName(work.name, lines()) : work.name)
    tools.hidden = work.all.length < 2
    hint.hidden = !tools.hidden
    clear.disabled = !n
    send.disabled = !host.box().sending.ready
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
    // Never without the marks that are in sight.
    sent = await kept.safe()
    if (sent) layer.close()
  }
  const grow = () => { words.style.height = 'auto'; words.style.height = words.scrollHeight + 'px' }
  words.value = box.words
  words.addEventListener('input', () => { host.write(words.value); grow() })
  layer.addEventListener('submit', ev => { ev.preventDefault(); void go() })
  layer.addEventListener('click', ev => {
    const what = (ev.target as Element).closest<HTMLElement>('[data-mark-act]')?.dataset.markAct
    if (what === 'back') layer.close()
    if (what === 'undo') undo()
    if (what === 'clear') { work.all.push([]); undoes.focus(); changed() }
  })
  layer.addEventListener('keydown', ev => {
    if (ev.target === words && sends(ev, host.how())) { ev.preventDefault(); if (!ev.repeat) void go() }
    if (ev.target !== words && ev.metaKey && !ev.shiftKey && ev.key.toLowerCase() === 'z') { ev.preventDefault(); undo() }
  })
  // The app around it has its own keys and presses, and Escape there stops the crew.
  for (const name of ['keydown', 'click', 'input', 'submit', 'paste', 'pointerdown', 'pointerup']) layer.addEventListener(name, ev => ev.stopPropagation())
  layer.addEventListener('close', () => { pen.end(); layer.remove(); if (sent) host.send(); if (!sent && from.isConnected) from.focus({ preventScroll: true }); else host.done() })
  layer.showModal()
  layer.focus()
  stands()
  grow()
}

export function pictureMarks(host: Host) {
  let works: Work[] = []
  // One of the message box, or one in the conversation. One that has marks in the box already goes on from them.
  async function open(picture: OwnPicture, own: boolean, from: HTMLElement) {
    const { pictures } = host.box()
    works = works.filter(w => w.now && pictures.includes(w.now))
    let work = works.find(w => own ? w.now === picture : !w.came && w.src === picture.src)
    if (!work) works.push(work = { src: picture.src, name: picture.name, ...(own ? { came: picture, now: picture } : {}), all: [[]] })
    const image = await loaded(work.src).catch(() => undefined)
    if (image) show(host, work, image, from)
  }
  return {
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
