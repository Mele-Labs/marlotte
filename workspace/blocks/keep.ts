import { readable, type Layout } from './arrangement'

// Keeping an arrangement in the Engine: read once, saved after each change, and never lost to someone
// else's. The app's host turns this into `layouts.list` and `layouts.set`.
export type Saved = { voyage?: string; number: number; layout: Layout | null }
type Trouble = { state: 'unavailable' | 'unsupported' | 'refused' }
export type LayoutsPort = {
  // The Ship's own arrangement and this Voyage's.
  list(voyage: string): Promise<{ state: 'ok'; layouts: Saved[] } | Trouble>
  // `base` is the number this change began from, 0 when none was saved. Null goes back to the default.
  // Without a Voyage, it is what every Voyage he hasn't arranged shows.
  set(change: { voyage?: string; base: number; layout: Layout | null }): Promise<{ state: 'saved' | 'conflict'; saved: Saved } | Trouble>
}
// `unsaved` and `conflict` stay until he answers. What he did stays on screen through both.
export type Standing = 'kept' | 'unsaved' | 'conflict'

type Taken = { layout: Layout | null } | undefined
type Reader = { begin(): number; take(began: number, found: Saved | undefined): Taken }
// One for each Voyage, and one for the Ship. It is made for its own and saves nowhere else, whatever is
// on screen when a save goes out. `tell` is given what was saved.
export function keeper(port: LayoutsPort, voyage: string | undefined, tell: (now: Standing, saved?: Layout | null) => void) {
  // Reads are counted, so one that began before the last thing known here is not believed.
  let begun = 0, past = 0, closed = false
  const known = () => { past = begun }
  let base = 0, busy = false, next: { layout: Layout | null } | undefined, held: typeof next, theirs: Saved | undefined, idle: (() => void)[] = []
  const rest = () => { for (const go of idle.splice(0)) go() }
  async function run() {
    if (busy || !next) return
    const sent = next
    next = undefined
    busy = true
    const said = await port.set({ voyage, base, layout: sent.layout }).catch((): Trouble => ({ state: 'unavailable' }))
    busy = false
    known()
    if (said.state === 'saved') {
      base = said.saved.number
      if (next) return void run()
      tell('kept', sent.layout)
      return rest()
    }
    held = next ?? sent
    next = undefined
    theirs = said.state === 'conflict' ? said.saved : undefined
    tell(theirs ? 'conflict' : 'unsaved')
    rest()
  }
  return {
    begin: () => ++begun,
    // What a read that began then found. Nothing when he, or a later read, has been here since.
    take(began: number, found: Saved | undefined): Taken {
      if (busy || next || held || began <= past) return
      past = began
      base = found?.number ?? 0
      closed = !readable(found?.layout)
      return { layout: found?.layout ?? null }
    },
    // The Voyage's own arrangement and the Ship's, each only if it is news. Undefined when it can't be
    // read, or can't be shown yet: then it isn't taken as known either, and his next change is weighed
    // against what he was looking at.
    async read(ship?: Reader, ready = () => true) {
      const own = ++begun, its = ship?.begin()
      const said = await port.list(voyage!).catch((): Trouble => ({ state: 'unavailable' }))
      if (said.state !== 'ok' || !ready()) return
      return { own: this.take(own, said.layouts.find(l => l.voyage === voyage)), ship: ship?.take(its!, said.layouts.find(l => !l.voyage)) }
    },
    // Whether what someone else saved is more than this version can read. It is never written over.
    newer: () => closed || !readable(theirs?.layout),
    settled: () => !busy && !next && !held,
    // Waits for what is on its way, and says whether the Engine now has everything.
    async close() {
      if (busy) await new Promise<void>(go => idle.push(go))
      return !held
    },
    save(layout: Layout | null) {
      if (closed) return
      known()
      // While two versions wait for his answer, a further change is part of his.
      if (theirs) { held = { layout }; return }
      held = undefined
      next = { layout }
      void run()
    },
    // Sends what he did again, over what the Engine has now.
    mine() {
      if (this.newer()) return
      known()
      if (theirs) base = theirs.number
      theirs = undefined
      next = held
      held = undefined
      void run()
    },
    others(): Layout | null {
      const now = theirs!
      known()
      base = now.number
      closed = !readable(now.layout)
      theirs = held = undefined
      return now.layout
    },
  }
}
