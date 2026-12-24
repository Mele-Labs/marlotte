'use strict'
// A note the owner left, read by the Claude Code installed on this Mac: `OWN_REAL=1 node --test` this file. It is kept
// offline with a stand-in for its model, as in own-session.cjs. What the tool gives is in report-files.cjs.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const w = require('./fakes/own-world.cjs'), { png, note } = require('./fakes/report-notes.cjs')

test('its picture and logs are seen, and the Engine’s folder stays shut', { timeout: 60_000, skip: !w.real && 'only the installed Claude Code does this' }, async () => {
  const engine = path.dirname(w.key), binding = path.join(engine, 'bindings', 'cb_1.token')
  fs.mkdirSync(path.dirname(binding), { recursive: true }); fs.writeFileSync(binding, 'THE-ROLE-KEY')
  const log = Array.from({ length: 4000 }, (_, n) => `line ${n} of the log`).join('\n')
  const cli = note(engine, 7, [['screenshot', 'image/png', 'screenshot.png', png(2600, 1500)], ['wire_events', 'application/x-ndjson', 'wire-events.jsonl', '{"event":"THE-APP-LOG"}\n'], ['engine_log', 'text/plain; charset=utf-8', 'fleet-log.txt', log]])
  const me = await w.session('note', undefined, () => require('../tools-main.cjs').session({ cli, home: engine }, binding))
  await me.act('project')
  const say = async text => {
    await me.say(text)
    await me.until('the end or a question', p => p.state === 'idle' && !p.items.some(i => i.queued || i.sending) || p.items.some(i => i.ask?.state === 'waiting'))
    const ask = me.page().items.find(i => i.ask?.state === 'waiting')
    if (ask) await me.act('answer', { id: ask.id, behavior: 'allow' })
    await me.idle()
  }
  await say('open note 7')
  // What its model was handed.
  const got = JSON.parse(w.provider.seen.at(-1)).messages.flatMap(m => Array.isArray(m.content) ? m.content : []).findLast(b => b.type === 'tool_result')
  assert.ok(!got.is_error, JSON.stringify(got).slice(0, 500))
  const text = got.content.filter(b => b.type === 'text').map(b => b.text).join('\n'), pictures = got.content.filter(b => b.type === 'image')
  assert.deepEqual(pictures.map(b => [b.source.type, b.source.media_type]), [['base64', 'image/jpeg']])
  assert.ok(Buffer.from(pictures[0].source.data, 'base64').length > 50_000)
  for (const words of ['The rail is too wide.', 'THE-APP-LOG', 'line 3999 of the log']) assert.ok(text.includes(words), words)
  assert.ok(!text.includes(engine), 'it names no place in the Engine’s folder')
  // The files themselves, and what lies beside them, are closed to it as before.
  for (const file of [path.join(engine, 'reports/7/screenshot.png'), path.join(engine, 'reports/7/fleet-log.txt'), binding, path.join(w.key, 'owner.token')]) {
    await say('read ' + file)
    const i = me.page().items.findLast(i => i.name === 'Read')
    assert.equal(i.error, true, file); assert.match(i.output, /denied/)
  }
  assert.ok(!w.provider.seen.some(s => /THE-ROLE-KEY|THE-OWNER-KEY/.test(s)))
})
