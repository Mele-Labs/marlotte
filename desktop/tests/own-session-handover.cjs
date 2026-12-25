'use strict'
// A step Marlotte hands over, in the owner's own Claude Code sessions, against fakes/own-claude.cjs. The other tests of it
// are in own-session.cjs, and those of handing over itself in handover.cjs.
const { test } = require('node:test'), assert = require('node:assert/strict')
const { wait, session } = require('./fakes/own-world.cjs')

test('a step Marlotte hands over is no message of the owner’s, starts its crew member once, and both sides know it after a restart', { timeout: 60_000 }, async () => {
  const { step, approve, connect } = require('./fixtures/one-step.cjs')()
  let me = await session('handover')
  let h = connect(me)
  await me.act('project')
  await me.say('Hello'); await me.idle()
  h.look(); await wait(100)
  assert.equal(me.crew.assigned, undefined)
  approve(); h.look()
  const given = () => me.s.page('engineer').items.filter(i => i.kind === 'you')
  // No window it can be asked in, so it isn't started, and the step says so rather than Queued.
  await me.until('the message', () => { h.look(); return given()[0]?.stuck === 'not-sent' })
  assert.deepEqual([h.steps('tides', [{ ...step }])[0].hand.state, h.asking().map(a => a.kind)], ['not-sent', ['not-sent']])
  // The app opened again has one, and the press on Approve is on record, so the same message goes and the role is given.
  await me.s.close()
  me.crew.window = {}
  me = await session('handover'); h = connect(me)
  await me.until('it to be tried', () => { h.look(); return me.s.page('engineer').state !== 'off' })
  await me.until('its turn to end', () => { const p = me.s.page('engineer'); return p.state === 'idle' && p.items.some(i => i.kind === 'role') })
  assert.deepEqual([given().length, given()[0].from, given()[0].text.split('\n')[0]], [1, 'Marlotte', 'To do: Say hello'])
  assert.deepEqual(me.crew.assigned.map(a => a.slice(1)), [['tides', 's1', 'engineer']])
  // What it was told, and what the Engine keeps, both say it isn't the owner's.
  const kept = me.crew.messages.filter(m => m.body.includes('To do: Say hello') && m.from === 'owner')
  assert.equal(kept.length, 1)
  assert.match(kept[0].body, /\[From: \["Marlotte"\]\]/)
  // The records gone, the Engine's message still says who had it and what it carried.
  const before = given()[0].id
  await me.s.close()
  me = await session('handover'); h = connect(me)
  await me.until('it to be read', () => given().length === 1 && h.steps('tides', [{ ...step }])[0].hand)
  h.look(); await wait(300)
  assert.deepEqual([given().length, given()[0].id === before || given()[0].from, me.crew.assigned.length], [1, true, 1])
})
test('who has First mate’s role began with their conversation, or with the record of what reached them', { timeout: 60_000 }, async () => {
  const { connect } = require('./fixtures/one-step.cjs')()
  let crew
  const join = me => connect({ crew: me.crew, s: { join: (quiz, rulings, h) => me.s.join(quiz, rulings, { ...h, connect(c) { crew = c; h.connect(c) } }) } })
  let me = await session('since'); join(me); await me.act('project'); await me.say('Hello'); await me.idle()
  const mate = () => crew.member('first-mate').since(), first = mate()
  assert.ok(Date.parse(first))
  await me.close(); me = await session('since'); join(me); await me.read()
  assert.equal(mate(), first, 'the same over a restart')
  assert.deepEqual(await me.act('new'), { ok: true })
  assert.ok(Date.parse(mate()) > Date.parse(first))
  const second = mate(); await me.close(); me = await session('since'); join(me); await me.read()
  assert.equal(mate(), second)
})

test('one at work on what Marlotte gave them asks from that Voyage, whatever else they have read', { timeout: 60_000, skip: process.env.OWN_REAL === '1' && 'the calls are the stand-in’s own' }, async () => {
  const me = await session('handed-asks'), read = voyage => ['voyage_read', { voyage }], plan = voyage => ['voyage_plan', { voyage }]
  let host, mate
  me.s.join(undefined, { connect: talk => { host = talk }, look() {}, follow() {} }, { connect: crew => { mate = crew.member('first-mate') }, look() {}, asking: () => [] })
  await me.act('project'); await me.say('Hello'); await me.idle()
  const about = { kind: 'Voyage', id: 'a', name: 'A' }
  for (const [n, [calls, on, where]] of [[[read('b')], about, { voyage: 'a' }], [[read('a'), read('b')], about, { voyage: 'a' }], [[plan('b')], about, {}], [[read('b')], undefined, {}]].entries()) {
    assert.equal(await mate.write('Do this.\nwork through ' + JSON.stringify(calls), on, ['step:' + n], undefined, 'Marlotte'), true)
    const i = await me.asks()
    assert.deepEqual(host.asking(), [{ role: 'first-mate', kind: 'permission', ...where }], JSON.stringify([calls, on]))
    await me.act('answer', { id: i.id, behavior: 'allow' }); await me.idle()
  }
})
