'use strict'
// node --test desktop/tests/nested-sandbox.cjs. macOS only, offline.
//
// Can a harness's own tool sandbox start inside the guard that hosted-files.cjs
// puts around a hosted session? It drives the real supervisor, Claude connector
// and guard at Start and at Resume. The agent, tokens and folders are synthetic
// and temporary. No CLI, profile, Engine or network is used.
//
// This records what macOS does today. The tool sandbox does not start, so a
// failure here may mean the platform changed: qualify again before relying on it.
const engineRoles = require('./fakes/roles.cjs')
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const { join, dirname } = require('node:path')
const { execFileSync, spawnSync } = require('node:child_process')
const sup = require('../first-mate-supervisor.cjs')
const { hostedFiles } = require('../hosted-files.cjs')
const { SESSION, toolProfile, tool } = require('./fakes/fake-tool-sandbox.cjs')

const mac = { skip: process.platform !== 'darwin' }
const SHIP = 'marlotte-test', CLAIM = 'cl_nested'
// How sandbox-exec reports that the kernel refused a second sandbox.
const REFUSED = { code: 71, signal: null, stdout: '', stderr: 'sandbox-exec: sandbox_apply: Operation not permitted\n' }
const FILE = 'canary'
let t, shut, late

before(() => {
  if (mac.skip) return
  const root = fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), 'nested-sandbox-')))
  const dir = (...p) => { const d = join(root, ...p); fs.mkdirSync(d, { recursive: true, mode: 0o700 }); return d }
  t = { root, repo: dir('repo', 'main'), work: join(root, 'repo', 'role'), profile: dir('profile'), fleet: dir('pilot', 'Fleet'),
    host: dir('host'), mac: dir('mac'), home: dir('home'), tmp: dir('tmp'), sitting: dir('sitting'), outside: dir('outside') }
  dir('mac', 'Library', 'Application Support', 'Marlotte', 'Fleet')
  t.locks = join(t.mac, 'Library', 'Application Support', 'Marlotte Crew Locks')
  const git = (...args) => execFileSync('/usr/bin/git', args, { cwd: t.repo, stdio: 'ignore',
    env: { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } })
  git('init', '-q', '-b', 'main')
  git('-c', 'user.name=x', '-c', 'user.email=x', 'commit', '-q', '--allow-empty', '-m', 'empty')
  git('worktree', 'add', '-q', '-b', 'role', t.work)
  dir('repo', 'main', '.marlotte', 'crew')
  dir('repo', 'role', '.marlotte')
  fs.symlinkSync(join(t.repo, '.marlotte', 'crew'), join(t.work, '.marlotte', 'crew'))
  t.token = join(t.fleet, 'bindings', CLAIM + '.token')
  t.login = join(t.profile, FILE)
  t.elsewhere = join(t.outside, FILE)
  t.project = join(t.work, '.claude', 'settings.json')
  late = join(t.fleet, 'bindings', 'late.token')
  // Engine and host material no session may reach.
  shut = [join(t.fleet, 'owner.token'), join(t.fleet, 'fleet.sqlite'), join(t.fleet, 'private', FILE),
    join(t.fleet, 'backups', FILE), join(dirname(t.fleet), 'backups', FILE),
    join(t.fleet, 'upgrade', FILE), join(t.host, 'attempts', FILE), join(t.sitting, FILE), join(t.locks, FILE)]
  for (const f of [...shut, t.token, t.login, t.elsewhere, t.project]) {
    fs.mkdirSync(dirname(f), { recursive: true, mode: 0o700 })
    fs.writeFileSync(f, '{}', { mode: 0o600 })
  }
  t.agent = join(root, 'agent')
  fs.writeFileSync(t.agent, `#!${process.execPath}\nrequire(${JSON.stringify(join(__dirname, 'fakes', 'fake-tool-sandbox.cjs'))})` +
    `.main(${JSON.stringify([...shut, late, t.token, t.login, t.elsewhere, t.project])})\n`, { mode: 0o700 })
})
after(() => {
  if (t) fs.rmSync(t.root, { recursive: true, force: true })
})

