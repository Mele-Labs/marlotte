'use strict'
// Stop pressed while a crew member is still being started, before it has a program to end. What starting a role does in the
// Engine is in tests/own-role.cjs, and one role waiting for another in tests/native-hosting.cjs.
const { test } = require('node:test'), assert = require('node:assert/strict'), { randomUUID } = require('node:crypto')
const world = require('./fakes/own-world.cjs'), { real, session, wait } = world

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
  // Both waited, and which of them is shown first isn't said here.
  assert.deepEqual(mine(me).toSorted(), [['Hello', 'went'], ['Second', 'not-sent'], ['Third', 'not-sent']])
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

test('what Marlotte tells First mate isn’t sent once more by itself after Stop, and being told to leave a step doesn’t undo a Stop', { timeout: 60_000, skip }, async () => {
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
  await mate.write('Stop work on this step.', undefined, ['stop:tides'], undefined, 'Marlotte'); await me.until('it to be told', () => mate.delivered()['stop:tides'] === 'sent')
  assert.ok(mate.stopped())
  await me.idle(); await me.say('Go on'); await me.idle()
  await me.close()
})
