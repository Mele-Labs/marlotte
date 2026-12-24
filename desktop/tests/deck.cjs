'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
require('node:module').registerHooks({ resolve: (id, context, next) =>
  next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { deck } = require('../deck.cjs')
const { history } = require('../reports.cjs')
const fixture = require('./fixtures/deck.cjs')

function open(t, more = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'deck-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const held = fixture.session(root)
  return { root, ...held, port: deck({ engine: fixture.engine, ...held, log: history(), app: { build: 'abc' }, ...more }) }
}

test('a session is read as it was written, and then only what is new', t => {
  const { port, file } = open(t)
  const first = port.session({}, 'first-mate')
  assert.deepEqual([first.state, first.about.model, first.about.mode, first.from, first.to], ['ok', 'claude-opus-5-6', 'acceptEdits', 0, fs.statSync(file).size])
  const failed = first.rows.find(r => r.kind === 'result' && r.failed), edit = first.rows.filter(r => r.kind === 'result').at(-1)
  assert.match(failed.text, /FAILED/)
  assert.deepEqual([edit.added, edit.removed], [2, 1])
  // Half a line is left until the rest is there.
  const next = fixture.says(20, 'Both are read.')
  fs.appendFileSync(file, next.slice(0, 30))
  const half = port.session({}, 'first-mate', { after: first.to })
  assert.deepEqual([half.rows, half.to], [[], first.to])
  fs.appendFileSync(file, next.slice(30))
  assert.deepEqual(port.session({}, 'first-mate', { after: half.to }).rows.map(r => r.text), ['Both are read.'])
  assert.match(port.entry({}, 'first-mate', first.to).text, /Both are read/)
  fs.truncateSync(file, 10)
  assert.equal(port.session({}, 'first-mate', { after: first.to }).state, 'replaced')
})

test('a view names a role or a Voyage, never a path, and a link is not followed', async t => {
  const { port, file, root } = open(t)
  assert.deepEqual(port.sessions(), ['first-mate'])
  for (const role of ['../first-mate', '/etc/passwd', '', null, 'engineer']) {
    assert.equal(port.session({}, role).state, 'none')
    assert.equal(port.entry({}, role, 0).state, 'missing')
  }
  for (const voyage of ['../build', '', 7, undefined]) assert.equal((await port.records({}, voyage)).state, 'unavailable')
  assert.equal((await port.records({}, 'build')).entries.length, 7)
  fs.renameSync(file, path.join(root, 'elsewhere'))
  fs.symlinkSync(path.join(root, 'elsewhere'), file)
  assert.equal(port.session({}, 'first-mate').state, 'missing')
})

// Made up, and put together here so nothing in this file reads as a key.
const keys = [['sk', 'ant', 'api03', 'made0up0for0this0check'].join('-'), 'gh' + 'p_' + 'Made0Up0For0This0Check0Only0000000000', 'Zm9v' + 'YmFyMDEyMzQ1Njc4OWFiY2RlZg']

test('a key is shown nowhere in a record or a session, and what names a thing is', async t => {
  const commit = '4f1c2d9a'.repeat(5), step = 'step-12-make-the-engine-start-again', path = os.userInfo().homedir + '/notes.md'
  const about = { id: fixture.id(8), voyage: 'goal-to-result-2026-second-try', kind: 'handback', caller: 'agent:engineer', key: 'k8',
    body: { step, commits: [commit], outcome: 'Ran with ' + keys[0] + '\n' + keys[1], env: { API_TOKEN: 'hunter2' }, claims: [{ text: 'password: hunter2' }, { text: 'password:hunter2' }] }, refs: [{ kind: 'commit', id: commit, sha256: 'ab'.repeat(32) }] }
  const { port, file } = open(t, { engine: { entries: async () => ({ state: 'ok', entries: [about], partial: false }) } })
  const got = await port.records({}, 'build'), shown = JSON.stringify(got)
  for (const secret of [...keys.slice(0, 2), 'hunter2']) assert.ok(!shown.includes(secret), shown)
  const [one] = got.entries
  assert.deepEqual([one.id, one.voyage, one.caller, one.body.step, one.body.commits, one.refs], [about.id, about.voyage, about.caller, step, [commit], about.refs])
  assert.equal(one.body.outcome, 'Ran with [removed]\n[removed]')
  assert.equal(about.body.env.API_TOKEN, 'hunter2', 'the record itself is left as it is')

  const from = port.session({}, 'first-mate').to
  // The second is cut in two by the length a row is shown at.
  fs.appendFileSync(file, [fixture.uses(20, 't9', 'Bash', { command: 'TOKEN=' + keys[0] + ' curl example.test', env: { KEY: 'hunter2' } }), fixture.gives(21, 't9', 'x '.repeat(1990) + keys[1]),
    fixture.uses(22, 't10', 'Read', { file_path: path }), fixture.says(23, '\n' + keys[2])].join(''))
  const session = port.session({}, 'first-mate', { after: from })
  assert.equal(session.rows.length, 4)
  const all = JSON.stringify(session.rows) + session.rows.map(r => port.entry({}, 'first-mate', r.at).text).join('\n')
  for (const secret of [...keys, 'hunter2', keys[1].slice(0, 12), os.userInfo().homedir]) assert.ok(!all.includes(secret), secret)
  assert.equal(session.rows[2].file, '~/notes.md')
  assert.match(all, /curl example\.test/)
  // A line that isn't JSON is cleaned as text.
  const broken = fs.statSync(file).size
  fs.appendFileSync(file, 'half a line ' + keys[0] + '\n')
  assert.equal(port.entry({}, 'first-mate', broken).text, 'half a line [removed]')
})

test('a long line without a space is cleaned at once', t => {
  const { port, file } = open(t)
  const at = fs.statSync(file).size
  fs.appendFileSync(file, fixture.gives(20, 't1', '"a","b",'.repeat(120_000) + 'k'.repeat(400_000)))
  const from = process.cpuUsage()
  port.entry({}, 'first-mate', at); port.session({}, 'first-mate', { after: at })
  const { user } = process.cpuUsage(from)
  assert.ok(user < 3_000_000, `${user / 1000} ms`)
})

test('what isn’t there is said', async t => {
  const { port } = open(t, { engine: undefined, hostDir: undefined })
  assert.equal((await port.records({}, 'build')).state, 'none')
  assert.deepEqual([(await port.engine()).state, (await port.engine()).log], ['none', null])
  assert.deepEqual([port.sessions(), port.session({}, 'first-mate')], [[], { state: 'none' }])
})

test('the records about a step are those that name it and those that name them', async () => {
  const { concerning, linked, leftOut } = await import('../../workspace/components/deck.ts')
  const { entries, id } = fixture, seqs = all => all.map(e => e.seq)
  assert.deepEqual(seqs(concerning(entries, 'step', 'wake')), [42, 43, 44, 45, 46, 47])
  assert.deepEqual(seqs(concerning(entries, 'step', 'review')), [43])
  // A role is found by its name, with or without its Ship.
  const bound = entries.map(e => ({ ...e, caller: e.caller + '@fixture' }))
  assert.deepEqual(seqs(concerning(bound, 'role', 'engineer')), seqs(concerning(entries, 'role', 'engineer')))
  const back = entries.find(e => e.id === id(5)), { to, from } = linked(back, entries)
  assert.deepEqual([seqs(to), seqs(from), leftOut(back)], [[44], [47], ['claims']])
})

test('everyone is named, and an id is only in the raw entry', async () => {
  const { called, summary, deckFacts } = await import('../../workspace/components/deck.ts')
  assert.deepEqual(['agent:first-mate', 'agent:first-mate@ship', 'agent:engineer', 'inspector', 'person:owner', 'owner'].map(called), ['First mate', 'First mate', 'Engineer', 'Inspector', 'You', 'You'])
  assert.equal(summary(fixture.entries[3], fixture.entries), 'Resume after restart to Engineer')
  const by = { level: 'recorded', by: 'first-mate', agent: true, at: '2026-12-23T14:00:00Z' }
  const step = { id: 'wake', title: 'Resume', status: 'running', role: 'engineer', ...by, assignment: { entry: 've_4', step: 'wake', holder: { role: 'engineer' }, ...by, checks: [{ ranBy: 'inspector', exit: 0, refs: [] }], handback: { entry: 've_5', claims: [], commits: [], refs: [], ...by } } }
  const rows = deckFacts({ state: 'ready', read: by.at, voyage: { title: 'Build', slug: 'build', status: 'open' }, steps: [step], decisions: [], omitted: 0 }, { kind: 'step', step: 'wake' })
  // The handback keeps its identity here, and the panel shows it as a record.
  const said = Object.fromEntries(rows)
  assert.deepEqual([said.Role, said.Holder, said['Checked by']], ['Engineer', 'Engineer', 'Inspector'])
  assert.doesNotMatch(JSON.stringify(rows.filter(([k]) => k !== 'Handback')), /first-mate|agent|ve_/)
})
