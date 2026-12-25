'use strict'
// What scripts/check-walks says of walks that pass, fail, run out of time or never run, in a made-up repository.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawn, spawnSync, execFileSync } = require('node:child_process')
const script = path.join(__dirname, '../../scripts/check-walks')

// Each walk is a test file and the script that its reason names.
function made(t, walks, more = {}) {
  const at = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'walks-')))
  const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(at, file)), { recursive: true }); fs.writeFileSync(path.join(at, file), text, { mode: 0o700 }) }
  t.after(() => fs.rmSync(at, { recursive: true, force: true }))
  fs.mkdirSync(path.join(at, 'scripts')); fs.copyFileSync(script, path.join(at, 'scripts/check-walks'))
  put('Electron.app/Contents/MacOS/Electron', ''); put('bin/tsc', '#!/bin/sh\n')
  put('scripts/shared-build', more.engine ?? '#!/bin/sh\nmkdir "$4"\n')
  for (const [name, body] of Object.entries(walks)) {
    put(`desktop/tests/${name}.cjs`, `const test = require('node:test')\nif (!process.argv[2]) return test('${name}', { skip: 'not run: needs the Engine that scripts/check-${name} builds' })\n${body}\n`)
    put(`scripts/check-${name}`, `#!/bin/sh\necho ${name} >> ran\nexec node desktop/tests/${name}.cjs x\n`)
  }
  for (const [file, text] of Object.entries(more.files ?? {})) put(file, text)
  const git = (...args) => execFileSync('git', ['-C', at, '-c', 'user.name=F', '-c', 'user.email=f@example.invalid', '-c', 'commit.gpgsign=false', ...args])
  git('init', '--quiet'); git('add', '.'); git('commit', '--quiet', '-m', 'Start')
  const { NODE_TEST_CONTEXT, ...env } = process.env
  const args = [path.join(at, 'scripts/check-walks'), path.join(at, 'Electron.app'), ...(more.args ?? [])]
  return { at, start: [args, { cwd: at, encoding: 'utf8', env: { ...env, ...more.env, D3_INPUTS: at, PATH: `${at}/bin:${env.PATH}` } }] }
}
const swept = said => { const logs = /logs in (\S+)/.exec(said)?.[1]; if (logs) fs.rmSync(logs, { recursive: true, force: true }) }
const run = m => { const x = spawnSync('python3', ...m.start); swept(x.stdout); return [x.status, x.stdout + x.stderr] }
const mac = { skip: process.platform !== 'darwin' }, ok = "test('fine', () => {})"
const slow = "test('slow', { timeout: 700 }, async t => { await t.test('first', () => {}); await t.test('second', () => new Promise(go => setTimeout(go, 2000))) })"

test('all that pass, each run once, pass together', mac, t => {
  const m = made(t, { one: ok, two: ok }), [code, said] = run(m)
  assert.equal(code, 0, said); assert.match(said, /pass {2}scripts\/check-one: 1 passed/); assert.match(said, /\nPASSED /)
  assert.deepEqual(fs.readFileSync(path.join(m.at, 'ran'), 'utf8').trim().split('\n').sort(), ['one', 'two'])
})
test('of a commit, it runs that commit’s walks and leaves no worktree', mac, t => {
  const m = made(t, { one: ok }, { args: ['HEAD'] })
  fs.writeFileSync(path.join(m.at, 'desktop/tests/one.cjs'), 'throw Error()')
  const [code, said] = run(m)
  assert.equal(code, 0, said)
  assert.equal(execFileSync('git', ['-C', m.at, 'worktree', 'list'], { encoding: 'utf8' }).trim().split('\n').length, 1)
})
test('a failure is named, and fails it', mac, t => {
  const [code, said] = run(made(t, { one: ok, two: "test('broken', () => { throw Error('no') })" }))
  assert.equal(code, 1, said); assert.match(said, /FAIL {2}scripts\/check-two: 0 passed.*1 failed, load \d+.*\n {8}broken\n/); assert.match(said, /\nFAILED /)
})
test('one that ran out of its time with nothing failed is neither a pass nor a failure', mac, t => {
  const [code, said] = run(made(t, { one: slow }))
  assert.equal(code, 75, said); assert.match(said, /TIME {2}scripts\/check-one: 1 passed.*ran out of time.*load \d+/); assert.match(said, /\nNOT FINISHED /)
})
test('one that ran out of time after a failure has failed', mac, t => {
  const [code, said] = run(made(t, { one: slow.replace('() => {}', "() => { throw Error('no') }") }))
  assert.equal(code, 1, said); assert.match(said, /FAIL {2}scripts\/check-one/)
})
for (const [what, body, why] of [['runs nothing', '', /ran 0 files, and 1 name it/], ['skips its tests', "test('no', { skip: true }, () => {})", /skipped some/]])
  test(`one that ${what} fails it`, mac, t => { const [code, said] = run(made(t, { one: body })); assert.equal(code, 1, said); assert.match(said, why) })
