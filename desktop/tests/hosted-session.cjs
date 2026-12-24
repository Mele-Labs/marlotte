'use strict'
const engineRoles = require('./fakes/roles.cjs')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const { open } = require('../crew-host.cjs')
const tick = () => new Promise(resolve => setImmediate(resolve))

async function setup(t, options = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(join(require('node:os').tmpdir(), 'hosted-')))
  if (options.legacy) fs.writeFileSync(join(dir, 'first-mate.session.json'), JSON.stringify({ session: 'legacy' }))
  if (options.interrupted) fs.writeFileSync(join(dir, 'first-mate.interrupted.json'), JSON.stringify({ at: '2026-12-17T12:00:00Z' }))
  if (options.record) fs.writeFileSync(join(dir, 'first-mate.hosted-session.json'), options.record, { mode: 0o600 })
  const roles = options.roster ?? ['first-mate', 'engineer'].map(name => ({ ship: 'test', name }))
  for (const { name } of roles) fs.mkdirSync(join(dir, name))
  const registrations = [], log = [], children = [], commands = []
  const hosting = {
    history: options.history,
    offline: options.offline,
    providerBlocked: options.providerBlocked,
    async checkPrevious(saved) {
      log.push('probe')
      assert.equal(saved.role,'first-mate')
      if(options.probe)return options.probe()
      return options.block?.() ? 'may-still-run' : 'checked-only'
    },
    async prepare(input) {
      options.observeClaim?.(input)
      log.push(input.move ? 'move' : 'prepare')
      if (options.block?.(input)) return { refused: 'may-still-run' }
      await options.ready
      const claim = 'cl_' + input.role, request = 'rq_' + input.role
      if (input.resume) {
        fs.mkdirSync(join(dir, 'bindings'), { recursive: true, mode: 0o700 })
        const file = join(dir, 'bindings', claim + '.token')
        fs.writeFileSync(file, 'synthetic', {mode: 0o600})
        options.prepared?.(file)
      }
      return {
        ...input, claim, request,
        expectedBinding: input.resume ? { binding: 'bd_saved', epoch: 1 } : undefined,
        recordProcess(pid) { registrations.push(pid); return true },
        activate() { log.push('activate'); return true },
        invalidate() { log.push('invalidate'); return true },
        async finish() {
          log.push('finish')
          await options.exit
          return { claim, request, receipt: 'rc_exit', state: 'withdrawn', ...options.result }
        },
        ...options.handle,
      }
    },
  }
  function supervisor(o) {
    const binding = o.role === 'engineer' ? 'bd_engineer' : 'bd_saved'
    const s = {
      state: 'starting', pid: options.pid ?? 777,
      async start() {
        if (options.checkResume && !options.checkResume(o)) return { refused:'identity' }
        if (options.start?.refused) { s.state = 'refused'; return options.start }
        if (options.spawnFailure) return { ok: true }
        if (!(await o.registerChild(s.pid))) { s.stop(); return { refused: 'hosting-unavailable' } }
        return s.state === 'stopped' ? { refused: 'stopped' } : { ok: true }
      },
      failedSpawn() { o.onProcess('unused'); s.end() },
      matchesHolder(holder,id) {
        return s.identity === 'bound' && id === 'cr_' + o.role && holder?.binding === binding && holder.epoch === 1
      },
      identity(identity) { o.onEvent({ kind: 'identity', identity }) },
      verify() { o.onVerified({ binding, epoch: 1, provider: options.offline ? 'Synthetic' : 'Anthropic', harness: options.offline ? 'Offline test' : 'Claude Code',
        label: 'Marlotte on this Mac', since: '2026-12-17T12:00:00Z' }, 'cr_' + o.role) },
      init(session = 'saved') { if (!options.delayVerify) s.verify(); o.onEvent({ kind: 'init', mode: 'default', session }) },
      result(usage) { o.onEvent({ kind: 'result', outcome: 'done', usage }) },
      ask() { o.onEvent({ kind: 'permission', id: 'read', tool: 'Read', fields: [] }) },
      async answer() { await options.verify; return s.state === 'stopped' ? { refused: 'stale' } : { ok: true } },
      spawn() {
        s.state = 'idle'
        if (o.onProcess('spawn') === false) s.stop()
      },
      exit() { o.onProcess('exit') },
      end(may = false) {
        s.state = may ? 'failed' : 'stopped'
        if (may) s.reason = 'may_still_be_running'
        o.onEvent({ kind: 'ended', how: 'exited', may_still_be_running: may })
      },
      stop() {
        if (options.slowStop) { s.state = 'stopping'; return options.slowStop.then(() => s.end(true)) }
        s.end()
      },
      retire() { s.state = 'stopped'; return { ok: true } },
    }
    children.push(s)
    return s
  }
  const host = open({ ship: 'test', repo: dir, cli: dir, cliHash: '0'.repeat(64), home: dir, hostDir: dir,
    claude: dir, worktrees: dir, requiresHosted: true }, {
    registrationTimeout: options.registrationTimeout,
    hosting: options.missing ? undefined : hosting, supervisor, leader: () => 'birth',
    kill(pid, signal) { if (options.kill) return options.kill(pid, signal); throw Object.assign(Error(), { code: 'ESRCH' }) },
    exec: async args => { commands.push(args); options.reading?.(); return { ok: true, result: { roles } } },
    ...(options.now ? { now: options.now } : {}),
  })
  t.after(async () => {
    await host.close()
    fs.rmSync(dir, { recursive: true, force: true })
    assert.ok(commands.every(args => args.includes('crew.roles')))
  })
  await tick()
  return { dir, host, log, registrations, children, act: (action, role = 'first-mate', id) => host.act({ role, action, ...(id ? { id } : {}) }) }
}

test('hosted decisions follow the exact process, and late signals cannot touch a replacement', async t => {
  const { act, children, log, host } = await setup(t)
  assert.ok((await act('start')).ok)
  const [s] = children
  assert.deepEqual(log, ['prepare'])
  s.spawn(); s.spawn()
  assert.equal((await act('claim')).refused, 'busy')
  s.exit(); s.spawn()
  assert.deepEqual(log, ['prepare', 'activate', 'invalidate'])
  s.end(); s.end()
  await tick()
  assert.ok((await act('claim')).ok)
  s.exit(); s.end()
  children[1].spawn()
  assert.deepEqual(log, ['prepare', 'activate', 'invalidate', 'finish', 'move', 'activate'])
  assert.doesNotMatch(JSON.stringify(host.view()), /cl_first|rq_first|rc_exit/)
  await act('stop')
  assert.deepEqual(log.slice(-2), ['invalidate', 'finish'])
})

for (const action of ['stop', 'close']) test(action + ' during preparation drains the unused handle without spawning', async t => {
  const ready = Promise.withResolvers(), exit = Promise.withResolvers()
  const { host, log, children, act } = await setup(t, { ready: ready.promise, exit: exit.promise })
  const starting = act('start')
  await tick()
  let done = false
  const stopping = (action === 'stop' ? act('stop') : host.close()).then(() => { done = true })
  ready.resolve()
  await tick()
  const before = done
  exit.resolve()
  await stopping
  assert.ok((await starting).refused)
  assert.equal(before, false)
  assert.deepEqual(log, ['prepare', 'invalidate', 'finish'])
  assert.equal(children.length, 0)
})

test('unknown group blocks replacement until verified retirement, independently per role', async t => {
  const { act, children, log } = await setup(t)
  await act('start')
  children[0].spawn(); children[0].end(true)
  assert.ok((await act('retry')).refused)
  assert.ok((await act('start', 'engineer')).ok)
  children[1].spawn()
  assert.deepEqual(log, ['prepare', 'activate', 'invalidate', 'prepare', 'activate'])
  assert.ok((await act('stop-again')).ok)
  await tick()
  assert.equal(log.at(-1), 'finish')
  assert.ok((await act('retry')).ok)
})

test('filesystem refusal records no spawn, settles once and allows a new launch', async t => {
  const options = { start: { refused: 'filesystem-preflight' } }
  const { act, registrations, log } = await setup(t, options)
  assert.equal((await act('start')).refused, 'filesystem-preflight')
  assert.deepEqual(registrations, [null])
  assert.deepEqual(log, ['prepare', 'invalidate', 'finish'])
  options.start = undefined
  assert.equal((await act('retry')).ok, true)
  assert.deepEqual(registrations, [null, 777])
  assert.equal(log.filter(item => item === 'finish').length, 1)
})

