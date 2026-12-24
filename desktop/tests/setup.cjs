'use strict'
// The installed app's own folder: made once, killed at every step, and never at the cost of anything it did not make.
// The enrolment tool is a stand-in here that makes the folders the real one does. desktop/tests/installed.cjs has the real one.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const { spawnSync } = require('node:child_process')
const setup = require('../setup.cjs')

const SHIP = 'marlotte'
// Killed inside the tool too, between any two things it makes, when a file beside it says after how many.
const TOOL = `#!/bin/sh
set -u
base=$(cd "$(dirname "$0")/base" && pwd -P); h="$base/Fleet.crew-hosts"; t="$base/Fleet.crew-worktrees"
n=0; most=$(cat "$(dirname "$0")/most" 2>/dev/null || echo 99)
did() { n=$((n+1)); [ $n -lt $most ] || kill -9 $PPID $$; }
case $1 in
--check) [ -z "$(ls -A "$base/Fleet")" ] && [ ! -e "$h/marlotte" ] && [ ! -e "$t/marlotte" ] ;;
--enroll) umask 077
  mkdir "$h"; did; mkdir "$t"; did; mkdir "$h/marlotte"; did; mkdir "$t/marlotte"; did
  mkdir "$h/marlotte/claim-attempts-v1-marlotte"; did; mkdir "$h/marlotte/thread-posts-v1-marlotte"; did
  printf part > "$h/marlotte/desktop-roots-v2"; did; printf whole > "$h/marlotte/desktop-roots-v2"; did ;;
--verify) [ "$(cat "$h/marlotte/desktop-roots-v2")" = whole ] ;;
esac
`
function place(t) {
  const dir = fs.realpathSync(fs.mkdtempSync('/private/tmp/d21-setup-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const tool = path.join(dir, 'tool'), repo = path.join(dir, 'repo'), base = path.join(dir, 'base')
  fs.writeFileSync(tool, TOOL, { mode: 0o700 })
  fs.mkdirSync(repo)
  fs.writeFileSync(path.join(repo, 'mine'), 'mine')
  return { dir, tool, base, spec: { base, home: 'Fleet', profile: 'Profile', ship: SHIP, repo } }
}
const open = ({ spec, tool }) => { const lock = setup.take(spec); assert.ok(lock); try { return setup.prepare(spec, tool, lock) } finally { fs.closeSync(lock) } }
const all = dir => fs.readdirSync(dir, { recursive: true }).sort()
/** The same in a program that is killed at step `most`. True when it was. */
function killed({ spec, tool }, most) {
  const ran = spawnSync(process.execPath, ['-e', `
    const setup = require(${JSON.stringify(require.resolve('../setup.cjs'))}); let n = 0
    const lock = setup.take(${JSON.stringify(spec)})
    setup.prepare(${JSON.stringify(spec)}, ${JSON.stringify(tool)}, lock, () => { if (++n === ${most}) process.kill(process.pid, 'SIGKILL') })`], { encoding: 'utf8' })
  assert.ok(ran.signal === 'SIGKILL' || ran.status === 0, ran.stderr)
  return ran.signal === 'SIGKILL'
}

test('a first open makes the folder, and the next one changes nothing in it', t => {
  const at = place(t)
  open(at)
  assert.ok(setup.done(at.base))
  assert.equal(fs.statSync(at.base).mode & 0o777, 0o700)
  const was = all(at.base)
  open(at)
  assert.deepEqual(all(at.base), was)
})

test('killed at any step, the next open finishes it', t => {
  for (const inside of [false, true]) for (let most = 1, went = true; went; most++) {
    const at = place(t)
    if (inside) fs.writeFileSync(path.join(at.dir, 'most'), String(most))
    went = inside ? killed(at, 99) : killed(at, most)
    fs.rmSync(path.join(at.dir, 'most'), { force: true })
    if (!went) assert.ok(most > (inside ? 8 : 5), 'every step was reached')
    open(at)
    assert.ok(setup.done(at.base), `after step ${most}`)
    assert.equal(fs.readFileSync(path.join(at.spec.repo, 'mine'), 'utf8'), 'mine')
  }
})

test('killed again while it takes the first try away', t => {
  for (let most = 1, went = true; went; most++) {
    const at = place(t)
    fs.writeFileSync(path.join(at.dir, 'most'), '8')
    assert.ok(killed(at, 99))
    fs.rmSync(path.join(at.dir, 'most'))
    went = killed(at, most)
    open(at)
    assert.ok(setup.done(at.base))
  }
})

test('what an unfinished try did not make is never taken away', t => {
  for (const put of ['Fleet/fleet.sqlite', 'Fleet.crew-hosts/marlotte/own.json', 'Fleet.crew-hosts/another', 'Fleet.crew-worktrees/marlotte/work', 'Fleet.crew-hosts/marlotte/thread-posts-v1-marlotte/post']) {
    const at = place(t)
    fs.writeFileSync(path.join(at.dir, 'most'), '8')
    killed(at, 99)
    fs.rmSync(path.join(at.dir, 'most'))
    fs.writeFileSync(path.join(at.base, put), 'mine')
    assert.throws(() => open(at), /didn’t finish/, put)
    assert.equal(fs.readFileSync(path.join(at.base, put), 'utf8'), 'mine')
    assert.ok(!setup.done(at.base))
  }
})

test('a link where a folder was made is neither followed nor removed', t => {
  const at = place(t), mine = path.join(at.dir, 'elsewhere')
  fs.writeFileSync(path.join(at.dir, 'most'), '2')
  killed(at, 99)
  fs.rmSync(path.join(at.dir, 'most'))
  fs.mkdirSync(mine)
  fs.rmdirSync(path.join(at.base, 'Fleet.crew-worktrees'))
  fs.symlinkSync(mine, path.join(at.base, 'Fleet.crew-worktrees'))
  assert.throws(() => open(at), /didn’t finish/)
  assert.ok(fs.existsSync(mine) && fs.lstatSync(path.join(at.base, 'Fleet.crew-worktrees')).isSymbolicLink())
})

test('a folder with something in it and no record of ours is left alone', t => {
  const at = place(t)
  fs.mkdirSync(at.base, { mode: 0o700 })
  fs.mkdirSync(path.join(at.base, 'Fleet'), { mode: 0o700 })
  assert.throws(() => open(at), /already has something/)
  assert.deepEqual(all(at.base), ['Fleet'], 'and nothing is written in it')
})

test('only a plain .DS_Store is looked past', t => {
  const at = place(t)
  fs.mkdirSync(path.join(at.base, '.DS_Store'), { recursive: true, mode: 0o700 })
  fs.chmodSync(at.base, 0o700)
  assert.throws(() => open(at), /already has something/)
  fs.rmdirSync(path.join(at.base, '.DS_Store'))
  fs.writeFileSync(path.join(at.base, '.DS_Store'), 'x')
  open(at)
  assert.ok(setup.done(at.base))
})

test('a folder that others can open, or that is a link, is refused', t => {
  const at = place(t)
  fs.mkdirSync(at.base, { mode: 0o755 })
  assert.throws(() => setup.take(at.spec), /private/)
  fs.rmdirSync(at.base)
  fs.mkdirSync(path.join(at.dir, 'real'), { mode: 0o700 })
  fs.symlinkSync(path.join(at.dir, 'real'), at.base)
  assert.throws(() => setup.take(at.spec), /private/)
})

test('two copies of the app never have the folder at once', t => {
  const at = place(t), first = setup.take(at.spec)
  const other = spawnSync(process.execPath, ['-p', `require(${JSON.stringify(require.resolve('../setup.cjs'))}).take(${JSON.stringify(at.spec)}) === undefined`], { encoding: 'utf8' })
  assert.equal(other.stdout.trim(), 'true')
  fs.closeSync(first)
  const next = setup.take(at.spec)
  assert.ok(next)
  fs.closeSync(next)
})

test('an enrolment that is refused leaves nothing made, and one that no longer holds is not repaired', t => {
  const at = place(t)
  fs.writeFileSync(at.tool, '#!/bin/sh\nexit 1\n')
  assert.throws(() => open(at), /couldn’t set itself up/)
  assert.deepEqual(all(at.base), ['lock', 'setup.json'])
  fs.writeFileSync(at.tool, TOOL)
  open(at)
  const mark = path.join(at.base, 'Fleet.crew-hosts/marlotte/desktop-roots-v2')
  fs.writeFileSync(mark, 'copied')
  assert.throws(() => open(at), /isn’t the one it set up/)
  assert.equal(fs.readFileSync(mark, 'utf8'), 'copied')
  fs.renameSync(path.join(at.base, 'Fleet'), path.join(at.base, 'moved'))
  assert.throws(() => open(at), /is gone/)
  assert.ok(!fs.existsSync(path.join(at.base, 'Fleet')))
})

test('the folder for answers not sent yet is chosen once, and only by a name in the crew’s own folder', t => {
  const at = place(t)
  open(at)
  const calls = []
  const state = { stage: config => { calls.push('stage'); return { ...config, state: path.join(at.base, 'Fleet.crew-hosts/marlotte/sitting-abc123') } }, pin: config => { calls.push(config.state); return config } }
  setup.crew(at.spec, state)
  setup.crew(at.spec, state)
  assert.deepEqual(calls, ['stage', path.join(at.base, 'Fleet.crew-hosts/marlotte/sitting-abc123')])
  for (const sitting of ['../../elsewhere', 'sitting-abc123/..', '/tmp/x', 7]) {
    fs.writeFileSync(path.join(at.base, 'crew.json'), JSON.stringify({ sitting }), { mode: 0o600 })
    assert.throws(() => setup.crew(at.spec, state), /its own record/)
  }
})

test('the crew works in this Ship’s own project, until the owner chooses another', t => {
  const at = place(t), file = path.join(at.base, 'Fleet.crew-hosts/marlotte/own-project.json')
  open(at)
  setup.project(at.spec)
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), { project: at.spec.repo })
  fs.writeFileSync(file, JSON.stringify({ project: '/another' }))
  setup.project(at.spec)
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), { project: '/another' })
})

