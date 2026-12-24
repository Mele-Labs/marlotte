import { latest } from './latest'
import { all, changes, find, fromLayout, keeps, newId, put, readable, reverse, settled, toLayout, type Arrangement, type Layout, type Narrowest } from './arrangement'

// How each Voyage's overview is arranged: what the Engine last confirmed, what he has done since, and which
// Ship and Voyage it belongs to. Every read, reply, drag, change, Undo and switch of Voyage comes through
// here, and nothing else holds any of it. No page code.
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
// One change of his, and what others have changed since, block by block. `followed` and `follows`: whether the
// place followed the default before it, and after it. Undo goes by these and never by whether the two are alike. `arranged`:
// someone else has arranged the place since, which a new default alone is not. `n`: its place among all he has changed.
type Change = { from: Arrangement; to: Arrangement; since: Set<string>; followed: boolean; follows: boolean; arranged?: boolean; n: number }
type Place = {
  // Without one, it is the Ship's own, which every Voyage he hasn't arranged shows.
  voyage?: string
  // The Engine's number for what it last confirmed here, and the last question asked before that was known.
  number: number; past: number
  read: boolean; newer: boolean
  // On screen, and whether it is this Voyage's own. One that isn't follows the default. His own never starts to
  // because the two are alike, only when he chooses the default or takes back what ended it.
  now: Arrangement; own: boolean
  // His, and not confirmed: on its way, and still to go.
  sent?: { layout: Layout | null }; next?: { layout: Layout | null }
  // The last try got no answer, so it goes again once there is one.
  waits?: boolean
  standing: Standing; theirs?: Saved
  done: Change[]; undone: Change[]
}
export type Undone = { state: 'done' } | { state: 'theirs'; ids: string[] } | { state: 'full' }
export type Rules = { usual: Arrangement; least: Narrowest; shortest(kind: string): number; stays: readonly string[] }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
// Someone else's change to the same thing about a block, or either of them to whether it is there.
const hits = (mine: Set<string>, theirs: Set<string>) => [...mine].map(x => x.split(' ')).filter(([id, what]) => [...theirs].some(y => { const [other, its] = y.split(' '); return other === id && (its === what || its === 'there' || what === 'there') })).map(([id]) => id)

