'use strict'
// node --test desktop/tests/first-mate-supervisor.cjs. Runs the supervisor
// against fake-claude.cjs, which replays the synthetic fixtures. Everything it
// touches is made under a fresh folder in TMPDIR: a repository with a First
// mate worktree, a profile folder, an Engine home, a synthetic HOME and a
// stand-in for this Mac's own Engine home. No real CLI, provider or home.
// verify() is a stub that answers with synthetic crew.roles replies.
const { test, before, after, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const { join, dirname } = require('node:path')
const { execFileSync, spawn } = require('node:child_process')
const { createHash } = require('node:crypto')
const sup = require('../first-mate-supervisor.cjs')

// T5: every fs call in this process that names a path ending in owner.token,
// and every open or read of owner.token's file by any name (its dev and ino),
// across the whole file. Recording starts once before() has planted one.
const ownerTouches = []
let spying = false, tokenSeen = 0, ownerId
const OPENS = new Set(['open', 'openSync', 'readFile', 'readFileSync', 'createReadStream', 'copyFile', 'copyFileSync', 'cp', 'cpSync'])
const { statSync: realStat, fstatSync: realFstat } = fs
const isOwner = st => ownerId && st && st.dev === ownerId.dev && st.ino === ownerId.ino
function spy(target, name, label) {
  const f = target[name]
  if (typeof f !== 'function') return
  const wrapped = function (...args) {
    const p = typeof args[0] === 'string' || Buffer.isBuffer(args[0]) || args[0] instanceof URL ? String(args[0]) : ''
    if (spying) {
      if (p.endsWith('owner.token')) ownerTouches.push(label + name)
      if (p.endsWith('.token')) tokenSeen++
      if (p && OPENS.has(name)) { try { if (isOwner(realStat(p))) ownerTouches.push(label + name + ' by inode') } catch { /* absent */ } }
    }
    const out = f.apply(this, args)
    if (spying && name === 'openSync' && Number.isInteger(out) && isOwner(realFstat(out))) ownerTouches.push(label + name + ' fd by inode')
    return out
  }
  if (f.native) wrapped.native = f.native
  target[name] = wrapped
}
for (const n of ['open', 'openSync', 'readFile', 'readFileSync', 'createReadStream', 'stat', 'statSync', 'lstat', 'lstatSync',
  'access', 'accessSync', 'existsSync', 'realpath', 'realpathSync', 'copyFile', 'copyFileSync', 'cp', 'cpSync']) spy(fs, n, 'fs.')
for (const n of ['open', 'readFile', 'stat', 'lstat', 'access', 'realpath', 'copyFile', 'cp']) spy(fs.promises, n, 'fs.promises.')

const CANARY = 'CANARY-fm-5e1d'
const FAKE = join(__dirname, 'fake-claude.cjs')
const GRACE = 200
// Spelled out here, not imported, so a change to the module shows up as a diff.
const ARGV = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
  '--include-partial-messages', '--permission-mode', 'default', '--permission-prompt-tool', 'stdio',
  '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}']

const SHIP = 'marlotte-test'
const TOKEN = `${CANARY}-tok-0123456789abcdef0123456789abcdef`
const HASH = createHash('sha256').update(TOKEN).digest('hex')
let root, t
const git = (cwd, ...args) => execFileSync('/usr/bin/git', args, { cwd, stdio: 'ignore',
  env: { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } })

before(() => {
  root = fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), 'fm-sup-')))
  const dir = (...p) => { const d = join(root, ...p); fs.mkdirSync(d, { recursive: true }); return d }
  t = {
    main: dir('repo', 'main'), fm: join(root, 'repo', 'fm'), profile: dir('profile'), fleet: dir('fleet'),
    home: dir('home'), tmp: dir('tmp'), mac: dir('mac'), daily: dir('mac', 'Library', 'Application Support', 'Marlotte', 'Fleet'),
  }
  fs.chmodSync(t.profile, 0o700)
  t.lock = t.profile + '.lock'
  // The role's token, and an owner token that must never be opened.
  fs.mkdirSync(join(t.fleet, 'bindings'), { mode: 0o700 })
  t.binding = join(t.fleet, 'bindings', 'cl-fm7c1.token')
  fs.writeFileSync(t.binding, TOKEN + '\n', { mode: 0o600 })
  t.owner = join(t.fleet, 'owner.token')
  fs.writeFileSync(t.owner, `${CANARY}-owner\n`, { mode: 0o600 })
  ownerId = fs.statSync(t.owner)
  git(t.main, 'init', '-q', '-b', 'main')
  git(t.main, '-c', 'user.name=fm', '-c', 'user.email=fm', 'commit', '-q', '--allow-empty', '-m', 'empty')
  git(t.main, 'worktree', 'add', '-q', '-b', 'first-mate', t.fm)
  t.crew = dir('repo', 'main', '.marlotte', 'crew')
  fs.chmodSync(t.crew, 0o700)
  fs.mkdirSync(join(t.fm, '.marlotte'))
  fs.symlinkSync(t.crew, join(t.fm, '.marlotte', 'crew'))
  t.env = {
    HOME: t.home, USER: 'fm-user', LOGNAME: 'fm-user', LANG: 'en_US.UTF-8', TMPDIR: t.tmp, SSH_AUTH_SOCK: join(t.tmp, 'agent.sock'),
    PATH: '/nowhere/bin', ANTHROPIC_API_KEY: `sk-ant-${CANARY}-api`, ANTHROPIC_BASE_URL: `http://${CANARY}.invalid`,
    OPENAI_API_KEY: `sk-${CANARY}-openai`, GH_TOKEN: `ghp_${CANARY}`, GITHUB_TOKEN: `ghs_${CANARY}`,
    NODE_OPTIONS: `--require /nowhere/${CANARY}.cjs`, DYLD_INSERT_LIBRARIES: `/nowhere/${CANARY}.dylib`,
    CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CONFIG_DIR: '/nowhere/profile', MARLOTTE_FLEET_HOME: '/nowhere/fleet', ARMADA_DRONE: '0',
  }
  t.path = `${dirname(process.execPath)}:/usr/bin:/bin`
  spying = true
})
// A failed assertion must not leave a child behind to hold the runner open.
const live = []
afterEach(() => {
  for (const pid of live.splice(0)) try { process.kill(-pid, 'SIGKILL') } catch { /* gone */ }
  // A failed test must not leave its lock to refuse the next one.
  fs.rmSync(t.lock, { force: true })
  for (const n of fs.readdirSync(root)) if (n.startsWith('profile.lock.')) fs.rmSync(join(root, n), { force: true })
})
after(() => fs.rmSync(root, { recursive: true, force: true }))