test('what Finder left in a half-made folder goes with it', t => {
  for (const dir of ['Fleet', 'Fleet.crew-hosts', 'Fleet.crew-worktrees/marlotte']) {
    const at = place(t)
    fs.writeFileSync(path.join(at.dir, 'most'), '8')
    killed(at, 99)
    fs.rmSync(path.join(at.dir, 'most'))
    fs.writeFileSync(path.join(at.base, dir, '.DS_Store'), 'x')
    open(at)
    assert.ok(setup.done(at.base), dir)
  }
})

test('it says what it took away, and what it left', t => {
  const at = place(t), refused = () => { try { open(at) } catch (error) { return error.detail } }
  fs.writeFileSync(path.join(at.dir, 'most'), '8')
  killed(at, 99)
  fs.rmSync(path.join(at.dir, 'most'))
  fs.writeFileSync(path.join(at.base, 'Fleet/mine'), 'mine')
  const was = all(at.base), said = refused(), gone = was.filter(name => !all(at.base).includes(name))
  assert.ok(gone.length)
  assert.deepEqual(/made itself: (.*)\. Move/.exec(said)[1].split(', ').sort(), gone)
  assert.match(refused(), /took nothing away/)
})

test('a damaged, linked or shared record or lock is refused in words, and left as it is', t => {
  for (const [name, make] of Object.entries({
    'setup.json, cut short': file => fs.writeFileSync(file, '{"do', { mode: 0o600 }),
    'setup.json, not a record': file => fs.writeFileSync(file, 'null', { mode: 0o600 }),
    'setup.json, a number for a list': file => fs.writeFileSync(file, '{"begun":7}', { mode: 0o600 }),
    'setup.json, a name it never made': file => fs.writeFileSync(file, '{"begun":["home","other"]}', { mode: 0o600 }),
    'setup.json, neither': file => fs.writeFileSync(file, '{}', { mode: 0o600 }),
    'setup.json, a link': (file, mine) => fs.symlinkSync(mine, file),
    'setup.json, a second name': (file, mine) => fs.linkSync(mine, file),
    'setup.json, a folder': file => fs.mkdirSync(file, { mode: 0o700 }),
    'lock, a link': (file, mine) => fs.symlinkSync(mine, file),
    'lock, a link to nothing': (file, mine) => fs.symlinkSync(mine + '-gone', file),
    'lock, a second name': (file, mine) => fs.linkSync(mine, file),
    'lock, a folder': file => fs.mkdirSync(file, { mode: 0o700 }),
  })) {
    const at = place(t), mine = path.join(at.dir, 'mine')
    fs.writeFileSync(mine, '{"done":true}', { mode: 0o600 })
    fs.mkdirSync(at.base, { mode: 0o700 })
    make(path.join(at.base, name.split(',')[0]), mine)
    assert.throws(() => open(at), /can’t use its own record/, name)
    assert.equal(fs.readFileSync(mine, 'utf8'), '{"done":true}')
    assert.ok(!fs.existsSync(mine + '-gone') && !fs.existsSync(path.join(at.base, 'Fleet')))
  }
})

