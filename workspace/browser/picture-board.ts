import type { Line, Point } from '../components/picture-marks'

// The colors of the pen, and of the edge around it.
export type Inks = { pen: string; edge: string }
// Drawn over what is there, the same on the screen and in the picture that is sent: one color with an edge around it, so
// it is seen on light, on dark and on that color. None is thinner than `least`.
export function draw(pen: CanvasRenderingContext2D, lines: readonly Line[], w: number, h: number, inks: Inks, least: number) {
  pen.lineCap = pen.lineJoin = 'round'
  for (const [color, by] of [[inks.edge, 1.9], [inks.pen, 1]] as const) for (const { at: line, wide } of lines) {
    pen.strokeStyle = color
    pen.lineWidth = Math.max(wide * w, least) * by
    pen.beginPath()
    pen.moveTo(line[0][0] * w, line[0][1] * h)
    for (let n = 1; n < line.length - 1; n++) pen.quadraticCurveTo(line[n][0] * w, line[n][1] * h, (line[n][0] + line[n + 1][0]) / 2 * w, (line[n][1] + line[n + 1][1]) / 2 * h)
    const end = line.at(-1)!
    pen.lineTo(end[0] * w, end[1] * h)
    pen.stroke()
  }
}

// How much closer than whole a picture can be brought.
const CLOSEST = 8
// The pen on the screen, however close the picture is. In all of a picture, a line drawn close to it stays in sight.
const PEN = 4, THIN = 1.5
const between = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n))
type Touch = { x: number; y: number }

// Where the picture is on the screen: whole, as large as there is room for, or closer, with the part of it in sight that was
// moved there. A very tall one opens at its full width, from the top. `wide` and `high` are what is in sight, and `x`, `y`, `w`, `h` where all of it would be, from there.
function sight(canvas: HTMLCanvasElement, image: HTMLImageElement, paint: () => void) {
  const stage = canvas.parentElement!, v = { wide: 0, high: 0, x: 0, y: 0, w: 0, h: 0 }
  const tall = image.naturalHeight > image.naturalWidth * 3
  let whole = 0, by = 1, start = 1, room = [0, 0]
  function lay(x: number, y: number) {
    v.w = image.naturalWidth * whole * by
    v.h = image.naturalHeight * whole * by
    v.wide = Math.min(v.w, room[0])
    v.high = Math.min(v.h, room[1])
    v.x = between(x, v.wide - v.w, 0)
    v.y = between(y, v.high - v.h, 0)
    canvas.style.width = v.wide + 'px'
    canvas.style.height = v.high + 'px'
    const w = Math.round(v.wide * devicePixelRatio), h = Math.round(v.high * devicePixelRatio)
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
    canvas.toggleAttribute('data-mark-close', by > 1)
    paint()
  }
  // What is under one point of the screen comes to another, `to` times whole. The canvas stands in the middle of its room.
  function bring(to: number, from: readonly [number, number], at: readonly [number, number] = from) {
    const r = canvas.getBoundingClientRect(), across = (from[0] - r.x - v.x) / v.w, down = (from[1] - r.y - v.y) / v.h, mid = [r.x + r.width / 2, r.y + r.height / 2]
    by = between(to, 1, Math.max(CLOSEST, start * 4))
    const w = image.naturalWidth * whole * by, h = image.naturalHeight * whole * by
    lay(at[0] - (mid[0] - Math.min(w, room[0]) / 2) - across * w, at[1] - (mid[1] - Math.min(h, room[1]) / 2) - down * h)
  }
  const sizes = new ResizeObserver(() => {
    const s = getComputedStyle(stage), was = v.w && whole * by, x = v.w ? (v.wide / 2 - v.x) / v.w : .5, y = v.h ? -v.y / v.h : 0
    room = [stage.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), stage.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)].map(n => Math.max(0, n))
    whole = Math.min(room[0] / image.naturalWidth, room[1] / image.naturalHeight, 1)
    start = tall && whole ? Math.max(1, Math.min(1, room[0] / image.naturalWidth) / whole) : 1
    // Closer than whole, it stays as large as it is when the keyboard of a phone takes room.
    by = !was ? start : by > 1 && whole ? between(was / whole, 1, Math.max(CLOSEST, start * 4)) : 1
    const w = image.naturalWidth * whole * by
    lay(Math.min(w, room[0]) / 2 - x * w, -y * image.naturalHeight * whole * by)
  })
  sizes.observe(stage)
  return { v, bring, by: () => by, move: (x: number, y: number) => lay(v.x + x, v.y + y), more: () => v.wide < v.w - 1 || v.high < v.h - 1,
    // All of it, and from there as it opened.
    whole() { by = by > 1 ? 1 : start; lay(0, 0) }, end: () => sizes.disconnect() }
}