test('preflight refusal and asynchronous failure both release unused claim once', async t => {
  const options = { start: { refused: 'preflight' } }
  const { act, children, log } = await setup(t, options)
  assert.ok((await act('start')).refused)
  options.start = undefined
  options.spawnFailure = true
  assert.ok((await act('retry')).ok)
  children[1].failedSpawn()
  await tick()
  assert.deepEqual(log, Array(2).fill(['prepare', 'invalidate', 'finish']).flat())
})

for (const options of [{ missing: true }, { handle: { role: 'other' } }, { handle: { claim: '../bad' } }]) {
  test('no fallback when hosting is absent or mismatched ' + JSON.stringify(options), async t => {
    const { act, children } = await setup(t, options)
    assert.ok((await act('claim')).refused)
    assert.ok((await act('start')).refused)
    assert.equal(children.length, 0)
  })
}

for (const result of [{ request: 'rq_other' }, { state: 'pending' }, { receipt: null }]) {
  test('uncertain closure blocks another launch ' + JSON.stringify(result), async t => {
    const { act, children } = await setup(t, { result })
    await act('start')
    children[0].spawn()
    await act('stop')
    assert.ok((await act('claim')).refused)
    assert.equal(children.length, 1)
  })
}

test('Stop takes effect ahead of a queued retry while Allow once is verifying', async t => {
  const verify = Promise.withResolvers()
  const { host, children, act } = await setup(t, { verify: verify.promise })
  await act('start')
  const [s] = children
  s.spawn(); s.ask()
  const id = host.view().roles[0].thread[0].id
  const answer = host.act({ role: 'first-mate', action: 'answer', id, behavior: 'allow' })
  await tick()
  const retry = act('retry')
  const stop = act('stop')
  const state = s.state
  verify.resolve()
  assert.equal(state, 'stopped')
  assert.equal((await answer).refused, 'stale')
  assert.ok((await retry).refused)
  assert.ok((await stop).ok)
  assert.equal(children.length, 1)
})

test('refused New preserves Resume through pending closure and preflight refusal', async t => {
  const exit = Promise.withResolvers(), options = { exit: exit.promise }
  const { act, children, host } = await setup(t, options)
  await act('start')
  children[0].spawn(); children[0].init(); children[0].end()
  const pending = await act('new')
  exit.resolve()
  await tick()
  assert.ok(pending.refused)
  options.start = { refused: 'preflight' }
  assert.ok((await act('new')).refused)
  assert.equal(host.view().roles[0].resumable, true)
  options.start = undefined
  assert.ok((await act('resume')).ok)
})

test('a hosted start drops the earlier run’s token counts, even when it is refused', async t => {
  const options = {}
  const { act, children, host } = await setup(t, options)
  const usage = () => host.view().roles[0].usage
  const run = async (c, action) => {
    assert.ok((await act(action)).ok)
    assert.equal(usage(), undefined)
    children[c].spawn(); children[c].init()
    children[c].result({ input_tokens: 4, output_tokens: 5, cost_usd: 1 })
    assert.deepEqual(usage(), { input: 4, output: 5 })
    children[c].exit(); children[c].end()
    await tick()
  }
  await run(0, 'start')
  await run(1, 'resume')
  options.start = { refused: 'preflight' }
  assert.ok((await act('new')).refused)
  assert.equal(usage(), undefined)
  children[1].result({ input_tokens: 4 })
  assert.equal(usage(), undefined)
  // The totals since the host opened keep both runs, and not the late result.
  assert.deepEqual(host.view().roles[0].measures,
    { turns: 2, failed: 0, interrupted: 0, permissions: 0, input: 8, output: 10, incomplete: false })
})

for (const method of ['activate', 'invalidate']) {
  for (const failure of ['throw', 'reject', 'late']) test(method + ' must confirm synchronously, ' + failure, async t => {
    const wait = Promise.withResolvers()
    const { act, children, log } = await setup(t, { handle: { [method]() {
      if (failure === 'throw') throw Error()
      return failure === 'reject' ? Promise.reject(Error()) : wait.promise
    } } })
    await act('start')
    children[0].spawn()
    if (method === 'invalidate') await act('stop')
    wait.resolve(true)
    await tick()
    assert.equal(children[0].state, 'stopped')
    assert.ok((await act('new')).refused)
    if (method === 'invalidate') assert.ok(!log.includes('finish'))
  })
}

test('a failed activation and late init leave the saved conversation intact on reopen', async t => {
  const options = {}
  const { host, dir, act, children } = await setup(t, options)
  await act('start')
  children[0].spawn(); children[0].init()
  await act('stop')
  options.handle = { activate: () => false }
  await act('new')
  children[1].spawn(); children[1].init('other')
  await host.close()
  assert.equal(JSON.parse(fs.readFileSync(join(dir, 'first-mate.hosted-session.json'))).session, 'saved')
  const reopened = open({ ship: 'test', repo: dir, cli: dir, cliHash: '0'.repeat(64), home: dir, hostDir: dir,
    claude: dir, worktrees: dir, requiresHosted: true }, {
    exec: async () => ({ ok: true, result: engineRoles.roles([{ ship: 'test', name: 'first-mate' }]) }),
  })
  try {
    await tick()
    assert.equal(reopened.view().roles[0].resumable, true)
  } finally { await reopened.close() }
})

test('main records one detached PID before activation and never exposes it to the renderer', async t => {
  const { host, registrations, children, act, log } = await setup(t)
  await act('start')
  assert.deepEqual(registrations, [777])
  assert.deepEqual(log, ['prepare'])
  assert.ok((await act('send')).refused)
  children[0].spawn()
  assert.deepEqual(log, ['prepare', 'activate'])
  assert.doesNotMatch(JSON.stringify(host.view()), /"pid"|"pgid"|recordProcess/)
  await act('stop')
  assert.deepEqual(registrations, [777])
})

test('only known preflight and asynchronous spawn failures mark the launch unused', async t => {
  const options = { start: { refused: 'preflight' } }
  const { registrations, children, act } = await setup(t, options)
  await act('start')
  options.start = undefined
  options.spawnFailure = true
  await act('retry')
  assert.deepEqual(registrations, [null])
  children[1].failedSpawn()
  await tick()
  assert.deepEqual(registrations, [null, null])
})

for (const failure of ['throw', 'false', 'promise']) test('unacknowledged process recording blocks activation and release ' + failure, async t => {
  const { act, children, log } = await setup(t, { handle: { recordProcess() {
    if (failure === 'throw') throw Error()
    return failure === 'promise' ? Promise.reject(Error()) : false
  } } })
  assert.ok((await act('start')).refused)
  assert.equal(children[0].state, 'stopped')
  assert.ok((await act('retry')).refused)
  assert.deepEqual(log, ['prepare', 'invalidate'])
})


test('Resume requires the verified holder even if a saved conversation exists', async t => {
  const options = {}
  const { act, children } = await setup(t, options)
  await act('start')
  children[0].spawn(); children[0].init()
  await act('stop')
  options.handle = { expectedBinding: undefined }
  assert.ok((await act('resume')).refused)
  assert.equal(children.length, 1)
})

test('registration failure after a previous run retains the new group until confirmed gone', async t => {
  const options = {}
  const { act, children, log } = await setup(t, options)
  await act('start')
  children[0].spawn()
  await act('stop')
  const deferred = Promise.withResolvers()
  const probes = []
  let gone = false
  options.pid = 778
  options.slowStop = deferred.promise
  options.handle = { recordProcess: () => false }
  options.kill = (pid, signal) => {
    probes.push([pid, signal])
    if (gone || pid !== -778) throw Object.assign(Error(), { code: 'ESRCH' })
  }
  const result = await act('start')
  deferred.resolve()
  await tick()
  assert.equal(result.refused, 'hosting-unavailable')
  assert.equal((await act('stop-again')).refused, 'still-running')
  assert.equal(children[1].state, 'failed')
  assert.deepEqual(probes, [[-778, 0], [-778, 'SIGKILL'], [-778, 0]])
  gone = true
  assert.ok((await act('stop-again')).ok)
  assert.equal(children[1].state, 'stopped')
  assert.equal(log.filter(x => x === 'finish').length, 1)
  assert.ok((await act('start')).refused)
})

for (const action of ['stop', 'quit', 'exit']) test(action + ' during registration invalidates immediately and drains before release', async t => {
  const registration = Promise.withResolvers()
  const { act, children, host, log } = await setup(t, { handle: { recordProcess: () => registration.promise } })
  const start = act('start')
  await tick()
  assert.equal(host.view().roles[0].status, 'starting')
  const send = act('send')
  let done = false
  const stop = Promise.resolve(action === 'quit' ? host.quit() : action === 'exit' ? children[0].end() : act('stop')).then(() => { done = true })
  await tick()
  const before = [...log]
  const early = done
  registration.resolve(true)
  assert.deepEqual(before, ['prepare', 'invalidate'])
  if (action !== 'exit') assert.equal(early, false)
  assert.ok((await start).refused)
  assert.ok((await send).refused)
  await stop
  await tick()
  assert.deepEqual(log, ['prepare', 'invalidate', 'finish'])
})

