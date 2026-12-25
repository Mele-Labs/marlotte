'use strict'
// Stop pressed while a crew member is still being started, before it has a program to end. What starting a role does in the
// Engine is in tests/own-role.cjs, and one role waiting for another in tests/native-hosting.cjs.
const { test } = require('node:test'), assert = require('node:assert/strict'), { randomUUID } = require('node:crypto')
const world = require('./fakes/own-world.cjs'), { real, session, wait } = world
const { world: quizzes } = require('./fixtures/quiz-world.cjs'), { world: rulings } = require('./fixtures/rulings-world.cjs')

// Holds one start of a crew member at one moment, and gives what lets it go on.
function hold(me, moment, role = 'first-mate') {
  const { take } = me.crew.roles, reached = Promise.withResolvers(), on = Promise.withResolvers()
  const wait = () => { reached.resolve(); return on.promise }
  me.crew.roles.take = async (name, given) => {
    if (name !== role) return take(name, given)
    me.crew.roles.take = take
    if (moment === 'waiting for its turn') { await wait(); if (given.off()) return { refused: 'stopped' } }
    const seat = await take(name, given)
    if (moment === 'given its role') await wait()
    if (moment === 'ended') return { ...seat, end: async () => { await wait(); return seat.end() } }
    return moment === 'being given its program' ? { ...seat, started: async pid => { await wait(); return seat.started(pid) } } : seat
  }
  return { reached: reached.promise, on: on.resolve }
}
const programs = me => me.crew.log.filter(x => /^role \d/.test(x)).length
const press = (me, action, more) => me.s.act({ role: 'first-mate', action, ...more }, {}, true)
const look = me => me.s.act({ role: 'first-mate', action: 'open' }, {})
// What stands in the conversation as said by the owner, and whether it went.
const mine = me => me.order().filter(i => i.kind === 'you').map(i => [i.text, i.stuck ?? (i.sending ? 'sending' : 'went')])
const skip = real && 'holds the start of the stand-in'
// One that has its role and has been talked to, and isn't running.
async function known(name) {
  let me = await session(name)
  await me.act('project'); await me.say('Hello'); await me.idle(); await me.close()
  me = await session(name); await me.read()
  return me
}

for (const moment of ['waiting for its turn', 'given its role']) test(`Stop holds while it is ${moment}, and the next message starts it again`, { timeout: 60_000, skip }, async () => {
  for (const at of ['once it has ended', 'at once']) {
    const me = await session(`stop-${moment} ${at}`.replaceAll(' ', '-'))
    await me.act('project')
    const start = hold(me, moment)
    void me.s.act({ role: 'first-mate', action: 'send', text: 'Hello' }, {}, true)
    await start.reached
    assert.deepEqual(await me.act('stop'), { ok: true })
    assert.equal(me.page().state, 'off', 'it says so at once')
    if (at === 'at once') {
      const next = me.say('Hello again')
      start.on(); await next
    } else {
      start.on(); await new Promise(go => setTimeout(go, 500))
      assert.deepEqual([me.page().state, me.page().trouble, programs(me)], ['off', undefined, 0], 'no program was started')
      if (moment === 'given its role') assert.deepEqual(me.crew.log, ['role null', 'end'], 'its role was given back')
      await me.say('Hello again')
    }
    await me.idle()
    assert.match(me.last(), /Hello again/)
    assert.equal(programs(me), 1)
    await me.s.close()
  }
})

test('Stop holds before the start has come to the role at all', { timeout: 60_000, skip }, async () => {
  const me = await session('stop-early'), { take } = me.crew.roles
  let taken = 0
  me.crew.roles.take = (...given) => { taken++; return take(...given) }
  await me.act('project')
  void me.s.act({ role: 'first-mate', action: 'send', text: 'Hello' }, {}, true)
  await me.until('it to start', p => p.state === 'starting')
  assert.equal(taken, 0)
  assert.deepEqual(await me.act('stop'), { ok: true })
  await new Promise(go => setTimeout(go, 1000))
  assert.deepEqual([me.page().state, taken], ['off', 0])
  await me.say('Hello again'); await me.idle()
  assert.match(me.last(), /Hello again/)
  await me.s.close()
})

