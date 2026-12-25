import type { Arrangement, Column, Spot } from './arrangement'

// `one` is a page with room for one column, where a block only goes up and down.
// A block picked up, by the pointer or the keyboard, until it is put down. Every place it can go is
// measured once when it is picked up; after that a frame only moves the copy under the pointer and one line.
export type Drag = { by: 'pointer' | 'keys'; copying: boolean; rest: Arrangement; spot: Spot; to(x: number, y: number): void; aim(spot: Spot): void; drop(): void; cancel(): void; stop(): void }
type Box = { left: number; right: number; top: number; bottom: number }
type Given = {
  by: Drag['by']; copying: boolean; one: boolean; id: string; el: HTMLElement; grid: HTMLElement; line: HTMLElement; scroller: HTMLElement
  // How much of its foot something stands over.
  covered: number
  // Why it can't be copied, said on the copy before it is let go.
  refused?: string
  // The arrangement without the block, and where the block stands in it. A copy leaves the block in.
  // `first` is where the block was when the pointer took it.
  rest: Arrangement; start: Spot; pointer?: PointerEvent; first?: DOMRect
  block(id: string): HTMLElement | undefined; unseen(id: string): boolean; room(row: Column[], column?: number): boolean
  aimed(spot: Spot): void
  // `spot` is nothing when it was cancelled. `from` is where the copy was let go.
  end(spot: Spot | undefined, from?: DOMRect): void
}
// How near an edge scrolls, how far past a row makes a column on its left, and a line's room around it.
const EDGE = 72, OUTSIDE = 28, AIR = 8
const within = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))

export function drag(on: Given): Drag {
  const { el, grid, line, scroller, rest, by, copying } = on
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
    return { ...frame, columns: columns.map((c, n) => ({ ...c, n, room: on.one || on.room(row, n) })), room: !on.one && on.room(row) }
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
    // A column too slim for it, in a row with no more to give, sends it past the row.
    if (!c.room) return { in: 'row', row: y > (row.top + row.bottom) / 2 ? r + 1 : r }
    const above = c.blocks.filter(b => y > (b.box.top + b.box.bottom) / 2).at(-1)
    const at = above ? above.at + 1 : 0
    // Over or under all of a row as wide as the page looks the same as a row of its own, which can then be sized by itself.
    if (!on.one && row.columns.length === 1 && !rest[r][0].width && (!above || above === c.blocks.at(-1))) return { in: 'row', row: above ? r + 1 : r }
    return { in: 'column', row: r, column: c.n, at }
  }
  function draw(spot: Spot) {
    line.hidden = !copying && same(spot, on.start)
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

  let copy: HTMLElement | undefined, stood = new DOMRect(), x = 0, y = 0, frame = 0, over = false
  const first = on.first ?? el.getBoundingClientRect()
  if (by === 'pointer') {
    copy = el.cloneNode(true) as HTMLElement
    copy.dataset.boardLift = ''
    delete copy.dataset.boardBlock
    copy.inert = true
    copy.setAttribute('aria-hidden', 'true')
    for (const named of copy.querySelectorAll('[id]')) named.removeAttribute('id')
    // Narrower than a column, so the line shows beside it, and never away from the pointer. What it
    // shows keeps its own width, cut off at the edge, so the block still looks like itself.
    const wide = Math.min(first.width, parseFloat(getComputedStyle(grid).getPropertyValue('--board-lift-wide')))
    copy.style.width = wide + 'px'
    copy.style.setProperty('--was', el.querySelector<HTMLElement>('[data-board-body]')!.offsetWidth + 'px')
    copy.style.left = Math.max(first.left, on.pointer!.clientX - wide) + 'px'
    copy.style.top = first.top + 'px'
    const tag = document.createElement('span')
    tag.dataset.boardTag = ''
    tag.textContent = on.refused ?? (copying ? 'Copy' : 'Move')
    copy.append(tag)
    grid.append(copy)
    // What was scrolled to in it shows in the copy too.
    const from = [el, ...el.querySelectorAll('*')], to = [copy, ...copy.querySelectorAll('*')]
    from.forEach((node, i) => { if (node.scrollTop && to[i]) to[i].scrollTop = node.scrollTop })
    stood = copy.getBoundingClientRect()
  }
  el.dataset.held = copying && copy ? 'copy' : by
  grid.dataset.holding = by
  if (copying && !on.refused) draw(on.start)

  function paint() {
    if (over) return
    frame = requestAnimationFrame(paint)
    // The whole width stays in the window, and the top, where it says what it is doing.
    const left = within(stood.left + x - on.pointer!.clientX, AIR, innerWidth - stood.width - AIR), top = within(stood.top + y - on.pointer!.clientY, AIR, innerHeight - EDGE)
    copy!.style.transform = `translate(${left - stood.left}px, ${top - stood.top}px)`
    const view = scroller.getBoundingClientRect(), up = view.top + EDGE - y, down = y - (view.bottom - on.covered - EDGE)
    if (up > 0 || down > 0) scroller.scrollTop += up > 0 ? -Math.min(up, EDGE) / 5 : Math.min(down, EDGE) / 5
    if (on.refused) return
    const at = base()
    drag.aim(near(x - at.left, y - at.top))
  }
  function stop() {
    over = true
    cancelAnimationFrame(frame)
    copy?.remove()
    line.hidden = true
    delete el.dataset.held
    delete grid.dataset.holding
  }
  function finish(spot?: Spot) {
    if (over) return
    const from = copy?.getBoundingClientRect()
    stop()
    on.end(spot, from)
  }
  const drag: Drag = {
    by, copying, rest, spot: on.start,
    to(nextX, nextY) { x = nextX; y = nextY; frame ||= requestAnimationFrame(paint) },
    aim(spot) {
      if (same(spot, drag.spot)) return
      drag.spot = spot
      draw(spot)
      if (by === 'keys') (line.hidden ? el : line).scrollIntoView({ block: 'nearest' })
      on.aimed(spot)
    },
    drop() { if (copy && !over && frame) { cancelAnimationFrame(frame); paint() } finish(on.refused ? undefined : drag.spot) },
    cancel() { finish() },
    // Goes without a word, for the same press to start again as a move or a copy.
    stop,
  }
  return drag
}
