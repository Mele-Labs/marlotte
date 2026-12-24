// Two windows, an agent and an Engine whose replies come late, out of order or never, in thousands of
// random orders: node --test workspace/blocks/orders-test.cjs
// A failure prints its seed. SEED=<n> runs that one alone and says each thing it did; RUNS=<n> sets how many.
const { test } = require('node:test'), assert = require('node:assert/strict')
require('node:module').registerHooks({ resolve: (id, c, next) => next(c.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, c) })
const a = require('./arrangement.ts'), { layouts } = require('../../desktop/layouts-main.cjs')
// SUBJECT names another module with the same `arranging`, to see what these find in it.
const { arranging } = require(process.env.SUBJECT ?? './state.ts')
const RUNS = Number(process.env.RUNS ?? 4000), STEPS = 45

const kinds = { 'needs-you': [5, 120], plan: [4, 160], crew: [3, 120], talk: [5, 280], page: [3, 80] }
const least = k => kinds[k]?.[0] ?? 3, shortest = k => kinds[k]?.[1] ?? 80
const b = (id, kind, more = {}) => ({ id, kind, shows: {}, height: 0, place: 0, ...more })
const usual = [[{ width: 0, blocks: [b('needs', 'needs-you'), b('plan', 'plan')] }, { width: 0, blocks: [b('crew', 'crew')] }]]
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y), copy = x => x === undefined ? x : JSON.parse(JSON.stringify(x))
const tick = () => new Promise(go => setImmediate(go))
// What the Engine refuses, as crates/marlotte-engine/src/places/layouts.rs has it.
function refuses(l) {
  if (l === null) return ''
  const name = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(s), value = s => typeof s === 'string' && s.length > 0 && Buffer.byteLength(s) <= 256 && !/\p{Cc}/u.test(s)
  if (!(l.v > 0)) return 'v'
  if (l.blocks.length > 32) return l.blocks.length + ' blocks'
  if (new Set(l.blocks.map(x => x.id)).size !== l.blocks.length) return 'two with one id'
  for (const x of l.blocks) {
    if (!name(x.id) || !name(x.kind) || !Object.keys(x.shows).every(name) || !Object.values(x.shows).flat().every(value)) return 'a name'
    if (![x.column, x.order, x.width, x.height].every(n => Number.isInteger(n) && n >= 0 && n <= 9999)) return 'a number'
  }
  return Buffer.byteLength(JSON.stringify(l)) > 16384 ? 'too large' : ''
}
// The same, whoever wrote it: what a window should show for it.
function shown(l, start) {
  if (!l || l.v !== 1) return start
  let x = a.settled(a.fromLayout(l), least, shortest)
  if (!a.all(x).some(y => y.kind === 'needs-you')) x = a.put(x, b(a.newId(x), 'needs-you'), { in: 'row', row: 0 }, least)
  return x
}
// How two blocks stand to each other, which someone moving a third leaves alone.
function stand(x, one, two) {
  const at = id => { const r = x.findIndex(row => row.some(c => c.blocks.some(y => y.id === id))), c = x[r].findIndex(c => c.blocks.some(y => y.id === id)); return [r, c, x[r][c].blocks.findIndex(y => y.id === id)] }
  const p = at(one), q = at(two), n = p.findIndex((v, i) => v !== q[i])
  return n + (p[n] < q[n] ? '<' : '>')
}

