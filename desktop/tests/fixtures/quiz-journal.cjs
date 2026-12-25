'use strict'
// One made-up quiz and a Voyage journal to answer it into: a stand-in for the pinned CLI that
// keeps entries by idempotency key and refuses a second supersede, as the Engine does.
// `mode` makes it fail: 'down' never connects, 'lost' records and then says nothing,
// 'silent' says nothing and records nothing.
const { planPage } = require('../../ship-search.cjs'), { carry, stepsOf } = require('../../plan-lines.cjs')
const fs = require('node:fs'), { join } = require('node:path'), { createHash } = require('node:crypto')

const { write } = require('../../decision-text.cjs'), { left } = require('./known.cjs')
// As decision-text.cjs takes them.
const quiz = [
  { question: 'Who should get a reminder?', why: 'This decides whether students need a setting.', recommended: 'Everyone with a class', reason: 'Most people who miss a class forgot it.',
    choices: [{ choice: 'Everyone with a class', about: 'They can turn it off.' }, { choice: 'Only people who ask for one', about: 'They find it in Settings.' }] },
  { question: 'How should it arrive?', recommended: 'On the lock screen',
    choices: [{ choice: 'On the lock screen', about: 'Free with the app.' }, { choice: 'As a text message', about: 'About 4¢ each.' }, { choice: 'By email', about: 'Free, and easy to miss.' }] },
  { question: 'Which classes should send one first?', recommended: 'Weekly classes', choices: [{ choice: 'Weekly classes' }, { choice: 'Workshops' }, { choice: 'Private lessons' }] },
]

