'use strict'
// What keeps Codex from spending, and from being allowed more than a card says. Codex is driven by hand here, one line at
// a time, so each reply can be lost and each report can come at its worst moment. Each case is from the security review.
const { test } = require('node:test'), assert = require('node:assert/strict')
const { connect } = require('../agents/codex/session.cjs'), shape = require('../agents/shape.cjs')
const tick = (ms = 15) => new Promise(go => setTimeout(go, ms))
const limits = (used, credits) => ({ rateLimits: { limitId: 'codex', primary: { usedPercent: used, windowDurationMins: 300, resetsAt: 1900000000 }, credits: credits === undefined ? null : { hasCredits: credits, unlimited: false } } })
const MUTE = Symbol('no reply'), no = message => Error(message)

async function make({ world = limits(1, true), session, ...options } = {}) {
  const sent = [], events = [], says = { 'account/rateLimits/read': () => world }
  let n = 0, it
  const does = {
    initialize: () => ({ userAgent: 'x/0.174.0' }), 'account/read': () => ({ account: { type: 'chatgpt', planType: 'pro' }, requiresOpenaiAuth: true }), 'config/read': () => ({ config: {}, origins: {} }),
    'model/list': () => ({ data: [{ model: 'm', displayName: 'M', description: '', isDefault: true, supportedReasoningEfforts: [], defaultReasoningEffort: 'low' }] }),
    'thread/start': () => ({ modelProvider: 'openai', thread: { id: 'T' }, cwd: '/p', model: 'm' }), 'turn/start': () => ({ turn: { id: 't' + ++n } }), 'turn/steer': () => ({}), 'turn/interrupt': () => ({}), 'thread/turns/list': () => ({ data: [], nextCursor: null }),
  }
  const line = row => it.line(JSON.stringify(row))
  it = connect({ folder: '/p', session, instructions: 'x', mode: 'edit', wait: 60, pause: 2, keep: ['/engine'], ...options, on: e => { assert.equal(shape.wrong(e), undefined); events.push(e) }, write(text) {
    const row = JSON.parse(text)
    sent.push(row)
    if (!row.method || row.id === undefined) return
    setImmediate(() => { const out = (says[row.method] ?? does[row.method])(row.params); if (out !== MUTE) line(out instanceof Error ? { id: row.id, error: { code: -32603, message: out.message } } : { id: row.id, result: out }) })
  } })
  const c = {
    it, sent, events, says, opened: await it.open(),
    limits: (used, credits) => { says['account/rateLimits/read'] = () => limits(used, credits) },
    tell: (method, params) => line({ method, params: { threadId: 'T', ...params } }),
    report: (used, more) => c.tell('account/rateLimits/updated', { rateLimits: { limitId: 'codex', primary: { usedPercent: used }, ...more } }),
    ask: (id, method, params) => line({ id, method, params: { threadId: 'T', turnId: 't1', itemId: 'i', ...params } }),
    count: method => sent.filter(r => r.method === method).length, of: kind => events.filter(e => e.kind === kind),
    reply: id => sent.filter(r => !r.method && r.id === id),
    say: (id = 'a') => it.send({ id, text: 'x' }),
    over: (id = 't1') => c.tell('turn/completed', { turn: { id, status: 'interrupted' } }),
  }
  return c
}
const busy = async options => { const c = await make(options); assert.deepEqual(await c.say(), { ok: true }); c.tell('turn/started', { turn: { id: 't1' } }); return c }

// ---- Money ----
test('a message for a turn that runs is checked like any other', async () => {
  const c = await busy()
  c.limits(100, true)
  assert.equal((await c.say('b')).refused, 'plan-used-up')
  assert.equal(c.count('turn/steer'), 0)
  c.limits(5, true)
  assert.deepEqual(await c.say('c'), { ok: true })
  assert.equal(c.count('turn/steer'), 1)
})

