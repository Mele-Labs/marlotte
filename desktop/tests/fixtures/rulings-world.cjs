'use strict'
// For rulings.cjs: a Voyage with a reported step and a question, and a stand-in for First mate's conversation.
const { after } = require('node:test')
const fs = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path'), { createHash } = require('node:crypto')
const { journal } = require('./quiz-journal.cjs')
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'rulings-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const V = 'reminders', MATE = 'agent:first-mate@marlotte', PAST = '2026-12-01T00:00:00Z'
let n = 0

// First mate reported step one and asked an ordinary decision about its plan. `talk` is its conversation:
// `kept` and `since` are its record on disk, so they outlive a restart.
function world({ since = PAST } = {}) {
  const dir = join(base, String(n++))
  fs.mkdirSync(dir)
  const j = journal(dir), w = { ...j, kept: {}, since, thread: [], takes: true, known: true, how: 'sent', mine: new Set() }
  const put = (id, kind, body, more) => j.put([...j.entries(), { id, seq: j.entries().length + 1, key: 'k-' + id, voyage: V, kind, level: 'recorded', caller: MATE, body, ...more }])
  w.record = put
  put('ve_plan', 'plan', { revision: 1, steps: [{ id: 's1', title: 'Choose how reminders arrive', status: 'done' }] })
  put('ve_work', 'assignment', { step: 's1', holder: { role: 'engineer' } })
  put('ve_back', 'handback', { assignment: 've_work', outcome: 'They arrive by email.' })
  put('ve_ask', 'decision', { question: 'Go ahead?\nIt starts the work.', status: 'requested', waiting_on: 'owner', options: ['Yes\nToday', 'Not yet'] }, { refs: [{ kind: 'url', id: 've_plan' }] })
  // The stand-in keeps no time, and the Engine does.
  const all = () => j.entries().map(x => ({ recorded_at: new Date().toISOString(), ...x }))
  w.start = (shown = V) => {
    const binding = { cli: join(dir, 'fake'), cliHash: createHash('sha256').update(fs.readFileSync(join(dir, 'fake'))).digest('hex'), home: join(dir, 'engine'), state: j.state, ...(w.slot ? { state: w.slot.state, repo: w.slot.repo, crew: w.slot } : {}) }
    w.view = () => ({ state: 'ready', voyage: { slug: V, title: 'Reminders', status: 'open', through: j.entries().length }, earlier: [],
      steps: [{ assignment: { entry: 've_work', handback: { entry: all().findLast(x => x.kind === 'handback').id } } }],
      decisions: [{ entry: 've_ask', question: 'Go ahead?', options: ['Yes\nToday', 'Not yet'], waiting: 'owner' }] })
    w.sitting = require('../../sitting.cjs').open(binding, { read: async () => ({ all: all(), partial: false }), changed: () => {} })
    w.rulings = require('../../rulings.cjs').open({ pressed: x => w.mine.has(x.id) || w.sitting.pressed(x), saw: w.sitting.saw, told: x => w.sitting.told(x), now: () => shown === V ? { slug: V, title: 'Reminders', all: all() } : { slug: shown, title: 'Other', all: [] }, read: async () => { if (w.unreadable) throw Error('no'); return all() }, changed() { w.moved = (w.moved ?? 0) + 1 } })
    w.rulings.connect({ asking: () => [], stopped: () => w.stopped, thread: () => w.seen ?? [], leave: key => { w.kept[key] = 'dropped'; return true }, since: () => w.since, began: () => w.began, load() {}, delivered: () => w.known ? { ...w.kept } : undefined,
      again: (key, by) => { w.again = key; w.by = by; w.kept[key] = 'sent'; return true },
      write: async (text, about, keys, by) => { w.by = by; if (w.takes) { w.thread.push(text); w.about = about; for (const k of keys) w.kept[k] = w.how } return w.takes } })
    // A poll that reached the Engine.
    w.poll = async () => { await w.sitting.resume(w.view()); await w.sitting.idle(); w.rulings.follow(); await new Promise(go => setImmediate(go)) }
  }
  // Packages the app again, as desktop/package.mjs does: each build has a slot of its own in the same crew's folder.
  w.build = () => {
    const where = { home: join(dir, 'engine'), repo: join(dir, 'repo'), ship: 'demo' }
    if (!w.slot) {
      for (const name of ['repo', 'engine.crew-hosts/demo', 'engine.crew-worktrees/demo']) fs.mkdirSync(join(dir, name), { recursive: true, mode: 0o700 })
      require('../fixture-enroll.cjs').enroll(where)
    }
    w.slot = { ...where, ...require('../../crew-state.cjs').stage(where) }
    w.start()
  }
  w.start()
  w.press = async (action, words, target = action === 'answer' ? 've_ask' : 've_work') => {
    const view = w.view(), on = view.steps?.find(s => s.assignment?.entry === target)?.assignment.handback?.entry
    w.sitting.act({ action, target, [{ answer: 'answer', accept: 'judgment', return: 'reason' }[action]]: words, ...(action === 'answer' ? {} : { handback: on }) }, view)
    await w.sitting.idle(); w.rulings.follow(); await new Promise(go => setImmediate(go))
  }
  w.told = () => w.rulings.beside(w.sitting.view(w.view())).told.map(t => [t.kind, t.how])
  return w
}
module.exports = { world, V, MATE }
