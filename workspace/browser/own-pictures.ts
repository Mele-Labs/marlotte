import type { OwnDraft, OwnPicture } from '../components/own-session'

// How many one message carries.
export const CARRIES = 20
// Whether one more goes along with this many. It says so when none does.
export const fits = (n: number, says: { textContent: string | null }) => { if (n >= CARRIES) says.textContent = `One message can carry ${CARRIES}. Send this one first, or remove something.`; return n < CARRIES }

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

// What was sent leaves the box, and nothing else: what he wrote after it stays, with the caret where it was in it.
export function sentFrom(field: HTMLTextAreaElement, sent: number) {
  const { selectionStart: from, selectionEnd: to, selectionDirection: way } = field
  field.value = field.value.slice(sent)
  field.setSelectionRange(Math.max(0, from - sent), Math.max(0, to - sent), way)
}

const WORDS = 'Marlotte can’t keep these words on this Mac. Copy them before you quit.'
const MESSAGE = 'Marlotte can’t keep this message on this Mac. Copy it somewhere else before you quit.'
// The box's record on this Mac, written as the box changes, and never before what was there is read.
// Nothing is written while `held`: main has it all then. `says` is the line under the box, and `failing` is told when the
// record stops or starts being kept: a picture speaks for itself only while the words are safe.
export function boxRecord(o: { draft(): OwnDraft; save(now: OwnDraft): Promise<boolean>; held(): boolean; presses(): Promise<unknown>[]; file(src: string): Promise<string | false>; says: { textContent: string | null }; images(): OwnPicture[]; failing(): void; pictures: Pick<ReturnType<typeof pictures>, 'coming' | 'written' | 'arriving'> }) {
  let kept = '', read: boolean | undefined, keeping: Promise<void> | undefined, failed = false, told = false
  let settle = () => {}
  const loaded = new Promise<void>(go => { settle = go })
  const { coming, written, arriving } = o.pictures, ours = () => [WORDS, MESSAGE].includes(o.says.textContent ?? '')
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
    keep, read(ok: boolean) { read = ok; settle() }, forget() { kept = '' },
    failed: () => failed,
    // Everything on its way into the box, or out of it with a Return, is waited for. What didn't get there is in the box
    // again, and tried once more, as is a picture whose file wasn't written.
    async close() {
      await loaded
      for (;;) {
        await keep()
        const on = [...arriving(), ...o.presses()]
        if (!on.length) break
        await Promise.allSettled(on)
      }
      for (const p of o.images()) if (!p.file) p.file = await o.file(p.src).catch(() => false as const) || undefined
      await keep()
      o.failing()
    },
    // What in the box would be gone if the app closed now: words, and this many pictures. Until main has
    // answered a press, nothing says that it has it.
    unkept() {
      const now = o.draft(), was: Partial<OwnDraft> = kept ? JSON.parse(kept) : {}, words = (d: Partial<OwnDraft>) => JSON.stringify({ ...d, pictures: undefined })
      return { words: !!(now.text.trim() || now.pieces?.length) && (o.held() || words(now) !== words(was)),
        pictures: arriving().length + o.images().filter(p => o.held() || !p.file || !was.pictures?.some(x => x.file === p.file)).length }
    },
  }
}
