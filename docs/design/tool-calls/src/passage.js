// The passage: a turn drawn as a course on a chart. The same turn always draws the same course.
//   The line goes on by one action at a time, and turns when First mate says it is on to something else.
//   Looking around is a sounding under the line, a change is a pennant on it, a command is a ring, wider the longer it took.
//   Crew leave on a line of their own and come back to it. The lantern is where First mate is now.
const PITCH = { read: 7, search: 8, web: 11, edit: 11, run: 13, marlotte: 11, crew: 16 }, TACK = 18, LANE = [56, 126, 164], TALL = 208, SMALL = 88
const svg = html => { const t = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); t.innerHTML = html; return t.firstElementChild }
const through = ps => ps.length < 2 ? '' : ps.reduce((d, [x, y], i) => i === 0 ? `M${x} ${y}` : i === ps.length - 1 ? d + `L${x} ${y}` : d + `Q${x} ${y} ${((x + ps[i + 1][0]) / 2).toFixed(1)} ${((y + ps[i + 1][1]) / 2).toFixed(1)}`, '')
// How much an action weighs on the chart: looking is light, changing is heavy, and a command weighs what it took.
const weigh = (c, secs) => ({ read: 1.5, search: 1.8, web: 2.2, edit: 3.4, marlotte: 2.8, crew: 3.2 })[c.kind] ?? 2.4 + Math.min(4.6, Math.sqrt(secs) * .5)
// Three ways to draw what the lantern leaves behind it. Each shape is drawn for a weight of 1.
const PATHS = {
  lights: c => '<circle class="halo" r="4.4"/><circle class="fill" r="1"/><path class="glint" d="M-1.5 3h3M-.8 4.3h1.6"/>',
  ribbon: c => '<circle class="fill" r="1.1"/>',
  stars: c => c.kind === 'edit' || c.kind === 'crew' || c.kind === 'marlotte' ? '<circle class="halo" r="4"/><path class="fill" d="M0-2.1Q.2-.2 2.1 0 .2.2 0 2.1-.2.2-2.1 0-.2-.2 0-2.1z"/>' : '<circle class="fill" r=".7"/>',
}
class Passage extends Trail {
  constructor(turn, card) {
    super(turn, card)
    this.path = PATHS[card.path] ? card.path : 'lights'; this.el.dataset.path = this.path
    this.el.toggleAttribute('data-trail'); this.el.setAttribute('data-course', '')
    this.el.innerHTML = `<svg aria-hidden="true"><defs><linearGradient id="wake" gradientUnits="userSpaceOnUse" y1="0" y2="0"><stop offset="0"/><stop offset="1"/></linearGradient><radialGradient id="halo"><stop offset="0" stop-opacity=".5"/><stop offset=".45" stop-opacity=".14"/><stop offset="1" stop-opacity="0"/></radialGradient></defs><g data-cam><path data-band data-wide/><path data-band/><path data-line/><g data-sails></g><g data-marks></g></g></svg><div data-legs></div><button type="button" tabindex="-1" data-here><i></i><span></span></button><div data-crews></div>`
    const q = s => this.el.querySelector(s)
    Object.assign(this, { cam: q('[data-cam]'), line: q('[data-line]'), bands: this.el.querySelectorAll('[data-band]'), grad: q('#wake'), lines: q('[data-sails]'), all: q('[data-marks]'), here: q('[data-here]'), lantern: q('[data-here] i'), say: q('[data-here] span'), crews: q('[data-crews]'), legs: q('[data-legs]'), z: turn.live ? 0 : 1, own: new Map(), names: new Map() })
  }
  near(e) {
    const box = this.el.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top; let best, d = 20
    for (const [id, p] of this.spots ?? []) { const k = Math.hypot(p.x - x, (p.y - y) * .6); if (k < d) { d = k; best = p.c } }
    return best
  }
  // Where each action is, before the chart is drawn near or far.
  plot() {
    const { turn } = this, all = turn.begun(), at = new Map(); let x = 14, y = 0, ch = all[0]?.ch, to = -1
    const legs = [{ ch, x }]
    for (const c of all) {
      if (c.ch !== ch) { ch = c.ch; to = -to; x += 16; legs.push({ ch, x }) }
      y += (to * TACK - y) * .17
      const toss = this.path === 'stars' ? (Math.imul(all.indexOf(c) + 7, 2654435761) >>> 0) / 2 ** 32 * 34 - 17 : 0
      const w = PITCH[c.kind] + (c.kind === 'crew' ? 0 : Math.min(26, Math.sqrt(turn.secs(c)) * 2.6))
      at.set(c, { x: x + w / 2, y: y + toss, from: x, to: x + w }); x += w
    }
    // A moment in the turn, as a place along the line: crew are placed by when they did things.
    const when = t => { let p = 14; for (const c of all) { if (c.at > t) break; const a = at.get(c), s = turn.secs(c); p = Math.max(p, c.kind === 'crew' || s <= 0 ? a.to : a.from + (a.to - a.from) * Math.min(1, (t - c.at) / s)) } return p }
    return { all, at, x, y, legs, when }
  }
  draw(first) {
    if (this.held && !first) return
    const { turn } = this, W = this.el.clientWidth || 720, p = this.plot(), z = this.z, mix = (a, b) => a + (b - a) * z
    if (!turn.live && z === 0 && !this.going && !first) this.back()
    const k = mix(1, Math.min(1, (W - 28) / p.x)), ky = mix(1, .6), lane = n => mix(LANE[n], [28, 60, 77][n]), head = p.x * k + (z ? 0 : 4)
    const cam = (1 - z) * Math.max(0, head - W * (W < 500 ? .34 : .54)), X = x => +(x * k).toFixed(1), Y = (y, n = 0) => +(lane(n) + y * ky).toFixed(1)
    const spots = this.spots = new Map(), live = turn.live && !z
    this.el.style.height = mix(TALL, p.all.some(c => c.kind === 'crew') ? SMALL : 56) + 'px'
    this.el.style.setProperty('--far', z); this.el.toggleAttribute('data-moved', cam > 0)
    this.cam.style.transform = `translate(${-cam.toFixed(1)}px, 0)`
    const d = this.path !== 'stars' ? '' : p.all.filter(c => !['read', 'search', 'web'].includes(c.kind)).map((c, i, all) => { const a = p.at.get(c); return (i && c.ch === all[i - 1].ch ? 'L' : 'M') + X(a.x) + ' ' + Y(a.y) }).join('')
    this.line.setAttribute('d', d); if (this.path === 'ribbon') this.bands.forEach((b, i) => b.setAttribute('d', this.ribbon(p, X, Y, mix, i ? 1 : 2.3)))
    this.grad.setAttribute('x1', head - 190); this.grad.setAttribute('x2', head)
    const put = (c, x, y, small) => {
      let m = this.marks.get(c.id); const s = turn.state(c)
      if (!m) { m = svg(`<g data-spot data-kind="${c.kind}"${small ? ' data-small' : ''}><g>${PATHS[this.path](c)}</g></g>`); m.call = c; this.marks.set(c.id, m); this.all.append(m) }
      m.setAttribute('transform', `translate(${x} ${y})`); spots.set(c.id, { x: x - cam, y, c })
const w = weigh(c, turn.secs(c)) * (small ? .75 : 1) * mix(1, .72), warm = live ? Math.max(0, 1 - (head - x) / 230) : 0
      m.firstElementChild.setAttribute('transform', `scale(${w.toFixed(2)})`); if (m.warm !== warm) { m.warm = warm; m.style.setProperty('--warm', (warm * 100).toFixed(0) + '%'); m.style.setProperty('--glow', warm.toFixed(2)) }
      if (s === 'fail') m.toggleAttribute('data-mended', mended(turn, c))
      if (m.dataset.is !== s) { const was = m.dataset.is; m.dataset.is = s; if (!first && !on(s) && (was || turn.live)) { m.setAttribute('data-cools', ''); setTimeout(() => m.removeAttribute('data-cools'), 2000) } }
    }
    for (const c of p.all) { const a = p.at.get(c); put(c, X(a.x), Y(a.y)) }
    // Crew, and crew inside crew.
    const under = [], sail = (c, x0, y0, n) => {
      const going = turn.state(c) === 'run', end = going ? p.x + 4 : p.when(c.at + turn.secs(c)), y = Y(0, n), x1 = Math.max(X(end), x0 + 30 * k), turnIn = Math.min(26 * mix(1, .4), (x1 - x0) / 2)
      const down = `M${x0} ${y0}C${x0 + turnIn * .6} ${y0} ${x0 + turnIn * .4} ${y} ${x0 + turnIn} ${y}`
      const back = p.all.findLast(o => p.at.get(o).x <= end), yb = n > 1 ? Y(0, n - 1) : Y(back ? p.at.get(back).y : p.y)
      let l = this.own.get(c.id); if (!l) { l = svg('<path data-crewline/>'); this.own.set(c.id, l); this.lines.append(l) }
      l.setAttribute('d', going ? down + `L${x1} ${y}` : down + `L${x1 - turnIn} ${y}C${x1 - turnIn * .4} ${y} ${x1 - turnIn * .6} ${yb} ${x1} ${yb}`); l.dataset.is = turn.state(c)
      if (going) under.push({ c, x: x1 - cam, y })
      for (const x of turn.begun(c)) { const px = Math.max(x0 + turnIn + 2, Math.min(X(p.when(x.at)), going ? x1 - 12 : x1 - turnIn)); put(x, px, y, true); if (x.kind === 'crew') sail(x, px, y, Math.min(2, n + 1)) }
    }
    for (const c of p.all) if (c.kind === 'crew') { const a = p.at.get(c); sail(c, X(a.x), Y(a.y), 1) }
    this.label(p, under, head - cam, Y(p.y), W, first)
    // The names of the legs already sailed, where there is room to read them whole.
    p.legs.forEach((g, i) => {
      let el = this.names.get(g.ch); const next = p.legs[i + 1], said = turn.chapters.find(c => c.n === g.ch)?.said
      if (!el) { el = $(`<span>${esc(said || '')}</span>`); this.names.set(g.ch, el); this.legs.append(el) }
      if (!next || z) { el.hidden = true; return }
      const l = X(g.x) - cam, w = X(next.x) - X(g.x) - 14; el.hidden = false; el.style.width = w + 'px'; el.style.transform = `translateX(${l.toFixed(1)}px)`
      if (el.w !== w) { el.w = w; el.toggleAttribute('data-tight', w < 90 || el.scrollHeight > 20) }
    })
    this.el.setAttribute('aria-valuemax', p.all.length); if (!this.at) { this.el.setAttribute('aria-valuenow', p.all.length); this.el.setAttribute('aria-valuetext', some(p.all.length, 'action')) }
  }
  // One band, as thick as the work was heavy.
  ribbon(p, X, Y, mix, wide) {
    const up = [[X(4), Y(0)]], down = [[X(4), Y(0)]]; let h = 1
    for (const c of p.all) { const a = p.at.get(c); h += (weigh(c, this.turn.secs(c)) * 1.8 - h) * .42; const t = h * wide * mix(1, .75); up.push([X(a.x), +(Y(a.y) - t).toFixed(1)]); down.push([X(a.x), +(Y(a.y) + t).toFixed(1)]) }
    up.push([X(p.x), Y(p.y) - 1.5]); down.push([X(p.x), Y(p.y) + 1.5])
    return through(up) + through(down.reverse()).replace('M', 'L') + 'z'
  }
  label(p, under, x, y, W, first) {
    const { turn, here } = this, ask = turn.asking, now = ask ?? p.all.findLast(c => turn.state(c) === 'run' && c.kind !== 'crew') ?? p.all.findLast(c => c.kind !== 'crew')
    here.hidden = !turn.live; if (first) here.style.transition = 'none'
    here.style.transform = `translate(${(x - 6).toFixed(1)}px, ${(y - 16).toFixed(1)}px)`; here.style.maxWidth = W - x + 6 + 'px'
    if (first) { here.offsetWidth; here.style.transition = '' }
    if (now) {
      const s = turn.state(now), lamp = ask ? 'wait' : s === 'run' ? LAMP[now.kind] : 'think'; here.call = now; here.dataset.do = 'go'
      if (this.lamp !== lamp) { this.lamp = lamp; this.lantern.innerHTML = lampHTML(lamp); lampsIn(this.lantern) }
      const html = `<b>${words(now, s)}</b><small>${ask ? 'Waiting on you' : took(turn.secs(now))}</small>`
      if (this.html !== html) { this.html = html; this.say.innerHTML = html }
      here.toggleAttribute('data-asks', !!ask)
    }
    const ids = new Set(under.map(u => u.c.id)); for (const b of [...this.crews.children]) if (!ids.has(b.dataset.on)) b.remove()
    for (const u of under) {
      let b = [...this.crews.children].find(e => e.dataset.on === u.c.id)
      if (!b) { b = $(`<button type="button" tabindex="-1" data-do="go" data-on="${u.c.id}">${face(u.c.who)}<span></span></button>`); b.call = u.c; this.crews.append(b) }
      const its = turn.begun(u.c).findLast(c => c.kind !== 'crew'), html = `<b>${u.c.name}</b> ${its ? words(its, turn.state(its)) : esc(u.c.of)}`
      if (b.html !== html) { b.html = html; b.lastElementChild.innerHTML = html }
      b.style.transform = `translate(${(u.x - 4).toFixed(1)}px, ${u.y - 14}px)`; b.style.maxWidth = W - u.x + 4 + 'px'
    }
  }
  // The turn is over: the chart draws back until the whole passage is in sight.
  back() {
    if (calm()) { this.z = 1; return this.draw(true) }
    this.going = true; const t0 = performance.now(), go = t => { const u = Math.min(1, Math.max(0, (t - t0) / 900)); this.z = u < .5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2; this.draw(true); if (u < 1) requestAnimationFrame(go); else this.going = false }
    requestAnimationFrame(go)
  }
  fit() { if (this.cam && this.el.clientWidth) this.draw(true) }
}
