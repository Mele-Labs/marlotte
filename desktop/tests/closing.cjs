'use strict'
// node --test desktop/tests/closing.cjs. Closing windows and quitting
// (closing.cjs) against a mocked app: windows, their renderers' prepareClose,
// and a crew host, each recording what happened and in what order. Nothing
// is spawned and no window opens.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { closer, Phase } = require('../closing.cjs')

function app({ windows = ['a'], busy = [], ready = () => true, voyage, told, reveal, notes, leave, lost, end } = {}) {
  const log = []
  const views = new Set()
  const crew = {
    roles: [...busy],
    // A role is its name, or the name and what its allows are doing.
    busy: () => crew.roles.map((x) => (typeof x === 'string' ? { name: x, sending: false, granted: false } : { ...x })),
    quit: async () => { log.push('crew.quit') },
    close: async () => { log.push('crew.close') },
  }
  const made = windows.map((name) => {
    const v = {
      name, menu: [],
      send: (channel, what) => { if (channel === 'menu') v.menu.push(what) },
      executeJavaScript: async (code) => {
        if (code === 'true') return true
        assert.match(code, /^window\.prepareClose\(\d+\)$/)
        log.push(`prepare ${name}`)
        return ready(name, crew)
      },
    }
    v.window = { isFocused: () => name === windows.at(-1), destroy: () => { log.push(`destroy ${name}`); views.delete(v) } }
    views.add(v)
    return v
  })
  const a = { exit: (code) => log.push(`exit ${code}`) }
  const phase = new Phase()
  phase.takes = () => {}
  const c = closer({ app: a, phase, leave: leave && (() => { log.push('leave?'); return leave(crew) }), lost: lost && ((what) => { log.push('lost? ' + [...what.crew, what.merging && 'merging'].filter(Boolean)); return lost() }), views, windowOf: (v) => views.has(v) ? v.window : null, crew, attention: told && { close: () => log.push('attention.close') }, voyage: voyage?.(log), chat: { close: async () => log.push('chat.close') }, reveal: reveal && (() => log.push('reveal')), note: (line) => notes?.push(line), end })
  return { c, log, views, crew, made, phase }
}

test('a page that says it is ready after its window closed is ignored', async () => {
  const { c, log, made } = app(), seen = []
  c.shown(made[0], (win) => seen.push(win))
  assert.deepEqual(seen, [made[0].window])
  assert.equal(await c.close([...made], true), true)
  c.shown(made[0], (win) => win.destroy())
  assert.deepEqual(log, ['prepare a', 'crew.close', 'destroy a', 'chat.close', 'exit 0'])
})

test('what the Mac was told is taken down before the crew stops, and only when the app goes', async () => {
  const one = app({ told: true })
  assert.equal(await one.c.close([...one.made], true), true)
  assert.deepEqual(one.log, ['prepare a', 'attention.close', 'crew.close', 'destroy a', 'chat.close', 'exit 0'])
  const two = app({ windows: ['a', 'b'], told: true })
  await two.c.close([two.made[0]], false)
  assert.deepEqual(two.log, ['prepare a', 'destroy a'])
  const kept = app({ told: true, ready: () => false })
  assert.equal(await kept.c.close([...kept.made], true), false)
  assert.deepEqual(kept.log, ['prepare a'])
  const stuck = app({ told: true })
  stuck.crew.close = async () => { throw new Error('stuck') }
  await stuck.c.close([...stuck.made], true)
  assert.deepEqual(stuck.log, ['prepare a', 'attention.close', 'exit 1'])
})

test('what comes last hears whether every page answered the quit', async () => {
  const heard = [], end = async answered => { heard.push(answered) }, quit = async (given, close = it => it.c.close([...it.made], true)) => { const it = app({ end, ...given }); await close(it); assert.match(it.log.at(-1), /^exit/) }
  await quit({})
  await quit({ windows: ['a', 'b'] })
  // Words are left behind on the owner's own say, which the page was there to hear.
  await quit({ ready: () => false, leave: () => true })
  await quit({ ready: () => Promise.reject(Error('gone')), lost: () => true })
  await quit({ windows: ['a', 'b'], ready: name => name === 'a' || Promise.reject(Error('gone')), lost: () => true })
  // No window is left to answer.
  await quit({}, it => { it.views.clear(); it.c.gone(); return new Promise(setImmediate) })
  assert.deepEqual(heard, [true, true, true, false, false, undefined])
})

