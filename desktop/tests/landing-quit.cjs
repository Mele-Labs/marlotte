'use strict'
// node --test desktop/tests/landing-quit.cjs. The app closes while accepted work is being put into the project (landing.cjs):
// it waits for that, but not for a Git that hangs. The app is a process of its own here, which then exits as the real one does.
const cp = require('node:child_process'), fs = require('node:fs'), { join } = require('node:path')
const [, , child, file, what, how] = process.argv
if (child === 'app') {
  // One Git command stands still: for a while, until it is told to stop, or whatever it is told.
  const real = cp.execFile, before = { slow: 'sleep 0.8;', hangs: 'exec sleep 60;', deaf: 'trap "" TERM; sleep 4;' }[how]
  let met
  cp.execFile = (cmd, args, ...rest) => {
    if (met || cmd !== '/usr/bin/git' || !args.includes(what)) return real(cmd, args, ...rest)
    met = true
    return real('/bin/sh', ['-c', before + ' exec "$0" "$@"', cmd, ...args], ...rest)
  }
  const { world } = require('./fixtures/handing-over.cjs'), kept = JSON.parse(fs.readFileSync(file)), w = world({ project: kept.project })
  setTimeout(async () => {
    Object.assign(w, { all: kept.all, ins: kept.ins, going: kept.going, slugs: new Map(kept.slugs), folder: kept.folder, assigned: kept.assigned }); w.start()
    while (!met) { w.h.look(); await new Promise(go => setTimeout(go, 10)) }
    w.skip = 600_000 // ten minutes later it is still under way
    const merging = w.h.merging(), from = Date.now(); await w.h.close(how === 'slow' ? 5000 : 500)
    fs.writeSync(1, JSON.stringify({ merging, took: Date.now() - from, after: w.h.merging() }))
    process.exit(0)
  }, 300)
  return
}
const { test } = require('node:test'), assert = require('node:assert/strict')
const { ready_, git } = require('./fixtures/handing-over.cjs')

async function quit(name, what, how) {
  const r = await ready_(name, undefined, copy => fs.writeFileSync(join(copy, 'a.txt'), 'one\nwork\n')), { w, project } = r, at = join(w.folder, 'world.json')
  await w.h.close(); w.accept()
  fs.writeFileSync(at, JSON.stringify({ project, all: w.all, ins: w.ins, going: w.going, slugs: [...w.slugs], folder: w.folder, assigned: w.assigned }))
  const run = cp.spawnSync(process.execPath, [__filename, 'app', at, what, how], { encoding: 'utf8', timeout: 60_000 }); assert.equal(run.status, 0, run.stderr)
  const git_ = join(project, '.git'), look = () => ({ files: fs.readFileSync(join(project, 'a.txt'), 'utf8') + r.put('b.txt'), merges: Number(r.merges()), status: git(project, 'status', '--porcelain', '--untracked-files=no'), left: ['marlotte-merge', 'index.lock', 'HEAD.lock', 'refs/heads/main.lock'].filter(f => fs.existsSync(join(git_, f))) })
  return { ...r, look, ...JSON.parse(run.stdout), again: async () => { w.start(); await w.until(() => w.hand().hand?.placed); await w.rest(); return look() } }
}
const NONE = { files: 'one\nfalse', merges: 0, status: '', left: [] }, IN = { files: 'one\nwork\ntrue', merges: 1, status: '', left: [] }

test('closing waits for the merge under way, wherever it is, and the next start has nothing to set right', { timeout: 300_000 }, async () => {
  for (const what of ['read-tree', 'checkout-index', 'update-ref']) {
    const r = await quit('slow-' + what, what, 'slow')
    assert.deepEqual([r.merging, r.after, r.took < 5000, r.look()], [true, false, true, IN], what); assert.deepEqual(await r.again(), IN)
  }
  // Nothing of the project has been touched yet, so it isn't put in any more. It is at the next start.
  const early = await quit('slow-commit', 'commit', 'slow'); assert.deepEqual([early.merging, early.look()], [true, NONE]); assert.deepEqual(await early.again(), IN)
})
test('a Git that hangs is stopped after the limit, the project is as it was, and the next start puts it in once', { timeout: 300_000 }, async () => {
  for (const what of ['commit', 'read-tree', 'update-ref']) {
    const r = await quit('hangs-' + what, what, 'hangs')
    assert.ok(r.merging && r.took >= 500 && r.took < 4000, `${what} took ${r.took}`); assert.deepEqual(r.look(), NONE, what); assert.deepEqual(await r.again(), IN)
  }
})
test('one that doesn’t stop either isn’t waited for, and once it has ended the next start sets it right', { timeout: 300_000 }, async () => {
  for (const what of ['read-tree', 'update-ref']) {
    const r = await quit('deaf-' + what, what, 'deaf'); assert.ok(r.took < 4000, `${what} took ${r.took}`)
    await new Promise(go => setTimeout(go, 3000)); assert.deepEqual(await r.again(), IN, what)
  }
})
test('nothing is begun once the app is closing, or while the Engine can’t be reached', async () => {
  const { w, put } = await ready_('not-begun'), rests = async () => { await w.rest(600); assert.deepEqual([put('b.txt'), w.h.merging()], [false, false]) }
  w.away = true; w.accept(); await rests()
  await w.h.close(); w.away = false; await rests()
  w.start(); await w.until(() => w.hand().hand?.placed); assert.equal(put('b.txt'), true)
})
