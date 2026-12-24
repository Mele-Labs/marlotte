import { all, fromLayout, remove, toLayout, type Arrangement, type Layout } from './arrangement'
import type { Place } from './kinds'
import type { LayoutsPort } from './state'
import { arrangements, awayKept, awayWith, blocksKept, type Arrangement as Sections, type AwayKept, type BlocksKept } from '../application/preferences'

// An arrangement kept on this Mac, for each Ship, behind the same port a Voyage's has. Nothing here goes to the
// Engine. `was` is how the page stood when a block was hidden, so that it can go back where it was.
// `unread`: there is a file, and it is damaged or from a later version. The next save sets it aside whole.
export type KeptPort = { read(): Promise<string>; unread?(): Promise<boolean>; save(value: string): Promise<boolean>; changed(run: (value: string) => void): () => void }
export type Here = LayoutsPort & { was(ship: string, id: string): Arrangement | undefined; hidden(ship: string): string[]; unread(): boolean }

export function onThisMac(kept: KeptPort, sections: Pick<KeptPort, 'read'> | undefined, usual: Arrangement, told: () => void): Here {
  let now: BlocksKept = {}, before: Record<string, Sections> = {}, lost = false
  const first = Promise.all([kept.read(), sections?.read() ?? '', kept.unread?.() ?? false]).then(([blocks, old, gone]) => {
    now = blocksKept(blocks)
    lost = gone
    for (const [ship, screens] of Object.entries(arrangements(old))) if (screens.home) before[ship] = screens.home
  })
  kept.changed(value => { now = blocksKept(value); lost = false; told() })
  // What he chose in the Customize before this one holds until he changes something here. It is only read. Where a file
  // of this one's was there and can't be read, he had gone past that, so it isn't used again.
  const at = (ship: string) => now[ship]?.home ?? (before[ship] && !lost ? { number: 0, ...carried(before[ship], usual) } : { number: 0, layout: null, away: {} })
  return {
    was: (ship, id) => { const layout = at(ship).away[id]; return layout && fromLayout(layout) },
    hidden: ship => Object.keys(at(ship).away),
    unread: () => lost,
    async list(ship) {
      if (!ship) return { state: 'unavailable' }
      await first
      const { number, layout } = at(ship)
      return { state: 'ok', layouts: [{ voyage: ship, number, layout }] }
    },
    async set({ voyage: ship = '', base, layout }) {
      await first
      const had = at(ship)
      if (had.number !== base) return { state: 'conflict', saved: { voyage: ship, number: had.number, layout: had.layout } }
      const was = had.layout ?? toLayout(usual), there = new Set((layout ?? toLayout(usual)).blocks.map(b => b.id))
      // One he hid stays known until it is back. A part of a Page he removed is only removed.
      const away = Object.fromEntries([...Object.entries(had.away), ...was.blocks.filter(b => all(usual).some(u => u.id === b.id)).map(b => [b.id, was] as const)].filter(([id]) => !there.has(id)))
      const past = lost ? Object.fromEntries(Object.keys(before).map(ship => [ship, { home: { number: 0, layout: null, away: {} } }])) : {}
      const next = { ...past, ...now, [ship]: { home: { number: base + 1, layout, away } } }
      if (!await kept.save(JSON.stringify(next))) return { state: 'unavailable' }
      now = next
      lost = false
      return { state: 'saved', saved: { voyage: ship, number: base + 1, layout } }
    },
  }
}

// Where the blocks he took off a Voyage's page stood. The Engine keeps the page, and this Mac only these places.
export function placesHere(kept: KeptPort, ship: () => string): Pick<Place, 'was' | 'left'> {
  let now: AwayKept = {}
  const first = kept.read().then(value => { now = awayKept(value) })
  kept.changed(value => { now = awayKept(value) })
  return {
    was: (voyage, kind) => { const layout = now[ship()]?.[voyage]?.[kind]; return layout && fromLayout(layout) },
    left: (voyage, kind, stood) => void first.then(() => { now = awayWith(now, ship(), voyage, kind, toLayout(stood)); return kept.save(JSON.stringify(now)) }),
  }
}

// The order the old Customize drew Home in, and what he hid. Its sizes in percent and its spacing are left behind, and so
// on purpose is how it arranged Voyages, whose pages now start as they were made. Its file stays where it is, unchanged.
const listed = ['focus', 'needs', 'waits', 'missions', 'duties', 'pages'], always = ['needs', 'waits']
export function carried({ order, parts }: Sections, usual: Arrangement): { layout: Layout | null; away: Record<string, Layout> } {
  const hidden = listed.filter(id => parts[id]?.hide && !always.includes(id))
  if (!order && !hidden.length) return { layout: null, away: {} }
  const rank = (id: string) => order!.includes(id) ? order!.indexOf(id) : listed.length + listed.indexOf(id)
  const whole: Arrangement = order ? [...listed].sort((a, b) => rank(a) - rank(b)).map(id => usual.find(row => row[0].blocks[0].id === id)!) : usual
  return { layout: toLayout(hidden.reduce(remove, whole)), away: Object.fromEntries(hidden.map(id => [id, toLayout(whole)])) }
}
