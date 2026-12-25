'use strict'
// node --test desktop/tests/acceptance.cjs. What the owner is told they accepted, by the host and on each screen.
// With MARLOTTE_BIN=<cargo debug dir>, over a real Engine of its own, as scripts/check-conversation runs it.
// Without it, only the rules that need no Engine run.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path'), { createHash, randomUUID } = require('node:crypto')
const { spawn, execFileSync } = require('node:child_process')
const { open, returned, asks } = require('../acceptance.cjs')
const journal = require('../journal.cjs')
const out = fs.mkdtempSync(join(require('node:os').tmpdir(), 'acceptance-'))
after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/components/journal.ts', 'workspace/components/deck.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const screens = require(join(out, 'components/journal.js')), deck = require(join(out, 'components/deck.js'))
const words = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

const ENGINEER = 'agent:engineer', OWNER = 'person:owner', V = 'count', LOG = [{ kind: 'file', id: '/private/tmp/check.log', sha256: 'a'.repeat(64) }]
test('an acceptance covers the result on show at the press, and nothing recorded since', () => {
  let seq = 0
  const e = (kind, body, more) => ({ id: 've_' + ++seq, seq, kind, caller: ENGINEER, body, ...more })
  const steps = [{ id: 's', title: 'Count', outcome: 'A number', status: 'done' }]
  const plan = e('plan', { revision: 1, steps }), work = e('assignment', { step: 's', holder: { role: 'engineer' } }), back = o => e('handback', { assignment: work.id, outcome: o })
  const one = back('3'), two = back('4'), yes = e('acceptance', { assignment: work.id, accepted_by: 'owner', judgment: 'Accepted.' }, { caller: OWNER })
  const of = (all, shown = []) => { const w = open(all, { pressed: x => x === yes, saw: () => shown }), got = w.of(work.id); return [got.own, got.on?.id, got.covers, w.accepted()] }
  const saw = h => [{ handback: h.id, step: asks(steps[0]) }]
  assert.deepEqual(of([plan, work, one, yes], saw(one)), [true, one.id, true, true])
  // It landed a moment before the press reached the Engine, so the owner never saw it.
  assert.deepEqual(of([plan, work, one, two, yes], saw(one)), [true, one.id, false, false])
  assert.deepEqual(of([plan, work, one, two, yes], saw(two)), [true, two.id, true, true])
  // A press kept without what was on show: sure with one result to accept, and not with two.
  assert.deepEqual(of([plan, work, one, yes]), [true, one.id, true, true])
  assert.deepEqual(of([plan, work, one, two, yes]), [false, two.id, true, false])
  // The step asked for something else by the time it was recorded.
  assert.deepEqual(of([plan, work, one, yes], [{ handback: one.id, step: asks({ title: 'Count again', outcome: 'A number' }) }]), [true, one.id, true, false])
  assert.equal(open([]).accepted(), false)
  // Started again after it was accepted, it is under way, until a result comes of that.
  const moved = (revision, status) => e('plan', { revision, steps: [{ ...steps[0], status }] })
  const started = [plan, work, one, yes, moved(2, 'running')]
  assert.deepEqual(of(started, saw(one)).at(-1), false)
  assert.deepEqual(of([...started, back('5')], saw(one)).slice(2), [false, false])
})

test('a step is in the hands of whoever was given it, until they hand it back, and again once it is started again', () => {
  let seq = 0
  const e = (kind, body, more) => ({ id: 've_' + ++seq, seq, kind, caller: ENGINEER, body, ...more })
  const plan = (revision, status, more) => e('plan', { revision, steps: [{ id: 's', title: 'Count', outcome: 'A number', status, ...more }] })
  const running = plan(1, 'running'), E = { role: 'engineer', provider: 'claude' }, given = e('assignment', { step: 's', holder: { ...E, harness: 'private' } }), back = e('handback', { assignment: given.id, outcome: '3' })
  const of = (...all) => open(all).inHand()
  assert.deepEqual([of(), of(running), of(running, given), of(running, given, back)], [[], [], [E], []], 'and nothing else of them')
  const no = e('return', { assignment: given.id, handback: back.id, reason: 'Again' }, { caller: OWNER })
  assert.deepEqual(of(running, given, back, no), [], 'sent back, nobody has started it again')
  const newer = e('handback', { assignment: given.id, outcome: '4' })
  assert.deepEqual([[running, given, back], [running, given, back, no], [running, given, back, no, newer], [running, given, back, no, plan(2, 'waiting')]].map(all => returned(open(all))), [0, 1, 0, 0], 'and the list says so')
  const done = plan(2, 'done'), anew = plan(3, 'running')
  assert.deepEqual([of(running, given, back, done), of(running, given, back, done, anew), of(running, given, back, done, anew, e('handback', { assignment: given.id, outcome: '4' }))], [[], [E], []])
  assert.deepEqual(of(running, given, plan(4, 'running', { outcome: 'A list' })), [], 'given out for what the step no longer asks')
  const theirs = e('assignment', { step: 's', holder: { role: 'lookout' } })
  assert.deepEqual(of(running, given, theirs), [{ role: 'lookout' }], 'given to somebody else since')
  assert.deepEqual(of(running, given, theirs, e('handback', { assignment: theirs.id, outcome: '5' })), [], 'and the first of them doesn’t have it back')
  for (const status of ['waiting', 'queued', 'held', 'failed', 'done']) assert.deepEqual(of(plan(1, status), given), [], status)
})

