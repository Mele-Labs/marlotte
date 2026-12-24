'use strict'
// How a session of the owner's own is given its crew role: the owner's press and no question, unless
// something is out of the ordinary. The Engine's side is crates/marlotte-approvals; tests/conversation.cjs joins them.
const { test } = require('node:test'), assert = require('node:assert/strict')
const { spawn } = require('node:child_process'), { EventEmitter } = require('node:events')
const { roles, AGREE, CAN } = require('../own-role.cjs')
const emitter = more => Object.assign(new EventEmitter(), { isDestroyed: () => false }, more)
const window = () => emitter({ webContents: emitter() })
const usual = () => Object.entries(AGREE['first-mate'].usual).map(([capability, mode]) => ({ capability, mode, source: 'default', scope: capability === 'app.settings' ? 'app' : 'ship:test', known: true, new: true, held: false, expired: false, delegable: false }))

// `press` answers each sheet in turn. `now` is what the Engine says of the role's holder.
function setup({ press = [], rules = usual(), holder = null, existing = false, now = {}, left, ...options } = {}) {
  const log = [], sheets = [], kept = [], marks = []
  const labels = { provider: 'Anthropic', harness: 'Claude Code', label: 'Marlotte on this Mac' }
  let bound
  const native = {
    firstMate: async () => { if (options.offline) throw Error('offline'); return { ship: 'test', role: 'first-mate', existing, ticket: existing ? undefined : 't1' } },
    register: async t => { log.push('register ' + t) }, cancel: async t => { log.push('cancel ' + t) },
    interrupted: () => left && { group: left, confirmExit: async () => { log.push('confirmed') }, cancel() {} },
    neverRan: async role => { log.push('never ran ' + role); if (options.stuck) throw Error('stuck') },
    leftOver: () => left && { group: left, settle: async () => { log.push('settled') }, cancel() {} },
    async prepare(input) {
      log.push('prepare')
      const ids = { ship: 'test', role: 'first-mate', claim: input.saved?.claim ?? 'cl_new', request: input.saved?.request ?? 'rq_new', ...(input.saved ? { holder: input.saved.holder } : {}) }
      return { identity: () => ids, recordProcess: async pid => { log.push('process'); return true }, activate: () => true, invalidate: () => true, revokeThreads: () => true,
        async present() {
          return { display: () => JSON.stringify({ ship: 'test', role: { id: 'cr_1', title: 'First mate' }, labels, holder, canBind: true, expires: new Date(Date.now() + 60_000).toISOString(),
            preview: { version: 1, ship: 'test', role: 'cr_1', name: 'first-mate', rules } }),
          async answer(button) { log.push(button); if (button === 'bind') bound = true; return { bind: 'Allowed', decline: 'Declined', cancel: 'cancelled' }[button] } }
        },
        // What it had is gone once asked, whether or not the Engine answers.
        finish: async () => { log.push('finish'); if (options.away?.()) throw Error('offline'); return { ...ids, state: 'withdrawn', receipt: 'rc_1' } } }
    },
  }
  const engine = { holder: async claim => now[claim] ?? (bound && claim === 'cl_new' ? { state: 'ok', holder: { binding: 'bd_1', epoch: 1, ...labels, since: '2026-12-01T00:00:00Z' } } : { state: 'ended' }) }
  const show = async (win, sheet) => { sheets.push(sheet); return { response: press.shift() ?? 0 } }
  const seats = roles({ ship: 'test', native, engine, show, check() {}, submit: fn => fn() })
  return { log, sheets, kept, marks, may: held => seats.may('first-mate', held), take: more => seats.take('first-mate', { win: window(), keep: ids => { log.push('keep'); kept.push(ids) }, mark: on => marks.push(on), ...more }), stop: seats.stop }
}
const child = () => spawn('/bin/sleep', ['60'], { detached: true, stdio: 'ignore' })

test('one press adds the role and gives it, and asks nothing', async () => {
  const t = setup(), seat = await t.take(), p = child()
  assert.equal(await seat.started(p.pid), 'held')
  assert.deepEqual(t.sheets, [])
  assert.deepEqual(t.log, ['register t1', 'prepare', 'keep', 'process', 'bind'])
  assert.deepEqual(t.kept, [{ claim: 'cl_new', request: 'rq_new' }])
  await Promise.all([seat.end(), seat.end()])
  assert.equal(p.signalCode ?? await new Promise(go => p.once('exit', (_, s) => go(s))), 'SIGKILL') // what it left running
  assert.equal(t.log.filter(x => x === 'finish').length, 1)
})

