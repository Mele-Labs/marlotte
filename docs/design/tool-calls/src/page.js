// The conversation around the card, and the prototype's own controls.
const root = document.documentElement, thread = document.querySelector('.thread'), scroll = document.querySelector('.scroll'), box = document.querySelector('.box')
const set = { show: 'long', look: 'sail', speed: '1', by: 'said', theme: 'midnight', reduce: 'off', text: '1', go: '96', whose: 'offline', says: 'more', ...Object.fromEntries(new URLSearchParams(location.hash.slice(1))) }
let turn, card, stick = true, answered, draft = ''
const you = t => $(`<p data-you>${esc(t)}</p>`), role = ps => $(`<div data-role>${ps.map(p => `<p>${esc(p)}</p>`).join('')}</div>`)
const ASKED = 'Make charts open with no signal. Keep what’s been downloaded for thirty days, and show how old a chart is.'

scroll.addEventListener('scroll', () => { stick = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 40; if (!stick) tail = false })
// With the list open he is reading, so nothing takes the page to its end.
// With the list open, the page stays with the newest work from the press that opened it until he presses or scrolls, and only
// while there is new work. The answer never pushes the list away.
let tail = false
const follow = () => { if (stick && (tail && turn?.live || !card?.open?.has('card'))) scroll.scrollTop = scroll.scrollHeight }

function composer() {
  const ask = turn?.asking, state = ask ? 'ask' : turn?.live ? 'live' : 'idle'
  if (box.dataset.state === state) return
  const at = box.contains(document.activeElement), field = box.querySelector('[data-composer] textarea')
  if (field && box.dataset.state !== 'ask') draft = field.value
  box.dataset.state = state
  if (ask) {
    box.innerHTML = `<section data-ask aria-label="Permission"><header><strong>Run this command?</strong><small>${some(ask.cmd.length, 'character')}</small></header><p>${esc(ask.of)}</p><pre tabindex="0">${esc(ask.cmd)}</pre><div><button type="button" class="primary" data-act="allow">Allow once</button><button type="button" data-act="deny">Deny</button></div><div data-composer><textarea rows="1" aria-label="Say what to do instead" placeholder="Or say what to do instead"></textarea><button type="button" data-act="instead" aria-label="Send" title="Send" disabled>${icon('send')}</button></div>${draft ? '<small>What you were writing is kept, and comes back after this.</small>' : ''}</section>`
  } else box.innerHTML = `<div data-composer><textarea rows="1" aria-label="Message First mate" placeholder="Message First mate"></textarea>${turn?.live ? `<button type="button" data-act="stop" aria-label="Stop" title="Stop">${icon('stop')}</button>` : `<button type="button" aria-label="Send" title="Send" disabled>${icon('send')}</button>`}</div>`
  const now = box.querySelector('textarea'); if (!ask) now.value = draft
  if (at) now.focus({ preventScroll: true })
}
box.addEventListener('input', () => { const b = box.querySelector('[data-act=instead]'); if (b) b.disabled = !box.querySelector('textarea').value.trim() })
box.addEventListener('click', e => {
  const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return
  if (act === 'allow') turn.allowed = true
  if (act === 'instead') turn.asking.refused = box.querySelector('textarea').value.trim()
  if (act === 'deny' || act === 'instead') turn.deny()
  if (act === 'stop') turn.over = 'stopped'
  if (set.speed === '0' && act !== 'stop') pick('speed', '1')
  draw()
})