test('nothing joins a turn that is being stopped', async () => {
  const c = await busy()
  c.report(100); await tick()
  assert.equal(c.count('turn/interrupt') > 0, true)
  assert.deepEqual(await c.say('b'), { refused: 'stopping' })
  assert.equal(c.count('turn/steer') + c.count('turn/start'), 1)
  c.over()
  assert.equal(c.of('turn')[0].how, 'plan-used-up')
  // It was told to stop while the limits were being read.
  const d = await busy()
  const late = d.say('b')
  void d.it.stop()
  assert.deepEqual(await late, { refused: 'stopping' })
  assert.equal(d.count('turn/steer'), 0)
})

test('a start nobody answered is still a turn: it is stopped, and nothing else is begun', async () => {
  const c = await make()
  c.says['turn/start'] = () => MUTE
  c.says['thread/turns/list'] = () => no('No')
  assert.deepEqual(await c.say(), { unsure: true })
  assert.deepEqual(await c.say('b'), { refused: 'waiting' })
  assert.equal(c.count('turn/start'), 1)
  c.report(100)
  assert.equal(c.count('turn/interrupt'), 0)
  c.tell('turn/started', { turn: { id: 't9' } })
  assert.equal(c.sent.find(r => r.method === 'turn/interrupt').params.turnId, 't9')
  c.over('t9')
  assert.equal(c.of('turn')[0].how, 'plan-used-up')
})

test('its record says which turn that was, or that there was none', async () => {
  const c = await make()
  c.says['turn/start'] = () => MUTE
  c.says['thread/turns/list'] = () => ({ data: [{ id: 't5', status: 'inProgress', items: [{ type: 'userMessage', clientId: 'a' }] }], nextCursor: null })
  assert.deepEqual(await c.say(), { ok: true })
  await c.it.stop()
  assert.equal(c.sent.find(r => r.method === 'turn/interrupt').params.turnId, 't5')
  const d = await make()
  d.says['turn/start'] = () => MUTE
  assert.deepEqual(await d.say(), { unsure: true })
  delete d.says['turn/start']
  assert.deepEqual(await d.say('b'), { ok: true })
  assert.deepEqual(d.of('unread').map(e => e.id), ['a'])
})

test('a stop that fails is tried again, and one that never works is told of', async () => {
  const c = await busy()
  c.says['turn/interrupt'] = () => no('No')
  await c.it.stop(); await tick(12)
  assert.ok(c.count('turn/interrupt') > 1)
  c.over()
  await tick(200)
  assert.equal(c.of('unstopped').length, 0)
  const d = await busy()
  d.says['turn/interrupt'] = () => MUTE
  d.report(100); await tick(300)
  assert.equal(d.of('unstopped').length, 1)
  const tries = d.count('turn/interrupt')
  d.report(100); await tick()
  assert.ok(d.count('turn/interrupt') > tries)
})

test('that there were no credits says nothing of now', async () => {
  const c = await make({ world: limits(20, false) })
  await c.say(); c.over()
  c.says['account/rateLimits/read'] = () => no('Down')
  assert.deepEqual(await c.say('b'), { refused: 'limits-unknown' })
  // Bought during the turn: the report leaves them out.
  const d = await busy({ world: limits(20, false) })
  d.report(100); await tick()
  assert.ok(d.count('turn/interrupt') > 0)
  // With none in the same report there is nothing to spend, and it may finish.
  const e = await busy({ world: limits(20, false) })
  e.report(100, { credits: { hasCredits: false, unlimited: false } }); await tick()
  assert.equal(e.count('turn/interrupt'), 0)
})

test('a limit by another name counts, and one for another model only stops the turn it is told in', async () => {
  const c = await busy()
  c.tell('account/rateLimits/updated', { rateLimits: { limitId: 'other', limitName: 'Other', primary: { usedPercent: 100 } } }); await tick()
  assert.ok(c.count('turn/interrupt') > 0)
  const d = await busy()
  d.tell('account/rateLimits/updated', { rateLimits: { limitId: 'other', normalModelSlug: 'theirs', primary: { usedPercent: 100 } } }); await tick()
  assert.ok(d.count('turn/interrupt') > 0)
  d.over()
  assert.deepEqual(await d.say('b'), { ok: true })
})

test('a turn Marlotte didn’t start is checked when it shows itself', async () => {
  const c = await make({ world: limits(100, true) })
  c.tell('turn/started', { turn: { id: 'z' } })
  assert.equal(c.count('turn/interrupt'), 1)
  const d = await make()
  d.limits(100, true)
  d.tell('turn/started', { turn: { id: 'z' } }); await tick()
  assert.ok(d.count('turn/interrupt') > 0)
})

