'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { hostedFiles, offlineWorkerFiles } = require('../hosted-files.cjs')
test('offline mode does not allow the role credential or outbound sockets', {skip:process.platform !== 'darwin'}, () => {
  const plan = { fleetHome:'/private/tmp/fixture',hostDir:'/private/tmp/host',locks:'/private/tmp/locks',
    token:'/private/tmp/fixture/bindings/role',files:[{file:'/private/tmp/host/settings'}],
    writeProtected:[],binary:'/usr/bin/true',argv:[] }
  const cli = hostedFiles(plan), worker = offlineWorkerFiles(plan)
  assert.ok(cli.argv.some(v => v.endsWith('='+plan.token)))
  assert.ok(worker.argv.every(v => !v.includes(plan.token)))
  assert.ok(worker.argv.some(v => v.endsWith('='+plan.files[0].file)))
  assert.match(worker.argv[worker.argv.indexOf('-p')+1], /\(deny network-outbound\)/)
  assert.throws(() => offlineWorkerFiles({...plan, files:[{file:plan.token}]}))
})

test('offline connector settings remove both direct exceptions at Start and Resume', () => {
  const { connector, hostSettings } = require('../claude-connector.cjs')
  const ctx = { fleetHome: '/fixture/Fleet', token: '/fixture/Fleet/bindings/cl_synthetic.token',
    locks: '/fixture/locks', hostDir: '/fixture/host', worktree: '/fixture/work',
    protectedRoots: ['/fixture/sitting'], file: name => '/fixture/host/' + name }
  const settings = options => JSON.parse(connector.plan({ login: 'shared', ...options }, ctx).files[0].text)
  const direct = settings({})
  assert.deepEqual(direct.sandbox.filesystem.allowRead, [ctx.token])
  assert.deepEqual(direct.sandbox.network.allowUnixSockets, [ctx.fleetHome + '/fleet.sock'])
  assert.throws(() => hostSettings({ ...ctx, offline: 'no' }))
  for (const resume of [undefined, '00000000-0000-4000-8000-000000000001']) {
    const offline = settings({ offline: {}, resume })
    assert.ok(!JSON.stringify(offline).includes(ctx.token))
    assert.deepEqual(offline.sandbox.filesystem.allowRead, [])
    assert.deepEqual(offline.sandbox.network.allowUnixSockets, [])
    assert.equal(offline.sandbox.enabled, true)
    assert.equal(offline.sandbox.allowUnsandboxedCommands, false)
    for (const dir of [ctx.fleetHome, ctx.hostDir, ctx.locks, ...ctx.protectedRoots]) {
      assert.ok(offline.sandbox.filesystem.denyRead.includes(dir))
      assert.ok(offline.sandbox.filesystem.denyWrite.includes(dir))
      for (const tool of ['Read','Edit']) assert.ok(offline.permissions.deny.includes(tool + '(/' + dir + '/**)'))
    }
  }
})

const { connector } = require('../claude-connector.cjs')
const work = '/fixture/work'
const session = () => connector.session({ isolatedWorktree: work })
const init = { type: 'system', subtype: 'init', session_id: 'fixture', permissionMode: 'default',
  model: 'fixture', cwd: work, sandbox_enabled: true, apiKeySource: 'none', tools: ['Read', 'Write'],
  plugins: [{ name: 'cc-plugin-example', path: 'builtin', source: 'cc-plugin-example@builtin' }], mcp_servers: [] }
const result = { type: 'result', subtype: 'success', is_error: false, session_id: 'fixture', result: 'private' }
const push = (s, ...rows) => s.push(rows.map(row => JSON.stringify(row) + '\n').join(''))