test('a step’s crew member stopped as they start doesn’t start again by themselves', { timeout: 60_000, skip }, async () => {
  const { step, approve, connect } = require('./fixtures/one-step.cjs')()
  let me = await session('stop-step'); me.crew.window = {}
  let h = connect(me)
  const stays = async what => {
    const was = programs(me)
    for (let n = 0; n < 30; n++) { h.look(); await wait(50) }
    assert.deepEqual([me.s.page('engineer').state, programs(me) - was], ['off', 0], what)
  }
  await me.act('project'); await me.say('Hello'); await me.idle()
  const start = hold(me, 'waiting for its turn', 'engineer')
  approve(); h.look()
  await start.reached
  assert.deepEqual(await me.s.act({ role: 'engineer', action: 'stop' }, {}, true), { ok: true })
  start.on()
  await stays('after Stop')
  const its = () => me.s.page('engineer').items.filter(i => i.kind === 'you')
  assert.deepEqual(its().map(i => i.stuck), ['not-sent'], 'the step is there, with Try again')
  assert.equal(h.steps('tides', [{ ...step }])[0].hand.state, 'not-sent')
  // Nor once Marlotte was closed, which forgets what it had tried.
  await me.close(); me = await session('stop-step'); me.crew.window = {}; h = connect(me)
  await me.until('it to be read', () => its().length)
  await stays('opened again')
  assert.deepEqual(await me.s.act({ role: 'engineer', action: 'again', id: its()[0].id }, {}, true), { ok: true })
  await me.until('the step to be given', () => { const p = me.s.page('engineer'); return p.state === 'idle' && p.items.some(i => i.kind === 'role') })
  assert.equal(its().length, 1)
  await me.close()
})

test('what waited for the start when Stop was pressed waits for the owner, and isn’t lost', { timeout: 60_000, skip }, async () => {
  const me = await known('stop-waits'), was = programs(me), start = hold(me, 'waiting for its turn')
  void look(me)
  await start.reached
  await press(me, 'send', { text: 'Second' }); await press(me, 'send', { text: 'Third' })
  await me.until('both to be there', () => mine(me).length === 3)
  await me.act('stop'); start.on()
  await me.until('them to stand still', () => mine(me).every(([, how]) => how !== 'sending'))
  await wait(500)
  assert.deepEqual([me.page().state, programs(me) - was], ['off', 0])
  assert.deepEqual(mine(me), [['Hello', 'went'], ['Second', 'not-sent'], ['Third', 'not-sent']])
  for (const text of ['Second', 'Third']) { await me.act('again', { id: me.order().find(i => i.text === text).id }); await me.idle() }
  assert.deepEqual([mine(me).map(([, how]) => how), programs(me) - was], [['went', 'went', 'went'], 1])
  await me.close()
})

test('messages sent again one after another end with the Stop too', { timeout: 60_000, skip }, async () => {
  let me = await known('stop-resent')
  await me.close()
  // The Engine has both and Claude Code has neither. As commands, each goes by itself.
  for (const text of ['/compact', '/context']) await me.crew.engine.tell('first-mate', randomUUID(), text)
  me = await session('stop-resent'); await me.read()
  const its = () => me.order().filter(i => /^\/(compact|context)$/.test(i.text))
  assert.deepEqual(its().map(i => i.unsent), [true, true])
  const was = programs(me), start = hold(me, 'waiting for its turn')
  void press(me, 'again', { id: its()[1].id })
  await start.reached; await me.act('stop'); start.on()
  await wait(800)
  assert.deepEqual([me.page().state, programs(me) - was, its().map(i => [i.unsent, !!i.sending])], ['off', 0, [[true, false], [true, false]]])
  await press(me, 'again', { id: its()[1].id }); await me.idle()
  assert.deepEqual([its().map(i => i.unsent), programs(me) - was], [[undefined, undefined], 1])
  await me.close()
})