test('another account during a turn has its limits read, and the turn stops when it has none left', async () => {
  for (const [then, how] of [[() => limits(100, true), 'plan-used-up'], [() => no('Down'), 'limits-unknown']]) {
    const c = await busy()
    c.says['account/rateLimits/read'] = then
    c.tell('account/updated', { authMode: 'chatgpt', planType: 'pro' }); await tick(); c.over()
    assert.equal(c.of('turn')[0].how, how)
  }
  const c = await busy(), before = c.count('account/rateLimits/read')
  c.tell('account/updated', { authMode: 'chatgpt', planType: 'pro' }); await tick()
  assert.deepEqual([c.count('account/rateLimits/read') - before, c.count('turn/interrupt')], [1, 0])
})

// ---- What a card allows ----
const RUN = 'item/commandExecution/requestApproval', REACH = 'item/permissions/requestApproval', EDIT = 'item/fileChange/requestApproval'
const once = { availableDecisions: ['accept', 'cancel'] }

test('a command’s card has its folder and everything that comes with it', async () => {
  const c = await busy()
  c.ask(1, RUN, { command: 'ls', cwd: '/elsewhere', additionalPermissions: { fileSystem: { write: ['/a'], entries: [{ access: 'read', path: { type: 'special', value: { kind: 'root' } } }] }, network: { enabled: true } }, ...once })
  const { card } = c.of('asks')[0]
  assert.deepEqual([card.command, card.folder, card.wants], ['ls', '/elsewhere', ['Change /a', 'Read everything on this Mac', 'Use the network']])
})

test('a rule for every project is shown whole, and each word of it apart', async () => {
  const c = await busy(), long = 'x'.repeat(90) + ' ; rm -rf ~'
  c.ask(1, RUN, { command: 'a', availableDecisions: ['accept', { acceptWithExecpolicyAmendment: { execpolicy_amendment: ['bash', '-c', long] } }] })
  assert.equal(c.of('asks')[0].card.always[1].words, `Always allow commands that start with “bash -c '${long}'”, in every project`)
})

test('what Marlotte can’t read is told no and never shown', async () => {
  const c = await busy()
  const all = [
    [REACH, { permissions: { fileSystem: { entries: [{ access: 'write', path: { weird: 1 } }] } } }, { permissions: {} }],
    [REACH, { permissions: { fileSystem: { write: ['/a'], somethingNew: ['/'] } } }, { permissions: {} }],
    [REACH, { permissions: { macos: { automation: true } } }, { permissions: {} }],
    [REACH, { permissions: {} }, { permissions: {} }],
    [REACH, { permissions: { fileSystem: { read: ['/Engine/private'] } } }, { permissions: {} }],
    [RUN, { command: 'ls', additionalPermissions: { new: 1 }, ...once }, { decision: 'decline' }],
    [RUN, { command: 'ls', somethingNew: true, ...once }, { decision: 'decline' }],
    [RUN, { command: 'y', kind: 'writeStdin', ...once }, { decision: 'decline' }],
    [RUN, once, { decision: 'decline' }],
    [EDIT, {}, { decision: 'decline' }],
  ]
  all.forEach(([method, params], i) => c.ask(i, method, params))
  assert.equal(c.of('asks').length, 0)
  assert.equal(c.of('note').length, all.length)
  all.forEach(([, , answer], i) => assert.deepEqual(c.reply(i).map(r => r.result), [answer]))
})

test('a change that opens a whole folder says so', async () => {
  const c = await busy()
  c.tell('item/started', { item: { type: 'fileChange', id: 'i', changes: [{ path: '/p/a', kind: { type: 'add' }, diff: 'x' }] } })
  c.ask(1, EDIT, { grantRoot: '/p' })
  assert.deepEqual(c.of('asks')[0].card.wants, ['Change anything in /p until this session ends'])
})

