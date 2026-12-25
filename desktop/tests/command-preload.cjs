'use strict'
// Which presses can play a command: the preload the app runs, with a window that only listens.
const { test } = require('node:test'), assert = require('node:assert/strict')
const vm = require('node:vm')
const source = require('../preload-source.cjs').inspectionPreload()

function load() {
  const heard = {}, sent = [], timers = [], exposed = {}
  const electron = {
    contextBridge: { exposeInMainWorld: (name, api) => { exposed[name] = api } },
    ipcRenderer: { invoke: (...args) => { sent.push(args); return Promise.resolve({ ok: true }) }, on() {}, removeListener() {} },
  }
  vm.runInNewContext(source, {
    require: id => { assert.equal(id, 'electron'); return electron },
    process: { argv: ['electron', '.', '--operator-view', '--journal-view', '--own-sessions'] },
    window: { addEventListener: (type, fn) => (heard[type] ??= []).push(fn) }, document: { querySelectorAll: () => [], querySelector: () => null },
    navigator: { userActivation: { isActive: true } }, CSS: { escape: s => s }, setTimeout: fn => timers.push(fn), performance: { now: () => 0 }, Error, Promise, Number,
  })
  return { own: exposed.offlineVoyage.crew.own, sent, fire: (type, event) => heard[type].forEach(fn => fn(event)), tick: () => timers.splice(0).forEach(fn => fn()) }
}

test('a command plays only from a real press of its own button, or ⌘↵ in it, once', async () => {
  const p = load(), { own } = p
  const block = (id, n) => { const at = { dataset: { ownBlock: String(n), ownWorks: '/copy' }, closest: sel => sel === '[data-id]' ? { dataset: { id } } : sel === '[data-own]' ? { dataset: { own: 'first-mate' } } : at }; return at }
  const target = (at, button) => ({ closest: sel => sel === '[data-own-block]' ? at : sel === 'button[data-own-act=run]:enabled' && button ? { closest: () => at } : null })
  const play = { action: 'run', role: 'first-mate', id: 'm1', block: 1, folder: '/copy' }
  assert.equal(await own.act(play), false, 'typing somewhere a moment ago is not a press')
  p.fire('click', { isTrusted: false, target: target(block('m1', 1), true) })
  assert.equal(await own.act(play), false)
  p.fire('click', { isTrusted: true, target: target(block('m1', 1), false) })
  assert.equal(await own.act(play), false, 'not its button')
  p.fire('click', { isTrusted: true, target: target(block('m1', 1), true) })
  assert.equal(await own.act({ ...play, block: 0 }), false, 'another command')
  assert.equal(await own.act(play), false)
  p.fire('click', { isTrusted: true, target: target(block('m1', 1), true) })
  assert.equal(await own.act({ ...play, role: 'engineer' }), false, 'another crew member')
  p.fire('click', { isTrusted: true, target: target(block('m1', 1), true) })
  assert.equal(await own.act({ ...play, folder: '/elsewhere' }), false, 'a folder that wasn’t shown')
  p.fire('click', { isTrusted: true, target: target(block('m1', 1), true) })
  assert.deepEqual(await own.act(play), { ok: true })
  assert.equal(await own.act(play), false)
  p.fire('keydown', { isTrusted: true, key: 'Enter', metaKey: true, repeat: true, target: target(block('m1', 1)) })
  assert.equal(await own.act(play), false, 'a key held down')
  p.fire('keydown', { isTrusted: true, key: 'Enter', metaKey: true, target: target(block('m1', 1)) })
  assert.deepEqual(await own.act(play), { ok: true })
  // A press is for that moment, for one thing, and never the rest of a double-click.
  p.fire('click', { isTrusted: true, target: target(block('m1', 1), true) })
  p.tick()
  assert.equal(await own.act(play), false, 'later')
  p.fire('click', { isTrusted: true, detail: 2, target: target(block('m1', 1), true) })
  assert.equal(await own.act(play), false, 'the rest of a double-click')
  p.fire('click', { isTrusted: true, target: target(block('m1', 1), true) })
  assert.equal(await own.act({ action: 'answer', role: 'first-mate', id: 'm1', request: 1, behavior: 'allow' }), false, 'an answer')
  assert.equal(p.sent.filter(x => x[0] === 'own-act').length, 2)
})