test('looking at one the owner stopped doesn’t start it, also when Marlotte was closed since', { timeout: 90_000, skip }, async () => {
  for (const how of ['at work', 'starting']) {
    let me = await known('stop-look-' + how.replace(' ', '-'))
    if (how === 'at work') {
      await me.say('stay busy'); await me.until('it to be busy', p => p.state === 'working')
      await me.act('stop'); await me.act('stop')
      await me.until('it to end', p => p.state === 'off')
    } else {
      const start = hold(me, 'waiting for its turn')
      void look(me); await start.reached; await me.act('stop'); start.on()
    }
    const was = programs(me)
    for (const again of [false, true]) {
      if (again) { await me.close(); me = await session('stop-look-' + how.replace(' ', '-')) }
      await look(me); await wait(500)
      assert.deepEqual([me.page().state, me.page().trouble, programs(me) - was], ['off', undefined, 0], how)
      assert.ok(mine(me).some(([text]) => text === 'Hello'), 'all of it is there')
    }
    await me.say('Go on'); await me.idle()
    assert.match(me.last(), /Go on/)
    // Started by them since, so it starts as any other does.
    await me.close(); me = await session('stop-look-' + how.replace(' ', '-')); await look(me)
    assert.equal(me.page().state, 'idle')
    await me.close()
  }
})

test('Stop holds while its program is already there, and when its session is gone', { timeout: 60_000, skip }, async () => {
  const fs = require('node:fs'), path = require('node:path')
  for (const gone of [false, true]) {
    const me = await known('stop-program-' + gone), was = programs(me), start = hold(me, gone ? 'ended' : 'being given its program')
    // Its program ends at once, as it knows no such session, and another would begin.
    if (gone) for (const f of fs.readdirSync(path.join(world.home, '.claude')).filter(f => f.startsWith('fake-'))) fs.rmSync(path.join(world.home, '.claude', f))
    void look(me)
    await start.reached
    const stopped = me.act('stop')
    if (!gone) await stopped
    start.on()
    assert.deepEqual(await stopped, { ok: true })
    await wait(800)
    assert.deepEqual([me.page().state, me.page().trouble, programs(me) - was], ['off', undefined, 1], gone ? 'its session gone' : 'its program there')
    await me.say('Go on'); await me.idle()
    assert.match(me.last(), /Go on/)
    await me.close()
  }
})

test('a role that couldn’t be given back as it was is still ended', { timeout: 60_000, skip }, async () => {
  const me = await session('stop-unsettled'), { take } = me.crew.roles
  await me.act('project')
  me.crew.roles.take = async (name, given) => { const seat = await take(name, given); return { ...seat, started: async pid => { if (pid === null) throw Error('offline'); return seat.started(pid) } } }
  const start = hold(me, 'given its role')
  void press(me, 'send', { text: 'Hello' })
  await start.reached; await me.act('stop'); start.on()
  await wait(300)
  assert.deepEqual(me.crew.log, ['end'])
  await me.close()
})

test('what Marlotte tells First mate isn’t sent once more by itself after Stop, and nor is that a step is to be left', { timeout: 60_000, skip }, async () => {
  const me = await known('stop-told'), was = programs(me), start = hold(me, 'waiting for its turn')
  let mate
  me.s.join({ connect() {}, look() {}, follow() {}, card() {}, given() {}, equipped() {} }, undefined, { connect: crew => { mate = crew.member('first-mate') }, look() {}, asking: () => [] })
  assert.equal(mate.stopped(), undefined)
  void mate.write('A step was reported.', undefined, ['report:ve_1'], undefined, 'Marlotte')
  await start.reached; await me.act('stop'); start.on()
  await me.until('it to stand still', () => mate.delivered()['report:ve_1'] === 'not-sent')
  mate.again('report:ve_1'); await wait(500)
  assert.deepEqual([me.page().state, programs(me) - was, mate.delivered()['report:ve_1']], ['off', 0, 'not-sent'])
  assert.ok(mate.stopped())
  // Nor does being told to leave a step, which they aren't on.
  await mate.write('Stop work on this step.', undefined, ['stop:tides'], undefined, 'Marlotte'); await wait(500)
  assert.deepEqual([programs(me) - was, !!mate.stopped()], [0, true])
  await me.say('Go on'); await me.idle()
  await me.close()
})