// Synthetic crew.roles replies, shaped as the pilot Engine's.
function bound({ binding = 'bd_fm1', epoch = 1, holder = binding, label = 'this host' } = {}) {
  return {
    ok: true,
    result: { roles: [{ role: { kind: 'role', id: 'cr_fm', title: 'First mate' }, ship: SHIP, name: 'first-mate',
      ...(holder ? { holder: { binding: holder, epoch, provider: 'p', harness: 'h', label, since: '2026-12-17T00:00:00Z' } } : {}), claims: [] }] },
    receipt: { id: 'rc_1', op: 'crew.roles', v: 1, caller: { kind: 'agent', id: 'first-mate', via: 'socket', binding, epoch },
      at: '2026-12-17T00:00:00Z', outcome: 'ok' },
  }
}
function refusal(reason) {
  return { ok: false, error: { code: 'forbidden', message: 'synthetic', reason },
    receipt: { id: 'rc_2', op: 'crew.roles', v: 1, caller: { kind: 'agent', id: 'x', via: 'socket' }, at: '2026-12-17T00:00:00Z', outcome: 'refused' } }
}

function options(extra = {}) {
  return { binary: FAKE, path: t.path, profile: t.profile, worktree: t.fm, fleetHome: t.fleet, mac: t.mac,
    env: t.env, grace: GRACE, bindingFile: t.binding, ship: SHIP, verify: async () => bound(), ...extra }
}
// h.reply is what the stub verify answers: a reply, an Error to reject with,
// or a function giving either. h.calls records each call's arguments.
function harness(extra = {}) {
  const events = [], spawned = [], calls = [], written = []
  const h = { reply: bound() }
  const s = sup.supervisor(options({
    onEvent: e => events.push(e),
    spawn: (binary, argv, opts) => {
      spawned.push({ binary, argv, opts })
      const c = spawn(binary, argv, opts)
      if (c.pid) live.push(c.pid)
      const write = c.stdin.write.bind(c.stdin)
      c.stdin.write = (chunk, ...rest) => { written.push({ child: spawned.length, line: String(chunk) }); return write(chunk, ...rest) }
      return c
    },
    verify: async a => {
      calls.push(a)
      const r = typeof h.reply === 'function' ? await h.reply(a) : h.reply
      if (r instanceof Error) throw r
      return r
    },
    ...extra,
  }))
  const wait = (pred, ms = 5000) => new Promise((resolve, reject) => {
    const deadline = Date.now() + ms
    const tick = () => {
      const hit = events.find(pred)
      if (hit) return resolve(hit)
      if (Date.now() > deadline) return reject(Error('timed out; events: ' + JSON.stringify(events.map(e => e.kind + ':' + (e.state ?? e.reason ?? '')))))
      setTimeout(tick, 10)
    }
    tick()
  })
  const states = () => events.filter(e => e.kind === 'state').map(e => e.state)
  // The owner turns that reached the child, as text.
  const turns = (child = undefined) => written.filter(w => child === undefined || w.child === child).map(w => JSON.parse(w.line))
    .filter(x => x.type === 'user').map(x => x.message.content[0].text)
  return Object.assign(h, { s, events, spawned, calls, written, wait, states, turns })
}
const gone = pid => { try { process.kill(-pid, 0); return false } catch (e) { return e.code === 'ESRCH' } }
const ended = h => h.wait(e => e.kind === 'ended')
async function started(h, scenario) {
  assert.deepEqual(h.s.start(), { ok: true })
  await h.wait(e => e.kind === 'state' && e.state === 'ready')
  assert.deepEqual(await h.s.send('scenario ' + scenario), { ok: true })
}

test('the child gets exactly the argv, cwd and environment from the allowlist', async () => {
  const h = harness()
  await started(h, 'env')
  const said = await h.wait(e => e.kind === 'assistant')
  const expected = {
    HOME: t.home, USER: 'fm-user', LOGNAME: 'fm-user', LANG: 'en_US.UTF-8', TMPDIR: t.tmp, SSH_AUTH_SOCK: join(t.tmp, 'agent.sock'),
    PATH: t.path, CLAUDE_CONFIG_DIR: t.profile, MARLOTTE_FLEET_HOME: t.fleet, MARLOTTE_BINDING_FILE: t.binding, ARMADA_DRONE: '1',
  }
  // What the supervisor handed to spawn.
  assert.equal(h.spawned.length, 1)
  const [{ binary, argv, opts }] = h.spawned
  assert.equal(binary, FAKE)
  assert.deepEqual(argv, ARGV)
  assert.deepEqual(opts.env, expected)
  assert.equal(opts.cwd, t.fm)
  assert.equal(opts.shell, false)
  assert.equal(opts.detached, true)
  // What the child saw.
  const seen = JSON.parse(said.blocks[0].text)
  assert.deepEqual(seen.argv, ARGV)
  // macOS adds __CF_USER_TEXT_ENCODING to every process it starts; the
  // supervisor does not pass it (the spawn options above are exact).
  const { __CF_USER_TEXT_ENCODING: cf, ...rest } = seen.env
  if (cf !== undefined) assert.equal(process.platform, 'darwin')
  assert.deepEqual(rest, expected)
  assert.equal(seen.cwd, t.fm)
  assert.equal(JSON.stringify(seen).includes(CANARY), false)
  await h.wait(e => e.kind === 'result')
  assert.equal(h.s.state, 'ready')
  assert.equal((await h.s.stop()).how, 'interrupt')
})

test('a missing variable is left out, never filled from elsewhere', () => {
  const plan = sup.preflight({ ...options(), git: '/usr/bin/git', env: { HOME: t.home, GH_TOKEN: CANARY, SSH_AUTH_SOCK: '' } })
  assert.deepEqual(plan.env, { HOME: t.home, PATH: t.path, CLAUDE_CONFIG_DIR: t.profile, MARLOTTE_FLEET_HOME: t.fleet,
    MARLOTTE_BINDING_FILE: t.binding, ARMADA_DRONE: '1' })
})

async function refused(extra, reason) {
  const h = harness(extra)
  assert.deepEqual(h.s.start(), { refused: reason })
  assert.equal(h.s.state, 'refused')
  assert.equal(h.s.reason, reason)
  assert.equal(h.spawned.length, 0)
  assert.deepEqual(h.events, [{ kind: 'state', state: 'refused', reason }])
}

test('the profile folder must be this user\'s, mode 0700, and not a link', async () => {
  const loose = join(root, 'profile-loose'); fs.mkdirSync(loose, { mode: 0o750 }); fs.chmodSync(loose, 0o750)
  await refused({ profile: loose }, 'profile')
  const open = join(root, 'profile-open'); fs.mkdirSync(open); fs.chmodSync(open, 0o711)
  await refused({ profile: open }, 'profile')
  const link = join(root, 'profile-link'); fs.symlinkSync(t.profile, link)
  await refused({ profile: link }, 'profile')
  await refused({ profile: join(root, 'no-such-profile') }, 'profile')
  await refused({ profile: 'profile' }, 'profile')
  const file = join(root, 'profile-file'); fs.writeFileSync(file, ''); fs.chmodSync(file, 0o700)
  await refused({ profile: file }, 'profile')
  // Owned by someone else: a system folder that is 0700 and root's.
  const theirs = '/private/var/audit'
  const st = fs.existsSync(theirs) && fs.lstatSync(theirs)
  if (st && st.uid !== process.getuid() && (st.mode & 0o777) === 0o700) await refused({ profile: theirs }, 'profile')
})

