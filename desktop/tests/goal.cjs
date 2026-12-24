'use strict'
// node --test desktop/tests/goal.cjs
const test = require('node:test'), assert = require('node:assert/strict')
const { instructions } = require('../goal.cjs')

test('First mate asks a quiz with its tool, never in a reply', () => {
  const told = instructions('first-mate', 'First mate')
  assert.match(told, /mcp__marlotte__quiz_ask/)
  assert.doesNotMatch(told, /```|AskUserQuestion/)
  assert.doesNotMatch(instructions('engineer', 'Engineer'), /quiz/)
  // The name that server gives it, so the words and the tool can't part.
  assert.match(require('node:fs').readFileSync(require.resolve('../tools-server.cjs'), 'utf8'), /name: 'quiz_ask'/)
  assert.deepEqual(Object.keys(require('../tools-main.cjs').config({ crew: { hostDir: '/x' }, cli: '/c', home: '/h' }, '/b').mcpServers), ['marlotte'])
})