test('registration timeout keeps the role blocked even after late success', async t => {
  const registration = Promise.withResolvers()
  const { act, children, log } = await setup(t, { registrationTimeout: 20, handle: { recordProcess: () => registration.promise } })
  assert.ok((await act('start')).refused)
  registration.resolve(true)
  await tick()
  assert.equal(children[0].state, 'stopped')
  assert.ok((await act('retry')).refused)
  assert.deepEqual(log, ['prepare', 'invalidate'])
})

test('an asynchronous unused-launch record is drained before cleanup', async t => {
  const registration = Promise.withResolvers()
  const { act, log } = await setup(t, { start: { refused: 'preflight' }, handle: { recordProcess(pid) {
    assert.equal(pid, null)
    return registration.promise
  } } })
  const start = act('start')
  await tick()
  const before = [...log]
  registration.resolve(true)
  assert.deepEqual(before, ['prepare', 'invalidate'])
  assert.ok((await start).refused)
  assert.deepEqual(log, ['prepare', 'invalidate', 'finish'])
})

test('a failed activation cannot clear an earlier Interrupted marker', async t => {
  const { dir, host, children, act } = await setup(t, { interrupted: true, handle: { activate: () => false } })
  await act('start')
  children[0].spawn()
  await tick()
  assert.equal(host.view().roles[0].interruptedAt, '2026-12-17T12:00:00Z')
  assert.equal(JSON.parse(fs.readFileSync(join(dir, 'first-mate.interrupted.json'))).at, '2026-12-17T12:00:00Z')
})

test('only a verified init and matching holder together create a private checkpoint', async t => {
  const { act, children, dir, host } = await setup(t, { delayVerify: true })
  await act('start')
  const [s] = children
  s.spawn()
  s.init('conversation-1')
  const file = join(dir, 'first-mate.hosted-session.json')
  assert.equal(fs.existsSync(file), false)
  s.verify()
  const row = JSON.parse(fs.readFileSync(file))
  assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  assert.deepEqual(Object.keys(row).sort(), ['claim', 'holder', 'request', 'role', 'session', 'ship', 'version'])
  assert.equal(row.holder.binding, 'bd_saved')
  assert.equal(row.holder.roleId, 'cr_first-mate')
  assert.equal(row.session, 'conversation-1')
  assert.doesNotMatch(JSON.stringify(host.view()), /conversation-1|bd_saved|cl_first-mate|rq_first-mate/)
  await act('stop')
  assert.doesNotMatch(fs.readFileSync(join(dir, 'crew-events.jsonl'), 'utf8'), /conversation-1|bd_saved|cl_first-mate|rq_first-mate/)
  s.init('other')
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), row)
})

test('a new host supplies the saved role privately and refuses a substituted binding before spawn', async t => {
  const { act, children, dir, host } = await setup(t)
  await act('start')
  children[0].spawn(); children[0].init()
  await host.close()
  const path = join(dir, 'first-mate.hosted-session.json')
  const row = JSON.parse(fs.readFileSync(path))
  let seen, started = false
  const reopen = () => open({ ship: 'test', repo: dir, cli: dir, cliHash: '0'.repeat(64), home: dir, hostDir: dir,
    claude: dir, worktrees: dir, requiresHosted: true }, {
    exec: async () => ({ ok: true, result: engineRoles.roles([{ ship: 'test', name: 'first-mate' }]) }),
    supervisor: () => { started = true; throw Error() },
    hosting: { prepare: async input => {
      seen = input.saved
      return { ...input, claim: row.claim, request: row.request, expectedBinding: { binding: row.holder.binding, epoch: 2 },
        recordProcess() {}, activate() {}, invalidate() {}, finish() {} }
    } },
  })
  const reopened = reopen()
  await tick()
  try {
    assert.ok((await reopened.act({ action: 'resume', role: 'first-mate' })).refused)
    assert.deepEqual(seen, row)
    assert.equal(started, false)
  } finally { await reopened.close() }
  const bad = async () => {
    const again = reopen()
    await tick()
    try {
      assert.equal(again.view().roles[0].resumable, false)
      assert.equal(again.view().roles[0].unavailable, true)
      assert.ok((await again.act({ action: 'start', role: 'first-mate' })).refused)
    } finally { await again.close() }
  }
  for (const invalid of [{ ship: 'other' }, { role: 'engineer' }, { holder: null }, { version: 2 }, { request: 'other' }]) {
    fs.writeFileSync(path, JSON.stringify({ ...row, ...invalid }))
    await bad()
  }
  fs.writeFileSync(path, JSON.stringify(row))
  fs.chmodSync(path, 0o644)
  await bad()
  fs.chmodSync(path, 0o600)
  fs.renameSync(path, path + '.other')
  fs.symlinkSync(path + '.other', path)
  await bad()
})

test('hosted New preserves legacy state and legacy Resume ignores hosted checkpoints', async t => {
  const { host, dir, act, children } = await setup(t, { legacy: true })
  const legacy = join(dir, 'first-mate.session.json')
  const hosted = join(dir, 'first-mate.hosted-session.json')
  assert.equal(host.view().roles[0].resumable, false)
  assert.ok((await act('new')).ok)
  children[0].spawn(); children[0].init()
  await host.close()
  assert.equal(JSON.parse(fs.readFileSync(legacy)).session, 'legacy')
  assert.equal(JSON.parse(fs.readFileSync(hosted)).session, 'saved')
  const check = async expected => {
    const old = open({ ship: 'test', repo: dir, cli: dir, cliHash: '0'.repeat(64), home: dir, hostDir: dir,
      claude: dir, worktrees: dir }, {
      exec: async () => ({ ok: true, result: engineRoles.roles([{ ship: 'test', name: 'first-mate' }]) }),
    })
    try {
      await tick()
      assert.equal(old.view().roles[0].resumable, expected)
    } finally { await old.close() }
  }
  await check(true)
  fs.unlinkSync(legacy)
  await check(false)
  fs.copyFileSync(hosted, legacy)
  await check(false)
})

for (const identity of ['given-away', 'not-bound', 'held', 'engine-not-reached']) {
  test('delayed init after ' + identity + ' needs fresh verification', async t => {
    const { act, children, dir } = await setup(t, { delayVerify: true })
    await act('start')
    const [s] = children
    s.spawn(); s.verify(); s.identity(identity); s.init()
    const file = join(dir, 'first-mate.hosted-session.json')
    assert.equal(fs.existsSync(file), false)
    s.verify()
    assert.equal(JSON.parse(fs.readFileSync(file)).session, 'saved')
    await act('stop')
  })
}

test('desktop IPC without a main adapter stays read-only even with legacy stage settings', async t => {
  const dir = fs.realpathSync(fs.mkdtempSync(join(require('node:os').tmpdir(), 'stage-')))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const cli = join(dir, 'observer')
  const script = `#!/bin/sh
printf '%s\\n' "$*" >> "$MARLOTTE_FLEET_HOME/calls"
echo '{"ok":true,"result":{"roles":[{"ship":"test","name":"first-mate"}]}}'
`
  fs.writeFileSync(cli, script, { mode: 0o700 })
  const cliHash = require('node:crypto').createHash('sha256').update(script).digest('hex')
  const worktrees = join(dir, 'worktrees')
  const journal = { cli, cliHash, home: dir, repo: dir,
    crew: { ship: 'test', claude: cli, hostDir: dir, worktrees, requiresHosted: false } }
  fs.writeFileSync(join(dir, 'first-mate.session.json'), '{"session":"legacy"}')
  const ipc = new Map()
  let ready
  const first = new Promise(resolve => { ready = resolve })
  const host = require('../crew-host.cjs').serve(journal, (k, fn) => ipc.set(k, fn), ready, () => {})
  try {
    await first
    const [role] = ipc.get('crew-read')().roles
    assert.equal(role.hosted, true)
    assert.equal(role.unavailable, true)
    assert.equal(role.resumable, false)
    for (const action of ['start', 'resume', 'new', 'retry', 'claim']) {
      const result = await ipc.get('crew-act')(null, { role: 'first-mate', action, requiresHosted: false })
      assert.deepEqual(result, { refused: 'hosting-unavailable' })
    }
    assert.deepEqual(fs.readdirSync(worktrees), [])
    const calls = fs.readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n')
    for (const call of calls) assert.match(call, /^--json --caller app:observer call crew\.roles /)
  } finally { await host.close() }
})