const bin = process.env.MARLOTTE_BIN, real = (name, fn) => test(name, { skip: !bin && 'not run: needs MARLOTTE_BIN, the Engine that WALK=acceptance scripts/check-conversation builds', timeout: 60_000 }, fn)
let engine, base
after(() => { engine?.kill('SIGKILL'); if (base) fs.rmSync(base, { recursive: true, force: true }) })
const wait = ms => new Promise(go => setTimeout(go, ms))
let made = 0
// A Voyage of one step whose result the owner has just accepted in the app.
async function accepted() {
  if (!engine) {
    base = fs.mkdtempSync('/private/tmp/d21-crew-')
    fs.mkdirSync(join(base, 'home'), { mode: 0o700 })
    fs.copyFileSync(join(bin, 'marlotte'), join(base, 'cli')); fs.chmodSync(join(base, 'cli'), 0o700)
    engine = spawn(join(bin, 'marlotte-fleetd'), { env: { HOME: base, PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: join(base, 'home') }, stdio: 'ignore' })
    // A freshly copied one can take long to start on a busy Mac. One that ended is said to have.
    const up = () => fs.existsSync(join(base, 'home/fleet.sock'))
    for (let i = 0; i < 900 && !up() && (engine.exitCode ?? engine.signalCode) === null; i++) await wait(50)
    if (!up()) { const { exitCode, signalCode } = engine; engine.kill(); engine = undefined; throw Error('The Engine didn’t start: ' + (exitCode ?? signalCode ?? 'no answer in 45 s')) }
  }
  const cli = join(base, 'cli'), home = join(base, 'home'), voyage = V + ++made, state = join(base, 'state' + made)
  fs.mkdirSync(state, { mode: 0o700 })
  const call = (caller, op, input, key = []) => {
    try { return JSON.parse(execFileSync(cli, ['--json', '--caller', caller, 'call', op, '--op-version', '2', ...key, '--input', JSON.stringify(input)], { env: { MARLOTTE_FLEET_HOME: home, PATH: '/usr/bin:/bin' }, encoding: 'utf8' })).result }
    catch (error) { throw Error(error.stdout || error.message) }
  }
  const record = (kind, body, { by = ENGINEER, supersedes, refs, key = randomUUID() } = {}) =>
    call(by, 'voyage.record', { voyage, kind, level: 'recorded', body, ...(supersedes ? { supersedes } : {}), ...(refs ? { refs } : {}) }, ['--idempotency-key', key]).id
  let revision = 0, planned
  const plan = (step, more = []) => planned = record('plan', { revision: ++revision, steps: [{ id: 's', title: 'Count', outcome: 'A number', status: 'done', ...step }, ...more] }, planned ? { supersedes: planned } : {})
  record('voyage', { title: 'Count the notes', goal: 'A number', scope: 'ship', status: 'open' }, { by: OWNER })
  plan()
  const work = record('assignment', { step: 's', holder: { role: 'engineer' } })
  const report = (outcome, supersedes) => record('handback', { assignment: work, outcome }, { supersedes })
  const first = report('There are 3.')
  const binding = { cli, cliHash: createHash('sha256').update(fs.readFileSync(cli)).digest('hex'), home, state, voyage, timeout: 5000 }
  let handlers, port
  const start = async () => {
    await port?.close()
    handlers = {}
    port = await journal.open({ buildPlan: { journal: binding } }, (name, fn) => { handlers[name] = fn }, () => {}, { poll: 3600e3 })
    after(() => port.close())
    await port.refresh()
  }
  await start()
  const settle = async () => { await port.sitting.idle(); await port.refresh(); await port.sitting.idle(); await port.refresh() }
  const see = async () => { await settle(); return handlers['operator-read']().journal }
  const press = async (action, more) => { const out = await handlers['sitting-act'](null, { action, target: work, ...more }); await settle(); return out }
  const choose = async slug => { await port.refresh(); return handlers['journal-choose'](null, slug) }
  // As First mate's conversation joins, with nothing given yet.
  const talk = () => port.rulings.connect({ asking: () => [], delivered: () => undefined, since: () => undefined, load() {} })
  const w = { home, cli, talk, choose, quiz: r => handlers['quiz-act'](null, r), port: () => port, act: action => handlers['sitting-act'](null, action), record, report, plan, state, first, work, see, press, start, call, voyage, entries: () => call('app:observer', 'voyage.entries', { voyage }).entries }
  assert.equal(await press('accept', { judgment: 'Accepted.', handback: first }), true)
  assert.equal(said(await see()), true)
  return w
}
// What every screen says of the Voyage. They agree, or this fails.
function said(v) {
  const row = v.voyages.find(r => r.slug === v.voyage.slug), page = words(screens.journalHTML(v)), step = words(screens.stepHTML(v, 's'))
  const all = [!!row.accepted, screens.voyageState(row) === 'Accepted', /<small data-rail-work>Accepted/.test(screens.railVoyage(row)),
    /data-accepted-work/.test(screens.journalHTML(v))]
  const one = [/class="phase" data-tone="quiet">.*?<span>Accepted<\/span>/s.test(screens.journalHTML(v)), !!v.steps[0].accepted]
  for (const same of v.steps.length > 1 ? [all, one] : [[...all, ...one]]) assert.equal(new Set(same).size, 1, JSON.stringify(same) + page + step)
  return all[0]
}
// The Voyage's own tabs that tell of its steps, beside a step's page.
const tabs = v => words([screens.journalHTML(v), screens.planHTML(v), screens.resultsHTML(v)].join(' | '))
const lookAt = async w => { const v = await w.see(), html = screens.stepHTML(v, 's'); return { v, html, step: words(html), page: tabs(v), home: words(screens.homeHTML(v)) } }