test('the primary worktree, a subfolder or a folder outside git is refused', async () => {
  await refused({ worktree: t.main }, 'primary')
  const sub = join(t.fm, 'sub'); fs.mkdirSync(sub)
  try { await refused({ worktree: sub }, 'worktree') } finally { fs.rmdirSync(sub) }
  await refused({ worktree: t.home }, 'worktree')
  await refused({ worktree: 'repo/fm' }, 'worktree')
})

test('a worktree whose settings set another permission mode is refused', async () => {
  const dir = join(t.fm, '.claude')
  fs.mkdirSync(dir)
  try {
    const cases = [
      ['settings.json', { permissions: { defaultMode: 'bypassPermissions' } }, 'settings'],
      ['settings.local.json', { permissions: { defaultMode: 'acceptEdits' } }, 'settings'],
      ['settings.json', { permissions: { defaultMode: 'auto' } }, 'settings'],
      ['settings.json', { permissions: { defaultMode: null } }, 'settings'],
      ['settings.local.json', '{ not json', 'settings'],
      ['settings.json', { permissions: 'bypassPermissions' }, 'settings'],
    ]
    for (const [name, body, reason] of cases) {
      fs.writeFileSync(join(dir, name), typeof body === 'string' ? body : JSON.stringify(body))
      await refused({}, reason)
      fs.rmSync(join(dir, name))
    }
    // Default, or no mode at all, is fine.
    fs.writeFileSync(join(dir, 'settings.json'), JSON.stringify({ permissions: { defaultMode: 'default', allow: [] } }))
    fs.writeFileSync(join(dir, 'settings.local.json'), JSON.stringify({ env: {} }))
    assert.equal(sup.preflight({ ...options(), git: '/usr/bin/git' }).cwd, t.fm)
  } finally { fs.rmSync(dir, { recursive: true }) }
})

test('.marlotte/crew must link to the main checkout\'s private crew folder', async () => {
  const crew = join(t.fm, '.marlotte', 'crew')
  const restore = () => { fs.rmSync(crew, { recursive: true, force: true }); fs.symlinkSync(t.crew, crew) }
  try {
    fs.rmSync(crew); fs.mkdirSync(crew, { mode: 0o700 })
    await refused({}, 'crew-link')
    const other = join(root, 'other-crew'); fs.mkdirSync(other, { mode: 0o700 }); fs.chmodSync(other, 0o700)
    fs.rmSync(crew, { recursive: true }); fs.symlinkSync(other, crew)
    await refused({}, 'crew-link')
    fs.rmSync(crew); fs.symlinkSync(join(root, 'nowhere'), crew)
    await refused({}, 'crew-link')
    restore()
    fs.chmodSync(t.crew, 0o755)
    await refused({}, 'crew-link')
  } finally { fs.chmodSync(t.crew, 0o700); restore() }
  // Absent is fine.
  fs.rmSync(crew)
  try { assert.equal(sup.preflight({ ...options(), git: '/usr/bin/git' }).cwd, t.fm) } finally { fs.symlinkSync(t.crew, crew) }
})

test('this Mac\'s own Engine home is refused', async () => {
  await refused({ fleetHome: t.daily }, 'daily-home')
  await refused({ fleetHome: dirname(t.daily) }, 'daily-home')
  const link = join(root, 'daily-link'); fs.symlinkSync(t.daily, link)
  await refused({ fleetHome: link }, 'daily-home')
  await refused({ fleetHome: join(root, 'no-such-home') }, 'fleet-home')
  await refused({ fleetHome: 'fleet' }, 'fleet-home')
})

test('the binary and PATH are checked', async () => {
  await refused({ binary: 'claude' }, 'binary')
  await refused({ binary: join(root, 'no-such-binary') }, 'binary')
  const plain = join(root, 'not-executable'); fs.writeFileSync(plain, ''); fs.chmodSync(plain, 0o644)
  await refused({ binary: plain }, 'binary')
  await refused({ binary: root }, 'binary')
  for (const path of ['', 'bin:/usr/bin', '/usr/bin::/bin', '.:/usr/bin', undefined]) await refused({ path }, 'path')
})

test('an adapter refusal kills the child at once', async () => {
  for (const [scenario, reason] of [['bypass', 'bypass'], ['duplicate', 'duplicate-permission']]) {
    const h = harness()
    await started(h, scenario)
    const pid = h.s.pid
    const end = await ended(h)
    assert.equal(end.how, 'refused', scenario)
    assert.equal(end.reason, reason)
    assert.equal(end.signal, 'SIGKILL')
    assert.equal(h.s.state, 'refused')
    assert.ok(gone(pid), scenario)
    assert.equal(h.events.some(e => e.kind === 'assistant'), false, scenario)
    assert.deepEqual(await h.s.answer('req-example-3', 'allow'), { refused: 'session' })
    assert.deepEqual(await h.s.send('more'), { refused: 'state' })
  }
})

test('a permission goes out as a card and its one answer goes back', async () => {
  const h = harness()
  await started(h, 'turn')
  const card = await h.wait(e => e.kind === 'permission')
  assert.equal(card.id, 'req-example-1')
  assert.equal(h.s.state, 'waiting-for-you')
  assert.deepEqual(h.s.pending, ['req-example-1'])
  assert.deepEqual(await h.s.answer('req-example-1', 'always'), { refused: 'behavior' })
  assert.deepEqual(await h.s.answer('req-never-asked', 'allow'), { refused: 'unknown' })
  assert.deepEqual(await h.s.answer('req-example-1', 'allow'), { ok: true })
  assert.equal(h.s.state, 'working')
  assert.deepEqual(await h.s.answer('req-example-1', 'allow'), { refused: 'answered' })
  await h.wait(e => e.kind === 'result')
  assert.equal(h.s.state, 'ready')
  assert.deepEqual(h.states(), ['starting', 'ready', 'working', 'waiting-for-you', 'working', 'ready'])
  // A second turn.
  const next = h.s.send('next')
  assert.deepEqual(await h.s.send('too soon'), { refused: 'state' })
  assert.deepEqual(await next, { ok: true })
  assert.deepEqual(await h.s.send('too soon'), { refused: 'state' })
  await h.wait(e => e.kind === 'assistant' && e.blocks[0]?.text === 'again')
  const end = await h.s.stop()
  assert.equal(end.how, 'interrupt')
  assert.equal(h.s.state, 'stopped')
})

test('an interrupt makes pending requests stale', async () => {
  const h = harness()
  await started(h, 'hold')
  await h.wait(e => e.kind === 'permission' && e.id === 'req-fake-2')
  assert.equal(h.s.state, 'waiting-for-you')
  assert.deepEqual(h.s.interrupt(), { ok: true })
  assert.deepEqual(h.events.find(e => e.kind === 'stale'), { kind: 'stale', ids: ['req-fake-1', 'req-fake-2'] })
  assert.equal(h.s.state, 'working')
  assert.deepEqual(h.s.pending, [])
  assert.deepEqual(await h.s.answer('req-fake-1', 'allow'), { refused: 'stale' })
  assert.deepEqual(await h.s.answer('req-fake-2', 'deny'), { refused: 'stale' })
  await h.wait(e => e.kind === 'result')
  assert.equal(h.s.state, 'ready')
  assert.deepEqual(h.s.interrupt(), { refused: 'state' })
  await h.s.stop()
})

