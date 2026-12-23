'use strict'
// One made-up quiz and a Voyage journal to answer it into: a stand-in for the pinned CLI that
// keeps entries by idempotency key and refuses a second supersede, as the Engine does.
// `mode` makes it fail: 'down' never connects, 'lost' records and then says nothing,
// 'silent' says nothing and records nothing.
const fs = require('node:fs'), { join } = require('node:path'), { createHash } = require('node:crypto')

const quiz = { questions: [
  { question: 'Who should get a reminder?', why: 'This decides what the settings page needs.', reason: 'Most people forget at least one class, and turning it off takes one press.', choices: [
    { choice: 'Everyone with a class', about: 'They can turn it off in Settings.', recommended: true },
    { choice: 'Only people who ask', about: 'They turn it on in Settings.' }] },
  { question: 'How should it arrive?', why: 'This decides the cost and who can get one.', reason: 'It costs nothing and is hard to miss.', choices: [
    { choice: 'On the lock screen', about: 'Free. Students need the app.', recommended: true },
    { choice: 'As a text message', about: 'About 4¢ each. Needs a phone number.' }, { choice: 'By email', about: 'Free. Easy to miss.' }] },
  { question: 'Which classes should send one?', why: 'Each kind keeps its own schedule.', several: true, choices: [
    { choice: 'Weekly classes', recommended: true }, { choice: 'Workshops' }, { choice: 'Private lessons' }] },
] }

function journal(dir) {
  const home = join(dir, 'engine'), state = join(dir, 'state'), cli = join(dir, 'fake'), store = join(home, 'entries.json')
  for (const d of [home, state]) fs.mkdirSync(d, { mode: 0o700 })
  fs.writeFileSync(store, '[]')
  fs.writeFileSync(cli, `#!${process.execPath}
const fs = require('node:fs'), store = ${JSON.stringify(store)}, args = process.argv
const at = n => args.includes(n) ? args[args.indexOf(n) + 1] : undefined
const op = at('call'), key = at('--idempotency-key'), input = JSON.parse(at('--input')), v = Number(at('--op-version'))
const mode = fs.existsSync(${JSON.stringify(join(home, 'mode'))}) ? fs.readFileSync(${JSON.stringify(join(home, 'mode'))}, 'utf8') : ''
if (mode === 'down') process.exit(2)
if (mode === 'silent') process.exit(9)
const all = JSON.parse(fs.readFileSync(store, 'utf8'))
const say = (ok, x) => { console.log(JSON.stringify({ ok, ...x, receipt: { op, v, caller: { kind: 'person', id: 'owner' } } })); process.exit(ok ? 0 : 1) }
if (op === 'voyage.entries') say(true, { result: { entries: all.filter(x => x.key === input.key) } })
let entry = all.find(x => x.key === key)
if (!entry) {
  if (input.supersedes && all.some(x => x.supersedes === input.supersedes)) say(false, { error: { code: 'refused', reason: 'already_superseded', message: 'no' } })
  entry = { ...input, id: 've_' + (all.length + 1), seq: all.length + 1, key, caller: at('--caller') }
  fs.writeFileSync(store, JSON.stringify([...all, entry]))
}
if (mode === 'lost') process.exit(9)
say(true, { result: { id: entry.id, seq: entry.seq } })
`, { mode: 0o700 })
  const entries = () => JSON.parse(fs.readFileSync(store, 'utf8'))
  return { binding: { cli, cliHash: createHash('sha256').update(fs.readFileSync(cli)).digest('hex'), home, state }, entries,
    mode: m => fs.writeFileSync(join(home, 'mode'), m), read: async () => ({ all: entries(), partial: false }) }
}
module.exports = { quiz, journal }
