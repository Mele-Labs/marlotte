'use strict'
// node --test desktop/tests/sitting.cjs. The Sitting's write path against a fake
// CLI that keeps a journal the way the Engine does: entries by idempotency key
// per caller, a replay returns the first result, and a requested decision
// leaves the brief once something supersedes it.
// The host must write each action down before sending it, look an unseen
// outcome up by its key before sending again, hold an action while the Engine
// is away, and refuse every record but the two it may write.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const sitting = require('../sitting.cjs')
const journal = require('../journal.cjs')

const sha = data => createHash('sha256').update(data).digest('hex')
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'sitting-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const out = join(base, 'out')
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck',
  '--outDir', out, 'workspace/components/journal.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const { journalHTML, journalStatus, clock } = require(join(out, 'components/journal.js'))


const cli = join(base, 'marlotte')
fs.writeFileSync(cli, `#!${process.execPath}
const fs = require('node:fs'), { join } = require('node:path')
const home = process.env.MARLOTTE_FLEET_HOME
const argv = process.argv.slice(2)
const flag = name => argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined
const op = argv[argv.indexOf('call') + 1], key = flag('--idempotency-key'), input = JSON.parse(flag('--input'))
const [kind, id] = flag('--caller').split(':')
const caller = kind + ':' + id
fs.appendFileSync(join(home, 'calls.log'), JSON.stringify({ argv, op, key, caller, input,
  // What the host had written down when this call ran.
  pending: fs.existsSync(join(home, 'state')) && fs.existsSync(join(fs.readFileSync(join(home, 'state'), 'utf8'), 'pending.json'))
    ? fs.readFileSync(join(fs.readFileSync(join(home, 'state'), 'utf8'), 'pending.json'), 'utf8') : '' }) + '\\n')
const mode = fs.existsSync(join(home, 'mode')) ? fs.readFileSync(join(home, 'mode'), 'utf8') : ''
if (mode === 'down' || (mode === 'record-down' && op === 'voyage.record')) { console.log('{"ok":false,"error":{"code":"unreachable"}}'); process.exit(2) }
const data = JSON.parse(fs.readFileSync(join(home, 'fixture.json'), 'utf8'))
const receipt = { id: 'r', op, v: 1, caller: { kind, id, via: 'socket' }, at: 'now', outcome: 'ok' }
const save = () => fs.writeFileSync(join(home, 'fixture.json'), JSON.stringify(data))
let result
if (op === 'voyage.list') result = { voyages: data.voyages }
else if (op === 'voyage.brief') result = data.briefs[input.voyage]
else if (op === 'voyage.entries' && input.key !== undefined) result = { entries: data.recorded.filter(e => e.key === input.key && e.caller === caller) }
else if (op === 'voyage.entries') result = { entries: data.entries[input.voyage].filter(x => input.after === undefined || x.seq > input.after) }
else if (op === 'voyage.record') {
  if (mode === 'refuse') {
    console.log(JSON.stringify({ ok: false, error: { code: 'refused', reason: 'idempotency_key_reused', message: 'no' }, receipt: { ...receipt, outcome: 'refused' } }))
    process.exit(1)
  }
  let found = data.recorded.find(e => e.key === key && e.caller === caller)
  if (!found) {
    found = { id: 've_r' + (data.recorded.length + 1), seq: 100 + data.recorded.length, key, caller, kind: input.kind, supersedes: input.supersedes }
    data.recorded.push(found)
    const brief = data.briefs[input.voyage]
    brief.decisions = brief.decisions.filter(d => d.entry !== input.supersedes)
    if (input.kind === 'acceptance') brief.assignments = brief.assignments.filter(a => a.entry !== input.body.assignment)
    save()
  }
  // Recorded, but the reply is lost on the way back.
  if (mode === 'lost') { process.stdout.write('{"ok":tr'); process.exit(1) }
  result = { id: found.id, seq: found.seq }
} else process.exit(64)
console.log(JSON.stringify({ ok: true, result, receipt }))
`, { mode: 0o700 })

