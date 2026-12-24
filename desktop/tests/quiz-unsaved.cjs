'use strict'
// What a finished quiz says of an answer that wasn't saved (components/quiz.ts). The presses are in
// workspace/tools/cards-typing-press.cjs.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path')

test('a finished quiz names a change that wasn’t saved, with the way back, and isn’t settled', t => {
  const out = fs.mkdtempSync(join(require('node:os').tmpdir(), 'quiz-unsaved-'))
  t.after(() => fs.rmSync(out, { recursive: true }))
  require('node:child_process').execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/components/quiz.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
  const { quizHTML } = require(join(out, 'components/quiz.js')), of = { slug: 'reminders', title: 'Reminders' }
  const quiz = { id: 'q', told: 'sent', questions: ['Who gets one?', 'How should it arrive?'].map((question, i) => ({ entry: 've_' + i, question, choices: [{ choice: 'One', recommended: false }] })), answers: [0, 1].map(() => ({ pick: 0, words: '', state: 'recorded' })) }
  assert.match(quizHTML(quiz, { at: -1 }, of), /That’s settled/)
  const failed = quizHTML(quiz, { at: -1, unsaved: [{ at: 1, why: 'not-saved', said: 'By email', change: true }] }, of)
  assert.match(failed, /Your answers<[\s\S]*Your change wasn’t saved: “How should it arrive\?” Your earlier answer still stands\.[\s\S]*data-quiz-unsaved="1">Go back to it</)
  assert.doesNotMatch(failed, /That’s settled/)
})
