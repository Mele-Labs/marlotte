import type { Place } from './things'

// Notes and a report he has not sent, kept on this Mac as he types, by the thing each is on.
export type Draft = { words: string; at: string; place: Place }
export type Drafts = Record<string, Draft>
export function unfinished(port: { drafts(): Promise<Drafts>; keep(all: Drafts): Promise<boolean> }) {
  const all = new Map<string, Draft>()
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
    for (const [key, draft] of Object.entries(had)) if (!all.has(key)) all.set(key, draft)
    read = true
    return keep()
  }).catch(() => {})
  function set(key: string, words: string, place: Place) {
    if (words.trim()) all.set(key, { words, at: new Date().toISOString(), place })
    else all.delete(key)
    void keep()
  }
  return {
    all, loaded, unkept, set,
    words: (key: string) => all.get(key)?.words ?? '',
    // `sent` is safe. What he typed after it stays, and is returned.
    sent(key: string, sent: string) {
      const draft = all.get(key)
      if (!draft) return ''
      const rest = draft.words === sent ? '' : draft.words.startsWith(sent) ? draft.words.slice(sent.length) : draft.words
      set(key, rest, draft.place)
      return rest.trim() ? rest : ''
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
