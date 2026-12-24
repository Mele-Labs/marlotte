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
const open = ({ spec, tool, base }) => { const lock = setup.take(base); assert.ok(lock); try { return setup.prepare(spec, tool) } finally { fs.closeSync(lock) } }
const all = dir => fs.readdirSync(dir, { recursive: true }).sort()
/** The same in a program that is killed at step `most`. True when it was. */
function killed({ spec, tool, base }, most) {
  const ran = spawnSync(process.execPath, ['-e', `
    const setup = require(${JSON.stringify(require.resolve('../setup.cjs'))}); let n = 0
    setup.take(${JSON.stringify(base)})
    setup.prepare(${JSON.stringify(spec)}, ${JSON.stringify(tool)}, () => { if (++n === ${most}) process.kill(process.pid, 'SIGKILL') })`], { encoding: 'utf8' })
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
  assert.deepEqual(all(at.base), ['Fleet', 'lock'])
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
  assert.throws(() => setup.take(at.base), /private/)
  fs.rmdirSync(at.base)
  fs.mkdirSync(path.join(at.dir, 'real'), { mode: 0o700 })
  fs.symlinkSync(path.join(at.dir, 'real'), at.base)
  assert.throws(() => setup.take(at.base), /private/)
})

test('two copies of the app never have the folder at once', t => {
  const at = place(t), first = setup.take(at.base)
  const other = spawnSync(process.execPath, ['-p', `require(${JSON.stringify(require.resolve('../setup.cjs'))}).take(${JSON.stringify(at.base)}) === undefined`], { encoding: 'utf8' })
  assert.equal(other.stdout.trim(), 'true')
  fs.closeSync(first)
  const next = setup.take(at.base)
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