test('the child dying makes pending requests stale and the turn unknown', async () => {
  const h = harness()
  await started(h, 'hold')
  await h.wait(e => e.kind === 'permission' && e.id === 'req-fake-2')
  process.kill(h.s.pid, 'SIGKILL')
  const end = await ended(h)
  assert.deepEqual(end, { kind: 'ended', how: 'failed', reason: 'mid-turn', code: null, signal: 'SIGKILL' })
  assert.deepEqual(h.events.find(e => e.kind === 'stale'), { kind: 'stale', ids: ['req-fake-1', 'req-fake-2'] })
  assert.equal(h.s.state, 'failed')
  assert.equal(h.s.reason, 'mid-turn')
  assert.deepEqual(await h.s.answer('req-fake-1', 'allow'), { refused: 'stale' })
  assert.deepEqual(await h.s.send('hello'), { refused: 'state' })
})

test('stopping with a request pending makes it stale', async () => {
  const h = harness()
  await started(h, 'hold')
  await h.wait(e => e.kind === 'permission' && e.id === 'req-fake-2')
  const stopping = h.s.stop()
  assert.equal(h.s.state, 'stopping')
  assert.deepEqual(await h.s.answer('req-fake-1', 'allow'), { refused: 'stale' })
  const end = await stopping
  assert.equal(end.how, 'interrupt')
  assert.equal(h.s.state, 'stopped')
})

test('a crash surfaces a reason, with stderr capped and redacted', async () => {
  const h = harness()
  await started(h, 'crash')
  const end = await ended(h)
  assert.equal(end.how, 'failed')
  assert.equal(end.reason, 'mid-turn')
  assert.equal(end.code, 7)
  assert.ok(end.detail.startsWith('fatal:'), end.detail)
  assert.equal(end.detail.includes(CANARY), false, end.detail)
  assert.equal(end.detail.includes(t.home), false, end.detail)
  assert.equal(h.s.state, 'failed')
})

test('an exit before init is a failure with its code', async () => {
  const h = harness({ binary: '/usr/bin/false' })
  assert.deepEqual(h.s.start(), { ok: true })
  const end = await ended(h)
  assert.equal(end.how, 'failed')
  assert.equal(end.reason, 'exit')
  assert.equal(end.code, 1)
  assert.equal(h.s.state, 'failed')
})

test('a stderr flood is counted, not kept', async () => {
  const h = harness()
  await started(h, 'flood')
  const end = await ended(h)
  assert.equal(end.how, 'failed')
  assert.ok(end.stderrBytes > 2 * 1024 * 1024)
  assert.ok(Array.from(end.detail).length <= 200)
  assert.equal(end.detail.includes(CANARY), false, end.detail)
  assert.equal(JSON.stringify(h.events).length < 4096, true)
})

test('stop escalates: interrupt, then SIGTERM after the grace, then SIGKILL', async () => {
  for (const [scenario, how, low, high] of [['quiet', 'interrupt', 0, GRACE], ['term', 'sigterm', GRACE, 2 * GRACE],
    ['stubborn', 'sigkill', 2 * GRACE, 2 * GRACE + 1000]]) {
    const h = harness()
    await started(h, scenario)
    await h.wait(e => e.kind === 'init')
    const pid = h.s.pid
    const at = Date.now()
    const end = await h.s.stop()
    const took = Date.now() - at
    assert.equal(end.how, how, scenario)
    assert.ok(took >= low - 20 && took < high, `${scenario} took ${took}ms`)
    assert.ok(gone(pid), scenario)
    assert.equal(h.s.state, 'stopped')
    if (how === 'sigterm') assert.equal(end.signal, 'SIGTERM')
    if (how === 'sigkill') assert.equal(end.signal, 'SIGKILL')
    // Stopping again reports the same ending.
    assert.deepEqual(await h.s.stop(), end)
  }
})

test('one child at a time', async () => {
  const h = harness()
  await started(h, 'term')
  assert.deepEqual(h.s.start(), { refused: 'busy' })
  assert.equal(h.spawned.length, 1)
  await h.s.stop()
  // After it has ended, a new one may start.
  assert.deepEqual(h.s.start(), { ok: true })
  await h.wait(e => e.kind === 'state' && e.state === 'ready' && h.spawned.length === 2)
  await h.s.stop()
})

test('only the lock is written, it is gone at the end, and no secret reaches an event', async () => {
  const snapshot = () => {
    const out = {}
    const walk = d => {
      for (const n of fs.readdirSync(d)) {
        const p = join(d, n), st = fs.lstatSync(p)
        out[p] = [st.size, st.mtimeMs, st.mode]
        if (st.isDirectory()) walk(p)
      }
    }
    // The test's own walk over the tree is not the host's.
    const was = spying
    spying = false
    try { walk(root) } finally { spying = was }
    return out
  }
  const writes = []
  const names = ['writeFile', 'writeFileSync', 'appendFile', 'appendFileSync', 'createWriteStream', 'mkdir', 'mkdirSync',
    'mkdtemp', 'mkdtempSync', 'rename', 'renameSync', 'copyFile', 'copyFileSync', 'symlink', 'symlinkSync', 'truncate', 'truncateSync',
    'openSync', 'open', 'unlink', 'unlinkSync', 'rm', 'rmSync', 'link', 'linkSync']
  const saved = names.map(n => [n, fs[n]])
  const before = snapshot()
  for (const n of names) {
    const f = fs[n]
    fs[n] = (...a) => {
      // A read-only open is not a write.
      const flags = a[1], { O_WRONLY, O_RDWR, O_CREAT } = fs.constants
      const reads = flags === undefined || flags === 'r' || typeof flags === 'function' || (Number.isInteger(flags) && !(flags & (O_WRONLY | O_RDWR | O_CREAT)))
      if (!(n.startsWith('open') && reads)) writes.push([n, String(a[0])])
      return f(...a)
    }
  }
  let h
  try {
    h = harness()
    await started(h, 'turn')
    await h.wait(e => e.kind === 'permission')
    await h.s.answer('req-example-1', 'allow')
    await h.wait(e => e.kind === 'result')
    await h.s.stop()
    const c = harness()
    await started(c, 'crash')
    await ended(c)
    h.events.push(...c.events)
  } finally { for (const [n, f] of saved) fs[n] = f }
  // Only the lock beside the profile and its temporary names, and the lock
  // itself is only ever linked, renamed or unlinked, never opened to write.
  assert.ok(writes.length > 0)
  for (const [n, path] of writes) assert.ok(path === t.lock || (path.startsWith(t.lock + '.') && path.endsWith('.tmp')), `${n} ${path}`)
  assert.equal(writes.some(([n, path]) => n.startsWith('open') && path === t.lock), false)
  assert.deepEqual(snapshot(), before)
  // The canary reaches the host only inside projected tool previews.
  const outside = JSON.stringify(h.events, (k, v) => k === 'preview' ? undefined : v)
  assert.equal(outside.includes(CANARY), false)
  for (const secret of Object.values(t.env).filter(v => v.includes(CANARY))) assert.equal(JSON.stringify(h.events).includes(secret), false)
  // The module itself has no other write call in it: exclusive opens of a
  // temporary lock name, and read-only opens that follow no link.
  const source = fs.readFileSync(join(__dirname, '..', 'first-mate-supervisor.cjs'), 'utf8')
  assert.equal(/\b(writeFile|appendFile|createWriteStream|mkdir|copyFile|symlink|fs\.open\b)/.test(source), false)
  assert.deepEqual(source.match(/openSync\([^)]*\)/g), ["openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)",
    "openSync(tmp, 'wx', 0o600)", "openSync(tmp, 'wx', 0o600)"])
})

