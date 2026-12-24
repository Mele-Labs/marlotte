'use strict'
// Putting the first build in place by hand, cut off at every step, with two small signed apps in a throwaway folder.
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const { test } = require('node:test')
const { spawnSync, execFileSync } = require('node:child_process')
const script = path.join(__dirname, '../../scripts/install-app')

function make(dir, name, id) {
  const app = path.join(dir, name, 'Marlotte.app')
  fs.mkdirSync(path.join(app, 'Contents/MacOS'), { recursive: true })
  fs.writeFileSync(path.join(app, 'Contents/Info.plist'), `<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${id}</string><key>CFBundleExecutable</key><string>Marlotte</string><key>CFBundleVersion</key><string>7</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>`)
  fs.copyFileSync('/bin/sleep', path.join(app, 'Contents/MacOS/Marlotte'))
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], { stdio: 'ignore' })
  return app
}
function place(t) {
  const dir = fs.realpathSync(fs.mkdtempSync('/private/tmp/d21-install-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const to = path.join(dir, 'Applications')
  fs.mkdirSync(to)
  const old = make(dir, 'old', 'com.melelabs.marlotte'), fresh = make(dir, 'new', 'com.melelabs.marlotte.desktop')
  fs.renameSync(old, path.join(to, 'Marlotte.app'))
  return { dir, to, fresh, run: (args, stop) => spawnSync(script, args, { encoding: 'utf8', env: { PATH: process.env.PATH, ...(stop ? { INSTALL_STOP: stop } : {}) } }) }
}
const which = app => fs.existsSync(app) ? /<string>(com[^<]+)/.exec(fs.readFileSync(path.join(app, 'Contents/Info.plist'), 'utf8'))[1] : null
const NEW = 'com.melelabs.marlotte.desktop', OLD = 'com.melelabs.marlotte'

test('the new app is put in place, what was there is kept, and one command puts it back', t => {
  const { to, fresh, run } = place(t), app = path.join(to, 'Marlotte.app')
  const ran = run([fresh, to])
  assert.equal(ran.status, 0, ran.stderr)
  assert.equal(which(app), NEW)
  assert.deepEqual(fs.readdirSync(to).sort(), ['.Marlotte-before', 'Marlotte.app'])
  assert.equal(which(path.join(to, '.Marlotte-before/Marlotte.app')), OLD)
  assert.match(run([fresh, to]).stderr, /updates itself/)
  assert.equal(run(['--back', to]).status, 0)
  assert.equal(which(app), OLD)
  assert.equal(run([fresh, to]).status, 0, 'and it can be installed again')
  assert.equal(which(app), NEW)
})

test('cut off at any step, both apps are whole, and the same command finishes', t => {
  for (const [stop, there] of [['copying', OLD], ['copied', OLD], ['moved', null], ['placed', NEW]]) {
    const { to, fresh, run } = place(t), app = path.join(to, 'Marlotte.app')
    assert.equal(run([fresh, to], stop).signal, 'SIGKILL', stop)
    assert.equal(which(app), there, stop)
    const again = run([fresh, to])
    assert.ok(stop === 'placed' ? /updates itself/.test(again.stderr) : again.status === 0, stop + again.stderr)
    assert.equal(which(app), NEW)
    assert.equal(which(path.join(to, '.Marlotte-before/Marlotte.app')), OLD)
  }
  const { to, fresh, run } = place(t)
  run([fresh, to])
  assert.equal(run(['--back', to], 'moved').signal, 'SIGKILL')
  assert.equal(run(['--back', to]).status, 0)
  assert.equal(which(path.join(to, 'Marlotte.app')), OLD)
})

test('an app that is open, damaged, not this one, or a link is refused', async t => {
  const { dir, to, fresh, run } = place(t), app = path.join(to, 'Marlotte.app')
  const open = require('node:child_process').spawn(path.join(app, 'Contents/MacOS/Marlotte'), ['60'], { stdio: 'ignore' })
  await new Promise(go => setTimeout(go, 200))
  assert.match(run([fresh, to]).stderr, /is open/)
  open.kill()
  await new Promise(go => open.once('exit', go))
  assert.match(run([make(dir, 'other', OLD), to]).stderr, /isn't the desktop app/)
  const damaged = make(dir, 'damaged', NEW)
  fs.appendFileSync(path.join(damaged, 'Contents/Info.plist'), ' ')
  assert.match(run([damaged, to]).stderr, /as it was made/)
  fs.symlinkSync(dir, path.join(to, '.Marlotte-before'))
  assert.match(run([fresh, to]).stderr, /is a link/)
  assert.equal(which(app), OLD)
})
