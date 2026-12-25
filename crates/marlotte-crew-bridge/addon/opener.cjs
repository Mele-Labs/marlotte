'use strict'
// Run by scripts/check-opener-native: ADDONS ENROLLER FLEETD DESKTOP BASE. The grant is single use,
// so every opening is a process of its own.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), net = require('node:net'), path = require('node:path')
const { spawn, spawnSync } = require('node:child_process')
// `child` first makes this the test's own child, whose first two are FILE and MODE. The environment never selects it.
const own = process.argv[2] === 'child'
const [addons, enroller, fleetd, desktop, base] = process.argv.slice(own ? 3 : 2)
const at = (...names) => path.join(base, ...names)
const { checkAddon } = require(path.join(fs.realpathSync(desktop), 'crew-startup.cjs'))
const load = file => {
  const lib = { exports: {} }
  process.dlopen(lib, file)
  return lib.exports
}
const layout = ['fixture', at('fixture'), at('fixture.crew-hosts', 'fixture'), at('project'), at('fixture.crew-worktrees', 'fixture')]

if (own) {
  const lib = load(addons)
  if (enroller === 'enroll') return void lib.takeDesktop()
  checkAddon(lib)
  const said = {}
  const attempt = async (name, run) => {
    try { said[name] = await run() } catch (error) { said[name] = String(error) }
  }
  void (async () => {
    let native
    // A caller's own choices. The method takes none.
    await attempt('take', () => { native = lib.takeDesktop(at('decoy'), { home: at('decoy'), token: 'x' }); return true })
    await attempt('again', () => { lib.takeDesktop(); return true })
    if (native) {
      said.matches = native.matches(...layout)
      await attempt('ready', () => native.checkDesktop())
    }
    process.stdout.write(JSON.stringify(said))
  })()
  return
}

const REFUSED = 'Error: Crew service unavailable'
// Everything a caller might hope steers it. None of it may.
const hostile = { HOME: at('decoy'), MARLOTTE_FLEET_HOME: at('decoy'), MARLOTTE_CALLER: 'person:other', CREW_SHIP: 'other',
  MARLOTTE_BRIDGE_HOME: at('decoy'), MARLOTTE_BRIDGE_SHIP: 'other', MARLOTTE_BRIDGE_REPO: at('decoy'),
  STRUCTURE_SMOKE_BASE: at('decoy'), STRUCTURE_SMOKE_OPEN: 'reopen' }
function child(file, mode, env) {
  const run = spawnSync(process.execPath, [__filename, 'child', file, mode, fleetd, desktop, base],
    { env, encoding: 'utf8', timeout: 30_000 })
  assert.equal(run.status, 0, run.stderr)
  return run.stdout
}
function take(name = 'opener.node', env = hostile) {
  const out = child(path.join(addons, name), 'open', env)
  if (credential) assert.ok(!out.includes(credential))
  return JSON.parse(out)
}
const refuses = name => assert.deepEqual(take(name), { take: REFUSED, again: REFUSED })

const token = at('fixture', 'private', 'owner.token')
let credential
const marker = at('fixture.crew-hosts', 'fixture', 'desktop-roots-v2')
/** Every name below the enrolled places, with what a repair, a write or a new grant would change. */
function snapshot() {
  const seen = []
  const walk = place => {
    const m = fs.lstatSync(place)
    seen.push([place, m.ino, m.mode, m.nlink, m.mtimeMs, m.ctimeMs, m.isFile() && fs.readFileSync(place, 'latin1')])
    if (m.isDirectory()) for (const name of fs.readdirSync(place).sort()) walk(path.join(place, name))
  }
  for (const place of [at('fixture.crew-hosts'), at('fixture.crew-worktrees'), at('fixture', 'private'), at('project')]) {
    if (fs.existsSync(place)) walk(place)
    else seen.push([place, 'absent'])
  }
  return seen
}
/** Refuses with `place` changed, touches nothing, and opens again once it is put back. */
function without(place, change) {
  const saved = at('saved')
  fs.renameSync(place, saved)
  try {
    change(saved)
    const before = snapshot()
    refuses()
    assert.deepEqual(snapshot(), before)
  } finally {
    fs.rmSync(place, { recursive: true, force: true })
    fs.renameSync(saved, place)
  }
  assert.equal(take().take, true)
}

let engine
const stop = async () => {
  if (!engine?.pid || engine.exitCode !== null || engine.signalCode !== null) return
  const gone = new Promise(resolve => engine.once('exit', resolve))
  engine.kill('SIGKILL')
  await gone
}
test.after(stop)
process.on('exit', () => engine?.kill('SIGKILL'))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1))