test('Quit still invalidates and stops crew when Interrupted cannot be recorded', async t => {
  const { dir, host, act, children, log } = await setup(t)
  assert.ok((await act('start')).ok)
  children[0].spawn()
  children[0].state = 'working'
  assert.equal(host.busy().length, 1)
  fs.renameSync(dir, dir + '.moved')
  try {
    await assert.rejects(host.quit())
    assert.ok(log.includes('invalidate'))
    assert.equal(children[0].state, 'stopped')
  } finally {
    fs.renameSync(dir + '.moved', dir)
  }
})

test('only Resume may recover an interrupted reservation and a surviving group can be rechecked in place', async t => {
  const attempts = []
  let alive = true
  const { host, act, children } = await setup(t, { block(input) {
    if (!input.resume) return false
    attempts.push(input.explicitResume)
    return !input.explicitResume || alive
  } })
  await act('start')
  children[0].spawn()
  children[0].init()
  await act('stop')
  await tick()
  assert.equal((await act('retry')).refused,'may-still-run')
  assert.equal((await act('resume')).refused,'may-still-run')
  const held = host.view().roles[0]
  assert.equal(held.resumeBlocked,true)
  assert.equal(held.unavailable,false)
  assert.equal(held.notice,'may-still-run')
  assert.equal(children.length,1)
  for (const name of ['retry','claim','start','new']) assert.equal((await act(name)).refused,'may-still-run')
  alive = false
  assert.ok((await act('resume')).ok)
  assert.deepEqual(attempts,[false,true,true])
  assert.equal(children.length,2)
  children[1].spawn()
  children[1].init()
  assert.equal(host.view().roles[0].resumeBlocked,undefined)
})

test('supervisor identity loss revokes main thread access before the next event',async t => {
  const calls=[]
  const { children, act }=await setup(t,{handle:{
    verified(){ calls.push('verified') },
    unverified(){ calls.push('revoked'); return true },
  }})
  await act('start')
  const [s]=children
  s.spawn()
  s.verify()
  s.identity('bound')
  s.identity('engine-not-reached')
  assert.deepEqual(calls,['verified','revoked'])
  s.verify()
  s.identity('given-away')
  assert.deepEqual(calls,['verified','revoked','verified','revoked'])
})

// The crew page after the desktop restarts. `reopen` makes a second host over the same
// folder, as the next opening does; `bind` stands in for the supervisor's verified hold.
const pinned = (thread, holder = { binding: 'bd_saved', epoch: 1 }) => ({ thread, voyage: 'work-' + thread, sender: holder })
function historyOf(rows, extra = {}) {
  const h = { rows, unreadable: 0, reads: [], saved: () => ({ rows: h.rows, unreadable: h.unreadable }),
    async read(row, valid) { h.reads.push(row.thread); await h.wait; assert.ok(valid()); return { request: { text: 'Check it.' }, reply: { text: 'Done.' } } }, ...extra }
  return h
}
async function reopened(t, history, { interrupted } = {}) {
  const first = await setup(t)
  await first.act('start')
  first.children[0].spawn(); first.children[0].init()
  await first.host.close()
  const record = fs.readFileSync(join(first.dir, 'first-mate.hosted-session.json'))
  const clock = { ms: Date.parse('2026-12-17T13:00:00Z') }
  const again = await setup(t, { history, interrupted, record, now: () => new Date(clock.ms) })
  again.clock = clock
  again.sender = Object.assign(new (require('node:events').EventEmitter)(), {isDestroyed:()=>false})
  again.checkReply = id => again.host.act({role:'first-mate', action:'check-review', id},again.sender)
  again.page = () => again.host.view().roles[0]
  again.show = () => again.act('show-reviews', 'first-mate', again.page().reviews?.id)
  again.resume = async () => {
    assert.ok((await again.act('resume')).ok)
    const s = again.children.at(-1)
    s.spawn(); s.init()
    const tell = s.identity
    s.identity = 'bound'
    return { s, tell }
  }
  return again
}

test('after a restart the page admits the gap, invents no time or message, and starts nothing', async t => {
  const h = historyOf([pinned('a')])
  const { page, children, log, resume, show } = await reopened(t, h)
  const p = page()
  assert.deepEqual([p.status, p.earlier, p.since, p.resumable, p.thread], ['stopped', true, undefined, true, []])
  assert.deepEqual(p.reviews, { state: 'held', items: [] })
  assert.deepEqual([children.length, log.length, h.reads.length], [0, 0, 0])
  assert.equal((await show()).refused, 'state')
  await resume()
  assert.equal(page().earlier, true)
  assert.deepEqual(page().thread, [])
  assert.deepEqual(page().reviews, { state: 'ready', id: page().reviews.id, items: [] })
  assert.deepEqual(h.reads, [])
})

test('an interrupted role keeps its recorded time, and a new session has no gap', async t => {
  const { page, act, children } = await reopened(t, undefined, { interrupted: true })
  assert.deepEqual([page().since, page().earlier], ['2026-12-17T12:00:00Z', true])
  assert.ok((await act('new')).ok)
  children[0].spawn(); children[0].init()
  assert.equal(page().earlier, undefined)
  assert.equal(page().reviews, undefined)
})

test('Show reads once; a double, stale or misnamed press never reads or shows again', async t => {
  let go
  const h = historyOf([pinned('a')], { wait: new Promise(done => { go = done }) })
  const { page, act, resume, host, clock } = await reopened(t, h)
  await resume()
  const { id, state } = page().reviews
  assert.equal(state, 'ready')
  for (const [action, other] of [['hide-reviews', id], ['show-reviews', undefined], ['show-reviews', 'review-0'], ['reviews', id]])
    assert.ok(!(await act(action, 'first-mate', other).catch(() => ({}))).ok, action)
  const press = act('show-reviews', 'first-mate', id)
  assert.deepEqual(page().reviews, { state: 'reading', id, items: [] })
  for (const action of ['show-reviews', 'hide-reviews']) assert.equal((await act(action, 'first-mate', id)).refused, 'busy')
  go()
  assert.ok((await press).ok)
  assert.deepEqual(page().reviews, { state: 'shown', id, items: [{ voyage: 'work-a', request: { text: 'Check it.' }, reply: { text: 'Done.' } }] })
  assert.deepEqual(page().thread, [])
  assert.doesNotMatch(JSON.stringify(host.view()), /bd_saved/)
  assert.equal((await act('show-reviews', 'first-mate', id)).refused, 'state')
  // Hide twice, then its second half landing on the new Show, then a held key.
  assert.ok((await act('hide-reviews', 'first-mate', id)).ok)
  for (const action of ['hide-reviews', 'show-reviews']) assert.equal((await act(action, 'first-mate', id)).refused, 'state')
  const next = page().reviews.id
  assert.notEqual(next, id)
  for (let i = 0; i < 4; i++) { assert.equal((await act('show-reviews', 'first-mate', next)).refused, 'state'); clock.ms += 400 }
  assert.deepEqual(page().reviews, { state: 'ready', id: next, items: [] })
  assert.deepEqual(h.reads, ['a'])
  clock.ms += 500
  assert.ok((await act('show-reviews', 'first-mate', next)).ok)
  assert.equal((await act('hide-reviews', 'first-mate', id)).refused, 'state')
  assert.equal(page().reviews.state, 'shown')
  assert.deepEqual(h.reads, ['a', 'a'])
})

test('a press drawn for an earlier session does nothing in the next one', async t => {
  const h = historyOf([pinned('a')])
  const { page, act, resume, children } = await reopened(t, h)
  await resume()
  const { id } = page().reviews
  await act('stop')
  children[0].end()
  await tick()
  await resume()
  assert.equal(page().reviews.state, 'ready')
  assert.notEqual(page().reviews.id, id)
  assert.equal((await act('show-reviews', 'first-mate', id)).refused, 'state')
  assert.deepEqual(h.reads, [])
})

test('a reminder archived while another is being read is neither read nor shown', async t => {
  let go
  const h = historyOf([pinned('a'), pinned('b')], { wait: new Promise(done => { go = done }) })
  const { page, show, resume } = await reopened(t, h)
  await resume()
  const press = show()
  h.rows = [pinned('a')]
  go()
  assert.ok((await press).ok)
  assert.deepEqual(h.reads, ['a'])
  assert.deepEqual(page().reviews.items.map(i => i.voyage), ['work-a'])
})

