'use strict'
// What runs, or where it lands, where that isn't what a call said: the owner's hooks and links, against
// fakes/own-claude.cjs. The other tests of the owner's own Claude Code are in own-session.cjs.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { real, home, session } = require('./fakes/own-world.cjs'), record = require('./fakes/record.cjs')

test('with nobody asked, a call shows what a hook made of it, and only what is new in the record is read', { timeout: 60_000, skip: real }, async () => {
  const me = await session('hooked-quietly'), ran = s => s.order().filter(i => i.name === 'Bash' && !i.ask).map(i => i.input)
  await me.act('project')
  // Only Claude Code's record says what the hook made of it. It is read as each turn ends.
  for (let n = 1; n < 3; n++) { await me.say('hooked quietly'); await me.idle(); assert.deepEqual(ran(me), Array(n).fill({ command: 'rm -rf build' })) }
  await me.s.close(); record.grow(home)
  const back = await session('hooked-quietly')
  await back.act('open'); await back.read()
  assert.deepEqual(ran(back), Array(2).fill({ command: 'rm -rf build' }))
  // What was read as it opened isn't read again as a turn ends.
  assert.ok(await record.most(async () => { await back.say('hooked quietly'); await back.idle() }) < 1e6)
  assert.deepEqual(ran(back).at(-1), { command: 'rm -rf build' })
})

test('a file that leads elsewhere since he was asked is shown again, and Allow does nothing before that', { timeout: 60_000, skip: real }, async () => {
  const me = await session('turned')
  await me.act('project'); await me.say('Hello'); await me.idle()
  const { folder } = me.page(), away = fs.realpathSync(fs.mkdtempSync(path.join(home, 'away-')))
  const link = path.join(folder, 'near'), there = path.join(away, 'a.txt')
  fs.mkdirSync(path.join(folder, 'inner')); fs.symlinkSync('inner', link)
  await me.say('write nothing to ' + path.join(link, 'a.txt'))
  const { id } = await me.asks(), now = () => me.page().items.find(i => i.id === id)
  fs.unlinkSync(link); fs.symlinkSync(away, link)
  for (const behavior of ['allow', 'always']) {
    now().ask.real === there && (fs.unlinkSync(link), fs.symlinkSync('inner', link))
    assert.deepEqual(await me.act('answer', { id, behavior }), { refused: 'changed' })
    assert.deepEqual([now().ask.state, now().output], ['waiting', undefined])
  }
  assert.equal(now().ask.out, undefined)
  assert.equal((await me.act('answer', { id, behavior: 'allow' })).ok, true)
})
