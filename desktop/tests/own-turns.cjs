'use strict'
// Where each turn of the owner's own Claude Code ends, as it happens and from its record, against fakes/own-claude.cjs.
// What was done in them is an action any agent can have done, for the page to draw from.
const { test } = require('node:test'), assert = require('node:assert/strict')
const { real, session, wait } = require('./fakes/own-world.cjs'), { turnOver } = require('../own-turns.cjs'), { turnsIn } = require('../agents/claude/record.cjs')

test('the last line of each turn ends it, and no other, also once it is opened again', { timeout: 60_000, skip: real && 'counts what the stand-in says' }, async () => {
  const me = await session('turns')
  await me.act('project')
  for (const words of ['hello', 'send a helper', '/context']) {
    await me.say(words)
    if (words === 'send a helper') {
      await me.until('the helper', p => p.items.some(i => i.parent && i.name === 'Edit' && (i.ask || i.output !== undefined)))
      const ask = me.page().items.find(i => i.ask?.state === 'waiting')
      if (ask) await me.act('answer', { id: ask.id, behavior: 'allow' })
      await me.until('the helper to end', p => p.state === 'idle' && p.items.some(i => i.text === 'The helper is done.'))
      await wait(500)
    }
    await me.idle()
  }
  await wait(100)
  const shown = p => p.map(i => [i.kind, i.text ?? i.name, !!i.ends]), before = shown(me.order()), after = before.flatMap(([, , ends], n) => ends ? [before[n + 1]?.[0]] : [])
  assert.deepEqual([after.at(-1), new Set(after.slice(0, -1))], [undefined, new Set(['you'])], JSON.stringify(before))
  assert.ok(after.length >= 3)
  const acts = p => p.filter(i => i.kind === 'tool').map(i => i.action), did = acts(me.order())
  assert.ok(did.length && did.every(a => a?.kind) && ['helper', 'edit'].every(kind => did.some(a => a.kind === kind)), JSON.stringify(did))
  await me.s.close()
  const back = await session('turns')
  await back.read()
  assert.deepEqual(shown(back.order()), before)
  assert.deepEqual(acts(back.order()), did)
  await back.s.close()
})

test('neither what waits, nor the owner’s words, nor a command they ran ends a turn', () => {
  const role = { kind: 'role' }
  assert.deepEqual(turnOver([role, { kind: 'run' }, { kind: 'you', queued: true }]), [role])
  assert.equal(role.ends, true)
  assert.deepEqual([turnOver([]), turnOver([{ kind: 'you' }]), turnOver([{ kind: 'tool' }, { kind: 'note' }])], [[], [], []])
  const turns = turnsIn(), tool = turns.told({ kind: 'tool' })
  assert.equal(turns.over({ type: 'system', subtype: 'compact_boundary' }), false)
  assert.equal(tool.ends, undefined)
  assert.equal(turns.over({ type: 'system', subtype: 'turn_duration' }), true)
  assert.equal(tool.ends, true)
})

test('work Marlotte gave says which Voyage its own turn is on, and no later one', { timeout: 60_000, skip: real && 'the calls are the stand-in’s own' }, async () => {
  const me = await session('given-voyage'), about = { about: { kind: 'Voyage', id: 'a', name: 'A' } }
  let host
  me.s.join(undefined, { connect: talk => { host = talk }, look() {}, follow() {} })
  await me.act('project')
  const answer = async () => { const i = await me.asks(); await me.act('answer', { id: i.id, behavior: 'allow' }); await me.idle() }
  await me.say('Hello'); await me.idle()
  // Work Marlotte gave says which Voyage that turn is on, whatever else it looked at, and nothing of a later turn.
  const calls = 'work through ' + JSON.stringify([['voyage_read', { voyage: 'b' }]])
  void host.write(calls, { kind: 'Voyage', id: 'a', name: 'A' }, ['k1'], true, 'Marlotte'); await me.asks()
  assert.deepEqual(host.asking(), [{ role: 'first-mate', kind: 'permission', voyage: 'a' }])
  await answer()
  await me.say(calls, about); await me.asks()
  assert.deepEqual(host.asking(), [{ role: 'first-mate', kind: 'permission' }])
  await answer()
})
