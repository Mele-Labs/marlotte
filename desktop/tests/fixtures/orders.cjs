'use strict'
// The real updates.cjs and closing.cjs, joined as main.cjs joins them, with everything outside them stood in for. Nothing
// here goes on by itself: each wait on something outside is a gate, opened one at a time, and time is a thing to press. So
// an event can come at any wait, in any order, and the same order gives the same run.
const { EventEmitter } = require('node:events')
const { updates } = require('../../updates.cjs')
const { closer, Phase } = require('../../closing.cjs')

const settle = () => new Promise(setImmediate)
const BUILD = { tag: 'local-8-abcdef0', label: 'Build 8' }

/** Timers that go off only when `timers` is asked to. Gives what puts the real ones back. */
function pressed(timers) {
  const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout }
  globalThis.setTimeout = go => { const id = Symbol('timer'); timers.set(id, go); return id }
  globalThis.clearTimeout = id => timers.delete(id)
  return () => Object.assign(globalThis, real)
}

/** The updater, that waits to be told to go. */
function program({ it, bad, gate, closing }) {
  const mine = Object.assign(new EventEmitter(), {
    up: true, ready: false, unref() {},
    stdout: { setEncoding() { return this }, on(_, hears) { mine.hears = hears } },
    stdin: { on() {}, end() {}, write(line, done) { if (!mine.up) bad('an updater that is gone is told to go'); mine.told = line; it.log.push('go'); done() } },
    kill() {
      if (!mine.up) return
      mine.up = false
      if (closing() && !it.cancelling) bad('a yes is dropped while Marlotte closes')
      // What it had already said still arrives, and only then its end.
      if (!mine.ready) void gate('its last word', () => mine.hears('{"ready":true}\n'))
      void gate('its end', () => mine.emit('close'))
    },
  })
  return mine
}

/** Accepted work going into the project. Only a person may cut that short. */
function landing({ it, bad, gate, rests }) {
  let merging = false, shut = false
  return {
    idle: () => rests() ? gate('the journal rests') : new Promise(() => {}), merging: () => merging,
    close() { shut = true; if (merging && !it.person) bad('a merge is stopped though no person quit'); return gate('the merge ends or is stopped', () => { merging = false }) },
    /** One ends, or one begins where it `can`. */
    turn(can) { if (!shut) merging = can && !merging },
  }
}

/** The page. It is there, `gone` so that nothing can be asked of it, or `hung` so that it never says anything. */
function window({ gate, asked, ready }) {
  let is = 'there'
  return {
    send(_, what) { if (what === 'crew-quit' && is === 'there') void asked() },
    async executeJavaScript(code) {
      const said = is === 'there' && await gate('the page answers', () => is === 'there' && { is: code === 'true' || ready() })
      if (said) return said.is
      if (is === 'hung') return new Promise(() => {})
      throw Error('it is gone')
    },
    silent: () => is !== 'there',
    turn(to) { is = is === to ? 'there' : to },
  }
}

/** What has to hold when Marlotte closes. */
function atExit({ it, bad, fails, press, engine, child, code }) {
  if (engine && !fails) bad('the Engine still runs at the end')
  if (code && !fails) bad('closed with an error')
  if (child?.up && child.ready && !child.told && !fails) bad('closed without the update that was ready')
  if (!it.quit && !child?.told && !it.relaunched) bad('closed though nobody asked, and doesn’t open again')
  // Their data was put back, and it opens again on that, as an update does.
  if (it.relaunched && it.quit && press !== 'back') bad('opens again though a person quit')
}

/** What has to hold when it stays open and nothing is under way. */
function atRest({ it, bad, view, engine, child, away, closing }) {
  if (closing()) bad('it never comes to an end of closing')
  if (view.state !== 'idle') bad('it stays on ' + view.state)
  const asks = view.leaving && !away
  // It says so, and what to do: `engineStopped` in workspace/browser/updates.ts.
  if (!engine && !asks && view.problem?.kind !== 'engineStopped') bad('the Engine stays stopped, and nothing says so')
  if (it.said && !it.pressed && !child?.told && !view.leaving && !view.problem && view.state === 'idle') bad('a yes is dropped and nobody is told')
  if (engine && asks) bad('it asks with the Engine running')
}