test('messages sent while it starts stand and go in the order they were written', { timeout: 60_000, skip }, async () => {
  const fs = require('node:fs'), me = await known('start-order'), start = hold(me, 'waiting for its turn'), said = ['Hello', 'One', 'Two', 'Three'], order = () => mine(me).map(([text]) => text)
  void look(me)
  await start.reached
  fs.writeFileSync(require('node:path').join(world.home, 'handed'), '')
  for (const text of said.slice(1)) { await press(me, 'send', { text }); assert.deepEqual(order(), said.slice(0, order().length)) }
  start.on()
  await me.until('all to have gone', () => mine(me).every(([, how]) => how === 'went') && me.page().state === 'idle' && !me.page().items.some(i => i.queued))
  assert.deepEqual(order(), said)
  assert.deepEqual(world.lines('handed').flatMap(({ text }) => text.match(/\b(One|Two|Three)\b/g) ?? []).filter((w, n, all) => all.indexOf(w) === n), said.slice(1))
  await me.close()
})

test('after a start that failed, Try again sends them in the order they were written', { timeout: 60_000, skip }, async () => {
  const me = await known('start-failed'), { take } = me.crew.roles, reached = Promise.withResolvers(), on = Promise.withResolvers()
  me.crew.roles.take = async () => { me.crew.roles.take = take; reached.resolve(); await on.promise; return { refused: 'engine' } }
  void press(me, 'send', { text: 'One' }); await reached.promise
  for (const text of ['Two', 'Three']) await press(me, 'send', { text })
  await wait(300) // all three wait for this one start
  on.resolve()
  await me.until('all to stand still', () => mine(me).every(([, how]) => how !== 'sending'))
  assert.deepEqual(mine(me), [['Hello', 'went'], ['One', 'not-sent'], ['Two', 'not-sent'], ['Three', 'not-sent']])
  await press(me, 'retry')
  await me.until('all to have gone', () => mine(me).every(([, how]) => how === 'went') && me.page().state === 'idle' && !me.page().items.some(i => i.queued))
  assert.deepEqual(mine(me).map(([text]) => text), ['Hello', 'One', 'Two', 'Three'])
  assert.deepEqual(me.crew.messages.filter(m => m.from === 'owner').map(m => m.body.split('\n')[0]).slice(-3), ['One', 'Two', 'Three'])
  await me.close()
})

