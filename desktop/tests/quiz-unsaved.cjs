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
  assert.match(quizHTML(quiz, { at: -1, begun: [{ said: 'By email', keys: ['k'], entries: ['ve_1'], why: 'change' }] }, of), /Your answers<[\s\S]*Change not sent</)
  const failed = quizHTML(quiz, { at: -1, unsaved: [{ at: 1, why: 'not-saved', said: 'By email', change: true }] }, of)
  assert.match(failed, /Your answers<[\s\S]*Your change wasn’t saved: “How should it arrive\?”<[\s\S]*<p data-stands>“One” still stands\.<\/p>\s*<p data-said-label>The change that wasn’t saved:<\/p>\s*<blockquote>By email<[\s\S]*data-quiz-unsaved="1">Go back to it</)
  assert.doesNotMatch(failed, /That’s settled/)
  // A long one keeps its own words, folded as every long answer is.
  quiz.answers[1] = { pick: undefined, words: 'Only if <b>they</b> asked. '.repeat(20).trim(), state: 'recorded' }
  assert.match(quizHTML(quiz, { at: -1, unsaved: [{ at: 1, why: 'not-saved', said: 'By email', change: true }] }, of), /<p data-stands>Your earlier answer still stands:<\/p>\s*<details data-said[^>]*><summary><span>“Only if &lt;b&gt;they[^<]*”<\/span><span data-more>Show all<[\s\S]*The change that wasn’t saved:<[\s\S]*By email/)
})
