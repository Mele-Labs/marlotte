'use strict'
// node --test desktop/tests/first-mate-supervisor.cjs. Runs the supervisor
// against fake-claude.cjs, which replays the synthetic fixtures. Everything it
// touches is made under a fresh folder in TMPDIR: a repository with a First
// mate worktree, a profile folder, an Engine home, a synthetic HOME and a
// stand-in for this Mac's own Engine home. No real CLI, provider or home.
const { test, before, after, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const { join, dirname } = require('node:path')
const { execFileSync, spawn } = require('node:child_process')
const sup = require('../first-mate-supervisor.cjs')

const CANARY = 'CANARY-fm-5e1d'
const FAKE = join(__dirname, 'fake-claude.cjs')
const GRACE = 200
// Spelled out here, not imported, so a change to the module shows up as a diff.
const ARGV = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
  '--include-partial-messages', '--permission-mode', 'default', '--permission-prompt-tool', 'stdio',
  '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}']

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
})
// A failed assertion must not leave a child behind to hold the runner open.
const live = []
afterEach(() => {
  for (const pid of live.splice(0)) try { process.kill(-pid, 'SIGKILL') } catch { /* gone */ }
})
after(() => fs.rmSync(root, { recursive: true, force: true }))

function options(extra = {}) {
  return { binary: FAKE, path: t.path, profile: t.profile, worktree: t.fm, fleetHome: t.fleet, mac: t.mac,
    env: t.env, grace: GRACE, ...extra }
}
function harness(extra = {}) {
  const events = [], spawned = []
  const s = sup.supervisor(options({
    onEvent: e => events.push(e),
    spawn: (binary, argv, opts) => {
      spawned.push({ binary, argv, opts })
      const c = spawn(binary, argv, opts)
      if (c.pid) live.push(c.pid)
      return c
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
  return { s, events, spawned, wait, states }
}
const gone = pid => { try { process.kill(-pid, 0); return false } catch (e) { return e.code === 'ESRCH' } }
const ended = h => h.wait(e => e.kind === 'ended')
async function started(h, scenario) {
  assert.deepEqual(h.s.start(), { ok: true })
  await h.wait(e => e.kind === 'state' && e.state === 'ready')
  assert.deepEqual(h.s.send('scenario ' + scenario), { ok: true })
}

test('the child gets exactly the argv, cwd and environment from the allowlist', async () => {
  const h = harness()
  await started(h, 'env')
  const said = await h.wait(e => e.kind === 'assistant')
  const expected = {
    HOME: t.home, USER: 'fm-user', LOGNAME: 'fm-user', LANG: 'en_US.UTF-8', TMPDIR: t.tmp, SSH_AUTH_SOCK: join(t.tmp, 'agent.sock'),
    PATH: t.path, CLAUDE_CONFIG_DIR: t.profile, MARLOTTE_FLEET_HOME: t.fleet, ARMADA_DRONE: '1',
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
  assert.deepEqual(plan.env, { HOME: t.home, PATH: t.path, CLAUDE_CONFIG_DIR: t.profile, MARLOTTE_FLEET_HOME: t.fleet, ARMADA_DRONE: '1' })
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
    assert.deepEqual(h.s.answer('req-example-3', 'allow'), { refused: 'session' })
    assert.deepEqual(h.s.send('more'), { refused: 'state' })
  }
})

test('a permission goes out as a card and its one answer goes back', async () => {
  const h = harness()
  await started(h, 'turn')
  const card = await h.wait(e => e.kind === 'permission')
  assert.equal(card.id, 'req-example-1')
  assert.equal(h.s.state, 'waiting-for-you')
  assert.deepEqual(h.s.pending, ['req-example-1'])
  assert.deepEqual(h.s.answer('req-example-1', 'always'), { refused: 'behavior' })
  assert.deepEqual(h.s.answer('req-never-asked', 'allow'), { refused: 'unknown' })
  assert.deepEqual(h.s.answer('req-example-1', 'allow'), { ok: true })
  assert.equal(h.s.state, 'working')
  assert.deepEqual(h.s.answer('req-example-1', 'allow'), { refused: 'answered' })
  await h.wait(e => e.kind === 'result')
  assert.equal(h.s.state, 'ready')
  assert.deepEqual(h.states(), ['starting', 'ready', 'working', 'waiting-for-you', 'working', 'ready'])
  // A second turn.
  assert.deepEqual(h.s.send('next'), { ok: true })
  assert.deepEqual(h.s.send('too soon'), { refused: 'state' })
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
  assert.deepEqual(h.s.answer('req-fake-1', 'allow'), { refused: 'stale' })
  assert.deepEqual(h.s.answer('req-fake-2', 'deny'), { refused: 'stale' })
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
  assert.deepEqual(h.s.answer('req-fake-1', 'allow'), { refused: 'stale' })
  assert.deepEqual(h.s.send('hello'), { refused: 'state' })
})

test('stopping with a request pending makes it stale', async () => {
  const h = harness()
  await started(h, 'hold')
  await h.wait(e => e.kind === 'permission' && e.id === 'req-fake-2')
  const stopping = h.s.stop()
  assert.equal(h.s.state, 'stopping')
  assert.deepEqual(h.s.answer('req-fake-1', 'allow'), { refused: 'stale' })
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

test('nothing is written to disk and no secret reaches an event', async () => {
  const snapshot = () => {
    const out = {}
    const walk = d => {
      for (const n of fs.readdirSync(d)) {
        const p = join(d, n), st = fs.lstatSync(p)
        out[p] = [st.size, st.mtimeMs, st.mode]
        if (st.isDirectory()) walk(p)
      }
    }
    walk(root)
    return out
  }
  const writes = []
  const names = ['writeFile', 'writeFileSync', 'appendFile', 'appendFileSync', 'createWriteStream', 'mkdir', 'mkdirSync',
    'mkdtemp', 'mkdtempSync', 'rename', 'renameSync', 'copyFile', 'copyFileSync', 'symlink', 'symlinkSync', 'truncate', 'truncateSync']
  const saved = names.map(n => [n, fs[n]])
  const before = snapshot()
  for (const n of names) fs[n] = (...a) => { writes.push(n); return saved.find(x => x[0] === n)[1](...a) }
  let h
  try {
    h = harness()
    await started(h, 'turn')
    await h.wait(e => e.kind === 'permission')
    h.s.answer('req-example-1', 'allow')
    await h.wait(e => e.kind === 'result')
    await h.s.stop()
    const c = harness()
    await started(c, 'crash')
    await ended(c)
    h.events.push(...c.events)
  } finally { for (const [n, f] of saved) fs[n] = f }
  assert.deepEqual(writes, [])
  assert.deepEqual(snapshot(), before)
  // The canary reaches the host only inside projected tool previews.
  const outside = JSON.stringify(h.events, (k, v) => k === 'preview' ? undefined : v)
  assert.equal(outside.includes(CANARY), false)
  for (const secret of Object.values(t.env).filter(v => v.includes(CANARY))) assert.equal(JSON.stringify(h.events).includes(secret), false)
  // The module itself has no write call in it.
  const source = fs.readFileSync(join(__dirname, '..', 'first-mate-supervisor.cjs'), 'utf8')
  assert.equal(/\b(writeFile|appendFile|createWriteStream|mkdir|rename|copyFile|openSync|symlink)/.test(source), false)
})

test('redact keeps one short line without secrets', () => {
  const r = sup.redact(`Error: api_key=abc123 Authorization: Bearer xyz sk-ant-0123456789 ghp_abcdefgh ${['who', 'example.invalid'].join('@')} ${t.home}/f\n\u0007 ${'a'.repeat(30)}`, t.home)
  for (const s of ['abc123', 'xyz', 'sk-ant', 'ghp_', 'example.invalid', t.home, 'aaaaaaaaaaaaaaaaaaaaaaaa', '\n', '\u0007']) assert.equal(r.includes(s), false, `${s} in ${r}`)
  assert.ok(r.startsWith('Error:'))
  assert.equal(Array.from(sup.redact('w '.repeat(500))).length, 200)
})
