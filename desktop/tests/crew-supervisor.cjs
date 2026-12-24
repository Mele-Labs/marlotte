'use strict'
// node --test desktop/tests/crew-supervisor.cjs. The shared supervisor with a
// second connector that is not Claude's: a JSON-RPC wire where the host
// speaks first, against fakes/fake-rpc-agent.cjs. It proves the connector
// interface carries a host-initiated handshake, an approval request, a
// declined request, a refused init and the bounded stop, with the same locks
// and host-written files, for a role other than First mate. Everything is
// made under a fresh folder in TMPDIR; no real CLI, provider or home.
const engineRoles = require('./fakes/roles.cjs')
const { test, before, after, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const { join, isAbsolute } = require('node:path')
const { execFileSync, spawn } = require('node:child_process')
const crew = require('../crew-supervisor.cjs')

const FAKE = join(__dirname, 'fakes', 'fake-rpc-agent.cjs')
const GRACE = 200
const SHIP = 'marlotte-test'
const ROLE = 'architecture'
let root, t
const git = (cwd, ...args) => execFileSync('/usr/bin/git', args, { cwd, stdio: 'ignore',
  env: { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } })

before(() => {
  root = fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), 'crew-sup-')))
  const dir = (...p) => { const d = join(root, ...p); fs.mkdirSync(d, { recursive: true }); return d }
  t = { main: dir('repo', 'main'), wt: join(root, 'repo', 'arch'), fleet: dir('fleet'), home: dir('home'), tmp: dir('tmp'), mac: dir('mac') }
  t.host = dir('host')
  fs.chmodSync(t.host, 0o700)
  t.locks = join(t.mac, 'Library', 'Application Support', 'Marlotte Crew Locks')
  fs.mkdirSync(join(t.fleet, 'bindings'), { mode: 0o700 })
  t.binding = join(t.fleet, 'bindings', 'cl-arch1.token')
  fs.writeFileSync(t.binding, 'synthetic-token\n', { mode: 0o600 })
  git(t.main, 'init', '-q', '-b', 'main')
  git(t.main, '-c', 'user.name=a', '-c', 'user.email=a', 'commit', '-q', '--allow-empty', '-m', 'empty')
  git(t.main, 'worktree', 'add', '-q', '-b', 'architecture', t.wt)
  t.crew = dir('repo', 'main', '.marlotte', 'crew')
  fs.chmodSync(t.crew, 0o700)
  fs.mkdirSync(join(t.wt, '.marlotte'))
  fs.symlinkSync(t.crew, join(t.wt, '.marlotte', 'crew'))
  t.env = { HOME: t.home, USER: 'u', LOGNAME: 'u', LANG: 'en_US.UTF-8', TMPDIR: t.tmp, PATH: '/nowhere/bin', OPENAI_API_KEY: 'sk-synthetic' }
  t.path = `${require('node:path').dirname(process.execPath)}:/usr/bin:/bin`
})
const live = []
afterEach(() => {
  for (const pid of live.splice(0)) try { process.kill(-pid, 'SIGKILL') } catch { /* gone */ }
  for (const n of fs.readdirSync(t.host)) fs.rmSync(join(t.host, n), { force: true })
  fs.rmSync(t.locks, { recursive: true, force: true })
})
after(() => fs.rmSync(root, { recursive: true, force: true }))

function bound() {
  return { ok: true,
    result: engineRoles.roles([{ role: { kind: 'role', id: 'cr_ar', title: 'Architecture' }, ship: SHIP, name: ROLE,
      holder: { binding: 'bd_ar1', epoch: 1, provider: 'p', harness: 'h', label: 'this host', since: '2026-12-21T00:00:00Z' }, claims: [] }]),
    receipt: { id: 'rc_1', op: 'crew.roles', v: 1, caller: { kind: 'agent', id: ROLE, via: 'socket', binding: 'bd_ar1', epoch: 1 },
      at: '2026-12-21T00:00:00Z', outcome: 'ok' } }
}