test('offline initialization rejects configuration drift before content on every turn', () => {
  for (const change of [{ sandbox_enabled: false }, { sandbox_enabled: 'true' }, { sandbox_enabled: undefined },
    { mcp_servers: [{}] }, { mcp_servers: undefined }, { apiKeySource: 'env' }, { apiKeySource: undefined },
    { cwd: work + '/other' }, { cwd: undefined }, { tools: ['Read','SendMessage'] }, { tools: [] },
    { tools: undefined }, { plugins: [null] }, { plugins: undefined },
    { plugins: [{ ...init.plugins[0], path: '/unexpected' }] }, { plugins: [{ ...init.plugins[0], source: 'project' }] }]) {
    const s = session()
    s.send('one')
    const first = push(s, init, result)
    assert.deepEqual(first.map(e => e.kind), ['init','result'])
    assert.equal(s.takeFinal(first[1]), 'private')
    s.send('two')
    const refused = push(s, { ...init, ...change }, result)
    assert.deepEqual(refused, [{ kind: 'refused', reason: 'isolation' }])
    assert.deepEqual(push(s, init, result), [])
    assert.equal(s.send('three').refused, 'session')
  }
})

test('the previous turn cannot authorize a new card, text or final answer', () => {
  const rows = [result, { type: 'assistant', message: { content: [] } },
    { type: 'control_request', request_id: 'q', request: { subtype: 'can_use_tool', tool_name: 'Read', input: {} } }]
  for (const row of rows) {
    const s = session()
    s.send('one')
    push(s, init, result)
    s.send('two')
    assert.equal(push(s, row, init)[0].reason, 'before-init')
    assert.deepEqual(s.pending, [])
  }
  const s = session()
  assert.equal(push(s, init)[0].reason, 'outside-turn')
  const other = session()
  other.send('one')
  push(other, init, result)
  assert.equal(push(other, rows[2])[0].reason, 'outside-turn')
})

test('Resume pins its session independently of the sandbox report', () => {
  const s = connector.session({ isolatedWorktree: work, resume: 'original' })
  s.send('resume')
  assert.equal(push(s, init).at(-1).reason, 'resume-changed')
  assert.throws(() => connector.session({ isolatedWorktree: '' }))
})

test('malformed or foreign terminal invalidates pending and subsequent permission requests', () => {
  const card = { type: 'control_request', request_id: 'one',
    request: { subtype: 'can_use_tool', tool_name: 'Read', tool_use_id: 'read1', input: { file_path: 'a' } } }
  for (const terminal of [{ ...result, is_error: undefined }, { ...result, session_id: 'other' }]) {
    const s = session()
    s.send('start')
    push(s, init, card)
    assert.deepEqual(s.pending, ['one'])
    assert.deepEqual(push(s, terminal, { ...card, request_id: 'two' }), [{ kind: 'refused', reason: 'terminal' }])
    assert.deepEqual(s.pending, [])
    assert.equal(s.answer('one','allow').refused, 'session')
    assert.deepEqual(push(s, { ...card, request_id: 'three' }), [])
  }
})

test('only the requested turn can complete and an idle shutdown result is ignored', () => {
  for (const shutdown of [false, true]) {
    const s = session()
    s.send('start')
    push(s, init, result)
    if (shutdown) s.interrupt()
    assert.deepEqual(push(s, result), shutdown ? [] : [{ kind: 'refused', reason: 'terminal' }])
  }
})

test('isolated workers cannot request or report tools absent from this turn’s init', () => {
  const write = { type: 'control_request', request_id: 'edit',
    request: { subtype: 'can_use_tool', tool_name: 'Write', tool_use_id: 'w', input: { file_path: 'a', content: 'b' } } }
  const block = { type: 'assistant', message: { content: [
    { type: 'text', text: 'ignored' }, { type: 'tool_use', id: 'w', name: 'Write', input: {} },
  ] } }
  for (const row of [write, block]) {
    const s = session()
    s.send('first')
    push(s, init, result)
    s.send('second')
    push(s, { ...init, tools: ['Read'] })
    assert.deepEqual(push(s, row, result), [{ kind: 'refused', reason: 'isolation' }])
    assert.deepEqual(s.pending, [])
    assert.equal(s.answer('edit', 'allow').refused, 'session')
  }
  const s = session()
  s.send('first')
  assert.deepEqual(push(s, init, block, write).map(e => e.kind), ['init', 'assistant', 'permission'])
  assert.ok(s.answer('edit', 'allow').line)
})

test('a second init cannot add tools while a turn is active', () => {
  const s = session()
  s.send('first')
  push(s, { ...init, tools: ['Read'] })
  assert.deepEqual(push(s, init), [{ kind: 'refused', reason: 'isolation' }])
})
