// Where the blocks of a Voyage's overview stand, and the only ways that can change. No drawing here.
// Rows run down the page, a row has one to three columns, and blocks stack in a column. The mouse and
// the keyboard choose from the same `Spot`s, so neither can reach a place the other can't.

export type Shows = Record<string, string | string[]>
// `height` is in points, or 0 to fit what the block shows. `place` is where it comes from the top when
// there is room for one column, counted from 1, or 0 until he orders that himself.
export type Placed = { id: string; kind: string; shows: Shows; height: number; place: number }
// `width` is in twelfths of the row, or 0 for the width the design gives it.
export type Column = { width: number; blocks: Placed[] }
export type Arrangement = Column[][]
export type Spot = { in: 'column'; row: number; column: number; at: number } | { in: 'side'; row: number; column: number } | { in: 'row'; row: number }
// What an arrangement needs to know of a kind: its narrowest width in twelfths.
export type Narrowest = (kind: string) => number

// As the Engine keeps it: `column` is ten times the row plus the column, and `order` a hundred times the
// place plus the order in the column.
export type Layout = { v: 1; blocks: { id: string; kind: string; shows: Shows; column: number; order: number; width: number; height: number }[] }
export const MOST = 32
export const TWELFTHS = 12
const COLUMNS = 3
// A later version may mean something else by the same numbers, or hold what this one would drop.
export const readable = (l: Layout | null | undefined) => !l || (l.v as number) === 1

export const all = (a: Arrangement) => a.flat().flatMap(c => c.blocks)
export const find = (a: Arrangement, id: string) => all(a).find(b => b.id === id)
const narrow = (c: Column, least: Narrowest) => Math.max(1, ...c.blocks.map(b => least(b.kind)))

export function toLayout(a: Arrangement): Layout {
  return { v: 1, blocks: a.flatMap((row, r) => row.flatMap((c, n) => c.blocks.map((b, order) =>
    ({ id: b.id, kind: b.kind, shows: b.shows, column: r * 10 + n, order: b.place * 100 + order, width: c.width, height: b.height })))) }
}
export function fromLayout(l: Layout): Arrangement {
  const columns = new Map<number, Column>()
  for (const b of [...l.blocks].sort((x, y) => x.column - y.column || x.order % 100 - y.order % 100)) {
    const c = columns.get(b.column) ?? { width: b.width, blocks: [] }
    c.blocks.push({ id: b.id, kind: b.kind, shows: b.shows, height: b.height, place: Math.floor(b.order / 100) })
    columns.set(b.column, c)
  }
  const rows = new Map<number, Column[]>()
  for (const [at, c] of columns) rows.set(Math.floor(at / 10), [...(rows.get(Math.floor(at / 10)) ?? []), c])
  return [...rows.values()]
}

// The design's own split, a wide column and a slim one, as twelfths.
export function widths(row: Column[]): number[] {
  if (row.every(c => c.width)) return row.map(c => c.width)
  return row.length === 1 ? [TWELFTHS] : row.length === 2 ? [8, 4] : row.map(() => TWELFTHS / row.length)
}

// Widens each column to what its blocks need, from the widest beside it.
function settle(row: Column[], was: number[], least: Narrowest): Column[] {
  const next = [...was], needs = row.map(c => narrow(c, least))
  // More than fits, which only something written elsewhere can hold, is left as it is.
  if (needs.reduce((x, y) => x + y, 0) > TWELFTHS) return row
  for (let i = next.findIndex((w, i) => w < needs[i]); i >= 0; i = next.findIndex((w, i) => w < needs[i])) {
    const spare = next.map((w, i) => w - needs[i])
    next[i]++
    next[spare.indexOf(Math.max(...spare))]--
  }
  return row.map((c, i) => ({ ...c, width: next[i] }))
}