// The second connector: a JSON-RPC session where the host speaks first, and
// nothing is accepted until the agent's initialize reply is valid.
function rpcSession() {
  let ready = false, refused, n = 0, buf = ''
  const open = new Set()
  const line = x => JSON.stringify(x) + '\n'
  const guard = () => (refused ? { refused } : ready ? undefined : { refused: 'init' })
  return {
    get refused() { return refused },
    get pending() { return [...open] },
    open: () => [line({ id: 0, method: 'initialize', params: { clientInfo: { name: 'host' } } })],
    push(chunk) {
      buf += chunk
      const out = []
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1)
        if (m.id === 0 && m.result) {
          if (!String(m.result.userAgent).startsWith('fake-rpc/')) { refused = 'init'; out.push({ kind: 'refused', reason: 'init' }); break }
          ready = true
          out.push({ kind: 'init' }, { kind: 'write', line: line({ method: 'initialized' }) })
        } else if (m.method === 'item/approval') { open.add(m.id); out.push({ kind: 'permission', id: m.id, tool: m.params.command }) }
        else if (m.method && m.id !== undefined) out.push({ kind: 'declined', id: m.id })
        else if (m.method === 'turn/completed') out.push({ kind: 'result', params: m.params })
      }
      return out
    },
    send: text => guard() ?? { line: line({ id: ++n, method: 'turn/start', params: { text } }) },
    answer(id, behavior) {
      if (guard()) return guard()
      if (!open.delete(id)) return { refused: 'stale' }
      return { line: line({ id, result: { decision: behavior === 'allow' ? 'accept' : 'decline' } }) }
    },
    decline: id => line({ id, error: { code: -32601, message: 'not served' } }),
    interrupt: () => guard() ?? { line: line({ method: 'turn/interrupt' }) },
    expire() { const ids = [...open]; open.clear(); return ids },
  }
}
const rpc = {
  plan: (o, ctx) => ({
    argv: ['normal'].map(m => o.mode ?? m),
    env: { RPC_HOME: ctx.hostDir },
    files: [{ name: 'config.toml', text: `token = "${ctx.token}"\n` }],
  }),
  session: rpcSession,
}