async function run(seed, tally = {}, say = () => {}) {
  let s = seed >>> 0
  const rnd = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32 }
  const int = n => Math.floor(rnd() * n), one = list => list[int(list.length)], count = what => { tally[what] = (tally[what] ?? 0) + 1 }
  const ships = {}, wire = [], windows = []
  // Some runs lose nothing, and in some nobody writes a whole new arrangement.
  let marks = 0, calm = rnd() < .5
  const wild = one([1, 3, 3])
  // ---- The Engine ----
  const place = (ship, voyage) => ((ships[ship] ??= { keys: new Map(), of: {} }).of[voyage ?? ''] ??= [{ number: 0, layout: null, by: '', did: [] }])
  const last = (ship, voyage) => place(ship, voyage).at(-1)
  function write(ship, voyage, base, layout, by, did) {
    const wrong = refuses(layout), all = place(ship, voyage), now = all.at(-1)
    assert.equal(wrong, '', `${by} sent a layout the Engine refuses`)
    if (now.number !== base) return { state: 'conflict', saved: { voyage, number: now.number, layout: copy(now.layout) } }
    if (!same(layout, now.layout)) all.push({ number: base + 1, layout: copy(layout), by, did })
    return { state: 'saved', saved: { voyage, number: all.at(-1).number, layout: copy(layout) } }
  }
  // Each message waits on the wire until it is picked, and can be lost on the way there or on the way back.
  const across = (does, w, loses) => new Promise((go, no) => wire.push({ w, run() {
    if (loses && !calm && rnd() < .12) { count('lost asks'); return no(Error('lost')) }
    const said = does()
    wire.push({ w, run() { if (loses && !calm && rnd() < .15) { count('lost replies'); return no(Error('lost')) } go(said) } })
  } }))

  // ---- A window ----
  function open(name, ship) {
    const w = { name, ship, voyage: 'v1', had: {}, mine: {}, undone: {}, seen: new Set(), chose: new Set(), sentFrom: {}, holding: false }
    const main = layouts({ check() {}, stopped: () => false, submit: go => go(), native: {
      listLayouts: voyage => across(() => ({ state: 'ok', list: { layouts: [undefined, voyage].map(v => ({ voyage: v, x: last(ship, v) })).filter(({ x }) => x.number).map(({ voyage, x }) => ({ voyage, number: x.number, layout: copy(x.layout) })) } }), w, true),
      setLayout: (text, key) => across(() => {
        const c = JSON.parse(text), done = ships[ship]?.keys.get(key)
        if (done) return done
        // Nothing is saved to another Ship or Voyage: it is one this window showed there.
        const where = c.voyage ?? ''
        assert.ok(c.layout === null || (w.had[where] ?? []).some(x => same(x, c.layout)), `${name} saved to ${ship} ${where || 'default'} what it never had there`)
        assert.ok(c.layout === null || c.layout.blocks.some(x => x.kind === 'needs-you'), 'saved without Needs you')
        assert.ok(c.layout || w.chose.has(where), `${name} put ${where || 'the default'} back to following, and he never chose that`)
        // Nor is someone else's put aside before this window showed it, or said that it is there.
        const now = last(ship, c.voyage)
        if (now.number === c.base && now.by !== name && now.number && !same(c.layout, now.layout)) assert.ok(w.seen.has(where + ' ' + now.number), `${name} saved over ${now.by}’s ${where || 'default'} ${now.number}, never shown here`)
        const said = write(ship, c.voyage, c.base, c.layout, name, w.did)
        ;(ships[ship] ??= { keys: new Map(), of: {} }).keys.set(key, said)
        if (said.state === 'saved') w.seen.add(where + ' ' + said.saved.number)
        count(said.state)
        return said
      }, w, true),
    } })
    const me = {}, port = { list: v => main.list(me, v).then(told), set: c => main.set(me, copy(c)).then(x => { say('  ', name, 'set', c.voyage ?? 'default', c.base, x.state); return told(x) }) }
    // What this window was given, whether or not it shows it yet.
    w.given = {}
    function told(said) {
      for (const x of said.state === 'ok' ? said.layouts : said.state === 'conflict' ? [said.saved] : []) w.given[(x.voyage ?? '') + ' ' + x.number] = x
      return said
    }
    w.of = arranging(port, { usual, least, shortest, stays: ['needs-you'] }, () => {})
    w.of.open(w.voyage)
    windows.push(w)
    return w
  }
  // What someone else's doing did to each block a window shows.
  function each(was, is) {
    const out = [{ what: 'order' }]
    for (const id of new Set([...a.all(was), ...a.all(is)].map(x => x.id))) {
      const x = a.find(was, id), y = a.find(is, id)
      if (!x || !y || x.kind !== y.kind) out.push({ what: y ? 'add' : 'remove', id })
      else { if (x.height !== y.height || x.most !== y.most) out.push({ what: 'height', id }); if (!same(x.shows, y.shows)) out.push({ what: 'shows', id }) }
    }
    return out
  }
  // After anything: what each window shows is whole, and what it was given it has shown.
  function look(w) {
    const now = w.of.now()
    assert.ok(a.all(now).some(x => x.kind === 'needs-you'), `${w.name} shows no Needs you`)
    assert.equal(new Set(a.all(now).map(x => x.id)).size, a.all(now).length, 'two blocks with one id')
    for (const x of a.all(now)) assert.ok(!x.height || x.height >= shortest(x.kind), `${x.id} is shorter than it can be`)
    for (const row of now) if (row.length > 1) { const w = a.widths(row); assert.ok(row.length <= 3 && Math.abs(w.reduce((x, y) => x + y, 0) - 12) < .01, 'a row that isn’t whole') }
    ;(w.had[w.voyage] ??= []).push(a.toLayout(now))
    for (const [key, x] of Object.entries(w.given)) {
      const [voyage, number] = [x.voyage ?? '', x.number], standing = voyage ? w.of.standing() : w.of.shipStanding()
      if (voyage && voyage !== w.voyage || w.seen.has(key)) continue
      if (standing === 'conflict' || same(voyage ? now : w.of.start(), shown(x.layout, voyage ? w.of.start() : usual))) {
        w.seen.add(voyage + ' ' + number)
        const from = w['at' + voyage] ?? 0, did = place(w.ship, voyage || undefined).filter(v => v.number > from && v.number <= number && v.by !== w.name).map(v => v.did)
        w['at' + voyage] = Math.max(from, number)
        // A lone move is known for what it is. Anything else is told by what it left (below).
        if (voyage && w.of.settled() && did.length === 1 && did[0].what === 'move') for (const m of [...(w.mine[voyage] ?? []), ...(w.undone[voyage] ?? [])]) m.since.push(did[0])
        // One that came to the same thing in the end took nothing away.
        if (!voyage && did.length && !same(w.start, w.of.start())) for (const m of w.mine.ship ?? []) m.since.push(...did)
      }
    }
    const was = (w.last ??= {})[w.voyage]
    if (was && w.holding && !w.own) assert.ok(same(was, now), `${w.name}’s page moved under him`)
    if (was && !w.own) {
      // While it follows the default by his own doing, only that learns of it. The rest do once someone else arranges it.
      const all = [w.mine, w.undone].map(x => x[w.voyage] ?? []), ends = all.map(x => x.at(-1)).filter(m => m?.gave), theirs = same(was, now) ? [] : each(was, now)
      if (w.of.own() && w.follows) theirs.push(...ends.flatMap(m => m.since))
      if (w.of.own() && (w.follows || theirs.length)) for (const m of all.flat()) m.arranged = true
      for (const m of !w.of.own() && ends.length ? ends : all.flat()) for (const x of theirs) if (!m.since.some(y => same(x, y))) m.since.push(x)
    }
    w.last[w.voyage] = now
    w.follows = !w.of.own()
    w.start = w.of.start()
    w.own = false
  }
  // One thing done to an arrangement: what it leaves, and to which blocks.
  function did(x) {
    const id = one(a.all(x)).id, kind = a.find(x, id).kind, what = one(['move', 'move', 'height', 'height', 'shows', 'width', 'remove', 'add', 'add'])
    if (what === 'height') return [a.tall(x, id, one([0, 160, 280, 12000, 200 + int(40) * 4]), rnd() < .3), { what, id }]
    if (what === 'shows') return kind === 'page' ? [a.showing(x, id, { page: 'p' + ++marks }), { what, id }] : [x, { what, id }]
    if (what === 'remove') return kind === 'needs-you' && a.all(x).filter(y => y.kind === kind).length === 1 ? [x, { what, id }] : [a.remove(x, id), { what, id }]
    if (what === 'width') { const r = int(x.length); return x[r].length < 2 ? [x, { what }] : [a.widen(x, r, int(x[r].length - 1), 2 + int(9), least), { what, ids: x[r].flatMap(c => c.blocks.map(y => y.id)) }] }
    const rest = what === 'move' ? a.remove(x, id) : x, block = what === 'move' ? a.find(x, id) : b(a.newId(x), one(['page', 'talk', 'plan', 'page']), { shows: { page: 'p' + ++marks } }), r = int(rest.length + 1)
    if (what === 'add' && rnd() < .08) block.shows.paragraphs = Array.from({ length: 60 }, (_, i) => 'x'.repeat(200) + i)
    let spot = { in: 'row', row: r }
    if (rest[r]) { const n = int(rest[r].length); if (rnd() < .7 && a.roomIn(rest[r], n, block.kind, least)) spot = { in: 'column', row: r, column: n, at: int(rest[r][n].blocks.length + 1) }; else if (a.roomBeside(rest[r], block.kind, least)) spot = { in: 'side', row: r, column: int(rest[r].length + 1) } }
    return [what === 'move' ? a.move(x, id, spot, least) : a.put(x, block, spot, least), { what, id: block.id }]
  }
  // Undo leaves alone what someone else has done since the change it takes back. His own arrangement, given up for the
  // default, comes back whole, and given up again it is the default.
  function undone(w, m, before) {
    const after = w.of.now()
    if (!m) return
    if (!w.of.own()) {
      assert.ok(m.followed && same(after, w.of.start()), `${w.name} follows the default, and didn’t before`)
      return assert.ok(!m.own || !m.since.length, `${w.name} followed the default over someone else’s ${m.since.map(o => o.what + ' ' + (o.id ?? ''))}`)
    }
    assert.ok(!m.followed || m.passed || m.since.length || w.of.shipNewer(), `${w.name} followed the default before, and doesn’t now`)
    if (m.gave && !(m.own && m.arranged)) return assert.ok(same(after, m.gave), `${w.name} didn’t get back what he gave up`)
    if (same(before, after) || !m) return
    count('undone'); if (m.since.length) count('undone beside someone else’s')
    for (const o of m.since) {
      const was = o.id && a.find(before, o.id), is = o.id && a.find(after, o.id), words = `${w.name} undid ${m.did.what} ${m.did.id ?? ''} over someone else’s ${o.what} ${o.id ?? ''}`
      // Taking one move back moves one block, and it is never the one someone else moved. All the others stand as they did.
      if (o.what === 'order' || o.what === 'move' && was) {
        const ids = a.all(before).map(y => y.id).filter(id => a.find(after, id)), kept = z => ids.every(x => x === z || ids.every(y => y === z || x >= y || stand(after, x, y) === stand(before, x, y)))
        assert.ok(!(o.what === 'move' && m.did.what === 'move' && m.did.id === o.id) && [undefined, ...ids].some(z => z !== (o.id ?? '') && kept(z)), words)
      }
      else if (o.what === 'width') { for (const id of o.ids) if (a.find(before, id) && m.did.what !== 'width') { const wide = x => x.flat().find(c => c.blocks.some(y => y.id === id))?.width; if (m.did.what === 'height' || m.did.what === 'shows') assert.equal(wide(after), wide(before), words) } }
      else if (o.what === 'remove') assert.ok(was || !is, words)
      else if (was) {
        assert.ok(is && is.kind === was.kind, words)
        if (o.what === 'height') assert.deepEqual([is.height, is.most], [was.height, was.most], words)
        if (o.what === 'shows') assert.deepEqual(is.shows, was.shows, words)
      }
    }
  }

  // ---- What can happen ----
  const agent = (ship = one(['s1', 's1', 's2']), voyage = one([undefined, 'v1', 'v1', 'v2'])) => {
    const now = last(ship, voyage), x = shown(now.layout, voyage ? shown(last(ship).layout, usual) : usual), r = rnd() * wild
    let layout, what = { what: 'all' }
    if (now.layout?.v === 2 && r < .5) return
    if (r < .1) layout = { v: 2, blocks: [] }
    else if (r < .25) layout = { v: 1, blocks: Array.from({ length: 32 }, (_, i) => ({ id: 'z' + i, kind: one(['page', 'crew', 'page']), shows: { page: 'p' + ++marks }, column: i * 10, order: 0, width: 0, height: 0 })) }
    else if (r < .35) layout = { v: 1, blocks: [0, 1, 2, 3].slice(0, 1 + int(4)).map(n => ({ id: 'y' + n, kind: one(Object.keys(kinds)), shows: { page: 'p' + ++marks }, column: one([n, n * 10]), order: 0, width: int(14), height: one([0, 1, 9999]) })) }
    else if (r < .4) layout = null
    else { const [next, d] = did(x); if (same(next, x)) return; layout = a.toLayout(next); what = d; if (refuses(layout)) return }
    if (new Set((layout?.blocks ?? []).map(y => y.column)).size !== (layout?.blocks.length ?? 0) && r >= .25 && r < .35) return
    say('agent', ship, voyage ?? 'default', what.what, what.id ?? '')
    write(ship, voyage, now.number, layout, 'the agent', what)
  }
  // `followed`: the Voyage followed the default before it. `gave`: what he had, when it follows the default after it.
  const mine = (w, d, followed, before) => (w.mine[w.voyage] ??= []).push({ did: d, since: [], followed, gave: w.of.own() ? undefined : before })
  const acts = {
    change(w) {
      if (!w.of.can()) return
      const before = w.of.now(), followed = !w.of.own(), whole = rnd() < .08, [next, d] = whole ? [w.of.start(), { what: 'all' }] : did(before)
      if (same(next, before)) return
      w.did = d
      const took = w.of.change(next)
      if (took === false) { count('refused as full'); assert.ok(refuses(a.toLayout(next)), 'refused what the Engine would keep'); assert.ok(same(w.of.now(), before), 'changed what it said it left'); return }
      if (same(w.of.now(), before)) return
      assert.ok(w.of.own(), 'his change isn’t his own')
      w.own = true; say(w.name, w.voyage, d.what, d.id ?? ''); mine(w, d, followed); w.undone[w.voyage] = []
    },
    follow(w) {
      if (!w.of.can() || !w.of.own() || w.of.shipNewer()) return
      const gave = w.of.now()
      w.did = { what: 'all' }; w.chose.add(w.voyage); w.of.toDefault(); count('back to the default'); say(w.name, w.voyage, 'back to the default')
      assert.ok(!w.of.own() && same(w.of.now(), w.of.start()), 'chose the default and doesn’t follow it')
      w.own = true; mine(w, w.did, false, gave); w.undone[w.voyage] = []
    },
    undo(w) {
      const m = (w.mine[w.voyage] ??= []).at(-1), before = w.of.now(), own = w.of.own()
      w.did = { ...m?.did, what: m?.did.what === 'remove' ? 'add' : m?.did.what === 'add' ? 'remove' : m?.did.what }
      const said = w.of.undo()
      if (!said) return
      assert.ok(!w.holding, 'undid while he holds a block')
      if (m) { m.own = own; if (m.followed) w.chose.add(w.voyage) }
      say(w.name, w.voyage, 'undo', JSON.stringify(said)); w.mine[w.voyage].pop()
      if (said.state === 'full' && m?.gave && !(m.own && m.arranged)) assert.ok(refuses(a.toLayout(m.gave)), 'said it was more than can be kept, and it isn’t')
      if (said.state !== 'done') { assert.ok(said.state === 'full' || !m?.gave || m.own && m.arranged, `${w.name} was refused what he gave up, and nobody else arranged it`); for (const x of w.mine[w.voyage]) x.arranged = true; count('said it was changed since'); assert.ok(same(w.of.now(), before), 'changed what it said it left'); return }
      w.own = true; undone(w, m, before); (w.undone[w.voyage] ??= []).push({ did: w.did, since: [], followed: !own, gave: w.of.own() ? undefined : before })
    },
    redo(w) {
      const m = (w.undone[w.voyage] ??= []).at(-1), before = w.of.now(), own = w.of.own()
      if (m) { m.own = own; if (m.followed) w.chose.add(w.voyage) }
      w.did = { ...m?.did, what: m?.did.what === 'remove' ? 'add' : m?.did.what === 'add' ? 'remove' : m?.did.what }
      const said = w.of.redo()
      if (!said) return
      say(w.name, w.voyage, 'redo', said.state); w.undone[w.voyage].pop()
      if (said.state === 'done') { w.own = true; undone(w, m, before); mine(w, w.did, !own, before) }
    },
    hold(w) { if (w.holding) w.of.release(); else w.of.hold(); w.holding = !w.holding; say(w.name, w.holding ? 'picks up' : 'puts down') },
    focus(w) { say(w.name, 'looks'); void w.of.look() },
    go(w) { w.voyage = w.voyage === 'v1' ? 'v2' : 'v1'; w.holding = false; w.of.open(w.voyage); w.follows = false; say(w.name, 'opens', w.voyage) },
    default(w) {
      if (!w.of.can()) return
      w.did = { what: 'all' }; (w.had[''] ??= []).push(a.toLayout(w.of.now()))
      if (w.of.makeDefault(w.of.now())) { say(w.name, w.voyage, 'is the default'); (w.mine.ship ??= []).push({ since: [] }); for (const m of w.mine[w.voyage] ?? []) m.passed = true }
    },
    undoDefault(w) {
      const m = (w.mine.ship ??= []).at(-1), before = w.of.start()
      w.did = { what: 'all' }; (w.had[''] ??= []).push(...(w.starts ?? [])); w.chose.add('')
      if (!m || !w.of.undoDefault()) return
      say(w.name, 'undoes the default'); count('default undone')
      assert.ok(!m.since.length, `${w.name} undid the default over someone else’s`)
      w.mine.ship = []
    },
    answer(w) { for (const which of ['voyage', 'ship']) if ((which === 'ship' ? w.of.shipStanding() : w.of.standing()) !== 'kept') { const how = (which === 'ship' ? w.of.shipStanding() : w.of.standing()) === 'unsaved' || rnd() < .5 ? 'mine' : 'others'; w.did = { what: 'all' }; say(w.name, which, how); const was = w.of.now(), followed = !w.of.own(); w.of[how](which); if (which !== 'ship' && !same(was, w.of.now())) { w.own = true; mine(w, w.did, followed, was); w.undone[w.voyage] = [] } if (which === 'ship') for (const m of w.mine.ship ?? []) m.since = []; count(how) } },
  }
  const often = ['change', 'change', 'change', 'change', 'undo', 'undo', 'redo', 'hold', 'focus', 'go', 'default', 'undoDefault', 'answer', 'focus', 'follow']
  const after = async () => { await tick(); for (const w of windows) { look(w); (w.starts ??= []).push(a.toLayout(w.of.start())) } }
  if (rnd() < .5) agent()
  open('one', 's1'); open('two', rnd() < .8 ? 's1' : 's2')
  await after()
  const deliver = () => wire.splice(rnd() < .6 ? 0 : int(wire.length), 1)[0]?.run()
  for (let i = 0; i < STEPS; i++) {
    const r = rnd()
    if (r < .06) while (wire.length) { deliver(); await after() }
    else if (r < .5 && wire.length) deliver()
    else if (r < .58) agent()
    // The one that is rare by chance: his is kept, someone else's is shown beside it, and he takes his back.
    else if (r < .63) { const w = one(windows); for (const go of [() => acts.change(w), () => agent(w.ship, w.voyage), () => acts.focus(w), () => acts.undo(w), () => rnd() < .5 && acts.redo(w)]) { while (wire.length) { deliver(); await after() } go(); await after() } }
    // And he gives his own up, the default changes elsewhere, he makes a change of his the default, and takes it all back.
    else if (r < .65) { const w = one(windows); for (const go of [() => acts.change(w), () => acts.follow(w), () => agent(w.ship), () => acts.focus(w), () => acts.change(w), () => acts.default(w), () => acts.undo(w), () => acts.undo(w)]) { while (wire.length) { deliver(); await after() } go(); await after() } }
    else { const w = one(windows); acts[one(often)](w) }
    await after()
  }
  // Left alone, every window ends up showing what the Engine has, and has nothing unsaved.
  calm = true
  for (let quiet = 0, i = 0; quiet < 3; i++) {
    assert.ok(i < 200, 'it never settles')
    while (wire.length) { wire.shift().run(); await after() }
    quiet = windows.every(w => w.of.settled()) ? quiet + 1 : 0
    for (const w of windows) { if (w.holding) acts.hold(w); if (w.of.settled()) void w.of.look(); else if (w.of.standing() !== 'kept' || w.of.shipStanding() !== 'kept') acts.answer(w); else acts.go(w) }
    await after()
  }
  while (wire.length) { wire.shift().run(); await after() }
  for (const w of windows) {
    const from = shown(last(w.ship).layout, usual)
    assert.ok(same(w.of.now(), shown(last(w.ship, w.voyage).layout, from)), `${w.name} doesn’t show what the Engine has`)
  }
}