export function remove(a: Arrangement, id: string): Arrangement {
  return a.flatMap(row => {
    const left = row.map(c => ({ ...c, blocks: c.blocks.filter(b => b.id !== id) })), kept = left.filter(c => c.blocks.length)
    if (!kept.length) return []
    if (kept.length === row.length) return [left]
    // What the column had goes to the one beside it.
    if (kept.length === 1) return [[{ ...kept[0], width: 0 }]]
    const was = widths(row), gone = left.findIndex(c => !c.blocks.length), to = Math.max(0, gone - 1)
    return [kept.map((c, i) => ({ ...c, width: was[left.indexOf(c)] + (i === to ? was[gone] : 0) }))]
  })
}
export function put(a: Arrangement, block: Placed, spot: Spot, least: Narrowest): Arrangement {
  if (spot.in === 'row') return [...a.slice(0, spot.row), [{ width: 0, blocks: [block] }], ...a.slice(spot.row)]
  return a.map((row, r) => r !== spot.row ? row
    : spot.in === 'side' ? beside([...row.slice(0, spot.column), { width: 0, blocks: [block] }, ...row.slice(spot.column)], least)
    : fit(row.map((c, n) => n !== spot.column ? c : { ...c, blocks: [...c.blocks.slice(0, spot.at), block, ...c.blocks.slice(spot.at)] }), least))
}
const beside = (row: Column[], least: Narrowest) => settle(row, row.map(() => TWELFTHS / row.length), least)
// The design's slim column holds blocks that read well at three twelfths, and any other row at its own widths.
function fit(row: Column[], least: Narrowest): Column[] {
  if (row.length < 2 || (row.some(c => !c.width) && narrow(row.at(-1)!, least) <= 3)) return row
  return settle(row, widths(row), least)
}
const same = (x: Spot, y: Spot) => JSON.stringify(x) === JSON.stringify(y)
// Where a block stands now, counted without it.
export function home(a: Arrangement, id: string): Spot {
  const r = a.findIndex(row => row.some(c => c.blocks.some(b => b.id === id))), n = a[r].findIndex(c => c.blocks.some(b => b.id === id))
  if (a[r][n].blocks.length > 1) return { in: 'column', row: r, column: n, at: a[r][n].blocks.findIndex(b => b.id === id) }
  return a[r].length > 1 ? { in: 'side', row: r, column: n } : { in: 'row', row: r }
}
// The same arrangement back when it stays where it was. One that moves takes its place in one column from
// where it now stands.
export function move(a: Arrangement, id: string, spot: Spot, least: Narrowest): Arrangement {
  return same(spot, home(a, id)) ? a : put(remove(a, id), { ...find(a, id)!, place: 0 }, spot, least)
}
// A kept arrangement, whoever wrote it, with no block smaller than it can be made here. What a row has
// no room for goes to a row of its own under it.
export function settled(a: Arrangement, least: Narrowest, shortest: (kind: string) => number): Arrangement {
  const tallEnough = a.map(row => row.map(c => ({ ...c, blocks: c.blocks.map(b => b.height ? { ...b, height: Math.max(shortest(b.kind), b.height) } : b) })))
  return tallEnough.flatMap(row => {
    const under: Arrangement = []
    let kept = row
    while (kept.length > 1 && (kept.length > COLUMNS || kept.reduce((sum, c) => sum + narrow(c, least), 0) > TWELFTHS)) {
      under.unshift([{ ...kept.at(-1)!, width: 0 }])
      kept = kept.slice(0, -1)
    }
    if (kept.length === 1) kept = [{ ...kept[0], width: kept[0].width && kept[0].width < TWELFTHS && kept.length === row.length ? Math.max(narrow(kept[0], least), kept[0].width) : 0 }]
    // The design's own widths stay the design's while every block fits them.
    else if (kept.some(c => c.width) || kept.some((c, i) => widths(kept)[i] < narrow(c, least)) || kept.length < row.length) {
      const was = kept.map(c => c.width), whole = was.every(Boolean) && was.reduce((x, y) => x + y, 0) === TWELFTHS
      kept = settle(kept, whole ? was : kept.map(() => TWELFTHS / kept.length), least)
    }
    return [kept, ...under]
  })
}
// Whether a column has room for one more kind, with what the others in its row need.
export const roomIn = (row: Column[], n: number, kind: string, least: Narrowest) => row.reduce((sum, c, i) => sum + Math.max(narrow(c, least), i === n ? least(kind) : 0), 0) <= TWELFTHS
// Whether a new column fits beside a row.
export function roomBeside(row: Column[], kind: string, least: Narrowest) {
  return row.length < COLUMNS && row.reduce((sum, c) => sum + narrow(c, least), least(kind)) <= TWELFTHS
}