// One card stays at the foot for as long as the turn goes on, and it is the whole turn's. When First mate says something, the
// work before it folds to one line above, and the card goes on below. When the turn is done, the card is the line that sums it up.
function chained(first) {
  const v = turn.views, now = v.findLastIndex(x => x.from <= turn.t)
  if (!card) {
    if (!turn.begun().length) return
    if (v[0].tell) thread.append(role(v[0].tell))
    card = new Card(turn, { by: set.by, look: 'sail' }); card.at = 0; card.reading = () => { stick = tail = false }; card.stay = () => { stick = tail = true }; card.following = () => stick; thread.append(card.el)
  }
  const y = card.el.offsetTop, put = [], add = el => { put.push(el); card.el.before(el) }
  // Work under a remark keeps the remark as its name. One or two actions under a message are shown as themselves.
  const fold = was => {
    const n = was.begun().length; if (!n) return
    const few = n < FEW && !was.said, old = few ? new Lines(was) : new Card(was, { by: set.by }); add(old.el); old.update(true); turn.cards.push(old)
    if (few) old.card.reading = card.reading; else { old.reading = card.reading; old.el.dataset.part = '' }
  }
  while (card.at < now) { fold(v[card.at]); const next = v[++card.at]; if (next.tell) add(role(next.tell)) }
  if (!turn.live && card.at < v.length) { fold(v[card.at]); card.at = v.length }
  if (put.length && !first && !calm()) { for (const el of put) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280 }); card.el.animate([{ transform: `translateY(${y - card.el.offsetTop}px)` }, { transform: 'none' }], { duration: 280, easing: EASE }) }
  for (const c of turn.cards) c.count()
  card.part = v[now]; card.update(first)
}
function draw(first) {
  if (!turn) return
  if (turn.views) chained(first); else {
  // Two calls are two lines. With the third they become the card.
  const few = turn.calls.length < FEW || turn.begun().length < FEW && turn.live
  if (!card || card instanceof Lines !== few) {
    const next = few ? new Lines(turn) : new Card(turn, { by: set.by, look: set.look })
    if (next instanceof Card) { next.reading = () => { stick = tail = false }; next.stay = () => { stick = tail = true }; next.following = () => stick }
    const was = card?.el, h = was?.offsetHeight; if (was) was.replaceWith(next.el); else thread.append(next.el)
    card = next; card.update(true)
    if (was && !few && !calm()) { const el = card.el; el.style.overflow = 'hidden'; el.animate([{ height: h + 'px', background: 'transparent' }, { height: el.offsetHeight + 'px' }], { duration: 220, easing: EASE }).onfinish = () => { el.style.overflow = '' } }
  } else card.update(first)
  }
  if (!turn.live && !answered) {
    answered = true; const mine = turn
    const said = turn.over === 'stopped' ? [] : turn.over === 'lost' ? ['Marlotte closed while I was working. I haven’t run anything again. Tell me to carry on, and I’ll look at what’s there first.']
      : set.show === 'one' ? ['212 charts are kept on the device.'] : turn.answer ? turn.answer : turn.calls.some(c => c.denied) ? ['Charts now open with no signal, from what’s kept on the device. I haven’t tried it on a phone, because you said no to that.', ...ANSWER.slice(1)] : ANSWER
    if (said.length) setTimeout(() => { if (mine !== turn) return; const el = role(said); thread.append(el); follow(); if (!first && !calm()) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280 }) }, first || calm() || !card.now || card.now.hidden || card.out ? 0 : 290)
  }
  composer(); follow()
}
function load(at) {
  draft = ''; delete box.dataset.state; turn = card = undefined; answered = false; stick = true; thread.replaceChildren(); ids = 0
  if (set.show === 'kinds') { kinds(); composer(); scroll.scrollTop = 0; return }
  thread.append(you(set.show === 'one' ? 'How many charts are kept on the device?' : ASKED))
  turn = new Turn(set.show === 'one' ? ONE() : at === 'many' ? many() : at?.startsWith?.('chain') ? chain() : at === 'weighty' ? weighty() : /^(chatty|old|oldend)$/.test(at) ? chatty(at !== 'chatty') : /^(five|nine)$/.test(at) ? crowd(LONG(), at === 'five' ? 5 : 9) : LONG())
  if (set.says === 'less') terse(turn)
  if (at === 'quiet') { turn.chapters = [{ n: 0, said: '', at: 0 }]; for (const c of turn.calls) c.ch = 0 }
  const crew = turn.calls.find(c => c.who === 'engineer') ?? {}, asks = turn.calls.find(c => c.asks)
  const hard = { hang, silence, trouble }[at]?.(turn)
  if (set.look === 'sail' && set.show !== 'one' && turn.chapters.some(c => c.said || c.tell)) partsOf(turn)
  if (at === 'oldend') turn.t = turn.to; else if (at === 'weighty' || at === 'chatty' || at === 'old') turn.t = turn.to - 6; else if (at === 'many') turn.t = turn.calls.at(-9).at + 2; else if (at !== undefined) {
    const inner = crew.calls.find(c => c.calls), test = turn.calls.find(c => c.cmd === TESTS)
    turn.allowed = ['end', 'trouble', 'chain', 'chainend'].includes(at)
    turn.t = { chain0: 0, chain: turn.chapters.findLast(c => c.tell)?.at - 42, chainend: turn.to, hang: hard?.at + 1290, silence: hard?.to + 190, trouble: hard, five: inner.at + 20, nine: inner.at + 20, lookout: inner.at + 20, test: test.at + 31, quiet: test.at + 31, ask: asks.at, end: turn.to, stopped: 231, lost: inner.at + 24 }[at] ?? Number(at)
    if (at === 'stopped' || at === 'lost') turn.over = at
  }
  draw(true)
}
function kinds() {
  const t = new Turn(LONG()); t.allowed = true; t.t = t.to
  const c = new Card(t), all = t.calls, find = f => all.find(f), made = (x, state, secs) => { const copy = { ...x, id: x.id + state }; const own = new Card(Object.assign(new Turn({ calls: [copy], chapters: [], to: 0 }), { t: t.to, state: k => k === copy ? state : t.state(k), secs: () => secs ?? t.secs(x), all: () => [copy] })); const el = own.call(copy, state); el.addEventListener('click', e => own.press(e)); if (x.kind !== 'crew' && (state === 'run' || state === 'wait')) el.querySelector('[data-mark]').innerHTML = lampHTML(state === 'wait' ? 'wait' : LAMP[x.kind]); return el }
  const sheet = (title, rows) => { const s = $(`<section data-sheet><h2>${title}</h2><div data-card data-few></div></section>`); s.lastElementChild.append(...rows); thread.append(s) }
  const read = find(x => x.kind === 'read'), search = find(x => x.kind === 'search'), web = find(x => x.kind === 'web' && !x.fails), edit = find(x => x.kind === 'edit'), run = find(x => x.asks), test = find(x => x.cmd === TESTS), test2 = t.calls.findLast(x => x.cmd === TESTS), ours = find(x => x.kind === 'marlotte'), crew = find(x => x.who)
  const each = [[read, 0], [search, 0], [web, 2], [edit, 0], [run, 74], [test2, 22], [ours, 0], [crew, 96]]
  sheet('While it runs', each.map(([x, s]) => made(x, 'run', s)))
  sheet('When it’s done', each.map(([x]) => made(x, 'ok')))
  sheet('When it doesn’t go to plan', [made(test, 'fail'), made(edit, 'fail'), made(run, 'wait', 0), made(find(x => x.refused), 'refused'), made(run, 'cut', 41), made(run, 'unknown', 41)])
  thread.querySelectorAll('[data-lamp]').forEach(lampsIn)
}

