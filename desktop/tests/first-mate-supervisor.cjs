'use strict'
// node --test desktop/tests/first-mate-supervisor.cjs. Runs the supervisor
// against fakes/fake-claude.cjs, which replays the synthetic fixtures. Everything it
// touches is made under a fresh folder in TMPDIR: a repository with a First
// mate worktree (and an Architecture one), profile folders, a host folder,
// an Engine home, a synthetic HOME and a
// stand-in for this Mac's own Engine home. No real CLI, provider or home.
// verify() is a stub that answers with synthetic crew.roles replies.
const engineRoles = require('./fakes/roles.cjs')
const { test, before, after, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const { join, dirname, basename } = require('node:path')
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
const FAKE = join(__dirname, 'fakes', 'fake-claude.cjs')
const GRACE = 200
// Spelled out here, not imported, so a change to the module shows up as a diff.
const ARGV = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
  '--include-partial-messages', '--permission-mode', 'default', '--permission-prompt-tool', 'stdio',
  '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--setting-sources', 'project,local',
  '--tools', 'Task,Bash,Read,Glob,Grep,Edit,Write,NotebookEdit,Skill,ToolSearch']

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
  t.host = dir('host')
  fs.chmodSync(t.host, 0o700)
  t.lock = join(t.host, 'first-mate.lock')
  // The token locks every host shares.
  t.locks = join(t.mac, 'Library', 'Application Support', 'Marlotte Crew Locks')
  t.settings = join(t.host, 'first-mate.settings.json')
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
  for (const n of fs.readdirSync(t.host)) fs.rmSync(join(t.host, n), { force: true })
  fs.rmSync(t.locks, { recursive: true, force: true })
})
after(() => fs.rmSync(root, { recursive: true, force: true }))

// Synthetic crew.roles replies, shaped as the pilot Engine's.
function bound({ binding = 'bd_fm1', epoch = 1, holder = binding, label = 'this host' } = {}) {
  return {
    ok: true,
    result: engineRoles.roles([{ role: { kind: 'role', id: 'cr_fm', title: 'First mate' }, ship: SHIP, name: 'first-mate',
      ...(holder ? { holder: { binding: holder, epoch, provider: 'p', harness: 'h', label, since: '2026-12-17T00:00:00Z' } } : {}), claims: [] }]),
    receipt: { id: 'rc_1', op: 'crew.roles', v: 1, caller: { kind: 'agent', id: 'first-mate', via: 'socket', binding, epoch },
      at: '2026-12-17T00:00:00Z', outcome: 'ok' },
  }
}
function refusal(reason) {
  return { ok: false, error: { code: 'forbidden', message: 'synthetic', reason },
    receipt: { id: 'rc_2', op: 'crew.roles', v: 1, caller: { kind: 'agent', id: 'x', via: 'socket' }, at: '2026-12-17T00:00:00Z', outcome: 'refused' } }
}

function options(extra = {}) {
  return { binary: FAKE, path: t.path, role: 'first-mate', profile: t.profile, hostDir: t.host, worktree: t.fm, fleetHome: t.fleet, mac: t.mac,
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
  await h.wait(e => e.kind === 'state' && e.state === 'idle')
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
  assert.deepEqual(argv, [...ARGV, '--settings', t.settings])
  assert.deepEqual(opts.env, expected)
  assert.equal(opts.cwd, t.fm)
  assert.equal(opts.shell, false)
  assert.equal(opts.detached, true)
  // What the child saw.
  const seen = JSON.parse(said.blocks[0].text)
  assert.deepEqual(seen.argv, [...ARGV, '--settings', t.settings])
  // macOS adds __CF_USER_TEXT_ENCODING to every process it starts; the
  // supervisor does not pass it (the spawn options above are exact).
  const { __CF_USER_TEXT_ENCODING: cf, ...rest } = seen.env
  if (cf !== undefined) assert.equal(process.platform, 'darwin')
  assert.deepEqual(rest, expected)
  assert.equal(seen.cwd, t.fm)
  assert.equal(JSON.stringify(seen).includes(CANARY), false)
  await h.wait(e => e.kind === 'result')
  assert.equal(h.s.state, 'idle')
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
  assert.equal(h.s.state, 'waiting-on-owner')
  assert.deepEqual(h.s.pending, ['req-example-1'])
  assert.deepEqual(await h.s.answer('req-example-1', 'always'), { refused: 'behavior' })
  assert.deepEqual(await h.s.answer('req-never-asked', 'allow'), { refused: 'unknown' })
  assert.deepEqual(await h.s.answer('req-example-1', 'allow'), { ok: true })
  assert.equal(h.s.state, 'working')
  assert.deepEqual(await h.s.answer('req-example-1', 'allow'), { refused: 'answered' })
  await h.wait(e => e.kind === 'result')
  assert.equal(h.s.state, 'idle')
  assert.deepEqual(h.states(), ['starting', 'idle', 'working', 'waiting-on-owner', 'working', 'idle'])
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
  assert.equal(h.s.state, 'waiting-on-owner')
  assert.deepEqual(h.s.interrupt(), { ok: true })
  assert.deepEqual(h.events.find(e => e.kind === 'stale'), { kind: 'stale', ids: ['req-fake-1', 'req-fake-2'] })
  assert.equal(h.s.state, 'working')
  assert.deepEqual(h.s.pending, [])
  assert.deepEqual(await h.s.answer('req-fake-1', 'allow'), { refused: 'stale' })
  assert.deepEqual(await h.s.answer('req-fake-2', 'deny'), { refused: 'stale' })
  await h.wait(e => e.kind === 'result')
  assert.equal(h.s.state, 'idle')
  assert.deepEqual(h.s.interrupt(), { refused: 'state' })
  await h.s.stop()
})

test('the child dying makes pending requests stale and the turn unknown', async () => {
  const h = harness()
  await started(h, 'hold')
  await h.wait(e => e.kind === 'permission' && e.id === 'req-fake-2')
  process.kill(h.s.pid, 'SIGKILL')
  const end = await ended(h)
  assert.deepEqual(end, { kind: 'ended', how: 'lost', reason: 'mid-turn', code: null, signal: 'SIGKILL', outcome: 'unknown', may_still_be_running: false })
  assert.deepEqual(h.events.find(e => e.kind === 'stale'), { kind: 'stale', ids: ['req-fake-1', 'req-fake-2'] })
  assert.equal(h.s.state, 'lost')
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
  assert.equal(end.how, 'lost')
  assert.equal(end.reason, 'mid-turn')
  assert.equal(end.outcome, 'unknown')
  assert.equal(end.code, 7)
  assert.ok(end.detail.startsWith('fatal:'), end.detail)
  assert.equal(end.detail.includes(CANARY), false, end.detail)
  assert.equal(end.detail.includes(t.home), false, end.detail)
  assert.equal(h.s.state, 'lost')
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
  assert.equal(end.how, 'lost')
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
  await h.wait(e => e.kind === 'state' && e.state === 'idle' && h.spawned.length === 2)
  await h.s.stop()
})