real('they close it and open it again, over a restart, and the Engine has all of it as it was', async () => {
  const w = await accepted(), press = async action => { const { voyage } = await w.see(); return w.quiz({ action, voyage: w.voyage, question: String(voyage.through) }) }
  const before = w.entries().length
  assert.equal(await press('close'), true)
  await w.start()
  const closed = await w.see()
  assert.deepEqual([closed.voyage.status, closed.voyage.title, closed.voyage.goal, closed.closed.by, closed.closed.outside], ['done', 'Count the notes', 'A number', 'owner', undefined])
  assert.equal(await press('close'), true, 'closed already')
  assert.equal(await press('reopen'), true)
  const again = await w.see()
  assert.deepEqual([again.voyage.status, again.closed, said(again)], ['open', undefined, true])
  assert.deepEqual(w.entries().slice(before).map(x => [x.kind, x.caller, x.body.status]), [['voyage', 'person:owner', 'done'], ['voyage', 'person:owner', 'open']])
  assert.deepEqual(require('../presses.cjs').book(w.state).shuts().map(({ at, ...x }) => x), [{ key: w.entries().at(-1).key, voyage: w.voyage, action: 'reopen' }], 'kept for First mate')
  w.report('There are 5.')
  assert.equal(await press('close'), 'changed', 'a newer result waits for them')
})

for (const [name, change] of [['newer', w => w.report('There are 4.')], ['edited', w => w.report('There are 4.', w.first)]])
  real(`a ${name} result is shown in full as changed since they accepted, and waits again, over a restart`, async () => {
    const w = await accepted()
    const now = change(w)
    for (let i = 0; i < 2; i++) {
      const { v, html, step, page, home } = await lookAt(w)
      assert.equal(said(v), false)
      assert.match(step, /Changed after you accepted it\. It’s finished and waiting for you\./)
      assert.match(step, /First result There are 3\..*You accepted it · .*new result.*There are 4\./)
      assert.doesNotMatch(step + page, /Accepted by you/)
      assert.match(page, /Needs you/); assert.match(home, /Changed after you accepted it/)
      assert.match(html, /data-sitting-action="accept"/)
      await w.start()
    }
    // The Engine takes no send-back of an assignment once any of it was accepted, so none is offered, and the page says so.
    assert.throws(() => w.record('return', { assignment: w.work, handback: now, reason: 'No' }, { by: OWNER }), /already_accepted/)
    const { html, step } = await lookAt(w)
    assert.doesNotMatch(html, /data-return-open/); assert.match(step, /Accepted work can’t be sent back\. To have it changed, tell First mate\./)
    // A press on a page still showing the first one takes nothing.
    assert.equal(await w.press('accept', { judgment: 'Accepted.', handback: w.first }), 'changed')
    assert.equal(w.entries().filter(x => x.kind === 'acceptance').length, 1)
    assert.equal(await w.press('accept', { judgment: 'Accepted.', handback: now }), true)
    const after = await lookAt(w)
    assert.equal(said(after.v), true)
    assert.match(after.page, /Accepted 1 Step 1, Count E Engineer There are 4\. Accepted by you/)
  })