test('closing one window of several leaves the crew running and asks nothing', async () => {
  const { c, log, made } = app({ windows: ['a', 'b'], busy: ['architecture'] })
  assert.equal(await c.close([made[0]], false), true)
  assert.deepEqual(log, ['prepare a', 'destroy a'])
  assert.deepEqual(made[1].menu, ['resume'])
})

test('quitting with the crew busy asks in the focused window and stops nothing', async () => {
  const { c, log, made } = app({ windows: ['a', 'b'], busy: ['architecture'] })
  assert.equal(await c.close([...made], true), false)
  assert.deepEqual(log, [])
  assert.deepEqual(made[1].menu, ['crew-quit'])
  assert.deepEqual(made[0].menu, [])
})

test('an update closing by itself asks nothing and brings nothing forward when a role has started, and stops nothing', async () => {
  const early = app({ busy: ['engineer'], reveal: true })
  assert.equal(await early.c.close([...early.made], true, 'update'), false)
  assert.deepEqual([early.log, early.made[0].menu], [[], []])
  // One that starts while the window gets ready.
  let starts = true
  const late = app({ reveal: true, ready: (_, crew) => { if (starts) crew.roles = ['engineer']; return true } })
  assert.equal(await late.c.close([...late.made], true, 'update'), false)
  assert.deepEqual([late.log, late.made[0].menu], [['prepare a'], ['resume']])
  // A quit still asks, with the window in front.
  assert.equal(await late.c.close([...late.made], true), false)
  assert.deepEqual([late.log.at(-1), late.made[0].menu.at(-1)], ['reveal', 'crew-quit'])
  starts = false
  late.crew.roles = []
  assert.equal(await late.c.close([...late.made], true, 'update'), true)
})

test('only a person’s quit closes on accepted work that began to go into the project at the last moment', async () => {
  let merging = false
  const notes = [], { c, log, made } = app({ notes, voyage: log => ({ idle: async () => { merging = true }, merging: () => merging, close: async () => { log.push('voyage.close') } }) })
  assert.equal(await c.close([...made], true, 'update'), false)
  assert.deepEqual([log, made[0].menu, c.closing], [['prepare a'], ['resume'], false])
  await c.outside()
  assert.deepEqual([log, notes], [['prepare a', 'prepare a'], ['Asked to quit from outside, and stayed open while accepted work is going into the project']])
  // The owner's own quit goes on. The merge is waited for as the journal closes (landing.cjs).
  assert.equal(await c.close([...made], true), true)
  assert.ok(log.includes('voyage.close') && log.at(-1) === 'exit 0')
})

test('asked to stop from outside with the crew at work, it stays open without asking and the log says why', async () => {
  const notes = [], { c, log, made, crew } = app({ busy: ['engineer'], reveal: true, notes })
  await c.outside()
  assert.deepEqual([log, made[0].menu], [[], []])
  assert.deepEqual(notes, ['Asked to quit from outside, and stayed open while the crew is at work: engineer'])
  // A command the owner played is no work of the crew's, and is named as what it is.
  crew.roles = [{ name: 'first-mate', working: false, runs: ['run-1'] }]
  await c.outside()
  assert.equal(notes.pop(), 'Asked to quit from outside, and stayed open while a command the owner played still runs')
  crew.roles = [{ name: 'first-mate', working: true, runs: ['run-1', 'run-2'] }]
  await c.outside()
  assert.equal(notes.pop(), 'Asked to quit from outside, and stayed open while the crew is at work: first-mate, and 2 commands the owner played still run')
  crew.roles = []
  await c.outside()
  assert.equal(log.at(-1), 'exit 0')
  assert.equal(notes.length, 1)
  const words = app({ ready: () => false, notes })
  await words.c.outside()
  assert.match(notes[1], /could not save/)
})

