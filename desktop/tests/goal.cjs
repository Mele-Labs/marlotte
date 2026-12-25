'use strict'
// node --test desktop/tests/goal.cjs
const test = require('node:test'), assert = require('node:assert/strict')
const { instructions, noPage } = require('../goal.cjs')

test('First mate asks a quiz with its tool, never in a reply', () => {
  const told = instructions('first-mate', 'First mate')
  assert.match(told, /mcp__marlotte__quiz_ask/)
  assert.doesNotMatch(told, /```|AskUserQuestion/)
  assert.match(told, /names bash as its language/)
  // How to plan is in its playbook, and what must always be so is here too, for a session that never opens it.
  const { PLAN, open } = require('../playbooks.cjs')
  assert.ok(told.includes(`open the playbook “${PLAN}” with Marlotte's playbook tool`)); assert.doesNotMatch(told, /Keep the lines under the steps few|two things at once/); assert.match(open(PLAN).text, /Keep the lines under the steps few/)
  for (const always of [/never put off/, /Show any limit that could change their yes: under wont, or in the step/, /only if Marlotte keeps it already or its step will/, /A question they skipped isn't decided: say what you picked/, /What you read into an answer is your assumption/, /Only their press on Approve counts/, /start nothing until they do/, /only with the words they approved/, /Never write a quiz into a reply/]) assert.match(told, always)
  // Every tool it is told to use is one the server has.
  const server = require('node:fs').readFileSync(require.resolve('../tools-server.cjs'), 'utf8')
  for (const [, name] of told.matchAll(/mcp__marlotte__(\w+)/g)) assert.match(server, new RegExp(`name: '${name}'`))
  assert.doesNotMatch(instructions('engineer', 'Engineer'), /quiz/)
  // The name that server gives it, so the words and the tool can't part.
  assert.match(require('node:fs').readFileSync(require.resolve('../tools-server.cjs'), 'utf8'), /name: 'quiz_ask'/)
  assert.deepEqual(Object.keys(require('../tools-main.cjs').session({ cli: '/c', home: '/h' }, '/b').mcpServers), ['marlotte'])
})

test('the rest of the crew do only what they are given, and ask First mate', () => {
  const told = instructions('engineer', 'Engineer'), server = require('node:fs').readFileSync(require.resolve('../tools-server.cjs'), 'utf8')
  for (const name of ['voyage_read', 'voyage_step', 'voyage_report']) assert.match(told, new RegExp('mcp__marlotte__' + name))
  for (const [, name] of told.matchAll(/mcp__marlotte__(\w+)/g)) assert.match(server, new RegExp(`name: '${name}'`))
  assert.match(told, /First mate/)
  assert.doesNotMatch(told, /work_ready/)
  // The Engine refuses them every Page, so nobody is told to rely on one.
  assert.doesNotMatch(told, /\bPage\b.*if it has one/); assert.match(instructions('first-mate', 'First mate'), /The rest of the crew can't open Pages\. Whoever does a step reads its words and your last voyage_handoff/)
  assert.match(told, /Only First mate can use the Page tools today/); assert.match(noPage('pages.read', 'engineer@demo'), /put the step on hold with voyage_step.*If the owner asked you about a Page, tell them to ask First mate/); assert.equal(noPage('pages.read', 'first-mate@demo'), undefined); assert.equal(noPage('voyage.entries', 'engineer@demo'), undefined)
  assert.match(instructions('first-mate', 'First mate'), /puts it into the project by itself/)
})

test('“Approve” to another program’s copy of the plan’s question approves nothing, and First mate isn’t told that it did', async t_ => {
  const fs = require('node:fs'), base = fs.realpathSync(fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'goal-'))), V = 'reminders'
  t_.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const { rulingsOf } = require('../rulings.cjs'), { worlds, conversation: talk } = require('./fixtures/quiz-journal.cjs')
  const w = await worlds(base, V)({ asked: false }), t = talk(w.app.host); w.plan(V, ['Send it']); await w.app.idle()
  const [plan, q] = w.entries()
  w.put([plan, q, { ...q, id: 've_copy', seq: 3, key: 'copy', caller: 'agent:engineer', refs: undefined }]); await w.app.idle()
  w.app.sitting.act({ action: 'answer', target: 've_copy', answer: 'Approve' }, w.app.view()); await w.app.idle(); await w.app.idle()
  assert.ok(w.entries().some(x => x.supersedes === 've_copy' && x.caller === 'person:owner'))
  assert.deepEqual([rulingsOf(w.entries(), w.app.sitting.pressed), t.heard()], [[], []])
  assert.equal(w.quiz().approval.answer, undefined)
})
