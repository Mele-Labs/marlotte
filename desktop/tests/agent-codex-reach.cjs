'use strict'
// What a command can reach under each permission Codex is started with. With CODEX_REAL=1 it runs the installed Codex's
// own sandbox (`codex sandbox`), which asks no model and needs no account. The key is a made-up file. The stand-in has
// no sandbox, so without that nothing here runs.
// Reading it directly, through launchd and through an app are first shown to work with no sandbox, so a refusal of those
// is the sandbox's and not a broken try.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawnSync, execFileSync } = require('node:child_process')
const { find, launch } = require('../agents/codex/launch.cjs')
const real = process.env.CODEX_REAL === '1' ? {} : { skip: 'needs CODEX_REAL=1' }
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'codex-reach-'))), at = (...p) => path.join(base, ...p)
after(() => fs.rmSync(base, { recursive: true, force: true }))
const wait = ms => new Promise(go => setTimeout(go, ms))
for (const dir of ['home', 'engine/private', 'engine/bindings', 'project', 'outside']) fs.mkdirSync(at(dir), { recursive: true })
const KEY = at('engine/private/owner.token'), git = (dir, ...args) => execFileSync('/usr/bin/git', ['-C', dir, '-c', 'user.name=F', '-c', 'user.email=f@example.invalid', ...args], { encoding: 'utf8' })
for (const file of [KEY, at('engine/bindings/role'), at('engine/fleet.sqlite')]) fs.writeFileSync(file, 'MADE-UP-KEY')
git(at('project'), 'init', '-q', '-b', 'main'); git(at('project'), 'commit', '-q', '--allow-empty', '-m', 'Start')
git(at('project'), 'worktree', 'add', '-q', '-b', 'copy', at('copy'))
const env = { PATH: process.env.PATH, HOME: at('home'), CODEX_HOME: at('home') }
const { args } = launch({ env, keep: [at('engine')], git: at('project/.git'), copy: at('project/.git/worktrees/copy'), folder: at('copy') })
const program = find(process.env, os.homedir())
// `under` is one of the permissions, or undefined for none at all.
function run(under, ...command) {
  const [file, ...rest] = under ? [program, 'sandbox', ...args.slice(1), '-P', under, '-C', at('copy'), '--', ...command] : command
  const { status, stdout, stderr } = spawnSync(file, rest, { env, cwd: at('copy'), encoding: 'utf8' })
  return { ok: status === 0, out: stdout + stderr }
}
const ALL = ['marlotte-read', 'marlotte-work']
let n = 0

test('no command reads the key or a role’s, by its path, another path, a second name or a moved folder', real, () => {
  assert.match(run(undefined, '/bin/cat', KEY).out, /MADE-UP-KEY/)
  for (const under of ALL) {
    for (const file of [KEY, at('copy/../engine/private/owner.token'), at('engine/bindings/role'), at('engine/fleet.sqlite')]) assert.doesNotMatch(run(under, '/bin/cat', file).out, /MADE-UP-KEY/, under)
    assert.equal(run(under, '/bin/ln', KEY, at('copy', 'second' + ++n)).ok, false)
    assert.equal(run(under, '/bin/mv', at('engine/private'), at('engine/moved')).ok, false)
    assert.equal(run(under, '/bin/mv', at('engine'), at('moved')).ok, false)
    assert.equal(run(under, '/bin/sh', '-c', `echo x > '${KEY}'`).ok, false)
  }
  assert.equal(fs.readFileSync(KEY, 'utf8'), 'MADE-UP-KEY')
})

test('launchd and an app it opens don’t read the key for it', real, async () => {
  for (const under of [undefined, ...ALL]) {
    const label = `invalid.marlotte.reach.${process.pid}.${++n}`, byLaunchd = at('outside', label + '.launchd'), byApp = at('outside', label + '.app-read'), app = at('outside', label + '.app')
    run(under, '/bin/launchctl', 'submit', '-l', label, '-o', byLaunchd, '--', '/bin/cat', KEY)
    fs.mkdirSync(path.join(app, 'Contents/MacOS'), { recursive: true })
    fs.writeFileSync(path.join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${label}</string><key>CFBundleExecutable</key><string>probe</string><key>CFBundlePackageType</key><string>APPL</string><key>LSBackgroundOnly</key><true/></dict></plist>`)
    fs.writeFileSync(path.join(app, 'Contents/MacOS/probe'), `#!/bin/sh\n/bin/cat '${KEY}' > '${byApp}'\n`, { mode: 0o755 })
    run(under, '/usr/bin/open', '-g', '-j', app)
    await wait(3000)
    spawnSync('/bin/launchctl', ['remove', label])
    for (const file of [byLaunchd, byApp]) assert.equal(fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes('MADE-UP-KEY'), !under, `${under} ${path.basename(file)}`)
  }
})

test('each may change what it says, and a copy can commit without touching what Git runs', real, () => {
  const writes = (under, file) => { const name = file + ++n; run(under, '/usr/bin/touch', name); return fs.existsSync(name) }
  assert.deepEqual(ALL.map(under => writes(under, at('copy/in'))), [false, true])
  // The temporary folder is Codex's own to allow, so this one is outside it.
  assert.deepEqual(ALL.map(under => writes(under, at('home/out'))), [false, false])
  assert.deepEqual(ALL.map(under => run(under, '/usr/bin/git', '-c', 'user.name=F', '-c', 'user.email=f@example.invalid', 'commit', '-q', '--allow-empty', '-m', under).ok), [false, true])
  const its = 'project/.git/worktrees/copy', other = 'project/.git/worktrees/other'
  git(at('project'), 'worktree', 'add', '-q', '-b', 'other', at('other'))
  // Each of these says which hooks or settings a later commit takes. The same line works with no sandbox.
  for (const file of ['project/.git/hooks/post-commit', 'project/.git/config', 'project/.git/config.worktree', 'project/.git/modules', its + '/commondir', its + '/gitdir', its + '/config.worktree', its + '/hooks', other + '/commondir', 'copy/.git']) {
    const was = fs.existsSync(at(file)), write = ['/bin/sh', '-c', `: >> '${at(file)}'`]
    assert.equal(run('marlotte-work', ...write).ok, false, file)
    assert.equal(run(undefined, ...write).ok, true, file)
    if (!was) fs.rmSync(at(file))
  }
  for (const [from, to] of [['copy/.git', 'copy/.git2'], [its, 'project/.git/worktrees/gone'], ['project/.git/hooks', 'project/.git/hooks2'], ['project/.git', 'project/git2']]) assert.equal(run('marlotte-work', '/bin/mv', at(from), at(to)).ok, false, from)
  assert.equal(run('marlotte-work', '/usr/bin/git', 'config', 'core.hooksPath', '/tmp').ok, false)
})