// `tell` runs after a reply changes something, with `default` when the Ship's own was just confirmed.
export function arranging(port: LayoutsPort | undefined, { usual, least, shortest, stays }: Rules, tell: (what?: 'default') => void) {
  const blank = (voyage?: string): Place => ({ voyage, number: 0, past: 0, read: false, newer: false, now: usual, own: false, standing: 'kept', done: [], undone: [] })
  const ship = blank(), voyages = new Map<string, Place>()
  let at: Place | undefined, asked = 0, holding = false, resting: (() => void)[] = []
  const places = () => [ship, ...voyages.values()], settledAt = (p: Place) => !p.sent && !p.next

  // What must always be there is, whoever wrote it, and no block is smaller than it can be made. That can
  // be one more than the Engine keeps, and then nothing but taking one away is kept.
  function whole(layout: Layout): Arrangement {
    let a = settled(fromLayout(layout), least, shortest)
    for (const kind of stays) if (!all(a).some(b => b.kind === kind)) a = put(a, { id: newId(a), kind, shows: {}, height: 0, place: 0 }, { in: 'row', row: 0 }, least)
    return a
  }
  // Not his own doing, so each change he could take back learns what it must now leave alone. While the place follows
  // the default by his own doing, only that change does: taken back, it gives what he had, and the rest stand on that.
  // When someone else then arranges the place, the rest learn it all.
  function given(p: Place, next: Arrangement, own = false) {
    const theirs = changes(p.now, next), ends = [p.done.at(-1), p.undone.at(-1)].filter(c => c?.follows) as Change[]
    if (own && !p.own) for (const c of ends) for (const x of c.since) theirs.add(x)
    for (const c of !own && ends.length ? ends : [...p.done, ...p.undone]) for (const x of theirs) c.since.add(x)
    if (own && (!p.own || theirs.size)) for (const c of [...p.done, ...p.undone]) c.arranged = true
    p.own = own
    if (!same(p.now, next)) p.now = next
  }
  // What the Engine has: none, one to show, or one from a version this can't read.
  function confirmed(p: Place, { number, layout }: Saved) {
    p.number = number
    p.past = asked
    p.newer = !readable(layout)
    given(p, layout && !p.newer ? whole(layout) : p === ship ? usual : ship.now, !!layout)
  }
  function follow() {
    for (const p of voyages.values()) if (!p.own && !(p === at && holding)) given(p, ship.now)
  }

  async function go(p: Place) {
    if (p.sent || !p.next || p.theirs) return
    p.sent = p.next
    p.next = undefined
    const said = await port!.set({ voyage: p.voyage, base: p.number, layout: p.sent.layout }).catch((): Trouble => ({ state: 'unavailable' })), { layout } = p.sent
    p.sent = undefined
    p.past = asked
    p.waits = said.state === 'unavailable'
    // One that arrived though its answer never did is saved, and not another's.
    if (said.state === 'saved' || said.state === 'conflict' && same(said.saved.layout, layout)) {
      p.number = said.saved.number
      if (p.next) return void go(p)
      p.standing = 'kept'
      if (p === ship) {
        const next = layout ? whole(layout) : usual
        p.done.push({ from: p.now, to: next, since: new Set(), followed: !p.own, follows: !layout, n: 0 })
        p.now = next
        p.own = !!layout
        follow()
      }
    } else {
      p.next ??= { layout }
      p.theirs = said.state === 'conflict' ? said.saved : undefined
      p.standing = p.theirs ? 'conflict' : 'unsaved'
    }
    tell(p === ship && p.standing === 'kept' ? 'default' : undefined)
    if (!places().some(x => x.sent)) for (const rest of resting.splice(0)) rest()
  }
  function save(p: Place, layout: Layout | null) {
    p.next = { layout }
    // What he does while two versions wait for his answer is part of his.
    if (!p.theirs) p.standing = 'kept'
    void go(p)
  }
  const shipNewer = () => ship.newer || !readable(ship.theirs?.layout)
  const newer = (p: Place) => p.newer || !readable(p.theirs?.layout)
  const can = () => !!port && !!at?.read && !newer(at) && (at.own || !shipNewer())
  function set(next: Arrangement, own = true) {
    at!.now = next
    at!.own = own
    save(at!, own ? toLayout(next) : null)
  }
  // Reads the Voyage on screen and the Ship. An answer is believed when nothing has been learned or done
  // there since it was asked, and none is while he is moving something.
  async function look() {
    const p = at, mine = ++asked
    if (!port || !p || !settledAt(p) && !p.waits) return
    const said = await port.list(p.voyage!).catch((): Trouble => ({ state: 'unavailable' }))
    if (said.state !== 'ok' || p === at && holding) return
    for (const x of [ship, p]) if (x.waits && x.next && !x.sent) { x.waits = false; void go(x) }
    for (const x of [ship, p]) {
      if (!settledAt(x) || mine <= x.past) continue
      confirmed(x, said.layouts.find(l => (l.voyage ?? undefined) === x.voyage) ?? { number: 0, layout: null })
      x.past = mine
      x.read = true
      if (x === ship) follow()
    }
    tell()
  }

  function take(from: Change[], to: Change[]): Undone | undefined {
    const c = can() && !holding ? from.pop() : undefined
    if (!c) return
    const now = at!.now, followed = !at!.own
    if (c.followed && (followed || !c.since.size) && !shipNewer()) {
      // The default may have changed since he left it. What came before that change must leave it alone.
      const theirs = changes(c.from, ship.now), last = from.at(-1)
      for (const x of last?.follows ? [last] : from) for (const y of theirs) x.since.add(y)
      to.push({ from: now, to: c.from, since: theirs, followed, follows: true, n: latest.turned() })
      set(ship.now, false)
      return { state: 'done' }
    }
    // He gave his own up for the default, and nobody else has arranged this Voyage since, so it comes back whole,
    // whatever the default is now.
    const intact = c.follows && (followed || !c.arranged), own = changes(c.from, c.to), clash = intact ? [] : hits(own, c.since)
    const back = intact ? c.from : clash.length || !own.size && c.since.size ? undefined : reverse(now, c.from, c.to, least), next = back && settled(back, least, shortest)
    const blocked = intact ? [] : next ? hits(changes(now, next), c.since) : clash
    const full = !!next && !blocked.length && !keeps(toLayout(next))
    if (!next || blocked.length || full) {
      // It stays done, so what came before it must leave it alone too.
      for (const x of from) { x.arranged = true; for (const y of own) x.since.add(y) }
      return full ? { state: 'full' } : { state: 'theirs', ids: blocked }
    }
    to.push({ from: now, to: next, since: new Set(), followed, follows: false, n: latest.turned() })
    set(next)
    return { state: 'done' }
  }

  return {
    // ---- What there is ----
    now: () => at?.now ?? usual, start: () => ship.now, own: () => !!at?.own, read: () => !!at?.read, can,
    // Written by a later version, so shown as the default and never written over.
    newer: () => !!at && newer(at), shipNewer,
    standing: () => at?.standing ?? 'kept', shipStanding: () => ship.standing,
    settled: () => places().every(settledAt),
    // Something here is kept from the Engine only because it wasn't answering.
    waits: () => !!at?.waits || !!ship.waits,

    // ---- What happens ----
    open(voyage: string) {
      holding = false
      at = voyages.get(voyage)
      if (!at) voyages.set(voyage, at = { ...blank(voyage), now: ship.now })
      follow()
      void look()
    },
    look,
    hold() { holding = true },
    release() {
      if (!holding) return
      holding = false
      follow()
      void look()
    },
    // His change. `joins` makes it one with the last. False when it is more than the Engine keeps.
    change(wanted: Arrangement, joins = false): boolean {
      const next = settled(wanted, least, shortest)
      if (!at || !can() || same(next, at.now)) return true
      if (!keeps(toLayout(next))) return false
      const last = at.done.at(-1)
      if (joins && last && latest.last(last.n) && !last.follows && !last.since.size && same(last.to, at.now)) last.to = next
      else at.done = [...at.done.slice(-49), { from: at.now, to: next, since: new Set(), followed: !at.own, follows: false, n: latest.change() }]
      at.undone = []
      set(next)
      return true
    },
    // He chooses to follow the default.
    toDefault() {
      if (!at?.own || !can() || shipNewer()) return
      at.done = [...at.done.slice(-49), { from: at.now, to: ship.now, since: new Set(), followed: false, follows: true, n: latest.change() }]
      at.undone = []
      set(ship.now, false)
    },
    // The number of what would be taken back or done again, or 0.
    turn(again: boolean): number {
      const n = can() ? (again ? at!.undone : at!.done).at(-1)?.n ?? 0 : 0
      return !again || latest.standing(n) ? n : 0
    },
    undo: () => at && take(at.done, at.undone),
    redo: () => at && take(at.undone, at.done),
    // What every Voyage he hasn't arranged shows. It changes here once the Engine has it.
    makeDefault(next: Arrangement): boolean {
      const layout = toLayout(next)
      if (shipNewer() || !keeps(layout)) return false
      // The default he followed before is no longer the one there, and following his new one would undo nothing.
      if (at) for (const c of at.done) c.followed = false
      save(ship, layout)
      return true
    },
    // False when someone else has made another since.
    undoDefault(): boolean {
      const c = ship.done.at(-1)
      if (!c || c.since.size || !settledAt(ship) || !same(ship.now, c.to)) return false
      // Before it there was none, so there is none again.
      const layout = c.followed ? null : toLayout(c.from)
      if (shipNewer() || layout && !keeps(layout)) return false
      save(ship, layout)
      return true
    },
    // Two versions, or none saved: his goes again, over what the Engine has now.
    mine(which: 'voyage' | 'ship') {
      const p = which === 'ship' ? ship : at!
      if (newer(p)) return
      if (p.theirs) p.number = p.theirs.number
      p.theirs = undefined
      p.standing = 'kept'
      p.past = asked
      void go(p)
    },
    // Or theirs is shown instead. That is his own doing too, so for a Voyage he can take it back.
    others(which: 'voyage' | 'ship') {
      const p = which === 'ship' ? ship : at!, theirs = p.theirs, { now, own, done, undone } = p
      if (!theirs) return
      p.next = p.theirs = undefined
      p.standing = 'kept'
      if (p === ship) { confirmed(p, theirs); return follow() }
      p.done = p.undone = []
      confirmed(p, theirs)
      p.done = same(now, p.now) ? done : [...done.slice(-49), { from: now, to: p.now, since: new Set(), followed: !own, follows: !p.own, n: latest.change() }]
      if (same(now, p.now)) p.undone = undone
    },
    // Waits for what is on its way, and says whether the Engine now has everything.
    async close() {
      if (places().some(p => p.sent)) await new Promise<void>(go => resting.push(go))
      return places().every(settledAt)
    },
  }
}
