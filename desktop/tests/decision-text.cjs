'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { write, read, answer, readAnswer, optionsOf, unclear } = require('../decision-text.cjs')

const asked = { question: 'Who should get a reminder?', why: 'This decides what Settings needs.', choices: [{ choice: 'Everyone', about: 'They can turn it off.' }, { choice: 'Only people who ask' }], recommended: 'Everyone', reason: 'Most people forget.' }
test('a question reads back as it was written', () => {
  const body = write(asked)
  assert.deepEqual(body, { question: 'Who should get a reminder?\nThis decides what Settings needs.', options: ['Everyone\nThey can turn it off.', 'Only people who ask'], recommendation: 'Everyone\nMost people forget.' })
  assert.deepEqual(read(body), { ...asked, choices: [{ choice: 'Everyone', about: 'They can turn it off.', recommended: true }, { choice: 'Only people who ask', recommended: false }] })
  assert.equal(write({ question: 'Which\n one? ', choices: [] }).question, 'Which one?', 'what is named stays on one line')
})
test('a decision with single lines reads as it did', () => {
  assert.deepEqual(read({ question: 'Ship it?', options: ['Yes', 'No'], recommendation: 'Yes, today' }), { question: 'Ship it?', choices: [{ choice: 'Yes', recommended: false }, { choice: 'No', recommended: false }], recommended: 'Yes, today' })
  assert.deepEqual(read({ question: 'Ship it?' }), { question: 'Ship it?', choices: [] })
  assert.deepEqual(readAnswer(['Yes', 'No'], 'Yes'), { pick: 0, choice: 'Yes', words: '' })
  assert.deepEqual(readAnswer(['Yes', 'No'], 'Next week\nmaybe'), { words: 'Next week\nmaybe' })
})
test('a choice, words, or both', () => {
  const { options } = write(asked)
  for (const [choice, words, text, back] of [['Everyone', '', 'Everyone', { pick: 0, choice: 'Everyone', words: '' }], ['Everyone', ' Not in\nAugust ', 'Everyone\nNot in\nAugust', { pick: 0, choice: 'Everyone', words: 'Not in\nAugust' }],
    [undefined, 'Everyone', '\nEveryone', { words: 'Everyone' }]]) {
    assert.equal(answer(options, choice, words), text)
    assert.deepEqual(readAnswer(options, text), back)
  }
  assert.equal(answer([], undefined, 'By post'), 'By post')
  assert.equal(answer(options, undefined, ' '), '')
})
test('an answer’s options are found on the question it replaced, through a changed answer', () => {
  const all = { q: { body: { options: ['A', 'B'] } }, a: { was: 'q', body: { options: [] } }, b: { was: 'a', body: {} }, lone: { body: {} }, x: { was: 'y', body: {} }, y: { was: 'x', body: {} } }
  const of = d => optionsOf(all[d], e => all[e.was])
  assert.deepEqual([of('q'), of('a'), of('b')], [['A', 'B'], ['A', 'B'], ['A', 'B']])
  assert.deepEqual([of('lone'), of('x'), of('none')], [undefined, undefined, undefined], 'none found, and a loop ends')
})
test('choices that could be misread are refused with what to change, and real quizzes pass', () => {
  const of = (...lengths) => ({ question: 'Which?', choices: lengths.map((n, i) => ({ choice: 'Choice ' + i, about: 'x'.repeat(n - 9) })) })
  // How long the choices of three real questions were, the most uneven of them first, and a short one beside a few words.
  for (const lengths of [[120, 116, 165], [160, 143, 96], [76, 98], [12, 60]]) assert.equal(unclear(of(...lengths)), undefined, lengths.join())
  for (const q of require('./fixtures/quiz-journal.cjs').quiz) assert.equal(unclear(q), undefined, q.question)
  assert.match(unclear(of(60, 200, 70)), /“Choice 1” of “Which\?” says far more than the others[^]*200 characters, and the next has 70/)
  for (const choice of ['All of the above', 'none of the above', 'Both of the above.']) assert.match(unclear({ question: 'Which?', choices: [{ choice: 'A' }, { choice: 'B' }, { choice }] }), /own words, or ask each part/)
  for (const choice of ['All of them', 'None', 'Above the plan']) assert.equal(unclear({ question: 'Which?', choices: [{ choice: 'One' }, { choice }] }), undefined, choice)
})
