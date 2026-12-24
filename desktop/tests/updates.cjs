'use strict'
// What a press does and when the app closes for it, with the updater, the crew and the window stood in for.
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { EventEmitter } = require('node:events')
const { PassThrough } = require('node:stream')
const { updates } = require('../updates.cjs')

const tick = (ms = 5) => new Promise(go => setTimeout(go, ms))
const BUILDS = [{ tag: 'local-8-abcdef0', label: 'Build 8' }]
function make({ status = {}, launch = { launch: 'normal' }, crew = [], words = false, quits = true, count = { written: { pages: 2 }, state: 'seen' }, refuse } = {}) {
  const did = [], seen = [], now = { crew, words }, children = []
  const all = { build: 'local-7-1234567', label: 'Build 7', offer: BUILDS[0], builds: BUILDS, previous: null, kept: [], history: [], ...status }
  const own = updates({
    installed: { data: ['--data', '/base'], program: '/updater', launch, halt: async () => { did.push('halt') }, resume: async () => { did.push('resume') },
      async updater([verb, ...args]) { did.push([verb, ...args.slice(2)].join(' ')); if (refuse === verb) throw Error('refused'); return verb === 'status' ? all : verb === 'count' ? count : {} } },
    held: async () => structuredClone(now), quit: async () => { did.push('quit'); if (quits) await own.go(); return quits }, relaunch: () => did.push('relaunch'), changed: view => seen.push(view), say() {},
    spawn(program, args, options) {
      const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), unref() {}, kill() { child.emit('close') } })
      child.wrote = ''
      child.stdin.on('data', part => { child.wrote += part })
      did.push(args.filter(arg => !['--data', '/base', '--app-pid', String(process.pid)].includes(arg)).join(' '))
      assert.deepEqual(Object.keys(options.env).sort(), ['HOME', 'PATH'])
      child.say = line => child.stdout.write(JSON.stringify(line) + '\n')
      children.push(child)
      return child
    },
  })
  return { own, did, seen, now, children, all }
}
const ready = async child => { child.say({ bytes: 5, total: 10 }); child.say({ ready: true }); await tick() }

test('an update is made ready while the app is open, and it closes only then', async () => {
  const { own, did, children, seen } = make()
  const press = own.act('update', BUILDS[0].tag)
  await tick()
  assert.ok(!did.includes('quit'))
  await ready(children[0])
  await press
  assert.deepEqual(did, ['status', 'apply --tag local-8-abcdef0', 'quit'])
  assert.equal(children[0].wrote, 'go\n')
  assert.deepEqual(seen.map(view => view.state), ['downloading', 'downloading', 'closing'])
})

test('it waits for the crew and for unsaved words, says for whom, and never closes on them', async () => {
  const { own, did, now, children } = make({ crew: ['First mate'], words: true })
  void own.act('update', BUILDS[0].tag)
  await tick()
  await ready(children[0])
  const view = await own.read()
  assert.equal(view.state, 'waiting')
  assert.deepEqual(view.held, { crew: ['First mate'], words: true })
  await tick(1100)
  assert.ok(!did.includes('quit'))
  now.crew = []
  await tick(1100)
  assert.deepEqual((await own.read()).held, { crew: [], words: true })
  assert.ok(!did.includes('quit'))
  now.words = false
  await tick(1100)
  assert.equal(children[0].wrote, 'go\n')
})

test('cancelled while it waits, nothing changes and the app goes on', async () => {
  const { own, did, now, children } = make({ crew: ['First mate'] })
  void own.act('update', BUILDS[0].tag)
  await tick()
  await ready(children[0])
  assert.equal((await own.act('cancel')).state, 'idle')
  now.crew = []
  await tick(1100)
  assert.ok(!did.includes('quit'))
  assert.equal(children[0].wrote, '')
  await own.go()
  assert.equal(children[0].wrote, '')
})

test('a close that was stopped is tried again, and a plain quit takes a waiting update along', async () => {
  const { own, did, children } = make({ quits: false })
  void own.act('update', BUILDS[0].tag)
  await tick()
  await ready(children[0])
  assert.deepEqual(did.filter(did => did === 'quit').length, 1)
  assert.equal(children[0].wrote, '')
  await own.go()
  assert.equal(children[0].wrote, 'go\n')
  await own.act('cancel')
})

test('an update that fails says why, and can be pressed again', async () => {
  const { own, children } = make()
  const press = own.act('update', BUILDS[0].tag)
  await tick()
  children[0].say({ error: 'The build was damaged' })
  await tick()
  children[0].emit('close')
  const view = await press
  assert.equal(view.problem, 'The build was damaged')
  assert.equal(view.state, 'idle')
  void own.act('update', BUILDS[0].tag)
  await tick()
  assert.equal(children.length, 2)
  children[1].emit('close')
})

