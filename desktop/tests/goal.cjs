'use strict'
// node --test desktop/tests/goal.cjs
const test = require('node:test'), assert = require('node:assert/strict')
const { block, words, planOf } = require('../goal.cjs')
const reply = (kind, x, before = 'Here it is.', after = '') => `${before}\n\`\`\`${kind}\n${typeof x === 'string' ? x : JSON.stringify(x)}\n\`\`\`${after}`
const plan = { title: 'Greet', steps: [{ title: 'Write it', outcome: 'It says hello' }] }

test('one block that ends the reply is read, and the conversation shows only the words', () => {
  assert.deepEqual(block(reply('quiz', { q: 1 }), 'quiz'), { q: 1 })
  assert.equal(words(reply('quiz', { q: 1 }), 'quiz'), 'Here it is.')
  assert.deepEqual(block(reply('quiz', { q: 'use ``` here' }) + '\n\n', 'quiz'), { q: 'use ``` here' })
})
test('anything else is only words', () => {
  for (const text of [undefined, '', 'plain', reply('quiz', '{broken'), reply('quiz', { q: 1 }, '', '\nand more'),
    reply('quiz', { q: 1 }) + '\n' + reply('quiz', { q: 2 }), reply('quizzes', { q: 1 })]) assert.equal(block(text, 'quiz'), undefined, String(text))
  assert.equal(block(reply('quiz', { q: 1 }), 'plan'), undefined)
})
test('a plan needs a title and one to five whole steps', () => {
  assert.deepEqual(planOf(reply('plan', plan)).steps, [{ id: 's1', title: 'Write it', outcome: 'It says hello' }])
  for (const bad of [{ ...plan, title: ' ' }, { ...plan, steps: [] }, { ...plan, steps: Array(6).fill(plan.steps[0]) },
    { ...plan, steps: [{ title: 'No outcome' }] }, { ...plan, steps: [null] }, { ...plan, title: '\ud800' }]) assert.equal(planOf(reply('plan', bad)), undefined)
})
test('long words are cut to what the journal holds, never mid-character', () => {
  const { title } = planOf(reply('plan', { ...plan, title: '⛵️é'.repeat(60) }))
  assert.ok(Buffer.byteLength(title) <= 80 && title.isWellFormed() && title.endsWith('…'))
})