test('what a role may do can be read, as the Engine has it', async () => {
  for (const { usual } of Object.values(AGREE)) assert.ok(Object.keys(usual).every(c => CAN[c]))
  const { may } = await setup().may()
  assert.deepEqual([may.freely.length, may.asks, may.never], [11, ['Change the app’s settings', 'Release'], []])
  const held = { claim: 'cl_old', request: 'rq_old' }, rules = [...usual().filter(r => r.capability !== 'voyage.close').map(r => r.capability === 'external.release' ? { ...r, mode: 'automatic' } : r)]
  const now = (await setup({ now: { cl_old: { state: 'ok', holder: {}, rules } } }).may(held)).may
  assert.ok(now.freely.includes('Release'))
  assert.deepEqual(now.never, ['Close Voyages'])
  assert.deepEqual(await setup({ now: { cl_old: { state: 'offline' } } }).may(held), { refused: 'engine' })
})

test('a start nobody pressed changes nothing', async () => {
  const t = setup()
  assert.deepEqual(await t.take({ win: undefined }), { refused: 'declined' })
  assert.deepEqual([t.log, t.sheets], [[], []])
})

const odd = (more, c) => usual().map(r => r.capability === c ? { ...r, ...more } : r)
for (const [what, options, message, detail] of [
  ['a wider rule', { rules: odd({ mode: 'automatic' }, 'external.release') }, 'Start First mate with these permissions?', 'First mate’s permissions aren’t the usual ones. Release outside Marlotte (this Ship): Does it without asking.'],
  ['a rule of the owner’s', { rules: odd({ source: 'owner', id: 'ar_1', new: false }, 'threads') }, 'Start First mate with these permissions?', 'First mate’s permissions aren’t the usual ones. Threads (this Ship): Does it without asking, set by you.'],
  ['one rule more', { rules: [...usual(), { ...usual()[0], capability: 'external.paid_runs', mode: 'prohibited' }] }, 'Start First mate with these permissions?', 'First mate’s permissions aren’t the usual ones. Paid runs (this Ship): Never.'],
  ['one rule fewer', { rules: usual().slice(1) }, 'Start First mate with these permissions?', 'First mate’s permissions aren’t the usual ones. Read Voyages: no permission set.'],
  ['a present holder', { holder: { binding: 'bd_0', epoch: 3, provider: 'Other', harness: 'Other', label: 'Other', since: '2026-12-01T00:00:00Z' } }, 'Another session holds First mate. Start it here instead?', 'If you start it here, that one stops.'],
]) test(what + ' is asked about, with only what is different', async () => {
  for (const press of [0, 1]) {
    const t = setup({ ...options, press: [press], existing: true }), seat = await t.take(), p = child()
    assert.equal(await seat.started(p.pid), press ? 'held' : 'declined')
    assert.deepEqual(t.sheets.map(x => [x.message, x.detail, x.buttons, x.defaultId, x.cancelId]), [[message, detail, ['Cancel', 'Start First mate'], 0, 0]])
    assert.equal(t.log.includes('bind'), !!press)
    await seat.end()
  }
})
test('rules that can’t be read are shown as they are, and give nothing', async () => {
  const t = setup({ rules: odd({ known: false }, 'threads'), press: [1], existing: true }), seat = await t.take(), p = child()
  assert.equal(await seat.started(p.pid), 'declined')
  assert.match(t.sheets[0].detail, /couldn’t read the role’s full rules/)
  assert.ok(!t.log.includes('bind'))
  await seat.end()
})

