'use strict'
// node --test desktop/tests/lamp.cjs. The lantern says what the record says, in every world, and at rest it says the same.
const { test } = require('node:test')
const assert = require('node:assert/strict')
require('node:module').registerHooks({ resolve: (id, context, next) =>
  next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
global.art = { 'art/first-mate.neutral.png': 'data:image/png;base64,AA' }
const { lampArt, loadingArt, lampLoops, toolLamp, rig } = require('../../workspace/components/lamp.ts')
const { voyageMark, railVoyage, railWork, journalHTML } = require('../../workspace/components/journal.ts')
const { asRead } = require('../../workspace/components/at-work.ts')
const { crewRailRow } = require('../../workspace/components/crew-conversation.ts')
const { ownHeadHTML } = require('../../workspace/components/own-session.ts')
const { roleFace, roleArt } = require('../../workspace/design/ui.ts')

const STATES = ['off', 'lit', 'go', 'wait', 'held', 'block', 'review', 'done', 'think', 'read', 'write', 'run', 'send', 'hand', 'report'], WORLDS = ['nautical', 'space', 'forest']
const loops = html => [...html.matchAll(/data-loop="([^"]+)"/g)].map(m => m[1])

test('every state is drawn in every world, no two states alike, and every part that moves has a movement', () => {
  for (const world of WORLDS) {
    const drawn = STATES.map(s => lampArt(s, world))
    for (const html of [...drawn, loadingArt(world)]) {
      assert.doesNotMatch(html, /undefined|NaN/)
      for (const name of loops(html)) assert(lampLoops[name], name)
    }
    // The rest differ in colour alone, which theme.css reads from data-lamp.
    assert.equal(new Set(['off', 'wait', 'held', 'done', 'review', 'read', 'write', 'run', 'send'].map(s => lampArt(s, world))).size, 9)
  }
  assert.equal(new Set(WORLDS.map(w => lampArt('go', w))).size, 3)
})

test('a Voyage that is not under way stands still', () => {
  for (const world of WORLDS) for (const s of ['off', 'lit', 'held', 'block', 'done']) assert.deepEqual(loops(lampArt(s, world)), [], s)
})

test('every movement is whole and ends where it starts, so it repeats without a jump', () => {
  for (const [name, [seconds, at]] of Object.entries(lampLoops)) {
    assert(seconds >= 1, name)
    for (let i = 0; i <= 60; i++) assert.doesNotMatch(JSON.stringify(at(i / 60)), /NaN|undefined|null/, name)
  }
  for (const name of ['lamp-sway', 'lamp-glow', 'lamp-call', 'swing', 'head-first-mate', 'head-lookout', 'head-other']) {
    const n = f => JSON.stringify(f).match(/-?[\d.]+(?:e-?\d+)?/g).map(Number), [, at] = lampLoops[name]
    n(at(0)).forEach((x, i) => assert(Math.abs(x - n(at(1))[i]) < .01, name))
  }
})

test('a Voyage’s light says only what its record says', () => {
  const lamp = (v, ...more) => voyageMark({ slug: 's', ...v }, ...more).match(/data-lamp="(\w+)"/)?.[1]
  // Both are in a turn throughout: at-work.cjs has what a light does when they aren't.
  asRead.crew = { state: 'ready', roles: ['engineer', 'lookout'].map(name => ({ name, status: 'working', running: true })) }
  // Started, with no word on whether anyone is at it: lit, and still.
  assert.equal(lamp({ status: 'open', started: true }), 'lit')
  assert.equal(lamp({ status: 'open', started: true, activity: { running: 1, done: 0, total: 2, held: 0 } }), 'lit', 'A report is not a session')
  assert.equal(lamp({ status: 'open', started: false }), 'off')
  assert.equal(lamp({ status: 'open' }), undefined)
  assert.equal(lamp({ status: 'open', started: true }, true), 'wait')
  assert.equal(lamp({ status: 'held', started: true }), 'held')
  assert.equal(lamp({ status: 'done', started: true }), 'done')
  assert.equal(lamp({ status: 'archived' }), undefined)
  assert.equal(lamp({ status: 'open', started: true, activity: { running: 0 } }), 'lit')
  const at = new Date().toISOString(), step = (id, status, role) => ({ id, title: id, status, level: 'recorded', at, ...(role ? { assignment: { entry: 'a' + id, step: id, level: 'recorded', at, holder: { role }, checks: [] } } : {}) })
  const read = (...steps) => ({ state: 'ready', read: at, voyage: { slug: 's', title: 'T', status: 'open', recorded: at }, voyages: [], decisions: [], decided: [], earlier: [], steps, notes: [], omitted: 0 })
  const open = { status: 'open', started: true }
  assert.equal(lamp(open, false, read(step('a', 'running', 'engineer'))), 'go')
  assert.equal(lamp(open, false, read(step('a', 'running', 'lookout'))), 'review')
  assert.equal(lamp(open, false, read(step('a', 'running', 'lookout'), step('b', 'running', 'engineer'))), 'go')
  assert.equal(lamp(open, false, read(step('a', 'failed'))), 'block')
  assert.equal(lamp(open, false, read(step('a', 'done'))), 'lit')
  // What the light adds is said in words too.
  assert.match(railVoyage({ title: 'T', slug: 's', ...open }, false, read(step('a', 'running', 'lookout'))), /visually-hidden">, In review</)
  // Another Voyage's steps say nothing about this one.
  assert.equal(lamp({ ...open, slug: 'other' }, false, read(step('a', 'failed'))), 'lit')
  // Another Voyage, from the list: moving only while its record and the connection are current.
  const listed = { slug: 'other', status: 'open', started: true }
  for (const [inHand, state] of [[[{ role: 'engineer' }], 'go'], [[{ role: 'lookout' }], 'review'], [undefined, 'lit']]) {
    assert.equal(lamp({ ...listed, inHand }), state)
    assert.equal(lamp({ ...listed, inHand }, false, read(step('a', 'failed'))), state)
    assert.equal(lamp({ ...listed, inHand }, false, { ...read(step('a', 'running', 'engineer')), lost: 'unreachable' }), 'lit')
    assert.equal(lamp({ ...listed, inHand }, true), 'wait')
    assert.equal(lamp({ ...listed, inHand, status: 'held' }), 'held')
  }
  // Moving and steady read apart, for whoever can't see the difference.
  for (const [inHand, word] of [[[{ role: 'engineer' }], 'Working'], [[{ role: 'lookout' }], 'In review'], [undefined, 'Running']]) assert.match(railVoyage({ ...listed, title: 'T', inHand }), new RegExp(`, ${word}<`))
  // A record that couldn't be read whole says nothing about now.
  for (const old of [{ lost: 'x' }, { partial: true }, { omitted: 2 }]) {
    const v = { ...read(step('a', 'running', 'engineer'), step('b', 'running', 'lookout')), ...old }
    assert.equal(lamp(open, false, v), 'lit')
    const plan = journalHTML(v)
    assert.doesNotMatch(plan, /data-lamp="(go|review)"/)
  }
  assert.match(journalHTML(read(step('b', 'running', 'lookout'))), /data-lamp="review"[^>]*><\/span><span>In review</)
  // A failure and a hold can be read without the drawing.
  assert.match(railWork(read(step('a', 'failed'))), />A step failed · 0\/1 verified</)
  assert.match(railVoyage({ title: 'T', status: 'held' }), /<small[^>]*>On hold</)
})

test('a crew member’s light follows the tool in use', () => {
  assert.deepEqual([['Read'], ['Edit'], ['Bash'], ['Read', 'lookout'], ['Unheard of']].map(a => toolLamp(...a)), ['read', 'write', 'run', 'review', 'think'])
  const row = (status, thread = []) => crewRailRow({ name: 'engineer', title: 'Engineer', status, since: '2026-12-01T00:00:00Z', holding: 'x', running: true, busy: status === 'working', thread }).match(/data-lamp="(\w+)"/)?.[1]
  assert.equal(row('working', [{ kind: 'tool', name: 'Bash', running: true }]), 'run')
  assert.equal(row('working', [{ kind: 'tool', name: 'Bash' }]), 'think')
  assert.equal(row('waiting'), 'wait')
  assert.equal(row('stopped'), 'off')
})

test('a finished tick is only for a turn that ended whole', () => {
  const turn = (status, thread, more = {}) => crewRailRow({ name: 'engineer', title: 'Engineer', status, since: '2026-12-01T00:00:00Z', holding: 'x', running: true, busy: status === 'working', thread, ...more }).match(/data-lamp-turn="(\w+)"/)?.[1]
  const reply = { kind: 'role', text: 'Done.' }
  assert.equal(turn('working', []), 'on')
  for (const status of ['starting', 'checking', 'stopping', 'waiting', 'stopped', 'interrupted']) assert.equal(turn(status, [reply]), undefined, status)
  assert.equal(turn('idle', [reply]), 'done')
  for (const thread of [[], [reply, { kind: 'event', event: 'stopped-by-you' }], [{ kind: 'you', text: 'Go.' }], [reply, { kind: 'tool', name: 'Bash' }]]) assert.equal(turn('idle', thread), undefined)
  const own = (state, last) => ownHeadHTML({ name: 'first-mate', title: 'First mate', state, items: [reply, ...(last ? [last] : [])], models: [], modes: [], commands: [] }).match(/data-lamp-turn="(\w+)"/)?.[1]
  assert.deepEqual([own('working'), own('idle'), own('starting')], ['on', 'done', undefined])
  for (const event of ['cut', 'failed', 'signed-out']) assert.equal(own('idle', { kind: 'event', event }), undefined)
})

test('a portrait is only taken apart for one at work or waiting, and every role can be', () => {
  assert.match(roleFace('first-mate', 'First mate'), /^<img class="face"/)
  assert.match(roleFace('first-mate', 'First mate', '', true), /^<picture class="face"[^>]* data-act="work"[^>]*><img [^>]*><\/picture>/)
  assert.match(roleFace('first-mate', 'First mate', '', 'wait'), /data-act="wait"/)
  for (const role of ['first-mate', 'navigator', 'lookout', 'bosun', 'carpenter', 'engineer', 'quartermaster', 'surveyor', 'inspector', 'tide-keeper']) {
    const html = rig(role, role === 'inspector' || role === 'tide-keeper' ? roleArt(role) : 'data:image/png;base64,AA')
    assert.doesNotMatch(html, /undefined|NaN/)
    assert.equal(html.match(/<i\b/g).length, html.match(/<\/i>/g).length)
    for (const name of loops(html)) assert(lampLoops[name], name)
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1])
    assert.equal(new Set(ids).size, ids.length)
    for (const [, id] of html.matchAll(/url\(#([^)]+)\)/g)) assert(ids.includes(id), id)
  }
})