function pick(k, v) {
  const was = set[k]; set[k] = v
  if (k === 'theme') { root.dataset.theme = v; card?.scene?.paint() }
  if (k === 'reduce') { root.dataset.reduce = v; if (was !== v && turn?.views) load(set.go); else if (was !== v && turn && card) { const t = turn; card.el.remove(); const open = card.open?.has('card'); card = undefined; answered = true; const next = thread.children[1]; draw(true); if (next) next.before(card.el); if (open) card.whole(true, true) } else if (was !== v && set.show === 'kinds') load() }
  if (k === 'text') document.body.style.setProperty('--scale', v)
  if (k === 'says' && was !== v && turn) load(set.show === 'long' ? set.go : undefined)
  if (k === 'whose' && was !== v && turn) load(set.show === 'long' ? set.go : undefined)
  if (k === 'look' && was !== v && turn) load(set.show === 'long' ? set.go : undefined)
  if (k === 'by') card?.regroup?.(v)
  if (k === 'show') { if (v === 'one' && set.speed === '0') pick('speed', '1'); load(v === 'long' ? set.go : undefined) }
  if (k === 'go') load(v)
  for (const p of document.querySelectorAll('[data-pick]')) for (const b of p.children) b.setAttribute('aria-pressed', set[p.dataset.pick] === b.dataset.v)
  document.querySelector('[data-for=long]').hidden = set.show !== 'long'
}
document.querySelector('aside').addEventListener('click', e => { const b = e.target.closest('[data-pick] button'); if (b) pick(b.parentElement.dataset.pick, b.dataset.v) })
for (const k of ['theme', 'reduce', 'text', 'look', 'whose', 'says', 'by', 'speed']) pick(k, set[k])
pick('show', set.show)

let last = performance.now()
setInterval(() => {
  const now = performance.now(), dt = Math.min(1, (now - last) / 1000); last = now
  if (document.hidden || !turn?.live || turn.asking || set.speed === '0') return
  const asks = turn.calls.find(c => c.asks && !turn.allowed && !c.denied)
  turn.t = Math.min(turn.to, asks && asks.at > turn.t ? asks.at : Infinity, turn.t + dt * (set.show === 'one' ? 1 : Number(set.speed)))
  draw()
}, 200)
