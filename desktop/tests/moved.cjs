'use strict'
// What one change reaches: a long conversation has a card for every Voyage in it, and one answer is about one of them.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), { join } = require('node:path')
const { between, shown } = require('../moved.cjs')
const { worlds, quiz, conversation } = require('./fixtures/quiz-journal.cjs')
const { TOOL } = require('../quiz.cjs')
const V = 'reminders', OTHER = 'a-day-off'
const base = fs.mkdtempSync('/private/tmp/d21-moved-')
test.after(() => fs.rmSync(base, { recursive: true, force: true }))
const world = worlds(base, V)

test('one answer works out no other Voyage’s card, and the page is given only its own again', async () => {
  const w = await world()
  w.ask(OTHER)
  w.app = w.start(world.TITLED, () => {}, [{ slug: OTHER, title: 'A day off', status: 'open' }]); await w.app.idle()
  const { host } = w.app, out = [], again = [], worked = []
  const lines = shown(() => ({ card: i => { worked.push(i.input?.voyage); return host.card(i) }, given: i => host.given(i) }), i => again.push(i.id))
  // As own-session.cjs joins them.
  let talk
  talk = conversation({ connect: c => host.connect({ ...c, changed: only => lines.changed(talk?.thread ?? [], only) }) })
  for (const voyage of [V, OTHER]) talk.thread.push({ id: voyage, kind: 'tool', at: '2020-01-01T00:00:00Z', name: TOOL, input: { voyage, questions: quiz } })
  for (const i of talk.thread) out.push(lines.given(i).card.quiz.answers)
  assert.deepEqual(out, [[null, null, null], [null, null, null]])
  worked.length = 0
  host.act({ action: 'answer', question: host.view(V).questions[0].entry, pick: 0, words: '' }, V)
  assert.deepEqual([[...new Set(worked)], again], [[V], [V]])
  await w.app.idle(); host.moved([V])
  assert.deepEqual([[...new Set(worked)], [...new Set(again)]], [[V], [V]])
  assert.equal(lines.given(talk.thread[0]).card.quiz.answers[0].state, 'recorded')
  // Nothing else to say, nothing drawn again, whatever may have changed.
  again.length = 0
  host.moved()
  assert.deepEqual(again, [])
  // A Voyage that left the list says so, though nothing was read of it.
  await w.app.list([world.TITLED]); host.moved([V])
  assert.deepEqual([again, lines.given(talk.thread[1]).card.state], [[OTHER], 'gone'])
})
test('a line read between two changes is given again after the second', () => {
  let card = 1
  const again = [], i = { kind: 'you', about: { id: V } }, lines = shown(() => ({ card: () => card, given() {} }), () => again.push(card))
  lines.given(i)
  card = 2; lines.given(i)
  card = 1; lines.changed([i])
  assert.deepEqual(again, [1])
  lines.changed([i])
  assert.deepEqual(again, [1])
})
test('a look at the journal says which Voyages it found otherwise', () => {
  const view = (slug, more) => ({ state: 'ready', read: Math.random(), voyages: [Math.random()], voyage: { slug }, ...more }), rows = (...n) => n.map((through, i) => ({ slug: 'v' + i, through }))
  assert.deepEqual(between(view('v0'), view('v0'), rows(1, 1, 1), rows(1, 1, 1)), [])
  assert.deepEqual(between(view('v0'), view('v0'), rows(1, 1, 1), rows(1, 2, 1)), ['v1'])
  assert.deepEqual(between(view('v0'), view('v0'), rows(1, 1), rows(1, 1, 1)), ['v2'])
  assert.deepEqual(between(view('v0'), view('v0'), rows(1, 1, 1), rows(1, 1)), ['v2'])
  assert.deepEqual(between(view('v0'), view('v0', { steps: [1] }), rows(1), rows(1)), ['v0', 'v0'])
  assert.deepEqual(between(view('v0'), view('v1'), rows(1, 1), rows(1, 1)), ['v0', 'v1'])
  for (const [a, b] of [[null, view('v0')], [view('v0'), { state: 'empty' }], [view('v0'), view('v0', { lost: 'unreachable' })]]) assert.equal(between(a, b, [], []), undefined)
})

