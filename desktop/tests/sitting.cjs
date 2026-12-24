'use strict'
// node --test desktop/tests/sitting.cjs. The Sitting's write path against a fake
// CLI that keeps a journal the way the Engine does: entries by idempotency key
// per caller, a replay returns the first result, and a requested decision
// leaves the brief once something supersedes it. What is recorded joins the
// journal, as the Engine's entries.
// The host must write each action down before sending it, look an unseen
// outcome up by its key before sending again, hold an action while the Engine
// is away, and refuse every record but the three it may write.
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
const { journalHTML, journalStatus, clock, sittingCount, sittingNext, sittingHTML, sittingName, sittingOutcome, stepHTML, when } = require(join(out, 'components/journal.js'))
// What the owner sees across the Voyage's views: the overview, the Sitting with its
// card for each decision, and each step, where a handback is judged.
// Every page the owner can reach: the overview, the Sitting on each decision listed or answered
// here, and each step.
const pages = v => v?.state !== 'ready' ? journalHTML(v) : [journalHTML(v),
  ...v.decisions.map(d => sittingHTML(v, d.entry)),
  ...Object.entries(v.sitting ?? {}).filter(([k, p]) => p.kind === 'decision' && !v.decisions.some(d => d.entry === k)).map(([k]) => sittingHTML(v, k)),
  ...v.steps.map(s => stepHTML(v, s.id))].join('\n')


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
// The journal can't be read whole: an entry the host refuses.
if (mode === 'entries-bad' && op === 'voyage.entries' && input.key === undefined) { console.log(JSON.stringify({ ok: true, result: { entries: [{ id: 'x' }] }, receipt: { id: 'r', op, v: Number(flag('--op-version')), caller: { kind, id, via: 'socket' }, at: 'now', outcome: 'ok' } })); process.exit(0) }
// A journal longer than the host reads: every page full, and always another after it.
if (mode === 'long' && op === 'voyage.entries' && input.key === undefined) {
  const from = input.after ?? 0
  const entries = Array.from({ length: input.limit }, (_, i) => ({ id: 've_long_' + (from + i + 1), seq: from + i + 1, voyage: input.voyage,
    kind: 'note', body: {}, level: 'recorded', trust: 'asserted', caller: 'agent:first-mate', occurred_at: 'now', recorded_at: 'now' }))
  // A page is larger than a pipe holds, so it is written whole before the exit.
  const page = Buffer.from(JSON.stringify({ ok: true, result: { entries, next_after: from + input.limit }, receipt: { id: 'r', op, v: Number(flag('--op-version')), caller: { kind, id, via: 'socket' }, at: 'now', outcome: 'ok' } }) + '\\n')
  for (let o = 0; o < page.length;) try { o += fs.writeSync(1, page, o) } catch (e) { if (e.code !== 'EAGAIN') throw e }
  process.exit(0)
}
// A lookup by key that doesn't answer until the test says so.
if (mode === 'slow-lookup' && op === 'voyage.entries' && input.key !== undefined) {
  fs.writeFileSync(join(home, 'waiting'), '')
  for (let i = 0; i < 400 && !fs.existsSync(join(home, 'go')); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10)
}
const data = JSON.parse(fs.readFileSync(join(home, 'fixture.json'), 'utf8'))
// Left unpinned, a call gets the newest version, as the Engine in review would give.
// In 'record-other' and 'refuse-other' a record is answered under a version it wasn't asked for.
const v = Number(flag('--op-version') ?? 2)
const receipt = { id: 'r', op, v: op === 'voyage.record' && mode.endsWith('-other') ? v + 1 : v, caller: { kind, id, via: 'socket' }, at: 'now', outcome: 'ok' }
const refuse = (code, extra = {}) => { console.log(JSON.stringify({ ok: false, error: { code, message: 'no', ...extra }, receipt: { ...receipt, outcome: 'refused' } })); process.exit(1) }
// Version 1 of voyage.entries leaves returns out, as the Engine does.
const seen = x => v >= 2 || x.kind !== 'return'
const save = () => fs.writeFileSync(join(home, 'fixture.json'), JSON.stringify(data))
let result
if (op === 'voyage.list') result = { voyages: data.voyages }
else if (op === 'voyage.brief') result = data.briefs[input.voyage]
else if (op === 'voyage.entries' && input.key !== undefined) result = { entries: data.recorded.filter(e => e.key === input.key && e.caller === caller && seen(e)) }
// One Voyage's journal can fail while the rest of the Engine answers.
else if (op === 'voyage.entries' && data.fail?.includes(input.voyage)) { console.log('{"ok":false,"error":{"code":"unavailable"}}'); process.exit(1) }
else if (op === 'voyage.entries') result = { entries: data.entries[input.voyage].filter(x => (input.after === undefined || x.seq > input.after) && seen(x)) }
else if (op === 'voyage.record') {
  if (mode === 'superseded') {
    console.log(JSON.stringify({ ok: false, error: { code: 'refused', reason: 'already_superseded', message: 'no' }, receipt: { ...receipt, outcome: 'refused' } }))
    process.exit(1)
  }
  if (mode === 'refuse-accepted') refuse('refused', { reason: 'already_accepted' })
  if (mode === 'refuse-handback') refuse('bad_input', { field: 'body.handback' })
  if (mode === 'refuse-field') refuse('bad_input', { field: 'body.assignment' })
  if (mode === 'refuse' || mode === 'refuse-other') {
    console.log(JSON.stringify({ ok: false, error: { code: 'refused', reason: 'idempotency_key_reused', message: 'no' }, receipt: { ...receipt, outcome: 'refused' } }))
    process.exit(1)
  }
  // A newer plan lands between the host's check and this record. The Engine checks no plan.
  if (mode === 'replan-first') {
    const journal = data.entries[input.voyage], plan = journal.find(x => x.kind === 'plan')
    journal.push({ ...plan, id: 've_newer', seq: Math.max(...journal.map(x => x.seq)) + 1, body: { ...plan.body, revision: plan.body.revision + 1 } })
  }
  let found = data.recorded.find(e => e.key === key && e.caller === caller)
  // The Engine's own checks of a new return.
  if (!found && input.kind === 'return') {
    const all = data.entries[input.voyage], live = x => !all.some(y => y.supersedes === x.id)
    if (v < 2) refuse('bad_input', { field: 'kind' })
    if (!all.some(x => x.id === input.body.handback && x.kind === 'handback' && x.body.assignment === input.body.assignment && live(x)))
      refuse('bad_input', { field: 'body.handback' })
    if (all.some(x => x.kind === 'acceptance' && x.body.assignment === input.body.assignment && live(x))) refuse('refused', { reason: 'already_accepted' })
  }
  if (!found) {
    const journal = data.entries[input.voyage]
    found = { id: 've_r' + (data.recorded.length + 1), seq: Math.max(0, ...journal.map(x => x.seq)) + 1, key, caller, kind: input.kind, supersedes: input.supersedes }
    data.recorded.push(found)
    journal.push({ ...found, voyage: input.voyage, body: input.body, level: input.level, trust: 'asserted', occurred_at: 'now', recorded_at: '2026-12-16T22:00:00Z' })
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

// Accept and Send back name the handback they were drawn for, which here is the one the page has now.
const drawn = (view, r) => !['accept', 'return'].includes(r.action) || r.handback ? r
  : { ...r, handback: [...view.steps, ...view.earlier ?? []].map(x => x.assignment ?? x).find(a => a.entry === r.target)?.handback?.entry ?? 've_none' }
// The Sitting through the journal host, as the app opens it.
async function host(s) {
  const handlers = {}, changes = []
  const port = await journal.open({ buildPlan: { journal: s.binding } }, (name, fn) => { handlers[name] = fn },
    name => changes.push(name), { poll: 3600e3 })
  after(() => port.close())
  const settle = async () => { await port.sitting.idle(); await port.refresh(); await port.sitting.idle() }
  return { port, handlers, changes, settle, read: () => handlers['operator-read']().journal,
    act: r => handlers['sitting-act'](null, drawn(handlers['operator-read']().journal, r)) }
}

test('a press in a quiz is taken only for a Voyage that is listed, open and read', async () => {
  const s = setup(), h = await host(s), act = r => h.handlers['quiz-act'](null, r)
  for (const r of [undefined, {}, { action: 'answer', voyage: 7 }, { action: 'answer', voyage: 'elsewhere', question: 've_1', pick: 0, words: '' }, { action: 'tell', voyage: '__proto__' }]) await assert.rejects(act(r), JSON.stringify(r))
  // One it does show, about a question that isn't a quiz's.
  await assert.rejects(act({ action: 'answer', voyage: h.read().voyage.slug, question: 've_none', pick: 0, words: '' }))
  await h.settle()
  assert.deepEqual(s.records(), [])
})

test('only a resolved decision, an acceptance and a return, field for field, are ever recorded', () => {
  const decision = { voyage: 'v', kind: 'decision', level: 'recorded', supersedes: 've_1',
    body: { question: 'Q?', status: 'resolved', resolution: 'Yes', source: sitting.SOURCE } }
  const acceptance = { voyage: 'v', kind: 'acceptance', level: 'recorded', body: { assignment: 've_2', accepted_by: 'owner', judgment: 'Good.' } }
  assert.equal(sitting.permitted(decision), decision)
  assert.equal(sitting.permitted(acceptance), acceptance)
  const back = { voyage: 'v', kind: 'return', level: 'recorded', body: { assignment: 've_2', handback: 've_3', reason: 'Tests are missing.' } }
  assert.equal(sitting.permitted(back), back)
  const refused = [
    { ...back, supersedes: 've_9' },
    { ...back, level: 'trusted' },
    { ...back, body: { ...back.body, reason: ' ' } },
    { ...back, body: { ...back.body, reason: 'x'.repeat(5000) } },
    { ...back, body: { ...back.body, handback: 've 3' } },
    { ...back, body: { assignment: 've_2', reason: 'No.' } },
    { ...back, body: { ...back.body, returned_by: 'owner' } },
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
  // The renderer names a target, the owner's words and which result was on the page, nothing else.
  assert.deepEqual(sitting.request({ action: 'answer', target: 've_1', answer: 'Yes' }), { action: 'answer', target: 've_1', answer: 'Yes' })
  assert.deepEqual(sitting.request({ action: 'return', target: 've_1', reason: 'No tests.', handback: 've_2' }), { action: 'return', target: 've_1', reason: 'No tests.', handback: 've_2' })
  // Accept and Send back always say which handback they were drawn for.
  for (const r of [{ action: 'return', target: 've_1', reason: 'no' }, { action: 'accept', target: 've_1', judgment: 'ok' }, { action: 'accept', target: 've_1', judgment: 'ok', handback: 've 2' }])
    assert.throws(() => sitting.request(r), /Refused/, JSON.stringify(r))
  for (const r of [{ action: 'return', target: 've_1', judgment: 'no' }, { action: 'return', target: 've_1', reason: '  ' },
    { action: 'return', target: 've_1', reason: 'x'.repeat(2001), handback: 've_2' }, { action: 'return', target: 've_1', reason: 'no', handback: 've 2' }, { action: 'answer', target: 've_1', answer: 'Yes', handback: 've_2' }, { action: 'return', target: 've_1', reason: 'no', handback: 've_2', assignment: 've_2' },
    { action: 'reject', target: 've_1', reason: 'no' }, { action: 'answer', target: 've_1', answer: 'Yes', kind: 'plan' },
    { action: 'accept', target: 've 1', judgment: 'ok' }, { action: 'answer', target: 've_1', answer: '' }, null, 'answer'])
    assert.throws(() => sitting.request(r), /Refused/, JSON.stringify(r))
})

test('an answer keeps the option chosen and the words with it', async () => {
  for (const [pick, answer, resolution] of [[1, 'after lunch', '\nafter lunch'], [1, '', ''], [null, 'Neither', '\nNeither']]) {
    const s = setup(), h = await host(s), options = h.read().decisions.find(d => d.entry === s.asked.id).options
    await assert.rejects(async () => h.act({ action: 'answer', target: s.asked.id, answer: 'x', pick: options.length }), /Refused/)
    await h.act({ action: 'answer', target: s.asked.id, answer, pick })
    await h.settle()
    assert.equal(s.records()[0].input.body.resolution, (pick === null ? '' : options[pick]) + resolution)
  }
  // Nothing to choose from, so nothing is said about a choice.
  const s = setup(), h = await host(s)
  await h.act({ action: 'answer', target: s.open.id, answer: ' Marlotte ', pick: null })
  // Already written as the record holds it, as the quiz sends it.
  await h.act({ action: 'answer', target: s.asked.id, answer: '\nNeither' })
  await h.settle()
  assert.deepEqual(s.records().map(r => r.input.body.resolution).sort(), ['\nNeither', 'Marlotte'])
  for (const r of [{ answer: '', pick: null }, { answer: ' ', pick: 0 }, { answer: 'x', pick: -1 }, { answer: 'x', pick: '0' }, { answer: 'x', pick: 1.5 }, { answer: '' }])
    assert.throws(() => sitting.request({ action: 'answer', target: 've_1', ...r }), /Refused/, JSON.stringify(r))
  assert.throws(() => sitting.request({ action: 'accept', target: 've_1', judgment: 'ok', pick: 0 }), /Refused/)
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
  const html = pages(v)
  assert.match(html, /<strong>Recorded\.<\/strong>/)
  assert.doesNotMatch(html, /Read only|[Vv]erified by you|[Ss]tarted|[Ss]topped/)
  // The answered card keeps its shape: the question, its source line and the options in
  // place, the chosen one checked; only the words and the button gave way to the outcome.
  const card = html.match(new RegExp(`<article data-decision="${s.asked.id}" data-sitting-card[^>]*>[\\s\\S]*?</article>`))[0]
  assert.match(card, /<h2 id="q-[^"]+" tabindex="-1">Publish a Nightly tonight\?<\/h2>.*data-source>.*<fieldset aria-labelledby="q-[^"]+" disabled>.*value="Wait for review" checked.*data-sitting-state="recorded"/s)
  assert.doesNotMatch(card, /<textarea|<button|<ul>|data-said/)
  assert.match(journalStatus(v), /^Last recorded /)
})

// A quit drains the journal before its last look at the crew, and may then ask
// again or be cancelled, so the drain must leave the journal working.
test('a quit\'s drain waits for a send under way and leaves the journal open', async () => {
  const s = setup()
  const h = await host(s)
  await h.act({ action: 'answer', target: s.asked.id, answer: 'Yes' })
  await h.port.idle()
  assert.equal(s.records().length, 1, 'The send under way finished')
  assert.equal(s.pending().actions[0].state, 'recorded')
  // Still open: a later answer is sent and recorded, and the view follows it.
  const from = h.changes.length
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.settle()
  assert.equal(s.records().length, 2)
  assert.equal(h.read().sitting[s.open.id].state, 'recorded')
  assert(h.changes.length > from, 'Changes are still announced')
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
  assert.match(pages(h.read()), /Checking whether it was recorded…/)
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
  // Recorded, and the journal shows the acceptance, so the card says so without repeating the words.
  const shown = pages(again.read())
  assert.match(shown, /<strong>Recorded\.<\/strong><\/p>/)
  assert.equal(shown.split('Meets the brief.').length - 1, 1, 'The owner\'s words once, from the journal')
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
  assert.match(pages(held), /Not recorded yet\.<\/strong> It will be sent when the connection is back\.<\/p>/)
  assert.doesNotMatch(pages(held), /data-sitting-state[^>]*>[^\n]*Engine/)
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
  data.entries['build-marlotte'].push(e('build-marlotte', 'decision', { question: s.asked.body.question, status: 'resolved', resolution: 'No', source: 'first mate' }, { supersedes: s.asked.id }))
  fs.writeFileSync(join(s.home, 'fixture.json'), JSON.stringify(data))
  await h.act({ action: 'answer', target: s.asked.id, answer: 'Yes' })
  await h.port.sitting.idle()
  assert.equal(s.records().length, 0)
  assert.equal(h.read().sitting[s.asked.id].state, 'stale')
  assert.match(pages(h.read()), /Not recorded\.<\/strong> This was already answered elsewhere\./)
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
  const html = pages(v)
  assert.match(html, /The Engine refused it, because it matched an earlier answer from this app\. Try again\./)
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
  assert.match(pages(handlers['operator-read']().journal), /Read only/)
  assert.doesNotMatch(pages(handlers['operator-read']().journal), /data-sitting=/)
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

// Six steps, each with a handback. The brief keeps only the newest five handbacks.
function crowded(s) {
  const data = JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8'))
  const v = 'build-marlotte', journal = data.entries[v], brief = data.briefs[v]
  const plan = journal.find(x => x.kind === 'plan')
  const assigned = []
  for (let i = 1; i <= 6; i++) {
    plan.body.steps.push({ id: 's' + i, title: 'Step ' + i, status: 'running' })
    const a = e(v, 'assignment', { step: 's' + i, holder: { role: 'desktop-implementer' } })
    const b = e(v, 'handback', { assignment: a.id, outcome: 'Done ' + i, commits: [], claims: [] }, { caller: 'agent:desktop-implementer' })
    journal.push(a, b)
    assigned.push(a)
    brief.assignments.push({ entry: a.id, step: 's' + i, holder: a.body.holder, level: 'recorded', last_kind: 'handback', last_recorded_at: at })
    brief.handbacks.push({ entry: b.id, assignment: a.id, outcome: 'Done ' + i })
  }
  brief.plan.steps = plan.body.steps
  brief.omitted.handbacks = brief.handbacks.length - 5
  brief.handbacks = brief.handbacks.slice(-5)
  fs.writeFileSync(join(s.home, 'fixture.json'), JSON.stringify(data))
  return assigned
}

test('an older handback the brief no longer lists can still be accepted', async () => {
  const s = setup()
  const [oldest] = crowded(s)
  const h = await host(s)
  const data = JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8'))
  assert(!data.briefs['build-marlotte'].handbacks.some(b => b.assignment === oldest.id), 'The brief left it out')
  await h.act({ action: 'accept', target: oldest.id, judgment: 'Meets the brief.' })
  await h.settle()
  assert.equal(s.records().length, 1)
  assert.equal(s.records()[0].input.body.assignment, oldest.id)
  assert.equal(h.read().sitting[oldest.id].state, 'recorded')
  // A crew member's word that they accepted it doesn't take their own accept away.
  const again = setup()
  const [first] = crowded(again)
  const h2 = await host(again)
  const d2 = JSON.parse(fs.readFileSync(join(again.home, 'fixture.json'), 'utf8'))
  d2.entries['build-marlotte'].push(e('build-marlotte', 'acceptance', { assignment: first.id, accepted_by: 'owner', judgment: 'Elsewhere.' }))
  fs.writeFileSync(join(again.home, 'fixture.json'), JSON.stringify(d2))
  await h2.act({ action: 'accept', target: first.id, judgment: 'Meets the brief.' })
  await h2.port.sitting.idle()
  assert.equal(again.records().length, 1)
  assert.equal(h2.read().sitting[first.id].state, 'recorded')
})

test('an earlier handback of a step assigned again is history, and a press on it sends nothing', async () => {
  for (const action of ['accept', 'return']) {
    const s = setup(), file = join(s.home, 'fixture.json'), v = 'build-marlotte'
    const [a] = crowded(s)
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    const b = e(v, 'assignment', { step: 's1', holder: { role: 'desktop-implementer' } })
    data.entries[v].push(b)
    // The Engine lists the newest open assignment first.
    data.briefs[v].assignments.unshift({ entry: b.id, step: 's1', holder: b.body.holder, level: 'recorded', last_kind: 'assignment', last_recorded_at: at })
    fs.writeFileSync(file, JSON.stringify(data))
    const h = await host(s), step = () => h.read().steps.find(x => x.id === 's1')
    assert.equal(step().assignment.entry, b.id)
    const words = action === 'accept' ? { judgment: 'Meets the brief.' } : { reason: 'Redo it.' }
    // The newer assignment has nothing handed back, so nothing to answer.
    await assert.rejects(async () => h.act({ action, target: b.id, ...words }), /Refused/)
    await assert.rejects(async () => h.act({ action, target: a.id, ...words }), /Refused/)
    await h.settle()
    assert.deepEqual(s.records(), [])
    assert.deepEqual(h.read().sitting, {})
    assert.equal(step().assignment.entry, b.id)
    assert.equal(step().assignment.accepted, undefined)
  }
})

test('a long question and a full answer fit: the copied question is cut, the answer never', async () => {
  const s = setup()
  const data = JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8'))
  const long = 'Should the desktop record this? '.repeat(125).trim()
  assert(Buffer.byteLength(long) > 3900)
  data.entries['build-marlotte'].find(x => x.id === s.open.id).body.question = long
  fs.writeFileSync(join(s.home, 'fixture.json'), JSON.stringify(data))
  const h = await host(s)
  const answer = 'é'.repeat(1000)
  assert.equal(Buffer.byteLength(answer), 2000)
  await h.act({ action: 'answer', target: s.open.id, answer })
  await h.settle()
  const [record] = s.records()
  assert(record, 'Recorded, not dropped')
  assert.equal(record.input.body.resolution, answer)
  assert(Buffer.byteLength(JSON.stringify(record.input)) <= 4096)
  assert.match(record.input.body.question, /^Should the desktop record this\?.*…$/s)
  assert.equal(record.input.supersedes, s.open.id, 'The whole question is still named by the entry it answers')
  assert.equal(h.read().sitting[s.open.id].state, 'recorded')
  // Words that can't fit even beside a short question are refused before anything is
  // written down or sent, and said to the renderer, which keeps the form.
  const escaped = '\u0001'.repeat(1000)
  assert.equal(Buffer.byteLength(escaped), 1000)
  const t = setup()
  const h2 = await host(t)
  assert.equal(await h2.act({ action: 'answer', target: t.open.id, answer: escaped }), 'too-long')
  assert.equal(await h2.act({ action: 'accept', target: t.assigned.id, judgment: '"'.repeat(1990) + '\u0001'.repeat(10) }), 'too-long')
  assert.equal(await h2.act({ action: 'accept', target: t.assigned.id, judgment: '"'.repeat(1900) + '\u0001'.repeat(10) }), true, 'An escaped judgment within the input is sent')
  await h2.settle()
  assert.equal(t.records().length, 1)
  assert.equal(t.records()[0].input.kind, 'acceptance')
  assert.equal(h2.read().sitting[t.open.id], undefined)
  assert.throws(() => sitting.fit({ voyage: 'v', kind: 'acceptance', level: 'recorded', body: { assignment: 've_1', accepted_by: 'owner', judgment: '\u0001'.repeat(2000) } }), /Too long/)
  // The host keeps the renderer's limit on the owner's words.
  assert.throws(() => sitting.request({ action: 'answer', target: 've_1', answer: 'x'.repeat(2001) }), /Refused/)
})

test('a decision waiting on someone else is refused in the host', async () => {
  const s = setup()
  const data = JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8'))
  const theirs = e('build-marlotte', 'decision', { question: 'Which crate owns it?', status: 'requested', waiting_on: 'first-mate' })
  data.entries['build-marlotte'].push(theirs)
  data.briefs['build-marlotte'].decisions.push({ entry: theirs.id, question: theirs.body.question, waiting_on: 'first-mate' })
  fs.writeFileSync(join(s.home, 'fixture.json'), JSON.stringify(data))
  const h = await host(s)
  assert(h.read().decisions.some(d => d.entry === theirs.id), 'Shown, under other open decisions')
  assert.doesNotMatch(pages(h.read()), new RegExp(`data-sitting="${theirs.id}"`), 'No form for it')
  await assert.rejects(async () => h.act({ action: 'answer', target: theirs.id, answer: 'Engine' }), /Refused/)
  await h.port.sitting.idle()
  assert.equal(s.records().length, 0)
  assert.equal(s.pending().actions.length, 0, 'Nothing written down')
})

test('a journal that can\'t be checked holds the answer as unchecked, not unreachable', async () => {
  const s = setup()
  const h = await host(s)
  s.mode('entries-bad')
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.port.sitting.idle()
  assert.equal(s.records().length, 0)
  assert.equal(h.read().sitting[s.open.id].state, 'unchecked')
  assert.match(pages(h.read()), /Not recorded yet\.<\/strong> Couldn’t check that it’s still open\. It will be tried again\./)
  s.mode('')
  await h.settle()
  assert.equal(s.records().length, 1)
  assert.equal(h.read().sitting[s.open.id].state, 'recorded')
})

// Each form and option group is named by its question, each acceptance by its step.
function names(html) {
  const ids = new Map([...html.matchAll(/<(\w+) id="([^"]+)"[^>]*>([^<]*)</g)].map(m => [m[2], m[3]]))
  return [...html.matchAll(/<(form|fieldset)\b([^>]*)>/g)].map(([, tag, attrs]) => {
    const by = attrs.match(/aria-labelledby="([^"]+)"/)?.[1], label = attrs.match(/aria-label="([^"]+)"/)?.[1]
    return { tag, name: by ? ids.get(by) : label }
  })
}

test('every answer form and option group is named by its question, and each Accept by its step', async () => {
  const s = setup(), file = join(s.home, 'fixture.json'), data = JSON.parse(fs.readFileSync(file, 'utf8'))
  // A choice the engineer asks for: one First mate asks for is answered in the quiz.
  data.entries['build-marlotte'].find(x => x.id === s.asked.id).caller = 'agent:engineer'
  fs.writeFileSync(file, JSON.stringify(data))
  const h = await host(s)
  const v = h.read()
  const html = pages(v)
  const forms = names(html)
  // Decisions are answered on their Sitting card only; the overview's Open leads there.
  assert.deepEqual(forms, [
    { tag: 'form', name: 'Publish a Nightly tonight?' },
    { tag: 'fieldset', name: 'Publish a Nightly tonight?' },
    { tag: 'form', name: 'Which name for the home?' },
    { tag: 'form', name: 'Accept or send back the work for Decide in the desktop' },
  ])
  for (const page of pages(v).split(/(?=<section class="journey")/)) {
    const named = names(page).filter(f => f.tag === 'form').map(f => f.name)
    assert.equal(new Set(named).size, named.length, 'No two forms on a page share a name')
  }
  // Accept follows the handback, in the step's evidence, shown without a disclosure.
  assert.match(html, /<section data-evidence="[^"]+" aria-labelledby="[^"]+">.*<h2[^>]*>[^<]*’s result<\/h2>.*data-outcome>Sitting built\.<\/p>.*<div data-accept=.*<button[^>]*data-sitting-action="accept">Accept<\/button>.*<button[^>]*data-sitting-action="return">Send back<\/button>.*<\/section>/s)
  // Accept takes no words. Send back's box is there when it is pressed.
  assert.match(html, /<div data-send-back hidden>\s*<label for="accept-[^"]+-text">What should change\?<\/label>/)
  assert.match(html, /<div data-sitting-actions data-judge>\s*<button[^>]*data-sitting-action="accept">Accept<\/button>\s*<button[^>]*data-return-open[^>]*>Send back<\/button>\s*<\/div>/)
})

test('Needs you lists the handback waiting for an answer, pointing at its step, until it is answered', async () => {
  const s = setup()
  const h = await host(s)
  const waiting = () => pages(h.read()).match(/<section data-waiting[^>]*>.*?<\/section>/s)[0]
  const row = id => new RegExp(`<li data-need="${id}"><span data-diamond><svg[^>]*>.*?<\\/svg></span>\\s*<div><p id="need-${id}">Review step 1, Decide in the desktop</p></div>\\s*<button type="button" id="open-${id}" data-open-handback="${id}"[^>]*>Open</button>`, 's')
  assert.match(waiting(), row(s.assigned.id))
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.act({ action: 'answer', target: s.asked.id, answer: 'Yes' })
  await h.settle()
  assert.doesNotMatch(waiting(), /Nothing needs you/, 'Not "Nothing needs you" while a handback waits')
  await h.act({ action: 'accept', target: s.assigned.id, judgment: 'Meets the brief.' })
  await h.settle()
  assert.doesNotMatch(waiting(), /Review step 1/, 'Answered, it no longer waits')
})

test('a handback the owner pressed for stays under Needs you with how it stands until it is recorded, as an answer does', async () => {
  const s = setup()
  const h = await host(s)
  const waiting = () => pages(h.read()).match(/<section data-waiting[^>]*>.*?<\/section>/s)[0]
  s.mode('record-down')
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.act({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' })
  await h.port.sitting.idle()
  assert.equal(h.read().sitting[s.assigned.id].state, 'held')
  assert.match(waiting(), /<ul data-settled>.*<li>Review step 1, Decide in the desktop <span>· Not recorded yet<\/span><\/li>/s)
  assert.doesNotMatch(waiting(), new RegExp(`data-need="${s.assigned.id}"`), 'Pressed, it is no longer offered')
  assert.match(waiting(), /<li>Which name for the home\? <span>· Not recorded yet<\/span><\/li>/, 'A held answer stays listed with its state too')
  s.mode('')
  await h.settle()
  assert.equal(h.read().sitting[s.assigned.id].state, 'recorded')
  assert.doesNotMatch(waiting(), /Review step 1/, 'Recorded, it no longer waits')
})

test('the handback under Needs you says how a pending accept, an unknown or an unchecked press stands', async t => {
  const line = (h, s) => pages(h.read()).match(/<section data-waiting[^>]*>.*?<\/section>/s)[0]
    .match(/<ul data-settled>.*?<li>Review step 1, Decide in the desktop (.*?)<\/li>/s)?.[1]
  { // An accept held for the connection is not recorded yet.
    const s = setup(), h = await host(s)
    s.mode('record-down'); t.after(() => s.mode(''))
    await h.act({ action: 'accept', target: s.assigned.id, judgment: 'Meets the brief.' })
    await h.port.sitting.idle()
    assert.equal(h.read().sitting[s.assigned.id].state, 'held')
    assert.equal(line(h, s), '<span>· Not recorded yet</span>') }
  { // Sent with no reply, it is being checked.
    const s = setup(), h = await host(s)
    s.mode('lost'); t.after(() => s.mode(''))
    await h.act({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' })
    await h.port.sitting.idle()
    assert.equal(h.read().sitting[s.assigned.id].state, 'unknown')
    assert.equal(line(h, s), '<span>· Checking whether it was recorded…</span>') }
  { // Left unchecked for good, it is not recorded, with no "yet".
    const s = setup(), h = await host(s)
    s.mode('long'); t.after(() => s.mode(''))
    await h.act({ action: 'accept', target: s.assigned.id, judgment: 'Meets the brief.' })
    await h.port.sitting.idle()
    const p = h.read().sitting[s.assigned.id]
    assert.equal(p.state, 'unchecked'); assert.equal(p.final, true)
    assert.equal(line(h, s), '<span>· Not recorded</span>') }
})

test('read only, a handback the Engine shows waiting is listed and counted, as questions are, with nothing to press', async () => {
  const { journalWaiting } = require(join(out, 'components/journal.js'))
  const s = setup()
  const handlers = {}
  const port = await journal.open({ buildPlan: { journal: { ...s.binding, state: undefined } } }, (name, fn) => { handlers[name] = fn }, () => {}, { poll: 3600e3 })
  after(() => port.close())
  const v = handlers['operator-read']().journal
  assert.equal(v.sitting, undefined)
  const html = pages(v)
  assert.match(html, /<li data-need="[^"]+"><span data-diamond><svg[^>]*>.*?<\/svg><\/span>\s*<div><p id="need-[^"]+">Review step 1, Decide in the desktop<\/p><\/div>\s*<button type="button" id="open-[^"]+" data-open-handback=/s)
  // The only buttons open a view or choose a decision to read; none records.
  // Discuss only drafts, More folds what is shown, and Clear filters the plan.
  assert.doesNotMatch(html, /<button(?! type="button" (?:data-open-(?:step|sitting)=|data-choose=|data-plan-clear |id="sitting-fold"|id="talk-[^"]+" data-talk="(?:discuss|more)"|id="open-[^"]+" data-open-(?:sitting|handback)=))|data-sitting=|data-asserted|<form/)
  // Nothing here can be answered, so nothing claims to wait on the owner; the count is under its own heading.
  assert.equal(journalWaiting(v), '')
  assert.match(html, /<h2 id="journal-waiting"><span>Pending work<\/span><span data-count>3<\/span><\/h2>/)
  assert.equal(journalWaiting({ ...v, sitting: {} }), '2 questions and 1 review wait on you in Build Marlotte')
})

test('the recommended option is marked when the recommendation names it', async () => {
  const s = setup()
  const data = JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8'))
  // Asked by the engineer: a choice First mate asks for is on the quiz's line instead of in Needs you.
  const asked = data.entries['build-marlotte'].find(x => x.id === s.asked.id)
  asked.caller = 'agent:engineer'
  asked.body.recommendation = 'Wait for review'
  data.entries['build-marlotte'].find(x => x.id === s.open.id).body.recommendation = 'Something new'
  fs.writeFileSync(join(s.home, 'fixture.json'), JSON.stringify(data))
  const h = await host(s)
  const v = h.read()
  const html = pages(v)
  const card = sittingHTML(v, s.asked.id)
  assert.match(card, /value="Wait for review" data-draft> <span>Wait for review <span data-recommended>Recommended<\/span>/)
  assert.doesNotMatch(card, /Recommended: Wait for review/, 'Said on the option, not again as a line')
  assert.match(sittingHTML(v, s.open.id), /<p data-recommendation>Recommended: Something new<\/p>/, 'Kept as a line when it names no option')
  // The overview's Needs you row has no options to mark, so it says the recommendation on its line.
  assert.match(journalHTML(v), new RegExp(`<p id="need-${s.asked.id}">Publish a Nightly tonight\\?</p><p class="journey-note">Recommended: Wait for review</p>`))
  // Marked once, on its Sitting card.
  assert.equal(html.match(/data-recommended>/g).length, 1)
  for (const page of html.split(/(?=<section class="journey")/)) assert.ok((page.match(/data-recommended>/g) ?? []).length <= 1)
})

test('a decision that says more is shown by its first line, with the rest under it', async () => {
  const s = setup(), file = join(s.home, 'fixture.json'), data = JSON.parse(fs.readFileSync(file, 'utf8'))
  const asked = data.entries['build-marlotte'].find(x => x.id === s.asked.id)
  asked.caller = 'agent:engineer'
  Object.assign(asked.body, { question: 'Publish tonight?\nIt is the last night before the break.', options: ['Publish\nPeople get it by morning.', 'Wait for review'], recommendation: 'Publish\nThe checks passed.' })
  fs.writeFileSync(file, JSON.stringify(data))
  const h = await host(s), v = h.read(), card = sittingHTML(v, s.asked.id)
  assert.match(card, /<h2 [^>]*>Publish tonight\?<\/h2><p data-about>It is the last night before the break\.<\/p>/)
  assert.match(card, /value="Publish" data-draft> <span>Publish <span data-recommended>Recommended<\/span><small data-about>People get it by morning\.<\/small>/)
  assert.match(card, /<strong>Why it’s recommended:<\/strong> The checks passed\./)
  assert.match(journalHTML(v), new RegExp(`<p id="need-${s.asked.id}">Publish tonight\\?</p>`))
  for (const html of [pages(v), card]) assert.doesNotMatch(html, /(tonight\?|Publish)\s+(It is the last|People get|The checks)/, 'never run together')
})

test('every call is pinned to the version this host knows, and a second supersede refused by the Engine reads as stale', async () => {
  const s = setup()
  const h = await host(s)
  s.mode('superseded')
  await h.act({ action: 'answer', target: s.asked.id, answer: 'Yes' })
  await h.port.sitting.idle()
  assert.equal(h.read().sitting[s.asked.id].state, 'stale')
  assert.match(pages(h.read()), /Not recorded\.<\/strong> This was already answered elsewhere\./)
  assert.doesNotMatch(pages(h.read()), new RegExp(`data-sitting="${s.asked.id}"`), 'Not offered again')
  s.mode('')
  const calls = s.calls()
  assert(calls.length > 3)
  // Records and entries at v2, which know returns; the list and brief at v1.
  const pin = { 'voyage.record': '2', 'voyage.entries': '2', 'voyage.list': '1', 'voyage.brief': '1' }
  for (const c of calls) assert.equal(c.argv[c.argv.indexOf('--op-version') + 1], pin[c.op], c.op)
  assert(calls.every(c => c.argv.includes('--op-version')))
})

test('a record answered under a version it was not asked for is not believed: recorded stays unknown until its key is looked up', async t => {
  const s = setup()
  const h = await host(s)
  t.after(() => h.port.close())
  s.mode('record-other')
  await h.act({ action: 'answer', target: s.asked.id, answer: 'Yes' })
  await h.port.sitting.idle()
  assert.equal(s.records().length, 1, 'Sent once')
  assert.equal(h.read().sitting[s.asked.id].state, 'unknown', 'The reply is not taken as recorded')
  assert.doesNotMatch(pages(h.read()), /<strong>Recorded\.<\/strong>/)
  // A refusal under another version isn't believed either: no reason from it is shown.
  s.mode('refuse-other')
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.port.sitting.idle()
  assert.equal(h.read().sitting[s.open.id].state, 'unknown')
  assert.doesNotMatch(pages(h.read()), /refused|idempotency key reused/)
  // Under its own version again, each is looked up by its key: the one the Engine kept is recorded, once.
  s.mode('')
  await h.settle()
  assert.equal(s.records().length, 3, 'The refused one goes again, the recorded one does not')
  assert.equal(h.read().sitting[s.asked.id].state, 'recorded')
  assert.equal(h.read().sitting[s.open.id].state, 'recorded')
  assert.equal(new Set(s.records().filter(r => r.input.supersedes === s.asked.id).map(r => r.key)).size, 1)
})

test('a journal too long to read whole leaves the answer unchecked for good, and it is not tried again', async t => {
  const s = setup()
  const h = await host(s)
  t.after(() => h.port.close())
  s.mode('long')
  t.after(() => s.mode(''))
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.port.sitting.idle()
  assert.equal(s.records().length, 0)
  const p = h.read().sitting[s.open.id]
  assert.equal(p.state, 'unchecked')
  assert.equal(p.final, true)
  const html = pages(h.read())
  assert.match(html, /data-final role="status"[^>]*><strong>Not recorded\.<\/strong> The journal is too long to check that it’s still open\. Copy your answer and give it to the crew another way\./)
  assert.doesNotMatch(html, /tried again/)
  // Read until the limit, then stopped.
  const reads = s.calls().filter(c => c.op === 'voyage.entries' && c.input.key === undefined).length
  assert(reads >= 10, 'Paged to the limit: ' + reads)
  const before = s.calls().length
  await h.port.sitting.resume()
  await h.port.sitting.resume()
  assert.equal(s.calls().length, before, 'resume reads nothing for it')
  assert.equal(s.pending().actions[0].final, true, 'Kept as final across a restart')
})

test('a decision handed to someone else after it was shown is checked against the journal and records nothing', async t => {
  const s = setup()
  const h = await host(s)
  t.after(() => h.port.close())
  assert(h.read().decisions.some(d => d.entry === s.open.id && d.waiting === 'owner'), 'Shown as waiting on the owner')
  // Now waiting on First mate, in the journal; the view the press came from is older.
  const data = JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8'))
  data.entries['build-marlotte'].find(x => x.id === s.open.id).body.waiting_on = 'first-mate'
  fs.writeFileSync(join(s.home, 'fixture.json'), JSON.stringify(data))
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.port.sitting.idle()
  assert.equal(s.records().length, 0)
  assert.equal(h.read().sitting[s.open.id].state, 'stale')
})

test('a refused answer shows its choice once, still chosen, with the Engine\'s reason', async t => {
  const s = setup()
  const h = await host(s)
  t.after(() => h.port.close())
  s.mode('refuse')
  t.after(() => s.mode(''))
  await h.act({ action: 'answer', target: s.asked.id, answer: 'Wait for review' })
  await h.port.sitting.idle()
  const html = pages(h.read())
  const card = html.match(new RegExp(`<article data-decision="${s.asked.id}" data-sitting-card[^>]*>[\\s\\S]*?</article>`))[0]
  assert.match(card, /value="Wait for review" data-draft checked>/)
  assert.match(card, /The Engine refused it, because it matched an earlier answer from this app\. Try again\./)
  assert.doesNotMatch(card, /data-said/, 'Not quoted again under the checked option')
  assert.equal(card.match(/Wait for review/g).length, 2, 'The option, by its value and its label, and nowhere else')
})

test('a refusal shows a reason only for a code this screen can meet, in plain words', () => {
  const view = reason => ({ state: 'ready', read: '2026-12-17T00:00:00Z', voyage: { slug: 'v', title: 'V', status: 'open', recorded: '2026-12-17T00:00:00Z' },
    decisions: [{ entry: 've_x', question: 'Ship it?', options: [], waiting: 'owner', level: 'recorded' }], decided: [], steps: [], omitted: 0, partial: false,
    sitting: { ve_x: { state: 'refused', kind: 'decision', question: 'Ship it?', said: 'Fine', ...(reason ? { reason } : {}) } } })
  const line = reason => pages(view(reason)).match(/<p data-sitting-state="refused"[^>]*>([\s\S]*?)<\/p>/)[1]
  for (const [code, words] of [
    ['idempotency_key_reused', 'because it matched an earlier answer from this app. Try again.'],
    ['not_found', 'because this Voyage or question is no longer in the journal.'],
    ['forbidden', 'because this app isn’t allowed to record answers here.'],
    ['too_large', 'because the answer is too long. Shorten it and try again.'],
  ]) assert.equal(line(code), '<strong>Not recorded.</strong> The Engine refused it, ' + words)
  for (const code of [undefined, 'bad_input', 'supervised_is_engine_only', 'provider_store', 'internal', 'something_new', '<b>x</b>'])
    assert.equal(line(code), '<strong>Not recorded.</strong> The Engine refused it. Try again if you still mean it.', String(code))
})

test('a long answer is quoted in its first lines, the rest behind one press', async t => {
  const s = setup()
  const h = await host(s)
  t.after(() => h.port.close())
  const words = 'The desktop should say so. '.repeat(40).trim()
  await h.act({ action: 'answer', target: s.open.id, answer: words })
  await h.settle()
  const html = pages(h.read())
  assert.match(html, new RegExp(`<details data-said data-evidence="said-${s.open.id}"><summary><span>“The desktop`))
  assert.match(html, /<span data-more>Show all<\/span><span data-less>Show less<\/span><\/summary><\/details>/)
  // A short one stays a line.
  const t2 = setup()
  const h2 = await host(t2)
  t.after(() => h2.port.close())
  await h2.act({ action: 'answer', target: t2.open.id, answer: 'Marlotte' })
  await h2.settle()
  assert.match(pages(h2.read()), /<p data-said>“Marlotte”<\/p>/)
})

test('Home says how many questions and handbacks wait on the owner in the Voyage shown, and nothing when none do', async t => {
  const { journalWaiting } = require(join(out, 'components/journal.js'))
  const s = setup()
  const h = await host(s)
  t.after(() => h.port.close())
  assert.equal(journalWaiting(h.read()), '2 questions and 1 review wait on you in Build Marlotte')
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.settle()
  assert.equal(journalWaiting(h.read()), '1 question and 1 review wait on you in Build Marlotte')
  await h.act({ action: 'answer', target: s.asked.id, answer: 'Yes' })
  await h.settle()
  assert.equal(journalWaiting(h.read()), '1 review waits on you in Build Marlotte')
  await h.act({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' })
  await h.settle()
  assert.equal(journalWaiting(h.read()), '')
  for (const v of [null, { state: 'empty' }, { state: 'unreachable' }, { state: 'unavailable' }]) assert.equal(journalWaiting(v), '')
})

// Send back: the accept path, field for field, for the handback shown.
const back = s => s.data.entries['build-marlotte'].find(x => x.kind === 'handback').id
const edit = (s, fn) => {
  const data = JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8'))
  fn(data, data.entries['build-marlotte'])
  fs.writeFileSync(join(s.home, 'fixture.json'), JSON.stringify(data))
}

test('a send-back is written down with its key, recorded once as the owner, and starts nothing', async () => {
  const s = setup()
  const h = await host(s)
  assert.equal(h.read().steps.find(x => x.assignment)?.assignment.handback.entry, back(s), 'The view names the handback shown')
  await Promise.all([h.act({ action: 'return', target: s.assigned.id, reason: ' Tests are missing. ' }),
    h.act({ action: 'return', target: s.assigned.id, reason: 'Again' }), h.act({ action: 'accept', target: s.assigned.id, judgment: 'Fine.' })])
  await h.settle()
  assert.equal(s.records().length, 1, 'One action per assignment: Accept and Send back share it')
  const [record] = s.records()
  assert.equal(record.caller, 'person:owner')
  assert.match(record.key, /^desktop-[0-9a-f-]{36}$/)
  assert(record.pending.includes(record.key), 'The key was on disk before the CLI ran')
  assert.deepEqual(record.input, { voyage: 'build-marlotte', kind: 'return', level: 'recorded',
    body: { assignment: s.assigned.id, handback: back(s), reason: 'Tests are missing.' } })
  assert.equal(record.argv[record.argv.indexOf('--op-version') + 1], '2')
  const v = h.read()
  assert.equal(v.sitting[s.assigned.id].state, 'recorded')
  const a = v.steps.find(x => x.assignment).assignment
  assert.equal(a.handback.returned.reason, 'Tests are missing.', 'Read back from the journal at entries v2')
  assert.equal(a.accepted, undefined)
  const html = pages(v)
  assert.match(html, /<strong>Recorded\.<\/strong><\/p>/)
  assert.match(html, /You sent it back[^<]*<\/small><p data-outcome>Tests are missing\.<\/p>/)
  assert.equal(html.split('Tests are missing.').length - 1, 1, 'The reason once, from the journal')
  // Sent back is no longer waiting to be verified, nor on the owner.
  assert.match(html, /<p data-verification data-problem="returned"><span>Sent back<\/span><\/p>/)
  assert.doesNotMatch(html, /data-waiting-handback/)
  assert.doesNotMatch(html, /data-sitting-action="(accept|return)"/, 'Neither is offered again for this handback')
  // In the words shown, never a claim the work was redone, nor an internal code.
  assert.doesNotMatch(html.replace(/<[^>]*>/g, ''), /[Rr]edone|[Rr]estarted|[Ss]tarted again|[Rr]eassigned|[Vv]erified by you|ve_\w|already_|bad_input/)
  // Once sent back, accepting that handback is stale, checked against the journal.
  await h.act({ action: 'accept', target: s.assigned.id, judgment: 'Fine.' })
  await h.settle()
  assert.equal(s.records().length, 1)
})

test('accepting a handback already sent back elsewhere records nothing', async () => {
  const s = setup()
  const h = await host(s)
  assert.equal(h.read().voyages[0].finished.length, 1)
  edit(s, (_, all) => all.push(e('build-marlotte', 'return', { assignment: s.assigned.id, handback: back(s), reason: 'Elsewhere.' })))
  await h.act({ action: 'accept', target: s.assigned.id, judgment: 'Fine.' })
  await h.port.sitting.idle()
  assert.equal(s.records().length, 0)
  assert.equal(h.read().sitting[s.assigned.id].state, 'stale')
  assert.match(pages(h.read()), /Not recorded\.<\/strong> This was already accepted or sent back, or is no longer open\./)
  await h.settle()
  assert.equal(h.read().voyages[0].finished, undefined, 'and Home no longer asks for it')
})

test('through the host, Home names the Voyages it couldn’t check, and one accepted isn’t once its newer work can’t be read', async () => {
  const s = setup(), names = ['a', 'b', 'c', 'd'], every = ['build-marlotte', ...names]
  edit(s, d => {
    for (const v of names) {
      const given = e(v, 'assignment', { step: 's', holder: { role: 'engineer' } })
      d.entries[v] = [e(v, 'plan', { revision: 1, steps: [{ id: 's', title: 'Build ' + v, status: 'running' }] }), given]
      d.voyages.push({ voyage: v, scope: 'ship', title: 'Voyage ' + v, status: 'open', level: 'recorded', entries: 2, through: n, last_recorded_at: at })
    }
    for (const v of [d.voyages[1], d.briefs['second-voyage'].voyage]) v.status = 'open'
  })
  const first = await host(s)
  await first.act({ action: 'accept', target: s.assigned.id, judgment: 'Fine.' }); await first.settle(); first.port.close()
  // The next time it opens on another Voyage.
  const h = await host({ ...s, binding: { ...s.binding, voyage: 'second-voyage' } }), { homeHTML } = require(join(out, 'components/journal.js'))
  const row = slug => h.read().voyages.find(v => v.slug === slug), until = async (what, holds) => { for (let i = 0; !holds(); i++) { assert(i < 600, what + JSON.stringify(h.read().voyages)); await new Promise(r => setTimeout(r, 25)) } }
  await until('each is read', () => every.every(v => row(v) && !row(v).unread) && row('build-marlotte').accepted)
  assert(!('through' in row('a')), 'the list itself doesn’t say how far a journal goes')
  // Each gets a result that can't be read.
  edit(s, d => {
    d.fail = every
    for (const v of every) { d.entries[v].push(e(v, 'handback', { assignment: d.entries[v].find(x => x.kind === 'assignment').id, outcome: 'Built.', commits: [], claims: [] }, { caller: 'agent:engineer' })); d.voyages.find(x => x.voyage === v).through = n }
  })
  await h.port.refresh()
  await until('each is said', () => every.every(v => row(v).unread === 'failed'))
  assert(!row('build-marlotte').accepted)
  assert.match(homeHTML(h.read()), /couldn’t check 5 other Voyages for finished work/)
  edit(s, d => { d.fail = ['b', 'c'] })
  await h.port.refresh()
  await until('the rest are back', () => ['a', 'd'].every(v => row(v).finished) && row('build-marlotte').changed)
  assert.match(homeHTML(h.read()), /couldn’t check “Voyage b” and “Voyage c” for finished work/)
})

test('a send-back is stale when the work was accepted, sent back, or handed back again since it was shown', async () => {
  for (const [why, change] of [
    ['accepted', (s, all) => all.push(e('build-marlotte', 'acceptance', { assignment: s.assigned.id, accepted_by: 'owner', judgment: 'Elsewhere.' }))],
    ['sent back', (s, all) => all.push(e('build-marlotte', 'return', { assignment: s.assigned.id, handback: back(s), reason: 'Elsewhere.' }))],
    ['corrected', (s, all) => all.push(e('build-marlotte', 'handback', { assignment: s.assigned.id, outcome: 'Fixed.', commits: [], claims: [] }, { supersedes: back(s) }))],
    ['handed back again', (s, all) => all.push(e('build-marlotte', 'handback', { assignment: s.assigned.id, outcome: 'Second try.', commits: [], claims: [] }))],
  ]) {
    const s = setup()
    const h = await host(s)
    edit(s, (_, all) => change(s, all))
    await h.act({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' })
    await h.port.sitting.idle()
    assert.equal(s.records().length, 0, why)
    assert.equal(h.read().sitting[s.assigned.id].state, 'stale', why)
  }
})

test('the Engine refusing a send-back because it was accepted or its handback is gone reads as stale', async () => {
  // Changed between the host's check and the Engine's: only the Engine's refusal says so.
  for (const m of ['refuse-accepted', 'refuse-handback']) {
    const s = setup()
    const h = await host(s)
    s.mode(m)
    await h.act({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' })
    await h.port.sitting.idle()
    assert.equal(h.read().sitting[s.assigned.id].state, 'stale', m)
    assert.match(pages(h.read()), /Not recorded\.<\/strong> This was already accepted or sent back, or is no longer open\./)
    assert.doesNotMatch(pages(h.read()), /already_accepted|bad_input|body\.handback/)
  }
  // A bad_input naming any other field is the app's own fault: refused, with no reason shown.
  const s = setup()
  const h = await host(s)
  s.mode('refuse-field')
  await h.act({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' })
  await h.port.sitting.idle()
  assert.equal(h.read().sitting[s.assigned.id].state, 'refused')
  assert.match(pages(h.read()), /The Engine refused it\. Try again if you still mean it\./)
})

test('an unknown send-back is looked up by its key at entries v2, and not sent again', async () => {
  const s = setup()
  const h = await host(s)
  s.mode('lost')
  await h.act({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' })
  await h.port.sitting.idle()
  assert.equal(h.read().sitting[s.assigned.id].state, 'unknown')
  s.mode('')
  await h.settle()
  const lookup = s.calls().find(c => c.op === 'voyage.entries' && c.input.key)
  assert.equal(lookup.caller, 'person:owner')
  assert.equal(lookup.input.key, s.records()[0].key)
  assert.equal(lookup.argv[lookup.argv.indexOf('--op-version') + 1], '2', 'v1 leaves returns out, so a recorded one would be missed')
  assert.equal(s.records().length, 1, 'Found by its key, so not sent again')
  assert.equal(h.read().sitting[s.assigned.id].state, 'recorded')
})

test('a send-back made while the Engine is away is held, then recorded once', async () => {
  const s = setup()
  const h = await host(s)
  s.mode('record-down')
  await h.act({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' })
  await h.port.sitting.idle()
  assert.equal(h.read().sitting[s.assigned.id].state, 'held')
  assert.equal(s.pending().actions[0].state, 'held')
  s.mode('')
  await h.settle()
  // The first send never arrived; it is looked up by its key before it goes again, with the same key.
  assert.deepEqual(s.calls().filter(c => c.caller === 'person:owner').map(c => c.op), ['voyage.record', 'voyage.entries', 'voyage.record'])
  assert.equal(new Set(s.records().map(r => r.key)).size, 1)
  assert.equal(JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8')).recorded.length, 1, 'Recorded once')
  assert.equal(h.read().sitting[s.assigned.id].state, 'recorded')
})

test('a send-back with no reason is refused before anything is written', async () => {
  const s = setup()
  const h = await host(s)
  for (const reason of ['', '   '])
    await assert.rejects(async () => h.act({ action: 'return', target: s.assigned.id, reason }), /Refused/)
  await assert.rejects(async () => h.act({ action: 'return', target: s.asked.id, reason: 'No.' }), /Refused/, 'Not an assignment')
  await h.port.sitting.idle()
  assert.equal(s.records().length, 0)
  assert(!fs.existsSync(join(s.state, 'pending.json')) || s.pending().actions.length === 0)
})

test('after a send-back, a newer handback can be accepted or sent back again', async () => {
  const s = setup()
  const h = await host(s)
  await h.act({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' })
  await h.settle()
  edit(s, (_, all) => all.push(e('build-marlotte', 'handback', { assignment: s.assigned.id, outcome: 'Tests added.', commits: [], claims: [] })))
  await h.port.refresh()
  const html = pages(h.read())
  assert.match(html, /data-outcome>Tests added\.<\/p>/)
  assert.match(html, /data-sitting-action="return">Send back</, 'Offered again for the newer handback')
  assert.doesNotMatch(html, /Sent back: “Tests are missing\.”/, 'The earlier send-back is not shown as this one')
  await h.act({ action: 'accept', target: s.assigned.id, judgment: 'Meets the brief.' })
  await h.settle()
  assert.equal(s.records().length, 2)
  assert.equal(s.records()[1].input.kind, 'acceptance')
  assert.equal(h.read().sitting[s.assigned.id].state, 'recorded')
})

test('an accept or a send-back drawn for an earlier handback is refused as changed, and writes nothing down', async () => {
  const s = setup(), old = back(s), h = await host(s)
  edit(s, (_, all) => all.push(e('build-marlotte', 'handback', { assignment: s.assigned.id, outcome: 'Second try.', commits: [], claims: [] })))
  await h.port.refresh()
  const target = s.assigned.id, now = h.read().steps.find(x => x.assignment).assignment.handback.entry
  assert.notEqual(now, old)
  for (const r of [{ action: 'accept', judgment: 'Fine.' }, { action: 'return', reason: 'No tests.' }]) assert.equal(await h.act({ ...r, target, handback: old }), 'changed')
  await h.port.sitting.idle()
  assert.deepEqual([s.records().length, h.read().sitting[target]], [0, undefined])
  assert.equal(await h.act({ action: 'accept', target, judgment: 'Fine.', handback: now }), true)
})

test('a send-back held while a newer handback arrives ends stale, and says so with the owner\'s words', async () => {
  const s = setup()
  const h = await host(s)
  s.mode('record-down')
  await h.act({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' })
  await h.port.sitting.idle()
  assert.equal(h.read().sitting[s.assigned.id].state, 'held')
  // Not recorded yet, so the words aren't labelled as a send-back.
  assert.match(pages(h.read()), /<strong>Not recorded yet\.<\/strong>[^<]*<\/p>\s*<p data-said>“Tests are missing\.”<\/p>/)
  edit(s, (_, all) => all.push(e('build-marlotte', 'handback', { assignment: s.assigned.id, outcome: 'Second try.', commits: [], claims: [] })))
  s.mode('')
  await h.settle()
  assert.equal(JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8')).recorded.length, 0, 'Nothing recorded')
  assert.equal(h.read().sitting[s.assigned.id].state, 'stale')
  const html = pages(h.read())
  assert.match(html, /data-outcome>Second try\.<\/p>/)
  assert.match(html, /<strong>Not recorded\.<\/strong> A newer result arrived first\.<\/p>/)
  assert.match(html, /<p data-said>“Tests are missing\.”<\/p>/, 'The owner\'s reason is still shown, unlabelled')
  assert.doesNotMatch(html, /Sent back: /)
  assert.match(html, /<textarea id="accept-[^"]+-text" rows="2" data-draft><\/textarea>/, 'Not put back for a handback the owner never saw')
  assert.match(html, /data-sitting-action="return">Send back</, 'The newer handback can be answered')
  // Answering the newer handback records against it.
  await h.act({ action: 'return', target: s.assigned.id, reason: 'Still no tests.' })
  await h.settle()
  assert.equal(s.records().at(-1).input.body.handback, h.read().steps.find(x => x.assignment).assignment.handback.entry)
  assert.equal(h.read().sitting[s.assigned.id].state, 'recorded')
})

test('an accept held while a newer handback arrives ends stale, not recorded against work the owner never saw', async () => {
  const s = setup()
  const h = await host(s)
  s.mode('record-down')
  await h.act({ action: 'accept', target: s.assigned.id, judgment: 'Meets the brief.' })
  await h.port.sitting.idle()
  assert.equal(h.read().sitting[s.assigned.id].state, 'held')
  assert.equal(s.pending().actions[0].handback, back(s), 'The handback shown is kept with the action')
  assert.equal(s.pending().actions[0].input.body.handback, undefined, 'and stays out of the record')
  edit(s, (_, all) => all.push(e('build-marlotte', 'handback', { assignment: s.assigned.id, outcome: 'Second try.', commits: [], claims: [] })))
  s.mode('')
  await h.settle()
  assert.equal(JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8')).recorded.length, 0, 'No acceptance recorded')
  assert.equal(h.read().sitting[s.assigned.id].state, 'stale')
  const html = pages(h.read())
  assert.match(html, /<strong>Not recorded\.<\/strong> A newer result arrived first\.<\/p>/)
  assert.match(html, /<p data-said>“Meets the brief\.”<\/p>/)
  assert.doesNotMatch(html, /Accepted: /)
  assert.match(html, /data-sitting-action="accept">Accept</, 'The newer handback can be accepted')
})

test('an accept or send-back held while its step is given out again ends stale, and says why with the owner’s words', async () => {
  for (const [action, words] of [['accept', { judgment: 'Meets the brief.' }], ['return', { reason: 'Meets the brief.' }]]) {
    const s = setup(), h = await host(s)
    s.mode('record-down')
    await h.act({ action, target: s.assigned.id, ...words })
    await h.port.sitting.idle()
    assert.equal(h.read().sitting[s.assigned.id].state, 'held')
    edit(s, (_, all) => all.push(e('build-marlotte', 'assignment', { step: all.find(x => x.id === s.assigned.id).body.step, holder: { role: 'engineer' } })))
    s.mode('')
    await h.settle(); await h.port.refresh()
    assert.equal(JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8')).recorded.length, 0)
    assert.equal(h.read().sitting[s.assigned.id].state, 'stale')
    const html = pages(h.read())
    assert.match(html, /<strong>Not recorded\.<\/strong> The step was given out again first\.<\/p>/)
    assert.match(html, /<p data-said>“Meets the brief\.”<\/p>/)
    assert.doesNotMatch(html, /data-sitting-action="accept"/)
  }
})

test('an accept written down before the shown handback was kept is stale, never sent, and the waiting handback is offered again', async () => {
  const s = setup()
  const input = { voyage: 'build-marlotte', kind: 'acceptance', level: 'recorded',
    body: { assignment: s.assigned.id, accepted_by: 'owner', judgment: 'Fine.' } }
  fs.writeFileSync(join(s.state, 'pending.json'), JSON.stringify({ version: 1, actions: [
    { key: 'desktop-00000000-0000-4000-8000-000000000000', target: s.assigned.id, input, state: 'held', at } ] }))
  const h = await host(s)
  await h.settle()
  assert.equal(s.records().length, 0)
  assert.equal(h.read().sitting[s.assigned.id].state, 'stale')
  // The handback is still waiting, so the card says so and offers it again without a restart.
  const html = pages(h.read())
  assert.doesNotMatch(html, /already accepted or sent back/, 'Not claimed answered while it is still waiting')
  // Nothing it kept says which handback the owner saw, or why it wasn't sent, so it claims neither.
  assert.match(html, /<strong>Not recorded\.<\/strong> Accept it again if you still mean it\.<\/p>/)
  assert.doesNotMatch(html, /Marlotte was updated|newer result/)
  assert.doesNotMatch(html, /Accepted: /)
  assert.match(html, /<p data-said>“Fine\.”<\/p>/, 'The owner\'s words are quoted')
  assert.match(html, /<textarea id="accept-[^"]+-text" rows="2" data-draft><\/textarea>/, 'and not put back for a handback that may be newer')
  assert.match(html, /<p id="need-[^"]+">Review step 1, Decide in the desktop<\/p><\/div>\s*<button type="button" id="open-[^"]+" data-open-handback=/, 'and it waits on the owner')
  assert.match(html, /data-sitting-action="accept">Accept</, 'The waiting handback can be accepted')
  assert.match(html, /data-sitting-action="return">Send back</)
  await h.act({ action: 'accept', target: s.assigned.id, judgment: 'Fine.' })
  await h.settle()
  assert.equal(s.records().length, 1)
  assert.equal(h.read().sitting[s.assigned.id].state, 'recorded')
})

test('an accept written down before the shown handback was kept claims no cause, whenever it last changed', async () => {
  const s = setup()
  const input = { voyage: 'build-marlotte', kind: 'acceptance', level: 'recorded',
    body: { assignment: s.assigned.id, accepted_by: 'owner', judgment: 'Fine.' } }
  // Held from before this version kept the shown handback, last changed before the handback now waiting.
  // `at` moves with every retry, so it says nothing about which handback the owner saw.
  fs.writeFileSync(join(s.state, 'pending.json'), JSON.stringify({ version: 1, actions: [
    { key: 'desktop-00000000-0000-4000-8000-000000000000', target: s.assigned.id, input, state: 'held', at: '2026-12-16T21:00:00Z' } ] }))
  const h = await host(s)
  await h.settle()
  assert.equal(s.records().length, 0)
  const html = pages(h.read())
  assert.match(html, /<strong>Not recorded\.<\/strong> Accept it again if you still mean it\.<\/p>/)
  assert.doesNotMatch(html, /Marlotte was updated|newer result/)
  assert.match(html, /<p data-said>“Fine\.”<\/p>/)
  assert.match(html, /<textarea id="accept-[^"]+-text" rows="2" data-draft><\/textarea>/)
  assert.match(html, /data-sitting-action="accept">Accept</)
})

test('an acceptance that was superseded no longer counts: the handback can still be sent back', async () => {
  const s = setup()
  const h = await host(s)
  edit(s, (_, all) => {
    const wrong = e('build-marlotte', 'acceptance', { assignment: s.assigned.id, accepted_by: 'first-mate', judgment: 'Wrong one.' })
    all.push(wrong, e('build-marlotte', 'acceptance', { accepted_by: 'first-mate', judgment: 'Withdrawn: named the wrong assignment.' }, { supersedes: wrong.id }))
  })
  await h.port.refresh()
  assert.equal(h.read().steps.find(x => x.assignment).assignment.accepted, undefined)
  await h.act({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' })
  await h.settle()
  assert.equal(s.records().length, 1)
  assert.equal(h.read().sitting[s.assigned.id].state, 'recorded')
})

// A decision that asks about a plan names that plan's entry in its refs.
const approval = (s, extra = {}) => {
  let asked
  edit(s, (data, all) => {
    // Any decision about a plan. The one voyage_plan asks is answered in the plan itself (tests/planning.cjs).
    asked = e('build-marlotte', 'decision', { question: 'Approve this release plan?', status: 'requested', waiting_on: 'owner' },
      { refs: [{ kind: 'url', id: all.find(x => x.kind === 'plan').id }], ...extra })
    all.push(asked)
    data.briefs['build-marlotte'].decisions.push({ entry: asked.id, question: asked.body.question, waiting_on: 'owner' })
  })
  return asked
}
const replan = (s, extra = {}) => edit(s, (_, all) => all.push(e('build-marlotte', 'plan',
  { revision: 2, steps: [{ id: 'd2', title: 'Decide elsewhere', status: 'waiting' }] }, extra)))
const nothing = s => assert.equal(JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8')).recorded.length, 0, 'Nothing recorded')

test('an answer about the plan in force is recorded, and the view says which plan it asks about', async () => {
  const s = setup(), asked = approval(s)
  const h = await host(s)
  const plan = h.read().decisions.find(d => d.entry === asked.id).plan
  assert.deepEqual(plan, { entry: asked.refs[0].id, revision: 1, current: true })
  assert.equal(h.read().decisions.find(d => d.entry === s.open.id).plan, undefined, 'No plan named, none shown')
  await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
  await h.settle()
  assert.equal(s.records().length, 1)
  assert.equal(h.read().sitting[asked.id].state, 'recorded')
  assert.equal(s.pending().actions[0].shown.plan, undefined, 'What is kept on disk has the shape it had')
})

test('an answer about a plan replaced before the press records nothing and ends stale', async () => {
  const s = setup(), asked = approval(s)
  replan(s)
  const h = await host(s)
  assert.equal(h.read().decisions.find(d => d.entry === asked.id).plan.current, false, 'Shown as replaced')
  await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
  await h.port.sitting.idle()
  assert.equal(s.records().length, 0)
  assert.equal(h.read().sitting[asked.id].state, 'stale')
})

test('a plan replaced after it was shown makes the answer stale, also when the new entry supersedes it', async () => {
  for (const supersedes of [false, true]) {
    const s = setup(), asked = approval(s)
    const h = await host(s)
    assert.equal(h.read().decisions.find(d => d.entry === asked.id).plan.current, true)
    replan(s, supersedes ? { supersedes: asked.refs[0].id } : {})
    await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
    await h.port.sitting.idle()
    assert.equal(s.records().length, 0)
    assert.equal(h.read().sitting[asked.id].state, 'stale')
  }
})

test('a plan replaced between the press and the send makes the answer stale', async () => {
  const s = setup(), asked = approval(s)
  const h = await host(s)
  // The first answer is still being sent, so the second is written down and waits its turn.
  const first = h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  const second = h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
  replan(s)
  await Promise.all([first, second])
  assert.equal(s.pending().actions.find(a => a.target === asked.id).state, 'sending', 'Pressed before the plan was replaced')
  await h.settle()
  assert.deepEqual(s.records().map(c => c.input.supersedes), [s.open.id], 'Only the answer that names no plan')
  assert.equal(h.read().sitting[asked.id].state, 'stale')
})

test('an answer held while its plan is replaced ends stale once the Engine answers', async () => {
  const s = setup(), asked = approval(s)
  const h = await host(s)
  s.mode('down')
  await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
  await h.port.sitting.idle()
  assert.equal(h.read().sitting[asked.id].state, 'held')
  replan(s)
  s.mode('')
  await h.settle()
  nothing(s)
  assert.equal(h.read().sitting[asked.id].state, 'stale')
})

test('an unknown answer is looked up by its key before a replaced plan can make it stale', async () => {
  for (const arrived of [true, false]) {
    const s = setup(), asked = approval(s)
    const h = await host(s)
    s.mode('lost')
    await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
    await h.port.sitting.idle()
    assert.equal(h.read().sitting[asked.id].state, 'unknown')
    // Or it never reached the journal.
    if (!arrived) edit(s, data => {
      data.recorded = []
      data.entries['build-marlotte'] = data.entries['build-marlotte'].filter(x => x.supersedes !== asked.id)
    })
    replan(s)
    s.mode('')
    const before = s.calls().length
    await h.settle()
    const after = s.calls().slice(before).filter(c => c.caller === 'person:owner')
    assert.equal(after[0].op, 'voyage.entries')
    assert.equal(after[0].input.key, s.records()[0].key, 'Its key is looked up first')
    assert.equal(s.records().length, 1, 'Never sent again')
    assert.equal(h.read().sitting[asked.id].state, arrived ? 'recorded' : 'stale')
  }
})

test('a newer plan changes nothing for a decision that names no plan', async () => {
  const s = setup()
  const h = await host(s)
  replan(s)
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.settle()
  assert.equal(s.records().length, 1)
  assert.equal(h.read().sitting[s.open.id].state, 'recorded')
  // Naming something else, a pull request or another entry, is naming no plan.
  const t = setup(), other = approval(t, { refs: [{ kind: 'pr', id: '41' }, { kind: 'url', id: t.assigned.id }] })
  replan(t)
  const k = await host(t)
  assert.equal(k.read().decisions.find(d => d.entry === other.id).plan, undefined)
  await k.act({ action: 'answer', target: other.id, answer: 'Yes' })
  await k.settle()
  assert.equal(k.read().sitting[other.id].state, 'recorded')
})

// The Sitting on one question, as the owner reads it.
const card = (h, entry) => sittingHTML(h.read(), entry).match(/<article data-decision[\s\S]*?<\/article>/)[0]
const elsewhere = /already answered elsewhere/

test('an answer the plan outran says the plan changed, keeps the owner\'s words, and leads to the current plan', async () => {
  const s = setup(), asked = approval(s)
  const h = await host(s)
  assert.match(card(h, asked.id), /data-sitting-action="answer"/)
  replan(s)
  await h.act({ action: 'answer', target: asked.id, answer: 'Approve, but <rename> it' })
  await h.settle()
  nothing(s)
  const { state, reason } = h.read().sitting[asked.id]
  assert.deepEqual({ state, reason }, { state: 'stale', reason: 'plan_replaced' })
  const html = card(h, asked.id)
  assert.match(html, /<strong>Not recorded\.<\/strong> The plan changed at [^<]+, before your answer was recorded\./)
  assert.doesNotMatch(html, elsewhere)
  assert.match(html, /“Approve, but &lt;rename&gt; it”/)
  assert.match(html, /<button type="button" data-slug="build-marlotte">See the current plan<\/button>/)
  assert.doesNotMatch(html, /data-sitting-action|data-asserted/)
  // Still open in the journal, so still listed, and never counted as something the owner can answer.
  assert.match(sittingHTML(h.read(), s.open.id), new RegExp(`data-choose="${asked.id}"`))
  // The owner's words are labelled, and the options they no longer apply to are gone.
  assert.match(html, /Your words, not recorded[\s\S]*“Approve, but/)
  assert.doesNotMatch(html, /type="radio"|data-recommended|revision/)
  assert.match(journalHTML(h.read()), /Approve this release plan\? <span>· Not recorded · The plan changed</)
})

test('a question about a replaced plan says so before the owner answers, with nothing to press', async () => {
  const s = setup(), asked = approval(s)
  const h = await host(s)
  const waiting = sittingCount(h.read())
  replan(s)
  await h.settle()
  const html = card(h, asked.id)
  assert.match(html, /<strong>The plan changed, so this question no longer applies\.<\/strong>/)
  assert.doesNotMatch(html, /revision|type="radio"|data-recommended|Recommended|data-diamond/)
  assert.match(html, /See the current plan/)
  assert.doesNotMatch(html, /data-sitting-action|data-asserted|data-talk=/)
  // Words typed before the plan changed stay readable: the page puts a draft back by this id.
  assert.match(html, new RegExp(`<textarea id="answer-${asked.id}-text"[^>]* readonly[^>]* data-draft`))
  assert.equal(sittingCount(h.read()), waiting - 1)
  assert.match(sittingHTML(h.read(), s.open.id), new RegExp(`data-choose="${asked.id}"`))
  assert.match(journalHTML(h.read()), /Approve this release plan\? <span>· The plan changed</)
  // One that names no plan keeps its form.
  assert.match(card(h, s.open.id), /data-sitting-action="answer"/)
})

test('an answer someone else gave first still says it was answered elsewhere, also when its plan was replaced', async () => {
  const s = setup(), asked = approval(s)
  const h = await host(s)
  h.read()
  replan(s)
  edit(s, (data, all) => {
    all.push(e('build-marlotte', 'decision', { question: 'Approve this release plan?', status: 'resolved', resolution: 'No' }, { supersedes: asked.id }))
    data.briefs['build-marlotte'].decisions = data.briefs['build-marlotte'].decisions.filter(d => d.entry !== asked.id)
  })
  await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
  await h.settle()
  assert.equal(s.records().length, 0)
  assert.equal(h.read().sitting[asked.id].reason, undefined)
  assert.match(card(h, asked.id), elsewhere)
})

test('a stale answer whose record appears late becomes recorded, looked up and never sent again', async () => {
  const s = setup(), asked = approval(s)
  const h = await host(s)
  s.mode('lost')
  await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
  await h.port.sitting.idle()
  // The first send hasn't been committed yet when its key is looked up.
  let recorded, entry
  edit(s, data => {
    recorded = data.recorded
    entry = data.entries['build-marlotte'].find(x => x.supersedes === asked.id)
    data.recorded = []
    data.entries['build-marlotte'] = data.entries['build-marlotte'].filter(x => x !== entry)
  })
  replan(s)
  s.mode('')
  await h.settle()
  assert.equal(h.read().sitting[asked.id].state, 'stale')
  await h.settle()
  assert.equal(h.read().sitting[asked.id].state, 'stale', 'Looked up again, and still not there')
  s.mode('down')
  await h.port.sitting.resume()
  assert.equal(h.read().sitting[asked.id].state, 'stale', 'A lookup that fails says nothing new')
  s.mode('')
  edit(s, data => { data.recorded = recorded; data.entries['build-marlotte'].push({ ...entry, seq: 90000 }) })
  await h.settle()
  const p = h.read().sitting[asked.id]
  assert.equal(p.state, 'recorded')
  assert.equal(p.reason, undefined)
  assert.equal(s.records().length, 1, 'Sent once, before it was stale')
  assert.match(card(h, asked.id), /<strong>Recorded\.<\/strong>/)
})

// A plan back in force once the one that replaced it is superseded by an older revision.
const restore = s => edit(s, (_, all) => {
  const newer = all.filter(x => x.kind === 'plan').at(-1)
  all.push(e('build-marlotte', 'plan', { ...newer.body, revision: 0 }, { id: 've_older_' + newer.id, seq: newer.seq + 1, supersedes: newer.id }))
})
// Sends an answer whose record isn't there yet when it is looked up, and replaces its plan.
// Gives back what puts the record in the journal, as a late commit would.
async function sentThenOutrun(s, h, asked, answer) {
  s.mode('lost')
  await h.act({ action: 'answer', target: asked.id, answer })
  await h.port.sitting.idle()
  let recorded, entry
  edit(s, data => {
    recorded = data.recorded
    entry = data.entries['build-marlotte'].find(x => x.supersedes === asked.id)
    data.recorded = []
    data.entries['build-marlotte'] = data.entries['build-marlotte'].filter(x => x !== entry)
    data.briefs['build-marlotte'].decisions.push({ entry: asked.id, question: asked.body.question, waiting_on: 'owner' })
  })
  replan(s)
  s.mode('')
  await h.settle()
  assert.equal(h.read().sitting[asked.id].state, 'stale')
  return () => edit(s, data => {
    data.recorded.push(...recorded)
    data.entries['build-marlotte'].push({ ...entry, seq: 90000 })
    data.briefs['build-marlotte'].decisions = data.briefs['build-marlotte'].decisions.filter(d => d.entry !== asked.id)
  })
}
const lookups = s => s.calls().filter(c => c.op === 'voyage.entries' && c.input.key !== undefined)

test('a question whose plan is in force again can be answered again, with the owner\'s words, and sends nothing until pressed', async () => {
  const s = setup(), asked = approval(s)
  const h = await host(s)
  const waiting = sittingCount(h.read())
  replan(s)
  await h.act({ action: 'answer', target: asked.id, answer: 'Approve, but <rename> it' })
  await h.settle()
  assert.equal(h.read().sitting[asked.id].reason, 'plan_replaced')
  assert.equal(sittingCount(h.read()), waiting - 1)
  restore(s)
  await h.settle()
  await h.settle()
  nothing(s)
  const v = h.read(), html = card(h, asked.id)
  assert.equal(v.decisions.find(d => d.entry === asked.id).plan.current, true)
  assert.match(html, /<form data-answer/)
  assert.match(html, /<textarea[^>]*>Approve, but &lt;rename&gt; it<\/textarea>/)
  assert.match(html, /<strong>Not recorded\.<\/strong> The plan changed, then changed back\. You can answer again\./)
  // The words are in the field, and only there.
  assert.equal(html.split('Approve, but &lt;rename&gt; it').length, 2)
  assert.doesNotMatch(html, /data-said/)
  assert.match(html, /data-sitting-action="answer"/)
  assert.match(html, /data-asserted/)
  assert.doesNotMatch(html, /before your answer was recorded|no longer applies|See the current plan/)
  // The count, the Sitting's list and Needs you agree that it is open.
  assert.equal(sittingCount(v), waiting)
  assert.match(sittingHTML(v, s.open.id), new RegExp(`data-choose="${asked.id}"`))
  assert.equal(sittingNext({ ...v, decisions: v.decisions.filter(d => d.entry === asked.id) }), asked.id)
  assert.doesNotMatch(journalHTML(v), /Approve this release plan\?(?:<\/button>)? <span>· Not recorded/)
  await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
  await h.settle()
  assert.equal(s.records().length, 1)
  assert.equal(s.records()[0].input.body.resolution, 'Approve')
  assert.equal(h.read().sitting[asked.id].state, 'recorded')
})

test('an earlier answer that was sent is looked up before a new one goes, so only one is ever recorded', async () => {
  for (const landed of [true, false]) {
    const s = setup(), asked = approval(s)
    const h = await host(s)
    const land = await sentThenOutrun(s, h, asked, 'Approve')
    restore(s)
    await h.settle()
    assert.match(card(h, asked.id), /<form data-answer/)
    const [first] = s.records()
    if (landed) land()
    const before = s.calls().length
    await h.act({ action: 'answer', target: asked.id, answer: 'Wait' })
    await h.settle()
    const since = s.calls().slice(before)
    const looked = since.findIndex(c => c.input.key === first.key), sent = since.findIndex(c => c.op === 'voyage.record')
    assert.ok(looked >= 0, 'The earlier key was looked up')
    const p = h.read().sitting[asked.id]
    assert.equal(p.said, 'Wait')
    if (landed) {
      assert.equal(sent, -1, 'The new answer was never sent')
      assert.deepEqual({ state: p.state, reason: p.reason }, { state: 'stale', reason: 'earlier_recorded' })
      assert.match(card(h, asked.id), /<strong>Your earlier answer was recorded:<\/strong> “Approve”\. This one wasn’t\.[\s\S]*Your words, not recorded[\s\S]*“Wait”/)
    } else {
      assert.ok(looked < sent, 'Looked up before the new one was sent')
      assert.equal(p.state, 'recorded')
    }
    assert.equal(JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8')).recorded.length, 1)
  }
})

test('a new answer held while the Engine is away still looks the earlier one up after a restart', async () => {
  const s = setup(), asked = approval(s)
  const h = await host(s)
  const land = await sentThenOutrun(s, h, asked, 'Approve')
  restore(s)
  await h.settle()
  s.mode('down')
  await h.act({ action: 'answer', target: asked.id, answer: 'Wait' })
  await h.port.sitting.idle()
  assert.equal(h.read().sitting[asked.id].state, 'held')
  await h.port.close()
  land()
  s.mode('')
  const again = await host(s)
  await again.settle()
  assert.equal(s.records().length, 1, 'Only the first was ever sent')
  assert.equal(again.read().sitting[asked.id].reason, 'earlier_recorded')
})

test('a stale answer the Engine refused is never looked up, and one that may still land only ten times', async () => {
  const s = setup()
  const h = await host(s)
  s.mode('superseded')
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.settle()
  assert.equal(h.read().sitting[s.open.id].state, 'stale')
  await h.settle()
  assert.equal(lookups(s).length, 0)
  const t = setup(), asked = approval(t), k = await host(t)
  await sentThenOutrun(t, k, asked, 'Approve')
  const before = lookups(t).length
  for (let i = 0; i < 15; i++) await k.port.sitting.resume()
  // One was made as it went stale, after the look before the send.
  assert.equal(lookups(t).length - before, 9)
  assert.equal(t.records().length, 1)
})

test('a slow lookup of a stale answer doesn\'t hold up a new press', async () => {
  const s = setup(), asked = approval(s)
  const h = await host(s)
  await sentThenOutrun(s, h, asked, 'Approve')
  // The lookup of the stale key waits until the test lets it go.
  s.mode('slow-lookup')
  void h.port.sitting.resume()
  const reached = async (what, ok) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise(r => setTimeout(r, 20)); assert.ok(ok(), what) }
  await reached('The lookup started', () => fs.existsSync(join(s.home, 'waiting')))
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await reached('The new answer was recorded while the lookup waited', () => h.read().sitting[s.open.id]?.state === 'recorded')
  assert.ok(!fs.existsSync(join(s.home, 'go')))
  fs.writeFileSync(join(s.home, 'go'), '')
  await h.port.sitting.idle()
})

test('an answer never sent is not looked up once it is stale', async () => {
  const s = setup(), asked = approval(s)
  replan(s)
  const h = await host(s)
  await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
  await h.settle()
  await h.settle()
  assert.equal(s.calls().filter(c => c.input.key !== undefined).length, 0)
})

test('an answer recorded just as its plan is replaced is shown as about the plan it named, never the newer one', async () => {
  const s = setup(), asked = approval(s)
  const h = await host(s)
  // The Engine takes the answer without checking the plan: the new plan lands after the host's check.
  s.mode('replan-first')
  await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
  await h.port.sitting.idle()
  const all = () => JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8')).entries['build-marlotte']
  assert.deepEqual(all().slice(-2).map(x => x.kind), ['plan', 'decision'], 'The answer was recorded after the newer plan')
  // Before the brief is read again, and after.
  s.mode('')
  await h.settle()
  const v = h.read()
  assert.equal(v.sitting[asked.id].state, 'recorded')
  assert.deepEqual(v.decided.find(d => d.asked === asked.id).plan, { entry: asked.refs[0].id, revision: 1, current: false, changed: all().find(x => x.kind === 'plan' && x.id !== asked.refs[0].id).recorded_at })
  assert.match(card(h, asked.id), /<strong>Recorded\.<\/strong>[\s\S]*The plan has changed since/)
  assert.match(journalHTML(v), /Approve this release plan\?<\/button> <span>· Recorded · The plan has changed since/)
  assert.match(journalHTML(v).match(/<article data-ruling>[\s\S]*?<\/article>/)[0], /The plan has changed since/)
})

test('a decision naming an entry the whole journal lacks records nothing, and says its plan can\'t be found', async () => {
  // Alone, or beside a plan that is in force.
  for (const beside of [false, true]) {
    const s = setup()
    const plan = s.data.entries['build-marlotte'].find(x => x.kind === 'plan')
    const asked = approval(s, { refs: [...(beside ? [{ kind: 'url', id: plan.id }] : []), { kind: 'url', id: 've_nowhere' }] })
    const h = await host(s)
    assert.deepEqual(h.read().decisions.find(d => d.entry === asked.id).plan, { entry: 've_nowhere', missing: true, current: false })
    assert.match(card(h, asked.id), /<strong>Its plan can’t be found, so you can’t answer this here\.<\/strong>/)
    assert.match(card(h, asked.id), /<button type="button" data-slug="build-marlotte">Open Voyage<\/button>/)
    assert.doesNotMatch(card(h, asked.id), /See the current plan|plan changed/)
    assert.match(journalHTML(h.read()), /Approve this release plan\? <span>· Its plan can’t be found</)
    assert.doesNotMatch(card(h, asked.id), /data-sitting-action/)
    await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
    await h.settle()
    nothing(s)
    const { state, reason } = h.read().sitting[asked.id]
    assert.deepEqual({ state, reason }, { state: 'stale', reason: 'plan_missing' })
    assert.match(card(h, asked.id), /<strong>Not recorded\.<\/strong> Its plan can’t be found, so you can’t answer this here\./)
    assert.match(card(h, asked.id), /Open Voyage<\/button>/)
    assert.match(card(h, asked.id), /“Approve”/)
    assert.doesNotMatch(card(h, asked.id), elsewhere)
  }
})

test('a journal read in part never records an answer that names a plan, found or not', async () => {
  for (const refs of [undefined, [{ kind: 'url', id: 've_nowhere' }]]) {
    const s = setup(), asked = approval(s, refs ? { refs } : {})
    s.mode('long')
    const h = await host(s)
    assert.equal(h.read().partial, true)
    assert.equal(h.read().decisions.find(d => d.entry === asked.id).plan, undefined, 'Which plan can\'t be told')
    await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
    await h.port.sitting.idle()
    nothing(s)
    const p = h.read().sitting[asked.id]
    assert.equal(p.state, 'unchecked')
    assert.equal(p.final, true)
    assert.match(card(h, asked.id), /too long to check that it’s still open/)
  }
})

// Written by the host at d8e8a29, before a decision's plan was read: this file's fake CLI and
// world, run against that commit's sitting.cjs and journal.cjs. `ve_6` and `ve_9` were sent and
// their replies lost; `ve_5` and `ve_8` were pressed with the Engine away. `ve_8` and `ve_9` name the plan.
// engine.json is what that fake Engine held then. Both are the bytes as written.
test('answers an earlier build left on disk open as they were left, and end as they should under a plan that holds or not', async () => {
  const from = join(__dirname, 'fixtures/pending-d8e8a29')
  const left = JSON.parse(fs.readFileSync(join(from, 'pending.json'), 'utf8')).actions
  assert.deepEqual(left.map(a => [a.target, a.state]), [['ve_6', 'unknown'], ['ve_9', 'unknown'], ['ve_5', 'held'], ['ve_8', 'held']])
  for (const replaced of [false, true]) {
    const s = setup()
    fs.writeFileSync(join(s.home, 'fixture.json'), fs.readFileSync(join(from, 'engine.json')))
    fs.writeFileSync(join(s.state, 'pending.json'), fs.readFileSync(join(from, 'pending.json')), { mode: 0o600 })
    if (replaced) replan(s, { id: 've_newer', seq: 90000 })
    // The Engine takes no record yet, so what was restored can be read as it was left.
    s.mode('down')
    const h = await host(s)
    await h.port.sitting.idle()
    assert.deepEqual(s.pending().actions.map(a => [a.key, a.target, a.input, a.shown]), left.map(a => [a.key, a.target, a.input, a.shown]))
    assert.deepEqual(s.pending().actions.map(a => a.state), ['unknown', 'unknown', 'held', 'held'])
    s.mode('')
    await h.settle()
    await h.settle()
    const v = h.read()
    const became = id => { const { state, reason } = v.sitting[id]; return reason ? [state, reason] : [state] }
    assert.deepEqual(['ve_6', 've_9', 've_5'].map(became), [['recorded'], ['recorded'], ['recorded']])
    assert.deepEqual(became('ve_8'), replaced ? ['stale', 'plan_replaced'] : ['recorded'])
    // The two already sent were found by their keys. Only what was held is sent, under its own key.
    assert.deepEqual(s.records().map(c => c.key), left.filter(a => a.state === 'held' && !(replaced && a.target === 've_8')).map(a => a.key))
    const { recorded } = JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8'))
    assert.deepEqual(recorded.map(r => r.supersedes), ['ve_6', 've_9', 've_5', ...(replaced ? [] : ['ve_8'])], 'Each once')
  }
})

const options = ['Approve', 'Ask for changes']
// A question about a plan, with options, one of them recommended.
const choice = (s, asked) => edit(s, (_, all) => Object.assign(all.find(x => x.id === asked.id).body, { options, recommendation: 'Approve' }))

test('an earlier answer recorded first is named by its own words, and never guessed', async () => {
  const s = setup(), asked = approval(s)
  choice(s, asked)
  const h = await host(s)
  const land = await sentThenOutrun(s, h, asked, 'Send it <at> 6 PM')
  restore(s)
  await h.settle()
  land()
  await h.act({ action: 'answer', target: asked.id, answer: 'Ask for changes' })
  await h.settle()
  const v = h.read(), html = card(h, asked.id)
  assert.equal(v.sitting[asked.id].reason, 'earlier_recorded')
  assert.match(html, /<strong>Your earlier answer was recorded:<\/strong> “Send it &lt;at&gt; 6 PM”\. This one wasn’t\./)
  assert.match(html, /Your words, not recorded[\s\S]*“Ask for changes”/)
  // Nothing left to choose, and no note that this one is recorded.
  assert.doesNotMatch(html, /data-asserted|type="radio"|data-sitting-action|Not recorded/)
  assert.match(journalHTML(v), /Approve this release plan\?<\/button> <span>· Earlier answer recorded</)
  const draw = view => sittingHTML(view, asked.id).match(/<article data-decision[\s\S]*?<\/article>/)[0]
  // Not read back yet: that it was recorded is known, what it said isn't.
  const early = draw({ ...v, decided: [], decisions: [{ entry: asked.id, question: 'Approve this release plan?', waiting: 'owner', options }] })
  assert.match(early, /Your earlier answer was recorded\.<\/strong> This one wasn’t\./)
  assert.doesNotMatch(early, /6 PM|can’t be read/)
  // Read back, and not there.
  const lost = draw({ ...v, decided: [{ ...v.decided[0], asked: 've_other', resolution: 'Another answer' }] })
  assert.match(lost, /Your earlier answer was recorded,<\/strong> but it can’t be read here\. This one wasn’t\./)
  assert.doesNotMatch(lost, /Another answer|6 PM/)
  // A long one folds, whole.
  const long = 'a'.repeat(400), folded = draw({ ...v, decided: v.decided.map(d => ({ ...d, resolution: long })) })
  assert.match(folded, new RegExp('<details data-said[\\s\\S]*“' + long + '”'))
  assert.doesNotMatch(folded, /can’t be read/)
})

test('a refused answer in the owner\'s words is in the field only, and a chosen option stays chosen', async () => {
  const s = setup(), h = await host(s)
  s.mode('refuse')
  await h.act({ action: 'answer', target: s.open.id, answer: 'My <own> words' })
  await h.settle()
  assert.equal(h.read().sitting[s.open.id].state, 'refused')
  const html = card(h, s.open.id)
  assert.match(html, /<textarea[^>]*>My &lt;own&gt; words<\/textarea>/)
  assert.equal(html.split('My &lt;own&gt; words').length, 2)
  assert.match(html, /data-sitting-action="answer"/)
  const t = setup(), asked = approval(t)
  choice(t, asked)
  const k = await host(t)
  t.mode('refuse')
  await k.act({ action: 'answer', target: asked.id, answer: 'Ask for changes' })
  await k.settle()
  assert.match(card(k, asked.id), /value="Ask for changes" data-draft checked/)
  assert.match(card(k, asked.id), /<textarea[^>]*><\/textarea>/)
})

test('a plan is said to have changed back only by a read made after the answer went stale', async () => {
  const s = setup(), asked = approval(s)
  const h = await host(s)
  replan(s)
  await h.act({ action: 'answer', target: asked.id, answer: 'My words' })
  await h.port.sitting.idle()
  const v = h.read()
  assert.equal(v.decisions.find(d => d.entry === asked.id).plan.current, true, 'The page still shows what it read before the press')
  assert.match(card(h, asked.id), /The plan changed before your answer was recorded\./)
  assert.doesNotMatch(card(h, asked.id), /changed back|<form data-answer/)
  assert.equal(sittingNext({ ...v, decisions: v.decisions.filter(d => d.entry === asked.id) }), undefined)
})

test('a question the plan outran leads to the new plan\'s question when one is open, and says when it changed', async () => {
  const s = setup(), asked = approval(s)
  choice(s, asked)
  const h = await host(s)
  const changed = '2026-12-16T23:45:00Z'
  replan(s, { id: 've_new_plan', recorded_at: changed })
  await h.settle()
  const time = when(changed)
  assert.ok(time)
  assert.ok(card(h, asked.id).includes(`no longer applies.</strong> Changed ${time}.`))
  assert.match(card(h, asked.id), /See the current plan/)
  assert.doesNotMatch(card(h, asked.id), /data-open-sitting|type="radio"|Recommended|revision/)
  // Someone else's question about the new plan is not the owner's to open.
  const other = approval(s, { refs: [{ kind: 'url', id: 've_new_plan' }] })
  edit(s, data => { data.briefs['build-marlotte'].decisions.find(d => d.entry === other.id).waiting_on = 'first-mate' })
  await h.settle()
  assert.doesNotMatch(card(h, asked.id), /data-open-sitting/)
  const next = approval(s, { refs: [{ kind: 'url', id: 've_new_plan' }] })
  await h.settle()
  assert.match(card(h, asked.id), new RegExp(`<button type="button" data-open-sitting="${next.id}">Open the new plan’s question</button>`))
  assert.doesNotMatch(card(h, asked.id), /See the current plan/)
  // After a press too.
  await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
  await h.settle()
  const html = card(h, asked.id)
  assert.ok(html.includes(`The plan changed at ${time}, before your answer was recorded.`))
  assert.match(html, new RegExp(`data-open-sitting="${next.id}"`))
  assert.match(html, /Your words, not recorded[\s\S]*“Approve”/)
  // No time is made up when none can be read.
  const v = h.read()
  const bare = { ...v, sitting: {}, decisions: v.decisions.map(d => d.entry === asked.id ? { ...d, plan: { ...d.plan, changed: 'soon' } } : d) }
  assert.doesNotMatch(sittingHTML(bare, asked.id), /Changed /)
  assert.match(sittingHTML({ ...bare, sitting: v.sitting }, asked.id), /The plan changed before your answer was recorded\./)
  // Another day's has its date.
  const before = '2026-12-14T23:45:00Z'
  const earlier = { ...bare, sitting: v.sitting, decisions: v.decisions.map(d => d.entry === asked.id ? { ...d, plan: { ...d.plan, changed: before } } : d) }
  assert.ok(sittingHTML(earlier, asked.id).includes(`The plan changed on ${when(before).replace(', ', ' at ')}, before your answer was recorded.`))
})

test('the time a plan changed is when it was first replaced, not when a later one was', () => {
  const plan = (id, seq, revision, extra) => ({ id, seq, kind: 'plan', recorded_at: 't' + seq, body: { revision }, ...extra })
  const asked = { refs: [{ id: 've_a' }] }
  const a = plan('ve_a', 1, 1), b = plan('ve_b', 2, 2), c = plan('ve_c', 3, 3)
  assert.equal(sitting.planOf(asked, [a, b, c]).changed, 't2')
  // Replaced, back in force, and replaced again: the last time.
  const older = plan('ve_d', 3, 0, { supersedes: 've_b' }), again = plan('ve_e', 4, 5)
  assert.equal(sitting.planOf(asked, [a, b, older]).changed, undefined)
  assert.equal(sitting.planOf(asked, [a, b, older]).current, true)
  assert.equal(sitting.planOf(asked, [a, b, older, again]).changed, 't4')
  assert.equal('changed' in sitting.planOf({ refs: [{ id: 've_nowhere' }] }, [a, b]), false)
})

test('an answer refused, then outrun by a plan, says only that the plan changed and keeps the words', async () => {
  for (const answer of ['My <own> words', 'Approve']) {
    const s = setup(), asked = approval(s)
    choice(s, asked)
    const h = await host(s)
    s.mode('refuse')
    await h.act({ action: 'answer', target: asked.id, answer })
    await h.settle()
    assert.equal(h.read().sitting[asked.id].state, 'refused')
    replan(s)
    await h.settle()
    const html = card(h, asked.id)
    assert.match(html, /<strong>The plan changed, so this question no longer applies\.<\/strong>/)
    assert.doesNotMatch(html, /Not recorded|The Engine refused|type="radio"|data-sitting-action|data-asserted/)
    // A quote, as in the other states. The field for words typed since starts empty, so it isn't shown.
    assert.match(html, answer === 'Approve' ? /Your words, not recorded[\s\S]*“Approve”/ : /Your words, not recorded[\s\S]*“My &lt;own&gt; words”/)
    assert.match(html, /<textarea[^>]*><\/textarea>/)
    assert.match(journalHTML(h.read()), /Approve this release plan\? <span>· Not recorded · The plan changed</)
    assert.equal(s.records().length, 1, 'Never sent again')
  }
})

// Runs `fn` while the state folder can't be written, and fails on any rejection nothing handles.
async function unwritable(s, fn) {
  const loose = [], seen = error => loose.push(error)
  process.on('unhandledRejection', seen)
  fs.chmodSync(s.state, 0o500)
  try { await fn(); await new Promise(r => setTimeout(r, 20)) } finally {
    fs.chmodSync(s.state, 0o700)
    process.off('unhandledRejection', seen)
  }
  assert.deepEqual(loose, [])
}

test('a held answer that can\'t be written down again is kept, sends nothing, and goes once it can', async () => {
  const s = setup(), h = await host(s)
  s.mode('down')
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.port.sitting.idle()
  assert.equal(h.read().sitting[s.open.id].state, 'held')
  s.mode('')
  await unwritable(s, async () => { await h.port.sitting.resume(); await h.port.sitting.resume() })
  const p = h.read().sitting[s.open.id]
  assert.equal(p.said, 'Marlotte')
  assert.equal(p.state, 'unchecked')
  nothing(s)
  assert.equal(s.records().length, 0, 'Nothing goes before it is written down')
  assert.equal(s.pending().actions[0].input.body.resolution, 'Marlotte')
  await h.settle()
  assert.equal(h.read().sitting[s.open.id].state, 'recorded')
  assert.equal(s.records().length, 1)
})

test('an answer found recorded that can\'t be written down is looked up again, never sent twice', async () => {
  const s = setup(), h = await host(s)
  s.mode('lost')
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.port.sitting.idle()
  s.mode('')
  await unwritable(s, () => h.port.sitting.resume())
  assert.equal(h.read().sitting[s.open.id].state, 'unknown', 'Not claimed before it is written down')
  await h.settle()
  assert.equal(h.read().sitting[s.open.id].state, 'recorded')
  assert.equal(s.records().length, 1)
})

test('a stale answer that landed late and can\'t be written down is found again', async () => {
  const s = setup(), asked = approval(s)
  const h = await host(s)
  const land = await sentThenOutrun(s, h, asked, 'Approve')
  land()
  await unwritable(s, h.settle)
  // The journal shows it, so it isn't called not recorded, nor recorded before that is written down.
  assert.equal(h.read().sitting[asked.id].state, 'unknown')
  await h.settle()
  assert.equal(h.read().sitting[asked.id].state, 'recorded')
  assert.equal(s.records().length, 1)
})

test('a first press that can\'t be written down is refused, and leaves nothing sending', async () => {
  const s = setup(), h = await host(s)
  await unwritable(s, async () => assert.equal(await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' }), 'not-saved'))
  assert.equal(h.read().sitting[s.open.id], undefined)
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.settle()
  assert.equal(h.read().sitting[s.open.id].state, 'recorded')
  assert.equal(s.records().length, 1)
})

// Runs `fn` while any write of the pending answers that `when` picks fails, as on a full disk.
async function failing(when, fn) {
  const files = require('../private-files.cjs'), write = files.writeJson
  let failed = 0
  files.writeJson = (file, value) => {
    if (file.endsWith('pending.json') && when(value.actions)) { failed++; throw Object.assign(new Error('full'), { code: 'ENOSPC' }) }
    return write(file, value)
  }
  try { await fn() } finally { files.writeJson = write }
  assert(failed > 0, 'A write failed')
  return failed
}
const landedAs = state => actions => actions.some(a => a.state === state)

test('an outcome that couldn\'t be written down is shown, and written on a later poll', async () => {
  for (const [mode, state, request] of [
    ['refuse', 'refused', s => ({ action: 'answer', target: s.open.id, answer: 'Marlotte' })],
    ['superseded', 'stale', s => ({ action: 'answer', target: s.open.id, answer: 'Marlotte' })],
    ['refuse-accepted', 'stale', s => ({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' })],
    ['record-down', 'held', s => ({ action: 'answer', target: s.open.id, answer: 'Marlotte' })],
    ['lost', 'unknown', s => ({ action: 'answer', target: s.open.id, answer: 'Marlotte' })],
  ]) {
    const s = setup(), h = await host(s), r = request(s), said = () => pages(h.read())
    s.mode(mode)
    await failing(landedAs(state), async () => {
      await h.act(r)
      await h.port.sitting.idle()
      assert.equal(h.read().sitting[r.target].state, state)
      assert.equal(s.pending().actions[0].state, 'sending')
      if (['refused', 'stale'].includes(state)) assert.match(said(), /<strong>Not recorded\.<\/strong>/, mode)
    })
    // The Engine isn't needed to write it down.
    s.mode('down')
    await h.settle()
    assert.equal(s.pending().actions[0].state, state, mode)
    assert.equal(s.records().length, 1)
  }
})

test('an answer refused, but not written down before the app stopped, is never sent again without a press', async () => {
  for (const request of [
    s => ({ action: 'answer', target: s.asked.id, answer: 'Wait for review' }),
    s => ({ action: 'accept', target: s.assigned.id, judgment: 'Meets the brief.' }),
    s => ({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' }),
  ]) {
    const s = setup(), h = await host(s), r = request(s)
    s.mode('refuse')
    await failing(landedAs('refused'), async () => {
      await h.act(r)
      await h.port.sitting.idle()
      await h.port.close()
    })
    // Opened with the Engine away, then again: what is known of it is kept.
    s.mode('down')
    const away = await host(s)
    await away.settle()
    await away.port.close()
    assert.equal(s.pending().actions[0].state, 'sending')
    s.mode('')
    const again = await host(s)
    for (let i = 0; i < 3; i++) await again.settle()
    nothing(s)
    assert.equal(s.records().length, 1)
    const html = pages(again.read())
    assert.match(html, /<strong>Not recorded\.<\/strong> Marlotte closed before this finished\. Try again if you still mean it\./)
    assert.match(html, new RegExp(`data-sitting="${r.target}"`), 'It can be given again')
    if (r.action === 'answer') assert.match(html, /value="Wait for review" data-draft checked/)
    await again.act(r)
    await again.settle()
    assert.equal(again.read().sitting[r.target].state, 'recorded')
    assert.equal(new Set(s.records().map(x => x.key)).size, 1, 'The same words go under the same key')
    assert.equal(JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8')).recorded.length, 1)
  }
})

test('an answer cut off by a stop that lands late is found before a new one goes', async () => {
  const s = setup(), h = await host(s)
  s.mode('refuse')
  await failing(landedAs('refused'), async () => {
    await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
    await h.port.sitting.idle()
    await h.port.close()
  })
  s.mode('')
  const again = await host(s)
  await again.settle()
  const key = s.records()[0].key
  edit(s, (data, all) => {
    const late = { ...e('build-marlotte', 'decision', { question: 'Which name for the home?', status: 'resolved', resolution: 'Marlotte', source: sitting.SOURCE }, { supersedes: s.open.id }), key, caller: 'person:owner' }
    data.recorded.push(late)
    all.push(late)
  })
  await again.act({ action: 'answer', target: s.open.id, answer: 'Home' })
  await again.settle()
  assert.equal(s.records().length, 1, 'The new one was never sent')
  assert.equal(again.read().sitting[s.open.id].reason, 'earlier_recorded')
})

test('a first press whose write failed after it reached the disk isn\'t there after a restart', async () => {
  const s = setup(), h = await host(s), sync = fs.fsyncSync
  fs.fsyncSync = fd => { if (fs.fstatSync(fd).isDirectory()) throw new Error('io'); return sync(fd) }
  try { assert.equal(await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' }), 'not-saved') } finally { fs.fsyncSync = sync }
  await h.port.close()
  const again = await host(s)
  await again.settle()
  assert.equal(s.records().length, 0)
})

test('switching Voyage succeeds while a stale answer is read back', async () => {
  for (let i = 0; i < 4; i++) {
    const s = setup(), asked = approval(s), h = await host(s)
    replan(s)
    h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
    assert.equal(await h.handlers['journal-choose'](null, 'second-voyage'), true)
    assert.equal(h.read().voyage.slug, 'second-voyage')
    await h.port.sitting.idle()
  }
})

test('a stale answer found recorded that can\'t be written down is retried only on a poll', async () => {
  const s = setup(), asked = approval(s), h = await host(s)
  await sentThenOutrun(s, h, asked, 'Approve')
  restore(s)
  await h.settle()
  const land = await sentThenOutrun(s, h, asked, 'Wait')
  assert.equal(s.pending().actions.filter(a => a.target === asked.id && a.state === 'stale').length, 2)
  land()
  const lists = () => s.calls().filter(c => c.op === 'voyage.list').length
  await failing(landedAs('recorded'), async () => {
    const before = lists()
    await h.port.refresh()
    await new Promise(r => setTimeout(r, 1500))
    assert(lists() - before <= 2, `${lists() - before} refreshes from one poll`)
  })
  await h.settle()
  assert.equal(h.read().sitting[asked.id].state, 'recorded')
})

test('a new answer beaten by the earlier one is retried only on a poll when that can\'t be written down', async () => {
  const s = setup(), asked = approval(s), h = await host(s)
  const land = await sentThenOutrun(s, h, asked, 'Approve')
  restore(s)
  await h.settle()
  land()
  const lists = () => s.calls().filter(c => c.op === 'voyage.list').length
  await failing(actions => actions.some(a => a.reason === 'earlier_recorded'), async () => {
    const before = lists()
    await h.act({ action: 'answer', target: asked.id, answer: 'Wait' })
    await new Promise(r => setTimeout(r, 1500))
    assert(lists() - before <= 2, `${lists() - before} refreshes from one press`)
  })
  await h.settle()
  assert.equal(s.records().length, 1)
  assert.equal(h.read().sitting[asked.id].reason, 'earlier_recorded')
})

test('accept and send back say when they can\'t be written down, and nothing is sent', async () => {
  for (const request of [{ action: 'accept', judgment: 'Meets the brief.' }, { action: 'return', reason: 'Tests are missing.' }]) {
    const s = setup(), h = await host(s)
    await unwritable(s, async () => assert.equal(await h.act({ ...request, target: s.assigned.id }), 'not-saved'))
    await h.settle()
    assert.equal(s.records().length, 0)
    // Any other failure isn't blamed on the disk.
    await assert.rejects(async () => h.act({ ...request, target: 've_nowhere' }))
  }
})

test('an answer that will be retried says whether the save or the check failed', async () => {
  const save = /<strong>Not recorded yet\.<\/strong> This Mac couldn’t save your answer\. Marlotte will try again\./
  const checked = /<strong>Not recorded yet\.<\/strong> Couldn’t check that it’s still open\. It will be tried again\./
  const s = setup(), h = await host(s)
  await failing(actions => actions.some(a => a.tried), async () => {
    await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
    await h.settle()
    assert.match(card(h, s.open.id), save)
    assert.doesNotMatch(card(h, s.open.id), /Couldn’t check|data-asserted/)
    assert.match(journalHTML(h.read()), /Not recorded yet/)
    assert.equal(s.records().length, 0)
  })
  await h.port.close()
  // Opened again while the Engine is away, then back: sent once.
  s.mode('down')
  const again = await host(s)
  s.mode('')
  await again.settle()
  assert.equal(again.read().sitting[s.open.id].state, 'recorded')
  assert.equal(again.read().sitting[s.open.id].reason, undefined)
  assert.equal(s.records().length, 1)
  // A file from before the reason was kept still reads, as a check that failed.
  const v = again.read()
  assert.match(sittingHTML({ ...v, sitting: { [s.asked.id]: { state: 'unchecked', kind: 'decision', said: 'Merge' } } }, s.asked.id), checked)
})

test('an answer overtaken by an earlier one or a plan says so also when that can\'t be written down', async () => {
  const s = setup(), asked = approval(s), h = await host(s)
  const land = await sentThenOutrun(s, h, asked, 'Approve')
  restore(s)
  await h.settle()
  land()
  await failing(actions => actions.some(a => a.reason === 'earlier_recorded'), async () => {
    await h.act({ action: 'answer', target: asked.id, answer: 'Wait' })
    await h.port.sitting.idle()
    assert.equal(h.read().sitting[asked.id].reason, 'earlier_recorded')
    assert.match(card(h, asked.id), /Your earlier answer was recorded/)
    assert.doesNotMatch(card(h, asked.id), /try again|tried again/)
  })
  const t = setup(), other = approval(t), g = await host(t)
  replan(t)
  await failing(landedAs('stale'), async () => {
    await g.act({ action: 'answer', target: other.id, answer: 'Approve' })
    await g.port.sitting.idle()
    assert.equal(g.read().sitting[other.id].state, 'stale')
    assert.match(card(g, other.id), /before your answer was recorded\./)
  })
  await g.settle()
  assert.equal(t.pending().actions[0].state, 'stale')
  assert.equal(t.records().length, 0)
})

test('the overview line of an answer whose question is gone opens its card', async () => {
  const s = setup(), asked = approval(s), h = await host(s)
  const land = await sentThenOutrun(s, h, asked, 'Approve')
  restore(s)
  await h.settle()
  land()
  await h.act({ action: 'answer', target: asked.id, answer: 'Wait' })
  await h.settle()
  const v = h.read()
  assert.equal(v.decisions.some(d => d.entry === asked.id), false)
  assert.match(journalHTML(v), new RegExp(`<button type="button" id="open-${asked.id}" data-open-sitting="${asked.id}">Approve this release plan\\?</button> <span>· Earlier answer recorded</span></li>`))
  assert.match(sittingHTML(v, asked.id), /“Approve”[\s\S]*“Wait”/)
})

// Presses `r`, whose send ends unknown to this Mac as the app stops. Gives back what lands its record late.
async function cutOff(s, r) {
  const h = await host(s)
  s.mode('refuse')
  await failing(landedAs('refused'), async () => {
    await h.act(r)
    await h.port.sitting.idle()
    await h.port.close()
  })
  s.mode('')
  const { key, input } = s.records().at(-1)
  return () => edit(s, (data, all) => {
    const { voyage, kind, body, ...extra } = input
    const late = { ...e(voyage, kind, body, extra), seq: 90000, key, caller: 'person:owner' }
    data.recorded.push(late)
    all.push(late)
    const brief = data.briefs[voyage]
    if (kind === 'decision') brief.decisions = brief.decisions.filter(d => d.entry !== extra.supersedes)
  })
}
const reopen = async s => { const h = await host(s); await h.settle(); return h }
const recordedIn = s => JSON.parse(fs.readFileSync(join(s.home, 'fixture.json'), 'utf8')).recorded
const presses = [
  s => ({ action: 'answer', target: s.asked.id, answer: 'In my own words' }),
  s => ({ action: 'accept', target: s.assigned.id, judgment: 'Meets the brief.' }),
  s => ({ action: 'return', target: s.assigned.id, reason: 'Tests are missing.' }),
]
const reworded = r => ({ ...r, ...(r.answer ? { answer: 'Other words' } : r.judgment ? { judgment: 'Other words' } : { reason: 'Other words' }) })
const wordsOf = r => r.answer ?? r.judgment ?? r.reason
const closedBefore = /<strong>Not recorded\.<\/strong> Marlotte closed before this finished\. Try again if you still mean it\./

test('only the press on Accept lets its work into the project, and it still does when the app opens again', async () => {
  for (const [n, request] of presses.entries()) {
    const s = setup(), h = await host(s), file = require('../presses.cjs').fileIn(s.state)
    await h.act(request(s)); await h.settle()
    const book = require('../presses.cjs').parse(fs.readFileSync(file, 'utf8')), kept = recordedIn(s)
    assert.equal(kept.length, 1)
    const at = book.ins({ key: fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).find(l => l[0] === 'in')?.[1] })
    assert.equal(!!Date.parse(at), n === 1)
    if (n === 1) {
      // It names the Voyage, so the work is followed when that closes. Leaving it out holds, and is taken back by the next press.
      const [[key, slug]] = book.within(), entry = { key }
      assert.equal(slug, JSON.parse(fs.readFileSync(join(s.state, 'pending.json'), 'utf8')).actions[0]?.input.voyage ?? slug); assert.ok(slug)
      for (const [line, out] of [[['out', key, 'x'], true], [['in', key, '2026-01-01T00:00:00Z', slug], false]]) { book.add(line); assert.equal(book.outs(entry), out) }
    }
  }
})

test('a press said not to be saved is never sent by itself, even when it couldn\'t be taken back', async () => {
  for (const request of presses) {
    const s = setup(), h = await host(s), r = request(s)
    const files = require('../private-files.cjs'), write = files.writeJson
    let n = 0
    files.writeJson = (file, value) => {
      if (!file.endsWith('pending.json')) return write(file, value)
      if (n++ === 0) write(file, value)
      throw Object.assign(new Error('full'), { code: 'ENOSPC' })
    }
    try { assert.equal(await h.act(r), 'not-saved'); await h.port.close() } finally { files.writeJson = write }
    assert.equal(s.pending().actions[0].state, 'sending', 'Left on disk')
    const again = await reopen(s)
    await again.settle()
    assert.equal(s.records().length, 0)
    assert.equal(again.read().sitting[r.target].said, wordsOf(r))
    assert.match(pages(again.read()), closedBefore)
    await again.act(r)
    await again.settle()
    assert.equal(again.read().sitting[r.target].state, 'recorded')
    assert.equal(recordedIn(s).length, 1)
  }
})

test('a press that couldn\'t be taken back is taken back on the next poll', async () => {
  const s = setup(), h = await host(s)
  const files = require('../private-files.cjs'), write = files.writeJson
  let n = 0
  files.writeJson = (file, value) => {
    if (!file.endsWith('pending.json')) return write(file, value)
    if (n++ === 0) write(file, value)
    throw Object.assign(new Error('full'), { code: 'ENOSPC' })
  }
  try { assert.equal(await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' }), 'not-saved') } finally { files.writeJson = write }
  assert.equal(s.pending().actions.length, 1)
  await h.settle()
  assert.deepEqual(s.pending().actions, [])
})

test('an interrupted or refused press keeps its words over any number of restarts', async () => {
  for (const request of presses) for (const cut of [true, false]) {
    const s = setup(), r = request(s)
    if (cut) await cutOff(s, r)
    else {
      const h = await host(s)
      s.mode('refuse')
      await h.act(r)
      await h.port.sitting.idle()
      await h.port.close()
      s.mode('')
    }
    for (let i = 0; i < 3; i++) {
      const h = await reopen(s), p = h.read().sitting[r.target]
      assert.deepEqual([p?.state, p?.said], ['refused', wordsOf(r)], 'Restart ' + i)
      await h.port.close()
    }
    assert.equal(s.records().length, 1, 'Nothing was sent without a press')
  }
})

test('a new press after several restarts still looks the earlier send up first', async () => {
  for (const request of presses) for (const words of [r => r, reworded]) {
    const s = setup(), r = request(s), land = await cutOff(s, r)
    for (let i = 0; i < 2; i++) await (await reopen(s)).port.close()
    const h = await reopen(s)
    land()
    await h.act(words(r))
    await h.settle()
    assert.equal(s.records().length, 1, 'The new one was never sent')
    assert.equal(recordedIn(s).length, 1)
    const p = h.read().sitting[r.target]
    assert.deepEqual([p.state, p.reason], words === reworded ? ['stale', 'earlier_recorded'] : ['recorded', undefined])
  }
})

test('what is kept over a restart goes once its question or handback is settled', async () => {
  for (const request of presses) {
    const s = setup(), r = request(s)
    await cutOff(s, r)
    const h = await reopen(s)
    edit(s, (data, all) => {
      if (r.action === 'answer') {
        all.push(e('build-marlotte', 'decision', { question: 'x', status: 'resolved', resolution: 'Theirs' }, { supersedes: r.target, seq: 90000 }))
        data.briefs['build-marlotte'].decisions = data.briefs['build-marlotte'].decisions.filter(d => d.entry !== r.target)
      } else if (r.action === 'return') all.push(e('build-marlotte', 'acceptance', { assignment: r.target, accepted_by: 'first-mate', judgment: 'Theirs' }, { seq: 90000 }))
      // Only their own accept closes a result to them, so here a crew member sends it back.
      else all.push(e('build-marlotte', 'return', { assignment: r.target, handback: all.findLast(x => x.kind === 'handback' && x.body.assignment === r.target).id, reason: 'Theirs' }, { seq: 90000 }))
    })
    await h.settle()
    const p = h.read().sitting[r.target]
    assert.deepEqual([p.state, p.reason, p.said], ['stale', undefined, wordsOf(r)])
    assert.match(pages(h.read()), r.action === 'answer' ? elsewhere : /already accepted or sent back/)
    await h.port.close()
    const last = await reopen(s)
    assert.deepEqual(s.pending().actions, [])
    assert.equal(last.read().sitting[r.target], undefined)
  }
})

test('the same words pressed again as the cut-off send lands are recorded once', async () => {
  for (const request of presses) {
    const s = setup(), r = request(s), land = await cutOff(s, r), h = await reopen(s)
    // It lands after the lookups, as the new send is written down.
    const files = require('../private-files.cjs'), write = files.writeJson
    let n = 0
    files.writeJson = (file, value) => {
      // The first write takes the press; the second comes right before the send.
      if (file.endsWith('pending.json') && landedAs('sending')(value.actions) && ++n === 2) land()
      return write(file, value)
    }
    try { await h.act(r); await h.port.sitting.idle() } finally { files.writeJson = write }
    assert(n >= 2)
    await h.settle()
    assert.equal(recordedIn(s).length, 1)
    assert.equal(new Set(s.records().map(x => x.key)).size, 1)
    assert.equal(h.read().sitting[r.target].state, 'recorded')
  }
})

test('a send that lands after its ten lookups is shown as recorded, never beside Not recorded', async () => {
  for (const request of presses) {
    const s = setup(), r = request(s), land = await cutOff(s, r), h = await reopen(s)
    for (let i = 0; i < 12; i++) await h.port.sitting.resume()
    const before = lookups(s).length
    await h.port.sitting.resume()
    assert.equal(lookups(s).length, before, 'No longer looked up')
    land()
    // Until its key is looked up again, nothing says it wasn't recorded.
    await h.port.refresh()
    assert.doesNotMatch(pages(h.read()), /Not recorded/)
    await h.settle()
    assert.equal(h.read().sitting[r.target].state, 'recorded')
    assert.doesNotMatch(pages(h.read()), /Not recorded/)
    assert.equal(s.records().length, 1)
  }
  const s = setup(), asked = approval(s), h = await host(s)
  const land = await sentThenOutrun(s, h, asked, 'Approve')
  for (let i = 0; i < 12; i++) await h.port.sitting.resume()
  land()
  await h.settle()
  assert.equal(h.read().sitting[asked.id].state, 'recorded')
})

test('an earlier cut-off press doesn\'t come back once a later one was recorded', async () => {
  for (const request of presses) {
    const s = setup(), r = request(s)
    await cutOff(s, r)
    const h = await reopen(s)
    await h.act(reworded(r))
    await h.settle()
    assert.equal(h.read().sitting[r.target].state, 'recorded')
    await h.port.close()
    const again = await host(s)
    assert.equal(again.read().sitting[r.target], undefined)
    assert.deepEqual(s.pending().actions, [])
  }
})

// What a window is left showing: it reads the journal only when it is told the journal changed.
function redrawn(h) {
  const push = h.changes.push.bind(h.changes)
  let view = h.read()
  h.changes.push = name => {
    if (name === 'voyage-changed') setImmediate(() => { view = h.read() })
    return push(name)
  }
  return () => new Promise(done => setImmediate(() => done(view)))
}
const newer = s => edit(s, data => { data.briefs['build-marlotte'].voyage.through += 1 })
const unlisted = (s, target) => edit(s, (data, all) => {
  data.briefs['build-marlotte'].decisions = data.briefs['build-marlotte'].decisions.filter(d => d.entry !== target)
  data.briefs['build-marlotte'].voyage.through += 1
  all.push(e('build-marlotte', 'note', { text: 'Another entry' }, { seq: 940 }))
})

const notListed = /<strong>Not recorded\.<\/strong> This question isn’t in the current list, so you can’t answer it here\.</

test('a window doesn\'t stay on Checking once the check is done', async () => {
  const checking = /Checking whether it was recorded/
  // A lost reply, a new plan, then someone else's answer.
  {
    const s = setup(), asked = approval(s), h = await host(s)
    await sentThenOutrun(s, h, asked, 'Approve')
    const seen = redrawn(h)
    edit(s, (_, all) => all.push(e('build-marlotte', 'decision', { question: 'x', status: 'resolved', resolution: 'Theirs' }, { supersedes: asked.id, seq: 90000 })))
    unlisted(s, asked.id)
    for (let i = 0; i < 14; i++) await h.settle()
    const left = await seen()
    assert.equal(left.sitting[asked.id].state, 'stale')
    assert.doesNotMatch(pages(left), checking)
  }
  // Cut off by a stop, and the brief leaves the open question out. The journal may be too long to read whole.
  for (const mode of ['', 'long']) {
    const s = setup(), r = presses[0](s)
    await cutOff(s, r)
    const h = await reopen(s), seen = redrawn(h)
    s.mode(mode)
    unlisted(s, r.target)
    for (let i = 0; i < 14; i++) await h.settle()
    const left = await seen()
    assert.equal(left.sitting[r.target].state, 'refused', mode)
    assert.doesNotMatch(pages(left), checking)
    assert.match(sittingHTML(left, r.target), notListed)
    assert.equal(s.records().length, 1)
  }
})

test('an answer whose plan is back in force, but whose question is no longer listed, says what beat it and offers no form', async () => {
  const s = setup(), asked = approval(s), h = await host(s)
  replan(s)
  await h.act({ action: 'answer', target: asked.id, answer: 'Approve' })
  await h.settle()
  restore(s)
  unlisted(s, asked.id)
  await h.settle()
  await h.settle()
  const v = h.read(), p = v.sitting[asked.id]
  assert.deepEqual([p.state, p.reason], ['stale', 'plan_replaced'])
  assert.equal(v.decisions.some(d => d.entry === asked.id), false)
  // The host keeps the question without its plan's standing, so the card can only say what beat the answer.
  assert.equal(p.decision.plan, undefined)
  const card = sittingHTML(v, asked.id)
  assert.match(card, /<strong>Not recorded\.<\/strong> The plan changed before your answer was recorded\./)
  assert.match(card, /“Approve”/)
  assert.match(card, />See the current plan</)
  assert.doesNotMatch(card, /<form|You can answer again/)
  nothing(s)
})

test('an accept that lands after a newer handback and its lookups is shown as recorded', async () => {
  for (const cut of [true, false]) for (const polls of [2, 14]) {
    const s = setup(), r = { action: 'accept', target: s.assigned.id, judgment: 'Good.' }
    let h, land
    if (cut) { land = await cutOff(s, r); h = await reopen(s) }
    else {
      h = await host(s)
      s.mode('lost')
      await h.act(r)
      await h.port.sitting.idle()
      let gone, entry
      edit(s, (data, all) => {
        gone = data.recorded.splice(0)
        const i = all.findIndex(x => x.kind === 'acceptance' && x.body.assignment === r.target)
        if (i >= 0) [entry] = all.splice(i, 1)
      })
      s.mode('')
      land = () => edit(s, (data, all) => { data.recorded.push(...gone); if (entry) all.push({ ...entry, seq: 950 }) })
    }
    edit(s, (data, all) => {
      all.push({ ...all.filter(x => x.kind === 'handback' && x.body.assignment === r.target).at(-1), id: 've_hb2', seq: 930 })
      for (const a of data.briefs['build-marlotte'].assignments) if (a.entry === r.target && a.handback) a.handback.entry = 've_hb2'
    })
    newer(s)
    for (let i = 0; i < polls; i++) await h.settle()
    assert.notEqual(h.read().sitting[r.target].state, 'recorded')
    const seen = redrawn(h)
    land()
    newer(s)
    for (let i = 0; i < 4; i++) await h.settle()
    const left = await seen()
    assert.equal(left.sitting[r.target].state, 'recorded', `cut ${cut}, ${polls} polls`)
    assert.doesNotMatch(pages(left), /Not recorded/)
    assert.equal(s.records().length, 1)
  }
})

test('a refused answer beaten by the owner\'s own earlier one says so', async () => {
  const s = setup(), r = presses[0](s), land = await cutOff(s, r), h = await reopen(s)
  s.mode('refuse')
  await h.act(reworded(r))
  await h.port.sitting.idle()
  s.mode('')
  land()
  for (let i = 0; i < 3; i++) await h.settle()
  const p = h.read().sitting[r.target]
  assert.deepEqual([p.state, p.reason], ['stale', 'earlier_recorded'])
  assert.doesNotMatch(card(h, r.target), elsewhere)
})

test('while the connection is lost, an answer still in doubt says when it will be checked', async () => {
  const s = setup()
  const h = await host(s)
  s.mode('lost')
  await h.act({ action: 'answer', target: s.open.id, answer: 'Marlotte' })
  await h.port.sitting.idle()
  assert.match(pages(h.read()), /<strong>Checking whether it was recorded…<\/strong>/)
  s.mode('down')
  await h.port.refresh()
  await h.port.sitting.idle()
  const v = h.read()
  assert.equal(v.lost, 'unreachable')
  assert.match(sittingHTML(v, s.open.id), /<strong>Not confirmed yet\.<\/strong> Marlotte will check when the connection is back\.<\/p>/)
  assert.match(journalHTML(v), /<span>· Not confirmed yet<\/span>/)
  assert.doesNotMatch(pages(v) + sittingHTML(v, s.open.id) + sittingName(v), /Checking whether|Recording|recording your/)
  s.mode('')
  await h.settle()
  assert.equal(h.read().sitting[s.open.id].state, 'recorded')
  assert.equal(s.records().length, 1, 'Looked up, not sent again')
})

test('a target settled another way is looked up again, though no entry came after', async () => {
  const s = setup(), r = { action: 'accept', target: s.assigned.id, judgment: 'Good.' }
  await cutOff(s, r)
  const h = await reopen(s)
  edit(s, (data, all) => {
    all.push({ ...all.filter(x => x.kind === 'handback' && x.body.assignment === r.target).at(-1), id: 've_hb2', seq: 930 })
    for (const a of data.briefs['build-marlotte'].assignments) if (a.entry === r.target && a.handback) a.handback.entry = 've_hb2'
  })
  newer(s)
  for (let i = 0; i < 14; i++) await h.settle()
  const seen = redrawn(h)
  edit(s, (_, all) => all.push(e('build-marlotte', 'acceptance', { assignment: r.target, accepted_by: 'first-mate', judgment: 'Elsewhere.' }, { seq: 940 })))
  for (let i = 0; i < 14; i++) await h.settle()
  const left = await seen()
  assert.ok(left.steps.find(x => x.assignment?.entry === r.target).assignment.accepted)
  assert.notEqual(left.sitting[r.target].state, 'unknown')
  assert.doesNotMatch(pages(left), /Checking whether it was recorded/)
  assert.equal(s.records().length, 1)
})

test('an answer not recorded whose question left the list offers the Voyage, not another try', async () => {
  const s = setup(), h = await host(s)
  s.mode('refuse')
  await h.act({ action: 'answer', target: s.asked.id, answer: 'Yes' })
  await h.port.sitting.idle()
  s.mode('')
  const again = /[Tt]ry again|data-asserted|Marlotte records this/
  // Still listed, it can be tried again.
  assert.match(card(h, s.asked.id), /<form[\s\S]*Try again|<form[\s\S]*try again/)
  const v = h.read(), gone = { ...v, decisions: v.decisions.filter(d => d.entry !== s.asked.id) }
  for (const p of [{}, { reason: 'interrupted' }, { reason: 'too_large' }, { decision: undefined, question: 'Q?' }]) {
    const was = { ...gone, sitting: { [s.asked.id]: { ...v.sitting[s.asked.id], ...p } } }
    const html = sittingHTML(was, s.asked.id).match(/<article data-decision[\s\S]*?<\/article>/)[0]
    assert.match(html, notListed)
    assert.match(html, /<button type="button" data-slug="build-marlotte">Open Voyage<\/button>/)
    assert.doesNotMatch(html, again)
    assert.doesNotMatch(html, /<form/)
    assert.match(sittingOutcome(was, s.asked.id), notListed)
  }
  // These already say why, and ask for no other try.
  for (const [reason, why] of [['not_found', /no longer in the journal\./], ['forbidden', /isn’t allowed to record answers here\./]]) {
    const html = sittingHTML({ ...gone, sitting: { [s.asked.id]: { ...v.sitting[s.asked.id], reason } } }, s.asked.id)
    assert.match(html, why)
    assert.match(html, />Open Voyage<\/button>/)
    assert.doesNotMatch(html, again)
  }
})