test('a quit asked for while it closes for an update is remembered: it asks about words, and goes on without the update', async () => {
  for (const yes of [false, true]) {
    const { c, log, made, phase } = app({ ready: () => false, leave: async () => yes })
    const update = c.close([...made], true, 'update')
    phase.takes = null
    assert.equal(await c.close([...made], true), yes)
    assert.equal(await update, yes)
    assert.deepEqual(log, yes ? ['prepare a', 'leave?', 'crew.close', 'destroy a', 'chat.close', 'exit 0'] : ['prepare a', 'leave?'])
    assert.equal(c.closing, yes)
  }
  // The update alone, or a quit from outside, never asks.
  for (const wish of ['update', 'outside']) {
    const { c, log, made } = app({ ready: () => false, leave: async () => true })
    assert.equal(await c.close([...made], true, wish), false)
    assert.deepEqual(log, ['prepare a'])
  }
})

test('a window that can’t be told to go on doesn’t keep Marlotte closing', async () => {
  let ready = false
  const { c, log, made } = app({ ready: () => ready })
  const { send } = made[0]
  made[0].send = () => { throw Error('Object has been destroyed') }
  assert.equal(await c.close([...made], true), false)
  assert.equal(c.closing, false)
  Object.assign(made[0], { send })
  ready = true
  assert.equal(await c.close([...made], true), true)
  assert.equal(log.at(-1), 'exit 0')
})

test('a second request from outside says nothing of its own', async () => {
  const notes = [], { c, log } = app({ notes })
  await Promise.all([c.outside(), c.outside()])
  assert.deepEqual([log.at(-1), notes], ['exit 0', []])
})

test('closing that goes wrong opens Marlotte again only when it was for an update', async () => {
  for (const [wish, again] of [['update', ['relaunch']], ['asked', []]]) {
    const { c, log, made, crew, phase } = app(), opens = []
    phase.relaunch = () => opens.push('relaunch')
    crew.close = async () => { throw Error('stuck') }
    await c.close([...made], true, wish)
    assert.deepEqual([log.at(-1), opens], ['exit 1', again])
  }
})

test('closing the last window with the crew busy asks too', async () => {
  const { c, log, made } = app({ busy: ['architecture'] })
  assert.equal(await c.close([made[0]], false), false)
  assert.deepEqual(log, [])
  assert.deepEqual(made[0].menu, ['crew-quit'])
})

test('Stop crew and quit readies every window before the crew stops, then quits', async () => {
  const { c, log, made } = app({ windows: ['a', 'b'], busy: ['architecture'] })
  await c.close([...made], true)
  assert.equal(await c.confirm(), true)
  assert.deepEqual(log, ['prepare a', 'prepare b', 'crew.quit', 'destroy a', 'destroy b', 'chat.close', 'exit 0'])
})

test('a window that is not ready stops nothing and clears the confirmation', async () => {
  let ok = false
  const { c, log, made } = app({ windows: ['a', 'b'], busy: ['architecture'], ready: (name) => ok || name === 'a' })
  await c.close([...made], true)
  assert.equal(await c.confirm(), false)
  assert.deepEqual(log, ['prepare a', 'prepare b'])
  assert.deepEqual(made[1].menu, ['crew-quit', 'resume'])
  // The next quit asks again; the earlier confirmation is gone.
  log.length = 0
  ok = true
  assert.equal(await c.close([...made], true), false)
  assert.deepEqual(log, [])
  assert.deepEqual(made[1].menu, ['crew-quit', 'resume', 'crew-quit'])
})

test('words that can’t be kept never shut the owner in, with a command or the crew still going', async () => {
  for (const busy of [[{ name: 'first-mate', runs: ['run-1'] }], ['architecture'], []]) {
    let yes = false
    const { c, log, made } = app({ busy, ready: () => false, leave: async () => yes })
    const quit = async () => busy.length ? (await c.close([...made], true), c.confirm()) : c.close([...made], true)
    assert.equal(await quit(), false)
    assert.deepEqual(log.splice(0), ['prepare a', 'leave?'])
    yes = true
    assert.equal(await quit(), true)
    assert.deepEqual(log, ['prepare a', 'leave?', busy.length ? 'crew.quit' : 'crew.close', 'destroy a', 'chat.close', 'exit 0'])
  }
  // What began while they were asked is asked about before it is stopped.
  const late = app({ ready: () => false, leave: async (crew) => { crew.roles = ['architecture']; return true } })
  assert.equal(await late.c.close([...late.made], true), false)
  assert.deepEqual([late.log, late.made[0].menu], [['prepare a', 'leave?'], ['crew-quit', 'resume']])
  // A quit from outside asks nothing about them, and forces nothing.
  const outside = app({ ready: () => false, leave: async () => true })
  assert.equal(await outside.c.close([...outside.made], true, 'outside'), false)
  assert.deepEqual(outside.log, ['prepare a'])
})

