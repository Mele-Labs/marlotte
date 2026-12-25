'use strict'
// Every order of what can happen while an update waits, closes or fails, against the rules at the top of updates.cjs and
// closing.cjs. Two events at every pair of waits, and three close together. What is wrong is named with its order.
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { order, EVENTS } = require('./fixtures/orders.cjs')

const at = [...Array(14).keys()]
// The page refuses the first quit, so a yes waits, and the Engine takes its time to stop. That is where most can go wrong.
const WORST = { press: 'bringBack', refuses: 1, slow: 3 }
const HOW = [WORST, { press: 'back' }, { press: 'back', refuses: 1, slow: 3 }, { press: 'bringBack', yes: true, words: true }, { press: 'update', yes: true, refuses: 2 }, { press: 'bringBack', stuck: 1 }, { press: 'back', stuck: 2 }, { press: 'bringBack' }, { press: 'bringBack', fails: true }, { press: 'update' }, { press: 'update', refuses: 1, slow: 3 }, { press: 'update', rests: false }, { press: 'back', rests: false, yes: true }]
// The rest of them end an updater or hold a quit as one of these does.
const FEW = EVENTS.filter(name => !['reason', 'words'].includes(name))

async function all(plans, hows = HOW) {
  const wrong = new Map()
  for (const how of hows) for (const plan of plans) for (const what of await order(plan, how)) if (!wrong.has(what)) wrong.set(what, JSON.stringify({ how, plan }))
  assert.deepEqual([...wrong], [])
}

test('nothing goes wrong by itself, or with one event at any wait', () => all([[], ...at.flatMap(n => EVENTS.map(name => [[n, name]]))]))

test('two events, at any two waits', () => all(at.flatMap(n => at.slice(n).flatMap(m => EVENTS.flatMap(one => EVENTS.map(two => [[n, one], [m, two]])))), [WORST, { press: 'update' }, { press: 'back', yes: true, refuses: 1 }]))

test('three events in a row, at one wait or the next', () => all(at.flatMap(n => [[0, 0], [1, 1], [1, 2]].flatMap(([b, c]) =>
  FEW.flatMap(one => FEW.flatMap(two => FEW.map(three => [[n, one], [n + b, two], [n + c, three]]))))), [WORST]))
