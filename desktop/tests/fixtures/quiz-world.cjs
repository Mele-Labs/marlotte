'use strict'
// The app's quiz over a stand-in Engine (quiz-journal.cjs), with what the owner presses in short.
const { after } = require('node:test')
const fs = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path')
const { journal } = require('./quiz-journal.cjs')
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'quiz-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const V = 'reminders', TITLED = { slug: V, title: 'Reminders', goal: 'Nobody forgets a class.' }
let n = 0
async function world({ asked = true } = {}) {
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

module.exports = { world, base, V, TITLED }