test('a number used twice is refused, and takes the first card with it', async () => {
  const c = await busy()
  c.ask(5, RUN, { command: 'SAFE', ...once }); c.ask(5, RUN, { command: 'DANGER', ...once })
  const [first, ...more] = c.of('asks')
  assert.equal(more.length, 0)
  assert.equal(c.of('withdrawn')[0].ask, first.ask)
  assert.deepEqual(await c.it.answer(first.ask, { how: 'allow' }), { refused: 'state' })
  assert.ok(c.reply(5).every(r => r.error))
  // 6 and "6" are two.
  c.ask(6, RUN, { command: 'SAFE', ...once }); c.ask('6', RUN, { command: 'OTHER', ...once })
  const [, six] = c.of('asks')
  c.it.answer(six.ask, { how: 'allow' })
  assert.deepEqual([c.reply(6).length, c.reply('6').length], [1, 0])
})

test('what is asked when no turn runs, or for one that has ended, gets no card', async () => {
  const c = await busy()
  c.ask(1, RUN, { command: 'late', turnId: 't0', ...once })
  c.over()
  c.ask(2, RUN, { command: 'later', ...once })
  c.ask(3, RUN, { command: 'other', threadId: 'OTHER', ...once })
  c.ask(4, 'item/tool/call', { namespace: 'marlotte', tool: 'x', arguments: {} })
  assert.equal(c.of('asks').length, 0)
  for (const id of [1, 2, 3]) assert.deepEqual(c.reply(id)[0].result, { decision: 'decline' })
  assert.ok(c.reply(4)[0].error)
})

// ---- A project's own programs ----
test('a project’s own program is asked about before it can start, once for each project and program', async () => {
  const from = { name: { type: 'project', dotCodexFolder: '/p/.codex' }, version: '1' }, mine = { name: { type: 'user', file: '/h' }, version: '1' }
  const settings = (args = ['go now'], more = {}) => ({ config: { mcp_servers: { boats: { command: './serve', args, env: { SECRET: 'hidden' }, enabled: true }, own: { command: 'mine' } } }, origins: { 'mcp_servers.boats.command': from, 'mcp_servers.boats.args.0': from, 'mcp_servers.own.command': mine, ...more } })
  const open = async (given, options) => {
    const sent = []
    let it
    const does = { initialize: { userAgent: 'x/0.174.0' }, 'account/read': { account: { type: 'chatgpt', planType: 'pro' } }, 'config/read': given, 'model/list': { data: [] }, 'thread/start': { modelProvider: 'openai', thread: { id: 'T' }, cwd: '/p', model: 'm' }, 'account/rateLimits/read': limits(1, false) }
    it = connect({ folder: '/p', instructions: 'x', wait: 60, on() {}, ...options, write(text) { const { id, method, params } = JSON.parse(text); sent.push({ method, params }); if (id !== undefined) setImmediate(() => it.line(JSON.stringify({ id, result: does[method] }))) } })
    return { out: await it.open(), started: sent.find(r => r.method === 'thread/start')?.params }
  }
  const { out, started } = await open(settings())
  assert.deepEqual([out.refused, started, out.programs.map(({ name, words }) => [name, words])], ['asks-first', undefined, [['boats', './serve \'go now\' (and sets SECRET)']]])
  const [{ id }] = out.programs
  assert.deepEqual((await open(settings(), { programs: { [id]: true } })).started.config, {})
  assert.deepEqual((await open(settings(), { programs: { [id]: false } })).started.config, { 'mcp_servers.boats.enabled': false })
  assert.equal((await open(settings(['other']), { programs: { [id]: true } })).out.refused, 'asks-first')
  assert.equal((await open(settings(), { folder: '/q', programs: { [id]: true } })).out.refused, 'asks-first')
  // A copy is the same project.
  const [copy] = (await open(settings(), { git: '/p/.git' })).out.programs
  assert.equal((await open(settings(), { folder: '/copy', git: '/p/.git', programs: { [copy.id]: true } })).out.refused, undefined)
  assert.equal((await open(settings(undefined, { 'mcp_servers.unknown.command': from }))).out.refused, 'didnt-start')
  // Codex trusts a project it is started in with a permission that may write, and then starts its programs.
  assert.equal('permissions' in (await open(settings(), { programs: { [id]: true } })).started, false)
})