test('only the locks and the settings file are written, the locks are gone at the end, and no secret reaches an event', async () => {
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
  // Only the lock and the settings file in the host folder, the token lock
  // and its folder, and their temporary names. None is ever opened to write
  // under its own name.
  assert.ok(writes.length > 0)
  const tokenLock = p => dirname(p) === t.locks && /^[0-9a-f]{32}\.lock$/.test(basename(p))
  const ours = p => p === t.lock || p === t.settings || tokenLock(p) || p === t.locks ||
    (([t.lock, t.settings].some(f => p.startsWith(f + '.')) || tokenLock(p.replace(/\.[0-9a-f-]{36}\.tmp$/, ''))) && p.endsWith('.tmp'))
  for (const [n, path] of writes) assert.ok(ours(path), `${n} ${path}`)
  assert.equal(writes.filter(([n]) => n.startsWith('mkdir')).every(([, path]) => path === t.locks), true)
  assert.equal(writes.some(([n, path]) => n.startsWith('open') && (path === t.lock || path === t.settings || tokenLock(path))), false)
  // The settings file stays, 0400, and the token lock's folder 0700, empty;
  // nothing else in the tree changed.
  const after = snapshot()
  assert.equal(after[t.settings][2] & 0o777, 0o400)
  assert.equal(after[t.locks][2] & 0o777, 0o700)
  assert.deepEqual(fs.readdirSync(t.locks), [])
  delete after[t.settings]
  delete after[t.locks]
  // Its parent's entry count and time change with it.
  for (const x of [after, before]) delete x[dirname(t.locks)]
  for (const p of [t.host]) { delete after[p]; delete before[p] }
  assert.deepEqual(after, before)
  // The canary reaches the host only inside projected tool previews and a
  // card's fields (its command, shown exactly).
  const outside = JSON.stringify(h.events, (k, v) => k === 'preview' || k === 'fields' ? undefined : v)
  assert.equal(outside.includes(CANARY), false)
  for (const secret of Object.values(t.env).filter(v => v.includes(CANARY))) assert.equal(JSON.stringify(h.events).includes(secret), false)
  // The module itself has no other write call in it: exclusive opens of a
  // temporary lock name, and read-only opens that follow no link.
  const source = fs.readFileSync(join(__dirname, '..', 'crew-supervisor.cjs'), 'utf8')
  assert.equal(/\b(writeFile|appendFile|createWriteStream|copyFile|symlink|fs\.open\b)/.test(source), false)
  assert.deepEqual(source.match(/mkdir\w*\([^)]*\)/g), ["mkdirSync(dir, { recursive: true, mode: 0o700 })"])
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
  const run = env => JSON.parse(execFileSync(process.execPath, [join(__dirname, 'fakes', 'fake-marlotte.cjs'), 'threads', 'list'],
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
  assert.equal(h.s.state, 'idle')
  assert.deepEqual(await h.s.send('next'), { ok: true })
  assert.deepEqual(h.turns(), ['scenario quiet', sup.BRIEFING + 'next'])
  await h.s.stop()
})

test('T3 a recheck asks again after a check already running, and never takes its answer', async () => {
  const h = harness()
  await started(h, 'quiet')
  await h.wait(e => e.kind === 'result')
  const first = Promise.withResolvers(), second = Promise.withResolvers(), before = h.calls.length
  h.reply = () => first.promise
  const old = h.s.check()
  h.reply = () => second.promise
  const joined = h.s.check(), again = h.s.recheck()
  await idle(50)
  assert.equal(h.calls.length, before + 1)
  first.resolve(refusal('binding_ended'))
  assert.deepEqual([await old, await joined], ['given-away', 'given-away'])
  await idle(50)
  assert.equal(h.calls.length, before + 2)
  second.resolve(bound())
  assert.equal(await again, 'bound')
  assert.equal(h.s.identity, 'bound')
  await h.s.stop()
})

test('T3 words go out only if the fresh check leaves their recipient the same', async () => {
  const h = harness()
  await started(h, 'quiet')
  await h.wait(e => e.kind === 'result')
  const turns = h.turns(), role = now => now === 'bound', local = now => now !== 'bound'
  assert.deepEqual(await h.s.send('for local', undefined, undefined, local), { refused: 'recipient' })
  h.reply = refusal('binding_ended')
  assert.deepEqual(await h.s.send('for the role', undefined, undefined, role), { refused: 'recipient' })
  assert.deepEqual(h.turns(), turns)
  assert.equal(h.s.state, 'idle')
  assert.deepEqual(await h.s.send('for local', undefined, undefined, local), { ok: true })
  assert.deepEqual(h.turns(), [...turns, sup.BRIEFING + 'for local'])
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
  await g.wait(e => e.kind === 'state' && e.state === 'idle')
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

test('T6 a second supervisor of the same role is refused by its lock in the host folder', async () => {
  const a = harness(), b = harness()
  await started(a, 'term')
  assert.ok(fs.existsSync(t.lock))
  // Nothing is written into the profile.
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
  await h.wait(e => e.kind === 'state' && e.state === 'idle' && h.spawned.length === 2)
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
      assert.equal(end.how, 'lost')
      assert.ok(end.detail.startsWith('binding [redacted]'), end.detail)
    } else {
      // While held, the lock names the path, by design, but never the token
      // or its hash.
      const text = fs.readFileSync(t.lock, 'utf8')
      assert.equal(JSON.parse(text).bindingFile, t.binding)
      assert.equal(text.includes(TOKEN), false)
      assert.equal(text.includes(HASH), false)
      await h.s.stop()
    }
    all.push(...h.events, ...h.turns())
  }
  const seen = JSON.stringify(all)
  for (const s of secrets) assert.equal(seen.includes(s), false, s)
  // No prompt names a role, a binding or a token path as proof of identity.
  for (const turn of all.filter(x => typeof x === 'string')) assert.equal(/first-mate|bd_|\.token|bindings/.test(turn), false, turn)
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
  const opts = { binary: FAKE, path: t.path, role: 'first-mate', profile: t.profile, hostDir: t.host, worktree: t.fm, fleetHome: t.fleet, mac: t.mac, env: t.env,
    bindingFile: t.binding, ship: SHIP }
  const script = `const s = require(${JSON.stringify(join(__dirname, '..', 'first-mate-supervisor.cjs'))}).supervisor({
    ...${JSON.stringify(opts)}, verify: async () => ({ ok: false, error: { reason: 'unknown_binding' } }),
    onEvent: e => { if (e.kind === 'state' && e.state === 'idle') { console.log(s.pid); s.send('scenario term').then(() => setTimeout(() => process.exit(0), 100)) } } })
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
  assert.deepEqual(fs.readdirSync(t.host).filter(n => n.startsWith('first-mate.lock.')), [])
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
// ---- Any crew role (owner, 17 Dec), the bounded stop (M1), spawn failure
// (m2), lost turns (m4) and the host settings file (enrollment item 26) ----

// A second role: its own worktree, profile and token. Made once.
let arch
function second() {
  if (arch) return arch
  arch = { worktree: join(root, 'repo', 'arch'), profile: join(root, 'profile-arch'), binding: join(t.fleet, 'bindings', 'cl-arch.token') }
  git(t.main, 'worktree', 'add', '-q', '-b', 'architecture', arch.worktree)
  fs.mkdirSync(arch.profile, { mode: 0o700 })
  fs.chmodSync(arch.profile, 0o700)
  fs.writeFileSync(arch.binding, `${CANARY}-arch\n`, { mode: 0o600 })
  return arch
}

test('R1 one token path is supervised once, whatever the profile or role', async () => {
  const a = second()
  const h = harness()
  await started(h, 'term')
  // The same role and token with another profile.
  await refused({ profile: a.profile }, 'locked')
  // Another role, worktree and profile, with this role's token.
  await refused({ role: 'architecture', profile: a.profile, worktree: a.worktree }, 'locked')
  assert.equal(fs.existsSync(join(t.host, 'architecture.lock')), false)
  await h.s.stop()
})

test('R2 two roles on one profile both run, each with its own lock and settings', async () => {
  const a = second()
  const h = harness(), g = harness({ role: 'architecture', worktree: a.worktree, bindingFile: a.binding })
  await started(h, 'term')
  await started(g, 'term')
  assert.equal(h.spawned[0].opts.env.CLAUDE_CONFIG_DIR, g.spawned[0].opts.env.CLAUDE_CONFIG_DIR)
  assert.equal(JSON.parse(fs.readFileSync(join(t.host, 'architecture.lock'), 'utf8')).worktree, a.worktree)
  assert.deepEqual(g.spawned[0].argv.slice(-2), ['--settings', join(t.host, 'architecture.settings.json')])
  // The role is the one asked about: this reply names first-mate only.
  assert.equal(g.s.identity, 'not-bound')
  await Promise.all([h.s.stop(), g.s.stop()])
  assert.equal(fs.existsSync(t.lock), false)
  assert.equal(fs.existsSync(join(t.host, 'architecture.lock')), false)
})

test('R3 a worktree another live role uses is refused', async () => {
  const a = second()
  const h = harness()
  await started(h, 'term')
  await refused({ role: 'architecture', bindingFile: a.binding }, 'worktree-in-use')
  assert.equal(fs.existsSync(join(t.host, 'architecture.lock')), false)
  await h.s.stop()
  // Once that role has stopped, the worktree is free.
  const g = harness({ role: 'architecture', bindingFile: a.binding })
  await started(g, 'quiet')
  await g.s.stop()
})

test('R4 a role must be a lowercase name of at most 64', async () => {
  for (const role of [undefined, '', 'First-mate', '-fm', 'fm-', 'f--m', 'f_m', '../fm', 'f m', 'a'.repeat(65), 7]) await refused({ role }, 'role')
  const h = harness({ role: 'a'.repeat(64) })
  await started(h, 'quiet')
  await h.s.stop()
})

test('L1 a shared login is chosen, never fallen back to', async () => {
  // No profile and no choice: refused.
  await refused({ profile: undefined }, 'profile')
  await refused({ login: 'shared' }, 'login')
  await refused({ login: 'default' }, 'login')
  await refused({ login: 'profile', profile: undefined }, 'profile')
  const h = harness({ login: 'shared', profile: undefined })
  assert.equal(h.s.login, 'shared')
  await started(h, 'env')
  const said = await h.wait(e => e.kind === 'assistant')
  assert.equal('CLAUDE_CONFIG_DIR' in h.spawned[0].opts.env, false)
  assert.equal('CLAUDE_CONFIG_DIR' in JSON.parse(said.blocks[0].text).env, false)
  await h.s.stop()
  assert.equal(harness().s.login, 'profile')
})

test('H1 the host folder is this user\'s 0700 folder outside the worktree, checkout and Engine home', async () => {
  const loose = join(root, 'host-loose'); fs.mkdirSync(loose); fs.chmodSync(loose, 0o755)
  const link = join(root, 'host-link'); fs.symlinkSync(t.host, link)
  const inWorktree = join(t.fm, '.host'); fs.mkdirSync(inWorktree, { mode: 0o700 })
  const inMain = join(t.main, '.host'); fs.mkdirSync(inMain, { mode: 0o700 })
  const inFleet = join(t.fleet, 'host'); fs.mkdirSync(inFleet, { mode: 0o700 })
  try {
    for (const hostDir of [undefined, 'host', join(root, 'no-such-host'), loose, link, inWorktree, inMain, inFleet]) await refused({ hostDir }, 'host-dir')
    fs.chmodSync(t.host, 0o500)
    try { await refused({}, 'host-dir') } finally { fs.chmodSync(t.host, 0o700) }
  } finally { for (const d of [inWorktree, inMain, inFleet]) fs.rmSync(d, { recursive: true }) }
})

// Whether a tool rule in the settings shuts a path: `**` is any path, `*`
// anything but a slash.
function ruled(x, tool, path) {
  return x.permissions.deny.some(r => {
    const m = r.match(/^(\w+)\(\/(\/.*)\)$/)
    if (!m || m[1] !== tool) return false
    const re = m[2].split(/(\*\*|\*)/).map(p => p === '**' ? '.*' : p === '*' ? '[^/]*' : p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('')
    return new RegExp(`^${re}$`).test(path)
  })
}
// Whether the sandbox lets a shell command read a path.
function sandboxReads(x, path) {
  const f = x.sandbox.filesystem, under = d => path === d || path.startsWith(d + '/')
  return f.allowRead.includes(path) || !f.denyRead.some(under)
}

test('I1 the settings file is the role\'s own, 0400, outside the worktree, and denies every sensitive path by name', async () => {
  second()
  const h = harness()
  await started(h, 'quiet')
  // A token added after start, and a worktree allow rule that would let it
  // through: A0 saw local allow rules load.
  const later = join(t.fleet, 'bindings', 'claiming-00ff.token')
  fs.writeFileSync(later, `${CANARY}-claim\n`, { mode: 0o600 })
  try {
    assert.deepEqual(h.spawned[0].argv.slice(-2), ['--settings', t.settings])
    for (const place of [t.fm, t.main, t.fleet]) assert.equal(t.settings.startsWith(place + '/'), false, place)
    assert.equal(fs.statSync(t.settings).mode & 0o777, 0o400)
    const x = JSON.parse(fs.readFileSync(t.settings, 'utf8'))
    assert.deepEqual(x, sup.hostSettings({ fleetHome: t.fleet, hostDir: t.host, worktree: t.fm, token: t.binding, locks: t.locks }))
    // No Write(...) rule: the CLI ignores them, and Edit(...) covers writes.
    assert.equal(x.permissions.deny.some(r => r.startsWith('Write(')), false)
    const sensitive = [`${t.fleet}/private/key`, `${t.fleet}/owner.token`, `${t.fleet}/bindings/cl-arch.token`, later,
      ...['', '-wal', '-shm', '-journal'].map(s => `${t.fleet}/fleet.sqlite${s}`), t.lock, t.settings, `${t.host}/architecture.lock`,
      join(t.locks, `${'0'.repeat(32)}.lock`)]
    for (const p of sensitive) {
      for (const tool of ['Read', 'Edit']) assert.ok(ruled(x, tool, p), `${tool} ${p}`)
      assert.equal(sandboxReads(x, p), false, p)
    }
    // The role's own token: the Read tool is shut, the sandbox lets its CLI read it.
    assert.ok(ruled(x, 'Read', t.binding))
    assert.ok(ruled(x, 'Edit', t.binding))
    assert.equal(sandboxReads(x, t.binding), true)
    assert.deepEqual(x.sandbox.filesystem.allowRead, [t.binding])
    // Nothing the worktree's settings could allow is left merely unallowed.
    for (const p of ['settings.json', 'settings.local.json']) {
      assert.ok(ruled(x, 'Edit', join(t.fm, '.claude', p)), p)
      assert.ok(x.sandbox.filesystem.denyWrite.includes(join(t.fm, '.claude', p)), p)
    }
    assert.ok(x.sandbox.filesystem.denyWrite.includes(t.host))
    // The token lock folder: the child can't read, edit or write a lock there.
    assert.ok(x.sandbox.filesystem.denyWrite.includes(t.locks))
    assert.ok(ruled(x, 'Edit', join(t.locks, 'x.lock')))
    assert.equal(ruled(x, 'Read', join(t.fm, 'README.md')), false)
    assert.equal(sandboxReads(x, join(t.fm, 'README.md')), true)
    assert.ok(x.permissions.deny.includes('Bash(marlotte-fleetd upgrade:*)'))
    assert.ok(x.permissions.deny.includes('Bash(marlotte-fleetd rollback:*)'))
    assert.equal(x.permissions.disableBypassPermissionsMode, 'disable')
    assert.equal(x.sandbox.enabled, true)
    assert.equal(x.sandbox.allowUnsandboxedCommands, false)
    assert.deepEqual(x.sandbox.network, { allowUnixSockets: [join(t.fleet, 'fleet.sock')] })
    assert.equal(JSON.stringify(x).includes(CANARY), false)
    await h.s.stop()
  } finally { fs.rmSync(later) }
})

test('F1 one token is supervised once across host folders and path spellings', async () => {
  const a = second()
  const h = harness()
  await started(h, 'term')
  // Another host folder, the same role and token.
  const other = join(root, 'host2')
  fs.mkdirSync(other, { mode: 0o700 })
  fs.chmodSync(other, 0o700)
  // Links that spell the Engine home and the bindings folder another way.
  const homeLink = join(root, 'fleet-link'), bindLink = join(root, 'bindings-link')
  fs.symlinkSync(t.fleet, homeLink)
  fs.symlinkSync(join(t.fleet, 'bindings'), bindLink)
  try {
    await refused({ hostDir: other }, 'locked')
    // Another role in another host folder, naming this token through a linked Engine home.
    await refused({ hostDir: other, role: 'architecture', worktree: a.worktree, profile: a.profile,
      fleetHome: homeLink, bindingFile: join(homeLink, 'bindings', basename(t.binding)) }, 'locked')
    // A token path through a linked bindings folder resolves to the same token.
    await refused({ hostDir: other, bindingFile: join(bindLink, basename(t.binding)) }, 'locked')
    // /tmp and /private/tmp, where the tree lives under one of them.
    if (root.startsWith('/private/tmp/')) {
      const alias = root.slice('/private'.length)
      await refused({ hostDir: other, role: 'architecture', worktree: a.worktree, profile: a.profile,
        fleetHome: alias + '/fleet', bindingFile: `${alias}/fleet/bindings/${basename(t.binding)}` }, 'locked')
    }
    // Once the first host stops, the other folder may take it.
    await h.s.stop()
    const b = harness({ hostDir: other })
    await started(b, 'term')
    await b.s.stop()
  } finally {
    fs.rmSync(homeLink); fs.rmSync(bindLink); fs.rmSync(other, { recursive: true, force: true })
  }
})

test('a linked token keys the same token lock as its target, and a link to owner.token or the Engine\'s private folder is refused', async () => {
  const h = harness()
  await started(h, 'term')
  const link = join(t.fleet, 'bindings', 'cl-alias.token')
  fs.symlinkSync(t.binding, link)
  const out = join(t.fleet, 'bindings', 'cl-out.token'), owner = join(t.fleet, 'bindings', 'cl-own.token')
  fs.symlinkSync(join(t.fleet, 'private', 'key.token'), out)
  fs.symlinkSync(join(t.fleet, 'owner.token'), owner)
  const other = join(root, 'host-alias')
  fs.mkdirSync(other, { mode: 0o700 })
  fs.chmodSync(other, 0o700)
  try {
    await refused({ hostDir: other, bindingFile: link }, 'locked')
    await h.s.stop()
    // Once free, the link names the target: env, allowRead and lock key all agree.
    const b = harness({ hostDir: other, bindingFile: link })
    await started(b, 'quiet')
    assert.equal(b.spawned[0].opts.env.MARLOTTE_BINDING_FILE, t.binding)
    assert.deepEqual(fs.readdirSync(t.locks).length, 1)
    await b.s.stop()
    fs.mkdirSync(join(t.fleet, 'private'), { recursive: true, mode: 0o700 })
    fs.writeFileSync(join(t.fleet, 'private', 'key.token'), 'x', { mode: 0o600 })
    await refused({ hostDir: other, bindingFile: out }, 'binding-file')
    await refused({ hostDir: other, bindingFile: owner }, 'binding-file')
  } finally {
    for (const f of [link, out, owner]) fs.rmSync(f, { force: true })
    fs.rmSync(join(t.fleet, 'private'), { recursive: true, force: true })
    fs.rmSync(other, { recursive: true, force: true })
  }
})

test('F3 the child gets the real spellings of the Engine home and the token', async () => {
  const homeLink = join(root, 'fleet-link3')
  fs.symlinkSync(t.fleet, homeLink)
  try {
    const h = harness({ fleetHome: homeLink, bindingFile: join(homeLink, 'bindings', basename(t.binding)) })
    await started(h, 'quiet')
    const env = h.spawned[0].opts.env
    assert.equal(env.MARLOTTE_FLEET_HOME, t.fleet)
    assert.equal(env.MARLOTTE_BINDING_FILE, t.binding)
    const x = JSON.parse(fs.readFileSync(t.settings, 'utf8'))
    assert.equal(JSON.stringify(x).includes(homeLink), false)
    assert.deepEqual(x.sandbox.filesystem.allowRead, [t.binding])
    await h.s.stop()
  } finally { fs.rmSync(homeLink) }
})

test('F4 a host folder around the worktree, the checkout or the Engine home is refused', async () => {
  // root holds them all; a 0700 folder of this user, so only containment refuses it.
  const mode = fs.statSync(root).mode & 0o777
  fs.chmodSync(root, 0o700)
  try { await refused({ hostDir: root }, 'host-dir') } finally { fs.chmodSync(root, mode) }
  const repo = join(root, 'repo')
  const was = fs.statSync(repo).mode & 0o777
  fs.chmodSync(repo, 0o700)
  try { await refused({ hostDir: repo }, 'host-dir') } finally { fs.chmodSync(repo, was) }
})

test('n2 another role\'s unreadable lock blocks only that role', async () => {
  fs.writeFileSync(join(t.host, 'architecture.lock'), 'not json', { mode: 0o600 })
  const h = harness()
  await started(h, 'quiet')
  await h.s.stop()
  // This role's own unreadable lock still refuses it.
  fs.writeFileSync(t.lock, 'not json', { mode: 0o600 })
  await refused({}, 'lock-unreadable')
})

test('A0 an interrupt with a card pending ends the turn as interrupted, the card stale', async () => {
  const h = harness()
  await started(h, 'abort')
  await h.wait(e => e.kind === 'permission' && e.id === 'req-abort-1')
  assert.deepEqual(h.s.interrupt(), { ok: true })
  await h.wait(e => e.kind === 'result')
  const r = h.events.find(e => e.kind === 'result')
  assert.equal(r.outcome, 'interrupted')
  assert.ok(h.events.some(e => e.kind === 'stale' && e.ids.includes('req-abort-1')))
  assert.ok(h.events.some(e => e.kind === 'assistant' && e.aborted === true))
  assert.ok(h.events.some(e => e.kind === 'user'))
  assert.deepEqual(await h.s.answer('req-abort-1', 'allow'), { refused: 'stale' })
  assert.equal(h.s.state, 'idle')
  await h.s.stop()
})

test('A0 a card the CLI withdraws is stale, and a late answer does not go out', async () => {
  const h = harness()
  await started(h, 'cancel')
  await h.wait(e => e.kind === 'permission' && e.id === 'req-cancel-1')
  await h.wait(e => e.kind === 'stale' && e.ids.includes('req-cancel-1'))
  assert.deepEqual(h.s.pending, [])
  assert.deepEqual(await h.s.answer('req-cancel-1', 'allow'), { refused: 'stale' })
  assert.equal(h.events.some(e => e.kind === 'assistant'), false)
  await h.s.stop()
})

test('A0 init repeats each turn; a new session id, an account reply or a mode change are handled', async () => {
  const r = harness()
  await started(r, 'reinit')
  await r.wait(e => e.kind === 'result')
  assert.deepEqual(await r.s.send('next'), { ok: true })
  const end = await ended(r)
  assert.equal(end.reason, 'init-changed')
  const a = harness()
  await started(a, 'account')
  await a.wait(e => e.kind === 'result')
  assert.equal(JSON.stringify(a.events).includes(CANARY), false)
  await a.s.stop()
  const m = harness()
  await started(m, 'mode')
  const mend = await ended(m)
  assert.equal(mend.how, 'refused')
  assert.equal(mend.reason, 'mode')
})

test('I2 a settings file that can\'t be written whole refuses to start, and the lock goes', async () => {
  fs.mkdirSync(t.settings)
  try { await refused({}, 'settings-file') } finally { fs.rmSync(t.settings, { recursive: true }) }
  assert.equal(fs.existsSync(t.lock), false)
  const { fchmodSync } = fs
  fs.fchmodSync = () => { throw Object.assign(Error('EPERM'), { code: 'EPERM' }) }
  try { await refused({}, 'settings-file') } finally { fs.fchmodSync = fchmodSync }
  assert.equal(fs.existsSync(t.lock), false)
  assert.deepEqual(fs.readdirSync(t.host), [])
})

test('M1 a grandchild that escapes the group and holds stdout ends as may_still_be_running, bounded', async () => {
  const pidFile = join(t.tmp, 'escape.pid')
  const h = harness()
  let escaped
  try {
    await started(h, 'escape')
    await h.wait(e => e.kind === 'result')
    escaped = Number(fs.readFileSync(pidFile, 'utf8'))
    const at = Date.now()
    const end = await h.s.stop()
    const took = Date.now() - at
    assert.ok(took < 3 * GRACE + 500, `took ${took}ms`)
    assert.equal(end.how, 'interrupt')
    assert.equal(end.may_still_be_running, true)
    assert.equal(h.s.state, 'failed')
    assert.equal(h.s.reason, 'may_still_be_running')
    // The lock stays, so no other host takes the role meanwhile.
    assert.ok(fs.existsSync(t.lock))
    await refused({}, 'locked')
  } finally {
    if (escaped) try { process.kill(escaped, 'SIGKILL') } catch { /* gone */ }
    fs.rmSync(pidFile, { force: true })
  }
  // This host drops its own kept lock once the group is gone.
  assert.deepEqual(h.s.start(), { ok: true })
  await h.wait(e => e.kind === 'state' && e.state === 'idle' && h.spawned.length === 2)
  const end = await h.s.stop()
  assert.equal(end.may_still_be_running, false)
  assert.equal(fs.existsSync(t.lock), false)
})

test('M1 a leader whose exit is never seen still ends, as no-exit, after SIGKILL and the grace', async () => {
  const h = harness({
    spawn: (binary, argv, opts) => {
      const c = spawn(binary, argv, opts)
      live.push(c.pid)
      const on = c.on.bind(c)
      c.on = (name, f) => (name === 'exit' || name === 'close' ? c : on(name, f))
      h.spawned.push({ binary, argv, opts })
      return c
    },
  })
  assert.deepEqual(h.s.start(), { ok: true })
  await h.wait(e => e.kind === 'state' && e.state === 'idle')
  assert.deepEqual(await h.s.send('scenario stubborn'), { ok: true })
  await h.wait(e => e.kind === 'init')
  const pid = h.s.pid
  const at = Date.now()
  const end = await h.s.stop()
  const took = Date.now() - at
  assert.ok(took >= 3 * GRACE - 20 && took < 4 * GRACE + 1000, `took ${took}ms`)
  assert.equal(end.how, 'no-exit')
  assert.ok(gone(pid))
  // Its stdio was never seen to close, so it is not called gone.
  assert.equal(end.may_still_be_running, true)
  assert.equal(h.s.state, 'failed')
})

test('m2 a spawn that throws ends failed/spawn, releases the lock and does not throw', async () => {
  const bin = join(root, 'no-shebang')
  fs.writeFileSync(bin, 'echo hi\n', { mode: 0o755 })
  const h = harness({ binary: bin })
  assert.deepEqual(h.s.start(), { refused: 'spawn' })
  assert.equal(h.s.state, 'failed')
  assert.equal(h.s.reason, 'spawn')
  assert.deepEqual(h.events.find(e => e.kind === 'ended'), { kind: 'ended', how: 'failed', reason: 'spawn', code: null, signal: null, may_still_be_running: false })
  assert.equal(fs.existsSync(t.lock), false)
  // Not busy: nothing is running.
  assert.deepEqual(h.s.start(), { refused: 'spawn' })
})

test('m3 a control request the host does not serve is declined at once', async () => {
  const h = harness()
  await started(h, 'hook')
  const said = await h.wait(e => e.kind === 'assistant')
  assert.deepEqual(JSON.parse(said.blocks[0].text), { subtype: 'error', request_id: 'req-hook-1', error: 'Marlotte does not serve this request.' })
  assert.ok(h.events.some(e => e.kind === 'declined' && e.id === 'req-hook-1'))
  assert.equal(h.events.some(e => e.kind === 'permission'), false)
  await h.wait(e => e.kind === 'result')
  assert.equal(h.s.state, 'idle')
  await h.s.stop()
})

test('m5 a child that dies after an allow was written is lost, its outcome unknown, and nothing is resent', async () => {
  const h = harness()
  await started(h, 'allowdie')
  await h.wait(e => e.kind === 'permission' && e.id === 'req-die-1')
  assert.deepEqual(await h.s.answer('req-die-1', 'allow'), { ok: true })
  const end = await ended(h)
  assert.equal(end.how, 'lost')
  assert.equal(end.outcome, 'unknown')
  assert.equal(end.signal, 'SIGKILL')
  assert.equal(h.s.state, 'lost')
  assert.equal(allows(h).length, 1)
  assert.deepEqual(await h.s.answer('req-die-1', 'allow'), { refused: 'answered' })
  // A new child gets neither the turn nor the answer again.
  assert.deepEqual(h.s.start(), { ok: true })
  await h.wait(e => e.kind === 'state' && e.state === 'idle' && h.spawned.length === 2)
  assert.deepEqual(h.written.filter(w => w.child === 2), [])
  await h.s.stop()
})

test('T5 nothing in this process opened, read or stat-ed a path ending in owner.token', () => {
  assert.ok(tokenSeen > 0, 'the spy saw the role token path, so it was recording')
  assert.deepEqual(ownerTouches, [])
})

test('resume adds the CLI session id to the argv; anything but a session id is refused', async () => {
  const id = '00000000-0000-4000-8000-0000000000f1'
  const plan = sup.preflight({ ...options(), git: '/usr/bin/git', resume: id })
  assert.deepEqual(plan.argv, [...ARGV, '--settings', t.settings, '--resume', id])
  for (const bad of ['', 'latest', '--fork-session', `${id} x`, 7])
    assert.throws(() => sup.preflight({ ...options(), git: '/usr/bin/git', resume: bad }), e => e instanceof sup.Refused && e.reason === 'resume')
  const h = harness()
  assert.deepEqual(h.s.start({ resume: 'not-an-id' }), { refused: 'resume' })
  assert.equal(h.spawned.length, 0)
  assert.deepEqual(h.s.start({ resume: id }), { ok: true })
  assert.deepEqual(h.spawned[0].argv.slice(-2), ['--resume', id])
  await h.wait(e => e.kind === 'state' && e.state === 'idle')
  await h.s.stop()
})

// A child the test drives: it reports the given pid, which belongs to `stand`,
// a live process in a group of its own, standing in for an id the system gave
// out again after this host's leader was reaped.
// With exits false the test emits the exit itself, on the child made last.
function standIn({ exits = true } = {}) {
  const stand = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', detached: true })
  live.push(stand.pid)
  const out = { stand }
  out.fake = () => {
    const { EventEmitter } = require('node:events')
    const { PassThrough } = require('node:stream')
    const c = Object.assign(new EventEmitter(), { pid: stand.pid, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() })
    out.child = c
    setImmediate(() => { c.emit('spawn'); if (exits) setImmediate(() => c.emit('exit', 0, null)) })
    return c
  }
  return out
}
const running = pid => { try { process.kill(pid, 0); return true } catch { return false } }

test('a group whose leader was reaped is never signalled after the drain; the lock stays until retire() drops it', async () => {
  const { stand, fake } = standIn()
  let first = true
  const h = harness({ spawn: (...a) => (first ? (first = false, fake()) : spawn(...a)) })
  assert.deepEqual(h.s.start(), { ok: true })
  const end = await ended(h)
  // Its stdout never closed and an id that is in use was not signalled.
  assert.equal(end.may_still_be_running, true)
  assert.equal(h.s.state, 'failed')
  assert.equal(h.s.reason, 'may_still_be_running')
  assert.ok(running(stand.pid), 'the process now holding the id was not signalled')
  // The kept lock refuses another supervisor in this process, and this one too.
  assert.ok(fs.existsSync(t.lock))
  await refused({}, 'locked')
  assert.deepEqual(harness().s.retire(), { refused: 'state' }, 'a supervisor with nothing kept retires nothing')
  // The host confirmed it gone by its own check: the locks go, by nonce.
  assert.deepEqual(h.s.retire(), { ok: true })
  assert.equal(h.s.state, 'stopped')
  assert.equal(fs.existsSync(t.lock), false)
  assert.deepEqual(fs.readdirSync(t.locks), [])
  assert.deepEqual(h.s.retire(), { refused: 'state' })
  assert.ok(running(stand.pid))
  // A new supervisor, as a host rebinding makes, takes the role with real locks.
  const next = harness()
  assert.deepEqual(next.s.start(), { ok: true })
  await next.wait(e => e.kind === 'state' && e.state === 'idle')
  assert.ok(fs.existsSync(t.lock))
  await next.s.stop()
  assert.equal(fs.existsSync(t.lock), false)
})

test('when the host exits, only groups whose leader is unreaped are signalled', async () => {
  const run = (stand, exit) => new Promise((resolve, reject) => {
    const o = options()
    delete o.verify
    const script = `
      const { EventEmitter } = require('node:events'), { PassThrough } = require('node:stream')
      const sup = require(${JSON.stringify(require.resolve('../first-mate-supervisor.cjs'))})
      const s = sup.supervisor({ ...JSON.parse(process.env.FM_OPTIONS), verify: async () => JSON.parse(process.env.FM_REPLY),
        spawn: () => {
          const c = Object.assign(new EventEmitter(), { pid: ${stand}, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() })
          setImmediate(() => { c.emit('spawn'); ${exit ? "c.emit('exit', 0, null);" : ''} setImmediate(() => process.exit(0)) })
          return c
        } })
      const out = s.start()
      if (!out.ok) { process.stderr.write(JSON.stringify(out)); process.exit(3) }`
    const p = spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, FM_OPTIONS: JSON.stringify(o), FM_REPLY: JSON.stringify(bound()) } })
    let err = ''
    p.stderr.on('data', d => { err += d })
    p.on('exit', code => (code === 0 ? resolve() : reject(Error(`exit ${code}: ${err}`))))
  })
  // Reaped, then the id is someone else's: left alone.
  const reused = standIn().stand
  await run(reused.pid, true)
  assert.ok(running(reused.pid), 'a reaped leader\'s id is never signalled on exit')
  // Its lock names that live group, as it should; cleared for the next run.
  for (const n of fs.readdirSync(t.host)) fs.rmSync(join(t.host, n), { force: true })
  fs.rmSync(t.locks, { recursive: true, force: true })
  // Never reaped: the id is still this host's, and its group goes with it.
  const unreaped = standIn().stand
  await run(unreaped.pid, false)
  await new Promise(r => unreaped.exitCode !== null || unreaped.signalCode ? r() : unreaped.on('exit', r))
  assert.equal(unreaped.signalCode, 'SIGKILL', 'an unreaped leader\'s group goes when the host exits')
})

test('a stop whose leader is reaped before its SIGTERM is due signals nothing after the reap', async () => {
  const si = standIn({ exits: false })
  const h = harness({ spawn: () => si.fake() })
  assert.deepEqual(h.s.start(), { ok: true })
  await h.wait(e => e.kind === 'state' && e.state === 'idle')
  const stopping = h.s.stop()
  // Reaped halfway to the SIGTERM; its drain ends after the SIGTERM was due.
  await new Promise(r => setTimeout(r, GRACE / 2))
  si.child.emit('exit', 0, null)
  const end = await stopping
  assert.equal(end.how, 'interrupt')
  assert.equal(end.may_still_be_running, true)
  assert.ok(running(si.stand.pid), 'no SIGTERM or SIGKILL reached the id after its leader was reaped')
})

for (const timing of ['before', 'after']) test('late exit ' + timing + ' restart leaves the replacement alone', async () => {
  const late = {}
  let first = true
  const h = harness({ spawn(binary, argv, opts) {
    const c = spawn(binary, argv, opts)
    live.push(c.pid)
    if (first) {
      first = false
      const on = c.on.bind(c)
      c.on = (name, f) => {
        if (name === 'exit' || name === 'close') { late[name] = f; return c }
        return on(name, f)
      }
    }
    return c
  } })
  assert.deepEqual(h.s.start(), { ok: true })
  await h.wait(e => e.kind === 'state' && e.state === 'idle')
  const old = h.s.pid
  assert.equal((await h.s.stop()).how, 'no-exit')
  assert.ok(gone(old))
  if (timing === 'before') late.exit(0, null)
  assert.deepEqual(h.s.retire(), { ok: true })
  h.events.length = 0
  assert.deepEqual(h.s.start(), { ok: true })
  await h.wait(e => e.kind === 'state' && e.state === 'idle')
  const current = h.s.pid
  if (timing === 'after') { late.exit(0, null); late.close() }
  await new Promise(resolve => setTimeout(resolve, GRACE * 3))
  assert.equal(h.s.state, 'idle')
  assert.equal(h.s.pid, current)
  assert.equal(gone(current), false)
  assert.equal(h.events.some(e => e.kind === 'ended'), false)
  await h.s.stop()
})

test('stopping after a completed turn cannot report another failed turn', async () => {
  const h = harness()
  await started(h, 'quiet')
  await h.wait(e => e.kind === 'result')
  assert.equal(h.s.state, 'idle')
  await h.s.stop()
  assert.equal(h.s.state, 'stopped')
  assert.deepEqual(h.events.filter(e => e.kind === 'result').map(e => e.outcome), ['done'])
})

test('stopping an active request keeps its terminal result', async () => {
  const h = harness()
  await started(h, 'hold')
  await h.wait(e => e.kind === 'permission')
  await h.s.stop()
  assert.equal(h.s.state, 'stopped')
  assert.deepEqual(h.events.filter(e => e.kind === 'result').map(e => e.outcome), ['failed'])
})

for (const first of ['registration', 'spawn']) test('hosted activation fails after ' + first + ' arrives first', async () => {
  const registered = Promise.withResolvers()
  const si = standIn({ exits: false })
  const phases = []
  const h = harness({
    spawn: si.fake, registerChild: () => registered.promise,
    onProcess: phase => { phases.push(phase); return false },
  })
  const starting = h.s.start()
  if (first === 'spawn') await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.s.state, 'starting')
  assert.deepEqual(phases, [])
  registered.resolve(true)
  assert.deepEqual(await starting, { refused: 'hosting-unavailable' })
  assert.deepEqual(phases, ['spawn'])
  assert.equal(h.s.state, 'stopping')
  assert.equal(h.calls.length, 0)
  assert.deepEqual(h.turns(), [])
  si.child.emit('exit', 0, null)
  si.child.emit('close')
  await ended(h)
})

test('hosted file must be the exact private publication, before spawn and at verification', async () => {
  const hostedClaim = 'cl_fixture'
  const bindingFile = join(t.fleet, 'bindings', hostedClaim + '.token')
  const opts = { hostedClaim, bindingFile }
  await refused(opts, 'binding-file')
  await refused({ ...opts, bindingFile: t.binding }, 'binding-file')
  for (const make of [p => fs.symlinkSync(t.binding, p), p => fs.linkSync(t.binding, p),
    p => fs.writeFileSync(p, TOKEN, { mode: 0o600 })]) {
    make(bindingFile)
    try {
      if (fs.lstatSync(bindingFile).isFile() && fs.lstatSync(bindingFile).nlink === 1) {
        fs.chmodSync(bindingFile, 0o644)
        await refused(opts, 'binding-file')
        fs.chmodSync(bindingFile, 0o600)
        const preflight = () => sup.preflight(options({ ...opts, git: '/usr/bin/git' }))
        if (process.platform === 'darwin') assert.equal(preflight().token, bindingFile)
        else assert.throws(preflight, { reason: 'filesystem-preflight' })
        const access = fs.accessSync
        try {
          fs.accessSync = (file, ...args) => {
            if (file === '/usr/bin/sandbox-exec') throw Error('unavailable')
            return access(file, ...args)
          }
          await refused(opts, 'filesystem-preflight')
        } finally { fs.accessSync = access }
        const h = harness(opts)
        fs.chmodSync(bindingFile, 0o644)
        assert.equal(await h.s.check(), 'not-bound')
        assert.equal(h.calls.length, 0)
      } else await refused(opts, 'binding-file')
    } finally { fs.unlinkSync(bindingFile) }
  }
})

test('crew settings protect upgrades, backup copies and the whole Engine home from writes', () => {
  const fleetHome = join(root, 'Fixture Dogfood', 'Fleet')
  const token = join(fleetHome, 'bindings', 'cl_fixture.token')
  const settings = sup.hostSettings({ fleetHome, hostDir: t.host, worktree: t.fm, token, locks: t.locks })
  const files = settings.sandbox.filesystem
  for (const p of [join(fleetHome, 'upgrade', 'batch', 'store.backup'),
    join(fleetHome, 'backups', 'copy'), join(dirname(fleetHome), 'backups', 'before', 'fleet.sqlite')]) {
    assert.equal(sandboxReads(settings, p), false)
    for (const tool of ['Read','Edit']) assert.ok(ruled(settings, tool, p))
    assert.ok(files.denyWrite.some(d => p.startsWith(d + '/')))
  }
  assert.ok(files.denyWrite.includes(fleetHome))
  assert.deepEqual(files.allowRead, [token])
  assert.equal(sandboxReads(settings, token), true)
})

test('hosted filesystem guard covers the actual supervised child and its helper', { skip: process.platform !== 'darwin' }, async () => {
  const hostedClaim = 'cl_isolated'
  const bindingFile = join(t.fleet, 'bindings', hostedClaim + '.token')
  const late = join(t.fleet, 'bindings', 'late.token')
  const ordinary = join(t.fm, 'ordinary.txt')
  const link = join(t.fm, 'linked-test')
  const project = join(t.fm, '.claude')
  const places = ['fleet/private/test', 'fleet/fleet.sqlite-wal', 'fleet/backups/test', 'fleet/upgrade/test',
    'host/attempts/test', 'host/thread-posts-v1-demo/pending', 'other-hosts/ship/private', 'actual-slot/sitting/test', 'mac/Library/Application Support/Marlotte Crew Locks/test',
    'repo/fm/.claude/settings.json', 'repo/fm/.claude/settings.local.json'].map(p => join(root, p))
  const h = harness({
    binary: join(__dirname, 'fakes', 'hosted-files.cjs'), bindingFile, hostedClaim,
    protectedRoots: () => [join(root, 'other-hosts'), join(root, 'actual-slot/sitting')],
    registerChild: () => true, onProcess: () => true, onVerified() {},
  })
  h.reply.receipt.caller.id = 'first-mate@' + SHIP
  try {
    for (const f of places) {
      fs.mkdirSync(dirname(f), { recursive: true, mode: 0o700 })
      fs.writeFileSync(f, '{}', { mode: 0o600, flag: 'wx' })
    }
    fs.symlinkSync(places[0], link)
    fs.writeFileSync(bindingFile, 'synthetic', { mode: 0o600 })
    assert.deepEqual(await h.s.start(), { ok: true })
    assert.equal(h.spawned[0].binary, '/usr/bin/sandbox-exec')
    fs.writeFileSync(late, 'late', { mode: 0o600 })
    assert.deepEqual(await h.s.send('check'), { ok: true })
    const event = await h.wait(e => e.kind === 'assistant' || e.kind === 'ended')
    assert.equal(event.kind, 'assistant', event.detail)
    assert.equal(event.blocks[0].text, 'Both checks passed')
    assert.equal(fs.readFileSync(ordinary, 'utf8'), 'xx')
    for (const f of places) assert.equal(fs.readFileSync(f, 'utf8'), '{}')
  } finally {
    await h.s.stop()
    for (const f of [...places, link, bindingFile, late, ordinary]) fs.rmSync(f, { force: true })
    for (const d of [project, join(t.host, 'attempts'), join(t.host, 'thread-posts-v1-demo')]) if (fs.existsSync(d)) fs.rmdirSync(d)
  }
})

test('stable crew storage refuses worktrees from another checkout and aliased worktrees', () => {
  const { checkTree } = require('../crew-state.cjs')
  const other = join(root, 'other-repository')
  fs.mkdirSync(other)
  git(other, 'init', '-q', '-b', 'main')
  const alias = join(root, 'alias-fm')
  fs.symlinkSync(t.fm, alias)
  checkTree('/usr/bin/git', t.main, t.fm)
  const duplicate = join(root, 'copied-role')
  fs.mkdirSync(duplicate)
  fs.copyFileSync(join(t.fm, '.git'), join(duplicate, '.git'))
  assert.throws(() => checkTree('/usr/bin/git', t.main, duplicate))
  fs.unlinkSync(join(duplicate, '.git'))
  fs.symlinkSync(join(t.fm, '.git'), join(duplicate, '.git'))
  assert.throws(() => checkTree('/usr/bin/git', t.main, duplicate))
  assert.throws(() => checkTree('/usr/bin/git', other, t.fm))
  assert.throws(() => checkTree('/usr/bin/git', t.main, t.main))
  assert.throws(() => checkTree('/usr/bin/git', t.main, alias))
})

test('offline pipe failure still registers the child without opening its protocol', { skip: process.platform !== 'darwin' }, async () => {
  const hostedClaim = 'cl_offline'
  const bindingFile = join(t.fleet, 'bindings', hostedClaim + '.token')
  const si = standIn({ exits: false })
  const registered = []
  const h = harness({
    bindingFile, hostedClaim, offline: { bind() { throw Error('Stopped') } },
    registerChild(pid) { registered.push(pid); return true },
    spawn() { return Object.assign(si.fake(), { stdio: [] }) },
  })
  fs.writeFileSync(bindingFile, 'synthetic', { mode: 0o600, flag: 'wx' })
  try {
    assert.deepEqual(await h.s.start(), { refused: 'hosting-unavailable' })
    assert.deepEqual(registered, [si.stand.pid])
    assert.deepEqual(h.turns(), [])
    si.child.emit('exit', 0, null)
    si.child.emit('close')
    await ended(h)
  } finally { fs.unlinkSync(bindingFile) }
})

for (const fault of ['malformed', 'duplicate']) test('draft capture hides split markers and refuses terminal fault / ' + fault, { skip: process.platform !== 'darwin' }, async () => {
  const hostedClaim = 'cl_turns'
  const bindingFile = join(t.fleet, 'bindings', hostedClaim + '.token')
  const si = standIn({ exits: false })
  const h = harness({ bindingFile, hostedClaim, offline: { mode: 'turns' },
    registerChild: () => true, onProcess: () => true, onVerified() {}, spawn: si.fake })
  h.reply.receipt.caller.id = 'first-mate@' + SHIP
  fs.writeFileSync(bindingFile, 'synthetic', { mode: 0o600, flag: 'wx' })
  try {
    assert.deepEqual(await h.s.start(), { ok: true })
    const received = []
    const capture = () => h.s.send('draft', () => true, value => received.push(value))
    const write = (...rows) => si.child.stdout.write(rows.map(row => JSON.stringify(row) + '\n').join(''))
    const good = { type: 'result', session_id: 'one', is_error: false, subtype: 'success', result: 'private-result' }
    assert.equal((await capture()).ok, true)
    const init = { type: 'system', subtype: 'init', session_id: 'one', model: 'fixture', permissionMode: 'default',
      cwd: t.fm, sandbox_enabled: true, apiKeySource: 'none', tools: ['Read'], plugins: [], mcp_servers: [] }
    write(init, good)
    assert.deepEqual(received, [good.result])
    assert.equal((await capture()).ok, true)
    write(init,
      { type: 'assistant', message: { content: ['private-', 'marker'].map(text => ({ type: 'text', text })) } },
      ...(fault === 'duplicate' ? [good, good] : [{ ...good, is_error: undefined }]))
    write(good)
    assert.equal(h.s.state, 'refused')
    assert.deepEqual(received, fault === 'duplicate' ? [good.result, undefined] : [good.result])
    assert.doesNotMatch(JSON.stringify(h.events), /private-|marker/)
  } finally {
    si.child?.emit('exit', 0, null)
    si.child?.emit('close')
    fs.unlinkSync(bindingFile)
  }
})

for (const action of ['send', 'allow']) {
  test('a roster check started before ' + action + ' cannot authorize it after release', async () => {
    const h = harness({ recheck: 60000 })
    if (action === 'allow') {
      await started(h, 'hold')
      await h.wait(e => e.kind === 'permission' && e.id === 'req-fake-2')
    } else {
      await started(h, 'quiet')
      await h.wait(e => e.kind === 'result')
    }
    const old = Promise.withResolvers(), entered = Promise.withResolvers()
    h.reply = () => { entered.resolve(); return old.promise }
    const background = h.s.check()
    await entered.promise
    h.reply = refusal('binding_ended')
    const calls = h.calls.length
    const attempt = action === 'allow'
      ? h.s.answer('req-fake-1', 'allow') : h.s.send('private follow-up', () => true)
    old.resolve(bound())
    assert.equal(await background, 'bound')
    assert.equal((await attempt).refused, 'identity')
    assert.equal(h.calls.length, calls + 1)
    assert.equal(h.s.identity, 'given-away')
    assert.equal(h.turns().length, 1)
    if (action === 'allow') {
      await ended(h)
      assert.deepEqual(h.s.pending, [])
    } else await h.s.stop()
  })
}

test('hosted verification pins the role registration and rejects ambiguous identities', async () => {
  let verified = 0
  function setupRole() {
    const h = harness({onVerified() { verified++ }})
    h.reply.receipt.caller.id = 'first-mate@' + SHIP
    return h
  }
  for (const problem of ['kind','missing','ambiguous','alias','epoch']) {
    const h = setupRole()
    const row = h.reply.result.roles[0]
    if (problem === 'kind') row.role.kind = 'agent'
    if (problem === 'missing') delete row.role.id
    if (problem === 'ambiguous') h.reply.result.roles.push({...row, name:'other', holder:undefined})
    if (problem === 'alias') h.reply.result.roles.push({...row, name:'other', role:{kind:'role',id:'cr_other'}})
    if (problem === 'epoch') row.holder.epoch = h.reply.receipt.caller.epoch = 0
    assert.equal(await h.s.check(), 'not-bound', problem)
  }
  assert.equal(verified,0)
  const h = setupRole(), row = h.reply.result.roles[0]
  assert.equal(await h.s.check(), 'bound')
  assert.equal(h.s.matchesHolder(row.holder,row.role.id),true)
  assert.equal(h.s.matchesHolder(row.holder,'cr_other'),false)
  assert.equal(h.s.matchesHolder(row.holder),false)
  row.role.id = 'cr_other'
  assert.equal(await h.s.recheck(),'given-away')
  assert.equal(verified,1)
})

test('hosted resume verifies the saved registration before exposing the conversation to spawn', {skip:process.platform!=='darwin'}, async () => {
  const hostedClaim = 'cl_resumecheck', resume = '00000000-0000-4000-8000-0000000000f1'
  const bindingFile = join(t.fleet,'bindings',hostedClaim+'.token')
  fs.writeFileSync(bindingFile,'synthetic',{mode:0o600,flag:'wx'})
  try {
    for(const mode of ['replacement','legacy','moved','owner','ambiguous','epoch','unreachable','stop','refused','file-change','same']){
      let launches = 0, activations = 0
      const h = harness({ hostedClaim, bindingFile, offline:{mode:'turns'},
        expectedRoleId: mode==='legacy' ? undefined : 'cr_fm',
        expectedBinding:{binding:'bd_fm1',epoch:1},
        onVerified(){activations++},registerChild:()=>true,onProcess:()=>true,
        resumeCurrent:(id,holder)=>id==='cr_fm' && holder.binding==='bd_fm1' && mode!=='refused',
        spawn(binary,argv){launches++;assert.ok(argv.includes(resume));throw Error('stop at spawn')}
      })
      const reply=h.reply, row=reply.result.roles[0]
      reply.receipt.caller.id='first-mate@'+SHIP
      if(mode==='replacement')row.role.id='cr_other'
      if(mode==='moved')row.holder.binding='bd_other'
      if(mode==='owner')reply.receipt.caller.authenticated=true
      if(mode==='ambiguous')reply.result.roles.push({...row})
      if(mode==='epoch')row.holder.epoch=reply.receipt.caller.epoch=2
      if(mode==='unreachable')h.reply=Error('offline')
      if(mode==='file-change')h.reply=()=>{
        fs.writeFileSync(bindingFile+'.replacement','replacement',{flag:'wx',mode:0o600})
        fs.renameSync(bindingFile+'.replacement',bindingFile)
        return reply
      }
      const wait=Promise.withResolvers()
      if(mode==='stop')h.reply=()=>wait.promise
      const pending=h.s.start({resume})
      if(mode==='stop'){
        assert.deepEqual(h.s.start({resume}),{refused:'busy'})
        await h.s.stop()
        wait.resolve(reply)
      }
      const out=await pending
      const allowed=mode==='legacy'||mode==='same'
      assert.equal(out.refused,allowed||mode==='file-change'?'spawn':'identity',mode)
      assert.equal(launches,allowed?1:0,mode)
      assert.equal(activations,0)
      assert.equal(h.calls.length,1)
      assert.equal(h.s.identity,null)
      assert.ok(!fs.existsSync(t.lock))
    }
  } finally {fs.unlinkSync(bindingFile)}
})

// Use only the disabled connector's parser with a synthetic launch plan.
// The child reads to EOF before replying, so this also exercises stdin close.
for (const scenario of ['clean','late','partial','stderr','exit','hang','silent','held-pipe','late-identity','lost-role','route','stop-during-probe','no-receiver']) {
  test('single-use private answer / '+scenario,{skip:process.platform!=='darwin',timeout:9000},async()=>{
    const hostedClaim='cl_single'
    const bindingFile=join(t.fleet,'bindings',hostedClaim+'.token')
    fs.writeFileSync(bindingFile,'synthetic',{mode:0o600,flag:'wx'})
    const received=[],events=[]
    const connector={...require('../claude-connector.cjs').connector,session:require('../text-connector.cjs').connector.session}
    let launched,exited=false,finalChecks=0,worker,lateRead=false,activationsAfterExit=0
    const pending=Promise.withResolvers(), entered=Promise.withResolvers(), done=Promise.withResolvers()
    const opts=options({connector,hostedClaim,bindingFile,offline:{mode:'turns'},grace:350,
      registerChild:()=>true,onProcess:event=>{
        if(event==='exit'){
          exited=true
          if(scenario==='late-identity')pending.resolve()
        }
        return true
      },
      onVerified(){if(exited)activationsAfterExit++},
      verify:async()=>{
        const reply=bound()
        reply.receipt.caller.id='first-mate@'+SHIP
        if(lateRead && !exited)await pending.promise
        else if(exited){
          finalChecks++
          if(scenario==='lost-role')reply.result.roles[0].role.id='cr_replacement'
          if(scenario==='stop-during-probe'){entered.resolve();await pending.promise}
        }
        return reply
      },
      onEvent:e=>{events.push(e);if(e.kind==='ended')done.resolve(e)},
      spawn(){
        const body=`
          const session_id='one',text='private-answer'
          process.stdin.resume()
          process.stdin.once('end',()=>{
            if(process.argv[1]==='silent'){setInterval(()=>{},500);return}
            if(process.argv[1]==='held-pipe'){
              const descendant=require('node:child_process').spawn(process.execPath,['-e','setTimeout(()=>{},800)'],
                {detached:true,stdio:['ignore',1,'ignore']})
              descendant.unref()
            }
            const write=x=>process.stdout.write(JSON.stringify({...x,session_id})+'\\n')
            write({type:'system',subtype:'init',model:'fixture',permissionMode:'default',
              cwd:process.cwd(),apiKeySource:'none',tools:[],plugins:[],mcp_servers:[]})
            write({type:'assistant',message:{content:[{type:'text',text}]}})
            write({type:'result',subtype:'success',is_error:false,result:text})
            const mode=process.argv[1]
            if(mode==='hang')setInterval(()=>{},500)
            else setTimeout(()=>{
              if(mode==='late')write({type:'other'})
              if(mode==='partial')process.stdout.write('{')
              if(mode==='stderr')process.stderr.write(text)
              if(mode==='exit')process.exitCode=1
            },40)
          })
        `
        worker=spawn(process.execPath,['-e',body,scenario],{cwd:t.fm,env:{},detached:true,stdio:'pipe'})
        launched=worker.pid
        live.push(launched)
        return worker
      }})
    const s=require('../crew-supervisor.cjs').supervisor(opts)
    try {
      assert.deepEqual(await s.start(),{ok:true})
      const current=()=>scenario!=='route'||!exited
      assert.deepEqual(await s.send('one',current),{refused:'connector'})
      if(scenario==='no-receiver'){await s.stop();return}
      const outcome=await s.send('one',current,value=>received.push({value,exited}))
      assert.equal(outcome.ok,true)
      if(scenario==='late-identity'){
        lateRead=true
        await s.recheck()
      }
      if(scenario==='stop-during-probe'){
        await entered.promise
        const stopping=s.stop()
        pending.resolve()
        await stopping
      }
      const end=await done.promise
      assert.equal(activationsAfterExit,0)
      const accepted=scenario==='clean'||scenario==='late-identity'
      assert.deepEqual(received,[{value:accepted?'private-answer':undefined,exited:true}])
      assert.equal(events.filter(e=>e.kind==='result').length,accepted?1:0)
      assert.doesNotMatch(JSON.stringify(events),/private-answer/)
      assert.equal(end.outcome,accepted?undefined:'unknown')
      if(accepted)assert.equal(finalChecks,1)
      if(scenario==='held-pipe')assert.equal(end.may_still_be_running,true)
      if(scenario==='stderr')assert.equal(end.detail,undefined)
    } finally {
      pending.resolve()
      await s.stop()
      fs.unlinkSync(bindingFile)
    }
  })
}