const at = '2026-12-16T21:30:00Z'
clock.now = () => new Date(Date.parse(at) + 30 * 60e3)
let n = 0
const e = (voyage, kind, body, extra = {}) => ({ id: 've_' + ++n, seq: n, voyage, kind, body, level: 'recorded', trust: 'asserted',
  caller: 'agent:first-mate', occurred_at: at, recorded_at: at, key: 'k' + n, ...extra })

function world() {
  const v = 'build-marlotte'
  const voyage = e(v, 'voyage', { title: 'Build Marlotte', status: 'open', scope: 'ship' })
  const steps = [{ id: 'd2', title: 'Decide in the desktop', status: 'running' }]
  const plan = e(v, 'plan', { revision: 1, steps })
  const assigned = e(v, 'assignment', { step: 'd2', holder: { role: 'desktop-implementer', provider: 'claude' } })
  const back = e(v, 'handback', { assignment: assigned.id, outcome: 'Sitting built.', commits: [], claims: [] }, { caller: 'agent:desktop-implementer' })
  const asked = e(v, 'decision', { question: 'Publish a Nightly tonight?', options: ['Yes', 'Wait for review'], status: 'requested', waiting_on: 'owner' })
  const open = e(v, 'decision', { question: 'Which name for the home?', status: 'requested', waiting_on: 'owner' })
  const all = [voyage, plan, assigned, back, asked, open]
  const summary = { voyage: v, scope: 'ship', title: 'Build Marlotte', status: 'open', level: 'recorded', entries: all.length, through: n, last_recorded_at: at }
  const second = { voyage: 'second-voyage', scope: 'ship', title: 'Second Voyage', status: 'held', level: 'recorded', entries: 1, through: n + 1, last_recorded_at: at }
  const secondVoyage = { ...e('second-voyage', 'voyage', { title: 'Second Voyage', status: 'held', scope: 'ship' }), seq: 1 }
  const brief = {
    voyage: summary, plan: { entry: plan.id, revision: 1, steps },
    assignments: [{ entry: assigned.id, step: 'd2', holder: assigned.body.holder, level: 'recorded', last_kind: 'handback', last_recorded_at: at }],
    decisions: [{ entry: asked.id, question: asked.body.question, waiting_on: 'owner' }, { entry: open.id, question: open.body.question, waiting_on: 'owner' }],
    handbacks: [{ entry: back.id, assignment: assigned.id, outcome: 'Sitting built.' }],
    omitted: { steps: 0, assignments: 0, decisions: 0, handbacks: 0 },
  }
  const secondBrief = { voyage: second, assignments: [], decisions: [], handbacks: [], omitted: { steps: 0, assignments: 0, decisions: 0, handbacks: 0 } }
  return { asked, open, assigned, data: { voyages: [summary, second], briefs: { [v]: brief, 'second-voyage': secondBrief },
    entries: { [v]: all, 'second-voyage': [secondVoyage] }, recorded: [] } }
}

let count = 0
// A fresh Engine home and a fresh place for pending actions, per test.
function setup() {
  const dir = join(base, 'case' + ++count)
  const home = join(dir, 'engine'), state = join(dir, 'sitting')
  fs.mkdirSync(home, { recursive: true, mode: 0o700 })
  fs.mkdirSync(state, { mode: 0o700 })
  fs.writeFileSync(join(home, 'state'), state)
  const w = world()
  fs.writeFileSync(join(home, 'fixture.json'), JSON.stringify(w.data))
  const binding = { cli, cliHash: sha(fs.readFileSync(cli)), home, state, timeout: 5000 }
  const mode = m => fs.writeFileSync(join(home, 'mode'), m)
  const calls = () => fs.existsSync(join(home, 'calls.log'))
    ? fs.readFileSync(join(home, 'calls.log'), 'utf8').trim().split('\n').map(JSON.parse) : []
  const records = () => calls().filter(c => c.op === 'voyage.record')
  const pending = () => JSON.parse(fs.readFileSync(join(state, 'pending.json'), 'utf8'))
  return { ...w, home, state, binding, mode, calls, records, pending }
}

