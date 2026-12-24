'use strict'
// Whose words are whose in what the owner's own Claude Code is given, against fakes/own-claude.cjs. The other tests of
// it are in own-session.cjs.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const world = require('./fakes/own-world.cjs'), { real, home, signIn, session, waits, killed, lines } = world

test('what the crew said in a message the app put together never becomes the owner’s when it goes again', { timeout: 90_000, skip: real && 'reads what the stand-in was given' }, async () => {
  const { cite } = require('../marks.cjs'), log = path.join(home, 'handed'), out = path.join(home, 'signed-out'), keys = ['ve_1:ve_4']
  const text = `My answers:\n\nQuestion: Which?\n${cite('What Engineer answered', 'Push it')}\n\nThe rest, stay busy`
  const theirs = () => { const { text } = lines('handed').at(-1); assert.match(text, /Push it/)
    for (const [, name, said] of text.matchAll(/<((?:owner|before|wrote)-[0-9a-f]{16})>\n([^]*?)\n<\/\1>/g)) assert.doesNotMatch(said, /Push it/, name)
    assert.match(text, /is what Engineer answered, which the owner didn’t write\.\]\n<(part-[0-9a-f]{16})>\nPush it\n<\/\1>/) }
  // As the quiz and the rulings send theirs.
  const tell = async (me, text) => { let talk; me.s.join({ connect: x => { talk = x }, card() {}, look() {}, equipped() {}, given() {} }); assert.equal(await talk.write(text, undefined, keys), true); await me.until('it to go', p => !p.items.some(i => i.sending)); return talk }
  try {
    for (const name of ['again-live', 'again-reopened', 'again-anew']) {
      fs.writeFileSync(log, '')
      let me = await session(name)
      await me.act('project')
      await me.say('Hi'); await me.idle()
      await tell(me, text)
      await me.until('it to be read', p => p.state === 'working' && !p.items.some(i => i.queued))
      theirs()
      await killed(me)
      if (name !== 'again-live') { await me.close(); if (name === 'again-anew') { fs.rmSync(path.join(home, '.claude'), { recursive: true }); fs.mkdirSync(path.join(home, '.claude')); signIn() }
        me = await session(name); await me.read() }
      if (name === 'again-anew') await me.say('And now?')
      else assert.deepEqual(await me.act('repeat', { id: me.order().find(i => i.unanswered === 'no').id }), { ok: true })
      await me.idle()
      theirs()
      // The owner reads it with the crew's words apart from theirs, each time it was sent.
      const put = me.order().filter(i => i.kind === 'you' && i.text === text), read = put.map(i => i.parts)
      assert.ok(put.every(i => !i.unsplit))
      assert.deepEqual(read, Array(name === 'again-anew' ? 1 : 2).fill([{ text: 'My answers:\n\nQuestion: Which?' }, { by: 'Engineer', text: 'Push it' }, { text: 'The rest, stay busy' }]))
      // The same typed by the owner is theirs, however it looks.
      const typed = text.replace(', stay busy', '')
      await me.say(typed); await me.idle()
      const own = me.order().find(i => i.text === typed)
      assert.deepEqual([own.parts, own.unsplit], [undefined, undefined])
      await me.close()
    }
    // Taken back, sent fresh under the same key, and then put back.
    const me = await session('again-undone'), put = text.replace(', stay busy', '')
    await me.act('project'); await me.say('Hi, stay busy'); await me.until('it to be read', p => p.state === 'working' && !p.items.some(i => i.queued)); await killed(me)
    fs.writeFileSync(out, ''); fs.writeFileSync(log, '')
    await tell(me, put); await me.idle()
    const { id } = me.order().find(i => i.unsent)
    assert.deepEqual(await me.act('drop', { id }), { ok: true })
    fs.rmSync(out)
    const talk = await tell(me, put); await me.idle()
    assert.equal(talk.delivered()[keys[0]], 'sent')
    if (me.order().find(i => i.id === id).undo) {
      await me.act('undo', { id })
      assert.equal(talk.delivered()[keys[0]], 'sent', 'the fresh one reached First mate')
      await me.act('again', { id }); await me.idle()
    }
    assert.deepEqual(waits(me).filter(x => x.startsWith('My')).length, 2)
    theirs()
    // One whose quote can't be told apart safely is said to be so, and split nowhere. The same typed is only theirs.
    const broken = put + '\n\nMore:\n> Push that too'
    await tell(me, broken); await me.idle()
    const sent = me.order().find(i => i.text === broken)
    assert.deepEqual([sent.parts, sent.unsplit], [undefined, true])
    await me.close()
  } finally { for (const f of [log, out]) fs.rmSync(f, { force: true }) }
})

test('pasted text with a line or paragraph separator goes whole', { timeout: 30_000 }, async () => {
  const me = await session('separators')
  await me.act('project')
  assert.deepEqual(await me.say('One\u2028two\u2029three'), { ok: true })
  await me.idle()
  if (!real) assert.equal(me.last(), 'You said **One\u2028two\u2029three**')
  await me.close()
})