real('new work for a step they accepted, as First mate reports it, waits as changed and can be sent back', async () => {
  const w = await accepted()
  const again = w.record('assignment', { step: 's', holder: { role: 'engineer' } })
  assert.equal(said(await w.see()), false)
  const back = w.record('handback', { assignment: again, outcome: 'There are 4.' })
  const { v, step, html } = await lookAt(w)
  assert.equal(said(v), false)
  assert.match(step, /Changed after you accepted it\..*First result There are 3\..*You accepted it.*There are 4\./)
  assert.match(html, /data-return-open/)
  assert.equal(await w.press('return', { reason: 'Say it in words', target: again, handback: back }), true)
  assert.equal(said(await w.see()), false)
  assert.equal(w.entries().filter(x => x.kind === 'return').length, 1)
})
real('a result sent back under the owner’s name without a press here is never said to be sent back by them', async () => {
  const w = await accepted(), look = async () => { const v = await w.see(); return words(screens.stepHTML(v, 't')) + words(screens.journalHTML(v)) + words(screens.homeHTML(v)) }
  w.plan({}, [{ id: 't', title: 'Tell them', status: 'done' }])
  const sent = async press => {
    const work = w.record('assignment', { step: 't', holder: { role: 'engineer' } }), back = w.record('handback', { assignment: work, outcome: 'There are 5.' })
    await w.see()
    if (press) assert.equal(await w.press('return', { reason: 'In words', target: work, handback: back }), true)
    else w.record('return', { assignment: work, handback: back, reason: 'In words' }, { by: OWNER })
    const was = await look()
    w.record('handback', { assignment: work, outcome: 'There are 6.' })
    return was + await look()
  }
  const other = await sent(false)
  assert.match(other, /It was sent back · .*In words/s); assert.match(other, /Changed after it was sent back/)
  assert.doesNotMatch(other, /[Yy]ou sent (it )?back/)
  const own = await sent(true)
  assert.match(own, /You sent it back · .*In words/s); assert.match(own, /Changed after you sent it back/)
})
for (const [how, change, title] of [['changed', w => w.report('There are 4.'), 'Count'], ['reworded', w => w.plan({ title: 'Count twice' }), 'Count twice']]) real(`one ${how} since they accepted it, in a Voyage that isn’t open, needs them on Home without another read of it`, async () => {
  const w = await accepted()
  change(w)
  const slug = w.voyage + '-next'
  w.call(OWNER, 'voyage.record', { voyage: slug, kind: 'voyage', level: 'recorded', body: { title: 'Next', goal: 'More', scope: 'ship', status: 'open' } }, ['--idempotency-key', randomUUID()])
  w.talk()
  assert.equal(await w.choose(slug), true)
  let v
  for (let i = 0; i < 30 && !v?.voyages.find(r => r.slug === w.voyage)?.changed; i++) v = await w.see()
  assert.equal(v.voyage.slug, slug)
  assert.deepEqual(v.voyages.find(r => r.slug === w.voyage).changed, [{ n: 1, title }])
  assert.match(words(screens.homeHTML(v)), RegExp(`Review step 1, ${title} Count the notes · Changed after you accepted it Open`))
  assert.equal(screens.voyageStands(v, v.voyages.find(r => r.slug === w.voyage)).word, 'Waiting on you')
})
real('a finished result in a Voyage that isn’t open needs them, until it is sent back, whether or not First mate’s conversation has joined', async () => {
  const w = await accepted()
  w.plan({}, [{ id: 't', title: 'Tell the harbour', status: 'done' }])
  const work = w.record('assignment', { step: 't', holder: { role: 'engineer' } }), back = w.record('handback', { assignment: work, outcome: 'It is written.' })
  const slug = w.voyage + '-next'
  w.call(OWNER, 'voyage.record', { voyage: slug, kind: 'voyage', level: 'recorded', body: { title: 'Next', goal: 'More', scope: 'ship', status: 'open' } }, ['--idempotency-key', randomUUID()])
  assert.equal(await w.choose(slug), true)
  const row = v => v.voyages.find(r => r.slug === w.voyage), look = async n => { let v; for (let i = 0; i < 30 && (!v || row(v).unread || row(v).finished?.length !== n); i++) v = await w.see(); return v }
  const v = await look(1), home = words(screens.homeHTML(v))
  assert.deepEqual(row(v).finished, [{ n: 2, title: 'Tell the harbour', by: 'engineer' }])
  assert.match(home, /Review step 2, Tell the harbour Count the notes · Engineer handed it back Open/)
  assert.equal(screens.voyageStands(v, row(v)).word, 'Waiting on you')
  w.talk()
  // Sent back, it waits for the crew. Handed in again, for them.
  w.record('return', { assignment: work, handback: back, reason: 'Shorter' }, { by: OWNER })
  assert.doesNotMatch(words(screens.homeHTML(await look(undefined))), /Tell the harbour/)
  w.record('handback', { assignment: work, outcome: 'It is short.' })
  assert.match(words(screens.homeHTML(await look(1))), /Review step 2, Tell the harbour/)
  // Open, it is listed once, as the Voyage on show.
  assert.equal(await w.choose(w.voyage), true)
  assert.equal(words(screens.homeHTML(await w.see())).match(/Review step 2, Tell the harbour/g).length, 1)
})
for (const [name, change, was, now] of [['title', { title: 'Count the words' }, 'Count', 'Count the words'], ['outcome', { outcome: 'A list' }, 'Count A number', 'Count A list']])
  real(`with its ${name} changed, a step they accepted waits for them again, with the old words and the new`, async () => {
    const w = await accepted(), step = v => v.steps[0]
    w.plan(change)
    for (let i = 0; i < 2; i++) {
      const { v, html, step: text, page, home } = await lookAt(w)
      assert.equal(said(v), false)
      assert.match(text, /Changed after you accepted it\. It’s finished and waiting for you\./)
      assert.match(text, RegExp(`When you accepted it ${was} Now ${now}`))
      assert.match(page, /Needs you/); assert.match(home, /Review step 1.*Changed after you accepted it/)
      assert.match(html, /data-sitting-action="accept"/); assert.doesNotMatch(html, /data-return-open/)
      assert.doesNotMatch(text + page, /Accepted by you/)
      assert.equal(screens.voyageStands(v, v.voyages.find(r => r.slug === w.voyage)).word, 'Waiting on you')
      await w.start()
    }
    assert.equal(await w.press('accept', { judgment: 'Accepted.', handback: w.first }), true)
    const after = await lookAt(w)
    assert.equal(said(after.v), true)
    assert.doesNotMatch(after.step, /When you accepted it|Changed after/)
    assert.equal(!!step(after.v).accepted, true)
    // Reworded again, with the app open all along.
    w.plan({ title: 'Count twice' })
    assert.equal(said(await w.see()), false)
    assert.equal(await w.press('accept', { judgment: 'Accepted.', handback: w.first }), true)
    assert.equal(said(await w.see()), true)
  })