test('a command that leaves out one of the files that name it fails it', mac, t => {
  const other = "return require('node:test')('b', { skip: 'not run: needs the Engine that scripts/check-one builds' })"
  const [code, said] = run(made(t, { one: ok }, { files: { 'desktop/tests/b.cjs': other } }))
  assert.equal(code, 1, said); assert.match(said, /ran 1 files, and 2 name it/)
})
test('a file that names a command which runs two others fails it', mac, t => {
  const two = '#!/bin/sh\necho "test(\'fine\', () => {})" | sed "s/^/const test = require(\'node:test\');/" > a.cjs\nnode a.cjs\nnode a.cjs\n'
  const [code, said] = run(made(t, { one: ok }, { files: { 'scripts/check-one': two } }))
  assert.equal(code, 1, said); assert.match(said, /2 passed.*ran 2 files, and 1 name it/)
})
test('the caller’s NODE_OPTIONS leave no test out', mac, t => {
  const [code, said] = run(made(t, { one: "test('broken', () => { throw Error('no') })\n" + ok }, { env: { NODE_OPTIONS: '--test-name-pattern=fine' } }))
  assert.equal(code, 1, said); assert.match(said, /\n {8}broken\n/)
})
for (const [what, then, code, why] of [['never started', 'exit 1', 75, /TIME .*Only 1 of its 2 files ran/], ['crashed', 'node -e "throw Error()"', 1, /FAIL .*a file crashed/]])
  test(`one that ran out of time, and whose other file ${what}`, mac, t => {
    const files = { 'desktop/tests/b.cjs': "return require('node:test')('b', { skip: 'not run: needs the Engine that scripts/check-one builds' })", 'scripts/check-one': `#!/bin/sh\nnode desktop/tests/one.cjs x\n${then}\n` }
    const [ended, said] = run(made(t, { one: slow }, { files })); assert.equal(ended, code, said); assert.match(said, why)
  })
test('a test that is not run and names no command fails it, and one it knows of doesn’t', mac, t => {
  const no = why => `return require('node:test')('x', { skip: 'not run: ${why}' })`
  const known = { 'desktop/tests/try-marlotte.cjs': no('needs a seed') }
  assert.equal(run(made(t, { one: ok }, { files: known }))[0], 0)
  const [code, said] = run(made(t, { one: ok }, { files: { ...known, 'desktop/tests/new.cjs': no('needs a boat') } }))
  assert.equal(code, 1, said); assert.match(said, / {2}FAIL new\.cjs: needs a boat/); assert.match(said, / {2}try-marlotte\.cjs: half an hour/)
})
test('a command that names no script fails it, and the others still run', mac, t => {
  const lost = "return require('node:test')('b', { skip: 'not run: needs the Engine that scripts/check-gone builds' })"
  const m = made(t, { one: ok }, { files: { 'desktop/tests/b.cjs': lost } }), [code, said] = run(m)
  assert.equal(code, 1, said); assert.match(said, /FAIL {2}scripts\/check-gone: named by b\.cjs, and there is no such script/)
  assert.match(said, /pass {2}scripts\/check-one/)
})
test('without its Engine it walks nothing', mac, t => {
  const m = made(t, { one: ok }, { engine: '#!/bin/sh\nexit 1\n' }), [code, said] = run(m)
  assert.equal(code, 1, said); assert.match(said, /no Engine/); assert.ok(!fs.existsSync(path.join(m.at, 'ran')))
})
test('told to stop, one that has ended and wasn’t waited for keeps no other from being told', mac, () => {
  const both = `import subprocess, sys, time
space = {"__file__": sys.argv[1], "__name__": "x"}
exec(open(sys.argv[1]).read().rsplit("main()", 1)[0], space)
over = subprocess.Popen(["true"], start_new_session=True); time.sleep(.5)
live = subprocess.Popen(["sleep", "30"], start_new_session=True)
space["running"] = [over, live]
try: space["stop"]()
finally: live.poll() is None and time.sleep(.5); print(live.poll()); live.kill()`
  const x = spawnSync('python3', ['-c', both, script], { encoding: 'utf8' })
  assert.equal(x.stdout.trim(), '-15', x.stderr)
})
test('stopped, it stops what it started and settles nothing', mac, async t => {
  const m = made(t, { one: ok }, { files: { 'scripts/check-one': '#!/bin/sh\ntrap "echo gone > gone; exit 1" TERM\necho one > ran\nsleep 30 & wait\n' } })
  const child = spawn('python3', ...m.start); let said = ''; for (const s of [child.stdout, child.stderr]) s.on('data', x => { said += x })
  for (let i = 0; i < 300 && !fs.existsSync(path.join(m.at, 'ran')); i++) await new Promise(go => setTimeout(go, 100))
  child.kill('SIGTERM')
  const code = await new Promise(go => child.once('close', go)); swept(said)
  assert.equal(code, 1); assert.match(said, /stopped, nothing is settled/); assert.ok(fs.existsSync(path.join(m.at, 'gone')))
})