test('a window that fails to answer counts as not ready', async () => {
  const { c, log, made } = app({ busy: ['architecture'] })
  // It can still show the sheet, and goes after that.
  made[0].executeJavaScript = async (code) => { if (code === 'true') return true; log.push('prepare a'); throw new Error('gone') }
  await c.close([...made], true)
  assert.equal(await c.confirm(), false)
  assert.deepEqual(log, ['prepare a'])
  assert.equal(await c.close([...made], true), false, 'asks again')
  assert.deepEqual(made[0].menu, ['crew-quit', 'resume', 'crew-quit'])
})

test('a role that got busy while windows readied is asked about before anything stops', async () => {
  const { c, log, made } = app({ busy: ['architecture'], ready: (_, crew) => { crew.roles = ['architecture', 'first-mate']; return true } })
  await c.close([...made], true)
  assert.equal(await c.confirm(), false)
  assert.deepEqual(log, ['prepare a'])
  assert.deepEqual(made[0].menu, ['crew-quit', 'crew-quit', 'resume'])
  // Confirmed again, for both, it quits.
  log.length = 0
  assert.equal(await c.confirm(), true)
  assert.deepEqual(log, ['prepare a', 'crew.quit', 'destroy a', 'chat.close', 'exit 0'])
})

test('a command he ran since the sheet showed is asked about before it is stopped', async () => {
  const mate = (...runs) => ({ name: 'first-mate', runs })
  const { c, log, made } = app({ busy: [mate('a')], ready: (_, crew) => { crew.roles = [mate('a', 'b')]; return true } })
  await c.close([...made], true)
  assert.deepEqual([log, made[0].menu], [[], ['crew-quit']])
  assert.equal(await c.confirm(), false)
  assert.deepEqual(log, ['prepare a'])
  assert.equal(await c.confirm(), true)
})