real('a result whose step changed is shown with no Accept while the change waits for them, and the plan is all that needs them', async () => {
  const { QUESTION } = require('../plan-approval.cjs'), w = await accepted(), AGAIN = 'Once you approve the plan, this will be done again.'
  const change = more => { const plan = w.plan({ status: 'waiting', ...more }); w.record('decision', { question: QUESTION.question, options: QUESTION.choices.map(c => c.choice), status: 'requested', waiting_on: 'owner' }, { by: 'agent:first-mate', refs: [{ kind: 'url', id: plan }] }) }
  change({ title: 'Count twice' })
  const { v, html, step, home } = await lookAt(w), results = words(screens.resultsHTML(v))
  assert.equal(v.steps[0].assignment.redo, 'plan'); assert.equal(said(v), false)
  for (const text of [step, results]) { assert.equal(text.split(AGAIN).length, 2, text); assert.match(text, /There are 3\./); assert.match(text, /Changed after you accepted it/) }
  assert.doesNotMatch(html + screens.resultsHTML(v), /data-sitting-action="(accept|return)"|data-return-open/)
  assert.doesNotMatch(home, /Review step 1, Count twice/); const row = v.voyages.find(r => r.slug === w.voyage); assert.deepEqual([row.changed, row.finished], [undefined, undefined])
  // Pressed on a page from before that, it is refused with the reason, and nothing is recorded.
  const count = w.entries().length
  for (const more of [{ judgment: 'Accepted.' }, { reason: 'Shorter' }]) assert.equal(await w.press(more.reason ? 'return' : 'accept', { ...more, handback: w.first }), 'again')
  assert.equal(w.entries().length, count)
  // Put back as it was, it is accepted as before.
  w.plan(); assert.equal(said(await w.see()), true)
})

real('above Accept, a step with other words than its result was made for says so once, and one done again or that will count again says that', async () => {
  const SINCE = 'This step changed after the work was assigned.'
  for (const change of [{ title: 'Count twice' }, { outcome: 'A list' }]) {
    const w = await accepted(); w.plan(change); const v = await w.see()
    for (const html of [screens.stepHTML(v, 's'), screens.resultsHTML(v)]) { assert.equal(words(html).split(SINCE).length, 2, words(html)); assert.ok(html.indexOf(SINCE) < html.indexOf('data-sitting-action="accept"')) }
  }
  const w = await accepted(); w.plan({ status: 'waiting' }); const v = await w.see(), as = (more, html = v => screens.resultsHTML(v)) => words(html({ ...v, steps: [{ ...v.steps[0], assignment: { ...v.steps[0].assignment, ...more } }] }))
  // One that counts again hasn't changed since they accepted it, so nothing says it has.
  for (const html of [screens.resultsHTML, v => screens.stepHTML(v, 's'), screens.journalHTML, screens.homeHTML]) assert.doesNotMatch(as({ redo: 'plan', stays: true }, html), /Changed after you accepted it|(^|\s)\.(\s|$)/)
  assert.match(as({}), /Changed after you accepted it\./); assert.match(as({ redo: 'plan', stays: true }, v => screens.stepHTML(v, 's')), /this result counts again\./)
  assert.equal(v.steps[0].assignment.redo, 'again'); assert.match(as({}), /This is to be done again\./); assert.match(as({ redo: 'plan', stays: true }), /Once you approve the plan, this result counts again\./)
  assert.match(as({ redo: 'plan', stays: true, acceptedBefore: undefined }), /Once you approve the plan, this result will wait for you again\./)
})

