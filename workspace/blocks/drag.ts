import type { Arrangement, Column, Spot } from './arrangement'

// `one` is a page with room for one column, where a block only goes up and down.
// A block picked up, by the pointer or the keyboard, until it is put down. Every place it can go is
// measured once when it is picked up; after that a frame only moves the copy under the pointer and one line.
export type Drag = { by: 'pointer' | 'keys'; rest: Arrangement; spot: Spot; to(x: number, y: number): void; aim(spot: Spot): void; drop(): void; cancel(): void }
type Box = { left: number; right: number; top: number; bottom: number }
type Given = {
  by: Drag['by']; one: boolean; id: string; el: HTMLElement; grid: HTMLElement; line: HTMLElement; scroller: HTMLElement
  // The arrangement without the block, and where the block stands in it.
  rest: Arrangement; start: Spot; pointer?: PointerEvent
  block(id: string): HTMLElement | undefined; unseen(id: string): boolean; room(row: Column[]): boolean
  aimed(spot: Spot): void
  // `spot` is nothing when it was cancelled. `from` is where the copy was let go.
  end(spot: Spot | undefined, from?: DOMRect): void
}
// How near an edge scrolls, how far past a row makes a column on its left, and a line's room around it.
const EDGE = 72, OUTSIDE = 28, AIR = 8

export function drag(on: Given): Drag {
  const { el, grid, line, scroller, rest, by } = on
  // All boxes are measured from the board's own top left, so scrolling changes none of them.
  const base = () => grid.getBoundingClientRect()
  const zero = base(), box = (x: Element): Box => { const r = x.getBoundingClientRect(); return { left: r.left - zero.left, right: r.right - zero.left, top: r.top - zero.top, bottom: r.bottom - zero.top } }
  const rows = rest.map(row => {
    const columns = row.map(c => {
      const blocks = c.blocks.map((b, i) => ({ at: i, box: on.unseen(b.id) ? undefined : box(on.block(b.id)!) })).flatMap(x => x.box ? [{ at: x.at, box: x.box }] : [])
      const own = box(on.block(c.blocks[0].id)!.parentElement!)
      return { left: own.left, right: own.right, blocks, bottom: Math.max(own.top, ...blocks.map(b => b.box.bottom)), top: own.top }
    })
    const frame = box(on.block(row[0].blocks[0].id)!.closest('[data-board-row]')!)
    return { ...frame, columns: columns.map((c, n) => ({ ...c, n })), room: !on.one && on.room(row) }
  })
  const same = (a: Spot, b: Spot) => JSON.stringify(a) === JSON.stringify(b)

  function near(x: number, y: number): Spot {
    if (!rows.length) return on.start
    const r = on.one ? 0 : rows.findIndex(row => y < row.bottom + AIR)
    if (r < 0) return { in: 'row', row: rows.length }
    const row = rows[r]
    if (!on.one && y < row.top + (r ? AIR : -AIR)) return { in: 'row', row: r }
    const shown = row.columns.filter(c => c.blocks.length), last = shown.at(-1) ?? row.columns[0]
    if (row.room && x < row.left - OUTSIDE) return { in: 'side', row: r, column: 0 }
    if (row.room && x > last.right - Math.max(40, (last.right - last.left) * .15)) return { in: 'side', row: r, column: row.columns.length }
    // The handles beside a column belong to it.
    const c = [...shown].reverse().find(c => x > c.left - OUTSIDE) ?? shown[0] ?? row.columns[0]
    const above = c.blocks.filter(b => y > (b.box.top + b.box.bottom) / 2).at(-1)
    return { in: 'column', row: r, column: c.n, at: above ? above.at + 1 : 0 }
  }
  function draw(spot: Spot) {
    line.hidden = same(spot, on.start)
    if (line.hidden) return
    const put = (x: number, y: number, long: number, way: 'across' | 'down') => {
      line.dataset.way = way
      line.style.transform = `translate(${x}px, ${y}px)`
      line.style.setProperty('--long', long + 'px')
    }
    if (spot.in === 'row') {
      const next = rows[spot.row], last = rows[spot.row - 1], any = next ?? last
      return put(any.left, next ? next.top + AIR : last.bottom + AIR, any.right - any.left, 'across')
    }
    const row = rows[spot.row]
    if (spot.in === 'side') return put(spot.column ? row.columns.at(-1)!.right + AIR : row.left - OUTSIDE, row.top + AIR, row.bottom - row.top - AIR, 'down')
    const c = row.columns[spot.column], next = c.blocks.find(b => b.at >= spot.at), last = c.blocks.filter(b => b.at < spot.at).at(-1)
    put(c.left, next ? next.box.top + AIR : last ? last.box.bottom + AIR : c.top + AIR, c.right - c.left, 'across')
  }

  let copy: HTMLElement | undefined, x = 0, y = 0, frame = 0, over = false
  const first = el.getBoundingClientRect()
  if (by === 'pointer') {
    copy = el.cloneNode(true) as HTMLElement
    copy.dataset.boardLift = ''
    delete copy.dataset.boardBlock
    copy.inert = true
    copy.setAttribute('aria-hidden', 'true')
    for (const named of copy.querySelectorAll('[id]')) named.removeAttribute('id')
    copy.style.width = first.width + 'px'
    copy.style.left = first.left + 'px'
    copy.style.top = first.top + 'px'
    const tag = document.createElement('span')
    tag.dataset.boardTag = ''
    tag.textContent = 'Move'
    copy.append(tag)
    grid.append(copy)
    // What was scrolled to in it shows in the copy too.
    const from = [el, ...el.querySelectorAll('*')], to = [copy, ...copy.querySelectorAll('*')]
    from.forEach((node, i) => { if (node.scrollTop && to[i]) to[i].scrollTop = node.scrollTop })
  }
  el.dataset.held = by
  grid.dataset.holding = by

  function paint() {
    if (over) return
    frame = requestAnimationFrame(paint)
    copy!.style.transform = `translate(${x - on.pointer!.clientX}px, ${y - on.pointer!.clientY}px)`
    const view = scroller.getBoundingClientRect(), up = view.top + EDGE - y, down = y - (view.bottom - EDGE)
    if (up > 0 || down > 0) scroller.scrollTop += up > 0 ? -Math.min(up, EDGE) / 5 : Math.min(down, EDGE) / 5
    const at = base()
    drag.aim(near(x - at.left, y - at.top))
  }
  function finish(spot?: Spot) {
    if (over) return
    over = true
    cancelAnimationFrame(frame)
    const from = copy?.getBoundingClientRect()
    copy?.remove()
    line.hidden = true
    delete el.dataset.held
    delete grid.dataset.holding
    on.end(spot, from)
  }
  const drag: Drag = {
    by, rest, spot: on.start,
    to(nextX, nextY) { x = nextX; y = nextY; frame ||= requestAnimationFrame(paint) },
    aim(spot) {
      if (same(spot, drag.spot)) return
      drag.spot = spot
      draw(spot)
      if (by === 'keys') (line.hidden ? el : line).scrollIntoView({ block: 'nearest' })
      on.aimed(spot)
    },
    drop() { if (copy && !over && frame) { cancelAnimationFrame(frame); paint() } finish(drag.spot) },
    cancel() { finish() },
  }
  return drag
}
