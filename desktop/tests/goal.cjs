'use strict'
// node --test desktop/tests/goal.cjs
const test = require('node:test'), assert = require('node:assert/strict')
const { instructions } = require('../goal.cjs')

test('First mate asks a quiz with its tool, never in a reply', () => {
  const told = instructions('first-mate', 'First mate')
  assert.match(told, /mcp__marlotte__quiz_ask/)
  assert.doesNotMatch(told, /```|AskUserQuestion/)
  assert.match(told, /names bash as its language/)
  // Every tool it is told to use is one the server has.
  const server = require('node:fs').readFileSync(require.resolve('../tools-server.cjs'), 'utf8')
  for (const [, name] of told.matchAll(/mcp__marlotte__(\w+)/g)) assert.match(server, new RegExp(`name: '${name}'`))
  assert.doesNotMatch(instructions('engineer', 'Engineer'), /quiz/)
  // The name that server gives it, so the words and the tool can't part.
  assert.match(require('node:fs').readFileSync(require.resolve('../tools-server.cjs'), 'utf8'), /name: 'quiz_ask'/)
  assert.deepEqual(Object.keys(require('../tools-main.cjs').session({ cli: '/c', home: '/h' }, '/b').mcpServers), ['marlotte'])
})
