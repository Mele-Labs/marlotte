// The work card: what First mate is doing now in one steady place, a trail with a mark for every call, and everything
// it did behind one press, under the words First mate said when it began on it.
const $ = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild }
const icon = name => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]}</svg>`
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const some = (n, one, more = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const took = s => s < 1 ? '' : s < 60 ? `${Math.floor(s)} s` : clock(s)
// How long, said rather than counted; and what the clock said then.
const ago = s => s < 60 ? `${Math.floor(s)} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min`
const BEGAN = 8 * 3600 + 37 * 60, oclock = t => { const m = Math.floor((BEGAN + t) / 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
// After this long with no news, the card says so.
const LONG_QUIET = 300
const calm = () => document.documentElement.dataset.reduce === 'on' || matchMedia('(prefers-reduced-motion: reduce)').matches
const EASE = 'cubic-bezier(.2, 0, 0, 1)'
const FEW = 3

// ---- What a call says of itself
const ICON = { read: 'file', search: 'search', web: 'link', edit: 'pen', run: 'terminal', marlotte: 'voyage' }
const LAMP = { read: 'read', search: 'read', web: 'read', edit: 'write', run: 'run', marlotte: 'think', crew: 'hand' }
const on = s => s === 'run' || s === 'wait'
// A helper an agent starts by itself has no name and no face of ours.
const face = who => who ? `<img data-face alt="" src="${FACES[who]}">` : icon('person')
const lampHTML = state => `<span data-lamp="${state}" aria-hidden="true">${lampArt(state, 'nautical')}</span>`
// A command on one line: without what only sets the scene for it, and shortened in its middle. The whole is a press or a pointer away.
function brief(cmd) {
  let s = cmd.trim().replace(/\s+/g, ' '), was
  do {
    was = s
    s = s.replace(/^(?:\/\S*\/)?(?:ba|z|da)?sh -\w*c (['"])(.*)\1$/, '$2').replace(/^(?:cd|pushd|source|\.|export|unset|set|nvm use) [^&;|]*(?:&&|;) */, '').replace(/^(?:env )?(?:[A-Za-z_]\w*=(?:'[^']*'|"[^"]*"|\S*) )+(?=\S)/, '')
  } while (s !== was)
  return s.replace(/(?: 2>&1| 2>\/dev\/null| \| (?:tee|tail|head)(?: [^|]*)?)+$/, '') || cmd
}
function command(cmd) {
  const s = brief(cmd); if (s.length < 34) return `<code>${esc(s)}</code>`
  let cut = s.length - 20; const next = s.slice(cut, cut + 9).search(/[ /]/); if (next > 0) cut += next
  return `<code data-cmd><i>${esc(s.slice(0, cut))}</i><i>${esc(s.slice(cut))}</i></code>`
}
const subject = c => c.paths?.length > 1 ? some(c.paths.length, 'file') : c.code ? `<code>${esc(c.of)}</code>` : esc(c.of)
function words(c, s) {
  if (c.kind === 'crew') return on(s) ? `${c.name}: ${esc(c.of)}` : `${c.name} ${s === 'ok' ? 'finished' : 'was on'}: ${esc(c.of)}`
  const [doing, did] = c.say
  if (c.kind === 'run') return (s === 'unknown' ? 'May have run: ' : s === 'refused' ? 'Wanted to: ' : '') + (c.of ? esc(c.of) : command(c.cmd))
  if (s === 'unknown') return `May have ${{ read: 'read', search: 'searched for', web: 'opened', edit: 'edited' }[c.kind] ?? 'done'} ${subject(c)}`
  if (s === 'fail' && NOT[c.kind]) return `${NOT[c.kind]} ${subject(c)}`
  if (s === 'refused') return `Wanted to ${{ read: 'read', search: 'search for', web: 'open', edit: 'edit' }[c.kind] ?? 'do'} ${subject(c)}`
  return [on(s) || s === 'cut' ? doing : did, subject(c)].join(' ').trim()
}
const plain = (c, s) => words(c, s).replace(/<[^>]+>/g, '').replaceAll('&lt;', '<').replaceAll('&quot;', '"').replaceAll('&amp;', '&')
// These say in their own words that they didn't happen.
const NOT = { edit: 'Didn’t edit', web: 'Couldn’t open', read: 'Couldn’t read' }
const SAID = { fail: 'Didn’t work', refused: 'Not allowed', cut: 'Cut off', unknown: 'Can’t tell if it finished', wait: 'Waiting on you' }
const sum = (d, sign) => d.filter(l => l[0] === sign).length
const delta = c => c.diff ? `<small data-delta>+${sum(c.diff, '+')} −${sum(c.diff, '-')}</small>` : ''
const mark = (c, s) => s === 'fail' ? icon('refused') : s === 'refused' ? icon('blocked') : s === 'unknown' ? icon('unknown') : s === 'cut' ? icon('stop') : c.kind === 'crew' ? face(c.who) : icon(ICON[c.kind] ?? 'more')
const line = (c, s, secs, as = s) => `<i data-mark>${mark(c, s)}</i><span data-words${c.kind === 'run' ? '' : ` title="${esc(plain(c, s))}"`}>${words(c, s)}</span>${s === 'ok' ? delta(c) : ''}${as === 'mended' ? '<small>Failed, then worked</small>' : SAID[s] && !(s === 'fail' && NOT[c.kind]) ? `<small data-say="${s}">${SAID[s]}</small>` : ''}<time>${took(secs)}</time>`

// ---- One run of a turn, at a moment
class Turn {
  constructor(plan, { small } = {}) { Object.assign(this, plan, { t: 0, over: '', allowed: false, small }) }
  all(c = this) { return c.calls.flatMap(x => x.calls ? [x, ...this.all(x)] : [x]) }
  begun(c = this) { return c.calls.filter(x => x.at <= this.t).sort((a, b) => a.at - b.at) }
  state(c) {
    if (c.refused || c.denied) return 'refused'
    if (c.waits && this.t >= c.at && this.t < c.by.to) return this.over ? 'refused' : 'wait'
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
// Where First mate's words go. Three facts decide: how long the text is, whether the next thing the agent does is an action,
// and whether it ends the turn. What it means is never guessed at. Either way it stays in the conversation, whole.
const HEADS = 60
const heads = (text, called, ends) => called && !ends && text.length <= HEADS && !text.includes('\n')
// All that First mate says parts the work before it from the work after. Each part sees only its own.
function partsOf(turn) {
  for (const h of turn.chapters) { const text = h.tell ? h.tell.join('\n\n') : h.said; if (!text) continue; if (heads(text, !h.alone, false)) { h.said = text; h.tell = undefined } else { h.tell = text.split('\n\n'); h.said = '' } }
  const starts = turn.chapters.filter((h, i) => !i || h.tell || h.said)
  turn.views = starts.map((h, i) => {
    const until = starts[i + 1]?.n ?? Infinity, view = Object.create(turn), mine = n => n >= h.n && n < until
    Object.defineProperties(view, { live: { get: () => turn.live && !(starts[i + 1]?.at <= turn.t) }, calls: { value: turn.calls.filter(c => mine(c.ch)) }, chapters: { value: turn.chapters.filter(x => mine(x.n)) } })
    Object.defineProperty(view, 'from', { get: () => h.at }); return Object.assign(view, { whole: turn, said: h.said, tell: h.tell, last: i === starts.length - 1 })
  })
  turn.cards = []
}
const same = c => c.kind + ' ' + (c.cmd || c.of)
// What failed and was never done after. A page that wouldn't open changed nothing, so it is told in its group only, as
// components/turn-work.ts on desktop/long-work has it.
const unmended = (turn, calls) => calls.filter(c => ['run', 'edit', 'marlotte', 'crew'].includes(c.kind) && turn.state(c) === 'fail' && !mended(turn, c))

const mended = (turn, c) => turn.state(c) === 'fail' && (turn.whole ?? turn).begun().some(x => x.at > c.at && same(x) === same(c) && turn.state(x) === 'ok')

// Red marks only what was never put right. Work done again later in the turn, in any part of it, is settled, and a page or
// a file that wouldn't open is gray.
const shut = c => c.kind === 'web' || c.kind === 'read'
const seems = (turn, c) => { const s = turn.state(c); return s !== 'fail' ? s : mended(turn, c) ? 'mended' : shut(c) ? 'shut' : s }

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
  const why = c.refused ? `<p>You said no: “${esc(c.refused)}”</p>` : c.denied ? '<p>You said no.</p>' : s === 'unknown' ? '<p>Marlotte closed before this said how it ended. Nothing was run again.</p>' : s === 'cut' ? '<p>You stopped it before it ended.</p>' : ''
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
const KINDS = [['run', n => `Ran ${some(n, 'command')}`], ['edit', (n, of) => `Changed ${some(of, 'file')}`], ['read', (n, of) => `Read ${some(of, 'file')}`], ['search', n => `Searched ${times(n)}`], ['web', n => `Opened ${some(n, 'web page')}`], ['crew', (n, of, its) => its.some(c => c.who) ? 'Handed work to the crew' : `Started ${some(n, 'helper')}`], ['marlotte', n => `Used Marlotte ${times(n)}`], ['other', n => `Used other tools ${times(n)}`]]
// With no words of First mate's, the turn stays in the order it happened. A new part begins with a change, after a failure,
// after a minute with nothing, or when a part is long. What began a part never changes, so parts don't move as work goes on.
function stretches(calls) {
  const out = []
  for (const c of calls) {
    const its = out.at(-1), last = its?.at(-1)
    if (!last || c.kind === 'edit' && last.kind !== 'edit' || its.some(x => x.fails && x.to <= c.at) || c.at - Math.max(...its.map(x => x.kind === 'crew' ? x.at : x.to)) > 60 || its.length >= 25) out.push([c]); else its.push(c)
  }
  return out
}
function contents(turn, calls, most = 3) {
  const said = ['edit', 'run', 'crew', 'read', 'search', 'web', 'marlotte', 'other'].flatMap(k => { const its = calls.filter(c => c.kind === k && turn.state(c) !== 'refused'); return its.length ? [KINDS.find(x => x[0] === k)[1](its.length, new Set(its.flatMap(c => c.paths ?? c.of)).size, its)] : [] }).slice(0, most)
  return said.map((s, i) => i ? s[0].toLowerCase() + s.slice(1) : s).join(', ') || 'Wanted to do something'
}
function troubles(turn, calls) {
  const n = k => calls.filter(c => seems(turn, c) === k).length, m = n('mended'), f = n('fail'), o = n('shut'), r = n('refused'), u = n('unknown'), x = n('cut')
  return (f ? `<small data-say="fail">${f} failed</small>` : '') + (m ? `<small>${m} failed, then worked</small>` : '') + (o ? `<small>${o} didn’t open</small>` : '') + (r ? `<small data-say="refused">${r} not allowed</small>` : '') + (u ? `<small data-say="unknown">${u} unknown</small>` : '') + (x ? `<small>${x} cut off</small>` : '')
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
    // While it grows it is fitted in steps, so it seldom moves. Done, it is as wide as the text.
    const k = this.turn.live ? FIT.find(k => (marks + gaps) * k <= room) ?? room / (marks + gaps) : Math.min(1, room / (marks + gaps))
    if (k !== this.k) { this.k = k; this.el.style.setProperty('--k', k) }
  }
}

// ---- The card
class Card {
  constructor(turn, { by = 'said', look = 'log' } = {}) {
    this.look = look; this.turn = turn; this.by = by; this.open = new Set(); this.rows = new Map(); this.told_ = 0
    this.el = $(`<section data-card aria-label="What First mate did"><div data-now><header><i data-light></i><strong></strong><time></time></header><div data-stage><ol data-log></ol><ul data-beside></ul></div></div>
      <button type="button" data-sum data-do="card" aria-expanded="false"><span></span>${icon('chev')}</button><div data-list hidden></div><div data-after></div><p class="hidden" role="status"></p></section>`)
    const q = s => this.el.querySelector(s)
    Object.assign(this, { now: q('[data-now]'), light: q('[data-light]'), head: q('strong'), time: q('header time'), stage: q('[data-stage]'), log: q('[data-log]'), beside: q('[data-beside]'), sum: q('[data-sum]'), list: q('[data-list]'), after: q('[data-after]'), status: q('[role=status]') })
    this.trail = new Trail(turn, this); this.sum.after(this.trail.el)
    if (look !== 'log') {
      // The whole turn's count, and what failed in it and was never put right. That is a button of its own.
      this.foot = $('<div data-foot></div>'); this.sum.before(this.foot); this.bad = $('<button type="button" data-bad data-do="bad" hidden></button>'); this.foot.append(this.sum, this.bad); this.foot.after(this.trail.el)
      this.el.dataset.look = look; this.scene = new Sail(turn, this); this.now.replaceChildren(this.scene.el) }
    this.el.addEventListener('click', e => { this.tip(); this.press(e) })
    // The command itself, on pointing and on keyboard focus.
    const what = e => e.target.closest('[data-say]:is(button), [data-hand], [data-row]')
    // A pointer that hasn't moved points at nothing new, though the list may have moved under it.
    this.el.addEventListener('pointermove', e => { const at = e.clientX + ' ' + e.clientY; if (at === this.xy) return; this.xy = at; const b = what(e); if (b === this.on) return; this.tip(); this.on = b; if (b) this.soon = setTimeout(() => this.tip(b), 350) })
    this.el.addEventListener('pointerover', e => { if (what(e) !== this.on) { this.tip(); this.on = undefined } })
    this.el.addEventListener('pointerleave', () => { this.on = undefined; this.tip() })
    this.el.addEventListener('focusin', e => { const b = what(e); if (b?.matches(':focus-visible')) this.tip(b) })
    this.el.addEventListener('focusout', () => this.tip())
    this.el.addEventListener('keydown', e => { if (e.key === 'Escape') this.tip() })
    this.el.addEventListener('pointerover', e => { const g = e.target.closest('[data-group]'); if (g !== this.over) { this.over = g; this.trail.light(g?.calls) } })
    this.el.addEventListener('pointerleave', () => { this.over = undefined; this.trail.light() })
  }
  tip(b) {
    clearTimeout(this.soon); document.querySelector('[data-tip]')?.remove(); this.tipped?.removeAttribute('aria-describedby'); this.tipped = undefined
    if (!b?.isConnected) return
    const id = b.parentElement.dataset.item, c = b.last ?? b.call ?? this.turn.all().find(c => c.id === id); if (c?.kind !== 'run') return
    const t = $(`<div data-tip role="tooltip" id="tip">${esc(c.cmd.slice(0, 900))}${c.cmd.length > 900 ? `\n${some(c.cmd.length - 900, 'more character')}` : ''}</div>`), r = b.getBoundingClientRect(), over = b.closest('[data-scene]')?.getBoundingClientRect().top ?? r.top; document.body.append(t)
    t.style.left = Math.max(8, Math.min(r.left, innerWidth - t.offsetWidth - 8)) + 'px'; t.style.top = (over - t.offsetHeight - 6 > 8 ? over - t.offsetHeight - 6 : r.bottom + 6) + 'px'
    this.tipped = b; this.tipOf = c; b.setAttribute('aria-describedby', 'tip')
  }
  told(c) { const s = this.turn.state(c), t = took(this.turn.secs(c)); return [plain(c, s), mended(this.turn, c) ? 'Didn’t work, then did' : s === 'fail' && NOT[c.kind] ? '' : SAID[s], t].filter(Boolean).join(' · ') }
  count() {
    const { turn } = this, n = turn.begun().length, at = this.trail.at
    const say = at ? this.told(at) : turn.live || !this.done ? some(n, 'action') : `${turn.over === 'stopped' ? 'Stopped after' : turn.over === 'lost' ? 'Cut off after' : 'Worked for'} ${clock(turn.t)} · ${some(n, 'action')}`
    const span = this.sum.firstElementChild
    this.sum.toggleAttribute('data-none', !n)
    if (this.bad) {
      const calls = turn.begun(), bad = unmended(turn, calls).length, changed = its => new Set(its.filter(c => c.kind === 'edit' && turn.state(c) === 'ok').flatMap(c => c.paths ?? c.of)).size, files = changed(calls), is = k => calls.filter(c => turn.state(c) === k).length
      this.bad.hidden = !bad; if (this.bad.n !== bad) { this.bad.n = bad; this.bad.textContent = `${bad} failed`; this.bad.setAttribute('aria-label', `${bad} failed. Go to ${bad > 1 ? 'the next one' : 'it'}`) }
      // What the crew did, apart from what First mate did. Helpers with no name are helpers.
      const crew = turn.all().filter(c => c.by && c.at <= turn.t), theirs = changed(crew), sent = turn.all().filter(c => c.kind === 'crew' && c.at <= turn.t), by = [sent.some(c => c.who) && 'the crew', sent.some(c => !c.who) && 'helpers'].filter(Boolean).join(' and ')
      const all = !this.el.hasAttribute('data-done') ? some(n, 'action') : [turn.over === 'stopped' ? 'Stopped' : turn.over === 'lost' ? 'Cut off' : '', `${some(n, 'action')}${crew.length ? `, and ${crew.length} by ${by}` : ''}, ${clock(turn.t)}`, files || theirs ? `Changed ${some(files, 'file')}${theirs ? `, and ${theirs} by ${by}` : ''}` : '', is('refused') ? `${is('refused')} not allowed` : '', is('unknown') ? `${is('unknown')} unknown` : ''].filter(Boolean).join('. ')
      if (span.html !== all) { span.html = all; span.textContent = all } return
    }
    if (turn.whole && this.done && !at) {
      const calls = turn.begun(), does = contents(turn, calls, turn.said || troubles(turn, calls) ? 2 : 3), html = `${turn.said ? `<span data-words>${esc(turn.said)}</span>` : ''}<span data-rest><span><span data-does>${esc(does)}</span>${troubles(turn, calls)}</span><small>${took(Math.max(...calls.map(c => c.kind === 'crew' ? c.at : Math.min(c.to, turn.t))) - calls[0].at)}</small></span>`
      if (span.html !== html) { span.html = html; span.innerHTML = html } return
    }
    const bad = !at && turn.live ? unmended(turn, turn.begun()).length : 0, html = esc(say) + (bad ? ` <small data-say="fail">${bad} failed</small>` : '')
    if (span.html !== html) { span.html = html; span.innerHTML = html }
  }
  update(first = false) {
    const { turn } = this, calls = turn.begun(), last = calls.at(-1), ask = turn.asking
    if (!turn.live) return this.settle(first)
    const ch = turn.chapters.findLast(c => c.at <= turn.t) ?? turn.chapters[0]
    if (this.ch !== ch) {
      this.ch = ch; this.head.textContent = this.head.title = this.status.textContent = ch.said || 'Working'
      if (!first && !calm()) this.head.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: EASE })
    }
    const now = ask ?? calls.findLast(c => turn.state(c) === 'run' && c.kind !== 'crew'), lamp = ask ? 'wait' : now ? (LAMP[now.kind] ?? 'think') : 'think'
    if (this.lamp !== lamp) { this.lamp = lamp; this.light.innerHTML = lampHTML(lamp); lampsIn(this.light) }
    this.time.textContent = ask ? 'Waiting on you' : clock(turn.t)
    this.el.toggleAttribute('data-asks', !!ask)
    if (this.scene) this.scene.update(calls, first); else { this.side(calls); this.logs(calls, first) }
    this.trail.draw(first); this.count()
    if (this.open.has('card')) this.groups()
  }
  // Crew at work, and anything that has outlasted what began after it, keep a place of their own at the foot.
  side(calls) {
    const { turn } = this, long = calls.filter((c, i) => turn.state(c) === 'run' && (c.kind === 'crew' || calls.length - i > 4)), rows = []
    const add = (c, deep) => {
      if (c.kind !== 'crew') return rows.push({ c, deep, html: line(c, 'run', turn.secs(c)) })
      const mine = turn.begun(c), its = mine.findLast(x => turn.state(x) === 'run') ?? mine.at(-1), inner = mine.filter(x => x.kind === 'crew' && turn.state(x) === 'run')
      rows.push({ c, deep, html: `<i data-mark>${face(c.who)}</i><span data-words title="${esc(c.of)}"><b>${c.name}</b> ${its && its.kind !== 'crew' ? words(its, turn.state(its)) : esc(c.of)}</span>${mine.length ? `<small>${some(mine.length, 'action')}</small>` : ''}<time>${took(turn.secs(c))}</time>` })
      for (const x of inner) add(x, deep + 1)
    }
    long.forEach(c => add(c, 0))
    this.pinned = new Set(long)
    const show = rows.length > 3 ? rows.slice(0, 2) : rows, ids = new Set(show.map(r => r.c.id))
    if (rows.length > 3) { ids.add('more'); show.push({ c: { id: 'more' }, html: `<i data-mark></i><span data-words>${rows.length - 2} more under way</span>` }) }
    for (const li of [...this.beside.children]) if (!ids.has(li.dataset.on)) li.remove()
    for (const r of show) {
      let li = [...this.beside.children].find(x => x.dataset.on === r.c.id)
      if (!li) { li = $(`<li data-on="${r.c.id}"${r.deep ? ' data-deep' : ''}><button type="button" data-do="${r.c.id === 'more' ? 'card' : 'go'}"></button></li>`); li.firstElementChild.call = r.c; this.beside.append(li) }
      if (li.html !== r.html) { li.html = r.html; li.firstElementChild.innerHTML = r.html }
    }
  }
  logs(calls, first) {
    const { turn, log } = this, mine = calls.filter(c => !this.pinned.has(c) && c.kind !== 'crew'), show = mine.slice(-7), before = new Map([...log.children].map(x => [x, x.offsetTop]))
    let moved = false
    for (const [id, r] of this.rows) if (!show.some(c => c.id === id)) { r.remove(); this.rows.delete(id); moved = true }
    for (const c of show) {
      let r = this.rows.get(c.id)
      const s = turn.state(c), secs = turn.secs(c), key = s + took(secs)
      if (!r) { r = $('<li><button type="button" tabindex="-1" data-do="go"></button></li>'); r.firstElementChild.call = c; this.rows.set(c.id, r); log.append(r); moved = true }
      if (r.key !== key) { r.key = key; r.dataset.is = s; r.firstElementChild.innerHTML = line(c, s, secs).replace(/<small data-say="wait">.*?<\/small>/, '') }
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
    if (s === 'wait') return ''
    if (c.kind === 'run') return `<pre data-peek>${esc(c.out && (s === 'ok' || s === 'fail') ? c.out.end.filter(Boolean).slice(-3).join('\n') : c.cmd)}</pre>`
    if (c.kind === 'edit') return diffHTML(c.diff.filter(l => '+-'.includes(l[0])).slice(0, 3)).replace('tabindex="0"', 'data-peek')
    if (c.kind === 'search' && s === 'ok') return `<pre data-peek>${esc(c.files.slice(0, c.files.length > 3 ? 2 : 3).join('\n') + (c.files.length > 3 ? `\nand ${c.files.length - 2} more` : ''))}</pre>`
    if (c.kind === 'web' && s !== 'run') return `<p data-peek>${esc(c.title ? c.title + '. ' : '')}${esc(c.text)}</p>`
    return ''
  }
  // The turn is over, and it says so at once. The room it worked in closes only where that moves nothing being read:
  // straight away before the answer is there, and otherwise once it is out of sight or he closes it.
  settle(first) {
    if (this.done) return
    this.done = true
    const { turn, now, el } = this, calls = turn.begun(), lamp = turn.over ? 'off' : 'done'
    this.light.innerHTML = lampHTML(lamp); this.time.textContent = clock(turn.t)
    el.removeAttribute('data-asks'); this.trail.draw(first); if (!this.scene) { this.side(calls); if (!first) this.logs(calls, true) }
    this.count(); this.status.textContent = this.sum.textContent
    if (this.open.has('card')) this.groups()
    this.said()
    if (first) return this.shut(true)
    if (!this.open.has('card') && !el.matches(':hover') && !el.querySelector(':focus-visible') && this.following?.() !== false) return this.shut()
    this.out = new IntersectionObserver(([x]) => { if (!x.isIntersecting) this.shut(true, x.boundingClientRect.bottom <= x.rootBounds.top) }, { root: el.closest('.scroll') }); this.out.observe(el)
  }
  shut(quick, above) {
    const { now, el } = this, h = now.offsetHeight, end = () => { now.hidden = true }
    this.out?.disconnect(); if (el.hasAttribute('data-done')) return
    if (quick || calm() || !h) { const box = above && el.closest('.scroll'), was = el.offsetHeight, top = box?.scrollTop; el.setAttribute('data-done', ''); this.count(); end(); if (box) box.scrollTop = top - (was - el.offsetHeight); return }
    el.setAttribute('data-done', ''); this.count(); this.status.textContent = this.sum.textContent
    return new Promise(go => { now.animate([{ height: h + 'px', opacity: 1 }, { height: 0, opacity: 0 }], { duration: 280, easing: EASE }).onfinish = () => { end(); go() } })
  }
  // Beside the count: what failed and was never put right, what isn't known, and which files aren't as they were.
  said() {
    if (this.turn.whole) return
    const { turn } = this, calls = turn.begun(), bad = [...calls.filter(c => turn.state(c) === 'cut' || turn.state(c) === 'unknown'), ...unmended(turn, calls), ...calls.filter(c => turn.state(c) === 'refused')]
    const changed = calls.filter(c => c.kind === 'edit' && turn.state(c) === 'ok'), files = new Set(changed.flatMap(c => c.paths ?? c.of)).size
    this.after.replaceChildren()
    // Beside the ship one line says all of this. Opened, it has the files as well.
    if (this.open.has('card') !== !!this.bad) return
    if (!this.bad) this.after.append(...bad.map(c => this.call(c, 'after')))
    if (files) {
      const g = $(`<div data-item><button type="button" data-row data-do="fold" data-key="files" aria-expanded="false"><i data-mark>${icon('pen')}</i><span data-words>Changed ${some(files, 'file')}</span><small data-delta>+${changed.reduce((n, c) => n + sum(c.diff, '+'), 0)} −${changed.reduce((n, c) => n + sum(c.diff, '-'), 0)}</small>${icon('chev')}</button></div>`)
      g.fill = () => changed.map(c => this.call(c, 'files')); this.after.append(g)
    }
  }
  // ---- Everything, in groups
  parts() {
    const { turn } = this, calls = turn.begun()
    // Every part of the turn, in the order it was said.
    if (this.by !== 'kind' && turn.views && !turn.whole) return turn.views.map((v, i) => ({ v, key: 'v' + i, calls: v.begun() })).filter(p => p.calls.length).map(({ v, key, calls }) => { const does = contents(v, calls, 2); return { key, calls, words: v.said || does, does: v.said ? does : '', when: oclock(calls[0].at) } })
    if (this.by !== 'kind' && !turn.chapters.some(c => c.said)) return stretches(calls).map(its => ({ key: 'at' + its[0].id, words: contents(turn, its), calls: its, when: oclock(its[0].at) }))
    if (this.by === 'kind') return KINDS.map(([k, say]) => { const its = calls.filter(c => c.kind === k), did = its.filter(c => turn.state(c) !== 'refused' && !(turn.state(c) === 'fail' && NOT[c.kind])); return { key: k, words: did.length ? say(did.length, new Set(did.flatMap(c => c.paths ?? c.of)).size, did) : '', calls: its, kind: true } }).filter(p => p.calls.length)
    return turn.chapters.filter(c => c.at <= turn.t).map(c => ({ key: 'ch' + c.n, calls: calls.filter(x => x.ch === c.n), said: c.said })).map(p => ({ ...p, words: p.said || contents(turn, p.calls) })).filter(p => p.calls.length)
  }
  groups() {
    this.shown ??= new Map()
    this.parts_ = this.parts(); for (const p of this.parts_) {
      let g = this.shown.get(p.key)
      const s = this.turn, t0 = Math.min(...p.calls.map(c => c.at)), t1 = Math.max(...p.calls.filter(c => c.kind !== 'crew').map(c => Math.min(c.to, s.t)), t0), working = s.live && p.calls.some(c => on(s.state(c)))
      if (!g) { g = $(`<div data-item data-group><button type="button" data-row data-do="fold" data-key="${p.key}" aria-expanded="false"></button></div>`); this.shown.set(p.key, g); this.list.append(g) }
      g.calls = p.calls
      const html = `<span data-words>${esc(p.words)}${p.does ? ` <span data-does>${esc(p.does)}</span>` : ''}</span>${troubles(s, p.calls)}${p.kind || p.when ? '' : `<small>${some(p.calls.length, 'action')}</small>`}<time>${p.when ?? (p.kind ? '' : took(t1 - t0))}</time>${icon('chev')}`
      if (g.html !== html) { g.html = html; g.firstElementChild.innerHTML = html }
      // Looking around is gathered into one line only once that part is over, so nothing being read is taken away.
      g.fill = () => { g.whole = !working && !(s.live && (p.when ? p === this.parts_.at(-1) : p.key === 'ch' + this.ch?.n)); return (g.whole ? runs(s, g.calls) : g.calls.map(c => ({ calls: [c] }))).map(r => r.calls.length > 1 ? this.run(r.calls) : this.call(r.calls[0], p.key)) }
      if (g.children[1] && !g.whole) this.grow(g, p.key)
    }
  }
  // A group that is open while it goes on gets each new call at its end.
  grow(g, key) {
    const body = g.children[1]
    g.calls.forEach(c => {
      const was = body.querySelector(`[data-item="${c.id}"]`), s = seems(this.turn, c), sign = s + took(this.turn.secs(c))
      if (!was) body.append(this.call(c, key)); else if (was.sign !== sign) { was.sign = sign; was.firstElementChild.innerHTML = this.row(c); was.dataset.is = s }
      if (was?.children[1]?.sync) was.children[1].sync()
    })
  }
  row(c) { const s = this.turn.state(c); return line(c, s, this.turn.secs(c), seems(this.turn, c)) + (c.kind === 'marlotte' || c.kind === 'other' ? '' : icon('chev')) }
  call(c, key) {
    const s = seems(this.turn, c), has = c.kind !== 'marlotte' && c.kind !== 'other'
    const el = $(`<div data-item="${c.id}" data-is="${s}"><${has ? `button type="button" data-do="fold" data-key="${key}/${c.id}" aria-expanded="false"` : 'div'} data-row>${this.row(c)}</${has ? 'button' : 'div'}></div>`)
    el.sign = s + took(this.turn.secs(c))
    if (c.kind === 'crew') el.live = body => this.crew(c, key, body)
    el.fill = () => c.kind === 'crew' ? [] : [$(`<div data-behind>${behind(this.turn, c)}</div>`)]
    return el
  }
  run(calls) {
    const key = 'run' + calls[0].id
    const el = $(`<div data-item data-run><button type="button" data-row data-do="fold" data-key="${key}" aria-expanded="false"><i data-mark>${icon('file')}</i><span data-words>${looked(calls)}</span>${icon('chev')}</button></div>`)
    el.fill = () => calls.map(c => this.call(c, key)); el.has = new Set(calls.map(c => c.id))
    return el
  }
  // What a crew member was asked, everything they did in the same groups, and what they answered. It goes on as they do.
  crew(c, key, body) {
    const { turn } = this, groups = new Map()
    body.append($(`<div data-behind><p>Asked</p><p data-quote>${esc(c.asked)}</p></div>`))
    const sync = () => {
      const mine = turn.begun(c)
      for (const h of c.chapters.filter(h => h.at <= turn.t)) {
        const its = mine.filter(x => x.ch === h.n); if (!its.length) continue
        let g = groups.get(h.n)
        if (!g) { g = $(`<div data-item><button type="button" data-row data-do="fold" data-key="${key}/${c.id}/${h.n}" aria-expanded="false"></button></div>`); groups.set(h.n, g); body.append(g) }
        g.calls = its; g.has = new Set(its.map(x => x.id))
        const html = `<span data-words>${esc(h.said)}</span>${troubles(turn, its)}<small>${some(its.length, 'action')}</small>${icon('chev')}`
        if (g.html !== html) { g.html = html; g.firstElementChild.innerHTML = html }
        g.fill = () => { g.whole = turn.state(c) !== 'run' || h !== c.chapters.findLast(x => x.at <= turn.t); return (g.whole ? runs(turn, g.calls) : g.calls.map(x => ({ calls: [x] }))).map(r => r.calls.length > 1 ? this.run(r.calls) : this.call(r.calls[0], key + c.id)) }
        if (g.children[1] && !g.whole) this.grow(g, key + c.id)
      }
      if (turn.state(c) === 'ok' && !body.told) { body.told = true; body.append($(`<div data-behind><p>${c.name} answered</p><p data-quote>${esc(c.answer)}</p></div>`)) }
    }
    body.sync = sync; sync()
  }
  // ---- Presses
  fold(item, to, quick) {
    const row = item.firstElementChild, has = item.children[1], open = row.getAttribute('aria-expanded') === 'true'
    if (open === to) return
    row.setAttribute('aria-expanded', to)
    if (to) { has?.remove(); const b = $('<div data-body></div>'); b.append(...item.fill()); item.live?.(b); item.append(b); swing(b, true, quick) }
    else swing(has, false, quick, () => has.remove())
  }
  whole(to, quick, going) {
    if (to === this.open.has('card')) return
    this.sum.setAttribute('aria-expanded', to)
    if (to) { this.open.add('card'); this.list.replaceChildren(); this.shown = undefined; this.list.hidden = false; this.groups(); if (this.done) this.said()
      // With no words to choose by, the newest part is what he most likely came for.
      const p = this.parts_.at(-1), g = (p?.when || turnOne(this)) && !going && this.shown.get(p.key); if (g) this.fold(g, true, true)
      // Only once it has unfolded is there anywhere to go. While the turn goes on, the page then stays with the newest until he moves.
      swing(this.list, true, quick, () => { if (!g || !this.open.has('card')) return; const box = this.el.closest('.scroll'); if (box && this.turn.live) { box.scrollTop = box.scrollHeight; this.stay?.() } else g.scrollIntoView({ block: 'end' }) }) }
    else { this.open.delete('card'); swing(this.list, false, quick, () => { this.list.hidden = true; this.list.replaceChildren() }); if (this.done) { this.said(); this.shut() } }
    this.reading?.()
  }
  press(e) {
    const b = e.target.closest('[data-do]'); if (!b) return
    this.reading?.()
    if (b.dataset.do === 'card') this.whole(!this.open.has('card'))
    if (b.dataset.do === 'go') this.go(b.call)
    if (b.dataset.do === 'bad') {
      // The newest first, then the one before it.
      const all = unmended(this.turn, this.turn.begun()).reverse(), c = all[(all.indexOf(this.last) + 1) % all.length], at = this.turn.cards?.find(k => k.turn.calls.includes(c)); this.last = c; (at ?? this).go(c)
    }
    if (b.dataset.do === 'fold') this.fold(b.parentElement, b.getAttribute('aria-expanded') !== 'true')
    if (b.dataset.do === 'whole') showAll(this.turn, b)
  }
  // From a mark, or a line at work, straight to its place in the list.
  go(c) {
    let top = c; while (top.by) top = top.by
    if (!this.turn.calls.includes(top)) return this.turn.whole?.cards.find(k => k.turn.calls.includes(top))?.go(c)
    this.whole(true, true, true); this.reading?.()
    const path = []; for (let x = c; x; x = x.by) path.unshift(x)
    let item, at = [...this.shown.values()].find(g => g.calls.includes(path[0])); if (!at) return
    this.fold(at, true, true)
    for (const x of path) {
      const find = () => at.querySelector(`[data-item="${x.id}"]`)
      while (!(item = find())) { const next = [...at.querySelectorAll('[data-item]')].find(n => n.has?.has(x.id) && !n.children[1]); if (!next) return; this.fold(next, true, true) }
      if (x.kind !== 'marlotte' && x.kind !== 'other') this.fold(item, true, true)
      at = item
    }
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

const turnOne = card => card.turn.whole && card.parts_.length === 1

// One or two calls are lines of their own. There is nothing to gather.
class Lines {
  constructor(turn) {
    this.turn = turn; this.el = $('<div data-card data-few></div>'); this.items = new Map(); this.card = new Card(turn)
    this.el.addEventListener('click', e => this.card.press(e))
  }
  go(c) { const i = this.items.get(c.id); i.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); this.card.fold(i, true, true); i.firstElementChild.focus({ preventScroll: true }); i.setAttribute('data-found', '') }
  count() { this.update() }
  update() {
    for (const c of this.turn.begun()) {
      const s = seems(this.turn, c), sign = s + took(this.turn.secs(c)); let i = this.items.get(c.id)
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