test('redact keeps one short line without secrets', () => {
  const r = sup.redact(`Error: api_key=abc123 Authorization: Bearer xyz sk-ant-0123456789 ghp_abcdefgh ${['who', 'example.invalid'].join('@')} ${t.home}/f\n\u0007 ${'a'.repeat(30)}`, t.home)
  for (const s of ['abc123', 'xyz', 'sk-ant', 'ghp_', 'example.invalid', t.home, 'aaaaaaaaaaaaaaaaaaaaaaaa', '\n', '\u0007']) assert.equal(r.includes(s), false, `${s} in ${r}`)
  assert.ok(r.startsWith('Error:'))
  assert.equal(Array.from(sup.redact('w '.repeat(500))).length, 200)
})

// ---- Identity (Architecture, 17 Dec: rules 1-4, 6, 7, 9; T1-T8) ----

const identities = h => h.events.filter(e => e.kind === 'identity').map(({ kind, ...rest }) => rest)
const idle = ms => new Promise(r => setTimeout(r, ms))

test('T1 a missing token file is Not bound, the child env still names it, and the CLI never falls back to the owner', async () => {
  const missing = join(t.fleet, 'bindings', 'cl-missing.token')
  const h = harness({ bindingFile: missing })
  await started(h, 'cli')
  assert.equal(h.s.identity, 'not-bound')
  assert.deepEqual(identities(h), [{ identity: 'not-bound', why: 'missing' }])
  // Nothing to verify with, so no call, and certainly none without the binding.
  assert.deepEqual(h.calls, [])
  assert.equal(h.spawned[0].opts.env.MARLOTTE_BINDING_FILE, missing)
  // The child's unflagged CLI call refused on the missing file.
  const said = await h.wait(e => e.kind === 'assistant')
  assert.deepEqual(JSON.parse(said.blocks[0].text), { credential: 'binding', ok: false, error: 'missing' })
  // Briefing only: the turn says the session holds no role.
  assert.deepEqual(h.turns(), [sup.BRIEFING + 'scenario cli'])
  await h.s.stop()
})

test('T1 with the variable unset the stub CLI does fall back to the owner, so the env is what stops it', () => {
  const run = env => JSON.parse(execFileSync(process.execPath, [join(__dirname, 'fake-marlotte.cjs'), 'threads', 'list'],
    { env: { PATH: '/usr/bin:/bin', MARLOTTE_FLEET_HOME: t.fleet, ...env }, encoding: 'utf8' }))
  assert.deepEqual(run({}), { credential: 'owner', ok: true })
  assert.deepEqual(run({ MARLOTTE_BINDING_FILE: '' }), { credential: 'owner', ok: true })
  assert.deepEqual(run({ MARLOTTE_BINDING_FILE: t.binding }), { credential: 'binding', ok: true })
})

test('T2 unknown_binding is Not bound and binding_ended is Given to another session, with no retry unbound', async () => {
  for (const [reason, identity] of [['unknown_binding', 'not-bound'], ['binding_ended', 'given-away'], ['upgrade_required', 'not-bound']]) {
    const h = harness()
    h.reply = refusal(reason)
    await started(h, 'quiet')
    assert.equal(h.s.identity, identity, reason)
    // Once at start and once before the turn, each with the role's token file.
    assert.deepEqual(h.calls, [{ bindingFile: t.binding, fleetHome: t.fleet }, { bindingFile: t.binding, fleetHome: t.fleet }], reason)
    assert.deepEqual(h.turns(), [sup.BRIEFING + 'scenario quiet'], reason)
    await h.s.stop()
  }
})

test('T2 a reply that is not this role\'s binding is never Bound', async () => {
  const owner = bound(); delete owner.receipt.caller.binding; delete owner.receipt.caller.epoch; owner.receipt.caller.authenticated = true
  const otherShip = bound(); otherShip.result.roles[0].ship = 'elsewhere'
  const cases = [
    [owner, { identity: 'not-bound', why: 'owner' }],
    [Object.assign(bound(), { receipt: { ...bound().receipt, owner_channel: 'file' } }), { identity: 'not-bound', why: 'owner' }],
    [(() => { const r = bound(); delete r.receipt.caller.binding; return r })(), { identity: 'not-bound', why: 'no-binding' }],
    [bound({ holder: null }), { identity: 'not-bound', why: 'no-holder' }],
    [otherShip, { identity: 'not-bound', why: 'no-holder' }],
    [bound({ holder: 'bd_other', label: `other host ${t.binding}` }), { identity: 'held', label: 'other host [redacted]' }],
    [{ nonsense: true }, { identity: 'engine-not-reached' }],
    [undefined, { identity: 'engine-not-reached' }],
  ]
  for (const [reply, expected] of cases) {
    const h = harness()
    h.reply = reply
    assert.deepEqual(h.s.start(), { ok: true })
    assert.equal(await h.s.check(), expected.identity)
    assert.deepEqual(identities(h), [expected])
    await h.s.stop()
  }
})

test('T3 an epoch that moved stops the live turn and the group is gone', async () => {
  const h = harness()
  await started(h, 'hold')
  assert.equal(h.s.identity, 'bound')
  await h.wait(e => e.kind === 'permission' && e.id === 'req-fake-2')
  const pid = h.s.pid
  h.reply = bound({ epoch: 2 })
  assert.equal(await h.s.check(), 'given-away')
  const end = await ended(h)
  assert.equal(end.how, 'interrupt')
  assert.ok(gone(pid))
  assert.deepEqual(h.events.find(e => e.kind === 'stale'), { kind: 'stale', ids: ['req-fake-1', 'req-fake-2'] })
  assert.deepEqual(identities(h), [{ identity: 'bound' }, { identity: 'given-away', why: 'epoch' }])
  assert.equal(h.s.state, 'stopped')
  // The same holds for binding_ended, and for a new binding at the old path.
  for (const reply of [refusal('binding_ended'), bound({ binding: 'bd_fm2', epoch: 2 })]) {
    const g = harness()
    await started(g, 'hold')
    await g.wait(e => e.kind === 'permission' && e.id === 'req-fake-2')
    const p = g.s.pid
    g.reply = reply
    assert.equal(await g.s.check(), 'given-away')
    await ended(g)
    assert.ok(gone(p))
  }
})

