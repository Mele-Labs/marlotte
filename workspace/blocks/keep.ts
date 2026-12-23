import type { Layout } from './arrangement'

// Keeping an arrangement in the Engine: read once, saved after each change, and never lost to someone
// else's. The app's host turns this into `layouts.list` and `layouts.set`.
export type Saved = { voyage?: string; number: number; layout: Layout | null }
type Trouble = { state: 'unavailable' | 'unsupported' | 'refused' }
export type LayoutsPort = {
  // The Ship's own arrangement and this Voyage's.
  list(voyage: string): Promise<{ state: 'ok'; layouts: Saved[] } | Trouble>
  // `base` is the number this change began from, 0 when none was saved. Null goes back to the default.
  set(change: { voyage: string; base: number; layout: Layout | null }): Promise<{ state: 'saved' | 'conflict'; saved: Saved } | Trouble>
}
// `unsaved` and `conflict` stay until he answers. What he did stays on screen through both.
export type Standing = 'kept' | 'unsaved' | 'conflict'

export function keeper(port: LayoutsPort, voyage: string, tell: (now: Standing) => void) {
  let base = 0, busy = false, next: { layout: Layout | null } | undefined, held: typeof next, theirs: Saved | undefined
  async function run() {
    if (busy || !next) return
    const sent = next
    next = undefined
    busy = true
    const said = await port.set({ voyage, base, layout: sent.layout }).catch((): Trouble => ({ state: 'unavailable' }))
    busy = false
    if (said.state === 'saved') {
      base = said.saved.number
      if (next) return void run()
      return tell('kept')
    }
    held = next ?? sent
    next = undefined
    theirs = said.state === 'conflict' ? said.saved : undefined
    tell(theirs ? 'conflict' : 'unsaved')
  }
  return {
    // What to show: the Voyage's own arrangement, or else the Ship's. Undefined when it can't be read.
    async read(): Promise<{ own: Layout | null; ship: Layout | null } | undefined> {
      const said = await port.list(voyage).catch((): Trouble => ({ state: 'unavailable' }))
      if (said.state !== 'ok') return
      const own = said.layouts.find(l => l.voyage === voyage)
      if (!busy && !next && !held) base = own?.number ?? 0
      return { own: own?.layout ?? null, ship: said.layouts.find(l => !l.voyage)?.layout ?? null }
    },
    settled: () => !busy && !next && !held,
    save(layout: Layout | null) {
      // While two versions wait for his answer, a further change is part of his.
      if (theirs) { held = { layout }; return }
      held = undefined
      next = { layout }
      void run()
    },
    // Sends what he did again, over what the Engine has now.
    mine() {
      if (theirs) base = theirs.number
      theirs = undefined
      next = held
      held = undefined
      void run()
    },
    others(): Layout | null {
      const now = theirs!
      base = now.number
      theirs = held = undefined
      return now.layout
    },
  }
}
