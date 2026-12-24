'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
require('node:module').registerHooks({ resolve: (id, context, next) =>
  next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { deck, standing } = require('../deck.cjs')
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

test('a password is shown nowhere, however a command or a record gives it', async t => {
  const word = 'harborseal', aws = 'wJalrXUtnFEMI/K7' + 'MDENG/bPxRfiCYFIXTUREKEY'
  const texts = ['machine example.test login me password ' + word, 'machine example.test\n  login me\n  password ' + word, 'sshpass -p ' + word + ' ssh example.test', 'sshpass -p' + word + ' ssh example.test',
    'mysql -u root -p' + word + ' tides', 'set -x TOKEN ' + word, 'set -gx API_KEY ' + word, 'setenv DB_PASSWORD ' + word, 'DB_PASS=' + word + ' npm test', 'password ' + word + '7', aws, 'It is ' + aws + ' there',
    JSON.stringify(['curl', '--password', word]), JSON.stringify({ pwd: word }),
    JSON.stringify({ userPass: word }), JSON.stringify(JSON.stringify({ userPass: word })), 'pass: ' + word, 'auth: ' + word, 'auth: Bearer ' + word, 'auth=Basic ' + word, 'passphrase: ' + word, 'gpg --passphrase ' + word, JSON.stringify(['curl', '-u', 'sam:' + word]), 'curl -u sam:' + word]
  const values = [['curl', '--password', word], ['sshpass', '-p', word, 'ssh'], ['mysql', '-p' + word], ['set', '-x', 'TOKEN', word], ['TOKEN', word], { pass: word }, { pwd: word }, { auth: word }, { db_pass: word }, { userPass: word }, { passphrase: word }, ['curl', '-u', 'sam:' + word], ['curl', '--user', 'sam:' + word], ['curl', '-usam:' + word], { credentials: { pass: 7731 } }, { env: [{ name: 'PWD', value: word }] }]
  const entries = [...texts, ...values].map((v, i) => row('x' + i, i + 1, 'handback', 'agent:engineer', { assignment: 'w', outcome: typeof v === 'string' ? v : 'Ran it', ran: v }))
  const { port, file } = open(t, { engine: { entries: async () => ({ state: 'ok', entries, partial: false }) } }), from = port.session({}, 'first-mate').to
  fs.appendFileSync(file, [...texts.flatMap((s, i) => [fixture.uses(100 + i, 'p' + i, 'Bash', { command: s }), fixture.gives(200 + i, 'p' + i, s), fixture.says(300 + i, s)]), ...values.map((v, i) => fixture.uses(400 + i, 'v' + i, 'Tool', { given: v }))].join(''))
  const { rows } = port.session({}, 'first-mate', { after: from })
  assert.equal(rows.length, texts.length * 3 + values.length)
  const shown = { entries: (await port.records({}, 'demo')).entries, rows, raw: rows.map(r => port.entry({}, 'first-mate', r.at).text), messages: texts.map(text => port.clean({}, { role: 'first-mate', title: 'First mate', at: '', mine: true, text })) }
  for (const [where, all] of Object.entries(shown)) for (const x of all) for (const secret of [word, aws, '7731']) assert.ok(!JSON.stringify(x).includes(secret), where + ' ' + JSON.stringify(x))
  // What only reads like one stays.
  const same = ['The password field is empty', 'A password reset is sent', 'docker run -p 8080:80 tides', 'mysql -u root -p tides', 'PWD=/srv/tides npm test', '# pass 12', 'src/Tides/Harbor/Charts2/Print/Colors/Ab', 'set -e', 'mysql -h db -port 3306', 'pass: 46, fail: 0', JSON.stringify({ pass: 46 }), { pass: 46, fail: 0 }, ['mysql', '-h', 'db', '-port', '3306'], ['docker', 'run', '-u', '501:20'], { compass: 'north', author: 'sam', passed: 12 }, ['set', 'theme', 'dark']]
  for (const text of same) assert.deepEqual(port.clean({}, { text }), { text })
})

test('a message is cleaned before its title and its raw record are made of it', async t => {
  const { about } = await import('../../workspace/components/about.ts'), { port } = open(t)
  const spoken = { role: 'first-mate', title: 'First mate', at: '2026-12-24T09:00:00Z', mine: true, text: 'Use ' + keys[0] + ' and password: hunter2', beside: { kind: 'Page', id: 'pg_1', name: 'Tides ' + keys[1] } }
  const message = port.clean({}, spoken), said = JSON.stringify(about('message:first-mate:m1', { records: new Map(), voyages: [], pages: [], versions: [], message }))
  for (const secret of [...keys, 'hunter2']) assert.ok(!said.includes(secret), said)
  assert.match(said, /“Use \[removed\] and password: \[removed\]”/)
  assert.match(spoken.text, /hunter2/, 'the message itself is left as it is')
  assert.equal(port.clean({}, 'text'), null)
})

test('what is under a name that tells of a secret is shown nowhere', t => {
  const { port, file } = open(t), from = port.session({}, 'first-mate').to, blocks = ['a1b2c3d4', 'e5f6g7h8', 'i9j0k1l2'].join('-')
  const given = [{ token: 'hunter2' }, { note: 'x', credentials: { pass: 'hunter2' }, secret: { value: 'hunter2', list: ['hunter2', 7731] } },
    { env: [{ name: 'API_TOKEN', value: 'hunter2' }, { name: 'PLACE', value: 'harbor' }] }, { note: blocks }, { [keys[0]]: 1, [keys[1]]: 2, input_tokens: 512 }]
  fs.appendFileSync(file, given.map((input, i) => fixture.uses(20 + i, 'u' + i, 'Tool', input)).join(''))
  const { rows } = port.session({}, 'first-mate', { after: from }), entries = rows.map(r => port.entry({}, 'first-mate', r.at).text), all = JSON.stringify(rows) + entries.join('\n')
  for (const secret of ['hunter2', '7731', blocks, 'a1b2c3d4', ...keys]) assert.ok(!all.includes(secret), secret)
  assert.equal(rows[0].text, '[removed]')
  assert.match(entries[2], /harbor/)
  // Two of them stay two, and a count is no secret.
  assert.match(entries[4], /"\[removed\]": 1,\s+"\[removed\] 2": 2,\s+"input_tokens": 512/)
})

test('one long word still shows how it starts', t => {
  const { port, file } = open(t), from = port.session({}, 'first-mate').to
  fs.appendFileSync(file, fixture.gives(20, 't1', 'k'.repeat(9000)))
  const { text } = port.session({}, 'first-mate', { after: from }).rows[0]
  assert.match(text, /^k{4000}\n… 5000 more characters in the raw entry$/)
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

test('a result accepted under the owner’s name counts as theirs only when this app was pressed', async t => {
  const x = (id, kind, caller, more = {}) => ({ id, kind, caller, body: {}, ...more })
  const entries = [x('a', 'acceptance', 'person:owner'), x('b', 'acceptance', 'person:owner'), x('c', 'return', 'person:owner'), x('d', 'decision', 'person:owner', { supersedes: 'q' }),
    x('e', 'decision', 'person:owner'), x('f', 'acceptance', 'agent:first-mate')]
  const engine = { entries: async () => ({ state: 'ok', entries }) }
  assert.deepEqual((await open(t, { engine, presses: () => ({ pressed: e => e.id === 'a', saw: () => [] }) }).port.records({}, 'demo')).outside, ['b', 'c', 'd'])
  // With no presses to ask, nothing is proved to be theirs.
  assert.deepEqual((await open(t, { engine }).port.records({}, 'demo')).outside, ['a', 'b', 'c', 'd'])
})

test('an acceptance is of the one result it was about, and a crew member’s word that the owner did it is of none', async t => {
  let seq = 0
  const x = (id, kind, caller, body, more = {}) => ({ id, seq: ++seq, voyage: 'demo', kind, caller, body, occurred_at: '2026-12-24T09:00:00Z', recorded_at: '2026-12-24T09:00:00Z', ...more })
  const entries = [x('p', 'plan', 'agent:first-mate', { revision: 1, steps: [{ id: 's', title: 'S', status: 'running' }] }), x('w', 'assignment', 'agent:first-mate', { step: 's', holder: { role: 'engineer' } }),
    x('h1', 'handback', 'agent:engineer', { assignment: 'w', outcome: 'One' }), x('r', 'return', 'person:owner', { assignment: 'w', handback: 'h1', reason: 'Shorter' }),
    x('h2', 'handback', 'agent:engineer', { assignment: 'w', outcome: 'Two' }), x('a', 'acceptance', 'agent:first-mate', { assignment: 'w', accepted_by: 'first-mate', judgment: 'Good' }),
    x('h3', 'handback', 'agent:engineer', { assignment: 'w', outcome: 'Three' }), x('c', 'acceptance', 'agent:first-mate', { assignment: 'w', accepted_by: 'owner', judgment: 'They said so' })]
  const got = await open(t, { engine: { entries: async () => ({ state: 'ok', entries }) } }).port.records({}, 'demo')
  assert.deepEqual(got.covers, { a: 'h2' })
})

// What the panel says, from entries alone.
// Main gives how each step stands, and which acceptances weren't pressed.
const voyage = (entries, more = {}) => ({ steps: new Map([['demo', standing(entries, { pressed: e => e.caller === 'person:owner' && !e.outside })]]), records: new Map([['demo', entries]]), voyages: [{ slug: 'demo', title: 'Demo' }], pages: [], versions: [], ship: 'here', ...more })
const row = (id, seq, kind, caller, body, more = {}) => ({ id, seq, voyage: 'demo', kind, caller, body, level: 'recorded', trust: 'asserted', occurred_at: '2026-12-24T09:00:00Z', recorded_at: '2026-12-24T09:00:00Z', ...more })
const plan = (seq, steps = [{ id: 's', title: 'Wall', status: 'running' }]) => row('p' + seq, seq, 'plan', 'agent:first-mate@here', { revision: seq, steps })
const given = row('w', 3, 'assignment', 'agent:first-mate@here', { step: 's', holder: { role: 'engineer' } }), back = (n, seq) => row('h' + n, seq, 'handback', 'agent:engineer@here', { assignment: 'w', outcome: 'Try ' + n, commits: ['c'.repeat(7) + n] })
const check = (id, seq, candidate, exit_code) => row(id, seq, 'verification', 'agent:inspector@here', { assignment: 'w', candidate, command: 'npm test ' + id, exit_code, run_by: 'inspector' })

test('a result says how it stands itself, whatever came of a later one', async () => {
  const { about } = await import('../../workspace/components/about.ts')
  const all = [plan(1), given, back(1, 4), check('one', 5, 'ccccccc1', 1), row('r', 6, 'return', 'person:owner', { assignment: 'w', handback: 'h1', reason: 'Shorter' }), back(2, 7), check('two', 8, 'ccccccc2', 0),
    row('a', 9, 'acceptance', 'person:owner', { assignment: 'w', accepted_by: 'owner', judgment: 'Good' }, { covers: 'h2' })]
  const words = (entries, key) => about(key, voyage(entries)).state.words, checks = key => about(key, voyage(all)).list
  assert.deepEqual(['handback:demo:h1', 'handback:demo:h2', 'step:demo:s'].map(k => words(all, k)), ['Sent back', 'Accepted', 'Accepted'])
  assert.deepEqual([checks('handback:demo:h1').rows, checks('handback:demo:h2').rows].map(r => r.map(x => x.words)), [['npm test one'], ['npm test two']])
  assert.doesNotMatch(JSON.stringify(about('handback:demo:h1', voyage(all)).changes), /ccepted|npm test two/)
  // Handed back again since.
  const again = [...all, back(3, 10)]
  assert.deepEqual(['handback:demo:h2', 'handback:demo:h3', 'step:demo:s'].map(k => words(again, k)), ['Accepted', 'Waiting on you', 'Waiting on you'])
  assert.match(about('voyage:demo', voyage([row('v', 0, 'voyage', 'person:owner', { title: 'Demo', status: 'open' }), ...again])).facts[0][1][0], /^0 of 1/)
  assert.match(JSON.stringify(about('handback:demo:h2', voyage(all.map(e => e.id === 'a' ? { ...e, outside: true } : e))).changes[0]), /"who":"","what":"Accepted “Wall” under your name, not pressed here"/)
})

test('a step is accepted only by the owner’s press, for what it asks now, with nothing gone wrong since', async t => {
  const { about } = await import('../../workspace/components/about.ts')
  const v = row('v', 0, 'voyage', 'person:owner', { title: 'Demo', status: 'open' }), s = (status, outcome = 'It stands') => [{ id: 's', title: 'Wall', status, outcome }]
  const taken = (more = {}, by = 'person:owner') => row('a', 6, 'acceptance', by, { assignment: 'w', accepted_by: by === 'person:owner' ? 'owner' : 'first-mate', judgment: 'Good' }, more)
  const base = [v, plan(1, s('running')), given, back(1, 4), check('one', 5, 'ccccccc1', 0)]
  const cases = {
    'accepted by him': [[...base, taken()], 'Accepted', '1 of 1', 'Accepted'],
    'asks for something else': [[...base, taken(), plan(7, s('running', 'It is painted'))], 'Waiting on you', '0 of 1', 'Waiting on you'],
    'a check failed since': [[...base, taken(), check('two', 7, 'ccccccc1', 1)], 'In progress', '0 of 1', undefined],
    'started again': [[...base, taken(), plan(7, s('done')), plan(8, s('running'))], 'In progress', '0 of 1', undefined],
    'accepted by the crew': [[...base, taken({}, 'agent:first-mate@here')], 'In progress', '0 of 1', undefined],
    'under his name without his press': [[...base, taken({ outside: true })], 'In progress', '0 of 1', undefined],
  }
  for (const [name, [entries, words, count, result]] of Object.entries(cases)) {
    // As main gives them.
    const got = await open(t, { engine: { entries: async () => ({ state: 'ok', entries: entries.map(({ outside, ...e }) => e), partial: false }) }, presses: () => ({ pressed: e => e.id === 'a' && e.caller === 'person:owner' && !entries.some(x => x.outside), saw: () => [] }) }).port.records({}, 'demo')
    const known = { ...voyage(got.entries.map(e => ({ ...e, ...(got.outside.includes(e.id) ? { outside: true } : {}), ...(got.covers[e.id] ? { covers: got.covers[e.id] } : {}) }))), steps: new Map([['demo', got.steps]]) }
    const step = about('step:demo:s', known), whole = about('voyage:demo', known), its = about('handback:demo:h1', known)
    assert.deepEqual([step.state.words, whole.facts[0][1][0].slice(0, 6), its.state?.words], [words, count, result], name)
    const yes = words === 'Accepted'
    assert.equal(step.parts[0][0], yes ? 'Why it was accepted' : 'What was handed back', name)
    assert.equal(step.facts[0][0], yes ? 'Done by' : 'Given to', name)
    assert.equal(whole.after.find(j => j.key === 'step:demo:s').why, words, name)
    assert.equal(about('role:engineer', known).after[0].why, words, name)
    if (!yes) assert.doesNotMatch(JSON.stringify([step.after, whole.after]), /ccepted/, name)
  }
  // Without the app's answer nothing is said to be accepted.
  assert.doesNotMatch(JSON.stringify(about('step:demo:s', voyage([...base, taken({ covers: 'h1' })], { steps: new Map() })).state), /ccepted/)
})

test('a result that a corrected one replaced says so, and waits for nobody', async () => {
  const { about } = await import('../../workspace/components/about.ts')
  const known = voyage([plan(1), given, back(1, 4), { ...back(2, 5), supersedes: 'h1' }])
  assert.deepEqual(['h1', 'h2'].map(h => about('handback:demo:' + h, known).state.words), ['Corrected since', 'Waiting on you'])
})

test('of a Voyage whose end wasn’t read, nothing is said of how it stands', async () => {
  const { about } = await import('../../workspace/components/about.ts')
  const ask = row('q', 11, 'decision', 'agent:first-mate@here', { question: 'Which?', options: ['A'], status: 'requested', waiting_on: 'owner' })
  const all = [row('v', 0, 'voyage', 'person:owner', { title: 'Demo', status: 'open' }), plan(1), given, back(1, 4), check('one', 5, 'ccccccc1', 0), row('a', 6, 'acceptance', 'person:owner', { assignment: 'w', accepted_by: 'owner', judgment: 'Good' }, { covers: 'h1' }), ask], known = voyage(all, { steps: new Map(), cut: new Set(['demo']), waiting: { slug: 'demo', count: 2 } })
  for (const key of ['voyage:demo', 'step:demo:s', 'decision:demo:q', 'handback:demo:h1', 'role:engineer']) {
    const { state, before, after, facts, is, parts, list } = about(key, known)
    assert.equal(state, undefined, key)
    assert.doesNotMatch(JSON.stringify([before, after, facts, is, parts, list ?? '']), /check passed|[Ww]aiting on|Waits for you|no answer yet|ot accepted|ccepted|waits/, key)
  }
  assert.ok(about('decision:demo:q', voyage(all)).state)
})

test('what couldn’t be read is never said to be absent', async () => {
  const { about } = await import('../../workspace/components/about.ts')
  const none = { records: new Map(), voyages: [], pages: [], versions: [] }, said = a => JSON.stringify([a.is, a.from, a.facts, a.unsure, a.after])
  assert.match(said(about('role:engineer', { ...none, missed: true })), /"Steps",\["Couldn’t be read"\]/)
  assert.doesNotMatch(said(about('role:engineer', none)), /Steps/)
  assert.equal(about('role:engineer', { ...none, missed: true }).changes, undefined)
  const last = { version: { page: 'pg_1', title: 'Tides', revision: 9, paragraphs: [{ id: 'a', text: 'High' }] }, by: 'person:owner', at: '2026-12-24T09:00:00Z' }
  const page = about('page:pg_1', { ...none, versions: [last], unborn: true, unlisted: true })
  assert.match(said(page), /first version couldn’t be read/)
  assert.match(said(page), /Where it is kept couldn’t be read/)
  assert.doesNotMatch(said(page), /ot recorded/)
  assert.match(said(about('block:pg_1:a', { ...none, versions: [last] })), /Before the versions that were read/)
  assert.match(said(about('voyage:demo', voyage([plan(1)], { unlisted: true }))), /Pages couldn’t be read/)
  assert.equal(about('page:pg_1', { ...none, versions: [last], pages: [{ page: 'pg_1', title: 'Tides', place: { kind: 'ship' }, archived: true }] }).state.words, 'Archived')
})

test('a line that was taken out says so, and by whom where the versions do', async () => {
  const { takenOut } = await import('../../workspace/components/about.ts')
  const saved = (revision, ids, by) => ({ version: { page: 'pg_1', title: 'Tides', revision, paragraphs: ids.map(id => ({ id, text: id })) }, by, at: '2026-12-20T09:00:00Z' })
  const all = [saved(1, ['a', 'b'], 'person:owner'), saved(2, ['a'], 'agent:first-mate@here'), saved(3, ['a'], 'person:owner')]
  assert.match(takenOut('block:pg_1:b', all, 'here'), /^First mate took this line out of the Page on /)
  assert.equal(takenOut('block:pg_1:b', [all[0], all[2]], 'here'), 'This line was taken out of the Page.')
  assert.equal(takenOut('block:pg_1:b', [all[2]], 'here'), 'This line was taken out of the Page.')
  assert.equal(takenOut('block:pg_1:a', all, 'here'), undefined)
})

test('only the owner is You, another Ship’s crew keeps its Ship, and a step has a name', async () => {
  const { about } = await import('../../workspace/components/about.ts')
  const from = caller => { const a = about('step:demo:s', voyage([{ ...plan(1, [{ id: 's', status: 'waiting' }]), caller }])); assert.equal(a.name, 'Untitled step'); return a.from[0] }
  assert.deepEqual(['person:owner', 'person:sam', 'agent:first-mate@here', 'agent:first-mate@other'].map(from), ['You', 'sam', { key: 'role:first-mate', name: 'First mate' }, 'first-mate@other'])
})

test('a Page says who last moved it, and only one thing is said when that is all that was done', async () => {
  const { about } = await import('../../workspace/components/about.ts')
  const at = '2026-12-24T09:00:00Z', version = { page: 'pg_1', title: 'Tides', revision: 1, paragraphs: [] }
  const fact = more => about('page:pg_1', { records: new Map(), voyages: [], versions: [{ version, by: 'person:owner', at }], pages: [{ page: 'pg_1', title: 'Tides', place: { kind: 'ship' }, ...more }] }).facts.at(-1)
  assert.equal(fact({ arranged: { by: 'person:owner', at, only: true } })[0], 'Moved')
  assert.equal(fact({ archived: true, arranged: { by: 'person:owner', at, only: true } })[0], 'Archived')
  const [name, value] = fact({ arranged: { by: 'agent:first-mate', at } })
  assert.deepEqual([name, value[0]], ['Moved or archived', { key: 'role:first-mate', name: 'First mate' }])
  assert.equal(fact({})[0], 'Blocks')
})

test('a note is a block’s own by the words it was left on, and nobody’s when two blocks had them', async () => {
  const { about } = await import('../../workspace/components/about.ts')
  const at = '2026-12-24T09:00:00Z', note = quote => ({ words: 'Say which harbor', at, quote })
  const saved = (revision, ...texts) => ({ by: 'person:owner', at, version: { page: 'pg_1', title: 'Tides', revision, paragraphs: texts.map((text, i) => ({ id: 'abc'[i], text })) } })
  const parts = (key, notes, ...versions) => about(key, { records: new Map(), voyages: [], pages: [], versions, notes }).parts
  // Left on words that have changed since.
  assert.match(parts('block:pg_1:a', [note('High')], saved(1, 'High', 'Low'), saved(2, 'Higher', 'Low'))[0][1], /^Say which harbor\n/)
  assert.deepEqual(parts('block:pg_1:b', [note('High')], saved(1, 'High', 'Low')), [])
  assert.deepEqual(parts('block:pg_1:a', [note('High')], saved(1, 'High', 'High')), [])
  const two = parts('block:pg_1:a', [note('High'), { ...note('High'), resolved: true }], saved(1, 'High'))
  assert.equal(two[0][0], '2 notes on it'); assert.match(two[0][1], /, resolved$/)
})
