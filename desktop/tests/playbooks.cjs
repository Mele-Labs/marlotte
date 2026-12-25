'use strict'
// node --test desktop/tests/playbooks.cjs
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs')
const { PLAN, open } = require('../playbooks.cjs')

test('a playbook is listed with when to open it, and opened by its name however that is written', () => {
  assert.deepEqual(open().playbooks.map(p => [p.name, !!p.open, 'text' in p]), [[PLAN, true, false]])
  const { playbook, text } = open(PLAN); assert.equal(playbook, PLAN); assert.equal(open('“plan a BIG goal.”').text, text)
  // Its words are only ones the tools have.
  const { input } = require('../plan-lines.cjs'); for (const field of ['situations', 'wrong', 'wont']) { assert.ok(field in input); assert.match(text, new RegExp(`\\b${field}\\b`)) }
  assert.match(fs.readFileSync(require.resolve('../tools-server.cjs'), 'utf8'), /name: 'voyage_plan'/); assert.match(text, /voyage_plan/)
})
test('one that isn’t there is said to be missing, with those there are, and the work goes on', () => {
  for (const name of ['Bake bread', '']) { const said = open(name); assert.match(said.none, /There is no playbook .*Open one of these if it fits, or go on without\./); assert.deepEqual([said.playbooks, 'text' in said], [open().playbooks, false]) }
})
test('it opens with no Engine there, for whoever asks', async t => {
  const { session } = require('../tools-main.cjs'), s = session({ cli: '/nonexistent/marlotte', home: '/nonexistent', state: '/nonexistent' }, '/nonexistent/token'); t.after(() => s.close())
  const call = async args => JSON.parse((await s.answer({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'playbook', arguments: args } })).result.content[0].text)
  assert.deepEqual(await call({}), open()); assert.deepEqual(await call({ name: PLAN }), open(PLAN))
})
