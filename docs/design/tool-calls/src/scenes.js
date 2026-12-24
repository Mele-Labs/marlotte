// A turn at work, beside the ship it belongs to. The picture is the app's own scenery (components/life.ts): the ship, water
// and light of this Voyage, or of the Ship where there is no Voyage, in its own world.
//   The water goes by on one stroke when an action begins. The ship keeps its place: that says how far the Voyage is.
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
  return { home, html: `<svg viewBox="${home ? '222 -6 520 212' : `${1200 + at - 420} ${by - 312} 1000 396`}" preserveAspectRatio="xMinYMid slice" aria-hidden="true">${art}</svg>` }
}
class Sail {
  constructor(turn, card) {
    this.turn = turn; this.card = card
    this.el = $('<div data-scene><div data-picture></div><i data-lantern></i><div data-text><header><strong></strong><time></time></header><button type="button" data-do="go" data-say></button></div></div>')
    this.crew = $('<div data-crew hidden></div>'); card.sum.after(this.crew)
    const q = s => this.el.querySelector(s); Object.assign(this, { pic: q('[data-picture]'), lantern: q('[data-lantern]'), say: q('[data-say]') }); Object.assign(card, { head: q('strong'), time: q('time') })
    this.paint(); this.members = new Map(); new ResizeObserver(() => this.fit()).observe(this.crew)
  }
  paint() { const p = picture(); this.home = p.home; this.pic.innerHTML = p.html; this.goes(true) }
  goes(still) {
    if (this.n === undefined) return
    for (const g of this.pic.querySelectorAll('[data-goes]')) { const by = { far: 9, mid: 26, near: 34 }[g.dataset.goes], x = this.home ? this.n % 2 * 9 : -(this.n * by % 4800); g.style.transition = still || x > (g.x ?? 0) && !this.home ? 'none' : ''; g.x = x; g.style.transform = `translateX(${x}px)` }
  }
  update(calls, first) {
    const { turn } = this, ask = turn.asking, own = calls.filter(c => c.kind !== 'crew'), now = ask ?? own.findLast(c => turn.state(c) === 'run') ?? own.at(-1), s = turn.state(now)
    if (this.n !== own.length) { const was = this.n; this.n = own.length; this.goes(first || was === undefined); const ship = this.pic.querySelector('[data-ship]'); if (!first && was !== undefined && ship && !calm()) ship.animate([{ rotate: '0deg' }, { rotate: '-1.6deg', offset: .35 }, { rotate: '0deg' }], { duration: 900, easing: 'ease-in-out' }) }
    const lamp = ask ? 'wait' : s === 'run' ? (LAMP[now.kind] ?? 'think') : 'think'; if (this.lamp !== lamp) { this.lamp = lamp; this.lantern.innerHTML = `<span data-lamp="${lamp}" aria-hidden="true">${lampArt(lamp, worldOf())}</span>`; lampsIn(this.lantern) }
    this.say.call = now; const secs = took(turn.secs(now)), html = `<span title="${esc(plain(now, s))}">${words(now, s)}</span>${SAID[s] && s !== 'wait' && !(s === 'fail' && NOT[now.kind]) ? `<small data-say="${s}">${SAID[s]}</small>` : ''}${s === 'wait' ? '' : `<small>${secs}</small>`}`; if (this.html !== html) { this.html = html; this.say.innerHTML = html }
    this.hands(calls, first)
  }
  // Everyone at work now, crew of crew included, in the order they were sent. With no name to tell helpers apart, what each was asked does.
  hands(calls, first) {
    const { turn, crew, members } = this, out = [], find = list => { for (const c of list) if (c.kind === 'crew') { if (turn.state(c) === 'run') out.push(c); find(turn.begun(c)) } }; find(calls)
    for (const [id, b] of members) if (!out.some(c => c.id === id)) { members.delete(id); b.remove() }
    for (const c of out) {
      let b = members.get(c.id); const its = turn.begun(c).filter(o => o.kind !== 'crew'), at = its.at(-1), s = at && turn.state(at)
      if (!b) { b = $(`<button type="button" data-do="go" data-hand>${face(c.who)}<span><b>${c.name}</b><span></span></span></button>`); b.call = c; members.set(c.id, b); crew.append(b); if (!first && !calm()) b.animate([{ opacity: 0, translate: '-12px 0' }, { opacity: 1, translate: '0 0' }], { duration: 280, easing: EASE }) }
      if (b.n !== its.length) { if (b.n !== undefined && !first && !calm()) b.firstElementChild.animate([{ translate: '0 0' }, { translate: '0 -3px', offset: .35 }, { translate: '0 0' }], { duration: 420, easing: 'ease-in-out' }); b.n = its.length; b.at = at?.at ?? c.at }
      const html = at && c.who ? words(at, s) : esc(c.of); if (b.html !== html) { b.html = html; b.lastElementChild.lastElementChild.innerHTML = html; b.setAttribute('aria-label', `${c.name}: ${at ? plain(at, s) : c.of}`); b.title = `${c.name}: ${c.of}` }
    }
    this.fit()
    if (crew.hidden === !out.length) return
    if (out.length) { crew.hidden = false; this.fit(); swing(crew, true, first) } else swing(crew, false, first, () => { crew.hidden = true })
  }
  // Where each can have their words, they do. Where they can't, the faces stay and the newest thing any of them did is told.
  fit() {
    const all = [...this.members.values()], w = this.crew.clientWidth; if (!all.length || !w) return
    const em = parseFloat(getComputedStyle(this.crew).fontSize), room = Math.floor(w / (em * 9.2)), tight = room < Math.min(all.length, 3), show = tight ? Math.max(1, Math.floor((w - em * 10) / 38)) : room, many = all.length > show, kept = many && !tight ? show - 1 : show
    const newest = all.reduce((a, b) => b.at > a.at ? b : a)
    this.crew.toggleAttribute('data-tight', tight)
    all.forEach((b, i) => { b.hidden = i >= kept })
    let more = this.crew.querySelector('[data-more]'); const left = all.length - Math.min(kept, all.length)
    if (left) { more ??= $('<button type="button" data-do="card" data-more></button>'); more.textContent = tight ? `+${left}` : `${left} more at work`; more.setAttribute('aria-label', `${left} more at work`); this.crew.append(more) } else more?.remove()
    let told = this.crew.querySelector('[data-told]')
    if (tight) { told ??= $('<button type="button" data-do="go" data-told></button>'); told.call = newest.call; const html = `<b>${newest.call.name}</b> ${newest.html}`; if (told.html !== html) { told.html = html; told.innerHTML = html } this.crew.append(told) } else told?.remove()
  }
}
