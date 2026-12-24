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
  return { dir, to, fresh, run: (args, stop, first) => spawnSync(script, args, { encoding: 'utf8', env: { PATH: (first ? first + ':' : '') + process.env.PATH, ...(stop ? { INSTALL_STOP: stop } : {}) } }) }
}
const which = app => fs.existsSync(app) ? /<string>(com[^<]+)/.exec(fs.readFileSync(path.join(app, 'Contents/Info.plist'), 'utf8'))[1] : null
const NEW = 'com.melelabs.marlotte.desktop', OLD = 'com.melelabs.marlotte'

test('the new app is put in place, what was there is kept, and one command puts it back', t => {
  const { to, fresh, run } = place(t), app = path.join(to, 'Marlotte.app')
  const ran = run([fresh, to])
  assert.equal(ran.status, 0, ran.stderr)
  assert.match(ran.stdout, /is build 7\. What was there is in /)
  assert.equal(which(app), NEW)
  assert.deepEqual(fs.readdirSync(to).sort(), ['.Marlotte-before', 'Marlotte.app'])
  assert.equal(which(path.join(to, '.Marlotte-before/Marlotte.app')), OLD)
  assert.match(run([fresh, to]).stderr, /updates itself/)
  const back = run(['--back', to])
  assert.equal(back.status, 0, back.stderr)
  assert.match(back.stdout, /com\.melelabs\.marlotte, version unknown, build 7/)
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
  const cut = place(t), nowhere = path.join(cut.dir, 'nowhere')
  cut.run([cut.fresh, cut.to], 'moved')
  for (const from of [nowhere, path.join(cut.to, '.Marlotte-new/Marlotte.app')]) assert.match(cut.run([from, cut.to]).stderr, /Nothing is at .* now\. .*--back .* puts the earlier app back/)
  assert.equal(cut.run(['--back', cut.to]).status, 0)
  assert.equal(which(path.join(cut.to, 'Marlotte.app')), OLD)
  assert.match(cut.run([nowhere, cut.to]).stderr, /There is no app at .* Nothing was changed/)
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

// `mv` fails from its nth call on, for so many calls.
function failing(dir, at, times) {
  const bin = fs.mkdtempSync(path.join(dir, 'bin')), n = path.join(bin, 'n')
  fs.writeFileSync(n, '0')
  fs.writeFileSync(path.join(bin, 'mv'), `#!/bin/sh\nn=$(($(cat ${n}) + 1)); echo $n > ${n}\n[ $n -lt ${at} ] || [ $n -ge ${at + times} ] || { echo "mv: Operation not permitted" >&2; exit 1; }\nexec /bin/mv "$@"\n`, { mode: 0o755 })
  return bin
}

test('when a move fails, the app that was there is back, and it says so', t => {
  for (const [args, was] of [['in', OLD], ['back', NEW]]) for (const [at, said] of [[1, /could not be moved\. Nothing was changed/], [2, /The app that was there is back/]]) {
    const { dir, to, fresh, run } = place(t), app = path.join(to, 'Marlotte.app')
    if (args === 'back') run([fresh, to])
    const command = args === 'back' ? ['--back', to] : [fresh, to]
    const ran = run(command, undefined, failing(dir, at, 1))
    assert.equal(ran.status, 1)
    assert.match(ran.stderr, said)
    assert.equal(which(app), was, `${args} ${at}`)
    assert.equal(run(command).status, 0, 'and it can be run again')
    assert.equal(which(app), args === 'back' ? OLD : NEW)
  }
  const { dir, to, fresh, run } = place(t)
  const ran = run([fresh, to], undefined, failing(dir, 2, 2))
  assert.equal(ran.status, 1)
  assert.match(ran.stderr, /both are whole/)
  assert.equal(run([fresh, to]).status, 0)
  assert.equal(which(path.join(to, '.Marlotte-before/Marlotte.app')), OLD)
})

test('two runs never work on one folder', async t => {
  const { to, fresh, run } = place(t)
  const held = require('node:child_process').spawn('/bin/sh', ['-c', 'exec 9< "$0"; /usr/bin/lockf -s -t 0 9 && echo held && exec sleep 60', to])
  await new Promise(go => held.stdout.once('data', go))
  for (const args of [[fresh, to], ['--back', to]]) assert.match(run(args).stderr, /Another install-app/)
  held.kill('SIGKILL')
  await new Promise(go => held.once('exit', go))
  assert.equal(run([fresh, to]).status, 0, 'a run that was killed holds nothing')
})

test('what Finder leaves beside the earlier app does not matter, and a file in the app\'s place is refused', t => {
  const { to, fresh, run } = place(t), app = path.join(to, 'Marlotte.app')
  run([fresh, to])
  fs.writeFileSync(path.join(to, '.Marlotte-before/.DS_Store'), 'x')
  const back = run(['--back', to])
  assert.equal(back.status, 0, back.stderr)
  assert.equal(which(app), OLD)
  assert.ok(!fs.existsSync(path.join(to, '.Marlotte-before')))
  fs.rmSync(app, { recursive: true })
  fs.writeFileSync(app, 'a file')
  assert.match(run([fresh, to]).stderr, /not a folder\. Nothing was changed/)
  assert.equal(fs.readFileSync(app, 'utf8'), 'a file')
})