// ---- Joined with the journal ----
// An Engine of two Voyages, over a file. In 'down' it isn't there, and in 'no' it records nothing.
const { createHash } = require('node:crypto'), { write } = require('../decision-text.cjs'), { QUESTION } = require('../plan-approval.cjs')
const ENGINE = `#!${process.execPath}
const fs = require('node:fs'), { join } = require('node:path'), args = process.argv, at = f => args.includes(f) ? args[args.indexOf(f) + 1] : undefined
const home = process.env.MARLOTTE_FLEET_HOME, file = join(home, 'all.json'), mode = fs.readFileSync(join(home, 'mode'), 'utf8')
if (mode === 'down') { console.log('{"ok":false,"error":{"code":"unreachable"}}'); process.exit(2) }
const op = at('call'), input = JSON.parse(at('--input')), [kind, id] = at('--caller').split(':'), all = JSON.parse(fs.readFileSync(file, 'utf8')), T = '2026-12-16T21:30:00Z'
const say = (ok, more) => { console.log(JSON.stringify({ ok, ...more, receipt: { id: 'r', op, v: Number(at('--op-version')), caller: { kind, id, via: 'socket', uid: 501 }, at: 'now', outcome: 'ok' } })); process.exit(ok ? 0 : 1) }
const of = slug => all.filter(x => x.voyage === slug), waits = slug => of(slug).filter(x => x.body.status === 'requested' && !all.some(y => y.supersedes === x.id))
const row = slug => ({ voyage: slug, scope: of(slug).findLast(x => x.kind === 'voyage').body.scope, title: slug, goal: 'A goal', status: 'open', level: 'recorded', entries: of(slug).length, through: of(slug).at(-1).seq, waiting: waits(slug).length, last_recorded_at: T })
if (op === 'voyage.list') say(true, { result: { voyages: ['reminders', 'a-day-off'].map(row) } })
if (op === 'voyage.brief') say(true, { result: { voyage: row(input.voyage), assignments: [], handbacks: [], decisions: waits(input.voyage).map(x => ({ entry: x.id, question: x.body.question, waiting_on: 'owner' })), omitted: { steps: 0, assignments: 0, decisions: 0, handbacks: 0 } } })
if (op === 'voyage.entries') say(true, { result: { entries: of(input.voyage).filter(x => input.key ? x.key === input.key : !(x.seq <= input.after)) } })
if (op !== 'voyage.record' || mode === 'no') say(false, { error: { code: 'refused', reason: 'not_now', message: 'no' } })
const n = all.length + 1, entry = { ...input, id: 've_' + n, seq: n, key: at('--idempotency-key'), caller: at('--caller'), recorded_at: T, occurred_at: T, trust: 'asserted' }
fs.writeFileSync(file, JSON.stringify([...all, entry])); say(true, { result: { id: entry.id, seq: n } })
`
let engines = 0
async function joined(t) {
  const dir = join(base, 'engine' + engines++), home = join(dir, 'home'), state = join(dir, 'state'), cli = join(dir, 'cli')
  for (const d of [dir, home, state]) fs.mkdirSync(d, { mode: 0o700 })
  fs.writeFileSync(cli, ENGINE, { mode: 0o700 })
  const mode = m => fs.writeFileSync(join(home, 'mode'), m), all = () => JSON.parse(fs.readFileSync(join(home, 'all.json'), 'utf8'))
  const add = (...more) => fs.writeFileSync(join(home, 'all.json'), JSON.stringify(more.reduce((had, x) => [...had, { id: 've_' + (had.length + 1), seq: had.length + 1, key: 'k' + had.length, level: 'recorded', caller: 'agent:first-mate', trust: 'asserted', occurred_at: '2026-12-16T21:30:00Z', recorded_at: '2026-12-16T21:30:00Z', ...x }], fs.existsSync(join(home, 'all.json')) ? all() : [])))
  mode('')
  for (const voyage of [V, OTHER]) add({ voyage, kind: 'voyage', body: { title: voyage, goal: 'A goal', status: 'open', scope: 'ship' } }, ...quiz.map(q => ({ voyage, kind: 'decision', body: { ...write(q), status: 'requested', waiting_on: 'owner' } })))
  const handlers = {}, worked = [], page = {}
  const port = await require('../journal.cjs').open({ buildPlan: { journal: { cli, cliHash: createHash('sha256').update(ENGINE).digest('hex'), home, state, voyage: V, timeout: 20000 } } }, (n, fn) => { handlers[n] = fn }, () => {}, { poll: 3600e3 })
  t.after(() => port.close())
  const host = port.quiz, card = i => host.card(i).quiz?.answers.map(a => a && a.state)
  const give = i => { const { plan, quiz } = lines.given(i).card; page[i.id] = plan ? structuredClone(plan) : quiz?.answers.map(a => a && a.state) }
  const lines = shown(() => ({ card: i => { worked.push(i.id); return host.card(i) }, given: i => host.given(i) }), i => queueMicrotask(() => give(i)))
  let talk
  talk = conversation({ connect: c => host.connect({ ...c, changed: only => lines.changed(talk?.thread ?? [], only) }) })
  for (const voyage of [V, OTHER]) talk.thread.push({ id: voyage, kind: 'tool', at: '2020-01-01T00:00:00Z', name: TOOL, input: { voyage, questions: quiz } })
  const until = async (ok, what) => { for (let i = 0; i < 600; i++) { if (ok()) return; await new Promise(go => setTimeout(go, 25)) } assert.fail('waited for ' + what + ': ' + JSON.stringify([page, talk.thread.map(card)])) }
  await port.refresh(); await until(() => talk.thread.every(i => card(i)?.length === 3) && port.rulings.every().length === 2, 'both to be read'); talk.thread.forEach(give); worked.length = 0
  // A plan as First mate leaves it, and the question whether to go ahead.
  const plan = (voyage, steps, caller = 'agent:first-mate') => { const was = all().findLast(x => x.voyage === voyage && x.kind === 'plan'); add({ voyage, kind: 'plan', caller, ...(was ? { supersedes: was.id } : {}), body: { revision: (was?.body.revision ?? 0) + 1, steps: steps.map(s => ({ status: 'waiting', ...s })) } }); return all().at(-1).id }
  const approval = async voyage => {
    const id = all().findLast(x => x.voyage === voyage && x.kind === 'plan').id, line = { id: 'plan ' + voyage, kind: 'tool', at: '2020-01-01T00:00:00Z', name: 'mcp__marlotte__voyage_plan', input: { voyage } }
    add({ voyage, kind: 'decision', refs: [{ kind: 'url', id }], body: { question: QUESTION.question, options: QUESTION.choices.map(c => c.choice), status: 'requested', waiting_on: 'owner' } })
    await port.refresh(); await until(() => host.card(line).plan?.approval?.open, 'the plan of ' + voyage); talk.thread.push(line); give(line)
    return { line, press: () => handlers['quiz-act'](null, { action: 'approve', voyage, question: id }) }
  }
  return { port, host, handlers, talk, page, plan, approval, worked, mode, all, add, until, now: v => card(talk.thread.find(i => i.id === v)),
    press: (v, words = '') => handlers['quiz-act'](null, { action: 'answer', voyage: v, question: host.card(talk.thread.find(i => i.id === v)).quiz.questions[0].entry, pick: 0, words }) }
}
test('a Mission keeps the name a Voyage gave it while that Voyage was on screen only between two draws of the page', { timeout: 60_000 }, async t => {
  const w = await joined(t), names = () => w.handlers['operator-read']().journal.voyages.map(v => v.missionTitle)
  for (const voyage of [V, OTHER]) w.add({ voyage, kind: 'voyage', supersedes: w.all().find(x => x.voyage === voyage).id, body: { title: voyage, goal: 'A goal', status: 'open', scope: 'mission:studio' }, ...(voyage === OTHER ? require('../mission-names.cjs').write('STUDIO', 'studio') : {}) })
  // First mate starts one and then the next, and the page is given only the second.
  for (const voyage of [OTHER, V]) assert.equal(await w.handlers['journal-choose'](null, voyage), true)
  // Every look after that finds nothing new.
  for (let i = 0; i < 3; i++) { await w.port.refresh(); await new Promise(go => setTimeout(go, 300)) }
  assert.deepEqual(names(), ['STUDIO', 'STUDIO'])
})
test('of two names a Mission was given in the same second the page has the later, whichever Voyage is on screen', { timeout: 60_000 }, async t => {
  const w = await joined(t), names = () => w.handlers['operator-read']().journal.voyages.map(v => v.missionTitle), { write: name } = require('../mission-names.cjs')
  // This Engine records everything in one second. The later name is on the Voyage it lists first, then on the other.
  for (const [first, then] of [[OTHER, V], [V, OTHER]]) {
    for (const [voyage, said] of [[first, 'Studio ' + first], [then, 'STUDIO ' + first]]) w.add({ voyage, kind: 'voyage', body: { title: voyage, goal: 'A goal', status: 'open', scope: 'mission:studio' }, ...name(said, 'studio') })
    for (const voyage of [V, OTHER]) {
      assert.equal(await w.handlers['journal-choose'](null, voyage), true)
      await w.until(() => names().every(n => n === 'STUDIO ' + first), 'the later name with ' + voyage + ' on screen')
    }
  }
})
test('an answer to First mate, in a quiz or to a decision, ends an earlier Stop, and one that isn’t taken doesn’t', { timeout: 60_000 }, async t => {
  const w = await joined(t)
  for (const [what, act] of [['quiz', () => w.press(V)], ['decision', () => w.handlers['sitting-act'](null, { action: 'answer', target: w.handlers['operator-read']().journal.decisions[0].entry, answer: 'Yes' })]]) {
    w.talk.stopped = { after: 0 }
    assert.equal(await w.press(V, 'x'.repeat(3000)), 'too-long'); assert.ok(w.talk.stopped, what)
    assert.equal(await act(), true); assert.equal(w.talk.stopped, undefined, what)
    await w.port.sitting.idle(); await w.port.refresh()
  }
})
test('an answer the Engine turns away says so on its card, though nothing else moves', { timeout: 60_000 }, async t => {
  const w = await joined(t)
  for (const voyage of [V, OTHER]) {
    w.mode('no'); w.worked.length = 0
    assert.equal(await w.press(voyage), true)
    await w.until(() => w.now(voyage)[0] === 'refused', 'the refusal'); await new Promise(go => setImmediate(go))
    assert.deepEqual([w.page[voyage][0], [...new Set(w.worked)]], ['refused', [voyage]])
  }
})
test('an Approve kept while the Engine is away, for a plan replaced meanwhile, leaves Approve on the new one', { timeout: 60_000 }, async t => {
  const w = await joined(t)
  for (const voyage of [V, OTHER]) {
    w.plan(voyage, [{ id: 's1', title: 'One' }])
    const { line, press } = await w.approval(voyage)
    w.mode('down'); assert.equal(await press(), true); await w.port.sitting.idle(); await new Promise(go => setImmediate(go))
    assert.deepEqual([w.page[line.id].approval.answer.state, !!w.page[line.id].approval.open], ['waiting', false])
    w.plan(voyage, [{ id: 's1', title: 'Another' }])
    w.mode(''); await w.port.refresh()
    await w.until(() => w.host.card(line).plan.approval.open, 'Approve on the new plan'); await w.port.sitting.idle(); await new Promise(go => setTimeout(go, 300))
    assert.deepEqual(w.page[line.id], structuredClone(w.host.card(line).plan)); assert.ok(w.page[line.id].approval.open)
  }
})
test('a step queued behind another Voyage’s says which one, when that Voyage goes on to its next', { timeout: 60_000 }, async t => {
  for (const [first, then] of [[V, OTHER], [OTHER, V]]) {
    const w = await joined(t), how = {}, thread = [], steps = (...at) => [{ id: 's1', title: 'One', role: 'engineer', status: at[0] }, { id: 's2', title: 'Two', role: 'engineer', status: at[1] }], ENGINEER = 'agent:engineer'
    const m = { title: 'Engineer', role: 'engineer', thread: () => thread, trouble() {}, stopped: () => undefined, carries: i => i.keys ?? [], waiting: () => false, working: () => thread.length > 0, holds: () => true, direct: () => false, delivered: () => ({ ...how }), load() {}, told() {}, current: () => [],
      async write(text, about, [key]) { how[key] = 'sent'; thread.push({ kind: 'you', id: key, keys: [key], text, at: new Date().toISOString() }); return true } }
    w.port.handover.connect({ names: ['engineer'], member: name => name === 'engineer' ? m : undefined, project: () => undefined, async assign({ voyage, step, role }) { w.add({ voyage, kind: 'assignment', body: { step, holder: { role } } }); return 'ok' } })
    w.plan(first, steps('waiting', 'waiting')); await (await w.approval(first)).press(); await w.port.sitting.idle(); await w.port.refresh(); await w.until(() => thread.length === 1, 'the first step to go')
    w.plan(then, [{ id: 's1', title: 'Three', role: 'engineer' }]); const { line, press } = await w.approval(then); await press(); await w.port.sitting.idle(); await w.port.refresh()
    const after = () => { const x = w.page[line.id].steps[0].hand; return [x?.state, x?.after, x?.in] }
    await w.until(() => after()[0] === 'queued', 'it to be queued'); assert.deepEqual(after(), ['queued', 'One', first])
    // They put the first on hold and take up the next, and nothing changes in the Voyage of the one that waits.
    w.plan(first, steps('held', 'running'), ENGINEER); await w.port.refresh(); await new Promise(go => setTimeout(go, 1000))
    assert.deepEqual([after(), thread.length], [['queued', 'Two', first], 1])
  }
})
test('what the journal finds new is told by the Voyage it is in', { timeout: 60_000 }, async t => {
  const w = await joined(t)
  for (const voyage of [V, OTHER]) {
    await w.press(voyage); await w.until(() => w.page[voyage][0] === 'recorded', 'the answer'); await w.port.sitting.idle(); await w.port.refresh()
    await new Promise(go => setTimeout(go, 300))
    assert.deepEqual([w.page[voyage], [...new Set(w.worked)]], [w.now(voyage), [voyage]])
    w.worked.length = 0
  }
})