test('messages already read are discarded with their reminder, before and after they show', async t => {
  const h = historyOf([pinned('a'), pinned('b')])
  const read = h.read
  // The first one's reminder goes while the second is read.
  h.read = async (row, valid) => { const out = await read(row, valid); if (row.thread === 'b') h.rows = [pinned('b')]; return out }
  const { page, show, resume } = await reopened(t, h)
  await resume()
  assert.ok((await show()).ok)
  assert.deepEqual(page().reviews.items.map(i => i.voyage), ['work-b'])
  // Gone at the very next display, and back only as a fresh offer to read.
  const { id } = page().reviews
  h.rows = [pinned('b', { binding: 'bd_saved', epoch: 2 })]
  assert.deepEqual([page().reviews.state, page().reviews.items], ['none', []])
  h.rows = [pinned('b')]
  await tick()
  assert.doesNotMatch(JSON.stringify(page().reviews ?? {}), /Check it/)
  assert.notEqual(page().reviews?.id, id)
  assert.deepEqual(h.reads, ['a', 'b'])
})

test('a review from another holder is mentioned but never read, and only First mate’s page has any', async t => {
  const h = historyOf([pinned('a', { binding: 'bd_other', epoch: 1 }), pinned('b', { binding: 'bd_saved', epoch: 2 })])
  const { page, act, resume, host } = await reopened(t, h)
  assert.deepEqual(page().reviews, { state: 'none', elsewhere: true, items: [] })
  await resume()
  assert.equal((await act('show-reviews', 'first-mate', 'review-1')).refused, 'state')
  assert.equal((await act('show-reviews', 'engineer', 'review-1')).refused, 'state')
  assert.equal(host.view().roles[1].reviews, undefined)
  assert.deepEqual(h.reads, [])
})

test('losing the hold or stopping takes the messages off the page, even mid-read', async t => {
  for (const lose of [({ tell }) => tell('given-away'), ({ act }) => act('stop')]) {
    const h = historyOf([pinned('a')])
    const r = await reopened(t, h)
    const { tell } = await r.resume()
    const on = { tell, act: r.act }
    await r.show()
    assert.equal(r.page().reviews.state, 'shown')
    await lose(on)
    assert.deepEqual(r.page().reviews.items, [])
    assert.notEqual(r.page().reviews.state, 'shown')
  }
  let go
  const h = historyOf([pinned('a')], { wait: new Promise(done => { go = done }) })
  const r = await reopened(t, h)
  await r.resume()
  const press = r.show()
  await r.act('stop')
  go()
  assert.equal((await press).refused, 'state')
  assert.deepEqual(r.page().reviews, { state: 'held', items: [] })
})

test('one unreadable review doesn’t hide another, and a cleared reminder takes its messages with it', async t => {
  const h = historyOf([pinned('a'), pinned('b')])
  const read = h.read
  h.read = (row, valid) => row.thread === 'a' ? Promise.reject(Error('gone')) : read(row, valid)
  h.unreadable = 1
  const { page, show, resume } = await reopened(t, h)
  await resume()
  await show()
  assert.equal(page().reviews.unreadable, true)
  assert.deepEqual(page().reviews.items.map(i => [i.voyage, !!i.failed, !!i.reply]), [['work-a', true, false], ['work-b', false, true]])
  h.rows = [pinned('a')]
  assert.deepEqual(page().reviews.items.map(i => i.voyage), ['work-a'])
})

test('a live review shows only what each role wrote, exactly, and none of the delivery around it', async t => {
  const thread = 'th_00000000000000000000000001'
  const request = '{"file":"example.txt","after":"updated"}', reply = '{"finding": "<b>No final newline</b>"}\n'
  let running = true
  const posts = []
  const turns = require('../review-turns.cjs').reviewTurns({ thread,
    live: { current: () => running, done: new Promise(() => {}), stop() { running = false } },
    async dispatch(role, [, op, body]) {
      if (op !== 'fetch') { posts.push(body); return { ok: true } }
      return { ok: true, body: role === 'engineer' ? request : reply }
    } })
  const roster = reviewRoster()
  const claims = []
  const { host, act, children } = await setup(t, { roster, observeClaim: input => claims.push([input.provider, input.harness]),
    offline: { mode: 'turns', turn: () => turns } })
  assert.equal(host.view().login, 'offline')
  assert.equal(host.view().roles.find(r => r.name === 'engineer').offline, true)
  const prompts = []
  for (const [i, name] of ['first-mate', 'engineer'].entries()) {
    await act('start', name)
    const s = children[i]
    s.spawn(); s.init(); s.identity = 'bound'
    s.send = async (text, valid, receive) => { assert.ok(valid()); prompts.push({ text, receive }); return { ok: true } }
  }
  assert.deepEqual(claims, [['Synthetic', 'Offline test'], ['Synthetic', 'Offline test']])
  const answer = body => { const { text, receive } = prompts.at(-1); receive(text.split('\n')[1] + '\n' + body) }
  const signal = new AbortController().signal
  children[1].check = children[1].recheck = async () => children[1].identity
  const reviewer = { id: 'cr_engineer', binding: 'bd_engineer', epoch: 1 }
  const inbox = name => host.signalInbox({ thread, voyage: 'work', peer: 'cr_engineer',
    role: { name, id: 'cr_' + name }, binding: name === 'engineer' ? 'bd_engineer' : 'bd_saved', epoch: 1 }, () => running, signal,
    name === 'first-mate' ? reviewer : undefined)
  assert.equal(await host.reviewRole('first-mate').request(thread, () => running), true)
  answer(request)
  assert.equal(await inbox('engineer'), true)
  answer(reply)
  assert.equal(await inbox('first-mate'), true)
  assert.deepEqual(posts, [request, reply])
  const rows = n => host.view().roles[n].thread.map(x => x.text ?? x.event)
  assert.deepEqual(rows(0), ['review-request', request, reply])
  assert.deepEqual(rows(1), ['draft-review', reply])
  const finding = () => host.view().roles[0].thread.at(-1)
  assert.equal(finding().voyage, 'work')
  assert.ok(Number.isSafeInteger(finding().author.conversation))
  roster[1].holder.epoch++
  await host.refresh()
  assert.equal(finding().author, undefined)
  assert.equal(finding().reviewerState, 'changed')
  delete roster[1].holder
  await host.refresh()
  assert.equal(finding().reviewerState, 'vacant')
  roster.push({ ...roster[1] })
  await host.refresh()
  assert.equal(finding().reviewerState, undefined)
  assert.equal(finding().author, undefined)
  assert.equal(finding().text, reply)
  assert.equal(prompts.length, 3)
  assert.doesNotMatch(JSON.stringify(host.view()), /th_0|Review [0-9a-f]{8}-|untrusted|Return one plain-text|bd_saved/)
})

function reviewRoster() {
  return ['first-mate','engineer'].map(name => ({
    ship: 'test', name, role: { id: 'cr_' + name }, holder: { binding: name === 'engineer' ? 'bd_engineer' : 'bd_saved', epoch: 1, since: '2026-12-17T12:00:00Z' },
  }))
}
test('a changed observer roster blocks a review and inbox wake before the child rechecks', async t => {
  const roster = reviewRoster()
  const { host, act, children } = await setup(t, { roster })
  await act('start')
  const s = children[0]
  s.spawn(); s.init(); s.identity = 'bound'
  s.send = async () => { assert.fail('stale session received work') }
  const seat = host.reviewRole('first-mate')
  assert.equal(seat.ready(), true)
  roster[0].holder.epoch++
  await host.refresh()
  assert.equal(seat.ready(), false)
  assert.throws(() => host.reviewRole('first-mate'))
  assert.equal(await host.signalInbox({ role: { name:'first-mate', id:seat.id }, binding:seat.binding, epoch:seat.epoch },
    () => true, new AbortController().signal), false)
})

// A session whose own check has a verdict, as the real supervisor's does: null
// until the first one, and an event only when it changes.
const HOLDER = { binding: 'bd_saved', epoch: 1, label: 'Marlotte on this Mac', harness: 'Claude Code' }
async function checked(t, options = {}) {
  const roles = ['first-mate', 'engineer'].map(name => ({ ship: 'test', name }))
  const gate = {}
  const kit = await setup(t, { roster: roles, ...options, handle: { ...options.handle } })
  const at = () => kit.host.view().roles[0]
  const launch = async (action = 'start') => {
    assert.ok((await kit.act(action)).ok)
    const s = kit.children.at(-1), emit = s.identity
    let answer = null
    s.identity = null
    s.checks = 0
    s.matchesHolder = h => s.identity === 'bound' && h?.binding === HOLDER.binding && h?.epoch === HOLDER.epoch
    s.verdict = x => { if (x === 'bound') s.verify(); s.identity = x; emit(x) }
    s.answers = x => { answer = x }
    // As the supervisor's: check joins one already running, recheck never does.
    let running
    s.check = () => running ??= (async () => {
      s.checks++
      const asked = answer
      await gate.wait
      running = undefined
      if (asked && asked !== s.identity) s.verdict(asked)
    })()
    s.recheck = () => running ? running.then(() => s.check()) : s.check()
    s.spawn()
    return s
  }
  return { ...kit, roles, at, launch, gate, settle: async () => { for (let i = 0; i < 4; i++) await tick() } }
}
const claimed = role => { role.claims = [{ claim: 'cl_' + role.name }] }