test('only an offered build, and one thing at a time', async () => {
  const { own, children } = make()
  await assert.rejects(own.act('update', 'local-9-abcdef0'), /isn’t offered/)
  await assert.rejects(own.act('constructor'), /Unavailable/)
  void own.act('update', BUILDS[0].tag)
  await tick()
  await assert.rejects(own.act('update', BUILDS[0].tag), /already working/)
  children[0].emit('close')
})

const older = { previous: BUILDS[0], dataGoesBack: true }
test('going back counts with the Engine stopped, and acts only on the answer to that count', async () => {
  const { own, did, children } = make({ status: older })
  await assert.rejects(own.act('back', 'seen'), /Look at what/)
  const view = await own.act('count')
  assert.deepEqual(view.leaving, { written: { pages: 2 }, state: 'seen', copied: null, kept: null })
  assert.deepEqual(did, ['status', 'status', 'halt', 'count'])
  await assert.rejects(own.act('back', 'another'), /Look at what/)
  void own.act('back', 'seen')
  await tick()
  await ready(children[0])
  assert.deepEqual(did.slice(4), ['back --agreed seen', 'quit'])
})

test('a no starts the Engine again, and a count that fails does too', async () => {
  const no = make({ status: older })
  await no.own.act('count')
  const view = await no.own.act('cancel')
  assert.equal(view.leaving, null)
  assert.equal(no.did.at(-1), 'resume')
  const fails = make({ status: older, refuse: 'count' })
  await assert.rejects(fails.own.act('count'), /refused/)
  assert.deepEqual(fails.did.slice(-3), ['halt', 'count', 'resume'])
})

test('cancelled while it counts, no question comes up and the Engine runs again', async () => {
  const { own, did } = make({ status: older })
  await own.read()
  const press = own.act('count')
  const view = await own.act('cancel')
  await press
  assert.equal(view.leaving, null)
  assert.equal(view.state, 'idle')
  assert.deepEqual(did.slice(-3), ['halt', 'count', 'resume'])
  await assert.rejects(own.act('back', 'seen'), /Look at what/)
  assert.equal((await own.act('count')).leaving.state, 'seen', 'and it can be asked again')
})

test('the view says when only the data has still to go back', async () => {
  assert.equal((await make({ status: { dataGoesBack: true } }).own.read()).returns, true)
  assert.equal((await make({ status: older }).own.read()).returns, false)
  assert.equal((await make().own.read()).returns, false)
})

test('the Engine is not stopped under a crew member that is working', async () => {
  const { own, did } = make({ status: older, crew: ['First mate'] })
  await assert.rejects(own.act('count'), /crew has finished/)
  assert.ok(!did.includes('halt') && !did.includes('resume'))
})

test('what was written since the count is shown anew, and the old answer no longer counts', async () => {
  const { own, children } = make({ status: older })
  await own.act('count')
  const press = own.act('back', 'seen')
  await tick()
  children[0].say({ error: 'Something was written since', state: 'later', written: { pages: 3 } })
  await tick()
  children[0].emit('close')
  assert.deepEqual((await press).leaving, { written: { pages: 3 }, state: 'later', copied: null, kept: null })
  await assert.rejects(own.act('back', 'seen'), /Look at what/)
})

test('with only the data left to go back, it is put back after the app let go of it, and the app opens again', async () => {
  for (const refuse of [undefined, 'return']) {
    const { own, did } = make({ status: { dataGoesBack: true }, refuse })
    await own.act('count')
    await own.act('back', 'seen')
    assert.deepEqual(did.slice(4), ['quit', 'return --agreed seen', 'relaunch'])
  }
})

test('kept data is brought back only by the name that was counted', async () => {
  const { own, did, children } = make({ status: { kept: [{ name: 'a' }, { name: 'b' }] } })
  await own.act('countKept', 'a')
  await assert.rejects(own.act('bringBack', { name: 'b', state: 'seen' }), /Look at what/)
  void own.act('bringBack', { name: 'a', state: 'seen' })
  await tick()
  assert.equal(did.at(-1), 'kept --name a --agreed seen')
  children[0].emit('close')
})

test('a new build says once that it is the new one', async () => {
  assert.deepEqual((await make({ launch: { launch: 'pending' } }).own.read()).finished, { label: 'Build 7' })
  assert.equal((await make().own.read()).finished, null)
})