test('the production artifact has the packaged exports and no test path', () => {
  const file = path.join(addons, 'crew_bridge.node')
  checkAddon(load(file))
  const bytes = fs.readFileSync(file)
  for (const trace of ['STRUCTURE_SMOKE', 'd21-crew-', '/private/tmp']) assert.ok(!bytes.includes(trace), trace)
})

test('an unsealed build opens nothing', () => refuses('crew_bridge.node'))

test('a Ship nobody enrolled is not enrolled by opening it', () => {
  for (const name of ['fixture', 'project', 'decoy', 'engine']) fs.mkdirSync(at(name), { mode: 0o700 })
  const before = snapshot()
  refuses()
  assert.deepEqual(snapshot(), before)
  assert.deepEqual(fs.readdirSync(base).sort(), ['decoy', 'engine', 'fixture', 'project'])
})

test('an enrolled Ship opens with the credential its Engine made', { timeout: 60_000 }, async () => {
  // Enrolling is offline. The test addon wants a token file and this one is not a credential.
  fs.mkdirSync(at('engine', 'private'), { mode: 0o700 })
  fs.writeFileSync(at('engine', 'private', 'owner.token'), 'not a credential', { mode: 0o600 })
  child(enroller, 'enroll', { STRUCTURE_SMOKE_BASE: base, STRUCTURE_SMOKE_OPEN: 'enroll' })
  assert.ok(fs.existsSync(marker))
  // Enrolled, and the Engine has never made a credential.
  refuses()
  engine = spawn(fleetd, { env: { HOME: base, MARLOTTE_FLEET_HOME: at('fixture') }, stdio: 'ignore' })
  for (let i = 0; !(fs.existsSync(token) && fs.existsSync(at('fixture', 'fleet.sock'))); i++) {
    assert.ok(i < 500, 'the Engine started')
    await new Promise(r => setTimeout(r, 20))
  }
  credential = fs.readFileSync(token, 'utf8')
  const before = snapshot()
  const opened = take()
  assert.deepEqual(opened, { take: true, again: REFUSED, matches: true, ready: true })
  assert.deepEqual(snapshot(), before)
  // A production build is bound to one home, the dogfood one or the desktop app's, whatever it was sealed to.
  refuses('misdirected.node')
  refuses('misdirected-desktop.node')
  assert.deepEqual(snapshot(), before)
})

test('a changed enrollment refuses and is not repaired', () => {
  without(marker, () => {})
  without(marker, saved => { fs.writeFileSync(marker, fs.readFileSync(saved, 'utf8') + ' ', { mode: 0o600 }) })
  const fresh = place => without(place, () => fs.mkdirSync(place, { mode: 0o700 }))
  fresh(at('project'))
  fresh(at('fixture.crew-worktrees', 'fixture'))
  fresh(at('fixture.crew-hosts', 'fixture', 'claim-attempts-v1-fixture'))
  without(at('project'), saved => fs.symlinkSync(saved, at('project')))
})

test('an unsafe or missing credential refuses', () => {
  const write = (text, mode = 0o600) => () => {
    fs.writeFileSync(token, text)
    fs.chmodSync(token, mode)
  }
  without(token, () => {})
  without(token, saved => fs.symlinkSync(saved, token))
  without(token, saved => fs.linkSync(saved, token))
  without(token, () => fs.mkdirSync(token, { mode: 0o600 }))
  without(token, () => assert.equal(spawnSync('/usr/bin/mkfifo', ['-m', '600', token]).status, 0))
  without(token, write(credential, 0o640))
  without(token, write(''))
  without(token, write(credential + '\n'))
  without(token, write(credential.slice(1)))
  without(token, write('Z'.repeat(64)))
  // The older place beside it is never a fallback.
  const legacy = at('fixture', 'owner.token')
  fs.writeFileSync(legacy, credential, { mode: 0o600 })
  without(token, () => {})
  fs.rmSync(legacy)
  const folder = path.dirname(token)
  without(folder, saved => fs.symlinkSync(saved, folder))
  fs.chmodSync(folder, 0o750)
  refuses()
  fs.chmodSync(folder, 0o700)
  assert.equal(take().take, true)
})

test('a credential the Engine does not know opens no service', () => {
  fs.writeFileSync(token, '0'.repeat(64))
  try {
    const said = take()
    assert.equal(said.take, true)
    assert.match(said.ready, /^Error: /)
  } finally { fs.writeFileSync(token, credential) }
  assert.equal(take().ready, true)
})

test('a stopped Engine is reported and not started', async () => {
  await stop()
  const said = take()
  assert.equal(said.take, true)
  // No answer at all, which the app asks about again for a while (`answered` in desktop/crew-startup.cjs). Never a yes.
  assert.equal(said.ready, false)
  const listening = await new Promise(resolve => {
    const to = net.connect(at('fixture', 'fleet.sock'), () => resolve(true)).on('error', () => resolve(false))
    to.unref()
  })
  assert.equal(listening, false)
})
