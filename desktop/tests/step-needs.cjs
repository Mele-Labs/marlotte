'use strict'
// node --test desktop/tests/step-needs.cjs. A step that stands still until the owner acts, in the one list of what needs them
// (attention.cjs), and what the Mac is told of it. The Mac is a fake: no notification is sent.
const { test } = require('node:test'), assert = require('node:assert/strict')
const { today, open, words, BLANK } = require('../attention.cjs'), { named, KINDS } = require('../step-needs.cjs')
const view = more => ({ state: 'ready', read: '2026-12-16T21:30:00Z', steps: [], decisions: [], voyage: { slug: 'maps', title: 'Maps', status: 'open' }, voyages: [{ slug: 'maps', title: 'Maps', status: 'open' }], ...more })
const from = (v, own) => today({ journal: () => v, own })()
// What the Mac is asked to show for these, while the owner is away.
function shown(needs) {
  const all = [], source = () => ({ known: true, on: true, heard: true, needs, voyages: [], unchecked: [] })
  open({ source, changed() {}, record: { read: () => ({ ...BLANK, asked: true }), save: () => true }, mac: { where: () => 'away', badge() {}, clear() {}, show: x => all.push(x) } }).look()
  return all
}
const still = (kind, more) => named({ role: 'engineer', of: 'engineer', kind, voyage: 'maps', step: 's1', title: 'SECRET-TITLE', message: 'k1', at: 5, ...more })
test('a step that stands still is one need, and only who has stopped by themselves is called stuck', () => {
  const stuck = Object.fromEntries(KINDS.map(kind => [kind, from(view({ asking: [still(kind)] })).needs.map(n => [n.stuck.join(), n.voyage, n.name, n.at])]))
  for (const kind of KINDS) assert.deepEqual(stuck[kind], [[['stopped', 'no-start', 'not-sent', 'unsure', 'no-mate'].includes(kind) ? 'Engineer' : '', 'maps', 'Maps', 5]], kind)
  // At work on something else, or stopped by the owner, nobody is.
  for (const more of [{ busy: true }, { cut: true }]) assert.deepEqual(from(view({ asking: [still('stopped', more)] })).needs.map(n => n.stuck), [[]])
})
test('the Mac is told of a step without its title, and not of work that only isn’t in the project yet', () => {
  for (const kind of KINDS) {
    const { needs } = from(view({ asking: [still(kind)] })), log = shown(needs)
    assert.equal(log.length > 0, needs[0].stuck.length > 0, kind)
    assert.doesNotMatch(JSON.stringify(log), /SECRET-TITLE/); assert.match(needs[0].title, /SECRET-TITLE/)
    for (const locked of [true, false]) assert.doesNotMatch(JSON.stringify(words(needs, locked, 1)), /SECRET-TITLE/)
  }
  assert.equal(words(from(view({ asking: [still('stopped')] })).needs, false, 1).title, 'Engineer stopped before finishing a step')
})
test('a step whose conversation says the same is listed once, and at Claude’s limit isn’t counted until that ends', () => {
  const talk = more => ({ stopped: () => ({ reading: false, all: [{ id: 'stopped:m1', key: 'role:engineer', inConversation: true, stuck: ['Engineer'], kind: 'stopped', keys: ['k1'], why: 'Stopped', title: 'Engineer stopped before answering you', ...more }] }), settled: () => undefined })
  const all = (own, asking = [still('stopped')]) => from(view({ asking }), own).needs.map(n => [n.id, n.count, n.until, n.more, n.stuck.length])
  assert.deepEqual(all(talk()), [['still:maps:s1-stopped', undefined, undefined, undefined, 1]])
  // The one exception to what is on every screen: only time helps, as the conversation's own row has it.
  assert.deepEqual(all(talk({ kind: 'limit', stuck: [], count: 0, until: 9, why: 'Reached Claude’s limit' })), [['still:maps:s1-stopped', 0, 9, 'Reached Claude’s limit', 0]])
  assert.deepEqual(all(talk({ kind: 'limit', stuck: [], why: 'Can go on' })), [['still:maps:s1-stopped', undefined, undefined, 'Can go on', 0]])
  // About something else, each is its own.
  assert.equal(all(talk({ keys: ['k2'] })).length, 2)
  // What a message never brought is the step's need too.
  let ask
  from(view({ asking: [still('not-sent')] }), { stopped: f => { ask = f; return { reading: false, all: [] } }, settled: () => undefined })
  assert.deepEqual([ask(['k1'], 'maps'), ask(['k2'], 'maps')], [true, false])
})