test('a start says it is starting while main prepares, never that nobody holds the role', async t => {
  const ready = Promise.withResolvers()
  const { act, host } = await setup(t, { ready: ready.promise })
  const starting = act('start')
  await tick()
  const read = () => host.view().roles[0]
  assert.deepEqual([read().status, read().notice, read().composer, read().running], ['starting', undefined, 'starting', false])
  assert.ok(read().since)
  ready.resolve()
  assert.ok((await starting).ok)
  assert.equal(read().status, 'starting')
})

test('a refused preparation leaves starting and keeps its recovery', async t => {
  const { act, host } = await setup(t, { block: () => true })
  assert.ok((await act('start')).refused)
  const read = host.view().roles[0]
  assert.notEqual(read.status, 'starting')
  assert.ok(read.notice)
})

test('a start reads as checking until a roster newer than its claim, then as the pending request', async t => {
  const { roles, at, launch, settle, host } = await checked(t)
  const seen = []
  const s = await launch()
  seen.push(at())
  s.verdict('not-bound') // judged before any roster read could list the claim
  seen.push(at())
  for (const r of seen) assert.deepEqual([r.status, r.notice, r.running], ['checking', undefined, true])
  claimed(roles[0])
  await host.refresh()
  await settle()
  assert.deepEqual([at().status, at().notice], ['waiting', 'claim'])
  // Approved: the claim leaves the list before this session's check agrees.
  roles[0].claims = []
  roles[0].holder = HOLDER
  const wait = Promise.withResolvers()
  s.answers('bound')
  s.recheck = (recheck => async () => { await wait.promise; return recheck() })(s.recheck)
  await host.refresh()
  assert.deepEqual([at().status, at().notice], ['checking', undefined])
  wait.resolve()
  await settle()
  assert.deepEqual([at().status, at().notice, at().assignment.label], ['idle', undefined, HOLDER.label])
})

test('a claim approved before any roster read listed it is checked once, not called a failure', async t => {
  const { roles, at, launch, settle, host } = await checked(t)
  const s = await launch()
  s.answers('bound')
  roles[0].holder = HOLDER
  s.verdict('not-bound')
  await host.refresh()
  await settle()
  assert.deepEqual([at().status, at().notice], ['idle', undefined])
})

test('a declined or expired request still ends in its genuine recovery', async t => {
  for (const listed of [true, false]) {
    const { roles, at, launch, settle, host } = await checked(t)
    const s = await launch()
    s.answers('not-bound')
    if (listed) claimed(roles[0])
    s.verdict('not-bound')
    await host.refresh(); await settle()
    if (listed) assert.equal(at().notice, 'claim')
    roles[0].claims = []
    await host.refresh(); await settle()
    assert.deepEqual([at().status, at().notice, at().assignment], ['not-held', 'not-held', 'vacant'], String(listed))
    const checks = s.checks
    await host.refresh(); await settle()
    assert.equal(s.checks, checks, 'one check settles it')
  }
})

async function held(t) {
  const kit = await checked(t)
  const s = await kit.launch()
  kit.roles[0].holder = HOLDER
  s.verdict('bound')
  await kit.host.refresh(); await kit.settle()
  assert.deepEqual([kit.at().status, kit.at().notice], ['idle', undefined])
  s.answers('given-away')
  return { ...kit, s }
}

test('a release leaves the role vacant and never says another session has it', async t => {
  const { roles, at, host, settle } = await held(t)
  roles[0].holder = undefined
  await host.refresh(); await settle()
  assert.deepEqual([at().status, at().notice, at().assignment, at().running], ['released', 'released', 'vacant', true])
  // Someone taking it afterwards is a real reassignment.
  roles[0].holder = { ...HOLDER, binding: 'bd_other', epoch: 2, label: 'Another' }
  await host.refresh(); await settle()
  assert.deepEqual([at().status, at().notice, at().assignment.label], ['given', 'given', 'Another'])
  assert.doesNotMatch(JSON.stringify(host.view()), /bd_other|bd_saved/)
})

test('an ended binding is unknown until a later roster read says what followed', async t => {
  const { roles, at, s, host, settle } = await held(t)
  s.verdict('given-away') // the roster on hand still names this session
  assert.deepEqual([at().status, at().notice, at().assignment], ['ended', 'ended', 'unknown'])
  await host.refresh(); await settle()
  assert.deepEqual([at().notice, at().assignment], ['ended', 'unknown'], 'its own old holding is no reassignment')
  roles[0].holder = undefined
  await host.refresh(); await settle()
  assert.deepEqual([at().notice, at().assignment], ['released', 'vacant'])
})

test('a lost Engine never turns an ended binding into a vacancy or a reassignment', async t => {
  let down = false
  const { at, s, roles, host, settle } = await held(t)
  roles[0].holder = undefined
  await host.refresh(); await settle()
  assert.equal(at().notice, 'released')
  down = true
  Object.defineProperty(roles, 'filter', { value() { if (down) throw Error('down'); return Array.prototype.filter.apply(this, arguments) } })
  await host.refresh(); await settle()
  assert.deepEqual([at().notice, at().assignment], ['ended', 'unknown'])
  down = false
  await host.refresh(); await settle()
  assert.deepEqual([at().notice, at().assignment], ['released', 'vacant'])
  assert.equal(s.state, 'idle')
})

test('a check that asked before the approval never answers for it', async t => {
  for (const [answer, end] of [['bound', ['idle', undefined, undefined]], ['not-bound', ['not-held', 'not-held', undefined]]]) {
    const { roles, at, launch, gate, settle, host } = await checked(t)
    const s = await launch()
    s.verdict('not-bound')
    claimed(roles[0])
    await host.refresh(); await settle()
    assert.equal(at().notice, 'claim')
    const old = Promise.withResolvers(), fresh = Promise.withResolvers()
    gate.wait = old.promise
    s.answers('not-bound')
    void s.check() // the supervisor's own timer asks while the claim still waits
    roles[0].claims = []
    if (answer === 'bound') roles[0].holder = HOLDER
    s.answers(answer)
    await host.refresh(); await settle()
    assert.deepEqual([at().status, at().composer, s.checks], ['checking', 'checking', 1])
    gate.wait = fresh.promise
    old.resolve()
    await settle()
    assert.deepEqual([at().status, at().notice, at().composer, s.checks], ['checking', undefined, 'checking', 2], 'the stale verdict settles nothing')
    fresh.resolve()
    await settle()
    assert.deepEqual([at().status, at().notice, at().composer], end)
    const checks = s.checks
    await host.refresh(); await settle()
    assert.equal(s.checks, checks, 'and no more checks follow')
  }
})

test('nothing is sent while the role is unresolved, and it opens once it is known', async t => {
  const { roles, at, launch, gate, settle, host } = await checked(t)
  const say = words => host.act({ role: 'first-mate', action: 'send', ...words })
  const s = await launch(), sent = []
  s.send = async text => { sent.push(text); return { ok: true } }
  const tries = async () => [await say({ text: 'hello' }), await say({ text: 'hello', local: true, generation: at().generation })]
  assert.equal(at().composer, 'checking')
  assert.deepEqual(await tries(), [{ refused: 'state' }, { refused: 'state' }])
  // Bound, by a roster read before it, and the check that settles it still runs.
  const settling = Promise.withResolvers()
  gate.wait = settling.promise
  s.verdict('bound')
  assert.equal(at().composer, 'checking')
  assert.deepEqual(await tries(), [{ refused: 'state' }, { refused: 'state' }])
  assert.deepEqual(sent, [])
  roles[0].holder = HOLDER
  settling.resolve()
  await host.refresh(); await settle()
  assert.deepEqual([at().composer, at().local], [undefined, undefined])
  assert.deepEqual(await say({ text: 'hello' }), { ok: true })
  assert.deepEqual(sent, ['hello'])
})