// The picture and the pen on it. One finger, a pencil or the mouse draws, and `drew` is told of each line once it is drawn.
// Two fingers move it and bring it closer, as does a trackpad, and two taps show all of it again.
export function board(canvas: HTMLCanvasElement, image: HTMLImageElement, inks: Inks, lines: () => readonly Line[], drew: (line: Line) => void, moved: () => void) {
  const stage = canvas.parentElement!, layer = canvas.closest('dialog')!, pen = canvas.getContext('2d')!, touches = new Map<number, Touch>()
  let line: Line | undefined, by: number | undefined, moving = false, tapped: Touch & { at: number } | undefined
  function paint() {
    const { v } = seen
    if (!v.w) return
    pen.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0)
    pen.clearRect(0, 0, v.wide, v.high)
    pen.translate(v.x, v.y)
    pen.drawImage(image, 0, 0, v.w, v.h)
    draw(pen, line ? [...lines(), line] : lines(), v.w, v.h, inks, THIN)
  }
  const seen = sight(canvas, image, () => { paint(); moved() })
  const at = (ev: PointerEvent): Point => { const r = canvas.getBoundingClientRect(), { v } = seen; return [between((ev.clientX - r.x - v.x) / v.w, 0, 1), between((ev.clientY - r.y - v.y) / v.h, 0, 1)] }
  // The two fingers first down: the point between them, and how far apart they are.
  const two = () => { const [a, b] = [...touches.values()]; return { mid: [(a.x + b.x) / 2, (a.y + b.y) / 2] as const, far: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) } }

  layer.addEventListener('pointerdown', ev => {
    if (ev.button) return
    if (ev.pointerType === 'touch') {
      // A hand resting on it while the pencil draws.
      if (by !== undefined && !touches.has(by)) return
      // The first finger down is alone, whatever became of those before it.
      if (ev.isPrimary) { touches.clear(); moving = false }
      touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      // What the first finger drew on the way to this is no mark. None draws until all are up.
      if (touches.size > 1) { moving = true; by = line = tapped = undefined; return paint() }
    }
    if (by !== undefined || moving || ev.target !== canvas) return
    ev.preventDefault()
    // The keyboard of a phone goes, so there is room to draw.
    layer.focus()
    by = ev.pointerId
    canvas.setPointerCapture(by)
    line = { at: [at(ev)], wide: PEN / seen.v.w }
  })
  layer.addEventListener('pointermove', ev => {
    const finger = touches.get(ev.pointerId)
    if (moving && finger) {
      const was = touches.size > 1 ? two() : undefined
      finger.x = ev.clientX; finger.y = ev.clientY
      if (was) { const now = two(); seen.bring(seen.by() * now.far / was.far, was.mid, now.mid) }
      return
    }
    if (ev.pointerId !== by || !line) return
    const all = ev.getCoalescedEvents()
    line.at.push(...(all.length ? all : [ev]).map(at))
    paint()
  })
  // Two taps in one place, one soon after the other.
  function tap(ev: PointerEvent) {
    const now = { x: ev.clientX, y: ev.clientY, at: ev.timeStamp }
    const twice = !!tapped && now.at - tapped.at < 400 && Math.hypot(now.x - tapped.x, now.y - tapped.y) < 30
    tapped = twice ? undefined : now
    if (twice) seen.whole()
  }
  function over(ev: PointerEvent) {
    touches.delete(ev.pointerId)
    if (!touches.size) moving = false
    if (ev.pointerId !== by || !line) return
    const drawn = line, { v } = seen, far = Math.max(...drawn.at.map(([x, y]) => Math.hypot((x - drawn.at[0][0]) * v.w, (y - drawn.at[0][1]) * v.h)))
    by = line = undefined
    // A tap marks nothing, nor does what the system took over.
    if (ev.type === 'pointerup' && far >= 6) { tapped = undefined; return drew(drawn) }
    if (ev.type === 'pointerup') tap(ev)
    paint()
  }
  for (const end of ['pointerup', 'pointercancel'] as const) layer.addEventListener(end, over)
  // A trackpad's pinch comes as a wheel with Control held, and its two fingers move what is closer than whole.
  stage.addEventListener('wheel', ev => {
    ev.preventDefault()
    if (line) return
    const px = ev.deltaMode ? 16 : 1
    if (ev.ctrlKey) seen.bring(seen.by() * Math.exp(-between(ev.deltaY * px, -50, 50) / 100), [ev.clientX, ev.clientY])
    else if (seen.by() > 1) seen.move(-ev.deltaX * px, -ev.deltaY * px)
  }, { passive: false })
  // The same by keyboard: closer and back around the middle, all of it, and along it.
  function key(name: string): boolean {
    const near = name === '+' || name === '=' ? 1.5 : name === '-' ? 1 / 1.5 : 0, along = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[name]
    if (line || !near && !along && name !== '0') return false
    const r = canvas.getBoundingClientRect()
    if (near) seen.bring(seen.by() * near, [r.x + r.width / 2, r.y + r.height / 2])
    else if (along) seen.move(along[0], along[1])
    else seen.whole()
    return true
  }
  return { paint, key, more: seen.more, end: seen.end }
}