// The Sitting through the journal host, as the app opens it.
async function host(s) {
  const handlers = {}, changes = []
  const port = await journal.open({ buildPlan: { journal: s.binding } }, (name, fn) => { handlers[name] = fn },
    name => changes.push(name), { poll: 3600e3 })
  after(() => port.close())
  const settle = async () => { await port.sitting.idle(); await port.refresh(); await port.sitting.idle() }
  return { port, handlers, changes, settle, read: () => handlers['operator-read']().journal,
    act: r => handlers['sitting-act'](null, r) }
}

test('only a resolved decision and an acceptance, field for field, are ever recorded', () => {
  const decision = { voyage: 'v', kind: 'decision', level: 'recorded', supersedes: 've_1',
    body: { question: 'Q?', status: 'resolved', resolution: 'Yes', source: sitting.SOURCE } }
  const acceptance = { voyage: 'v', kind: 'acceptance', level: 'recorded', body: { assignment: 've_2', accepted_by: 'owner', judgment: 'Good.' } }
  assert.equal(sitting.permitted(decision), decision)
  assert.equal(sitting.permitted(acceptance), acceptance)
  const refused = [
    { ...decision, kind: 'handback' },
    { ...acceptance, kind: 'verification' },
    { ...decision, kind: 'plan' },
    { ...decision, level: 'supervised' },
    { ...decision, refs: [] },
    { ...decision, occurred_at: 'now' },
    { ...decision, supersedes: undefined },
    { ...decision, voyage: '../x' },
    { ...decision, body: { ...decision.body, status: 'requested' } },
    { ...decision, body: { ...decision.body, source: 'first mate' } },
    { ...decision, body: { ...decision.body, options: ['a'] } },
    { ...decision, body: { ...decision.body, resolution: '  ' } },
    { ...acceptance, supersedes: 've_1' },
    { ...acceptance, body: { ...acceptance.body, accepted_by: 'first-mate' } },
    { ...acceptance, body: { ...acceptance.body, residual: 'x' } },
    { ...acceptance, body: { ...acceptance.body, judgment: 'x'.repeat(5000) } },
  ]
  for (const input of refused) assert.throws(() => sitting.permitted(JSON.parse(JSON.stringify(input))), /Refused/, JSON.stringify(input))
  // The renderer names a target and the owner's words, nothing else.
  assert.deepEqual(sitting.request({ action: 'answer', target: 've_1', answer: 'Yes' }), { action: 'answer', target: 've_1', answer: 'Yes' })
  for (const r of [{ action: 'return', target: 've_1', judgment: 'no' }, { action: 'answer', target: 've_1', answer: 'Yes', kind: 'plan' },
    { action: 'accept', target: 've 1', judgment: 'ok' }, { action: 'answer', target: 've_1', answer: '' }, null, 'answer'])
    assert.throws(() => sitting.request(r), /Refused/, JSON.stringify(r))
})

test('an answer is written down with its key before it is sent, and recorded once as the owner', async () => {
  const s = setup()
  const h = await host(s)
  assert.equal(h.read().sitting && typeof h.read().sitting, 'object', 'A writable journal carries the Sitting')
  await h.act({ action: 'answer', target: s.asked.id, answer: 'Wait for review' })
  await h.settle()
  const [record] = s.records()
  assert.equal(s.records().length, 1)
  assert.equal(record.caller, 'person:owner')
  assert.match(record.key, /^desktop-[0-9a-f-]{36}$/)
  assert.deepEqual(record.input, { voyage: 'build-marlotte', kind: 'decision', level: 'recorded', supersedes: s.asked.id,
    body: { question: 'Publish a Nightly tonight?', status: 'resolved', resolution: 'Wait for review', source: 'owner in the desktop' } })
  assert(record.pending.includes(record.key), 'The key was on disk before the CLI ran')
  assert(s.calls().filter(c => c.op !== 'voyage.record').every(c => c.caller === 'app:observer' || c.op === 'voyage.entries'))
  const v = h.read()
  assert.equal(v.sitting[s.asked.id].state, 'recorded')
  assert(!v.decisions.some(d => d.entry === s.asked.id), 'The answered decision left the open list')
  const html = journalHTML(v)
  assert.match(html, /<strong>Recorded\.<\/strong>/)
  assert.doesNotMatch(html, /Read only|[Vv]erified by you|[Ss]tarted|[Ss]topped/)
  assert.equal(journalStatus(v), '1 waiting on you')
})