for (const [name, change] of [
  ['the step failed', w => w.plan({ status: 'failed' })], ['the step is held', w => w.plan({ status: 'held' })], ['the step waits', w => w.plan({ status: 'waiting' })],
  ['a later check failed', w => w.record('verification', { assignment: w.work, run_by: 'reviewer', candidate: 'abc1234', command: 'npm test', exit_code: 1, independent: true }, { by: 'agent:reviewer', refs: LOG })],
  ['a step was added', w => w.plan({}, [{ id: 't', title: 'Tell them', status: 'waiting' }])],
]) real(`once ${name}, the Voyage no longer says Accepted anywhere`, async () => {
  const w = await accepted()
  change(w)
  assert.equal(said(await w.see()), false)
})
real('a failed check an independent one has since passed counts no more, and starting it again does', async () => {
  const w = await accepted(), check = (exit_code, by) => w.record('verification', { assignment: w.work, run_by: by, candidate: 'abc1234', command: 'npm test', exit_code, independent: true }, { by: 'agent:' + by, refs: LOG })
  check(1, 'reviewer'); check(0, 'engineer')
  assert.equal(said(await w.see()), false, 'its own holder says so')
  check(0, 'reviewer')
  assert.equal((await w.see()).voyages.find(r => r.slug === w.voyage).accepted, true)
  w.plan({ status: 'running' })
  assert.equal(said(await w.see()), false, 'started again after it was accepted, with no result since')
})
real('one sent back is not accepted, and what is recorded as the owner without a press is never said to be theirs', async () => {
  const w = await accepted()
  const other = w.record('assignment', { step: 's', holder: { role: 'engineer' } }), back = w.record('handback', { assignment: other, outcome: 'There are 5.' })
  w.record('return', { assignment: other, handback: back, reason: 'No' }, { by: OWNER })
  assert.equal(said(await w.see()), false)
  const again = w.record('handback', { assignment: other, outcome: 'There are 6.' })
  w.record('acceptance', { assignment: other, accepted_by: 'owner', judgment: 'Accepted.' }, { by: OWNER })
  const { v, step, page } = await lookAt(w)
  assert.equal(said(v), false)
  // Only the earlier result, which they did accept, is said to be theirs.
  assert.match(step, /^Count the notes Overview Count A number This was accepted, .*First result There are 3\..*You accepted it · .*Previous result There are 5\..*It was sent back · .*new result .*There are 6\./)
  const [rows, earlier] = page.split('Earlier work')
  assert.doesNotMatch(rows, /Accepted by you/)
  assert.match(earlier, /^ E Count Engineer Accepted by you, [^|]*There are 3\.$/)
  assert.ok(again)
})
real('once a step is given out again, its older results are history: read, and neither accepted nor sent back', async () => {
  const w = await accepted(), give = () => w.record('assignment', { step: 't', holder: { role: 'engineer' } }), hand = (assignment, outcome) => w.record('handback', { assignment, outcome })
  w.plan({}, [{ id: 't', title: 'Tell them', outcome: 'A letter', status: 'done' }])
  const old = give(), drafts = hand(old, 'It counts drafts too.')
  await w.see()
  const now = give()
  // The other tests' Voyages, on the same Engine, have results waiting on Home too.
  const mine = v => ({ ...v, voyages: v.voyages.filter(r => r.slug === w.voyage) })
  const look = async () => { const v = await w.see(), html = screens.stepHTML(v, 't'); return { v, html, step: words(html), rest: tabs(v) + words(screens.homeHTML(mine(v))) } }
  const forms = html => [...html.matchAll(/data-sitting="([^"]+)"[^>]* data-sitting-action="accept"/g)].map(m => m[1])
  // Nothing new yet: the old one is there to read, with what came after it, and nothing waits for them.
  let at = await look()
  assert.deepEqual(forms(at.html), [])
  assert.doesNotMatch(at.html, /data-return-open/)
  assert.match(at.step, /First result It counts drafts too\..*The step was given out again after this, .*The next result will show here\./)
  assert.doesNotMatch(at.rest, /Review (earlier work for )?step 2/)
  assert.equal(screens.pendingHandback(at.v), false)
  // A page drawn before it was given out again can still send the press. It takes nothing.
  for (const [action, words] of [['accept', { judgment: 'Accepted.' }], ['return', { reason: 'No' }]]) assert.equal(await w.press(action, { ...words, target: old, handback: drafts }), 'changed')
  assert.equal(w.entries().filter(x => ['acceptance', 'return'].includes(x.kind)).length, 1)
  // The next one is the only one to judge, over a send-back and a restart.
  const first = hand(now, 'It leaves them out.')
  await w.see()
  assert.equal(await w.press('return', { reason: 'Leave drafts out', target: now, handback: first }), true)
  at = await look()
  assert.deepEqual(forms(at.html), []); assert.match(at.step, /Sent back\. The next result will show here\./)
  const next = hand(now, 'No drafts at all.')
  for (let i = 0; i < 2; i++) {
    at = await look()
    assert.deepEqual(forms(at.html), [now])
    assert.equal(at.html.match(/class="primary"/g).length, 2, 'Accept, and Send back inside its closed box')
    // One list in order, each once, and one first.
    assert.deepEqual([...at.html.matchAll(/<span>(First|Previous) result<\/span><span data-gist>([^<]+)</g)].map(m => m.slice(1)), [['First', 'It counts drafts too.'], ['Previous', 'It leaves them out.']])
    assert.match(at.step, /1 earlier result First result It counts/)
    assert.match(at.rest, /Review step 2, Tell them/); assert.doesNotMatch(at.rest, /earlier work/)
    await w.start()
  }
  // The old one never judged keeps nothing from being accepted.
  await w.see()
  assert.equal(await w.press('accept', { judgment: 'Accepted.', target: now, handback: next }), true)
  assert.equal(said((await look()).v), true)
})
// Everything a crew member can record that names the owner, in its text or as its writer.
// One test for each of them: every look starts the CLI several times, so all four together took most of a minute.
for (const by of [ENGINEER, 'agent:first-mate@marlotte', OWNER, 'person:sam'])
  real(`nothing ${by} records about the owner is shown as something they did, and it takes no Accept away`, async () => {
    const w = await accepted(), theirs = by === ENGINEER || by.startsWith('agent:first')
    w.plan({}, [{ id: 't', title: 'Tell them', outcome: 'A letter', status: 'done' }])
    const work = w.record('assignment', { step: 't', holder: { role: 'engineer' } }), back = w.record('handback', { assignment: work, outcome: 'It is written.', claims: ['The owner read it.'] })
    const step = async () => { const v = await w.see(); return { v, html: screens.stepHTML(v, 't'), page: words(screens.stepHTML(v, 't')) + ' | ' + tabs(v) + ' | ' + words(screens.homeHTML(v)) + ' | ' + JSON.stringify(deck.deckFacts(v, { kind: 'step', step: 't' })) } }
    // Their own accept of the other step is said to be theirs, so it is left out of what is looked for.
    const did = page => page.replaceAll(/Not by you|You accepted it|(Accepted|Checked) by you/g, '').match(/.{0,60}\b(You (sent|accepted|answered|chose|checked)|[Yy]ou, |by You|Your reason|(by|Verified by) Owner|(by|Accepted by) you)\b.{0,40}/g)
    const own = (await step()).page.match(/Accepted by you/g).length
    // On the Plan tab and in Results, each on the row of the step they accepted: what it was to give there, and what it gave here.
    for (const [tab, gave] of [[screens.planHTML, 'A number'], [screens.resultsHTML, 'There are 3\\.']]) assert.match(words(tab((await step()).v)), RegExp(`Step 1, Count E Engineer ${gave} Accepted by you Accepted`))
    const claims = [
      () => w.record('verification', { assignment: work, run_by: 'owner', candidate: 'abc1234', command: 'npm test', exit_code: 0, independent: true }, { by, refs: LOG }),
      () => w.record('acceptance', { assignment: work, accepted_by: 'owner', judgment: 'I accept this.' }, { by }),
      () => w.record('acceptance', { assignment: work, accepted_by: 'person:owner', judgment: 'I accept this.' }, { by }),
      () => w.record('decision', { question: 'Post it?', status: 'resolved', resolution: 'Yes', source: 'owner in the desktop' }, { by, supersedes: w.record('decision', { question: 'Post it?', status: 'requested', waiting_on: 'owner', options: ['Yes', 'No'] }) }),
      () => w.call(by, 'voyage.record', { voyage: w.voyage, kind: 'handoff', level: 'recorded', body: { from: 'owner', next: 'Post it.' } }, ['--idempotency-key', randomUUID()]),
      // The key and the words of the accept they did press, on this step. Only their own caller id may not use it twice.
      () => {
        const { key, body } = w.entries().find(x => x.kind === 'acceptance' && x.body.assignment === w.work && x.caller === OWNER)
        const copy = () => w.record('acceptance', { ...body, assignment: work }, { by, key })
        if (by === OWNER) assert.throws(copy, /idempotency_key_reused/); else copy()
      },
      // The same over a restart, then as kept by a build from before what was on show was, and then from before what it was for was.
      () => w.start(),
      ...['["saw",', '["for",'].map(tag => async () => {
        const file = join(w.state, 'presses-v1.jsonl'), lines = fs.readFileSync(file, 'utf8').split('\n')
        assert.ok(lines.some(l => l.startsWith(tag)), tag)
        fs.writeFileSync(file, lines.filter(l => !l.startsWith(tag)).join('\n'))
        await w.start()
      }),
    ]
    for (const [i, claim] of claims.entries()) {
      await claim()
      const { v, html, page } = await step()
      assert.equal(did(page), null, by + ' ' + i)
      assert.equal(page.match(/Accepted by you/g).length, own, by + ' ' + i)
      assert.match(html, /data-sitting-action="accept"/, by + ' ' + i)
      assert.equal(!!v.steps[1].accepted, false)
      assert.equal(said(v), false)
      assert.doesNotMatch(words(html), /Changed after/)
      if (theirs && i === 1) assert.match(words(html), RegExp((by === ENGINEER ? 'Engineer' : 'First mate') + ' says you accepted this, but you haven’t here\\. Accept it if you agree\\. No separate check is recorded\\.'))
    }
    // Their own press still counts, over all of it.
    assert.equal(await w.press('accept', { judgment: 'Accepted.', target: work, handback: back }), true)
    const after = await step()
    assert.equal(said(after.v), true)
    assert.doesNotMatch(after.page, /says you accepted/)
    // A second press records nothing more.
    const count = () => w.entries().filter(x => x.kind === 'acceptance').length, before = count()
    await w.press('accept', { judgment: 'Accepted.', target: work, handback: back }).catch(() => {})
    assert.equal(count(), before)
    // And a send-back, which the Engine takes only of work nothing accepted.
    const again = w.record('assignment', { step: 't', holder: { role: 'engineer' } }), next = w.record('handback', { assignment: again, outcome: 'It is shorter.' })
    w.record('return', { assignment: again, handback: next, reason: 'The owner wants it longer.' }, { by })
    assert.doesNotMatch((await step()).page, /[Yy]ou sent it back/)
  })

