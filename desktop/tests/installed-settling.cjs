'use strict'
// What the installed app does while an update is put back, with a stand-in for marlotte-update that answers from a file: how
// long it waits, and that it opens itself again once. desktop/tests/installed.cjs has the real ones.
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), processes = require('node:child_process')
const { createHash } = require('node:crypto')
const { test } = require('node:test')

const opened = []
const real = processes.execFileSync
processes.execFileSync = (file, ...rest) => file === '/usr/bin/open' ? void opened.push(rest[0]) : real(file, ...rest)
const { begin } = require('../installed.cjs')

/** An app and its folder, set up already. `says` are the updater's answers in turn, and the last one stays. */
function place(t) {
  const dir = fs.realpathSync(fs.mkdtempSync('/private/tmp/d21-settling-')), app = path.join(dir, 'Marlotte.app'), base = path.join(dir, 'base'), bin = path.join(app, 'Contents/MacOS')
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const at of [bin, path.join(app, 'Contents/Resources/launch'), path.join(dir, 'data')]) fs.mkdirSync(at, { recursive: true })
  for (const at of ['', 'Fleet', 'Fleet.crew-hosts/marlotte', 'Fleet.crew-worktrees/marlotte']) fs.mkdirSync(path.join(base, at), { recursive: true, mode: 0o700 })
  fs.writeFileSync(path.join(base, 'setup.json'), '{"done":true}', { mode: 0o600 })
  const pins = {}
  for (const [name, file] of [['engine', bin + '/marlotte-fleetd'], ['cli', bin + '/marlotte-cli'], ['enrolment', bin + '/desktop-enrollment'], ['launcher', app + '/Contents/Resources/launch/claude']]) {
    fs.writeFileSync(file, '#!/bin/sh\nexit 0\n', { mode: 0o700 })
    pins[name] = createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  }
  fs.writeFileSync(bin + '/marlotte-update', `#!/bin/sh
echo "$1" >> '${dir}/asked'
if [ "$1" = launch ]; then echo '{"launch":"normal"}'; exit; fi
echo "{\\"ahead\\":\\"$(head -1 '${dir}/says')\\"}"
[ "$(wc -l < '${dir}/says')" -lt 2 ] || { sed 1d '${dir}/says' > '${dir}/part'; mv '${dir}/part' '${dir}/says'; }
`, { mode: 0o700 })
  process.resourcesPath = path.join(app, 'Contents/Resources')
  opened.length = 0
  const pkg = { installed: { base, home: 'Fleet', profile: 'Profile', ship: 'marlotte', repo: dir, pins } }
  return {
    dir, base,
    start: (...says) => { fs.writeFileSync(path.join(dir, 'says'), says.join('\n') + '\n'); const plan = begin(pkg, { where: { appData: path.join(dir, 'data') }, paths() {}, lock() {} }); t.after(plan.cleanup); return plan },
    launches: () => fs.readFileSync(path.join(dir, 'asked'), 'utf8').split('\n').filter(line => line === 'launch').length,
  }
}

test('another updater that never ends is waited for up to a limit, then said, and nothing is opened or put back', async t => {
  const at = place(t), plan = at.start('busy')
  assert.equal(plan.action, 'back')
  await assert.rejects(plan.settle(600), error => /still finishing/.test(error.message) && /still on this Mac/.test(error.detail) && !error.unsettled)
  assert.deepEqual([opened.length, at.launches()], [0, 0])
})
test('one that ends in time is waited for, and the app opens again', async t => {
  const at = place(t), plan = at.start('busy', 'busy', 'clear')
  await plan.settle(20_000)
  assert.deepEqual([opened.length, at.launches()], [1, 0])
})
test('the build put back takes its data back too before the app opens again, once', async t => {
  const at = place(t), plan = at.start('return', 'return', 'clear')
  await plan.settle()
  assert.deepEqual([opened.length, at.launches()], [1, 2])
})
test('what is never settled opens the app again once, and then is said', async t => {
  const at = place(t)
  await at.start('back').settle()
  assert.equal(opened.length, 1)
  await assert.rejects(at.start('back').settle(), error => /couldn’t finish/.test(error.message) && !error.unsettled)
  assert.equal(opened.length, 1)
  // A person who opens it again has it try once more.
  await at.start('back').settle()
  assert.equal(opened.length, 2)
})
test('once it opens, the next time counts anew', async t => {
  const at = place(t)
  await at.start('back').settle()
  const plan = at.start('clear')
  assert.equal(plan.action, 'open', plan.error?.stack)
  assert.ok(!fs.existsSync(path.join(at.base, 'reopened')))
})
