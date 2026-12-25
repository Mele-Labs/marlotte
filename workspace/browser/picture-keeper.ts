import type { OwnPicture } from '../components/own-session'
import { markedName, type Line } from '../components/picture-marks'
import { CARRIES } from './own-pictures'
import { draw, type Inks } from './picture-board'

// The message box, as far as a picture that is drawn on goes into it.
export type Place = {
  pictures(): OwnPicture[]
  put(all: OwnPicture[]): void
  file(src: string): Promise<string | false>
  // What stands in the way, said under the box when the picture isn't open.
  say(why: string): void
  // The app doesn't close before this is over.
  awaits(on: Promise<void>): void
}

// No more than the record takes, nor than every provider does, for one picture.
const MOST = 5_000_000
// The thinnest a mark is in what is sent, in the picture's own points.
const THIN = 3
export const FULL = `One message can carry ${CARRIES} things. Go back and take one out of your message first.`
// The same under the box, where there is nothing to go back to.
export const atBox = (why: string) => why.replace('Go back and take', 'Take')
const read = (b: Blob) => new Promise<string>((go, no) => { const r = new FileReader(); r.onload = () => go(String(r.result)); r.onerror = no; r.readAsDataURL(b) })

// The picture with its marks, looked at for size once they are on it. Smaller rather than not at all.
async function marked(image: HTMLImageElement, src: string, lines: readonly Line[], inks: Inks): Promise<string | undefined> {
  const jpeg = src.startsWith('data:image/jpeg')
  let by = Math.min(1, 8000 / Math.max(image.naturalWidth, image.naturalHeight))
  for (let n = 0; n < 6; n++) {
    const c = document.createElement('canvas'), pen = c.getContext('2d')
    c.width = Math.max(1, Math.round(image.naturalWidth * by))
    c.height = Math.max(1, Math.round(image.naturalHeight * by))
    if (!pen) return
    const type = jpeg || n ? 'image/jpeg' : 'image/png'
    if (type === 'image/jpeg' && !jpeg) { pen.fillStyle = inks.edge; pen.fillRect(0, 0, c.width, c.height) }
    pen.drawImage(image, 0, 0, c.width, c.height)
    draw(pen, lines, c.width, c.height, inks, THIN * by)
    const blob = await new Promise<Blob | null>(go => c.toBlob(go, type, .92)), out = blob && await read(blob)
    if (out && out.length <= MOST) return out
    if (n || jpeg) by *= .75
  }
}

// One picture that is drawn on, for as long as the message box has it: what is drawn, what the box has of it, and whether
// that is still being made. Whoever opens it, sends it or puts it away asks here, so no two of them go by different marks.
// `came` is the one in the box that it was opened from.
export function keeper(place: Place, { src, name, came }: { src: string; name: string; came?: OwnPicture }, image: HTMLImageElement) {
  // Each state of the drawing, for Undo, and every one of it that the box has had.
  const all: Line[][] = [[]], had = new Set(came ? [came] : [])
  let now = came, on: Promise<void> | undefined, again = false, out = false, lost = false, along = false, why = '', inks: Inks = { pen: '', edge: '' }, view: ((why: string) => void) | undefined
  const says = (words: string) => { why = words; view ? view(why) : place.say(atBox(why)) }
  // One after another, and only the newest of what was drawn meanwhile.
  async function one() {
    lost = true
    const lines = all.at(-1)!, next = lines.length || along && src.length > MOST ? await marked(image, src, lines, inks) : along ? src : came?.src
    if (again || out) return
    if (lines.length && !next) return says('This picture is too large to send with marks on it.')
    const file = next && await place.file(next).catch(() => false as const)
    if (again || out) return
    const p = next ? { src: next, name: lines.length ? markedName(name, lines) : name, ...(file ? { file } : {}) } : undefined
    const there = place.pictures(), at = now ? there.indexOf(now) : -1
    if (at < 0 && p && there.length >= CARRIES) return says(FULL)
    now = p
    if (p) had.add(p)
    lost = false
    place.put(at < 0 ? [...there, ...(p ? [p] : [])] : there.flatMap((x, n) => n !== at ? [x] : p ? [p] : []))
    says(!p || file ? '' : 'This can’t be kept on this Mac. Send it before you quit.')
  }
  // What goes wrong on the way is said, and the marks stay here to be tried again.
  async function write() {
    while (again && !out) {
      again = false
      try { await one() } catch (error) {
        console.error('Marks not added:', error)
        if (!again && !out) says(`${all.at(-1)!.length ? 'Your marks' : 'This picture'} couldn’t be added. Press Send in the picture to try again.`)
      }
    }
  }
  function keep() { again = true; if (!on) { on = write().finally(() => { on = undefined }); place.awaits(on) } }
  return {
    src, name, image, all, had: (p: OwnPicture) => had.has(p),
    own: !!came,
    now: () => now,
    why: () => why,
    // Open: what is said of it goes there until it is put away. The colors stay, as what is being made of it outlasts that.
    seen(by: (why: string) => void, colors: Inks) { view = by; inks = colors },
    unseen() { view = undefined },
    keep,
    // Words about a picture go with it, though nothing is drawn on it.
    along() { if (now || along || all.at(-1)!.length) return; along = true; keep() },
    // The owner took it out of the box. What is being made of it isn't put back.
    drop() { out = true; now = undefined },
    making: () => !!on && !out,
    // What is drawn isn't in the box, though nothing is being made.
    lost: () => lost && !on && !out,
    retry() { if (lost && !on) keep() },
    holds: () => !!now && place.pictures().includes(now),
    // Once nothing is being made: whether the box has the marks as they are drawn, or the owner took the picture out of it.
    async safe() { while (on) await on; return out || !lost },
  }
}
export type Keeper = ReturnType<typeof keeper>

// A message's pictures once these are made: each as it is in the box now, and those that weren't in it yet.
const madeOf = (all: OwnPicture[], keepers: readonly Keeper[]) => keepers.reduce((all, k) => {
  const now = k.now(), at = all.findIndex(k.had)
  return at < 0 ? now ? [...all, now] : all : all.flatMap((p, n) => n !== at ? [p] : now ? [now] : [])
}, all)

// What one press has of pictures: those in the box, those on their way into it, and those whose marks are being put on.
export type Coming = { images: OwnPicture[]; arriving: Promise<OwnPicture | undefined>[]; making: Keeper[] }
// Waits until all of them are there, and says so. Gives nothing when one can't be, and then the press doesn't go, or what a
// later press still has of its own.
export async function picturesOf(press: Coming, box: () => OwnPicture[], says: { textContent: string | null }): Promise<((later: Coming) => Coming) | undefined> {
  const { arriving, making } = press, got = arriving.length ? await Promise.all(arriving) : []
  if (got.includes(undefined)) { says.textContent = 'Not sent: a picture couldn’t be attached. Your words are still here.'; return }
  press.arriving = []
  press.images = [...press.images, ...box().filter(p => got.includes(p))]
  if (making.length) {
    says.textContent = 'Adding your marks first'
    if ((await Promise.all(making.map(k => k.safe()))).includes(false)) { says.textContent = 'Not sent: your marks couldn’t be added to a picture. Your words are still here.'; return }
    says.textContent = ''
  }
  const before = press.images, sent = press.images = madeOf(before, making)
  press.making = []
  return later => ({ images: later.images.filter(p => !before.includes(p) && !sent.includes(p)), arriving: later.arriving.filter(p => !arriving.includes(p)), making: later.making.filter(k => !making.includes(k)) })
}