test('a double press sends once', async () => {
  const s = setup()
  const h = await host(s)
  const r = { action: 'answer', target: s.asked.id, answer: 'Yes' }
  await Promise.all([h.act(r), h.act(r), h.act({ ...r, answer: 'Wait for review' })])
  await h.settle()
  await h.act(r)
  await h.settle()
  assert.equal(s.records().length, 1)
  assert.equal(s.records()[0].input.body.resolution, 'Yes')
})

test('an unknown outcome is looked up by its key, not sent again', async () => {
  const s = setup()
  const h = await host(s)
  s.mode('lost')
  await h.act({ action: 'answer', target: s.asked.id, answer: 'Yes' })
  await h.port.sitting.idle()
  assert.equal(h.read().sitting[s.asked.id].state, 'unknown')
  assert.match(journalHTML(h.read()), /Checking whether it was recorded…/)
  s.mode('')
  await h.settle()
  const after = s.calls().slice(s.calls().findIndex(c => c.op === 'voyage.record') + 1)
  const lookup = after.find(c => c.op === 'voyage.entries' && c.input.key)
  assert.equal(lookup.caller, 'person:owner', 'Keys belong to the caller that sent them')
  assert.equal(lookup.input.key, s.records()[0].key)
  assert.equal(s.records().length, 1, 'Found by its key, so not sent again')
  assert.equal(h.read().sitting[s.asked.id].state, 'recorded')
})

test('an outcome lost when the app stopped is looked up when it opens again', async () => {
  const s = setup()
  const h = await host(s)
  s.mode('lost')
  await h.act({ action: 'accept', target: s.assigned.id, judgment: 'Meets the brief.' })
  await h.port.sitting.idle()
  await h.port.close()
  // As if the app stopped mid-send: the action is still on disk as sending.
  const stored = s.pending()
  stored.actions[0].state = 'sending'
  fs.writeFileSync(join(s.state, 'pending.json'), JSON.stringify(stored))
  s.mode('')
  const again = await host(s)
  await again.settle()
  assert.equal(s.records().length, 1)
  assert.deepEqual(s.records()[0].input.body, { assignment: s.assigned.id, accepted_by: 'owner', judgment: 'Meets the brief.' })
  assert.equal(again.read().sitting[s.assigned.id].state, 'recorded')
  assert.match(journalHTML(again.read()), /Accepted: “Meets the brief\.”/)
})

test('an answer made while the Engine is away is held, says so, and is recorded once it answers', async () => {
  const s = setup()
  const h = await host(s)
  s.mode('down')
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.port.sitting.idle()
  await h.port.refresh()
  await h.port.sitting.idle()
  const held = h.read()
  assert.equal(held.lost, 'unreachable')
  assert.equal(held.sitting[s.open.id].state, 'held')
  assert.match(journalHTML(held), /Not recorded yet\.<\/strong> The Engine isn’t answering\. It will be recorded when the Engine answers\./)
  assert.equal(s.records().length, 0)
  assert.equal(s.pending().actions[0].state, 'held', 'Held on disk, so a restart keeps it')
  s.mode('')
  await h.settle()
  assert.equal(s.records().length, 1)
  assert.equal(h.read().sitting[s.open.id].state, 'recorded')
})

test('a send the Engine never received is held, then looked up before it goes again', async () => {
  const s = setup()
  const h = await host(s)
  s.mode('record-down')
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.port.sitting.idle()
  assert.equal(h.read().sitting[s.open.id].state, 'held')
  s.mode('')
  await h.settle()
  const ops = s.calls().filter(c => c.caller === 'person:owner').map(c => c.op)
  assert.deepEqual(ops, ['voyage.record', 'voyage.entries', 'voyage.record'])
  assert.equal(h.read().sitting[s.open.id].state, 'recorded')
})