test('while it is held nothing is asked, and once it isn’t a press takes it again', async () => {
  const held = { claim: 'cl_old', request: 'rq_old' }, holder = { binding: 'bd_9', epoch: 1, provider: 'Anthropic', harness: 'Claude Code', label: 'Marlotte on this Mac', since: '2026-12-01T00:00:00Z' }
  const t = setup({ now: { cl_old: { state: 'ok', holder } } }), seat = await t.take({ held, win: undefined }), p = child()
  assert.equal(await seat.started(p.pid), 'held')
  assert.deepEqual([t.sheets.length, t.kept.length, t.log.includes('bind')], [0, 0, false])
  await seat.end()
  const gone = setup({ now: { cl_old: { state: 'ended' } } })
  assert.equal((await gone.take({ held })).claim, 'cl_new')
  assert.deepEqual([gone.sheets.length, gone.log[0]], [0, 'register t1'])
  assert.deepEqual(await setup({ now: { cl_old: { state: 'offline' } } }).take({ held }), { refused: 'engine' })
  assert.deepEqual(await setup({ now: { cl_old: { state: 'unknown' } } }).take({ held }), { refused: 'role' })
  assert.deepEqual(await setup({ offline: true }).take(), { refused: 'engine' })
})

test('a launch left behind is settled only once its processes are gone', async () => {
  const held = { claim: 'cl_old', request: 'rq_old' }, p = child()
  const alive = setup({ left: p.pid })
  assert.deepEqual(await alive.take({ held }), { refused: 'still-running' })
  assert.deepEqual([alive.log, alive.sheets], [[], []])
  process.kill(-p.pid, 'SIGKILL')
  await new Promise(go => p.once('exit', go))
  const dead = setup({ left: p.pid })
  assert.equal((await dead.take({ held })).claim, 'cl_new')
  assert.equal(dead.log[0], 'settled')
})

test('a group that macOS can’t yet answer for is asked about again', async t => {
  const answers = ['EPERM', 'EPERM', 'ESRCH'], { kill } = process
  t.after(() => { process.kill = kill })
  process.kill = (pid, signal) => { if (pid !== -77 || signal !== 0) return kill.call(process, pid, signal); throw Object.assign(Error('x'), { code: answers.length > 1 ? answers.shift() : answers[0] }) }
  const s = setup({ left: 77 })
  assert.equal((await s.take({ held: { claim: 'cl_old', request: 'rq_old' } })).claim, 'cl_new')
  answers[0] = 'EPERM' // and one it never answers for isn't taken as ended
  assert.deepEqual(await setup({ left: 77 }).take({ held: { claim: 'cl_old', request: 'rq_old' } }), { refused: 'still-running' })
})

test('a start the app stopped partway frees the role before the next', async () => {
  const t = setup(), seat = await t.take({ readying: true }), p = child()
  assert.equal(t.log[0], 'never ran first-mate')
  assert.deepEqual(t.marks, [false, true]) // freed, then readied again
  assert.equal(await seat.started(p.pid), 'held')
  assert.deepEqual(t.marks, [false, true, false])
  await seat.end()
  const stuck = setup({ stuck: true })
  assert.deepEqual([await stuck.take({ readying: true }), stuck.marks, stuck.sheets], [{ refused: 'role' }, [], []])
})

test('a role whose end the Engine didn’t record is free again at the next start', async () => {
  let away = true
  const held = { claim: 'cl_old', request: 'rq_old' }, holder = { binding: 'bd_9', epoch: 1, provider: 'Anthropic', harness: 'Claude Code', label: 'Marlotte on this Mac', since: '2026-12-01T00:00:00Z' }
  const p = child(), t = setup({ now: { cl_old: { state: 'ok', holder } }, left: p.pid, away: () => away })
  // The group it had before is this one, so nothing is left until it ends.
  process.kill(-p.pid, 'SIGKILL')
  await new Promise(go => p.once('exit', go))
  const seat = await t.take({ held }), q = child()
  assert.equal(await seat.started(q.pid), 'held')
  await assert.rejects(seat.end())
  t.log.length = 0
  away = false
  const next = await t.take({ held }), r = child()
  assert.deepEqual(t.log, ['confirmed', 'prepare'])
  assert.equal(await next.started(r.pid), 'held')
  assert.equal(t.sheets.length, 0)
  await next.end()
  // One that never had a program is freed as a start cut short is.
  away = true
  const none = setup({ away: () => away }), never = await none.take()
  assert.equal(await never.started(null), 'gone')
  await assert.rejects(never.end())
  assert.deepEqual(none.marks, [true])
})

test('a program that never started holds nothing', async () => {
  const t = setup(), seat = await t.take()
  assert.equal(await seat.started(null), 'gone')
  await seat.end()
  assert.ok(!t.log.includes('bind') && t.log.includes('finish'))
})