// Everything that can set one of them to work, and whether it may after the owner's Stop. `before` is what stood when they pressed it.
const CALLERS = [
  ['a message of theirs', true, x => x.press('send', { text: 'Go on' })],
  ['their words on a comment', true, x => x.press('send', { text: 'What about this?', comment: randomUUID() })],
  ['Ask again, on what the Stop cut short,', true, x => x.press('repeat', { id: x.items().find(i => i.unanswered === 'stopped').id })],
  ['Send again, on what waited,', true, async x => { await x.crew.write('A step was reported.', undefined, ['report:ve_1'], undefined, 'Marlotte'); await x.until(() => x.items().some(i => i.stuck)); return x.press('again', { id: x.items().find(i => i.stuck).id }) }],
  ['Try again', true, x => x.press('retry')],
  ['an answer of theirs, once it is recorded,', true, x => { x.crew.spoke(); return x.crew.write('The owner answered.', undefined, ['ve_1:ve_2'], undefined, 'Marlotte') }],
  ['Quiz me', true, x => x.quiz.startQuiz('reminders', true), { quiz: { asked: false } }],
  ['Please propose a plan', true, x => x.quiz.startPlan('reminders', true), { quiz: { asked: false } }],
  ['Send on a quiz', true, async x => { for (const i of [0, 1, 2]) await x.answers.answer(i, 0); assert.ok(x.answers.quiz().unsent && x.crew.stopped()); assert.equal(await x.quiz.send('reminders', true), true) }, { quiz: {} }],
  ['Send on a decision', true, async x => { await x.decided.press('answer', 'Yes'); await x.decided.poll(); const [told] = x.decided.rulings.beside(x.decided.sitting.view(x.decided.view())).told; assert.equal(told.how, 'no'); assert.ok(x.crew.stopped()); assert.equal(await x.decided.rulings.send(told.key, true), true) }, { quiz: { asked: false } }],
  ['Approve', true, x => x.approve(), { role: 'engineer' }],
  ['Approve, with the clock set back since,', true, x => x.approve(new Date(Date.now() - 36e5)), { role: 'engineer' }],
  ['Start on a step', true, async x => { await x.until(() => x.hand()?.state === 'halted'); assert.equal(x.steps.start(x.hand().start), true) }, { role: 'engineer', before: x => x.approve() }],
  ['a handover they approved before it', false, () => {}, { role: 'engineer', before: x => x.approve() }],
  ['news for First mate', false, x => x.crew.write('A step was reported.', undefined, ['report:ve_1'], undefined, 'Marlotte')],
  ['news sent once more by itself', false, async x => { await x.crew.write('A step was reported.', undefined, ['report:ve_1'], undefined, 'Marlotte'); await x.until(() => x.crew.delivered()['report:ve_1'] === 'not-sent'); x.crew.again('report:ve_1') }],
  ['being told to leave a step', false, x => x.crew.write('Stop work on this step.', undefined, ['stop:tides'], undefined, 'Marlotte')],
  ['a message that waited for the turn to end', false, () => {}, { before: x => x.press('send', { text: 'And then this', later: true }) }],
  ['looking at the conversation', false, x => x.look()],
  ['a new conversation', false, x => x.press('new')],
  ['the Ship’s folder chosen again', false, x => x.press('project')],
  ['a result sent back', false, x => x.back(), { role: 'engineer', before: x => x.approve() }],
  ['working in the project itself', false, x => x.press('place', { value: 'project' })],
  ['another mode', false, x => x.press('mode', { value: 'plan' })],
  ['another model', false, x => x.press('model', { value: 'opus' })],
  ['another effort', false, x => x.press('effort', { value: 'high' }).catch(() => {})],
]
for (const [n, [what, may, act, { role = 'first-mate', before, quiz } = {}]] of CALLERS.entries()) test(`after a Stop, ${what} ${may ? 'sets them to work' : 'sets nobody to work'}`, { timeout: 120_000, skip }, async () => {
  // One press ends the turn and two the program. Opened again, there is no program either way.
  for (const [presses, opened] of [[1, false], [2, false], [1, true]]) {
    const name = `stop-by-${n}-${presses}-${opened}`, answers = quiz && await quizzes(quiz), decided = quiz && rulings(), { step, approve, back, connect } = require('./fixtures/one-step.cjs')(), how = `${presses} press${presses > 1 ? 'es' : ''}${opened ? ', opened again' : ''}`
    // With Marlotte's tools, or it couldn't be asked for a quiz.
    const open = () => session(name, undefined, quiz && (() => ({ mcpServers: { marlotte: { type: 'stdio', command: process.execPath, args: [require('node:path').join(__dirname, 'fakes/page-tools.cjs')] } } })))
    let me = await open(), steps, crew
    const join = () => {
      me.crew.window = {}; steps = connect(me)
      const given = steps.connect
      me.s.join(answers?.app.host ?? { connect() {}, look() {}, follow() {}, card() {}, given() {} }, decided?.rulings, { ...steps, connect: c => { crew = c.member(role); given(c) } })
    }
    join()
    const page = () => me.s.page(role), until = async test => { for (let i = 0; i < 200 && !test(); i++) { steps.look(); await wait(25) } assert.ok(test(), `${how}: ${test} ${JSON.stringify(page()).slice(0, 1500)}`) }
    const x = { press: (action, more) => me.s.act({ role, action, ...more }, {}, true), look: () => me.s.act({ role, action: 'open' }, {}), items: () => page().items, until, approve, back, answers, decided, quiz: answers?.app.host, hand: () => steps.steps('tides', [{ ...step }])[0].hand, get crew() { return crew }, get steps() { return steps } }
    await me.act('project'); await me.say('Hello'); await me.idle()
    await x.press('send', { text: 'take your time over it' }); await until(() => page().items.some(i => i.writing))
    await before?.(x)
    for (let i = 0; i < presses; i++) await x.press('stop')
    await until(() => page().state === (presses > 1 ? 'off' : 'idle'))
    await me.settled()
    if (opened) { await me.close(); me = await open(); join(); await until(() => !page().reading) }
    require('node:fs').appendFileSync(require('node:path').join(world.home, 'handed'), '')
    const turns = () => world.lines('handed').length, was = [programs(me), turns()]
    assert.ok(crew.stopped(), how)
    await act(x)
    if (may) { await until(() => !crew.stopped() && !['off', 'starting'].includes(page().state)); if (what !== 'Try again') await until(() => turns() > was[1]) }
    else {
      for (let i = 0; i < 16; i++) { steps.look(); await wait(50) }
      assert.deepEqual([programs(me), turns(), !!crew.stopped()], [...was, true], how)
    }
    await me.close()
  }
})