test('T3 Given to another session with no turn running leaves the child to brief', async () => {
  const h = harness()
  await started(h, 'quiet')
  await h.wait(e => e.kind === 'result')
  h.reply = refusal('binding_ended')
  assert.equal(await h.s.check(), 'given-away')
  assert.equal(h.s.state, 'ready')
  assert.deepEqual(await h.s.send('next'), { ok: true })
  assert.deepEqual(h.turns(), ['scenario quiet', sup.BRIEFING + 'next'])
  await h.s.stop()
})

test('T4 an unreachable Engine is briefing only, and nothing is queued for later', async () => {
  const h = harness()
  h.reply = new Error('connect ENOENT')
  await started(h, 'quiet')
  assert.equal(h.s.identity, 'engine-not-reached')
  assert.deepEqual(h.turns(), [sup.BRIEFING + 'scenario quiet'])
  await h.wait(e => e.kind === 'result')
  // The Engine comes back: Bound, and nothing earlier is sent again.
  h.reply = bound()
  assert.equal(await h.s.check(), 'bound')
  await idle(100)
  assert.deepEqual(h.turns(), [sup.BRIEFING + 'scenario quiet'])
  await h.s.stop()
  // The child goes while a turn waits on verify: the turn is dropped, not kept.
  const g = harness()
  let answer
  g.reply = () => new Promise(r => { answer = r })
  assert.deepEqual(g.s.start(), { ok: true })
  await g.wait(e => e.kind === 'state' && e.state === 'ready')
  answer(bound())
  await g.s.check()
  g.reply = () => new Promise(r => { answer = r })
  const sending = g.s.send('scenario quiet')
  await idle(20)
  const stopping = g.s.stop()
  answer(bound())
  assert.deepEqual(await sending, { refused: 'state' })
  await stopping
  assert.deepEqual(g.turns(), [])
})

test('T6 a second supervisor on the same profile is refused by the lock beside it', async () => {
  const a = harness(), b = harness()
  await started(a, 'term')
  assert.ok(fs.existsSync(t.lock))
  assert.deepEqual(fs.readdirSync(t.profile), [])
  const held = JSON.parse(fs.readFileSync(t.lock, 'utf8'))
  assert.equal(held.pid, process.pid)
  assert.equal(held.bindingFile, t.binding)
  assert.equal(fs.statSync(t.lock).mode & 0o777, 0o600)
  assert.deepEqual(b.s.start(), { refused: 'locked' })
  assert.equal(b.s.state, 'refused')
  assert.equal(b.spawned.length, 0)
  assert.deepEqual(b.calls, [])
  await a.s.stop()
  assert.equal(fs.existsSync(t.lock), false)
  assert.deepEqual(b.s.start(), { ok: true })
  await b.s.stop()
  assert.equal(fs.existsSync(t.lock), false)
})

test('T6 a stale lock is reclaimed only once its process is gone', async () => {
  // Its own group, so afterEach's group kill reaches it if an assertion fails first.
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', detached: true })
  live.push(other.pid)
  const body = JSON.stringify({ pid: other.pid, nonce: 'n-other', bindingFile: t.binding }) + '\n'
  fs.writeFileSync(t.lock, body, { mode: 0o600 })
  const h = harness()
  assert.deepEqual(h.s.start(), { refused: 'locked' })
  assert.equal(fs.readFileSync(t.lock, 'utf8'), body)
  // A lock that can't be read is never taken as stale.
  for (const junk of ['not json', '', '{}', JSON.stringify({ pid: 'x', nonce: 'n' })]) {
    fs.writeFileSync(t.lock, junk)
    assert.deepEqual(h.s.start(), { refused: 'lock-unreadable' }, junk)
  }
  fs.writeFileSync(t.lock, body)
  await new Promise(r => { other.on('exit', r); other.kill('SIGKILL') })
  assert.deepEqual(h.s.start(), { ok: true })
  assert.equal(JSON.parse(fs.readFileSync(t.lock, 'utf8')).pid, process.pid)
  await h.s.stop()
  assert.equal(fs.existsSync(t.lock), false)
})

test('T7 after a crash, restarting with a live binding is Bound again and nothing is resent', async () => {
  const h = harness()
  await started(h, 'hold')
  await h.wait(e => e.kind === 'permission' && e.id === 'req-fake-2')
  process.kill(h.s.pid, 'SIGKILL')
  assert.equal((await ended(h)).reason, 'mid-turn')
  assert.equal(fs.existsSync(t.lock), false)
  assert.deepEqual(h.s.start(), { ok: true })
  assert.equal(await h.s.check(), 'bound')
  await h.wait(e => e.kind === 'state' && e.state === 'ready' && h.spawned.length === 2)
  await idle(100)
  // Verified again, and the new child has been sent nothing.
  assert.equal(h.calls.length, 3)
  assert.deepEqual(h.turns(2), [])
  assert.equal(h.written.filter(w => w.child === 2).length, 0)
  assert.deepEqual(await h.s.send('scenario quiet'), { ok: true })
  assert.deepEqual(h.turns(2), ['scenario quiet'])
  await h.s.stop()
  // A restart after the role went elsewhere is not Bound, and claims nothing.
  const g = harness()
  g.reply = refusal('binding_ended')
  assert.deepEqual(g.s.start(), { ok: true })
  assert.equal(await g.s.check(), 'given-away')
  assert.equal(g.calls.length, 1)
  await g.s.stop()
})

test('T8 the token, its hash and its path reach no prompt, event or stderr line', async () => {
  const name = 'cl-fm7c1.token'
  const secrets = [TOKEN, HASH, t.binding, name]
  const all = []
  for (const [scenario, reply] of [['leak', bound()], ['leak', refusal('unknown_binding')], ['quiet', bound({ holder: 'bd_x', label: `${TOKEN} ${t.binding}` })]]) {
    const h = harness()
    h.reply = reply
    await started(h, scenario)
    if (scenario === 'leak') {
      const end = await ended(h)
      assert.equal(end.how, 'failed')
      assert.ok(end.detail.startsWith('binding [redacted]'), end.detail)
    } else await h.s.stop()
    all.push(...h.events, ...h.turns())
  }
  const seen = JSON.stringify(all)
  for (const s of secrets) assert.equal(seen.includes(s), false, s)
  // No prompt names a role, a binding or a token path as proof of identity.
  for (const turn of all.filter(x => typeof x === 'string')) assert.equal(/first-mate|bd_|\.token|bindings/.test(turn), false, turn)
  // The lock names the path, by design, but never the token or its hash.
  assert.equal(fs.existsSync(t.lock), false)
})

test('the role token path must be <fleet home>/bindings/<name>.token and never owner.token', async () => {
  for (const bindingFile of [join(t.fleet, 'owner.token'), join(t.fleet, 'bindings', 'owner.token'), join(t.profile, 'cl.token'),
    join(t.fleet, 'bindings', 'cl.txt'), join(t.fleet, 'bindings', '..', 'cl.token'), 'bindings/cl.token', join(t.fleet, 'bindings', '.token'), undefined]) {
    await refused({ bindingFile }, 'binding-file')
  }
  await refused({ ship: undefined }, 'ship')
  await refused({ ship: 'Marlotte' }, 'ship')
  await refused({ verify: undefined }, 'verify')
})

