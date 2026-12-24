'use strict'
// The app's quiz over a stand-in Engine (quiz-journal.cjs), in a folder that goes when the tests are done.
const { after } = require('node:test')
const fs = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path')
const { worlds } = require('./quiz-journal.cjs')
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'quiz-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const V = 'reminders', world = worlds(base, V)

module.exports = { world, base, V, TITLED: world.TITLED }
