'use strict'
// A stand-in for the pinned CLI, as a program: it answers from fixture.json in its home, and `mode` beside that makes it fail.
module.exports = `#!${process.execPath}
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
`