test('a folder that appears as it is made is the folder', t => {
  const at = place(t), real = fs.mkdirSync
  fs.mkdirSync = (...args) => { fs.mkdirSync = real; real(...args); return real(...args) }
  try { open(at) } finally { fs.mkdirSync = real }
  assert.ok(setup.done(at.base))
})

test('the folder is not free while the enrolment runs, even when the app was killed', async t => {
  const at = place(t), started = path.join(at.dir, 'started'), go = path.join(at.dir, 'go')
  fs.writeFileSync(at.tool, `#!/bin/sh\n: > '${started}'\nwhile [ ! -e '${go}' ]; do sleep 0.05; done\n`, { mode: 0o700 })
  const child = require('node:child_process').spawn(process.execPath, ['-e', `const setup = require(${JSON.stringify(require.resolve('../setup.cjs'))}); const lock = setup.take(${JSON.stringify(at.spec)}); setup.prepare(${JSON.stringify(at.spec)}, ${JSON.stringify(at.tool)}, lock)`])
  const until = async holds => { for (let n = 0; n < 200; n++) { if (holds()) return true; await new Promise(next => setTimeout(next, 50)) } return false }
  try {
    assert.ok(await until(() => fs.existsSync(started)))
    child.kill('SIGKILL')
    await new Promise(over => child.on('exit', over))
    assert.equal(setup.take(at.spec), undefined)
  } finally { fs.writeFileSync(go, '') }
  let lock
  assert.ok(await until(() => { lock = setup.take(at.spec); return lock !== undefined }))
  fs.closeSync(lock)
})