// The version before kept no Stop, only the cut. So the record is written here as that did, once the owner has stopped `role`
// or, with `quit`, once a quit ended the turn, whatever Claude Code writes of that.
async function older(name, role = 'first-mate', quit) {
  const fs = require('node:fs'), path = require('node:path'), { approve, connect } = require('./fixtures/one-step.cjs')(), o = { approve }
  const file = more => path.join(o.me.dir, role + more + '.own.json'), act = (action, more) => o.me.s.act({ role, action, ...more }, {}, true), page = () => o.me.s.page(role)
  const until = async test => { for (let i = 0; i < 300 && !test(); i++) await wait(25); assert.ok(test(), `${test} ${JSON.stringify(page()).slice(0, 900)}`) }
  const drop = () => { const kept = world.saved(file('')); assert.ok('stopped' in kept); delete kept.stopped; fs.writeFileSync(file(''), JSON.stringify(kept)) }
  o.open = async away => {
    o.me = await session(name); o.me.crew.offline = !!away; o.me.crew.window = {}; o.steps = connect(o.me)
    const given = o.steps.connect
    o.me.s.join({ connect() {}, look() {}, follow() {}, card() {}, given() {} }, undefined, { ...o.steps, connect: c => { o.crew = c.member(role); given(c) } })
    if (away) await wait(400); else await until(() => o.crew.delivered())
  }
  o.look = async () => { void act('open').catch(() => {}); for (let i = 0; i < 16; i++) { o.steps.look(); await wait(50) } return page().state }
  o.close = async old => { await o.me.settled(); await o.me.close(); if (old) drop() }
  await o.open()
  await o.me.act('project'); await o.me.say('Hello'); await o.me.idle()
  await act('send', { text: 'take your time over it' }); await until(() => page().items.some(i => i.writing)); await act('stop'); await until(() => page().state === 'idle')
  await o.close(true)
  if (quit) { const book = world.saved(file('-messages')); let n = 0; for (const e of Object.values(book.messages)) for (const id in e.ids) if (e.ids[id] === 'stopped') { e.ids[id] = 'unanswered'; n++ } assert.equal(n, 1); fs.writeFileSync(file('-messages'), JSON.stringify(book)) }
  return o
}
test('a Stop pressed before the update still holds, and one that is over doesn’t come back', { timeout: 120_000, skip }, async () => {
  const o = await older('stop-older')
  await o.open(); assert.ok(o.crew.stopped()); assert.equal(await o.look(), 'off')
  // Ended with nothing said there, as an answer elsewhere does. The cut is still the last thing in it.
  o.crew.spoke(); await o.close(); await o.open()
  assert.equal(o.crew.stopped(), undefined); await o.close()
  // The older version, and they had written to it since.
  await o.open(); await o.me.say('Go on'); await o.me.idle(); await o.close(true); await o.open()
  assert.equal(o.crew.stopped(), undefined); await o.close()
})
test('a Stop from before the update isn’t lost when the Engine is away as the app first opens', { timeout: 120_000, skip }, async () => {
  const o = await older('stop-older-away')
  for (let i = 0; i < 2; i++) { await o.open(true); assert.equal(o.crew.stopped(), undefined, 'nobody can tell yet'); assert.equal(await o.look(), 'off'); await o.close() }
  await o.open(); assert.ok(o.crew.stopped()); assert.equal(await o.look(), 'off'); await o.close()
})
test('a press after a Stop from before the update lets the step go on, and one before it doesn’t', { timeout: 120_000, skip }, async () => {
  for (const later of [false, true]) {
    const o = await older('stop-older-press-' + later, 'engineer'); o.approve(later ? new Date() : new Date(Date.now() - 36e5))
    await o.open(); const state = await o.look()
    assert.deepEqual([state === 'off', o.crew.thread().some(i => i.kind === 'you' && i.text.startsWith('To do: '))], [!later, later])
    // The same the next time, whoever has it now.
    await o.close(); await o.open(); assert.equal(!!o.crew.stopped(), !later); await o.close()
  }
})
test('a turn that a quit ended before the update isn’t taken for his Stop', { timeout: 120_000, skip }, async () => {
  const o = await older('quit-older', 'first-mate', true)
  await o.open(); assert.equal(o.crew.stopped(), undefined); await o.close()
})
test('a Stop before the update of a turn that no message began still holds, though a quit had ended an older message', { timeout: 120_000, skip }, async () => {
  const fs = require('node:fs'), path = require('node:path'), { randomUUID } = require('node:crypto'), o = await older('quit-older-woke', 'first-mate', true)
  await o.open(); await o.me.say('Go on'); await o.me.idle(); await o.close(true)
  const { session: id } = world.saved(path.join(o.me.dir, 'first-mate.own.json')), dir = path.join(world.home, '.claude'), log = path.join(dir, fs.readdirSync(dir, { recursive: true }).find(f => f.endsWith(id + '.jsonl')))
  const last = fs.readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l)).findLast(l => l.type === 'assistant'), from = Date.now()
  // Something in the background is done, Claude Code goes on by itself, and the owner presses Stop.
  const rows = [
    { type: 'user', origin: { kind: 'task-notification' }, message: { role: 'user', content: '<task-notification>\n<task-id>made-up</task-id>\n<status>completed</status>\n<summary>done</summary>\n</task-notification>' } },
    { message: { ...last.message, id: 'msg_woke', content: [{ type: 'text', text: 'It is done, so I go on.' }] } },
    { type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] } },
  ]
  fs.appendFileSync(log, rows.map((row, i) => JSON.stringify({ ...last, ...row, uuid: randomUUID(), timestamp: new Date(from + i).toISOString() }) + '\n').join(''))
  await o.open()
  const said = o.crew.thread().filter(i => i.kind === 'you' || i.event === 'cut').map(i => i.event ?? i.text)
  assert.deepEqual(said.slice(-2), ['Go on', 'cut'])
  assert.ok(o.crew.stopped()); assert.equal(await o.look(), 'off'); await o.close()
})