// ---- Review of 3147965: B1-B3, S1-S4, S6, N1, N2, N4 ----

const lockBody = () => JSON.parse(fs.readFileSync(t.lock, 'utf8'))
const sleeper = () => {
  // Its own group, so afterEach's group kill reaches it if an assertion fails first.
  const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', detached: true })
  live.push(c.pid)
  return c
}
const kill = c => new Promise(r => { c.on('exit', r); process.kill(-c.pid, 'SIGKILL') })
const allows = (h, child = 1) => h.written.filter(w => w.child === child).map(w => JSON.parse(w.line))
  .filter(x => x.type === 'control_response' && x.response?.response?.behavior === 'allow')

test('B1 another holder after Bound is Given to another session and stops the turn, not Held', async () => {
  // The last: another binding of the caller's, which holds the role itself.
  for (const reply of [bound({ holder: 'bd_other', label: 'other host' }), bound({ holder: null }), refusal('unknown_binding'), bound({ binding: 'bd_other' })]) {
    const h = harness()
    await started(h, 'hold')
    await h.wait(e => e.kind === 'permission' && e.id === 'req-fake-2')
    const pid = h.s.pid
    h.reply = reply
    assert.equal(await h.s.check(), 'given-away')
    assert.deepEqual(identities(h), [{ identity: 'bound' }, { identity: 'given-away', why: 'moved' }])
    assert.equal((await ended(h)).how, 'interrupt')
    assert.ok(gone(pid))
  }
  // Never verified, another holder is Held, and nothing stops.
  const g = harness()
  g.reply = bound({ holder: 'bd_other', label: 'other host' })
  await started(g, 'hold')
  assert.equal(g.s.identity, 'held')
  await g.wait(e => e.kind === 'permission' && e.id === 'req-fake-2')
  assert.equal(await g.s.check(), 'held')
  assert.equal(g.events.some(e => e.kind === 'ended'), false)
  await g.s.stop()
})

test('B2 nothing but the timer re-verifies during a turn, and losing the role stops it', async () => {
  const h = harness({ recheck: 40 })
  await started(h, 'hold')
  await h.wait(e => e.kind === 'permission' && e.id === 'req-fake-2')
  const pid = h.s.pid, before = h.calls.length
  await idle(150)
  assert.ok(h.calls.length >= before + 2, `${h.calls.length} calls`)
  h.reply = refusal('binding_ended')
  // No check() from the test: the turn's own timer finds it.
  assert.equal((await ended(h)).how, 'interrupt')
  assert.ok(gone(pid))
  assert.deepEqual(identities(h).at(-1), { identity: 'given-away', why: 'binding_ended' })
  // Between turns the timer is off.
  const g = harness({ recheck: 40 })
  await started(g, 'quiet')
  await g.wait(e => e.kind === 'result')
  const idleCalls = g.calls.length
  await idle(150)
  assert.equal(g.calls.length, idleCalls)
  await g.s.stop()
})

test('B2 an allow is verified first and not sent unless Bound; a deny always goes', async () => {
  const h = harness()
  await started(h, 'hold')
  await h.wait(e => e.kind === 'permission' && e.id === 'req-fake-2')
  const before = h.calls.length
  h.reply = refusal('binding_ended')
  assert.deepEqual(await h.s.answer('req-fake-1', 'allow'), { refused: 'identity', identity: 'given-away' })
  assert.equal(h.calls.length, before + 1)
  assert.deepEqual(allows(h), [])
  await ended(h)
  // Never bound: the allow is refused, the request stays, a deny goes out.
  const g = harness()
  g.reply = refusal('unknown_binding')
  await started(g, 'turn')
  await g.wait(e => e.kind === 'permission')
  assert.deepEqual(await g.s.answer('req-example-1', 'allow'), { refused: 'identity', identity: 'not-bound' })
  assert.deepEqual(g.s.pending, ['req-example-1'])
  assert.deepEqual(allows(g), [])
  const calls = g.calls.length
  assert.deepEqual(await g.s.answer('req-example-1', 'deny'), { ok: true })
  assert.equal(g.calls.length, calls)
  await g.s.stop()
  // Two allows for one request while verifying: one goes out.
  const k = harness()
  await started(k, 'turn')
  await k.wait(e => e.kind === 'permission')
  const both = await Promise.all([k.s.answer('req-example-1', 'allow'), k.s.answer('req-example-1', 'allow')])
  assert.deepEqual(both, [{ ok: true }, { refused: 'answered' }])
  assert.equal(allows(k).length, 1)
  await k.s.stop()
})

test('B3 the lock names the child group, and a lock whose host died but whose group lives is held', async () => {
  const h = harness()
  await started(h, 'term')
  assert.equal(lockBody().pgid, h.s.pid)
  assert.equal(lockBody().pid, process.pid)
  assert.equal(typeof lockBody().start, 'string')
  await h.s.stop()
  // A dead host with a live group.
  const dead = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' })
  await new Promise(r => dead.on('exit', r))
  const group = sleeper()
  fs.writeFileSync(t.lock, JSON.stringify({ pid: dead.pid, nonce: 'n-dead', bindingFile: t.binding, pgid: group.pid }) + '\n', { mode: 0o600 })
  const g = harness()
  assert.deepEqual(g.s.start(), { refused: 'locked' })
  await kill(group)
  assert.deepEqual(g.s.start(), { ok: true })
  await g.s.stop()
})

test('B3 a host that exits takes its child group with it, and its lock is then reclaimed', async () => {
  const opts = { binary: FAKE, path: t.path, profile: t.profile, worktree: t.fm, fleetHome: t.fleet, mac: t.mac, env: t.env,
    bindingFile: t.binding, ship: SHIP }
  const script = `const s = require(${JSON.stringify(join(__dirname, '..', 'first-mate-supervisor.cjs'))}).supervisor({
    ...${JSON.stringify(opts)}, verify: async () => ({ ok: false, error: { reason: 'unknown_binding' } }),
    onEvent: e => { if (e.kind === 'state' && e.state === 'ready') { console.log(s.pid); s.send('scenario term').then(() => setTimeout(() => process.exit(0), 100)) } } })
  s.start()`
  const out = execFileSync(process.execPath, ['-e', script], { encoding: 'utf8', env: { PATH: t.path }, timeout: 10000 })
  const pid = Number(out.trim())
  assert.ok(pid > 0)
  live.push(pid)
  for (let i = 0; i < 50 && !gone(pid); i++) await idle(20)
  assert.ok(gone(pid), 'the child group outlived its host')
  // Its lock was left behind, and both its host and group are gone.
  assert.equal(lockBody().pgid, pid)
  const h = harness()
  assert.deepEqual(h.s.start(), { ok: true })
  await h.s.stop()
})

