'use strict'
// node --test desktop/tests/claude-connector.cjs. Parity of the Claude host
// (first-mate-supervisor.cjs) with 8a54421, from before the split: the plan
// still names its settings file, and when two checks fail at once the one
// refused first is the one 8a54421 refused first. Everything is made under a
// fresh folder in TMPDIR; nothing is spawned.
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const { join, dirname } = require('node:path')
const { execFileSync } = require('node:child_process')
const sup = require('../first-mate-supervisor.cjs')

const ROLE = 'first-mate'
let root, t
const git = (cwd, ...args) => execFileSync('/usr/bin/git', args, { cwd, stdio: 'ignore',
  env: { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } })
const json = (file, body) => { fs.mkdirSync(dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(body)) }

before(() => {
  root = fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), 'claude-conn-')))
  const dir = (...p) => { const d = join(root, ...p); fs.mkdirSync(d, { recursive: true }); return d }
  const own = (...p) => { const d = dir(...p); fs.chmodSync(d, 0o700); return d }
  t = { main: dir('repo', 'main'), wt: join(root, 'repo', 'fm'), loose: join(root, 'repo', 'loose'), fleet: dir('fleet'),
    host: own('host'), profile: own('profile'), lax: own('lax-profile'), mac: dir('mac') }
  fs.mkdirSync(join(t.fleet, 'bindings'), { mode: 0o700 })
  t.binding = join(t.fleet, 'bindings', 'cl-fm1.token')
  fs.writeFileSync(t.binding, 'synthetic-token\n', { mode: 0o600 })
  git(t.main, 'init', '-q', '-b', 'main')
  git(t.main, '-c', 'user.name=a', '-c', 'user.email=a', 'commit', '-q', '--allow-empty', '-m', 'empty')
  git(t.main, 'worktree', 'add', '-q', '-b', 'fm', t.wt)
  git(t.main, 'worktree', 'add', '-q', '-b', 'loose', t.loose)
  // The main checkout's .marlotte/crew: linked from fm, a plain folder in
  // loose, which is a crew-link fault.
  fs.chmodSync(dir('repo', 'main', '.marlotte', 'crew'), 0o700)
  fs.mkdirSync(join(t.wt, '.marlotte'))
  fs.symlinkSync(join(t.main, '.marlotte', 'crew'), join(t.wt, '.marlotte', 'crew'))
  dir('repo', 'loose', '.marlotte', 'crew')
  // A profile whose settings pre-approve a tool.
  json(join(t.lax, 'settings.json'), { permissions: { allow: ['Bash'] } })
})
after(() => fs.rmSync(root, { recursive: true, force: true }))

function options(extra = {}) {
  return { binary: process.execPath, path: '/usr/bin:/bin', role: ROLE, hostDir: t.host, worktree: t.wt, fleetHome: t.fleet,
    mac: t.mac, env: {}, git: '/usr/bin/git', bindingFile: t.binding, ship: 'marlotte-test', verify: async () => ({}),
    profile: t.profile, ...extra }
}
const reason = o => { try { sup.preflight(o); return 'none' } catch (error) { assert.ok(error instanceof sup.Refused, String(error)); return error.reason } }

// A worktree's .claude settings that set another mode, for the length of f.
function laxProject(worktree, f) {
  const file = join(worktree, '.claude', 'settings.json')
  json(file, { permissions: { defaultMode: 'acceptEdits' } })
  try { return f() } finally { fs.rmSync(join(worktree, '.claude'), { recursive: true, force: true }) }
}

