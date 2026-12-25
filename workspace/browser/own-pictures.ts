import type { OwnDraft, OwnPicture } from '../components/own-session'

// Pictures on their way into the message box. One shows once the box's record names it, so one that is seen is kept.
export function pictures(o: { file(src: string): Promise<string | false>; changed(): void; room(): boolean; say(words: string): void; show(all: OwnPicture[]): void }) {
  let coming: OwnPicture[] = []
  const arriving = new Set<Promise<OwnPicture | undefined>>(), here = new Map<OwnPicture, (p: OwnPicture) => void>()
  return {
    // Read, and to be named by the next write of the record.
    coming: () => coming,
    // What a press waits for. Each gives its picture, or nothing when it couldn't be attached.
    arriving: () => [...arriving],
    add(f: File, name: string) {
      const one = new Promise<OwnPicture | undefined>(go => {
        const r = new FileReader()
        r.onerror = () => { o.say(`Marlotte couldn’t read ${name}, so it isn’t attached.`); go(undefined) }
        r.onload = async () => {
          const src = String(r.result), file = await o.file(src).catch(() => false as const)
          if (!o.room()) return go(undefined)
          // No record can name one without a file. It still shows, with the next write.
          const p: OwnPicture = { src, name, ...(file ? { file } : {}) }
          here.set(p, go)
          coming = [...coming, p]
          o.changed()
        }
        r.readAsDataURL(f)
      })
      arriving.add(one)
      void one.then(() => { arriving.delete(one); o.changed() })
    },
    // The record was written with these, or couldn't be. Either way they are there to see and to send.
    written(these: OwnPicture[]) {
      if (!these.length) return
      coming = coming.filter(p => !these.includes(p))
      o.show(these)
      for (const p of these) { here.get(p)!(p); here.delete(p) }
    },
  }
}

const WORDS = 'Marlotte can’t keep these words on this Mac. Copy them before you quit.'
const MESSAGE = 'Marlotte can’t keep this message on this Mac. Copy it somewhere else before you quit.'
// The box's record on this Mac, written as the box changes, and never before what was there is read.
// Nothing is written while `held`: main has it all then. `says` is the line under the box, and `failing` is told when the
// record stops or starts being kept: a picture speaks for itself only while the words are safe.
export function boxRecord(o: { draft(): OwnDraft; save(now: OwnDraft): Promise<boolean>; held(): boolean; says: { textContent: string | null }; images(): OwnPicture[]; failing(): void; pictures: Pick<ReturnType<typeof pictures>, 'coming' | 'written'> }) {
  let kept = '', read: boolean | undefined, keeping: Promise<void> | undefined, failed = false, told = false
  const { coming, written } = o.pictures, ours = () => [WORDS, MESSAGE].includes(o.says.textContent ?? '')
  const same = () => JSON.stringify(o.draft()) === kept
  const holds = () => { const now = o.draft(); return !!now.text.trim() || !!now.pieces?.length || o.images().length > 0 }
  // Said once, and again only over itself. What else is said there meanwhile stays.
  function stands(safe: boolean) {
    const was = failed
    failed = !safe
    if (was !== failed) o.failing()
    if (safe || !holds()) { if (ours()) o.says.textContent = ''; told = false }
    else if (!told || ours()) { o.says.textContent = o.images().length ? MESSAGE : WORDS; told = true }
  }
  async function write() {
    for (let now = o.draft(); !o.held() && JSON.stringify(now) !== kept; now = o.draft()) {
      const soon = coming(), safe = await o.save(now).catch(() => false) === true
      if (safe) kept = JSON.stringify(now)
      written(soon)
      stands(safe)
      // One that came while that failed has its own try.
      if (!safe && !coming().length) return
    }
    // The same picture again, which the record already names, or one that no record can.
    if (same()) { written(coming()); stands(true) }
  }
  async function keep() {
    if (read === false) { written(coming()); return stands(false) }
    if (read) await (keeping ??= write().finally(() => { keeping = undefined }))
  }
  return {
    keep, read(ok: boolean) { read = ok }, forget() { kept = '' },
    failed: () => failed,
    // What in the box would be gone if the app closed now: words and all, or only this many pictures.
    unkept: (): boolean | number => !holds() || o.held() ? false : !same() || o.images().filter(p => !p.file).length,
  }
}
