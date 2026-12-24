'use strict'
// What a press does and when the app closes for it, with the updater, the crew and the window stood in for.
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { EventEmitter } = require('node:events')
const { PassThrough } = require('node:stream')
const fs = require('node:fs'), path = require('node:path')
const { updates } = require('../updates.cjs')

const tick = (ms = 5) => new Promise(go => setTimeout(go, ms))
const BUILDS = [{ tag: 'local-8-abcdef0', label: 'Build 8' }]
function make({ base = '/base', front, status = {}, launch = { launch: 'normal' }, crew = [], words = false, quits = true, count = { written: { pages: 2 }, state: 'seen' }, refuse } = {}) {
  const did = [], seen = [], now = { crew, words }, children = []
  const all = { build: 'local-7-1234567', label: 'Build 7', offer: BUILDS[0], builds: BUILDS, previous: null, kept: [], history: [], ...status }
  const own = updates({
    front, away: () => !!now.away, installed: { data: ['--data', base], program: '/updater', launch, halt: async () => { did.push('halt') }, resume: async () => { did.push('resume'); if (now.stuck) throw Error('it did not answer') },
      async updater([verb, ...args]) { did.push([verb, ...args.slice(2)].join(' ')); if (refuse === verb) throw Object.assign(Error('refused'), { line: { kind: 'engineBusy', error: 'refused' } }); return verb === 'status' ? structuredClone(all) : verb === 'count' ? count : {} } },
    held: async () => { await now.look?.(); return { crew: [...now.crew], words: now.words } }, quit: async () => { did.push('quit'); if (now.quits) return now.quits(); if (quits) await own.go(); return quits }, relaunch: () => did.push('relaunch'), changed: view => seen.push(view), say() {},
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
  assert.equal(view.waitingFor, 'restart')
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
  children[0].say({ error: 'no room at /somewhere', kind: 'noRoom', needed: 9, free: 4 })
  await tick()
  children[0].emit('close')
  const view = await press
  assert.deepEqual(view.problem, { kind: 'noRoom', details: 'no room at /somewhere', needed: 9, free: 4 })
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
  assert.deepEqual((await fails.own.read()).problem, { kind: 'engineBusy', details: 'refused' })
})

test('an Engine that does not start again is told apart, and the next press tries again', async () => {
  const { own, did, now } = make({ status: older })
  await own.act('count')
  now.stuck = true
  await assert.rejects(own.act('cancel'), /did not answer/)
  assert.deepEqual((await own.read()).problem, { kind: 'engineStopped', details: 'it did not answer' })
  now.stuck = false
  assert.equal((await own.act('cancel')).problem, null)
  assert.deepEqual(did.slice(-2), ['resume', 'resume'])
})

test('cancelled while it counts, no question comes up and the Engine runs again', async () => {
  for (const [at, after] of [['halt', ['halt', 'resume']], ['count', ['halt', 'count', 'resume']]]) {
    const { own, did } = make({ status: older })
    await own.read()
    const press = own.act('count')
    while (did.at(-1) !== at) await Promise.resolve()
    const view = await own.act('cancel')
    await press
    assert.equal(view.leaving, null)
    assert.equal(view.state, 'idle')
    assert.deepEqual(did.slice(did.indexOf('halt')), after)
    await assert.rejects(own.act('back', 'seen'), /Look at what/)
    assert.equal((await own.act('count')).leaving.state, 'seen', 'and it can be asked again')
  }
})

test('the view says when only the data has still to go back', async () => {
  assert.equal((await make({ status: { dataGoesBack: true } }).own.read()).returns, true)
  assert.equal((await make({ status: older }).own.read()).returns, false)
  assert.equal((await make().own.read()).returns, false)
})

test('going back waits for a crew member that is working, names them, and counts once they finish', async () => {
  const { own, did, now, seen } = make({ status: older, crew: ['First mate'] })
  const press = own.act('count')
  await tick(1100)
  const { state, held, waitingFor } = await own.read()
  assert.deepEqual([state, held, waitingFor], ['waiting', { crew: ['First mate'], words: false }, 'count'])
  assert.ok(!did.includes('halt'))
  await assert.rejects(own.act('update', BUILDS[0].tag), /already working/)
  assert.equal((await own.read()).problem, null, 'a second press is not a failure of the first')
  now.crew = []
  const asked = await press
  assert.deepEqual([asked.leaving.state, asked.waitingFor], ['seen', null])
  assert.equal(seen.find(view => view.state === 'waiting').waitingFor, 'count', 'told so from the start')
  assert.deepEqual(seen.map(view => view.state).slice(-4), ['counting', 'waiting', 'counting', 'idle'])
})

test('cancelled while it waits for the crew, the Engine was never stopped', async () => {
  const { own, did } = make({ status: older, crew: ['First mate'] })
  const press = own.act('count')
  await tick()
  const view = await own.act('cancel')
  await press
  assert.deepEqual([view.state, view.leaving, view.problem], ['idle', null, null])
  assert.ok(!did.includes('halt') && !did.includes('resume') && !did.includes('count'))
})

test('a build that did not start is named, and is new until the window has shown it', async () => {
  const { own, did, all } = make({ status: { recovery: 'Build 8 didn’t start', restored: 'Build 7', failed: 'Build 8', unseen: true } })
  assert.deepEqual((await own.read()).recovery, { kind: 'didNotStart', failed: 'Build 8', unseen: true, message: 'Build 8 didn’t start', label: 'Build 7' })
  all.unseen = false
  assert.equal((await own.act('seen')).recovery.unseen, false)
  assert.deepEqual(did, ['status', 'seen', 'status'])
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

const folder = t => { const base = fs.mkdtempSync('/private/tmp/d21-offers-'); t.after(() => fs.rmSync(base, { recursive: true, force: true })); fs.mkdirSync(path.join(base, 'Updates/offers'), { recursive: true }); return base }
test('a build handed over while Marlotte is open is found quietly, and nothing runs until one is', async t => {
  const base = folder(t), { own, did, seen, all } = make({ base, status: { offer: null, builds: [] } })
  await own.read()
  for (let n = 0; n < 3; n++) await own.window()
  assert.deepEqual([did, seen], [['status'], []])
  Object.assign(all, { offer: BUILDS[0], builds: BUILDS })
  fs.mkdirSync(path.join(base, 'Updates/offers', BUILDS[0].tag))
  await own.window()
  assert.deepEqual(did, ['status', 'status'])
  assert.deepEqual(seen.map(view => [view.state, view.problem, view.offer.label]), [['idle', null, 'Build 8']])
  await own.window()
  assert.equal(did.length, 2)
})

test('a quiet look never comes between a press and its answer, and leaves what is known when it can’t see', async t => {
  const base = folder(t), { own, did, seen, all } = make({ base, status: { ...older, offer: null, builds: [] } })
  await own.act('count')
  fs.mkdirSync(path.join(base, 'Updates/offers/one'))
  await own.window()
  assert.equal(did.filter(did => did === 'status').length, 2, 'not while it asks')
  await own.act('cancel')
  all.problem = { kind: 'offline' }
  const said = seen.length
  await own.window()
  assert.equal(did.filter(did => did === 'status').length, 3)
  assert.equal(seen.length, said)
  assert.equal((await own.read()).problem, null)
})

// Goes to one state of a way back, closes the window there or before, and says how it went.
const PATHS = {
  'counting': async ({ own, close }) => { const press = own.act('countKept', 'one').catch(() => {}); await tick(0); await close(); await press },
  'counting, the crew done only then': async ({ own, now, close }) => { now.crew = ['First mate']; const press = own.act('countKept', 'one').catch(() => {}); await tick(); await close(); now.crew = []; await tick(1100); await press },
  'the question': async ({ own, close }) => { await own.act('countKept', 'one'); await close() },
  'after a yes, and it fails': async ({ yes, children, close }) => { await yes(); await close(); children[0].say({ error: 'no room', kind: 'noRoom', needed: 9, free: 4 }); await tick(); children[0].emit('close') },
  'after a yes, and something was written since': async ({ yes, children, close }) => { await yes(); await close(); children[0].say({ error: 'written', kind: 'writtenSince', written: { pages: 3 }, state: 'new' }); await tick(); children[0].emit('close') },
  'after a yes, and the updater ends without a word': async ({ yes, children, close }) => { await yes(); await close(); children[0].emit('close') },
  'after a yes, and it would wait for words': async ({ yes, now, children, close }) => { await yes(); await close(); now.words = true; await ready(children[0]) },
  'waiting after a yes': async ({ yes, now, children, close }) => { now.words = true; await yes(); await ready(children[0]); await close() },
  'the app doesn’t close after all': async ({ yes, children, close }) => { await yes(); await close(); await ready(children[0]) },
}
const SAID = { 'after a yes, and it fails': 'noRoom', 'after a yes, and something was written since': 'writtenSince', 'after a yes, and the updater ends without a word': 'unknown' }
for (const [where, walk] of Object.entries(PATHS)) for (const way of ['countKept', 'count']) test(`no window, ${where} (${way}): the Engine runs in the end, and why it stopped is said`, async () => {
  const it = make({ status: older, quits: false }), { own, did, now, children } = it, name = way === 'countKept' ? 'one' : undefined
  const act = own.act, way2 = (verb, argument) => act(verb === 'countKept' ? way : verb, verb === 'countKept' ? name : argument)
  await walk({ ...it, own: { ...own, act: way2 }, close: async () => { now.away = true; await own.window() },
    yes: async () => { await act(way, name); void act(...(name ? ['bringBack', { name, state: 'seen' }] : ['back', 'seen'])).catch(() => {}); await tick() } })
  await tick(20)
  const view = await own.read()
  assert.equal(did.filter(did => did === 'halt').length, did.filter(did => did === 'resume').length, did.join())
  assert.deepEqual([view.state, view.leaving, view.problem.kind], ['idle', null, SAID[where] ?? (name ? 'notBroughtBack' : 'notGoneBack')])
  assert.equal(children[0]?.wrote ?? '', '')
  now.away = false
  await own.window()
  assert.ok((await own.read()).problem, 'until it is read')
  assert.equal((await act('cancel')).problem, null)
})

test('with no window, what is replacing files goes on, and the Engine stays stopped for it', async () => {
  const { own, did, now, children } = make({ status: older })
  await own.act('countKept', 'one')
  void own.act('bringBack', { name: 'one', state: 'seen' })
  await tick()
  now.away = true
  await own.window()
  assert.equal((await own.read()).state, 'preparing')
  await ready(children[0])
  assert.equal(children[0].wrote, 'go\n')
  assert.ok(!did.includes('resume'))
})

test('a window that can still be seen lets go of nothing', async () => {
  const { own, did } = make({ status: older })
  await own.act('countKept', 'one')
  await own.window()
  assert.equal((await own.read()).leaving.kept, 'one')
  assert.ok(!did.includes('resume'))
})

test('only the data has still to go back: closed on that question, it says so', async () => {
  const { own, now } = make({ status: { dataGoesBack: true } })
  await own.act('count')
  now.away = true
  await own.window()
  assert.equal((await own.read()).problem.kind, 'notPutBack')
})

test('closing the window leaves an update that waits, and an Engine that didn’t start again is what is said', async () => {
  const waits = make({ crew: ['First mate'] })
  void waits.own.act('update', BUILDS[0].tag)
  await tick()
  await ready(waits.children[0])
  waits.now.away = true
  await waits.own.window()
  assert.equal((await waits.own.read()).state, 'waiting')
  waits.now.crew = []
  await tick(1100)
  assert.equal(waits.children[0].wrote, 'go\n')
  const { own, now, did } = make({ status: older })
  await own.act('countKept', 'one')
  Object.assign(now, { stuck: true, away: true })
  await own.window()
  assert.equal((await own.read()).problem.kind, 'engineStopped')
  // It is tried again as time goes on.
  now.stuck = false
  await own.window()
  assert.equal(did.filter(did => did === 'resume').length, 2)
  assert.equal((await own.read()).problem.kind, 'notBroughtBack', 'it runs again, so nothing else is said')
})

test('the updater’s own reason is still said when the Engine starts only at the second try', async () => {
  const { own, now, children } = make({ status: older })
  await own.act('countKept', 'one')
  void own.act('bringBack', { name: 'one', state: 'seen' })
  await tick()
  Object.assign(now, { stuck: true, away: true })
  children[0].say({ error: 'no room', kind: 'noRoom', needed: 9, free: 4 })
  await tick()
  children[0].emit('close')
  await tick()
  assert.equal((await own.read()).problem.kind, 'engineStopped')
  now.stuck = false
  await own.window()
  assert.deepEqual((await own.read()).problem, { kind: 'noRoom', details: 'no room', needed: 9, free: 4 })
})

test('a count that waits for the crew goes on with no window, and lets go before the Engine would stop', async () => {
  const { own, did, now } = make({ status: older, crew: ['First mate'] })
  const press = own.act('countKept', 'one').catch(() => {})
  await tick()
  now.away = true
  await own.window()
  assert.equal((await own.read()).state, 'waiting')
  // Back before the crew has finished, nothing was lost.
  now.away = false
  await own.window()
  assert.equal((await own.read()).waitingFor, 'count')
  now.away = true
  now.crew = []
  await tick(1100)
  await press
  assert.deepEqual(did.filter(did => did === 'halt' || did === 'resume'), [])
  const view = await own.read()
  assert.deepEqual([view.state, view.problem.kind], ['idle', 'notBroughtBack'])
})

test('an updater that ends while a refused quit is looked into leaves nothing waiting', async () => {
  const { own, now, children } = make({ quits: false })
  void own.act('update', BUILDS[0].tag)
  await tick()
  let looks = 0
  now.look = async () => { if (++looks === 2) { children[0].emit('close'); await tick(0) } }
  await ready(children[0])
  assert.equal(looks, 2)
  assert.equal((await own.read()).state, 'idle')
  void own.act('update', BUILDS[0].tag)
  await tick()
  assert.equal(children.length, 2)
  children[1].emit('close')
})

test('a quit that is refused for no reason is tried again quietly, without the row changing', async () => {
  const { own, did, seen, children } = make({ quits: false })
  void own.act('update', BUILDS[0].tag)
  await tick()
  await ready(children[0])
  await tick(2200)
  await own.act('cancel')
  assert.ok(did.filter(did => did === 'quit').length >= 3)
  assert.deepEqual(seen.map(view => view.state).filter(state => state === 'closing' || state === 'waiting'), ['closing', 'waiting'])
})

test('no window, and the updater fails while a quit is tried: the Engine runs in the end', async () => {
  const { own, did, now, children } = make({ status: older })
  await own.act('countKept', 'one')
  void own.act('bringBack', { name: 'one', state: 'seen' })
  await tick()
  now.away = true
  now.quits = async () => { children[0].say({ error: 'no room', kind: 'noRoom', needed: 9, free: 4 }); await tick(); children[0].emit('close'); await tick(); return false }
  await ready(children[0])
  await tick(30)
  assert.ok(did.includes('resume'))
  assert.deepEqual([(await own.read()).state, (await own.read()).problem.kind], ['idle', 'noRoom'])
})

test('closing for an update hides the window, and that lets go of nothing', async () => {
  const { own, did, now, children } = make({ status: older, quits: false })
  await own.act('countKept', 'one')
  void own.act('bringBack', { name: 'one', state: 'seen' })
  await tick()
  await ready(children[0])
  now.quits = async () => { now.away = true; await own.window(); return true }
  await tick(1100)
  await own.go()
  assert.equal(children[0].wrote, 'go\n')
  assert.ok(!did.includes('resume'))
})

test('the updater is told when the person is in another app', async () => {
  const { own, children } = make({ front: () => false })
  void own.act('update', BUILDS[0].tag)
  await tick()
  await ready(children[0])
  assert.equal(children[0].wrote, 'go behind\n')
})