test('settings that could change the payer are refused in the worktree and the profile', () => {
  const dir = join(t.wt, '.claude')
  const refused = [
    { apiKeyHelper: '/synthetic/helper' },
    { apiKeyHelper: '' },
    { apiKeyHelper: '/synthetic/helper', permissions: { defaultMode: 'default', allow: [] } },
    { env: { ANTHROPIC_API_KEY: 'synthetic' } },
    { env: { ANTHROPIC_BASE_URL: 'https://example.invalid' } },
    { env: { SOME_OTHER_NAME: '1' } },
    { env: 'ANTHROPIC_API_KEY=synthetic' },
  ]
  const accepted = [{ env: {} }, { env: null, apiKeyHelper: null }, { model: 'synthetic' }]
  for (const [folder, over] of [[dir, {}], [dir, { login: 'shared', profile: undefined }], [t.profile, {}]]) {
    for (const name of ['settings.json', 'settings.local.json']) {
      const file = join(folder, name)
      try {
        for (const body of refused) {
          json(file, body)
          assert.equal(reason(options(over)), 'settings', name + ' ' + JSON.stringify(body))
        }
        for (const body of accepted) {
          json(file, body)
          assert.equal(reason(options(over)), 'none', name + ' ' + JSON.stringify(body))
        }
      } finally { fs.rmSync(file, { force: true }) }
    }
  }
  fs.rmSync(dir, { recursive: true })
})

test('the plan names its settings file, as preflight().settingsFile did before the split', () => {
  const plan = sup.preflight(options())
  assert.equal(plan.settingsFile, join(t.host, `${ROLE}.settings.json`))
  assert.equal(plan.argv[plan.argv.indexOf('--settings') + 1], plan.settingsFile)
})

test('the settings file it names is the one file the connector asks the supervisor to write', () => {
  const plan = sup.preflight(options())
  assert.deepEqual(plan.files.map(f => f.file), [plan.settingsFile])
})

test('each fault alone is refused with its own reason', () => {
  assert.equal(reason(options()), 'none')
  assert.equal(reason(options({ login: 'other' })), 'login')
  assert.equal(reason(options({ profile: join(root, 'no-profile') })), 'profile')
  assert.equal(reason(options({ fleetHome: join(root, 'no-fleet') })), 'fleet-home')
  assert.equal(reason(options({ bindingFile: join(root, 'stray.token') })), 'binding-file')
  assert.equal(reason(options({ worktree: t.loose })), 'crew-link')
  assert.equal(reason(options({ profile: t.lax })), 'allow-rules')
  assert.equal(reason(options({ hostDir: join(root, 'no-host') })), 'host-dir')
  assert.equal(laxProject(t.wt, () => reason(options())), 'settings')
})

// Each pair fails two checks; the reason is the one 8a54421 gave.
test('two faults at once are refused in the order from before the split', () => {
  const cases = [
    ['role before login', { role: 'Bad Role', login: 'other' }, 'role'],
    ['login before the Engine home', { login: 'other', fleetHome: join(root, 'no-fleet') }, 'login'],
    ['profile before the Engine home', { profile: join(root, 'no-profile'), fleetHome: join(root, 'no-fleet') }, 'profile'],
    ['profile before the binding file', { profile: join(root, 'no-profile'), bindingFile: join(root, 'stray.token') }, 'profile'],
    ['crew link before profile settings', { worktree: t.loose, profile: t.lax }, 'crew-link'],
    ['profile settings before the host folder', { profile: t.lax, hostDir: join(root, 'no-host') }, 'allow-rules'],
  ]
  for (const [name, extra, want] of cases) assert.equal(reason(options(extra)), want, name)
  assert.equal(laxProject(t.loose, () => reason(options({ worktree: t.loose }))), 'settings', 'project settings before the crew link')
  assert.equal(laxProject(t.wt, () => reason(options({ hostDir: join(root, 'no-host') }))), 'settings', 'project settings before the host folder')
  assert.equal(laxProject(t.wt, () => reason(options({ profile: t.lax }))), 'settings', 'project settings before profile settings')
  assert.equal(laxProject(t.main, () => reason(options({ worktree: t.main }))), 'primary', 'primary before project settings')
})

test('a resumed stream-json session is held to the conversation it was asked to resume', () => {
  const { connector } = require('../claude-connector.cjs')
  const turn = fs.readFileSync(join(__dirname, 'fixtures', 'first-mate', 'turn.jsonl'))
  const init = JSON.parse(turn.toString('utf8').split('\n')[0])
  const fresh = connector.session()
  fresh.push(turn)
  assert.equal(fresh.refused, undefined)
  const same = connector.session({ resume: init.session_id })
  same.push(turn)
  assert.equal(same.refused, undefined)
  const other = connector.session({ resume: '00000000-0000-4000-8000-0000000000ff' })
  other.push(turn)
  assert.equal(other.refused, 'resume-changed')
})