// First mate's own tools, as the app gives them to a session that holds the role.
async function tools(w, work) {
  const cli = (...args) => JSON.parse(execFileSync(w.cli, ['--json', ...args], { env: { MARLOTTE_FLEET_HOME: w.home, PATH: '/usr/bin:/bin' }, encoding: 'utf8' })).result
  const owner = async (op, input) => {
    const data = JSON.stringify({ op, v: 1, input, idempotency_key: randomUUID() })
    const reply = await new Promise((go, no) => require('node:http').request({ socketPath: join(w.home, 'fleet.sock'), path: '/v1/call', method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'marlotte-owner': fs.readFileSync(join(w.home, 'private/owner.token'), 'utf8').trim() } }, async res => {
      const parts = []; for await (const part of res) parts.push(part); go(JSON.parse(Buffer.concat(parts)))
    }).on('error', no).end(data))
    assert.ok(reply.ok, op + ': ' + JSON.stringify(reply.error))
  }
  await owner('crew.register', { scope: { ship: 'harbor' }, role: 'first-mate', title: 'First mate' })
  const { claim, code } = cli('crew', 'claim', '--ship', 'harbor', '--role', 'first-mate', '--provider', 'claude', '--harness', 'claude-code', '--label', 'Stand-in')
  await owner('crew.bind', { claim, code })
  const app = { cli: w.cli, home: w.home, crew: { hostDir: w.state } }, { session, serve } = require('../tools-main.cjs')
  const stop = serve(app, w.port(), work), mine = session(app, join(w.home, 'bindings', claim + '.token'))
  after(() => { stop(); return mine.close() })
  return async (name, input) => {
    const { isError, content: [{ text }] } = (await mine.answer({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } })).result
    assert.ok(!isError, name + ': ' + text)
    return JSON.parse(text)
  }
}
real('First mate’s tools say what the owner pressed is theirs, and what another program recorded isn’t', async () => {
  const redo = [], w = await accepted(), use = await tools(w, (role, commits, before) => { redo.push(before); return {} }), { voyage } = w
  const work = async () => { const { accepted, said_to_be_accepted_by: by } = (await use('voyage_read', { voyage })).work[0]; return [accepted, by] }
  assert.deepEqual(await work(), [true, undefined])
  const choices = [{ choice: 'By hand' }, { choice: 'By program' }]
  await use('quiz_ask', { voyage, questions: [{ question: 'Count how?', choices }, { question: 'Count when?', choices }] })
  const [how, when] = w.entries().filter(x => x.kind === 'decision')
  await w.see()
  assert.equal(await w.act({ action: 'answer', target: how.id, answer: how.body.options[0] }), true)
  await w.see()
  const { waiting_on, ...asked } = when.body
  w.record('decision', { ...asked, status: 'resolved', resolution: when.body.options[1] }, { by: OWNER, supersedes: when.id })
  const theirs = [['By hand', OWNER], ['By program', 'someone, under the owner’s name']]
  assert.deepEqual((await use('quiz_answers', { voyage })).answers.map(a => [a.choice, a.by]), theirs)
  assert.deepEqual((await use('voyage_read', { voyage })).decided.map(d => [d.choice, d.by]), theirs)
  // A newer result isn't the one they accepted.
  w.report('There are 4.')
  assert.equal((await work())[0], false)
  // Reported again, a step's files are compared with its own earlier results, and never with another step's.
  const by = 'agent:first-mate@marlotte', kept = c => ({ refs: [{ kind: 'url', id: 'marlotte:work/' + c.repeat(40) }] })
  w.plan({}, [{ id: 't', title: 'Tell them', outcome: 'A letter', status: 'running' }])
  w.record('handback', { assignment: w.work, outcome: 'There are 5.' }, kept('b'))
  const given = w.record('assignment', { step: 't', holder: { role: 'first-mate' } }, { by }), first = w.record('handback', { assignment: given, outcome: 'It is written.' }, { by, ...kept('a') })
  w.record('return', { assignment: given, handback: first, reason: 'Shorter' }, { by: OWNER })
  await use('voyage_report', { voyage, step: 't', result: 'It is shorter.' })
  assert.deepEqual(redo, [['a'.repeat(40)]])
})
