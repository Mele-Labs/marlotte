// A turn at work, with no mark for each action: the count and the list have those.
//   The sea is the project's own painting, and moves on one stroke when an action begins. The lantern is on First mate's boat.
//   Crew put out in boats of their own, and come back when they are done.
const SLOTS = [[.5, 130], [.4, 178], [.62, 178]]
class Sail {
  constructor(turn, card) {
    this.turn = turn; this.gone = 0; this.boats = new Map()
    this.el = $(`<div data-scene="sail"><div data-far></div><div data-nearer></div><i data-dusk></i><button type="button" data-do="go" data-boat><i data-shine></i><img alt="" src="${SAILS}"><i data-lantern></i></button><button type="button" data-do="go" data-say></button><div data-crew></div></div>`)
    const q = s => this.el.querySelector(s); Object.assign(this, { far: q('[data-far]'), nearer: q('[data-nearer]'), boat: q('[data-boat]'), lantern: q('[data-lantern]'), say: q('[data-say]'), crew: q('[data-crew]') })
  }
  stroke(el) { if (!calm()) el.animate([{ rotate: '0deg', translate: '0 0' }, { rotate: '-2.2deg', translate: '0 -2px', offset: .35 }, { rotate: '0deg', translate: '0 0' }], { duration: 900, easing: 'ease-in-out' }) }
  update(calls, first) {
    const { turn } = this, ask = turn.asking, own = calls.filter(c => c.kind !== 'crew'), now = ask ?? own.findLast(c => turn.state(c) === 'run') ?? own.at(-1), s = turn.state(now)
    const n = own.length; if (this.n !== n) { if (!first && this.n !== undefined) this.stroke(this.boat); this.n = n; for (const [el, by] of [[this.far, 5], [this.nearer, 14]]) { while (el.children.length * 560 < n * by + 1500) el.append($('<i></i>')); el.style.transform = `translateX(${-n * by}px)` } }
    const lamp = ask ? 'wait' : s === 'run' ? LAMP[now.kind] : 'think'; if (this.lamp !== lamp) { this.lamp = lamp; this.lantern.innerHTML = lampHTML(lamp); lampsIn(this.lantern) }
    this.boat.call = this.say.call = now; this.boat.setAttribute('aria-label', plain(now, s)); this.el.toggleAttribute('data-asks', !!ask)
    const html = `<b>${words(now, s)}</b> <small>${ask ? 'Waiting on you' : took(turn.secs(now))}</small>`; if (this.html !== html) { this.html = html; this.say.innerHTML = html }
    const out = [], find = list => { for (const c of list) if (c.kind === 'crew') { if (turn.state(c) === 'run') out.push(c); find(turn.begun(c)) } }; find(calls)
    out.slice(0, 3).forEach((c, i) => {
      let b = this.boats.get(c.id); const its = turn.begun(c), at = its.findLast(o => o.kind !== 'crew')
      if (!b) { b = $(`<button type="button" data-do="go" data-skiff><i><img alt="" src="${FACES[c.who]}"><svg viewBox="0 0 48 16" aria-hidden="true"><path d="M1 1h46c-3 9-8 13-14 13H15C8 14 3 9 1 1z"/><path d="M1 1h46l-1 3H2z"/></svg></i><span></span></button>`); b.call = c; this.boats.set(c.id, b); this.crew.append(b); if (!first && !calm()) b.animate([{ opacity: 0, translate: '-150px -34px' }, { opacity: 1, translate: '0 0' }], { duration: 1100, easing: EASE }) }
      b.style.left = SLOTS[i][0] * 100 + '%'; b.style.top = SLOTS[i][1] - 40 + 'px'; b.style.maxWidth = `calc(${100 - SLOTS[i][0] * 100}% - 10px)`
      if (b.n !== its.length) { if (b.n !== undefined && !first) this.stroke(b.firstElementChild); b.n = its.length }
      const html = `<b>${c.name}</b> ${at ? words(at, turn.state(at)) : esc(c.of)}`; if (b.html !== html) { b.html = html; b.lastElementChild.innerHTML = html }
    })
    for (const [id, b] of this.boats) if (!out.some(c => c.id === id)) { this.boats.delete(id); if (first || calm()) b.remove(); else b.animate([{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '-150px -34px' }], { duration: 900, easing: 'ease-in', fill: 'forwards' }).onfinish = () => b.remove() }
  }
}