test('a Stop the disk doesn’t take ends the program all the same, is answered soon, and says so once', { timeout: 60_000, skip }, async () => {
  for (const how of ['throws', 'hangs']) {
    const me = await known('stop-disk-' + how), go = Promise.withResolvers()
    await press(me, 'send', { text: 'stay busy' }); await me.until('it to be busy', p => p.state === 'working'); await me.settled()
    world.hooks.beforeSaved = () => { if (how === 'throws') throw Error('no space left'); return go.promise }
    try {
      const from = Date.now()
      await me.act('stop')
      const answer = me.act('stop').then(out => [out, Date.now() - from])
      await me.until('it to end', p => p.state === 'off')
      const off = Date.now() - from, [out, ms] = await answer
      assert.deepEqual(out, { ok: true }); assert.ok(off < 2000, `it ended after ${off} ms`); assert.ok(ms < 5000, `the press was answered after ${ms} ms`)
      const said = () => me.order().filter(i => /unsaved$/.test(i.event)).map(i => i.event)
      assert.deepEqual(said(), ['stop-unsaved'], how)
      // Carried on with the disk still full, what that means for the conversation is said after all.
      if (how === 'throws') { go.resolve(); world.hooks.beforeSaved = file => { if (/first-mate\.own\.json$/.test(file)) throw Error('no space left') }; void press(me, 'send', { text: 'Go on' }); await me.until('the other line', () => said().length > 1); assert.deepEqual(said(), ['stop-unsaved', 'unsaved']) }
    } finally { world.hooks.beforeSaved = undefined; go.resolve() }
    await me.close()
  }
})