function options(extra = {}) {
  return { connector: rpc, binary: FAKE, path: t.path, role: ROLE, hostDir: t.host, worktree: t.wt, fleetHome: t.fleet, mac: t.mac,
    env: t.env, git: '/usr/bin/git', grace: GRACE, bindingFile: t.binding, ship: SHIP, verify: async () => bound(), ...extra }
}
function harness(extra = {}) {
  const events = [], spawned = [], written = []
  const s = crew.supervisor(options({
    onEvent: e => events.push(e),
    spawn: (binary, argv, opts) => {
      spawned.push({ binary, argv, opts })
      const c = spawn(binary, argv, opts)
      if (c.pid) live.push(c.pid)
      const write = c.stdin.write.bind(c.stdin)
      c.stdin.write = (chunk, ...rest) => { written.push(JSON.parse(String(chunk))); return write(chunk, ...rest) }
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
  return { s, events, spawned, written, wait }
}
const gone = pid => { try { process.kill(-pid, 0); return false } catch (e) { return e.code === 'ESRCH' } }

test('a second connector is planned: its argv and env beside the host\'s, and its file named for the role', () => {
  const plan = crew.preflight(options())
  assert.deepEqual(plan.argv, ['normal'])
  assert.equal(plan.env.RPC_HOME, t.host)
  assert.equal(plan.env.MARLOTTE_FLEET_HOME, t.fleet)
  assert.equal(plan.env.PATH, t.path)
  assert.equal(plan.env.MARLOTTE_BINDING_FILE, t.binding)
  assert.equal('OPENAI_API_KEY' in plan.env, false)
  assert.equal(Object.keys(plan.env).some(k => /CLAUDE/.test(k)), false)
  assert.deepEqual(plan.files, [{ name: 'config.toml', file: join(t.host, `${ROLE}.config.toml`), text: `token = "${t.binding}"\n` }])
  assert.equal(plan.lock, join(t.host, `${ROLE}.lock`))
})

test('the plan context is real paths and a host-folder file namer', () => {
  let seen
  crew.preflight(options({ connector: { session: rpcSession, plan: (o, ctx) => { seen = ctx; return { argv: [] } } } }))
  for (const k of ['fleetHome', 'token', 'hostDir', 'worktree', 'locks']) assert.ok(isAbsolute(seen[k]), k)
  assert.equal(seen.file('x.json'), join(t.host, `${ROLE}.x.json`))
})

test('a missing or malformed connector, or a plan it cannot vouch for, is refused before anything is written', () => {
  const plan = spec => ({ session: rpcSession, plan: () => spec })
  const bad = [
    undefined, {}, { plan: () => ({ argv: [] }) }, { session: rpcSession },
    plan(undefined), plan({}), plan({ argv: ['a', 1] }), plan({ argv: ['a\0b'] }),
    plan({ argv: [], env: { lower: 'x' } }), plan({ argv: [], env: { A: 1 } }),
    // The host's own names are never the connector's to set.
    ...['PATH', 'HOME', 'MARLOTTE_FLEET_HOME', 'MARLOTTE_BINDING_FILE', 'ARMADA_DRONE'].map(k => plan({ argv: [], env: { [k]: '/elsewhere' } })),
    plan({ argv: [], files: [{ name: '../x.toml', text: '' }] }), plan({ argv: [], files: [{ name: 'x.lock', text: '' }] }),
    plan({ argv: [], files: [{ name: 'x.toml', text: 1 }] }), plan({ argv: [], files: [{ name: 'x.json', text: '' }, { name: 'x.json', text: '' }] }),
    { session: rpcSession, plan: () => { throw new TypeError('bug') } },
  ]
  for (const connector of bad) {
    assert.throws(() => crew.preflight(options({ connector })), e => e instanceof crew.Refused && e.reason === 'connector', JSON.stringify(connector))
  }
  // The connector's own refusal passes through as it is.
  const own = { session: rpcSession, plan: () => { throw new crew.Refused('login') } }
  assert.throws(() => crew.preflight(options({ connector: own })), e => e.reason === 'login')
  const h = harness({ connector: plan({ argv: [1] }) })
  assert.deepEqual(h.s.start(), { refused: 'connector' })
  assert.equal(h.spawned.length, 0)
  assert.deepEqual(fs.readdirSync(t.host), [])
})

test('a session without the interface is refused after the locks, which are released', () => {
  const h = harness({ connector: { plan: rpc.plan, session: () => ({ push: () => [] }) } })
  assert.deepEqual(h.s.start(), { refused: 'connector' })
  assert.equal(h.spawned.length, 0)
  assert.deepEqual(fs.readdirSync(t.host).filter(n => n.endsWith('.lock')), [])
})

test('the host speaks first, a card is answered on the agent\'s wire, and the stop ends it', async () => {
  const h = harness()
  assert.deepEqual(h.s.start(), { ok: true })
  const file = join(t.host, `${ROLE}.config.toml`)
  assert.equal(fs.lstatSync(file).mode & 0o777, 0o400)
  assert.equal(fs.readFileSync(file, 'utf8'), `token = "${t.binding}"\n`)
  assert.equal(h.spawned[0].binary, FAKE)
  assert.deepEqual(h.spawned[0].argv, ['normal'])
  await h.wait(e => e.kind === 'init')
  // initialize went out with no owner turn; initialized answered the reply.
  assert.deepEqual(h.written.map(m => m.method), ['initialize', 'initialized'])
  // The write event is the agent's, never the host's.
  assert.equal(h.events.some(e => e.kind === 'write'), false)
  assert.deepEqual(await h.s.send('please approve ls'), { ok: true })
  const card = await h.wait(e => e.kind === 'permission')
  assert.equal(card.id, 'ap1')
  assert.equal(h.s.state, 'waiting-on-owner')
  assert.deepEqual(h.s.pending, ['ap1'])
  assert.deepEqual(await h.s.answer('ap1', 'allow'), { ok: true })
  const result = await h.wait(e => e.kind === 'result')
  assert.deepEqual(result.params, { decision: 'accept' })
  assert.equal(h.written.at(-1).result.decision, 'accept')
  assert.equal(h.s.state, 'idle')
  const pid = h.s.pid
  const ended = await h.s.stop()
  assert.equal(ended.how, 'interrupt')
  assert.equal(ended.may_still_be_running, false)
  assert.ok(gone(pid))
  assert.deepEqual(fs.readdirSync(t.host).filter(n => n.endsWith('.lock')), [])
  assert.deepEqual(fs.readdirSync(t.locks), [])
})

test('until the agent answers its initialize, an owner turn is refused and nothing is sent for it', async () => {
  const h = harness({ mode: 'mute' })
  assert.deepEqual(h.s.start(), { ok: true })
  await h.wait(e => e.kind === 'state' && e.state === 'idle')
  assert.deepEqual(await h.s.send('too early'), { refused: 'init' })
  assert.deepEqual(h.written.map(m => m.method), ['initialize'])
  assert.equal(h.s.state, 'idle')
  await h.s.stop()
})

test('a request the host does not serve is declined on the agent\'s wire', async () => {
  const h = harness()
  h.s.start()
  await h.wait(e => e.kind === 'init')
  await h.s.send('unserved please')
  const result = await h.wait(e => e.kind === 'result')
  assert.deepEqual(result.params, { error: -32601 })
  assert.ok(h.written.some(m => m.id === 'un1' && m.error))
  await h.s.stop()
})

test('a refused init kills the child at once and keeps no lock', async () => {
  const h = harness({ mode: 'bad-init' })
  assert.deepEqual(h.s.start(), { ok: true })
  const ended = await h.wait(e => e.kind === 'ended')
  assert.equal(ended.how, 'refused')
  assert.equal(ended.reason, 'init')
  assert.equal(h.s.state, 'refused')
  assert.deepEqual(h.written.map(m => m.method), ['initialize'])
  assert.deepEqual(fs.readdirSync(t.host).filter(n => n.endsWith('.lock')), [])
})

test('the bounded stop reaches SIGKILL for an agent that ignores the rest', async () => {
  const h = harness({ mode: 'stubborn' })
  h.s.start()
  await h.wait(e => e.kind === 'init')
  const pid = h.s.pid
  const t0 = Date.now()
  const ended = await h.s.stop()
  assert.equal(ended.how, 'sigkill')
  assert.ok(Date.now() - t0 < GRACE * 6)
  assert.ok(gone(pid))
  assert.equal(h.written.at(-1).method, 'turn/interrupt')
})

test('the shared supervisor names no agent, and the Claude connector writes no file itself', () => {
  const core = fs.readFileSync(join(__dirname, '..', 'crew-supervisor.cjs'), 'utf8')
  assert.deepEqual(core.match(/claude|stream-json/gi), null)
  const connector = fs.readFileSync(join(__dirname, '..', 'claude-connector.cjs'), 'utf8')
  assert.equal(/require\('node:fs'\)|\bfs\./.test(connector), false)
  assert.equal(/\b(writeFile|appendFile|createWriteStream|copyFile|symlink|rename|unlink|rm|mkdir|open)\w*\(/.test(connector), false)
})

test('a connector\'s check stages run in their places, each refusal its own, and a faulty stage is a connector fault', () => {
  const calls = []
  const staged = (extra = {}) => ({ session: rpcSession,
    checkOptions: o => calls.push(['options', o.role]),
    checkProject: worktree => calls.push(['project', worktree]),
    checkProfile: o => calls.push(['profile', o.role]),
    plan: () => { calls.push(['plan']); return { argv: [] } }, ...extra })
  crew.preflight(options({ connector: staged() }))
  assert.deepEqual(calls, [['options', ROLE], ['project', t.wt], ['profile', ROLE], ['plan']])
  const refuse = r => () => { throw new crew.Refused(r) }
  const reason = o => { try { crew.preflight(o); return 'none' } catch (error) { return error.reason } }
  // Its own reason, before the Engine home, the crew link and the host folder.
  assert.equal(reason(options({ connector: staged({ checkOptions: refuse('own') }), fleetHome: join(root, 'none') })), 'own')
  assert.equal(reason(options({ connector: staged({ checkProject: refuse('own') }), hostDir: join(root, 'none') })), 'own')
  assert.equal(reason(options({ connector: staged({ checkProfile: refuse('own') }), hostDir: join(root, 'none') })), 'own')
  // After the role, the primary check and the crew link.
  assert.equal(reason(options({ connector: staged({ checkOptions: refuse('own') }), role: 'Bad' })), 'role')
  assert.equal(reason(options({ connector: staged({ checkProject: refuse('own') }), worktree: t.main })), 'primary')
  for (const fault of [{ checkOptions: 'yes' }, { checkProject: () => { throw new TypeError('x') } }, { checkProfile: () => { throw new Error('x') } }])
    assert.equal(reason(options({ connector: staged(fault) })), 'connector')
  // Stages are optional.
  assert.equal(reason(options({ connector: { session: rpcSession, plan: () => ({ argv: [] }) } })), 'none')
})

test('resume goes through the connector: refused without checkResume, checked in its place, and handed to the session', async () => {
  const reason = o => { try { crew.preflight(o); return 'none' } catch (error) { return error.reason } }
  // A connector that can't resume refuses any resume, before the worktree.
  assert.equal(reason(options({ resume: 'thread-1' })), 'resume')
  assert.equal(reason(options({ resume: 'thread-1', worktree: t.main })), 'resume')
  assert.equal(reason(options({ resume: 'thread-1', verify: undefined })), 'verify')
  let opened
  const resumable = { ...rpc, checkResume: id => crew.need(/^thread-\d+$/.test(id), 'resume'),
    session: arg => { opened = arg; return rpcSession() } }
  assert.equal(reason(options({ connector: resumable, resume: 'other' })), 'resume')
  assert.equal(reason(options({ connector: resumable, resume: 'thread-1' })), 'none')
  const h = harness({ connector: resumable })
  assert.deepEqual(h.s.start({ resume: 'bad' }), { refused: 'resume' })
  assert.equal(h.spawned.length, 0)
  assert.deepEqual(h.s.start({ resume: 'thread-7' }), { ok: true })
  assert.deepEqual(opened, { resume: 'thread-7' })
  await h.wait(e => e.kind === 'state' && e.state === 'idle')
  await h.s.stop()
})