// The next place for a held block. `rest` is the arrangement without it. A block showing nothing is stepped over.
export function step(rest: Arrangement, kind: string, spot: Spot, key: 'up' | 'down' | 'left' | 'right', least: Narrowest, unseen: (id: string) => boolean): Spot {
  const places = (r: number, n: number) => [0, ...rest[r][n].blocks.flatMap((b, i) => unseen(b.id) ? [] : [i + 1])]
  const seen = (r: number, n: number) => rest[r]?.[n]?.blocks.some(b => !unseen(b.id)) && roomIn(rest[r], n, kind, least)
  const inColumn = (r: number, n: number, at: number): Spot => ({ in: 'column', row: r, column: n, at })
  if (key === 'up' || key === 'down') {
    const by = key === 'up' ? -1 : 1
    if (spot.in === 'side') return spot
    if (spot.in === 'row') {
      const r = by < 0 ? spot.row - 1 : spot.row
      if (!rest[r]) return spot
      // The first column with room for it, or past the row.
      const n = rest[r].findIndex((_, n) => roomIn(rest[r], n, kind, least))
      return n < 0 ? { in: 'row', row: spot.row + by } : inColumn(r, n, by < 0 ? places(r, n).at(-1)! : 0)
    }
    const next = places(spot.row, spot.column).filter(p => by < 0 ? p < spot.at : p > spot.at)
    return next.length ? { ...spot, at: by < 0 ? next.at(-1)! : next[0] } : { in: 'row', row: spot.row + (by > 0 ? 1 : 0) }
  }
  const by = key === 'left' ? -1 : 1
  if (spot.in === 'row') return spot
  const row = rest[spot.row]
  if (spot.in === 'side') {
    const n = by < 0 ? spot.column - 1 : spot.column
    return row[n] && roomIn(row, n, kind, least) ? inColumn(spot.row, n, 0) : spot
  }
  let n = spot.column + by
  while (row[n] && !seen(spot.row, n)) n += by
  if (row[n]) return inColumn(spot.row, n, places(spot.row, n)[Math.min(places(spot.row, spot.column).indexOf(spot.at), places(spot.row, n).length - 1)])
  return roomBeside(row, kind, least) ? { in: 'side', row: spot.row, column: by < 0 ? 0 : row.length } : spot
}

// How narrow and how wide a column can go. The column after it takes what it gives up; the last one leaves room.
export function reach(row: Column[], n: number, least: Narrowest): [number, number] {
  const was = widths(row), others = was.reduce((sum, w, i) => i === n || i === n + 1 ? sum : sum + w, 0)
  return [narrow(row[n], least), TWELFTHS - others - (row[n + 1] ? narrow(row[n + 1], least) : 0)]
}
export function widen(a: Arrangement, r: number, n: number, width: number, least: Narrowest): Arrangement {
  const row = a[r], was = widths(row), [low, high] = reach(row, n, least), to = Math.max(low, Math.min(high, Math.round(width)))
  if (to === was[n]) return a
  const next = was.map((w, i) => i === n ? to : i === n + 1 ? w + was[n] - to : w)
  return a.map((x, i) => i !== r ? x : row.map((c, k) => ({ ...c, width: row.length === 1 && next[k] === TWELFTHS ? 0 : next[k] })))
}
export function tall(a: Arrangement, id: string, height: number): Arrangement {
  if (find(a, id)!.height === height) return a
  return a.map(row => row.map(c => ({ ...c, blocks: c.blocks.map(b => b.id === id ? { ...b, height } : b) })))
}

export function showing(a: Arrangement, id: string, shows: Shows): Arrangement {
  return a.map(row => row.map(c => ({ ...c, blocks: c.blocks.map(b => b.id === id ? { ...b, shows } : b) })))
}

// One column's order when there is room for only one: what stands higher on the page comes first,
// and of two side by side, the left.
const byDepth = (a: Arrangement) => a.flatMap(row => Array.from({ length: Math.max(...row.map(c => c.blocks.length)) }, (_, i) => row.flatMap(c => c.blocks[i] ?? [])).flat())
// Or the order he gave it there, with anything placed since after the block it follows on the page.
export function stacked(a: Arrangement): Arrangement {
  const depth = byDepth(a), blocks = depth.filter(b => b.place).sort((x, y) => x.place - y.place)
  depth.forEach((b, i) => { if (!b.place) blocks.splice(i ? blocks.indexOf(depth[i - 1]) + 1 : 0, 0, b) })
  return blocks.length ? [[{ width: 0, blocks }]] : []
}
// Orders the one column, and leaves the wide page as it is.
export function reorder(a: Arrangement, ids: string[]): Arrangement {
  const usual = byDepth(a).every((b, i) => b.id === ids[i])
  return a.map(row => row.map(c => ({ ...c, blocks: c.blocks.map(b => ({ ...b, place: usual ? 0 : ids.indexOf(b.id) + 1 })) })))
}
export function newId(a: Arrangement): string {
  let n = 1
  while (find(a, 'b' + n)) n++
  return 'b' + n
}