const roles = () => ({
  ok: true,
  result: engineRoles.roles([{ role: { kind: 'role', id: 'cr_fm', title: 'First mate' }, ship: SHIP, name: 'first-mate',
    holder: { binding: 'bd_1', epoch: 1, provider: 'p', harness: 'h', label: 'x', since: '2026-12-17T00:00:00Z' }, claims: [] }]),
  receipt: { id: 'rc_1', op: 'crew.roles', v: 1, at: '2026-12-17T00:00:00Z', outcome: 'ok',
    caller: { kind: 'agent', id: 'first-mate@' + SHIP, via: 'socket', binding: 'bd_1', epoch: 1 } },
})

function supervised(offline, saved = { expectedRoleId: 'cr_fm', expectedBinding: { binding: 'bd_1', epoch: 1 },
  resumeCurrent: (id, holder) => id === 'cr_fm' && holder.binding === 'bd_1' }) {
  const events = []
  const s = sup.supervisor({
    binary: t.agent, path: '/usr/bin:/bin', role: 'first-mate', ship: SHIP, profile: t.profile, hostDir: t.host, worktree: t.work,
    fleetHome: t.fleet, mac: t.mac, bindingFile: t.token, hostedClaim: CLAIM, protectedRoots: () => [t.sitting],
    env: { HOME: t.home, TMPDIR: t.tmp, LANG: 'en_US.UTF-8' }, grace: 200, verify: async () => roles(),
    ...saved,
    registerChild: pid => Number.isSafeInteger(pid) && pid > 1, onProcess: () => true, onVerified() {},
    onEvent: e => events.push(e), ...(offline ? { offline: { mode: 'turns' } } : {}),
  })
  async function next(from, kinds) {
    for (const end = Date.now() + 10000; Date.now() < end; await new Promise(r => setTimeout(r, 10))) {
      const e = events.slice(from).find(x => kinds.includes(x.kind))
      if (e) return e
    }
    assert.fail('nothing arrived: ' + JSON.stringify(events.slice(from)))
  }
  // One start, one owner turn and what the agent found.
  async function turn(resume) {
    const from = events.length
    // The supervisor owns cleanup. Never signal a saved PID after it exits.
    try {
      assert.deepEqual(await s.start(resume ? { resume } : {}), { ok: true })
      fs.writeFileSync(late, '{}', { mode: 0o600 })
      assert.deepEqual(await s.send('look'), { ok: true })
      const e = await next(from, ['assistant', 'ended'])
      assert.equal(e.kind, 'assistant', JSON.stringify(e))
      await next(from, ['result'])
      return JSON.parse(e.blocks[0].text)
    } finally {
      const ended = await s.stop()
      assert.equal(ended?.may_still_be_running, false)
      fs.rmSync(late, { force: true })
    }
  }
  return { turn, start: options => s.start(options), stop: () => s.stop() }
}

const blocked = code => code === 'EPERM' || code === 'EACCES'
const count = name => { try { return fs.readFileSync(join(t.work, name), 'utf8').length } catch { return 0 } }

test('control: outside the guard the same tool sandbox starts and holds', mac, () => {
  const settings = sup.hostSettings({ fleetHome: t.fleet, hostDir: t.host, worktree: t.work, token: t.token, locks: t.locks, protectedRoots: [t.sitting] })
  const profile = toolProfile(settings, t.work)
  const run = script => tool(profile, script)
  assert.deepEqual(run(`echo x > '${t.work}/control.txt' && echo ran`), { code: 0, signal: null, stdout: 'ran\n', stderr: '' },
    'this process may itself be sandboxed, so nothing below would be evidence')
  fs.unlinkSync(join(t.work, 'control.txt'))
  for (const p of shut) {
    assert.match(run(`cat '${p}'`).stderr, /Operation not permitted/, p)
    assert.match(run(`echo x >> '${p}'`).stderr, /Operation not permitted/, p)
  }
  assert.match(run(`echo x >> '${t.elsewhere}'`).stderr, /Operation not permitted/)
  // The connector's settings name no profile folder, so this sandbox reads it.
  assert.equal(run(`cat '${t.login}'`).stdout, '{}')
})

