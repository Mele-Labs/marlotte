'use strict'
// Stop pressed while a crew member is still being started, before it has a program to end. What starting a role does in the
// Engine is in tests/own-role.cjs, and one role waiting for another in tests/native-hosting.cjs.
const { test } = require('node:test'), assert = require('node:assert/strict')
const world = require('./fakes/own-world.cjs'), { real, session } = world

// Holds the start at one moment, and gives what lets it go on.
function hold(me, moment) {
  const { take } = me.crew.roles, reached = Promise.withResolvers(), on = Promise.withResolvers()
  const wait = () => { reached.resolve(); return on.promise }
  me.crew.roles.take = async (name, given) => {
    if (moment === 'waiting for its turn') { await wait(); if (given.off()) return { refused: 'stopped' } }
    const seat = await take(name, given)
    if (moment === 'given its role') await wait()
    return seat
  }
  return { reached: reached.promise, on: () => { me.crew.roles.take = take; on.resolve() } }
}

for (const moment of ['waiting for its turn', 'given its role']) test(`Stop holds while it is ${moment}, and the next message starts it again`, { timeout: 60_000, skip: real && 'holds the start of the stand-in' }, async () => {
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
      assert.deepEqual([me.page().state, me.page().trouble, me.crew.log.filter(x => /^role \d/.test(x))], ['off', undefined, []], 'no program was started')
      if (moment === 'given its role') assert.deepEqual(me.crew.log, ['role null', 'end'], 'its role was given back')
      await me.say('Hello again')
    }
    await me.idle()
    assert.match(me.last(), /Hello again/)
    assert.equal(me.crew.log.filter(x => /^role \d/.test(x)).length, 1)
    await me.s.close()
  }
})

test('Stop holds before the start has come to the role at all', { timeout: 60_000, skip: real && 'counts the starts of the stand-in' }, async () => {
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
