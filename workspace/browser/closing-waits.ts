// What a quit waits for. All of it has one limit, so a save that never answers is asked about like one that failed. It is
// under main's own for a page that says nothing (PATIENCE in desktop/closing.cjs), which can't say what would be lost.
export const LIMIT = 4000
type Closing = Promise<unknown> | undefined
export type Unsaved = true | { pictures: number; of: string } | 'Home' | 'this Voyage' | 'the sidebar'
// What the window would lose: true for words alone, or a list of what there is. An arrangement isn't told beside words.
export function unsaved(all: (Unsaved | false | undefined)[]): boolean | Unsaved[] {
  const words = all.includes(true), rest = all.filter(x => typeof x === 'object' || !words && typeof x === 'string') as Unsaved[]
  return words ? !rest.length || [true, ...rest] : rest.length > 0 && rest
}
export function closingWaits(root?: HTMLElement, limit = LIMIT) {
  let lost = false, turn = 0, wroteIn: Element | null = null
  return {
    lost: () => lost,
    // Nothing more is taken once it is found safe: the app can need a while yet to go.
    still() {
      turn++
      if (!root!.inert) wroteIn = document.activeElement
      if (wroteIn instanceof HTMLElement) wroteIn.blur()
      root!.inert = true
    },
    // It stays open after all, and he is where he was writing.
    again(pages?: { resume(): void }) {
      pages?.resume()
      turn++
      lost = root!.inert = false
      if (document.activeElement === document.body && wroteIn instanceof HTMLElement) wroteIn.focus({ preventScroll: true })
      wroteIn = null
    },
    // `words` can't say later what they would lose: when one is over the limit, fails or says no, that stands for words
    // that aren't on this Mac. A Page saved for the first time takes its `notes` along, so they come after. The `others`
    // each know what they hold. A quit called off meanwhile leaves nothing behind.
    async all(words: Closing[], notes: () => Closing, others: Closing[]) {
      const mine = turn
      let timer: ReturnType<typeof setTimeout> | undefined
      const late = new Promise<false>(go => { timer = setTimeout(() => go(false), limit) })
      const safe = (on: Closing) => Promise.race([Promise.resolve(on).then(x => x !== false, () => false), late])
      const [kept] = await Promise.all([Promise.all(words.map(safe)), safe(Promise.allSettled(words).then(notes)), ...others.map(safe)])
      clearTimeout(timer)
      if (mine === turn) lost = !kept.every(Boolean)
    },
  }
}