test('S1 a reclaim never removes a lock another host placed after the stale check', async () => {
  const dead = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' })
  await new Promise(r => dead.on('exit', r))
  fs.writeFileSync(t.lock, JSON.stringify({ pid: dead.pid, nonce: 'n-dead', bindingFile: t.binding }) + '\n', { mode: 0o600 })
  const fresh = JSON.stringify({ pid: process.pid, nonce: 'n-fresh', bindingFile: t.binding }) + '\n'
  const { renameSync, unlinkSync } = fs
  // Another host reclaims and places its own lock just before this one moves it.
  let raced = false
  const swap = () => { if (!raced) { raced = true; unlinkSync(t.lock); fs.writeFileSync(t.lock, fresh, { mode: 0o600 }) } }
  fs.renameSync = (a, b) => { if (a === t.lock && String(b).endsWith('.stale')) swap(); return renameSync(a, b) }
  fs.unlinkSync = a => { if (a === t.lock) swap(); return unlinkSync(a) }
  const h = harness()
  let r
  try { r = h.s.start() } finally { fs.renameSync = renameSync; fs.unlinkSync = unlinkSync }
  assert.ok(raced)
  assert.deepEqual(r, { refused: 'locked' })
  assert.equal(fs.readFileSync(t.lock, 'utf8'), fresh)
  assert.deepEqual(fs.readdirSync(root).filter(n => n.startsWith('profile.lock.')), [])
})

test('S2 the lock is never opened to write, and a reused pid does not hold it', async () => {
  const { openSync } = fs
  const opened = []
  fs.openSync = (p, ...rest) => { opened.push([String(p), rest[0]]); return openSync(p, ...rest) }
  const h = harness()
  try { assert.deepEqual(h.s.start(), { ok: true }) } finally { fs.openSync = openSync }
  // Visible only once complete: created under another name and linked.
  assert.equal(opened.some(([p, flags]) => p === t.lock && typeof flags === 'string'), false)
  assert.ok(opened.some(([p, flags]) => p.startsWith(t.lock + '.') && flags === 'wx'))
  await h.s.stop()
  // A live pid that started after the lock was written is not its holder.
  const other = sleeper()
  fs.writeFileSync(t.lock, JSON.stringify({ pid: other.pid, start: 'Thu Jan  1 00:00:00 1970', nonce: 'n-old', bindingFile: t.binding }) + '\n', { mode: 0o600 })
  const g = harness()
  assert.deepEqual(g.s.start(), { ok: true })
  await g.s.stop()
})

test('S3 a settings file or lock that is a link or has another name is refused unopened', async () => {
  const dir = join(t.fm, '.claude')
  fs.mkdirSync(dir)
  try {
    for (const make of [fs.symlinkSync, fs.linkSync]) {
      make(t.owner, join(dir, 'settings.json'))
      await refused({}, 'settings')
      fs.rmSync(join(dir, 'settings.json'))
      make(t.owner, join(t.profile, 'settings.json'))
      await refused({}, 'settings')
      fs.rmSync(join(t.profile, 'settings.json'))
    }
  } finally { fs.rmSync(dir, { recursive: true }) }
  for (const make of [fs.symlinkSync, fs.linkSync]) {
    make(t.owner, t.lock)
    assert.deepEqual(harness().s.start(), { refused: 'lock-unreadable' })
    fs.rmSync(t.lock)
  }
  // The owner token is untouched.
  spying = false
  try { assert.equal(fs.readFileSync(t.owner, 'utf8'), `${CANARY}-owner\n`) } finally { spying = true }
})

test('S4 a verify that never answers is Engine not reached after the timeout', async () => {
  const h = harness({ verifyTimeout: 50 })
  h.reply = () => new Promise(() => {})
  await started(h, 'quiet')
  assert.equal(h.s.identity, 'engine-not-reached')
  assert.deepEqual(identities(h), [{ identity: 'engine-not-reached', why: 'timeout' }])
  assert.deepEqual(h.turns(), [sup.BRIEFING + 'scenario quiet'])
  await h.s.stop()
})

test('S6 allow rules in the worktree or the profile settings are refused', async () => {
  const dir = join(t.fm, '.claude')
  fs.mkdirSync(dir)
  try {
    for (const [folder, name, body, reason] of [
      [dir, 'settings.json', { permissions: { allow: ['Bash'] } }, 'allow-rules'],
      [dir, 'settings.local.json', { permissions: { allow: ['Bash(marlotte:*)'] } }, 'allow-rules'],
      [t.profile, 'settings.json', { permissions: { allow: ['Edit'] } }, 'allow-rules'],
      [t.profile, 'settings.local.json', { permissions: { allow: ['Read'] } }, 'allow-rules'],
      [t.profile, 'settings.json', { permissions: { defaultMode: 'bypassPermissions' } }, 'settings'],
      [dir, 'settings.json', { permissions: { allow: 'Bash' } }, 'settings'],
    ]) {
      fs.writeFileSync(join(folder, name), JSON.stringify(body))
      await refused({}, reason)
      fs.rmSync(join(folder, name))
    }
  } finally { fs.rmSync(dir, { recursive: true }) }
})

test('N2 a token path that is not a plain file of one name is reported as such', async () => {
  for (const make of [p => fs.mkdirSync(p), p => fs.symlinkSync(t.binding, p), p => fs.linkSync(t.binding, p)]) {
    const odd = join(t.fleet, 'bindings', 'cl-odd.token')
    make(odd)
    const h = harness({ bindingFile: odd })
    assert.deepEqual(h.s.start(), { ok: true })
    assert.equal(await h.s.check(), 'not-bound')
    assert.deepEqual(identities(h), [{ identity: 'not-bound', why: 'not-a-file' }])
    assert.deepEqual(h.calls, [])
    await h.s.stop()
    fs.rmSync(odd, { recursive: true })
  }
})

test('N4 the token path is hidden by every spelling, and a short value after a key word is redacted', async () => {
  // A path through a link, to a file of another name in another folder. The
  // dots keep its name from reading as one long run, which is hidden anyway.
  const dir = join(root, 'x.y')
  fs.mkdirSync(dir, { mode: 0o700 })
  const realDir = fs.realpathSync(dir)
  const real = join(dir, 'cl.real.token')
  fs.copyFileSync(t.binding, real)
  const link = join(t.fleet, 'bindings', 'cl-alias.token')
  fs.symlinkSync(real, link)
  let end
  try {
    const h = harness({ bindingFile: link })
    await started(h, 'leak')
    end = await ended(h)
  } finally { fs.rmSync(link); fs.rmSync(dir, { recursive: true }) }
  for (const s of [TOKEN, HASH, link, realDir, 'cl-alias', 'cl.real', 'x.y']) assert.equal(end.detail.includes(s), false, `${s} in ${end.detail}`)
  assert.equal(sup.redact('token ab12cd failed', '/x'), 'token [redacted] failed')
})

// Last, so it covers every test above.
test('T5 nothing in this process opened, read or stat-ed a path ending in owner.token', () => {
  assert.ok(tokenSeen > 0, 'the spy saw the role token path, so it was recording')
  assert.deepEqual(ownerTouches, [])
})
