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
          // No record can name one without a file.
          if (!file) { const p = { src, name }; o.show([p]); return go(p) }
          const p = { src, name, file }
          here.set(p, go)
          coming = [...coming, p]
          o.changed()
        }
        r.readAsDataURL(f)
      })
      arriving.add(one)
      void one.then(() => { arriving.delete(one); o.changed() })
    },
    // The record was written with these, or couldn't be. Then each says beside itself that it isn't kept.
    written(these: OwnPicture[], safe: boolean) {
      if (!these.length) return
      coming = coming.filter(p => !these.includes(p))
      if (!safe) for (const p of these) delete p.file
      o.show(these)
      for (const p of these) { here.get(p)!(p); here.delete(p) }
    },
  }
}

// The box's record on this Mac, written as the box changes, and never before what was there is read.
// Nothing is written while `held`: main has it all then.
export function boxRecord(o: { draft(): OwnDraft; save(now: OwnDraft): Promise<boolean>; held(): boolean; say(words: string): void; pictures: Pick<ReturnType<typeof pictures>, 'coming' | 'written'> }) {
  let kept = '', read: boolean | undefined, keeping = false, unkept = false
  const { coming, written } = o.pictures
  async function keep() {
    if (read === false) return written(coming(), false)
    if (keeping || !read) return
    keeping = true
    for (let now = o.draft(); !o.held() && JSON.stringify(now) !== kept; now = o.draft()) {
      const soon = coming()
      if (await o.save(now).catch(() => false) !== true) {
        if (!unkept) o.say('Marlotte can’t keep these words on this Mac. Copy them before you quit.')
        unkept = true
        written(soon, false)
        // One that came while that failed has its own try.
        if (coming().length) continue
        break
      }
      kept = JSON.stringify(now)
      unkept = false
      written(soon, true)
    }
    // The same picture again, which the record already names.
    if (JSON.stringify(o.draft()) === kept) written(coming(), true)
    keeping = false
  }
  return { keep, read(ok: boolean) { read = ok }, forget() { kept = '' } }
}