test('the quit sheet names the commands he ran that still go on, alone and beside the crew', () => {
  require('node:module').registerHooks({ resolve: (id, context, next) => next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
  const { crewQuitHTML } = require('../../workspace/components/crew-conversation.ts'), role = (more) => ({ name: 'first-mate', title: 'First mate', status: 'idle', since: '2026-12-24T09:00:00Z', thread: [], ...more })
  const text = (html) => html.replace(/<[^>]+>/g, ''), one = crewQuitHTML([role({ runs: ['npm test <b>'] })])
  assert.match(text(one), /A command you ran is still going\. Quitting stops it now\./)
  assert.match(one, /<code>npm test &lt;b&gt;<\/code>[^]*>Stop command and quit</)
  const both = crewQuitHTML([role({ busy: true, status: 'working', runs: ['one', 'two'] })])
  assert.match(text(both), /1 of the crew is busy, and 2 commands you ran are still going\. Quitting stops them now; you can resume the crew when/)
  assert.match(both, />Stop all and quit</)
})

test('with the crew idle, the last window closes the crew without asking, after the window is ready', async () => {
  const { c, log, made } = app()
  assert.equal(await c.close([made[0]], false), true)
  assert.deepEqual(log, ['prepare a', 'crew.close', 'destroy a', 'chat.close', 'exit 0'])
})

test('a failure while stopping exits with an error rather than hang', async () => {
  const { c, log, made, crew } = app({ busy: ['architecture'] })
  crew.quit = async () => { log.push('crew.quit'); throw new Error('stuck') }
  await c.close([...made], true)
  assert.equal(await c.confirm(), false)
  assert.deepEqual(log, ['prepare a', 'crew.quit', 'exit 1'])
})

test('a close while one is under way is ignored', async () => {
  let release
  const { c, log, made } = app({ ready: () => new Promise((r) => { release = r }) })
  const first = c.close([made[0]], true)
  assert.equal(c.closing, true)
  assert.equal(await c.close([made[0]], true), false)
  assert.equal(await c.confirm(), false)
  release(true)
  assert.equal(await first, true)
  assert.deepEqual(log, ['prepare a', 'crew.close', 'destroy a', 'chat.close', 'exit 0'])
})

test('an allow sent while windows readied asks again, with the sheet saying so, before anything stops', async () => {
  const { c, log, made } = app({
    busy: [{ name: 'first-mate', sending: true, granted: false }],
    ready: (_, crew) => { crew.roles = [{ name: 'first-mate', sending: false, granted: true }]; return true },
  })
  await c.close([...made], true)
  assert.deepEqual(made[0].menu, ['crew-quit'])
  assert.equal(await c.confirm(), false)
  assert.deepEqual(log, ['prepare a'])
  assert.deepEqual(made[0].menu, ['crew-quit', 'crew-quit', 'resume'])
  // Confirmed against the sheet that says it was sent, it quits.
  log.length = 0
  assert.equal(await c.confirm(), true)
  assert.deepEqual(log, ['prepare a', 'crew.quit', 'destroy a', 'chat.close', 'exit 0'])
})

test('an allow that began sending for a role already named asks again', async () => {
  const { c, log, made } = app({
    busy: ['first-mate', 'architecture'],
    ready: (_, crew) => { crew.roles = ['first-mate', { name: 'architecture', sending: true, granted: false }]; return true },
  })
  await c.close([...made], true)
  assert.equal(await c.confirm(), false)
  assert.deepEqual(log, ['prepare a'])
  assert.deepEqual(made[0].menu, ['crew-quit', 'crew-quit', 'resume'])
})

test('an allow that settled while windows readied needs no second ask', async () => {
  const { c, log, made } = app({
    busy: [{ name: 'first-mate', sending: false, granted: true }],
    ready: (_, crew) => { crew.roles = ['first-mate']; return true },
  })
  await c.close([...made], true)
  assert.equal(await c.confirm(), true)
  assert.deepEqual(log, ['prepare a', 'crew.quit', 'destroy a', 'chat.close', 'exit 0'])
  assert.deepEqual(made[0].menu, ['crew-quit'], 'asked once')
})

// A journal whose pending work and close each wait until released, and which
// says whether it was closed.
function journal() {
  const j = { closed: false, drains: [], closes: [] }
  j.make = (log) => ({
    idle: () => { log.push('voyage.idle'); return new Promise((r) => j.drains.push(r)) },
    close: () => { log.push('voyage.close'); j.closed = true; return new Promise((r) => j.closes.push(r)) },
  })
  return j
}
const turn = () => new Promise((r) => setImmediate(r))

test('an allow sent while journal work drains asks again, and a cancel leaves the journal open', async () => {
  const j = journal()
  const { c, log, made, crew } = app({ busy: [{ name: 'first-mate', sending: true, granted: false }], voyage: j.make })
  await c.close([...made], true)
  const first = c.confirm()
  await turn()
  assert.deepEqual(log, ['prepare a', 'voyage.idle'], 'Held on the journal, nothing stopped')
  crew.roles = [{ name: 'first-mate', sending: false, granted: true }]
  j.drains.shift()()
  assert.equal(await first, false)
  assert.deepEqual(log, ['prepare a', 'voyage.idle'])
  assert.equal(j.closed, false, 'The journal stays open')
  assert.deepEqual(made[0].menu, ['crew-quit', 'crew-quit', 'resume'])
  // Cancelled in the sheet: nothing else happens, and the journal is still open.
  assert.equal(c.closing, false)
  assert.equal(j.closed, false)
  // Confirmed against the sheet that says it was sent, it drains again and quits.
  log.length = 0
  const second = c.confirm()
  await turn()
  j.drains.shift()()
  await turn()
  assert.deepEqual(log, ['prepare a', 'voyage.idle', 'voyage.close', 'crew.quit'])
  j.closes.shift()()
  assert.equal(await second, true)
  assert.deepEqual(log, ['prepare a', 'voyage.idle', 'voyage.close', 'crew.quit', 'destroy a', 'chat.close', 'exit 0'])
})

test('the crew starts to stop in the same turn as the last look, before the journal has closed', async () => {
  const j = journal()
  const { c, log, made, crew } = app({ busy: [{ name: 'first-mate', sending: true, granted: false }], voyage: j.make })
  // The allow is sent the moment the journal starts to close: too late to matter.
  crew.quit = async () => { log.push(`crew.quit ${crew.busy()[0].granted ? 'granted' : 'sending'}`) }
  await c.close([...made], true)
  const done = c.confirm()
  await turn()
  j.drains.shift()()
  await turn()
  assert.deepEqual(log, ['prepare a', 'voyage.idle', 'voyage.close', 'crew.quit sending'])
  crew.roles = [{ name: 'first-mate', sending: false, granted: true }]
  j.closes.shift()()
  assert.equal(await done, true)
  assert.deepEqual(log.slice(4), ['destroy a', 'chat.close', 'exit 0'])
  assert.deepEqual(made[0].menu, ['crew-quit'], 'asked once')
})

test('closing one window of several drains and closes the journal as before, and leaves the crew running', async () => {
  const j = journal()
  const { c, log, made } = app({ windows: ['a', 'b'], busy: ['architecture'], voyage: j.make })
  const done = c.close([made[0]], false)
  await turn()
  j.drains.shift()()
  await turn()
  j.closes.shift()()
  assert.equal(await done, true)
  assert.deepEqual(log, ['prepare a', 'voyage.idle', 'voyage.close', 'destroy a'])
  assert.deepEqual(made[1].menu, ['resume'])
})

test('a page that is gone or hangs can’t hold a quit: it asks outside the window, and goes when they say so', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const soon = async doing => { for (let n = 0; n < 5; n++) { await new Promise(setImmediate); t.mock.timers.tick(5000) } return doing }
  for (const silent of [() => Promise.reject(Error('gone')), () => new Promise(() => {})]) {
    let answer = false
    const notes = [], { c, log, made, crew } = app({ ready: silent, notes, lost: () => answer })
    assert.equal(await soon(c.close([...made], true)), false)
    assert.deepEqual([log, c.closing], [['prepare a', 'lost? '], false])
    // An update, or a quit from outside, waits and doesn't ask. The log says why.
    log.length = 0
    assert.equal(await soon(c.close([...made], true, 'update')), false)
    await soon(c.outside())
    assert.deepEqual([log, notes], [['prepare a', 'prepare a'], ['Asked to quit from outside, and stayed open: the window doesn’t answer']])
    // With the crew at work the sheet can't be shown either, so this one question is for both.
    made[0].executeJavaScript = silent
    crew.roles = ['engineer']
    log.length = 0
    assert.equal(await soon(c.close([...made], true)), false)
    assert.deepEqual([log, made[0].menu.includes('crew-quit')], [['lost? engineer'], false])
    answer = true
    assert.equal(await soon(c.close([...made], true)), true)
    assert.deepEqual(log.slice(1), ['lost? engineer', 'crew.quit', 'destroy a', 'chat.close', 'exit 0'])
  }
})

test('a press that is never recorded holds a quit for ten seconds and no more, and an update stays open for it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const turn = () => new Promise(setImmediate), notes = [], { c, log, made } = app({ notes, voyage: log => ({ idle: () => new Promise(() => {}), close: async rested => { log.push('voyage.close ' + rested) } }) })
  const over = async (doing, ms) => { let done = false; void doing.then(() => { done = true }); await turn(); t.mock.timers.tick(ms); await turn(); return done }
  const update = c.close([...made], true, 'update')
  assert.equal(await over(update, 9_999), false)
  assert.equal(await over(update, 1), true)
  assert.deepEqual([await update, log, notes], [false, ['prepare a'], ['Stayed open for the update: a press was still being recorded after 10 seconds']])
  const quit = c.close([...made], true)
  await over(quit, 10_000)
  assert.equal(await quit, true)
  assert.deepEqual(log.slice(1), ['prepare a', 'voyage.close false', 'crew.close', 'destroy a', 'chat.close', 'exit 0'])
  assert.match(notes.at(-1), /^Closes, and looks it up at the next start: a press was still/)
})

test('a page they were asked about isn’t waited for a second time', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { c, log, made } = app({ busy: ['engineer'], lost: () => true })
  let asked = 0
  made[0].executeJavaScript = () => { asked++; return new Promise(() => {}) }
  const quit = c.close([...made], true)
  await new Promise(setImmediate); t.mock.timers.tick(5000)
  assert.equal(await quit, true)
  assert.deepEqual([asked, log], [1, ['lost? engineer', 'crew.quit', 'destroy a', 'chat.close', 'exit 0']])
})
