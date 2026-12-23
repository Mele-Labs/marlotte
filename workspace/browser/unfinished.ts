import type { Place } from './things'

// Notes and a report he has not sent, kept on this Mac as he types, by the thing each is on. `key` is
// the one it goes to the Engine under. Once main has it to send, main counts it as sent and no longer
// as a draft, in one write, so nothing here has to be cleared for it not to be sent twice.
export type Draft = { key: string; words: string; at: string; place: Place }
export type Drafts = Record<string, Draft>
export function unfinished(port: { drafts(): Promise<Drafts>; keep(all: Drafts): Promise<boolean> }) {
  const all = new Map<string, Draft>()
  // Pages saved since, by the draft each was.
  const moved = new Map<string, string>()
  const now = () => JSON.stringify(Object.fromEntries(all))
  let kept = '{}', read = false, keeping: Promise<void> | undefined
  const unkept = () => now() !== kept
  const keep = () => keeping ??= (async () => {
    while (read && unkept()) {
      const text = now()
      if (await port.keep(JSON.parse(text)).catch(() => false) !== true) return
      kept = text
    }
  })().finally(() => { keeping = undefined })
  // Until what was kept before has been read nothing is written, so it is never written over.
  const loaded = port.drafts().then(had => {
    kept = JSON.stringify(had)
    for (const [spot, draft] of Object.entries(had)) if (!all.has(spot)) all.set(spot, draft)
    read = true
    return keep()
  }).catch(() => {})
  // `key` is for a new one.
  function set(spot: string, words: string, place: Place, key: string) {
    if (words.trim()) all.set(spot, { key: all.get(spot)?.key ?? key, words, at: new Date().toISOString(), place })
    else all.delete(spot)
    void keep()
  }
  return {
    all, loaded, unkept, set, moved,
    words: (spot: string) => all.get(spot)?.words ?? '',
    key: (spot: string) => all.get(spot)?.key,
    // `words` went under `key` and are safe. What he typed after them stays, under a key of its own, and is
    // returned. It is the `whole` when an earlier press had sent them and he has changed them since.
    sent(spot: string, key: string, words: string, whole = false) {
      const draft = all.get(spot)
      if (!draft) return ''
      const rest = draft.key !== key ? draft.words : draft.words === words ? '' : !whole && draft.words.startsWith(words) ? draft.words.slice(words.length) : draft.words
      if (draft.key === key) { all.delete(spot); set(spot, rest, draft.place, crypto.randomUUID()) }
      return rest.trim() ? rest : ''
    },
    drop(spot: string) { all.delete(spot); void keep() },
    // A Page saved since has another name than the draft it was.
    move(pages: Record<string, string> = {}) {
      for (const [draft, page] of Object.entries(pages)) moved.set('page:' + draft, 'page:' + page)
      for (const [spot, draft] of [...all]) {
        const page = moved.get(draft.place.key)
        if (!page) continue
        const to = spot.startsWith(draft.place.key + '\n') ? page + spot.slice(draft.place.key.length) : spot, other = to === spot ? undefined : all.get(to)
        all.delete(spot)
        all.set(to, { ...draft, words: other ? other.words + '\n\n' + draft.words : draft.words, place: { ...draft.place, key: page } })
      }
      void keep()
    },
    // False when this Mac could not keep them.
    async close() {
      await loaded
      await keep()
      return !unkept()
    },
  }
}
export type Unfinished = ReturnType<typeof unfinished>