test('a decision someone else already answered records nothing', async () => {
  const s = setup()
  const h = await host(s)
  // Resolved elsewhere after this view was read.
  const data = JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8'))
  data.briefs['build-marlotte'].decisions = data.briefs['build-marlotte'].decisions.filter(d => d.entry !== s.asked.id)
  fs.writeFileSync(join(s.home, 'fixture.json'), JSON.stringify(data))
  await h.act({ action: 'answer', target: s.asked.id, answer: 'Yes' })
  await h.port.sitting.idle()
  assert.equal(s.records().length, 0)
  assert.equal(h.read().sitting[s.asked.id].state, 'stale')
  assert.match(journalHTML(h.read()), /Not recorded\.<\/strong> This was already answered elsewhere\./)
})

test('a refusal says so and gives the form back', async () => {
  const s = setup()
  const h = await host(s)
  s.mode('refuse')
  await h.act({ action: 'answer', target: s.asked.id, answer: 'Yes' })
  await h.port.sitting.idle()
  s.mode('')
  await h.port.refresh()
  const v = h.read()
  assert.equal(v.sitting[s.asked.id].state, 'refused')
  const html = journalHTML(v)
  assert.match(html, /The Engine refused it: idempotency key reused\./)
  assert.match(html, new RegExp(`data-sitting="${s.asked.id}"`), 'The answer can be given again')
  // A new press is a new action with a new key.
  await h.act({ action: 'answer', target: s.asked.id, answer: 'Yes' })
  await h.settle()
  assert.equal(new Set(s.records().map(r => r.key)).size, 2)
  assert.equal(h.read().sitting[s.asked.id].state, 'recorded')
})

test('the host refuses what the renderer may not ask, and builds the rest itself', async () => {
  const s = setup()
  const h = await host(s)
  await assert.rejects(async () => h.act({ action: 'answer', target: 've_404', answer: 'Yes' }), /Refused/, 'Not an open decision')
  await assert.rejects(async () => h.act({ action: 'accept', target: s.asked.id, judgment: 'ok' }), /Refused/, 'Not an assignment')
  await assert.rejects(async () => h.act({ action: 'answer', target: s.asked.id, answer: 'Yes', level: 'supervised' }), /Refused/)
  await assert.rejects(async () => h.act({ kind: 'handback', target: s.assigned.id, outcome: 'done' }), /Refused/)
  await h.port.sitting.idle()
  assert.equal(s.records().length, 0)
  // Without a place for pending actions the journal stays read only.
  const ro = setup()
  const handlers = {}
  const port = await journal.open({ buildPlan: { journal: { ...ro.binding, state: undefined } } }, (name, fn) => { handlers[name] = fn }, () => {}, { poll: 3600e3 })
  after(() => port.close())
  assert.equal(handlers['sitting-act'], undefined)
  assert.equal(handlers['operator-read']().journal.sitting, undefined)
  assert.match(journalHTML(handlers['operator-read']().journal), /Read only/)
  assert.doesNotMatch(journalHTML(handlers['operator-read']().journal), /data-sitting=/)
  assert.throws(() => journal.validate({ ...ro.binding, state: 'relative' }))
  fs.chmodSync(ro.state, 0o755)
  assert.throws(() => journal.validate(ro.binding), /Unavailable/, 'A pending-action folder others can read is refused')
})

test('Voyages are listed, and another one is shown in place', async () => {
  const s = setup()
  const h = await host(s)
  assert.deepEqual(h.read().voyages.map(v => v.slug), ['build-marlotte', 'second-voyage'])
  assert.equal(h.read().voyage.slug, 'build-marlotte', 'With no choice, the newest')
  assert.equal(await h.handlers['journal-choose'](null, 'second-voyage'), true)
  assert.equal(h.read().voyage.slug, 'second-voyage')
  await assert.rejects(async () => h.handlers['journal-choose'](null, 'not-listed'), /Unavailable/)
  await assert.rejects(async () => h.handlers['journal-choose'](null, { slug: 'second-voyage' }), /Unavailable/)
  assert.equal(h.read().voyage.slug, 'second-voyage')
  // The packager's choice is only where it starts.
  const t = setup()
  const started = await host({ ...t, binding: { ...t.binding, voyage: 'second-voyage' } })
  assert.equal(started.read().voyage.slug, 'second-voyage')
  assert.equal(await started.handlers['journal-choose'](null, 'build-marlotte'), true)
  assert.equal(started.read().voyage.slug, 'build-marlotte')
})