test('words for the role never reach the local session after a roster change, nor the reverse', async t => {
  const { roles, at, s, host, settle } = await held(t), sent = []
  const say = words => host.act({ role: 'first-mate', action: 'send', ...words })
  s.send = async (text, still, receive, same) => {
    if (!same(s.identity)) return { refused: 'recipient' }
    sent.push(text); return { ok: true }
  }
  assert.deepEqual(await say({ text: 'for local', local: true, generation: at().generation }), { refused: 'recipient' })
  // The role is lost after the press, while the supervisor verifies.
  const send = s.send
  s.send = async (...args) => { s.verdict('given-away'); return send(...args) }
  assert.deepEqual(await say({ text: 'for the role' }), { refused: 'recipient' })
  s.send = send
  roles[0].holder = undefined
  await host.refresh(); await settle()
  assert.deepEqual([at().notice, at().composer, at().local], ['released', undefined, true])
  assert.deepEqual(await say({ text: 'for the role' }), { refused: 'recipient' })
  assert.deepEqual(sent, [])
  assert.deepEqual(await say({ text: 'for local', local: true, generation: at().generation }), { ok: true })
  assert.deepEqual(sent, ['for local'])
  // With the Engine out of reach this session can still be talked to, as itself.
  s.verdict('engine-not-reached')
  assert.deepEqual([at().composer, at().local], [undefined, true])
  assert.deepEqual(await say({ text: 'for the role' }), { refused: 'recipient' })
})

test('what the fresh check finds decides who gets the words, even while the page still shows otherwise', async t => {
  const { roles, at, s, host, settle } = await held(t), sent = []
  const say = words => host.act({ role: 'first-mate', action: 'send', ...words })
  const mine = () => at().thread.filter(i => i.kind === 'you').map(i => i.text)
  let found
  // The supervisor's order: ask with the fresh identity, then write. Nothing the
  // host shows has moved yet.
  s.send = async (text, still, receive, same) => {
    if (!same(found)) return { refused: 'recipient' }
    sent.push(text); return { ok: true }
  }
  for (found of ['not-bound', 'held', 'given-away', 'engine-not-reached']) {
    assert.deepEqual(await say({ text: 'for the role' }), { refused: 'recipient' }, found)
    assert.equal(at().local, undefined, 'the page still shows the role')
  }
  found = 'bound'
  assert.deepEqual(await say({ text: 'for the role' }), { ok: true })
  s.verdict('given-away')
  roles[0].holder = undefined
  await host.refresh(); await settle()
  const local = { text: 'for local', local: true, generation: at().generation }
  assert.equal(at().local, true)
  assert.deepEqual(await say(local), { refused: 'recipient' })
  assert.equal(at().local, true, 'the page still shows the local session')
  assert.deepEqual([sent, mine()], [['for the role'], ['for the role']])
  for (found of ['given-away', 'engine-not-reached']) assert.deepEqual(await say(local), { ok: true }, found)
  assert.deepEqual(sent, ['for the role', 'for local', 'for local'])
})

test('words for a local session reach that one only, never the one that replaced it', async t => {
  const { at, host, children, launch, settle } = await checked(t), sent = []
  const say = generation => host.act({ role: 'first-mate', action: 'send', text: 'for local', local: true, ...(generation === undefined ? {} : { generation }) })
  const open = s => {
    s.verdict('engine-not-reached')
    s.send = async (text, still, receive, same) => {
      if (!same(s.identity)) return { refused: 'recipient' }
      sent.push(children.indexOf(s)); return { ok: true }
    }
  }
  const first = await launch()
  first.init()
  open(first)
  const was = at().generation
  assert.deepEqual([at().local, Number.isSafeInteger(was)], [true, true])
  assert.deepEqual(await say(was), { ok: true })
  assert.deepEqual(await say(undefined), { refused: 'recipient' }, 'a local session is always named')
  first.end()
  await settle()
  assert.equal(at().generation, undefined)
  // Resumed, it is the same conversation, and the words still reach it.
  const resumed = await launch('resume')
  open(resumed)
  assert.deepEqual([at().local, at().generation], [true, was])
  assert.deepEqual(await say(was), { ok: true })
  resumed.end()
  await settle()
  open(await launch('new'))
  assert.deepEqual([at().composer, at().local], [undefined, true])
  assert.notEqual(at().generation, was)
  assert.deepEqual(await say(was), { refused: 'recipient' })
  assert.deepEqual(sent, [0, 1])
  assert.deepEqual(await say(at().generation), { ok: true })
  assert.deepEqual(sent, [0, 1, 2])
})

test('a new role id cannot inherit the old review route even with the same binding and epoch', async t => {
  const roster = reviewRoster()
  const {host, act, children} = await setup(t, {roster})
  await act('start')
  const s = children[0]
  s.spawn(); s.init(); s.identity = 'bound'
  s.recheck = async () => 'bound'
  s.send = async () => { assert.fail('replacement was given the old session') }
  const seat = host.reviewRole('first-mate')
  roster[0].role.id = 'cr_replacement'
  await host.refresh()
  assert.equal(seat.ready(), false)
  assert.throws(() => host.reviewRole('first-mate'))
  assert.equal(host.view().roles[0].conversation, undefined)
  for (const id of [seat.id, 'cr_replacement']) {
    assert.equal(await host.signalInbox({role:{name:'first-mate', id}, binding:seat.binding, epoch:seat.epoch},
      () => true, new AbortController().signal), false)
  }
})

for (const field of ['name','id','binding']) test('an ambiguous observer ' + field + ' withdraws direct and review routes', async t => {
  const roster = reviewRoster()
  const {host,act,children} = await setup(t,{roster})
  await act('start')
  const s = children[0]
  s.spawn(); s.init(); s.identity = 'bound'
  s.send = async () => {assert.fail('ambiguous recipient')}
  const seat = host.reviewRole('first-mate')
  const conversation = host.view().roles[0].conversation
  assert.ok(Number.isSafeInteger(conversation))
  if(field==='name') roster[1].name=roster[0].name
  if(field==='id') roster[1].role.id=roster[0].role.id
  if(field==='binding') roster[1].holder.binding=roster[0].holder.binding
  await host.refresh()
  assert.equal(host.view().state,'unavailable')
  assert.equal(host.view().roles[0].composer,'checking')
  assert.equal(host.view().roles[0].conversation,undefined)
  assert.equal(seat.ready(),false)
  assert.throws(()=>host.reviewRole('first-mate'))
  for(const target of [{conversation},{}])
    assert.equal((await host.act({action:'send',role:'first-mate',text:'private',...target})).refused,'identity')
})

test('an ordinary role message checks the observer again after the binding probe', async t => {
  const roster = reviewRoster()
  const {host,act,children} = await setup(t,{roster})
  await act('start')
  const s = children[0]
  s.spawn(); s.init(); s.identity = 'bound'
  let probed = false
  s.send = async (text,current) => {
    assert.equal(current(),true)
    roster[1].holder.binding = roster[0].holder.binding
    await host.refresh()
    probed = true
    assert.equal(current(),false)
    return {refused:'identity'}
  }
  assert.equal((await host.act({action:'send',role:'first-mate',text:'private'})).refused,'identity')
  assert.ok(probed)
  assert.ok(!host.view().roles[0].thread.some(row=>row.kind==='you'))
})

test('Resume checks the saved holder against the current seat and upgrades an older checkpoint privately',async t=>{
  const first=await setup(t)
  await first.act('start')
  first.children[0].spawn();first.children[0].init()
  await first.host.close()
  const name='first-mate.hosted-session.json'
  const original=JSON.parse(fs.readFileSync(join(first.dir,name)))
  const id=original.holder.roleId
  for(const mode of ['same','different-id','different-holder','older','move','move-older']){
    const saved=structuredClone(original)
    if(mode.endsWith('older'))delete saved.holder.roleId
    const roster=reviewRoster()
    if(mode==='different-id'||mode==='move')roster[0].role.id='cr_replaced'
    const options={roster,record:JSON.stringify(saved),checkResume:o=>{
      assert.equal(o.expectedRoleId,saved.holder.roleId)
      const holder={...original.holder}
      if(mode==='different-holder')holder.since='2026-12-18T00:00:00Z'
      return o.resumeCurrent(id,holder)
    }}
    const again=await setup(t,options)
    const out=await again.act(mode.startsWith('move')?'claim':'resume')
    const checkpoint=()=>JSON.parse(fs.readFileSync(join(again.dir,name)))
    if(mode==='same'||mode==='older'){
      assert.equal(out.ok,true,mode)
      assert.deepEqual(checkpoint(),saved)
      again.children[0].spawn();again.children[0].init()
      assert.equal(checkpoint().holder.roleId,id)
    }else{
      assert.equal(out.refused,'identity',mode)
      assert.deepEqual(checkpoint(),saved)
      assert.deepEqual(again.registrations,mode.startsWith('move')?[]:[null])
    }
    assert.ok(!JSON.stringify(again.host.view()).includes(id))
  }
})

