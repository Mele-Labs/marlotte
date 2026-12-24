// A turn at work, beside the ship it belongs to. The picture is the app's own scenery (components/life.ts): the ship, water
// and light of this Voyage, or of the Ship where there is no Voyage, in its own world.
//   The water goes by on one stroke when an action begins, and then rests ten seconds however many begin. The ship keeps its place: that says how far the Voyage is.
//   Crew at work are one row, however many they are.
const WHOSE = {
  offline: { name: 'A Voyage', kind: 'voyage', of: 'charts-with-no-signal' }, tides: { name: 'Another Voyage', kind: 'voyage', of: 'kestrel' },
  space: { name: 'One in Space', kind: 'voyage', of: 'charts-with-no-signal', world: 'space' }, forest: { name: 'One in the Forest', kind: 'voyage', of: 'charts-with-no-signal', world: 'forest' },
  ship: { name: 'The Ship itself', kind: 'harbor', of: 'harbor' },
}
const worldOf = () => WHOSE[set.whose].world ?? 'nautical'
// The part of the picture around the ship. The water is laid end to end with its own mirror, so it never runs out.
function picture() {
  const { kind, of, world } = WHOSE[set.whose], d = drawing(kind, of, document.documentElement.dataset.theme, world), home = d.w === 720
  const at = home ? 0 : 24 * d.berth.rest, ship = d.pieces.find(p => p.loop === 'ship'), by = home ? 0 : ship.box[1] + 310
  const art = d.pieces.filter(p => !['cloud', 'gull'].includes(p.loop)).map((p, i) => {
    if (!home && (p.loop === 'far' || p.loop === 'mid')) return `<g data-goes="${p.loop}"><g id="goes-${i}">${p.art}</g><use href="#goes-${i}" transform="matrix(-1 0 0 1 4800 0)"/><use href="#goes-${i}" transform="translate(4800 0)"/></g>`
    if (home) return p.loop === 'mid' || p.loop === 'near' ? `<g data-goes="${p.loop}">${p.art}</g>` : p.art
    return p.loop?.startsWith('ship') ? `<g transform="translate(${at} 0)">${p.loop === 'ship' ? `<g data-ship>${p.art}</g>` : p.art}</g>` : p === d.pieces.at(-1) ? '' : p.art
  }).join('')
  // Beside little text it is a narrow picture: the ship in the middle, with more sky and water.
  const wide = home ? '222 -6 520 212' : `${1200 + at - 420} ${by - 312} 1000 396`, slim = home ? '330 -6 210 212' : `${1200 + at - 235} ${Math.max(0, by - 520)} 470 ${800 - Math.max(0, by - 520)}`
  return { home, wide, slim, html: `<svg preserveAspectRatio="xMidYMid slice" aria-hidden="true">${art}</svg>` }
}
// Small movements rest ten seconds, so a quick stretch of work doesn't keep the corner of his eye busy.
const rested = x => { const now = performance.now(); if (now - (x.moved ?? -Infinity) < 10000) return false; x.moved = now; return true }
// When a session last reported anything: an action begun, or ended.
const heard = (turn, calls, from = 0) => Math.max(from, ...calls.flatMap(c => [c.at, c.to <= turn.t ? c.to : 0]))
class Sail {
  constructor(turn, card) {
    this.turn = turn; this.card = card
    this.el = $('<div data-scene><div data-picture></div><i data-lantern></i><div data-text><header><strong></strong><time></time></header><button type="button" data-do="go" data-say></button></div></div>')
    this.crew = $('<div data-crew hidden></div>'); card.sum.after(this.crew)
    const q = s => this.el.querySelector(s); Object.assign(this, { pic: q('[data-picture]'), lantern: q('[data-lantern]'), say: q('[data-say]') }); Object.assign(card, { head: q('strong'), time: q('time') })
    this.paint(); this.members = new Map(); this.order = []; new ResizeObserver(() => this.fit()).observe(this.crew); new ResizeObserver(() => this.view()).observe(this.el)
  }
  paint() { const p = this.p = picture(); this.home = p.home; this.pic.innerHTML = p.html; this.view(); this.goes(true) }
  view() { const w = this.el.clientWidth; this.pic.firstElementChild.setAttribute('viewBox', w && w < 480 ? this.p.slim : this.p.wide) }
  goes(still) {
    if (this.n === undefined) return
    for (const g of this.pic.querySelectorAll('[data-goes]')) { const by = { far: 9, mid: 26, near: 34 }[g.dataset.goes], x = this.home ? this.n % 2 * 9 : -(this.n * by % 4800); g.style.transition = still || x > (g.x ?? 0) && !this.home ? 'none' : ''; g.x = x; g.style.transform = `translateX(${x}px)` }
  }
  update(calls, first) {
    // Beside messages the card is one part's, and the ship and the crew are the whole turn's.
    const part = this.card.turn.whole && this.card.turn, fresh = part && !calls.length; if (part) calls = this.turn.begun()
    const { turn } = this, ask = turn.asking, own = calls.filter(c => c.kind !== 'crew'), now = ask ?? own.findLast(c => turn.state(c) === 'run') ?? own.at(-1), s = turn.state(now)
    if (this.seen !== own.length) { const was = this.seen; this.seen = own.length; if (was === undefined) { this.n = 0; this.goes(true) } const ship = this.pic.querySelector('[data-ship]'); if (!first && was !== undefined && !calm() && rested(this)) { this.n++; this.goes(); ship?.animate([{ rotate: '0deg' }, { rotate: '-1.6deg', offset: .35 }, { rotate: '0deg' }], { duration: 900, easing: 'ease-in-out' }) } }
    const lamp = ask ? 'wait' : s === 'run' ? (LAMP[now.kind] ?? 'think') : 'think'; if (this.lamp !== lamp) { this.lamp = lamp; this.lantern.innerHTML = `<span data-lamp="${lamp}" aria-hidden="true">${lampArt(lamp, worldOf())}</span>`; lampsIn(this.lantern) }
    this.say.call = now; if (this.card.tipped === this.say && this.card.tipOf !== now) this.card.tip(this.say)
    // Whether it is still going, and since when. What is counted is from the last thing the session reported.
    const last = heard(turn, own, part?.tell ? part.from : 0), quiet = turn.t - last, going = s === 'run', late = s !== 'wait' && quiet >= LONG_QUIET, ended = going || s === 'wait' ? '' : SAID[s] && !(s === 'fail' && NOT[now.kind]) ? SAID[s] : now.kind === 'run' && s === 'ok' ? 'Finished' : ''
    const told = s === 'wait' ? '' : going ? `${late ? 'Still running, ' : now.kind === 'run' ? 'Running, ' : ''}${turn.secs(now) >= 1 ? ago(turn.secs(now)) : ''}`.replace(/, $/, '') : quiet < 10 ? '' : `Thinking, ${ago(quiet)}`
    const state = [ended && `<span${s === 'fail' ? ' data-say="fail"' : ''}>${ended}</span>`, told].filter(Boolean).join('. ') + (late ? `. Nothing new since ${oclock(last)}` : '')
    const html = `<span${now.kind === 'run' ? '' : ` title="${esc(plain(now, s))}"`}${going || s === 'wait' ? '' : ' data-past'}>${words(now, s)}</span><small data-state${late ? ' data-late' : ''}>${state}</small>`
    // Just after a message, and before the next action, there is only that.
    const shown = fresh && !ask ? `<span data-past>Thinking</span><small data-state${late ? ' data-late' : ''}>${ago(quiet)}${late ? `. Nothing new since ${oclock(last)}` : ''}</small>` : html
    if (this.html !== shown) { this.html = shown; this.say.innerHTML = shown }
    this.hands(calls, first)
  }
  // Everyone at work now, crew of crew included. Whoever waits on him is first, then what failed, then the longest without
  // news, then the rest in the order they were sent. With no name to tell helpers apart, what each was asked does.
  hands(calls, first) {
    const { turn, crew, members } = this, out = [], find = list => { for (const c of list) if (c.kind === 'crew') { if (turn.state(c) === 'run') out.push(c); find(turn.begun(c)) } }; find(calls)
    for (const [id, b] of members) if (!out.some(c => c.id === id)) { members.delete(id); b.remove() }
    for (const c of out) {
      let b = members.get(c.id); const its = turn.begun(c).filter(o => o.kind !== 'crew'), at = its.at(-1), s = at && turn.state(at)
      if (!b) { b = $(`<button type="button" data-do="go" data-hand>${face(c.who)}<span></span></button>`); b.call = c; members.set(c.id, b); crew.append(b); if (!first && !calm()) b.animate([{ opacity: 0, translate: '-12px 0' }, { opacity: 1, translate: '0 0' }], { duration: 280, easing: EASE }) }
      if (b.n !== its.length) { if (b.n !== undefined && !first && !calm() && rested(b)) b.firstElementChild.animate([{ translate: '0 0' }, { translate: '0 -3px', offset: .35 }, { translate: '0 0' }], { duration: 420, easing: 'ease-in-out' }); b.n = its.length; b.at = at?.at ?? c.at }
      const asks = its.find(x => turn.state(x) === 'wait'), bad = its.findLast(x => turn.state(x) === 'fail' && !NOT[x.kind] && !its.some(y => y.at > x.at && same(y) === same(x) && turn.state(y) === 'ok')), last = heard(turn, its, c.at), late = turn.t - last >= LONG_QUIET
      b.rank = asks ? 0 : bad ? 1 : late ? 2 : 3; b.since = asks ? asks.at : bad ? bad.to : late ? last : c.at; b.last = asks ?? bad ?? at
      const does = at && c.who ? words(at, s) : esc(c.of), html = `<span><b>${c.name}</b><small>${ago(turn.t - b.since)}</small></span><span${asks || late && !bad ? ' data-say="wait"' : bad ? ' data-say="fail"' : ''}>${asks ? 'Waiting on you' : bad ? `Failed: ${words(bad, 'fail')}` : late ? 'Nothing new' : does}</span>`
      if (b.html !== html) { b.html = html; b.does = b.rank < 3 ? html.slice(html.indexOf('</span>') + 7) : does; b.lastElementChild.innerHTML = html; b.setAttribute('aria-label', `${c.name}: ${asks ? 'waiting on you, ' + plain(asks, 'wait') : bad ? 'failed, ' + plain(bad, 'fail') : late ? 'nothing new, ' + ago(turn.t - last) : at ? plain(at, s) : c.of}`); if (b.last?.kind !== 'run') b.title = `${c.name}: ${c.of}`; else b.removeAttribute('title') }
    }
    // Nobody changes places under his pointer.
    const held = crew.matches(':hover, :focus-within') && !first, all = [...members.values()], was = this.order.filter(b => all.includes(b)), order = held ? [...was, ...all.filter(b => !was.includes(b))] : all.sort((a, b) => a.rank - b.rank || a.since - b.since || a.call.at - b.call.at)
    if (order.some((b, i) => b !== this.order[i])) order.forEach((b, i) => { if (crew.children[i] !== b) crew.insertBefore(b, crew.children[i] ?? null) })
    this.order = order
    this.fit()
    if (crew.hidden === !out.length) return
    if (out.length) { crew.hidden = false; this.fit(); swing(crew, true, first) } else swing(crew, false, first, () => { crew.hidden = true })
  }
  // Where each can have their words, they do. Where they can't, the faces stay and the newest thing any of them did is told.
  fit() {
    const all = this.order, w = this.crew.clientWidth; if (!all.length || !w) return
    const em = parseFloat(getComputedStyle(this.crew).fontSize), whole = all.length * em * 11.2 <= w, room = whole ? all.length : Math.floor((w - 28 - em * 7) / (em * 10)), tight = room < Math.min(all.length, 2), kept = tight ? Math.max(1, Math.floor((w - em * 10) / 38)) : room
    const newest = all[0].rank < 3 ? all[0] : all.reduce((a, b) => b.at > a.at ? b : a), rest = all.slice(kept), of = (r, say) => { const n = rest.filter(b => b.rank === r).length; return n ? `, ${n} ${say}` : '' }, also = of(0, 'waiting on you') + of(1, 'failed') + of(2, 'quiet')
    this.crew.toggleAttribute('data-tight', tight)
    all.forEach((b, i) => { b.hidden = i >= kept })
    let more = this.crew.querySelector('[data-more]'); const left = all.length - Math.min(kept, all.length)
    if (left) { more ??= $('<button type="button" data-do="card" data-more></button>'); more.textContent = tight ? `+${left}` : also ? `${left} more${also}` : w < 480 ? `${left} more` : `${left} more at work`; more.toggleAttribute('data-trouble', !!also); more.setAttribute('aria-label', `${left} more${also || ' at work'}`); this.crew.append(more) } else more?.remove()
    let told = this.crew.querySelector('[data-told]')
    if (tight) { told ??= $('<button type="button" data-do="go" data-told></button>'); told.call = newest.call; const html = `<b>${newest.call.name}</b> ${newest.does}`; if (told.html !== html) { told.html = html; told.innerHTML = html } this.crew.append(told) } else told?.remove()
  }
}