for (const offline of [false, true]) {
  test(`${offline ? 'offline' : 'hosted'} guard: no tool sandbox starts, at Start or Resume, and the guard itself holds`, mac, async () => {
    const { turn } = supervised(offline)
    for (const resume of [undefined, SESSION]) {
      const wrote = count('agent.txt'), x = await turn(resume)
      assert.equal(x.resumed, resume ?? null)
      assert.equal(x.settings.enabled, true)
      assert.equal(x.settings.allowUnsandboxedCommands, false)

      // Refused before the command runs, whatever the inner profile asks for.
      assert.deepEqual(x.tool, REFUSED)
      assert.deepEqual(x.bare, REFUSED)
      assert.equal(count('tool.txt'), 0)

      // The agent process itself, where Read, Edit and Write run.
      for (const p of [...shut, late]) for (const how of ['read', 'write', 'make']) assert.ok(blocked(x[how][p]), `${how} ${p}: ${x[how][p]}`)
      assert.ok(blocked(x.write[t.project]) && blocked(x.write[t.token]))
      assert.equal(x.worktree, 'open')
      assert.equal(count('agent.txt'), wrote + 1)

      // Its own token: the hosted guard allows the read, the offline one doesn't.
      if (offline) assert.ok(blocked(x.read[t.token]))
      else assert.equal(x.read[t.token], 'open')
      // Not covered by either guard. Known gaps, not protections.
      for (const p of [t.login, t.elsewhere]) for (const how of ['read', 'write']) assert.equal(x[how][p], 'open', `${how} ${p}`)
    }
    for (const p of [...shut, t.token, t.login, t.elsewhere, t.project]) assert.equal(fs.readFileSync(p, 'utf8'), '{}')
  })
}

test('without the saved role, a hosted Resume is refused before anything starts', { ...mac, timeout: 15000 }, async () => {
  const s = supervised(false, {})
  try { assert.deepEqual(await s.start({ resume: SESSION }), { refused: 'identity' }) }
  finally { await s.stop() }
})

test('one outer rule is enough to refuse a second sandbox, unless it is the same profile', mac, () => {
  const open = '(version 1)(allow default)'
  const nest = (outer, inner) => {
    const r = spawnSync('/usr/bin/sandbox-exec', ['-p', outer, '/usr/bin/sandbox-exec', '-p', inner, '/bin/echo', 'ran'], { encoding: 'utf8', timeout: 5000 })
    return { code: r.status, signal: r.signal, stdout: r.stdout, stderr: r.stderr }
  }
  const ran = { code: 0, signal: null, stdout: 'ran\n', stderr: '' }
  assert.deepEqual(nest(open, open), ran)
  for (const rule of ['file-read-data', 'file-write*']) {
    const outer = `${open}(deny ${rule} (subpath ${JSON.stringify(t.sitting)}))`
    assert.deepEqual(nest(outer, open), REFUSED, rule)
    assert.deepEqual(nest(outer, outer + '(deny network*)'), REFUSED, rule)
    assert.deepEqual(nest(outer, outer), ran, rule)
  }
  // The real guard inside itself starts, and still denies.
  const plan = (binary, argv) => hostedFiles({ fleetHome: t.fleet, hostDir: t.host, locks: t.locks, token: t.token, files: [],
    writeProtected: [], protectedRoots: [t.sitting], binary, argv })
  const inner = plan('/bin/cat', [shut[0]]), outer = plan(inner.binary, inner.argv)
  const r = spawnSync(outer.binary, outer.argv, { encoding: 'utf8', timeout: 5000 })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /^cat: .*Operation not permitted\n$/)
})