/** `refuses`: how often the page isn't ready to close. `slow`: how many other steps the Engine's last stop takes. `words`:
 *  some aren't saved. `yes`: a person who is asked leaves them behind. `stuck`: how often the Engine doesn't start again.
 *  Not `rests`: a press that is never recorded. */
function world({ press = 'bringBack', refuses = 0, slow = 0, fails = false, words = false, yes = false, stuck = 0, rests = true, join } = {}) {
  const wrong = [], log = [], gates = [], timers = new Map(), views = new Set()
  let engine = true, ended = false, child, crew = [], away = false, startable = true, closing = () => false
  // `unanswered`: a quit was asked for, and neither happened nor asked anything back.
  const it = { wrong, log, quit: false, unanswered: false }
  const bad = what => wrong.push(what), asked = async () => { it.quit = it.unanswered = false; return false }
  const gate = (name, value, steps = 0) => new Promise((go, no) => gates.push({ name, steps, open: () => { try { go(value?.()) } catch (error) { no(error) } } }))
  const voyage = landing({ it, bad, gate, rests: () => rests }), end = () => gate('the Engine stops for good', () => { engine = false; if (fails) throw Error('it would not stop') }, slow)
  const app = {
    exit(code) {
      if (ended) return
      ended = true
      log.push('exit ' + code)
      atExit({ it, bad, fails, press, engine, child, code })
    },
  }
  const status = { build: 'local-7-1234567', label: 'Build 7', offer: BUILD, builds: [BUILD], previous: null, dataGoesBack: press === 'back', kept: [{ name: 'one' }], history: [] }, relaunch = () => { it.relaunched = true; log.push('relaunch') }
  const page = window({ gate, asked, ready: () => refuses > 0 ? (refuses--, false) : !words })
  views.add(page)
  const role = { busy: () => crew.map(name => ({ name })), close: () => gate('the crew stops'), quit: () => gate('the crew stops') }
  const spec = {
    held: () => gate('who is at work', () => ({ crew: [...crew], words, merging: voyage.merging(), silent: page.silent() })), relaunch, away: () => away || !views.size, changed() {}, say() {},
    installed: {
      data: ['--data', '/nowhere'], program: '/updater', launch: { launch: 'normal' },
      halt() { if (closing()) bad('a count stops the Engine while the page saves its last words'); return gate('the Engine stops', () => { engine = false }) },
      resume() {
        if (ended || closing()) bad('the Engine is started while Marlotte closes')
        return gate('the Engine starts', () => { if (stuck-- > 0) throw Error('it did not answer'); if (!ended) engine = true })
      },
      updater: ([verb]) => gate(verb, () => verb === 'return' && engine ? bad('the data is put back under the Engine') : verb === 'status' ? structuredClone(status) : { written: {}, state: 'seen' }),
    },
    spawn() {
      if (!startable) { startable = true; throw Error('spawn EPERM') }
      return child = program({ it, bad, gate, closing: () => closing() })
    },
  }
  const closers = { app, views, voyage, windowOf: v => views.has(v) ? { isFocused: () => true, destroy() { views.delete(v); event('look'); if (!views.size) c.gone() } } : null, crew: role, why() {}, note: line => { if (/stayed open/i.test(line)) void asked() }, leave: () => yes || asked(), lost: () => { if (!it.person) bad('it asks though no person quit'); return yes || asked() } }
  Object.assign(it, { restore: pressed(timers), gates })
  const { own, c } = (join ?? joined)({ spec, closers, end, views, relaunch })
  closing = () => c.closing
  const tick = () => { for (const [id, go] of [...timers]) { timers.delete(id); go() } }
  const events = {
    cancel() { if (views.size && !ended) { it.pressed = it.cancelling = true; void own.act('cancel').catch(() => {}); it.cancelling = false } },
    quit() { if (!ended) { it.person = it.quit = it.unanswered = true; void c.close([...views], true) } },
    sigterm() { if (!ended) { it.quit = it.unanswered = true; void c.outside() } },
    hide() { away = true; void own.window() }, show() { away = false; void own.window() },
    dies() { if (child?.up && !child.told) { child.up = false; child.emit('close') } },
    reason() { if (child?.up && !child.told) { child.up = false; child.hears('{"error":"there is no room","kind":"noRoom"}\n'); child.emit('close') } },
    words() { words = !words },
    merge() { voyage.turn(engine) },
    gone() { page.turn('gone') }, hangs() { page.turn('hung') },
    unstartable() { startable = false },
    crew() { crew = crew.length ? [] : ['engineer'] },
    time() { tick(); void own.window() },
    look() { void own.window() },
  }
  const event = it.event = name => events[name]()
  /** One wait ends. When nothing waits, the updater gets ready, or time passes. */
  it.step = async () => {
    const next = gates.findIndex(gate => gate.steps-- <= 0)
    if (next >= 0) gates.splice(next, 1)[0].open()
    else if (child?.up && !child.ready) { child.ready = true; child.hears('{"ready":true}\n') }
    else tick()
    await settle()
  }
  it.begin = async () => {
    void own.read()
    await settle()
    await it.step()
    void own.act(...{ bringBack: ['countKept', 'one'], back: ['count'], update: ['update', BUILD.tag] }[press]).catch(() => {})
    await settle()
    if (press !== 'update') it.asks = () => own.read().then(view => { if (view.leaving && view.state === 'idle' && !it.said) { it.said = true; void own.act(press, press === 'back' ? 'seen' : { name: 'one', state: 'seen' }).catch(() => {}) } })
  }
  /** The crew finishes, the page can close, and what is under way comes to its end. */
  it.finish = async () => {
    for (let n = 0; n < 40 && page.silent() && it.unanswered && !ended; n++) await it.step()
    if (page.silent() && it.unanswered && !ended) bad('a page that says nothing holds a quit')
    if (page.silent()) page.turn('there')
    crew = []; rests = true
    refuses = 0
    words = false
    voyage.turn(false)
    const still = () => gates.length || (!ended && (timers.size || (child?.up && !child.ready)))
    for (let n = 0; n < 40 && still(); n++) await it.step()
    void own.window()
    await settle()
    for (let n = 0; n < 6 && still(); n++) await it.step()
    const view = await own.read()
    if (it.unanswered && !ended) bad('a quit was forgotten')
    if (!ended) atRest({ it, bad, view, engine, child, away, closing })
    if (!ended && !engine) {
      event('quit')
      for (let n = 0; n < 20 && !ended; n++) await it.step()
      if (!ended) bad('without its Engine it can’t be quit')
    }
    it.restore()
    return wrong
  }
  return it
}

function joined({ spec, closers, end, views, relaunch }) {
  const phase = new Phase({ relaunch })
  let c
  const own = updates({ ...spec, phase, quit: () => c.close([...views], true, 'update') })
  c = closer({ ...closers, phase, end: async () => { await end(); await phase.end() } })
  return { own, c }
}

/** Runs one order: `plan` is `[at, event]`, where `at` is how many waits have ended before it comes. */
async function order(plan, how) {
  const it = world(how)
  try {
    await it.begin()
    let at = 0
    for (const [when, name] of plan) {
      for (; at < when; at++) { await it.asks?.(); await it.step() }
      await it.asks?.()
      it.event(name)
      await settle()
    }
    for (let n = 0; n < 3; n++) { await it.asks?.(); await it.step() }
    return await it.finish()
  } finally { it.restore() }
}
const EVENTS = ['cancel', 'quit', 'sigterm', 'hide', 'show', 'dies', 'unstartable', 'crew', 'time', 'words', 'reason', 'merge', 'gone', 'hangs']

module.exports = { order, world, EVENTS }