test('no order of events loses a change, or saves one anywhere else', { skip: !!process.env.SEED }, async () => {
  const tally = {}, from = Number(process.env.FROM ?? 1), found = {}
  for (let seed = from; seed < from + RUNS; seed++) {
    try { await run(seed, tally) } catch (error) {
      if (!process.env.ALL) throw new Error(`SEED=${seed}: ${error.message}`, { cause: error })
      const what = error.message.split('\n')[0].replace(/\b(one|two|[a-z]\d+|needs|plan|crew|\d+)\b/g, '·'); (found[what] ??= []).push(seed)
    }
  }
  if (process.env.ALL) { for (const [what, seeds] of Object.entries(found)) console.log(seeds.length, what, 'SEED=' + seeds[0]); assert.deepEqual(Object.keys(found), []) }
  if (process.env.SAY) console.log(tally)
  // And each thing they are about did happen.
  if (RUNS >= 1000) for (const what of ['conflict', 'lost asks', 'lost replies', 'undone', 'undone beside someone else’s', 'said it was changed since', 'refused as full', 'default undone', 'back to the default', 'mine', 'others']) assert.ok(tally[what] > 20, `${what}: ${tally[what]}`)
})
test('one seed, said aloud', { skip: !process.env.SEED }, () => run(Number(process.env.SEED), {}, (...x) => console.log(...x)))