function journal(dir) {
  const home = join(dir, 'engine'), state = join(dir, 'state'), cli = join(dir, 'fake'), store = join(home, 'entries.json')
  for (const d of [home, state]) fs.mkdirSync(d, { mode: 0o700 })
  // Here one folder is both the crew's and the one for answers not sent yet.
  left(state, { besides: ['pending.json'] })
  fs.writeFileSync(store, '[]')
  fs.writeFileSync(cli, `#!${process.execPath}
const fs = require('node:fs'), store = ${JSON.stringify(store)}, args = process.argv
const at = n => args.includes(n) ? args[args.indexOf(n) + 1] : undefined
const op = at('call'), key = at('--idempotency-key'), input = JSON.parse(at('--input')), v = Number(at('--op-version'))
const [kind, id] = at('--caller').split(':')
const mode = fs.existsSync(${JSON.stringify(join(home, 'mode'))}) ? fs.readFileSync(${JSON.stringify(join(home, 'mode'))}, 'utf8') : ''
if (mode === 'down') process.exit(2)
if (mode === 'silent') process.exit(9)
const all = JSON.parse(fs.readFileSync(store, 'utf8'))
const say = (ok, x) => { console.log(JSON.stringify({ ok, ...x, receipt: { op, v, caller: { kind, id } } })); process.exit(ok ? 0 : 1) }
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
  const entries = () => JSON.parse(fs.readFileSync(store, 'utf8')), put = all => fs.writeFileSync(store, JSON.stringify(all))
  // What quiz_ask records, under First mate's binding.
  const ask = (voyage, questions = quiz) => put([...entries(), ...questions.map((q, i) => {
    const n = entries().length + i + 1
    return { id: 've_' + n, seq: n, key: 'tool-' + n, voyage, kind: 'decision', level: 'recorded', caller: 'agent:first-mate@marlotte',
      body: { ...write(q), status: 'requested', waiting_on: 'owner' } }
  })])
  // What voyage_plan records, under the same binding (tests/marlotte-tools.cjs runs the tool itself). `over` moves the
  // waiting question to this plan. Gives the question's entry.
  let last, open
  const plan = (voyage, titles, { ask = true, over, page, lines } = {}) => {
    const add = x => { const n = entries().length + 1, e = { id: 've_' + n, seq: n, key: 'plan-' + n, voyage, level: 'recorded', caller: 'agent:first-mate@marlotte', ...x }; put([...entries(), e]); return e }
    last = add({ kind: 'plan', ...(last ? { supersedes: last.id } : {}), ...(page || lines ? { refs: carry(page ? [{ kind: 'url', id: 'marlotte:page/' + page }] : [], false, lines) } : {}), body: { revision: (last?.body.revision ?? 0) + 1, steps: titles.map((x, i) => ({ id: 's' + (i + 1), ...(typeof x === 'string' ? { title: x } : x), status: 'waiting' })) } })
    if (ask) open = add({ kind: 'decision', ...(over && open ? { supersedes: open.id } : {}), refs: [{ kind: 'url', id: last.id }], body: { question: 'Approve this plan?', options: ['Approve', 'Ask for changes'], status: 'requested', waiting_on: 'owner' } })
    return open?.id
  }
  // The Sitting and the quiz over it, joined the way journal.cjs joins them. A record is read back by refresh().
  // `more` are other Voyages listed beside the one on screen, which can go: `lists` says what is listed now.
  function start(voyage, changed = () => {}, more = []) {
    const binding = { cli, cliHash: createHash('sha256').update(fs.readFileSync(cli)).digest('hex'), home, state }
    let shown, lists = [voyage, ...more], elsewhere = new Map()
    const refresh = async () => {
      const read = voyage => {
      const all = entries().filter(x => !more.length || x.voyage === voyage.slug), live = all.filter(x => !all.some(y => y.supersedes === x.id))
      return { all, view: { state: 'ready', voyage: { status: 'open', ...voyage, through: all.length }, steps: live.filter(x => x.kind === 'plan').flatMap(stepsOf), ...(live.some(x => x.kind === 'plan') ? { revision: live.find(x => x.kind === 'plan').body.revision, page: planPage(live.find(x => x.kind === 'plan')) } : {}), earlier: [],
        decisions: live.filter(x => x.body.status === 'requested').map(x => ({ entry: x.id, seq: x.seq, by: 'first-mate', question: x.body.question, options: x.body.options ?? [], recommendation: x.body.recommendation, waiting: x.body.waiting_on })),
        decided: live.filter(x => x.body.status === 'resolved').reverse().map(x => ({ entry: x.id, question: x.body.question, resolution: x.body.resolution })) } }
      }
      shown = read(voyage)
      elsewhere = new Map(lists.filter(v => v !== voyage).map(v => [v.slug, read(v)]))
      host.follow()
    }
    const sitting = require('../../sitting.cjs').open(binding, { read: async () => ({ all: entries(), partial: false }),
      changed: s => { changed(); if (s === 'recorded' || s === 'stale') void refresh().then(changed) } })
    const host = require('../../quiz.cjs').open({ sitting, now: slug => !slug || slug === voyage.slug ? shown : elsewhere.get(slug), voyages: () => shown ? lists.filter(v => (v.status ?? 'open') === 'open').map(v => v.slug) : [],
      gone: slug => !!shown && !lists.some(v => v.slug === slug), changed })
    void refresh()
    const idle = async () => { await sitting.idle(); await refresh(); await new Promise(go => setImmediate(go)) }
    return { host, sitting, refresh, idle, choose: async v => { voyage = v; await refresh() }, list: async all => { lists = all; await refresh() }, view: () => ({ ...shown.view, sitting: sitting.view(shown.view), quiz: host.view(voyage.slug) }), resume: async () => { await sitting.resume(shown.view); await idle() } }
  }
  return { state, start, entries, put, ask, plan, mode: m => fs.writeFileSync(join(home, 'mode'), m) }
}
// First mate's conversation, as own-session.cjs keeps it: which press carries each answer, by its key. With `leaves`,
// a message that doesn't go stays as one 'not-sent' or 'unsure', with its own Send, which `resend` presses.
function conversation(host, { takes = true, asks = true, kept = {} } = {}) {
  const t = { thread: [], takes, asks, waits: false, known: true, kept, tries: 0, left: [], heard: () => t.thread.filter(i => i.kind === 'you' && !i.stuck).map(i => i.text) }
  const hears = (text, about, keys) => { t.thread.push({ kind: 'you', at: new Date().toISOString(), text, about, keys }); for (const k of keys) t.kept[k] = t.waits ? 'waiting' : 'sent' }
  const same = key => Object.keys(t.kept).filter(k => t.kept[k] === t.kept[key])
  // One that didn't go is a line of the conversation too, until it goes or is taken back.
  const gone = m => { t.left = t.left.filter(x => x !== m); t.thread = t.thread.filter(i => i !== m?.line) }
  t.resend = key => {
    const m = t.left.find(m => m.keys.includes(key))
    if (m) { gone(m); hears(m.text, m.about, m.keys) } else for (const k of same(key)) t.kept[k] = 'sent'
    return true
  }
  host.connect({ asks: () => t.asks, thread: () => t.thread, carries: i => i.keys ?? [], waiting: () => t.asking, working: () => !!t.working, changed() {}, load() {}, lost: () => !!t.lost, stopped: () => t.stopped, spoke() { t.stopped = undefined },
    withdraw: key => {
      const m = t.left.find(m => m.keys.includes(key))
      if (t.kept[key] === 'unsure') return false
      for (const k of m ? m.keys : same(key)) delete t.kept[k]
      gone(m)
      return true
    }, delivered: () => t.known ? { ...t.kept } : undefined, again: t.resend,
    write: async (text, about, keys = []) => { t.tries++; if (t.takes) hears(text, about, keys); else if (t.leaves) { const line = { kind: 'you', at: new Date().toISOString(), text, about, keys, stuck: t.leaves }; t.thread.push(line); t.left.push({ text, about, keys, line }); for (const k of keys) t.kept[k] = t.leaves } return t.takes } })
  return t
}
// Journals in `base`, each with an app on the Voyage `V` and the presses the owner makes in it.
function worlds(base, V) {
  const TITLED = { slug: V, title: 'Reminders', goal: 'Nobody forgets a class.' }
  let n = 0
  const world = async function world({ asked = true } = {}) {
    const dir = join(base, String(n++))
    fs.mkdirSync(dir)
    const j = journal(dir)
    if (asked) j.ask(V)
    const w = { ...j, app: j.start(TITLED) }
    // The app closed and opened again: what it held in memory is gone.
    w.restart = async () => { w.app = j.start(TITLED); await w.app.idle() }
    w.quiz = () => w.app.host.view(V)
    w.press = (i, r) => w.app.host.act({ question: w.quiz().questions[i].entry, ...r }, V)
    w.answer = async (i, pick, words = '') => { w.press(i, { action: 'answer', ...(pick === undefined ? {} : { pick }), words }); await w.app.idle() }
    w.skip = i => w.press(i, { action: 'skip' })
    w.states = () => w.quiz().answers.map(a => a && (a.skipped ? 'skipped' : a.state))
    w.given = () => w.entries().filter(x => x.body.status === 'resolved')
    return w
  }
  return Object.assign(world, { TITLED })
}
module.exports = { Moved: require('../../sitting.cjs').Moved, quiz, journal, worlds, conversation }