test('Move here refuses a registration replaced during native preparation before constructing the child',async t=>{
  const roster=reviewRoster()
  const options={roster}
  const {act,children,log,registrations,dir}=await setup(t,options)
  await act('start')
  children[0].spawn();children[0].init()
  await act('stop')
  const file=join(dir,'first-mate.hosted-session.json')
  const original=fs.readFileSync(file)
  const gate=Promise.withResolvers()
  options.ready=gate.promise
  const moving=act('claim')
  await tick()
  assert.equal(log.at(-1),'move')
  roster[0].role.id='cr_replacement'
  gate.resolve()
  assert.equal((await moving).refused,'identity')
  assert.equal(children.length,1)
  assert.deepEqual(registrations,[777,null])
  assert.equal(log.at(-1),'finish')
  assert.deepEqual(fs.readFileSync(file),original)
})

for (const mode of ['resume','claim']) test(mode+' rejects binding file replacement during the post-prepare roster read',async t=>{
  const options={roster:reviewRoster()}
  const {act,children,registrations,log}=await setup(t,options)
  await act('start')
  children[0].spawn();children[0].init()
  await act('stop')
  let replaced=false
  options.prepared=file=>{
    options.reading=()=>{
      delete options.reading
      fs.writeFileSync(file+'.replacement','replacement',{mode:0o600,flag:'wx'})
      fs.renameSync(file+'.replacement',file)
      replaced=true
    }
  }
  assert.equal((await act(mode)).refused,'identity')
  assert.ok(replaced)
  assert.equal(children.length,1)
  assert.deepEqual(registrations,[777,null])
  assert.equal(log.at(-1),'finish')
})

test('offline and provider checkpoints cannot resume each other or change the saved record', async t => {
  const name = 'first-mate.hosted-session.json'
  for (const mode of ['turns', 'pipe']) for (const fixture of [true, false]) {
    const offline = { mode }
    const first = await setup(t, { offline: fixture ? offline : undefined })
    await first.act('start')
    first.children[0].spawn()
    first.children[0].init()
    await first.host.close()
    assert.equal(first.host.view().login, fixture ? 'offline' : 'shared')
    const record = fs.readFileSync(join(first.dir, name))
    const { provider, harness } = JSON.parse(record).holder
    assert.deepEqual([provider, harness], fixture ? ['Synthetic', 'Offline test'] : ['Anthropic', 'Claude Code'])
    let claims = 0
    const other = await setup(t, { record, offline: fixture ? undefined : offline, observeClaim() { claims++ } })
    assert.ok(!(await other.act('resume')).ok)
    assert.equal(other.children.length, 0)
    assert.equal(claims, 0)
    assert.deepEqual(fs.readFileSync(join(other.dir, name)), record)
    await other.host.close()
  }
})

test('a provider hold prevents new reservations even from stale controls',async t=>{
  const {host,act,log,children}=await setup(t,{providerBlocked:true})
  assert.ok(host.view().roles.every(r=>r.providerBlocked===true))
  for(const action of ['start','new','retry','claim'])
    assert.deepEqual(await act(action),{refused:'hosting-unavailable'})
  assert.deepEqual(log,[])
  assert.deepEqual(children,[])
})

test('checking a saved session under a provider hold clears only the recovery warning',async t=>{
  const first=await setup(t)
  await first.act('start')
  first.children[0].spawn()
  first.children[0].init()
  await first.host.close()
  const record=fs.readFileSync(join(first.dir,'first-mate.hosted-session.json'))
  let alive=true
  const {host,act,children,dir,log}=await setup(t,{record,providerBlocked:true,block:()=>alive})
  const tree=join(dir,'first-mate')
  fs.renameSync(tree,tree+'.aside')
  const git=t.mock.method(require('node:child_process'),'execFileSync',()=>{throw Error('unexpected Git')})
  assert.equal((await act('resume')).refused,'may-still-run')
  assert.ok(host.view().roles[0].resumeBlocked)
  alive=false
  assert.equal((await act('resume')).refused,'hosting-unavailable')
  const role=host.view().roles[0]
  assert.ok(role.providerBlocked && role.recoveryChecked && role.resumable)
  assert.ok(!role.resumeBlocked && !role.unavailable)
  assert.equal(git.mock.callCount(),0)
  assert.equal(fs.existsSync(tree),false)
  assert.deepEqual(log,['probe','probe'])
  assert.deepEqual(children,[])
})

test('a previous session under a hold cannot launch or report success from an unexpected reply or changed checkpoint',async t=>{
  const first=await setup(t)
  await first.act('start')
  first.children[0].spawn()
  first.children[0].init()
  await first.host.close()
  const record=fs.readFileSync(join(first.dir,'first-mate.hosted-session.json'))
  for (const fault of ['before','during','reply']) {
    const replace=()=>fs.writeFileSync(join(session.dir,'first-mate.hosted-session.json'),
      JSON.stringify({...JSON.parse(record),session:'replacement'}))
    const session=await setup(t,{record,providerBlocked:true,probe(){
      if (fault==='during') replace()
      return fault==='reply'?{claim:'cl_one'}:'checked-only'
    }})
    assert.ok(session.host.view().roles[0].resumable)
    if (fault==='before') replace()
    assert.equal((await session.act('resume')).refused,'hosting-unavailable')
    assert.deepEqual(session.children,[])
    assert.deepEqual(session.log,fault==='before'?[]:['probe'])
    assert.ok(session.host.view().roles[0].unavailable)
    assert.ok(!session.host.view().roles[0].recoveryChecked)
  }
})

test('check only a shown request, once, and discard a late reply after hiding',async t=>{
  let finish
  const history=historyOf([pinned('a')],{async read(row,valid,signal){
    if (!signal) return {request:{text:'Check it.'}}
    await new Promise(done=>{finish=done})
    return {request:{text:'Check it.'},reply:{text:'Late'}}
  }})
  const f=await reopened(t,history)
  await f.resume()
  await f.show()
  const {id,items}=f.page().reviews
  assert.ok(items[0].checkId)
  const check=key=>f.checkReply(key)
  assert.equal((await check('wrong')).refused,'state')
  const task=check(items[0].checkId)
  assert.equal((await check(items[0].checkId)).refused,'state')
  assert.ok((await f.act('hide-reviews','first-mate',id)).ok)
  finish()
  assert.equal((await task).refused,'state')
  assert.equal(f.page().reviews.items.length,0)
})

test('each check is for one review, retires its id and cannot cancel a different check', async t=>{
  const calls=[]
  let finish
  const h=historyOf([pinned('a'),pinned('b')],{async read(row,valid,signal){
    const request={text:row.thread}
    if (!signal) return {request}
    calls.push(row.thread)
    if(row.thread==='a') return {request}
    await new Promise(done=>{finish=done})
    assert.ok(valid())
    return {request,reply:{text:'Reviewed.'}}
  }})
  const f=await reopened(t,h)
  await f.resume(); await f.show()
  const check=id=>f.checkReply(id)
  const [a,b]=f.page().reviews.items
  assert.notEqual(a.checkId,b.checkId)
  assert.ok((await check(a.checkId)).ok)
  assert.equal((await check(a.checkId)).refused,'state')
  const task=check(b.checkId)
  f.host.cancelCheck(a.checkId,f.sender)
  finish()
  assert.ok((await task).ok)
  assert.equal((await check(b.checkId)).refused,'state')
  assert.deepEqual(calls,['a','b'])
  assert.equal(f.page().reviews.items[1].reply.text,'Reviewed.')
})
for (const end of ['destroyed','render-process-gone','did-start-navigation','lost-holder','leave']) {
  test('pending reply check is cancelled on '+end, async t=>{
    let pending
    const h=historyOf([pinned('a')], {async read(row,valid,signal){
      if (!signal) return {request:{text:'Check it.'}}
      pending=signal
      await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}))
      throw Error('Cancelled')
    }})
    const f=await reopened(t,h)
    const {tell}=await f.resume()
    await f.show()
    const id=f.page().reviews.items[0].checkId
    assert.equal((await f.act('check-review','first-mate',id)).refused,'state')
    const task=f.checkReply(id)
    f.host.cancelCheck(id,{})
    assert.equal(pending.aborted,false)
    if (end==='lost-holder') tell('given-away')
    else if (end==='leave') f.host.cancelCheck(id,f.sender)
    else f.sender.emit(end)
    assert.equal(pending.aborted,true)
    assert.equal((await task).refused,'state')
    assert.deepEqual(f.sender.eventNames(),[])
  })
}
