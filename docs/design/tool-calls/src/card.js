// The work card: what First mate is doing now in one steady place, a trail with a mark for every call, and everything
// it did behind one press, under the words First mate said when it began on it.
const $ = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild }
const icon = name => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]}</svg>`
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const some = (n, one, more = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const took = s => s < 1 ? '' : s < 60 ? `${Math.floor(s)} s` : clock(s)
const calm = () => document.documentElement.dataset.reduce === 'on' || matchMedia('(prefers-reduced-motion: reduce)').matches
const EASE = 'cubic-bezier(.2, 0, 0, 1)'
const FEW = 3

// ---- What a call says of itself
const ICON = { read: 'file', search: 'search', web: 'link', edit: 'pen', run: 'terminal', marlotte: 'voyage' }
const LAMP = { read: 'read', search: 'read', web: 'read', edit: 'write', run: 'run', marlotte: 'think', crew: 'hand' }
const on = s => s === 'run' || s === 'wait'
const face = who => `<img data-face alt="" src="${FACES[who]}">`
const lampHTML = state => `<span data-lamp="${state}" aria-hidden="true">${lampArt(state, 'nautical')}</span>`
const subject = c => c.code ? `<code>${esc(c.of)}</code>` : esc(c.of)
function words(c, s) {
  if (c.kind === 'crew') return on(s) ? `${c.name}: ${esc(c.of)}` : `${c.name} ${s === 'ok' ? 'finished' : 'was on'}: ${esc(c.of)}`
  const [doing, did] = c.say
  if (c.kind === 'run') return (s === 'unknown' ? 'May have run: ' : s === 'refused' ? 'Wanted to: ' : '') + esc(c.of)
  if (s === 'unknown') return `May have ${{ read: 'read', search: 'searched for', web: 'opened', edit: 'edited' }[c.kind] ?? 'done'} ${subject(c)}`
  if (s === 'fail' && c.kind === 'edit') return `Didn’t edit ${subject(c)}`
  if (s === 'refused') return `Wanted to ${{ read: 'read', search: 'search for', web: 'open', edit: 'edit' }[c.kind] ?? 'do'} ${subject(c)}`
  return [on(s) || s === 'cut' ? doing : did, subject(c)].join(' ').trim()
}
const plain = (c, s) => words(c, s).replace(/<[^>]+>/g, '').replaceAll('&lt;', '<').replaceAll('&quot;', '"').replaceAll('&amp;', '&')
const SAID = { fail: 'Didn’t work', refused: 'Not allowed', cut: 'Cut off', unknown: 'Can’t tell if it finished', wait: 'Waiting on you' }
const sum = (d, sign) => d.filter(l => l[0] === sign).length
const delta = c => c.diff ? `<small data-delta>+${sum(c.diff, '+')} −${sum(c.diff, '-')}</small>` : ''
const mark = (c, s) => s === 'fail' ? icon('refused') : s === 'refused' ? icon('blocked') : s === 'unknown' ? icon('unknown') : s === 'cut' ? icon('stop') : c.kind === 'crew' ? face(c.who) : icon(ICON[c.kind])
const line = (c, s, secs) => `<i data-mark>${mark(c, s)}</i><span data-words title="${esc(plain(c, s))}">${words(c, s)}</span>${s === 'ok' ? delta(c) : ''}${SAID[s] && !(s === 'fail' && c.kind === 'edit') ? `<small data-say="${s}">${SAID[s]}</small>` : ''}<time>${took(secs)}</time>`

// ---- One run of a turn, at a moment
class Turn {
  constructor(plan, { small } = {}) { Object.assign(this, plan, { t: 0, over: '', allowed: false, small }) }
  all(c = this) { return c.calls.flatMap(x => x.calls ? [x, ...this.all(x)] : [x]) }
  begun(c = this) { return c.calls.filter(x => x.at <= this.t).sort((a, b) => a.at - b.at) }
  state(c) {
    if (c.refused || c.denied) return 'refused'
    if (c.asks && !this.allowed && this.t >= c.at) return this.over ? 'refused' : 'wait'
    if (this.t < c.to) return this.over === 'stopped' ? 'cut' : this.over === 'lost' ? 'unknown' : 'run'
    return c.fails ? 'fail' : 'ok'
  }
  secs(c) { return c.refused || c.denied ? 0 : Math.max(0, Math.min(this.t, c.to) - c.at) }
  get asking() { return !this.over && this.calls.find(c => c.asks && !this.allowed && !c.denied && this.t >= c.at) }
  get live() { return !this.over && this.t < this.to }
  // What he said no to never ran, and neither did what needed it.
  deny() {
    const c = this.asking, gone = this.calls.filter(x => x.ch === c.ch && x.at > c.at), next = this.chapters[c.ch + 1], by = next.at - c.at - 3
    c.denied = true; this.calls = this.calls.filter(x => !gone.includes(x))
    for (const x of this.calls) if (x.at > c.at) { x.at -= by; x.to -= by }
    for (const h of this.chapters) if (h.at > c.at) h.at -= by
    this.to -= by
  }
}
const same = c => c.kind + ' ' + c.of
// What failed and was never done after.
const unmended = (turn, calls) => calls.filter(c => turn.state(c) === 'fail' && !mended(turn, c))

const mended = (turn, c) => turn.state(c) === 'fail' && turn.begun().some(x => x.at > c.at && same(x) === same(c) && turn.state(x) === 'ok')

// ---- What is behind a call
const pre = (label, text, more = '') => `<p>${label}</p><pre tabindex="0"${more}>${text}</pre>`
const outLines = o => [...Array.from({ length: o.n }, (_, i) => o.line(i)), ...o.end]
function output(c) {
  const n = c.out.n + c.out.end.length, end = outLines({ ...c.out, n: Math.min(c.out.n, 3), line: i => c.out.line(c.out.n - 3 + i) })
  return n <= 12 ? pre('Output', esc(outLines(c.out).join('\n'))) : `<div data-out><p>The end of the output</p><pre tabindex="0">${esc(end.join('\n'))}</pre><button type="button" data-do="whole" data-id="${c.id}">Show all ${some(n, 'line')}</button></div>`
}
const diffHTML = d => `<pre tabindex="0" data-diff>${d.filter(l => !l.startsWith('@@')).map(l => `<span${l[0] === '+' ? ' data-add' : l[0] === '-' ? ' data-del' : ''}>${esc(l) || ' '}</span>`).join('')}</pre>`
function behind(turn, c) {
  const s = turn.state(c)
  const why = c.refused ? `<p>You said no: “${esc(c.refused)}”</p>` : s === 'unknown' ? '<p>Marlotte closed before this said how it ended. Nothing was run again.</p>' : s === 'cut' ? '<p>You stopped it before it ended.</p>' : ''
  if (c.kind === 'run') return why + pre('Command', esc(c.cmd)) + (c.out && (s === 'ok' || s === 'fail') ? output(c) : '')
  if (c.kind === 'edit') return why + diffHTML(c.diff)
  if (c.kind === 'search') return why + `<ul>${c.files.map(f => `<li><code>${esc(f)}</code></li>`).join('')}</ul>`
  if (c.kind === 'web') return why + (c.title ? `<p><b>${esc(c.title)}</b></p>` : '') + `<p>${esc(c.text)}</p>`
  if (c.kind === 'read') return why + `<p>${c.lines ? some(c.lines, 'line') : 'A picture'}</p>`
  return why
}
// A stretch of looking around is one line. What changed something, or didn't work, always has its own.
function runs(turn, calls) {
  const out = []
  for (const c of calls) {
    const quiet = (c.kind === 'read' || c.kind === 'search') && turn.state(c) === 'ok', last = out.at(-1)
    if (quiet && last?.quiet) last.calls.push(c); else out.push({ quiet, calls: [c] })
  }
  return out.flatMap(r => r.quiet && r.calls.length < FEW ? r.calls.map(c => ({ calls: [c] })) : [r])
}
const times = n => n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times'
function looked(calls) {
  const reads = calls.filter(c => c.kind === 'read'), n = new Set(reads.map(c => c.of)).size, finds = calls.length - reads.length
  return [reads.length ? `Read ${some(n, 'file')}` : '', finds ? `${reads.length ? 'searched' : 'Searched'} ${times(finds)}` : ''].filter(Boolean).join(', ')
}
const KINDS = [['run', n => `Ran ${some(n, 'command')}`], ['edit', (n, of) => `Changed ${some(of, 'file')}`], ['read', (n, of) => `Read ${some(of, 'file')}`], ['search', n => `Searched ${times(n)}`], ['web', n => `Opened ${some(n, 'web page')}`], ['crew', () => 'Handed work to the crew'], ['marlotte', n => `Used Marlotte ${times(n)}`]]
function troubles(turn, calls) {
  const n = k => calls.filter(c => turn.state(c) === k).length, m = calls.filter(c => mended(turn, c)).length, f = n('fail') - m, r = n('refused'), u = n('unknown')
  return (f ? `<small data-say="fail">${f} failed</small>` : '') + (m ? `<small>${m} failed, then worked</small>` : '') + (r ? `<small data-say="refused">${r} not allowed</small>` : '') + (u ? `<small data-say="unknown">${u} unknown</small>` : '')
}

// ---- The trail: one mark for each call, in the order they began. Longer calls are wider. Nothing stands for what is to come.
const size = s => 2.5 + Math.min(20, Math.sqrt(s) * 1.7)
const FIT = [1, .85, .7, .6, .5, .42, .35, .28]
class Trail {
  constructor(turn, card) {
    this.turn = turn; this.card = card; this.marks = new Map(); this.at = undefined
    this.el = $('<div data-trail tabindex="0" role="slider" aria-label="Actions in order" aria-valuemin="1"></div>')
    const which = e => { const m = e.target.closest('[data-call]'); if (m) return m.call; let best, d = 9; for (const x of this.el.children) { const r = x.getBoundingClientRect(), k = Math.abs(e.clientX - (r.left + r.right) / 2); if (k < d) { d = k; best = x.call } } return best }
    this.el.addEventListener('pointermove', e => { this.held = true; this.point(which(e)) })
    this.el.addEventListener('pointerleave', () => { this.held = false; this.point(); this.draw() })
    this.el.addEventListener('click', e => { const c = which(e); if (c) card.go(c) })
    this.el.addEventListener('keydown', e => {
      const all = turn.begun(), i = all.indexOf(this.at), to = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i < 0 ? all.length - 1 : i - 1, ArrowDown: i < 0 ? all.length - 1 : i - 1, Home: 0, End: all.length - 1 }[e.key]
      if (to !== undefined) { e.preventDefault(); this.point(all[Math.max(0, Math.min(all.length - 1, to))]) }
      else if ((e.key === 'Enter' || e.key === ' ') && this.at) { e.preventDefault(); card.go(this.at) }
      else if (e.key === 'Escape') this.point()
    })
    this.el.addEventListener('blur', () => this.point())
    new ResizeObserver(() => this.fit()).observe(this.el)
  }
  point(c) {
    if (this.at === c) return
    this.at = c
    for (const [id, m] of this.marks) m.toggleAttribute('data-at', id === c?.id)
    this.card.count()
    if (c) { this.el.setAttribute('aria-valuenow', this.turn.begun().indexOf(c) + 1); this.el.setAttribute('aria-valuetext', this.card.told(c)) }
  }
  light(calls) { for (const [id, m] of this.marks) m.toggleAttribute('data-dim', !!calls && !calls.some(c => c.id === id)) }
  draw(first) {
    if (this.held && !first) return
    let ch = -1
    const all = this.turn.begun()
    for (const c of all) {
      let m = this.marks.get(c.id)
      const s = this.turn.state(c)
      if (!m) { m = $(`<i data-call data-kind="${c.kind}"></i>`); m.call = c; if (c.ch !== ch && ch >= 0) m.setAttribute('data-next', ''); this.marks.set(c.id, m); this.el.append(m) }
      ch = c.ch
      const w = size(this.turn.secs(c))
      if (m.w !== w) { m.w = w; m.style.setProperty('--w', w.toFixed(1)) }
      if (s === 'fail') m.toggleAttribute('data-mended', mended(this.turn, c))
      if (m.dataset.is !== s) { const was = m.dataset.is; m.dataset.is = s; if (!first && s !== 'run' && s !== 'wait' && (was || this.turn.live)) { m.setAttribute('data-cools', ''); setTimeout(() => m.removeAttribute('data-cools'), 2000) } }
    }
    this.el.setAttribute('aria-valuemax', all.length); if (!this.at) { this.el.setAttribute('aria-valuenow', all.length); this.el.setAttribute('aria-valuetext', some(all.length, 'action')) }
    this.fit()
  }
  fit() {
    const room = this.el.clientWidth; if (!room) return
    let marks = 0, gaps = 0
    for (const m of this.marks.values()) { marks += m.w; gaps += m.hasAttribute('data-next') ? 7 : 1.5 }
    const k = FIT.find(k => (marks + gaps) * k <= room) ?? room / (marks + gaps)
    if (k !== this.k) { this.k = k; this.el.style.setProperty('--k', k) }
  }
}

// ---- The card
class Card {
  constructor(turn, { by = 'said' } = {}) {
    this.turn = turn; this.by = by; this.open = new Set(); this.rows = new Map(); this.told_ = 0
    this.el = $(`<section data-card aria-label="What First mate did"><div data-now><header><i data-light></i><strong></strong><time></time></header><div data-stage><ol data-log></ol><ul data-beside></ul></div></div>
      <button type="button" data-sum data-do="card" aria-expanded="false"><span></span>${icon('chev')}</button><div data-list hidden></div><div data-after></div><p class="hidden" role="status"></p></section>`)
    const q = s => this.el.querySelector(s)
    Object.assign(this, { now: q('[data-now]'), light: q('[data-light]'), head: q('strong'), time: q('header time'), stage: q('[data-stage]'), log: q('[data-log]'), beside: q('[data-beside]'), sum: q('[data-sum]'), list: q('[data-list]'), after: q('[data-after]'), status: q('[role=status]') })
    this.trail = new Trail(turn, this); this.sum.after(this.trail.el)
    this.el.addEventListener('click', e => this.press(e))
    this.el.addEventListener('pointerover', e => { const g = e.target.closest('[data-group]'); if (g !== this.over) { this.over = g; this.trail.light(g?.calls) } })
    this.el.addEventListener('pointerleave', () => { this.over = undefined; this.trail.light(); if (this.wants) this.update() })
  }
  told(c) { const s = this.turn.state(c), t = took(this.turn.secs(c)); return [plain(c, s), SAID[s] && (mended(this.turn, c) ? 'Didn’t work, then did' : SAID[s]), t].filter(Boolean).join(' · ') }
  count() {
    const { turn } = this, n = turn.begun().length, at = this.trail.at
    const say = at ? this.told(at) : turn.live || !this.done ? some(n, 'action') : `${turn.over === 'stopped' ? 'Stopped after' : turn.over === 'lost' ? 'Cut off after' : 'Worked for'} ${clock(turn.t)} · ${some(n, 'action')}`
    const span = this.sum.firstElementChild
    if (span.textContent !== say) span.textContent = say
  }
  update(first = false) {
    const { turn } = this, calls = turn.begun(), last = calls.at(-1), ask = turn.asking
    if (!turn.live) {
      // It settles when nobody is pointing at it.
      if (!this.done && !first && this.el.matches(':hover')) { this.wants = true; this.trail.draw(); this.freeze(calls); return }
      return this.settle(first)
    }
    const ch = turn.chapters.findLast(c => c.at <= turn.t) ?? turn.chapters[0]
    if (this.ch !== ch) {
      this.ch = ch; this.head.textContent = this.head.title = this.status.textContent = ch.said || 'Working'
      if (!first && !calm()) this.head.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: EASE })
    }
    const now = ask ?? calls.findLast(c => turn.state(c) === 'run' && c.kind !== 'crew'), lamp = ask ? 'wait' : now ? LAMP[now.kind] : 'think'
    if (this.lamp !== lamp) { this.lamp = lamp; this.light.innerHTML = lampHTML(lamp); lampsIn(this.light) }
    this.time.textContent = ask ? 'Waiting on you' : clock(turn.t)
    this.el.toggleAttribute('data-asks', !!ask)
    this.side(calls); this.logs(calls, first); this.trail.draw(first); this.count()
    if (this.open.has('card')) this.groups()
  }
  // Crew at work, and anything that has outlasted what began after it, keep a place of their own at the foot.
  side(calls) {
    const { turn } = this, long = calls.filter((c, i) => turn.state(c) === 'run' && (c.kind === 'crew' || calls.length - i > 4)), rows = []
    const add = (c, deep) => {
      if (c.kind !== 'crew') return rows.push({ c, deep, html: line(c, 'run', turn.secs(c)) })
      const mine = turn.begun(c), its = mine.findLast(x => turn.state(x) === 'run') ?? mine.at(-1), inner = mine.filter(x => x.kind === 'crew' && turn.state(x) === 'run')
      rows.push({ c, deep, html: `<i data-mark>${face(c.who)}</i><span data-words title="${esc(c.of)}"><b>${c.name}</b> ${its ? words(its.kind === 'crew' ? c : its, its.kind === 'crew' ? 'wait' : turn.state(its)).replace(c.name + ': ', '') : esc(c.of)}</span>${mine.length ? `<small>${some(mine.length, 'action')}</small>` : ''}<time>${took(turn.secs(c))}</time>` })
      for (const x of inner) add(x, deep + 1)
    }
    long.forEach(c => add(c, 0))
    this.pinned = new Set(long)
    const show = rows.length > 3 ? rows.slice(0, 2) : rows
    const html = show.map(r => `<li${r.deep ? ` data-deep` : ''}>${r.html}</li>`).join('') + (rows.length > 3 ? `<li><i data-mark></i><span data-words>${rows.length - 2} more under way</span></li>` : '')
    if (this.sideHTML !== html) { this.sideHTML = html; this.beside.innerHTML = html }
  }
  logs(calls, first) {
    const { turn, log } = this, mine = calls.filter(c => !this.pinned.has(c) && c.kind !== 'crew'), show = mine.slice(-7), before = new Map([...log.children].map(x => [x, x.offsetTop]))
    let moved = false
    for (const [id, r] of this.rows) if (!show.some(c => c.id === id)) { r.remove(); this.rows.delete(id); moved = true }
    for (const c of show) {
      let r = this.rows.get(c.id)
      const s = turn.state(c), secs = turn.secs(c), key = s + took(secs)
      if (!r) { r = $('<li><p></p></li>'); this.rows.set(c.id, r); log.append(r); moved = true }
      if (r.key !== key) { r.key = key; r.dataset.is = s; r.firstElementChild.innerHTML = line(c, s, secs) }
      const peek = c === show.at(-1) ? this.peek(c, s) : ''
      if (r.peek !== peek) { r.peek = peek; const had = r.children[1]; if (!peek) { had?.remove(); moved = true } else if (had) { had.outerHTML = peek } else { r.insertAdjacentHTML('beforeend', peek); moved = true } }
    }
    if (!moved || first || calm()) return
    for (const r of log.children) {
      const was = before.get(r)
      if (was === undefined) r.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: EASE })
      else if (was !== r.offsetTop) r.animate([{ transform: `translateY(${was - r.offsetTop}px)` }, { transform: 'none' }], { duration: 220, easing: EASE })
    }
  }
  // Under the newest call, what it is about: the command, then the end of what it printed; the change; what was found.
  peek(c, s) {
    if (c.kind === 'run') return `<pre data-peek>${esc(c.out && (s === 'ok' || s === 'fail') ? c.out.end.filter(Boolean).slice(-3).join('\n') : c.cmd)}</pre>`
    if (c.kind === 'edit') return diffHTML(c.diff.filter(l => '+-'.includes(l[0])).slice(0, 3)).replace('tabindex="0"', 'data-peek')
    if (c.kind === 'search' && s === 'ok') return `<pre data-peek>${esc(c.files.slice(0, c.files.length > 3 ? 2 : 3).join('\n') + (c.files.length > 3 ? `\nand ${c.files.length - 2} more` : ''))}</pre>`
    if (c.kind === 'web' && s !== 'run') return `<p data-peek>${esc(c.title ? c.title + '. ' : '')}${esc(c.text)}</p>`
    return ''
  }
  freeze(calls) { for (const c of calls) { const r = this.rows.get(c.id); if (r) r.firstElementChild.innerHTML = line(c, this.turn.state(c), this.turn.secs(c)) } }
  settle(first) {
    if (this.done) return
    this.done = true; this.wants = false
    const { turn, now, el } = this, calls = turn.begun(), h = now.offsetHeight
    el.removeAttribute('data-asks'); el.setAttribute('data-done', ''); this.trail.held = false; this.trail.draw(first); this.count()
    this.status.textContent = this.sum.textContent
    const end = () => { now.hidden = true }
    if (first || calm() || !h) end(); else now.animate([{ height: h + 'px', opacity: 1 }, { height: 0, opacity: 0 }], { duration: 280, easing: EASE }).onfinish = end
    if (this.open.has('card')) this.groups()
    this.said()
  }
  // Beside the count: what failed and was never put right, what isn't known, and which files aren't as they were.
  said() {
    const { turn } = this, calls = turn.begun(), bad = [...unmended(turn, calls), ...calls.filter(c => turn.state(c) === 'unknown' || turn.state(c) === 'refused')]
    const changed = calls.filter(c => c.kind === 'edit' && turn.state(c) === 'ok'), files = new Set(changed.map(c => c.of)).size
    this.after.replaceChildren()
    if (this.open.has('card')) return
    this.after.append(...bad.map(c => this.call(c, 'after')))
    if (files) {
      const g = $(`<div data-item><button type="button" data-row data-do="fold" data-key="files" aria-expanded="false"><i data-mark>${icon('pen')}</i><span data-words>Changed ${some(files, 'file')}</span><small data-delta>+${changed.reduce((n, c) => n + sum(c.diff, '+'), 0)} −${changed.reduce((n, c) => n + sum(c.diff, '-'), 0)}</small>${icon('chev')}</button></div>`)
      g.fill = () => changed.map(c => this.call(c, 'files')); this.after.append(g)
    }
  }
  // ---- Everything, in groups
  parts() {
    const { turn } = this, calls = turn.begun()
    // With no words of First mate's to go by, the kinds are all there is.
    if (this.by === 'kind' || !turn.chapters.some(c => c.said)) return KINDS.map(([k, say]) => { const its = calls.filter(c => c.kind === k); return { key: k, words: its.length ? say(its.length, new Set(its.map(c => c.of)).size) : '', calls: its } }).filter(p => p.calls.length)
    return turn.chapters.filter(c => c.at <= turn.t).map(c => ({ key: 'ch' + c.n, words: c.said, calls: calls.filter(x => x.ch === c.n) })).filter(p => p.calls.length)
  }
  groups() {
    this.shown ??= new Map()
    for (const p of this.parts()) {
      let g = this.shown.get(p.key)
      const s = this.turn, t0 = Math.min(...p.calls.map(c => c.at)), t1 = Math.max(...p.calls.filter(c => c.kind !== 'crew').map(c => Math.min(c.to, s.t)), t0), working = s.live && p.calls.some(c => on(s.state(c)))
      if (!g) { g = $(`<div data-item data-group><button type="button" data-row data-do="fold" data-key="${p.key}" aria-expanded="false"></button></div>`); this.shown.set(p.key, g); this.list.append(g) }
      g.calls = p.calls
      const html = `<span data-words>${esc(p.words)}</span>${troubles(s, p.calls)}<small>${some(p.calls.length, 'action')}</small><time>${this.by === 'said' ? took(t1 - t0) : ''}</time>${icon('chev')}`
      if (g.html !== html) { g.html = html; g.firstElementChild.innerHTML = html }
      // Looking around is gathered into one line only once that part is over, so nothing being read is taken away.
      g.fill = () => { g.whole = !working && !(s.live && p.key === 'ch' + this.ch?.n); return (g.whole ? runs(s, g.calls) : g.calls.map(c => ({ calls: [c] }))).map(r => r.calls.length > 1 ? this.run(r.calls) : this.call(r.calls[0], p.key)) }
      if (g.children[1] && !g.whole) this.grow(g, p.key)
    }
  }
  // A group that is open while it goes on gets each new call at its end.
  grow(g, key) {
    const body = g.children[1]
    g.calls.forEach(c => {
      const was = body.querySelector(`[data-item="${c.id}"]`), s = this.turn.state(c), sign = s + took(this.turn.secs(c))
      if (!was) body.append(this.call(c, key)); else if (was.sign !== sign) { was.sign = sign; was.firstElementChild.innerHTML = this.row(c) }
    })
  }
  row(c) { const s = this.turn.state(c); return line(c, s, this.turn.secs(c)) + (c.kind === 'marlotte' ? '' : icon('chev')) }
  call(c, key) {
    const s = this.turn.state(c), has = c.kind !== 'marlotte'
    const el = $(`<div data-item="${c.id}" data-is="${s}"><${has ? `button type="button" data-do="fold" data-key="${key}/${c.id}" aria-expanded="false"` : 'div'} data-row>${this.row(c)}</${has ? 'button' : 'div'}></div>`)
    el.sign = s + took(this.turn.secs(c))
    el.fill = () => c.kind === 'crew' ? this.crew(c, key) : [$(`<div data-behind>${behind(this.turn, c)}</div>`)]
    return el
  }
  run(calls) {
    const key = 'run' + calls[0].id
    const el = $(`<div data-item data-run><button type="button" data-row data-do="fold" data-key="${key}" aria-expanded="false"><i data-mark>${icon('file')}</i><span data-words>${looked(calls)}</span>${icon('chev')}</button></div>`)
    el.fill = () => calls.map(c => this.call(c, key)); el.has = new Set(calls.map(c => c.id))
    return el
  }
  // What a crew member was asked, everything they did in the same groups, and what they answered.
  crew(c, key) {
    const { turn } = this, mine = turn.begun(c), out = [$(`<div data-behind><p>Asked</p><p data-quote>${esc(c.asked)}</p></div>`)]
    for (const h of c.chapters.filter(h => h.at <= turn.t)) {
      const its = mine.filter(x => x.ch === h.n); if (!its.length) continue
      const g = $(`<div data-item><button type="button" data-row data-do="fold" data-key="${key}/${c.id}/${h.n}" aria-expanded="false"><span data-words>${esc(h.said)}</span>${troubles(turn, its)}<small>${some(its.length, 'action')}</small>${icon('chev')}</button></div>`)
      g.fill = () => runs(turn, its).map(r => r.calls.length > 1 ? this.run(r.calls) : this.call(r.calls[0], key + c.id)); out.push(g)
    }
    if (turn.state(c) === 'ok') out.push($(`<div data-behind><p>${c.name} answered</p><p data-quote>${esc(c.answer)}</p></div>`))
    return out
  }
  // ---- Presses
  fold(item, to, quick) {
    const row = item.firstElementChild, has = item.children[1], open = row.getAttribute('aria-expanded') === 'true'
    if (open === to) return
    row.setAttribute('aria-expanded', to)
    if (to) { has?.remove(); const b = $('<div data-body></div>'); b.append(...item.fill()); item.append(b); swing(b, true, quick) }
    else swing(has, false, quick, () => has.remove())
  }
  whole(to, quick) {
    if (to === this.open.has('card')) return
    this.sum.setAttribute('aria-expanded', to)
    if (to) { this.open.add('card'); this.list.replaceChildren(); this.shown = undefined; this.list.hidden = false; this.groups(); if (this.done) this.said(); swing(this.list, true, quick) }
    else { this.open.delete('card'); swing(this.list, false, quick, () => { this.list.hidden = true; this.list.replaceChildren() }); if (this.done) this.said() }
    this.reading?.()
  }
  press(e) {
    const b = e.target.closest('[data-do]'); if (!b) return
    this.reading?.()
    if (b.dataset.do === 'card') this.whole(!this.open.has('card'))
    if (b.dataset.do === 'fold') this.fold(b.parentElement, b.getAttribute('aria-expanded') !== 'true')
    if (b.dataset.do === 'whole') showAll(this.turn, b)
  }
  // From a mark straight to its call.
  go(c) {
    this.whole(true, true)
    const g = [...this.shown.values()].find(g => g.calls.includes(c)); if (!g) return
    this.fold(g, true, true)
    let item = g.querySelector(`[data-item="${c.id}"]`)
    if (!item) { const r = [...g.querySelectorAll('[data-run]')].find(r => r.has.has(c.id)); this.fold(r, true, true); item = r.querySelector(`[data-item="${c.id}"]`) }
    if (c.kind !== 'marlotte') this.fold(item, true, true)
    item.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' })
    item.firstElementChild.focus?.({ preventScroll: true })
    this.el.querySelector('[data-found]')?.removeAttribute('data-found'); item.setAttribute('data-found', '')
  }
  regroup(by) { this.by = by; if (this.open.has('card')) { this.list.replaceChildren(); this.shown = undefined; this.groups() } }
}
function showAll(turn, b) {
  const c = turn.all().find(c => c.id === b.dataset.id), box = b.closest('[data-out]'), n = c.out.n + c.out.end.length
  box.innerHTML = `<p>${some(n, 'line')}</p><pre tabindex="0" data-long>${esc(outLines(c.out).join('\n'))}</pre>`
  const p = box.lastElementChild; p.scrollTop = p.scrollHeight; p.focus({ preventScroll: true })
}
function swing(el, to, quick, then) {
  if (quick || calm()) return then?.()
  const h = el.offsetHeight; el.style.overflow = 'hidden'
  const a = el.animate([{ height: 0, opacity: 0 }, { height: h + 'px', opacity: 1 }], { duration: 200, easing: EASE, direction: to ? 'normal' : 'reverse' })
  a.onfinish = () => { el.style.overflow = ''; then?.() }
}

// One or two calls are lines of their own. There is nothing to gather.
class Lines {
  constructor(turn) {
    this.turn = turn; this.el = $('<div data-card data-few></div>'); this.items = new Map(); this.card = new Card(turn)
    this.el.addEventListener('click', e => this.card.press(e))
  }
  update() {
    for (const c of this.turn.begun()) {
      const s = this.turn.state(c), sign = s + took(this.turn.secs(c)); let i = this.items.get(c.id)
      if (!i) { i = this.card.call(c, 'one'); i.sign = ''; this.items.set(c.id, i); this.el.append(i) }
      if (i.sign === sign) continue
      const was = i.dataset.is; i.sign = sign; i.dataset.is = s; i.firstElementChild.innerHTML = this.card.row(c)
      if (s === 'run' && c.kind !== 'crew') { const m = i.querySelector('[data-mark]'); if (!this.lamp) { this.lamp = $(lampHTML(LAMP[c.kind])); lampsIn(this.lamp) } m.replaceChildren(this.lamp) }
      else if (was === 'run' && !calm()) i.querySelector('[data-mark]').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280 })
    }
  }
}

// ---- The lantern's own loops, as the app plays them: only the one that is lit, only while it can be seen.
const lampFrames = {}
const watch = new IntersectionObserver(all => { for (const x of all) for (const a of x.target.getAnimations({ subtree: true })) x.isIntersecting ? a.play() : a.pause() })
function lampsIn(el) {
  if (calm()) return
  for (const p of el.querySelectorAll('[data-loop]')) {
    const [secs, f] = lampLoops[p.dataset.loop]
    p.animate(lampFrames[p.dataset.loop] ??= Array.from({ length: 61 }, (_, i) => f(i / 60)), { duration: secs * 1000, iterations: Infinity })
  }
  watch.observe(el)
}
